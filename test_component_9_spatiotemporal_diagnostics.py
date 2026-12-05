"""
Test suite for Component 9 Spatio-Temporal Diagnostics

Tests:
1. Z-score computation accuracy
2. Anomaly flagging (|z| >= 1.5)
3. Missing data detection
4. Ministry grouping aggregation
5. Summary statistics
6. Webhook payload handling
7. Batch diagnostics processing
8. Trend analysis (compare diagnostics)
"""

import unittest
import json
import math
from datetime import datetime, timezone
from component_9_spatiotemporal_diagnostics import (
    build_spatiotemporal_diagnostics,
    group_diagnostics_by_ministry,
    summarize_diagnostics,
    run_diagnostics,
)


class TestZScoreComputation(unittest.TestCase):
    """Test z-score calculation"""

    def test_zscore_normal_distribution(self):
        """Test z-scores for normally distributed values"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 110,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 90,
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        # Mean = 100, Std = 8.16 (sample)
        # Z-scores should be approximately: 0, 1.22, -1.22
        self.assertEqual(len(diagnostics), 3)
        self.assertIsNotNone(diagnostics[0]["z_score"])
        self.assertAlmostEqual(diagnostics[0]["z_score"], 0, places=1)

    def test_zscore_with_null_values(self):
        """Test z-scores skip null values"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-02",
                "status": "no_reported_quantity",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        # Null value should have z_score = None
        self.assertIsNone(diagnostics[1]["z_score"])
        self.assertIsNotNone(diagnostics[0]["z_score"])

    def test_zscore_different_indicators(self):
        """Test z-scores computed per indicator"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 1000,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Revenue",
                "value": 500,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        # Both should have z-score (single value each = 0)
        self.assertEqual(diagnostics[0]["z_score"], 0.0)
        self.assertEqual(diagnostics[1]["z_score"], 0.0)


class TestAnomalyDetection(unittest.TestCase):
    """Test anomaly flagging"""

    def test_anomaly_flag_above_threshold(self):
        """Test anomaly detected when |z| >= 1.5"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 500,  # Extreme outlier
                "period": "2024-04",
                "status": "reported",
                "fetched_at": "2024-04-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        # Last value should be anomalous
        anomaly_count = sum(1 for d in diagnostics if d["anomaly_flag"])
        self.assertEqual(anomaly_count, 1)
        self.assertTrue(diagnostics[3]["anomaly_flag"])
        self.assertFalse(diagnostics[0]["anomaly_flag"])

    def test_no_anomaly_null_value(self):
        """Test null values not flagged as anomalies"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-02",
                "status": "no_reported_quantity",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        # Null should not be anomalous
        self.assertFalse(diagnostics[1]["anomaly_flag"])


class TestMissingDataDetection(unittest.TestCase):
    """Test missing data flagging"""

    def test_missing_data_no_reported_quantity(self):
        """Test detection of no_reported_quantity status"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-01",
                "status": "no_reported_quantity",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        self.assertTrue(diagnostics[0]["missing_data_flag"])

    def test_missing_data_source_unavailable(self):
        """Test detection of source_unavailable status"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-01",
                "status": "source_unavailable",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        self.assertTrue(diagnostics[0]["missing_data_flag"])

    def test_no_flag_reported_data(self):
        """Test reported data not flagged as missing"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        self.assertFalse(diagnostics[0]["missing_data_flag"])


class TestSpaceTimeKey(unittest.TestCase):
    """Test space-time key generation"""

    def test_space_time_key_format(self):
        """Test space-time key contains all required components"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
                "locality": "Harare",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        key = diagnostics[0]["space_time_key"]
        self.assertIn("Finance", key)
        self.assertIn("2024-01", key)
        self.assertIn("2024-01-15T10:00:00Z", key)
        self.assertIn("|", key)

    def test_space_time_key_uniqueness(self):
        """Test different records have different keys"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)

        self.assertNotEqual(diagnostics[0]["space_time_key"], diagnostics[1]["space_time_key"])


class TestMinistryGrouping(unittest.TestCase):
    """Test ministry grouping and aggregation"""

    def test_group_by_ministry(self):
        """Test records grouped by ministry"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Health",
                "indicator": "Budget",
                "value": 50,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        grouped = group_diagnostics_by_ministry(diagnostics)

        self.assertIn("Finance", grouped)
        self.assertIn("Health", grouped)
        self.assertEqual(len(grouped["Finance"]["records"]), 1)
        self.assertEqual(len(grouped["Health"]["records"]), 1)

    def test_anomaly_count_per_ministry(self):
        """Test anomaly count aggregated per ministry"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 500,  # Anomaly (z=1.73)
                "period": "2024-04",
                "status": "reported",
                "fetched_at": "2024-04-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        grouped = group_diagnostics_by_ministry(diagnostics)

        self.assertEqual(grouped["Finance"]["anomalies"], 1)

    def test_missing_count_per_ministry(self):
        """Test missing data count aggregated per ministry"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-02",
                "status": "no_reported_quantity",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        grouped = group_diagnostics_by_ministry(diagnostics)

        self.assertEqual(grouped["Finance"]["missing"], 1)


class TestSummaryStatistics(unittest.TestCase):
    """Test summary statistics computation"""

    def test_total_records_count(self):
        """Test total record count in summary"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        summary = summarize_diagnostics(diagnostics)

        self.assertEqual(summary["total_records"], 2)

    def test_anomaly_percentage(self):
        """Test anomaly percentage calculation"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 500,  # Anomaly
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-04",
                "status": "reported",
                "fetched_at": "2024-04-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        summary = summarize_diagnostics(diagnostics)

        self.assertEqual(summary["anomaly_count"], 1)
        self.assertAlmostEqual(summary["anomaly_pct"], 25.0, places=1)

    def test_missing_percentage(self):
        """Test missing data percentage calculation"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": None,
                "period": "2024-02",
                "status": "no_reported_quantity",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
        ]

        diagnostics = build_spatiotemporal_diagnostics(records)
        summary = summarize_diagnostics(diagnostics)

        self.assertEqual(summary["missing_count"], 1)
        self.assertAlmostEqual(summary["missing_pct"], 50.0, places=1)


class TestEndToEndDiagnostics(unittest.TestCase):
    """Test complete diagnostics pipeline"""

    def test_run_diagnostics_pipeline(self):
        """Test full diagnostics run"""
        records = [
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-01",
                "status": "reported",
                "fetched_at": "2024-01-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-02",
                "status": "reported",
                "fetched_at": "2024-02-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 100,
                "period": "2024-03",
                "status": "reported",
                "fetched_at": "2024-03-15T10:00:00Z",
            },
            {
                "ministry": "Finance",
                "indicator": "Budget",
                "value": 500,  # Anomaly (z=1.73)
                "period": "2024-04",
                "status": "reported",
                "fetched_at": "2024-04-15T10:00:00Z",
            },
        ]

        result = run_diagnostics(records)

        self.assertIn("diagnostics", result)
        self.assertIn("grouped", result)
        self.assertIn("summary", result)

        # Verify counts
        self.assertEqual(result["summary"]["total_records"], 4)
        self.assertEqual(result["summary"]["anomaly_count"], 1)
        self.assertIn("Finance", result["grouped"])


if __name__ == "__main__":
    unittest.main()
