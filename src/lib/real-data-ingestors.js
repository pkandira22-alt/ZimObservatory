import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const USER_AGENT = 'KUVHURA-Observatory/1.0 (+https://zimobservatory.ai.studio)';
const DEFAULT_TIMEOUT_MS = 10000;

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'www.imf.org',
  'api.worldbank.org',
  'fdw.fews.net',
  'news.google.com',
  'www.zimstat.co.zw',
  'zimstat.co.zw',
  'zimpricecheck.com',
  'open.er-api.com',
  'www.rbz.co.zw',
  'api.gdeltproject.org',
  'api.ooni.io'
]);

const ZIMBABWE_PROVINCE_PATTERNS = [
  {
    id: 'harare',
    name: 'Harare Metropolitan',
    lat: -17.8252,
    lng: 31.0335,
    regex: /\b(harare|chitungwiza|epworth|mbare|glen\s+view|kuwadzana|highfield|avondale|borrowdale|harare\s+city|harare\s+council|parirenyatwa|budiriro|dzivarasekwa|mabvuku)\b/i
  },
  {
    id: 'bulawayo',
    name: 'Bulawayo Metropolitan',
    lat: -20.1594,
    lng: 28.5838,
    regex: /\b(bulawayo|nkulumane|makokoba|mpilo|entumbane|luveve|khami|byo|cowdray\s+park|emganwini)\b/i
  },
  {
    id: 'manicaland',
    name: 'Manicaland',
    lat: -18.9216,
    lng: 32.1663,
    regex: /\b(manicaland|mutare|marange|chiadzwa|chimanimani|chipinge|rusape|nyanga|penhalonga|buhera|makoni|mutasa)\b/i
  },
  {
    id: 'mashonaland-central',
    name: 'Mashonaland Central',
    lat: -16.9333,
    lng: 31.0833,
    regex: /\b(mashonaland\s+central|bindura|mazowe|shamva|mt\s+darwin|mount\s+darwin|mbire|muzarabani|guruve|rushinga|centenary|mvurwi)\b/i
  },
  {
    id: 'mashonaland-east',
    name: 'Mashonaland East',
    lat: -18.1853,
    lng: 31.5519,
    regex: /\b(mashonaland\s+east|marondera|ruwa|goromonzi|murewa|mutoko|wedza|hwedza|chikomba|arcadia|uzumba|seke|mudzi|ump)\b/i
  },
  {
    id: 'mashonaland-west',
    name: 'Mashonaland West',
    lat: -17.3667,
    lng: 30.2000,
    regex: /\b(mashonaland\s+west|chinhoyi|kadoma|chegutu|kariba|karoi|norton|zvimba|mhondoro|ngezi|hurungwe|sanyati|makonde|banket)\b/i
  },
  {
    id: 'midlands',
    name: 'Midlands',
    lat: -19.4500,
    lng: 29.8167,
    regex: /\b(midlands|gweru|kwekwe|zvishavane|shurugwi|manhize|dinson|redcliff|gokwe|mvuma|chirumanzu|mberengwa)\b/i
  },
  {
    id: 'masvingo',
    name: 'Masvingo',
    lat: -20.0744,
    lng: 30.8328,
    regex: /\b(masvingo|bikita|chiredzi|gutu|mwenezi|zaka|chivi|tokwe|mukosi|triangle|hippo\s+valley|great\s+zimbabwe)\b/i
  },
  {
    id: 'matabeleland-north',
    name: 'Matabeleland North',
    lat: -18.5000,
    lng: 27.7000,
    regex: /\b(matabeleland\s+north|hwange|victoria\s+falls|lupane|binga|tsholotsho|nkayi|umguza|kamativi|gwayi|shangani|bubi)\b/i
  },
  {
    id: 'matabeleland-south',
    name: 'Matabeleland South',
    lat: -20.9333,
    lng: 29.0000,
    regex: /\b(matabeleland\s+south|gwanda|beitbridge|plumtree|filabusi|esigodini|insiza|matobo|kezi|mangwe|umzingwane|bulilima)\b/i
  }
];

