/**
 * KUVHURA Observatory — Direct Google Sheets v4 API Editor & Sync Engine.
 *
 * Allows authenticated users (via client-side Firebase Google Auth access token
 * passed over Authorization: Bearer <token>) to inspect their Google Sheet,
 * create missing telemetry & codebook tabs with KUVHURA styling, upsert rows
 * idempotently without overwriting formulas, and update Sheet 1
 * ("Executive Summary & Framework Overview") with Pillar IV, live KPIs,
 * Sheets 11-17 directory, and Section 4 (Glossary of Abbreviations & Symbols)
 * directly from the app without Apps Script.
 */

export const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
export const TELEMETRY_HEADERS = Object.freeze([
  'Key', 'Synced At', 'Metric', 'Value', 'Unit', 'Period', 'Status', 'Lineage', 'Source',
]);

export const TELEMETRY_SHEET_TABS = Object.freeze([
  'Telemetry_Executive_Summary',
  'Telemetry_Regime_Durability',
  'Telemetry_Phi_Praxis',
  'Telemetry_EPU_Sample',
  'Telemetry_Audit_Log',
  'Telemetry_Pipeline_Health',
  'Telemetry_Social',
  'Telemetry_Dual_Engine',
  'Telemetry_Depth',
  'Telemetry_Spatial',
  'Telemetry_Treasury',
  'Telemetry_Audit_Oversight',
  'Telemetry_Land',
  'Telemetry_Time_Series',
  'Telemetry_Forecast',
  'Telemetry_Parliament',
  'Telemetry_Macro',
  'Telemetry_ZIMSTAT_Spatial',
  'Telemetry_Policy_Admin',
  'Telemetry_Policy_4W_Diagnosis',
  'Telemetry_Policy_Named_Problems',
  'Codebook_Elements_Units',
  'Codebook_Ministries_Units',
  'Codebook_Problem_Taxonomy',
]);

export const POLICY_AND_CODEBOOK_TABS = Object.freeze([
  'Telemetry_Policy_Admin',
  'Telemetry_Policy_4W_Diagnosis',
  'Telemetry_Policy_Named_Problems',
  'Codebook_Elements_Units',
  'Codebook_Ministries_Units',
  'Codebook_Problem_Taxonomy',
]);

