#!/usr/bin/env python3
"""
Sync Status Verification Utility
Verifies sheet_sync_ok flag and data lineage metadata before deployment.
"""

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path


def verify_cache_file(cache_path: str = "telemetry_cache.json") -> dict:
    """
    Verify EPU cache file contains required sync and lineage metadata.
    Returns verification report.
    """
    report = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "cache_path": cache_path,
        "status": "PASS",
        "issues": [],
        "metadata": {},
    }

    if not os.path.exists(cache_path):
        report["status"] = "FAIL"
        report["issues"].append(f"Cache file not found: {cache_path}")
        return report

    try:
        with open(cache_path, "r", encoding="utf-8") as f:
            cache = json.load(f)
    except (json.JSONDecodeError, IOError) as e:
        report["status"] = "FAIL"
        report["issues"].append(f"Failed to read cache: {e}")
        return report

    epu = cache.get("zimbabwe_epu", {})
    if not epu:
        report["issues"].append("No zimbabwe_epu block in cache")
        report["status"] = "PARTIAL"
        return report

    # Check required fields
    required_fields = {
        "available": bool,
        "methodology_version": str,
        "updated_at": str,
        "last_article_added": str,
        "sheet_sync": dict,
        "experimental": bool,
        "calibration_status": str,
        "rows": list,
    }

    for field, expected_type in required_fields.items():
        if field not in epu:
            report["issues"].append(f"Missing field: {field}")
            report["status"] = "PARTIAL"
        elif not isinstance(epu[field], expected_type):
            report["issues"].append(
                f"Wrong type for {field}: expected {expected_type.__name__}, got {type(epu[field]).__name__}"
            )
            report["status"] = "PARTIAL"

    # Verify sheet_sync structure
    sheet_sync = epu.get("sheet_sync", {})
    if "ok" not in sheet_sync or "detail" not in sheet_sync:
        report["issues"].append("sheet_sync missing 'ok' or 'detail' field")
        report["status"] = "PARTIAL"
    else:
        report["metadata"]["sheet_sync_ok"] = sheet_sync.get("ok")
        report["metadata"]["sheet_sync_detail"] = sheet_sync.get("detail")

    # Verify experimental/calibration marking
    if epu.get("experimental") is not True:
        report["issues"].append("experimental flag not set to true")
        report["status"] = "PARTIAL"

    if epu.get("calibration_status") != "uncalibrated":
        report["issues"].append("calibration_status not marked as 'uncalibrated'")
        report["status"] = "PARTIAL"

    # Verify outlet structure for data classification
    rows = epu.get("rows", [])
    if rows:
        latest = rows[0]
        report["metadata"]["latest_month"] = latest.get("month")
        report["metadata"]["sample_depth"] = latest.get("sample_depth")

        # Check for lineage in outlets
        outlets = latest.get("outlets", {})
        if outlets:
            first_outlet = next(iter(outlets.values()), {})
            has_lineage = "lineage" in first_outlet or first_outlet.get("epu") is not None
            report["metadata"]["outlets_have_lineage"] = has_lineage

    # Calculate cache age
    try:
        updated_time = datetime.fromisoformat(epu.get("updated_at", "").replace("Z", "+00:00"))
        age_hours = (datetime.now(timezone.utc) - updated_time).total_seconds() / 3600
        report["metadata"]["cache_age_hours"] = round(age_hours, 2)
        report["metadata"]["is_stale"] = age_hours > 24
    except (ValueError, AttributeError):
        report["issues"].append("Could not parse updated_at timestamp")

    return report


def verify_telemetry_audit_module() -> dict:
    """
    Verify telemetry_audit.py has required lineage and status enums.
    """
    report = {
        "status": "PASS",
        "issues": [],
        "lineages_found": [],
        "statuses_found": [],
    }

    try:
        with open("telemetry_audit.py", "r", encoding="utf-8") as f:
            content = f.read()

        # Check for required lineage enums
        required_lineages = ["Measured Directly", "Proxy / Estimate", "Conceptual / Analytical Bucket"]
        for lineage in required_lineages:
            if f'"{lineage}"' in content:
                report["lineages_found"].append(lineage)
            else:
                report["issues"].append(f"Missing lineage: {lineage}")
                report["status"] = "PARTIAL"

        # Check for required status enums
        required_statuses = ["live", "cached", "stale", "offline", "no_reported_quantity"]
        for status in required_statuses:
            if f'"{status}"' in content:
                report["statuses_found"].append(status)
            else:
                report["issues"].append(f"Missing status: {status}")
                report["status"] = "PARTIAL"

        # Check for required functions
        required_funcs = ["build_audited_record", "explain_record", "audit_and_partition_records"]
        for func in required_funcs:
            if f"def {func}" in content:
                report[f"has_{func}"] = True
            else:
                report["issues"].append(f"Missing function: {func}")
                report["status"] = "PARTIAL"

    except FileNotFoundError:
        report["status"] = "FAIL"
        report["issues"].append("telemetry_audit.py not found")

    return report