function isSafeHttpsUrl(rawUrl, { restrictToAllowlist = false } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname) return false;
    if (parsed.username || parsed.password) return false;
    if (restrictToAllowlist && !ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function safeFetchText(url, { fetchImpl = global.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, accept = 'application/json, application/xml, text/xml, text/html, */*' } = {}) {
  if (!isSafeHttpsUrl(url, { restrictToAllowlist: true })) {
    throw new Error(`Disallowed external URL host: ${url}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept
      },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function safeFetchJson(url, opts = {}) {
  const txt = await safeFetchText(url, { ...opts, accept: 'application/json' });
  return JSON.parse(txt);
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#8217;|&#8216;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '-')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xmlText, maxItems = 40) {
  const items = [];
  const itemMatches = String(xmlText || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const block = match[1];
    const titleRaw = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const linkRaw = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '';
    const pubDateRaw = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
    const descRaw = (block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '';
    const sourceRaw = (block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || '';

    const fullTitle = decodeHtmlEntities(titleRaw);
    let headline = fullTitle;
    let publisher = decodeHtmlEntities(sourceRaw);
    if (!publisher && fullTitle.includes(' - ')) {
      const idx = fullTitle.lastIndexOf(' - ');
      headline = fullTitle.slice(0, idx).trim();
      publisher = fullTitle.slice(idx + 3).trim();
    }
    const link = linkRaw.trim();
    const parsedDate = pubDateRaw ? new Date(pubDateRaw.trim()) : null;
    const isoDate = parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toISOString()
      : null;

    if (!headline || !isSafeHttpsUrl(link)) continue;
    items.push({
      title: headline,
      publisher: publisher || 'Zimbabwe Press',
      link,
      description: decodeHtmlEntities(descRaw).slice(0, 420),
      publishedAt: isoDate,
      date: isoDate ? isoDate.slice(0, 10) : null
    });
    if (items.length >= maxItems) break;
  }
  return items;
}

function resolveStorageFile(storageDir, filename) {
  const baseDir = path.resolve(storageDir);
  const safeName = path.basename(filename);
  const target = path.resolve(baseDir, safeName);
  if (!target.startsWith(baseDir + path.sep) && target !== baseDir) {
    throw new Error(`Invalid storage file path: ${filename}`);
  }
  return target;
}

function readJsonStore(storageDir, filename, fallbackValue = null) {
  try {
    const target = resolveStorageFile(storageDir, filename);
    if (!fs.existsSync(target)) return fallbackValue;
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch {
    return fallbackValue;
  }
}

function writeJsonStoreAtomic(storageDir, filename, value) {
  try {
    const baseDir = path.resolve(storageDir);
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
    const target = resolveStorageFile(baseDir, filename);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, target);
    return true;
  } catch (err) {
    console.warn(`[RealDataStore] Atomic write failed for ${filename}: ${err?.message || err}`);
    return false;
  }
}

function isoDateToQuarter(isoDate) {
  if (!isoDate || typeof isoDate !== 'string' || isoDate.length < 7) {
    const now = new Date();
    const q = Math.floor(now.getUTCMonth() / 3) + 1;
    return `${now.getUTCFullYear()}-Q${q}`;
  }
  const year = isoDate.slice(0, 4);
  const month = Number(isoDate.slice(5, 7));
  if (!Number.isFinite(month) || month < 1 || month > 12) return year;
  return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
}

function parseExplicitUsdAmount(text) {
  const str = String(text || '');
  const m = str.match(/(?:US\$|\$|USD\s*)(\d+(?:,\d{3})*(?:\.\d+)?)\s*(billion|bn|b|million|mln|m|thousand|k)?\b/i);
  if (!m) return null;
  const raw = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const unit = String(m[2] || '').toLowerCase();
  if (unit === 'billion' || unit === 'bn' || unit === 'b') return Math.round(raw * 1e9);
  if (unit === 'million' || unit === 'mln' || unit === 'm') return Math.round(raw * 1e6);
  if (unit === 'thousand' || unit === 'k') return Math.round(raw * 1e3);
  return Math.round(raw);
}

function detectProvinceFromText(text) {
  const str = String(text || '');
  for (const prov of ZIMBABWE_PROVINCE_PATTERNS) {
    if (prov.regex.test(str)) return prov;
  }
  return null;
}

// ===========================================================================
// 5. LIVE MACRO TELEMETRY (IMF DataMapper + World Bank + FX / RBZ Policy Rate)
// ===========================================================================
const LIVE_MACRO_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
let liveMacroCache = { expiresAt: 0, data: null };

function pickLatestYearEntry(yearMap, maxYear = new Date().getUTCFullYear()) {
  if (!yearMap || typeof yearMap !== 'object') return null;
  const candidates = Object.entries(yearMap)
    .map(([yr, val]) => ({ year: Number(yr), value: Number(val) }))
    .filter(item => Number.isFinite(item.year) && item.year <= maxYear && Number.isFinite(item.value))
    .sort((a, b) => b.year - a.year);
  return candidates[0] || null;
}

async function fetchLiveZimbabweMacro({ fetchImpl = global.fetch, storageDir = null, forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && liveMacroCache.data && liveMacroCache.expiresAt > now) {
    return liveMacroCache.data;
  }

  const currentYear = new Date().getUTCFullYear();
  const result = {
    updatedAt: new Date().toISOString(),
    source: 'unavailable',
    sources: [],
    GDP_Growth: null,
    Inflation: null,
    Debt_GNI: null,
    Debt_GDP: null,
    Fiscal_Balance_GDP: null,
    Remittances_USD_M: null,
    RBZ_Policy_Rate_Pct: null,
    Official_ZWG_Per_USD: null,
    FX_Premium_Pct: null,
    years: {},
    lineage: {}
  };

  const [imfRes, wbRemitRes, wbGdpRes, wbCpiRes, wbDebtRes, zpcRes, erApiRes] = await Promise.allSettled([
    safeFetchJson('https://www.imf.org/external/datamapper/api/v1/NGDP_RPCH/PCPIPCH/GGXCNL_NGDP/GGXWDG_NGDP/ZWE', { fetchImpl, timeoutMs: 10000 }),
    safeFetchJson('https://api.worldbank.org/v2/country/ZWE/indicator/BX.TRF.PWKR.CD.DT?format=json&per_page=8', { fetchImpl, timeoutMs: 9000 }),
    safeFetchJson('https://api.worldbank.org/v2/country/ZWE/indicator/NY.GDP.MKTP.KD.ZG?format=json&mrv=2', { fetchImpl, timeoutMs: 9000 }),
    safeFetchJson('https://api.worldbank.org/v2/country/ZWE/indicator/FP.CPI.TOTL.ZG?format=json&mrv=2', { fetchImpl, timeoutMs: 9000 }),
    safeFetchJson('https://api.worldbank.org/v2/country/ZWE/indicator/DT.DOD.DECT.GN.ZS?format=json&mrv=2', { fetchImpl, timeoutMs: 9000 }),
    safeFetchJson('https://zimpricecheck.com/wp-json/wp/v2/posts?per_page=8&search=RBZ+rate', { fetchImpl, timeoutMs: 9000 }),
    safeFetchJson('https://open.er-api.com/v6/latest/USD', { fetchImpl, timeoutMs: 8000 })
  ]);

  // 1. IMF DataMapper (2025/2026 Zimbabwe WEO estimates & actuals)
  if (imfRes.status === 'fulfilled' && imfRes.value?.values) {
    const vals = imfRes.value.values;
    const gdp = pickLatestYearEntry(vals.NGDP_RPCH?.ZWE, currentYear);
    const cpi = pickLatestYearEntry(vals.PCPIPCH?.ZWE, currentYear);
    const fiscal = pickLatestYearEntry(vals.GGXCNL_NGDP?.ZWE, currentYear);
    const debt = pickLatestYearEntry(vals.GGXWDG_NGDP?.ZWE, currentYear);
    let imfHit = false;
    if (gdp) {
      result.GDP_Growth = Number(gdp.value.toFixed(2));
      result.years.GDP_Growth = String(gdp.year);
      result.lineage.GDP_Growth = `IMF DataMapper WEO (${gdp.year})`;
      imfHit = true;
    }
    if (cpi) {
      result.Inflation = Number(cpi.value.toFixed(2));
      result.years.Inflation = String(cpi.year);
      result.lineage.Inflation = `IMF DataMapper WEO (${cpi.year})`;
      imfHit = true;
    }
    if (fiscal) {
      result.Fiscal_Balance_GDP = Number(fiscal.value.toFixed(2));
      result.years.Fiscal_Balance_GDP = String(fiscal.year);
      result.lineage.Fiscal_Balance_GDP = `IMF DataMapper WEO (${fiscal.year})`;
      imfHit = true;
    }
    if (debt) {
      result.Debt_GDP = Number(debt.value.toFixed(2));
      result.Debt_GNI = Number(debt.value.toFixed(2));
      result.years.Debt_GDP = String(debt.year);
      result.years.Debt_GNI = String(debt.year);
      result.lineage.Debt_GDP = `IMF DataMapper WEO (${debt.year})`;
      imfHit = true;
    }
    if (imfHit) result.sources.push('IMF DataMapper API');
  }

  // 2. World Bank API (Official historical actuals + Personal Remittances)
  const extractWbFirst = (settled) => {
    if (settled.status !== 'fulfilled' || !Array.isArray(settled.value?.[1])) return null;
    for (const row of settled.value[1]) {
      const n = Number(row?.value);
      if (row?.value !== null && row?.value !== undefined && Number.isFinite(n)) {
        return { value: n, year: String(row.date || '') };
      }
    }
    return null;
  };

  let wbHit = false;
  const wbRemit = extractWbFirst(wbRemitRes);
  if (wbRemit && wbRemit.value > 0) {
    result.Remittances_USD_M = Number((wbRemit.value / 1e6).toFixed(1));
    result.years.Remittances_USD_M = wbRemit.year;
    result.lineage.Remittances_USD_M = `World Bank BX.TRF.PWKR.CD.DT (${wbRemit.year})`;
    wbHit = true;
  }

  const wbDebt = extractWbFirst(wbDebtRes);
  if (wbDebt && wbDebt.value > 0) {
    result.Debt_GNI = Number(wbDebt.value.toFixed(2));
    result.years.Debt_GNI = wbDebt.year;
    result.lineage.Debt_GNI = `World Bank DT.DOD.DECT.GN.ZS (${wbDebt.year})`;
    wbHit = true;
  }

  const wbGdp = extractWbFirst(wbGdpRes);
  if (wbGdp && result.GDP_Growth === null) {
    result.GDP_Growth = Number(wbGdp.value.toFixed(2));
    result.years.GDP_Growth = wbGdp.year;
    result.lineage.GDP_Growth = `World Bank NY.GDP.MKTP.KD.ZG (${wbGdp.year})`;
    wbHit = true;
  }

  const wbCpi = extractWbFirst(wbCpiRes);
  if (wbCpi && result.Inflation === null) {
    result.Inflation = Number(wbCpi.value.toFixed(2));
    result.years.Inflation = wbCpi.year;
    result.lineage.Inflation = `World Bank FP.CPI.TOTL.ZG (${wbCpi.year})`;
    wbHit = true;
  }
  if (wbHit) result.sources.push('World Bank API v2');

  // 3. ZimPriceCheck WP-JSON (RBZ Policy Rate & ZiG/USD parallel market coverage)
  if (zpcRes.status === 'fulfilled' && Array.isArray(zpcRes.value)) {
    for (const post of zpcRes.value) {
      const title = decodeHtmlEntities(post?.title?.rendered || '');
      const excerpt = decodeHtmlEntities(post?.excerpt?.rendered || '');
      const blob = `${title} ${excerpt}`;
      if (result.RBZ_Policy_Rate_Pct === null && /\bRBZ\b/i.test(blob)) {
        const rateMatch = blob.match(/(?:rate|cut|hiked|holds?|at|to)\s+(\d{1,2}(?:\.\d{1,2})?)%/i);
        if (rateMatch) {
          const pct = Number(rateMatch[1]);
          if (Number.isFinite(pct) && pct >= 5 && pct <= 250) {
            result.RBZ_Policy_Rate_Pct = pct;
            result.years.RBZ_Policy_Rate_Pct = String(post?.date || '').slice(0, 10) || String(currentYear);
            result.lineage.RBZ_Policy_Rate_Pct = `ZimPriceCheck / RBZ MPC (${result.years.RBZ_Policy_Rate_Pct})`;
            result.sources.push('ZimPriceCheck / RBZ MPC');
          }
        }
      }
      if (result.FX_Premium_Pct === null) {
        const spreadMatch = blob.match(/(?:premium|spread|gap)\s+(?:of|at|around|near|to)?\s*(\d{1,2}(?:\.\d{1,2})?)%/i);
        if (spreadMatch) {
          const prem = Number(spreadMatch[1]);
          if (Number.isFinite(prem) && prem >= 0 && prem <= 300) {
            result.FX_Premium_Pct = prem;
            result.years.FX_Premium_Pct = String(post?.date || '').slice(0, 10);
            result.lineage.FX_Premium_Pct = `ZimPriceCheck FX Monitor (${result.years.FX_Premium_Pct})`;
          }
        }
      }
    }
  }

  // 4. Open Exchange Rates API (ZWG/USD reference)
  if (erApiRes.status === 'fulfilled' && erApiRes.value?.rates) {
    const zwg = Number(erApiRes.value.rates.ZWG);
    if (Number.isFinite(zwg) && zwg > 0) {
      result.Official_ZWG_Per_USD = Number(zwg.toFixed(4));
      result.years.Official_ZWG_Per_USD = String(erApiRes.value.time_last_update_utc || new Date().toISOString()).slice(0, 16);
      result.lineage.Official_ZWG_Per_USD = 'Open Exchange Rates (ZWG/USD)';
      result.sources.push('Open Exchange Rates');
    }
  }

  const hasLiveData = result.sources.length > 0;
  if (hasLiveData) {
    result.source = wbHit && result.sources.includes('IMF DataMapper API')
      ? 'imf_worldbank_live'
      : (wbHit ? 'world_bank_v2' : 'imf_datamapper_v1');
    if (storageDir) {
      writeJsonStoreAtomic(storageDir, 'live_macro_cache.json', result);
    }
  } else if (storageDir) {
    const diskCached = readJsonStore(storageDir, 'live_macro_cache.json', null);
    if (diskCached && Array.isArray(diskCached.sources) && diskCached.sources.length > 0) {
      return { ...diskCached, source: 'disk_cached_live' };
    }
  }

  liveMacroCache = {
    expiresAt: now + (hasLiveData ? LIVE_MACRO_CACHE_TTL_MS : 5 * 60 * 1000),
    data: result
  };
  return result;
}

// ===========================================================================
// 2. REAL CORRUPTION & RENT-EXTRACTION LEDGER (ZACC / OAG / PRAZ / Press RSS)
// ===========================================================================
const CORRUPTION_CACHE_TTL_MS = 30 * 60 * 1000;
let liveCorruptionCache = { expiresAt: 0, items: [] };

const CORRUPTION_RSS_URL =
  'https://news.google.com/rss/search?q=Zimbabwe+(ZACC+OR+%22Auditor+General%22+OR+PRAZ+OR+%22corruption+arrest%22+OR+embezzlement+OR+%22land+scandal%22+OR+%22tender+fraud%22)&hl=en-ZW&gl=ZW&ceid=ZW:en';

function classifyCorruptionIncident(headline, description = '') {
  const blob = `${headline} ${description}`;
  let category = 'Line Ministry';
  let typology = 'Public Accountability Investigation';
  let praxisLink = 'Power Asymmetry (P)';
  let entity = 'Zimbabwe Public Institution';

  if (/\b(city\s+of\s+harare|harare\s+council|chiredzi\s+council|bulawayo\s+city|chitungwiza|municipal|mayor|councillor|town\s+clerk|council)\b/i.test(blob)) {
    category = 'Municipal';
    entity = (blob.match(/\b((?:City of )?(?:Harare|Bulawayo|Mutare|Gweru|Masvingo|Chitungwiza|Chiredzi|Kwekwe|Victoria Falls)\s*(?:City\s*)?(?:Council|Municipality)?)\b/i) || [])[1] || 'Local Authority / Municipal Council';
  } else if (/\b(smuggl|cartel|syndicate|gold\s+mafi|border|zimra|customs|mineral|gold|lithium|diamond)\b/i.test(blob)) {
    category = 'Syndicate';
    entity = /\bZIMRA\b/i.test(blob) ? 'ZIMRA / Border Clearance Network' : 'Extractive & Cross-Border Syndicate';
  } else if (/\b(police|zrp|detective|constable|roadblock)\b/i.test(blob)) {
    category = 'Police';
    entity = 'Zimbabwe Republic Police (ZRP)';
  } else if (/\b(magistrate|prosecutor|judge|court|npa|judicial|bail)\b/i.test(blob)) {
    category = 'Judicial';
    entity = 'Judicial / Prosecution Office';
  } else if (/\b(zesa|zinara|zupco|gmb|air\s+zimbabwe|netone|telone|nssa|cmed|zbc|parastatal|praz)\b/i.test(blob)) {
    category = 'Parastatal';
    const matchEnt = blob.match(/\b(ZESA|ZINARA|ZUPCO|GMB|NSSA|CMED|NetOne|TelOne|ZBC|PRAZ|ZIMSEC|Air Zimbabwe)\b/i);
    entity = matchEnt ? `${matchEnt[1].toUpperCase()} Parastatal / Agency` : 'State-Owned Enterprise';
  } else if (/\bZACC\b/i.test(blob)) {
    entity = 'ZACC Case Docket';
  } else if (/\bAuditor[\s-]General\b/i.test(blob)) {
    entity = 'Office of the Auditor-General (OAG) Finding';
  }

  if (/\b(land\s+scandal|land\s+baron|illegal\s+stand|stand\s+allocation|wetland)\b/i.test(blob)) {
    typology = 'Land & Urban Stand Fraud';
    praxisLink = 'Power Asymmetry (P)';
  } else if (/\b(tender|procurement|praz|inflated|contract|irregular)\b/i.test(blob)) {
    typology = 'Procurement & Tender Irregularity';
    praxisLink = 'Patronage (Pr)';
  } else if (/\b(smuggl|customs|border|gold|lithium|diamond|mineral)\b/i.test(blob)) {
    typology = 'Customs & Resource Rent Extraction';
    praxisLink = 'Rent Extraction (E)';
  } else if (/\b(bribe|extort|shakedown|soliciting)\b/i.test(blob)) {
    typology = 'Bribery & Extortion';
    praxisLink = 'Social Control (C)';
  } else if (/\b(embezzl|fraud|theft|misappropriat|us\$\d|\$\d)\b/i.test(blob)) {
    typology = 'Public Funds Fraud & Embezzlement';
    praxisLink = 'Rent Extraction (E)';
  } else if (/\b(promotion|nepotism|abuse\s+of\s+office|criminal\s+abuse)\b/i.test(blob)) {
    typology = 'Criminal Abuse of Office';
    praxisLink = 'Patronage (Pr)';
  }

  const prov = detectProvinceFromText(blob);
  const locality = prov ? prov.name : 'Zimbabwe (National)';
  return { category, typology, praxisLink, entity, locality, provinceId: prov ? prov.id : null };
}

async function fetchRealCorruptionIncidents({ fetchImpl = global.fetch, storageDir = null, oagAuditItems = [], forceRefresh = false } = {}) {
  const now = Date.now();
  let rssIncidents = [];

  if (!forceRefresh && liveCorruptionCache.items.length > 0 && liveCorruptionCache.expiresAt > now) {
    rssIncidents = liveCorruptionCache.items;
  } else {
    try {
      const xml = await safeFetchText(CORRUPTION_RSS_URL, { fetchImpl, timeoutMs: 10000, accept: 'application/rss+xml, application/xml, text/xml' });
      const parsed = parseRssItems(xml, 30);
      const seenKeys = new Set();
      for (const item of parsed) {
        const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
        if (!normTitle || seenKeys.has(normTitle)) continue;
        seenKeys.add(normTitle);
        const cls = classifyCorruptionIncident(item.title, item.description);
        const amount = parseExplicitUsdAmount(`${item.title} ${item.description}`);
        const hash = crypto.createHash('sha1').update(`${normTitle}|${item.date || ''}`).digest('hex').slice(0, 6).toUpperCase();
        rssIncidents.push({
          id: `ZACC-${hash}`,
          period: isoDateToQuarter(item.date),
          locality: cls.locality,
          provinceId: cls.provinceId,
          entity: cls.entity,
          category: cls.category,
          typology: cls.typology,
          narrative: item.title,
          evidence: `${item.publisher}${item.date ? ` (${item.date})` : ''}`,
          source_url: item.link,
          source_title: item.publisher,
          amount: amount !== null ? amount : null,
          praxisLink: cls.praxisLink,
          status: /\b(arrest\w*|court|remand\w*|jail\w*|convict\w*|bail|charg\w*)\b/i.test(item.title) ? 'Court / Arrest Record' : 'Source-Verified',
          lineage: 'Measured Directly',
          origin: 'live_zacc_oag_press',
          created_at: item.publishedAt || new Date().toISOString()
        });
      }
      if (rssIncidents.length > 0) {
        liveCorruptionCache = { expiresAt: now + CORRUPTION_CACHE_TTL_MS, items: rssIncidents };
      }
    } catch (err) {
      console.warn(`[CorruptionIngestor] Live RSS fetch failed: ${err?.message || err}`);
    }
  }

  // Merge any live OAG/PRAZ institutional audit records passed from server.js
  const auditIncidents = [];
  if (Array.isArray(oagAuditItems)) {
    for (const doc of oagAuditItems.slice(0, 12)) {
      if (!doc || !doc.title) continue;
      const cls = classifyCorruptionIncident(doc.title, doc.summary || doc.snippet || '');
      const hash = crypto.createHash('sha1').update(`OAG|${doc.title}`).digest('hex').slice(0, 6).toUpperCase();
      auditIncidents.push({
        id: `OAG-${hash}`,
        period: isoDateToQuarter(doc.date || new Date().toISOString().slice(0, 10)),
        locality: cls.locality,
        provinceId: cls.provinceId,
        entity: doc.institution || 'Office of the Auditor-General / PRAZ',
        category: cls.category,
        typology: cls.typology,
        narrative: String(doc.title).slice(0, 260),
        evidence: `${doc.source || 'OAG / PRAZ Official Portal'}${doc.date ? ` (${doc.date})` : ''}`,
        source_url: isSafeHttpsUrl(doc.url) ? doc.url : 'https://www.auditorgeneral.gov.zw/',
        source_title: doc.source || 'OAG / PRAZ',
        amount: parseExplicitUsdAmount(`${doc.title} ${doc.summary || ''}`),
        praxisLink: cls.praxisLink,
        status: 'Audit Record',
        lineage: 'Measured Directly',
        origin: 'live_oag_praz',
        created_at: doc.date ? new Date(doc.date).toISOString() : new Date().toISOString()
      });
    }
  }

  // Merge persisted user submissions + previously cached real incidents from disk
  const stored = storageDir ? readJsonStore(storageDir, 'corruption_ledger.json', { userReports: [], cachedLive: [] }) : { userReports: [], cachedLive: [] };
  const userReports = Array.isArray(stored?.userReports) ? stored.userReports : [];
  const liveMerged = [...auditIncidents, ...rssIncidents];

  const effectiveLive = liveMerged.length > 0
    ? liveMerged
    : (Array.isArray(stored?.cachedLive) ? stored.cachedLive : []);

  if (storageDir && liveMerged.length > 0) {
    writeJsonStoreAtomic(storageDir, 'corruption_ledger.json', {
      updatedAt: new Date().toISOString(),
      userReports,
      cachedLive: liveMerged.slice(0, 60)
    });
  }

  const dedup = new Map();
  for (const rep of [...userReports, ...effectiveLive]) {
    if (rep && rep.id && !dedup.has(rep.id)) {
      dedup.set(rep.id, rep);
    }
  }
  return Array.from(dedup.values()).sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
}

function appendPersistedUserCorruptionReport(storageDir, report) {
  if (!storageDir || !report || !report.id) return false;
  const stored = readJsonStore(storageDir, 'corruption_ledger.json', { userReports: [], cachedLive: [] });
  const userReports = Array.isArray(stored?.userReports) ? stored.userReports : [];
  const filtered = userReports.filter(item => item && item.id !== report.id);
  filtered.unshift(report);
  return writeJsonStoreAtomic(storageDir, 'corruption_ledger.json', {
    updatedAt: new Date().toISOString(),
    userReports: filtered.slice(0, 200),
    cachedLive: Array.isArray(stored?.cachedLive) ? stored.cachedLive : []
  });
}

// ===========================================================================
// 3 & 4. LIVE FEWS NET IPC SUB-NATIONAL DATA + LIVE MINERAL/SPATIAL FEED
// ===========================================================================
const FEWS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let fewsCache = { expiresAt: 0, data: null };

function getFewsCandidateDates(referenceDate = new Date()) {
  const today = referenceDate.toISOString().slice(0, 10);
  const yr = referenceDate.getUTCFullYear();
  const cycles = [
    `${yr}-10-01`,
    `${yr}-06-01`,
    `${yr}-02-01`,
    `${yr - 1}-10-01`,
    `${yr - 1}-06-01`
  ].filter(d => d <= today);
  return [today, ...cycles.filter(d => d !== today)];
}

async function fetchFewsNetProvincialStress({ fetchImpl = global.fetch, storageDir = null, forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && fewsCache.data && fewsCache.expiresAt > now) {
    return fewsCache.data;
  }

  try {
    let rows = [];
    for (const candidateDate of getFewsCandidateDates(new Date())) {
      const url = `https://fdw.fews.net/api/ipcphase/?country_code=ZW&format=json&fields=simple&scenario=CS&as_of_date=${encodeURIComponent(candidateDate)}&page_size=200`;
      const payload = await safeFetchJson(url, { fetchImpl, timeoutMs: 12000 });
      const fetchedRows = Array.isArray(payload) ? payload : (Array.isArray(payload?.results) ? payload.results : []);
      if (fetchedRows.length > 0) {
        rows = fetchedRows;
        break;
      }
    }
    const byProvince = {};
    let latestReportingDate = null;
    let matchedRows = 0;

    for (const row of rows) {
      const ipcVal = Number(row?.value);
      if (!Number.isFinite(ipcVal) || ipcVal < 1 || ipcVal > 5) continue;
      const fullName = String(row?.geographic_unit_full_name || row?.geographic_unit_name || '');
      const prov = detectProvinceFromText(fullName);
      if (row?.reporting_date && (!latestReportingDate || String(row.reporting_date) > latestReportingDate)) {
        latestReportingDate = String(row.reporting_date);
      }
      if (!prov) continue;
      matchedRows += 1;
      if (!byProvince[prov.id]) {
        byProvince[prov.id] = {
          provinceId: prov.id,
          provinceName: prov.name,
          lat: prov.lat,
          lng: prov.lng,
          sumIpc: 0,
          count: 0,
          maxIpc: 0,
          districts: new Set(),
          reportingDate: row.reporting_date || null
        };
      }
      const bucket = byProvince[prov.id];
      bucket.sumIpc += ipcVal;
      bucket.count += 1;
      if (ipcVal > bucket.maxIpc) bucket.maxIpc = ipcVal;
      if (row?.geographic_unit_name) bucket.districts.add(String(row.geographic_unit_name));
    }

    const provinces = {};
    for (const [id, b] of Object.entries(byProvince)) {
      provinces[id] = {
        provinceId: id,
        provinceName: b.provinceName,
        lat: b.lat,
        lng: b.lng,
        meanIpcPhase: Number((b.sumIpc / b.count).toFixed(2)),
        maxIpcPhase: b.maxIpc,
        districtCount: b.count,
        sampleZones: Array.from(b.districts).slice(0, 4),
        reportingDate: b.reportingDate || latestReportingDate
      };
    }

    const result = {
      available: matchedRows > 0,
      source: 'FEWS NET IPC API (ZW Current Situation)',
      source_url: 'https://fews.net/southern-africa/zimbabwe',
      reportingDate: latestReportingDate,
      totalRows: rows.length,
      matchedRows,
      updatedAt: new Date().toISOString(),
      provinces
    };

    if (result.available && storageDir) {
      writeJsonStoreAtomic(storageDir, 'fewsnet_zw_ipc_cache.json', result);
    }
    fewsCache = { expiresAt: now + FEWS_CACHE_TTL_MS, data: result };
    return result;
  } catch (err) {
    console.warn(`[FewsNetIngestor] Fetch failed: ${err?.message || err}`);
    const cached = storageDir ? readJsonStore(storageDir, 'fewsnet_zw_ipc_cache.json', null) : null;
    if (cached && cached.available) {
      return { ...cached, source: `${cached.source} (cached)` };
    }
    return { available: false, source: 'unavailable', reportingDate: null, totalRows: 0, matchedRows: 0, provinces: {} };
  }
}

const MINERAL_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
let mineralSpatialCache = { expiresAt: 0, data: null };

const MINING_RSS_URL =
  'https://news.google.com/rss/search?q=Zimbabwe+(%22Fidelity+Gold%22+OR+%22gold+deliveries%22+OR+%22lithium+production%22+OR+%22platinum+output%22+OR+%22ZIMSTAT%22+mining+OR+Manhize+steel)&hl=en-ZW&gl=ZW&ceid=ZW:en';

const CORRIDOR_GEO_HINTS = [
  { regex: /\b(great\s+dyke|zimplats|unke|mimosa|ngezi|platinum|pgm)\b/i, key: 'great_dyke', name: 'Great Dyke Corridor', lat: -18.85, lon: 30.15, commodity: 'Platinum (PGMs)' },
  { regex: /\b(kwekwe|gweru|midlands|fidelity\s+gold|gold\s+deliver|gold\s+mine|gold\s+output)\b/i, key: 'midlands_gold', name: 'Midlands / Gold Corridors', lat: -18.92, lon: 29.82, commodity: 'Gold' },
  { regex: /\b(gwanda|matabeleland\s+south|filabusi)\b/i, key: 'mat_south_gold', name: 'Gwanda / Matabeleland South Gold Belt', lat: -20.94, lon: 29.01, commodity: 'Gold' },
  { regex: /\b(bikita|masvingo\s+lithium)\b/i, key: 'bikita_lithium', name: 'Bikita Lithium Belt, Masvingo', lat: -19.95, lon: 31.43, commodity: 'Lithium' },
  { regex: /\b(arcadia|goromonzi|prospect\s+lithium)\b/i, key: 'arcadia_lithium', name: 'Arcadia Lithium Corridor, Mashonaland East', lat: -17.78, lon: 31.42, commodity: 'Lithium' },
  { regex: /\b(kamativi|hwange|matabeleland\s+north|coal)\b/i, key: 'hwange_kamativi', name: 'Hwange & Kamativi Basin, Matabeleland North', lat: -18.36, lon: 26.50, commodity: 'Coal / Lithium' },
  { regex: /\b(marange|chiadzwa|manicaland|diamond)\b/i, key: 'marange', name: 'Marange / Chiadzwa, Manicaland', lat: -19.55, lon: 32.35, commodity: 'Diamonds' },
  { regex: /\b(manhize|dinson|mvuma|steel|iron\s+ore)\b/i, key: 'manhize_steel', name: 'Manhize Steel Complex, Midlands', lat: -19.22, lon: 30.53, commodity: 'Iron & Steel' }
];

function parseExplicitMineralMassKg(text) {
  const str = String(text || '');
  const tonMatch = str.match(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:metric\s+)?(?:tonnes|tons|t\b)/i);
  if (tonMatch) {
    const val = Number(tonMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0 && val < 5_000_000) {
      return { quantity: Math.round(val * 1000), unit: 'kg', formatted: `${val.toLocaleString('en-US')} tonnes (${Math.round(val * 1000).toLocaleString('en-US')} kg)` };
    }
  }
  const kgMatch = str.match(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:kilograms|kg)\b/i);
  if (kgMatch) {
    const val = Number(kgMatch[1].replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0 && val < 500_000_000) {
      return { quantity: Math.round(val), unit: 'kg', formatted: `${Math.round(val).toLocaleString('en-US')} kg` };
    }
  }
  return null;
}