export const SHEET1_GLOSSARY_ROWS = Object.freeze([
  ['Φ (Phi)', 'Base Regime Durability Proxy', 'Model Symbol · Pillar I', 'Ratio', 'Φ = (E * Pr * CL) / (AL * DB); descriptive model proxy with heuristic bands, not a validated forecast of political outcomes.', 'Sheet 1 & Sheet 2'],
  ['Φ_adj', 'Adjusted Regime Durability Proxy', 'Model Symbol · Pillar I', 'Ratio', 'Φ_adj = Φ * (1 - dragFraction); proportional structural attenuation (5%–40% drag from provincial IEFR, RSR & CLP). This proxy has no independently validated outcome bands.', 'Sheet 1, Sheet 2 & Telemetry_Regime_Durability'],
  ['S_m', 'Structural Modifier', 'Model Symbol · Pillar I', 'Multiplier', 'Proportional structural attenuation modifier (1 - dragFraction ∈ [0.60, 0.95]) incorporating provincial IEFR, RSR, and CLP in Φ_adj.', 'Sheet 2'],
  ['E', 'Rent Extraction Intensity', 'Model Parameter · Pillar I', 'Index / Parameter', 'Numerator factor in Φ measuring elite/state rent extraction across minerals, parastatals, and fiscal flows.', 'Sheet 2 & Telemetry_Executive_Summary'],
  ['Pr', 'Patronage Retention Efficiency', 'Model Parameter · Pillar I', 'Index / Parameter', 'Numerator factor in Φ measuring capacity to convert extracted rents into elite coalition cohesion.', 'Sheet 2 & Telemetry_Executive_Summary'],
  ['CL', 'Coercive Leverage', 'Model Parameter · Pillar I', 'Index / Parameter', 'Numerator factor in Φ capturing security, legal, and administrative coercive leverage.', 'Sheet 2 & Telemetry_Executive_Summary'],
  ['AL', 'Administrative Legitimacy', 'Model Parameter · Pillar I', 'Index / Parameter', 'Denominator factor in Φ measuring institutional delivery effectiveness and public legitimacy.', 'Sheet 2 & Telemetry_Executive_Summary'],
  ['DB', 'Diaspora Remittance Buffer', 'Model Parameter · Pillar I', 'Index / Parameter', 'Denominator factor in Φ capturing external household survival remittances (World Bank live feed) that cushion acute economic shocks.', 'Sheet 2 & Telemetry_Executive_Summary'],
  ['Yp', 'Praxis Yield Proxy / Survey-Based Estimate', 'Model Symbol · Pillar II', 'Ratio / Saturation %', 'Yp = (R * A) / (P + I + C), mapped to bounded yield % via Yp / (Yp + 1) * 100. This transformation does not make the result a direct citizen-level measurement.', 'Sheet 1, Sheet 3 & Telemetry_Phi_Praxis'],
  ['R', 'Critical Reflection', 'Model Parameter · Pillar II', 'Index / Score', 'Numerator factor in Yp measuring Freirean structural awareness; uses field survey R when n > 0 or dynamic civic/macro proxy when un-surveyed.', 'Sheet 3 & Telemetry_Phi_Praxis'],
  ['A', 'Collective Action Capacity', 'Model Parameter · Pillar II', 'Index / Score', 'Numerator factor in Yp measuring organized civic capacity to convert reflection into collective action.', 'Sheet 3 & Telemetry_Phi_Praxis'],
  ['P', 'Power Asymmetry Friction', 'Model Parameter · Pillar II', 'Index / Score', 'Denominator friction term in Yp capturing institutional and economic power asymmetry.', 'Sheet 3 & Sheet 5'],
  ['I', 'Institutional Insulation / Influence Friction', 'Model Parameter · Pillar II', 'Index / Score', 'Denominator friction term in Yp capturing state, legal, and media insulation against accountability.', 'Sheet 3 & Sheet 5'],
  ['C', 'Coercive Friction', 'Model Parameter · Pillar II', 'Index / Score', 'Denominator friction term in Yp capturing personal, legal, and livelihood costs of civic resistance.', 'Sheet 3 & Sheet 5'],
  ['IEFR', 'Informal Extraction Friction Ratio', 'Structural Predictor', 'Ratio', 'Measures informal/extractive rent friction (< 1.00 sustainable extraction; > 1.00 severe extraction friction across provinces).', 'Sheet 1 & Telemetry_Spatial'],
  ['RSR', 'Resource Securitization Ratio', 'Structural Predictor', 'Ratio', 'Measures concession/enclave securitization relative to sovereign fiscal control (< 1.20 sovereign control benchmark).', 'Sheet 1 & Telemetry_Spatial'],
  ['CLP', 'Coercive Logistical Penetration', 'Structural Predictor', 'Ratio / Index', 'Quantifies territorial security embedding and coercive administrative penetration (< 0.40 demilitarized benchmark).', 'Sheet 1 & Telemetry_Spatial'],
  ['FSI', 'Fragility State Index', 'Macro-Risk Index', 'Index (0-100)', 'Composite macro-structural state fragility index paired with Bayesian posterior Phi on the Dual-Engine timeline.', 'Sheet 9 (Dual-Engine Telemetry)'],
  ['EPU / EPU_t', 'Economic Policy Uncertainty Index', 'Econometric Index', 'Normalized Index (Base 100)', 'News-based policy uncertainty index normalized to baseline mean = 100: EPU_t = Z_t * (100 / MEAN(Z_baseline)).', 'Sheet 10 & Telemetry_EPU_Sample'],
  ['BBD', 'Baker, Bloom, and Davis Methodology', 'Methodology', 'Econometric Standard', 'News-frequency EPU method (Baker, Bloom & Davis, 2016) inspiring KUVHURA’s local estimate; not an official BBD Zimbabwe series.', 'Sheet 10 (KUVHURA EPU Estimate)'],
  ['X_it / Y_it / Z_t', 'BBD EPU Intermediate Series', 'Econometric Symbols', 'Scaled / Standardized', 'X_it = C_it / N_it (outlet EPU share); Y_it = X_it / σ_i (standardized series); Z_t = MEAN(Y_it) across outlets.', 'Sheet 10 (Zimbabwe EPU Index)'],
  ['C_it / N_it', 'EPU Matched vs. Total Outlet Articles', 'Econometric Symbols', 'Articles', 'C_it = articles in outlet i during month t matching E+P+U terms; N_it = total articles scanned in outlet i during month t.', 'Sheet 10 & EPU RSS Sample'],
  ['μ / σ / Z', 'Mean, Standard Deviation & Z-Score', 'Statistical Symbols', 'Sigma', 'Z = (x - μ) / σ measures standardized deviation of ministry directive counts from peer mean μ (anomaly cutoff |z| >= 1.5σ).', 'Sheet 11 (Telemetry_Policy_Admin)'],
  ['n', 'Field Survey Sample Size', 'Epistemic Safeguard', 'Responses', 'Count of verified field survey responses; survey-derived model values are strictly withheld whenever n < 5.', 'Form responses 1 & Telemetry_Phi_Praxis'],
  ['4W', 'WHO · WHERE · WHAT · WHEN Framework', 'Policy Analysis · Pillar IV', 'Structured Tuple', 'Deterministic governance decomposition into Responsible Actor (WHO), Geography (WHERE), Signal/Gap (WHAT), and Time Span (WHEN).', 'Sheet 12 (Telemetry_Policy_4W_Diagnosis)'],
  ['R1', 'Reinforcing Loop 1 — Statutory Escalation', 'System Dynamics Loop', 'Loop Code', 'Reinforcing cycle where rapid SIs, tax/tariff churn, curfews, or constitutional bills escalate compliance friction.', 'Sheet 12 & Sheet 16'],
  ['R2', 'Reinforcing Loop 2 — Service Degradation', 'System Dynamics Loop', 'Loop Code', 'Reinforcing operational strain across urban water/sewer, power grid, health supply, education, roads, mining, or environment.', 'Sheet 12 & Sheet 16'],
  ['D1', 'Delay Loop 1 — Fiscal & Audit Blind Spot', 'System Dynamics Loop', 'Loop Code', 'Oversight delay from unpublished Treasury devolution transfers, OAG local authority audit lags, or procurement opacity.', 'Sheet 12 & Sheet 16'],
  ['B1', 'Baseline Loop 1 — Observed Admin Load', 'System Dynamics Loop', 'Loop Code', 'Baseline administrative activity classification when empirical signals exist without thematic or anomaly escalation.', 'Sheet 12 & Sheet 16'],
  ['KPI / MoM / 3m MA', 'Key Performance Indicator / Month-over-Month / 3-Month Moving Avg', 'Reporting Metrics', 'Scorecard / % / Index', 'Headline scorecard metrics (KPI), monthly percent change (MoM), and 3-month smoothed EPU trend (3m MA).', 'Sheet 1 & Sheet 10'],
  ['SI / H.B. / S.B.', 'Statutory Instrument / House Bill / Senate Bill', 'Legislative Instruments', 'Legal Notice / Bill', 'Gazetted subordinate legislation (SI) and primary Parliamentary Bills (H.B. / S.B.) ingested from Veritas Zimbabwe.', 'Sheet 11 (Telemetry_Policy_Admin)'],
  ['RSS / SHA-256', 'Really Simple Syndication / 256-Bit Hash Key', 'Data Pipeline', 'XML Feed / Key', 'Live news syndication feeds (RSS) and deterministic SHA-256 row keys ensuring idempotent, duplicate-free Sheets sync.', 'Sheet 11 & Sheet 17'],
  ['F_treas / F_parl', 'ZimTreasury Fiscal & ParlZim Oversight Scores', 'Oversight Indices', 'Score (0-100)', 'Live portal accessibility & disclosure scores across 10 Ministry of Finance portals (F_treas) and 5 Parliament portals (F_parl).', 'Telemetry_Treasury & Telemetry_Parliament'],
  ['GDP / GNI / CPI', 'Gross Domestic Product / Gross National Income / Consumer Price Index', 'Macroeconomic', 'Annual % / Ratio', 'Core macro baselines (real GDP growth, external debt-to-GNI ratio, consumer price inflation) from World Bank / verified baselines.', 'Telemetry_Macro'],
  ['ZiG / IMTT / VAT / PAYE', 'Zimbabwe Gold / Intermediated Money Transfer Tax / Value Added Tax / Pay As You Earn', 'Monetary & Fiscal', 'Currency / Tax', 'Official structured currency (ZiG) and core statutory taxes administered by RBZ and ZIMRA.', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['NDS1 / NDS2', 'National Development Strategy 1 & 2', 'National Policy Plan', '5-Year Blueprint', 'Zimbabwe medium-term macroeconomic and public-sector development frameworks coordinated by OPC and Treasury.', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['OPC', 'Office of the President and Cabinet', 'Executive Coordination', 'Cross-Ministry', 'Apex executive coordination office overseeing all 22 Cabinet ministries and cross-ministerial directives.', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['OAG / PAC / PLC', 'Office of the Auditor-General / Public Accounts Committee / Parliamentary Legal Committee', 'Constitutional Oversight', 'Audit & Parliament', 'Supreme audit institution (OAG), parliamentary audit enforcement committee (PAC), and constitutional bill-scrutiny committee (PLC).', 'Sheet 4, Sheet 11 & Sheet 15'],
  ['ParlZim / PRAZ', 'Parliament of Zimbabwe / Procurement Regulatory Authority of Zimbabwe', 'Oversight & Procurement', 'Legislature / Regulator', 'National legislature (ParlZim) and statutory public procurement & tender regulator (PRAZ).', 'Telemetry_Parliament & Telemetry_Audit_Oversight'],
  ['ZIMSTAT / ZimLAC', 'Zimbabwe National Statistics Agency / Zimbabwe Livelihoods Assessment Committee', 'Official Statistics', 'Statistical Agencies', 'Official national statistics agency (ZIMSTAT) and inter-agency food security & rural livelihoods assessment body (ZimLAC).', 'Telemetry_ZIMSTAT_Spatial & Sheet 15'],
  ['RBZ / ZIMRA', 'Reserve Bank of Zimbabwe / Zimbabwe Revenue Authority', 'Fiscal & Monetary · Tier 3', 'Central Bank / Tax', 'Central monetary authority (RBZ) and national tax & customs revenue collection authority (ZIMRA).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['ZEC / ZRP / ZDF / PSC', 'Electoral Commission / Republic Police / Defence Forces / Public Service Commission', 'Constitutional & Security', 'Commissions / Forces', 'Electoral body (ZEC), national police (ZRP), armed forces (ZDF), and civil service commission (PSC).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['RDC / CBD', 'Rural District Council / Central Business District', 'Local Governance · Tier 5', 'Council / Urban Core', 'Rural local government authority (60 RDCs + 32 urban councils = 92 local authorities) and urban commercial core (CBD).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['NatPharm / ZIMSEC / ZIMCHE / HEXCO', 'National Pharmaceutical Co. / School Exams / Higher Ed Council / Higher Ed Exams', 'Social Services · Tier 3', 'Parastatals & Regulators', 'Key health supply (NatPharm) and primary/secondary/tertiary education authorities (ZIMSEC, ZIMCHE, HEXCO).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['GMB / ZINWA / MMCZ / ZMDC', 'Grain Marketing Board / Water Authority / Minerals Marketing / Mining Dev. Corp.', 'Resources · Tier 3', 'Parastatals', 'Strategic grain (GMB), bulk water (ZINWA), mineral marketing (MMCZ), and state mining operations (ZMDC) parastatals.', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['ZESA / ZETDC / ZPC / ZERA / REA', 'Electricity Supply / Grid Distribution / Power Co. / Energy Regulator / Rural Electrification', 'Energy · Tier 3', 'Utilities & Regulator', 'Electricity utility group (ZESA/ZETDC/ZPC), fuel & tariff regulator (ZERA), and rural electrification agency (REA).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['ZINARA / NRZ / CAAZ', 'Road Administration / National Railways / Civil Aviation Authority', 'Transport · Tier 3', 'Statutory & Parastatals', 'Toll & road fund authority (ZINARA), national railway operator (NRZ), and civil aviation authority (CAAZ).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['NSSA / EMA / ZimParks', 'National Social Security / Environmental Management Agency / Parks & Wildlife', 'Social & Environment · Tier 3', 'Authorities', 'Mandatory pension scheme (NSSA), environmental/EIA regulator (EMA), and national parks & wildlife authority (ZimParks).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['POTRAZ / ZBC / BAZ', 'Telecoms Regulator / Zimbabwe Broadcasting Corp. / Broadcasting Authority', 'ICT & Media · Tier 3', 'Regulators & Broadcaster', 'Telecoms & postal regulator (POTRAZ), state broadcaster (ZBC), and broadcasting licensing authority (BAZ).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['ZTA / SRC / SMEDCO', 'Tourism Authority / Sport & Recreation Commission / SME Development Corp.', 'Economy & Social · Tier 3', 'Statutory Bodies', 'Tourism authority (ZTA), sport commission (SRC), and small/medium enterprise development finance parastatal (SMEDCO).', 'Sheet 15 (Codebook_Ministries_Units)'],
  ['SADC / AfCFTA / IMF / AfDB', 'Southern African Dev. Community / African Continental Free Trade Area / IMF / African Dev. Bank', 'Regional & Multilateral', 'External Institutions', 'Regional trade/diplomatic blocs (SADC, AfCFTA) and multilateral debt/macro institutions (IMF, AfDB).', 'Sheet 15 (Codebook_Ministries_Units)'],
]);

export function extractSpreadsheetId(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new Error('Please paste your Google Sheet URL or Spreadsheet ID.');
  }
  if (/\/spreadsheets\/d\/e\/2PACX-/i.test(raw) || /^2PACX-/i.test(raw)) {
    throw new Error(
      'That is a read-only published link (/d/e/2PACX-...). Please paste the normal editable Google Sheet URL from your browser address bar (/spreadsheets/d/<SPREADSHEET_ID>/edit).'
    );
  }
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,80})/);
  const candidate = urlMatch ? urlMatch[1] : raw;
  if (!/^[a-zA-Z0-9_-]{20,80}$/.test(candidate)) {
    throw new Error('Invalid Google Sheet URL or Spreadsheet ID format.');
  }
  return candidate;
}

function escapeA1SheetName(name) {
  return `'${String(name).replace(/'/g, "''")}'`;
}

function sanitizeCellValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  const text = String(value).slice(0, 2000);
  return /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
}

async function sheetsFetchJson(url, { accessToken, method = 'GET', body, fetchImpl = fetch }) {
  if (!accessToken || typeof accessToken !== 'string' || accessToken.length < 10) {
    throw new Error('Missing or invalid Google Sheets access token. Please sign in with Google again.');
  }
  const res = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(45000),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg = payload?.error?.message || `Google Sheets API HTTP ${res.status}`;
    const err = new Error(apiMsg);
    err.status = res.status;
    throw err;
  }
  return payload;
}

function findOverviewSheetMeta(sheetsList) {
  if (!Array.isArray(sheetsList)) return null;
  const exact = sheetsList.find(
    (s) => String(s?.properties?.title || '').trim().toLowerCase() === 'executive summary & framework overview'
  );
  if (exact) return exact;
  return (
    sheetsList.find((s) => /executive summary|framework overview/i.test(String(s?.properties?.title || ''))) || null
  );
}

function detectOverviewSections(colAValues) {
  const colA = (colAValues || []).map((r) => String(r?.[0] || '').trim());
  const findRow = (re) => {
    const idx = colA.findIndex((v) => re.test(v));
    return idx >= 0 ? idx + 1 : -1;
  };
  return {
    rowCount: colA.length,
    hasPillarIV: colA.some((v) => /^PILLAR\s+IV\b/i.test(v)),
    pillarIIIRow: findRow(/^PILLAR\s+III\b/i),
    hasPolicyKpis: colA.some((v) => /^Tracked Policy & Statutory Signals/i.test(v)),
    phiAdjRow: findRow(/Adjusted Regime Durability (?:Index|Proxy)/i),
    hasSheets11To17: colA.some((v) => /^Sheet\s+11\b/i.test(v)),
    sheet10Row: findRow(/^Sheet\s+10\b/i),
    hasGlossary: colA.some((v) => /^4\.\s*GLOSSARY OF ABBREVIATIONS/i.test(v)),
  };
}

export async function inspectSpreadsheet({ spreadsheetId, accessToken, fetchImpl = fetch }) {
  const id = extractSpreadsheetId(spreadsheetId);
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title,sheets(properties(sheetId,title,index,gridProperties))`;
  const meta = await sheetsFetchJson(metaUrl, { accessToken, fetchImpl });
  const sheets = meta.sheets || [];
  const existingTitles = sheets.map((s) => s.properties?.title).filter(Boolean);
  const existingSet = new Set(existingTitles);

  const missingAllTabs = TELEMETRY_SHEET_TABS.filter((tab) => !existingSet.has(tab));
  const presentAllTabs = TELEMETRY_SHEET_TABS.filter((tab) => existingSet.has(tab));
  const missingPolicyCodebookTabs = POLICY_AND_CODEBOOK_TABS.filter((tab) => !existingSet.has(tab));

  const overviewMeta = findOverviewSheetMeta(sheets);
  let sheet1Status = {
    found: false,
    title: null,
    hasPillarIV: false,
    hasPolicyKpis: false,
    hasSheets11To17: false,
    hasGlossary: false,
  };

  if (overviewMeta?.properties?.title) {
    const range = encodeURIComponent(`${escapeA1SheetName(overviewMeta.properties.title)}!A1:A300`);
    const colResp = await sheetsFetchJson(
      `${SHEETS_API_BASE}/${encodeURIComponent(id)}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
      { accessToken, fetchImpl }
    );
    const sections = detectOverviewSections(colResp.values || []);
    sheet1Status = {
      found: true,
      title: overviewMeta.properties.title,
      sheetId: overviewMeta.properties.sheetId,
      rowCount: sections.rowCount,
      hasPillarIV: sections.hasPillarIV,
      hasPolicyKpis: sections.hasPolicyKpis,
      hasSheets11To17: sections.hasSheets11To17,
      hasGlossary: sections.hasGlossary,
    };
  }

  return {
    spreadsheetId: id,
    title: meta.properties?.title || 'Untitled Spreadsheet',
    totalExistingSheets: existingTitles.length,
    existingSheets: existingTitles,
    telemetryTabsTotal: TELEMETRY_SHEET_TABS.length,
    presentTelemetryTabs: presentAllTabs,
    missingTelemetryTabs: missingAllTabs,
    missingPolicyCodebookTabs,
    sheet1: sheet1Status,
  };
}

