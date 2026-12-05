"""
Component 9 Scheduler: Automated cadence for policy/admin telemetry sync

Schedules:
- Weekly (live_weekly): Statutory/bill tracking from Veritas
- Quarterly: Treasury devolution ratio update
- Annual: OAG audit report ingestion
"""

import os
import json
import logging
from datetime import datetime, timezone
from apscheduler.schedulers.background import BackgroundScheduler
from component_9_public_policy_admin import run_pipeline

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(name)s] %(levelname)s: %(message)s'
)
logger = logging.getLogger(__name__)


def sync_weekly_statutory():
    """Weekly sync: Collect statutory instruments and bills from Veritas"""
    try:
        logger.info("Starting weekly Component 9 sync (statutory/bills)...")
        result = run_pipeline()

        sync_success = result.get("sheets_sync", {}).get("success", False)
        records_count = result.get("records_count", 0)
        rows_pushed = result.get("sheets_sync", {}).get("rows_pushed", 0)

        logger.info(
            f"Weekly sync completed: success={sync_success}, "
            f"records={records_count}, rows_pushed={rows_pushed}"
        )

        return result
    except Exception as e:
        logger.error(f"Weekly sync failed: {e}", exc_info=True)
        return {"success": False, "error": str(e)}


def sync_quarterly_treasury():
    """Quarterly sync: Update Treasury devolution disbursement ratio"""
    try:
        logger.info("Starting quarterly Component 9 sync (Treasury devolution)...")

        # In production, fetch from Treasury API or spreadsheet
        # For now, use placeholder - update with real data source
        treasury_anchor = {
            "disbursement_ratio": None,  # Fetch from https://zimtreasury.gov.zw
            "period": "2026-Q4",
            "source_name": "Ministry of Finance Quarterly Treasury Bulletin",
        }

        logger.info(f"Treasury anchor: {treasury_anchor}")

        result = run_pipeline(treasury_devolution_anchor=treasury_anchor)

        sync_success = result.get("sheets_sync", {}).get("success", False)
        logger.info(f"Quarterly sync (Treasury) completed: success={sync_success}")

        return result
    except Exception as e:
        logger.error(f"Quarterly sync (Treasury) failed: {e}", exc_info=True)
        return {"success": False, "error": str(e)}


def sync_quarterly_oag():
    """Quarterly sync: Update OAG audit metrics (if available)"""
    try:
        logger.info("Starting quarterly Component 9 sync (OAG audit preliminary)...")

        # OAG typically publishes annually, but check quarterly for updates
        oag_anchor = {
            "qualified_or_adverse_pct": None,  # Fetch from OAG report
            "unapproved_council_budgets": None,
            "period": "Latest OAG Report",
        }

        logger.info(f"OAG anchor: {oag_anchor}")

        result = run_pipeline(oag_audit_anchor=oag_anchor)

        sync_success = result.get("sheets_sync", {}).get("success", False)
        logger.info(f"Quarterly sync (OAG) completed: success={sync_success}")

        return result
    except Exception as e:
        logger.error(f"Quarterly sync (OAG) failed: {e}", exc_info=True)
        return {"success": False, "error": str(e)}


def sync_annual_oag():
    """Annual sync: Ingest OAG Local Authorities audit report (after fiscal year)"""
    try:
        logger.info("Starting annual Component 9 sync (OAG full report)...")

        # OAG Local Authorities Report published mid-year (July typically)
        oag_anchor = {
            "qualified_or_adverse_pct": None,  # Parse from OAG PDF/report
            "unapproved_council_budgets": None,
            "period": "2026 OAG Local Authorities Report",
            "source_name": "Office of the Auditor-General Zimbabwe",
        }

        logger.info(f"OAG anchor (annual): {oag_anchor}")

        result = run_pipeline(oag_audit_anchor=oag_anchor)

        sync_success = result.get("sheets_sync", {}).get("success", False)
        logger.info(f"Annual sync (OAG) completed: success={sync_success}")

        return result
    except Exception as e:
        logger.error(f"Annual sync (OAG) failed: {e}", exc_info=True)
        return {"success": False, "error": str(e)}


def create_scheduler():
    """Create and configure the APScheduler instance"""
    scheduler = BackgroundScheduler(daemon=True)

    # Weekly statutory/bill sync (every Sunday 2 AM UTC)
    scheduler.add_job(
        func=sync_weekly_statutory,
        trigger="cron",
        day_of_week="6",  # Sunday (0=Monday, 6=Sunday)
        hour=2,
        minute=0,
        id="component_9_weekly_statutory",
        name="Component 9: Weekly Statutory/Bills Sync",
        replace_existing=True,
    )
    logger.info("Scheduled: Weekly statutory/bills sync (Sunday 2 AM UTC)")

    # Quarterly Treasury devolution sync (1st of Q month, 1 AM UTC)
    scheduler.add_job(
        func=sync_quarterly_treasury,
        trigger="cron",
        month="1,4,7,10",  # January, April, July, October
        day=1,
        hour=1,
        minute=0,
        id="component_9_quarterly_treasury",
        name="Component 9: Quarterly Treasury Devolution Sync",
        replace_existing=True,
    )
    logger.info("Scheduled: Quarterly Treasury devolution sync (1st of Q month, 1 AM UTC)")

    # Quarterly OAG check (1st of Q month, 2 AM UTC, offset from Treasury)
    scheduler.add_job(
        func=sync_quarterly_oag,
        trigger="cron",
        month="1,4,7,10",
        day=1,
        hour=2,
        minute=0,
        id="component_9_quarterly_oag",
        name="Component 9: Quarterly OAG Check",
        replace_existing=True,
    )
    logger.info("Scheduled: Quarterly OAG check (1st of Q month, 2 AM UTC)")

    # Annual OAG full report sync (July 1 3 AM UTC, after end of fiscal year)
    scheduler.add_job(
        func=sync_annual_oag,
        trigger="cron",
        month=7,
        day=1,
        hour=3,
        minute=0,
        id="component_9_annual_oag",
        name="Component 9: Annual OAG Full Report Sync",
        replace_existing=True,
    )
    logger.info("Scheduled: Annual OAG full report sync (July 1 3 AM UTC)")

    return scheduler


def start_scheduler():
    """Start the scheduler and log status"""
    scheduler = create_scheduler()
    scheduler.start()

    logger.info("Component 9 Scheduler started successfully")
    logger.info("=" * 70)
    logger.info("Active jobs:")
    for job in scheduler.get_jobs():
        logger.info(f"  - {job.name} @ {job.trigger}")
    logger.info("=" * 70)

    return scheduler


if __name__ == "__main__":
    # For testing: run one immediate sync
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "run-once":
        logger.info("Running single sync (testing)...")
        result = sync_weekly_statutory()
        logger.info(f"Result: {json.dumps(result, indent=2)}")
        sys.exit(0 if result.get("success", False) else 1)

    # Otherwise start scheduler
    scheduler = start_scheduler()
    try:
        while True:
            pass
    except KeyboardInterrupt:
        logger.info("Shutting down scheduler...")
        scheduler.shutdown()
        logger.info("Scheduler stopped")
