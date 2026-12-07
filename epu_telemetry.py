"""Baker-Bloom-Davis (2016) tripartite Economic Policy Uncertainty (EPU) index engine for Zimbabwe."""

import math
import re
import statistics

SOURCES = (
    "The Herald", "The Chronicle", "NewsDay", "Daily News",
    "Business Weekly", "The Financial Gazette", "Zimbabwe Independent",
)
CORE_BBD_SOURCES = (
    "NewsDay",
    "Daily News",
    "The Financial Gazette",
    "Zimbabwe Independent",
)
SUPPLEMENTAL_SOURCES = (
    "The Herald",
    "The Chronicle",
    "Business Weekly",
)
BBD_BASE_START = "2020-01"
BBD_BASE_END = "2025-12"
ALIASES = {
    "herald": "The Herald",
    "the herald": "The Herald",
    "the herald zimbabwe": "The Herald",
    "herald.co.zw": "The Herald",
    "heraldonline.co.zw": "The Herald",
    "the chronicle": "The Chronicle",
    "chronicle": "The Chronicle",
    "chronicle zimbabwe": "The Chronicle",
    "chronicle.co.zw": "The Chronicle",
    "newsday": "NewsDay",
    "news day": "NewsDay",
    "newsday.co.zw": "NewsDay",
    "newsday zimbabwe": "NewsDay",
    "newday zimbabwe": "NewsDay",
    "daily news": "Daily News",
    "dailynews": "Daily News",
    "dailynews.co.zw": "Daily News",
    "business weekly": "Business Weekly",
    "businessweekly": "Business Weekly",
    "zimpapers business weekly": "Business Weekly",
    "businessweekly.co.zw": "Business Weekly",
    "ebusinessweekly.co.zw": "Business Weekly",
    "the financial gazette": "The Financial Gazette",
    "financial gazette": "The Financial Gazette",
    "fingaz": "The Financial Gazette",
    "fingaz.co.zw": "The Financial Gazette",
    "fingaz epaper": "The Financial Gazette",
    "zimbabwe independent": "Zimbabwe Independent",
    "the zimbabwe independent": "Zimbabwe Independent",
    "theindependent.co.zw": "Zimbabwe Independent",
    "zimbabwe-independent.com": "Zimbabwe Independent",
}

ECONOMY = re.compile(
    r"\b(?:economy|economic|inflation|currency|zig|zwg|exchange rate|forex|gdp|"
    r"interest rate|liquidity|market|deficit|debt|devaluation|price control\w*|"
    r"reserve money|monetary|fiscal|investment|business|trade|bank\w*)\b", re.I
)
POLICY = re.compile(
    r"\b(?:rbz|reserve bank|central bank|ministry of finance|treasury|parliament|"
    r"cabinet|government|zimra|regulation\w*|legislation|statutory instrument\w*|"
    r"s\.?i\.?\s*\d+|tax\w*|tariff\w*|budget|policy|policies|gazette\w*|decree\w*|"
    r"reform\w*|monetary policy|fiscal policy)\b", re.I
)
UNCERTAINTY = re.compile(
    r"\b(?:uncertain\w*|volatil\w*|risk\w*|unclear|unpredictabl\w*|speculation|"
    r"shock\w*|panic|instability|turmoil|crisis|hesitation|dispute\w*|concern\w*|"
    r"fear\w*|doubt\w*|warning\w*|threat\w*|pressure\w*|caution|delay\w*|shortage\w*)\b", re.I
)


def is_epu_article(text):
    return bool(isinstance(text, str) and ECONOMY.search(text)
                and POLICY.search(text) and UNCERTAINTY.search(text))


def extract_epu_terms(text):
    """Return unique normalized Economy, Policy, and Uncertainty terms matched in text."""
    if not isinstance(text, str) or not text:
        return {"economy": [], "policy": [], "uncertainty": []}
    normalize = lambda matches: sorted({re.sub(r"\s+", " ", m.group(0).strip().lower()) for m in matches})
    return {
        "economy": normalize(ECONOMY.finditer(text)),
        "policy": normalize(POLICY.finditer(text)),
        "uncertainty": normalize(UNCERTAINTY.finditer(text)),
    }


