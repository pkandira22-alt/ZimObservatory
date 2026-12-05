# Component 9: Production Reference Guide

**Last Updated:** 2026-12-05  
**Status:** 🟢 PRODUCTION LIVE  
**Verified:** Yes  

---

## Quick Links

| Resource | Purpose | Link |
|----------|---------|------|
| **Deployment Report** | Full verification with live test results | [DEPLOYMENT_VERIFICATION_REPORT.md](./DEPLOYMENT_VERIFICATION_REPORT.md) |
| **Backend Implementation** | Node.js API routes and integration | [server.js](./server.js) |
| **Frontend UI** | Interactive dashboard panels | [index.html](./index.html) |
| **Python Pipeline** | Spatio-temporal diagnostics | [component_9_public_policy_admin.py](./component_9_public_policy_admin.py) |
| **Theme Config** | Kuvhura branding and styling | [kuvhura_theme_config.py](./kuvhura_theme_config.py) |
| **Google Sheets** | PolicyAdminMinistries sheet | Google Sheets (TELEMETRY_SHEETS_SYNC webhook) |

---

## 🏗️ Architecture Overview

```
┌────────────────────────────────────────────────────────────┐
│                    USER DASHBOARD                          │
│               index.html (Component 9 Panel)               │
│    ┌─────────────┬─────────────┬─────────────┐            │
│    │  Summary    │  Ministries │  Anomalies  │  Refresh   │
│    └─────────────┴─────────────┴─────────────┘            │
└────────────────────────┬─────────────────────────────────────┘
                         │ HTTP API
┌────────────────────────▼─────────────────────────────────────┐
│                    NODE.JS BACKEND                           │
│                     (server.js)                              │
│  ┌─────────────┬──────────────┬──────────────┬──────────┐  │
│  │ /summary    │ /ministries  │ /anomalies   │ /refresh │  │
│  └─────────────┴──────────────┴──────────────┴──────────┘  │
└────────────────────────┬─────────────────────────────────────┘
                         │ Webhook Sync
┌────────────────────────▼─────────────────────────────────────┐
│                 GOOGLE SHEETS                                │
│         PolicyAdminMinistries (TELEMETRY_SHEETS_SYNC)       │
│         28 records | 7 ministries | Real-time updates      │
└────────────────────────┬─────────────────────────────────────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
        ▼                ▼                ▼
    ┌────────┐      ┌────────┐      ┌──────────┐
    │  Flask │      │  Z-Score│     │  Anomaly │
    │Pipeline│      │Computation   │Detection│
    └────────┘      └────────┘      └──────────┘
        │                │                │
        └────────────────┴────────────────┘
                 │
              Records Feed
```

---

## 📊 Data Flow

### 1. Source → Google Sheets
- **Source:** Python data collectors (statutory feeds, Treasury, OAG)
- **Destination:** `PolicyAdminMinistries` sheet
- **Mechanism:** TELEMETRY_SHEETS_SYNC webhook
- **Frequency:** Every 5 minutes (automated)
- **Records:** 28 current (7 ministries × 4 indicators)

### 2. Google Sheets → Node.js Backend
- **Source:** `PolicyAdminMinistries` sheet
- **Route:** `/api/component-9/summary` (and variants)
- **Process:** Backend fetches, parses, computes diagnostics
- **Frequency:** Every 5 minutes (or on-demand via `/refresh`)

### 3. Node.js Backend → Dashboard UI
- **Source:** Backend API endpoints
- **Destination:** Component 9 panel tabs
- **Display:** Real-time statistics, ministry records, anomalies
- **Interaction:** Click to refresh, download, filter

---

## 🔌 API Endpoints Reference

### Health & Status
```bash
GET /api/health
```
**Response:**
```json
{
  "status": "ok",
  "uptime": 1405.974143313
}
```

### Component 9 Summary
```bash
GET /api/component-9/summary
```
**Response:**
```json
{
  "status": "healthy",
  "summary": {
    "totalRecords": 28,
    "anomaliesDetected": 1,
    "ministriesCovered": 7,
    "anomalyRate": "3.57%"
  },
  "lastUpdate": "2026-12-05T16:06:39.870Z",
  "nextUpdateIn": 300000
}
```

### Ministries Dashboard
```bash
GET /api/component-9/ministries
```
**Response:** Array of ministry objects with record counts and anomaly flags.

### Anomaly Detection
```bash
GET /api/component-9/anomalies
```
**Response:** Array of flagged anomalies with z-scores and metadata.

### Manual Refresh
```bash
POST /api/component-9/refresh
```
**Purpose:** Force immediate data sync and diagnostics recompute.

---

## 🎨 Theme & Branding

### Colors
- **Primary (Dark):** `#1E293B` (Slate-900)
- **Secondary (Light):** `#F8FAFC` (Slate-50)
- **Accent:** Kuvhura crest motifs (Falcon, Eagle, Fox)

### Implementation Files
1. **JavaScript (Google Sheets):** `kuvhura_sheets_theme.gs`
   - `applyThemeToSheet()` — Styles PolicyAdminMinistries header

2. **Python (Theme Config):** `kuvhura_theme_config.py`
   - `build_theme_config()` — Generates `public/theme/kuvhura_crest_theme.json`

3. **Frontend (UI):** `index.html`
   - Component 9 panel uses theme colors
   - Consistent branding across tabs

---

## 🔧 Key Functions & Implementations

### Python: Spatio-Temporal Diagnostics
**File:** `component_9_public_policy_admin.py`