function buildHeaderStyleRequest(sheetId, rowIndexZeroBased, colCount) {
  return {
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: rowIndexZeroBased,
        endRowIndex: rowIndexZeroBased + 1,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 30 / 255, green: 41 / 255, blue: 59 / 255 },
          textFormat: {
            foregroundColor: { red: 248 / 255, green: 250 / 255, blue: 252 / 255 },
            bold: true,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  };
}

function buildSheet1KpiRows() {
  return [
    [
      'Tracked Policy & Statutory Signals',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin trackedSignals",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
      'Signals',
      '> 0 Live Multi-Outlet Feed',
      'Live Veritas + 7-Feed Zimbabwe Policy Telemetry',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin trackedSignals",Telemetry_Policy_Admin!C:C,0)),"")',
    ],
    [
      'Active Zimbabwe Cabinet Ministries',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin activeMinistries",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
      'Ministries',
      '22 Portfolios + Cross-Ministry',
      'Multi-Tier State Coverage (Tiers 1-5)',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin activeMinistries",Telemetry_Policy_Admin!C:C,0)),"")',
    ],
    [
      'Spatio-Temporal Directive Anomalies',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin anomalyCount",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
      'Anomalies',
      '|z| >= 1.5σ Cutoff',
      'Statistical Directive Surge Detection (R1)',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin anomalyCount",Telemetry_Policy_Admin!C:C,0)),"")',
    ],
    [
      'Statutory Reporting Blind Spots',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin missingDataCount",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
      'Blind Spots',
      '0 Target (Null Preserved)',
      'OAG / Treasury Disclosure Lag (D1)',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin missingDataCount",Telemetry_Policy_Admin!C:C,0)),"")',
    ],
    [
      'Cross-Ministry Policy Friction Score',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionScore",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
      'Score (0-10)',
      '< 4.0 Moderate Friction',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionRegime",Telemetry_Policy_Admin!C:C,0)),"Observed")',
      '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionScore",Telemetry_Policy_Admin!C:C,0)),"")',
    ],
    [
      '4W System Dynamics Problems Identified',
      '=IFERROR(INDEX(Telemetry_Policy_4W_Diagnosis!D:D,MATCH("System Dynamics problems identified",Telemetry_Policy_4W_Diagnosis!C:C,0)),"Sync Required")',
      'Problems',
      'WHO · WHERE · WHAT · WHEN',
      'Causal Loop Stress Tracking (R1 / R2 / D1)',
      '=IFERROR(INDEX(Telemetry_Policy_4W_Diagnosis!D:D,MATCH("System Dynamics problems identified",Telemetry_Policy_4W_Diagnosis!C:C,0)),"")',
    ],
    [
      'Deterministically Named Empirical Problems',
      '=IFERROR(INDEX(Telemetry_Policy_Named_Problems!D:D,MATCH("Tier 1 National — Deterministically Named Problems",Telemetry_Policy_Named_Problems!C:C,0)),"Sync Required")',
      'Named Problems',
      'Zero-Hallucination v1',
      'Evidence-Grounded Problem Naming (Tiers 1-5)',
      '=IFERROR(INDEX(Telemetry_Policy_Named_Problems!D:D,MATCH("Tier 1 National — Deterministically Named Problems",Telemetry_Policy_Named_Problems!C:C,0)),"")',
    ],
  ];
}

