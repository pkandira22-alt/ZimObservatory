"""EPU telemetry visualization: Generate charts from EPU cache data."""

import json
import logging
import os
import matplotlib.pyplot as plt
import pandas as pd

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
CHART_DPI = int(os.environ.get("CHART_DPI", "150"))

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def load_epu_df() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load EPU cache and return trend and outlet dataframes.
    
    Returns:
        (trend_df, outlet_df): DataFrames with EPU indices and outlet statistics.
            Returns (empty, empty) if cache is missing or invalid.
    """
    if not os.path.exists(CACHE_PATH):
        logger.warning(f"Cache file not found: {CACHE_PATH}")
        return pd.DataFrame(), pd.DataFrame()
    
    try:
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            cache = json.load(f)
    except (json.JSONDecodeError, IOError) as exc:
        logger.error(f"Failed to load cache: {exc}")
        return pd.DataFrame(), pd.DataFrame()
    
    rows = list(reversed(cache.get("zimbabwe_epu", {}).get("rows", [])))
    if not rows:
        logger.warning("No EPU rows in cache")
        return pd.DataFrame(), pd.DataFrame()

    trend_records = []
    outlet_records = []
    
    for r in rows:
        trend_records.append({
            "month": r["month"],
            "epu_index": r.get("epu_index"),
            "epu_3m_ma": r.get("epu_3m_ma"),
        })
        for outlet, stats in r.get("outlets", {}).items():
            outlet_records.append({
                "month": r["month"],
                "outlet": outlet,
                "epu": stats.get("epu", 0),
                "total": stats.get("total", 0),
            })

    return pd.DataFrame(trend_records), pd.DataFrame(outlet_records)


def build_charts(out_dir: str = "charts") -> bool:
    """Generate and save EPU visualization charts.
    
    Args:
        out_dir: Output directory for PNG charts (default: "charts")
        
    Returns:
        True if charts were generated successfully, False otherwise
    """
    os.makedirs(out_dir, exist_ok=True)
    
    try:
        trend_df, outlet_df = load_epu_df()
    except Exception as exc:
        logger.error(f"Failed to load EPU data: {exc}")
        return False
    
    if trend_df.empty:
        logger.warning("No EPU rows in cache to plot")
        return False

    try:
        # 1. EPU Index & 3-Month Moving Average Line Chart
        plt.figure(figsize=(10, 5))
        plt.plot(
            trend_df["month"],
            trend_df["epu_index"],
            marker="o",
            label="Sample EPU Index",
            linewidth=2,
        )
        plt.plot(
            trend_df["month"],
            trend_df["epu_3m_ma"],
            linestyle="--",
            marker="s",
            label="3-Month Moving Avg",
            linewidth=2,
        )
        plt.axhline(100, color="gray", linestyle=":", linewidth=1.2, label="Baseline (100)")
        plt.title("Zimbabwe EPU Telemetry (7 Outlets — Sample)", fontsize=14, fontweight="bold")
        plt.xlabel("Month (YYYY-MM)")
        plt.ylabel("Index Value")
        plt.xticks(rotation=45, ha="right")
        plt.legend(loc="best")
        plt.grid(True, alpha=0.3)
        plt.tight_layout()
        
        trend_path = os.path.join(out_dir, "epu_index_trend.png")
        plt.savefig(trend_path, dpi=CHART_DPI, bbox_inches="tight")
        plt.close()
        logger.info(f"Saved trend chart: {trend_path}")

        # 2. EPU Flagged Articles by Outlet (Stacked Bar by Month)
        if outlet_df.empty:
            logger.warning("No outlet data to plot")
            return True
        
        piv = outlet_df.pivot(index="month", columns="outlet", values="epu").fillna(0)
        ax = piv.plot(kind="bar", stacked=True, figsize=(11, 5.5))
        ax.set_title("EPU-Flagged Articles by Outlet Across Months", fontsize=14, fontweight="bold")
        ax.set_xlabel("Month (YYYY-MM)")
        ax.set_ylabel("EPU-Flagged Article Count")
        plt.xticks(rotation=45, ha="right")
        plt.legend(title="Outlet", bbox_to_anchor=(1.02, 1), loc="upper left", fontsize=9)
        plt.grid(True, axis="y", alpha=0.3)
        plt.tight_layout()
        
        outlet_path = os.path.join(out_dir, "epu_outlet_share.png")
        plt.savefig(outlet_path, dpi=CHART_DPI, bbox_inches="tight")
        plt.close()
        logger.info(f"Saved outlet chart: {outlet_path}")
        
        logger.info(f"Successfully saved all charts to {out_dir}/")
        return True
        
    except Exception as exc:
        logger.error(f"Failed to generate charts: {exc}")
        return False


if __name__ == "__main__":
    success = build_charts()
    if success:
        print("✓ Charts generated successfully")
    else:
        print("✗ Failed to generate charts")
        exit(1)
