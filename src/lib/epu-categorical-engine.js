/**
 * KUVHURA Zimbabwe Categorical Economic Policy Uncertainty (EPU) Engine
 *
 * Implements Baker, Bloom & Davis (2016) categorical EPU sub-indices directly from
 * the persistent 7-newspaper Zimbabwe corpus (`epu_articles.sqlite3`), following
 * the exact policyuncertainty.com categorical standard:
 *   - Overall EPU (E ∧ P ∧ U)
 *   - 7 Categorical Sub-Indices (E ∧ P ∧ U ∧ Category_C):
 *       1. Monetary Policy
 *       2. Fiscal Policy
 *       3. Exchange Rate Policy
 *       4. Trade Policy
 *       5. Investment Policy
 *       6. Political Uncertainty
 *       7. Regulatory Uncertainty
 *
 * Strict epistemic integrity:
 *   - Zero fabricated or interpolated months; months with < MIN_MONTH_ARTICLES
 *     are preserved as null.
 *   - Mean = 100 standardization computed strictly over observed measured months.
 *   - Supports direct pairwise correlation & 1-month lead-lag analysis (e.g.,
 *     Political Uncertainty vs. Exchange Rate Policy) and formula-safe CSV export.
 */

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const MIN_MONTH_ARTICLES = 20;

