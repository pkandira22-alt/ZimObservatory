#!/usr/bin/env python3
"""Enrich archived EPU articles with verified full text and refresh EPU charts."""

import hashlib
import json
import os
import re
import tempfile
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

EPU_ARCHIVE_PATH = os.environ.get(
    "EPU_RAW_ARCHIVE_PATH", "data/epu_articles_archive.jsonl"
)
CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
CHARTS_DIR = os.environ.get("CHARTS_OUTPUT_DIR", "data/charts")
USER_AGENT = os.environ.get(
    "SCRAPER_USER_AGENT",
    "Mozilla/5.0 (compatible; KUVHURA-Observatory-Sync/2.5; "
    "+https://kuvhura.org; research audit)",
)
REQ_TIMEOUT = (4, 8)
MAX_REDIRECTS = 4
MAX_BODY_BYTES = 3 * 1024 * 1024
CRAWL_DELAY_SECONDS = 0.3

SOURCE_DOMAINS = {
    "The Herald": {"herald.co.zw"},
    "The Chronicle": {"chronicle.co.zw"},
    "NewsDay": {"newsday.co.zw"},
    "Daily News": {"dailynews.co.zw"},
    "Business Weekly": {"businessweekly.co.zw"},
    "The Financial Gazette": {"fingaz.co.zw"},
    "Zimbabwe Independent": {"zimbabwe-independent.com", "theindependent.co.zw"},
}
GOOGLE_NEWS_HOST = "news.google.com"

EPU_ECON_RE = re.compile(
    r"\b(economy|economic|inflation|currency|zig|exchange rate|gdp|interest rate|"
    r"liquidity|market|deficit|devaluation|revenue|fiscal|monetary|debt|"
    r"commodity|mining|prices?)\b",
    re.I,
)
EPU_POL_RE = re.compile(
    r"\b(rbz|reserve bank|ministry of finance|treasury|parliament|government|"
    r"regulation\w*|statutory instrument\w*|s\.?i\.?\s*\d+|tax\w*|tariff\w*|"
    r"budget|policy|cabinet|zimra|minister|gazette)\b",
    re.I,
)
EPU_UNC_RE = re.compile(
    r"\b(uncertain\w*|volatil\w*|risk\w*|unclear|unpredictabl\w*|speculation|"
    r"shock\w*|panic|instability|crisis|dispute\w*|shortage\w*|depreciat\w*|"
    r"distortion\w*|premium|parallel market|spread|squeeze|freeze|bottleneck)\b",
    re.I,
)


def evaluate_tripartite_epu(text: str) -> Tuple[bool, Dict[str, bool]]:
    """Return whether text matches all three categories and the individual hits."""
    econ_hit = bool(EPU_ECON_RE.search(text)) if text else False
    policy_hit = bool(EPU_POL_RE.search(text)) if text else False
    uncertainty_hit = bool(EPU_UNC_RE.search(text)) if text else False
    return (
        econ_hit and policy_hit and uncertainty_hit,
        {"econ": econ_hit, "pol": policy_hit, "unc": uncertainty_hit},
    )


def _host_allowed(host: str, domains: set[str]) -> bool:
    return any(host == domain or host.endswith(f".{domain}") for domain in domains)


def _validate_article_url(url: str, source: str, allow_google_news: bool) -> bool:
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        return False
    domains = SOURCE_DOMAINS.get(source, set())
    if _host_allowed(parsed.hostname.lower(), domains):
        return True
    return allow_google_news and parsed.hostname.lower() == GOOGLE_NEWS_HOST


def _response_body(response: requests.Response) -> Optional[bytes]:
    chunks = []
    total_bytes = 0
    for chunk in response.iter_content(chunk_size=64 * 1024):
        if not chunk:
            continue
        total_bytes += len(chunk)
        if total_bytes > MAX_BODY_BYTES:
            print(f"[!] Response exceeded {MAX_BODY_BYTES} bytes; ignoring body.")
            return None
        chunks.append(chunk)
    return b"".join(chunks)


def fetch_article_body(url: str, source: str) -> Optional[str]:
    """Fetch paragraph text only from the outlet associated with this record."""
    current_url = url
    headers = {"User-Agent": USER_AGENT}

    for redirect_count in range(MAX_REDIRECTS + 1):
        if not _validate_article_url(
            current_url,
            source,
            allow_google_news=(redirect_count == 0),
        ):
            print(f"[!] Skipping unapproved article URL for {source}: {current_url}")
            return None

        try:
            response = requests.get(
                current_url,
                headers=headers,
                timeout=REQ_TIMEOUT,
                allow_redirects=False,
                stream=True,
            )
        except requests.RequestException as exc:
            print(f"[!] Article request failed for {current_url}: {exc}")
            return None

        with response:
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("Location")
                if not location or redirect_count == MAX_REDIRECTS:
                    print(f"[!] Incomplete or excessive redirects for {current_url}")
                    return None
                current_url = urljoin(current_url, location)
                continue
            if response.status_code != 200:
                print(f"[!] Article returned HTTP {response.status_code}: {current_url}")
                return None
            content = _response_body(response)

        if not content:
            return None
        soup = BeautifulSoup(content, "html.parser")
        for tag in soup(["script", "style", "nav", "footer", "header", "aside"]):
            tag.decompose()
        paragraphs = [
            paragraph
            for paragraph in (
                node.get_text(" ", strip=True) for node in soup.find_all("p")
            )
            if len(paragraph) > 25
        ]
        body_text = " ".join(paragraphs)
        return body_text if len(body_text) > 100 else None

    return None


