/**
 * KUVHURA Observatory — D1 Observable Elite Cohesion & Factional Friction Engine
 *
 * Strictly enforces KUVHURA's epistemic honesty standard:
 *  - Closed-door factional loyalty (Presidium / Politburo / Security Chiefs) cannot be
 *    directly measured from open data, so `closed_door_factional_alignment` stays NULL.
 *  - Instead, tracks three verifiable, real, open-access observable signals:
 *    1) 84-Month Intra-Elite & Succession Friction Series extracted from KUVHURA's
 *       real Zimbabwe 7-newspaper archive (epu_articles.sqlite3, 30,000+ articles),
 *       separating executive turnover from factional/succession clashes.
 *    2) Daily GDELT 1.0 CAMEO Intra-State (GOV<->GOV, GOV<->MIL, GOV<->ELI) conflict
 *       events (RootCodes 10, 11, 12, 13, 16, 17, 18, 19).
 *    3) Verifiable Executive & Command Turnover Ledger combining matched press records
 *       and live Policy Administration / Veritas / ParlZim statutory signals.
 */
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  runAdvancedRollingBacktest,
  buildPointAndIntervalForecast,
} from './predictive-engine.js';

const SPORTS_OR_EXPORT_EXCLUDE_RX = /\b(football|soccer|cricket|rugby|premier\s+league|world\s+cup|afcon|champions\s+league|liverpool|arsenal|dynamos|highlanders|caps\s+united|suspends?\s+(?:raw\s+)?(?:lithium|mineral|ore|export))\b/i;

const ELITE_ACTOR_RX = /\b(zanu[\s-]?pf|politburo|central\s+committee|presidium|mnangagwa|chiwenga|mohadi|cabinet|ministers?|permanent\s+secretar(?:y|ies)|zdf|defence\s+forces|army\s+commander|war\s+veterans?|blessed\s+geza|geza|cio|state\s+house|mutapa|parastatal\s+board)\b/i;

const EXECUTIVE_TURNOVER_RX = /\b(cabinet\s+reshuffle|diplomatic\s+reshuffle|reshuffle[ds]?|sacked|dismissed|fired\s+(?:minister|permanent|director|chief|commander|board)|reassigned|recalled\s+from|recall\s+of\s+(?:three|chiefs|mps?|councillors?|ministers?)|expelled|ousted|purge[ds]?|dissolved\s+board|treasury\s+split|step(?:s|ped)?\s+down|resign(?:s|ed|ation)?)\b/i;

const FACTIONAL_SUCCESSION_RX = /\b(factional(?:ism)?|factions?|infighting|power\s+struggle|succession|term\s+extension|ed2030|2030\s+agenda|2037\s+term|life\s+president|cab\s*3|cab3|constitutional\s+amendment\s+no\.?\s*3|palace\s+coup|\bcoup\b|mutiny|political\s+rift|party\s+rift|factional\s+rift|revolt|impeach(?:ment)?|no\s+confidence|internal\s+dissent|power\s+play|loyalty\s+test|political\s+loyalty)\b/i;

const BENIGN_2030_RX = /\b(?:vision|agenda|strategy|goals?|contract)\s+2030\b/gi;

function sanitizeHttpUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Classify a single Zimbabwe article (title + lead text) for observable elite turnover
 * or intra-elite factional/succession friction.
 */
export function classifyEliteCohesionArticle({ title = '', text = '' } = {}) {
  const lead = String(text || '').slice(0, 1400);
  const cleaned = `${String(title || '')} ${lead}`.replace(BENIGN_2030_RX, '');
  if (SPORTS_OR_EXPORT_EXCLUDE_RX.test(cleaned)) {
    return { matched: false, turnover: false, factional: false, category: null };
  }
  if (!ELITE_ACTOR_RX.test(cleaned)) {
    return { matched: false, turnover: false, factional: false, category: null };
  }
  const turnover = EXECUTIVE_TURNOVER_RX.test(cleaned);
  const factional = FACTIONAL_SUCCESSION_RX.test(cleaned);
  if (!turnover && !factional) {
    return { matched: false, turnover: false, factional: false, category: null };
  }
  const category = turnover && factional
    ? 'turnover_and_factional'
    : (turnover ? 'executive_turnover' : 'factional_succession');
  return { matched: true, turnover, factional, category };
}

/**
 * Load raw article rows from KUVHURA's SQLite 7-newspaper archive (read-only),
 * falling back to the JSONL archive if SQLite is empty/absent.
 */