POLICY_CHANNELS = (
    {
        "key": "monetary",
        "label": "Monetary & RBZ Policy",
        "short": "Monetary / RBZ",
        "color": "#38BDF8",
        "pattern": re.compile(
            r"\b(?:monetary(?:\s+policy)?|rbz|reserve bank|central bank|interest rate\w*|"
            r"liquidity|statutory reserve\w*|bank rate|mpc|money supply|inflation\w*)\b", re.I
        ),
    },
    {
        "key": "currency",
        "label": "Currency & Exchange Rate (ZiG/FX)",
        "short": "Currency / ZiG",
        "color": "#F59E0B",
        "pattern": re.compile(
            r"\b(?:zig|zwg|currency|exchange rate\w*|forex|foreign currency|devaluat\w*|"
            r"parallel market|us dollar|usd|dedollaris\w*|de-dollaris\w*|multi-currency|fx)\b", re.I
        ),
    },
    {
        "key": "fiscal",
        "label": "Fiscal, Tax & National Budget",
        "short": "Fiscal / Tax",
        "color": "#F43F5E",
        "pattern": re.compile(
            r"\b(?:fiscal(?:\s+policy)?|budget\w*|tax\w*|vat|imtt|treasury|ministry of finance|"
            r"deficit\w*|public debt|debt|arrears|zimra|revenue|levy|levies|subsid\w*)\b", re.I
        ),
    },
    {
        "key": "trade",
        "label": "Trade, Tariffs & Supply Shocks",
        "short": "Trade / Supply",
        "color": "#10B981",
        "pattern": re.compile(
            r"\b(?:tariff\w*|customs|import\w*|export\w*|smuggl\w*|trade|sanction\w*|duty|duties|"
            r"drought\w*|el ni[nñ]o|supply chain\w*|border|comesa|afcfta|sadc)\b", re.I
        ),
    },
    {
        "key": "regulatory",
        "label": "Regulatory, Mining & Energy Policy",
        "short": "Regulatory / Mining",
        "color": "#A78BFA",
        "pattern": re.compile(
            r"\b(?:statutory instrument\w*|s\.?i\.?\s*\d+|regulation\w*|regulatory|legislation|"
            r"licen[cs]\w*|mining|royalt\w*|lithium|gold|platinum|zesa|electricity|power|"
            r"energy|compliance|ipec|zacc|gazette\w*|decree\w*)\b", re.I
        ),
    },
)
POLICY_CHANNEL_KEYS = tuple(ch["key"] for ch in POLICY_CHANNELS)


def extract_policy_channels(text):
    """Return list of Zimbabwe policy channel keys matched in an article."""
    if not isinstance(text, str) or not text:
        return []
    return [ch["key"] for ch in POLICY_CHANNELS if ch["pattern"].search(text)]


def compute_categorical_series(period_channel_counts, period_totals):
    """Compute monthly counts, EPU shares, and Base-100 sub-indices for the 5 BBD policy channels."""
    periods = sorted(period_totals.keys())
    raw_shares = {key: {} for key in POLICY_CHANNEL_KEYS}
    for per in periods:
        tot = int(period_totals.get(per, 0) or 0)
        ch_map = period_channel_counts.get(per) or {}
        for key in POLICY_CHANNEL_KEYS:
            cnt = int(ch_map.get(key, 0) or 0)
            raw_shares[key][per] = (cnt / tot) if tot >= 10 else None

    means = {}
    for key in POLICY_CHANNEL_KEYS:
        vals = [v for v in raw_shares[key].values() if v is not None]
        avg = statistics.mean(vals) if vals else 0.0
        means[key] = avg if avg > 0 else None

    series = []
    for per in periods:
        tot = int(period_totals.get(per, 0) or 0)
        ch_map = period_channel_counts.get(per) or {}
        epu_tot = int(ch_map.get("_epu_total", 0) or 0)
        entry = {"period": per, "total_articles": tot, "epu_articles": epu_tot, "channels": {}}
        for key in POLICY_CHANNEL_KEYS:
            cnt = int(ch_map.get(key, 0) or 0)
            share = raw_shares[key][per]
            avg = means[key]
            idx_val = round((share / avg) * 100.0, 2) if (share is not None and avg) else None
            entry["channels"][key] = {
                "count": cnt,
                "share_pct": round((cnt / tot) * 100.0, 2) if tot > 0 else 0.0,
                "epu_share_pct": round((cnt / epu_tot) * 100.0, 1) if epu_tot > 0 else 0.0,
                "index": idx_val,
            }
        series.append(entry)
    return {
        "channels": [
            {"key": ch["key"], "label": ch["label"], "short": ch["short"], "color": ch["color"]}
            for ch in POLICY_CHANNELS
        ],
        "series": series,
    }


def flag_epu_alerts(rows, spike_threshold=120.0):
    for row in rows:
        value = row.get("epu_value")
        row["alert_flag"] = (
            "UNAVAILABLE" if value is None else
            "HIGH_UNCERTAINTY" if value >= spike_threshold else "NORMAL"
        )
    return rows


