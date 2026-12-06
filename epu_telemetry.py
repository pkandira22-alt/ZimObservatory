"""Experimental EPU-style metrics for an incomplete outlet RSS sample."""

import math
import re
import statistics

SOURCES = (
    "The Herald", "The Chronicle", "NewsDay", "Daily News",
    "Business Weekly", "The Financial Gazette", "Zimbabwe Independent",
)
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