function buildSheet1DirectoryRows() {
  return [
    [
      'Sheet 11',
      'Telemetry_Policy_Admin',
      'Live 22-ministry statutory instrument, parliamentary bill, and policy RSS surveillance',
      'Spatio-temporal Z = (x - μ) / σ; anomaly_flag (|z| >= 1.5σ); null-preserved missing_data_flag',
      'Tracked signals, ministry z-scores, anomaly flags, policy friction score, reporting blind spots',
      'Governance analysts, oversight committees, civic monitors',
    ],
    [
      'Sheet 12',
      'Telemetry_Policy_4W_Diagnosis',
      '4W (WHO / WHERE / WHAT / WHEN) System Dynamics diagnostics & cluster stress index',
      'Causal loop classification (R1 Statutory, R2 Service Delivery, D1 Delay/Blind Spot, B1 Load)',
      'Problems identified, 4-cluster stress scores (0-100), 4W structured problem ledger',
      'Policy strategists, systems analysts, civil society coalitions',
    ],
    [
      'Sheet 13',
      'Telemetry_Policy_Named_Problems',
      'Deterministic Empirical Problem Identification & Naming across Tier 1 (National) and Tier 2 (Ministries)',
      'deterministic_empirical_problem_naming_v1: publisher stripping, word-boundary matching & polysemy guards',
      'Ranked named problems, severity (CRITICAL/HIGH/ELEVATED/WATCH), priority score, evidence counts & citations',
      'Parliamentary researchers, municipal advocates, investigative reporters',
    ],
    [
      'Sheet 14',
      'Codebook_Elements_Units',
      'Master KUVHURA Codebook defining every equation, parameter, abbreviation, unit, threshold, epistemic lineage tag, research pillar & workbook tab',
      'Canonical variable & abbreviation dictionary aligned across Pillars I-IV and all 24 synced Sheets tabs',
      'Complete element-to-unit reference table, glossary of abbreviations, benchmarks & epistemic honesty definitions',
      'All researchers, auditors, data engineers, external reviewers',
    ],
    [
      'Sheet 15',
      'Codebook_Ministries_Units',
      'Complete 5-tier Zimbabwe state directory: 22 Ministries, 4 Clusters, Operating Units/Parastatals, 10 Provinces & Local Authorities',
      'Tier 1 (National/Cluster) -> Tier 2 (Ministry) -> Tier 3 (Operating Unit) -> Tier 4 (Province) -> Tier 5 (Municipality)',
      'Full institutional hierarchy, entity types (Parastatal/Regulator/Utility/Directorate/Council) & boundary keywords',
      'Public administration researchers, devolution monitors, council trackers',
    ],
    [
      'Sheet 16',
      'Codebook_Problem_Taxonomy',
      'Diagnostic codebook of all 17 empirical problem themes + 3 surge/blind-spot codes and false-positive precision rules',
      'Boundary regex matching (?<![a-z0-9])kw(?![a-z0-9]); strict polysemy disambiguation & zero-signal honesty',
      'Problem code, title, category, loop code, root-cause hint & matching rules',
      'Methodology auditors, replicators, governance analysts',
    ],
    [
      'Sheet 17',
      'Synced Telemetry Suite (18 Live Tabs)',
      'Automated snapshots for Executive Summary, Durability, Praxis, EPU Sample/Audit, Pipeline Health, Social, Dual-Engine, Depth, Spatial, Treasury, Parliament, OAG/PRAZ, Land, Time Series, Forecast, Macro & ZIMSTAT',
      'Idempotent SHA-256 keyed upsert preserving all user formulas and survey sheets',
      'Live empirical metrics with Key, Synced At, Metric, Value, Unit, Period, Status, Lineage, Source',
      'Observatory operators, quantitative modelers, oversight partners',
    ],
  ];
}

