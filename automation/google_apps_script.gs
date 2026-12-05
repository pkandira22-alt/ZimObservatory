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

  var added = { pillarIV: false, kpisAdded: 0, sheetsAdded: 0 };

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
        "Master KUVHURA Codebook defining every equation, parameter, unit, threshold, epistemic lineage tag, research pillar & workbook tab",
        "Canonical variable dictionary aligned across Pillars I-IV and all 24 synced Sheets tabs",
        "Complete element-to-unit reference table, scale/benchmarks, and epistemic honesty definitions",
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

  return { updated: true, added: added };
}

function onOpen() {
  if (typeof SpreadsheetApp === "undefined" || typeof SpreadsheetApp.getUi !== "function") return;
  SpreadsheetApp.getUi()
    .createMenu("KUVHURA Theme")
    .addItem("Update Executive Summary & Framework Overview (Codebook)", "updateFrameworkOverviewSheet")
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
  var expectedToken = PropertiesService.getScriptProperties().getProperty("SYNC_TOKEN");
  if (!expectedToken) {
    return jsonResponse({status: "error", message: "SYNC_TOKEN is not configured"});
  }

  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (error) {
    return jsonResponse({status: "error", message: "Invalid JSON payload"});
  }

  if (data.token !== expectedToken) {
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
    bridgeVersion: "codebook_v4",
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
