/**
 * Real Macroeconomic Outcome Panel joined with Zimbabwe Categorical EPU.
 *
 * Strictly empirical: fetches real monthly ZWG/USD & ZAR/USD exchange rates
 * (Fawaz Ahmed historical currency API + open.er-api.com spot for current month),
 * COMEX Gold (GC=F), Platinum (PL=F), and Brent Crude (BZ=F) monthly closes,
 * plus live ZimPriceCheck informal/parallel ZiG rate & ZIMSTAT monthly ZiG CPI
 * (recorded into persistent cache as months accumulate — never fabricated retroactively).
 */

import fs from 'node:fs';
import path from 'node:path';
import { readCategoricalEpuReport } from './epu-categorical-engine.js';
import { runLeadLagOls } from './epu-econometrics.js';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 7000;

const MONTH_NAME_TO_NUM = Object.freeze({
  january: '01', february: '02', march: '03', april: '04',
  may: '05', june: '06', july: '07', august: '08',
  september: '09', october: '10', november: '11', december: '12'
});

export const MACRO_OUTCOMES = Object.freeze([
  {
    id: 'zwg_per_usd',
    label: 'ZWG / USD Exchange Rate (Official)',
    shortLabel: 'ZWG / USD',
    unit: 'ZWG per 1 USD',
    color: '#22D3EE',
    source: 'Currency API (official ZWG/USD mid-month close; open.er-api.com spot for current month)',
    description: 'Realized Zimbabwe Gold (ZWG) per US Dollar official exchange rate aligned to each measured EPU month.'
  },
  {
    id: 'zwg_mom_pct',
    label: 'ZWG Monthly % Change',
    shortLabel: 'ZWG MoM %',
    unit: '% change vs prior month',
    color: '#FB7185',
    source: 'Derived from realized monthly ZWG/USD exchange rate (+ = ZWG depreciation)',
    description: 'Month-over-month percentage change in ZWG per USD; positive values indicate ZWG depreciation.'
  },
  {
    id: 'gold_usd_oz',
    label: 'Gold Price (COMEX USD/oz)',
    shortLabel: 'Gold (USD/oz)',
    unit: 'USD per troy oz',
    color: '#FBBF24',
    source: 'Yahoo Finance COMEX Gold Futures (GC=F) monthly close',
    description: 'International gold price backing Zimbabwe Gold (ZiG) reserves and primary mineral export receipts.'
  },
  {
    id: 'platinum_usd_oz',
    label: 'Platinum Price (USD/oz)',
    shortLabel: 'Platinum (USD/oz)',
    unit: 'USD per troy oz',
    color: '#E2E8F0',
    source: 'Yahoo Finance NYMEX Platinum Futures (PL=F) monthly close',
    description: 'Global platinum benchmark — Zimbabwe is the world’s third-largest platinum producer and major FX earner.'
  },
  {
    id: 'brent_usd_bbl',
    label: 'Brent Crude Oil (USD/bbl)',
    shortLabel: 'Brent Oil (USD/bbl)',
    unit: 'USD per barrel',
    color: '#FB923C',
    source: 'Yahoo Finance ICE Brent Crude Futures (BZ=F) monthly close',
    description: 'International crude oil benchmark — key import-cost and transport-inflation shock variable for Zimbabwe.'
  },
  {
    id: 'zar_per_usd',
    label: 'ZAR / USD Regional FX',
    shortLabel: 'ZAR / USD',
    unit: 'ZAR per 1 USD',
    color: '#A78BFA',
    source: 'Currency API / Yahoo Finance USDZAR monthly close',
    description: 'South African Rand per US Dollar — regional exchange-rate control for Zimbabwe trade spillover.'
  },
  {
    id: 'parallel_zwg_per_usd',
    label: 'Parallel ZWG / USD (Street Mid)',
    shortLabel: 'Parallel ZWG',
    unit: 'ZWG per 1 USD (street)',
    color: '#F43F5E',
    source: 'ZimPriceCheck informal-sector ZiG rate (recorded live per month; upload CSV for historical backfill)',
    description: 'Observed informal-sector ZWG/USD midpoint. Historical months remain blank until backfilled via CSV upload or recorded live.'
  },
  {
    id: 'parallel_premium_pct',
    label: 'Parallel FX Premium (%)',
    shortLabel: 'Parallel Premium %',
    unit: '% above official rate',
    color: '#EC4899',
    source: 'Computed from observed ZimPriceCheck parallel vs. official ZWG/USD',
    description: 'Percentage spread of informal/street ZWG/USD over the official rate.'
  },
  {
    id: 'zimstat_cpi_mom_pct',
    label: 'ZIMSTAT ZiG CPI Inflation (MoM %)',
    shortLabel: 'ZIMSTAT CPI MoM %',
    unit: '% month-on-month',
    color: '#10B981',
    source: 'ZIMSTAT official homepage monthly ZiG inflation release (recorded per named release month)',
    description: 'Official ZIMSTAT monthly ZiG consumer price inflation rate for explicitly published release months.'
  }
]);