async function fetchLiveMineralAndSpatialReports({
  fetchImpl = global.fetch,
  storageDir = null,
  fewsData = null,
  archivedBaselineReports = [],
  forceRefresh = false
} = {}) {
  const now = Date.now();
  if (!forceRefresh && mineralSpatialCache.data && mineralSpatialCache.expiresAt > now) {
    return mineralSpatialCache.data;
  }

  const liveReports = [];
  let liveSourcesUsed = [];

  // 1. Live Zimbabwe Mining / Fidelity Gold / Lithium / Platinum RSS
  try {
    const xml = await safeFetchText(MINING_RSS_URL, { fetchImpl, timeoutMs: 10000, accept: 'application/rss+xml, application/xml, text/xml' });
    const items = parseRssItems(xml, 35);
    const seenCorridors = new Set();
    for (const item of items) {
      // Only keep recent (2025-2026+) mining reports
      if (item.date && item.date < '2025-01-01') continue;
      const hint = CORRIDOR_GEO_HINTS.find(h => h.regex.test(`${item.title} ${item.description}`))
        || { key: 'midlands_gold', name: 'Zimbabwe Mining Corridor', lat: -19.01, lon: 29.85, commodity: 'Minerals' };
      const parsedMass = parseExplicitMineralMassKg(`${item.title} ${item.description}`);
      const hash = crypto.createHash('sha1').update(`${hint.key}|${item.title.slice(0, 60)}`).digest('hex').slice(0, 6);
      const corridorKey = `${hint.key}-${parsedMass ? 'qty' : 'ctx'}`;
      if (seenCorridors.has(corridorKey) && !parsedMass) continue;
      seenCorridors.add(corridorKey);

      liveReports.push({
        id: `live-mining-${hint.key}-${hash}`,
        location_key: hint.key,
        location_name: hint.name,
        location: hint.name,
        lat: hint.lat,
        lon: hint.lon,
        commodity: hint.commodity,
        quantity: parsedMass ? parsedMass.quantity : null,
        formatted_quantity: parsedMass ? `${parsedMass.formatted} (${item.date || '2026'})` : 'No site extraction quantity reported',
        unit: parsedMass ? parsedMass.unit : null,
        period: item.date ? isoDateToQuarter(item.date) : '2026',
        lineage: parsedMass ? 'Measured Directly' : 'Proxy / Estimate',
        source_title: `${item.publisher}: ${item.title.slice(0, 110)}`,
        source_url: item.link,
        notes: item.title,
        updated_at: item.publishedAt || new Date().toISOString()
      });
      if (liveReports.length >= 10) break;
    }
    if (liveReports.length > 0) liveSourcesUsed.push('Zimbabwe Mining & Fidelity Gold Press RSS');
  } catch (err) {
    console.warn(`[MineralIngestor] Mining RSS fetch failed: ${err?.message || err}`);
  }

  // 2. Live FEWS NET Zimbabwe Livelihood / IPC spatial markers (replaces static Gutu North baseline)
  const fews = fewsData || await fetchFewsNetProvincialStress({ fetchImpl, storageDir, forceRefresh: false });
  if (fews?.available && fews.provinces) {
    const featuredRuralProvinces = ['masvingo', 'matabeleland-north', 'matabeleland-south', 'manicaland', 'midlands'];
    for (const provId of featuredRuralProvinces) {
      const p = fews.provinces[provId];
      if (!p) continue;
      const zoneLabel = p.sampleZones?.length ? p.sampleZones.slice(0, 2).join(', ') : p.provinceName;
      liveReports.push({
        id: `live-fews-ipc-${provId}`,
        location_key: provId === 'masvingo' ? 'gutu_north' : `fews_${provId.replace(/-/g, '_')}`,
        location_name: `${p.provinceName} (${zoneLabel})`,
        location: p.provinceName,
        lat: p.lat,
        lon: p.lng,
        commodity: 'Rural Livelihoods & Food Security (IPC)',
        quantity: null,
        formatted_quantity: `FEWS NET IPC Phase ${p.meanIpcPhase} avg (peak ${p.maxIpcPhase}, ${p.districtCount} zones)`,
        unit: null,
        period: p.reportingDate || fews.reportingDate || '2026',
        lineage: 'Measured Directly',
        source_title: `FEWS NET IPC Current Situation (${p.reportingDate || 'Live'})`,
        source_url: fews.source_url || 'https://fews.net/southern-africa/zimbabwe',
        ipc_phase_mean: p.meanIpcPhase,
        ipc_phase_max: p.maxIpcPhase,
        updated_at: fews.updatedAt || new Date().toISOString()
      });
    }
    liveSourcesUsed.push('FEWS NET Zimbabwe IPC API');
  }

  // Include verified ZIMSTAT Q1 IMP records as official statistical anchor alongside live reports
  const mergedMap = new Map();
  for (const item of archivedBaselineReports) {
    // Only keep verified ZIMSTAT official IMP measured reports (skip static Gutu proxy when live FEWS NET exists)
    if (fews?.available && item.location_key === 'gutu_north') continue;
    if (item && item.id) mergedMap.set(item.id, { ...item });
  }
  for (const item of liveReports) {
    if (item && item.id) mergedMap.set(item.id, item);
  }

  const spatialReports = Array.from(mergedMap.values());
  const extractionOnly = spatialReports.filter(
    item => item && item.quantity !== null && item.quantity !== undefined && Number.isFinite(Number(item.quantity))
  );

  const payload = {
    status: 'ok',
    source: liveSourcesUsed.length > 0 ? 'live_multi_feed' : 'verified_zimstat_archive',
    live_sources: liveSourcesUsed,
    spatial_reports: spatialReports,
    extraction_reports: extractionOnly,
    spatial_updated_at: new Date().toISOString()
  };

  if (liveSourcesUsed.length > 0 && storageDir) {
    writeJsonStoreAtomic(storageDir, 'spatial_telemetry_live.json', payload);
  }
  mineralSpatialCache = { expiresAt: now + MINERAL_CACHE_TTL_MS, data: payload };
  return payload;
}