def classify_regime_and_sensitivity(rows, high_threshold=120.0):
    for row in rows:
        index = row.get("epu_value")
        moving_average = row.get("epu_3m_ma")
        if index is None:
            row["regime"] = "UNAVAILABLE"
        elif index >= high_threshold:
            row["regime"] = "ELEVATED_UNCERTAINTY"
        elif moving_average is not None and moving_average >= high_threshold:
            row["regime"] = "SUSTAINED_PRESSURE"
        else:
            row["regime"] = "BASELINE_OR_MODERATE"
    return rows


def compute_sample_series(rows):
    """Calibrate available per-outlet proportions across recorded sample months."""
    parsed = {}
    for row in rows:
        if not isinstance(row, list) or len(row) != 1 + 2 * len(SOURCES):
            raise ValueError("Invalid EPU sample row")
        month = row[0]
        if not isinstance(month, str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise ValueError("Invalid EPU sample month")
        if month in parsed:
            raise ValueError("Duplicate EPU sample month")
        values = []
        for i in range(1, len(row), 2):
            epu, total = row[i:i + 2]
            if (isinstance(epu, bool) or isinstance(total, bool)
                    or not isinstance(epu, int) or not isinstance(total, int)
                    or epu < 0 or total < epu):
                raise ValueError("Invalid EPU sample counts")
            values.append(epu / total if total else None)
        parsed[month] = (row, values)

    deviations = []
    for i in range(len(SOURCES)):
        values = [values[i] for _, values in parsed.values() if values[i] is not None]
        deviation = statistics.stdev(values) if len(values) >= 2 else 0
        deviations.append(deviation if deviation > 0 else None)

    means = {}
    for month, (_, values) in sorted(parsed.items()):
        standardized = [
            value / deviation for value, deviation in zip(values, deviations)
            if value is not None and deviation is not None
        ]
        means[month] = statistics.mean(standardized) if standardized else None
    baseline = [value for value in means.values() if value is not None]
    baseline_mean = statistics.mean(baseline) if baseline else 0
    series = []
    for month, mean in means.items():
        row = parsed[month][0]
        value = mean * 100 / baseline_mean if mean is not None and baseline_mean > 0 else None
        series.append({
            "period": month,
            "counts": {source: {"epu": row[1 + i * 2], "total": row[2 + i * 2]}
                       for i, source in enumerate(SOURCES)},
            "epu_value": round(value, 2) if value is not None and math.isfinite(value) else None,
            "raw_mean_standardized": round(mean, 4) if mean is not None else None,
        })
    by_month = {item["period"]: item["epu_value"] for item in series}
    for item in series:
        year, month = map(int, item["period"].split("-"))
        month_number = year * 12 + month - 1
        trailing = []
        for offset in range(3):
            y, m = divmod(month_number - offset, 12)
            trailing.append(by_month.get(f"{y:04d}-{m + 1:02d}"))
        item["epu_3m_ma"] = (
            round(statistics.mean(trailing), 2) if all(value is not None for value in trailing) else None
        )
        # Add sample_depth: count of outlets with non-zero article totals
        active_outlets = sum(1 for src_name in SOURCES if item["counts"].get(src_name, {}).get("total", 0) > 0)
        item["sample_depth"] = active_outlets
    return classify_regime_and_sensitivity(flag_epu_alerts(series))


def compute_bbd_series(
    rows,
    core_sources=CORE_BBD_SOURCES,
    base_start=BBD_BASE_START,
    base_end=BBD_BASE_END,
    min_base_months=12,
):
    """Compute Baker, Bloom & Davis (2016) standardized EPU index with fixed multi-year base = 100.

    Uses the balanced full-text core panel (`core_sources`) for index standardization and
    normalizes outlet standard deviations and overall mean strictly over `[base_start, base_end]`
    once at least `min_base_months` base months are populated. Falls back gracefully while the
    historical base is still being populated, reporting exact calibration metadata.
    """
    parsed = {}
    core_indices = [SOURCES.index(src) for src in core_sources if src in SOURCES]
    for row in rows:
        if not isinstance(row, list) or len(row) != 1 + 2 * len(SOURCES):
            raise ValueError("Invalid EPU sample row")
        month = row[0]
        if not isinstance(month, str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise ValueError("Invalid EPU sample month")
        if month in parsed:
            raise ValueError("Duplicate EPU sample month")
        counts_pairs = []
        for i in range(1, len(row), 2):
            epu_cnt, total_cnt = row[i:i + 2]
            if (isinstance(epu_cnt, bool) or isinstance(total_cnt, bool)
                    or not isinstance(epu_cnt, int) or not isinstance(total_cnt, int)
                    or epu_cnt < 0 or total_cnt < epu_cnt):
                raise ValueError("Invalid EPU sample counts")
            counts_pairs.append((epu_cnt, total_cnt))
        parsed[month] = (row, counts_pairs)

    # Ignore stray 1-article RSS fragments once real monthly samples (>=10 articles/outlet) exist
    substantial_core_months = sum(
        1 for _, pairs in parsed.values()
        if any(pairs[idx][1] >= 10 for idx in core_indices)
    )
    min_cell_total = 10 if substantial_core_months >= 2 else 1

    values_by_month = {}
    for month, (row, pairs) in parsed.items():
        values_by_month[month] = (
            row,
            [epu_cnt / total_cnt if total_cnt >= min_cell_total else None for epu_cnt, total_cnt in pairs],
        )

    core_months = [
        month for month, (_, vals) in sorted(values_by_month.items())
        if any(vals[idx] is not None for idx in core_indices)
    ]
    base_core_months = [m for m in core_months if base_start <= m <= base_end]

    # Determine whether we have enough core-panel months in the fixed base window
    use_core_panel = len(core_months) >= 2
    active_indices = core_indices if use_core_panel else list(range(len(SOURCES)))
    baseline_locked = use_core_panel and len(base_core_months) >= min_base_months
    calibration_months = base_core_months if baseline_locked else (core_months if use_core_panel else sorted(values_by_month.keys()))

    # Step 1: Per-outlet time-series standard deviation strictly over calibration window
    deviations = [None] * len(SOURCES)
    outlet_std_devs = {}
    for idx in active_indices:
        cal_vals = [values_by_month[m][1][idx] for m in calibration_months if values_by_month[m][1][idx] is not None]
        sd = statistics.stdev(cal_vals) if len(cal_vals) >= 2 else 0.0
        if sd > 0:
            deviations[idx] = sd
            outlet_std_devs[SOURCES[idx]] = round(sd, 6)
        else:
            outlet_std_devs[SOURCES[idx]] = None

    # Step 2: Cross-outlet average of standardized series Z_t for every month
    means = {}
    for month, (_, vals) in sorted(values_by_month.items()):
        standardized = [
            vals[idx] / deviations[idx]
            for idx in active_indices
            if vals[idx] is not None and deviations[idx] is not None
        ]
        means[month] = statistics.mean(standardized) if standardized else None

    # Step 3: Fixed base-period normalization to mean = 100
    base_z_values = [means[m] for m in calibration_months if means.get(m) is not None]
    baseline_mean = statistics.mean(base_z_values) if base_z_values else 0.0

    series = []
    for month, mean in means.items():
        row = parsed[month][0]
        value = mean * 100.0 / baseline_mean if mean is not None and baseline_mean > 0 else None
        series.append({
            "period": month,
            "counts": {
                source: {"epu": row[1 + i * 2], "total": row[2 + i * 2]}
                for i, source in enumerate(SOURCES)
            },
            "epu_value": round(value, 2) if value is not None and math.isfinite(value) else None,
            "raw_mean_standardized": round(mean, 4) if mean is not None else None,
            "in_base_period": bool(base_start <= month <= base_end),
        })

    by_month = {item["period"]: item["epu_value"] for item in series}
    for item in series:
        year, month_num = map(int, item["period"].split("-"))
        abs_month = year * 12 + month_num - 1
        trailing = []
        for offset in range(3):
            y, m = divmod(abs_month - offset, 12)
            trailing.append(by_month.get(f"{y:04d}-{m + 1:02d}"))
        item["epu_3m_ma"] = (
            round(statistics.mean(trailing), 2) if all(v is not None for v in trailing) else None
        )
        item["sample_depth"] = sum(
            1 for src in SOURCES if item["counts"].get(src, {}).get("total", 0) > 0
        )
        item["core_panel_depth"] = sum(
            1 for src in core_sources if item["counts"].get(src, {}).get("total", 0) > 0
        )

    classify_regime_and_sensitivity(flag_epu_alerts(series))

    # Calculate target base months count
    bs_y, bs_m = map(int, base_start.split("-"))
    be_y, be_m = map(int, base_end.split("-"))
    base_target = max(1, (be_y * 12 + be_m) - (bs_y * 12 + bs_m) + 1)

    calibration_meta = {
        "methodology": "Baker, Bloom & Davis (2016) Full-Text Tripartite Standardization",
        "panel_mode": "core_full_text_4_outlet" if use_core_panel else "transitional_all_outlets",
        "core_sources": list(core_sources),
        "supplemental_sources": [s for s in SOURCES if s not in core_sources],
        "base_start": base_start,
        "base_end": base_end,
        "baseline_locked": bool(baseline_locked),
        "baseline_status": "fixed_base" if baseline_locked else "building_base",
        "base_months_populated": len(base_core_months),
        "base_months_target": base_target,
        "min_base_months_to_lock": min_base_months,
        "outlet_std_devs": outlet_std_devs,
        "base_mean_z": round(baseline_mean, 6) if baseline_mean > 0 else None,
    }
    return series, calibration_meta
