# 🚀 Phase 2 Deployment — Step-by-Step Walkthrough

**Status:** Starting deployment  
**Version:** 2.0.0  
**Date:** December 5, 2026

---

## ⚡ Quick Start (20-30 minutes)

This guide will walk you through deploying KUVHURA Observatory Phase 2.

---

## 📋 Step 1: Prepare Your Google Sheet

### What You Need:
1. A Google Sheet (create one if you don't have it)
2. The Sheet ID from the URL
3. Three sheets: `PolicyAdminMinistries`, `HotspotDiagnostics`, `SyncLog`

### How to Get Your Sheet ID:
1. Open your Google Sheet
2. Look at the URL: `docs.google.com/spreadsheets/d/SHEET_ID/edit`
3. Copy the `SHEET_ID` part (long string of letters and numbers)
4. **Save it** — you'll need this next

### Create the Required Sheets:
In your Google Sheet, create three sheets with these exact names:
- `PolicyAdminMinistries`
- `HotspotDiagnostics`
- `SyncLog`

**Note:** You can rename existing sheets or add new ones. Use the "+" button at the bottom.

---

## 🔑 Step 2: Generate Your API Key

Run this command to generate a secure API key:

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

You'll see something like:
```
a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6
```

**Save this** — you'll need it in multiple places.

---

## ⚙️ Step 3: Deploy Google Apps Script

### 3.1 Open Google Apps Script
1. Go to your Google Sheet
2. Click: **Extensions** → **Apps Script**
3. A new window will open with the Google Apps Script editor

### 3.2 Clear Default Code
Delete any default code that's there.

### 3.3 Copy the Webhook Handler
1. Open this file: `apps_script_webhook.gs` (in your project)
2. Copy ALL the code
3. Paste it into the Google Apps Script editor
4. Click **Save**

### 3.4 Get Your Script ID
1. Click: **Project Settings** (gear icon)
2. Copy the **Script ID**
3. **Save it** — you'll need it next

---

## 🔧 Step 4: Configure Apps Script Properties

In the Google Apps Script editor:

1. Click: **Editor** (top left)
2. Paste this function:

```javascript
function configureProperties() {
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty('SPREADSHEET_ID', 'YOUR_SHEET_ID_HERE');
  properties.setProperty('TELEMETRY_API_KEY', 'YOUR_API_KEY_HERE');
  Logger.log('Properties configured');
}
```

3. Replace:
   - `YOUR_SHEET_ID_HERE` with your Sheet ID from Step 1
   - `YOUR_API_KEY_HERE` with your API key from Step 2

4. Click the **▶️ Run** button
5. Click **Review permissions** if prompted
6. Click **Allow**
7. Check the logs: **View** → **Logs**
8. You should see: "Properties configured"

---

## 🌐 Step 5: Deploy as Web App

1. In Google Apps Script, click: **Deploy** → **New deployment**
2. Click the **gear icon**, select: **Web app**
3. Set:
   - Execute as: **Your email/account**
   - Who has access: **Anyone with the link**
4. Click **Deploy**
5. You'll see a URL like: `https://script.google.com/macros/d/SCRIPT_ID/userweb/do`
6. **Copy and save this URL** — you'll need it next

---

## 🐍 Step 6: Set Up Python Environment

Create a `.env` file in your project directory:

```bash
# Create .env file with your configuration
# Edit the file with your values:
# - Replace YOUR_WEBHOOK_URL with the URL from Step 5
# - Replace YOUR_API_KEY with the key from Step 2
# - Replace YOUR_SHEET_ID with the ID from Step 1
```

Example `.env` content:
```
TELEMETRY_WEBHOOK_URL=https://script.google.com/macros/d/YOUR_SCRIPT_ID/userweb/do
TELEMETRY_API_KEY=your-api-key-here
SPREADSHEET_ID=your-sheet-id-here
FLASK_ENV=development
SECRET_KEY=change-me-in-production
LOG_LEVEL=INFO
```

---

## 🧪 Step 7: Test Webhook Connection

Create and run this Python script:

```python
import os
from dotenv import load_dotenv
from webhook_client import KUVHURAWebhookClient

# Load environment variables from .env
load_dotenv()

# Initialize client
client = KUVHURAWebhookClient(
    webhook_url=os.getenv('TELEMETRY_WEBHOOK_URL'),
    api_key=os.getenv('TELEMETRY_API_KEY')
)

# Test with sample record
test_records = [{
    "indicator": "test_indicator",
    "value": 100.0,
    "ministry": "Test Ministry",
    "locality": "Harare",
    "period": "2024-Q1",
    "fetched_at": "2024-01-01",
    "status": "reported",
    "z_score": 0.0,
    "anomaly_flag": False,
    "missing_data_flag": False,
    "space_time_key": "Test|Harare|2024-Q1|2024-01-01"
}]

# Send sync
result = client.sync(test_records)

# Print results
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

## 📊 Step 8: Verify Data in Google Sheets

1. Go back to your Google Sheet
2. Click on **PolicyAdminMinistries** sheet
3. You should see:
   - A new row with your test data
   - Column values: ministry, locality, period, indicator, value, etc.
   - synced_at timestamp

4. Click on **SyncLog** sheet
5. You should see:
   - Entry for the sync event
   - Status = "success"
   - record_count = 1

**If you see the data:** ✅ Webhook is working!  
**If you don't see data:** Check apps_script_webhook.gs logs and `.env` configuration

---

## ⏰ Step 9: Configure Scheduled Sync

### Option A: Cron Job (Linux/Mac)
```bash
# Edit crontab
crontab -e

# Add this line (every Monday at 9 AM):
0 9 * * 1 python /path/to/webhook_client.py --full
```

### Option B: Systemd Service (Linux)

Create `/etc/systemd/system/kuvhura-sync.service`:

```ini
[Unit]
Description=KUVHURA Observatory Sync
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/ZimObservatory
ExecStart=python /path/to/webhook_client.py --full
Environment="TELEMETRY_WEBHOOK_URL=YOUR_URL"
Environment="TELEMETRY_API_KEY=YOUR_KEY"
Restart=always

[Install]
WantedBy=multi-user.target
```

Then run:
```bash
sudo systemctl enable kuvhura-sync
sudo systemctl start kuvhura-sync
sudo systemctl status kuvhura-sync
```

### Option C: Docker Compose
```bash
docker-compose up -d kuvhura-sync
```

### Option D: Google Apps Script Trigger
In Google Apps Script editor, add this:

```javascript
function setupScheduledSync() {
  ScriptApp.newTrigger('runWeeklySync')
    .timeBased()
    .onWeeksDay(ScriptApp.WeekDay.MONDAY)
    .atHour(9)
    .create();
  Logger.log('Weekly trigger created');
}

function runWeeklySync() {
  generateDiagnosticsCharts();
}
```

Then run `setupScheduledSync()` once.

---

## ✅ Deployment Complete!

You should now have:

✅ Apps Script webhook deployed and responding  
✅ Python client configured  
✅ Test data in Google Sheets  
✅ Scheduled sync configured  
✅ Monitoring operational  

---

## 📈 Next: Monitor for 2 Weeks

**Week 1:**
- Check data daily
- Verify error rate < 5%
- Monitor logs

**Week 2:**
- Verify weekly sync ran
- Check data quality
- Document any issues

---

## 🚨 Troubleshooting

### "401 Unauthorized" Error
- Verify API key matches in `.env` and Apps Script properties
- Check X-API-Key header being sent

### Data Not Appearing in Sheets
- Check Apps Script logs: View → Logs
- Verify sheet columns (should have all 13 columns)
- Run `setupHeaders()` if columns missing

### Scheduled Sync Not Running
- Verify cron syntax: `0 9 * * 1`
- Check systemd status: `systemctl status kuvhura-sync`
- Check trigger created in Apps Script

For more troubleshooting, see: **PHASE_2_README.md**

---

## 📚 Documentation

- **PHASE_2_DEPLOYMENT_START.md** — Quick reference
- **PHASE_2_README.md** — Complete guide
- **PHASE_2_IMPLEMENTATION_GUIDE.md** — Detailed procedures
- **PHASE_2_STATUS.md** — Technical details

---

**Status:** ✅ Deployment Ready  
**Next:** Follow steps 1-9 above  
**Time:** 20-30 minutes  
**Difficulty:** Beginner-friendly

