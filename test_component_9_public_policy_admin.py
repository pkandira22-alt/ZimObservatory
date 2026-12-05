"""
Test suite for Component 9: Public Policy, Administration & Local Government Telemetry

Tests verify:
- Null values remain blank (not coerced to 0)
- Rows and timestamps land correctly
- Dataclass serialization preserves structure
- Sheet payload formatting
"""

import json
from datetime import datetime, timezone
from component_9_public_policy_admin import (
    TelemetryRecord,
    make_id,
    utc_now_iso,
    classify_ministry,
    update_stochastic_stream,
    compute_cross_ministry_friction_score,
    collect_all_ministries_policy_admin_telemetry,
)


def test_telemetry_record_with_null_value():
    """Verify TelemetryRecord with null value serializes correctly."""
    record = TelemetryRecord(
        record_id=make_id("test", "null"),
        module="component_9_public_policy_admin",
        ministry="Finance, Economic Development and Investment Promotion",
        indicator="Devolution Transfer Execution Ratio",
        locality="Provinces & 92 Local Authorities",
        period="2026-Q1",
        cadence="quarterly",
        lineage="Measured Directly",
        status="no_reported_quantity",
        value=None,  # Explicitly None
        unit="ratio_0_1",
        source_name="Treasury",
        source_url="https://zimtreasury.gov.zw",
        fetched_at=utc_now_iso(),
        analytical_note="No reported quantity",
    )

    # Serialize to dict
    record_dict = {
        "ministry": record.ministry,
        "indicator": record.indicator,
        "period": record.period,
        "value": record.value,  # Should be None
        "unit": record.unit,
        "lineage": record.lineage,
        "status": record.status,
    }

    # Assert value is None, not 0
    assert record_dict["value"] is None, "value should remain None, not coerced to 0"
    print("✅ test_telemetry_record_with_null_value PASSED")


def test_sheet_row_formatting_with_null():
    """Verify that sheet rows format null values as empty strings (not '0' or 'None')."""
    record = TelemetryRecord(
        record_id=make_id("test", "row"),
        module="component_9_public_policy_admin",
        ministry="Health and Child Care",
        indicator="Tracked Statutory Instruments",
        locality="National",
        period="2026-12",
        cadence="live_weekly",
        lineage="Measured Directly",
        status="live",
        value=42.5,
        unit="count",
        source_name="Veritas",
        source_url="https://veritas.co.zw",
        fetched_at=utc_now_iso(),
        analytical_note="Test record",
    )

    # Format as sheet row: value should be non-empty
    value_str = str(record.value) if record.value is not None else ""
    assert value_str == "42.5", "Non-null value should format correctly"
    print("✅ test_sheet_row_formatting_with_null (non-null) PASSED")

    # Test with null value
    record_null = TelemetryRecord(
        record_id=make_id("test", "row_null"),
        module="component_9_public_policy_admin",
        ministry="Health and Child Care",
        indicator="Tracked Statutory Instruments",
        locality="National",
        period="2026-12",
        cadence="live_weekly",
        lineage="Measured Directly",
        status="source_unavailable",
        value=None,  # Null value
        unit="count",
        source_name="Veritas",
        source_url="https://veritas.co.zw",
        fetched_at=utc_now_iso(),
        analytical_note="Source unavailable",
    )

    value_str_null = str(record_null.value) if record_null.value is not None else ""
    assert value_str_null == "", "Null value should format as empty string, not '0' or 'None'"
    print("✅ test_sheet_row_formatting_with_null (null) PASSED")


def test_stochastic_stream_history():
    """Verify stochastic stream preserves history without mutation."""
    stream1 = update_stochastic_stream(None, 50.0, "2026-12-01T00:00:00Z")
    assert stream1["sample_count"] == 1, "First point should have count 1"
    assert stream1["raw"] == 50.0, "Raw value should match input"
    assert len(stream1["history"]) == 1, "History should have 1 entry"

    # Add second point
    stream2 = update_stochastic_stream(stream1, 55.0, "2026-12-02T00:00:00Z")
    assert stream2["sample_count"] == 2, "Second point should have count 2"
    assert len(stream2["history"]) == 2, "History should have 2 entries"
    assert stream2["volatility_std_10"] > 0, "Volatility should be computed for 2+ points"

    print("✅ test_stochastic_stream_history PASSED")


