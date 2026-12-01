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
    bridgeVersion: "epu_archive_v3",
    rows: rows,
    updatedAt: rows.length ? rows[0][0] : null,
    epuSample: {
      sheetName: sampleSheet ? sampleSheet.getName() : null,
      headers: sampleValues.length ? sampleValues[0] : [],
      rows: sampleValues.length > 1 ? sampleValues.slice(1) : []
    }
  });
}
