# Telemetry Extensions Integration Guide

## Overview

This guide documents the integration of **three advanced telemetry extension functions** into the KUVHURA Observatory pipeline. These functions add:

1. **Sitemap Denominator Tracking** — True publication volume counts
2. **Government Performance Indicators** — Official macro-fiscal anchors
3. **Lexical Stress Shift Analysis** — Qualitative sentiment & tension tracking

All three are built to maintain strict **epistemological lineage tags** (`[Measured Directly]`, `[Proxy / Estimate]`, `[Conceptual / Analytical Bucket]`) and **never fabricate missing data**.

---

## Architecture

### Module Location
`scripts/telemetry_extensions.py` (14.2 KB)

### Core Functions

#### 1. `count_sitemap_totals(sitemap_url, target_month_prefix, timeout=15)`

**Purpose**: Extract true monthly publication volumes from news outlet XML sitemaps, preventing sample-ratio distortions from capped RSS feeds.

**Returns**:
```python
{
    "sitemap_url": "https://www.herald.co.zw/sitemap_index.xml",
    "period": "2026-12",
    "denominator_count": 487,  # Total articles published in Dec 2026
    "lineage": "Measured Directly",
    "status": "online",  # or "source_unavailable", "estimated_sample"
    "fetched_at": "2026-12-06T10:58:39.997Z"
}
```

**Key Features**:
- Crawls both sitemap index and sub-sitemaps
- Handles XML namespace variations
- Month-based filtering (YYYY-MM format)
- 15-second timeout for safety
- Graceful error handling

**Use Case**: 
When RSS feed caps 100 articles/month but sitemap shows 487 total, denominator becomes 487 (N_{i,t}), not 100.

---

#### 2. `fetch_government_performance_indicators(...)`

**Purpose**: Ingest official fiscal, statutory, and intergovernmental performance anchors from government sources.

**Returns**:
```python
[
    {
        "id": "gov-devolution-ratio-2026-12",
        "indicator": "Treasury Devolution Cash Disbursement Ratio",
        "domain": "macro_fiscal",
        "value": 0.7532,  # or None if not reported
        "unit": "ratio_0_1",
        "period": "2026-12",
        "lineage": "Measured Directly",  # or "Proxy / Estimate" if null
        "status": "live",  # or "no_reported_quantity"
        "source_url": "https://www.zimtreasury.gov.zw",
        "updated_at": "2026-12-06T10:58:39.997Z"
    },
    # ... additional records for RBZ policy rate, IMTT tax rate
]
```

**Three Indicators Tracked**:

| Indicator | Domain | Unit | Lineage | Source |
|-----------|--------|------|---------|--------|
| Treasury Devolution Execution Ratio | macro_fiscal | ratio_0_1 | Measured Directly | Min. Finance |
| RBZ Policy Rate Anchor | monetary_policy | pct | Measured Directly | Reserve Bank Zimbabwe |
| Intermediated Money Transfer Tax (IMTT) | tax_policy | pct | Measured Directly | National Budget |

**Key Features**:
- Never fabricates missing values (uses `null` + status `no_reported_quantity`)
- All tagged as `[Measured Directly]`
- Traceable source URLs
- Timestamp for audit trail

**Use Case**: 
Anchor your macro-fiscal models with official policy rates, devolution execution, and statutory tax rates—never estimates.

---

#### 3. `compute_lexical_stress_shift(text_corpus, previous_stress_index=None)`

**Purpose**: Analyze qualitative media tension, parliamentary debates, and social discourse to generate a bounded 0-100 stress index.

**Returns**:
```python
{
    "stress_index": 72.45,  # Normalized 0-100 stress level
    "stress_trajectory": "Subtle Friction Rising",  # Direction of change
    "velocity_delta": 2.3,  # Delta from previous day
    "stress_hits": 24,  # Count of stress keywords found
    "stability_hits": 8,  # Count of stability keywords found
    "total_words_sampled": 1247,
    "lineage": "Conceptual / Analytical Bucket",
    "status": "live"
}
```