const MACRO_OUTCOME_BY_ID = new Map(MACRO_OUTCOMES.map(m => [m.id, m]));

function round(val, digits = 3) {
  if (!Number.isFinite(val)) return null;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function pearsonCorrelation(xs, ys) {
  const pairs = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const x = xs[i];
    const y = ys[i];
    if (Number.isFinite(x) && Number.isFinite(y)) pairs.push([x, y]);
  }
  const n = pairs.length;
  if (n < 4) return { r: null, n };
  const meanX = pairs.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pairs.reduce((s, p) => s + p[1], 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return { r: null, n };
  return { r: round(num / Math.sqrt(denX * denY), 3), n };
}

async function fetchJsonWithTimeout(url, fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'KUVHURA-Political-Economy-Observatory/1.0' }
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url, fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'KUVHURA-Political-Economy-Observatory/1.0' }
    });
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooMonthlyCloseMap(symbol, fetchImpl = fetch) {
  const out = new Map();
  const data = await fetchJsonWithTimeout(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1mo`,
    fetchImpl
  );
  const result = data?.chart?.result?.[0];
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const closes = Array.isArray(result?.indicators?.quote?.[0]?.close)
    ? result.indicators.quote[0].close
    : [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const close = Number(closes[i]);
    if (!Number.isFinite(ts) || !Number.isFinite(close) || close <= 0) continue;
    const dt = new Date(ts * 1000);
    const period = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    out.set(period, round(close, 2));
  }
  return out;
}

export function parseZimPriceCheckSnapshot(html, fallbackPeriod) {
  if (typeof html !== 'string' || !html) return null;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

  const dateMatch = text.match(/exchange rates on\s+(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})/i);
  const period = dateMatch
    ? `${dateMatch[3]}-${MONTH_NAME_TO_NUM[dateMatch[2].toLowerCase()]}`
    : fallbackPeriod;

  const lowMatch = text.match(/lowest informal-sector rate\s+ZiG\s*([0-9]+(?:\.[0-9]+)?)/i);
  const highMatch = text.match(/highest informal-sector rate\s+ZiG\s*([0-9]+(?:\.[0-9]+)?)/i);
  const officialMatch = text.match(/official(?:[^0-9]{0,40})ZiG\s*([0-9]+(?:\.[0-9]+)?)/i)
    || text.match(/US\$1 Note\s+ZiG\s*([0-9]+(?:\.[0-9]+)?)/i);

  const vals = [lowMatch ? Number(lowMatch[1]) : null, highMatch ? Number(highMatch[1]) : null]
    .filter(v => Number.isFinite(v) && v > 1 && v < 500);
  if (!vals.length) return null;
  const parallelMid = round(vals.reduce((s, v) => s + v, 0) / vals.length, 4);
  const official = officialMatch && Number.isFinite(Number(officialMatch[1])) && Number(officialMatch[1]) > 1
    ? round(Number(officialMatch[1]), 4)
    : null;
  return { period, parallel_zwg_per_usd: parallelMid, official_zpc: official };
}

export function parseZimstatMonthlyCpi(html) {
  if (typeof html !== 'string' || !html) return null;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

  const m = text.match(/Inflation Rate\s*\(M-o-M\)\s*(-?[0-9]+(?:\.[0-9]+)?)%\s*Percent Inflation,?\s*\(?Zi[Gg]\)?\s*in\s*(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})/i);
  if (!m) return null;
  const val = Number(m[1]);
  const mo = MONTH_NAME_TO_NUM[m[2].toLowerCase()];
  if (!Number.isFinite(val) || !mo) return null;
  return { period: `${m[3]}-${mo}`, zimstat_cpi_mom_pct: round(val, 2) };
}

async function fetchFxForPeriod(period, nowIsoDate, fetchImpl = fetch) {
  const [yrStr, moStr] = String(period).split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  if (!Number.isFinite(yr) || !Number.isFinite(mo)) return null;

  const currentPeriod = nowIsoDate.slice(0, 7);
  if (period === currentPeriod) {
    const spot = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', fetchImpl);
    const zwg = Number(spot?.rates?.ZWG);
    const zar = Number(spot?.rates?.ZAR);
    if (Number.isFinite(zwg) && zwg > 0) {
      return {
        zwg_per_usd: round(zwg, 4),
        zar_per_usd: Number.isFinite(zar) && zar > 0 ? round(zar, 4) : null,
        observedDate: nowIsoDate,
        source: 'open.er-api.com'
      };
    }
  }

  const candidateDates = period === currentPeriod
    ? [nowIsoDate, `${period}-10`, `${period}-05`, `${period}-01`]
    : [`${period}-15`, `${period}-20`, `${period}-10`, `${period}-01`];

  for (const dateStr of candidateDates) {
    const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${dateStr}/v1/currencies/usd.min.json`;
    const json = await fetchJsonWithTimeout(url, fetchImpl, 5000);
    const zwg = Number(json?.usd?.zwg);
    const zar = Number(json?.usd?.zar);
    if (Number.isFinite(zwg) && zwg > 0) {
      return {
        zwg_per_usd: round(zwg, 4),
        zar_per_usd: Number.isFinite(zar) && zar > 0 ? round(zar, 4) : null,
        observedDate: dateStr,
        source: 'currency-api'
      };
    }
  }
  return null;
}

