"""Experimental EPU-style metrics for the filtered Google News RSS sample."""

import math
import re
import statistics
from collections import defaultdict
from datetime import datetime
from email.utils import parsedate_to_datetime


METHODOLOGY_VERSION = "bbd_zw_v1_rss_sample"
SOURCES = ("The Herald", "NewsDay", "Business Weekly")
ALIASES = {
    "herald": "The Herald",
    "the herald": "The Herald",
    "herald.co.zw": "The Herald",
    "newsday": "NewsDay",
    "news day": "NewsDay",
    "business weekly": "Business Weekly",
}

ECONOMY = re.compile(
    r"\b(?:economy|economic|inflation|currency|zig|exchange rate|gdp|interest rate|"
    r"liquidity|market|deficit|devaluation|price control\w*|reserve money)\b", re.I
)
POLICY = re.compile(
    r"\b(?:rbz|reserve bank|ministry of finance|treasury|parliament|government|"
    r"regulation\w*|statutory instrument\w*|s\.?i\.?\s*\d+|tax\w*|tariff\w*|"
    r"budget|policy|gazette\w*|decree\w*)\b", re.I
)
UNCERTAINTY = re.compile(
    r"\b(?:uncertain\w*|volatil\w*|risk\w*|unclear|unpredictabl\w*|speculation|"
    r"shock\w*|panic|instability|turmoil|crisis|hesitation|dispute\w*)\b", re.I
)


def is_epu_article(text):
    return bool(isinstance(text, str) and ECONOMY.search(text)
                and POLICY.search(text) and UNCERTAINTY.search(text))


def sample_count_rows(entries):
    """Return monthly counts from dated, canonical-source RSS entries only."""
    counts = defaultdict(lambda: {source: [0, 0] for source in SOURCES})
    for entry in entries:
        source = ALIASES.get(str(entry.get("source") or "").strip().lower())
        text = entry.get("text")
        date = entry.get("published")
        if not source or not isinstance(text, str) or not text.strip() or not date:
            continue
        try:
            published = parsedate_to_datetime(date)
        except (TypeError, ValueError, OverflowError):
            try:
                published = datetime.fromisoformat(date.replace("Z", "+00:00"))
            except (TypeError, ValueError):
                continue
        if published is None:
            continue
        count = counts[published.strftime("%Y-%m")][source]
        count[0] += int(is_epu_article(text))
        count[1] += 1
    return [
        [month] + [count for source in SOURCES for count in counts[month][source]]
        for month in sorted(counts)
    ]


def compute_sample_series(rows):
    """Calibrate available per-outlet proportions across recorded sample months."""
    parsed = {}
    for row in rows:
        if not isinstance(row, list) or len(row) != 7:
            raise ValueError("Invalid EPU sample row")
        month = row[0]
        if not isinstance(month, str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise ValueError("Invalid EPU sample month")
        if month in parsed:
            raise ValueError("Duplicate EPU sample month")
        values = []
        for i in range(1, 7, 2):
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
    return series
