"""
KUVHURA Observatory - Python Webhook Client for Google Apps Script

Collects telemetry data, generates diagnostics, and syncs to Google Sheets via webhook.

Version: 2.0.0
Phase: 2 - Live Deployment
"""

import requests
import json
import logging
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, asdict
from enum import Enum
import os
import math


# ============================================================================
# CONFIGURATION
# ============================================================================

class SyncStatus(Enum):
    """Sync operation status"""
    SUCCESS = "success"
    PARTIAL_ERROR = "partial_error"
    FAILED = "failed"


@dataclass
class SyncResult:
    """Result of a sync operation"""
    status: str
    sync_id: str
    records_processed: int
    records_synced: int
    errors: int
    error_details: List[str]
    timestamp: str


# ============================================================================
# WEBHOOK CLIENT
# ============================================================================

class KUVHURAWebhookClient:
    """
    Client for syncing telemetry data to Google Sheets via Apps Script webhook
    
    Usage:
        client = KUVHURAWebhookClient(
            webhook_url="https://script.google.com/...",
            api_key="your-api-key"
        )
        result = client.sync(records)
    """

    def __init__(
        self,
        webhook_url: str,
        api_key: str,
        timeout: int = 30,
        max_retries: int = 3,
        batch_size: int = 100
    ):
        """
        Initialize webhook client
        
        Args:
            webhook_url: Google Apps Script deployment URL
            api_key: API key for authentication
            timeout: Request timeout in seconds
            max_retries: Maximum retry attempts
            batch_size: Records per batch
        """
        self.webhook_url = webhook_url
        self.api_key = api_key
        self.timeout = timeout
        self.max_retries = max_retries
        self.batch_size = batch_size
        
        self.logger = self._setup_logger()
        self.session = requests.Session()

    def _setup_logger(self) -> logging.Logger:
        """Set up logging"""
        logger = logging.getLogger('KUVHURAWebhookClient')
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            '%(asctime)s - %(name)s - %(levelname)s - %(message)s'
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        return logger

    def sync(self, records: List[Dict[str, Any]]) -> SyncResult:
        """
        Sync telemetry records to Google Sheets
        
        Args:
            records: List of telemetry records with diagnostics
            
        Returns:
            SyncResult object with operation status
            
        Example:
            records = [
                {
                    "indicator": "expenditure",
                    "value": 150000,
                    "ministry": "Justice",
                    "locality": "Harare",
                    "period": "2024-Q1",
                    "fetched_at": "2024-01-15",
                    "status": "reported",
                    "z_score": -0.34,
                    "anomaly_flag": False,
                    "missing_data_flag": False,
                    "space_time_key": "Justice|Harare|2024-Q1|2024-01-15"
                }
            ]
            result = client.sync(records)
            print(f"Synced {result.records_synced}/{result.records_processed}")
        """
        sync_id = self._generate_sync_id()
        
        self.logger.info(f"Starting sync: {sync_id}")
        self.logger.info(f"Records to sync: {len(records)}")

        if not records:
            self.logger.warning("No records to sync")
            return SyncResult(
                status=SyncStatus.SUCCESS.value,
                sync_id=sync_id,
                records_processed=0,
                records_synced=0,
                errors=0,
                error_details=[],
                timestamp=datetime.now(timezone.utc).isoformat()
            )

        # Build payload
        payload = {
            "records": records,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "sync_id": sync_id
        }

        # Send webhook request with retries
        for attempt in range(self.max_retries):
            try:
                self.logger.info(f"Sync attempt {attempt + 1}/{self.max_retries}")
                response = self._send_webhook(payload)

                if response.status_code == 200:
                    return self._parse_response(response, sync_id)
                elif attempt < self.max_retries - 1:
                    self.logger.warning(
                        f"Attempt {attempt + 1} failed with status {response.status_code}. "
                        f"Retrying..."
                    )
                else:
                    self.logger.error(
                        f"All {self.max_retries} attempts failed. "
                        f"Last status: {response.status_code}"
                    )
                    return SyncResult(
                        status=SyncStatus.FAILED.value,
                        sync_id=sync_id,
                        records_processed=len(records),
                        records_synced=0,
                        errors=len(records),
                        error_details=[f"HTTP {response.status_code}: {response.text}"],
                        timestamp=datetime.now(timezone.utc).isoformat()
                    )

            except requests.exceptions.RequestException as e:
                self.logger.error(f"Request failed: {str(e)}")
                if attempt == self.max_retries - 1:
                    return SyncResult(
                        status=SyncStatus.FAILED.value,
                        sync_id=sync_id,
                        records_processed=len(records),
                        records_synced=0,
                        errors=len(records),
                        error_details=[str(e)],
                        timestamp=datetime.now(timezone.utc).isoformat()
                    )

        return SyncResult(
            status=SyncStatus.FAILED.value,
            sync_id=sync_id,
            records_processed=len(records),
            records_synced=0,
            errors=len(records),
            error_details=["Unknown error"],
            timestamp=datetime.now(timezone.utc).isoformat()
        )

    def _send_webhook(self, payload: Dict[str, Any]) -> requests.Response:
        """Send webhook request to Apps Script"""
        headers = {
            'Content-Type': 'application/json',
            'X-API-Key': self.api_key
        }

        self.logger.debug(f"Sending payload: {len(json.dumps(payload))} bytes")

        response = self.session.post(
            self.webhook_url,
            json=payload,
            headers=headers,
            timeout=self.timeout
        )

        return response

    def _parse_response(self, response: requests.Response, sync_id: str) -> SyncResult:
        """Parse webhook response"""
        try:
            data = response.json()
            
            result = SyncResult(
                status=data.get('status', 'unknown'),
                sync_id=sync_id,
                records_processed=data.get('records_processed', 0),
                records_synced=data.get('records_synced', 0),
                errors=data.get('errors', 0),
                error_details=data.get('error_details', []),
                timestamp=datetime.now(timezone.utc).isoformat()
            )

            self.logger.info(
                f"Sync completed: "
                f"{result.records_synced}/{result.records_processed} synced, "
                f"{result.errors} errors"
            )

            return result

        except json.JSONDecodeError:
            self.logger.error("Failed to parse webhook response")
            return SyncResult(
                status=SyncStatus.FAILED.value,
                sync_id=sync_id,
                records_processed=0,
                records_synced=0,
                errors=1,
                error_details=["Invalid JSON response"],
                timestamp=datetime.now(timezone.utc).isoformat()
            )

    @staticmethod
    def _generate_sync_id() -> str:
        """Generate unique sync ID"""
        now = datetime.now(timezone.utc)
        return f"sync_{now.strftime('%Y%m%d_%H%M%S')}"

    def close(self):
        """Close session"""
        self.session.close()
        self.logger.info("Client session closed")


