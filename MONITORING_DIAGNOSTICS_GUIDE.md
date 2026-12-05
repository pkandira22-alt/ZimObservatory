# 🔍 MONITORING & DIAGNOSTICS GUIDE

**Version:** 3.0.0  
**Date:** December 5, 2026  
**Purpose:** Enable spatio-temporal diagnostics, monitor system health, and detect anomalies

---

## 📊 SECTION 1: SPATIO-TEMPORAL DIAGNOSTICS

### 1.1 Enable Diagnostics

#### Method 1: Dashboard UI
```
Dashboard → Settings → Advanced
├─ ☑️ Enable Spatio-Temporal Diagnostics
├─ ☑️ Enable Anomaly Detection (Automatic)
├─ ☑️ Enable Historical Baselines
└─ Save
```

#### Method 2: Python CLI
```bash
python component_9_spatiotemporal_diagnostics.py --enable-all
```

#### Method 3: API Call
```bash
curl -X POST http://localhost:5000/diagnostics/enable \
  -H "Content-Type: application/json" \
  -d '{"features": ["anomaly_detection", "baselines", "heatmaps"]}'
```

### 1.2 Diagnostics Features

#### Feature 1: Z-Score Analysis
**Purpose:** Detect statistical anomalies

```python
# How it works:
# z_score = (value - mean) / std_dev
# 
# Interpretation:
# z-score = 0     → Value at average
# z-score = ±1    → Within 1 std dev (normal, 68% of data)
# z-score = ±2    → Within 2 std dev (warning, 95% of data)
# z-score = ±3+   → Critical anomaly, >99.7% of data
```

**Example Output:**
```
Ministry of Health - COVID Cases
├─ Current value: 1250
├─ Historical mean: 892
├─ Std deviation: 125
├─ Z-score: +2.86 (CRITICAL ANOMALY)
├─ Interpretation: Value is 2.86 std deviations above average
└─ Action: Review data source; possible outbreak or reporting error
```

#### Feature 2: Anomaly Flags
**Purpose:** Mark suspicious records for review

**Flag Types:**
```
🚩 anomaly_flag: true
   └─ Record has statistical anomaly (|z-score| ≥ 1.5)

⚠️ missing_data_flag: true
   └─ Record has missing values (null or "no_reported_quantity")

🔄 status_flag: "needs_verification"
   └─ Record needs manual review (auto-flagged)

🌍 spatio_temporal_flag: true
   └─ Record has space-time anomaly (unusual geographic/temporal pattern)
```

#### Feature 3: Spatio-Temporal Heatmaps
**Purpose:** Visualize anomalies across space and time

**Heatmap Axes:**
```
Y-axis (Space):  Ministry 1, Ministry 2, Ministry 3, ...
X-axis (Time):   Week 1, Week 2, Week 3, ..., Week 52

Cell Color:
🟢 Green    → Normal (z-score: -1.5 to +1.5)
🟡 Yellow   → Warning (z-score: -2 to -1.5 or +1.5 to +2)
🔴 Red      → Critical (z-score: < -2 or > +2)
⚫ Black    → Missing data

Click Cell to View:
├─ Current value
├─ Historical average
├─ Std deviation
├─ Z-score
├─ Data source
└─ Suggested action
```

### 1.3 Review Anomaly Report

#### Location
```
Dashboard → Reports → "Anomalies & Hotspots"
OR
Google Sheets: PolicyAdminMinistries → HotspotDiagnostics tab
```

#### Report Contents
```
Anomaly Report - Week 49 (2026-12-02 to 2026-12-05)

📊 Summary
├─ Total anomalies detected: 47
├─ Critical (red): 12
├─ Warning (yellow): 35
├─ Reviewed: 15
└─ Pending review: 32

🔴 Critical Anomalies
├─ Ministry of Health, covid_cases: z=+3.2
│  └─ Value: 2500 (normally ~800)
│
├─ Ministry of Finance, revenue: z=-2.8
│  └─ Value: 850M (normally ~1.2B)
│
└─ [10 more critical items...]

🟡 Warning Anomalies
├─ Ministry of Education, enrollment: z=+1.8
├─ Ministry of Infrastructure, budget: z=-1.6
└─ [33 more warning items...]

📈 Trends
├─ Most volatile ministry: Health (avg z-score: 1.2)
├─ Most stable ministry: Finance (avg z-score: 0.3)
├─ Trend: Increasing anomalies in Q4 2026
└─ Recommendation: Investigate data quality in health sector
```

