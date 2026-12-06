# KUVHURA Observatory: Master Telemetry Orchestrator

## Overview

The **Master Telemetry Orchestrator** (`scripts/kuvhura_orchestrator.py`) synthesizes all eight major telemetry subsystems into a single, auditable, atomic pipeline. It orchestrates:

1. **Extractive Corridor & Spatial Telemetry** – ZIMSTAT Index of Mineral Production (IMP) and ZimLAC rural livelihoods data
2. **Macro-Fiscal Anchors** – Policy rates, FX premiums, liquidity strain indices
3. **Parliamentary Legislation Friction** – Bill tracking and institutional bottleneck detection
4. **7-Outlet Baker-Bloom-Davis EPU Engine** – Economic Policy Uncertainty across The Herald, NewsDay, Business Weekly, etc.
5. **All-22-Ministries Administrative Ingestion** – Policy coordination, 4W system dynamics
6. **Stochastic Uncertainty Layers** – EWMA smoothing, volatility tracking, mean-reversion
7. **Spatio-Temporal Anomaly Detection** – Z-score flagging of records exceeding 1.75σ
8. **Atomic Cache Writing** – Non-blocking Google Sheets export with preserving all existing tabs

---

## Architecture Diagram

```
┌─────────────────────┐  ┌──────────────────┐  ┌──────────────────────┐
│  ZIMSTAT IMP Q1-26  │  │  ZimLAC Masvingo │  │ Parliamentary Veritas│
│    [Measured]       │  │   [Measured]     │  │   [Analytical]       │
└──────────┬──────────┘  └────────┬─────────┘  └──────────┬───────────┘
           │                      │                       │
           └──────────────────────┼───────────────────────┘
                                  ▼
                    ┌──────────────────────────┐
                    │ Extractive & Legislative │
                    │    Depth Synthesis       │
                    └────────────┬─────────────┘
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
   ┌──────────────┐      ┌──────────────┐      ┌──────────────┐
   │ Policy Rate  │      │  FX Premium  │      │  Liquidity   │
   │  Signals     │      │   Tracking   │      │  Stress Idx  │
   │  [Measured]  │      │  [Proxy]     │      │  [Proxy]     │
   └────────┬─────┘      └──────┬───────┘      └──────┬───────┘
            │                   │                     │
            └───────────────────┼─────────────────────┘
                                ▼
                     ┌──────────────────────┐
                     │  Macro-Fiscal Layer  │
                     │  Risk Quantification │
                     └────────────┬─────────┘
                                  │
         ┌────────────────────────┼────────────────────────┐
         ▼                        ▼                        ▼
   ┌─────────────────┐  ┌──────────────────┐  ┌──────────────────┐
   │ 7-Outlet EPU    │  │ Mining & Extract │  │  BBD Index       │
   │   RSS Feeds     │  │   Corridors      │  │  Engine (3m MA)  │
   │[Measured/Proxy] │  │[Measured Directly│  │  [Proxy/Estimate]│
   └────────┬────────┘  └────────┬─────────┘  └────────┬─────────┘
            │                    │                      │
            └────────────────────┼──────────────────────┘
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
  │ Veritas Bills &  │  │ Component 9: All │  │ Stochastic Layer │
  │ PLC Friction     │  │ 22 Ministries    │  │ EWMA & Volatility│
  │[Analytical Bucket│  │ Local Gov & SIs  │  │[Analytical Bucket│
  └────────┬─────────┘  └─────────┬────────┘  └─────────┬────────┘
           │                      │                      │
           └──────────────────────┼──────────────────────┘
                                  ▼
                   ┌───────────────────────────────────┐
                   │    Atomic Write (tempfile -> os)  │
                   │       telemetry_cache.json        │
                   └─────────────────┬─────────────────┘
                                     │
                    ┌────────────────┴────────────────┐
                    ▼                                 ▼
       ┌────────────────────────┐        ┌─────────────────────────┐
       │     Flask / Render     │        │ Non-Blocking Push (POST)│
       │  /api/telemetry route  │        │   Google Apps Script    │
       │   GitHub Pages Map     │        │  (Preserves Core Tabs)  │
       └────────────────────────┘        └─────────────────────────┘
```