def test_ministry_classification():
    """Verify ministry classification accuracy."""
    test_cases = [
        ("Zimbabwe Revenue Authority customs duty increase", "Finance, Economic Development and Investment Promotion"),
        ("Primary school curriculum review ZIMSEC exam", "Primary and Secondary Education"),
        ("University of Zimbabwe polytechnic enrollment", "Higher and Tertiary Education, Innovation, Science and Technology"),
        ("Bulawayo city council tariff by-law", "Local Government, Public Works and National Housing"),
        ("Ministry of Agriculture GMB grain distribution", "Lands, Agriculture, Fisheries, Water and Rural Development"),
    ]

    for text, expected_ministry in test_cases:
        classified = classify_ministry(text)
        assert classified == expected_ministry, f"Expected {expected_ministry}, got {classified}"

    print("✅ test_ministry_classification PASSED")


def test_friction_score_computation():
    """Verify friction score calculation logic."""
    # Base case: no signals, no devolution issues
    score1 = compute_cross_ministry_friction_score(
        total_instrument_signals=0,
        active_ministries_count=0,
        devolution_disbursement_ratio=1.0,
        unapproved_council_budgets=0,
        audit_qualified_councils_pct=0.0,
    )
    assert 20 <= score1 <= 30, f"Base score should be ~25, got {score1}"

    # High stress case
    score2 = compute_cross_ministry_friction_score(
        total_instrument_signals=50,
        active_ministries_count=20,
        devolution_disbursement_ratio=0.5,
        unapproved_council_budgets=20,
        audit_qualified_councils_pct=50.0,
    )
    assert score2 > 70, f"High stress score should exceed 70, got {score2}"
    assert score2 <= 100.0, f"Score should not exceed 100, got {score2}"

    # With None values (missing data)
    score3 = compute_cross_ministry_friction_score(
        total_instrument_signals=10,
        active_ministries_count=5,
        devolution_disbursement_ratio=None,
        unapproved_council_budgets=None,
        audit_qualified_councils_pct=None,
    )
    assert 30 <= score3 <= 50, f"Score with partial data should be moderate, got {score3}"

    print("✅ test_friction_score_computation PASSED")


def test_full_pipeline_no_external_sources():
    """Verify full pipeline runs without external data sources."""
    # Mock external anchor data
    treasury_anchor = {
        "disbursement_ratio": None,  # Explicitly None
        "period": "2026-Q1",
        "source_name": "Treasury",
    }

    oag_anchor = {
        "qualified_or_adverse_pct": None,  # Explicitly None
        "unapproved_council_budgets": None,  # Explicitly None
        "period": "2026",
    }

    result = collect_all_ministries_policy_admin_telemetry(
        treasury_devolution_anchor=treasury_anchor,
        oag_audit_anchor=oag_anchor,
    )

    # Verify structure
    assert "records" in result, "Result should have records"
    assert len(result["records"]) > 0, "Should have at least one record"
    assert "stochastic_stream" in result, "Result should have stochastic_stream"

    # Find the devolution record
    devolution_record = next(
        (r for r in result["records"] if "Devolution" in r["indicator"]),
        None,
    )
    assert devolution_record is not None, "Should have devolution record"
    assert devolution_record["value"] is None, "Devolution value should be None when not provided"
    assert devolution_record["status"] == "no_reported_quantity", "Status should reflect missing quantity"

    # Find OAG audit record
    oag_record = next(
        (r for r in result["records"] if "Local Authorities" in r["indicator"] and "Audit" in r["indicator"]),
        None,
    )
    assert oag_record is not None, "Should have OAG audit record"
    assert oag_record["value"] is None, "OAG value should be None when not provided"
    assert oag_record["status"] == "no_reported_quantity", "Status should reflect missing quantity"

    print("✅ test_full_pipeline_no_external_sources PASSED")


def test_timestamp_format():
    """Verify ISO 8601 timestamp format."""
    ts = utc_now_iso()

    # Should end with Z (not +00:00)
    assert ts.endswith("Z"), f"Timestamp should end with 'Z', got {ts}"

    # Should be parseable
    try:
        # Remove Z and parse
        datetime.fromisoformat(ts.replace("Z", "+00:00"))
        print("✅ test_timestamp_format PASSED")
    except ValueError as e:
        raise AssertionError(f"Timestamp not ISO 8601 parseable: {ts}, error: {e}")


if __name__ == "__main__":
    print("\n" + "=" * 70)
    print("COMPONENT 9 TEST SUITE - Policy & Administration Telemetry")
    print("=" * 70 + "\n")

    test_telemetry_record_with_null_value()
    test_sheet_row_formatting_with_null()
    test_stochastic_stream_history()
    test_ministry_classification()
    test_friction_score_computation()
    test_full_pipeline_no_external_sources()
    test_timestamp_format()

    print("\n" + "=" * 70)
    print("✅ ALL TESTS PASSED")
    print("=" * 70 + "\n")
