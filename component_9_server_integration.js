/**
 * Component 9 Integration Layer - server.js endpoint
 *
 * Pure Node.js empirical collector & spatio-temporal diagnostics engine for
 * KUVHURA Component 9 (All-Ministries Public Policy, Administration & Local Government).
 *
 * Mirrors component_9_public_policy_admin.py and component_9_spatiotemporal_diagnostics.py
 * without requiring Python third-party packages (requests/bs4) on Node-only runtimes,
 * and strictly preserves empirical data lineage (zero synthetic/random values).
 */

import crypto from 'node:crypto';

const USER_AGENT = 'Mozilla/5.0 (compatible; KUVHURA-Observatory-Telemetry/1.1; +https://kuvhura.org)';
const VERITAS_TIMEOUT_MS = 4500;
const FEED_TIMEOUT_MS = 10000;
const MAX_HISTORY = 30;
const EWMA_ALPHA = 0.2;
const DEFAULT_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

export const VERITAS_SI_URL = 'https://www.veritaszim.net/statutoryinst';
export const VERITAS_BILLS_URL = 'https://www.veritaszim.net/bills';
export const GOOGLE_NEWS_STATUTORY_RSS_URL =
  'https://news.google.com/rss/search?q=%22Statutory+Instrument%22+OR+%22Government+Gazette%22+OR+Parliament+Bill+Zimbabwe&hl=en-ZW&gl=ZW&ceid=ZW:en';
export const GOOGLE_NEWS_MINISTRY_POLICY_RSS_URL =
  'https://news.google.com/rss/search?q=Zimbabwe+Ministry+policy+OR+%22Local+Government%22+OR+%22Auditor+General%22+OR+devolution&hl=en-ZW&gl=ZW&ceid=ZW:en';

export const MINISTRY_CATALOG = [
  [
    'Health and Child Care',
    [
      'health', 'hospital', 'clinic', 'medical', 'pharmaceutical', 'medicine',
      'public health', 'epidemic', 'disease', 'cholera', 'malaria', 'mohcc', 'natpharm',
    ],
  ],
  [
    'Primary and Secondary Education',
    [
      'primary and secondary education', 'basic education', 'school', 'schools',
      'zimsec', 'teacher', 'teachers', 'curriculum', 'tuition', 'examination',
    ],
  ],
  [
    'Higher and Tertiary Education, Innovation, Science and Technology',
    [
      'higher and tertiary', 'tertiary education', 'university', 'universities',
      'polytechnic', 'college', 'hexco', 'zimche', 'innovation', 'science and technology',
    ],
  ],
  [
    'Local Government, Public Works and National Housing',
    [
      'local government', 'rural district council', 'urban council', 'municipality',
      'city of harare', 'city of bulawayo', 'devolution', 'by-law', 'by-laws',
      'tariff', 'public works', 'housing', 'mlgpw', 'council', 'mayor', 'vending',
    ],
  ],
  [
    'Finance, Economic Development and Investment Promotion',
    [
      'finance', 'treasury', 'budget', 'tax', 'imtt', 'paye', 'customs', 'zimra',
      'reserve bank', 'rbz', 'zig', 'monetary', 'public debt', 'procurement', 'praz',
    ],
  ],
  [
    'Lands, Agriculture, Fisheries, Water and Rural Development',
    [
      'agriculture', 'agricultural', 'farming', 'farmer', 'cereal', 'grain', 'gmb',
      'livestock', 'veterinary', 'irrigation', 'water', 'dam', 'lands', 'fisheries',
      'rural development', 'zimlac', 'zimvac',
    ],
  ],
  [
    'Mines and Mining Development',
    [
      'mines and mining', 'mining', 'mineral', 'minerals', 'gold', 'platinum',
      'nickel', 'lithium', 'emrlo', 'claim', 'prospecting',
    ],
  ],
  [
    'Energy and Power Development',
    [
      'energy and power', 'electricity', 'zesa', 'zwpc', 'power', 'grid',
      'fuel', 'petroleum', 'zera', 'solar',
    ],
  ],
  [
    'Transport and Infrastructural Development',
    [
      'transport', 'roads', 'road', 'zinara', 'railway', 'aviation',
      'airport', 'border post', 'infrastructure',
    ],
  ],
  [
    'Public Service, Labour and Social Welfare',
    [
      'public service', 'civil service', 'labour', 'labor', 'employment',
      'wage', 'wages', 'pension', 'nssa', 'social welfare', 'social protection',
    ],
  ],
  [
    'Environment, Climate and Wildlife',
    [
      'environment', 'environmental', 'ema', 'climate', 'carbon',
      'wildlife', 'forestry', 'pollution', 'wetland',
    ],
  ],
  [
    'Justice, Legal and Parliamentary Affairs',
    [
      'justice', 'legal', 'parliamentary legal committee', 'plc', 'court',
      'courts', 'constitution', 'constitutional', 'attorney-general', 'judiciary',
    ],
  ],
  [
    'Home Affairs and Cultural Heritage',
    [
      'home affairs', 'police', 'zrp', 'immigration', 'passport',
      'civil registry', 'cultural heritage',
    ],
  ],
  [
    'Defence',
    ['defence', 'defense', 'zdf', 'military', 'armed forces'],
  ],
  [
    'Foreign Affairs and International Trade',
    [
      'foreign affairs', 'international trade', 'diplomatic', 'embassy',
      'trade agreement', 'export', 'tariff schedule',
    ],
  ],
  [
    'Information, Publicity and Broadcasting Services',
    ['information', 'broadcasting', 'media', 'zbc', 'press', 'publicity'],
  ],
  [
    'Information Communication Technology, Postal and Courier Services',
    [
      'information communication technology', 'ict', 'postal', 'courier',
      'telecommunications', 'potraz', 'cyber', 'digital', 'data costs', 'ai charter',
    ],
  ],
  [
    'Industry and Commerce',
    [
      'industry and commerce', 'manufacturing', 'industrial', 'commerce',
      'retail', 'import licence', 'import license', 'consumer',
    ],
  ],
  [
    'Tourism and Hospitality Industry',
    ['tourism', 'hospitality', 'parks and wildlife'],
  ],
  [
    'Youth, Sport, Arts and Recreation',
    ['youth', 'sport', 'sports', 'arts', 'recreation', 'culture'],
  ],
  [
    'Women Affairs, Community, Small and Medium Enterprises Development',
    [
      'women affairs', 'gender', 'small and medium enterprises',
      'sme', 'smes', 'community development',
    ],
  ],
  [
    'Veterans of the Liberation Struggle Affairs',
    ['veterans', 'liberation struggle'],
  ],
];