function loadArchiveArticles({ sqlitePath = null, jsonlFallbackPath = null } = {}) {
  if (sqlitePath && existsSync(sqlitePath)) {
    let db = null;
    try {
      db = new DatabaseSync(sqlitePath, { readOnly: true });
      try { db.exec('PRAGMA busy_timeout = 3000;'); } catch {}
      const rows = db
        .prepare('SELECT period, title, text, source, url FROM articles ORDER BY period ASC')
        .all();
      if (Array.isArray(rows) && rows.length > 0) {
        return { rows, corpusSource: 'epu_articles.sqlite3' };
      }
    } catch {
      // Fall through to JSONL fallback
    } finally {
      try {
        if (db) db.close();
      } catch {
        // ignore
      }
    }
  }

  if (jsonlFallbackPath && existsSync(jsonlFallbackPath)) {
    try {
      const lines = readFileSync(jsonlFallbackPath, 'utf8').split('\n').filter(Boolean);
      const rows = [];
      for (const line of lines) {
        try {
          const obj = JSON.parse(line);
          const period = String(obj.period || obj.date || '').slice(0, 7);
          if (!/^\d{4}-\d{2}$/.test(period)) continue;
          rows.push({
            period,
            title: String(obj.title || ''),
            text: String(obj.text || ''),
            source: String(obj.source || 'Archive'),
            url: String(obj.url || ''),
          });
        } catch {
          // ignore malformed line
        }
      }
      if (rows.length > 0) {
        return { rows, corpusSource: 'epu_articles_archive.jsonl' };
      }
    } catch {
      // ignore
    }
  }

  return { rows: [], corpusSource: 'unavailable' };
}

/**
 * Aggregate classified Zimbabwe press articles into a continuous monthly Observable
 * Intra-Elite & Succession Friction time series plus a dated turnover/fracture ledger.
 */
export function buildMonthlyEliteFrictionSeries(rows, { minArticlesPerMonth = 50 } = {}) {
  const byPeriod = new Map();
  const ledgerEvents = [];

  for (const r of Array.isArray(rows) ? rows : []) {
    const period = String(r?.period || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period)) continue;
    if (!byPeriod.has(period)) {
      byPeriod.set(period, {
        period,
        total_articles: 0,
        turnover_articles: 0,
        factional_articles: 0,
        combined_articles: 0,
      });
    }
    const bucket = byPeriod.get(period);
    bucket.total_articles++;

    const cls = classifyEliteCohesionArticle(r);
    if (!cls.matched) continue;
    if (cls.turnover) bucket.turnover_articles++;
    if (cls.factional) bucket.factional_articles++;
    bucket.combined_articles++;

    ledgerEvents.push({
      period,
      category: cls.category,
      title: String(r.title || '').replace(/&#8216;|&#8217;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 180),
      source: String(r.source || 'Zimbabwe Press'),
      url: sanitizeHttpUrl(r.url),
    });
  }

  const series = [...byPeriod.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .map(b => ({
      ...b,
      friction_rate_per_1000: b.total_articles >= minArticlesPerMonth
        ? +((b.combined_articles / b.total_articles) * 1000).toFixed(3)
        : null,
      turnover_rate_per_1000: b.total_articles >= minArticlesPerMonth
        ? +((b.turnover_articles / b.total_articles) * 1000).toFixed(3)
        : null,
      factional_rate_per_1000: b.total_articles >= minArticlesPerMonth
        ? +((b.factional_articles / b.total_articles) * 1000).toFixed(3)
        : null,
    }));

  const measured = series.filter(s => s.friction_rate_per_1000 !== null);
  const rates = measured.map(s => s.friction_rate_per_1000);
  const meanRate = rates.length ? rates.reduce((s, v) => s + v, 0) / rates.length : null;
  const stdRate = rates.length > 1
    ? Math.sqrt(rates.reduce((s, v) => s + (v - meanRate) ** 2, 0) / rates.length)
    : null;

  const latest = measured.length ? measured[measured.length - 1] : null;
  const latestZ = latest && meanRate !== null && stdRate && stdRate > 1e-6
    ? +((latest.friction_rate_per_1000 - meanRate) / stdRate).toFixed(2)
    : null;

  let regime = 'unmeasured';
  if (latestZ !== null) {
    if (latestZ >= 1.5) regime = 'acute_observable_friction';
    else if (latestZ >= 0.5) regime = 'elevated_observable_friction';
    else regime = 'baseline_observable_friction';
  }

  // Sort recent verifiable ledger entries newest first
  const recentLedger = [...ledgerEvents]
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, 30);

  return {
    totalArticlesScanned: Array.isArray(rows) ? rows.length : 0,
    totalMatchedArticles: ledgerEvents.length,
    measuredMonths: measured.length,
    periodRange: measured.length ? { start: measured[0].period, end: measured[measured.length - 1].period } : null,
    baselineMeanRatePer1000: meanRate !== null ? +meanRate.toFixed(3) : null,
    baselineStdRatePer1000: stdRate !== null ? +stdRate.toFixed(3) : null,
    latest: latest
      ? {
          period: latest.period,
          friction_rate_per_1000: latest.friction_rate_per_1000,
          turnover_articles: latest.turnover_articles,
          factional_articles: latest.factional_articles,
          combined_articles: latest.combined_articles,
          total_articles: latest.total_articles,
          z_score: latestZ,
          regime,
        }
      : null,
    series,
    recentTurnoverAndFractureLedger: recentLedger,
  };
}

