import os
import tempfile
import unittest
from unittest.mock import patch

import matplotlib.pyplot as plt

from scripts import kuvhura_orchestrator
from scripts import generate_telemetry_visualizations as visualizations


class TelemetryVisualizationTests(unittest.TestCase):
    def test_render_all_generates_available_chart_files_with_nullable_data(self):
        cache = {
            "zimbabwe_epu": {
                "rows": [
                    {
                        "month": "2026-01",
                        "epu_index": None,
                        "epu_3m_ma": None,
                        "outlets": {"Herald": {"epu": 0}},
                    },
                    {
                        "month": "2026-02",
                        "epu_index": 82.0,
                        "epu_3m_ma": float("nan"),
                        "outlets": {"Herald": {"epu": 3}},
                    },
                ],
            },
            "regional_provincial_telemetry": [
                {
                    "province": "Manicaland",
                    "allocated_budget_usd": None,
                    "disbursed_actual_usd": None,
                    "execution_ratio": None,
                    "status": "no_reported_quantity",
                },
            ],
            "spatiotemporal_hotspots": [
                {"label": "Gold Output", "locality": "Midlands", "z_score": 2.2},
            ],
            "pipeline_health_telemetry": {
                "availability_percentage": 66.7,
                "execution_duration_seconds": 1.2,
                "overall_status": "degraded",
                "feed_details": {
                    "herald": {
                        "feed_id": "herald",
                        "latency_ms": 120.0,
                        "health_status": "healthy",
                        "status_code": 200,
                    },
                },
            },
        }

        with tempfile.TemporaryDirectory() as output_dir:
            generated = visualizations.render_all_visualizations(
                cache=cache,
                output_dir=output_dir,
            )
            self.assertEqual(len(generated), 4)
            self.assertTrue(all(os.path.isfile(path) for path in generated))

    def test_null_provincial_quantities_are_not_drawn_as_zero_bars(self):
        cache = {
            "regional_provincial_telemetry": [
                {
                    "province": "Manicaland",
                    "allocated_budget_usd": None,
                    "disbursed_actual_usd": None,
                    "execution_ratio": None,
                    "status": "no_reported_quantity",
                },
            ],
        }
        figures = []
        original_subplots = plt.subplots

        def capture_figure(*args, **kwargs):
            result = original_subplots(*args, **kwargs)
            figures.append(result)
            return result

        with tempfile.TemporaryDirectory() as output_dir:
            output_path = os.path.join(output_dir, "provincial.png")
            with patch.object(visualizations.plt, "subplots", side_effect=capture_figure):
                self.assertTrue(
                    visualizations.plot_provincial_devolution(cache, output_path)
                )

        self.assertEqual(len(figures), 1)
        self.assertEqual(len(figures[0][1].patches), 0)
        labels = [text.get_text() for text in figures[0][1].texts]
        self.assertIn("Awaiting Official Release / Null", labels)

    def test_unavailable_chart_data_removes_stale_output(self):
        with tempfile.TemporaryDirectory() as output_dir:
            stale_chart = os.path.join(output_dir, "epu_uncertainty_trend.png")
            with open(stale_chart, "w", encoding="utf-8") as chart_file:
                chart_file.write("stale")

            generated = visualizations.render_all_visualizations(
                cache={"zimbabwe_epu": {"rows": [
                    {"month": "2026-01", "epu_index": None},
                ]}},
                output_dir=output_dir,
            )

            self.assertEqual(generated, [])
            self.assertFalse(os.path.exists(stale_chart))

    def test_orchestrator_generates_charts_after_writing_cache(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            cache_path = os.path.join(temp_dir, "telemetry_cache.json")
            with (
                patch.object(kuvhura_orchestrator, "CACHE_PATH", cache_path),
                patch.object(kuvhura_orchestrator, "collect_extractive_and_spatial_records",
                             return_value=[]),
                patch.object(kuvhura_orchestrator, "collect_macro_fiscal_records",
                             return_value=[]),
                patch.object(kuvhura_orchestrator, "collect_legislative_records",
                             return_value=[]),
                patch.object(kuvhura_orchestrator, "collect_epu_articles",
                             return_value=([], [])),
                patch.object(kuvhura_orchestrator, "compute_baker_bloom_davis_epu",
                             return_value=([], {"rows": []})),
                patch.object(kuvhura_orchestrator, "collect_component_9_all_ministries",
                             return_value={"records": [], "composite_friction_score": 0}),
                patch.object(kuvhura_orchestrator, "sync_to_google_sheets",
                             return_value=(False, "disabled")),
                patch.object(
                    visualizations,
                    "render_all_visualizations",
                    side_effect=lambda **kwargs: (
                        ["data/charts/epu_uncertainty_trend.png"]
                        if os.path.isfile(cache_path)
                        else self.fail("Charts were generated before the cache write")
                    ),
                ) as render,
            ):
                result = kuvhura_orchestrator.run_orchestration_cycle()

            render.assert_called_once()
            self.assertTrue(os.path.isfile(cache_path))
            self.assertEqual(
                result["charts_generated"],
                ["data/charts/epu_uncertainty_trend.png"],
            )


if __name__ == "__main__":
    unittest.main()