---

## 🔧 SECTION 2: REAL-TIME MONITORING

### 2.1 System Health Dashboard

#### Access Health Dashboard
```
Dashboard → Status → System Health
OR
Direct URL: http://localhost:8000/health
```

#### Metrics Displayed
```
┌─────────────────────────────────────────────────────┐
│ 🟢 SYSTEM HEALTH                        Status: OK  │
├─────────────────────────────────────────────────────┤
│                                                       │
│ 📡 Services (3)                                      │
│ ├─ 🟢 Webhook Client      (Port 9000) ↑ Healthy   │
│ ├─ 🟢 Dashboard API       (Port 8000) ↑ Healthy   │
│ └─ 🟢 Analytics Engine    (Port 5000) ↑ Healthy   │
│                                                       │
│ 💾 Data Flow                                         │
│ ├─ Records synced (last 24h): 1,250                │
│ ├─ Sync success rate: 99.8%                        │
│ ├─ Avg sync time: 2.3s                             │
│ └─ Last sync: 15:27:11 UTC                         │
│                                                       │
│ 📊 Data Quality                                      │
│ ├─ Completeness: 98.5%                             │
│ ├─ Anomalies detected: 47 (last 7 days)            │
│ ├─ Missing values: 12 records (0.96%)              │
│ └─ Quality trend: ↗ Improving                      │
│                                                       │
│ 🔗 Google Sheets                                     │
│ ├─ PolicyAdminMinistries: Connected ✓              │
│ ├─ Rows in sheet: 1,250                            │
│ ├─ Last update: 15:27:11 UTC                       │
│ └─ Frozen rows: 1                                  │
│                                                       │
│ ⚡ Performance                                        │
│ ├─ Cache hit rate: 94.2%                           │
│ ├─ Database query time: 45ms (avg)                 │
│ ├─ API response time: 120ms (p95)                  │
│ └─ Uptime: 99.95% (last 7 days)                    │
│                                                       │
│ 🌐 Network                                          │
│ ├─ Webhook URL: Connected                          │
│ ├─ Google Sheets API: Connected                    │
│ ├─ Replication lag: 2.5s                           │
│ └─ Request rate: 850 req/min                       │
│                                                       │
└─────────────────────────────────────────────────────┘
```

### 2.2 Metrics Endpoints

#### Webhook Service Metrics
```bash
curl http://localhost:9000/metrics

Response:
{
  "service": "webhook-client",
  "timestamp": "2026-12-05T15:27:11Z",
  "uptime_seconds": 86400,
  "total_requests": 1250,
  "success_rate": 0.998,
  "avg_response_time_ms": 2300,
  "cache_hits": 15280,
  "cache_misses": 850,
  "circuit_breaker_state": "closed",
  "circuit_breaker_trips": 0
}
```

#### Dashboard API Metrics
```bash
curl http://localhost:8000/metrics

Response:
{
  "service": "dashboard-api",
  "timestamp": "2026-12-05T15:27:11Z",
  "total_requests": 2450,
  "avg_response_time_ms": 120,
  "connected_sheets": 1,
  "last_sync": "2026-12-05T15:27:11Z",
  "data_quality_score": 0.985,
  "websocket_connections": 12,
  "cpu_usage_percent": 15.3,
  "memory_usage_mb": 450
}
```

#### Analytics Engine Metrics
```bash
curl http://localhost:5000/metrics

Response:
{
  "service": "analytics-engine",
  "timestamp": "2026-12-05T15:27:11Z",
  "anomalies_detected_24h": 47,
  "diagnostics_runs": 15,
  "avg_z_score": 0.42,
  "max_z_score": 3.2,
  "baselines_updated": "2026-12-05T10:00:00Z",
  "heatmap_generation_ms": 850,
  "cpu_usage_percent": 8.2,
  "memory_usage_mb": 320
}
```

