#!/usr/bin/env python3
"""Generate publication-ready charts from the KUVHURA telemetry cache."""

import json
import os
from typing import Any, Dict, List, Optional

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
OUTPUT_DIR = os.environ.get("CHARTS_OUTPUT_DIR", "data/charts")

COLOR_TEXT = "#1F2937"
COLOR_MUTED = "#6B7280"
COLOR_PRIMARY = "#1E40AF"
COLOR_ACCENT = "#D97706"
COLOR_SUCCESS = "#059669"
COLOR_WARNING = "#F59E0B"
COLOR_DANGER = "#DC2626"
COLOR_GRID = "#E5E7EB"
OUTLET_COLORS = plt.get_cmap("tab10").colors


def setup_style() -> None:
    """Set consistent typographic and aesthetic defaults."""
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.size": 10,
        "axes.edgecolor": "#D1D5DB",
        "axes.linewidth": 0.8,
        "axes.facecolor": "#FFFFFF",
        "figure.facecolor": "#FAFAFA",
        "grid.color": COLOR_GRID,
        "grid.linestyle": "--",
        "grid.linewidth": 0.6,
        "grid.alpha": 0.8,
    })


def load_telemetry_cache(path: str = CACHE_PATH) -> Dict[str, Any]:
    """Load a telemetry cache, surfacing missing or malformed input."""
    with open(path, "r", encoding="utf-8") as cache_file:
        return json.load(cache_file)


def _numeric_column(frame: pd.DataFrame, name: str) -> pd.Series:
    if name not in frame.columns:
        return pd.Series(np.nan, index=frame.index, dtype=float)
    return pd.to_numeric(frame[name], errors="coerce")


def _save_figure(fig: plt.Figure, output_path: str) -> None:
    try:
        fig.savefig(output_path, dpi=300, bbox_inches="tight")
    finally:
        plt.close(fig)
    print(f"[+] Saved chart: {output_path}")


