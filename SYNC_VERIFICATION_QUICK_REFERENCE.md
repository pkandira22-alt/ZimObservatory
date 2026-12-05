# KUVHURA Sync Verification Quick Reference
## Phase 1: Implementation & Usage Guide

---

## For Users: Dashboard Sync Status

### What to Look For
1. **Sheet Sync Status Card** in the EPU dashboard
   - **✓ Synced (green)**: Data successfully synced to Google Sheets
   - **○ Local Only (yellow)**: Data stored locally only, not synced
   - **⚠ Stale (red)**: Data not updated in >24 hours

2. **Hover on the badge** to see tooltip:
   ```
   Sync status: Google Sheets sync successful (0.01h old)
   ```

### What It Means
- **Synced**: Most reliable, shared with backup
- **Local Only**: Temporary sync failure (check network/credentials)
- **Stale**: Old data, may need manual refresh

---

## For Developers: API Integration

### Endpoint
```
GET /api/metrics/zimbabwe-epu
```

### Response Structure
```json
{
  "sync_verified": false,
  "sync_detail": "GOOGLE_SHEETS_WEB_APP_URL not configured",
  "sync_status": "local_only",
  "cache_age_hours": 0.01,
  "sheet_sync": {
    "ok": false,
    "detail": "GOOGLE_SHEETS_WEB_APP_URL not configured"
  },
  "updated_at": "2026-12-05T06:14:54.857460+00:00",
  "experimental": true,
  "calibration_status": "uncalibrated",
  ...
}
```

### Sync Status Values
| Value | Meaning |
|-------|---------|
| `"synced"` | sheet_sync.ok == true |
| `"stale"` | sheet_sync.ok == false AND cache_age_hours > 24 |
| `"local_only"` | sheet_sync.ok == false AND cache_age_hours <= 24 |

### Usage Example (JavaScript)
```javascript
fetch('/api/metrics/zimbabwe-epu')
  .then(r => r.json())
  .then(epu => {
    console.log('Sync Status:', epu.sync_status);
    console.log('Cache Age:', epu.cache_age_hours, 'hours');
    console.log('Is Stale:', epu.cache_age_hours > 24);
    
    if (epu.sync_status === 'synced') {
      console.log('✓ Data is current and synced');
    } else {
      console.log('⚠ Check sync:', epu.sync_detail);
    }
  });
```

---

## For Operators: Verification & Deployment

### Pre-Deployment Check
```bash
# Run verification script
python3 verify_sync_status.py

# Expected output:
# [✓] Cache file validation: PASS
# [✓] Telemetry audit module: PASS
# [✓] EPU API sync verification: PASS
# [✓] Dashboard sync display: PASS
# Overall: ✅ VERIFICATION PASSED
```

### Manual Sync Status Check
```bash
# Test API endpoint
curl http://localhost:5050/api/metrics/zimbabwe-epu | jq '.sync_verified'

# Should return: false (if not synced) or true (if synced)
```

### Configuration
- **Enable Sync**: Set `GOOGLE_SHEETS_WEB_APP_URL` environment variable
- **Sync Token**: Set `SYNC_TOKEN` environment variable
- **Cache Path**: Set `TELEMETRY_CACHE_PATH` (default: telemetry_cache.json)

### Monitor Sync Health
```bash
# Check cache age
python3 -c "import json; c = json.load(open('telemetry_cache.json')); print(c['zimbabwe_epu']['updated_at'])"

# Check if stale (>24 hours old)
python3 << 'EOF'
from datetime import datetime, timezone
import json

cache = json.load(open('telemetry_cache.json'))
updated = cache['zimbabwe_epu']['updated_at']
updated_time = datetime.fromisoformat(updated.replace('Z', '+00:00'))
age_hours = (datetime.now(timezone.utc) - updated_time).total_seconds() / 3600

print(f"Cache age: {age_hours:.2f} hours")
print(f"Is stale: {age_hours > 24}")
print(f"Sync OK: {cache['zimbabwe_epu']['sheet_sync']['ok']}")
EOF
```

