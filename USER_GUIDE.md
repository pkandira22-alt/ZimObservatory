# 📚 USER GUIDE: ZIM OBSERVATORY v3.0

**Version:** 3.0.0  
**Last Updated:** December 5, 2026  
**Audience:** End Users, Administrators, Data Analysts  

---

### KUVHURA landing console

On the main `index.html` page, switch between **Overview**, **Dual-Core / Policy**, and **Spatio-Temporal Hotspots** without leaving the landing console. The views reflect the existing telemetry, policy, timeline and map statuses; `--` indicates data is not available. The spatial view shows context rather than a live hotspot classification. Follow its links to explore the full map or policy diagnostics. The tabs also support the arrow, Home and End keys.

Layer navigation above the main analytical panels and within the structural and risk monitors provides quick access to their existing sections. Telemetry updates and pending states are highlighted without changing the underlying values; animations respect the browser's reduced-motion preference. The EPU and unified component dashboards use the same visual direction.

## 🎯 Quick Start (5 minutes)

### For Policy Administrators
1. Open Google Sheet: `PolicyAdminMinistries`
2. Data auto-syncs every 15 minutes (or manually trigger)
3. Use filters to find records by ministry, indicator, or date
4. View anomalies in `HotspotDiagnostics` tab

### For Data Analysts
1. Navigate to Dashboard: `http://localhost:8000`
2. Click "Reports" to download CSV/Excel
3. Use date range picker for custom periods
4. Export visualizations as PNG/PDF

### For Developers
1. Access API: `http://localhost:9000/api`
2. Subscribe to WebSocket: `ws://localhost:8000/ws/live-updates`
3. Read API docs: `http://localhost:9000/docs`

---

## 📊 SECTION 1: ACCESSING THE DASHBOARD

### 1.1 Web Dashboard (Primary Interface)

**URL:** `http://localhost:8000`

#### Dashboard Components
```
┌─────────────────────────────────────────────────────┐
│  ZIM OBSERVATORY v3.0                      🔄 Sync  │
├─────────────────────────────────────────────────────┤
│                                                       │
│  📈 Key Metrics                                      │
│  ├─ Total Records: 1,250                            │
│  ├─ Last Sync: 15:27:11 UTC                         │
│  ├─ Data Quality: 98.5%                             │
│  └─ Anomalies Detected: 15                          │
│                                                       │
│  🗂️ Ministries (10)                                  │
│  Health | Finance | Education | Infrastructure | …  │
│                                                       │
│  📋 Recent Records                                   │
│  ├─ Ministry of Health, covid_cases: 1250           │
│  ├─ Ministry of Finance, revenue: 2.5B              │
│  └─ 1,248 more records                              │
│                                                       │
│  🔍 Filters                                          │
│  Ministry: [All ▼]  Indicator: [All ▼]  Date: [🗓️]  │
│                                                       │
│  📥 Actions: Download CSV | Export PDF | View API  │
└─────────────────────────────────────────────────────┘
```

#### How to Use Dashboard
1. **View Summary:** Dashboard loads with all data
2. **Filter Data:** Select ministry or indicator from dropdowns
3. **Check Anomalies:** 🚩 Red flags indicate anomalies
4. **Export Report:** Click "Download CSV" or "Export PDF"
5. **Real-time Updates:** Automatically refreshes every 10s

---

### 1.2 Google Sheets Interface

**Sheet Name:** `PolicyAdminMinistries`

#### Sheet Structure
```
Column A: ministry (Text)
Column B: indicator (Text)
Column C: value (Number or Blank)
Column D: locality (Text)
Column E: period (Text: YYYY-WXX)
Column F: fetched_at (Timestamp: ISO 8601)
Column G: source (Text)
Column H: z_score (Number or Blank)
Column I: anomaly_flag (Boolean)
```