async function updateSheet1OverviewDirect({ spreadsheetId, overviewMeta, accessToken, fetchImpl }) {
  const title = overviewMeta.properties.title;
  const sheetId = overviewMeta.properties.sheetId;
  const a1Sheet = escapeA1SheetName(title);
  const added = { pillarIV: false, kpisAdded: 0, sheetsAdded: 0, abbreviationsAdded: 0 };

  const readColA = async () => {
    const range = encodeURIComponent(`${a1Sheet}!A1:A300`);
    const resp = await sheetsFetchJson(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
      { accessToken, fetchImpl }
    );
    return resp.values || [];
  };

  const insertRowsBelow = async (afterOneBasedRow, rows2d) => {
    await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      accessToken,
      method: 'POST',
      fetchImpl,
      body: {
        requests: [
          {
            insertDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: afterOneBasedRow,
                endIndex: afterOneBasedRow + rows2d.length,
              },
              inheritFromBefore: true,
            },
          },
        ],
      },
    });
    const startRow = afterOneBasedRow + 1;
    const endRow = afterOneBasedRow + rows2d.length;
    await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
      accessToken,
      method: 'POST',
      fetchImpl,
      body: {
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${a1Sheet}!A${startRow}:F${endRow}`,
            values: rows2d,
          },
        ],
      },
    });
  };

  // 1. Insert PILLAR IV right below PILLAR III if not present
  let sections = detectOverviewSections(await readColA());
  if (!sections.hasPillarIV && sections.pillarIIIRow > 0) {
    await insertRowsBelow(sections.pillarIIIRow, [
      [
        'PILLAR IV',
        'Policy Administration & Multi-Tier Governance',
        '5-Tier Zimbabwe State Hierarchy & 4W System Dynamics',
        'Z = (x - μ) / σ; Deterministic Empirical Problem Naming v1 (R1 / R2 / D1 / B1)',
        'Tracks statutory directives, operating units, devolution blind spots & named empirical problems across 22 ministries, 10 provinces & 92 local authorities.',
        '',
      ],
    ]);
    added.pillarIV = true;
  }

  // 2. Insert 7 live-linked Policy Admin / 4W / Named Problems KPIs right below Φ_adj if not present
  sections = detectOverviewSections(await readColA());
  if (!sections.hasPolicyKpis && sections.phiAdjRow > 0) {
    const kpiRows = buildSheet1KpiRows();
    await insertRowsBelow(sections.phiAdjRow, kpiRows);
    added.kpisAdded = kpiRows.length;
  }

  // 3. Insert Sheets 11-17 right below Sheet 10 if not present
  sections = detectOverviewSections(await readColA());
  if (!sections.hasSheets11To17) {
    const dirRows = buildSheet1DirectoryRows();
    if (sections.sheet10Row > 0) {
      await insertRowsBelow(sections.sheet10Row, dirRows);
    } else {
      const startRow = sections.rowCount + 1;
      await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
        accessToken,
        method: 'POST',
        fetchImpl,
        body: {
          valueInputOption: 'USER_ENTERED',
          data: [{ range: `${a1Sheet}!A${startRow}:F${startRow + dirRows.length - 1}`, values: dirRows }],
        },
      });
    }
    added.sheetsAdded = dirRows.length;
  }

  // 4. Append Section 4: Glossary of Abbreviations, Symbols & Institutional Acronyms if not present
  sections = detectOverviewSections(await readColA());
  if (!sections.hasGlossary) {
    const startRow = sections.rowCount + 2; // blank separator row below Section 3
    const block = [
      ['4. GLOSSARY OF ABBREVIATIONS, SYMBOLS & INSTITUTIONAL ACRONYMS', '', '', '', '', ''],
      ['Abbreviation / Symbol', 'Full Name / Expansion', 'Category', 'Unit / Domain', 'Definition & Operational Meaning', 'Primary Sheet / Source'],
      ...SHEET1_GLOSSARY_ROWS,
    ];
    const endRow = startRow + block.length - 1;
    const currentGridRows = overviewMeta.properties?.gridProperties?.rowCount || 1000;
    const styleRequests = [
      ...(endRow > currentGridRows
        ? [
            {
              appendDimension: {
                sheetId,
                dimension: 'ROWS',
                length: endRow - currentGridRows + 10,
              },
            },
          ]
        : []),
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: startRow - 1,
            endRowIndex: startRow,
            startColumnIndex: 0,
            endColumnIndex: 6,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
            },
          },
          fields: 'userEnteredFormat.textFormat.bold',
        },
      },
      buildHeaderStyleRequest(sheetId, startRow, 6),
    ];

    if (endRow > currentGridRows) {
      await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
        accessToken,
        method: 'POST',
        fetchImpl,
        body: { requests: [styleRequests.shift()] },
      });
    }

    await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
      accessToken,
      method: 'POST',
      fetchImpl,
      body: {
        valueInputOption: 'USER_ENTERED',
        data: [{ range: `${a1Sheet}!A${startRow}:F${endRow}`, values: block }],
      },
    });

    await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      accessToken,
      method: 'POST',
      fetchImpl,
      body: { requests: styleRequests },
    });

    added.abbreviationsAdded = SHEET1_GLOSSARY_ROWS.length;
  }

  return added;
}

export async function syncWorkbookDirect({
  spreadsheetId,
  accessToken,
  groups = {},
  mode = 'full_workbook',
  updateSheet1 = true,
  fetchImpl = fetch,
}) {
  const id = extractSpreadsheetId(spreadsheetId);
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title,sheets(properties(sheetId,title,index,gridProperties))`;
  const meta = await sheetsFetchJson(metaUrl, { accessToken, fetchImpl });

  const sheetByTitle = new Map();
  for (const s of meta.sheets || []) {
    if (s?.properties?.title) sheetByTitle.set(s.properties.title, s);
  }

  let targetTabs = [];
  if (mode === 'full_workbook') {
    targetTabs = [...TELEMETRY_SHEET_TABS];
  } else if (mode === 'codebook_and_policy') {
    targetTabs = [...POLICY_AND_CODEBOOK_TABS];
  } else if (mode === 'sheet1_only') {
    targetTabs = [];
  } else {
    throw new Error(`Unsupported sync mode: ${mode}`);
  }

  // 1. Create any missing target tabs in one batchUpdate call with frozen dark headers
  const missingTabs = targetTabs.filter((tab) => !sheetByTitle.has(tab));
  const tabsCreated = [];
  if (missingTabs.length > 0) {
    const addRequests = missingTabs.map((title) => ({
      addSheet: {
        properties: {
          title,
          gridProperties: {
            rowCount: Math.max(100, (groups[title]?.length || 0) + 25),
            columnCount: TELEMETRY_HEADERS.length,
            frozenRowCount: 1,
          },
        },
      },
    }));
    const addResp = await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(id)}:batchUpdate`, {
      accessToken,
      method: 'POST',
      fetchImpl,
      body: { requests: addRequests },
    });
    const styleRequests = [];
    for (const reply of addResp.replies || []) {
      const props = reply?.addSheet?.properties;
      if (props?.title) {
        sheetByTitle.set(props.title, { properties: props });
        tabsCreated.push(props.title);
        styleRequests.push(buildHeaderStyleRequest(props.sheetId, 0, TELEMETRY_HEADERS.length));
      }
    }
    if (styleRequests.length > 0) {
      await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(id)}:batchUpdate`, {
        accessToken,
        method: 'POST',
        fetchImpl,
        body: { requests: styleRequests },
      });
    }
  }

  // 2. Read existing rows (FORMULA mode) across target tabs in one batchGet so we preserve keys and never overwrite user formulas
  const valueUpdates = [];
  let totalRowsWritten = 0;
  let skippedFormulaRows = 0;
  const tabsUpdated = [];

  if (targetTabs.length > 0) {
    const existingByTab = new Map();
    const existingTabsToRead = targetTabs.filter((tab) => !tabsCreated.includes(tab));

    if (existingTabsToRead.length > 0) {
      const params = new URLSearchParams();
      params.set('valueRenderOption', 'FORMULA');
      for (const tab of existingTabsToRead) {
        params.append('ranges', `${escapeA1SheetName(tab)}!A1:I5000`);
      }
      const batchRead = await sheetsFetchJson(
        `${SHEETS_API_BASE}/${encodeURIComponent(id)}/values:batchGet?${params.toString()}`,
        { accessToken, fetchImpl }
      );
      (batchRead.valueRanges || []).forEach((vr, idx) => {
        existingByTab.set(existingTabsToRead[idx], vr?.values || []);
      });
    }

    const resizeRequests = [];
    for (const tab of targetTabs) {
      const incoming = groups[tab] || [];
      const a1Tab = escapeA1SheetName(tab);
      const existingRows = existingByTab.get(tab) || [];
      const isFresh = tabsCreated.includes(tab) || existingRows.length === 0;

      if (isFresh) {
        const sanitized = incoming.map((row) => row.map(sanitizeCellValue));
        const allValues = [TELEMETRY_HEADERS, ...sanitized];
        const sheetMeta = sheetByTitle.get(tab);
        const gridRows = sheetMeta?.properties?.gridProperties?.rowCount || 1000;
        if (allValues.length > gridRows && sheetMeta?.properties?.sheetId != null) {
          resizeRequests.push({
            appendDimension: {
              sheetId: sheetMeta.properties.sheetId,
              dimension: 'ROWS',
              length: allValues.length - gridRows + 20,
            },
          });
        }
        valueUpdates.push({
          range: `${a1Tab}!A1:I${allValues.length}`,
          values: allValues,
        });
        totalRowsWritten += sanitized.length;
        tabsUpdated.push(tab);
        continue;
      }

      // Existing tab: build key -> 1-based row index map & check formulas
      const keyToRow = new Map();
      const formulaRowSet = new Set();
      for (let i = 1; i < existingRows.length; i++) {
        const rowVals = existingRows[i] || [];
        const keyCell = String(rowVals[0] || '').trim();
        const oneBasedRow = i + 1;
        if (keyCell && !keyToRow.has(keyCell)) {
          keyToRow.set(keyCell, oneBasedRow);
        }
        if (rowVals.some((cell) => typeof cell === 'string' && cell.startsWith('='))) {
          formulaRowSet.add(oneBasedRow);
        }
      }

      let nextRow = Math.max(2, existingRows.length + 1);
      const pending = [];
      for (const row of incoming) {
        const key = String(row[0] || '').trim();
        if (!key) continue;
        const targetRow = keyToRow.get(key) || nextRow++;
        if (formulaRowSet.has(targetRow)) {
          skippedFormulaRows += 1;
          continue;
        }
        pending.push({ row: targetRow, values: row.map(sanitizeCellValue) });
      }

      if (pending.length === 0) continue;

      const maxRow = pending.reduce((m, item) => Math.max(m, item.row), 1);
      const sheetMeta = sheetByTitle.get(tab);
      const gridRows = sheetMeta?.properties?.gridProperties?.rowCount || 1000;
      if (maxRow > gridRows && sheetMeta?.properties?.sheetId != null) {
        resizeRequests.push({
          appendDimension: {
            sheetId: sheetMeta.properties.sheetId,
            dimension: 'ROWS',
            length: maxRow - gridRows + 20,
          },
        });
      }

      // Group contiguous row updates into minimal ranges
      pending.sort((a, b) => a.row - b.row);
      let blockStart = pending[0].row;
      let blockValues = [pending[0].values];
      for (let i = 1; i < pending.length; i++) {
        if (pending[i].row === blockStart + blockValues.length) {
          blockValues.push(pending[i].values);
        } else {
          valueUpdates.push({
            range: `${a1Tab}!A${blockStart}:I${blockStart + blockValues.length - 1}`,
            values: blockValues,
          });
          blockStart = pending[i].row;
          blockValues = [pending[i].values];
        }
      }
      valueUpdates.push({
        range: `${a1Tab}!A${blockStart}:I${blockStart + blockValues.length - 1}`,
        values: blockValues,
      });
      totalRowsWritten += pending.length;
      tabsUpdated.push(tab);
    }

    if (resizeRequests.length > 0) {
      await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(id)}:batchUpdate`, {
        accessToken,
        method: 'POST',
        fetchImpl,
        body: { requests: resizeRequests },
      });
    }

    // Write in chunks of 40 ranges per values:batchUpdate request to stay well within Google Sheets API limits
    for (let i = 0; i < valueUpdates.length; i += 40) {
      await sheetsFetchJson(`${SHEETS_API_BASE}/${encodeURIComponent(id)}/values:batchUpdate`, {
        accessToken,
        method: 'POST',
        fetchImpl,
        body: {
          valueInputOption: 'USER_ENTERED',
          data: valueUpdates.slice(i, i + 40),
        },
      });
    }
  }

  // 3. Safely update Sheet 1 ("Executive Summary & Framework Overview") with Pillar IV, KPIs, Sheets 11-17 & Section 4 Abbreviations Glossary
  let sheet1Added = null;
  let sheet1Updated = false;
  if (updateSheet1) {
    const overviewMeta = findOverviewSheetMeta(Array.from(sheetByTitle.values()));
    if (overviewMeta) {
      sheet1Added = await updateSheet1OverviewDirect({
        spreadsheetId: id,
        overviewMeta,
        accessToken,
        fetchImpl,
      });
      sheet1Updated =
        sheet1Added.pillarIV ||
        sheet1Added.kpisAdded > 0 ||
        sheet1Added.sheetsAdded > 0 ||
        sheet1Added.abbreviationsAdded > 0;
    }
  }

  return {
    ok: true,
    spreadsheetId: id,
    spreadsheetTitle: meta.properties?.title || 'Untitled Spreadsheet',
    mode,
    tabsCreated,
    tabsUpdated,
    rowsWritten: totalRowsWritten,
    skippedFormulaRows,
    sheet1Updated,
    sheet1Added,
    syncedAt: new Date().toISOString(),
  };
}