def plot_epu_trend(cache: Dict[str, Any], output_path: str) -> bool:
    """Plot monthly EPU, its moving average, and outlet-level article counts."""
    epu_data = cache.get("zimbabwe_epu", {}).get("rows", [])
    if not epu_data:
        print("[!] No EPU series data found in cache; skipping EPU plot.")
        return False

    df = pd.DataFrame(epu_data)
    if "month" not in df.columns or "epu_index" not in df.columns:
        print("[!] EPU series is missing month or epu_index; skipping EPU plot.")
        return False

    df["epu_index"] = _numeric_column(df, "epu_index")
    df = df[np.isfinite(df["epu_index"])].sort_values("month")
    if df.empty:
        print("[!] No valid numeric EPU index values; skipping EPU plot.")
        return False

    df["epu_3m_ma"] = _numeric_column(df, "epu_3m_ma")
    months = df["month"].astype(str).tolist()
    x = np.arange(len(df))
    fig, ax = plt.subplots(figsize=(12, 6), dpi=300)

    max_index = float(df["epu_index"].max())
    ax.axhspan(0, 40, color="#ECFDF5", alpha=0.6, label="Contained (<40)")
    ax.axhspan(40, 70, color="#FEF3C7", alpha=0.6, label="Elevated Friction (40–70)")
    ax.axhspan(70, max(140, max_index + 15), color="#FEE2E2", alpha=0.6,
               label="Acute Stress (>70)")

    outlet_names = sorted({
        outlet
        for outlets in df.get("outlets", pd.Series(dtype=object))
        if isinstance(outlets, dict)
        for outlet in outlets
    })
    ax2: Optional[plt.Axes] = None
    if outlet_names:
        ax2 = ax.twinx()
        ax2.set_zorder(ax.get_zorder() - 1)
        ax.patch.set_visible(False)
        bar_width = 0.8 / len(outlet_names)
        for outlet_index, outlet in enumerate(outlet_names):
            counts = []
            for outlets in df.get("outlets", pd.Series(index=df.index, dtype=object)):
                entry = outlets.get(outlet) if isinstance(outlets, dict) else None
                count = entry.get("epu") if isinstance(entry, dict) else None
                try:
                    value = float(count)
                except (TypeError, ValueError):
                    value = np.nan
                counts.append(value if np.isfinite(value) else np.nan)

            offsets = x + (outlet_index - (len(outlet_names) - 1) / 2) * bar_width
            ax2.bar(
                offsets,
                counts,
                width=bar_width,
                color=OUTLET_COLORS[outlet_index % len(OUTLET_COLORS)],
                alpha=0.45,
                label=outlet,
                zorder=0,
            )
        ax2.set_ylabel("EPU-Flagged Articles", fontsize=9, color=COLOR_MUTED)
        ax2.grid(False)

    ax.plot(x, df["epu_index"], marker="o", markersize=4, color=COLOR_PRIMARY,
            linewidth=1.6, label="BBD EPU Index")
    if df["epu_3m_ma"].notna().any():
        ax.plot(x, df["epu_3m_ma"], color=COLOR_ACCENT, linewidth=2.3,
                label="3-Month Moving Average")

    latest = df.iloc[-1]
    latest_ma = latest["epu_3m_ma"]
    ma_label = f"{latest_ma:.1f}" if pd.notna(latest_ma) else "not available"
    ax.annotate(
        f"Latest: {latest['epu_index']:.1f}\n(3M MA: {ma_label})",
        xy=(len(df) - 1, latest["epu_index"]),
        xytext=(-45, 18),
        textcoords="offset points",
        fontsize=8,
        fontweight="bold",
        color=COLOR_TEXT,
        bbox=dict(boxstyle="round,pad=0.3", fc="#FFFFFF", ec=COLOR_PRIMARY, lw=1.0),
        arrowprops=dict(arrowstyle="->", color=COLOR_PRIMARY),
    )
    ax.set_xticks(x)
    ax.set_xticklabels(months, rotation=40, ha="right", fontsize=8)
    ax.set_ylabel("EPU Index (Baseline Mean = 100)", fontsize=9, fontweight="bold")
    ax.set_title("Zimbabwe Economic Policy Uncertainty & Regime Bands",
                 fontsize=13, fontweight="bold", pad=12, loc="left", color=COLOR_TEXT)
    fig.suptitle(
        "Lineage: [Proxy / Estimate] | Outlet article counts shown on the secondary axis",
        fontsize=8.5, color=COLOR_MUTED, y=0.97, x=0.1, ha="left",
    )
    ax.grid(True, axis="y")
    handles, labels = ax.get_legend_handles_labels()
    if ax2 is not None:
        extra_handles, extra_labels = ax2.get_legend_handles_labels()
        handles.extend(extra_handles)
        labels.extend(extra_labels)
    ax.legend(handles, labels, loc="upper left", ncol=2, framealpha=0.9, fontsize=7)
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    _save_figure(fig, output_path)
    return True