#### How to Use Google Sheets
1. **View All Data:** Open `PolicyAdminMinistries` sheet
2. **Filter by Ministry:** Click column A header → "Filter by condition"
3. **Sort by Date:** Click column F → "Sort Z→A"
4. **Find Anomalies:** Column I shows TRUE for anomalies
5. **Check Z-Score:** Column H shows statistical deviation (-3 to +3 is normal)

#### Example Query Patterns
```
Find all records for Ministry of Health:
├─ Filter: ministry = "Ministry of Health"
├─ Result: Shows all health indicators

Find anomalies in the last 7 days:
├─ Filter: fetched_at ≥ TODAY()-7
├─ AND: anomaly_flag = TRUE
├─ Result: Shows concerning trends

Find records with missing values:
├─ Filter: value is empty
├─ Result: Shows incomplete data
```

---

### 1.3 HotspotDiagnostics Tab

**Purpose:** Detect spatio-temporal anomalies

#### How to Access
1. Open Google Sheet: `PolicyAdminMinistries`
2. Click "HotspotDiagnostics" tab (at bottom)
3. View heatmap of anomalies by ministry and date

#### Heatmap Legend
```
🟢 Green: Normal range (z-score: -1.5 to +1.5)
🟡 Yellow: Warning zone (z-score: -2 to -1.5 or +1.5 to +2)
🔴 Red: Critical anomaly (z-score: < -2 or > +2)
⚫ Black: Missing data
```

#### How to Read Heatmap
- **X-axis:** Time periods (weeks)
- **Y-axis:** Ministries
- **Cell Color:** Indicates data quality/anomaly status
- **Click Cell:** Shows details (value, z-score, source)

---

## 📥 SECTION 2: DOWNLOADING & EXPORTING REPORTS

### 2.1 Dashboard Export (Recommended)

#### Step 1: Select Date Range
```
Dashboard → "Reports" → Date Range Picker
├─ Start: Select start date (or "Last 30 days")
├─ End: Select end date
└─ Apply
```

#### Step 2: Choose Export Format
```
Options:
├─ CSV (for Excel/Python analysis)
├─ JSON (for API integration)
├─ PDF (for printing/sharing)
└─ XLSX (for Excel formulas)
```

#### Step 3: Filter (Optional)
```
Filter Options:
├─ By Ministry (select one or multiple)
├─ By Indicator Type (budgets, performance, risk)
├─ By Data Quality (complete, incomplete, anomalies)
└─ Apply Filter
```

#### Step 4: Download
```
Click "Download [FORMAT]" button
└─ File appears in Downloads folder
```

### 2.2 Google Sheets Export

#### Method A: Built-in Export
```
PolicyAdminMinistries sheet
├─ Select data range (Ctrl+A)
├─ File → Download
├─ Select format: CSV, XLSX, PDF, ODS
└─ File downloads
```

#### Method B: Custom Query
```
1. Create new sheet "My Query"
2. Use FILTER() function:
   =FILTER(
     PolicyAdminMinistries!A:I,
     PolicyAdminMinistries!A:A = "Ministry of Health",
     PolicyAdminMinistries!F:F ≥ TODAY()-30
   )
3. Right-click → Download as CSV
```

#### Method C: Google Apps Script
```javascript
// In Apps Script Editor:
function exportToCsv() {
  const sheet = SpreadsheetApp.getActive().getSheetByName("PolicyAdminMinistries");
  const data = sheet.getDataRange().getValues();
  const csv = data.map(row => row.map(cell => `"${cell}"`).join(",")).join("\n");
  
  // Create a new blob and save
  DriveApp.createFile("PolicyAdminMinistries_Export.csv", csv);
}
```

---

### 2.3 Report Summaries by Component

#### Component 1: Policy Indicators
**Location:** Dashboard → Reports → "Policy Indicators Summary"

**What You Get:**
- Total records: X,XXX
- Coverage: XX% of ministries
- Last update: HH:MM UTC
- Quality score: XX%

**Download Options:** CSV, PDF, JSON

#### Component 2: Anomaly Report
**Location:** Dashboard → Reports → "Anomalies & Hotspots"