/**
 * Summarize GDELT 1.0 CAMEO Intra-State Elite Conflict events (GOV<->GOV, GOV<->MIL, GOV<->ELI).
 */
export function summarizeGdeltIntraStateEliteEvents(gdeltSeries) {
  const rows = Array.isArray(gdeltSeries) ? gdeltSeries : [];
  const tagged = rows.filter(r => Number.isFinite(Number(r?.intra_state_conflict_events)));
  const last14 = tagged.slice(-14);
  const sum14Conflict = last14.reduce((s, r) => s + Number(r.intra_state_conflict_events || 0), 0);
  const sum14Total = last14.reduce((s, r) => s + Number(r.intra_state_elite_events || 0), 0);
  const latest = tagged.length ? tagged[tagged.length - 1] : null;
  return {
    taggedDays: tagged.length,
    totalGdeltDays: rows.length,
    latestDate: latest ? latest.date : null,
    latestIntraStateConflictEvents: latest ? Number(latest.intra_state_conflict_events) : null,
    latestIntraStateTotalEvents: latest ? Number(latest.intra_state_elite_events || 0) : null,
    trailing14dConflictEvents: last14.length ? sum14Conflict : null,
    trailing14dTotalEvents: last14.length ? sum14Total : null,
    definition: 'GDELT 1.0 CAMEO events in Zimbabwe (ZI/ZWE) where both Actor1 and Actor2 are state/elite types (GOV, MIL, ELI, JUD, LEG, SPY, COP) with conflict RootCodes 10–13 or 16–19.',
  };
}

/**
 * Walk-forward rolling forecast target over KUVHURA's monthly Observable Intra-Elite
 * & Succession Friction series (per 1,000 Zimbabwe news articles).
 */
export function buildEliteCohesionForecastTarget(eliteSeriesData) {
  const measured = (Array.isArray(eliteSeriesData?.series) ? eliteSeriesData.series : [])
    .filter(s => s && typeof s.period === 'string' && Number.isFinite(Number(s.friction_rate_per_1000)));

  if (measured.length < 24) {
    const latest = measured.length ? measured[measured.length - 1] : null;
    return {
      id: 'd1_elite_friction',
      label: 'D1 Observable Intra-Elite & Succession Friction (Media-Coded, 1-month)',
      unit: 'articles / 1,000',
      source: 'KUVHURA 7-Newspaper Archive (Observable Elite Friction Proxy — not closed-door Politburo polling)',
      sourceUrl: '/api/d1/elite-cohesion',
      observedMonths: measured.length,
      requiredMonths: 24,
      latestObserved: latest ? { period: latest.period, value: latest.friction_rate_per_1000 } : null,
      status: 'collecting_history',
      reason: `Observable elite friction archive has ${measured.length}/24 dense months; accumulating before rolling holdout validation.`,
    };
  }

  const values = measured.map(s => Number(s.friction_rate_per_1000));
  const sortedTrain = [...values.slice(0, Math.max(18, Math.floor(values.length * 0.6)))].sort((a, b) => a - b);
  const elevatedThreshold = +(sortedTrain[Math.floor(sortedTrain.length * 0.75)] ?? 5.0).toFixed(3);
  const minTrain = 18;
  const holdoutCount = Math.min(18, Math.max(6, Math.floor((values.length - minTrain) / 2)));

  const backtest = runAdvancedRollingBacktest({
    values,
    featureRows: null,
    methods: ['last_value', 'mean_5', 'ewma_7', 'damped_holt', 'ar1_ridge', 'huber_ewma'],
    horizon: 1,
    minTrain,
    holdoutCount,
    eventThreshold: elevatedThreshold,
  });

  const latest = measured[measured.length - 1];
  const [yrStr, moStr] = latest.period.split('-');
  let nextYr = Number(yrStr);
  let nextMo = Number(moStr) + 1;
  if (nextMo > 12) {
    nextMo = 1;
    nextYr += 1;
  }
  const nextPeriod = `${nextYr}-${String(nextMo).padStart(2, '0')}`;

  const skillPassed = backtest.status === 'skill_over_naive' && backtest.holdoutForecasts >= 6;
  const forecast = buildPointAndIntervalForecast({
    values,
    featureRows: null,
    backtest,
    horizon: 1,
    nextPeriod,
    minFloor: 0,
  });

  const scale = Math.max(backtest.conformalRadius80 || 2.0, 0.5);
  const elevatedProbability = +(1 / (1 + Math.exp(-(forecast.value - elevatedThreshold) / scale))).toFixed(4);

  return {
    id: 'd1_elite_friction',
    label: 'D1 Observable Intra-Elite & Succession Friction (Media-Coded, 1-month)',
    unit: 'articles / 1,000',
    source: 'KUVHURA 7-Newspaper Archive (Observable Elite Friction Proxy — not closed-door Politburo polling)',
    sourceUrl: '/api/d1/elite-cohesion',
    observedMonths: measured.length,
    observedThrough: latest.period,
    latestObserved: {
      period: latest.period,
      value: latest.friction_rate_per_1000,
      turnoverArticles: latest.turnover_articles,
      factionalArticles: latest.factional_articles,
      totalArticles: latest.total_articles,
    },
    elevatedThreshold,
    elevatedProbability,
    backtest,
    status: skillPassed ? 'validated_candidate' : 'baseline_only',
    forecast,
    reason: skillPassed
      ? `Out-of-sample walk-forward backtest across ${measured.length} measured months (${backtest.holdoutForecasts} non-overlapping holdout months): ${backtest.selectedMethod} beat persistence by ${(backtest.skillVsNaive * 100).toFixed(1)}% MAE (elevated-friction Brier ${backtest.walkforwardBrierScore}).`
      : `Evaluated across ${measured.length} measured months; no candidate reliably beat persistence on holdout so the latest observable friction rate is shown as reference baseline.`,
  };
}

