/**
 * KUVHURA Google Sheets Theme & Formatting System
 * 
 * This Google Apps Script integrates KUVHURA's unified theme into Google Sheets,
 * providing consistent visual styling, branding, and UI patterns across all
 * dashboard sheets and monitoring interfaces.
 * 
 * Setup:
 * 1. Open Google Sheet > Extensions > Apps Script
 * 2. Copy this entire file into the script editor
 * 3. Click Deploy > New Deployment > Web App
 * 4. Grant permissions when prompted
 * 5. Run applyThemeToSheet() to apply theme to PolicyAdminMinistries tab
 */

// ============================================================================
// THEME CONFIGURATION
// ============================================================================

const KUVHURA_THEME = {
  metadata: {
    name: "KUVHURA Crest Theme",
    version: "2.0",
    description: "Unified visual identity for KUVHURA platform",
  },
  
  colors: {
    // Primary brand colors
    primaryDark: "#1E293B",        // Deep slate (headers, accents)
    primaryLight: "#F8FAFC",       // Off-white (text on dark)
    accentGold: "#D4AF37",         // Gold (emphasis, links)
    accentOrange: "#F97316",       // Orange (alerts, warnings)
    
    // Status indicators
    statusHealthy: "#10B981",      // Emerald green
    statusWarning: "#F59E0B",      // Amber
    statusError: "#EF4444",        // Red
    statusCritical: "#991B1B",     // Dark red
    
    // Data visualization
    chartPrimary: "#0EA5E9",       // Sky blue
    chartSecondary: "#8B5CF6",     // Purple
    chartTertiary: "#EC4899",      // Pink
    
    // Neutral palette
    textPrimary: "#1E293B",
    textSecondary: "#64748B",
    textLight: "#F8FAFC",
    backgroundDark: "#0F172A",
    backgroundLight: "#F1F5F9",
    border: "#E2E8F0",
  },
  
  sheets: {
    primarySheet: "PolicyAdminMinistries",
    policyAdminTab: "Telemetry_Policy_Admin",
    policyDiagnosisTab: "Telemetry_Policy_4W_Diagnosis",
    dashboardSheet: "Dashboard",
    hotspotSheet: "HotspotDiagnostics",
  },
};

// ============================================================================
// CORE THEME APPLICATION FUNCTIONS
// ============================================================================

/**
 * Apply KUVHURA theme to PolicyAdminMinistries sheet
 * 
 * This function:
 * - Formats header row with theme colors
 * - Sets font properties
 * - Freezes header row
 * - Applies consistent styling throughout
 */
function applyThemeToSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet()
    .getSheetByName(KUVHURA_THEME.sheets.primarySheet);
  
  if (!sheet) {
    Logger.log(`❌ Sheet '${KUVHURA_THEME.sheets.primarySheet}' not found`);
    return;
  }
  
  Logger.log(`✅ Applying theme to '${KUVHURA_THEME.sheets.primarySheet}'...`);
  
  // Apply header row formatting
  applyHeaderFormatting(sheet);
  
  // Freeze header row
  sheet.setFrozenRows(1);
  
  // Apply alternating row colors for readability
  applyAlternatingRowColors(sheet);
  
  // Set column widths for optimal viewing
  autoResizeColumns(sheet);
  
  // Add conditional formatting for status columns
  applyConditionalFormatting(sheet);
  
  Logger.log("✅ Theme applied successfully!");
}

/**
 * Format header row with KUVHURA theme colors
 * 
 * @param {Sheet} sheet - The sheet to format
 */
function applyHeaderFormatting(sheet) {
  const lastColumn = sheet.getLastColumn();
  const headerRange = sheet.getRange(1, 1, 1, lastColumn);
  
  // Apply color scheme
  headerRange
    .setBackground(KUVHURA_THEME.colors.primaryDark)
    .setFontColor(KUVHURA_THEME.colors.primaryLight)
    .setFontWeight("bold")
    .setFontSize(12);
  
  // Set horizontal alignment
  headerRange.setHorizontalAlignment("center");
  
  // Set text wrapping for long headers
  headerRange.setWrap(true);
  
  Logger.log(`📋 Header formatting applied to ${lastColumn} columns`);
}

/**
 * Apply alternating row colors for improved readability
 * 
 * @param {Sheet} sheet - The sheet to format
 */
