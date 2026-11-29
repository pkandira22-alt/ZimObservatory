import json
import asyncio
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import URLError

import epu_telemetry as epu
import kuvhura_social_telemetry_pipeline as publisher
import stream_server


class EpuSampleTests(unittest.TestCase):
    def test_intersection_and_sample_counts(self):
        entries = [
            {"source": "Herald.co.zw", "published": "2026-11-02T10:00:00Z",
             "text": "RBZ inflation risks"},
            {"source": "The Herald", "published": "2026-11-03T10:00:00Z",
             "text": "Football fixtures"},
            {"source": "NewsDay", "published": "invalid", "text": "budget economy crisis"},
            {"source": "Not The Herald", "published": "2026-11-03T10:00:00Z",
             "text": "budget economy crisis"},
        ]
        self.assertEqual(epu.sample_count_rows(entries), [["2026-11", 1, 2, 0, 0, 0, 0]])
        self.assertFalse(epu.is_epu_article("inflation risk"))
        self.assertTrue(epu.is_epu_article("S.I. 60 creates uncertainty over market liquidity"))

    def test_calibration_excludes_missing_outlets_and_requires_three_calendar_months(self):
        rows = [
            ["2026-01", 1, 4, 0, 0, 0, 0],
            ["2026-02", 2, 4, 0, 0, 0, 0],
            ["2026-03", 3, 4, 0, 0, 0, 0],
            ["2026-05", 4, 4, 0, 0, 0, 0],
        ]
        result = epu.compute_sample_series(rows)
        self.assertEqual([r["epu_value"] for r in result], [40.0, 80.0, 120.0, 160.0])
        self.assertEqual([r["epu_3m_ma"] for r in result], [None, None, 80.0, None])
        self.assertIsNone(epu.compute_sample_series([rows[0]])[0]["epu_value"])

    def test_invalid_or_duplicate_sheet_rows_are_rejected(self):
        with self.assertRaises(ValueError):
            epu.compute_sample_series([["2026-01", 2, 1, 0, 0, 0, 0]])
        with self.assertRaises(ValueError):
            epu.compute_sample_series([["2026-01", 0, 1, 0, 0, 0, 0]] * 2)

    @patch.object(stream_server.urllib.request, "urlopen")
    def test_loads_shared_sheet_samples_for_api(self, mock_urlopen):
        headers = ["Period (Month)", "EPU (C_1)", "Total (N_1)", "EPU (C_2)",
                   "Total (N_2)", "EPU (C_3)", "Total (N_3)", "Sample Updated At",
                   "Methodology Version"]
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({
            "epuSample": {"headers": headers, "rows": [
                ["2026-11", 1, 2, 0, 0, 0, 0, "2026-11-29T12:00:00Z", epu.METHODOLOGY_VERSION]
            ]}
        }).encode()
        mock_urlopen.return_value = response
        with patch.dict("os.environ", {"GOOGLE_SHEETS_WEB_APP_URL": "https://example.test/exec"}):
            result = stream_server.load_epu_sample()
        self.assertTrue(result["available"])
        self.assertEqual(result["series"][0]["counts"]["The Herald"], {"epu": 1, "total": 2})
        self.assertIsNone(result["series"][0]["epu_value"])
        self.assertEqual(result["updated_at"], "2026-11-29T12:00:00Z")

    def test_missing_sheet_configuration_is_explicit(self):
        with patch.dict("os.environ", {"GOOGLE_SHEETS_WEB_APP_URL": ""}):
            with self.assertRaisesRegex(RuntimeError, "not configured"):
                stream_server.load_epu_sample()

    def test_api_exposes_sample_and_configuration_failure_with_cors(self):
        sample = {"type": "epu_rss_sample", "available": True, "series": []}
        with patch.object(stream_server, "load_epu_sample", return_value=sample):
            response = asyncio.run(stream_server.epu_sample_endpoint(None))
        self.assertEqual(response.status, 200)
        self.assertEqual(response.headers["Access-Control-Allow-Origin"], "*")
        self.assertEqual(json.loads(response.body), sample)
        with patch.object(stream_server, "load_epu_sample", side_effect=RuntimeError("not configured")):
            response = asyncio.run(stream_server.epu_sample_endpoint(None))
        self.assertEqual(response.status, 503)
        self.assertEqual(json.loads(response.body)["error"], "not configured")

    @patch.object(publisher.urllib.request, "urlopen")
    def test_old_sheet_bridge_cannot_silently_discard_epu_samples(self, mock_urlopen):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"status":"success"}'
        mock_urlopen.return_value = response
        with self.assertRaisesRegex(RuntimeError, "did not confirm"):
            publisher.publish([], "https://example.test/exec", "test-token",
                              epu_rows=[["2026-11", 1, 1, 0, 0, 0, 0]])

    def test_publisher_omits_epu_update_for_partial_feed_failure(self):
        entry = {"source": "Herald", "published": "2026-11-02T10:00:00Z",
                 "text": "Zimbabwe RBZ inflation risks", "link": "https://example.test/a"}
        responses = [[entry], URLError("unavailable"), [], []]
        with patch.dict("os.environ", {"GOOGLE_SHEETS_WEB_APP_URL": "https://example.test",
                                      "GOOGLE_SHEETS_WEB_APP_TOKEN": "test-token"}):
            with patch.object(publisher, "fetch_feed", side_effect=responses), \
                    patch.object(publisher, "publish") as publish:
                publisher.main()
        self.assertIsNone(publish.call_args.kwargs["epu_rows"])

    def test_publisher_sends_sample_counts_after_complete_fetch(self):
        entry = {"source": "Herald", "published": "2026-11-02T10:00:00Z",
                 "text": "Zimbabwe RBZ inflation risks", "link": "https://example.test/a"}
        with patch.dict("os.environ", {"GOOGLE_SHEETS_WEB_APP_URL": "https://example.test",
                                      "GOOGLE_SHEETS_WEB_APP_TOKEN": "test-token"}):
            with patch.object(publisher, "fetch_feed", side_effect=[[entry], [entry], [], []]), \
                    patch.object(publisher, "publish") as publish:
                publisher.main()
        self.assertEqual(publish.call_args.kwargs["epu_rows"], [["2026-11", 1, 1, 0, 0, 0, 0]])


if __name__ == "__main__":
    unittest.main()
