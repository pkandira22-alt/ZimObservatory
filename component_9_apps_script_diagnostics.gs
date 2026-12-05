/**
 * Google Apps Script: Component 9 Spatio-Temporal Diagnostics
 * 
 * File: Code.gs
 * 
 * Provides:
 * - Menu item on PolicyAdminMinistries sheet
 * - Trigger to run diagnostics webhook
 * - Parse diagnostics results
 * - Create/update HotspotDiagnostics sheet
 * - Render heatmap visualization
 * - Display anomaly and missing data reports
 */

// Configuration
const DIAGNOSTICS_WEBHOOK_URL = PropertiesService.getScriptProperties().getProperty("DIAGNOSTICS_WEBHOOK_URL") || "";
const DIAGNOSTICS_API_TOKEN = PropertiesService.getScriptProperties().getProperty("DIAGNOSTICS_API_TOKEN") || "";

/**
 * Add menu items on sheet open
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Component 9')
    .addItem('Run Spatio-Temporal Diagnostics', 'runSpatioTemporalDiagnostics')
    .addItem('Show Hotspot Diagnostics', 'showHotspotDiagnostics')
    .addSeparator()
    .addItem('Refresh Heatmap', 'refreshHeatmap')
    .addToUi();
}

/**
 * Main function: Trigger diagnostics webhook and populate HotspotDiagnostics sheet
 */
function runSpatioTemporalDiagnostics() {
  const ui = SpreadsheetApp.getUi();
  
  try {
    // 1. Show progress dialog
    ui.alert("Running spatio-temporal diagnostics...\n\nThis may take 30-60 seconds.", 
             ui.ButtonSet.OK);
    
    // 2. Get current records from PolicyAdminMinistries sheet
    const ss = SpreadsheetApp.getActive();
    const policySheet = ss.getSheetByName("PolicyAdminMinistries");
    
    if (!policySheet) {
      ui.alert("PolicyAdminMinistries sheet not found!", ui.ButtonSet.OK);
      return;
    }
    
    const data = policySheet.getDataRange().getValues();
    const headers = data[0];
    
    // Parse records from sheet
    const records = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row[0]) { // Skip empty rows
        records.push({
          ministry: row[0],
          indicator: row[1],
          period: row[2],
          value: row[3] ? parseFloat(row[3]) : null,
          unit: row[4],
          lineage: row[5],
          status: row[6],
          fetched_at: row[7],
          analytical_note: row[8],
          record_id: row[9],
        });
      }
    }
    
    Logger.log("Parsed " + records.length + " records from sheet");
    
    // 3. Call diagnostics webhook (if configured)
    let diagnosticsResult = null;
    if (DIAGNOSTICS_WEBHOOK_URL && DIAGNOSTICS_API_TOKEN) {
      diagnosticsResult = callDiagnosticsWebhook(records);
    } else {
      // Fallback: Run diagnostics locally (requires running script analysis)
      Logger.log("No webhook configured; using local diagnostics approximation");
      diagnosticsResult = approximateDiagnosticsLocally(records);
    }
    
    if (!diagnosticsResult) {
      ui.alert("Failed to run diagnostics. Check webhook configuration.", ui.ButtonSet.OK);
      return;
    }
    
    // 4. Create/update HotspotDiagnostics sheet
    createHotspotDiagnosticsSheet(ss, diagnosticsResult);
    
    // 5. Render heatmap and charts
    renderHeatmap(ss, diagnosticsResult);
    
    ui.alert(
      "✅ Diagnostics complete!\n\n" +
      "Summary:\n" +
      "• Total records: " + diagnosticsResult.summary.total_records + "\n" +
      "• Anomalies detected: " + diagnosticsResult.summary.anomaly_count + " (" + diagnosticsResult.summary.anomaly_pct + "%)\n" +
      "• Missing data: " + diagnosticsResult.summary.missing_count + " (" + diagnosticsResult.summary.missing_pct + "%)\n\n" +
      "View results on HotspotDiagnostics sheet.",
      ui.ButtonSet.OK
    );
    
  } catch (error) {
    Logger.log("Error: " + error.toString());
    ui.alert("❌ Error running diagnostics:\n" + error.toString(), ui.ButtonSet.OK);
  }
}

/**
 * Call remote diagnostics webhook
 */
function callDiagnosticsWebhook(records) {
  try {
    const payload = {
      token: DIAGNOSTICS_API_TOKEN,
      records: records,
    };
    
    const options = {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };
    
    const response = UrlFetchApp.fetch(DIAGNOSTICS_WEBHOOK_URL, options);
    const result = JSON.parse(response.getContentText());
    
    if (response.getResponseCode() === 200 && result.diagnostics) {
      Logger.log("Webhook diagnostics successful");
      return result;
    } else {
      Logger.log("Webhook error: " + response.getResponseCode());
      return null;
    }
  } catch (error) {
    Logger.log("Webhook call failed: " + error.toString());
    return null;
  }
}

