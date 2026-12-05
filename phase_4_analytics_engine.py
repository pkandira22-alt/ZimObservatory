"""
Phase 4: Advanced Analytics & Forecasting Engine

Provides:
1. Time series forecasting (ARIMA)
2. ML-based anomaly detection
3. Trend analysis
4. Alert system
5. Performance scoring
"""

import numpy as np
from typing import List, Dict, Tuple, Optional, Any
from dataclasses import dataclass
from datetime import datetime, timedelta
import logging
from collections import deque
import warnings

warnings.filterwarnings('ignore')

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ============================================================================
# 1. TIME SERIES ANALYSIS
# ============================================================================

@dataclass
class TimeSeriesPoint:
    """Single point in time series"""
    timestamp: float
    value: float
    indicator: str
    ministry: str
    locality: str


class SimpleARIMA:
    """Simplified ARIMA-like forecasting (no external dependencies)"""
    
    def __init__(self, p: int = 1, d: int = 1, q: int = 1):
        """
        p: AR order (autoregressive)
        d: differencing order
        q: MA order (moving average)
        """
        self.p = p
        self.d = d
        self.q = q
        self.differenced_series = None
        self.mean = None
        self.std = None
    
    def fit(self, series: List[float]) -> 'SimpleARIMA':
        """Fit model to time series"""
        
        # Store statistics
        self.mean = np.mean(series)
        self.std = np.std(series)
        
        # Differencing
        values = np.array(series)
        for _ in range(self.d):
            values = np.diff(values)
        
        self.differenced_series = values.tolist()
        return self
    
    def forecast(self, steps: int = 10) -> List[float]:
        """Forecast next n steps"""
        
        if not self.differenced_series:
            return []
        
        # Simple AR(1) forecast
        forecasts = []
        series = self.differenced_series.copy()
        
        for _ in range(steps):
            if series:
                next_val = np.mean(series[-self.p:]) * 0.9  # Simple AR
                forecasts.append(next_val)
                series.append(next_val)
            else:
                forecasts.append(0)
        
        # Reverse differencing
        result = forecasts.copy()
        for _ in range(self.d):
            reversed_vals = []
            for i, val in enumerate(result):
                if i == 0:
                    reversed_vals.append(self.differenced_series[-1] + val if self.differenced_series else val)
                else:
                    reversed_vals.append(reversed_vals[-1] + val)
            result = reversed_vals
        
        # Denormalize
        result = [self.mean + val for val in result]
        return result
    
    def get_confidence_interval(self, forecasts: List[float], confidence: float = 0.95) -> Tuple[List[float], List[float]]:
        """Get confidence intervals for forecasts"""
        
        # Simple: ±2σ for 95% confidence
        z = 1.96 if confidence == 0.95 else 2.576
        margin = z * (self.std or 1)
        
        lower = [f - margin for f in forecasts]
        upper = [f + margin for f in forecasts]
        
        return lower, upper


# ============================================================================
# 2. ANOMALY DETECTION (ML-Based)
# ============================================================================

class IsolationForestAnomalyDetector:
    """Simplified Isolation Forest for anomaly detection"""
    
    def __init__(self, contamination: float = 0.1, n_trees: int = 10):
        self.contamination = contamination
        self.n_trees = n_trees
        self.threshold = None
        self.anomaly_scores = {}
    
    def fit(self, records: List[Dict[str, float]]) -> 'IsolationForestAnomalyDetector':
        """
        Fit anomaly detector to records
        
        Records should have 'value' and 'z_score' fields
        """
        
        # Simple anomaly scoring: combination of z-score and value extremity
        scores = []
        
        for record in records:
            z_score = abs(record.get("z_score", 0))
            value = record.get("value", 0)
            
            # Anomaly score: high z-score or extreme values
            score = z_score + (1 if abs(value) > 3 * np.std([r.get("value", 0) for r in records]) else 0)
            scores.append(score)
            
            record_id = record.get("space_time_key", str(hash(str(record))))
            self.anomaly_scores[record_id] = score
        
        # Set threshold based on contamination
        if scores:
            sorted_scores = sorted(scores, reverse=True)
            threshold_idx = int(len(scores) * self.contamination)
            self.threshold = sorted_scores[threshold_idx] if threshold_idx < len(sorted_scores) else max(scores)
        
        return self
    
    def predict(self, record: Dict[str, float]) -> Dict[str, Any]:
        """Predict if record is anomalous"""
        
        z_score = abs(record.get("z_score", 0))
        value = record.get("value", 0)
        
        score = z_score + (1 if abs(value) > 3 else 0)
        is_anomaly = score > (self.threshold or 2)
        
        return {
            "is_anomaly": is_anomaly,
            "anomaly_score": score,
            "threshold": self.threshold or 2,
            "confidence": min(score / (self.threshold or 2), 1.0)
        }


