"""
Component 9: Spatio-Temporal Diagnostics Module

Builds anomaly detection and missing data flags for policy/admin telemetry.
Computes z-scores by indicator, flags anomalies (|z| >= 1.5), and creates
space-time keys for geographic/temporal tracking.

Flask endpoint: /api/component-9/diagnostics
"""

import os
import json
import math
import requests
from datetime import datetime, timezone
from dataclasses import asdict


def build_spatiotemporal_diagnostics(records):
    """
    Analyze telemetry records for anomalies and missing data patterns.
    
    Args:
        records: List of TelemetryRecord dicts from collect_all_ministries_policy_admin_telemetry()
    
    Returns:
        List of records with added fields:
        - z_score: Standardized score within indicator (None if non-numeric/missing)
        - anomaly_flag: True if |z_score| >= 1.5
        - missing_data_flag: True if status indicates no data or unavailable
        - space_time_key: "ministry|locality|period|timestamp" for spatial tracking
    """
    # Calculate statistics by indicator
    by_indicator = {}
    for r in records:
        val = r.get("value")
        if isinstance(val, (int, float)) and not math.isnan(val):
            by_indicator.setdefault(r["indicator"], []).append(float(val))

    # Compute mean and std for each indicator
    stats = {}
    for k, vals in by_indicator.items():
        mean = sum(vals) / len(vals)
        # Avoid division by zero in z-score calculation
        std = math.sqrt(sum((x - mean) ** 2 for x in vals) / len(vals))
        stats[k] = (mean, std or 1.0)

    # Augment records with diagnostics
    out = []
    for r in records:
        val = r.get("value")
        indicator = r.get("indicator")

        # Compute z-score
        if isinstance(val, (int, float)) and not math.isnan(val) and indicator in stats:
            mean, std = stats[indicator]
            z = round((float(val) - mean) / std, 2)
        else:
            z = None

        # Flag anomaly: |z| >= 1.5 (approximately 1-in-7 chance in normal distribution)
        anomaly_flag = bool(z is not None and abs(z) >= 1.5)

        # Flag missing data
        missing_data_flag = r.get("status") in ("no_reported_quantity", "source_unavailable")

        # Create space-time key for geographic/temporal analysis
        space_time_key = f"{r.get('ministry')}|{r.get('locality')}|{r.get('period')}|{r.get('fetched_at')}"

        # Add diagnostic fields
        augmented = {
            **r,
            "z_score": z,
            "anomaly_flag": anomaly_flag,
            "missing_data_flag": missing_data_flag,
            "space_time_key": space_time_key,
        }
        out.append(augmented)

    return out


def group_diagnostics_by_ministry(diagnostics):
    """
    Group diagnostic records by ministry for heatmap visualization.
    
    Args:
        diagnostics: Output from build_spatiotemporal_diagnostics()
    
    Returns:
        Dict: {ministry: {"anomalies": N, "missing": N, "records": [...]}}
    """
    grouped = {}
    for record in diagnostics:
        ministry = record.get("ministry", "Unknown")
        if ministry not in grouped:
            grouped[ministry] = {
                "anomalies": 0,
                "missing": 0,
                "z_scores": [],
                "records": [],
            }

        if record["anomaly_flag"]:
            grouped[ministry]["anomalies"] += 1
        if record["missing_data_flag"]:
            grouped[ministry]["missing"] += 1
        if record["z_score"] is not None:
            grouped[ministry]["z_scores"].append(record["z_score"])

        grouped[ministry]["records"].append(record)

    # Compute average z-score per ministry
    for ministry_data in grouped.values():
        if ministry_data["z_scores"]:
            ministry_data["avg_z_score"] = round(
                sum(ministry_data["z_scores"]) / len(ministry_data["z_scores"]), 2
            )
        else:
            ministry_data["avg_z_score"] = 0.0

    return grouped


def summarize_diagnostics(diagnostics):
    """
    Generate summary statistics for diagnostics report.
    
    Args:
        diagnostics: Output from build_spatiotemporal_diagnostics()
    
    Returns:
        Dict with summary metrics
    """
    total_records = len(diagnostics)
    anomaly_records = sum(1 for r in diagnostics if r["anomaly_flag"])
    missing_records = sum(1 for r in diagnostics if r["missing_data_flag"])
    numeric_records = sum(1 for r in diagnostics if r["z_score"] is not None)

    # Anomalies by ministry
    anomalies_by_ministry = {}
    for r in diagnostics:
        if r["anomaly_flag"]:
            ministry = r.get("ministry", "Unknown")
            anomalies_by_ministry[ministry] = anomalies_by_ministry.get(ministry, 0) + 1

    # Missing data by status
    missing_by_status = {}
    for r in diagnostics:
        if r["missing_data_flag"]:
            status = r.get("status", "unknown")
            missing_by_status[status] = missing_by_status.get(status, 0) + 1

    return {
        "total_records": total_records,
        "anomaly_count": anomaly_records,
        "anomaly_pct": round(100 * anomaly_records / total_records, 2) if total_records > 0 else 0,
        "missing_count": missing_records,
        "missing_pct": round(100 * missing_records / total_records, 2) if total_records > 0 else 0,
        "numeric_records": numeric_records,
        "anomalies_by_ministry": anomalies_by_ministry,
        "missing_by_status": missing_by_status,
        "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


def run_diagnostics(records):
    """
    Run complete diagnostics pipeline on telemetry records.
    
    Args:
        records: List of TelemetryRecord dicts
    
    Returns:
        Dict with diagnostics results, groupings, and summary
    """
    diagnostics = build_spatiotemporal_diagnostics(records)
    grouped = group_diagnostics_by_ministry(diagnostics)
    summary = summarize_diagnostics(diagnostics)

    return {
        "diagnostics": diagnostics,
        "grouped": grouped,
        "summary": summary,
    }


if __name__ == "__main__":
    # Test with sample records
    import sys
    from component_9_public_policy_admin import collect_all_ministries_policy_admin_telemetry

    print("Running spatio-temporal diagnostics...")
    payload = collect_all_ministries_policy_admin_telemetry()
    records = payload.get("records", [])

    result = run_diagnostics(records)

    print(json.dumps(
        {
            "summary": result["summary"],
            "sample_diagnostics": result["diagnostics"][:3] if result["diagnostics"] else [],
            "ministry_grouping_keys": list(result["grouped"].keys()),
        },
        indent=2,
    ))

    sys.exit(0)