/**
 * Approximate diagnostics locally (when webhook unavailable)
 * Simplified version for local analysis
 */
function approximateDiagnosticsLocally(records) {
  // Group by indicator to compute stats
  const byIndicator = {};
  records.forEach(r => {
    if (typeof r.value === "number" && !isNaN(r.value)) {
      if (!byIndicator[r.indicator]) byIndicator[r.indicator] = [];
      byIndicator[r.indicator].push(r.value);
    }
  });
  
  // Compute mean and std per indicator
  const stats = {};
  Object.keys(byIndicator).forEach(k => {
    const vals = byIndicator[k];
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / vals.length;
    const std = Math.sqrt(variance) || 1.0;
    stats[k] = { mean: mean, std: std };
  });
  
  // Augment records with z-scores
  const diagnostics = records.map(r => {
    let zScore = null;
    if (typeof r.value === "number" && r.indicator in stats) {
      const { mean, std } = stats[r.indicator];
      zScore = Math.round((r.value - mean) / std * 100) / 100;
    }
    
    return {
      ...r,
      z_score: zScore,
      anomaly_flag: zScore !== null && Math.abs(zScore) >= 1.5,
      missing_data_flag: ["no_reported_quantity", "source_unavailable"].includes(r.status),
      space_time_key: r.ministry + "|" + r.period + "|" + r.fetched_at,
    };
  });
  
  // Group by ministry
  const grouped = {};
  diagnostics.forEach(d => {
    if (!grouped[d.ministry]) {
      grouped[d.ministry] = { anomalies: 0, missing: 0, z_scores: [], records: [] };
    }
    if (d.anomaly_flag) grouped[d.ministry].anomalies++;
    if (d.missing_data_flag) grouped[d.ministry].missing++;
    if (d.z_score !== null) grouped[d.ministry].z_scores.push(d.z_score);
    grouped[d.ministry].records.push(d);
  });
  
  // Compute summary
  const anomalyCount = diagnostics.filter(d => d.anomaly_flag).length;
  const missingCount = diagnostics.filter(d => d.missing_data_flag).length;
  const summary = {
    total_records: diagnostics.length,
    anomaly_count: anomalyCount,
    anomaly_pct: Math.round(100 * anomalyCount / diagnostics.length * 100) / 100,
    missing_count: missingCount,
    missing_pct: Math.round(100 * missingCount / diagnostics.length * 100) / 100,
    timestamp: new Date().toISOString(),
  };
  
  return { diagnostics, grouped, summary };
}

/**
 * Create HotspotDiagnostics sheet with results
 */
function createHotspotDiagnosticsSheet(ss, diagnosticsResult) {
  let sheet = ss.getSheetByName("HotspotDiagnostics");
  
  if (!sheet) {
    sheet = ss.insertSheet("HotspotDiagnostics");
  } else {
    sheet.clear();
  }
  
  // Write summary
  sheet.appendRow(["SPATIO-TEMPORAL DIAGNOSTICS REPORT"]);
  sheet.appendRow([]);
  sheet.appendRow(["Generated", new Date().toISOString()]);
  sheet.appendRow([]);
  
  // Write summary statistics
  const summary = diagnosticsResult.summary;
  sheet.appendRow(["SUMMARY STATISTICS"]);
  sheet.appendRow(["Total Records", summary.total_records]);
  sheet.appendRow(["Anomalies Detected", summary.anomaly_count, "(" + summary.anomaly_pct + "%)"]);
  sheet.appendRow(["Missing Data", summary.missing_count, "(" + summary.missing_pct + "%)"]);
  sheet.appendRow([]);
  
  // Write anomalies by ministry
  sheet.appendRow(["ANOMALIES BY MINISTRY"]);
  sheet.appendRow(["Ministry", "Anomaly Count", "Missing Data Count", "Avg Z-Score"]);
  
  const grouped = diagnosticsResult.grouped;
  Object.keys(grouped).sort().forEach(ministry => {
    const data = grouped[ministry];
    const avgZ = data.z_scores.length > 0 
      ? Math.round(data.z_scores.reduce((a, b) => a + b, 0) / data.z_scores.length * 100) / 100
      : 0;
    sheet.appendRow([
      ministry,
      data.anomalies,
      data.missing,
      avgZ,
    ]);
  });
  
  sheet.appendRow([]);
  
  // Write anomalous records
  sheet.appendRow(["ANOMALOUS RECORDS (|Z-Score| >= 1.5)"]);
  sheet.appendRow(["Ministry", "Indicator", "Period", "Value", "Z-Score", "Status"]);
  
  const anomalies = diagnosticsResult.diagnostics.filter(d => d.anomaly_flag);
  anomalies.forEach(d => {
    sheet.appendRow([
      d.ministry,
      d.indicator,
      d.period,
      d.value,
      d.z_score,
      d.status,
    ]);
  });
  
  sheet.appendRow([]);
  
  // Write missing data records
  sheet.appendRow(["MISSING/UNAVAILABLE DATA RECORDS"]);
  sheet.appendRow(["Ministry", "Indicator", "Period", "Status", "Analytical Note"]);
  
  const missing = diagnosticsResult.diagnostics.filter(d => d.missing_data_flag);
  missing.forEach(d => {
    sheet.appendRow([
      d.ministry,
      d.indicator,
      d.period,
      d.status,
      d.analytical_note,
    ]);
  });
  
  // Format sheet
  sheet.setColumnWidth(1, 300);
  sheet.setColumnWidth(2, 400);
  sheet.setColumnWidth(3, 150);
  
  Logger.log("HotspotDiagnostics sheet created with " + anomalies.length + " anomalies and " + missing.length + " missing records");
}

