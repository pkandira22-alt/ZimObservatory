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

function validateEpuRows(rows) {
  var seen = {};
  return Array.isArray(rows) && rows.every(function(row) {
    if (!Array.isArray(row) || row.length !== 7 ||
        typeof row[0] !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(row[0]) ||
        seen[row[0]]) return false;
    seen[row[0]] = true;
    for (var i = 1; i < 7; i += 2) {
      if (!Number.isInteger(row[i]) || !Number.isInteger(row[i + 1]) ||
          row[i] < 0 || row[i + 1] < row[i]) return false;
    }
    return true;
  });
}

function upsertEpuSamples(rows) {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(EPU_SAMPLE_SHEET);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EPU_SAMPLE_SHEET);
    sheet.getRange(1, 1, 1, EPU_SAMPLE_HEADERS.length).setValues([EPU_SAMPLE_HEADERS]);
  }
  var headers = sheet.getRange(1, 1, 1, EPU_SAMPLE_HEADERS.length).getValues()[0];
  if (headers.some(function(value, i) { return value !== EPU_SAMPLE_HEADERS[i]; })) {
    throw new Error("EPU RSS Sample headers do not match the expected layout");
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
    var range = sheet.getRange(rowNumber, 1, 1, EPU_SAMPLE_HEADERS.length);
    if (range.getFormulas()[0].some(function(formula) { return formula; })) {
      throw new Error("EPU sample row contains formulas: " + row[0]);
    }
    return {range: range, values: row.concat([new Date().toISOString(), "bbd_zw_v1_rss_sample"])};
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
  var sampleSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EPU_SAMPLE_SHEET);
  var sampleValues = sampleSheet ? sampleSheet.getDataRange().getValues() : [];
  return jsonResponse({
    available: rows.length > 0,
    rows: rows,
    updatedAt: rows.length ? rows[0][0] : null,
    epuSample: {
      headers: sampleValues.length ? sampleValues[0] : [],
      rows: sampleValues.length > 1 ? sampleValues.slice(1) : []
    }
  });
}
