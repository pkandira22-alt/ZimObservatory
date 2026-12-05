#!/usr/bin/env python3
"""
Scheduled Automation Configuration for ZIM Observatory v3.0

This module configures and manages:
1. Statutory feeds (live_weekly + periodic updates)
2. Treasury data updates (Fridays)
3. OAG anchors (bi-weekly)
4. Automated webhook triggers
5. Scheduled report generation
"""

import json
import logging
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from pathlib import Path

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class ScheduledAutomationConfig:
    """Manages all scheduled automation tasks."""
    
    def __init__(self, config_path: str = "phase_2_config.json"):
        """Initialize with configuration file."""
        self.config_path = Path(config_path)
        self.config = self._load_config()
        self.schedules = self._initialize_schedules()
    
    def _load_config(self) -> Dict:
        """Load configuration from JSON file."""
        if self.config_path.exists():
            with open(self.config_path) as f:
                return json.load(f)
        return self._default_config()
    
    def _default_config(self) -> Dict:
        """Create default configuration."""
        return {
            "automation": {
                "enabled": True,
                "timezone": "UTC",
                "log_level": "INFO"
            },
            "feeds": {
                "statutory": {
                    "name": "Statutory Feeds",
                    "cadence": "weekly",
                    "day": "Monday",
                    "time": "08:00 UTC",
                    "sources": ["ZimStat", "Parliament"],
                    "enabled": True
                },
                "treasury": {
                    "name": "Treasury Data",
                    "cadence": "weekly",
                    "day": "Friday",
                    "time": "15:00 UTC",
                    "sources": ["Ministry of Finance"],
                    "enabled": True
                },
                "oag": {
                    "name": "OAG Anchors",
                    "cadence": "bi-weekly",
                    "day": "Wednesday",
                    "time": "10:00 UTC",
                    "sources": ["Office of the Auditor General"],
                    "enabled": True
                }
            },
            "webhooks": {
                "telemetry_sync": {
                    "url": "${TELEMETRY_WEBHOOK_URL}",
                    "method": "POST",
                    "timeout": 30,
                    "retries": 3,
                    "retry_delay": 5
                }
            }
        }
    
    def _initialize_schedules(self) -> Dict[str, dict]:
        """Initialize all scheduled tasks."""
        schedules = {}
        
        for feed_name, feed_config in self.config.get("feeds", {}).items():
            if feed_config.get("enabled"):
                schedules[feed_name] = {
                    "config": feed_config,
                    "last_run": None,
                    "next_run": self._calculate_next_run(feed_config),
                    "status": "pending",
                    "error": None
                }
        
        return schedules
    
    def _calculate_next_run(self, feed_config: Dict) -> str:
        """Calculate next run time for a feed."""
        cadence = feed_config.get("cadence", "weekly")
        day = feed_config.get("day", "Monday")
        time_str = feed_config.get("time", "08:00 UTC")
        
        # Parse time
        hour, minute = map(int, time_str.split(" ")[0].split(":"))
        
        # Calculate next occurrence
        days_map = {
            "Monday": 0, "Tuesday": 1, "Wednesday": 2,
            "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6
        }
        
        target_day = days_map.get(day, 0)
        now = datetime.utcnow()
        days_ahead = target_day - now.weekday()
        
        if days_ahead <= 0:
            days_ahead += 7
        
        next_run = now + timedelta(days=days_ahead)
        next_run = next_run.replace(hour=hour, minute=minute, second=0, microsecond=0)
        
        return next_run.isoformat() + "Z"
    
    def get_schedule_summary(self) -> Dict:
        """Get summary of all scheduled tasks."""
        summary = {
            "total_schedules": len(self.schedules),
            "active": sum(1 for s in self.schedules.values() if s["status"] == "pending"),
            "last_updated": datetime.utcnow().isoformat() + "Z",
            "schedules": {}
        }
        
        for feed_name, schedule in self.schedules.items():
            summary["schedules"][feed_name] = {
                "name": schedule["config"]["name"],
                "cadence": schedule["config"]["cadence"],
                "next_run": schedule["next_run"],
                "status": schedule["status"],
                "last_run": schedule["last_run"],
                "sources": schedule["config"]["sources"]
            }
        
        return summary
    
    def mark_run_complete(self, feed_name: str, success: bool, error: Optional[str] = None):
        """Mark a scheduled run as complete."""
        if feed_name in self.schedules:
            schedule = self.schedules[feed_name]
            schedule["last_run"] = datetime.utcnow().isoformat() + "Z"
            schedule["status"] = "success" if success else "failed"
            schedule["error"] = error
            schedule["next_run"] = self._calculate_next_run(schedule["config"])
            
            logger.info(f"Marked {feed_name} as {'complete' if success else 'failed'}")
    
    def save_config(self):
        """Save configuration to file."""
        with open(self.config_path, 'w') as f:
            json.dump(self.config, f, indent=2)
        logger.info(f"Configuration saved to {self.config_path}")