function applyAlternatingRowColors(sheet) {
  const lastRow = sheet.getLastRow();
  const numCols = sheet.getLastColumn();
  if (lastRow <= 1 || numCols < 1) return;

  // Apply alternating shading strictly to data rows (row 2+), preserving row 1's #1E293B header
  const dataRowCount = lastRow - 1;
  const dataRange = sheet.getRange(2, 1, dataRowCount, numCols);
  const backgrounds = [];
  for (let i = 0; i < dataRowCount; i++) {
    const row = [];
    const color = i % 2 === 0
      ? KUVHURA_THEME.colors.backgroundLight
      : "#FFFFFF";
    for (let j = 0; j < numCols; j++) {
      row.push(color);
    }
    backgrounds.push(row);
  }

  dataRange.setBackgrounds(backgrounds);
  Logger.log(`🎨 Alternating row colors applied (${dataRowCount} data rows; header preserved)`);
}

/**
 * Auto-resize columns to fit content
 * 
 * @param {Sheet} sheet - The sheet to resize
 */
function autoResizeColumns(sheet) {
  const range = sheet.getDataRange();
  const numCols = range.getNumColumns();
  
  for (let i = 1; i <= numCols; i++) {
    sheet.autoResizeColumn(i);
  }
  
  Logger.log(`📐 Auto-resized ${numCols} columns`);
}

/**
 * Apply conditional formatting for status/metric columns
 * 
 * @param {Sheet} sheet - The sheet to format
 */
function applyConditionalFormatting(sheet) {
  const range = sheet.getDataRange();
  
  // Find status columns (look for "status" or "health" in headers)
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  
  headers.forEach((header, index) => {
    const colLetter = String.fromCharCode(65 + (index % 26));
    const colNum = index + 1;
    
    // Apply formatting to status columns
    if (header && (header.toString().toLowerCase().includes("status") || 
                   header.toString().toLowerCase().includes("health"))) {
      const rule1 = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo("healthy")
        .setBackground(KUVHURA_THEME.colors.statusHealthy)
        .setFontColor("#FFFFFF")
        .setRanges([sheet.getRange(`${colLetter}2:${colLetter}${sheet.getLastRow()}`)]);
      
      const rule2 = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo("warning")
        .setBackground(KUVHURA_THEME.colors.statusWarning)
        .setFontColor("#000000")
        .setRanges([sheet.getRange(`${colLetter}2:${colLetter}${sheet.getLastRow()}`)]);
      
      const rule3 = SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo("error")
        .setBackground(KUVHURA_THEME.colors.statusError)
        .setFontColor("#FFFFFF")
        .setRanges([sheet.getRange(`${colLetter}2:${colLetter}${sheet.getLastRow()}`)]);
      
      sheet.setConditionalFormatRules([
        ...sheet.getConditionalFormatRules(),
        rule1, rule2, rule3
      ]);
      
      Logger.log(`✅ Conditional formatting applied to column '${header}'`);
    }
  });
}

// ============================================================================
// DASHBOARD CREATION FUNCTIONS
// ============================================================================

/**
 * Create a new Dashboard sheet with KUVHURA theme
 * 
 * This function creates a summary dashboard for KUVHURA monitoring
 */
function createDashboardSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // Check if dashboard sheet already exists
  if (ss.getSheetByName(KUVHURA_THEME.sheets.dashboardSheet)) {
    Logger.log(`ℹ️ Dashboard sheet already exists`);
    return;
  }
  
  // Create new sheet
  const sheet = ss.insertSheet(KUVHURA_THEME.sheets.dashboardSheet);
  
  // Add title
  const titleRange = sheet.getRange("A1:D1");
  titleRange.setValue("KUVHURA Unified Dashboard");
  titleRange
    .setBackground(KUVHURA_THEME.colors.primaryDark)
    .setFontColor(KUVHURA_THEME.colors.accentGold)
    .setFontSize(16)
    .setFontWeight("bold");
  titleRange.mergeAcross();
  
  // Add headers
  const headers = ["Component", "Status", "Last Updated", "Health %"];
  const headerRange = sheet.getRange("A3:D3");
  headerRange.setValues([headers]);
  applyHeaderFormatting(sheet);
  
  // Set column widths
  sheet.setColumnWidth(1, 250);
  sheet.setColumnWidth(2, 120);
  sheet.setColumnWidth(3, 180);
  sheet.setColumnWidth(4, 120);
  
  Logger.log(`✅ Dashboard sheet created: '${KUVHURA_THEME.sheets.dashboardSheet}'`);
}