// In-memory cache for Component 9
const COMPONENT_9_CACHE = {
  policyIndicators: null,
  diagnostics: [],
  diagnosticsSummary: null,
  ministryStats: [],
  anomalies: [],
  sources: null,
  stochasticStream: null,
  lastUpdateTime: null,
  updateInterval: DEFAULT_UPDATE_INTERVAL_MS,
  inFlightUpdate: null,
};

function makeRecordId(...parts) {
  const digest = crypto
    .createHash('sha256')
    .update(parts.join('::'), 'utf8')
    .digest('hex')
    .slice(0, 12);
  return `pol_admin_${digest}`;
}

function decodeHtmlEntities(input) {
  if (!input) return '';
  return String(input)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyMinistry(text) {
  const lowered = String(text || '').toLowerCase();
  let bestMinistry = 'Cross-Ministry / Unspecified';
  let bestHits = 0;

  for (const [ministryName, keywords] of MINISTRY_CATALOG) {
    let hits = 0;
    for (const kw of keywords) {
      if (lowered.includes(kw)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestMinistry = ministryName;
    }
  }
  return bestMinistry;
}

export function parseVeritasHtml(html, baseUrl, itemKind, fetchedAt) {
  if (!html) return [];
  const items = [];
  const seen = new Set();
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRe.exec(html)) !== null) {
    const rawHref = (match[1] || '').trim();
    const title = decodeHtmlEntities((match[2] || '').replace(/<[^>]+>/g, ' '));
    if (!title || title.length < 10) continue;

    const lowered = title.toLowerCase();
    const isMatch =
      itemKind === 'si'
        ? /\bsi\s*\d+|\bstatutory instrument\b|\bgazette\b/i.test(lowered)
        : /\bbill\b|\bh\.b\.|\bs\.b\.|\bact\b/i.test(lowered);

    const matchedMinistry = classifyMinistry(title);
    if (!isMatch && matchedMinistry === 'Cross-Ministry / Unspecified') continue;

    let fullUrl = rawHref;
    try {
      fullUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      fullUrl = rawHref;
    }
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    items.push({
      kind: itemKind,
      title,
      url: fullUrl,
      ministry: matchedMinistry,
      captured_at: fetchedAt,
      source: 'Veritas Zimbabwe',
    });

    if (items.length >= 60) break;
  }

  return items;
}