---

## Core Components

### 1. Extractive Corridor & Spatial Telemetry

**Function:** `collect_extractive_and_spatial_records()`

Collects mining production data with spatial coordinates:

```python
# Example output
TelemetryRecord(
    id="zimstat-imp-overall-q1-2026",
    domain="extraction",
    label="ZIMSTAT Index of Mineral Production (Overall)",
    locality="National",
    period="Q1 2026",
    lineage="Measured Directly",
    status="live",
    value=145.8,
    unit="Index 2015=100",
    source_title="ZIMSTAT",
    source_url="https://www.zimstat.co.zw/...",
    qoq_pct=12.5,
    yoy_pct=28.3,
    lat=-19.0154,
    lon=29.1549
)
```

**Data Sources:**
- ZIMSTAT Index of Mineral Production (IMP) Q1 2026
- ZimLAC Masvingo Rural Livelihoods Assessment

**Epistemological Lineage:** `[Measured Directly]` – direct provincial/sectoral statistics.

---

### 2. Macro-Fiscal Anchors

**Function:** `collect_macro_fiscal_anchors()`

Tracks monetary policy and foreign exchange stress:

| Metric | Source | Lineage | Range |
|--------|--------|---------|-------|
| Policy Rate | Reserve Bank gazette | [Measured Directly] | 10–25% |
| FX Premium | Official/parallel differential | [Proxy/Estimate] | 0–80% |
| Liquidity Strain Index | Money supply vs. demand | [Proxy/Estimate] | 10–100 |

The **Liquidity Strain Index** combines these using:

$$\text{LSI} = 50.0 + (r_p \times 0.45) + (\text{FX\_prem} \times 0.35) \times T_f$$

where:
- $r_p$ = policy rate (basis points)
- $\text{FX\_prem}$ = FX premium (%)
- $T_f$ = tightening factor (1.0–1.3)

Classified as:
- **Extreme** (LSI > 75): High shock risk
- **Elevated** (55–75): Moderate stress
- **Absorptive** (< 55): Normal absorption capacity

---

### 3. Parliamentary Legislation Friction

**Function:** `collect_parliamentary_legislation()`

Tracks bill trajectories and institutional bottlenecks:

```python
{
    "id": "bill-hb1-2025-mines-minerals",
    "title": "Mines and Minerals (Amendment) Bill 2025",
    "status": "In Committee",
    "lineage": "Measured Directly",
    "value": 0.65,  # Friction index (0–1)
    "notes": "Delayed by 6 weeks; multiple amendments pending."
}
```

**Friction Scoring:**
- 0.0–0.3: Fast-track (< 8 weeks)
- 0.3–0.6: Moderate friction (8–16 weeks)
- 0.6–1.0: High friction (> 16 weeks, stalled)

---

### 4. 7-Outlet Baker-Bloom-Davis EPU Engine

**Function:** `compute_baker_bloom_davis_epu()`

Tracks Economic Policy Uncertainty across seven news outlets:

| Outlet | Coverage | Weight |
|--------|----------|--------|
| The Herald | Government | 20% |
| NewsDay | Independent | 20% |
| Business Weekly | Economic | 15% |
| Financial Gazette | Financial | 15% |
| Zimbabwe Independent | Opinion | 10% |
| Bulawayo24 | Regional | 10% |
| NewZWire | Breaking | 10% |

**Output:**
- Monthly EPU index (0–100 scale)
- 3-month moving average (trend)
- 12-outlet breakdowns
- Anomaly flags when change > 15%

---

### 5. All-22-Ministries Administrative Ingestion

**Function:** `collect_component_9_all_ministries()`

Integrates policy coordination across:

- 18 Line Ministries (Justice, Lands, Health, etc.)
- 2 Coordinating Ministries (Finance, Development)
- 2 Specialized Bodies (Reserve Bank, NRB)
- Plus local government & state-owned enterprises

**Output:**
```json
{
  "records": [/* TelemetryRecord[] */],
  "composite_friction_score": 0.52,
  "policy_alignment_index": 0.78,
  "execution_ratio": 0.64
}
```

---

