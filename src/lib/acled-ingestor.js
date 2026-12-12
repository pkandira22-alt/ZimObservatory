/**
 * KUVHURA Observatory — ACLED Zimbabwe Field-Verified Event Ingestor & Forecast Builder
 *
 * Supports ACLED's current OAuth 2.0 Bearer workflow (POST https://acleddata.com/oauth/token
 * with myACLED email + password, or direct ACLED_ACCESS_TOKEN), plus optional legacy
 * ACLED_API_KEY + ACLED_EMAIL fallback. All credentials stay strictly server-side in
 * process.env and OAuth tokens are cached only in memory (never written to disk or logged).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  runAdvancedRollingBacktest,
  buildPointAndIntervalForecast,
} from './predictive-engine.js';

const USER_AGENT = 'KUVHURA-Observatory/2.0 (+https://kuvhura.observatory)';
const ACLED_OAUTH_URL = 'https://acleddata.com/oauth/token';
const ACLED_READ_URL = 'https://acleddata.com/api/acled/read';
const ACLED_LEGACY_READ_URL = 'https://api.acleddata.com/acled/read';

// Strictly in-memory OAuth token cache (never persisted to disk or exposed via API)
let tokenCache = {
  accessToken: null,
  refreshToken: null,
  expiresAtMs: 0,
};

export function resetAcledTokenCacheForTests() {
  tokenCache = { accessToken: null, refreshToken: null, expiresAtMs: 0 };
}

/**
 * Inspect server environment configuration for ACLED without exposing any secret values.
 */
export function getAcledConfigStatus(env = process.env) {
  const directToken = String(env.ACLED_ACCESS_TOKEN || '').trim();
  const email = String(env.ACLED_RESEARCH_EMAIL || env.ACLED_EMAIL || '').trim();
  const password = String(env.ACLED_RESEARCH_PASSWORD || env.ACLED_PASSWORD || '').trim();
  const legacyKey = String(env.ACLED_API_KEY || '').trim();

  if (directToken) {
    return { configured: true, authMode: 'oauth_access_token' };
  }
  if (email && password) {
    return { configured: true, authMode: 'oauth_password' };
  }
  if (email && legacyKey) {
    return { configured: true, authMode: 'legacy_api_key' };
  }
  return { configured: false, authMode: 'unconfigured' };
}

/**
 * Obtain or refresh a short-lived ACLED OAuth 2.0 Bearer access token.
 */
export async function getAcledBearerToken({ env = process.env, fetchImpl = fetch, timeoutMs = 12000 } = {}) {
  const directToken = String(env.ACLED_ACCESS_TOKEN || '').trim();
  if (directToken) return directToken;

  const now = Date.now();
  if (tokenCache.accessToken && tokenCache.expiresAtMs - now > 5 * 60 * 1000) {
    return tokenCache.accessToken;
  }

  const email = String(env.ACLED_RESEARCH_EMAIL || env.ACLED_EMAIL || '').trim();
  const password = String(env.ACLED_RESEARCH_PASSWORD || env.ACLED_PASSWORD || '').trim();
  if (!email || !password) {
    throw new Error('ACLED OAuth credentials (ACLED_RESEARCH_EMAIL + ACLED_RESEARCH_PASSWORD or ACLED_EMAIL + ACLED_PASSWORD) are not configured.');
  }

  // Attempt refresh_token flow first when available
  if (tokenCache.refreshToken) {
    try {
      const refreshBody = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: 'acled',
        refresh_token: tokenCache.refreshToken,
      });
      const rResp = await fetchImpl(ACLED_OAUTH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
        body: refreshBody.toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (rResp.ok) {
        const rJson = await rResp.json();
        if (typeof rJson?.access_token === 'string' && rJson.access_token.length > 10) {
          const ttlSec = Number.isFinite(Number(rJson.expires_in)) ? Number(rJson.expires_in) : 23 * 3600;
          tokenCache = {
            accessToken: rJson.access_token,
            refreshToken: typeof rJson.refresh_token === 'string' ? rJson.refresh_token : tokenCache.refreshToken,
            expiresAtMs: Date.now() + Math.max(300, ttlSec) * 1000,
          };
          return tokenCache.accessToken;
        }
      }
    } catch {
      // Fall through to password grant below
    }
  }

  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'acled',
    username: email,
    password,
  });
  const resp = await fetchImpl(ACLED_OAUTH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`ACLED OAuth token request failed (HTTP ${resp.status})`);
  }
  const payload = await resp.json();
  if (!payload || typeof payload.access_token !== 'string' || payload.access_token.length < 10) {
    throw new Error('ACLED OAuth response did not include an access token');
  }
  const ttlSec = Number.isFinite(Number(payload.expires_in)) ? Number(payload.expires_in) : 23 * 3600;
  tokenCache = {
    accessToken: payload.access_token,
    refreshToken: typeof payload.refresh_token === 'string' ? payload.refresh_token : null,
    expiresAtMs: Date.now() + Math.max(300, ttlSec) * 1000,
  };
  return tokenCache.accessToken;
}