---

## Data Lineage Reference

### Four Data Types
1. **Measured Directly** (blue)
   - Direct observation from official/primary source
   - Highest confidence
   - Example: RBZ official reserve report

2. **Proxy / Estimate** (yellow)
   - Derived indicator, indirect measurement
   - Medium confidence
   - Example: EPU calculated from RSS articles

3. **Conceptual / Analytical Bucket** (purple)
   - Structural classification, regime category
   - Categorical, not numeric
   - Example: "ELEVATED_UNCERTAINTY" regime

4. **No Reported Quantity** (gray)
   - Data unavailable or not reported
   - Lowest confidence
   - Explicitly marked missing

### Five Data Statuses
| Status | Meaning |
|--------|---------|
| `live` | Real-time, actively verified |
| `cached` | From cache, age verified |
| `stale` | Not updated in expected window |
| `offline` | Source unreachable |
| `no_reported_quantity` | Explicitly marked missing |

---

## Common Issues & Solutions

### Issue: Dashboard Shows "○ Local Only"
**Cause**: Sync to Google Sheets failed  
**Solution**:
1. Check GOOGLE_SHEETS_WEB_APP_URL is set
2. Check SYNC_TOKEN is valid
3. Check network connectivity
4. Run `python3 epu_collector_v2.py` to retry sync

### Issue: Cache Age Shows >24 Hours
**Cause**: Data not updated in past day  
**Solution**:
1. Run EPU collector: `python3 epu_collector_v2.py`
2. Check if feeds are blocked/unavailable
3. Review unavailable_feeds list in response

### Issue: Sync Verification Script Fails
**Cause**: Missing or corrupt cache file  
**Solution**:
1. Run EPU collector to regenerate cache: `python3 epu_collector_v2.py`
2. Check file permissions on telemetry_cache.json
3. Run verification again: `python3 verify_sync_status.py`

### Issue: Tests Fail After Changes
**Cause**: Modified files not updated correctly  
**Solution**:
1. Run verification: `python3 verify_sync_status.py`
2. Run tests: `npm test && python3 -m pytest tests/ test_*.py -q`
3. Check git diff for accidental changes

---

## Key Files Reference

| File | Purpose | Key Functions |
|------|---------|----------------|
| `epu_telemetry_api.py` | API endpoint | `api_zimbabwe_epu()` |
| `epu_telemetry_dashboard.html` | Dashboard UI | `loadTelemetry()` |
| `verify_sync_status.py` | Verification | `generate_verification_report()` |
| `telemetry_audit.py` | Data lineage | `build_audited_record()`, `explain_record()` |
| `epu_collector_v2.py` | Data collection | `run_pipeline()` |

---

## Troubleshooting Commands

```bash
# Check all services
python3 verify_sync_status.py

# Run all tests
npm test && python3 -m pytest tests/ test_*.py -q

# Check specific endpoint
curl -s http://localhost:5050/api/metrics/zimbabwe-epu | jq '.sync_status, .cache_age_hours'

# Regenerate cache
python3 epu_collector_v2.py

# View sync status in cache
python3 -c "import json; c = json.load(open('telemetry_cache.json')); print(c['zimbabwe_epu']['sheet_sync'])"

# Check which feeds are unavailable
python3 -c "import json; c = json.load(open('telemetry_cache.json')); print(c['zimbabwe_epu']['unavailable_feeds'])"
```

---

## Performance Expectations

- **API Response Time**: <100ms (cached data)
- **Cache Age Calculation**: <1ms
- **Dashboard Load Time**: <2 seconds (with chart)
- **Verification Script**: <5 seconds

---

## Support & Questions

For issues or questions:
1. Run `python3 verify_sync_status.py` to check system health
2. Review this quick reference
3. Check detailed docs: KUVHURA_IMPLEMENTATION_COMPLETE.md
4. Check audit findings: KUVHURA_DATA_LINEAGE_AUDIT.md