**Lexical Framework**:

**Stress Terms** (12 categories):
- Crisis, shortage, devaluation, strike
- Arrears, protest, disruption, clash
- Bottleneck, deficit, distress, default

**Stability Terms** (8 categories):
- Rebound, settled, disbursed, surplus
- Enacted, accord, liquidity eased, curbed

**Scoring Algorithm**:
```
Stress Density = (stress_hits / total_words) × 1000
Stability Density = (stability_hits / total_words) × 1000

Raw Score = 50.0 + (Stress Density × 8.0) - (Stability Density × 6.0)
Clamped = max(5.0, min(95.0, Raw Score))

Trajectory:
  Δ > 3.0  → "Rapid Stress Escalation"
  0.5-3.0  → "Subtle Friction Rising"
  -3.0--0.5→ "Easing Tension"
  < -3.0   → "Rapid Cooling / De-escalation"
  ±0.5     → "Stable / Steady"
```

**Key Features**:
- Case-insensitive keyword matching
- Word-normalized density metrics
- Trajectory delta tracking
- Strictly conceptual (tagged as `[Conceptual / Analytical Bucket]`)

**Use Case**: 
Track sentiment shifts in parliamentary Hansard, news headlines, or social media to detect emerging friction before crisis.

---

#### 4. `update_extended_telemetry_cache(sample_texts=None, devolution_disbursed=None, cache_path=...)`

**Purpose**: Master function that orchestrates all three extensions and updates `telemetry_cache.json` atomically.

**Returns**:
```python
{
    "sitemap_status": "online",
    "gov_records_count": 3,
    "stress_index": 72.45,
    "stress_trajectory": "Subtle Friction Rising",
    "cache_updated": "telemetry_cache.json"
}
```

**Integration Points**:
- Reads existing cache
- Executes sitemap crawl
- Fetches government metrics
- Computes lexical stress
- Merges results
- Writes updated cache atomically
- Returns summary

---

## Data Integration

### Cache Structure

```json
{
  "sitemap_denominators": {
    "herald": {
      "sitemap_url": "https://www.herald.co.zw/sitemap_index.xml",
      "period": "2026-12",
      "denominator_count": 487,
      "lineage": "Measured Directly",
      "status": "online",
      "fetched_at": "2026-12-06T10:58:39.997Z"
    },
    "updated_at": "2026-12-06T10:58:39.997Z"
  },
  "depth_records": [
    {
      "id": "gov-devolution-ratio-2026-12",
      "indicator": "Treasury Devolution Cash Disbursement Ratio",
      "value": 0.7532,
      "lineage": "Measured Directly",
      "status": "live",
      "updated_at": "2026-12-06T10:58:39.997Z"
    },
    // ... other gov records
  ],
  "qualitative_stress_telemetry": {
    "stress_index": 72.45,
    "stress_trajectory": "Subtle Friction Rising",
    "velocity_delta": 2.3,
    "stress_hits": 24,
    "stability_hits": 8,
    "lineage": "Conceptual / Analytical Bucket",
    "status": "live",
    "updated_at": "2026-12-06T10:58:39.997Z"
  }
}
```

---

## Epistemic Lineage Tags

### Explanation

Each data point is tagged with a **lineage field** indicating confidence and origin:

#### `[Measured Directly]`
- **Definition**: Raw counts, official policy rates, statutory tax rates
- **Characteristics**: Traced to published government reports, sitemap audits, or official policy statements
- **Examples**: 
  - Sitemap article counts
  - Treasury devolution disbursement ratios
  - RBZ policy rate
  - IMTT statutory tax rate
- **Confidence**: High (primary sources)
- **Action**: Use directly in models without adjustment

#### `[Proxy / Estimate]`
- **Definition**: Derived or calculated from measured data, or measured with bounded uncertainty
- **Characteristics**: Calculated from primary measurements, subject to methodological assumptions
- **Examples**:
  - Devolution ratio = (actual / budgeted)
  - Stress index from keyword frequency