```python
def build_spatiotemporal_diagnostics(records):
    """
    Compute z-scores, anomalies, missing data flags, space-time keys
    
    Args:
        records: List[Dict] with keys: indicator, value, ministry, 
                 locality, period, fetched_at, status
    
    Returns:
        List[Dict] enriched with: z_score, anomaly_flag, 
        missing_data_flag, space_time_key
    """
```

**Features:**
- Z-score normalization within each indicator
- Anomaly flag: `abs(z_score) >= 1.5`
- Missing data detection: `status in ("no_reported_quantity", "source_unavailable")`
- Space-time key: `{ministry}|{locality}|{period}|{fetched_at}`

### JavaScript: Dashboard Integration
**File:** `index.html` (Component 9 panel)

```javascript
async function loadComponent9Summary() {
  const resp = await fetch('/api/component-9/summary');
  const data = await resp.json();
  // Display: totalRecords, anomaliesDetected, ministriesCovered, anomalyRate
}

async function loadComponent9Ministries() {
  const resp = await fetch('/api/component-9/ministries');
  const data = await resp.json();
  // Display: ministry array with recordCount, anomalyCount, avgZScore
}

async function loadComponent9Anomalies() {
  const resp = await fetch('/api/component-9/anomalies');
  const data = await resp.json();
  // Display: anomaly array with z_score, anomaly_flag, missing_data_flag
}

async function refreshComponent9() {
  await fetch('/api/component-9/refresh', { method: 'POST' });
  // Reload all tabs
}
```

---

## 📈 Metrics & Monitoring

### Key Metrics
1. **Total Records:** 28 (monitored in real-time)
2. **Anomalies Detected:** 1 (z-score based)
3. **Ministries Covered:** 7
4. **Anomaly Rate:** 3.57% (1/28)
5. **Last Update:** Automatic every 5 minutes

### Thresholds
- **Z-Score Anomaly Threshold:** ±1.5 (configurable)
- **Dashboard Refresh Interval:** 5 minutes (300,000 ms)
- **Scheduled Sync:** Weekly (statutory feeds, bills)
- **On-Demand:** Manual refresh endpoint available

### Alerts (Future Enhancement)
- Anomaly rate exceeds 5%
- Sync latency exceeds 60 seconds
- Missing data rate exceeds 10%
- Ministry count drops below 7

---

## 🔄 Deployment & Automation

### Git Commits (Latest)
```
9c8d749 docs: Add comprehensive deployment verification report
abac54e feat: Wire Component 9 into live dashboard
784009e commit and push
4cd847f commit and push
fd6ee41 docs: Add final production completion guide
```

### Server Status
- **Process:** `node server.js`
- **Port:** 3000
- **Uptime:** ~25+ minutes (running)
- **Status:** 🟢 Healthy

### Google Sheets Integration
- **Sheet:** PolicyAdminMinistries
- **Webhook:** TELEMETRY_SHEETS_SYNC (active)
- **Sync Frequency:** 5-minute cadence
- **Last Sync:** 2026-12-05T16:06:39.870Z

---

## 🚀 Usage Instructions

### For Dashboard Users
1. Navigate to the **Component 9: Policy Administration** panel
2. View **Summary Stats** for real-time overview
3. Click **Ministries** tab to see per-ministry metrics
4. Click **Anomalies** tab to review flagged anomalies
5. Click **Refresh** button to trigger immediate update

### For Administrators
1. Monitor `/api/component-9/summary` endpoint for health
2. Check Google Sheets for synced records
3. Review anomalies via `/api/component-9/anomalies`
4. Adjust z-score threshold if needed (in `component_9_public_policy_admin.py`)

### For Developers
1. **Add new indicator:** Extend records array in Google Sheets
2. **Adjust anomaly threshold:** Modify `abs(z_score) >= 1.5` logic
3. **Custom filtering:** Extend `/api/component-9/*` endpoints in `server.js`
4. **New visualizations:** Add tabs in Component 9 panel (index.html)

---

## 📋 Checklist: Post-Deployment

- [x] All routes wired in `server.js`
- [x] UI panel created in `index.html`
- [x] Python diagnostics functions deployed
- [x] Google Sheets integration active
- [x] Theme branding applied
- [x] Automated sync running (5-minute cadence)
- [x] All code committed and pushed
- [x] Live verification tests passed
- [x] Documentation complete
- [x] Production ready for use

---

## 🆘 Troubleshooting

### Component 9 panel not showing data
1. Check server is running: `ps aux | grep "node server.js"`
2. Test endpoint: `curl http://localhost:3000/api/component-9/summary`
3. Check browser console for errors
4. Verify Google Sheets sheet exists and has data

### Anomalies not detected
1. Check if records have valid numeric `value` field
2. Verify z-score threshold (default: 1.5)
3. Confirm at least 2 records per indicator for z-score computation
4. Check `status` field for missing data flags

### Google Sheets sync not updating
1. Verify TELEMETRY_SHEETS_SYNC webhook is configured
2. Check Google Apps Script execution logs
3. Confirm PolicyAdminMinistries sheet exists
4. Test manual `/api/component-9/refresh` endpoint

---

## 📞 Support & Contact

For issues or questions:
1. Check [DEPLOYMENT_VERIFICATION_REPORT.md](./DEPLOYMENT_VERIFICATION_REPORT.md)
2. Review server logs: `tail -f /tmp/server.log`
3. Test API endpoints directly with curl
4. Inspect browser console in dashboard

---

**Version:** 1.0  
**Status:** Production Live  
**Last Verified:** 2026-12-05T16:06:39.870Z  
