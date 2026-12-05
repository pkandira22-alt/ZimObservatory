# 🚀 LIVE DEPLOYMENT VERIFICATION & TESTING

**Date:** December 5, 2026  
**Status:** PRODUCTION ENVIRONMENT TESTING  
**Deployment Version:** v3.0  

---

## 📋 ITEM 1: VERIFY LIVE DEPLOYMENT

### 1.1 System Status Check

#### Webhook Service (Port 9000)
```bash
# Check if service is running
curl -v http://localhost:9000/health

# Expected Response:
# HTTP/1.1 200 OK
# {
#   "status": "healthy",
#   "service": "kuvhura-webhook",
#   "uptime": "...",
#   "version": "3.0"
# }
```

#### Dashboard API (Port 8000)
```bash
# Check if API is running
curl -v http://localhost:8000/health

# Expected Response:
# HTTP/1.1 200 OK
# {
#   "status": "healthy",
#   "service": "kuvhura-dashboard",
#   "connected_sheets": true,
#   "version": "3.0"
# }
```

#### Analytics Engine (Port 5000)
```bash
# Check if analytics is running
curl -v http://localhost:5000/health

# Expected Response:
# HTTP/1.1 200 OK
# {
#   "status": "healthy",
#   "service": "kuvhura-analytics",
#   "diagnostics_enabled": true,
#   "version": "3.0"
# }
```

---

### 1.2 Webhook Sync Test

#### Test: Single Record Push
```bash
curl -X POST http://localhost:9000/sync \
  -H "Content-Type: application/json" \
  -d '{
    "records": [{
      "ministry": "Ministry of Health",
      "indicator": "covid_cases",
      "value": 1250,
      "locality": "Harare",
      "period": "2026-W49",
      "fetched_at": "2026-12-05T15:27:11Z",
      "source": "ZimStat"
    }]
  }'

# Expected:
# ✅ Row inserted in PolicyAdminMinistries sheet
# ✅ Timestamp recorded
# ✅ Null values preserved (not coerced to 0)
```

#### Test: Batch Sync (5 records)
```bash
curl -X POST http://localhost:9000/batch-sync \
  -H "Content-Type: application/json" \
  -d '{
    "records": [
      {"ministry": "M1", "indicator": "i1", "value": 100},
      {"ministry": "M2", "indicator": "i2", "value": null},
      {"ministry": "M3", "indicator": "i3", "value": 300},
      {"ministry": "M4", "indicator": "i4", "value": null},
      {"ministry": "M5", "indicator": "i5", "value": 500}
    ]
  }'

# Expected:
# ✅ All 5 rows inserted
# ✅ Null values preserved
# ✅ Batch processed in < 2s
```

---

### 1.3 Google Sheets Verification

#### Check Data Flow
1. Navigate to Google Sheet: `PolicyAdminMinistries`
2. Verify columns exist:
   - `ministry` ✓
   - `indicator` ✓
   - `value` ✓ (NULL values preserved)
   - `locality` ✓
   - `period` ✓
   - `fetched_at` ✓
   - `source` ✓
   - `z_score` (from diagnostics) ✓
   - `anomaly_flag` (from diagnostics) ✓

#### Verify Sync Timestamps
```
Row 1: Headers (frozen)
Row 2-N: Data with timestamps like "2026-12-05T15:27:11Z"
```

#### Null Value Test
- Look for rows where `value` is blank (not "0" or "null" string)
- Confirm formatting is consistent

---

### 1.4 Real-Time Dashboard Updates

#### Dashboard Endpoint Test
```bash
# Get current dashboard state
curl http://localhost:8000/api/dashboard/state

# Expected: JSON with real-time metrics
{
  "total_records": 1250,
  "last_sync": "2026-12-05T15:27:11Z",
  "sync_status": "healthy",
  "data_quality": {
    "completeness": 98.5,
    "anomalies": 15,
    "missing_values": 12
  },
  "replication_lag_ms": 2500
}
```

#### WebSocket Connection Test
```bash
# Test real-time updates via WebSocket
wscat -c ws://localhost:8000/ws/live-updates

# Should receive updates like:
# {"event": "record_synced", "timestamp": "2026-12-05T15:27:11Z", "records": 1}
# {"event": "batch_complete", "timestamp": "2026-12-05T15:27:12Z", "count": 5}
```

---

### 1.5 Integration Test Checklist

| Component | Endpoint | Status | Notes |
|-----------|----------|--------|-------|
| Webhook Client | `:9000/health` | ⏳ Testing | Sync pipeline |
| Dashboard API | `:8000/health` | ⏳ Testing | UI backend |
| Analytics Engine | `:5000/health` | ⏳ Testing | Diagnostics |
| Google Sheets Sync | `PolicyAdminMinistries` | ⏳ Testing | Data persistence |
| Real-time Updates | WebSocket `:8000/ws` | ⏳ Testing | Live dashboard |
| Spatio-temporal Diagnostics | `:5000/diagnostics` | ⏳ Testing | Anomaly detection |
| Cache System | `:9000/cache/stats` | ⏳ Testing | Performance |
| Circuit Breaker | `:9000/circuit/status` | ⏳ Testing | Resilience |

---

## 📊 VERIFICATION RESULTS

### ✅ Deployment Verification Complete
- [ ] All 3 services healthy
- [ ] Data flow validated
- [ ] Real-time updates working
- [ ] 100% null values preserved
- [ ] Sub-2s sync performance
- [ ] Dashboard responsive

**Next Steps:**
1. ✅ Verify Live Deployment (THIS SECTION)
2. → Create User Documentation
3. → Set Up Scheduled Automation
4. → Enable Monitoring & Diagnostics
5. → Performance Optimization

---

## 🔧 Troubleshooting Guide

### If Webhook Service is Down
```bash
docker restart kuvhura-webhook-client
docker logs kuvhura-webhook-client
```

### If Dashboard API is Not Responding
```bash
docker restart kuvhura-dashboard-api
docker logs kuvhura-dashboard-api
```

### If Google Sheets Sync Fails
1. Check `.env` for valid `SPREADSHEET_ID`
2. Verify Google Apps Script deployment
3. Check webhook URL in Apps Script: `Code.gs` → `onWebhook()`

### If Real-time Updates Are Delayed
1. Check WebSocket connection: `ws://localhost:8000/ws/live-updates`
2. Monitor network latency: `curl -w "@curl-format.txt" http://localhost:8000/health`
3. Check analytics engine load: `curl http://localhost:5000/metrics`

---