def verify_epu_api_sync_verification() -> dict:
    """
    Verify epu_telemetry_api.py includes sync status verification.
    """
    report = {
        "status": "PASS",
        "issues": [],
        "features_found": [],
    }

    try:
        with open("epu_telemetry_api.py", "r", encoding="utf-8") as f:
            content = f.read()

        # Check for sync verification in API route
        if "sync_verified" in content:
            report["features_found"].append("sync_verified field")
        else:
            report["issues"].append("Missing sync_verified field in API")
            report["status"] = "PARTIAL"

        if "cache_age_hours" in content:
            report["features_found"].append("cache_age_hours calculation")
        else:
            report["issues"].append("Missing cache_age_hours calculation")
            report["status"] = "PARTIAL"

        if "is_stale" in content:
            report["features_found"].append("staleness check")
        else:
            report["issues"].append("Missing staleness check")
            report["status"] = "PARTIAL"

    except FileNotFoundError:
        report["status"] = "FAIL"
        report["issues"].append("epu_telemetry_api.py not found")

    return report


def verify_epu_dashboard_sync_display() -> dict:
    """
    Verify epu_telemetry_dashboard.html displays sync status badge with tooltip.
    """
    report = {
        "status": "PASS",
        "issues": [],
        "features_found": [],
    }

    try:
        with open("epu_telemetry_dashboard.html", "r", encoding="utf-8") as f:
            content = f.read()

        # Check for sync status display (can use sync_detail or syncDetail)
        if "syncDetail" in content or "sync_detail" in content:
            report["features_found"].append("sync detail variable")
        else:
            report["issues"].append("Missing sync detail handling")
            report["status"] = "PARTIAL"

        # Check for sync tooltip
        if 'title="Sync status' in content:
            report["features_found"].append("sync tooltip with title attribute")
        else:
            report["issues"].append("Missing sync status tooltip")
            report["status"] = "PARTIAL"

        # Check for sync class/styling or sync status display
        if "syncClass" in content or "status-synced" in content or "syncStatus" in content:
            report["features_found"].append("sync styling/status display")
        else:
            report["issues"].append("Missing sync styling")
            report["status"] = "PARTIAL"

        # Check for cache age calculation
        if "cache_age_hours" in content or "cacheAge" in content:
            report["features_found"].append("cache age calculation")
        else:
            report["issues"].append("Missing cache age calculation")
            report["status"] = "PARTIAL"

    except FileNotFoundError:
        report["status"] = "FAIL"
        report["issues"].append("epu_telemetry_dashboard.html not found")

    return report


def generate_verification_report() -> str:
    """Generate comprehensive verification report."""
    print("\n" + "=" * 80)
    print("KUVHURA Data Lineage & Reliability Verification Report")
    print("=" * 80 + "\n")

    all_pass = True
    reports = []

    # Verify cache file
    print("[1/4] Verifying Cache File...")
    cache_report = verify_cache_file()
    reports.append(("Cache File", cache_report))
    print(f"  Status: {cache_report['status']}")
    if cache_report["issues"]:
        all_pass = False
        for issue in cache_report["issues"]:
            print(f"    ⚠️  {issue}")
    else:
        print("    ✓ All required fields present and valid")

    print(f"  Metadata:")
    for key, value in cache_report.get("metadata", {}).items():
        print(f"    - {key}: {value}")

    # Verify telemetry audit module
    print("\n[2/4] Verifying Telemetry Audit Module...")
    audit_report = verify_telemetry_audit_module()
    reports.append(("Telemetry Audit", audit_report))
    print(f"  Status: {audit_report['status']}")
    if audit_report["issues"]:
        all_pass = False
        for issue in audit_report["issues"]:
            print(f"    ⚠️  {issue}")
    else:
        print("    ✓ All lineages, statuses, and functions present")

    # Verify EPU API sync verification
    print("\n[3/4] Verifying EPU API Sync Verification...")
    api_report = verify_epu_api_sync_verification()
    reports.append(("EPU API", api_report))
    print(f"  Status: {api_report['status']}")
    if api_report["issues"]:
        all_pass = False
        for issue in api_report["issues"]:
            print(f"    ⚠️  {issue}")
    else:
        print("    ✓ Sync verification implemented in API")

    # Verify EPU dashboard sync display
    print("\n[4/4] Verifying EPU Dashboard Sync Display...")
    dashboard_report = verify_epu_dashboard_sync_display()
    reports.append(("Dashboard", dashboard_report))
    print(f"  Status: {dashboard_report['status']}")
    if dashboard_report["issues"]:
        all_pass = False
        for issue in dashboard_report["issues"]:
            print(f"    ⚠️  {issue}")
    else:
        print("    ✓ Sync status display implemented in dashboard")

    # Summary
    print("\n" + "=" * 80)
    if all_pass:
        print("✅ VERIFICATION PASSED — All sync and lineage checks successful")
    else:
        print("⚠️  VERIFICATION PARTIAL — Some checks failed; see above for details")

    print("=" * 80 + "\n")

    return "PASS" if all_pass else "PARTIAL"


if __name__ == "__main__":
    result = generate_verification_report()
    sys.exit(0 if result == "PASS" else 1)
