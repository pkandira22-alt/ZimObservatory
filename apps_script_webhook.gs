/**
 * KUVHURA Observatory - Google Apps Script Webhook
 * 
 * Handles incoming telemetry data from Python collector and syncs to Google Sheets
 * - Receives spatio-temporal diagnostics payload
 * - Validates data integrity
 * - Upserts into PolicyAdminMinistries sheet
 * - Triggers HotspotDiagnostics chart generation
 * 
 * Version: 2.0.0
 * Phase: 2 - Live Deployment
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  SPREADSHEET_ID: PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'),
  SHEETS: {
    POLICY_ADMIN: 'PolicyAdminMinistries',
    HOTSPOT_DIAGNOSTICS: 'HotspotDiagnostics',
    SYNC_LOG: 'SyncLog'
  },
  API_KEY_HEADER: 'X-API-Key',
  EXPECTED_API_KEY: PropertiesService.getScriptProperties().getProperty('TELEMETRY_API_KEY'),
  LOG_ENABLED: true,
  MAX_RETRIES: 3,
  BATCH_SIZE: 100
};

// ============================================================================
// MAIN WEBHOOK HANDLER
// ============================================================================

/**
 * Handle incoming webhook requests from Python collector
 * 
 * Expected payload format:
 * {
 *   "records": [
 *     {
 *       "indicator": "expenditure",
 *       "value": 150000,
 *       "ministry": "Justice",
 *       "locality": "Harare",
 *       "period": "2024-Q1",
 *       "fetched_at": "2024-01-15",
 *       "status": "reported",
 *       "z_score": -0.34,
 *       "anomaly_flag": false,
 *       "missing_data_flag": false,
 *       "space_time_key": "Justice|Harare|2024-Q1|2024-01-15"
 *     }
 *   ],
 *   "timestamp": "2024-01-15T10:30:00Z",
 *   "sync_id": "sync_20240115_1030"
 * }
 */
function doPost(e) {
  try {
    // Validate API key
    if (!validateApiKey(e.parameter[CONFIG.API_KEY_HEADER])) {
      return formatResponse(401, { error: 'Unauthorized: Invalid API key' });
    }

    // Parse payload
    const payload = JSON.parse(e.postData.contents);
    
    // Validate payload structure
    if (!payload.records || !Array.isArray(payload.records)) {
      return formatResponse(400, { error: 'Invalid payload: missing or malformed records array' });
    }

    // Log sync start
    logSync('START', payload.sync_id, payload.records.length);

    // Process records in batches
    let successCount = 0;
    let errorCount = 0;
    const errors = [];

    for (let i = 0; i < payload.records.length; i += CONFIG.BATCH_SIZE) {
      const batch = payload.records.slice(i, i + CONFIG.BATCH_SIZE);
      const result = processBatch(batch);
      successCount += result.success;
      errorCount += result.errors;
      errors.push(...result.errorDetails);
    }

    // Update sync log
    logSync('COMPLETE', payload.sync_id, successCount, errorCount);

    // Trigger diagnostics chart generation if no critical errors
    if (errorCount === 0 || (successCount / (successCount + errorCount) > 0.95)) {
      generateDiagnosticsCharts();
    }

    return formatResponse(200, {
      status: 'success',
      sync_id: payload.sync_id,
      records_processed: payload.records.length,
      records_synced: successCount,
      errors: errorCount,
      error_details: errors
    });

  } catch (error) {
    logError('doPost', error.toString());
    return formatResponse(500, { error: 'Internal server error: ' + error.toString() });
  }
}

// ============================================================================
// BATCH PROCESSING
// ============================================================================

/**
 * Process a batch of telemetry records
 */