# ============================================================================
# 3. TREND ANALYSIS
# ============================================================================

@dataclass
class Trend:
    """Trend information"""
    direction: str  # "increasing", "decreasing", "stable"
    velocity: float  # Rate of change per unit time
    strength: float  # 0-1 confidence in trend
    slope: float  # Linear regression slope
    forecast_next: float  # Predicted next value


class TrendAnalyzer:
    """Analyze trends in time series"""
    
    @staticmethod
    def analyze(series: List[float], window: int = 10) -> Trend:
        """Analyze trend in time series"""
        
        if len(series) < 2:
            return Trend(
                direction="stable",
                velocity=0,
                strength=0,
                slope=0,
                forecast_next=series[0] if series else 0
            )
        
        # Recent data
        recent = series[-window:] if len(series) > window else series
        
        # Linear regression
        x = np.arange(len(recent))
        y = np.array(recent)
        
        slope = np.polyfit(x, y, 1)[0]
        
        # Direction
        if slope > 0.1:
            direction = "increasing"
        elif slope < -0.1:
            direction = "decreasing"
        else:
            direction = "stable"
        
        # Strength (R-squared)
        y_mean = np.mean(y)
        ss_tot = np.sum((y - y_mean) ** 2)
        y_pred = np.polyval(np.polyfit(x, y, 1), x)
        ss_res = np.sum((y - y_pred) ** 2)
        strength = 1 - (ss_res / ss_tot) if ss_tot > 0 else 0
        
        # Forecast next value
        forecast_next = y_pred[-1] + slope
        
        return Trend(
            direction=direction,
            velocity=slope,
            strength=strength,
            slope=slope,
            forecast_next=forecast_next
        )


# ============================================================================
# 4. ALERT SYSTEM
# ============================================================================

@dataclass
class Alert:
    """Alert definition"""
    id: str
    type: str  # "anomaly", "threshold", "freshness", "trend"
    severity: str  # "info", "warning", "critical"
    indicator: str
    ministry: str
    locality: str
    message: str
    value: float
    threshold: float
    timestamp: float
    acknowledged: bool = False


class AlertSystem:
    """Generate and manage alerts"""
    
    def __init__(self):
        self.alerts: deque = deque(maxlen=10000)
        self.rules: Dict[str, Dict] = {}
        
        # Default rules
        self._setup_default_rules()
    
    def _setup_default_rules(self):
        """Set up default alert rules"""
        
        self.rules = {
            "anomaly_critical": {
                "type": "anomaly",
                "condition": lambda score: score > 2.5,
                "severity": "critical"
            },
            "anomaly_warning": {
                "type": "anomaly",
                "condition": lambda score: score > 1.5,
                "severity": "warning"
            },
            "threshold_breach": {
                "type": "threshold",
                "condition": lambda val, thresh: val > thresh * 1.5,
                "severity": "critical"
            },
            "data_stale": {
                "type": "freshness",
                "condition": lambda age_hours: age_hours > 24,
                "severity": "warning"
            },
            "trend_reversal": {
                "type": "trend",
                "condition": lambda vel: abs(vel) > 0.5,
                "severity": "info"
            }
        }
    
    def evaluate_record(self, record: Dict[str, Any]) -> List[Alert]:
        """Evaluate record against all rules"""
        
        alerts = []
        timestamp = datetime.now().timestamp()
        
        # Anomaly check
        z_score = abs(record.get("z_score", 0))
        if z_score > 2.5:
            alerts.append(Alert(
                id=f"anomaly_{record.get('space_time_key')}",
                type="anomaly",
                severity="critical",
                indicator=record.get("indicator"),
                ministry=record.get("ministry"),
                locality=record.get("locality"),
                message=f"Critical anomaly detected: z-score = {z_score:.2f}",
                value=record.get("value", 0),
                threshold=2.5,
                timestamp=timestamp
            ))
        elif z_score > 1.5:
            alerts.append(Alert(
                id=f"anomaly_{record.get('space_time_key')}",
                type="anomaly",
                severity="warning",
                indicator=record.get("indicator"),
                ministry=record.get("ministry"),
                locality=record.get("locality"),
                message=f"Anomaly detected: z-score = {z_score:.2f}",
                value=record.get("value", 0),
                threshold=1.5,
                timestamp=timestamp
            ))
        
        # Freshness check
        if record.get("missing_data_flag"):
            alerts.append(Alert(
                id=f"freshness_{record.get('space_time_key')}",
                type="freshness",
                severity="warning",
                indicator=record.get("indicator"),
                ministry=record.get("ministry"),
                locality=record.get("locality"),
                message="Missing or stale data detected",
                value=0,
                threshold=0,
                timestamp=timestamp
            ))
        
        for alert in alerts:
            self.alerts.append(alert)
        
        return alerts
    
    def get_active_alerts(self, severity: Optional[str] = None) -> List[Alert]:
        """Get active (unacknowledged) alerts"""
        
        active = [a for a in self.alerts if not a.acknowledged]
        
        if severity:
            active = [a for a in active if a.severity == severity]
        
        return active
    
    def acknowledge_alert(self, alert_id: str):
        """Mark alert as acknowledged"""
        
        for alert in self.alerts:
            if alert.id == alert_id:
                alert.acknowledged = True
                break
    
    def get_alert_summary(self) -> Dict[str, Any]:
        """Get summary of alert status"""
        
        all_alerts = list(self.alerts)
        active_alerts = [a for a in all_alerts if not a.acknowledged]
        
        by_severity = {}
        for alert in active_alerts:
            by_severity[alert.severity] = by_severity.get(alert.severity, 0) + 1
        
        return {
            "total_active": len(active_alerts),
            "by_severity": by_severity,
            "recent_alerts": [
                {
                    "id": a.id,
                    "type": a.type,
                    "severity": a.severity,
                    "indicator": a.indicator,
                    "ministry": a.ministry,
                    "message": a.message,
                    "timestamp": datetime.fromtimestamp(a.timestamp).isoformat()
                }
                for a in active_alerts[-10:]
            ]
        }