export const EPU_CATEGORY_DEFINITIONS = Object.freeze([
  {
    id: 'overall',
    label: 'Overall EPU',
    shortLabel: 'Overall EPU',
    color: '#D4AF37',
    description:
      'Aggregate Zimbabwe newspaper articles containing at least one Economy, Policy, and Uncertainty term (Baker–Bloom–Davis 2016 tripartite rule).',
    regex: null,
  },
  {
    id: 'monetary',
    label: 'Monetary Policy',
    shortLabel: 'Monetary',
    color: '#38BDF8',
    description:
      'EPU articles referencing the Reserve Bank of Zimbabwe (RBZ), interest/bank policy rates, statutory reserve ratios, money supply, liquidity tightening, or monetary policy statements.',
    regex:
      /\b(monetary\s+policy|reserve\s+bank|rbz|central\s+bank|interest\s+rates?|bank\s+policy\s+rate|repo\s+rate|statutory\s+reserves?|money\s+supply|liquidity\s+(?:crunch|tightening|management|squeeze)|inflation\s+target(?:ing)?|quantitative\s+tightening|open\s+market\s+operations|mpc\b|monetary\s+policy\s+committee|gold[- ]backed\s+coins?|mushayavanhu|mangudya)\b/i,
  },
  {
    id: 'fiscal',
    label: 'Fiscal Policy',
    shortLabel: 'Fiscal',
    color: '#34D399',
    description:
      'EPU articles referencing Treasury, the National Budget, tax hikes, IMTT, VAT, PAYE, ZIMRA revenue, fiscal deficits, public debt, government spending, or appropriation bills.',
    regex:
      /\b(fiscal\s+policy|national\s+budget|budget\s+(?:deficit|review|statement|speech)|treasury|ministry\s+of\s+finance|finance\s+bill|appropriation\s+bill|zimra|tax(?:es|ation)?|imtt|intermediated\s+money\s+transfer|paye\b|value\s+added\s+tax|\bvat\b|public\s+debt|sovereign\s+debt|government\s+spending|public\s+expenditure|austerity|subsidy|subsidies|mthuli\s+ncube|fiscal\s+discipline)\b/i,
  },
  {
    id: 'exchange_rate',
    label: 'Exchange Rate Policy',
    shortLabel: 'Exchange Rate',
    color: '#F59E0B',
    description:
      'EPU articles referencing ZiG/ZWG, exchange rates, foreign currency shortages, parallel/black-market premiums, devaluation, RBZ forex auctions, multi-currency sunset, or exchange controls.',
    regex:
      /\b(exchange\s+rate|exchange\s+control|foreign\s+currency|forex|fx\s+(?:rate|market|shortage|auction|crunch)|zig\b|zwg\b|zimbabwe\s+gold|rtgs|bond\s+notes?|parallel\s+market|black\s+market\s+rate|currency\s+(?:crisis|crash|devaluation|depreciation|reform|volatility|instability)|devaluation|depreciation|dollarisation|dollarization|de-dollarisation|de-dollarization|multi-?currency|usd\s+peg|willing[- ]buyer\s+willing[- ]seller)\b/i,
  },
  {
    id: 'trade',
    label: 'Trade Policy',
    shortLabel: 'Trade',
    color: '#A78BFA',
    description:
      'EPU articles referencing tariffs, customs and excise duties, import bans or licences, export surrender/retention rules, cross-border duties, SADC trade, or AfCFTA.',
    regex:
      /\b(trade\s+policy|tariffs?|customs\s+(?:and\s+excise|duty|duties|tariff)|excise\s+duty|import\s+(?:ban|duty|duties|licen[cs]e|restriction|controls?)|export\s+(?:ban|retention|surrender|levy|duty|controls?)|trade\s+(?:deficit|war|barrier|agreement|restrictions?)|sadc\s+trade|afcfta|comesa|wto\b|cross[- ]border\s+trade|border\s+(?:tariff|duty|restrictions?))\b/i,
  },
  {
    id: 'investment',
    label: 'Investment Policy',
    shortLabel: 'Investment',
    color: '#FB7185',
    description:
      'EPU articles referencing foreign direct investment (FDI), ZIDA, investor confidence, mining royalties, capital repatriation, indigenisation, Mutapa Investment Fund, or property/ownership rights.',
    regex:
      /\b(investment\s+policy|foreign\s+direct\s+investment|\bfdi\b|zida\b|investor\s+(?:confidence|sentiment|protection|uncertainty|flight)|capital\s+(?:flight|repatriation|controls?)|indigeni[sz]ation|nationali[sz]ation|expropriation|mining\s+royalt(?:y|ies)|mutapa\s+investment|sovereign\s+wealth|property\s+rights|bilateral\s+investment|ease\s+of\s+doing\s+business|investment\s+climate)\b/i,
  },
  {
    id: 'political',
    label: 'Political Uncertainty',
    shortLabel: 'Political',
    color: '#F87171',
    description:
      'EPU articles referencing elections, ZEC, presidential succession, term-extension debates (2030), constitutional amendments, Parliament impasses, factionalism, cabinet reshuffles, sanctions, or civil unrest.',
    regex:
      /\b(political\s+(?:uncertainty|instability|crisis|risk|tension|turmoil)|elections?|electoral|zec\b|succession|term\s+extension|ed2030|2030\s+agenda|constitution(?:al)?\s+amendment|zanu[- ]?pf|politburo|factional(?:ism)?|cabinet\s+reshuffle|parliament(?:ary)?\s+(?:impasse|dispute|deadlock|bill)|sanctions|zidera|opposition|crackdown|protests?|demonstrations?|regime\s+(?:change|uncertainty)|coup|impeachment)\b/i,
  },
  {
    id: 'regulatory',
    label: 'Regulatory Uncertainty',
    shortLabel: 'Regulatory',
    color: '#2DD4BF',
    description:
      'EPU articles referencing Statutory Instruments (SIs), Government Gazette directives, ZERA, POTRAZ, EMA, PRAZ, licensing rules, municipal by-laws, price controls, or compliance mandates.',
    regex:
      /\b(statutory\s+instrument|\bs\.?i\.?\s*\d{1,4}\b|government\s+gazette|gazetted|regulatory\s+(?:uncertainty|framework|reform|changes?|crackdown|burden|compliance)|regulation|regulations|regulator|zera\b|potraz\b|ema\b|praz\b|braz\b|compulsory\s+licen[cs]ing|licen[cs]e\s+fees?|by-?laws?|price\s+controls?|directive|directives|compliance\s+(?:cost|mandate|rules?)|competition\s+and\s+tariff)\b/i,
  },
]);

const CATEGORY_MAP = new Map(EPU_CATEGORY_DEFINITIONS.map((c) => [c.id, c]));

// Fallback BBD tripartite regexes in case an article lacks a pre-scored is_epu flag
const E_RE = /\b(econom(?:y|ic|ics)|gdp|inflation|business|market|trade|fiscal|monetary|budget|currency|zig|zwg|forex|exchange\s+rate|industry|mining|agriculture|investment|bank(?:ing)?|treasury|revenue|tax|debt)\b/i;
const P_RE = /\b(policy|policies|government|ministry|minister|parliament|legislation|law|bill|act|statutory\s+instrument|gazette|regulation|rbz|reserve\s+bank|treasury|zimra|cabinet|president|municipal|council|zera|potraz|zida|sanctions)\b/i;
const U_RE = /\b(uncertain(?:ty|ties)?|risk|risks|volatil(?:e|ity)|instabilit(?:y|ies)|turmoil|crisis|concern|concerns|fear|fears|doubt|doubts|unpredictab(?:le|ility)|dispute|disputes|impasse|warning|warned|threat|threaten|pressure|shock|shocks|confusion|ambiguity)\b/i;