function processBatch(records) {
  const sheet = getSheet(CONFIG.SHEETS.POLICY_ADMIN);
  if (!sheet) {
    return { success: 0, errors: records.length, errorDetails: ['Sheet not found'] };
  }

  let successCount = 0;
  let errorCount = 0;
  const errorDetails = [];

  for (const record of records) {
    try {
      // Validate record
      const validation = validateRecord(record);
      if (!validation.valid) {
        errorCount++;
        errorDetails.push(`Record validation failed: ${validation.error}`);
        continue;
      }

      // Upsert into sheet
      const upserted = upsertRecord(sheet, record);
      if (upserted) {
        successCount++;
      } else {
        errorCount++;
        errorDetails.push(`Failed to upsert record: ${record.space_time_key}`);
      }

    } catch (error) {
      errorCount++;
      errorDetails.push(`Error processing record: ${error.toString()}`);
      logError('processBatch', error.toString());
    }
  }

  return { success: successCount, errors: errorCount, errorDetails };
}

// ============================================================================
// RECORD UPSERT LOGIC
// ============================================================================

/**
 * Upsert a single record into the sheet
 * Uses space_time_key as unique identifier
 */
function upsertRecord(sheet, record) {
  try {
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const data = sheet.getDataRange().getValues();
    
    // Find space_time_key column
    const keyColumnIndex = headers.indexOf('space_time_key') + 1;
    if (keyColumnIndex === 0) {
      logError('upsertRecord', 'space_time_key column not found');
      return false;
    }

    // Look for existing record
    let existingRowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][keyColumnIndex - 1] === record.space_time_key) {
        existingRowIndex = i + 1;
        break;
      }
    }

    // Build row data
    const rowData = buildRowData(headers, record);

    if (existingRowIndex > 0) {
      // Update existing record
      const range = sheet.getRange(existingRowIndex, 1, 1, rowData.length);
      range.setValues([rowData]);
      logAction(`UPDATED: ${record.space_time_key}`);
    } else {
      // Insert new record
      sheet.appendRow(rowData);
      logAction(`INSERTED: ${record.space_time_key}`);
    }

    // Format row if anomaly detected
    if (record.anomaly_flag) {
      highlightAnomalyRow(sheet, existingRowIndex || sheet.getLastRow());
    }

    return true;

  } catch (error) {
    logError('upsertRecord', error.toString());
    return false;
  }
}

/**
 * Build row data matching sheet headers
 */
function buildRowData(headers, record) {
  const row = [];
  
  for (const header of headers) {
    if (record.hasOwnProperty(header)) {
      row.push(record[header]);
    } else if (header === 'synced_at') {
      row.push(new Date().toISOString());
    } else if (header === 'sync_status') {
      row.push('success');
    } else {
      row.push('');
    }
  }

  return row;
}

/**
 * Highlight anomaly rows with orange background
 */
function highlightAnomalyRow(sheet, rowIndex) {
  try {
    const range = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn());
    range.setBackground('#FFA500');  // Orange
    range.setFontColor('#FFFFFF');   // White text
  } catch (error) {
    logError('highlightAnomalyRow', error.toString());
  }
}

// ============================================================================
// DIAGNOSTICS CHART GENERATION
// ============================================================================

/**
 * Generate or update diagnostics charts on HotspotDiagnostics sheet
 */
function generateDiagnosticsCharts() {
  try {
    const sheet = getSheet(CONFIG.SHEETS.HOTSPOT_DIAGNOSTICS);
    if (!sheet) return;

    // Build data for heatmap
    const policyData = getSheet(CONFIG.SHEETS.POLICY_ADMIN).getDataRange().getValues();
    const heatmapData = buildHeatmapData(policyData);

    // Create or update chart
    updateHeatmapChart(sheet, heatmapData);

    // Generate summary statistics
    updateSummaryStatistics(sheet, policyData);

    logAction('Diagnostics charts generated');

  } catch (error) {
    logError('generateDiagnosticsCharts', error.toString());
  }
}

/**
 * Build heatmap data from policy records
 * Groups by ministry, locality, period with z-scores
 */
function buildHeatmapData(policyData) {
  const heatmap = {};

  for (let i = 1; i < policyData.length; i++) {
    const row = policyData[i];
    const ministry = row[0];
    const locality = row[1];
    const period = row[2];
    const zScore = row[row.length - 3];  // z_score column
    const anomalyFlag = row[row.length - 2];

    const key = `${ministry}|${locality}|${period}`;
    if (!heatmap[key]) {
      heatmap[key] = {
        ministry,
        locality,
        period,
        z_scores: [],
        anomaly_count: 0
      };
    }

    if (typeof zScore === 'number') {
      heatmap[key].z_scores.push(zScore);
    }
    if (anomalyFlag === true || anomalyFlag === 'TRUE') {
      heatmap[key].anomaly_count++;
    }
  }

  return Object.values(heatmap);
}