---

## 🔔 SECTION 3: ALERTS & NOTIFICATIONS

### 3.1 Alert Configuration

#### Dashboard Alert Settings
```
Dashboard → Settings → Alerts

Alert Types:
☑️ Critical anomalies (z-score > 3)
☑️ Sync failures
☑️ Data quality below 95%
☑️ Service downtime
☐ Performance degradation
☐ Cache misses
☑️ Missing data detected

Notification Methods:
☑️ Dashboard popup
☑️ Email to: ops-team@domain.gov.zw
☐ Slack notification
☑️ System log

Quiet Hours:
From: [22:00] To: [06:00] (Local Time)
├─ Still receive critical alerts during quiet hours
└─ Other alerts queued and delivered at 06:00

Save Preferences
```

### 3.2 Alert Types

#### Alert Type 1: Critical Anomaly
```
🔴 CRITICAL ANOMALY DETECTED

Ministry: Ministry of Health
Indicator: covid_cases
Current Value: 2,500
Expected Range: 700-1,100
Z-Score: +3.2 (Critical)

Action Required:
1. Review data source
2. Verify with source agency
3. Update if error
4. Document decision

Time: 2026-12-05T15:27:11Z
```

#### Alert Type 2: Sync Failure
```
🔴 SYNC FAILURE

Webhook URL: https://sheets.googleapis.com/...
Error: Timeout after 30 seconds
Records Attempted: 50
Status Code: 504

Troubleshooting:
1. Check network connectivity
2. Verify Google Sheets API quota
3. Check webhook service logs
4. Retry after 5 minutes

Time: 2026-12-05T15:25:00Z
Retry Attempts: 2/3
```

#### Alert Type 3: Data Quality Alert
```
⚠️ DATA QUALITY WARNING

Quality Score: 92.3% (Below 95% threshold)
Issues Detected:
├─ Missing values: 18 records (1.44%)
├─ Anomalies: 47 records (3.76%)
└─ Incomplete records: 8 records (0.64%)

Top Issues:
1. Ministry of Finance: 12 missing values
2. Ministry of Health: 8 anomalies (z > 2)
3. Ministry of Education: 5 incomplete records

Recommendation: Review data sources for quality issues

Time: 2026-12-05T15:00:00Z
```

### 3.3 Alert Action Items

#### Responding to Anomaly Alerts
```
1. Receive alert: 🔴 Anomaly in Ministry X
2. Click alert → Go to record details
3. Review z-score and historical context
4. Options:
   ├─ ✓ Verify & Accept (data is correct)
   ├─ ✗ Flag as Error (mark for correction)
   ├─ ? Request Review (send to manager)
   └─ ℹ️ Add Note (document decision)
5. Anomaly status updates in real-time
```

---

## 📈 SECTION 4: PERFORMANCE MONITORING

### 4.1 Performance Metrics Dashboard

#### Access Performance View
```
Dashboard → Reports → "System Performance"
OR
Direct URL: http://localhost:8000/performance
```

#### Key Metrics
```
📊 PERFORMANCE METRICS (Last 7 Days)

Sync Performance:
├─ Success Rate: 99.8%
├─ Avg Sync Time: 2.3s
├─ P95 Sync Time: 4.1s
├─ P99 Sync Time: 5.8s
├─ Total Syncs: 672
└─ Failed Syncs: 1

API Performance:
├─ Avg Response Time: 120ms
├─ P95 Response Time: 250ms
├─ P99 Response Time: 450ms
├─ Requests/min (peak): 1,250
├─ Requests/min (avg): 450
└─ Error Rate: 0.2%

Database Performance:
├─ Avg Query Time: 45ms
├─ P95 Query Time: 120ms
├─ P99 Query Time: 180ms
├─ Connections: 25/100
├─ Cache Hit Rate: 94.2%
└─ Slow Queries: 3

Resource Usage:
├─ CPU (Webhook): 12.5%
├─ CPU (Dashboard): 8.3%
├─ CPU (Analytics): 6.2%
├─ Memory (Total): 1.2GB / 4GB
├─ Disk I/O: 150MB/s
└─ Network I/O: 85Mbps
```