def plot_provincial_devolution(cache: Dict[str, Any], output_path: str) -> bool:
    """Compare reported allocations and disbursements without imputing nulls."""
    records = cache.get("regional_provincial_telemetry", [])
    if not records:
        print("[!] No provincial records found in cache; skipping devolution plot.")
        return False

    df = pd.DataFrame(records)
    if "province" not in df.columns:
        print("[!] Provincial records are missing province names; skipping plot.")
        return False
    df = df.sort_values("province")
    budgets = _numeric_column(df, "allocated_budget_usd") / 1e6
    actuals = _numeric_column(df, "disbursed_actual_usd") / 1e6
    ratios = _numeric_column(df, "execution_ratio")
    statuses = df.get("status", pd.Series("", index=df.index)).fillna("")

    fig, ax = plt.subplots(figsize=(12, max(5, 0.48 * len(df) + 1.5)), dpi=300)
    y_pos = np.arange(len(df))
    bar_height = 0.36
    plotted_values = []
    budget_label_used = False
    actual_label_used = False

    for idx, (_, row) in enumerate(df.iterrows()):
        budget = budgets.loc[row.name]
        actual = actuals.loc[row.name]
        status = statuses.loc[row.name]

        if np.isfinite(budget):
            ax.barh(y_pos[idx] - bar_height / 2, budget, height=bar_height,
                    color="#93C5FD",
                    label="Gazetted Allocation (USD M)" if not budget_label_used else "")
            budget_label_used = True
            plotted_values.append(float(budget))
        else:
            ax.text(0.02, y_pos[idx] - bar_height / 2,
                    "No Gazetted Allocation Reported / Null",
                    va="center", ha="left", color=COLOR_MUTED, fontsize=7.5, fontstyle="italic")

        if not np.isfinite(actual) or status == "no_reported_quantity":
            ax.text(0.02, y_pos[idx] + bar_height / 2,
                    "Awaiting Official Release / Null",
                    va="center", ha="left", color=COLOR_DANGER, fontsize=7.5, fontstyle="italic")
        else:
            ax.barh(y_pos[idx] + bar_height / 2, actual, height=bar_height,
                    color=COLOR_PRIMARY,
                    label="Actual Disbursed (USD M)" if not actual_label_used else "")
            actual_label_used = True
            plotted_values.append(float(actual))
            ratio = ratios.loc[row.name]
            if np.isfinite(ratio):
                ax.text(actual + 0.12, y_pos[idx] + bar_height / 2,
                        f"{ratio * 100:.1f}% executed", va="center", fontsize=7.5,
                        color=COLOR_TEXT)

    max_value = max(plotted_values, default=0.0)
    ax.set_xlim(left=0, right=max(1.0, max_value * 1.5 + 0.5))
    ax.set_yticks(y_pos)
    ax.set_yticklabels(df["province"], fontsize=8.5)
    ax.invert_yaxis()
    ax.set_xlabel("Millions of USD", fontsize=9, fontweight="bold")
    ax.set_title("Subnational Fiscal Devolution: Gazetted vs. Actual Disbursement",
                 fontsize=12, fontweight="bold", pad=12, loc="left", color=COLOR_TEXT)
    fig.suptitle(
        "Lineage: [Measured Directly] | Missing quantities remain null; no imputation",
        fontsize=8.5, color=COLOR_MUTED, y=0.98, x=0.1, ha="left",
    )
    ax.grid(True, axis="x")
    if ax.get_legend_handles_labels()[0]:
        ax.legend(loc="lower right", frameon=True, fontsize=8)
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    _save_figure(fig, output_path)
    return True


def plot_anomaly_hotspots(cache: Dict[str, Any], output_path: str) -> bool:
    """Plot standardized deviations and mark the configured anomaly thresholds."""
    hotspots = cache.get("spatiotemporal_hotspots", [])
    if not hotspots:
        print("[!] No statistical anomaly hotspots detected; skipping anomaly plot.")
        return False

    df = pd.DataFrame(hotspots)
    if "z_score" not in df.columns:
        print("[!] Anomaly records are missing z_score; skipping plot.")
        return False
    df["z_score"] = _numeric_column(df, "z_score")
    df = df[np.isfinite(df["z_score"])].sort_values("z_score", key=lambda values: values.abs())
    if df.empty:
        print("[!] No valid numeric anomaly scores; skipping plot.")
        return False

    fig, ax = plt.subplots(figsize=(10, max(4.5, 0.42 * len(df) + 1.5)), dpi=300)
    y_pos = np.arange(len(df))
    colors = [COLOR_DANGER if abs(score) >= 2.0 else COLOR_WARNING
              for score in df["z_score"]]
    ax.barh(y_pos, df["z_score"], height=0.55, color=colors, alpha=0.9)
    ax.axvline(1.75, color=COLOR_MUTED, linestyle="--", linewidth=1,
               label="High Anomaly Threshold (|Z| ≥ 1.75)")
    ax.axvline(-1.75, color=COLOR_MUTED, linestyle="--", linewidth=1)
    ax.axvline(2.0, color=COLOR_DANGER, linestyle=":", linewidth=1.2,
               label="Extreme Anomaly Threshold (|Z| ≥ 2.0)")
    ax.axvline(-2.0, color=COLOR_DANGER, linestyle=":", linewidth=1.2)
    ax.axvline(0, color="#111827", linewidth=0.8)

    labels = [
        f"{row.get('label') or row.get('record_id', 'Unlabelled')} "
        f"({row.get('locality') or 'Unknown locality'})"
        for row in df.to_dict("records")
    ]
    ax.set_yticks(y_pos)
    ax.set_yticklabels(labels, fontsize=8)
    ax.set_xlabel("Standardized Z-Score (Deviation from Mean Variance)",
                  fontsize=9, fontweight="bold")
    ax.set_title("Active Telemetry Anomaly Hotspots & Volatility Outliers",
                 fontsize=12, fontweight="bold", pad=12, loc="left", color=COLOR_TEXT)
    fig.suptitle(
        "Lineage: [Conceptual / Analytical Bucket] | Threshold markers at |Z| ≥ 1.75 and 2.0",
        fontsize=8.5, color=COLOR_MUTED, y=0.97, x=0.1, ha="left",
    )
    ax.grid(True, axis="x")
    ax.legend(loc="lower right", frameon=True, fontsize=8)
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    _save_figure(fig, output_path)
    return True