/**
 * Update heatmap chart visualization
 */
function updateHeatmapChart(sheet, heatmapData) {
  try {
    // Create summary table
    const summaryRange = sheet.getRange('A1:E50');
    summaryRange.clearContent();

    // Add headers
    sheet.getRange(1, 1, 1, 5).setValues([[
      'Ministry',
      'Locality',
      'Period',
      'Avg Z-Score',
      'Anomalies'
    ]]);

    // Add data
    for (let i = 0; i < heatmapData.length && i < 49; i++) {
      const item = heatmapData[i];
      const avgZScore = item.z_scores.length > 0 
        ? item.z_scores.reduce((a, b) => a + b, 0) / item.z_scores.length 
        : 0;

      sheet.getRange(i + 2, 1, 1, 5).setValues([[
        item.ministry,
        item.locality,
        item.period,
        avgZScore.toFixed(2),
        item.anomaly_count
      ]]);
    }

    logAction('Heatmap chart updated');

  } catch (error) {
    logError('updateHeatmapChart', error.toString());
  }
}

/**
 * Update summary statistics on diagnostics sheet
 */
function updateSummaryStatistics(sheet, policyData) {
  try {
    let totalRecords = policyData.length - 1;
    let anomalies = 0;
    let missingData = 0;
    let avgZScore = 0;
    let zScoreCount = 0;

    for (let i = 1; i < policyData.length; i++) {
      const row = policyData[i];
      const zScore = row[row.length - 3];
      const anomalyFlag = row[row.length - 2];
      const missingFlag = row[row.length - 1];

      if (anomalyFlag === true || anomalyFlag === 'TRUE') anomalies++;
      if (missingFlag === true || missingFlag === 'TRUE') missingData++;
      
      if (typeof zScore === 'number') {
        avgZScore += zScore;
        zScoreCount++;
      }
    }

    avgZScore = zScoreCount > 0 ? avgZScore / zScoreCount : 0;

    // Write statistics
    const statsRange = sheet.getRange('G1:H6');
    statsRange.setValues([
      ['Total Records', totalRecords],
      ['Anomalies Detected', anomalies],
      ['Missing Data', missingData],
      ['Average Z-Score', avgZScore.toFixed(2)],
      ['Anomaly Rate', ((anomalies / totalRecords) * 100).toFixed(2) + '%'],
      ['Sync Status', 'Complete']
    ]);

    logAction('Summary statistics updated');

  } catch (error) {
    logError('updateSummaryStatistics', error.toString());
  }
}

// ============================================================================
// VALIDATION & UTILITY FUNCTIONS
// ============================================================================

/**
 * Validate incoming API key
 */
function validateApiKey(providedKey) {
  if (!providedKey) return false;
  if (!CONFIG.EXPECTED_API_KEY) {
    logError('validateApiKey', 'API key not configured');
    return false;
  }
  return providedKey === CONFIG.EXPECTED_API_KEY;
}

/**
 * Validate record structure and data types
 */
function validateRecord(record) {
  const requiredFields = [
    'indicator', 'value', 'ministry', 'locality',
    'period', 'fetched_at', 'status', 'space_time_key'
  ];

  for (const field of requiredFields) {
    if (record[field] === undefined || record[field] === null || record[field] === '') {
      return { valid: false, error: `Missing required field: ${field}` };
    }
  }

  // Validate data types
  if (typeof record.indicator !== 'string') {
    return { valid: false, error: 'indicator must be string' };
  }

  if (record.value !== null && typeof record.value !== 'number') {
    return { valid: false, error: 'value must be number or null' };
  }

  return { valid: true };
}

/**
 * Get sheet by name, create if doesn't exist
 */
function getSheet(sheetName) {
  try {
    const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    let sheet = ss.getSheetByName(sheetName);

    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      logAction(`Sheet created: ${sheetName}`);
    }

    return sheet;
  } catch (error) {
    logError('getSheet', error.toString());
    return null;
  }
}

