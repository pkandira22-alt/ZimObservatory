import json
import asyncio
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import urllib.parse
from unittest.mock import MagicMock, patch

import epu_telemetry as epu
import epu_collector as collector
import stream_server


def sample_row(month, *counts):
    return [month, *counts] + [0] * (2 * len(epu.SOURCES) - len(counts))


class EpuSampleTests(unittest.TestCase):
    def test_keyword_intersection(self):
        self.assertFalse(epu.is_epu_article("inflation risk"))
        self.assertTrue(epu.is_epu_article("S.I. 60 creates uncertainty over market liquidity"))

    def test_calibration_excludes_missing_outlets_and_requires_three_calendar_months(self):
        rows = [
            sample_row("2026-01", 1, 4),
            sample_row("2026-02", 2, 4),
            sample_row("2026-03", 3, 4),
            sample_row("2026-05", 4, 4),
        ]
        result = epu.compute_sample_series(rows)
        self.assertEqual([r["epu_value"] for r in result], [40.0, 80.0, 120.0, 160.0])
        self.assertEqual([r["alert_flag"] for r in result],
                         ["NORMAL", "NORMAL", "HIGH_UNCERTAINTY", "HIGH_UNCERTAINTY"])
        self.assertEqual([r["regime"] for r in result],
                         ["BASELINE_OR_MODERATE", "BASELINE_OR_MODERATE",
                          "ELEVATED_UNCERTAINTY", "ELEVATED_UNCERTAINTY"])
        self.assertEqual([r["epu_3m_ma"] for r in result], [None, None, 80.0, None])
        unavailable = epu.compute_sample_series([rows[0]])[0]
        self.assertIsNone(unavailable["epu_value"])
        self.assertEqual(unavailable["alert_flag"], "UNAVAILABLE")
        self.assertEqual(unavailable["regime"], "UNAVAILABLE")

    def test_regime_uses_current_value_before_moving_average(self):
        rows = [
            {"epu_value": 120, "epu_3m_ma": 130},
            {"epu_value": 119, "epu_3m_ma": 120},
            {"epu_value": 119, "epu_3m_ma": None},
            {"epu_value": None, "epu_3m_ma": None},
        ]
        epu.classify_regime_and_sensitivity(rows)
        self.assertEqual([row["regime"] for row in rows],
                         ["ELEVATED_UNCERTAINTY", "SUSTAINED_PRESSURE",
                          "BASELINE_OR_MODERATE", "UNAVAILABLE"])

    def test_invalid_or_duplicate_sheet_rows_are_rejected(self):
        with self.assertRaises(ValueError):
            epu.compute_sample_series([sample_row("2026-01", 2, 1)])
        with self.assertRaises(ValueError):
            epu.compute_sample_series([sample_row("2026-01", 0, 1)] * 2)
        with self.assertRaises(ValueError):
            epu.compute_sample_series([["2026-01", 0, 1, 0, 0, 0, 0]])

    def test_seven_outlet_counts_and_missing_months_are_distinct(self):
        rows = [
            sample_row("2026-01", 1, 2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
            sample_row("2026-02", 0, 2, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
        ]
        result = epu.compute_sample_series(rows)
        self.assertEqual(len(result[0]["counts"]), 7)
        self.assertEqual(result[0]["counts"]["The Chronicle"], {"epu": 0, "total": 2})
        self.assertEqual(result[0]["counts"]["Zimbabwe Independent"], {"epu": 0, "total": 0})
        self.assertEqual([item["epu_value"] for item in result], [100.0, 100.0])

    def test_collector_accumulates_deduplicates_and_preserves_partial_outages(self):
        rss = b"""<rss><channel><item><title>RBZ inflation risks</title>
          <link>https://www.herald.co.zw/example</link>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
          <description>Budget market uncertainty</description></item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory,
                                        "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss), \
                        patch.object(collector.urllib.request, "build_opener") as opener:
                    collector.collect_once()
                    collector.collect_once()
                    opener.assert_not_called()
                result, rows = collector.load_archive()
                self.assertEqual(rows, [sample_row("2026-11", 1, 1)])
                self.assertEqual(result["series"][0]["counts"]["The Herald"]["total"], 1)
                self.assertIsNone(result["series"][0]["epu_value"])
                with sqlite3.connect(collector.archive_path()) as db:
                    audit = db.execute(
                        "SELECT source, month, scoring_scope, origin_type, is_epu FROM article_audit"
                    ).fetchall()
                self.assertEqual(audit, [("The Herald", "2026-11", "title_and_snippet", "direct_rss", 1)])
                self.assertEqual(result["audit_summary"], [{
                    "period": "2026-11", "source": "The Herald",
                    "scoring_scope": "title_and_snippet", "origin_type": "direct_rss",
                    "is_epu": True, "count": 1,
                }])
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", side_effect=OSError("offline")):
                    collector.collect_once()
                result, rows_after = collector.load_archive()
                self.assertEqual(rows_after, rows)
                self.assertFalse(result["collection"]["sources"]["The Herald"]["available"])

    def test_audit_records_google_origin_and_full_article_scope(self):
        empty = b"<rss><channel></channel></rss>"
        fallback = b"""<rss><channel><item><title>Budget inflation risk</title>
          <link>https://news.google.com/article</link><source>Herald.co.zw</source>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/empty",)}), \
                        patch.object(collector, "_read_url", side_effect=[empty, fallback]), \
                        patch.object(collector, "fetch_authorized_body", return_value="Full article"):
                    collector.collect_once()
                with sqlite3.connect(collector.archive_path()) as db:
                    audit = db.execute(
                        "SELECT scoring_scope, origin_type FROM article_audit"
                    ).fetchall()
                self.assertEqual(audit, [("full_article", "google_news_rss")])

    def test_audit_write_failure_rolls_back_article(self):
        rss = b"""<rss><channel><item><title>Budget inflation risk</title>
          <link>https://example.test/article</link>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with collector.connect_archive() as db:
                    db.execute("""CREATE TRIGGER reject_audit BEFORE INSERT ON article_audit
                                  BEGIN SELECT RAISE(ABORT, 'audit failed'); END""")
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss):
                    with self.assertRaisesRegex(sqlite3.IntegrityError, "audit failed"):
                        collector.collect_once()
                with sqlite3.connect(collector.archive_path()) as db:
                    self.assertEqual(db.execute("SELECT COUNT(*) FROM articles").fetchone()[0], 0)

    def test_sitemap_counts_month_matching_url_entries_and_surfaces_errors(self):
        sitemap = b"""<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url><loc>https://example.test/2026-11/one</loc></url>
          <url><loc>https://example.test/2026-10/two</loc></url>
        </urlset>"""
        with patch.object(collector, "_read_url", return_value=sitemap):
            self.assertEqual(collector.count_sitemap_urls("https://example.test/sitemap.xml", "2026-11"), 1)
            self.assertEqual(collector.count_sitemap_urls("https://example.test/sitemap.xml", "2026-12"), 0)
            with self.assertRaises(ValueError):
                collector.count_sitemap_urls("https://example.test/sitemap.xml", "2026-13")
        with patch.object(collector, "_read_url", return_value=b"<sitemapindex/>"):
            with self.assertRaises(ValueError):
                collector.count_sitemap_urls("https://example.test/sitemap.xml", "2026-11")
        with patch.object(collector, "_read_url", side_effect=OSError("offline")):
            with self.assertRaises(OSError):
                collector.count_sitemap_urls("https://example.test/sitemap.xml", "2026-11")

    def test_collector_handles_all_seven_outlets_and_legacy_archive(self):
        rss = b"""<rss><channel><item><title>Budget inflation risk</title>
          <link>https://example.test/article</link>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
          <description>News summary</description></item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss):
                    collector.collect_once()
                before, _ = collector.load_archive()
                self.assertEqual(before["series"][0]["counts"]["The Herald"]["total"], 1)
                self.assertEqual(before["series"][0]["counts"]["The Chronicle"]["total"], 0)
                with patch.object(collector, "_read_url", return_value=rss):
                    collector.collect_once()
                result, rows = collector.load_archive()
                self.assertEqual(rows, [sample_row("2026-11", *([1, 1] * 7))])
                self.assertEqual(result["sources"], list(epu.SOURCES))
                self.assertEqual(result["methodology_version"], "bbd_zw_v4_fulltext_fixed_base")

    def test_google_fallback_source_aliases_do_not_match_unrelated_outlets(self):
        self.assertEqual(epu.ALIASES["the chronicle"], "The Chronicle")
        self.assertEqual(epu.ALIASES["daily news"], "Daily News")
        self.assertEqual(epu.ALIASES["financial gazette"], "The Financial Gazette")
        self.assertEqual(epu.ALIASES["zimbabwe independent"], "Zimbabwe Independent")
        self.assertNotIn("the independent", epu.ALIASES)

    def test_empty_primary_feed_tries_fallback_without_misattributing_sources(self):
        empty = b"<rss><channel></channel></rss>"
        fallback = b"""<rss><channel><item><title>Budget inflation risk</title>
          <link>https://news.google.com/article</link><source>Herald.co.zw</source>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"The Chronicle": ("https://example.test/empty",)}), \
                        patch.object(collector, "_read_url", side_effect=[empty, fallback]) as fetch:
                    status = collector.collect_once()
                self.assertEqual(fetch.call_count, 2)
                self.assertEqual(status["The Chronicle"]["usable_items"], 0)
                self.assertEqual(collector.load_archive()[1], [])

    def test_missing_archive_configuration_is_explicit(self):
        with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": "", "EPU_SAMPLE_URL": ""}):
            with self.assertRaisesRegex(RuntimeError, "not configured"):
                stream_server.load_epu_sample()

    def test_forecast_reads_remote_backend_when_no_local_archive(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"type":"epu_rss_sample","series":[]}'
        with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": "", "EPU_SAMPLE_URL": "https://example.test/api/epu-sample"}):
            with patch.object(stream_server.urllib.request, "urlopen", return_value=response):
                self.assertEqual(stream_server.load_epu_sample()["series"], [])
                response.__enter__.return_value.read.return_value = b'{"series":[]}'
                with self.assertRaisesRegex(ValueError, "Invalid EPU sample"):
                    stream_server.load_epu_sample()

    def test_forecast_prefers_explicit_local_archive(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_SAMPLE_URL": "https://example.test/api/epu-sample"}):
                with patch.object(stream_server.urllib.request, "urlopen") as fetch:
                    sample = stream_server.load_epu_sample()
                fetch.assert_not_called()
                self.assertFalse(sample["available"])

    def test_collector_read_command_uses_configured_archive(self):
        with tempfile.TemporaryDirectory() as directory:
            env = {**os.environ, "EPU_ARCHIVE_DIR": directory}
            result = subprocess.run(
                [sys.executable, collector.__file__, "read"],
                env=env, capture_output=True, text=True, check=True,
            )
            sample = json.loads(result.stdout)
            self.assertEqual(sample["type"], "epu_rss_sample")
            self.assertFalse(sample["available"])
            self.assertTrue(os.path.isfile(os.path.join(directory, "epu_articles.sqlite3")))

    def test_full_text_is_never_fetched_without_authorization_or_against_robots(self):
        url = "https://www.herald.co.zw/example"
        with patch.object(collector.urllib.request, "build_opener") as build:
            self.assertIsNone(collector.fetch_authorized_body("The Herald", url, set()))
            build.assert_not_called()
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b"User-agent: *\nDisallow: /\n"
        opener = MagicMock()
        opener.open.return_value = response
        with patch.object(collector.urllib.request, "build_opener", return_value=opener):
            self.assertIsNone(collector.fetch_authorized_body("The Herald", url, {"herald.co.zw"}))
        self.assertEqual(opener.open.call_count, 1)
        self.assertFalse(collector._is_outlet_url("https://www.herald.co.zw:1234/article", "herald.co.zw"))
        self.assertFalse(collector._is_outlet_url("https://other.example/article", "herald.co.zw"))

    def test_authorized_full_text_respects_robots_and_ignores_navigation(self):
        robots = MagicMock()
        robots.__enter__.return_value.read.return_value = b"User-agent: *\nAllow: /\n"
        article = MagicMock()
        article.__enter__.return_value.read.return_value = (
            b"<html><nav><p>Navigation</p></nav><article><p>Economic policy risk.</p></article></html>"
        )
        opener = MagicMock()
        opener.open.side_effect = [robots, article]
        with patch.object(collector.urllib.request, "build_opener", return_value=opener):
            body = collector.fetch_authorized_body(
                "The Herald", "https://www.herald.co.zw/example", {"herald.co.zw"}
            )
        self.assertEqual(body, "Economic policy risk.")
        self.assertEqual(opener.open.call_count, 2)

    def test_non_feed_response_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "not an RSS or Atom"):
            collector._parse_outlet_feed(b"<html><body>blocked</body></html>")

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

    def test_sheet_failure_does_not_discard_archived_data(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}):
                with patch.object(collector, "collect_once", return_value={}), \
                        patch.object(collector, "sync_sheet", side_effect=RuntimeError("unavailable")):
                    collector.collect_and_sync()
                result, _ = collector.load_archive()
                self.assertEqual(result["sheet_sync"]["status"], "error")
                self.assertFalse(result["pipeline_health"]["sheet_sync_ok"])

    def test_completed_run_health_reports_unavailable_outlets_and_new_articles(self):
        statuses = {
            "The Herald": {"available": True, "articles_added": 2},
            "NewsDay": {"available": False, "articles_added": 0},
        }
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}):
                with patch.object(collector, "collect_once", return_value=statuses), \
                        patch.object(collector, "sync_sheet"), \
                        patch.object(collector.time, "monotonic", side_effect=[100, 103.127]):
                    collector.collect_and_sync()
                health = collector.load_archive()[0]["pipeline_health"]
        self.assertEqual(health["duration_sec"], 3.13)
        self.assertEqual(health["records_ingested"], 2)
        self.assertEqual(health["unavailable_feed_count"], 1)
        self.assertEqual(health["unavailable_feeds"], ["NewsDay"])
        self.assertTrue(health["sheet_sync_ok"])
        self.assertTrue(health["last_run_at"])

    def test_sheet_sync_requires_archive_acknowledgement(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"status":"success","epuRowsWritten":1}'
        rows = [sample_row("2026-11", 1, 2)]
        with patch.dict(os.environ, {"GOOGLE_SHEETS_WEB_APP_URL": "https://example.test/exec",
                                    "GOOGLE_SHEETS_WEB_APP_TOKEN": "test-token"}):
            with patch.object(collector.urllib.request, "urlopen", return_value=response) as urlopen:
                collector.sync_sheet(rows)
                payload = json.loads(urlopen.call_args.args[0].data)
                self.assertEqual(payload["type"], "epu_archive_v3")
                self.assertEqual(payload["rows"], rows)
                response.__enter__.return_value.read.return_value = b'{"status":"success"}'
                with self.assertRaisesRegex(RuntimeError, "did not confirm"):
                    collector.sync_sheet(rows)

    def test_content_encoded_and_min_period_filtering(self):
        rss = b"""<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
          <item>
            <title>Weekly update</title>
            <link>https://dailynews.co.zw/new-story</link>
            <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
            <description>Short summary.</description>
            <content:encoded><![CDATA[<p>RBZ monetary policy sparked inflation uncertainty across markets.</p>]]></content:encoded>
          </item>
          <item>
            <title>Old stray article</title>
            <link>https://dailynews.co.zw/old-story</link>
            <pubDate>Tue, 15 Jul 2014 10:00:00 GMT</pubDate>
            <description>RBZ inflation uncertainty.</description>
          </item>
        </channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"Daily News": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss):
                    collector.collect_once()
                result, rows = collector.load_archive()
        self.assertEqual([r[0] for r in rows], ["2026-11"])
        self.assertEqual(result["series"][0]["counts"]["Daily News"], {"epu": 1, "total": 1})
        self.assertEqual(epu.ALIASES["heraldonline.co.zw"], "The Herald")
        self.assertEqual(epu.ALIASES["newsday zimbabwe"], "NewsDay")
        self.assertEqual(epu.ALIASES["fingaz epaper"], "The Financial Gazette")

    def test_sheet_sync_records_sanitized_reason_and_supports_sync_token_alias(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = (
            b'{"status":"error","message":"Invalid telemetry rows"}'
        )
        rows = [sample_row("2026-11", 1, 2)]
        with patch.dict(os.environ, {
            "GOOGLE_SHEETS_WEB_APP_URL": ' "https://example.test/exec" ',
            "GOOGLE_SHEETS_WEB_APP_TOKEN": "",
            "SYNC_TOKEN": "super-secret-token",
        }):
            with patch.object(collector.urllib.request, "urlopen", return_value=response):
                with self.assertRaisesRegex(RuntimeError, "redeploy Apps Script"):
                    collector.sync_sheet(rows)
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {
                "EPU_ARCHIVE_DIR": directory,
                "GOOGLE_SHEETS_WEB_APP_TOKEN": "super-secret-token",
            }):
                with patch.object(collector, "collect_once", return_value={}), \
                        patch.object(
                            collector,
                            "sync_sheet",
                            side_effect=RuntimeError("Rejected super-secret-token at https://script.google.com/secret"),
                        ):
                    collector.collect_and_sync()
                result, _ = collector.load_archive()
        self.assertEqual(result["sheet_sync"]["status"], "error")
        self.assertIn("[REDACTED]", result["sheet_sync"]["error"])
        self.assertNotIn("super-secret-token", result["sheet_sync"]["error"])
        self.assertNotIn("script.google.com", result["sheet_sync"]["error"])

    def test_multi_host_full_text_authorization_and_backfill_rescores_archived_articles(self):
        rss = b"""<rss><channel><item>
          <title>Weekly update</title>
          <link>https://zimbabwe-independent.com/article/weekly-update/</link>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
          <description>Short teaser without keywords.</description>
        </item></channel></rss>"""
        full_body = (
            "The Reserve Bank of Zimbabwe monetary policy statement highlighted sharp inflation "
            "and currency exchange rate uncertainty across local markets and commercial banks."
        )
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"Zimbabwe Independent": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss):
                    collector.collect_once()
                before, _ = collector.load_archive()
                self.assertEqual(before["series"][0]["counts"]["Zimbabwe Independent"], {"epu": 0, "total": 1})
                self.assertFalse(before["full_text"]["enabled"])
                self.assertEqual(before["full_text"]["rss_only_count"], 1)
                self.assertEqual(before["full_text"]["full_article_count"], 0)

            with patch.dict(os.environ, {
                "EPU_ARCHIVE_DIR": directory,
                "EPU_FULL_TEXT_AUTHORIZED_HOSTS": "theindependent.co.zw",
                "EPU_FULL_TEXT_BACKFILL_LIMIT": "10",
            }):
                with patch.object(collector, "FEEDS", {"Zimbabwe Independent": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss), \
                        patch.object(collector, "fetch_authorized_body", return_value=full_body), \
                        patch.object(collector.time, "sleep"):
                    collector.collect_once()
                after, _ = collector.load_archive()
                self.assertEqual(after["series"][0]["counts"]["Zimbabwe Independent"], {"epu": 1, "total": 1})
                self.assertTrue(after["full_text"]["enabled"])
                self.assertEqual(after["full_text"]["full_article_count"], 1)
                self.assertEqual(after["full_text"]["rss_only_count"], 0)
                self.assertEqual(after["collection"]["full_text_backfilled"], 1)

    def test_scraper_api_key_alias_and_unauthorized_sheet_hint(self):
        http_403 = collector.urllib.error.HTTPError(
            "https://www.chronicle.co.zw/feed/", 403, "Forbidden", {}, None
        )
        proxy_resp = MagicMock()
        proxy_resp.__enter__.return_value.read.return_value = b"<rss><channel></channel></rss>"
        with patch.dict(os.environ, {"SCRAPER_API_KEY": "test-scraper-key", "SCRAPERAPI_KEY": ""}):
            with patch.object(collector.urllib.request, "urlopen", side_effect=[http_403, proxy_resp]) as mock_open:
                data = collector._read_url("https://www.chronicle.co.zw/feed/")
        self.assertEqual(data, b"<rss><channel></channel></rss>")
        self.assertIn("api.scraperapi.com", mock_open.call_args_list[1].args[0].full_url)

        unauth_resp = MagicMock()
        unauth_resp.__enter__.return_value.read.return_value = b'{"status":"error","message":"Unauthorized"}'
        with patch.dict(os.environ, {
            "GOOGLE_SHEETS_WEB_APP_URL": "https://example.test/exec",
            "GOOGLE_SHEETS_WEB_APP_TOKEN": "wrong-token",
        }):
            with patch.object(collector.urllib.request, "urlopen", return_value=unauth_resp):
                with self.assertRaisesRegex(RuntimeError, "SYNC_TOKEN"):
                    collector.sync_sheet([sample_row("2026-11", 1, 2)])

    def test_bing_news_fallback_and_apps_script_disable_toggle(self):
        bing_rss = b"""<rss><channel><item>
          <title>RBZ inflation policy uncertainty rises</title>
          <link>https://www.herald.co.zw/rbz-policy-uncertainty/</link>
          <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
          <description>Market uncertainty over monetary policy.</description>
        </item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {
                "EPU_ARCHIVE_DIR": directory,
                "EPU_FULL_TEXT_AUTHORIZED_HOSTS": "",
                "EPU_APPS_SCRIPT_SYNC": "false",
            }):
                with patch.object(collector, "FEEDS", {"The Herald": ("https://example.test/blocked",)}), \
                        patch.object(collector, "_read_url", side_effect=[OSError("403"), OSError("429"), bing_rss]), \
                        patch.object(collector, "sync_sheet") as sync_mock:
                    collector.collect_and_sync()
                sync_mock.assert_not_called()
                result, rows = collector.load_archive()
        self.assertEqual(rows, [sample_row("2026-11", 1, 1)])
        self.assertEqual(result["sheet_sync"]["status"], "disabled")
        self.assertEqual(result["audit_summary"][0]["origin_type"], "bing_news_rss")

    def test_js_wall_falls_back_to_same_host_wp_json(self):
        robots = MagicMock()
        robots.__enter__.return_value.read.return_value = b"User-agent: *\nAllow: /\n"
        js_stub = MagicMock()
        js_stub.__enter__.return_value.read.return_value = (
            b"<html><body><p>Zimbabwe Independent requires JavaScript. Please enable it.</p></body></html>"
        )
        wp_resp = MagicMock()
        wp_resp.__enter__.return_value.read.return_value = json.dumps([{
            "content": {"rendered": "<p>Reserve Bank monetary policy uncertainty weighed on currency markets.</p>"}
        }]).encode("utf-8")
        opener = MagicMock()
        opener.open.side_effect = [robots, js_stub, wp_resp]
        with patch.object(collector.urllib.request, "build_opener", return_value=opener):
            body = collector.fetch_authorized_body(
                "Zimbabwe Independent",
                "https://zimbabwe-independent.com/article/rbz-policy-brief/",
                {"theindependent.co.zw"},
            )
        self.assertIn("Reserve Bank monetary policy uncertainty", body)
        self.assertNotIn("requires JavaScript", body)
        self.assertEqual(opener.open.call_count, 3)

    def test_wp_json_feed_parser_extracts_rich_articles(self):
        payload = json.dumps([{
            "date_gmt": "2026-12-05T10:00:00",
            "link": "https://fingaz.co.zw/2026/12/05/rbz-liquidity-review/",
            "title": {"rendered": "RBZ liquidity review"},
            "content": {"rendered": "<p>" + ("Reserve Bank monetary policy inflation uncertainty across markets. " * 10) + "</p>"},
            "excerpt": {"rendered": "<p>Short teaser.</p>"},
        }]).encode("utf-8")
        entries = collector._parse_wp_json_feed(payload)
        self.assertEqual(len(entries), 1)
        self.assertTrue(entries[0]["is_rich_body"])
        self.assertTrue(epu.is_epu_article(entries[0]["text"]))

    def test_lexicon_telemetry_reports_actual_matched_words_and_headlines(self):
        rss = b"""<rss><channel><item>
          <title>RBZ policy review sparks inflation uncertainty</title>
          <link>https://fingaz.co.zw/2026/12/05/rbz-review/</link>
          <pubDate>Sat, 05 Dec 2026 10:00:00 GMT</pubDate>
          <description>ZiG liquidity pressure and Reserve Bank fiscal policy uncertainty weighed on markets.</description>
        </item></channel></rss>"""
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory, "EPU_FULL_TEXT_AUTHORIZED_HOSTS": ""}):
                with patch.object(collector, "FEEDS", {"The Financial Gazette": ("https://example.test/feed",)}), \
                        patch.object(collector, "_read_url", return_value=rss):
                    collector.collect_once()
                archive, _ = collector.load_archive()
        lex = archive["lexicon_telemetry"]
        econ_terms = {t["term"] for t in lex["pillars"]["economy"]}
        pol_terms = {t["term"] for t in lex["pillars"]["policy"]}
        unc_terms = {t["term"] for t in lex["pillars"]["uncertainty"]}
        self.assertIn("inflation", econ_terms)
        self.assertIn("zig", econ_terms)
        self.assertIn("rbz", pol_terms)
        self.assertIn("uncertainty", unc_terms)
        self.assertEqual(len(lex["sample_matches"]), 1)
        sample = lex["sample_matches"][0]
        self.assertEqual(sample["source"], "The Financial Gazette")
        self.assertEqual(sample["url"], "https://fingaz.co.zw/2026/12/05/rbz-review/")
        self.assertIn("ZiG liquidity pressure", sample["snippet"])
        self.assertEqual(lex["by_period"][0]["epu_articles"], 1)
        self.assertIn("2026-12", lex["by_period_terms"])
        dec_terms = lex["by_period_terms"]["2026-12"]
        self.assertIn("inflation", {t["term"] for t in dec_terms["economy"]})
        self.assertIn("rbz", {t["term"] for t in dec_terms["policy"]})
        self.assertIn("uncertainty", {t["term"] for t in dec_terms["uncertainty"]})
        self.assertTrue(any(p["policy"] == "rbz" and p["uncertainty"] == "uncertainty" for p in lex["driver_pairs"]))

    def test_historical_backfill_ingests_wp_json_and_google_news_by_month(self):
        wp_payload = json.dumps([{
            "date_gmt": "2026-04-12T08:00:00",
            "link": "https://fingaz.co.zw/2026/04/12/zig-policy-brief/",
            "title": {"rendered": "ZiG policy shift drives market uncertainty"},
            "content": {"rendered": "<p>" + ("Reserve Bank monetary policy uncertainty weighed on ZiG inflation and market liquidity. " * 10) + "</p>"},
            "excerpt": {"rendered": "<p>Short teaser.</p>"},
        }]).encode("utf-8")
        gnews_rss = b"""<rss><channel><item>
          <title>Treasury budget review faces forex risk</title>
          <link>https://news.google.com/articles/herald-apr</link>
          <source>Herald.co.zw</source>
          <pubDate>Wed, 15 Apr 2026 09:00:00 GMT</pubDate>
          <description>Treasury fiscal policy review amid forex market risk.</description>
        </item></channel></rss>"""

        def fake_read(url, limit=2_000_000):
            if "fingaz.co.zw/wp-json" in url:
                return wp_payload
            if "news.google.com/rss/search" in url:
                return gnews_rss
            return b"[]"

        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}), \
                    patch.object(collector, "_read_url", side_effect=fake_read), \
                    patch.object(collector.time, "sleep", return_value=None):
                summary = collector.backfill_archive(
                    start_period="2026-04",
                    end_period="2026-04",
                    max_pages_per_month=1,
                    sources=["The Financial Gazette", "The Herald"],
                )
                # Running a second time should deduplicate cleanly
                second = collector.backfill_archive(
                    start_period="2026-04",
                    end_period="2026-04",
                    max_pages_per_month=1,
                    sources=["The Financial Gazette", "The Herald"],
                )
                archive, _ = collector.load_archive()
        self.assertEqual(summary["articles_added"], 2)
        self.assertEqual(second["articles_added"], 0)
        self.assertEqual(archive["full_text"]["full_article_count"], 1)
        self.assertEqual(archive["full_text"]["indexed_full_text_count"], 1)
        self.assertEqual(archive["series"][0]["period"], "2026-04")
        self.assertEqual(
            archive["series"][0]["counts"]["The Financial Gazette"],
            {"epu": 1, "total": 1, "census_total": 1, "census_complete": True},
        )
        self.assertEqual(
            archive["series"][0]["counts"]["The Herald"],
            {"epu": 1, "total": 1, "census_total": 1, "census_complete": False},
        )
        self.assertIsNotNone(archive["backfill"])

    def test_historical_backfill_rejects_invalid_period_ranges(self):
        with self.assertRaises(ValueError):
            collector._iter_periods("2026-13", "2026-12")
        with self.assertRaises(ValueError):
            collector._iter_periods("2026-10", "2026-04")
        with self.assertRaises(ValueError):
            collector._iter_periods("2018-01", "2026-04")

    def test_bbd_fixed_base_locks_historical_values_when_new_months_added(self):
        # 12 base months (2025-01..2025-12) across core outlets (NewsDay, Daily News, FinGaz, Zim Ind)
        base_rows = []
        for m in range(1, 13):
            # Vary EPU proportions across base months so stdev > 0
            epu_a = 1 + (m % 4)
            epu_b = 2 + ((m + 1) % 3)
            # Sources order: Herald, Chronicle, NewsDay, Daily News, BizWeekly, FinGaz, ZimInd
            base_rows.append(sample_row(
                f"2025-{m:02d}",
                0, 0,          # Herald (supplemental)
                0, 0,          # Chronicle (supplemental)
                epu_a, 100,    # NewsDay (core)
                epu_b, 100,    # Daily News (core)
                0, 0,          # BizWeekly (supplemental)
                epu_a, 50,     # FinGaz (core)
                epu_b, 50,     # ZimInd (core)
            ))
        series_base, meta_base = epu.compute_bbd_series(base_rows)
        self.assertTrue(meta_base["baseline_locked"])
        self.assertEqual(meta_base["baseline_status"], "fixed_base")
        self.assertEqual(meta_base["panel_mode"], "core_full_text_4_outlet")
        base_mean = sum(item["epu_value"] for item in series_base) / len(series_base)
        self.assertAlmostEqual(base_mean, 100.0, places=1)
        original_2025 = [item["epu_value"] for item in series_base]

        # Append an extreme post-base shock month (2026-01); 2025 values MUST remain locked!
        with_shock = base_rows + [
            sample_row("2026-01", 99, 100, 0, 0, 40, 100, 35, 100, 0, 0, 20, 50, 18, 50)
        ]
        series_after, meta_after = epu.compute_bbd_series(with_shock)
        self.assertTrue(meta_after["baseline_locked"])
        locked_2025 = [item["epu_value"] for item in series_after[:12]]
        self.assertEqual(locked_2025, original_2025)
        self.assertGreater(series_after[-1]["epu_value"], 250.0)

    def test_disk_safe_pre2026_census_records_counts_without_storing_non_epu_bodies(self):
        wp_payload = json.dumps([
            {
                "date_gmt": "2024-06-10T09:00:00",
                "link": "https://fingaz.co.zw/2024/06/10/rbz-risk/",
                "title": {"rendered": "RBZ monetary policy inflation uncertainty"},
                "content": {"rendered": "<p>" + ("Reserve Bank policy uncertainty weighed on inflation markets. " * 10) + "</p>"},
                "excerpt": {"rendered": "<p>Teaser.</p>"},
            },
            {
                "date_gmt": "2024-06-11T09:00:00",
                "link": "https://fingaz.co.zw/2024/06/11/local-sports/",
                "title": {"rendered": "Weekend football league fixtures"},
                "content": {"rendered": "<p>" + ("Local football clubs prepare for weekend matches across stadiums. " * 10) + "</p>"},
                "excerpt": {"rendered": "<p>Sports.</p>"},
            },
        ]).encode("utf-8")

        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}), \
                    patch.object(collector, "_read_url", return_value=wp_payload), \
                    patch.object(collector.time, "sleep", return_value=None):
                collector.backfill_archive(
                    start_period="2024-06",
                    end_period="2024-06",
                    max_pages_per_month=1,
                    sources=["The Financial Gazette"],
                )
                with sqlite3.connect(collector.archive_path()) as db:
                    stored_articles = db.execute("SELECT COUNT(*) FROM articles").fetchone()[0]
                    census_row = db.execute(
                        "SELECT full_text_scanned, full_text_epu FROM monthly_census WHERE period='2024-06'"
                    ).fetchone()
                archive, _ = collector.load_archive()
        # Only the 1 EPU-matched article stored verbatim, while census preserves 1/2 full-text denominator!
        self.assertEqual(stored_articles, 1)
        self.assertEqual(census_row, (2, 1))
        self.assertEqual(archive["series"][0]["counts"]["The Financial Gazette"]["epu"], 1)
        self.assertEqual(archive["series"][0]["counts"]["The Financial Gazette"]["total"], 2)
        self.assertEqual(archive["full_text"]["full_article_count"], 2)

    def test_bbd_ignores_stray_single_article_months_when_real_months_exist(self):
        rows = [
            sample_row("2022-05", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0),  # stray 0/1 fragment
            sample_row("2026-08", 0, 0, 0, 0, 4, 100, 3, 100, 0, 0, 10, 100, 2, 50),
            sample_row("2026-09", 0, 0, 0, 0, 6, 100, 5, 100, 0, 0, 15, 100, 4, 50),
            sample_row("2026-10", 0, 0, 0, 0, 2, 100, 1, 100, 0, 0, 5, 100, 1, 50),
        ]
        series, _ = epu.compute_bbd_series(rows)
        by_p = {item["period"]: item for item in series}
        # Stray 0/1 month must NOT get fake 0.0 or inflate 2026-08/09!
        self.assertIsNone(by_p["2022-05"]["epu_value"])
        self.assertEqual(by_p["2022-05"]["regime"], "UNAVAILABLE")
        # Real 3 months should average ~100.0
        real_vals = [by_p[m]["epu_value"] for m in ("2026-08", "2026-09", "2026-10")]
        self.assertAlmostEqual(sum(real_vals) / 3.0, 100.0, places=1)

    def test_chronicle_and_business_weekly_two_pass_indexed_bbd_backfill(self):
        pr_base = b"""<rss><channel>
          <item><title>Bulawayo sports festival draws crowds - PressReader</title>
            <link>https://news.google.com/articles/ch-1</link><source>PressReader</source>
            <pubDate>Tue, 12 May 2026 09:00:00 GMT</pubDate><description>Sports update.</description></item>
          <item><title>IPEC mandates cyber and crisis resilience plans | Chronicle (Zimbabwe) - PressReader</title>
            <link>https://news.google.com/articles/ch-2</link><source>PressReader</source>
            <pubDate>Thu, 14 May 2026 09:00:00 GMT</pubDate><description>Insurance regulator directive.</description></item>
        </channel></rss>"""
        pr_epu = b"""<rss><channel>
          <item><title>IPEC mandates cyber and crisis resilience plans | Chronicle (Zimbabwe) - PressReader</title>
            <link>https://news.google.com/articles/ch-2</link><source>PressReader</source>
            <pubDate>Thu, 14 May 2026 09:00:00 GMT</pubDate><description>Insurance regulator directive.</description></item>
        </channel></rss>"""
        ho_chron_base = b"""<rss><channel>
          <item><title>Bulawayo council upgrades water mains - Herald.co.zw</title>
            <link>https://news.google.com/articles/ch-3</link><source>Herald.co.zw</source>
            <pubDate>Fri, 15 May 2026 10:00:00 GMT</pubDate><description>Municipal infrastructure report.</description></item>
        </channel></rss>"""
        bw_base = b"""<rss><channel>
          <item><title>ZSE targets SMEs exchange within months - Herald.co.zw</title>
            <link>https://news.google.com/articles/bw-1</link><source>Herald.co.zw</source>
            <pubDate>Mon, 18 May 2026 08:00:00 GMT</pubDate><description>Bourse expansion plan.</description></item>
          <item><title>Middle East tensions squeeze Proplastics supply chain - Herald.co.zw</title>
            <link>https://news.google.com/articles/bw-2</link><source>Herald.co.zw</source>
            <pubDate>Wed, 20 May 2026 08:00:00 GMT</pubDate><description>Supply chain cost outlook.</description></item>
        </channel></rss>"""
        bw_epu = b"""<rss><channel>
          <item><title>Middle East tensions squeeze Proplastics supply chain - Herald.co.zw</title>
            <link>https://news.google.com/articles/bw-2</link><source>Herald.co.zw</source>
            <pubDate>Wed, 20 May 2026 08:00:00 GMT</pubDate><description>Supply chain cost outlook.</description></item>
        </channel></rss>"""
        empty_rss = b"<rss><channel></channel></rss>"

        def fake_read(url, limit=2_000_000):
            decoded = urllib.parse.unquote_plus(url)
            is_epu_q = "uncertainty" in decoded
            if "pressreader.com" in decoded:
                return pr_epu if is_epu_q else pr_base
            if "Chronicle Reporter" in decoded:
                return empty_rss if is_epu_q else ho_chron_base
            if '"Business Reporter"' in decoded:
                return bw_epu if is_epu_q else bw_base
            return empty_rss

        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}), \
                    patch.object(collector, "_read_url", side_effect=fake_read), \
                    patch.object(collector.time, "sleep", return_value=None):
                collector.backfill_archive(
                    start_period="2026-05",
                    end_period="2026-05",
                    sources=["The Chronicle", "Business Weekly"],
                )
                archive, _ = collector.load_archive()
        counts = archive["series"][0]["counts"]
        self.assertEqual(counts["The Chronicle"]["epu"], 1)
        self.assertEqual(counts["The Chronicle"]["total"], 3)
        self.assertEqual(counts["Business Weekly"]["epu"], 1)
        self.assertEqual(counts["Business Weekly"]["total"], 2)
        sample_sources = {s["source"] for s in archive["lexicon_telemetry"]["sample_matches"]}
        self.assertIn("The Chronicle", sample_sources)
        self.assertIn("Business Weekly", sample_sources)
        sample_titles = {s["title"] for s in archive["lexicon_telemetry"]["sample_matches"]}
        self.assertIn("IPEC mandates cyber and crisis resilience plans", sample_titles)
        self.assertIn("Middle East tensions squeeze Proplastics supply chain", sample_titles)

    def test_categorical_policy_channels_and_archive_search(self):
        channels = epu.extract_policy_channels(
            "RBZ raises interest rate amid ZiG exchange rate volatility and Treasury budget tax deficit"
        )
        self.assertIn("monetary", channels)
        self.assertIn("currency", channels)
        self.assertIn("fiscal", channels)

        cat = epu.compute_categorical_series(
            {
                "2026-01": {"_epu_total": 4, "monetary": 2, "currency": 2, "fiscal": 1, "trade": 0, "regulatory": 1},
                "2026-02": {"_epu_total": 6, "monetary": 4, "currency": 1, "fiscal": 2, "trade": 1, "regulatory": 0},
            },
            {"2026-01": 100, "2026-02": 100},
        )
        self.assertEqual(len(cat["channels"]), 5)
        self.assertEqual(len(cat["series"]), 2)
        self.assertGreater(cat["series"][1]["channels"]["monetary"]["index"], 100.0)

        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"EPU_ARCHIVE_DIR": directory}):
                db = collector.connect_archive()
                now = "2026-05-10T10:00:00+00:00"
                db.execute(
                    "INSERT INTO articles (id, source, period, title, url, text, text_kind, is_epu, captured_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    ("fp-1", "NewsDay", "2026-05", "RBZ holds ZiG interest rates amid inflation risk",
                     "https://www.newsday.co.zw/a1",
                     "Reserve Bank central bank monetary policy keeps ZiG currency interest rate steady amid inflation uncertainty.",
                     "full", 1, now),
                )
                db.execute(
                    "INSERT INTO articles (id, source, period, title, url, text, text_kind, is_epu, captured_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    ("fp-2", "The Chronicle", "2026-05", "Parliament debates lithium mining royalty decree",
                     "https://www.pressreader.com/a2",
                     "Parliament legislation and statutory instrument on lithium mining royalties trigger industry risk concerns.",
                     "full", 1, now),
                )
                db.commit()
                db.close()

                archive, _ = collector.load_archive()
                self.assertIn("categorical_epu", archive)
                self.assertEqual(len(archive["categorical_epu"]["channels"]), 5)

                res_ch = collector.search_archive_articles(channel="regulatory")
                self.assertTrue(res_ch["ok"])
                self.assertEqual(res_ch["count"], 1)
                self.assertEqual(res_ch["articles"][0]["source"], "The Chronicle")

                res_q = collector.search_archive_articles(query="ZiG", period="2026-05")
                self.assertEqual(res_q["count"], 1)
                self.assertIn("currency", res_q["articles"][0]["channels"])

    def test_auto_backfill_prioritizes_2026_deep_actuals_and_2025_zimpapers(self):
        calls = []

        def fake_backfill(db, period, max_pages_per_month=1, sources=None, now=None):
            calls.append((period, max_pages_per_month, sources))
            return {"articles_added": 5, "articles_upgraded": 0}

        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {
                "EPU_ARCHIVE_DIR": directory,
                "EPU_AUTO_HISTORICAL_BACKFILL": "true",
                "EPU_AUTO_BACKFILL_MONTHS_PER_CYCLE": "3",
                "EPU_MIN_ARCHIVE_PERIOD": "2025-11",
            }), patch.object(collector, "backfill_period", side_effect=fake_backfill):
                db = collector.connect_archive()
                current_p = collector.datetime.now(collector.timezone.utc).strftime("%Y-%m")
                # Mark all months between 2025-11 and current_p as having 4 core outlets so only 2026 deep & 2025 Zimpapers trigger
                for per in collector._iter_periods("2025-11", current_p):
                    for src in epu.CORE_BBD_SOURCES:
                        is_shallow_2026 = (per == "2026-04" and src == "NewsDay")
                        db.execute(
                            "INSERT OR REPLACE INTO monthly_census "
                            "(period, source, census_total, full_text_scanned, full_text_epu, is_complete, updated_at) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (per, src, 900 if is_shallow_2026 else 120,
                             100 if is_shallow_2026 else 120, 5,
                             0 if is_shallow_2026 else 1, "2026-05-01T00:00:00+00:00"),
                        )
                    if per >= "2026-01":
                        for zsrc in ("The Chronicle", "Business Weekly"):
                            db.execute(
                                "INSERT OR REPLACE INTO monthly_census "
                                "(period, source, census_total, full_text_scanned, full_text_epu, is_complete, updated_at) "
                                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                                (per, zsrc, 80, 80, 4, 1, "2026-05-01T00:00:00+00:00"),
                            )
                db.commit()
                db.close()
                collector._auto_backfill_sparse_months()

        modes_by_period = {p: (pages, srcs) for p, pages, srcs in calls}
        self.assertIn("2026-04", modes_by_period)
        self.assertEqual(modes_by_period["2026-04"][0], 3)
        self.assertIn("2025-12", modes_by_period)
        self.assertEqual(modes_by_period["2025-12"][1], ["The Herald", "The Chronicle", "Business Weekly"])


if __name__ == "__main__":
    unittest.main()