/**
 * Aggregate raw ACLED Zimbabwe event rows into continuous daily counts (filling zero-event
 * days within the observed [startDate, endDate] range so time-series cadence is exact).
 */
export function aggregateAcledEventsToDailySeries(events, { startDate = null, endDate = null } = {}) {
  const rows = Array.isArray(events) ? events : [];
  const byDate = new Map();

  for (const ev of rows) {
    const rawDate = String(ev?.event_date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;
    if (!byDate.has(rawDate)) {
      byDate.set(rawDate, {
        date: rawDate,
        total_events: 0,
        protests: 0,
        riots: 0,
        demonstrations: 0,
        violence_against_civilians: 0,
        battles: 0,
        strategic_developments: 0,
        fatalities: 0,
        provinces: {},
        source: 'ACLED Field-Verified Event Dataset (Zimbabwe)',
      });
    }
    const rec = byDate.get(rawDate);
    rec.total_events++;
    const et = String(ev?.event_type || '').trim().toLowerCase();
    if (et === 'protests') {
      rec.protests++;
      rec.demonstrations++;
    } else if (et === 'riots') {
      rec.riots++;
      rec.demonstrations++;
    } else if (et.includes('violence against civilians')) {
      rec.violence_against_civilians++;
    } else if (et === 'battles') {
      rec.battles++;
    } else if (et.includes('strategic')) {
      rec.strategic_developments++;
    }
    const fat = Number(ev?.fatalities);
    if (Number.isFinite(fat) && fat > 0) rec.fatalities += fat;
    const prov = String(ev?.admin1 || '').trim();
    if (prov) rec.provinces[prov] = (rec.provinces[prov] || 0) + 1;
  }

  const datesPresent = [...byDate.keys()].sort();
  if (!datesPresent.length) return [];

  const minDate = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : datesPresent[0];
  const maxDate = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : datesPresent[datesPresent.length - 1];

  const series = [];
  const cur = new Date(`${minDate}T00:00:00Z`);
  const endObj = new Date(`${maxDate}T00:00:00Z`);
  let guard = 0;
  while (cur <= endObj && guard < 1500) {
    guard++;
    const ymd = cur.toISOString().slice(0, 10);
    if (byDate.has(ymd)) {
      series.push(byDate.get(ymd));
    } else {
      series.push({
        date: ymd,
        total_events: 0,
        protests: 0,
        riots: 0,
        demonstrations: 0,
        violence_against_civilians: 0,
        battles: 0,
        strategic_developments: 0,
        fatalities: 0,
        provinces: {},
        source: 'ACLED Field-Verified Event Dataset (Zimbabwe)',
      });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return series;
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!filePath || !existsSync(filePath)) return fallback;
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  try {
    if (!filePath) return false;
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Sync field-verified Zimbabwe conflict/protest events from ACLED when credentials are
 * configured in server environment variables. Never fabricates data when unconfigured.
 */
export async function syncAcledZimbabweEvents({
  repoPath = null,
  fallbackPath = null,
  lookbackDays = 180,
  env = process.env,
  fetchImpl = fetch,
  timeoutMs = 15000,
} = {}) {
  const clampedDays = Math.min(365, Math.max(14, Math.floor(Number(lookbackDays) || 180)));
  const cfg = getAcledConfigStatus(env);

  const persistedRepo = readJsonSafe(repoPath, null);
  const persistedFb = fallbackPath && fallbackPath !== repoPath ? readJsonSafe(fallbackPath, null) : null;
  const cachedSeries = Array.isArray(persistedRepo?.series)
    ? persistedRepo.series
    : (Array.isArray(persistedFb?.series) ? persistedFb.series : []);

  if (!cfg.configured) {
    return {
      configured: false,
      authMode: 'unconfigured',
      status: cachedSeries.length >= 21 ? 'cached_archive_only' : 'credentials_required',
      series: cachedSeries,
      observedDays: cachedSeries.length,
      latestDate: cachedSeries.length ? cachedSeries[cachedSeries.length - 1].date : null,
      fetchedCount: 0,
      message:
        'Set ACLED_EMAIL and ACLED_PASSWORD (or ACLED_ACCESS_TOKEN) in server environment secrets to activate live field-verified ACLED Zimbabwe event ingestion. GDELT 120-day CAMEO remains active as the open-access baseline.',
    };
  }

  const now = new Date();
  const endDate = now.toISOString().slice(0, 10);
  const startObj = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - clampedDays));
  const startDate = startObj.toISOString().slice(0, 10);

  let rawEvents = [];
  let dataWindowMode = 'recent_lookback';
  if (cfg.authMode === 'legacy_api_key') {
    const params = new URLSearchParams({
      key: String(env.ACLED_API_KEY).trim(),
      email: String(env.ACLED_RESEARCH_EMAIL || env.ACLED_EMAIL).trim(),
      country: 'Zimbabwe',
      event_date: `${startDate}|${endDate}`,
      event_date_where: 'BETWEEN',
      limit: '5000',
    });
    const resp = await fetchImpl(`${ACLED_LEGACY_READ_URL}?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) throw new Error(`ACLED legacy API HTTP ${resp.status}`);
    const payload = await resp.json();
    rawEvents = Array.isArray(payload?.data) ? payload.data : [];
  } else {
    const token = await getAcledBearerToken({ env, fetchImpl, timeoutMs });
    const fetchOauthQuery = async queryParams => {
      const resp = await fetchImpl(`${ACLED_READ_URL}?${queryParams.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.ok) {
        const payload = await resp.json();
        return { ok: true, status: resp.status, data: Array.isArray(payload?.data) ? payload.data : [] };
      }
      let detail = '';
      try {
        const errBody = await resp.text();
        try {
          const parsedErr = JSON.parse(errBody);
          detail = String(parsedErr?.message || parsedErr?.error_description || parsedErr?.error || '').trim();
        } catch {
          detail = errBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      } catch {
        detail = '';
      }
      return { ok: false, status: resp.status, detail: detail.slice(0, 180) };
    };

    const recentParams = new URLSearchParams({
      _format: 'json',
      country: 'Zimbabwe',
      event_date: `${startDate}|${endDate}`,
      event_date_where: 'BETWEEN',
      limit: '5000',
    });
    let res = await fetchOauthQuery(recentParams);
    if (!res.ok && res.status === 403) {
      // Research/Academic tiers can enforce a 12-month real-time embargo; retry without recent date filter
      const tierParams = new URLSearchParams({
        _format: 'json',
        country: 'Zimbabwe',
        limit: '5000',
      });
      const fallbackRes = await fetchOauthQuery(tierParams);
      if (fallbackRes.ok) {
        res = fallbackRes;
        dataWindowMode = 'tier_permitted_latest';
      }
    }
    if (!res.ok) {
      const safeDetail = res.detail ? `: ${res.detail}` : '';
      throw new Error(`ACLED OAuth API HTTP ${res.status}${safeDetail}`);
    }
    rawEvents = res.data;
  }

  const freshSeries = aggregateAcledEventsToDailySeries(
    rawEvents,
    dataWindowMode === 'recent_lookback' ? { startDate, endDate } : {}
  );
  const mergedByDate = new Map();
  for (const row of [...cachedSeries, ...freshSeries]) {
    if (row && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      mergedByDate.set(row.date, row);
    }
  }
  const mergedSeries = [...mergedByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const archivePayload = {
    schema_version: 'kuvhura_acled_zimbabwe_v1',
    updated_at: now.toISOString(),
    auth_mode: cfg.authMode,
    observed_days: mergedSeries.length,
    raw_events_fetched: rawEvents.length,
    series: mergedSeries,
  };

  if (mergedSeries.length > 0) {
    if (repoPath) writeJsonSafe(repoPath, archivePayload);
    if (fallbackPath && fallbackPath !== repoPath) writeJsonSafe(fallbackPath, archivePayload);
  }

  return {
    configured: true,
    authMode: cfg.authMode,
    status: 'live',
    series: mergedSeries,
    observedDays: mergedSeries.length,
    latestDate: mergedSeries.length ? mergedSeries[mergedSeries.length - 1].date : null,
    fetchedCount: rawEvents.length,
    updatedAt: now.toISOString(),
  };
}

/**
 * Evaluate field-verified ACLED Zimbabwe Demonstrations & Political Violence on weekly
 * rolling walk-forward holdouts (aggregating daily ACLED rows into 7-day buckets reduces
 * sparse zero-day noise while preserving strict causal alignment).
 */
export function buildAcledProtestsForecastTarget(acledSyncResult) {
  const series = Array.isArray(acledSyncResult?.series) ? acledSyncResult.series : [];
  const configured = Boolean(acledSyncResult?.configured);

  if (series.length < 42) {
    const latest = series.length ? series[series.length - 1] : null;
    return {
      id: 'acled_protests',
      label: 'Zimbabwe Field-Verified Demonstrations & Political Violence (ACLED, 7-day)',
      unit: 'events/week',
      source: 'ACLED (Armed Conflict Location & Event Data Project — Zimbabwe)',
      sourceUrl: 'https://acleddata.com/',
      configured,
      authMode: acledSyncResult?.authMode || 'unconfigured',
      observedDays: series.length,
      requiredDays: 42,
      latestObserved: latest ? { period: latest.date, value: latest.total_events } : null,
      status: configured ? 'collecting_history' : 'credentials_required',
      reason: configured
        ? `ACLED archive has ${series.length}/42 daily observations; accumulating before weekly rolling holdout validation.`
        : 'ACLED credentials (ACLED_EMAIL + ACLED_PASSWORD or ACLED_ACCESS_TOKEN) are not configured in server secrets yet; GDELT 120-day CAMEO unrest remains active and validated.',
    };
  }

  // Group into strict non-overlapping 7-day blocks ending on the latest date
  const weekly = [];
  for (let end = series.length; end >= 7; end -= 7) {
    const chunk = series.slice(end - 7, end);
    const protests = chunk.reduce((s, r) => s + Number(r.protests || 0), 0);
    const riots = chunk.reduce((s, r) => s + Number(r.riots || 0), 0);
    const vac = chunk.reduce((s, r) => s + Number(r.violence_against_civilians || 0), 0);
    const battles = chunk.reduce((s, r) => s + Number(r.battles || 0), 0);
    const fatalities = chunk.reduce((s, r) => s + Number(r.fatalities || 0), 0);
    const total = protests + riots + vac + battles;
    weekly.unshift({
      period: chunk[chunk.length - 1].date,
      total,
      demonstrations: protests + riots,
      political_violence: vac + battles,
      fatalities,
    });
  }

  if (weekly.length < 16) {
    return {
      id: 'acled_protests',
      label: 'Zimbabwe Field-Verified Demonstrations & Political Violence (ACLED, 7-day)',
      unit: 'events/week',
      source: 'ACLED (Armed Conflict Location & Event Data Project — Zimbabwe)',
      sourceUrl: 'https://acleddata.com/',
      configured,
      observedDays: series.length,
      observedWeeks: weekly.length,
      requiredWeeks: 16,
      status: 'collecting_history',
      reason: `ACLED weekly series has ${weekly.length}/16 weeks; accumulating before rolling holdout validation.`,
    };
  }

  const values = weekly.map(w => w.total);
  const featureRows = weekly.map((w, idx) => {
    const prev4 = weekly.slice(Math.max(0, idx - 3), idx + 1);
    const mean4 = prev4.reduce((s, r) => s + r.total, 0) / prev4.length;
    return [
      Math.log1p(Math.max(0, mean4)),
      Math.log1p(Math.max(0, w.demonstrations)),
      Math.log1p(Math.max(0, w.political_violence)),
      Math.log1p(Math.max(0, w.fatalities)),
    ];
  });

  const sortedTrain = [...values.slice(0, Math.max(8, Math.floor(values.length * 0.55)))].sort((a, b) => a - b);
  const spikeThreshold = sortedTrain[Math.floor(sortedTrain.length * 0.75)] ?? 5;
  const minTrain = Math.min(12, Math.max(6, Math.floor(values.length * 0.35)));
  const holdoutCount = Math.min(16, Math.max(5, Math.floor((values.length - minTrain) / 2)));

  const backtest = runAdvancedRollingBacktest({
    values,
    featureRows,
    methods: ['last_value', 'mean_5', 'ewma_7', 'damped_holt', 'ar1_ridge', 'huber_ewma', 'log_ar1_ridge', 'arx_ridge', 'log_arx_ridge'],
    horizon: 1,
    minTrain,
    holdoutCount,
    eventThreshold: spikeThreshold,
  });

  const latest = weekly[weekly.length - 1];
  const nextDt = new Date(`${latest.period}T00:00:00Z`);
  nextDt.setUTCDate(nextDt.getUTCDate() + 7);
  const nextPeriod = nextDt.toISOString().slice(0, 10);

  const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 5;
  const forecast = buildPointAndIntervalForecast({
    values,
    featureRows,
    backtest,
    horizon: 1,
    nextPeriod,
    minFloor: 0,
  });
  const scale = Math.max(backtest.conformalRadius80 || 3, 1);
  const spikeProbability = +(1 / (1 + Math.exp(-(forecast.value - spikeThreshold) / scale))).toFixed(4);

  return {
    id: 'acled_protests',
    label: 'Zimbabwe Field-Verified Demonstrations & Political Violence (ACLED, 7-day)',
    unit: 'events/week',
    source: 'ACLED Field-Verified Event Dataset (Zimbabwe)',
    sourceUrl: 'https://acleddata.com/',
    configured,
    authMode: acledSyncResult?.authMode || 'cached',
    observedDays: series.length,
    observedWeeks: weekly.length,
    latestObserved: {
      period: latest.period,
      value: latest.total,
      demonstrations: latest.demonstrations,
      politicalViolence: latest.political_violence,
      fatalities: latest.fatalities,
    },
    exogenousPredictors: ['log_4w_event_mean', 'log_demonstrations', 'log_political_violence', 'log_fatalities'],
    spikeThreshold,
    spikeProbability,
    backtest,
    status: skillPassed ? 'validated_candidate' : 'baseline_only',
    forecast,
    reason: skillPassed
      ? `Out-of-sample walk-forward backtest across ${weekly.length} ACLED Zimbabwe weeks (${backtest.holdoutForecasts} non-overlapping holdout weeks): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE.`
      : `Evaluated across ${weekly.length} ACLED Zimbabwe weeks; no candidate beat persistence on holdout so latest weekly reading is shown as reference baseline.`,
  };
}