### 4.2 Performance Troubleshooting

#### If Sync Time is High (> 5 seconds)
```
1. Check network latency:
   curl -w "@curl-format.txt" -o /dev/null -s http://localhost:9000/health

2. Check database performance:
   curl http://localhost:9000/metrics | grep "query_time"

3. Check record batch size:
   Dashboard → Settings → Advanced → Batch Size
   Current: 100 records
   Try: Reduce to 50 if network is slow

4. Check Google Sheets API quota:
   Google Cloud Console → Quota & System Limits
   Current usage: XX% of limit
```

#### If API Response Time is Slow (> 200ms)
```
1. Check cache hit rate:
   curl http://localhost:8000/metrics | grep "cache_hit"

2. Check active connections:
   curl http://localhost:8000/metrics | grep "connections"

3. Enable caching if disabled:
   Dashboard → Settings → Cache
   ☑️ Enable response caching
   ☑️ Enable query caching

4. Check database connections:
   curl http://localhost:8000/metrics | grep "db_connections"
```

#### If Anomaly Detection is Slow (> 1 second)
```
1. Check baseline update frequency:
   Analytics → Settings → Baseline Update
   Current: Every 1 hour
   Try: Every 2-4 hours

2. Reduce dataset size for analysis:
   Analytics → Settings → Analysis Window
   Current: Last 90 days
   Try: Last 30 days

3. Check analytics engine load:
   curl http://localhost:5000/metrics | grep "cpu_usage"
```

---

## 🔐 SECTION 5: AUDIT LOGGING

### 5.1 Access Audit Logs

#### Location
```
Dashboard → Admin → Audit Logs
OR
File: /var/log/zimobservatory/audit.log
```

#### Log Format
```
2026-12-05T15:27:11.234Z [INFO] Webhook sync completed
├─ User: system@zimobservatory
├─ Records synced: 50
├─ Success rate: 100%
├─ Sync time: 2.3s
└─ Sheet: PolicyAdminMinistries

2026-12-05T15:25:33.456Z [WARN] Data quality below threshold
├─ Quality score: 92.3%
├─ Threshold: 95%
├─ Missing records: 18
└─ Action: Alert sent to ops-team

2026-12-05T14:30:00.789Z [INFO] User accessed dashboard
├─ User: analyst@domain.gov.zw
├─ IP: 192.168.1.100
├─ Filters applied: ministry="Health"
└─ Export: 100 records as CSV
```

### 5.2 Query Logs

#### Search Logs
```bash
# View last 100 audit entries
grep "2026-12-05" /var/log/zimobservatory/audit.log | tail -100

# View all sync failures
grep "WARN\|ERROR" /var/log/zimobservatory/audit.log | grep "sync"

# View all user access
grep "INFO.*accessed" /var/log/zimobservatory/audit.log

# View anomalies detected
grep "anomaly\|CRITICAL" /var/log/zimobservatory/audit.log
```

---

## 🎓 SECTION 6: BEST PRACTICES

### 6.1 Monitoring Best Practices
```
✓ Check System Health daily
✓ Review Anomaly Report weekly
✓ Monitor sync success rate (target: >99%)
✓ Track data quality score (target: >95%)
✓ Review performance metrics monthly
✓ Archive audit logs quarterly
✓ Test alert notifications monthly
✓ Update baselines quarterly
```

### 6.2 Troubleshooting Best Practices
```
When issues occur:
1. Check System Health dashboard first
2. Review recent audit logs
3. Check error messages (if any)
4. Verify network connectivity
5. Test webhook endpoint manually
6. Contact support with:
   ├─ Error message/screenshot
   ├─ Timestamp
   ├─ Affected records
   └─ Reproduction steps
```

---