/**
 * Format HTTP response
 */
function formatResponse(statusCode, data) {
  return ContentService.createTextOutput(JSON.stringify({
    status_code: statusCode,
    ...data
  })).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// LOGGING & MONITORING
// ============================================================================

/**
 * Log sync event
 */
function logSync(eventType, syncId, recordCount, errorCount = 0) {
  if (!CONFIG.LOG_ENABLED) return;

  try {
    const sheet = getSheet(CONFIG.SHEETS.SYNC_LOG);
    sheet.appendRow([
      new Date().toISOString(),
      eventType,
      syncId,
      recordCount,
      errorCount,
      errorCount === 0 ? 'SUCCESS' : 'PARTIAL_ERROR'
    ]);
  } catch (error) {
    logError('logSync', error.toString());
  }
}

/**
 * Log individual action
 */
function logAction(message) {
  if (!CONFIG.LOG_ENABLED) return;
  Logger.log(`[${new Date().toISOString()}] ${message}`);
}

/**
 * Log error
 */
function logError(context, message) {
  const errorMsg = `[ERROR] ${context}: ${message}`;
  Logger.log(errorMsg);
  
  if (CONFIG.LOG_ENABLED) {
    try {
      const sheet = getSheet(CONFIG.SHEETS.SYNC_LOG);
      sheet.appendRow([
        new Date().toISOString(),
        'ERROR',
        context,
        message,
        'N/A',
        'FAILED'
      ]);
    } catch (e) {
      // Fail silently to avoid recursive errors
    }
  }
}

// ============================================================================
// SCHEDULED TRIGGERS
// ============================================================================

/**
 * Trigger manual sync test
 * Can be called from menu or externally
 */
function triggerManualSync() {
  logAction('Manual sync triggered');
  generateDiagnosticsCharts();
}

/**
 * Set up scheduled sync (runs weekly)
 * To set up: Run this function once from Script Editor
 */
function setupScheduledSync() {
  // Delete any existing triggers
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === 'triggerScheduledSync') {
      ScriptApp.deleteTrigger(trigger);
    }
  }

  // Create new trigger: Weekly on Monday at 9 AM
  ScriptApp.newTrigger('triggerScheduledSync')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(9)
    .create();

  logAction('Weekly scheduled sync configured');
}

/**
 * Scheduled sync handler
 */
function triggerScheduledSync() {
  try {
    logAction('Scheduled sync started');
    generateDiagnosticsCharts();
    logAction('Scheduled sync completed');
  } catch (error) {
    logError('triggerScheduledSync', error.toString());
  }
}

// ============================================================================
// MENU INTEGRATION
// ============================================================================

/**
 * Add custom menu to spreadsheet
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  
  ui.createMenu('KUVHURA Observatory')
    .addItem('Manual Sync', 'triggerManualSync')
    .addItem('Generate Diagnostics Charts', 'generateDiagnosticsCharts')
    .addItem('Setup Weekly Sync', 'setupScheduledSync')
    .addItem('View Logs', 'viewSyncLogs')
    .addDivider()
    .addItem('API Configuration', 'showApiConfig')
    .addToUi();
}

/**
 * View sync logs
 */
function viewSyncLogs() {
  const sheet = getSheet(CONFIG.SHEETS.SYNC_LOG);
  SpreadsheetApp.getActiveSpreadsheet().setActiveSheet(sheet);
}

/**
 * Show API configuration dialog
 */
function showApiConfig() {
  const html = HtmlService.createHtmlOutput(`
    <p><b>KUVHURA Observatory - API Configuration</b></p>
    <p>Spreadsheet ID: ${CONFIG.SPREADSHEET_ID}</p>
    <p>API Key: ${CONFIG.EXPECTED_API_KEY ? '✅ Configured' : '❌ Not configured'}</p>
    <p><a href="https://github.com/pkandira22-alt/ZimObservatory/blob/main/DEPLOYMENT_GUIDE.md" target="_blank">
      View Deployment Guide
    </a></p>
  `);
  
  SpreadsheetApp.getUi().showModalDialog(html, 'API Configuration');
}
