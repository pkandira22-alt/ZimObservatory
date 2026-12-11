import unittest

import numpy as np
import pandas as pd

from kuvhura_causal_engine import (
    CausalRelationship,
    DataReadinessConfig,
    KuvhuraCausalEngine,
    _month_sequence,
    _to_yyyymm,
    prepare_and_audit_step1,
    run_kuvhura_pipeline,
)


class TestPeriodAlignment(unittest.TestCase):
    def test_parses_valid_months_and_preserves_invalid_values(self):
        values = pd.Series(
            ["2026-07", "2026-08-15", 202612, 202613, 202607.5, None]
        )

        parsed = _to_yyyymm(values)
        self.assertEqual(parsed.iloc[:3].tolist(), [202607.0, 202608.0, 202612.0])
        self.assertTrue(parsed.iloc[3:6].isna().all())

    def test_month_sequence_is_continuous_across_year_boundary(self):
        sequence = _month_sequence(pd.Series([202612.0, 202701.0]))

        self.assertEqual(sequence.iloc[1] - sequence.iloc[0], 1)

    def test_readiness_gates_low_counts_and_preserves_nulls(self):
        raw = pd.DataFrame(
            {
                "sector_id": ["a", "a", "b", "b"],
                "obs_date": ["2026-06-15", "2026-07-15", "invalid", "2026-08-01"],
                "survey_n": [5, 4, 10, None],
                "survey_value": [1.0, 2.0, 3.0, 4.0],
                "phi_adj": [0.2, 0.3, 0.4, 0.5],
            }
        )
        aligned, report = prepare_and_audit_step1(
            raw,
            DataReadinessConfig(
                survey_gated_cols=("survey_value",),
                composite_ratio_cols=("phi_adj",),
            ),
        )

        self.assertEqual(
            aligned["period"].iloc[[0, 1, 3]].tolist(), [202606, 202607, 202608]
        )
        self.assertTrue(pd.isna(aligned.loc[2, "period"]))
        self.assertEqual(aligned["survey_value"].iloc[[0, 2]].tolist(), [1.0, 3.0])
        self.assertTrue(aligned["survey_value"].iloc[[1, 3]].isna().all())
        self.assertTrue(np.isnan(aligned.loc[2, "month_seq"]))
        self.assertEqual(report["survey_rows_gated_to_nan"], {"survey_value": 2})
        self.assertEqual(report["unaligned_or_null_periods"], 1)


class TestRelationshipRegistry(unittest.TestCase):
    def test_rejects_overlapping_dag_roles(self):
        engine = KuvhuraCausalEngine()

        with self.assertRaisesRegex(ValueError, "Invalid DAG roles"):
            engine.register(
                CausalRelationship(
                    edge_id="bad-edge",
                    treatment_col="treated",
                    outcome_col="outcome",
                    confounders=("size",),
                    mediators=("size",),
                )
            )

    def test_rejects_duplicate_edge_ids(self):
        edge = CausalRelationship("edge", "treated", "outcome")
        engine = KuvhuraCausalEngine().register(edge)

        with self.assertRaisesRegex(ValueError, "Duplicate edge_id"):
            engine.register(edge)

    def test_panel_audit_reports_balance_nulls_missing_columns_and_proxies(self):
        engine = KuvhuraCausalEngine().register(
            CausalRelationship(
                edge_id="edge",
                treatment_col="treated",
                outcome_col="outcome_est",
                confounders=("size",),
            )
        )
        panel = pd.DataFrame(
            {
                "sector_id": ["a", "a", "b", "b"],
                "period": [202601, 202602, 202601, 202602],
                "treated": [0, 0, 1, 1],
                "outcome_est": [1.0, np.nan, 2.0, 3.0],
                "proxy_score": [0.1, 0.2, 0.3, 0.4],
            }
        )

        audit = engine.audit_panel(panel)

        self.assertTrue(audit["is_balanced_panel"])
        self.assertEqual(audit["n_units"], 2)
        self.assertEqual(audit["n_periods"], 2)
        self.assertEqual(
            audit["missing_required_cols"],
            ["first_treat_period", "post_shock", "size"],
        )
        self.assertEqual(audit["null_share_by_col"]["outcome_est"], 0.25)
        self.assertEqual(audit["estimated_proxy_cols"], ["outcome_est", "proxy_score"])

    def test_panel_audit_handles_missing_unit_and_time_columns(self):
        engine = KuvhuraCausalEngine()

        audit = engine.audit_panel(pd.DataFrame({"value": [1, np.nan]}))
        run = engine.run_all(pd.DataFrame({"value": [1, np.nan]}))

        self.assertFalse(audit["is_balanced_panel"])
        self.assertEqual(audit["n_units"], 0)
        self.assertEqual(audit["n_periods"], 0)
        self.assertEqual(audit["missing_required_cols"], ["period", "sector_id"])
        self.assertEqual(run["_panel_audit"], audit)
        self.assertEqual(run["edges"], {})

    def test_panel_audit_rejects_missing_periods_and_duplicate_pairs(self):
        engine = KuvhuraCausalEngine()
        missing_period = pd.DataFrame(
            {
                "sector_id": ["a", "a", "b", "b"],
                "period": [1, 2, 1, np.nan],
            }
        )
        duplicate_pair = pd.DataFrame(
            {
                "sector_id": ["a", "a", "b", "b"],
                "period": [1, 1, 1, 2],
            }
        )

        self.assertFalse(engine.audit_panel(missing_period)["is_balanced_panel"])
        self.assertFalse(engine.audit_panel(duplicate_pair)["is_balanced_panel"])

    def test_pipeline_returns_audit_separate_from_edge_results(self):
        result = run_kuvhura_pipeline(
            pd.DataFrame({"sector_id": ["a"], "obs_date": ["2026-07-15"]}),
            DataReadinessConfig(),
            KuvhuraCausalEngine(),
        )

        self.assertIn("panel_audit", result)
        self.assertEqual(result["causal_edges"], {})


