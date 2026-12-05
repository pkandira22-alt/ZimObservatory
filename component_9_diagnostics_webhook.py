"""
Component 9: Flask Webhook for Spatio-Temporal Diagnostics

Provides HTTP endpoint for Google Apps Script to trigger diagnostics analysis.
Accepts POST with telemetry records, computes z-scores/anomalies, returns results
for visualization in Google Sheets.

Endpoint: POST /api/component-9/diagnostics
Auth: Bearer token in Authorization header
"""

from flask import Flask, request, jsonify
from functools import wraps
import os
import logging
from datetime import datetime, timezone
from component_9_spatiotemporal_diagnostics import (
    build_spatiotemporal_diagnostics,
    group_diagnostics_by_ministry,
    summarize_diagnostics,
)

app = Flask(__name__)
logger = logging.getLogger(__name__)

# Configuration
DIAGNOSTICS_API_TOKEN = os.environ.get("DIAGNOSTICS_API_TOKEN", "default-token")
DEBUG_MODE = os.environ.get("DEBUG_MODE", "false").lower() == "true"

if DEBUG_MODE:
    app.config["DEBUG"] = True
    logging.basicConfig(level=logging.DEBUG)


def require_token(f):
    """Decorator to validate Bearer token"""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        token = auth_header.replace("Bearer ", "")

        if token != DIAGNOSTICS_API_TOKEN:
            logger.warning(f"Unauthorized diagnostics request (token: {token[:8]}...)")
            return jsonify({"error": "Unauthorized"}), 401

        return f(*args, **kwargs)

    return decorated_function


@app.route("/health", methods=["GET"])
def health():
    """Health check endpoint"""
    return jsonify({
        "status": "healthy",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }), 200


@app.route("/api/component-9/diagnostics", methods=["POST"])
@require_token
def run_diagnostics_webhook():
    """
    Trigger spatio-temporal diagnostics analysis.

    Request body:
    {
        "token": "API_TOKEN",
        "records": [
            {
                "ministry": "Ministry of Finance",
                "indicator": "Budget Allocation",
                "period": "2024-01",
                "value": 1500000,
                "unit": "ZWL",
                "status": "reported",
                "fetched_at": "2024-01-15T10:30:00Z",
                ...
            },
            ...
        ]
    }

    Returns:
    {
        "diagnostics": [...],
        "grouped": {...},
        "summary": {...}
    }
    """
    try:
        data = request.get_json()

        if not data or "records" not in data:
            return jsonify({"error": "Missing 'records' field"}), 400

        records = data.get("records", [])
        logger.info(f"Processing {len(records)} records for diagnostics")

        # Run diagnostics pipeline
        diagnostics = build_spatiotemporal_diagnostics(records)
        grouped = group_diagnostics_by_ministry(diagnostics)
        summary = summarize_diagnostics(diagnostics)

        result = {
            "diagnostics": diagnostics,
            "grouped": grouped,
            "summary": summary,
        }

        logger.info(
            f"Diagnostics complete: {summary['anomaly_count']} anomalies, "
            f"{summary['missing_count']} missing"
        )

        return jsonify(result), 200

    except Exception as error:
        logger.error(f"Diagnostics error: {str(error)}", exc_info=True)
        return jsonify({"error": str(error)}), 500


@app.route("/api/component-9/diagnostics/batch", methods=["POST"])
@require_token
def run_batch_diagnostics():
    """
    Run diagnostics on multiple batches of records (e.g., historical analysis).

    Request body:
    {
        "token": "API_TOKEN",
        "batches": [
            {"name": "2024-01", "records": [...]},
            {"name": "2024-02", "records": [...]},
        ]
    }

    Returns:
    {
        "batches": [
            {
                "name": "2024-01",
                "diagnostics": [...],
                "summary": {...}
            },
            ...
        ]
    }
    """
    try:
        data = request.get_json()

        if not data or "batches" not in data:
            return jsonify({"error": "Missing 'batches' field"}), 400

        batches = data.get("batches", [])
        logger.info(f"Processing {len(batches)} diagnostic batches")

        results = []
        for batch in batches:
            batch_name = batch.get("name", "unnamed")
            batch_records = batch.get("records", [])

            diagnostics = build_spatiotemporal_diagnostics(batch_records)
            summary = summarize_diagnostics(diagnostics)

            results.append({
                "name": batch_name,
                "diagnostics": diagnostics,
                "summary": summary,
            })

        return jsonify({"batches": results}), 200

    except Exception as error:
        logger.error(f"Batch diagnostics error: {str(error)}", exc_info=True)
        return jsonify({"error": str(error)}), 500