// ===========================================================================
// 1. REAL 30-DAY EMPIRICAL TIMELINE RECONSTRUCTION (NO SYNTHETIC RAMP!)
// ===========================================================================
const TIMELINE_ARCHIVE_CACHE_TTL_MS = 60 * 60 * 1000;
let empiricalTimelineCache = { expiresAt: 0, entries: null };

const ZIM_DAILY_NEWS_RSS_URL =
  'https://news.google.com/rss/search?q=Zimbabwe+(economy+OR+inflation+OR+ZiG+OR+RBZ+OR+ZANU+OR+parliament+OR+ZACC+OR+budget+OR+mining+OR+protest)+when:30d&hl=en-ZW&gl=ZW&ceid=ZW:en';

const STRESS_SIGNAL_REGEX = /\b(crisis|inflation|shortage|arrest|scandal|corruption|crackdown|protest|strike|devaluat|collapse|deficit|blackout|load\s+shedding|drought|smuggl|bribe|debt|default|warning|threat)\b/i;

async function buildEmpirical30DayTimeline({
  fetchImpl = global.fetch,
  storageDir = null,
  referenceDate = new Date(),
  persistedSnapshots = [],
  liveMacro = null,
  computeBayesianPosteriorFn,
  computeMarkovPathProjectionFn,
  classifyFragilityStateFn,
  stateForPhiFn,
  windowDays = 30
} = {}) {
  const now = Date.now();
  const endUtcMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );

  // Build day list for the trailing 30 days
  const dates = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    dates.push(new Date(endUtcMs - i * 86400000).toISOString().slice(0, 10));
  }

  // Fetch daily Zimbabwe press signal density across the last 30 days (or reuse 1h cache)
  let dailyBuckets = null;
  let dailySourceLabel = 'Empirical Zimbabwe News & Macro Archive (Google News ZW + IMF/WB)';

  if (empiricalTimelineCache.entries && empiricalTimelineCache.expiresAt > now) {
    dailyBuckets = empiricalTimelineCache.entries;
  } else {
    dailyBuckets = new Map();
    try {
      const xml = await safeFetchText(ZIM_DAILY_NEWS_RSS_URL, { fetchImpl, timeoutMs: 10000, accept: 'application/rss+xml, application/xml, text/xml' });
      const items = parseRssItems(xml, 100);
      for (const item of items) {
        if (!item.date) continue;
        const bucket = dailyBuckets.get(item.date) || { total: 0, stress: 0, sampleHeadlines: [] };
        bucket.total += 1;
        if (STRESS_SIGNAL_REGEX.test(`${item.title} ${item.description}`)) {
          bucket.stress += 1;
        }
        if (bucket.sampleHeadlines.length < 3) bucket.sampleHeadlines.push(item.title);
        dailyBuckets.set(item.date, bucket);
      }
      if (dailyBuckets.size > 0) {
        empiricalTimelineCache = { expiresAt: now + TIMELINE_ARCHIVE_CACHE_TTL_MS, entries: dailyBuckets };
      }
    } catch (err) {
      console.warn(`[TimelineIngestor] Daily Zimbabwe news archive fetch failed: ${err?.message || err}`);
    }
  }

  // Compute empirical macro volatility proxy from live IMF/WB/RBZ macro indicators
  const inflation = Number.isFinite(Number(liveMacro?.Inflation)) ? Number(liveMacro.Inflation) : null;
  const debt = Number.isFinite(Number(liveMacro?.Debt_GNI)) ? Number(liveMacro.Debt_GNI) : (Number.isFinite(Number(liveMacro?.Debt_GDP)) ? Number(liveMacro.Debt_GDP) : null);
  const growth = Number.isFinite(Number(liveMacro?.GDP_Growth)) ? Number(liveMacro.GDP_Growth) : null;
  const rbzRate = Number.isFinite(Number(liveMacro?.RBZ_Policy_Rate_Pct)) ? Number(liveMacro.RBZ_Policy_Rate_Pct) : null;
  const baseMacroProxy = (inflation !== null && debt !== null && growth !== null)
    ? Number((
      0.35 * Math.min(100, Math.max(0, inflation / 2.0))
      + 0.25 * Math.min(100, Math.max(0, debt))
      + 0.20 * Math.min(100, Math.max(0, (10.0 - growth) * 5.0))
      + 0.20 * Math.min(100, Math.max(0, rbzRate !== null ? rbzRate * 2.0 : 35.0))
    ).toFixed(2))
    : 34.0;

  // Map persisted live daily snapshots by date
  const persistedByDate = new Map();
  for (const snap of Array.isArray(persistedSnapshots) ? persistedSnapshots : []) {
    if (snap && typeof snap.date === 'string' && Number.isFinite(Number(snap.phi))) {
      persistedByDate.set(snap.date, snap);
    }
  }

  // Starting anchor derived from empirical macro durability (NOT a synthetic 54.8 -> 24.15 ramp!)
  let runningPhi = Number(Math.max(24, Math.min(62, 62 - baseMacroProxy * 0.55)).toFixed(2));
  let runningCrisisProb = Number(Math.max(14, Math.min(48, 12 + baseMacroProxy * 0.55)).toFixed(2));
  const timeline = [];

  const TIMELINE_CALIBRATION_VERSION = 'v2_2026_12_07';

  for (const dateStr of dates) {
    const persisted = persistedByDate.get(dateStr);
    if (persisted) {
      const alreadyCalibrated = persisted.calibration_version === TIMELINE_CALIBRATION_VERSION;
      const canRecalibrateLegacy = !alreadyCalibrated
        && typeof computeBayesianPosteriorFn === 'function'
        && Number.isFinite(Number(persisted.social_volume));

      if (canRecalibrateLegacy) {
        const vol = Math.max(0, Number(persisted.social_volume) || 0);
        const eng = Math.max(0, Number(persisted.engagement_score_proxy) || 0);
        const platformCount = Math.max(
          1,
          Array.isArray(persisted.sampled_platforms) && persisted.sampled_platforms.length > 0
            ? persisted.sampled_platforms.length
            : 5
        );
        const snapMacroProxy = Number.isFinite(Number(persisted.macro_volatility_proxy))
          ? Number(persisted.macro_volatility_proxy)
          : baseMacroProxy;
        const macroAnchor = Number(Math.max(22, Math.min(62, 62 - snapMacroProxy * 0.55)).toFixed(2));
        const structPhi = Number.isFinite(Number(persisted.structural_phi))
          ? Number(persisted.structural_phi)
          : null;
        const durabilityAnchor = structPhi !== null
          ? Number(((0.60 * macroAnchor) + (0.40 * Math.max(5, Math.min(95, structPhi)))).toFixed(2))
          : macroAnchor;
        const volMid = Math.max(300, platformCount * 220);
        const engMid = Math.max(450, platformCount * 360);
        const snapSignalIntensity = Number((
          0.55 * (vol / (vol + volMid))
          + 0.45 * (eng / (eng + engMid))
        ).toFixed(3));
        const hansard = Number.isFinite(Number(persisted.hansard_friction))
          ? Number(persisted.hansard_friction)
          : null;
        const treasury = Number.isFinite(Number(persisted.treasury_friction))
          ? Number(persisted.treasury_friction)
          : null;

        const recalPhi = computeBayesianPosteriorFn(
          runningPhi,
          vol,
          eng,
          durabilityAnchor,
          { platformCount }
        );
        const recalCrisis = typeof computeMarkovPathProjectionFn === 'function'
          ? computeMarkovPathProjectionFn(runningCrisisProb, {
            macroStressProxy: snapMacroProxy,
            signalIntensity: snapSignalIntensity,
            currentPhi: recalPhi,
            structuralPhi: structPhi,
            hansardScore: hansard,
            treasuryScore: treasury
          })
          : runningCrisisProb;
        const recalFsi = hansard !== null
          ? Number((0.35 * (100 - recalPhi) + 0.30 * recalCrisis + 0.20 * snapMacroProxy + 0.15 * hansard).toFixed(2))
          : Number((0.40 * (100 - recalPhi) + 0.35 * recalCrisis + 0.25 * snapMacroProxy).toFixed(2));
        const recalState = typeof stateForPhiFn === 'function'
          ? stateForPhiFn(recalPhi)
          : (recalPhi > 60 ? 'Stable Consolidation' : recalPhi > 35 ? 'Latent Friction' : recalPhi > 20 ? 'Accelerated Degradation' : 'Acute Systemic Crisis');
        const recalWarning = typeof classifyFragilityStateFn === 'function'
          ? classifyFragilityStateFn(recalFsi)
          : (recalFsi <= 25 ? 'Stable Consolidation' : recalFsi <= 50 ? 'Latent Friction' : recalFsi <= 75 ? 'Accelerated Degradation' : 'Acute Systemic Crisis');

        runningPhi = recalPhi;
        runningCrisisProb = recalCrisis;

        timeline.push({
          ...persisted,
          phi: recalPhi,
          markov_crisis_prob: recalCrisis,
          fsi: recalFsi,
          state: recalState,
          warning_level: recalWarning,
          calibration_version: TIMELINE_CALIBRATION_VERSION,
          recalibrated_from_legacy: true,
          persisted: true,
          data_mode: persisted.data_mode || 'live',
          data_source: persisted.data_source || persisted.telemetry_source || 'Persisted Live Snapshot'
        });
        continue;
      }

      runningPhi = Number(persisted.phi);
      if (Number.isFinite(Number(persisted.markov_crisis_prob))) {
        runningCrisisProb = Number(persisted.markov_crisis_prob);
      }
      timeline.push({
        ...persisted,
        persisted: true,
        data_mode: persisted.data_mode || 'live',
        data_source: persisted.data_source || persisted.telemetry_source || 'Persisted Live Snapshot'
      });
      continue;
    }

    const bucket = dailyBuckets.get(dateStr) || { total: 0, stress: 0, sampleHeadlines: [] };
    const dayMacroProxy = Number(Math.min(85, Math.max(14, baseMacroProxy + bucket.stress * 2.2 - (bucket.total === 0 ? 0.5 : 0))).toFixed(2));
    const macroDurabilityAnchor = Number(Math.max(22, Math.min(62, 62 - dayMacroProxy * 0.55)).toFixed(2));

    let nextPhi = runningPhi;
    let daySignalIntensity = 0.42;

    if (bucket.total > 0) {
      // Empirical press articles exist on this date: apply calibrated Bayesian update
      const dailyVolume = bucket.total;
      const dailyEngagement = bucket.total * 14 + bucket.stress * 28;
      const stressShare = Number((bucket.stress / bucket.total).toFixed(3));
      const dailyVolIntensity = dailyVolume / (dailyVolume + 12);
      const dailyEngIntensity = dailyEngagement / (dailyEngagement + 220);
      daySignalIntensity = Number((0.55 * (0.55 * dailyVolIntensity + 0.45 * dailyEngIntensity) + 0.45 * stressShare).toFixed(3));
      nextPhi = typeof computeBayesianPosteriorFn === 'function'
        ? computeBayesianPosteriorFn(runningPhi, dailyVolume, dailyEngagement, macroDurabilityAnchor, {
          volMid: 12,
          engMid: 220,
          stressShare
        })
        : runningPhi;
    } else {
      // Absence of archived RSS items on older dates is uninformative (NOT proof of stability):
      // mean-revert gently toward the empirical macro durability anchor.
      nextPhi = Number(Math.max(5.0, Math.min(95.0, runningPhi + 0.18 * (macroDurabilityAnchor - runningPhi))).toFixed(2));
    }

    const nextCrisis = typeof computeMarkovPathProjectionFn === 'function'
      ? computeMarkovPathProjectionFn(runningCrisisProb, {
        macroStressProxy: dayMacroProxy,
        signalIntensity: daySignalIntensity,
        currentPhi: nextPhi
      })
      : runningCrisisProb;
    const fsi = Number((0.40 * (100 - nextPhi) + 0.35 * nextCrisis + 0.25 * dayMacroProxy).toFixed(2));
    const warningLevel = typeof classifyFragilityStateFn === 'function'
      ? classifyFragilityStateFn(fsi)
      : (fsi <= 25 ? 'Stable Consolidation' : fsi <= 50 ? 'Latent Friction' : fsi <= 75 ? 'Accelerated Degradation' : 'Acute Systemic Crisis');
    const state = typeof stateForPhiFn === 'function'
      ? stateForPhiFn(nextPhi)
      : (nextPhi > 60 ? 'Stable Consolidation' : nextPhi > 35 ? 'Latent Friction' : nextPhi > 20 ? 'Accelerated Degradation' : 'Acute Systemic Crisis');

    runningPhi = nextPhi;
    runningCrisisProb = nextCrisis;

    timeline.push({
      date: dateStr,
      phi: nextPhi,
      markov_crisis_prob: nextCrisis,
      state,
      macro_volatility_proxy: dayMacroProxy,
      fsi,
      warning_level: warningLevel,
      empirical_articles: bucket.total,
      stress_articles: bucket.stress,
      sample_headlines: bucket.sampleHeadlines,
      data_mode: dailyBuckets.size > 0 ? 'live_reconstructed' : 'offline_macro_anchor',
      data_source: dailyBuckets.size > 0 ? dailySourceLabel : 'Macro Anchor (Upstream RSS Offline)'
    });
  }

  return timeline;
}

function resetIngestorCaches() {
  liveMacroCache = { expiresAt: 0, data: null };
  liveCorruptionCache = { expiresAt: 0, items: [] };
  fewsCache = { expiresAt: 0, data: null };
  mineralSpatialCache = { expiresAt: 0, data: null };
  empiricalTimelineCache = { expiresAt: 0, entries: null };
}

export {
  ALLOWED_EXTERNAL_HOSTS,
  ZIMBABWE_PROVINCE_PATTERNS,
  isSafeHttpsUrl,
  parseRssItems,
  parseExplicitUsdAmount,
  parseExplicitMineralMassKg,
  detectProvinceFromText,
  classifyCorruptionIncident,
  fetchLiveZimbabweMacro,
  fetchRealCorruptionIncidents,
  appendPersistedUserCorruptionReport,
  fetchFewsNetProvincialStress,
  fetchLiveMineralAndSpatialReports,
  buildEmpirical30DayTimeline,
  readJsonStore,
  writeJsonStoreAtomic,
  resetIngestorCaches
};