function safeRound(value, digits = 2) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computePearsonCorrelation(xs, ys) {
  if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length !== ys.length) {
    return { r: null, n: 0 };
  }
  const pairs = [];
  for (let i = 0; i < xs.length; i += 1) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) {
      pairs.push([xs[i], ys[i]]);
    }
  }
  const n = pairs.length;
  if (n < 3) return { r: null, n };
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
  const denom = Math.sqrt(denX * denY);
  if (!Number.isFinite(denom) || denom === 0) return { r: null, n };
  return { r: safeRound(num / denom, 3), n };
}

/**
 * Pure computation of all 8 categorical EPU monthly time series from article rows.
 * Exported directly so unit tests can verify standardization, null preservation,
 * and pairwise lead-lag correlations deterministically without SQLite I/O.
 */
export function computeCategoricalEpuFromRows(rows, options = {}) {
  const minMonthArticles = Number.isFinite(options.minMonthArticles)
    ? Math.max(1, options.minMonthArticles)
    : MIN_MONTH_ARTICLES;

  const byPeriod = new Map();
  let totalArticlesScanned = 0;
  let totalEpuArticles = 0;

  for (const row of rows || []) {
    const period = String(row?.period || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) continue;

    let bucket = byPeriod.get(period);
    if (!bucket) {
      bucket = {
        period,
        total_articles: 0,
        epu_articles: 0,
        outlets: new Set(),
        counts: Object.fromEntries(EPU_CATEGORY_DEFINITIONS.map((c) => [c.id, 0])),
      };
      byPeriod.set(period, bucket);
    }

    bucket.total_articles += 1;
    totalArticlesScanned += 1;
    if (row.source) bucket.outlets.add(String(row.source));

    const textBlob = `${row.title || ''} ${row.text || ''}`;
    const isEpu =
      row.is_epu === 1 ||
      row.is_epu === true ||
      (row.is_epu === undefined && E_RE.test(textBlob) && P_RE.test(textBlob) && U_RE.test(textBlob));

    if (isEpu) {
      bucket.epu_articles += 1;
      bucket.counts.overall += 1;
      totalEpuArticles += 1;

      for (const cat of EPU_CATEGORY_DEFINITIONS) {
        if (!cat.regex) continue;
        if (cat.regex.test(textBlob)) {
          bucket.counts[cat.id] += 1;
        }
      }
    }
  }

  const sortedPeriods = Array.from(byPeriod.keys()).sort();

  // Compute raw rates per 1,000 articles for measured months (>= minMonthArticles)
  const rawRatesByCategory = Object.fromEntries(
    EPU_CATEGORY_DEFINITIONS.map((c) => [c.id, []])
  );

  const interim = sortedPeriods.map((period) => {
    const b = byPeriod.get(period);
    const isMeasured = b.total_articles >= minMonthArticles;
    const rates = {};
    for (const cat of EPU_CATEGORY_DEFINITIONS) {
      if (isMeasured) {
        const rate = (b.counts[cat.id] / b.total_articles) * 1000;
        rates[cat.id] = rate;
        rawRatesByCategory[cat.id].push(rate);
      } else {
        rates[cat.id] = null;
      }
    }
    return {
      period,
      total_articles: b.total_articles,
      epu_articles: b.epu_articles,
      outlet_count: b.outlets.size,
      is_measured: isMeasured,
      counts: b.counts,
      rates,
    };
  });

  // Standardize each category to Mean = 100 across measured months (policyuncertainty.com BBD convention)
  const meanRateByCategory = {};
  for (const cat of EPU_CATEGORY_DEFINITIONS) {
    const vals = rawRatesByCategory[cat.id];
    const mean = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    meanRateByCategory[cat.id] = mean;
  }

  const monthly = interim.map((m, idx) => {
    const indices = {};
    const ma3 = {};
    const shares = {};

    for (const cat of EPU_CATEGORY_DEFINITIONS) {
      const meanRate = meanRateByCategory[cat.id];
      if (!m.is_measured || meanRate <= 0) {
        indices[cat.id] = null;
      } else {
        indices[cat.id] = safeRound((m.rates[cat.id] / meanRate) * 100, 2);
      }
      shares[cat.id] =
        m.epu_articles > 0 ? safeRound((m.counts[cat.id] / m.epu_articles) * 100, 1) : null;
    }

    return {
      period: m.period,
      total_articles: m.total_articles,
      epu_articles: m.epu_articles,
      outlet_count: m.outlet_count,
      is_measured: m.is_measured,
      counts: m.counts,
      indices,
      ma3,
      shares,
      _idx: idx,
    };
  });

  // Compute 3-month trailing moving averages strictly over available measured points
  for (let i = 0; i < monthly.length; i += 1) {
    for (const cat of EPU_CATEGORY_DEFINITIONS) {
      const win = [];
      for (let j = Math.max(0, i - 2); j <= i; j += 1) {
        const v = monthly[j].indices[cat.id];
        if (Number.isFinite(v)) win.push(v);
      }
      monthly[i].ma3[cat.id] = win.length > 0 ? safeRound(win.reduce((s, v) => s + v, 0) / win.length, 2) : null;
    }
    delete monthly[i]._idx;
  }

  const measuredRows = monthly.filter((m) => m.is_measured);
  const latestMeasured = measuredRows[measuredRows.length - 1] || null;
  const prevMeasured = measuredRows.length >= 2 ? measuredRows[measuredRows.length - 2] : null;

  const categories = EPU_CATEGORY_DEFINITIONS.map((cat) => {
    const latestVal = latestMeasured ? latestMeasured.indices[cat.id] : null;
    const prevVal = prevMeasured ? prevMeasured.indices[cat.id] : null;
    const momDelta =
      Number.isFinite(latestVal) && Number.isFinite(prevVal)
        ? safeRound(latestVal - prevVal, 2)
        : null;
    const totalMatches = monthly.reduce((s, m) => s + (m.counts[cat.id] || 0), 0);
    const measuredSeries = measuredRows
      .map((m) => ({ period: m.period, value: m.indices[cat.id] }))
      .filter((p) => Number.isFinite(p.value));
    const peak = measuredSeries.reduce(
      (best, cur) => (!best || cur.value > best.value ? cur : best),
      null
    );

    return {
      id: cat.id,
      label: cat.label,
      shortLabel: cat.shortLabel,
      color: cat.color,
      description: cat.description,
      latestPeriod: latestMeasured?.period || null,
      latestIndex: latestVal,
      latestMa3: latestMeasured ? latestMeasured.ma3[cat.id] : null,
      latestCount: latestMeasured ? latestMeasured.counts[cat.id] : 0,
      latestShareOfEpuPct: latestMeasured ? latestMeasured.shares[cat.id] : null,
      momDelta,
      totalMatches,
      peakPeriod: peak?.period || null,
      peakIndex: peak?.value ?? null,
    };
  });

  return {
    available: measuredRows.length > 0,
    methodology: 'Baker–Bloom–Davis (2016) Categorical EPU · Mean = 100 across measured months',
    minMonthArticles,
    totalArticlesScanned,
    totalEpuArticles,
    totalPeriods: monthly.length,
    measuredMonths: measuredRows.length,
    latestPeriod: latestMeasured?.period || null,
    categories,
    monthly,
  };
}