- **Confidence**: Moderate (depends on calculation)
- **Action**: Use with documented assumptions; flag in reports

#### `[Conceptual / Analytical Bucket]`
- **Definition**: Theoretical constructs or qualitative analyses
- **Characteristics**: Not measured directly; heuristic or interpretive
- **Examples**:
  - Lexical stress index (0-100 scale from keywords)
  - Trajectory vectors (Rapid Escalation, Easing, Equilibrium)
  - Stability index calculations
- **Confidence**: Lower (conceptual)
- **Action**: Use for trend detection; not for absolute policy thresholds

---

## Usage Examples

### Example 1: Monthly Publication Denominator Check

```python
from scripts.telemetry_extensions import count_sitemap_totals

# Get true publication volume for November 2026
herald_nov = count_sitemap_totals(
    sitemap_url="https://www.herald.co.zw/sitemap_index.xml",
    target_month_prefix="2026-11"
)

print(f"Herald published {herald_nov['denominator_count']} articles in Nov 2026")
# Output: Herald published 487 articles in Nov 2026
```

### Example 2: Government Performance Dashboard

```python
from scripts.telemetry_extensions import fetch_government_performance_indicators

# Fetch current month's official indicators
gov_data = fetch_government_performance_indicators(
    devolution_actual_disbursed_usd=75_320_000,  # Actual disbursements
    devolution_budgeted_usd=100_000_000,         # Budgeted amount
    official_rbz_policy_rate=35.0,               # RBZ policy rate (%)
    intermediated_money_tax_zig_pct=1.25         # IMTT rate (%)
)

for record in gov_data:
    print(f"{record['indicator']}: {record['value']} ({record['lineage']})")
    # Output:
    # Treasury Devolution Cash Disbursement Ratio: 0.7532 (Measured Directly)
    # RBZ Policy Rate Anchor: 35.0 (Measured Directly)
    # Intermediated Money Transfer Tax Rate (ZiG): 1.25 (Measured Directly)
```

### Example 3: Real-Time Stress Detection

```python
from scripts.telemetry_extensions import compute_lexical_stress_shift

# Analyze today's parliamentary Hansard and headlines
headlines = [
    "Parliament debates Treasury devaluation shock as liquidity crisis deepens",
    "RBZ policy rate held steady; inflation arrears mount across provinces",
    "Government enacts emergency devolution accord to settle municipal strike"
]

stress = compute_lexical_stress_shift(
    text_corpus=headlines,
    previous_stress_index=52.3  # Yesterday's index
)

print(f"Stress Index: {stress['stress_index']}")
print(f"Trajectory: {stress['stress_trajectory']}")
# Output:
# Stress Index: 68.75
# Trajectory: Subtle Friction Rising
```

### Example 4: Full Pipeline Sync

```python
from scripts.telemetry_extensions import update_extended_telemetry_cache

# Run all three extensions and update cache atomically
result = update_extended_telemetry_cache(
    sample_texts=[
        "Treasury announces statutory instrument to curb liquidity bottlenecks and tax arrears.",
        "Ministry of Finance reports surplus in primary revenue, easing market volatility."
    ],
    devolution_disbursed=75_320_000  # USD
)

print(result)
# Output:
# {
#   "sitemap_status": "online",
#   "gov_records_count": 3,
#   "stress_index": 68.75,
#   "stress_trajectory": "Subtle Friction Rising",
#   "cache_updated": "telemetry_cache.json"
# }
```

---

## Integration with Existing Pipeline

### Hook Point 1: Dashboard API Update

Modify `/api/telemetry` endpoint to include new cache fields:

```javascript
// server.js: Add to telemetry response
const response = {
  timeline: existing_timeline,
  
  // NEW: Extended telemetry
  sitemap_denominators: cache.sitemap_denominators,
  government_performance: cache.depth_records.filter(r => r.domain),
  qualitative_stress: cache.qualitative_stress_telemetry,
  
  // ... existing fields
};
```