def plot_pipeline_health(cache: Dict[str, Any], output_path: str) -> bool:
    """Plot feed latency and summarize HTTP availability and cycle duration."""
    health = cache.get("pipeline_health_telemetry", {})
    feeds = health.get("feed_details", {}) if isinstance(health, dict) else {}
    if not isinstance(feeds, dict) or not feeds:
        print("[!] No feed latency telemetry found in cache; skipping health plot.")
        return False

    df = pd.DataFrame(list(feeds.values()))
    if "latency_ms" not in df.columns:
        print("[!] Feed records are missing latency_ms; skipping health plot.")
        return False
    df["latency_ms"] = _numeric_column(df, "latency_ms")
    df = df[np.isfinite(df["latency_ms"])].sort_values("latency_ms")
    if df.empty:
        print("[!] No valid numeric feed latencies; skipping health plot.")
        return False

    fig, ax = plt.subplots(figsize=(10, max(4, 0.42 * len(df) + 1.5)), dpi=300)
    y_pos = np.arange(len(df))
    statuses = df.get("health_status", pd.Series("", index=df.index))
    bar_colors = [COLOR_SUCCESS if status == "healthy" else COLOR_DANGER
                  for status in statuses]
    ax.barh(y_pos, df["latency_ms"], height=0.5, color=bar_colors, alpha=0.85)

    for idx, (_, row) in enumerate(df.iterrows()):
        status_code = row.get("status_code")
        status_label = str(status_code) if pd.notna(status_code) else "ERR"
        ax.text(row["latency_ms"] + 15, idx,
                f"{row['latency_ms']:.0f} ms ({status_label})",
                va="center", fontsize=8, color=COLOR_TEXT)

    feed_ids = df.get("feed_id", pd.Series(df.index, index=df.index)).fillna("Unknown feed")
    ax.set_yticks(y_pos)
    ax.set_yticklabels(feed_ids, fontsize=8.5)
    ax.set_xlabel("HTTP Request Latency (ms)", fontsize=9, fontweight="bold")
    ax.set_title("KUVHURA Telemetry Ingestion: Feed Latency & Status",
                 fontsize=12, fontweight="bold", pad=12, loc="left", color=COLOR_TEXT)
    availability = health.get("availability_percentage")
    duration = health.get("execution_duration_seconds")
    details = []
    if availability is not None:
        details.append(f"Availability: {availability}%")
    if duration is not None:
        details.append(f"Cycle duration: {duration}s")
    details.append(f"Overall status: {health.get('overall_status', 'unknown')}")
    fig.suptitle(
        "Lineage: [Measured Directly] | " + " | ".join(details),
        fontsize=8.5, color=COLOR_MUTED, y=0.97, x=0.1, ha="left",
    )
    ax.grid(True, axis="x")
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    _save_figure(fig, output_path)
    return True


def render_all_visualizations(
    cache: Optional[Dict[str, Any]] = None,
    cache_path: str = CACHE_PATH,
    output_dir: str = OUTPUT_DIR,
) -> List[str]:
    """Render available chart layers and return the paths written."""
    setup_style()
    if cache is None:
        cache = load_telemetry_cache(cache_path)
    os.makedirs(output_dir, exist_ok=True)

    plots = (
        (plot_epu_trend, "epu_uncertainty_trend.png"),
        (plot_provincial_devolution, "provincial_devolution_equity.png"),
        (plot_anomaly_hotspots, "anomaly_hotspots_zscore.png"),
        (plot_pipeline_health, "collector_pipeline_health.png"),
    )
    generated = []
    for plot, filename in plots:
        output_path = os.path.join(output_dir, filename)
        if plot(cache, output_path):
            generated.append(output_path)
        elif os.path.exists(output_path):
            os.remove(output_path)

    print(f"\n[+] Rendered {len(generated)} chart(s) to: {output_dir}/")
    return generated


if __name__ == "__main__":
    render_all_visualizations()
