function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getTelemetrySheet() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName("SocialTelemetry");
  if (!sheet) {
    sheet = spreadsheet.insertSheet("SocialTelemetry");
  }
  return sheet;
}

var EPU_SAMPLE_SHEET = "EPU RSS Sample";
var EPU_SAMPLE_HEADERS = [
  "Period (Month)", "EPU (C_1)", "Total (N_1)", "EPU (C_2)",
  "Total (N_2)", "EPU (C_3)", "Total (N_3)", "Sample Updated At",
  "Methodology Version"
];
var EPU_SEVEN_HEADERS = [
  "Period (Month)", "The Herald EPU", "The Herald Total",
  "The Chronicle EPU", "The Chronicle Total", "NewsDay EPU", "NewsDay Total",
  "Daily News EPU", "Daily News Total", "Business Weekly EPU", "Business Weekly Total",
  "The Financial Gazette EPU", "The Financial Gazette Total",
  "Zimbabwe Independent EPU", "Zimbabwe Independent Total", "Sample Updated At",
  "Methodology Version"
];

var TELEMETRY_TABS = [
  "Telemetry_Executive_Summary", "Telemetry_EPU_Sample",
  "Telemetry_Regime_Durability", "Telemetry_Phi_Praxis",
  "Telemetry_Audit_Log", "Telemetry_Pipeline_Health",
  "Telemetry_Social", "Telemetry_Dual_Engine", "Telemetry_Depth",
  "Telemetry_Spatial", "Telemetry_Treasury", "Telemetry_Audit_Oversight",
  "Telemetry_Land", "Telemetry_Time_Series", "Telemetry_Forecast",
  "Telemetry_Parliament", "Telemetry_Macro", "Telemetry_ZIMSTAT_Spatial",
  "Telemetry_Policy_Admin", "Telemetry_Policy_4W_Diagnosis",
  "Telemetry_Policy_Named_Problems",
  "Codebook_Elements_Units", "Codebook_Ministries_Units", "Codebook_Problem_Taxonomy"
];
var TELEMETRY_HEADERS = ["Key", "Synced At", "Metric", "Value", "Unit", "Period", "Status", "Lineage", "Source"];
var KUVHURA_SHEET_THEME = {
  headerBg: "#1E293B",
  headerFg: "#F8FAFC",
  accentGold: "#D4AF37",
  primaryPolicyTab: "PolicyAdminMinistries",
  frameworkOverviewTab: "Executive Summary & Framework Overview"
};

function styleTelemetryHeader_(sheet, columnCount) {
  if (!sheet) return;
  var cols = columnCount || (typeof sheet.getLastColumn === "function" ? sheet.getLastColumn() : 0);
  if (!cols || cols < 1) return;
  var headerRange = sheet.getRange(1, 1, 1, cols);
  if (typeof headerRange.setBackground === "function") {
    headerRange.setBackground(KUVHURA_SHEET_THEME.headerBg);
  }
  if (typeof headerRange.setFontColor === "function") {
    headerRange.setFontColor(KUVHURA_SHEET_THEME.headerFg);
  }
  if (typeof headerRange.setFontWeight === "function") {
    headerRange.setFontWeight("bold");
  }
  if (typeof sheet.setFrozenRows === "function") {
    sheet.setFrozenRows(1);
  }
}

function applyThemeToSheet(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var targetName = sheetName || KUVHURA_SHEET_THEME.primaryPolicyTab;
  var sheet = ss.getSheetByName(targetName);
  if (!sheet) return false;
  styleTelemetryHeader_(sheet);
  return true;
}

function applyThemeToAllTelemetrySheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var targets = [KUVHURA_SHEET_THEME.primaryPolicyTab].concat(TELEMETRY_TABS);
  var styled = 0;
  targets.forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (sheet) {
      styleTelemetryHeader_(sheet);
      styled += 1;
    }
  });
  return styled;
}

function findFrameworkOverviewSheet_(spreadsheet) {
  var direct = spreadsheet.getSheetByName(KUVHURA_SHEET_THEME.frameworkOverviewTab);
  if (direct) return direct;
  if (typeof spreadsheet.getSheets === "function") {
    var all = spreadsheet.getSheets();
    for (var i = 0; i < all.length; i++) {
      var name = String(all[i].getName() || "");
      if (/executive summary|framework overview/i.test(name)) return all[i];
    }
  }
  return null;
}

/**
 * Safely and idempotently appends Pillar IV, live-linked Policy Administration & Problem Naming
 * KPI rows, and Sheets 11-17 directory entries to Sheet 1 ("Executive Summary & Framework Overview")
 * without overwriting any existing user rows or formulas.
 */
function updateFrameworkOverviewSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = findFrameworkOverviewSheet_(ss);
  if (!sheet) return { updated: false, reason: "Executive Summary & Framework Overview tab not found" };

  var added = { pillarIV: false, kpisAdded: 0, sheetsAdded: 0, abbreviationsAdded: 0 };

  function readColA_() {
    var lastRow = sheet.getLastRow();
    if (lastRow < 1) return [];
    return sheet.getRange(1, 1, lastRow, 1).getDisplayValues().map(function(r) {
      return String(r[0] || "").trim();
    });
  }

  // 1. Insert PILLAR IV right below PILLAR III if not present
  var colA = readColA_();
  var hasPillarIV = colA.some(function(v) { return /^PILLAR\s+IV\b/i.test(v); });
  if (!hasPillarIV) {
    var pillarIIIIdx = -1;
    for (var p = 0; p < colA.length; p++) {
      if (/^PILLAR\s+III\b/i.test(colA[p])) { pillarIIIIdx = p + 1; break; }
    }
    if (pillarIIIIdx > 0 && typeof sheet.insertRowsAfter === "function") {
      sheet.insertRowsAfter(pillarIIIIdx, 1);
      sheet.getRange(pillarIIIIdx + 1, 1, 1, 6).setValues([[
        "PILLAR IV",
        "Policy Administration & Multi-Tier Governance",
        "5-Tier Zimbabwe State Hierarchy & 4W System Dynamics",
        "Z = (x - μ) / σ; Deterministic Empirical Problem Naming v1 (R1 / R2 / D1 / B1)",
        "Tracks statutory directives, operating units, devolution blind spots & named empirical problems across 22 ministries, 10 provinces & 92 local authorities.",
        ""
      ]]);
      added.pillarIV = true;
    }
  }

  // 2. Insert new live-linked Policy Administration & Deterministic Problem Naming KPI rows right below Φ_adj
  colA = readColA_();
  var hasPolicyKpi = colA.some(function(v) { return /^Tracked Policy & Statutory Signals/i.test(v); });
  if (!hasPolicyKpi) {
    var kpiAnchorRow = -1;
    for (var k = 0; k < colA.length; k++) {
      if (/Adjusted Regime Durability Index/i.test(colA[k])) { kpiAnchorRow = k + 1; break; }
    }
    var newKpiRows = [
      [
        "Tracked Policy & Statutory Signals",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin trackedSignals",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
        "Signals",
        "> 0 Live Multi-Outlet Feed",
        "Live Veritas + 7-Feed Zimbabwe Policy Telemetry",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin trackedSignals",Telemetry_Policy_Admin!C:C,0)),"")'
      ],
      [
        "Active Zimbabwe Cabinet Ministries",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin activeMinistries",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
        "Ministries",
        "22 Portfolios + Cross-Ministry",
        "Multi-Tier State Coverage (Tiers 1-5)",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin activeMinistries",Telemetry_Policy_Admin!C:C,0)),"")'
      ],
      [
        "Spatio-Temporal Directive Anomalies",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin anomalyCount",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
        "Anomalies",
        "|z| >= 1.5σ Cutoff",
        "Statistical Directive Surge Detection (R1)",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin anomalyCount",Telemetry_Policy_Admin!C:C,0)),"")'
      ],
      [
        "Statutory Reporting Blind Spots",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin missingDataCount",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
        "Blind Spots",
        "0 Target (Null Preserved)",
        "OAG / Treasury Disclosure Lag (D1)",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin missingDataCount",Telemetry_Policy_Admin!C:C,0)),"")'
      ],
      [
        "Cross-Ministry Policy Friction Score",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionScore",Telemetry_Policy_Admin!C:C,0)),"Sync Required")',
        "Score (0-10)",
        "< 4.0 Moderate Friction",
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionRegime",Telemetry_Policy_Admin!C:C,0)),"Observed")',
        '=IFERROR(INDEX(Telemetry_Policy_Admin!D:D,MATCH("Policy Admin frictionScore",Telemetry_Policy_Admin!C:C,0)),"")'
      ],
      [
        "4W System Dynamics Problems Identified",
        '=IFERROR(INDEX(Telemetry_Policy_4W_Diagnosis!D:D,MATCH("System Dynamics problems identified",Telemetry_Policy_4W_Diagnosis!C:C,0)),"Sync Required")',
        "Problems",
        "WHO · WHERE · WHAT · WHEN",
        "Causal Loop Stress Tracking (R1 / R2 / D1)",
        '=IFERROR(INDEX(Telemetry_Policy_4W_Diagnosis!D:D,MATCH("System Dynamics problems identified",Telemetry_Policy_4W_Diagnosis!C:C,0)),"")'
      ],
      [
        "Deterministically Named Empirical Problems",
        '=IFERROR(INDEX(Telemetry_Policy_Named_Problems!D:D,MATCH("Tier 1 National — Deterministically Named Problems",Telemetry_Policy_Named_Problems!C:C,0)),"Sync Required")',
        "Named Problems",
        "Zero-Hallucination v1",
        "Evidence-Grounded Problem Naming (Tiers 1-5)",
        '=IFERROR(INDEX(Telemetry_Policy_Named_Problems!D:D,MATCH("Tier 1 National — Deterministically Named Problems",Telemetry_Policy_Named_Problems!C:C,0)),"")'
      ]
    ];
    if (kpiAnchorRow > 0 && typeof sheet.insertRowsAfter === "function") {
      sheet.insertRowsAfter(kpiAnchorRow, newKpiRows.length);
      sheet.getRange(kpiAnchorRow + 1, 1, newKpiRows.length, 6).setValues(newKpiRows);
      added.kpisAdded = newKpiRows.length;
    }
  }

  // 3. Append Sheets 11-17 to Section 3 Workbook Directory if Sheet 11 is not yet listed
  colA = readColA_();
  var hasSheet11 = colA.some(function(v) { return /^Sheet\s+11\b/i.test(v); });
  if (!hasSheet11) {
    var sheet10Row = -1;
    for (var s = 0; s < colA.length; s++) {
      if (/^Sheet\s+10\b/i.test(colA[s])) { sheet10Row = s + 1; break; }
    }
    var newDirectoryRows = [
      [
        "Sheet 11",
        "Telemetry_Policy_Admin",
        "Live 22-ministry statutory instrument, parliamentary bill, and policy RSS surveillance",
        "Spatio-temporal Z = (x - μ) / σ; anomaly_flag (|z| >= 1.5σ); null-preserved missing_data_flag",
        "Tracked signals, ministry z-scores, anomaly flags, policy friction score, reporting blind spots",
        "Governance analysts, oversight committees, civic monitors"
      ],
      [
        "Sheet 12",
        "Telemetry_Policy_4W_Diagnosis",
        "4W (WHO / WHERE / WHAT / WHEN) System Dynamics diagnostics & cluster stress index",
        "Causal loop classification (R1 Statutory, R2 Service Delivery, D1 Delay/Blind Spot, B1 Load)",
        "Problems identified, 4-cluster stress scores (0-100), 4W structured problem ledger",
        "Policy strategists, systems analysts, civil society coalitions"
      ],
      [
        "Sheet 13",
        "Telemetry_Policy_Named_Problems",
        "Deterministic Empirical Problem Identification & Naming across Tier 1 (National) and Tier 2 (Ministries)",
        "deterministic_empirical_problem_naming_v1: publisher stripping, word-boundary matching & polysemy guards",
        "Ranked named problems, severity (CRITICAL/HIGH/ELEVATED/WATCH), priority score, evidence counts & citations",
        "Parliamentary researchers, municipal advocates, investigative reporters"
      ],
      [
        "Sheet 14",
        "Codebook_Elements_Units",
        "Master KUVHURA Codebook defining every equation, parameter, abbreviation, unit, threshold, epistemic lineage tag, research pillar & workbook tab",
        "Canonical variable & abbreviation dictionary aligned across Pillars I-IV and all 24 synced Sheets tabs",
        "Complete element-to-unit reference table, glossary of abbreviations, benchmarks & epistemic honesty definitions",
        "All researchers, auditors, data engineers, external reviewers"
      ],
      [
        "Sheet 15",
        "Codebook_Ministries_Units",
        "Complete 5-tier Zimbabwe state directory: 22 Ministries, 4 Clusters, Operating Units/Parastatals, 10 Provinces & Local Authorities",
        "Tier 1 (National/Cluster) -> Tier 2 (Ministry) -> Tier 3 (Operating Unit) -> Tier 4 (Province) -> Tier 5 (Municipality)",
        "Full institutional hierarchy, entity types (Parastatal/Regulator/Utility/Directorate/Council) & boundary keywords",
        "Public administration researchers, devolution monitors, council trackers"
      ],
      [
        "Sheet 16",
        "Codebook_Problem_Taxonomy",
        "Diagnostic codebook of all 17 empirical problem themes + 3 surge/blind-spot codes and false-positive precision rules",
        "Boundary regex matching (?<![a-z0-9])kw(?![a-z0-9]); strict polysemy disambiguation & zero-signal honesty",
        "Problem code, title, category, loop code, root-cause hint & matching rules",
        "Methodology auditors, replicators, governance analysts"
      ],
      [
        "Sheet 17",
        "Synced Telemetry Suite (18 Live Tabs)",
        "Automated snapshots for Executive Summary, Durability, Praxis, EPU Sample/Audit, Pipeline Health, Social, Dual-Engine, Depth, Spatial, Treasury, Parliament, OAG/PRAZ, Land, Time Series, Forecast, Macro & ZIMSTAT",
        "Idempotent SHA-256 keyed upsert (telemetry_snapshot_v1) preserving all user formulas and survey sheets",
        "Live empirical metrics with Key, Synced At, Metric, Value, Unit, Period, Status, Lineage, Source",
        "Observatory operators, quantitative modelers, oversight partners"
      ]
    ];
    if (sheet10Row > 0 && typeof sheet.insertRowsAfter === "function") {
      sheet.insertRowsAfter(sheet10Row, newDirectoryRows.length);
      sheet.getRange(sheet10Row + 1, 1, newDirectoryRows.length, 6).setValues(newDirectoryRows);
      added.sheetsAdded = newDirectoryRows.length;
    } else {
      var appendStart = sheet.getLastRow() + 1;
      sheet.getRange(appendStart, 1, newDirectoryRows.length, 6).setValues(newDirectoryRows);
      added.sheetsAdded = newDirectoryRows.length;
    }
  }

  // 4. Append Section 4: Glossary of Abbreviations, Symbols & Institutional Acronyms if not present
  colA = readColA_();
  var hasGlossary = colA.some(function(v) { return /^4\.\s*GLOSSARY OF ABBREVIATIONS/i.test(v); });
  if (!hasGlossary) {
    var glossaryRows = [
      ["Φ (Phi)", "Base Regime Durability Index", "Model Symbol · Pillar I", "Ratio", "Φ = (E * Pr * CL) / (AL * DB); quantifies autocratic survival capacity versus elite alienation and fiscal burn rates.", "Sheet 1 & Sheet 2"],
      ["Φ_adj", "Adjusted Regime Durability Index", "Model Symbol · Pillar I", "Ratio", "Φ_adj = Φ * S_m; regime durability adjusted for structural extraction, securitization, and macro drag.", "Sheet 1, Sheet 2 & Sheet 9"],
      ["S_m", "Structural Modifier", "Model Symbol · Pillar I", "Multiplier", "Composite structural drag modifier incorporating IEFR, RSR, CLP, and fiscal/macro vulnerability in Φ_adj = Φ * S_m.", "Sheet 2"],
      ["E", "Rent Extraction Intensity", "Model Parameter · Pillar I", "Index / Parameter", "Numerator factor in Φ measuring elite/state rent extraction across minerals, parastatals, and fiscal flows.", "Sheet 2 & Telemetry_Executive_Summary"],
      ["Pr", "Patronage Retention Efficiency", "Model Parameter · Pillar I", "Index / Parameter", "Numerator factor in Φ measuring capacity to convert extracted rents into elite coalition cohesion.", "Sheet 2 & Telemetry_Executive_Summary"],
      ["CL", "Coercive Leverage", "Model Parameter · Pillar I", "Index / Parameter", "Numerator factor in Φ capturing security, legal, and administrative coercive leverage.", "Sheet 2 & Telemetry_Executive_Summary"],
      ["AL", "Administrative Legitimacy", "Model Parameter · Pillar I", "Index / Parameter", "Denominator factor in Φ measuring institutional delivery effectiveness and public legitimacy.", "Sheet 2 & Telemetry_Executive_Summary"],
      ["DB", "Diaspora Remittance Buffer", "Model Parameter · Pillar I", "Index / Parameter", "Denominator factor in Φ capturing external household survival remittances that cushion acute economic shocks.", "Sheet 2 & Telemetry_Executive_Summary"],
      ["Yp", "Realized Praxis Yield", "Model Symbol · Pillar II", "Percentage / Yield", "Yp = (R * A) / (P + I + C); measures conversion of latent civic consciousness into active democratic contention.", "Sheet 1 & Sheet 3"],
      ["R", "Critical Reflection", "Model Parameter · Pillar II", "Index / Score", "Numerator factor in Yp measuring Freirean structural awareness of political-economy captivity.", "Sheet 3 & Telemetry_Phi_Praxis"],
      ["A", "Collective Action Capacity", "Model Parameter · Pillar II", "Index / Score", "Numerator factor in Yp measuring organized civic capacity to convert reflection into collective action.", "Sheet 3 & Telemetry_Phi_Praxis"],
      ["P", "Power Asymmetry Friction", "Model Parameter · Pillar II", "Index / Score", "Denominator friction term in Yp capturing institutional and economic power asymmetry.", "Sheet 3 & Sheet 5"],
      ["I", "Institutional Insulation / Influence Friction", "Model Parameter · Pillar II", "Index / Score", "Denominator friction term in Yp capturing state, legal, and media insulation against accountability.", "Sheet 3 & Sheet 5"],
      ["C", "Coercive Friction", "Model Parameter · Pillar II", "Index / Score", "Denominator friction term in Yp capturing personal, legal, and livelihood costs of civic resistance.", "Sheet 3 & Sheet 5"],
      ["IEFR", "Informal Extraction Friction Ratio", "Structural Predictor", "Ratio", "Measures informal/extractive rent friction (< 1.00 sustainable extraction; > 1.00 severe extraction friction across provinces).", "Sheet 1 & Telemetry_Spatial"],
      ["RSR", "Resource Securitization Ratio", "Structural Predictor", "Ratio", "Measures concession/enclave securitization relative to sovereign fiscal control (< 1.20 sovereign control benchmark).", "Sheet 1 & Telemetry_Spatial"],
      ["CLP", "Coercive Logistical Penetration", "Structural Predictor", "Ratio / Index", "Quantifies territorial security embedding and coercive administrative penetration (< 0.40 demilitarized benchmark).", "Sheet 1 & Telemetry_Spatial"],
      ["FSI", "Fragility State Index", "Macro-Risk Index", "Index (0-100)", "Composite macro-structural state fragility index paired with Bayesian posterior Phi on the Dual-Engine timeline.", "Sheet 9 (Dual-Engine Telemetry)"],
      ["EPU / EPU_t", "Economic Policy Uncertainty Index", "Econometric Index", "Normalized Index (Base 100)", "News-based policy uncertainty index normalized to baseline mean = 100: EPU_t = Z_t * (100 / MEAN(Z_baseline)).", "Sheet 10 & Telemetry_EPU_Sample"],
      ["BBD", "Baker, Bloom, and Davis Methodology", "Methodology", "Econometric Standard", "Standardized news-frequency Economic Policy Uncertainty methodology (Baker, Bloom & Davis, 2016) calibrated for Zimbabwe.", "Sheet 10 (Zimbabwe EPU Index)"],
      ["X_it / Y_it / Z_t", "BBD EPU Intermediate Series", "Econometric Symbols", "Scaled / Standardized", "X_it = C_it / N_it (outlet EPU share); Y_it = X_it / σ_i (standardized series); Z_t = MEAN(Y_it) across outlets.", "Sheet 10 (Zimbabwe EPU Index)"],
      ["C_it / N_it", "EPU Matched vs. Total Outlet Articles", "Econometric Symbols", "Articles", "C_it = articles in outlet i during month t matching E+P+U terms; N_it = total articles scanned in outlet i during month t.", "Sheet 10 & EPU RSS Sample"],
      ["μ / σ / Z", "Mean, Standard Deviation & Z-Score", "Statistical Symbols", "Sigma", "Z = (x - μ) / σ measures standardized deviation of ministry directive counts from peer mean μ (anomaly cutoff |z| >= 1.5σ).", "Sheet 11 (Telemetry_Policy_Admin)"],
      ["n", "Field Survey Sample Size", "Epistemic Safeguard", "Responses", "Count of verified field survey responses; survey-derived model values are strictly withheld whenever n < 5.", "Form responses 1 & Telemetry_Phi_Praxis"],
      ["4W", "WHO · WHERE · WHAT · WHEN Framework", "Policy Analysis · Pillar IV", "Structured Tuple", "Deterministic governance decomposition into Responsible Actor (WHO), Geography (WHERE), Signal/Gap (WHAT), and Time Span (WHEN).", "Sheet 12 (Telemetry_Policy_4W_Diagnosis)"],
      ["R1", "Reinforcing Loop 1 — Statutory Escalation", "System Dynamics Loop", "Loop Code", "Reinforcing cycle where rapid SIs, tax/tariff churn, curfews, or constitutional bills escalate compliance friction.", "Sheet 12 & Sheet 16"],
      ["R2", "Reinforcing Loop 2 — Service Degradation", "System Dynamics Loop", "Loop Code", "Reinforcing operational strain across urban water/sewer, power grid, health supply, education, roads, mining, or environment.", "Sheet 12 & Sheet 16"],
      ["D1", "Delay Loop 1 — Fiscal & Audit Blind Spot", "System Dynamics Loop", "Loop Code", "Oversight delay from unpublished Treasury devolution transfers, OAG local authority audit lags, or procurement opacity.", "Sheet 12 & Sheet 16"],
      ["B1", "Baseline Loop 1 — Observed Admin Load", "System Dynamics Loop", "Loop Code", "Baseline administrative activity classification when empirical signals exist without thematic or anomaly escalation.", "Sheet 12 & Sheet 16"],
      ["KPI / MoM / 3m MA", "Key Performance Indicator / Month-over-Month / 3-Month Moving Avg", "Reporting Metrics", "Scorecard / % / Index", "Headline scorecard metrics (KPI), monthly percent change (MoM), and 3-month smoothed EPU trend (3m MA).", "Sheet 1 & Sheet 10"],
      ["SI / H.B. / S.B.", "Statutory Instrument / House Bill / Senate Bill", "Legislative Instruments", "Legal Notice / Bill", "Gazetted subordinate legislation (SI) and primary Parliamentary Bills (H.B. / S.B.) ingested from Veritas Zimbabwe.", "Sheet 11 (Telemetry_Policy_Admin)"],
      ["RSS / SHA-256", "Really Simple Syndication / 256-Bit Hash Key", "Data Pipeline", "XML Feed / Key", "Live news syndication feeds (RSS) and deterministic SHA-256 row keys ensuring idempotent, duplicate-free Sheets sync.", "Sheet 11 & Sheet 17"],
      ["F_treas / F_parl", "ZimTreasury Fiscal & ParlZim Oversight Scores", "Oversight Indices", "Score (0-100)", "Live portal accessibility & disclosure scores across 10 Ministry of Finance portals (F_treas) and 5 Parliament portals (F_parl).", "Telemetry_Treasury & Telemetry_Parliament"],
      ["GDP / GNI / CPI", "Gross Domestic Product / Gross National Income / Consumer Price Index", "Macroeconomic", "Annual % / Ratio", "Core macro baselines (real GDP growth, external debt-to-GNI ratio, consumer price inflation) from World Bank / verified baselines.", "Telemetry_Macro"],
      ["ZiG / IMTT / VAT / PAYE", "Zimbabwe Gold / Intermediated Money Transfer Tax / Value Added Tax / Pay As You Earn", "Monetary & Fiscal", "Currency / Tax", "Official structured currency (ZiG) and core statutory taxes administered by RBZ and ZIMRA.", "Sheet 15 (Codebook_Ministries_Units)"],
      ["NDS1 / NDS2", "National Development Strategy 1 & 2", "National Policy Plan", "5-Year Blueprint", "Zimbabwe medium-term macroeconomic and public-sector development frameworks coordinated by OPC and Treasury.", "Sheet 15 (Codebook_Ministries_Units)"],
      ["OPC", "Office of the President and Cabinet", "Executive Coordination", "Cross-Ministry", "Apex executive coordination office overseeing all 22 Cabinet ministries and cross-ministerial directives.", "Sheet 15 (Codebook_Ministries_Units)"],
      ["OAG / PAC / PLC", "Office of the Auditor-General / Public Accounts Committee / Parliamentary Legal Committee", "Constitutional Oversight", "Audit & Parliament", "Supreme audit institution (OAG), parliamentary audit enforcement committee (PAC), and constitutional bill-scrutiny committee (PLC).", "Sheet 4, Sheet 11 & Sheet 15"],
      ["ParlZim / PRAZ", "Parliament of Zimbabwe / Procurement Regulatory Authority of Zimbabwe", "Oversight & Procurement", "Legislature / Regulator", "National legislature (ParlZim) and statutory public procurement & tender regulator (PRAZ).", "Telemetry_Parliament & Telemetry_Audit_Oversight"],
      ["ZIMSTAT / ZimLAC", "Zimbabwe National Statistics Agency / Zimbabwe Livelihoods Assessment Committee", "Official Statistics", "Statistical Agencies", "Official national statistics agency (ZIMSTAT) and inter-agency food security & rural livelihoods assessment body (ZimLAC).", "Telemetry_ZIMSTAT_Spatial & Sheet 15"],
      ["RBZ / ZIMRA", "Reserve Bank of Zimbabwe / Zimbabwe Revenue Authority", "Fiscal & Monetary · Tier 3", "Central Bank / Tax", "Central monetary authority (RBZ) and national tax & customs revenue collection authority (ZIMRA).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["ZEC / ZRP / ZDF / PSC", "Electoral Commission / Republic Police / Defence Forces / Public Service Commission", "Constitutional & Security", "Commissions / Forces", "Electoral body (ZEC), national police (ZRP), armed forces (ZDF), and civil service commission (PSC).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["RDC / CBD", "Rural District Council / Central Business District", "Local Governance · Tier 5", "Council / Urban Core", "Rural local government authority (60 RDCs + 32 urban councils = 92 local authorities) and urban commercial core (CBD).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["NatPharm / ZIMSEC / ZIMCHE / HEXCO", "National Pharmaceutical Co. / School Exams / Higher Ed Council / Higher Ed Exams", "Social Services · Tier 3", "Parastatals & Regulators", "Key health supply (NatPharm) and primary/secondary/tertiary education authorities (ZIMSEC, ZIMCHE, HEXCO).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["GMB / ZINWA / MMCZ / ZMDC", "Grain Marketing Board / Water Authority / Minerals Marketing / Mining Dev. Corp.", "Resources · Tier 3", "Parastatals", "Strategic grain (GMB), bulk water (ZINWA), mineral marketing (MMCZ), and state mining operations (ZMDC) parastatals.", "Sheet 15 (Codebook_Ministries_Units)"],
      ["ZESA / ZETDC / ZPC / ZERA / REA", "Electricity Supply / Grid Distribution / Power Co. / Energy Regulator / Rural Electrification", "Energy · Tier 3", "Utilities & Regulator", "Electricity utility group (ZESA/ZETDC/ZPC), fuel & tariff regulator (ZERA), and rural electrification agency (REA).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["ZINARA / NRZ / CAAZ", "Road Administration / National Railways / Civil Aviation Authority", "Transport · Tier 3", "Statutory & Parastatals", "Toll & road fund authority (ZINARA), national railway operator (NRZ), and civil aviation authority (CAAZ).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["NSSA / EMA / ZimParks", "National Social Security / Environmental Management Agency / Parks & Wildlife", "Social & Environment · Tier 3", "Authorities", "Mandatory pension scheme (NSSA), environmental/EIA regulator (EMA), and national parks & wildlife authority (ZimParks).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["POTRAZ / ZBC / BAZ", "Telecoms Regulator / Zimbabwe Broadcasting Corp. / Broadcasting Authority", "ICT & Media · Tier 3", "Regulators & Broadcaster", "Telecoms & postal regulator (POTRAZ), state broadcaster (ZBC), and broadcasting licensing authority (BAZ).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["ZTA / SRC / SMEDCO", "Tourism Authority / Sport & Recreation Commission / SME Development Corp.", "Economy & Social · Tier 3", "Statutory Bodies", "Tourism authority (ZTA), sport commission (SRC), and small/medium enterprise development finance parastatal (SMEDCO).", "Sheet 15 (Codebook_Ministries_Units)"],
      ["SADC / AfCFTA / IMF / AfDB", "Southern African Dev. Community / African Continental Free Trade Area / IMF / African Dev. Bank", "Regional & Multilateral", "External Institutions", "Regional trade/diplomatic blocs (SADC, AfCFTA) and multilateral debt/macro institutions (IMF, AfDB).", "Sheet 15 (Codebook_Ministries_Units)"]
    ];

    var startRow = sheet.getLastRow() + 2; // leave 1 blank separator row below Section 3
    var block = [
      ["4. GLOSSARY OF ABBREVIATIONS, SYMBOLS & INSTITUTIONAL ACRONYMS", "", "", "", "", ""],
      ["Abbreviation / Symbol", "Full Name / Expansion", "Category", "Unit / Domain", "Definition & Operational Meaning", "Primary Sheet / Source"]
    ].concat(glossaryRows);

    if (typeof sheet.getMaxRows === "function" && typeof sheet.insertRowsAfter === "function") {
      var neededEnd = startRow + block.length - 1;
      if (neededEnd > sheet.getMaxRows()) {
        sheet.insertRowsAfter(sheet.getMaxRows(), neededEnd - sheet.getMaxRows());
      }
    }
    sheet.getRange(startRow, 1, block.length, 6).setValues(block);

    var titleRange = sheet.getRange(startRow, 1, 1, 6);
    if (typeof titleRange.setFontWeight === "function") titleRange.setFontWeight("bold");
    var headerRange = sheet.getRange(startRow + 1, 1, 1, 6);
    if (typeof headerRange.setBackground === "function") headerRange.setBackground(KUVHURA_SHEET_THEME.headerBg);
    if (typeof headerRange.setFontColor === "function") headerRange.setFontColor(KUVHURA_SHEET_THEME.headerFg);
    if (typeof headerRange.setFontWeight === "function") headerRange.setFontWeight("bold");

    added.abbreviationsAdded = glossaryRows.length;
  }

  // 5. Ensure all actual sheet tabs listed in Sheets 11–17 exist with dark frozen headers
  var tabsCreated = 0;
  for (var t = 0; t < TELEMETRY_TABS.length; t++) {
    var tabName = TELEMETRY_TABS[t];
    if (!ss.getSheetByName(tabName) && typeof ss.insertSheet === "function") {
      var newSheet = ss.insertSheet(tabName);
      newSheet.getRange(1, 1, 1, TELEMETRY_HEADERS.length).setValues([TELEMETRY_HEADERS]);
      styleTelemetryHeader_(newSheet, TELEMETRY_HEADERS.length);
      tabsCreated++;
    }
  }
  added.tabsCreated = tabsCreated;

  return { updated: true, added: added };
}

function onOpen() {
  if (typeof SpreadsheetApp === "undefined" || typeof SpreadsheetApp.getUi !== "function") return;
  SpreadsheetApp.getUi()
    .createMenu("KUVHURA Theme")
    .addItem("Update Executive Summary & Abbreviations Glossary (Sheet 1)", "updateFrameworkOverviewSheet")
    .addItem("Apply Theme to PolicyAdminMinistries", "applyThemeToSheet")
    .addItem("Apply Theme to All 24 Telemetry & Codebook Tabs", "applyThemeToAllTelemetrySheets")
    .addToUi();
}

function prepareTelemetryWrites(groups) {
  if (!groups || typeof groups !== "object" || Array.isArray(groups)) throw new Error("Invalid telemetry groups");
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var writes = [];
  Object.keys(groups).forEach(function(name) {
    if (TELEMETRY_TABS.indexOf(name) < 0 || !Array.isArray(groups[name]) || groups[name].length > 5000) {
      throw new Error("Invalid telemetry tab or rows");
    }
    var sheet = spreadsheet.getSheetByName(name);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(name);
      sheet.getRange(1, 1, 1, TELEMETRY_HEADERS.length).setValues([TELEMETRY_HEADERS]);
      styleTelemetryHeader_(sheet, TELEMETRY_HEADERS.length);
    }
    var headers = sheet.getRange(1, 1, 1, TELEMETRY_HEADERS.length).getValues()[0];
    if (headers.some(function(value, i) { return value !== TELEMETRY_HEADERS[i]; })) {
      throw new Error(name + " headers do not match");
    }
    var positions = Object.create(null);
    var existing = sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues() : [];
    existing.forEach(function(row, i) {
      if (row[0] && positions[row[0]]) throw new Error("Duplicate telemetry key in " + name);
      if (row[0]) positions[row[0]] = i + 2;
    });
    var seen = Object.create(null);
    var next = sheet.getLastRow() + 1;
    var pending = [];
    groups[name].forEach(function(row) {
      if (!Array.isArray(row) || row.length !== TELEMETRY_HEADERS.length ||
          typeof row[0] !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9:_.-]{0,255}$/.test(row[0]) || seen[row[0]] ||
          row.some(function(v) {
            return !(v === null || typeof v === "boolean" ||
              (typeof v === "number" && Number.isFinite(v)) ||
              (typeof v === "string" && v.length <= 2000));
          })) throw new Error("Invalid telemetry row in " + name);
      seen[row[0]] = true;
      pending.push({row: positions[row[0]] || next++, values: row.map(function(value) {
        if (value === null) return "";
        return typeof value === "string" && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
      })});
    });
    if (!pending.length) return;
    var last = Math.max.apply(null, pending.map(function(item) { return item.row; }));
    if (last > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), last - sheet.getMaxRows());
    var formulas = sheet.getRange(2, 1, last - 1, TELEMETRY_HEADERS.length).getFormulas();
    pending.sort(function(a, b) { return a.row - b.row; });
    var block = null;
    pending.forEach(function(item) {
      if (formulas[item.row - 2].some(function(formula) { return formula; })) {
        throw new Error("Telemetry row contains formulas in " + name);
      }
      if (!block || item.row !== block.start + block.values.length) {
        block = {sheet: sheet, start: item.row, values: []};
        writes.push(block);
      }
      block.values.push(item.values);
    });
  });
  return writes;
}

