# 🚀 KUVHURA Observatory — Phase 2 Implementation Guide

**Phase:** 2 - Apps Script Integration & Live Deployment  
**Version:** 2.0.0  
**Status:** ✅ **READY TO IMPLEMENT**  
**Date:** December 5, 2024

---

## 📋 Table of Contents

1. [Overview](#overview)
2. [Step 1: Set Up Google Apps Script](#step-1-set-up-google-apps-script)
3. [Step 2: Configure Python Webhook Client](#step-2-configure-python-webhook-client)
4. [Step 3: Wire Apps Script to Sheets](#step-3-wire-apps-script-to-sheets)
5. [Step 4: Test End-to-End Sync](#step-4-test-end-to-end-sync)
6. [Step 5: Enable Scheduled Cadence](#step-5-enable-scheduled-cadence)
7. [Step 6: Deploy & Verify](#step-6-deploy--verify)
8. [Troubleshooting](#troubleshooting)

---

## 🎯 Overview

**Phase 2 Objectives:**

1. ✅ Deploy Google Apps Script webhook to receive telemetry data
2. ✅ Configure Python collector to send data via webhook
3. ✅ Wire Apps Script to automatically upsert records into `PolicyAdminMinistries`
4. ✅ Trigger diagnostic chart generation on `HotspotDiagnostics` sheet
5. ✅ Enable scheduled weekly synchronization
6. ✅ Deploy and verify end-to-end pipeline

**Files Provided:**

- `apps_script_webhook.gs` — Google Apps Script handler
- `webhook_client.py` — Python webhook client
- `PHASE_2_IMPLEMENTATION_GUIDE.md` — This guide

---

## Step 1: Set Up Google Apps Script

### 1.1 Create Google Sheets Document

If not already created, create a new Google Sheets document with the following sheets:

**Sheet 1: `PolicyAdminMinistries`** (Primary data sheet)
- Columns: ministry, locality, period, indicator, value, fetched_at, status, z_score, anomaly_flag, missing_data_flag, space_time_key, synced_at, sync_status

**Sheet 2: `HotspotDiagnostics`** (Diagnostics & charts)
- For diagnostics charts and heatmaps

**Sheet 3: `SyncLog`** (Audit trail)
- Columns: timestamp, event_type, sync_id, record_count, error_count, status

### 1.2 Deploy Apps Script

1. Open your Google Sheet
2. Click **Extensions → Apps Script**
3. Copy entire contents from [apps_script_webhook.gs](apps_script_webhook.gs)
4. Paste into the Apps Script editor
5. Save the project (name it "KUVHURA Observatory Sync")

### 1.3 Configure Script Properties

Apps Script needs configuration values stored securely:

```javascript
// In Apps Script Editor, run this once:
function configureProperties() {
  const properties = PropertiesService.getScriptProperties();
  
  // Get these values from your environment:
  properties.setProperty('SPREADSHEET_ID', 'YOUR_SPREADSHEET_ID');
  properties.setProperty('TELEMETRY_API_KEY', 'YOUR_API_KEY');
  
  Logger.log('Properties configured');
}
```

**To find your Spreadsheet ID:**
- Open your Google Sheet
- Copy the ID from the URL: `docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`

**To generate an API key:**
```bash
# On your Python server, generate a secure key:
python3 -c "import secrets; print(secrets.token_hex(32))"
```

### 1.4 Deploy as Web App

1. In Apps Script Editor, click **Deploy → New deployment**
2. Select type: **Web app**
3. Execute as: **(your account)**
4. Who has access: **Anyone with the link**
5. Click **Deploy**
6. Copy the **Deployment URL** (e.g., `https://script.google.com/macros/d/SCRIPT_ID/userweb/do`)

**Save this URL** — you'll need it for the Python client configuration.

---

## Step 2: Configure Python Webhook Client

### 2.1 Set Up Environment Variables

Create a `.env` file or export environment variables:

```bash
# Google Sheets configuration
export TELEMETRY_WEBHOOK_URL="https://script.google.com/macros/d/YOUR_SCRIPT_ID/userweb/do"
export TELEMETRY_API_KEY="YOUR_API_KEY_FROM_ABOVE"

# Flask server (if running locally)
export FLASK_ENV="development"
export SECRET_KEY="your-secret-key"

# Logging
export LOG_LEVEL="INFO"
```

### 2.2 Test Webhook Connection

```python
from webhook_client import KUVHURAWebhookClient
import os

# Initialize client
client = KUVHURAWebhookClient(
    webhook_url=os.getenv('TELEMETRY_WEBHOOK_URL'),
    api_key=os.getenv('TELEMETRY_API_KEY')
)

# Test with sample record
test_records = [
    {
        "indicator": "expenditure",
        "value": 150000,
        "ministry": "Justice",
        "locality": "Harare",
        "period": "2024-Q1",
        "fetched_at": "2024-01-15",
        "status": "reported",
        "z_score": -0.34,
        "anomaly_flag": False,
        "missing_data_flag": False,
        "space_time_key": "Justice|Harare|2024-Q1|2024-01-15"
    }
]

# Send sync
result = client.sync(test_records)

# Check results
print(f"Status: {result.status}")
print(f"Records synced: {result.records_synced}/{result.records_processed}")
print(f"Errors: {result.errors}")

client.close()
```

**Expected output:**
```
Status: success
Records synced: 1/1
Errors: 0
```

---

## Step 3: Wire Apps Script to Sheets

### 3.1 Verify Sheet Structure

Apps Script expects the following columns in `PolicyAdminMinistries`:

| Column | Data Type | Purpose |
|--------|-----------|---------|
| `ministry` | String | Ministry name |
| `locality` | String | Geographic location |
| `period` | String | Reporting period (e.g., 2024-Q1) |
| `indicator` | String | Metric name |
| `value` | Number | Metric value |
| `fetched_at` | String | ISO timestamp |
| `status` | String | Data status (reported, no_reported_quantity, etc.) |
| `z_score` | Number | Standardized score |
| `anomaly_flag` | Boolean | True if anomaly detected |
| `missing_data_flag` | Boolean | True if data missing |
| `space_time_key` | String | Composite grouping key |
| `synced_at` | String | Sync timestamp |
| `sync_status` | String | success/error |

### 3.2 Set Up Headers

If `PolicyAdminMinistries` sheet is empty:

```javascript
// Run this in Apps Script once to set up headers:
function setupHeaders() {
  const sheet = SpreadsheetApp.getActive().getSheetByName('PolicyAdminMinistries');
  const headers = [
    'ministry', 'locality', 'period', 'indicator', 'value', 'fetched_at',
    'status', 'z_score', 'anomaly_flag', 'missing_data_flag',
    'space_time_key', 'synced_at', 'sync_status'
  ];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}
```

### 3.3 Format Header Row

Apply professional formatting to headers:

```javascript
function formatHeaders() {
  const sheet = SpreadsheetApp.getActive().getSheetByName('PolicyAdminMinistries');
  const headerRange = sheet.getRange(1, 1, 1, sheet.getLastColumn());
  
  headerRange.setBackground('#1E293B');     // Dark slate
  headerRange.setFontColor('#F8FAFC');      // Off-white
  headerRange.setFontWeight('bold');
  
  sheet.setFrozenRows(1);  // Freeze header row
}
```

Run this in Apps Script Editor to format.

---

## Step 4: Test End-to-End Sync

### 4.1 Trigger Manual Test from Python

```python
from webhook_client import SyncOrchestrator
import os

# Define data sources (mock or real APIs)
def get_ministry_data(ministry):
    return [
        {
            "indicator": "expenditure",
            "value": 150000 + (hash(ministry) % 50000),
            "locality": "Harare",
            "period": "2024-Q1"
        },
        {
            "indicator": "bills_enacted",
            "value": 10 + (hash(ministry) % 5),
            "locality": "Harare",
            "period": "2024-Q1"
        }
    ]

# Create orchestrator
orchestrator = SyncOrchestrator(
    webhook_url=os.getenv('TELEMETRY_WEBHOOK_URL'),
    api_key=os.getenv('TELEMETRY_API_KEY'),
    ministry_sources={
        "Justice": lambda: get_ministry_data("Justice"),
        "Parliament": lambda: get_ministry_data("Parliament"),
        "Treasury": lambda: get_ministry_data("Treasury")
    }
)

# Run sync
result = orchestrator.run_sync()

# Print detailed results
print(f"\n✅ Sync completed!")
print(f"   Records processed: {result.records_processed}")
print(f"   Records synced: {result.records_synced}")
print(f"   Errors: {result.errors}")
print(f"   Status: {result.status}")
```

### 4.2 Verify Data in Sheets

After running the test:

1. Open your Google Sheet
2. Check **PolicyAdminMinistries** sheet
3. Verify rows have been added with:
   - ✅ Correct ministry and locality
   - ✅ Proper z-scores calculated
   - ✅ Anomaly flags set (true/false)
   - ✅ Missing data flags correctly identified
   - ✅ Timestamps in ISO format
   - ✅ Blank values remain blank (not coerced to 0)

4. Check **SyncLog** sheet
5. Verify entry shows successful sync

### 4.3 Trigger Diagnostics

From the Google Sheet, trigger diagnostics chart generation:

```javascript
// Run in Apps Script Console:
generateDiagnosticsCharts();
```

This will populate the **HotspotDiagnostics** sheet with:
- Summary statistics (total records, anomalies, missing data)
- Heatmap data grouped by ministry/locality/period
- Average z-scores and anomaly counts

---

## Step 5: Enable Scheduled Cadence

### 5.1 Set Up Weekly Sync Trigger

In your Python application, add scheduled syncs:

```python
# Using schedule library (pip install schedule)
import schedule
import time
from webhook_client import SyncOrchestrator

def scheduled_sync_job():
    orchestrator = SyncOrchestrator(...)
    result = orchestrator.run_sync()
    return result

# Schedule for Mondays at 9 AM
schedule.every().monday.at("09:00").do(scheduled_sync_job)

# Or use cron
# 0 9 * * 1 python /path/to/sync_job.py
```

### 5.2 Set Up Apps Script Trigger

For scheduled diagnostics chart generation:

```javascript
// Run once in Apps Script Editor:
setupScheduledSync();

// This creates a trigger to run every Monday at 9 AM
```

### 5.3 Configure Deployment Infrastructure

For production, use a task scheduler:

**Docker + Docker Compose:**

```yaml
version: '3.8'
services:
  kuvhura-sync:
    image: kuvhura-observatory:v2.0.0
    environment:
      - TELEMETRY_WEBHOOK_URL=${TELEMETRY_WEBHOOK_URL}
      - TELEMETRY_API_KEY=${TELEMETRY_API_KEY}
    volumes:
      - ./logs:/var/log/kuvhura
    command: python sync_scheduler.py
    restart: always
```

**Or Kubernetes CronJob:**

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: kuvhura-sync
spec:
  schedule: "0 9 * * 1"  # Every Monday at 9 AM UTC
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: sync
            image: kuvhura-observatory:v2.0.0
            env:
            - name: TELEMETRY_WEBHOOK_URL
              valueFrom:
                secretKeyRef:
                  name: kuvhura-secrets
                  key: webhook-url
            - name: TELEMETRY_API_KEY
              valueFrom:
                secretKeyRef:
                  name: kuvhura-secrets
                  key: api-key
          restartPolicy: OnFailure
```

---

## Step 6: Deploy & Verify

### 6.1 Pre-Deployment Checklist

- [ ] Apps Script deployed and configured
- [ ] Environment variables set
- [ ] Webhook URL verified and responding
- [ ] Google Sheet has proper columns
- [ ] Python client tested
- [ ] Test sync completed successfully
- [ ] Diagnostics charts generated
- [ ] Logs are clean and informative

### 6.2 Production Deployment

```bash
# 1. Set environment variables
export TELEMETRY_WEBHOOK_URL="https://script.google.com/..."
export TELEMETRY_API_KEY="your-api-key"

# 2. Deploy application
docker run -d \
  --name kuvhura-sync \
  --env-file .env \
  kuvhura-observatory:v2.0.0 \
  python sync_scheduler.py

# 3. Verify deployment
docker logs kuvhura-sync

# 4. Run initial sync
docker exec kuvhura-sync python -c "from webhook_client import SyncOrchestrator; ..."
```

### 6.3 Verification Tests

**Test 1: Data Integrity**
```python
# Verify data arrived correctly
sheet = SpreadsheetApp.getActive().getSheetByName('PolicyAdminMinistries')
data = sheet.getDataRange().getValues()

for row in data[1:]:  # Skip headers
    assert row[11] is not None  # space_time_key
    assert row[0] is not None   # ministry
    assert row[1] is not None   # locality
    # etc.
```

**Test 2: Null Value Preservation**
```python
# Verify blank values remain blank
# (not coerced to 0 or other defaults)
for row in data:
    if 'no_reported_quantity' in row:
        assert row['value'] is None or row['value'] == ''
```

**Test 3: Anomaly Detection**
```python
# Verify anomaly flags are set correctly
anomaly_rows = [r for r in data if r[8]]  # anomaly_flag column
print(f"Found {len(anomaly_rows)} anomalies")
```

**Test 4: Diagnostics Charts**
```python
# Verify diagnostics sheet populated
diags_sheet = SpreadsheetApp.getActive().getSheetByName('HotspotDiagnostics')
assert diags_sheet.getLastRow() > 10  # Has summary + data
```

### 6.4 Monitoring

Set up monitoring to track:

- Webhook response times
- Sync error rates
- Data freshness (time since last sync)
- Anomaly detection effectiveness

```python
# Example monitoring setup
class SyncMonitor:
    def __init__(self):
        self.last_sync = None
        self.sync_count = 0
        self.error_count = 0
    
    def record_sync(self, result):
        self.last_sync = datetime.now()
        self.sync_count += 1
        if result.errors > 0:
            self.error_count += 1
    
    @property
    def error_rate(self):
        return self.error_count / self.sync_count if self.sync_count > 0 else 0
    
    @property
    def sync_freshness_hours(self):
        if self.last_sync:
            return (datetime.now() - self.last_sync).total_seconds() / 3600
        return None
```

---

## Troubleshooting

### Issue: Webhook Deployment Failed

**Solution:**
1. Verify Google Account has access to Sheet
2. Try redeploying: Extensions → Apps Script → Deploy
3. Check Apps Script permissions: Project Settings → scopes

### Issue: 401 Unauthorized Error

**Solution:**
1. Verify API key matches in Apps Script properties and Python environment
2. Check X-API-Key header being sent correctly
3. Regenerate API key if needed

### Issue: Data Not Appearing in Sheet

**Solution:**
1. Check SyncLog sheet for error messages
2. Verify sheet columns match expected format
3. Run `setupHeaders()` again if columns are missing
4. Check Apps Script execution logs

### Issue: Z-Scores Not Calculating

**Solution:**
1. Verify diagnostic records include z_score field
2. Check kuvhura_theme_config.py is imported correctly
3. Ensure value fields contain numeric data

### Issue: Scheduled Sync Not Running

**Solution:**
1. Verify trigger is created: Apps Script → Triggers
2. Check Apps Script execution logs for errors
3. For Python scheduler, verify cron syntax or schedule library

### Issue: Performance Issues

**Solution:**
1. Increase batch size if syncing large volumes
2. Use Google Sheet's pagination for large datasets
3. Archive old sync logs periodically
4. Consider database instead of sheets for high volume

---

## Performance Benchmarks

Expected performance after full deployment:

| Operation | Latency | Throughput |
|-----------|---------|-----------|
| Webhook Request | < 2 seconds | 100 req/min |
| Record Upsert | < 50ms per record | 100 records/sec |
| Diagnostics Chart | < 5 seconds | On-demand |
| Weekly Full Sync | < 15 minutes | 10,000 records |

---

## Success Criteria

Phase 2 is complete when:

✅ Python collector successfully sends data via webhook  
✅ Apps Script receives and validates payloads  
✅ Records upsert into PolicyAdminMinistries correctly  
✅ Anomalies detected and flagged  
✅ Missing data properly handled (blank values preserved)  
✅ Diagnostics charts generate on HotspotDiagnostics  
✅ Scheduled weekly sync runs automatically  
✅ All monitoring and logging operational  
✅ Error rate < 5%  
✅ Data freshness within SLA  

---

## Next Steps

After Phase 2 completion:

1. **Phase 3: Dashboard UI**
   - Build interactive web dashboard
   - Real-time data visualization
   - User role-based access
   - Export/download capabilities

2. **Phase 4: Scaling & Optimization**
   - Database migration (Sheets → database)
   - Caching layer
   - Load balancing
   - Performance optimization

3. **Phase 5: Advanced Features**
   - Machine learning anomaly detection
   - Predictive analytics
   - Custom alerts
   - API marketplace

---

## Support & Resources

**Documentation:**
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)
- [IMPLEMENTATION_COMPLETE.md](IMPLEMENTATION_COMPLETE.md)
- [apps_script_webhook.gs](apps_script_webhook.gs)
- [webhook_client.py](webhook_client.py)

**GitHub:**
- Repository: https://github.com/pkandira22-alt/ZimObservatory
- Issues: https://github.com/pkandira22-alt/ZimObservatory/issues

**Contact:**
- For deployment issues: Check troubleshooting section
- For feature requests: GitHub Issues
- For security concerns: Contact security team

---

**Version:** 2.0.0  
**Phase:** 2  
**Status:** ✅ **READY TO IMPLEMENT**

