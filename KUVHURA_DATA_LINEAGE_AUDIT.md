# KUVHURA Data Lineage & Reliability Audit
## High-Reliability System Architecture Review

**Date:** 2025-01-13  
**Status:** Audit & Improvement Plan  
**Scope:** Data classification, sync verification, metric separation, and display clarity

---

## Executive Summary

KUVHURA (ZimObservatory) contains multiple overlapping data types and telemetry streams that must remain explicitly separated to prevent misinterpretation:

1. **Structural metrics** (regime classifications, analytical buckets)
2. **Bayesian/rolling estimates** (probability distributions, uncertainty quantification)
3. **Measured directly** (direct observations from primary sources)
4. **Proxy/estimates** (derived indicators, indirect measurements)
5. **Missing quantity states** (explicitly marked when data unavailable)

The audit identifies gaps in:
- Clear visual/semantic separation of these categories
- Sync status verification (sheet_sync_ok flag)
- Data lineage tracking through export pipelines
- Consistent missing-value handling across UI and exports

---

## Current State Analysis

### ✅ Strengths

1. **telemetry_audit.py** provides excellent framework:
   - `VALID_LINEAGES`: "Measured Directly", "Proxy / Estimate", "Conceptual / Analytical Bucket"
   - `VALID_STATUSES`: "live", "cached", "stale", "offline", "no_reported_quantity"
   - `explain_record()`: Plain-language lineage explanation
   - `audit_and_partition_records()`: Splits measured vs. proxy vs. buckets

2. **EPU collector v2 includes**:
   - `sample_depth` tracking (active outlets count)
   - `experimental` flag marking uncalibrated data
   - `calibration_status` ("uncalibrated")
   - `sheet_sync` status (`{"ok": bool, "detail": str}`)

3. **EPU dashboard improvements** (from recent PR):
   - Insufficient data display ("—" vs "0")
   - Outlet health badges (active/zero/unavailable)
   - Timestamp ingestion-time label
   - Experimental/uncalibrated warnings

### ⚠️ Gaps Identified

1. **Dual Readings Confusion Risk**:
   - Structural telemetry (regime categories) vs. Bayesian durability readings
   - No visual/semantic separation in dashboards
   - Risk: Reader confuses regime classification with probability estimate

2. **Sync Status Verification**:
   - `sheet_sync` is set but rarely verified on load
   - No live verification in EPU API endpoint
   - EPU dashboard shows cached data without explicit sync status check
   - Missing verification in export reports

3. **Missing Quantity Handling**:
   - `no_reported_quantity` status defined but inconsistently applied
   - Some routes show "0" where should show "—" or "null"
   - Exports don't distinguish no-data from zero-data
   - UI conflates missing with zero

4. **Data Lineage Tracking**:
   - `telemetry_audit.py` creates lineage records but rarely reaches exports
   - `explain_record()` function exists but not surfaced in dashboards
   - Export reports don't include lineage tags
   - API endpoints return raw values without lineage metadata

5. **Timestamp Consistency**:
   - EPU dashboard now has no-wrap (✓ fixed)
   - But other telemetry streams still have wrapping issues
   - No consistent policy for ingestion vs. publication times
   - Timestamps in exports lack semantic labels

6. **Outlet Availability Display**:
   - EPU dashboard now shows health badges (✓ fixed)
   - But no similar visibility in other RSS-based telemetry
   - Missing explicit "unavailable" state on historical rows

---

## Detailed Findings

### Finding 1: Structural vs. Bayesian Readings

**Location:** `structural-telemetry.html`, `prescriptive_orientation.py`, `stochastic_telemetry.py`

**Issue:**
```python
# In prescriptive_orientation.py:
row["regime"] = "ELEVATED_UNCERTAINTY"  # Structural classification

# In stochastic_telemetry.py:
row["durability_estimate"] = 0.75  # Bayesian probability

# Dashboard displays both without semantic separation
# Risk: "ELEVATED_UNCERTAINTY" at 0.75 durability looks like contradiction
```

**Fix Required:**
- Label regime categories as [Structural Analysis] in UI
- Label durability readings as [Bayesian Estimate] in UI
- Add visual separation (different sections/colors)
- Include explanation in tooltips:
  - Regime: "Structural classification of policy state (categorical)"
  - Durability: "Bayesian posterior of regime persistence (probabilistic)"

### Finding 2: Sync Status Not Verified

**Location:** `epu_telemetry_api.py`, `epu_telemetry_dashboard.html`

**Current Code:**
```python
# epu_telemetry_api.py:53
print(f"Sheet Sync  : {epu.get('sheet_sync')}")

# But dashboard loads cache WITHOUT checking sheet_sync.ok
const epu = json.zimbabwe_epu || json;  // No sync verification
```