/**
 * Compute contemporaneous and 1-month lead-lag correlations between any two EPU categories.
 */
export function compareEpuCategories(report, seriesA = 'political', seriesB = 'exchange_rate') {
  const idA = CATEGORY_MAP.has(seriesA) ? seriesA : 'political';
  const idB = CATEGORY_MAP.has(seriesB) ? seriesB : 'exchange_rate';
  const measured = (report?.monthly || []).filter(
    (m) => m.is_measured && Number.isFinite(m.indices?.[idA]) && Number.isFinite(m.indices?.[idB])
  );

  const valsA = measured.map((m) => m.indices[idA]);
  const valsB = measured.map((m) => m.indices[idB]);
  const sameMonth = computePearsonCorrelation(valsA, valsB);

  // 1-month lead: A(t-1) vs B(t) strictly on consecutive calendar months
  const leadA = [];
  const lagB = [];
  for (let i = 1; i < measured.length; i += 1) {
    const prev = measured[i - 1];
    const cur = measured[i];
    const [py, pm] = prev.period.split('-').map(Number);
    const [cy, cm] = cur.period.split('-').map(Number);
    const monthDiff = (cy - py) * 12 + (cm - pm);
    if (monthDiff === 1) {
      leadA.push(prev.indices[idA]);
      lagB.push(cur.indices[idB]);
    }
  }
  const leadOneMonth = computePearsonCorrelation(leadA, lagB);

  // Peak joint spike month (highest mean of both indices)
  let peakJoint = null;
  for (const m of measured) {
    const avg = (m.indices[idA] + m.indices[idB]) / 2;
    if (!peakJoint || avg > peakJoint.avg) {
      peakJoint = {
        period: m.period,
        valueA: m.indices[idA],
        valueB: m.indices[idB],
        avg: safeRound(avg, 2),
      };
    }
  }

  const metaA = CATEGORY_MAP.get(idA);
  const metaB = CATEGORY_MAP.get(idB);
  return {
    seriesA: { id: idA, label: metaA.label, shortLabel: metaA.shortLabel, color: metaA.color },
    seriesB: { id: idB, label: metaB.label, shortLabel: metaB.shortLabel, color: metaB.color },
    sameMonthCorrelation: sameMonth.r,
    sameMonthObservations: sameMonth.n,
    leadOneMonthCorrelation: leadOneMonth.r,
    leadOneMonthObservations: leadOneMonth.n,
    peakJointMonth: peakJoint,
  };
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Format categorical EPU series as clean research-ready CSV (compatible with Stata, R, Python, Excel).
 */
export function formatCategoricalEpuCsv(report, selectedIds = null) {
  const validIds = Array.isArray(selectedIds) && selectedIds.length > 0
    ? selectedIds.filter((id) => CATEGORY_MAP.has(id))
    : EPU_CATEGORY_DEFINITIONS.map((c) => c.id);
  const ids = validIds.length > 0 ? validIds : EPU_CATEGORY_DEFINITIONS.map((c) => c.id);

  const headers = [
    'period',
    'total_articles',
    'epu_articles',
    ...ids.map((id) => `${id}_index`),
    ...ids.map((id) => `${id}_count`),
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of report?.monthly || []) {
    if (!row.is_measured) continue;
    const cells = [
      row.period,
      row.total_articles,
      row.epu_articles,
      ...ids.map((id) => (row.indices?.[id] !== null && row.indices?.[id] !== undefined ? row.indices[id] : '')),
      ...ids.map((id) => row.counts?.[id] ?? 0),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

let cachedReport = null;
let cachedAt = 0;
let cachedDbPath = '';

export function readCategoricalEpuReport({
  dbPath,
  forceRefresh = false,
  cacheTtlMs = 60 * 1000,
  seriesA = 'political',
  seriesB = 'exchange_rate',
} = {}) {
  const now = Date.now();
  let baseReport = cachedReport;

  if (!forceRefresh && baseReport && cachedDbPath === dbPath && now - cachedAt < cacheTtlMs) {
    return {
      ...baseReport,
      comparison: compareEpuCategories(baseReport, seriesA, seriesB),
    };
  }

  let rows = [];
  let corpusSource = 'unavailable';

  if (dbPath && existsSync(dbPath)) {
    try {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try {
        try {
          db.exec('PRAGMA busy_timeout = 3000;');
        } catch {
          // Ignore pragma warnings on read-only handles
        }
        const stmt = db.prepare('SELECT source, period, title, text, is_epu FROM articles');
        rows = stmt.all();
        corpusSource = 'epu_articles.sqlite3';
      } finally {
        db.close();
      }
    } catch (err) {
      if (cachedReport && cachedDbPath === dbPath) {
        return {
          ...cachedReport,
          staleFallback: true,
          comparison: compareEpuCategories(cachedReport, seriesA, seriesB),
        };
      }
      return {
        available: false,
        error: `Could not read EPU SQLite archive: ${err?.message || err}`,
        categories: EPU_CATEGORY_DEFINITIONS.map((c) => ({
          id: c.id,
          label: c.label,
          shortLabel: c.shortLabel,
          color: c.color,
          description: c.description,
          latestIndex: null,
        })),
        monthly: [],
      };
    }
  }

  baseReport = {
    ...computeCategoricalEpuFromRows(rows),
    corpusSource,
    updatedAt: new Date().toISOString(),
  };

  cachedReport = baseReport;
  cachedAt = now;
  cachedDbPath = dbPath || '';

  return {
    ...baseReport,
    comparison: compareEpuCategories(baseReport, seriesA, seriesB),
  };
}