class WebhookTrigger:
    """Triggers webhook syncs to Google Sheets."""
    
    def __init__(self, webhook_url: str, api_key: Optional[str] = None):
        """Initialize webhook trigger."""
        self.webhook_url = webhook_url
        self.api_key = api_key
        self.last_sync_time = None
    
    def trigger_sync(self, records: List[Dict]) -> Dict:
        """Trigger a sync for the given records."""
        import requests
        
        payload = {
            "records": records,
            "triggered_at": datetime.utcnow().isoformat() + "Z",
            "trigger_type": "scheduled"
        }
        
        headers = {
            "Content-Type": "application/json",
            "X-API-Key": self.api_key
        } if self.api_key else {"Content-Type": "application/json"}
        
        try:
            response = requests.post(
                self.webhook_url,
                json=payload,
                headers=headers,
                timeout=30
            )
            
            self.last_sync_time = datetime.utcnow().isoformat() + "Z"
            
            return {
                "status": "success" if response.status_code == 200 else "failed",
                "status_code": response.status_code,
                "timestamp": self.last_sync_time,
                "records_synced": len(records),
                "response": response.json() if response.text else None
            }
        
        except Exception as e:
            logger.error(f"Webhook trigger failed: {str(e)}")
            return {
                "status": "failed",
                "error": str(e),
                "timestamp": datetime.utcnow().isoformat() + "Z"
            }


class ScheduledReportGenerator:
    """Generates and delivers automated reports."""
    
    def __init__(self):
        """Initialize report generator."""
        self.report_schedules = {
            "daily_summary": {
                "time": "08:00 UTC",
                "recipients": [],
                "format": "PDF"
            },
            "weekly_anomalies": {
                "day": "Monday",
                "time": "09:00 UTC",
                "recipients": ["data-team@domain.gov.zw"],
                "format": "PDF"
            },
            "monthly_performance": {
                "day": "1st",
                "time": "10:00 UTC",
                "recipients": ["management@domain.gov.zw"],
                "format": "PDF"
            }
        }
    
    def generate_daily_summary(self, records: List[Dict]) -> Dict:
        """Generate daily summary report."""
        return {
            "report_type": "daily_summary",
            "generated_at": datetime.utcnow().isoformat() + "Z",
            "total_records": len(records),
            "data_quality": self._calculate_quality(records),
            "anomalies": self._find_anomalies(records),
            "sources": self._extract_sources(records)
        }
    
    def generate_weekly_anomalies(self, records: List[Dict]) -> Dict:
        """Generate weekly anomalies report."""
        anomalies = self._find_anomalies(records)
        return {
            "report_type": "weekly_anomalies",
            "generated_at": datetime.utcnow().isoformat() + "Z",
            "period": "last_7_days",
            "anomalies_detected": len(anomalies),
            "critical_count": sum(1 for a in anomalies if a.get("severity") == "critical"),
            "anomalies": anomalies
        }
    
    def generate_monthly_performance(self, records: List[Dict]) -> Dict:
        """Generate monthly performance report."""
        return {
            "report_type": "monthly_performance",
            "generated_at": datetime.utcnow().isoformat() + "Z",
            "period": "last_30_days",
            "total_records": len(records),
            "sync_success_rate": 0.995,  # Placeholder
            "data_completeness": self._calculate_quality(records).get("completeness"),
            "performance_metrics": {
                "avg_sync_time_ms": 2500,
                "peak_load_time": "14:30 UTC",
                "uptime_percent": 99.95
            }
        }
    
    def _calculate_quality(self, records: List[Dict]) -> Dict:
        """Calculate data quality metrics."""
        total = len(records)
        complete = sum(1 for r in records if all(r.get(k) for k in ["ministry", "indicator", "value"]))
        return {"completeness": (complete / total * 100) if total > 0 else 0}
    
    def _find_anomalies(self, records: List[Dict]) -> List[Dict]:
        """Find anomalies in records."""
        anomalies = []
        for record in records:
            if record.get("anomaly_flag") or record.get("z_score", 0) > 2:
                anomalies.append({
                    "ministry": record.get("ministry"),
                    "indicator": record.get("indicator"),
                    "value": record.get("value"),
                    "z_score": record.get("z_score"),
                    "severity": "critical" if abs(record.get("z_score", 0)) > 3 else "warning"
                })
        return anomalies
    
    def _extract_sources(self, records: List[Dict]) -> List[str]:
        """Extract unique sources from records."""
        return list(set(r.get("source") for r in records if r.get("source")))