**Fix Required:**
- Add `sheet_sync_ok_verified` check on API route
- Include sync timestamp and status in response
- Dashboard shows sync status badge:
  - ✓ Synced (green): sheet_sync.ok === true
  - ○ Local Only (yellow): sheet_sync.ok === false
  - ⚠ Stale (red): sync_timestamp > 24 hours old

### Finding 3: Missing Quantity Confusion

**Location:** Multiple exports and dashboards

**Current Issue:**
```json
{
  "value": 0,
  "status": "cached"
}
// Is this a measurement of zero, or no data?
```

**Expected Behavior:**
```json
{
  "value": null,
  "status": "no_reported_quantity"
}
// Or explicitly:
{
  "value": 0,
  "status": "measured_zero",  // Measured, confirmed zero
  "lineage": "Measured Directly"
}
```

**Fix Required:**
- Use four states explicitly:
  1. `measured_zero`: value=0, status="measured_zero", lineage="Measured Directly"
  2. `no_data`: value=null, status="no_reported_quantity", lineage="Proxy / Estimate"
  3. `estimate`: value=X, status="cached", lineage="Proxy / Estimate"
  4. `structural`: value=X, status="live", lineage="Conceptual / Analytical Bucket"
- Display differently in UI:
  - Measured zero: `0` (blue, confirmed)
  - No data: `—` (gray, unavailable)
  - Estimate: `X*` (yellow, with asterisk)
  - Structural: `[Category]` (purple, label not number)

### Finding 4: Lineage Not in Exports

**Location:** `export_reports.py`, APIs

**Current Issue:**
```python
# export_reports.py exports raw values without lineage
row = {
    "metric": "EPU Index",
    "value": 95.5,
    "period": "2024-01"
    # Missing: lineage, source_title, audit_flags, explanation
}
```

**Fix Required:**
- Add lineage metadata to all exports:
  ```python
  row = {
      "metric": "EPU Index",
      "value": 95.5,
      "period": "2024-01",
      "lineage": "Proxy / Estimate",        # NEW
      "data_type": "experimental_sample",  # NEW
      "source_title": "RSS Outlet Sample",  # NEW
      "audit_flags": [],                    # NEW
      "explanation": "Tagged [Proxy / Estimate]..."  # NEW
  }
  ```

### Finding 5: Outlet Availability Not Universal

**Location:** EPU dashboard only

**Current Issue:**
- EPU dashboard shows outlet health badges (✓ improved)
- But other RSS/feed-based telemetry lacks this visibility
- No "unavailable outlet" indicator on old rows

**Fix Required:**
- Extend outlet health indicators to:
  - `kuvhura_social_telemetry_pipeline.py` (social media feeds)
  - `zimstat_telemetry.py` (data feeds)
  - Any stream with multi-source aggregation
- Add "last_verified_outlet_status" timestamp
- Show outlet downtime history in tooltips

---

## Implementation Plan

### Phase 1: Sync Verification (Priority: HIGH)
**Files to Modify:**
- `epu_telemetry_api.py` — Add sync status check
- `epu_telemetry_dashboard.html` — Display sync status badge
- `export_reports.py` — Include sync_timestamp in exports

**Changes:**
```python
# epu_telemetry_api.py
@app.route("/api/metrics/zimbabwe-epu", methods=["GET"])
def api_zimbabwe_epu():
    epu = read_epu_cache()
    # NEW: Verify sync status
    sync_ok = epu.get("sheet_sync", {}).get("ok", False)
    sync_time = epu.get("sheet_sync", {}).get("timestamp")
    epu["sync_verified"] = sync_ok
    epu["sync_timestamp"] = sync_time
    return jsonify(epu)
```

### Phase 2: Structural vs. Bayesian Separation (Priority: HIGH)
**Files to Modify:**
- `structural-telemetry.html` — Add [Structural Analysis] label
- `stochastic_telemetry.py` — Add `metric_type` field
- `prescriptive_orientation.py` — Add `metric_type: "structural"`

**Changes:**
```python
# In regime classification:
row["metric_type"] = "structural"  # NEW
row["regime"] = "ELEVATED_UNCERTAINTY"
row["regime_explanation"] = "Classification based on policy entropy"  # NEW

# In durability estimate:
row["metric_type"] = "bayesian_estimate"  # NEW
row["durability"] = 0.75
row["durability_explanation"] = "Posterior probability of regime persistence"  # NEW
```

### Phase 3: Missing Quantity Consistency (Priority: MEDIUM)
**Files to Modify:**
- `telemetry_audit.py` — Extend status enum
- All dashboards — Use four-state display logic
- All exports — Map to four states explicitly