/**
 * Build the complete 3-part D1 Observable Elite Cohesion & Factional Friction report.
 */
export function buildObservableEliteCohesionReport({
  sqlitePath = null,
  jsonlFallbackPath = null,
  gdeltSeries = [],
  policyAdminSnapshot = null,
} = {}) {
  const { rows, corpusSource } = loadArchiveArticles({ sqlitePath, jsonlFallbackPath });
  const monthly = buildMonthlyEliteFrictionSeries(rows, { minArticlesPerMonth: 50 });
  const gdeltIntraState = summarizeGdeltIntraStateEliteEvents(gdeltSeries);
  const forecastTarget = buildEliteCohesionForecastTarget(monthly);

  const policyAlerts = Array.isArray(policyAdminSnapshot?.namedProblems)
    ? policyAdminSnapshot.namedProblems.slice(0, 6).map(p => ({
        title: p.title || p.name || p.code,
        category: p.category || p.loop || 'policy_admin',
        priorityScore: p.priorityScore ?? null,
      }))
    : [];

  return {
    available: true,
    updatedAt: new Date().toISOString(),
    epistemic_boundary: {
      closed_door_factional_alignment: null,
      status: 'observable_proxy_and_event_ledger',
      disclosure:
        'Closed-door factional loyalty inside the Presidium, Politburo, or security chiefs is unobserved and preserved as null. Metrics below reflect strictly verifiable public press records, GDELT intra-state actor events, and statutory executive/institutional turnover.',
    },
    corpusSource,
    monthlyEliteFriction: {
      totalArticlesScanned: monthly.totalArticlesScanned,
      totalMatchedArticles: monthly.totalMatchedArticles,
      measuredMonths: monthly.measuredMonths,
      periodRange: monthly.periodRange,
      baselineMeanRatePer1000: monthly.baselineMeanRatePer1000,
      baselineStdRatePer1000: monthly.baselineStdRatePer1000,
      latest: monthly.latest,
      series: monthly.series,
    },
    gdeltIntraStateElite: gdeltIntraState,
    executiveTurnoverLedger: monthly.recentTurnoverAndFractureLedger,
    statutoryContinuityContext: {
      policyFrictionScore: policyAdminSnapshot?.summary?.frictionScore ?? null,
      policyFrictionRegime: policyAdminSnapshot?.summary?.frictionRegime ?? null,
      statutoryBlindSpots: policyAdminSnapshot?.summary?.missingDataCount ?? null,
      topPolicySignals: policyAlerts,
    },
    forecastTarget,
  };
}