export function parseRssItems(xml, itemKind, sourceLabel, fetchedAt) {
  if (!xml) return [];
  const items = [];
  const seen = new Set();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;

  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1] || '';
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);

    const title = decodeHtmlEntities(titleMatch ? titleMatch[1] : '');
    const url = decodeHtmlEntities(linkMatch ? linkMatch[1] : '');
    const publishedAt = decodeHtmlEntities(pubDateMatch ? pubDateMatch[1] : '');

    if (!title || title.length < 10) continue;
    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      kind: itemKind,
      title,
      url,
      published_at: publishedAt || null,
      ministry: classifyMinistry(title),
      captured_at: fetchedAt,
      source: sourceLabel,
    });

    if (items.length >= 100) break;
  }

  return items;
}

async function fetchTextSafe(url, timeoutMs, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, text: null, error: `HTTP ${response.status}` };
    }
    const text = await response.text();
    return { ok: true, status: response.status, text, error: null };
  } catch (error) {
    return { ok: false, status: null, text: null, error: error?.message || 'fetch failed' };
  }
}

export function updateStochasticStream(existingStream, rawValue, timestamp) {
  const history = Array.isArray(existingStream?.history) ? [...existingStream.history] : [];
  history.push({ timestamp, value: Number(rawValue.toFixed(4)) });
  const trimmedHistory = history.slice(-MAX_HISTORY);

  const values = trimmedHistory.map((pt) => pt.value);
  const prevSmoothed =
    typeof existingStream?.smoothed === 'number' ? existingStream.smoothed : rawValue;
  const smoothed =
    values.length === 1 ? rawValue : EWMA_ALPHA * rawValue + (1 - EWMA_ALPHA) * prevSmoothed;

  const window = values.slice(-10);
  let std10 = 0;
  if (window.length >= 2) {
    const meanW = window.reduce((acc, x) => acc + x, 0) / window.length;
    const variance =
      window.reduce((acc, x) => acc + (x - meanW) ** 2, 0) / (window.length - 1);
    std10 = Math.sqrt(variance);
  }

  let regime = 'Contained';
  if (rawValue >= 70) regime = 'Acute Stress';
  else if (rawValue >= 45) regime = 'Elevated Friction';

  return {
    raw: Number(rawValue.toFixed(2)),
    smoothed: Number(smoothed.toFixed(2)),
    volatility_std_10: Number(std10.toFixed(2)),
    regime,
    sample_count: values.length,
    updated_at: timestamp,
    history: trimmedHistory,
  };
}

export function computeCrossMinistryFrictionScore({
  totalInstrumentSignals,
  activeMinistriesCount,
  devolutionDisbursementRatio = null,
  unapprovedCouncilBudgets = null,
  auditQualifiedCouncilsPct = null,
}) {
  let score = 25.0;
  score += Math.min(totalInstrumentSignals * 1.5, 20.0);
  score += Math.min(activeMinistriesCount * 1.5, 15.0);

  if (typeof devolutionDisbursementRatio === 'number' && Number.isFinite(devolutionDisbursementRatio)) {
    const clamped = Math.max(0.0, Math.min(1.0, devolutionDisbursementRatio));
    score += Math.max(0.0, 1.0 - clamped) * 15.0;
  }

  if (typeof unapprovedCouncilBudgets === 'number' && Number.isFinite(unapprovedCouncilBudgets)) {
    score += Math.min(unapprovedCouncilBudgets * 1.25, 10.0);
  }

  if (typeof auditQualifiedCouncilsPct === 'number' && Number.isFinite(auditQualifiedCouncilsPct)) {
    const clampedPct = Math.max(0.0, Math.min(100.0, auditQualifiedCouncilsPct));
    score += (clampedPct / 100.0) * 15.0;
  }

  return Number(Math.min(100.0, Math.max(0.0, score)).toFixed(2));
}

/**
 * Deterministic spatio-temporal diagnostics mirroring component_9_spatiotemporal_diagnostics.py
 * - Groups numeric values by indicator
 * - Computes population mean & std (std || 1.0)
 * - Flags anomalies where |z_score| >= 1.5
 * - Flags missing data where status in ('no_reported_quantity', 'source_unavailable')
 */