function validateEpuRows(rows, outletCount) {
  outletCount = outletCount || 3;
  var seen = {};
  return Array.isArray(rows) && rows.every(function(row) {
    if (!Array.isArray(row) || row.length !== 1 + 2 * outletCount ||
        typeof row[0] !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(row[0]) ||
        seen[row[0]]) return false;
    seen[row[0]] = true;
    for (var i = 1; i < row.length; i += 2) {
      if (!Number.isInteger(row[i]) || !Number.isInteger(row[i + 1]) ||
          row[i] < 0 || row[i + 1] < row[i]) return false;
    }
    return true;
  });
}

function upsertEpuSamples(rows, sheetName, methodology, headers) {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  sheetName = sheetName || EPU_SAMPLE_SHEET;
  methodology = methodology || "bbd_zw_v1_rss_sample";
  headers = headers || EPU_SAMPLE_HEADERS;
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  var currentHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  if (currentHeaders.some(function(value, i) { return value !== headers[i]; })) {
    throw new Error(sheetName + " headers do not match the expected layout");
  }
  var existing = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues()
    : [];
  var positions = {};
  existing.forEach(function(row, i) {
    if (row[0] && positions[row[0]]) throw new Error("Duplicate EPU sample month: " + row[0]);
    if (row[0]) positions[row[0]] = i + 2;
  });
  var nextRow = sheet.getLastRow() + 1;
  var writes = rows.map(function(row) {
    var rowNumber = positions[row[0]] || nextRow++;
    var range = sheet.getRange(rowNumber, 1, 1, headers.length);
    if (range.getFormulas()[0].some(function(formula) { return formula; })) {
      throw new Error("EPU sample row contains formulas: " + row[0]);
    }
    return {range: range, values: row.concat([new Date().toISOString(), methodology])};
  });
  writes.forEach(function(write) {
    write.range.offset(0, 0, 1, 1).setNumberFormat("@");
    write.range.setValues([write.values]);
  });
}

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var rawExpected = props.getProperty("SYNC_TOKEN") || props.getProperty("GOOGLE_SHEETS_WEB_APP_TOKEN") || "";
  var expectedToken = String(rawExpected).trim().replace(/^["']|["']$/g, "");
  if (!expectedToken) {
    return jsonResponse({status: "error", message: "SYNC_TOKEN is not configured"});
  }

  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (error) {
    return jsonResponse({status: "error", message: "Invalid JSON payload"});
  }

  var incomingToken = String(data.token || "").trim().replace(/^["']|["']$/g, "");
  if (!incomingToken || incomingToken !== expectedToken) {
    return jsonResponse({status: "error", message: "Unauthorized"});
  }
  if (data.type === "telemetry_snapshot_v1") {
    var telemetryLock = LockService.getScriptLock();
    if (!telemetryLock.tryLock(10000)) return jsonResponse({status: "error", message: "Another sync is in progress"});
    try {
      var writes = prepareTelemetryWrites(data.groups);
      var rowCount = 0;
      writes.forEach(function(write) {
        var range = write.sheet.getRange(write.start, 1, write.values.length, TELEMETRY_HEADERS.length);
        range.offset(0, 0, write.values.length, 1).setNumberFormat("@");
        range.setValues(write.values);
        rowCount += write.values.length;
      });
      return jsonResponse({status: "success", rowsWritten: rowCount});
    } catch (err) {
      return jsonResponse({status: "error", message: err && err.message ? err.message : String(err)});
    } finally {
      telemetryLock.releaseLock();
    }
  }
  if (data.type === "update_framework_overview_v1") {
    var fwLock = LockService.getScriptLock();
    if (!fwLock.tryLock(10000)) return jsonResponse({status: "error", message: "Another sync is in progress"});
    try {
      var fwResult = updateFrameworkOverviewSheet();
      return jsonResponse({status: fwResult.updated ? "success" : "skipped", result: fwResult});
    } catch (err) {
      return jsonResponse({status: "error", message: err && err.message ? err.message : String(err)});
    } finally {
      fwLock.releaseLock();
    }
  }
  if (data.type === "epu_archive" || data.type === "epu_archive_v3") {
    var sevenOutlets = data.type === "epu_archive_v3";
    if (!validateEpuRows(data.rows, sevenOutlets ? 7 : 3)) {
      return jsonResponse({status: "error", message: "Invalid EPU archive rows"});
    }
    var archiveLock = LockService.getScriptLock();
    if (!archiveLock.tryLock(10000)) {
      return jsonResponse({status: "error", message: "Another sync is in progress"});
    }
    try {
      if (data.rows.length) {
        if (sevenOutlets) {
          upsertEpuSamples(data.rows, "EPU Seven-Outlet Sample", "bbd_zw_v3_seven_outlet_rss", EPU_SEVEN_HEADERS);
        } else {
          upsertEpuSamples(data.rows, "EPU Accumulated Sample", "bbd_zw_v2_accumulated_rss");
        }
      }
      return jsonResponse({status: "success", epuRowsWritten: data.rows.length});
    } catch (err) {
      return jsonResponse({status: "error", message: err && err.message ? err.message : String(err)});
    } finally {
      archiveLock.releaseLock();
    }
  }
  if (!Array.isArray(data.rows) || data.rows.some(function(row) {
    return !Array.isArray(row) || row.length !== 5;
  })) {
    return jsonResponse({status: "error", message: "Invalid telemetry rows"});
  }
  if (data.epuRows !== undefined && !validateEpuRows(data.epuRows)) {
    return jsonResponse({status: "error", message: "Invalid EPU sample rows"});
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse({status: "error", message: "Another sync is in progress"});
  }

  try {
    if (data.epuRows && data.epuRows.length) upsertEpuSamples(data.epuRows);
    var sheet = getTelemetrySheet();
    var values = [[
      "Timestamp",
      "Hashtag / Vector",
      "Mention_Count",
      "Narrative_Velocity",
      "Polarization_Index"
    ]].concat(data.rows);
    sheet.clearContents();
    sheet.getRange(1, 1, values.length, values[0].length).setValues(values);
    return jsonResponse({status: "success", epuRowsWritten: data.epuRows ? data.epuRows.length : 0});
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  var sheet = getTelemetrySheet();
  var values = sheet.getDataRange().getValues();
  var rows = values.length > 1 ? values.slice(1) : [];
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sampleSheet = spreadsheet.getSheetByName("EPU Seven-Outlet Sample")
    || spreadsheet.getSheetByName("EPU Accumulated Sample")
    || spreadsheet.getSheetByName(EPU_SAMPLE_SHEET);
  var sampleValues = sampleSheet ? sampleSheet.getDataRange().getValues() : [];
  return jsonResponse({
    available: rows.length > 0,
    bridgeVersion: "codebook_v5",
    telemetryTabs: TELEMETRY_TABS,
    rows: rows,
    updatedAt: rows.length ? rows[0][0] : null,
    epuSample: {
      sheetName: sampleSheet ? sampleSheet.getName() : null,
      headers: sampleValues.length ? sampleValues[0] : [],
      rows: sampleValues.length > 1 ? sampleValues.slice(1) : []
    }
  });
}