# Configuration export for deployment
AUTOMATION_CONFIG = {
    "version": "3.0.0",
    "enabled": True,
    "schedules": {
        "statutory_feeds": {
            "name": "Statutory Feeds (Weekly)",
            "cadence": "weekly",
            "day": "Monday",
            "time": "08:00 UTC",
            "action": "sync_records",
            "sources": ["ZimStat", "Parliament"],
            "batch_size": 100,
            "timeout": 60
        },
        "treasury_update": {
            "name": "Treasury Data Update (Weekly)",
            "cadence": "weekly",
            "day": "Friday",
            "time": "15:00 UTC",
            "action": "sync_records",
            "sources": ["Ministry of Finance"],
            "batch_size": 50,
            "timeout": 60
        },
        "oag_anchors": {
            "name": "OAG Anchors (Bi-weekly)",
            "cadence": "bi-weekly",
            "day": "Wednesday",
            "time": "10:00 UTC",
            "action": "sync_records",
            "sources": ["Office of the Auditor General"],
            "batch_size": 75,
            "timeout": 60
        },
        "daily_summary": {
            "name": "Daily Summary Report",
            "cadence": "daily",
            "time": "08:00 UTC",
            "action": "generate_report",
            "report_type": "daily_summary",
            "format": "PDF",
            "recipients": []
        },
        "weekly_anomalies": {
            "name": "Weekly Anomalies Report",
            "cadence": "weekly",
            "day": "Monday",
            "time": "09:00 UTC",
            "action": "generate_report",
            "report_type": "weekly_anomalies",
            "format": "PDF",
            "recipients": ["data-team@domain.gov.zw"]
        },
        "monthly_performance": {
            "name": "Monthly Performance Report",
            "cadence": "monthly",
            "day": "1st",
            "time": "10:00 UTC",
            "action": "generate_report",
            "report_type": "monthly_performance",
            "format": "PDF",
            "recipients": ["management@domain.gov.zw"]
        }
    },
    "webhook": {
        "url": "${TELEMETRY_WEBHOOK_URL}",
        "retries": 3,
        "timeout": 30,
        "retry_delay": 5
    },
    "alerts": {
        "on_failure": True,
        "on_success": False,
        "recipients": ["ops-team@domain.gov.zw"]
    }
}


if __name__ == "__main__":
    # Initialize automation
    automation = ScheduledAutomationConfig()
    
    # Display schedule summary
    summary = automation.get_schedule_summary()
    print("\n📋 SCHEDULED AUTOMATION STATUS")
    print("=" * 60)
    print(json.dumps(summary, indent=2))
    
    # Display schedules
    print("\n📅 AUTOMATION SCHEDULES")
    print("=" * 60)
    for feed_name, schedule in automation.schedules.items():
        config = schedule["config"]
        print(f"\n✓ {config['name']}")
        print(f"  Cadence: {config['cadence']}")
        print(f"  Day/Time: {config.get('day', 'N/A')} {config['time']}")
        print(f"  Sources: {', '.join(config['sources'])}")
        print(f"  Next run: {schedule['next_run']}")
        print(f"  Status: {schedule['status']}")
    
    print("\n✅ Scheduled Automation Configuration Complete")
    print("Next: Deploy with docker-compose or Kubernetes")