# ============================================================================
# TELEMETRY COLLECTOR
# ============================================================================

class TelemetryCollector:
    """
    Collects telemetry data from ministries and applies diagnostics
    
    Usage:
        collector = TelemetryCollector(
            ministry_sources={
                "Justice": lambda: get_ministry_data("justice_api"),
                "Parliament": lambda: get_ministry_data("parliament_api")
            }
        )
        records = collector.collect()
    """

    def __init__(self, ministry_sources: Dict[str, callable], logger: Optional[logging.Logger] = None):
        """
        Initialize collector
        
        Args:
            ministry_sources: Dict mapping ministry names to data fetch functions
            logger: Optional logger instance
        """
        self.ministry_sources = ministry_sources
        self.logger = logger or logging.getLogger('TelemetryCollector')

    def collect(self) -> List[Dict[str, Any]]:
        """
        Collect telemetry data from all sources
        
        Returns:
            List of records ready for webhook sync
        """
        raw_records = []

        for ministry, fetch_func in self.ministry_sources.items():
            try:
                self.logger.info(f"Collecting from {ministry}...")
                data = fetch_func()
                raw_records.extend(self._enrich_records(data, ministry))
            except Exception as e:
                self.logger.error(f"Failed to collect from {ministry}: {str(e)}")

        # Apply diagnostics to raw records
        diagnostic_records = self._apply_diagnostics(raw_records)

        self.logger.info(f"Collected {len(diagnostic_records)} records total")
        return diagnostic_records

    def _enrich_records(self, data: List[Dict], ministry: str) -> List[Dict]:
        """Add ministry and timestamp to raw records"""
        enriched = []

        for item in data:
            enriched.append({
                **item,
                "ministry": ministry,
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "status": "reported"
            })

        return enriched

    def _apply_diagnostics(self, records: List[Dict]) -> List[Dict]:
        """Apply spatio-temporal diagnostics to records"""
        from kuvhura_theme_config import build_spatiotemporal_diagnostics

        return build_spatiotemporal_diagnostics(records)


