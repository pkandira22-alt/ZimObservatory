import json
import os
import tempfile
import unittest
from unittest.mock import patch

import requests

from scripts import backfill_epu_fulltext as backfill


def requests_response(status_code, content=b"", location=None):
    response = requests.Response()
    response.status_code = status_code
    response.headers = {}
    if location:
        response.headers["Location"] = location
    response._content = content
    response._content_consumed = True
    return response


class EpuFullTextBackfillTests(unittest.TestCase):
    def test_tripartite_classifier_requires_all_categories(self):
        is_epu, breakdown = backfill.evaluate_tripartite_epu(
            "The economy faces a policy risk amid currency market uncertainty."
        )
        self.assertTrue(is_epu)
        self.assertEqual(breakdown, {"econ": True, "pol": True, "unc": True})

        is_epu, breakdown = backfill.evaluate_tripartite_epu(
            "The economy faces a shortage."
        )
        self.assertFalse(is_epu)
        self.assertEqual(breakdown, {"econ": True, "pol": False, "unc": True})

    def test_article_fetch_rejects_unrelated_or_http_hosts(self):
        with patch.object(backfill.requests, "get") as get:
            self.assertIsNone(
                backfill.fetch_article_body("http://dailynews.co.zw/story", "Daily News")
            )
            self.assertIsNone(
                backfill.fetch_article_body("https://example.com/story", "Daily News")
            )
        get.assert_not_called()

    def test_google_news_redirect_must_land_on_the_matching_outlet(self):
        response = requests_response(status_code=302, location="https://example.com/story")
        with patch.object(backfill.requests, "get", return_value=response) as get:
            body = backfill.fetch_article_body(
                "https://news.google.com/rss/articles/example",
                "The Chronicle",
            )
        self.assertIsNone(body)
        get.assert_called_once()

    def test_article_fetch_extracts_paragraphs_from_allowed_outlet(self):
        response = requests_response(
            status_code=200,
            content=(
                "<html><nav>ignore</nav><p>"
                + ("The economic policy faces uncertainty. " * 5)
                + "</p></html>"
            ).encode(),
        )
        with patch.object(backfill.requests, "get", return_value=response):
            body = backfill.fetch_article_body(
                "https://dailynews.co.zw/story",
                "Daily News",
            )
        self.assertIn("The economic policy faces uncertainty.", body)
        self.assertNotIn("ignore", body)

    def test_invalid_archive_line_is_not_silently_discarded(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            archive_path = os.path.join(temp_dir, "articles.jsonl")
            with open(archive_path, "w", encoding="utf-8") as archive_file:
                archive_file.write('{"title":"valid"}\nnot-json\n')

            with self.assertRaisesRegex(ValueError, "line 2"):
                backfill._read_archive(archive_path)

            with open(archive_path, encoding="utf-8") as archive_file:
                self.assertEqual(
                    archive_file.read(),
                    '{"title":"valid"}\nnot-json\n',
                )

    def test_reclassification_preserves_snippet_when_fulltext_is_unavailable(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            archive_path = os.path.join(temp_dir, "articles.jsonl")
            original = {
                "date": "2026-01-01",
                "source": "Daily News",
                "url": "https://dailynews.co.zw/story",
                "title": "Economy policy risk",
                "text": "Short RSS snippet",
                "is_epu": 0,
            }
            with open(archive_path, "w", encoding="utf-8") as archive_file:
                archive_file.write(json.dumps(original) + "\n")

            with (
                patch.object(backfill, "EPU_ARCHIVE_PATH", archive_path),
                patch.object(backfill, "fetch_article_body", return_value=None),
                patch.object(backfill.time, "sleep"),
            ):
                total, scraped, positive = backfill.enrich_and_reclassify_archive()

            with open(archive_path, encoding="utf-8") as archive_file:
                result = json.loads(archive_file.readline())
            self.assertEqual((total, scraped, positive), (1, 0, 1))
            self.assertEqual(result["text"], original["text"])
            self.assertEqual(result["is_epu"], 1)
            self.assertEqual(result["match_breakdown"], {"econ": True, "pol": True, "unc": True})

    def test_fulltext_is_used_for_classification_but_not_persisted(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            archive_path = os.path.join(temp_dir, "articles.jsonl")
            original = {
                "date": "2026-01-01",
                "source": "Daily News",
                "url": "https://dailynews.co.zw/story",
                "title": "Budget update",
                "text": "Short RSS snippet",
                "is_epu": 0,
            }
            body = (
                "The economy outlook remains difficult. "
                "Government policy risk is under discussion. "
                + ("The economic outlook remains uncertain. " * 5)
            )
            with open(archive_path, "w", encoding="utf-8") as archive_file:
                archive_file.write(json.dumps(original) + "\n")

            with (
                patch.object(backfill, "EPU_ARCHIVE_PATH", archive_path),
                patch.object(backfill, "fetch_article_body", return_value=body),
                patch.object(backfill.time, "sleep"),
            ):
                total, scraped, positive = backfill.enrich_and_reclassify_archive()

            with open(archive_path, encoding="utf-8") as archive_file:
                serialized = archive_file.read()
            result = json.loads(serialized)
            self.assertEqual((total, scraped, positive), (1, 1, 1))
            self.assertEqual(result["text"], original["text"])
            self.assertTrue(result["full_text_checked"])
            self.assertNotIn(body, serialized)
            self.assertEqual(result["match_breakdown"], {"econ": True, "pol": True, "unc": True})

    def test_legacy_fulltext_is_replaced_with_original_snippet(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            archive_path = os.path.join(temp_dir, "articles.jsonl")
            original = {
                "date": "2026-01-01",
                "source": "Daily News",
                "url": "https://dailynews.co.zw/story",
                "title": "Budget update",
                "text": "Persisted article body which should not remain in the archive.",
                "rss_text": "Original RSS snippet",
                "full_text_scraped": True,
                "is_epu": 0,
                "match_breakdown": {"econ": True, "pol": False, "unc": True},
                "classifier_version": "localized_tripartite_v1",
            }
            with open(archive_path, "w", encoding="utf-8") as archive_file:
                archive_file.write(json.dumps(original) + "\n")

            with (
                patch.object(backfill, "EPU_ARCHIVE_PATH", archive_path),
                patch.object(backfill, "fetch_article_body") as fetch,
            ):
                backfill.enrich_and_reclassify_archive()

            with open(archive_path, encoding="utf-8") as archive_file:
                serialized = archive_file.read()
            result = json.loads(serialized)
            fetch.assert_not_called()
            self.assertEqual(result["text"], "Original RSS snippet")
            self.assertTrue(result["full_text_checked"])
            self.assertNotIn("Persisted article body", serialized)
            self.assertNotIn("rss_text", result)


if __name__ == "__main__":
    unittest.main()