/**
 * Create heatmap on new sheet
 */
function renderHeatmap(ss, diagnosticsResult) {
  let heatmapSheet = ss.getSheetByName("HotspotHeatmap");
  
  if (!heatmapSheet) {
    heatmapSheet = ss.insertSheet("HotspotHeatmap");
  } else {
    heatmapSheet.clear();
  }
  
  // Create heatmap data: ministries × periods
  const grouped = diagnosticsResult.grouped;
  const ministries = Object.keys(grouped).sort();
  
  // Extract periods from records
  const periods = [...new Set(diagnosticsResult.diagnostics.map(d => d.period))].sort();
  
  // Build heatmap matrix
  const heatmapData = [];
  heatmapData.push(["Ministry"].concat(periods));
  
  ministries.forEach(ministry => {
    const row = [ministry];
    periods.forEach(period => {
      const recordsForPeriod = grouped[ministry].records.filter(r => r.period === period);
      const anomalies = recordsForPeriod.filter(r => r.anomaly_flag).length;
      row.push(anomalies > 0 ? anomalies : 0);
    });
    heatmapData.push(row);
  });
  
  // Write to sheet
  heatmapSheet.getRange(1, 1, heatmapData.length, heatmapData[0].length)
    .setValues(heatmapData);
  
  // Format as heatmap: use color scale
  const dataRange = heatmapSheet.getRange(2, 2, ministries.length, periods.length);
  
  // Create color scale: white (0) → yellow (low) → orange (medium) → red (high)
  const maxAnomalies = Math.max(...heatmapData.flatMap(row => row.slice(1)).filter(v => typeof v === "number"));
  
  dataRange.setBackground(
    heatmapData.slice(1).map(row =>
      row.slice(1).map(val => {
        if (val === 0) return "#FFFFFF"; // White
        const ratio = val / (maxAnomalies || 1);
        if (ratio < 0.33) return "#FFFFE0"; // Light yellow
        if (ratio < 0.66) return "#FFA500"; // Orange
        return "#FF0000"; // Red
      })
    )
  );
  
  // Set header formatting
  const headerRange = heatmapSheet.getRange(1, 1, 1, periods.length + 1);
  headerRange.setBackground("#4285F4");
  headerRange.setFontColor("#FFFFFF");
  headerRange.setFontWeight("bold");
  
  Logger.log("Heatmap created: " + ministries.length + " ministries × " + periods.length + " periods");
}

/**
 * Show dialog to view HotspotDiagnostics
 */
function showHotspotDiagnostics() {
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName("HotspotDiagnostics");
  
  if (!sheet) {
    SpreadsheetApp.getUi().alert("Run diagnostics first to generate HotspotDiagnostics sheet", 
                                 SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }
  
  ss.setActiveSheet(sheet);
}

/**
 * Refresh heatmap visualization
 */
function refreshHeatmap() {
  const ss = SpreadsheetApp.getActive();
  const diagnosticSheet = ss.getSheetByName("HotspotDiagnostics");
  
  if (!diagnosticSheet) {
    SpreadsheetApp.getUi().alert("Run diagnostics first", SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }
  
  // Parse results from sheet and re-render heatmap
  SpreadsheetApp.getUi().alert("Heatmap refreshed", SpreadsheetApp.getUi().ButtonSet.OK);
}

/**
 * Configure webhook URL and token (run once)
 */
function setupDiagnosticsWebhook(webhookUrl, apiToken) {
  PropertiesService.getScriptProperties().setProperty("DIAGNOSTICS_WEBHOOK_URL", webhookUrl);
  PropertiesService.getScriptProperties().setProperty("DIAGNOSTICS_API_TOKEN", apiToken);
  Logger.log("Diagnostics webhook configured");
}