class TestEventStudy(unittest.TestCase):
    def test_estimates_event_times_across_calendar_year_boundary(self):
        rows = []
        periods = [202610, 202611, 202612, 202701, 202702, 202703]
        for unit in range(8):
            cohort = 202701 if unit < 4 else 0
            for index, period in enumerate(periods):
                event_time = index - 3 if cohort else None
                effect = (
                    0.7 * event_time
                    if event_time is not None and event_time >= 0
                    else 0
                )
                rows.append(
                    {
                        "sector_id": f"s{unit}",
                        "period": period,
                        "treated": int(cohort > 0),
                        "first_treat_period": cohort,
                        "post_shock": int(period >= 202701),
                        "outcome": unit * 0.2 + index * 0.1 + effect,
                    }
                )
        panel = pd.DataFrame(rows)
        edge = CausalRelationship(
            edge_id="treatment-to-outcome",
            treatment_col="treated",
            outcome_col="outcome",
            estimator="event_study",
        )

        result = KuvhuraCausalEngine().estimate_edge(
            panel,
            edge,
            rel_leads=(-2,),
            rel_lags=(0, 1),
        )

        self.assertIn("rel_k_m2", result["event_study_params"])
        self.assertIn("rel_k_0", result["event_study_params"])
        self.assertIn("rel_k_1", result["event_study_params"])
        self.assertNotIn("rel_k_89", result["event_study_params"])

    def test_rejects_treated_rows_with_invalid_cohorts(self):
        panel = pd.DataFrame(
            {
                "sector_id": ["a"],
                "period": [202607],
                "treated": [1],
                "first_treat_period": [202613],
                "post_shock": [1],
                "outcome": [1.0],
            }
        )

        with self.assertRaisesRegex(ValueError, "valid YYYYMM values"):
            KuvhuraCausalEngine().estimate_edge(
                panel,
                CausalRelationship("invalid-cohort", "treated", "outcome"),
            )

    def test_staggered_did_and_honest_did_results(self):
        periods = [202610, 202611, 202612, 202701, 202702, 202703]
        rows = []
        for unit in range(12):
            cohort = 202701 if unit < 6 else 0
            for index, period in enumerate(periods):
                event_time = index - 3 if cohort else None
                effect = (
                    0.4 * event_time
                    if event_time is not None and event_time >= 0
                    else 0
                )
                rows.append(
                    {
                        "sector_id": f"s{unit}",
                        "period": period,
                        "treated": int(cohort > 0),
                        "first_treat_period": cohort,
                        "post_shock": int(period >= 202701),
                        "outcome": unit * 0.15 + index * 0.2 + effect,
                    }
                )

        result = KuvhuraCausalEngine().estimate_edge(
            pd.DataFrame(rows),
            CausalRelationship("staggered", "treated", "outcome"),
            rel_leads=(-2,),
            rel_lags=(0, 1),
        )

        self.assertIsNotNone(result["cs_event_agg"])
        self.assertTrue(result["honest_did_grid"])

    def test_sdid_uses_assignment_and_runs_time_placebo(self):
        periods = [
            202601,
            202602,
            202603,
            202604,
            202605,
            202606,
            202607,
            202608,
        ]
        rows = []
        for unit in range(10):
            treated = int(unit < 4)
            for index, period in enumerate(periods):
                post = int(period >= 202607)
                rows.append(
                    {
                        "sector_id": f"s{unit}",
                        "period": period,
                        "treated": treated,
                        "first_treat_period": 202607 if treated else 0,
                        "post_shock": post,
                        "outcome": unit * 0.1
                        + index * 0.2
                        + treated * post * 0.8,
                    }
                )

        result = KuvhuraCausalEngine(
            default_post_periods=(202607, 202608)
        ).estimate_edge(
            pd.DataFrame(rows),
            CausalRelationship(
                "sdid",
                "treated",
                "outcome",
                estimator="sdid",
            ),
            rel_leads=(-3, -2),
            rel_lags=(0, 1),
        )

        self.assertIsNotNone(result["sdid_summary"])
        self.assertIsNotNone(result["in_time_placebo_summary"])


if __name__ == "__main__":
    unittest.main()