**What You Get:**
- Anomalies detected: XX
- Critical (red): X
- Warning (yellow): X
- Trending anomalies: [List]
- Root causes: [Extracted insights]

**Download Options:** PDF (with charts), CSV (raw data)

#### Component 3: Performance Metrics
**Location:** Dashboard → Reports → "System Performance"

**What You Get:**
- Sync success rate: XX%
- Average sync time: Xs
- Data quality: XX.X%
- Uptime: XX%
- API response time: XXms

**Download Options:** JSON, CSV

#### Component 4: Spatio-Temporal Analysis
**Location:** Dashboard → Reports → "Spatio-Temporal Hotspots"

**What You Get:**
- Heatmap of anomalies (ministry × time)
- Geographic distribution
- Temporal trends
- Cluster analysis

**Download Options:** PNG (chart), PDF, JSON (raw)

---

## 🔧 SECTION 3: INTERACTIVE USER-FRIENDLY INTERFACE

### 3.1 Dashboard Navigation

#### Main Menu
```
┌─ Home (Dashboard)
├─ 📊 Reports
│  ├─ Policy Indicators Summary
│  ├─ Anomalies & Hotspots
│  ├─ System Performance
│  └─ Spatio-Temporal Analysis
├─ 🔍 Search & Filter
├─ 📈 Visualizations
│  ├─ Time Series Charts
│  ├─ Distribution Plots
│  ├─ Heatmaps
│  └─ Geographic Maps
├─ ⚙️ Settings
│  ├─ Notification Preferences
│  ├─ Export Defaults
│  └─ Theme
├─ 📚 Help & Documentation
└─ 👤 User Profile
```

### 3.2 Search & Filter Interface

#### Search Bar (Top of Dashboard)
```
Search: [━━━━━━━━━━━━━━━━━] 🔍
├─ Type ministry name: "Health"
├─ Type indicator: "covid_cases"
├─ Type date: "2026-11-01"
└─ Results update in real-time
```

#### Advanced Filters
```
Filters ⚙️

Ministry: [Select one or many]
  ☐ Ministry of Health
  ☐ Ministry of Finance
  ☐ Ministry of Education
  ☐ Infrastructure & Transportation
  ...

Indicator Category:
  ☐ Budgets & Allocations
  ☐ Performance Metrics
  ☐ Risk Indicators
  ☐ Spatio-temporal Data

Date Range:
  From: [📅 2026-11-05]
  To:   [📅 2026-12-05]

Data Quality:
  ☐ Complete records only
  ☐ Show missing values
  ☐ Show anomalies

Apply | Reset | Save Filter
```

### 3.3 Visualization Gallery

#### Charts Available
```
1. Line Chart
   └─ Trend over time by ministry
   └─ Show: Multiple lines or stacked
   
2. Bar Chart
   └─ Compare values across ministries
   └─ Show: Horizontal or vertical
   
3. Heatmap
   └─ Ministry × Period intensity
   └─ Color: Green (normal) → Yellow → Red (anomaly)
   
4. Scatter Plot
   └─ Correlations between indicators
   └─ Bubble size: Record count
   
5. Geographic Map
   └─ Data distribution by locality
   └─ Clusters: Show regions with anomalies
```

#### How to Customize Charts
```
Chart → ⚙️ Settings
├─ X-axis: Select column
├─ Y-axis: Select metric
├─ Color by: Ministry / Indicator / Quality
├─ Aggregation: Sum / Average / Count / Max / Min
├─ Stacked: Yes / No
├─ Show labels: Yes / No
├─ Legend: Top / Bottom / Right / Hide
└─ Save as Template
```

---

### 3.4 Real-Time Notifications

#### Notification Types
```
🟢 Info: "New data synced (5 records)"
🟡 Warning: "Data quality: 85% (below 90% target)"
🔴 Critical: "Anomaly detected: Health ministry variance ±3σ"
⚫ Maintenance: "Scheduled sync at 00:00 UTC"
```