function readDiskCache(cachePath) {
  if (!cachePath) return null;
  try {
    if (!fs.existsSync(cachePath)) return null;
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    return raw;
  } catch {
    return null;
  }
}

function writeDiskCache(cachePath, payload) {
  if (!cachePath) return;
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal cache write error
  }
}

let memoryMacroCache = null;

export function compareEpuWithMacroOutcome(panelRows, epuId, outcomeId) {
  const measured = (panelRows || []).filter(r => r.is_measured);
  const xs = measured.map(r => r.epu_indices?.[epuId]);
  const ys = measured.map(r => r.macro?.[outcomeId]);
  const sameMonth = pearsonCorrelation(xs, ys);

  const leadX = [];
  const leadY = [];
  for (let i = 0; i < measured.length - 1; i++) {
    const x = measured[i].epu_indices?.[epuId];
    const y = measured[i + 1].macro?.[outcomeId];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      leadX.push(x);
      leadY.push(y);
    }
  }
  const leadOneMonth = pearsonCorrelation(leadX, leadY);

  let peakOutcome = null;
  for (const r of measured) {
    const val = r.macro?.[outcomeId];
    if (Number.isFinite(val) && (!peakOutcome || val > peakOutcome.value)) {
      peakOutcome = { period: r.period, value: val, epuValue: r.epu_indices?.[epuId] ?? null };
    }
  }

  return {
    epuId,
    outcomeId,
    outcomeMeta: MACRO_OUTCOME_BY_ID.get(outcomeId) || null,
    sameMonthCorrelation: sameMonth.r,
    sameMonthObservations: sameMonth.n,
    leadOneMonthCorrelation: leadOneMonth.r,
    leadOneMonthObservations: leadOneMonth.n,
    peakOutcomeMonth: peakOutcome
  };
}