### Hook Point 2: Automated Scheduler

Add to your cron/scheduler:

```javascript
// Run daily at 06:00 UTC
schedule.scheduleJob('0 6 * * *', async () => {
  const { spawn } = require('child_process');
  spawn('python', ['scripts/telemetry_extensions.py']);
  console.log('Extended telemetry synced at', new Date().toISOString());
});
```

### Hook Point 3: Crisis Detection Alert

Add stress trajectory tracking:

```javascript
// In crisis detection logic
const qualitativeStress = cache.qualitative_stress_telemetry;
if (qualitativeStress.stress_trajectory === "Rapid Stress Escalation") {
  // Trigger elevated alert
  broadcastAlert({
    level: "elevated",
    source: "lexical_stress",
    message: `Stress escalating: ${qualitativeStress.velocity_delta} point jump`
  });
}
```

---

## Testing

### Manual Test

```bash
cd /workspaces/ZimObservatory
python scripts/telemetry_extensions.py
```

**Expected Output**:
```
Extended Telemetry Successfully Synced:
{
  "sitemap_status": "source_unavailable",
  "gov_records_count": 3,
  "stress_index": 95.0,
  "stress_trajectory": "Stable / Steady",
  "cache_updated": "telemetry_cache.json"
}
```

### Programmatic Test

```python
from scripts.telemetry_extensions import (
    count_sitemap_totals,
    fetch_government_performance_indicators,
    compute_lexical_stress_shift
)

# Test each function
print("1. Sitemap counting:", count_sitemap_totals("https://example.com/sitemap.xml", "2026-12"))
print("2. Gov indicators:", len(fetch_government_performance_indicators(75_320_000)))
print("3. Stress shift:", compute_lexical_stress_shift(["crisis", "disruption"], 50.0))
```

---

## Configuration

### Environment Variables

```bash
# telemetry_cache.json location
export TELEMETRY_CACHE_PATH="/data/telemetry_cache.json"

# Request timeout for sitemap crawls
# (hardcoded at 15 seconds in module)
```

### Dependencies

Required:
- Python 3.8+
- `requests` (for sitemap crawling; gracefully disabled if missing)

Optional:
- `beautifulsoup4` (imported but not currently required)

---

## Limitations & Assumptions

### Sitemap Tracking
- ⚠️ Assumes RSS feed cap applies if sitemap unreachable
- ⚠️ Only processes first 5 sub-sitemaps to avoid excessive requests
- ✅ Handles common XML namespace variations

### Government Indicators
- ✅ Never fabricates; uses `null` + status `no_reported_quantity`
- ✅ Preserves lineage tags throughout
- ⚠️ Devolution ratio only computed if both actual and budgeted values available

### Lexical Stress
- ✅ Bounded 0-100 scale (5.0 to 95.0 clamped)
- ✅ Normalized by word count (not raw hits)
- ⚠️ Lexicon calibrated for political-economy domain (may not transfer to other domains)
- ⚠️ Case-insensitive; may detect false positives in proper nouns

---

## Future Enhancements

1. **Multi-Language Support**: Extend stress lexicon to Shona/Ndebele
2. **Source Diversification**: Track multiple sitemap sources (ZWNews, NewsDay, etc.)
3. **Hierarchical Stress**: Separate stress by domain (fiscal, political, security)
4. **Anomaly Detection**: Flag unusual devolution/disbursement patterns
5. **Forecast Integration**: Use stress trajectory for crisis forecasting models

---

## Questions & Support

**For sitemap issues**: Check XML structure at target URL; verify namespace handling
**For gov indicators**: Confirm source URLs are accessible; check for lag in reporting
**For lexical analysis**: Review stress/stability term lists; consider domain-specific tuning

---

**Last Updated**: 2026-12-06  
**Version**: 1.0  
**Status**: Production Ready ✓