#### Notification Settings
```
Notifications ⚙️

Email Alerts:
  ☑️ Critical anomalies (immediately)
  ☐ Weekly summaries
  ☐ Monthly performance reports

Dashboard Popups:
  ☑️ Show when anomalies detected
  ☐ Show all data syncs
  ☑️ Show errors/failures

Quiet Hours:
  From: [22:00] To: [08:00] (Local Time)

Save Preferences
```

---

## 🔐 SECTION 4: SECURITY & PERMISSIONS

### 4.1 User Roles

| Role | View Data | Export | Edit | Settings | Admin |
|------|-----------|--------|------|----------|-------|
| Viewer | ✓ | CSV only | ✗ | ✗ | ✗ |
| Analyst | ✓ | All | ✗ | ✗ | ✗ |
| Editor | ✓ | All | ✓ | ✓ | ✗ |
| Admin | ✓ | All | ✓ | ✓ | ✓ |

### 4.2 Access Control

#### Dashboard Access
```
http://localhost:8000/login
├─ Email: [your@example.com]
├─ Password: [••••••••]
└─ Sign In
```

#### Google Sheets Access
```
PolicyAdminMinistries sheet
├─ Shared with: ministry-admins@domain.gov.zw
├─ Shared with: data-team@domain.gov.zw
└─ Public link: NO (Private)
```

#### API Keys
```
For programmatic access:
1. Settings → API Keys
2. Create new key
3. Set permissions: read-only or read-write
4. Copy key to your application
```

---

## ❓ SECTION 5: FAQ & TROUBLESHOOTING

### Q1: Why is my dashboard showing "No data"?
**A:** 
1. Check if sync is running: Dashboard → Status → Sync Status
2. Verify Google Sheets is shared: Check permissions
3. Wait 2 minutes for first sync to complete
4. Contact admin if issue persists

### Q2: How often does data sync?
**A:**
- **Automatic:** Every 15 minutes (default)
- **Manual:** Click "Sync Now" button
- **Scheduled:** Statutory feeds update Mondays; Treasury updates Fridays

### Q3: I see a red anomaly flag. Is something wrong?
**A:**
1. Click the anomaly to see details
2. Check if value is unusually high/low (z-score shown)
3. Verify data source is current
4. Report to data team if error is confirmed

### Q4: How do I export multiple records at once?
**A:**
1. Apply filters to show desired records
2. Click "Download CSV" (or Export PDF)
3. Select date range and ministry filters
4. Download starts automatically

### Q5: Can I schedule automated reports?
**A:**
Yes! Settings → Reports → Scheduled Exports
```
Report: Anomalies & Hotspots
Frequency: Weekly (every Monday)
Time: 08:00 UTC
Recipient: your@email.com
Format: PDF
```

### Q6: How do I reset my password?
**A:**
Dashboard → Sign Out → "Forgot password?" → Check email → Click link → New password

### Q7: What does z-score mean?
**A:**
- **z-score = 0:** Value is at average
- **z-score = ±1:** Within 1 standard deviation (normal)
- **z-score = ±2:** Within 2 std devs (warning)
- **z-score = ±3+:** Significant anomaly (critical)

---

## 📞 SUPPORT & DOCUMENTATION

### Quick Help
- **In-Dashboard Help:** Click "?" icon → Search or browse topics
- **Video Tutorials:** Dashboard → "Learn" → Watch guides
- **API Documentation:** `http://localhost:9000/docs`

### Contact Support
- **Email:** support@zimobservatory.gov.zw
- **Slack:** #data-support channel
- **Phone:** +263-XXX-XXXX ext. XXXX

### Additional Resources
- [API Reference](./API_REFERENCE.md)
- [Component Architecture](./COMPONENT_ARCHITECTURE.md)
- [Deployment Guide](./DEPLOYMENT_GUIDE.md)
- [System Administration](./SYSTEM_ADMIN.md)

---