**Changes:**
```python
# telemetry_audit.py
VALID_STATUSES = {
    "live",
    "cached",
    "stale",
    "offline",
    "no_reported_quantity",
    "measured_zero",  # NEW: Explicitly measured at zero
}

# Dashboard display logic
def format_value(record):
    if record["status"] == "no_reported_quantity":
        return "—"  # Dash for missing
    elif record["status"] == "measured_zero":
        return "0"  # Zero for confirmed zero
    elif record["lineage"] == "Proxy / Estimate":
        return f"{value}*"  # Asterisk for estimate
    elif record["lineage"] == "Conceptual / Analytical Bucket":
        return f"[{record['label']}]"  # Bracket for category
    else:
        return value
```

### Phase 4: Lineage in Exports (Priority: MEDIUM)
**Files to Modify:**
- `export_reports.py` — Add lineage to all exports
- `epu_telemetry_api.py` — Include lineage metadata in API responses

**Changes:**
```python
# export_reports.py
def export_with_lineage(records):
    output = []
    for rec in records:
        output.append({
            **rec,
            "lineage": rec.get("lineage", "Proxy / Estimate"),
            "metric_type": rec.get("metric_type", "unknown"),
            "data_quality": "measured" if rec["value"] is not None else "uncomputed",
            "explanation": explain_record(rec)
        })
    return output
```

### Phase 5: Outlet Availability Display (Priority: LOW)
**Files to Modify:**
- `zimstat_telemetry.py` — Add outlet health tracking
- `kuvhura_social_telemetry_pipeline.py` — Add feed status
- Dashboard templates — Extend health badge display

**Changes:**
```python
# In feed collection:
outlet_status = {
    "last_verified": datetime.now(timezone.utc).isoformat(),
    "is_available": True,
    "last_success": latest_fetch_time,
    "consecutive_failures": 0
}
```

---

## Verification Checklist

Before deployment, verify:

- [ ] Sheet sync status verified on API load
- [ ] Dashboard displays sync badge (✓ Synced / ○ Local Only / ⚠ Stale)
- [ ] Structural metrics labeled [Structural Analysis] 
- [ ] Bayesian metrics labeled [Bayesian Estimate]
- [ ] No data displayed as "—", not "0"
- [ ] Measured zero displayed as "0" with [Measured] label
- [ ] Estimates displayed with asterisk: "X*"
- [ ] Exports include lineage and explanation fields
- [ ] All tests passing (npm test + pytest)
- [ ] Sheet sync verification works in live environment

---

## Testing Strategy

```bash
# Phase 1: Sync Verification
npm test tests/*sync*  # Test sync detection
pytest test_epu_* -v  # Test EPU collection and verification

# Phase 2: Metric Type Separation
pytest test_prescriptive_orientation.py -v  # Structural metrics
pytest test_telemetry_audit.py -v  # Audit and lineage

# Phase 3: Missing Values
# Manual: Load dashboard, verify "—" for sparse months, "0" for zero-EPU
# API: GET /api/metrics/zimbabwe-epu and verify status values

# Phase 4: Lineage Export
# Manual: Export data, verify lineage field present
# API: GET /api/export and verify explanation field included

# Phase 5: Outlet Availability  
# Manual: Load dashboards, verify outlet badges
# API: Check /api/health responses for feed status
```

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Breaking existing consumers | Phase exports carefully, support both old/new formats |
| Performance regression | Add caching for lineage metadata |
| Confusion during migration | Add deprecation warnings for one month |
| Data loss in sync failures | Keep local cache as backup, don't purge on sync error |

---

## Success Criteria

✅ **Phase 1 Complete:** Sync status visible and verified on every load  
✅ **Phase 2 Complete:** Structural vs. Bayesian metrics never confused  
✅ **Phase 3 Complete:** Missing data clearly distinguished from zero data  
✅ **Phase 4 Complete:** All exports include data lineage and explanation  
✅ **Phase 5 Complete:** Feed/outlet availability visible across all aggregated streams  

**Overall Success:** 100% test pass rate + zero ambiguous metric readings in UI/exports

---

## References

- `telemetry_audit.py`: Data lineage framework (165 lines)
- `epu_collector_v2.py`: EPU collection and sync (491 lines)
- `epu_telemetry_dashboard.html`: EPU display (821 lines)
- `export_reports.py`: Export generation (need to review)
- `prescriptive_orientation.py`: Structural metrics (need to review)
- `stochastic_telemetry.py`: Bayesian estimates (need to review)

---

**Next Step:** Review this audit with stakeholders, prioritize phases, then proceed with implementation following the detailed modification specs above.