@app.route("/api/component-9/diagnostics/compare", methods=["POST"])
@require_token
def compare_diagnostics():
    """
    Compare diagnostics across two time periods to identify trends.

    Request body:
    {
        "token": "API_TOKEN",
        "current": [{...records...}],
        "previous": [{...records...}]
    }

    Returns:
    {
        "current": {...diagnostics...},
        "previous": {...diagnostics...},
        "comparison": {
            "anomaly_trend": "increasing" | "stable" | "decreasing",
            "missing_trend": "increasing" | "stable" | "decreasing",
            "affected_ministries": [...],
            "new_anomalies": [...],
            "resolved_anomalies": [...]
        }
    }
    """
    try:
        data = request.get_json()

        if not data or "current" not in data or "previous" not in data:
            return jsonify({"error": "Missing 'current' or 'previous' fields"}), 400

        current_records = data.get("current", [])
        previous_records = data.get("previous", [])

        logger.info(
            f"Comparing diagnostics: {len(current_records)} current vs {len(previous_records)} previous"
        )

        # Analyze both periods
        current_diag = build_spatiotemporal_diagnostics(current_records)
        current_summary = summarize_diagnostics(current_diag)

        previous_diag = build_spatiotemporal_diagnostics(previous_records)
        previous_summary = summarize_diagnostics(previous_diag)

        # Compute trend
        current_anomaly_rate = (
            current_summary["anomaly_count"] / current_summary["total_records"]
            if current_summary["total_records"] > 0
            else 0
        )
        previous_anomaly_rate = (
            previous_summary["anomaly_count"] / previous_summary["total_records"]
            if previous_summary["total_records"] > 0
            else 0
        )

        anomaly_diff = current_anomaly_rate - previous_anomaly_rate
        anomaly_trend = (
            "increasing" if anomaly_diff > 0.01
            else "decreasing" if anomaly_diff < -0.01
            else "stable"
        )

        # Find new/resolved anomalies by space-time key
        current_anomaly_keys = {
            d["space_time_key"]
            for d in current_diag
            if d["anomaly_flag"]
        }
        previous_anomaly_keys = {
            d["space_time_key"]
            for d in previous_diag
            if d["anomaly_flag"]
        }

        new_anomalies = current_anomaly_keys - previous_anomaly_keys
        resolved_anomalies = previous_anomaly_keys - current_anomaly_keys

        # Find affected ministries
        current_anomaly_ministries = {
            d["ministry"] for d in current_diag if d["anomaly_flag"]
        }
        previous_anomaly_ministries = {
            d["ministry"] for d in previous_diag if d["anomaly_flag"]
        }
        affected = current_anomaly_ministries | previous_anomaly_ministries

        result = {
            "current": {
                "diagnostics": current_diag,
                "summary": current_summary,
            },
            "previous": {
                "diagnostics": previous_diag,
                "summary": previous_summary,
            },
            "comparison": {
                "anomaly_trend": anomaly_trend,
                "missing_trend": (
                    "increasing"
                    if (current_summary["missing_count"] / current_summary["total_records"])
                    > (previous_summary["missing_count"] / previous_summary["total_records"])
                    else "decreasing"
                    if (current_summary["missing_count"] / current_summary["total_records"])
                    < (previous_summary["missing_count"] / previous_summary["total_records"])
                    else "stable"
                ),
                "affected_ministries": sorted(list(affected)),
                "new_anomalies": sorted(list(new_anomalies)),
                "resolved_anomalies": sorted(list(resolved_anomalies)),
                "anomaly_rate_current": round(current_anomaly_rate, 4),
                "anomaly_rate_previous": round(previous_anomaly_rate, 4),
            },
        }

        logger.info(
            f"Comparison complete: trend={anomaly_trend}, "
            f"new_anomalies={len(new_anomalies)}, resolved={len(resolved_anomalies)}"
        )

        return jsonify(result), 200

    except Exception as error:
        logger.error(f"Comparison error: {str(error)}", exc_info=True)
        return jsonify({"error": str(error)}), 500


@app.errorhandler(404)
def not_found(error):
    return jsonify({"error": "Endpoint not found"}), 404


@app.errorhandler(500)
def server_error(error):
    logger.error(f"Server error: {str(error)}")
    return jsonify({"error": "Internal server error"}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=DEBUG_MODE)