# ============================================================================
# 5. PERFORMANCE SCORER
# ============================================================================

class PerformanceScorer:
    """Score ministry/indicator performance"""
    
    @staticmethod
    def score(records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Score performance based on:
        - Anomaly rate
        - Data freshness
        - Value consistency
        - Trend stability
        """
        
        if not records:
            return {"overall_score": 0, "breakdown": {}}
        
        # Anomaly rate (0-25 points)
        anomaly_rate = sum(1 for r in records if r.get("anomaly_flag")) / len(records)
        anomaly_score = max(0, 25 - (anomaly_rate * 100))
        
        # Data freshness (0-25 points)
        missing_rate = sum(1 for r in records if r.get("missing_data_flag")) / len(records)
        freshness_score = max(0, 25 - (missing_rate * 100))
        
        # Value consistency (0-25 points)
        values = [r.get("value", 0) for r in records if isinstance(r.get("value"), (int, float))]
        consistency_score = 25 if values and np.std(values) < np.mean(np.abs(values)) else 10
        
        # Trend stability (0-25 points)
        z_scores = [r.get("z_score", 0) for r in records if isinstance(r.get("z_score"), (int, float))]
        avg_z = np.mean(np.abs(z_scores)) if z_scores else 0
        trend_score = max(0, 25 - (avg_z * 10))
        
        overall = (anomaly_score + freshness_score + consistency_score + trend_score) / 4
        
        return {
            "overall_score": round(overall, 2),
            "breakdown": {
                "anomaly": round(anomaly_score, 2),
                "freshness": round(freshness_score, 2),
                "consistency": round(consistency_score, 2),
                "trend_stability": round(trend_score, 2)
            },
            "rating": "Excellent" if overall >= 80 else "Good" if overall >= 60 else "Fair" if overall >= 40 else "Poor"
        }


# ============================================================================
# 6. ANALYTICS ENGINE (ORCHESTRATOR)
# ============================================================================

class AnalyticsEngine:
    """Orchestrates all analytics operations"""
    
    def __init__(self):
        self.forecaster = SimpleARIMA(p=2, d=1, q=1)
        self.anomaly_detector = IsolationForestAnomalyDetector()
        self.alert_system = AlertSystem()
        self.scorer = PerformanceScorer()
        
        logger.info("Phase 4 Analytics Engine initialized")
    
    def analyze_indicator(
        self,
        indicator: str,
        records: List[Dict[str, Any]],
        forecast_steps: int = 10
    ) -> Dict[str, Any]:
        """Comprehensive analysis of indicator"""
        
        try:
            # Sort by time
            sorted_records = sorted(
                records,
                key=lambda r: r.get("fetched_at", ""),
                reverse=True
            )
            
            # Extract values
            values = [
                r.get("value", 0) for r in sorted_records
                if isinstance(r.get("value"), (int, float))
            ]
            
            if not values:
                return {"status": "error", "message": "No numeric values"}
            
            # Forecasting
            self.forecaster.fit(values)
            forecasts = self.forecaster.forecast(forecast_steps)
            lower, upper = self.forecaster.get_confidence_interval(forecasts)
            
            # Trend analysis
            trend = TrendAnalyzer.analyze(values)
            
            # Anomaly detection
            self.anomaly_detector.fit(sorted_records)
            
            # Alerts
            alerts = []
            for record in sorted_records[:5]:  # Recent records
                alerts.extend(self.alert_system.evaluate_record(record))
            
            # Performance scoring
            performance = self.scorer.score(sorted_records)
            
            return {
                "status": "success",
                "indicator": indicator,
                "forecast": {
                    "values": [round(v, 2) for v in forecasts],
                    "lower_bound": [round(v, 2) for v in lower],
                    "upper_bound": [round(v, 2) for v in upper],
                    "steps": forecast_steps
                },
                "trend": {
                    "direction": trend.direction,
                    "velocity": round(trend.velocity, 4),
                    "strength": round(trend.strength, 2),
                    "forecast_next": round(trend.forecast_next, 2)
                },
                "alerts": [
                    {
                        "id": a.id,
                        "type": a.type,
                        "severity": a.severity,
                        "message": a.message
                    }
                    for a in alerts[:5]
                ],
                "performance": performance,
                "data_points": len(sorted_records),
                "timestamp": datetime.now().isoformat()
            }
        
        except Exception as e:
            logger.error(f"Error analyzing indicator {indicator}: {e}")
            return {
                "status": "error",
                "indicator": indicator,
                "message": str(e)
            }
    
    def benchmark_ministry(self, ministry: str, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Compare ministry against peers"""
        
        try:
            # Group by indicator
            by_indicator = {}
            for record in records:
                if record.get("ministry") == ministry:
                    indicator = record.get("indicator")
                    if indicator not in by_indicator:
                        by_indicator[indicator] = []
                    by_indicator[indicator].append(record)
            
            # Score each indicator
            scores = {}
            for indicator, indicator_records in by_indicator.items():
                performance = self.scorer.score(indicator_records)
                scores[indicator] = performance["overall_score"]
            
            avg_score = np.mean(list(scores.values())) if scores else 0
            
            return {
                "status": "success",
                "ministry": ministry,
                "overall_score": round(avg_score, 2),
                "indicator_scores": {k: round(v, 2) for k, v in scores.items()},
                "ranking": "Top quartile" if avg_score >= 75 else "Above average" if avg_score >= 50 else "Below average"
            }
        
        except Exception as e:
            logger.error(f"Error benchmarking ministry {ministry}: {e}")
            return {
                "status": "error",
                "ministry": ministry,
                "message": str(e)
            }
    
    def get_alert_summary(self) -> Dict[str, Any]:
        """Get current alert summary"""
        return self.alert_system.get_alert_summary()


# ============================================================================
# USAGE EXAMPLE
# ============================================================================

if __name__ == "__main__":
    # Initialize engine
    engine = AnalyticsEngine()
    
    # Sample data
    sample_records = [
        {
            "indicator": "healthcare_coverage",
            "value": 85.5,
            "z_score": 0.5,
            "anomaly_flag": False,
            "missing_data_flag": False,
            "ministry": "Ministry of Health",
            "locality": "Harare",
            "fetched_at": datetime.now().isoformat(),
            "space_time_key": "health|harare|2024-q1|2024-01-01"
        },
        {
            "indicator": "healthcare_coverage",
            "value": 86.0,
            "z_score": 0.6,
            "anomaly_flag": False,
            "missing_data_flag": False,
            "ministry": "Ministry of Health",
            "locality": "Harare",
            "fetched_at": (datetime.now() - timedelta(days=7)).isoformat(),
            "space_time_key": "health|harare|2024-q1|2024-01-08"
        },
        {
            "indicator": "healthcare_coverage",
            "value": 125.0,  # Anomaly
            "z_score": 2.8,
            "anomaly_flag": True,
            "missing_data_flag": False,
            "ministry": "Ministry of Health",
            "locality": "Harare",
            "fetched_at": (datetime.now() - timedelta(days=14)).isoformat(),
            "space_time_key": "health|harare|2024-q1|2024-01-15"
        },
    ]
    
    # Analyze
    analysis = engine.analyze_indicator("healthcare_coverage", sample_records)
    print(f"Analysis:\n{json.dumps(analysis, indent=2, default=str)}")
    
    # Benchmark
    benchmark = engine.benchmark_ministry("Ministry of Health", sample_records)
    print(f"\nBenchmark:\n{json.dumps(benchmark, indent=2)}")
    
    # Alerts
    alert_summary = engine.get_alert_summary()
    print(f"\nAlert Summary:\n{json.dumps(alert_summary, indent=2, default=str)}")
    
    print("\n✅ Phase 4 Analytics Engine ready")


import json