# ============================================================================
# ORCHESTRATION
# ============================================================================

class SyncOrchestrator:
    """
    Orchestrates data collection, validation, and sync
    
    Usage:
        orchestrator = SyncOrchestrator(
            webhook_url="https://...",
            api_key="key",
            ministry_sources={...}
        )
        status = orchestrator.run_sync()
    """

    def __init__(
        self,
        webhook_url: str,
        api_key: str,
        ministry_sources: Dict[str, callable],
        logger: Optional[logging.Logger] = None
    ):
        """Initialize orchestrator"""
        self.webhook_url = webhook_url
        self.api_key = api_key
        self.ministry_sources = ministry_sources
        self.logger = logger or logging.getLogger('SyncOrchestrator')

        self.client = KUVHURAWebhookClient(
            webhook_url=webhook_url,
            api_key=api_key
        )
        self.collector = TelemetryCollector(
            ministry_sources=ministry_sources,
            logger=self.logger
        )

    def run_sync(self) -> SyncResult:
        """
        Execute complete sync cycle
        
        Returns:
            SyncResult with operation status
        """
        try:
            self.logger.info("Starting sync cycle...")

            # Collect data
            records = self.collector.collect()

            if not records:
                self.logger.warning("No records collected")
                return SyncResult(
                    status=SyncStatus.SUCCESS.value,
                    sync_id="sync_empty",
                    records_processed=0,
                    records_synced=0,
                    errors=0,
                    error_details=[],
                    timestamp=datetime.now(timezone.utc).isoformat()
                )

            # Sync to sheets
            result = self.client.sync(records)

            # Log result
            self._log_sync_result(result)

            return result

        except Exception as e:
            self.logger.error(f"Sync cycle failed: {str(e)}")
            return SyncResult(
                status=SyncStatus.FAILED.value,
                sync_id="sync_error",
                records_processed=0,
                records_synced=0,
                errors=1,
                error_details=[str(e)],
                timestamp=datetime.now(timezone.utc).isoformat()
            )

        finally:
            self.client.close()

    def _log_sync_result(self, result: SyncResult):
        """Log sync result"""
        if result.status == SyncStatus.SUCCESS.value:
            self.logger.info(
                f"✅ Sync completed successfully: "
                f"{result.records_synced}/{result.records_processed} records"
            )
        elif result.status == SyncStatus.PARTIAL_ERROR.value:
            self.logger.warning(
                f"⚠️ Sync completed with errors: "
                f"{result.records_synced}/{result.records_processed} records, "
                f"{result.errors} errors"
            )
        else:
            self.logger.error(
                f"❌ Sync failed: {', '.join(result.error_details)}"
            )


# ============================================================================
# EXAMPLE USAGE
# ============================================================================

if __name__ == "__main__":
    """
    Example: Set up and run a sync cycle
    """

    # Mock data sources
    def get_justice_data():
        return [
            {
                "indicator": "expenditure",
                "value": 150000,
                "locality": "Harare",
                "period": "2024-Q1"
            }
        ]

    def get_parliament_data():
        return [
            {
                "indicator": "bills_enacted",
                "value": 12,
                "locality": "Harare",
                "period": "2024-Q1"
            }
        ]

    # Configure orchestrator
    orchestrator = SyncOrchestrator(
        webhook_url=os.getenv("TELEMETRY_WEBHOOK_URL", "http://localhost:5000/webhook"),
        api_key=os.getenv("TELEMETRY_API_KEY", "test-key"),
        ministry_sources={
            "Justice": get_justice_data,
            "Parliament": get_parliament_data
        }
    )

    # Run sync
    result = orchestrator.run_sync()

    # Print results
    print("\n" + "="*70)
    print("SYNC RESULT")
    print("="*70)
    print(json.dumps(asdict(result), indent=2))