def _read_archive(path: str) -> Tuple[List[Dict[str, Any]], str]:
    with open(path, "rb") as archive_file:
        raw_archive = archive_file.read()
    records = []
    for line_number, line in enumerate(raw_archive.splitlines(), start=1):
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON in {path} at line {line_number}") from exc
        if not isinstance(record, dict):
            raise ValueError(f"Expected an object in {path} at line {line_number}")
        records.append(record)
    return records, hashlib.sha256(raw_archive).hexdigest()


def _atomic_write_jsonl(path: str, records: List[Dict[str, Any]], expected_hash: str) -> None:
    with open(path, "rb") as archive_file:
        current_hash = hashlib.sha256(archive_file.read()).hexdigest()
    if current_hash != expected_hash:
        raise RuntimeError(f"{path} changed during backfill; refusing to overwrite it")

    directory = os.path.dirname(path) or "."
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            "w", dir=directory, delete=False, encoding="utf-8"
        ) as temp_file:
            temp_path = temp_file.name
            for record in records:
                temp_file.write(json.dumps(record, ensure_ascii=False) + "\n")
        os.replace(temp_path, path)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)


def _restore_legacy_snippet(record: Dict[str, Any]) -> None:
    if not record.pop("full_text_scraped", False):
        return
    rss_text = record.pop("rss_text", None)
    if isinstance(rss_text, str):
        record["text"] = rss_text
    record["full_text_checked"] = True


def enrich_and_reclassify_archive() -> Tuple[int, int, int]:
    """Enrich archive records where possible and atomically persist classifications."""
    if not os.path.exists(EPU_ARCHIVE_PATH):
        raise FileNotFoundError(f"Archive file not found: {EPU_ARCHIVE_PATH}")

    records, archive_hash = _read_archive(EPU_ARCHIVE_PATH)
    if not records:
        raise ValueError(f"No valid article records in {EPU_ARCHIVE_PATH}")

    print(f"[*] Loaded {len(records)} archived articles.")
    scraped_bodies = 0
    positive_epu_count = 0
    body_cache: Dict[str, Optional[str]] = {}
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    for index, record in enumerate(records, start=1):
        source = str(record.get("source") or "")
        title = str(record.get("title") or "")
        current_text = record.get("text")
        current_text = current_text if isinstance(current_text, str) else ""
        url = record.get("url")
        full_body: Optional[str] = None

        _restore_legacy_snippet(record)
        current_text = record.get("text", current_text)

        if record.get("full_text_checked"):
            is_epu = bool(record.get("is_epu", 0))
            breakdown = record.get("match_breakdown")
            if not isinstance(breakdown, dict):
                _, breakdown = evaluate_tripartite_epu(f"{title}. {current_text}")
        elif isinstance(url, str) and url:
            if url not in body_cache:
                print(f"[{index}/{len(records)}] Fetching {source}: {title[:70]}")
                body_cache[url] = fetch_article_body(url, source)
                time.sleep(CRAWL_DELAY_SECONDS)
            full_body = body_cache[url]

        if full_body:
            is_epu, breakdown = evaluate_tripartite_epu(f"{title}. {full_body}")
            record["full_text_checked"] = True
            record["full_text_fetched_at"] = now
            scraped_bodies += 1
        elif not record.get("full_text_checked"):
            is_epu, breakdown = evaluate_tripartite_epu(f"{title}. {current_text}")
            record["last_full_text_attempt_at"] = now

        record["is_epu"] = int(is_epu)
        record["match_breakdown"] = breakdown
        record["classifier_version"] = "localized_tripartite_v1"
        positive_epu_count += int(is_epu)
        if is_epu:
            print(f"    --> [MATCH] Positive EPU classification identified.")

    _atomic_write_jsonl(EPU_ARCHIVE_PATH, records, archive_hash)
    print(
        "[+] Reclassification complete: "
        f"{len(records)} processed, {scraped_bodies} full-text bodies fetched, "
        f"{positive_epu_count} positive EPU matches."
    )
    return len(records), scraped_bodies, positive_epu_count


def _atomic_write_cache(cache: Dict[str, Any], path: str) -> None:
    directory = os.path.dirname(path) or "."
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            "w", dir=directory, delete=False, encoding="utf-8"
        ) as temp_file:
            temp_path = temp_file.name
            json.dump(cache, temp_file, indent=2, ensure_ascii=False)
            temp_file.write("\n")
        os.replace(temp_path, path)
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)


def recompute_and_render() -> List[str]:
    """Recalculate only EPU cache data, then render the visualization suite."""
    if __package__:
        from .kuvhura_orchestrator import compute_baker_bloom_davis_epu
        from .generate_telemetry_visualizations import render_all_visualizations
    else:
        from kuvhura_orchestrator import compute_baker_bloom_davis_epu
        from generate_telemetry_visualizations import render_all_visualizations

    _, epu_block = compute_baker_bloom_davis_epu()
    with open(CACHE_PATH, "r", encoding="utf-8") as cache_file:
        cache = json.load(cache_file)
    cache["zimbabwe_epu"] = epu_block
    _atomic_write_cache(cache, CACHE_PATH)

    generated = render_all_visualizations(cache=cache, output_dir=CHARTS_DIR)
    return generated


def main() -> None:
    total, scraped, positive = enrich_and_reclassify_archive()
    print(f"[*] Recomputing EPU from {total} archived records.")
    generated = recompute_and_render()
    chart_path = os.path.join(CHARTS_DIR, "epu_uncertainty_trend.png")
    if chart_path in generated:
        print(f"[+] EPU chart generated: {chart_path}")
    else:
        print("[!] EPU chart skipped: no numeric EPU index values are available.")
    print(
        f"[*] Backfill summary: {scraped} full-text bodies fetched; "
        f"{positive} positive EPU classifications."
    )


if __name__ == "__main__":
    main()