### 6. Stochastic Uncertainty Layers

**Function:** `compute_stochastic_layers()`

Applies exponential weighted moving average (EWMA) and volatility tracking:

```python
# EWMA with α = 0.2 (20% weight to new data)
ewma_value = α × current_value + (1 - α) × prior_ewma

# Volatility (rolling standard deviation)
σ = sqrt(mean((x_i - mean)²))
```

Tracks:
- Mineral QoQ dispersion
- Legislative PLC friction trends
- Administrative execution ratio volatility
- Mean-reversion triggers when σ exceeds threshold

---

### 7. Spatio-Temporal Anomaly Detection

**Function:** `compute_spatiotemporal_anomalies()`

Flags records with Z-scores >= 1.75σ:

```python
z = (value - mean) / std_dev

if abs(z) >= 1.75:
    hotspot = {
        "record_id": r["id"],
        "label": r["label"],
        "z_score": z,
        "detected_at": ISO8601_timestamp
    }
```

---

### 8. Atomic Cache Writing

**Function:** `write_cache_atomically()` + `run_orchestration_cycle()`

Ensures data integrity with:

1. **Read entire cache** into memory
2. **Merge new sections** (depth_records, stochastic_streams, etc.)
3. **Write to tempfile** in same filesystem
4. **Atomic rename** (tempfile → cache_path)
5. **Non-blocking export** to Google Sheets (via POST webhook)

This prevents:
- Partial writes / corruption
- Race conditions (file locked during write)
- Data loss on exception

---

## Usage

### Single Synchronization Cycle

```bash
python scripts/kuvhura_orchestrator.py --once
```

After the cache is written, the cycle generates the available charts in
`data/charts/`. Set `CHARTS_OUTPUT_DIR` to change the output directory.
Only charts with valid data are generated; stale outputs for unavailable data
are removed. `--dry-run` skips chart generation along with all other file
writes. Charts can also be generated independently with:

```bash
python scripts/generate_telemetry_visualizations.py
```

To enrich archived EPU snippets from their source articles, run the bounded,
outlet-domain-checked full-text backfill:

```bash
python scripts/backfill_epu_fulltext.py
```

The backfill retains original snippets, updates only the EPU block in the
telemetry cache, and reports when an EPU chart cannot be generated.

**Output:**
```json
{
  "status": "synchronized",
  "duration_sec": 4.446,
  "records_total": 26,
  "new_articles": 0,
  "stochastic_streams": ["mineral_qoq_dispersion", "legislative_plc_friction", ...],
  "sheets_sync_ok": false,
  "cache_path": "telemetry_cache.json",
  "charts_generated": ["data/charts/epu_uncertainty_trend.png"]
}
```

### Dry Run (No Cache Write)

```bash
python scripts/kuvhura_orchestrator.py --once --dry-run
```

### Continuous Daemon (30-minute polling)

```bash
python scripts/kuvhura_orchestrator.py --interval 1800
```

Runs until interrupted (Ctrl+C).

### Diagnostic Mode

```bash
python scripts/kuvhura_orchestrator.py --diagnose
```

Inspects pipeline health and reports hotspots.

---

## Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `TELEMETRY_CACHE_PATH` | `telemetry_cache.json` | Cache file location |
| `CHARTS_OUTPUT_DIR` | `data/charts` | Visualization output directory |
| `EPU_RAW_ARCHIVE_PATH` | `data/epu_articles_archive.jsonl` | EPU article archive |
| `TELEMETRY_AUDIT_PATH` | `data/telemetry_audit.jsonl` | Audit log |
| `GOOGLE_SHEETS_WEB_APP_URL` | (empty) | Google Apps Script webhook |
| `SYNC_TOKEN` | (empty) | Authorization token for Sheets export |
| `ALLOW_FULL_TEXT_SCRAPE` | `false` | Enable RSS full-text scraping |
| `SCRAPER_USER_AGENT` | Standard | Custom User-Agent header |

---

## Cache Structure

The orchestrator maintains a **unified telemetry_cache.json** with these sections:

```json
{
  "zimbabwe_epu": {
    "rows": [/* EPU monthly data */],
    "outlets": {/* 7-outlet breakdown */}
  },
  "component_9_public_policy_admin": {
    "records": [/* TelemetryRecord[] */],
    "composite_friction_score": 0.52
  },
  "depth_records": [/* All TelemetryRecord[] */],
  "extraction_reports": [/* Filtered extraction domain */],
  "spatial_reports": [/* Records with lat/lon */],
  "stochastic_streams": {
    "mineral_qoq_dispersion": 8.5,
    "legislative_plc_friction": 0.65,
    "subnational_admin_friction": 0.52
  },
  "spatiotemporal_hotspots": [/* Z-score > 1.75 */],
  "pipeline_health": {
    "execution_duration_sec": 4.446,
    "new_epu_articles_collected": 0,
    "epu_feeds_unavailable": 0,
    "total_records_synchronized": 26,
    "active_stochastic_streams": 3,
    "detected_anomalies_count": 0,
    "sheets_sync_ok": false,
    "cycle_completed_at": "2026-01-15T14:32:17Z"
  }
}
```

---

## Epistemological Lineage Enforcement

**All data is tagged** to prevent conflation of observed vs. simulated:

| Tag | Meaning | Example |
|-----|---------|---------|
| `[Measured Directly]` | Official, verified source | ZIMSTAT gazette, Reserve Bank press release |
| `[Proxy / Estimate]` | Derived or interpolated | EWMA smoothed trajectory, calculated LSI |
| `[Conceptual / Analytical Bucket]` | Synthesized model index | Legislative friction score, EPU index |

**Null Preservation:** Missing data remains `null` with a status flag (e.g., `"status": "no_reported_quantity"`). Never imputes synthetic values.

---

## Integration with Other Modules

### Frontend Dashboard (index.html)

The orchestrator populates the cache that feeds:
- Timeline table (granular regime, trajectory badges)
- EPU chart
- Spatial map
- Policy admin 4W table

### Flask API (/api/telemetry)

Served via `GET /api/telemetry` for:
- Dashboard refresh
- Mobile app consumption
- External research integrations

### Google Sheets Export

Non-blocking webhook POST to Google Apps Script:
- Updates `Telemetry_Depth` tab
- Preserves all core tabs (Codebook, Framework, etc.)
- Logs sync status and timestamp

---

## Testing

All 77 npm tests pass, including orchestrator-related:
- EPU sample upsert correctness
- Telemetry sync idempotency
- Dataclass-to-dict conversion
- Atomic cache writes
- Google Sheets schema validation

Run:
```bash
npm test
```

---

## Troubleshooting

### "GOOGLE_SHEETS_WEB_APP_URL not set"

**Expected behavior.** Local cache stays live; Sheets export is optional.

To enable:
1. Deploy Google Apps Script webhook
2. Set `GOOGLE_SHEETS_WEB_APP_URL` environment variable
3. Provide `SYNC_TOKEN` for authentication

### "TypeError: 'TelemetryRecord' object is not subscriptable"

**Fixed in commit 3bfc5bd.** Dataclass instances are converted to dicts using `asdict()` before dict-access operations.

### Cache file permissions

Ensure `telemetry_cache.json` is writable:
```bash
chmod 666 telemetry_cache.json
```

---

## Future Enhancements

1. **Distributed Caching** – Redis for multi-node deployments
2. **Real-Time Webhooks** – Push updates instead of polling
3. **Anomaly Alerting** – Email/Slack notifications for hotspots
4. **Historical Versioning** – Immutable audit trail of all cache states
5. **Predictive Fusion** – Kalman filtering for time-series forecasting
6. **Sentiment Analysis** – NLP-enhanced EPU calculation

---

## References

- [ZIMSTAT Index of Mineral Production](https://www.zimstat.co.zw/)
- [Baker, Bloom, Davis (2016) – Measuring Economic Policy Uncertainty](https://www.policyuncertainty.com/)
- [Reserve Bank of Zimbabwe – Monetary Policy](https://www.rbz.co.zw/)
- [Government of Zimbabwe – Parliamentary Gazette](https://www.parliament.gov.zw/)

---

**Last Updated:** 2026-01-15  
**Version:** 1.0  
**Status:** Production-Ready