export function buildSpatioTemporalDiagnostics(records) {
  const byIndicator = new Map();
  for (const r of records) {
    const val = r?.value;
    if (typeof val === 'number' && Number.isFinite(val)) {
      const list = byIndicator.get(r.indicator) || [];
      list.push(val);
      byIndicator.set(r.indicator, list);
    }
  }

  const stats = new Map();
  for (const [indicator, vals] of byIndicator.entries()) {
    const mean = vals.reduce((acc, x) => acc + x, 0) / vals.length;
    const variance = vals.reduce((acc, x) => acc + (x - mean) ** 2, 0) / vals.length;
    const std = Math.sqrt(variance) || 1.0;
    stats.set(indicator, { mean, std });
  }

  return records.map((r) => {
    const val = r?.value;
    const indicatorStats = stats.get(r.indicator);
    let zScore = null;

    if (typeof val === 'number' && Number.isFinite(val) && indicatorStats) {
      zScore = Number(((val - indicatorStats.mean) / indicatorStats.std).toFixed(2));
    }

    const anomalyFlag = zScore !== null && Math.abs(zScore) >= 1.5;
    const missingDataFlag =
      r.status === 'no_reported_quantity' || r.status === 'source_unavailable';
    const spaceTimeKey = `${r.ministry}|${r.locality}|${r.period}|${r.fetched_at}`;

    return {
      ...r,
      z_score: zScore,
      anomaly_flag: anomalyFlag,
      missing_data_flag: missingDataFlag,
      space_time_key: spaceTimeKey,
    };
  });
}

export function groupDiagnosticsByMinistry(diagnostics) {
  const grouped = new Map();

  for (const record of diagnostics) {
    const ministry = record.ministry || 'Unknown';
    if (!grouped.has(ministry)) {
      grouped.set(ministry, {
        ministry,
        recordCount: 0,
        signalCount: 0,
        anomalyCount: 0,
        missingDataCount: 0,
        zScores: [],
        avgZScore: 0,
        recentItems: [],
      });
    }

    const entry = grouped.get(ministry);
    entry.recordCount += 1;
    if (
      record.unit === 'count' &&
      typeof record.value === 'number' &&
      Number.isFinite(record.value)
    ) {
      entry.signalCount += record.value;
    }
    if (record.anomaly_flag) entry.anomalyCount += 1;
    if (record.missing_data_flag) entry.missingDataCount += 1;
    if (typeof record.z_score === 'number' && Number.isFinite(record.z_score)) {
      entry.zScores.push(record.z_score);
    }
    if (Array.isArray(record.metadata?.recent_items) && record.metadata.recent_items.length > 0) {
      entry.recentItems.push(...record.metadata.recent_items.slice(0, 3));
    }
  }

  return Array.from(grouped.values())
    .map((entry) => {
      const avgZScore =
        entry.zScores.length > 0
          ? Number(
              (entry.zScores.reduce((acc, z) => acc + z, 0) / entry.zScores.length).toFixed(2)
            )
          : 0;
      return {
        ministry: entry.ministry,
        recordCount: entry.recordCount,
        signalCount: entry.signalCount,
        anomalyCount: entry.anomalyCount,
        missingDataCount: entry.missingDataCount,
        avgZScore,
        recentItems: entry.recentItems.slice(0, 3),
      };
    })
    .sort((a, b) => {
      if (b.anomalyCount !== a.anomalyCount) return b.anomalyCount - a.anomalyCount;
      if (b.signalCount !== a.signalCount) return b.signalCount - a.signalCount;
      return a.ministry.localeCompare(b.ministry);
    });
}

export function summarizeDiagnostics(diagnostics, timestamp) {
  const totalRecords = diagnostics.length;
  const anomalyRecords = diagnostics.filter((r) => r.anomaly_flag).length;
  const missingRecords = diagnostics.filter((r) => r.missing_data_flag).length;
  const numericRecords = diagnostics.filter((r) => r.z_score !== null).length;

  const anomaliesByMinistry = {};
  const missingByStatus = {};

  for (const r of diagnostics) {
    if (r.anomaly_flag) {
      const m = r.ministry || 'Unknown';
      anomaliesByMinistry[m] = (anomaliesByMinistry[m] || 0) + 1;
    }
    if (r.missing_data_flag) {
      const s = r.status || 'unknown';
      missingByStatus[s] = (missingByStatus[s] || 0) + 1;
    }
  }

  return {
    total_records: totalRecords,
    anomaly_count: anomalyRecords,
    anomaly_pct: totalRecords > 0 ? Number(((100 * anomalyRecords) / totalRecords).toFixed(2)) : 0,
    missing_count: missingRecords,
    missing_pct: totalRecords > 0 ? Number(((100 * missingRecords) / totalRecords).toFixed(2)) : 0,
    numeric_records: numericRecords,
    anomalies_by_ministry: anomaliesByMinistry,
    missing_by_status: missingByStatus,
    timestamp: timestamp || new Date().toISOString(),
  };
}

