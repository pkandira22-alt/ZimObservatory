"""EPU telemetry API server: REST endpoint for Economic Policy Uncertainty metrics."""

import json
import logging
import os
from datetime import datetime, timezone
from flask import Flask, jsonify
from flask_cors import CORS

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
PORT = int(os.environ.get("PORT", 5050))

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def read_epu_cache() -> dict:
    """Load Zimbabwe EPU metrics from cache file."""
    if not os.path.exists(CACHE_PATH):
        logger.warning(f"Cache file not found: {CACHE_PATH}")
        return {"available": False, "rows": [], "error": "telemetry_cache.json not found"}
    try:
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data.get("zimbabwe_epu", {"available": False, "rows": []})
    except (json.JSONDecodeError, IOError) as exc:
        logger.error(f"Failed to read cache: {exc}")
        return {"available": False, "rows": [], "error": str(exc)}


@app.route("/api/metrics/zimbabwe-epu", methods=["GET"])
def api_zimbabwe_epu():
    """Return Zimbabwe EPU telemetry data with verified sync status."""
    epu = read_epu_cache()
    
    # Verify sync status
    sheet_sync = epu.get("sheet_sync", {})
    sync_ok = sheet_sync.get("ok", False)
    sync_detail = sheet_sync.get("detail", "unknown")
    cache_updated_at = epu.get("updated_at")
    
    # Check if data is stale (not updated in 24 hours)
    is_stale = False
    if cache_updated_at:
        try:
            cache_time = datetime.fromisoformat(cache_updated_at.replace("Z", "+00:00"))
            age_hours = (datetime.now(timezone.utc) - cache_time).total_seconds() / 3600
            is_stale = age_hours > 24
        except (ValueError, AttributeError):
            is_stale = None  # Unable to parse timestamp
    
    # Add sync verification metadata
    epu["sync_verified"] = sync_ok
    epu["sync_detail"] = sync_detail
    epu["sync_status"] = "synced" if sync_ok else ("stale" if is_stale else "local_only")
    epu["cache_age_hours"] = age_hours if cache_updated_at else None
    
    return jsonify(epu)


@app.route("/api/health", methods=["GET"])
def health_check():
    """Health check endpoint."""
    return jsonify({"status": "ok", "service": "epu-telemetry-api"})


def print_cli_summary():
    """Print formatted summary to console."""
    epu = read_epu_cache()
    print("=== ZIMBABWE EPU TELEMETRY (CACHE VIEW) ===")
    print(f"Methodology : {epu.get('methodology_version')}")
    print(f"Last Added  : {epu.get('last_article_added')}")
    print(f"Full Text   : {epu.get('full_text_enabled')}")
    print(f"Feed Issues : {', '.join(epu.get('unavailable_feeds') or []) or 'None'}")
    print(f"Sheet Sync  : {epu.get('sheet_sync')}")
    print("-" * 100)
    print(f"{'MONTH':<10} {'EPU IDX':>9} {'3M-MA':>9} {'HERALD':>10} {'CHRON':>10} {'NEWSDAY':>10} {'DAILY':>10} {'BIZWK':>10} {'FINGAZ':>10} {'INDEP':>10}")
    print("-" * 100)
    for r in epu.get("rows", [])[:12]:
        o = r.get("outlets", {})
        fmt = lambda k: f"{o.get(k, {}).get('epu', 0)}/{o.get(k, {}).get('total', 0)}"
        idx = f"{r['epu_index']:.1f}" if r.get("epu_index") is not None else "—"
        ma = f"{r['epu_3m_ma']:.1f}" if r.get("epu_3m_ma") is not None else "—"
        print(
            f"{r['month']:<10} {idx:>9} {ma:>9} "
            f"{fmt('The Herald'):>10} {fmt('The Chronicle'):>10} "
            f"{fmt('NewsDay'):>10} {fmt('Daily News'):>10} "
            f"{fmt('Business Weekly'):>10} {fmt('The Financial Gazette'):>10} "
            f"{fmt('Zimbabwe Independent'):>10}"
        )


if __name__ == "__main__":
    print_cli_summary()
    # Uncomment below to run standalone API server:
    # app.run(host="0.0.0.0", port=PORT, debug=False)