/**
 * Create a HotspotDiagnostics sheet for anomaly visualization
 */
function createHotspotDiagnosticsSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // Check if sheet already exists
  if (ss.getSheetByName(KUVHURA_THEME.sheets.hotspotSheet)) {
    Logger.log(`ℹ️ Hotspot Diagnostics sheet already exists`);
    return;
  }
  
  // Create new sheet
  const sheet = ss.insertSheet(KUVHURA_THEME.sheets.hotspotSheet);
  
  // Add title
  const titleRange = sheet.getRange("A1:E1");
  titleRange.setValue("KUVHURA Hotspot Diagnostics - Z-Score Anomalies");
  titleRange
    .setBackground(KUVHURA_THEME.colors.primaryDark)
    .setFontColor(KUVHURA_THEME.colors.accentOrange)
    .setFontSize(14)
    .setFontWeight("bold");
  titleRange.mergeAcross();
  
  // Add headers
  const headers = ["Ministry", "Indicator", "Z-Score", "Anomaly Flag", "Period"];
  const headerRange = sheet.getRange("A3:E3");
  headerRange.setValues([headers]);
  applyHeaderFormatting(sheet);
  
  // Set column widths
  sheet.setColumnWidth(1, 200);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 100);
  sheet.setColumnWidth(4, 150);
  sheet.setColumnWidth(5, 150);
  
  Logger.log(`✅ Hotspot Diagnostics sheet created: '${KUVHURA_THEME.sheets.hotspotSheet}'`);
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Get KUVHURA theme color by key
 * 
 * @param {string} colorKey - The color key (e.g., "primaryDark", "accentGold")
 * @return {string} Hex color code
 */
function getThemeColor(colorKey) {
  return KUVHURA_THEME.colors[colorKey] || "#1E293B";
}

/**
 * Update theme in all sheets
 * 
 * This function applies KUVHURA theme to all existing sheets
 */
function updateThemeInAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = ss.getSheets();
  
  sheets.forEach(sheet => {
    Logger.log(`📝 Processing sheet: '${sheet.getName()}'...`);
    applyHeaderFormatting(sheet);
    applyAlternatingRowColors(sheet);
  });
  
  Logger.log(`✅ Theme updated in all ${sheets.length} sheets`);
}

/**
 * Export theme configuration as JSON
 * 
 * This function logs the current theme for reference
 */
function exportThemeConfiguration() {
  const themeJson = JSON.stringify(KUVHURA_THEME, null, 2);
  Logger.log("KUVHURA Theme Configuration:\n" + themeJson);
  
  // Store in spreadsheet property for reference
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetProperty("kuvhuraTheme", JSON.stringify(KUVHURA_THEME));
  
  Logger.log("✅ Theme exported and stored in spreadsheet properties");
}

// ============================================================================
// MENU INTEGRATION
// ============================================================================

/**
 * Create custom menu for KUVHURA theme functions
 * 
 * This runs automatically when the spreadsheet opens
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  
  ui.createMenu("🦅 KUVHURA Theme")
    .addItem("✨ Apply Theme to Sheet", "applyThemeToSheet")
    .addItem("📊 Create Dashboard", "createDashboardSheet")
    .addItem("🔥 Create Hotspot Diagnostics", "createHotspotDiagnosticsSheet")
    .addSeparator()
    .addItem("🎨 Update Theme in All Sheets", "updateThemeInAllSheets")
    .addItem("💾 Export Theme Config", "exportThemeConfiguration")
    .addToUi();
  
  Logger.log("✅ KUVHURA Theme menu added to sheet");
}

// ============================================================================
// INITIALIZATION
// ============================================================================

/**
 * Initialize KUVHURA theme on first run
 */
function initializeKUVHURA() {
  Logger.log("🚀 Initializing KUVHURA Theme System...");
  
  applyThemeToSheet();
  createDashboardSheet();
  createHotspotDiagnosticsSheet();
  
  Logger.log("✅ KUVHURA initialization complete!");
  Logger.log("📌 Use the '🦅 KUVHURA Theme' menu to manage sheets and styling");
}