/**
 * Collect real live Component 9 policy/admin telemetry across Zimbabwe's ministries.
 * Accepts optional dependency overrides (`fetchImpl`, `now`, anchors) for deterministic testing.
 */
export async function collectComponent9Telemetry(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || new Date().toISOString();
  const periodYm = now.slice(0, 7);
  const existingStream = options.existingStream || COMPONENT_9_CACHE.stochasticStream;
  const treasuryDevolutionAnchor = options.treasuryDevolutionAnchor || null;
  const oagAuditAnchor = options.oagAuditAnchor || null;
  const ministryAnchors = options.ministryAnchors || {};

  // Fetch Veritas Zimbabwe (direct primary source) + live Google News ZW statutory & ministry feeds in parallel
  const [veritasSiRes, veritasBillsRes, rssStatutoryRes, rssMinistryRes] = await Promise.all([
    fetchTextSafe(VERITAS_SI_URL, VERITAS_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(VERITAS_BILLS_URL, VERITAS_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(GOOGLE_NEWS_STATUTORY_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
    fetchTextSafe(GOOGLE_NEWS_MINISTRY_POLICY_RSS_URL, FEED_TIMEOUT_MS, fetchImpl),
  ]);

  const veritasSiItems = veritasSiRes.ok
    ? parseVeritasHtml(veritasSiRes.text, VERITAS_SI_URL, 'si', now)
    : [];
  const veritasBillItems = veritasBillsRes.ok
    ? parseVeritasHtml(veritasBillsRes.text, VERITAS_BILLS_URL, 'bill', now)
    : [];
  const rssStatutoryItems = rssStatutoryRes.ok
    ? parseRssItems(rssStatutoryRes.text, 'statutory_news', 'Google News ZW Statutory & Bills RSS', now)
    : [];
  const rssMinistryItems = rssMinistryRes.ok
    ? parseRssItems(rssMinistryRes.text, 'ministry_policy', 'Google News ZW Ministry Policy RSS', now)
    : [];

  const veritasReachable = veritasSiRes.ok || veritasBillsRes.ok;
  const rssReachable = rssStatutoryRes.ok || rssMinistryRes.ok;
  const anyFeedReachable = veritasReachable || rssReachable;

  // Deduplicate combined empirical items by normalized title
  const dedupedItems = [];
  const seenTitles = new Set();
  for (const item of [
    ...veritasSiItems,
    ...veritasBillItems,
    ...rssStatutoryItems,
    ...rssMinistryItems,
  ]) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    dedupedItems.push(item);
  }

  const countsByMinistry = new Map();
  for (const [ministryName] of MINISTRY_CATALOG) {
    countsByMinistry.set(ministryName, []);
  }
  countsByMinistry.set('Cross-Ministry / Unspecified', []);

  for (const item of dedupedItems) {
    const bucket = countsByMinistry.get(item.ministry) || [];
    bucket.push(item);
    countsByMinistry.set(item.ministry, bucket);
  }

  const primarySourceName = veritasReachable
    ? rssReachable
      ? 'Veritas Zimbabwe + Google News ZW Statutory & Ministry RSS'
      : 'Veritas Zimbabwe Statutory Instruments & Bills Trackers'
    : rssReachable
      ? 'Google News ZW Statutory Instruments, Bills & Ministry Policy RSS'
      : 'Veritas Zimbabwe & Google News ZW Policy Feeds (Unavailable)';

  const primarySourceUrl = veritasReachable ? VERITAS_SI_URL : GOOGLE_NEWS_STATUTORY_RSS_URL;
  const primaryLineage = veritasReachable ? 'Measured Directly' : 'Proxy / Estimate';

  const records = [];

  // 1. Per-Ministry Statutory, Bill & Policy Signal Counts
  for (const [ministryName, matchedItems] of countsByMinistry.entries()) {
    const anchor = ministryAnchors[ministryName] || {};
    const recordId = makeRecordId('ministry_signal', ministryName, periodYm);
    records.push({
      id: recordId,
      record_id: recordId,
      module: 'component_9_public_policy_admin',
      ministry: ministryName,
      indicator: 'Tracked Statutory Instruments, Bills & Policy Signals (Ministry-Mapped)',
      locality: anchor.locality || 'National / Sub-National',
      period: periodYm,
      cadence: 'live_weekly',
      lineage: primaryLineage,
      status: anyFeedReachable ? 'live' : 'source_unavailable',
      value: anyFeedReachable ? matchedItems.length : null,
      unit: 'count',
      source_name: primarySourceName,
      source_url: primarySourceUrl,
      fetched_at: now,
      analytical_note: anyFeedReachable
        ? `${matchedItems.length} empirical statutory/bill/policy items mapped to ${ministryName}.`
        : `All live statutory and ministry policy feeds were unavailable during fetch for ${ministryName}.`,
      metadata: {
        recent_items: matchedItems.slice(0, 5),
        sector_note: anchor.note || null,
      },
    });
  }

  // 2. Periodic Local Government & Intergovernmental Fiscal Anchors (strict null when absent)
  const devRatio =
    typeof treasuryDevolutionAnchor?.disbursement_ratio === 'number'
      ? treasuryDevolutionAnchor.disbursement_ratio
      : null;
  const devRecordId = makeRecordId('treasury_devolution_ratio', periodYm);
  records.push({
    id: devRecordId,
    record_id: devRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Finance, Economic Development and Investment Promotion',
    indicator: 'Devolution Transfer Execution Ratio (Disbursed vs. Budgeted)',
    locality: 'Provinces & 92 Local Authorities',
    period: treasuryDevolutionAnchor?.period || '2026 Budget / Quarterly',
    cadence: 'quarterly',
    lineage: devRatio !== null ? 'Measured Directly' : 'Proxy / Estimate',
    status: devRatio !== null ? 'cached' : 'no_reported_quantity',
    value: devRatio,
    unit: 'ratio_0_1',
    source_name:
      treasuryDevolutionAnchor?.source_name || 'Ministry of Finance Quarterly Treasury Bulletin',
    source_url: 'https://www.zimtreasury.gov.zw',
    fetched_at: now,
    analytical_note:
      devRatio !== null
        ? 'Tracks actual Treasury devolution releases against statutory/budgeted allocations.'
        : 'No reported disbursement quantity ingested; preserved as null rather than imputed.',
    metadata: {},
  });

  const qualifiedPct =
    typeof oagAuditAnchor?.qualified_or_adverse_pct === 'number'
      ? oagAuditAnchor.qualified_or_adverse_pct
      : null;
  const unapprovedBudgets =
    typeof oagAuditAnchor?.unapproved_council_budgets === 'number'
      ? oagAuditAnchor.unapproved_council_budgets
      : null;
  const oagRecordId = makeRecordId('oag_local_authorities_audit', periodYm);
  records.push({
    id: oagRecordId,
    record_id: oagRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Local Government, Public Works and National Housing',
    indicator: 'Local Authorities Qualified/Adverse Audit Share',
    locality: 'Urban & Rural District Councils (92)',
    period: oagAuditAnchor?.period || 'Latest OAG Local Authorities Report',
    cadence: 'annual',
    lineage: qualifiedPct !== null ? 'Measured Directly' : 'Proxy / Estimate',
    status: qualifiedPct !== null ? 'cached' : 'no_reported_quantity',
    value: qualifiedPct,
    unit: 'pct',
    source_name: 'Office of the Auditor-General Zimbabwe',
    source_url: 'https://www.auditorgeneral.gov.zw',
    fetched_at: now,
    analytical_note:
      qualifiedPct !== null
        ? 'Share of audited local authorities with qualified, adverse, or disclaimed opinions.'
        : 'No structured OAG table ingested yet; preserved as null rather than imputed.',
    metadata: {},
  });

  // 3. Derived Cross-Ministry & Local Government Friction Score
  const activeMinistries = Array.from(countsByMinistry.values()).filter(
    (items) => items.length > 0
  ).length;
  const frictionScore = computeCrossMinistryFrictionScore({
    totalInstrumentSignals: dedupedItems.length,
    activeMinistriesCount: activeMinistries,
    devolutionDisbursementRatio: devRatio,
    unapprovedCouncilBudgets: unapprovedBudgets,
    auditQualifiedCouncilsPct: qualifiedPct,
  });

  const frictionRecordId = makeRecordId('cross_ministry_admin_friction', periodYm);
  records.push({
    id: frictionRecordId,
    record_id: frictionRecordId,
    module: 'component_9_public_policy_admin',
    ministry: 'Cross-Ministry / Unspecified',
    indicator: 'Cross-Ministry Policy, Administration & Local Gov Friction',
    locality: 'National / Sub-National Governance Layer',
    period: periodYm,
    cadence: 'live_weekly',
    lineage: 'Conceptual / Analytical Bucket',
    status: anyFeedReachable ? 'live' : 'cached',
    value: frictionScore,
    unit: 'score_0_100',
    source_name: 'KUVHURA Multi-Ministry & Local Gov Model',
    source_url: primarySourceUrl,
    fetched_at: now,
    analytical_note:
      'Analytical bucket combining ministry-mapped statutory/bill/policy signals, active ministry breadth, devolution transfer ratios, council budget delays, and OAG audit flags.',
    metadata: { active_ministries_count: activeMinistries },
  });

  const updatedStream = updateStochasticStream(existingStream, frictionScore, now);
  const diagnostics = buildSpatioTemporalDiagnostics(records);
  const ministryStats = groupDiagnosticsByMinistry(diagnostics);
  const diagnosticsSummary = summarizeDiagnostics(diagnostics, now);
  const anomalies = diagnostics.filter((d) => d.anomaly_flag);

  const sources = {
    veritas_si: { ok: veritasSiRes.ok, count: veritasSiItems.length, error: veritasSiRes.error },
    veritas_bills: {
      ok: veritasBillsRes.ok,
      count: veritasBillItems.length,
      error: veritasBillsRes.error,
    },
    google_news_statutory: {
      ok: rssStatutoryRes.ok,
      count: rssStatutoryItems.length,
      error: rssStatutoryRes.error,
    },
    google_news_ministry_policy: {
      ok: rssMinistryRes.ok,
      count: rssMinistryItems.length,
      error: rssMinistryRes.error,
    },
    primary_source: primarySourceName,
    lineage: primaryLineage,
  };

  return {
    module_id: 'component_9_public_policy_admin',
    title: 'Public Policy, Administration & Local Government (All Ministries)',
    updated_at: now,
    summary: {
      total_tracked_instruments_and_bills: dedupedItems.length,
      ministries_with_active_signals: activeMinistries,
      total_cataloged_ministries: MINISTRY_CATALOG.length,
    },
    records,
    diagnostics,
    diagnosticsSummary,
    ministryStats,
    anomalies,
    sources,
    stochastic_stream: {
      cross_ministry_admin_friction: updatedStream,
    },
  };
}

/**
 * Refresh Component 9 in-memory cache with in-flight deduplication.
 */
export async function updateComponent9Cache(options = {}) {
  if (COMPONENT_9_CACHE.inFlightUpdate) {
    return COMPONENT_9_CACHE.inFlightUpdate;
  }

  const task = (async () => {
    try {
      const result = await collectComponent9Telemetry({
        ...options,
        existingStream: COMPONENT_9_CACHE.stochasticStream,
      });

      COMPONENT_9_CACHE.policyIndicators = {
        module_id: result.module_id,
        title: result.title,
        updated_at: result.updated_at,
        summary: result.summary,
        records: result.records,
        stochastic_stream: result.stochastic_stream,
      };
      COMPONENT_9_CACHE.diagnostics = result.diagnostics;
      COMPONENT_9_CACHE.diagnosticsSummary = result.diagnosticsSummary;
      COMPONENT_9_CACHE.ministryStats = result.ministryStats;
      COMPONENT_9_CACHE.anomalies = result.anomalies;
      COMPONENT_9_CACHE.sources = result.sources;
      COMPONENT_9_CACHE.stochasticStream =
        result.stochastic_stream.cross_ministry_admin_friction;
      COMPONENT_9_CACHE.lastUpdateTime = result.updated_at;

      console.log(
        `[Component 9] Cache updated: ${result.records.length} records, ` +
          `${result.summary.total_tracked_instruments_and_bills} tracked signals, ` +
          `${result.anomalies.length} anomalies`
      );
      return result;
    } catch (error) {
      console.error('[Component 9] Cache update error:', error?.message || error);
      throw error;
    } finally {
      COMPONENT_9_CACHE.inFlightUpdate = null;
    }
  })();

  COMPONENT_9_CACHE.inFlightUpdate = task;
  return task;
}

async function ensureComponent9Loaded() {
  if (!COMPONENT_9_CACHE.policyIndicators) {
    try {
      await updateComponent9Cache();
    } catch {
      // Allow routes to respond gracefully even if live feeds fail
    }
  }
}

function buildSummaryPayload() {
  const totalRecords = COMPONENT_9_CACHE.diagnostics.length;
  const anomalyCount = COMPONENT_9_CACHE.anomalies.length;
  const ministryCount = COMPONENT_9_CACHE.ministryStats.length;
  const activeMinistries =
    COMPONENT_9_CACHE.policyIndicators?.summary?.ministries_with_active_signals || 0;
  const trackedSignals =
    COMPONENT_9_CACHE.policyIndicators?.summary?.total_tracked_instruments_and_bills || 0;
  const missingDataCount = COMPONENT_9_CACHE.diagnosticsSummary?.missing_count || 0;
  const anomalyRateNum = totalRecords > 0 ? Number(((anomalyCount / totalRecords) * 100).toFixed(2)) : 0;
  const anomalyRate = `${anomalyRateNum}%`;
  const frictionScore = COMPONENT_9_CACHE.stochasticStream?.raw ?? null;
  const frictionRegime = COMPONENT_9_CACHE.stochasticStream?.regime ?? null;

  return {
    status: COMPONENT_9_CACHE.policyIndicators ? 'healthy' : 'initializing',
    // Top-level convenience fields (directly consumed by dashboard UI)
    totalRecords,
    anomalyCount,
    ministryCount,
    activeMinistries,
    trackedSignals,
    missingDataCount,
    anomalyRate,
    frictionScore,
    frictionRegime,
    // Structured nested summary (backward compatible)
    summary: {
      totalRecords,
      anomaliesDetected: anomalyCount,
      ministriesCovered: ministryCount,
      activeMinistries,
      trackedSignals,
      missingDataCount,
      anomalyRate,
      frictionScore,
      frictionRegime,
    },
    sources: COMPONENT_9_CACHE.sources,
    lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    nextUpdateIn: COMPONENT_9_CACHE.updateInterval,
  };
}

/**
 * Register Component 9 Express API routes at /api/component-9/*
 */
export function setupComponent9Routes(app) {
  app.get('/api/component-9/health', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({
      status: COMPONENT_9_CACHE.policyIndicators ? 'healthy' : 'initializing',
      component: 'component-9',
      cacheAge: COMPONENT_9_CACHE.lastUpdateTime
        ? Date.now() - new Date(COMPONENT_9_CACHE.lastUpdateTime).getTime()
        : null,
      hasData: !!COMPONENT_9_CACHE.policyIndicators,
      recordCount: COMPONENT_9_CACHE.diagnostics.length,
      sources: COMPONENT_9_CACHE.sources,
    });
  });

  app.get('/api/component-9/indicators', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    if (!COMPONENT_9_CACHE.policyIndicators) {
      return res.status(503).json({ error: 'Policy Administration telemetry not yet loaded' });
    }
    res.json({
      records: COMPONENT_9_CACHE.policyIndicators.records || [],
      count: COMPONENT_9_CACHE.policyIndicators.records?.length || 0,
      summary: COMPONENT_9_CACHE.policyIndicators.summary,
      stochastic_stream: COMPONENT_9_CACHE.policyIndicators.stochastic_stream,
      sources: COMPONENT_9_CACHE.sources,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/ministries', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      ministries: COMPONENT_9_CACHE.ministryStats || [],
      count: COMPONENT_9_CACHE.ministryStats?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/diagnostics', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      diagnostics: COMPONENT_9_CACHE.diagnostics || [],
      summary: COMPONENT_9_CACHE.diagnosticsSummary,
      anomalyCount: COMPONENT_9_CACHE.anomalies?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/anomalies', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json({
      anomalies: COMPONENT_9_CACHE.anomalies || [],
      count: COMPONENT_9_CACHE.anomalies?.length || 0,
      lastUpdate: COMPONENT_9_CACHE.lastUpdateTime,
    });
  });

  app.get('/api/component-9/summary', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    await ensureComponent9Loaded();
    res.json(buildSummaryPayload());
  });

  app.post('/api/component-9/refresh', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    try {
      await updateComponent9Cache();
      res.json({
        status: 'success',
        message: 'Policy Administration cache refreshed',
        ...buildSummaryPayload(),
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        message: error?.message || 'Refresh failed',
      });
    }
  });

  console.log('Component 9 routes registered at /api/component-9/*');
}

/**
 * Initialize Component 9 background periodic updates
 */
export function initComponent9Updates() {
  updateComponent9Cache().catch((err) => {
    console.warn('[Component 9] Initial load failed:', err?.message || err);
  });

  setInterval(() => {
    updateComponent9Cache().catch((err) => {
      console.warn('[Component 9] Periodic update failed:', err?.message || err);
    });
  }, COMPONENT_9_CACHE.updateInterval).unref();

  console.log('Component 9 periodic updates initialized (interval: 5 minutes)');
}
