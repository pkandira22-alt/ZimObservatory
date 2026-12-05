# KUVHURA Component 9: Integration & Deployment Guide

## Overview

This guide covers Steps 3 & 4 of the Component 9 rollout:
- **Step 3**: Wire TELEMETRY_SHEETS_SYNC & test end-to-end push
- **Step 4**: Enable scheduled/automated cadence & deploy backend

---

## Step 3: TELEMETRY_SHEETS_SYNC Integration & End-to-End Test

### 3.1 Understand the Data Flow

```
Component 9 Collector
  ↓ (collect_all_ministries_policy_admin_telemetry)
Telemetry Records (26 records + friction score)
  ↓ (format sheet rows)
Sheet Payload (empty string for null values, never coerced to 0)
  ↓ (POST via requests)
Google Apps Script (TELEMETRY_SHEETS_SYNC)
  ↓ (doPost handler)
PolicyAdminMinistries Sheet (Upsert by Record ID)
```

### 3.2 Deploy Google Apps Script Receiver

**Location**: Google Sheet for KUVHURA Observatory

**Steps**:

1. **Open Apps Script Editor**
   - Go to your Google Sheet
   - Extensions > Apps Script
   - Create new project "KUVHURA-Telemetry-Sync"

2. **Copy the Code**
   - Paste the full code from `test_component_9_sheets_sync.py` SAMPLE_APPS_SCRIPT_CODE
   - File name: `Sync.gs`

3. **Set Environment Token**
   - In Apps Script Editor, top menu: Execution > "Run > setToken"
   - Or execute in console:
     ```javascript
     setToken("your_secure_random_token_32chars")
     ```
   - **Example token**: `kuvhura_component9_sync_xyz123abc456`

4. **Deploy as Web App**
   - Apps Script Editor > Deploy > New Deployment
   - Type: Web App
   - Execute as: [Your account / service account]
   - Who has access: Anyone
   - **Copy the deployment URL** (looks like `https://script.google.com/macros/d/...`)

### 3.3 Configure Backend Environment

Create/update `.env` or deployment config:

```bash
# Google Sheets integration
GOOGLE_SHEETS_WEB_APP_URL=https://script.google.com/macros/d/YOUR_DEPLOYMENT_ID/usercontent/exec
SYNC_TOKEN=kuvhura_component9_sync_xyz123abc456

# Cache location (local or cloud)
TELEMETRY_CACHE_PATH=telemetry_cache.json
```

### 3.4 Verify PolicyAdminMinistries Sheet Structure

Before first sync, ensure the sheet has these columns:

| Column | Name | Format | Notes |
|--------|------|--------|-------|
| A | Ministry | Text | 22-ministry catalog |
| B | Indicator | Text | "Tracked Statutory..." or "Friction" |
| C | Period | Text | YYYY-MM (live) or YYYY-Q (quarterly) |
| D | Value | Text (not number!) | **Blank if null, never 0** |
| E | Unit | Text | "count", "ratio_0_1", "pct", "score_0_100" |
| F | Lineage | Text | "Measured Directly", "Proxy", "Conceptual" |
| G | Status | Text | "live", "cached", "no_reported_quantity" |
| H | Fetched At | Text (ISO 8601) | "2026-12-05T13:43:02Z" |
| I | Analytical Note | Text | Description of record |
| J | Record ID | Text | "pol_admin_<hash>" (unique key) |

**Important**: Column D must be **Text format**, not Number. This ensures null values stay blank.

### 3.5 Execute First Manual Test

**Test Command**:
```bash
export GOOGLE_SHEETS_WEB_APP_URL="https://script.google.com/macros/d/YOUR_ID/usercontent/exec"
export SYNC_TOKEN="kuvhura_component9_sync_xyz123abc456"
python3 -c "
from component_9_public_policy_admin import run_pipeline
import json
result = run_pipeline()
print(json.dumps(result, indent=2))
"
```

**Expected Output**:
```json
{
  "module_id": "component_9_public_policy_admin",
  "title": "Public Policy, Administration & Local Government (All Ministries)",
  "updated_at": "2026-12-05T13:43:02Z",
  "summary": {
    "total_tracked_instruments_and_bills": 0,
    "ministries_with_active_signals": 0,
    "total_cataloged_ministries": 22
  },
  "records_count": 26,
  "sheets_sync": {
    "success": true,
    "detail": "{\"success\": true, \"sheet\": \"PolicyAdminMinistries\", \"inserted\": 26, ...}",
    "rows_pushed": 26
  },
  "stochastic_stream": {
    "cross_ministry_admin_friction": {
      "raw": 25.0,
      "smoothed": 25.0,
      "volatility_std_10": 0.0,
      "regime": "Contained",
      "sample_count": 1,
      "updated_at": "2026-12-05T13:43:02Z"
    }
  }
}
```

### 3.6 Verify in Google Sheets

**Checklist**:

✅ **Rows inserted**: 26 new rows in PolicyAdminMinistries
- 22 per-ministry signal counts (1 per ministry)
- 1 Treasury devolution ratio (can be null)
- 1 OAG audit record (can be null)
- 1 Cross-ministry friction score (always computed)
- 1 Extra for safety/metadata (or adjusted count)

✅ **Null values handled correctly**:
- Treasury devolution ratio: If not provided, D column = **blank** (not 0)
- OAG qualified pct: If not provided, D column = **blank** (not 0)
- Ministry signal counts: 0.0 (since no live feeds) = "0.0"
- **This distinction matters for data integrity**

✅ **Timestamps correct**:
- H column: All times in ISO 8601 format ending with Z
- All within last 5 minutes of test run

✅ **Record IDs unique**:
- J column: Each record has unique `pol_admin_<hash>`
- Deterministic: Same ministry + period = same ID
- Enables upsert on subsequent runs

---

## Step 4: Enable Scheduled/Automated Cadence

### 4.1 Define Cadence

Component 9 uses three cadences:

| Feed | Cadence | Frequency | Trigger |
|------|---------|-----------|---------|
| Veritas SI/Bills | `live_weekly` | Every 7 days (or on-demand) | Statutory/legislative activity |
| Treasury Devolution | `quarterly` | Every 90 days | End of fiscal quarter |
| OAG Audit Report | `annual` | Every 365 days | After OAG publishes |

### 4.2 Configure Scheduled Runs

**Option A: APScheduler (Python)**

Create `scheduler_component9.py`:

```python
from apscheduler.schedulers.background import BackgroundScheduler
from component_9_public_policy_admin import run_pipeline
import logging

scheduler = BackgroundScheduler()

# Live weekly statutory/bill tracking
scheduler.add_job(
    func=run_pipeline,
    trigger="cron",
    day_of_week="0",  # Sunday
    hour=2,
    minute=0,
    id="component_9_weekly",
    name="Component 9: Weekly statutory/bill sync",
    replace_existing=True,
)

# Quarterly devolution ratio update (run on 1st of Q month)
def sync_with_treasury():
    return run_pipeline(
        treasury_devolution_anchor={
            "disbursement_ratio": 0.85,  # Update from Treasury source
            "period": "2026-Q4",
            "source_name": "Ministry of Finance Quarterly Bulletin",
        }
    )

scheduler.add_job(
    func=sync_with_treasury,
    trigger="cron",
    month="1,4,7,10",  # Jan, Apr, Jul, Oct
    day=1,
    hour=0,
    minute=0,
    id="component_9_quarterly",
    name="Component 9: Quarterly devolution sync",
    replace_existing=True,
)

# Annual OAG audit
def sync_with_oag():
    return run_pipeline(
        oag_audit_anchor={
            "qualified_or_adverse_pct": 45.0,  # Update from OAG report
            "unapproved_council_budgets": 15,
            "period": "2026 OAG Report",
            "source_name": "Office of the Auditor-General",
        }
    )

scheduler.add_job(
    func=sync_with_oag,
    trigger="cron",
    month=7,  # July (after fiscal year)
    day=1,
    hour=0,
    minute=0,
    id="component_9_annual",
    name="Component 9: Annual OAG sync",
    replace_existing=True,
)

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    scheduler.start()
    try:
        while True:
            pass
    except KeyboardInterrupt:
        scheduler.shutdown()
```

**Option B: GitHub Actions (CI/CD)**

Create `.github/workflows/component-9-sync.yml`:

```yaml
name: Component 9 - Policy Admin Sync

on:
  # Weekly statutory/bill sync
  schedule:
    - cron: '0 2 * * 0'  # Every Sunday 2 AM UTC
  
  # Manual trigger
  workflow_dispatch:

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Set up Python
        uses: actions/setup-python@v4
        with:
          python-version: '3.14'
      
      - name: Install dependencies
        run: |
          pip install -r requirements.txt
      
      - name: Run Component 9 sync
        env:
          GOOGLE_SHEETS_WEB_APP_URL: ${{ secrets.GOOGLE_SHEETS_WEB_APP_URL }}
          SYNC_TOKEN: ${{ secrets.SYNC_TOKEN }}
          TELEMETRY_CACHE_PATH: telemetry_cache.json
        run: |
          python3 component_9_public_policy_admin.py
      
      - name: Upload cache
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: telemetry-cache
          path: telemetry_cache.json
          retention-days: 30
```

### 4.3 Deploy Backend

**Server Requirements**:
- Python 3.14+ runtime
- Access to internet (for Veritas feeds + Google Sheets)
- Environment variables configured (GOOGLE_SHEETS_WEB_APP_URL, SYNC_TOKEN)
- Persistent cache volume (telemetry_cache.json)

**Deployment Options**:

1. **Render.com (Recommended for existing KUVHURA)**
   ```yaml
   # Add to render.yaml
   services:
     - type: worker
       name: component-9-scheduler
       runtime: python
       pythonVersion: '3.14'
       startCommand: python3 scheduler_component9.py
       envVars:
         - key: GOOGLE_SHEETS_WEB_APP_URL
           value: ${GOOGLE_SHEETS_WEB_APP_URL}
         - key: SYNC_TOKEN
           value: ${SYNC_TOKEN}
   ```

2. **Docker**
   ```dockerfile
   FROM python:3.14-slim
   WORKDIR /app
   COPY requirements.txt .
   RUN pip install -r requirements.txt
   COPY component_9_public_policy_admin.py .
   CMD ["python3", "component_9_public_policy_admin.py"]
   ```

3. **Cloud Functions (Google)**
   ```python
   def sync_component_9(request):
       from component_9_public_policy_admin import run_pipeline
       result = run_pipeline()
       return {
           "statusCode": 200 if result["sheets_sync"]["success"] else 500,
           "body": result
       }
   ```

### 4.4 Verify Backend Deployment

**Health Check**:
```bash
# Test locally
python3 component_9_public_policy_admin.py

# Expected exit code: 0 (success)
# Check PolicyAdminMinistries sheet for new rows
```

**Logs to Monitor**:
- Veritas feed connectivity
- Google Sheets sync success/failure
- Null value preservation (should log "no_reported_quantity" status)
- Timestamp format (all ISO 8601)

### 4.5 Enable UI/Dashboard Updates

Ensure your frontend reads the synced state:

```python
# In your Flask/FastAPI backend (epu_telemetry_api.py style)
@app.route('/api/component-9', methods=['GET'])
def get_component_9():
    cache = {}
    try:
        with open('telemetry_cache.json', 'r') as f:
            cache = json.load(f)
    except:
        pass
    
    result = cache.get('component_9_public_policy_admin', {})
    return {
        "module_id": result.get("module_id"),
        "title": result.get("title"),
        "updated_at": result.get("updated_at"),
        "summary": result.get("summary"),
        "friction_score": result.get("stochastic_stream", {}).get("cross_ministry_admin_friction", {}),
    }
```

---

## Troubleshooting

### Issue: "Null values being coerced to 0"

**Cause**: Value column in Google Sheets is Number format, not Text.

**Fix**: 
```javascript
// In Apps Script syncPolicyAdminMinistries()
const valueRange = sheet.getRange("D:D");
valueRange.setNumberFormat("@");  // Text format
```

### Issue: "POST fails with 403"

**Cause**: SYNC_TOKEN mismatch or Apps Script deployment expired.

**Fix**:
1. Verify SYNC_TOKEN matches between Apps Script and env
2. Check Apps Script deployment hasn't expired (redeploy if needed)
3. Enable Apps Script execution logs: Apps Script > Execution log

### Issue: "Veritas feeds unreachable"

**Cause**: Network/firewall blocking requests to veritaszim.net

**Fix**:
- Fallback to cached data (component_9_public_policy_admin already does this)
- Check status at https://www.veritaszim.net/statutoryinst
- Contact network admin if needed

### Issue: "Records not appearing in sheet"

**Cause**: Sheet name mismatch or Record ID not unique.

**Fix**:
1. Verify PolicyAdminMinistries sheet exists
2. Clear and re-run test
3. Check Record ID column (J) for duplicates
4. If duplicates exist, adjust make_id() logic

---

## Verification Checklist

- [ ] Apps Script deployed and accessible (test with curl)
- [ ] SYNC_TOKEN set in both Apps Script and backend
- [ ] PolicyAdminMinistries sheet exists with correct columns
- [ ] Column D (Value) is Text format, not Number
- [ ] First manual sync succeeded (26 rows ± 1)
- [ ] Null values remain blank in D column
- [ ] Timestamps in H column are ISO 8601
- [ ] Record IDs in J column are unique
- [ ] Scheduled job created (weekly/quarterly/annual)
- [ ] Backend deployed and running
- [ ] Frontend dashboard reads /api/component-9 endpoint
- [ ] Friction score appears in dashboard

---

## Next Steps

1. **Monitor First Week**
   - Check syncs happen on schedule
   - Verify null handling in sheets
   - Confirm dashboard shows component 9 data

2. **Integrate Treasury/OAG Anchors**
   - Add Treasury devolution data feed
   - Add OAG audit report parsing
   - Update quarterly/annual sync functions

3. **Dashboard Enhancement**
   - Add Component 9 friction to governance friction dashboard
   - Add per-ministry signal timeline
   - Add lineage/status legend

4. **Documentation**
   - Update KUVHURA Observatory README
   - Add Component 9 to telemetry architecture diagram
   - Document ministry catalog maintenance

---

## Support

For issues or questions:
1. Check test output: `python3 test_component_9_public_policy_admin.py`
2. Check end-to-end flow: `python3 test_component_9_sheets_sync.py`
3. Review Apps Script execution log in Google Sheet
4. Verify cache: `cat telemetry_cache.json | jq .component_9_public_policy_admin`