/**
 * Build aligned monthly research panel: 8 EPU series + realized FX/Commodities/CPI outcomes + OLS lead-lag table.
 */
export async function readEpuMacroPanel({
  dbPath,
  cachePath = path.join(process.cwd(), 'epu-archive', 'macro_panel_cache.json'),
  epuCategory = 'political',
  outcomeId = 'zwg_per_usd',
  forceRefresh = false,
  fetchImpl = fetch,
  nowDate = new Date()
} = {}) {
  const epuReport = readCategoricalEpuReport({ dbPath, forceRefresh });
  if (!epuReport?.available) {
    return {
      available: false,
      error: epuReport?.error || 'EPU archive unavailable',
      outcomes: MACRO_OUTCOMES,
      monthly: []
    };
  }

  const measuredPeriods = epuReport.monthly.filter(m => m.is_measured).map(m => m.period);
  const nowMs = nowDate.getTime();
  const nowIsoDate = nowDate.toISOString().slice(0, 10);
  const currentPeriod = nowIsoDate.slice(0, 7);

  let macroByPeriod = null;
  let fetchedAt = null;

  const hasFreshSchema = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    return measuredPeriods.every(p => p in obj && 'platinum_usd_oz' in (obj[p] || {}) && 'brent_usd_bbl' in (obj[p] || {}));
  };

  if (!forceRefresh && memoryMacroCache && (nowMs - memoryMacroCache.cachedAtMs) < CACHE_TTL_MS) {
    if (hasFreshSchema(memoryMacroCache.macroByPeriod)) {
      macroByPeriod = memoryMacroCache.macroByPeriod;
      fetchedAt = memoryMacroCache.fetchedAt;
    }
  }

  if (!macroByPeriod && !forceRefresh) {
    const disk = readDiskCache(cachePath);
    if (disk && (nowMs - Number(disk.cachedAtMs || 0)) < CACHE_TTL_MS && hasFreshSchema(disk.macroByPeriod)) {
      macroByPeriod = disk.macroByPeriod;
      fetchedAt = disk.fetchedAt;
      memoryMacroCache = disk;
    }
  }

  if (!macroByPeriod) {
    const priorDisk = readDiskCache(cachePath)?.macroByPeriod || {};
    const [goldMap, platinumMap, brentMap, zpcHtml, zimstatHtml] = await Promise.all([
      fetchYahooMonthlyCloseMap('GC=F', fetchImpl),
      fetchYahooMonthlyCloseMap('PL=F', fetchImpl),
      fetchYahooMonthlyCloseMap('BZ=F', fetchImpl),
      fetchTextWithTimeout('https://zimpricecheck.com/price-updates/official-and-black-market-exchange-rates/', fetchImpl, 8000),
      fetchTextWithTimeout('https://www.zimstat.co.zw/', fetchImpl, 12000)
    ]);

    const liveZpc = parseZimPriceCheckSnapshot(zpcHtml, currentPeriod);
    const liveZimstat = parseZimstatMonthlyCpi(zimstatHtml);

    const fetchedEntries = await Promise.all(
      measuredPeriods.map(async period => {
        const cached = priorDisk[period] || {};
        const useCachedFx = !forceRefresh && period !== currentPeriod && Number.isFinite(cached.zwg_per_usd);
        const fx = useCachedFx
          ? {
              zwg_per_usd: cached.zwg_per_usd,
              zar_per_usd: cached.zar_per_usd ?? null,
              observedDate: cached.observedDate || `${period}-15`,
              source: cached.fxSource || 'currency-api'
            }
          : await fetchFxForPeriod(period, nowIsoDate, fetchImpl);

        const officialZwg = fx?.zwg_per_usd ?? (Number.isFinite(cached.zwg_per_usd) ? cached.zwg_per_usd : null);
        const parallelZwg = (liveZpc && liveZpc.period === period && Number.isFinite(liveZpc.parallel_zwg_per_usd))
          ? liveZpc.parallel_zwg_per_usd
          : (Number.isFinite(cached.parallel_zwg_per_usd) ? cached.parallel_zwg_per_usd : null);
        const zimstatCpi = (liveZimstat && liveZimstat.period === period && Number.isFinite(liveZimstat.zimstat_cpi_mom_pct))
          ? liveZimstat.zimstat_cpi_mom_pct
          : (Number.isFinite(cached.zimstat_cpi_mom_pct) ? cached.zimstat_cpi_mom_pct : null);

        return [period, {
          zwg_per_usd: officialZwg,
          zar_per_usd: fx?.zar_per_usd ?? (Number.isFinite(cached.zar_per_usd) ? cached.zar_per_usd : null),
          gold_usd_oz: goldMap.has(period) ? goldMap.get(period) : (Number.isFinite(cached.gold_usd_oz) ? cached.gold_usd_oz : null),
          platinum_usd_oz: platinumMap.has(period) ? platinumMap.get(period) : (Number.isFinite(cached.platinum_usd_oz) ? cached.platinum_usd_oz : null),
          brent_usd_bbl: brentMap.has(period) ? brentMap.get(period) : (Number.isFinite(cached.brent_usd_bbl) ? cached.brent_usd_bbl : null),
          parallel_zwg_per_usd: parallelZwg,
          zimstat_cpi_mom_pct: zimstatCpi,
          observedDate: fx?.observedDate ?? cached.observedDate ?? null,
          fxSource: fx?.source ?? cached.fxSource ?? null
        }];
      })
    );

    macroByPeriod = Object.fromEntries(fetchedEntries);
    fetchedAt = nowDate.toISOString();
    const cacheObj = { cachedAtMs: nowMs, fetchedAt, macroByPeriod };
    memoryMacroCache = cacheObj;
    writeDiskCache(cachePath, cacheObj);
  }

  let prevZwg = null;
  const monthly = epuReport.monthly.map(row => {
    const m = macroByPeriod[row.period] || {};
    const zwg = Number.isFinite(m.zwg_per_usd) ? m.zwg_per_usd : null;
    const parallelZwg = Number.isFinite(m.parallel_zwg_per_usd) ? m.parallel_zwg_per_usd : null;
    let zwgMomPct = null;
    if (row.is_measured && zwg !== null && prevZwg !== null && prevZwg > 0) {
      zwgMomPct = round(((zwg - prevZwg) / prevZwg) * 100, 3);
    }
    if (row.is_measured && zwg !== null) {
      prevZwg = zwg;
    }
    const parallelPremiumPct = (parallelZwg !== null && zwg !== null && zwg > 0)
      ? round(((parallelZwg - zwg) / zwg) * 100, 2)
      : null;

    return {
      period: row.period,
      is_measured: row.is_measured,
      total_articles: row.total_articles,
      epu_articles: row.epu_articles,
      epu_indices: row.indices,
      epu_counts: row.counts,
      macro: {
        zwg_per_usd: zwg,
        zwg_mom_pct: zwgMomPct,
        gold_usd_oz: Number.isFinite(m.gold_usd_oz) ? m.gold_usd_oz : null,
        platinum_usd_oz: Number.isFinite(m.platinum_usd_oz) ? m.platinum_usd_oz : null,
        brent_usd_bbl: Number.isFinite(m.brent_usd_bbl) ? m.brent_usd_bbl : null,
        zar_per_usd: Number.isFinite(m.zar_per_usd) ? m.zar_per_usd : null,
        parallel_zwg_per_usd: parallelZwg,
        parallel_premium_pct: parallelPremiumPct,
        zimstat_cpi_mom_pct: Number.isFinite(m.zimstat_cpi_mom_pct) ? m.zimstat_cpi_mom_pct : null
      },
      observedDate: m.observedDate || null
    };
  });

  const measuredRows = monthly.filter(r => r.is_measured);
  const outcomes = MACRO_OUTCOMES.map(meta => {
    const valid = measuredRows.filter(r => Number.isFinite(r.macro[meta.id]));
    const latest = valid.length ? valid[valid.length - 1] : null;
    const prev = valid.length >= 2 ? valid[valid.length - 2] : null;
    return {
      ...meta,
      observations: valid.length,
      latestPeriod: latest?.period || null,
      latestValue: latest ? latest.macro[meta.id] : null,
      priorValue: prev ? prev.macro[meta.id] : null,
      delta: latest && prev ? round(latest.macro[meta.id] - prev.macro[meta.id], 3) : null
    };
  });

  const validOutcome = MACRO_OUTCOME_BY_ID.has(outcomeId) ? outcomeId : 'zwg_per_usd';
  const epuKey = epuCategory || 'political';
  const comparison = compareEpuWithMacroOutcome(monthly, epuKey, validOutcome);
  const econometrics = runLeadLagOls(
    measuredRows,
    r => r.epu_indices?.[epuKey],
    r => r.macro?.[validOutcome]
  );

  return {
    available: true,
    measuredMonths: epuReport.measuredMonths,
    latestPeriod: epuReport.latestPeriod,
    updatedAt: fetchedAt || nowDate.toISOString(),
    epuCategories: epuReport.categories,
    outcomes,
    monthly,
    comparison,
    econometrics
  };
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  let s = String(val);
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatEpuMacroPanelCsv(panel, { epuIds = null, includeAllEpu = true } = {}) {
  const allEpuKeys = ['overall', 'monetary', 'fiscal', 'exchange_rate', 'trade', 'investment', 'political', 'regulatory'];
  const selectedEpu = Array.isArray(epuIds) && epuIds.length
    ? epuIds.filter(k => allEpuKeys.includes(k))
    : (includeAllEpu ? allEpuKeys : ['political', 'exchange_rate']);

  const headers = [
    'period',
    'total_articles',
    'epu_articles',
    ...selectedEpu.map(k => `${k}_epu_index`),
    'zwg_per_usd',
    'zwg_mom_pct',
    'parallel_zwg_per_usd',
    'parallel_premium_pct',
    'zimstat_cpi_mom_pct',
    'gold_usd_oz',
    'platinum_usd_oz',
    'brent_usd_bbl',
    'zar_per_usd'
  ];

  const rows = (panel?.monthly || [])
    .filter(r => r.is_measured)
    .map(r => [
      r.period,
      r.total_articles,
      r.epu_articles,
      ...selectedEpu.map(k => r.epu_indices?.[k] ?? ''),
      r.macro?.zwg_per_usd ?? '',
      r.macro?.zwg_mom_pct ?? '',
      r.macro?.parallel_zwg_per_usd ?? '',
      r.macro?.parallel_premium_pct ?? '',
      r.macro?.zimstat_cpi_mom_pct ?? '',
      r.macro?.gold_usd_oz ?? '',
      r.macro?.platinum_usd_oz ?? '',
      r.macro?.brent_usd_bbl ?? '',
      r.macro?.zar_per_usd ?? ''
    ].map(escapeCsvCell).join(','));

  return [headers.join(','), ...rows].join('\n') + '\n';
}

export function clearEpuMacroPanelCache() {
  memoryMacroCache = null;
}
