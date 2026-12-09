"""Accumulate a documented, incomplete RSS article sample on persistent storage."""

import hashlib
import json
import logging
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from contextlib import closing
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser

from epu_telemetry import (
    ALIASES,
    BBD_BASE_END,
    BBD_BASE_START,
    CORE_BBD_SOURCES,
    POLICY_CHANNEL_KEYS,
    SOURCES,
    compute_bbd_series,
    compute_categorical_series,
    compute_sample_series,
    extract_epu_terms,
    extract_policy_channels,
    is_epu_article,
)
from kuvhura_social_telemetry_pipeline import parse_feed


USER_AGENT = "ZimObservatoryResearchBot/1.0"
METHODOLOGY = "bbd_zw_v4_fulltext_fixed_base"
DEFAULT_MIN_ARCHIVE_PERIOD = "2020-01"
FEEDS = {
    "The Herald": (
        "https://www.heraldonline.co.zw/feed/",
        "https://www.herald.co.zw/feed/",
        "https://www.herald.co.zw/category/business/feed/",
    ),
    "The Chronicle": (
        "https://www.chronicle.co.zw/feed/",
        "https://www.chronicle.co.zw/category/business/feed/",
        "https://www.heraldonline.co.zw/category/chronicle/feed/",
        "https://www.heraldonline.co.zw/tag/chronicle/feed/",
    ),
    "NewsDay": ("https://www.newsday.co.zw/feed/",),
    "Daily News": ("https://dailynews.co.zw/feed/",),
    "Business Weekly": (
        "https://www.businessweekly.co.zw/feed/",
        "https://www.ebusinessweekly.co.zw/feed/",
        "https://www.heraldonline.co.zw/tag/businessweekly/feed/",
        "https://www.heraldonline.co.zw/category/business-weekly/feed/",
    ),
    "The Financial Gazette": ("https://fingaz.co.zw/feed/",),
    "Zimbabwe Independent": (
        "https://theindependent.co.zw/feed/",
        "https://www.zimbabwe-independent.com/feed/",
    ),
}
WP_JSON_BASE_URLS = {
    "NewsDay": "https://www.newsday.co.zw/wp-json/wp/v2/posts",
    "Daily News": "https://dailynews.co.zw/wp-json/wp/v2/posts",
    "The Financial Gazette": "https://fingaz.co.zw/wp-json/wp/v2/posts",
    "Zimbabwe Independent": "https://zimbabwe-independent.com/wp-json/wp/v2/posts",
}
WP_JSON_FEEDS = {
    source: f"{base}?per_page=60&_fields=date_gmt,link,title,content,excerpt"
    for source, base in WP_JSON_BASE_URLS.items()
}
INDEXED_BBD_EPU_QUERY = (
    "(economy OR inflation OR ZiG OR currency) "
    "(policy OR RBZ OR tax OR budget) "
    "(uncertain OR uncertainty OR risk OR volatile)"
)
INDEXED_OUTLET_CHANNELS = {
    "The Herald": (
        {
            "query": 'site:heraldonline.co.zw "Herald Reporter"',
            "trusted_sources": ("herald.co.zw", "the herald", "herald", "heraldonline.co.zw"),
            "origin": "zimpapers_herald_indexed",
        },
    ),
    "The Chronicle": (
        {
            "query": 'site:pressreader.com/zimbabwe "Chronicle (Zimbabwe)"',
            "trusted_sources": ("pressreader", "chronicle", "the chronicle", "chronicle.co.zw"),
            "origin": "pressreader_chronicle_indexed",
        },
        {
            "query": 'site:heraldonline.co.zw ("Chronicle Reporter" OR "Bulawayo Bureau" OR "Nqobile Bhebhe" OR "Judith Phiri" OR "Sikhulekelani Moyo")',
            "trusted_sources": ("herald.co.zw", "the chronicle", "chronicle", "chronicle.co.zw", "heraldonline.co.zw"),
            "origin": "zimpapers_chronicle_indexed",
        },
    ),
    "Business Weekly": (
        {
            "query": 'site:heraldonline.co.zw "Business Reporter"',
            "trusted_sources": ("herald.co.zw", "business weekly", "businessweekly.co.zw", "heraldonline.co.zw"),
            "origin": "zimpapers_bw_indexed",
        },
        {
            "query": 'site:heraldonline.co.zw "Business Weekly"',
            "trusted_sources": ("herald.co.zw", "business weekly", "businessweekly.co.zw", "heraldonline.co.zw"),
            "origin": "zimpapers_bw_tag_indexed",
        },
    ),
}
HISTORICAL_GNEWS_QUERIES = {
    "The Herald": 'site:heraldonline.co.zw "Herald Reporter"',
    "The Chronicle": 'site:pressreader.com/zimbabwe "Chronicle (Zimbabwe)"',
    "Business Weekly": 'site:heraldonline.co.zw "Business Reporter"',
}
HOSTS = {
    "The Herald": "herald.co.zw",
    "The Chronicle": "chronicle.co.zw",
    "NewsDay": "newsday.co.zw",
    "Daily News": "dailynews.co.zw",
    "Business Weekly": "businessweekly.co.zw",
    "The Financial Gazette": "fingaz.co.zw",
    "Zimbabwe Independent": "theindependent.co.zw",
}
OUTLET_HOSTS = {
    "The Herald": ("herald.co.zw", "heraldonline.co.zw"),
    "The Chronicle": ("chronicle.co.zw", "heraldonline.co.zw", "pressreader.com"),
    "NewsDay": ("newsday.co.zw",),
    "Daily News": ("dailynews.co.zw",),
    "Business Weekly": ("businessweekly.co.zw", "ebusinessweekly.co.zw", "heraldonline.co.zw"),
    "The Financial Gazette": ("fingaz.co.zw",),
    "Zimbabwe Independent": ("theindependent.co.zw", "zimbabwe-independent.com"),
}
VALID_AUTHORIZED_HOSTS = frozenset(
    host for hosts in OUTLET_HOSTS.values() for host in hosts
)
DEFAULT_FULL_TEXT_BACKFILL_LIMIT = 60
FALLBACK_QUERIES = {
    "The Herald": 'site:heraldonline.co.zw "Herald Reporter" when:30d',
    "The Chronicle": 'site:pressreader.com/zimbabwe "Chronicle (Zimbabwe)" when:30d',
    "NewsDay": "site:newsday.co.zw when:30d",
    "Daily News": "site:dailynews.co.zw when:30d",
    "Business Weekly": 'site:heraldonline.co.zw "Business Reporter" when:30d',
    "The Financial Gazette": "site:fingaz.co.zw when:30d",
    "Zimbabwe Independent": "site:theindependent.co.zw when:30d",
}
FALLBACK_FEEDS = {
    source: "https://news.google.com/rss/search?" + urllib.parse.urlencode({
        "q": FALLBACK_QUERIES.get(source, f"site:{host} when:30d"),
        "hl": "en-ZW", "gl": "ZW", "ceid": "ZW:en"
    })
    for source, host in HOSTS.items()
}
BING_FALLBACK_QUERIES = {
    "The Herald": "site:heraldonline.co.zw Herald",
    "The Chronicle": "site:heraldonline.co.zw Chronicle",
    "NewsDay": "site:newsday.co.zw",
    "Daily News": "site:dailynews.co.zw",
    "Business Weekly": '"Business Weekly" Zimbabwe',
    "The Financial Gazette": "site:fingaz.co.zw",
    "Zimbabwe Independent": "site:theindependent.co.zw OR site:zimbabwe-independent.com",
}
BING_FALLBACK_FEEDS = {
    source: "https://www.bing.com/news/search?" + urllib.parse.urlencode({
        "q": BING_FALLBACK_QUERIES[source],
        "format": "rss",
    })
    for source in HOSTS
}


def _min_archive_period():
    raw = os.environ.get("EPU_MIN_PERIOD", DEFAULT_MIN_ARCHIVE_PERIOD).strip()
    return raw if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", raw) else DEFAULT_MIN_ARCHIVE_PERIOD


def archive_path():
    directory = os.environ.get("EPU_ARCHIVE_DIR", "").strip()
    if not directory:
        raise RuntimeError("EPU_ARCHIVE_DIR is not configured.")
    if not os.path.isdir(directory):
        raise RuntimeError("The configured EPU archive directory is not available.")
    return os.path.join(directory, "epu_articles.sqlite3")


def connect_archive():
    connection = sqlite3.connect(archive_path(), timeout=30)
    connection.execute("""CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY, source TEXT NOT NULL, period TEXT NOT NULL,
        title TEXT NOT NULL, url TEXT NOT NULL, text TEXT NOT NULL,
        text_kind TEXT NOT NULL, is_epu INTEGER NOT NULL, captured_at TEXT NOT NULL
    )""")
    connection.execute("""CREATE TABLE IF NOT EXISTS article_audit (
        uid TEXT PRIMARY KEY, logged_at TEXT NOT NULL, source TEXT NOT NULL,
        month TEXT NOT NULL, scoring_scope TEXT NOT NULL, origin_type TEXT NOT NULL,
        is_epu INTEGER NOT NULL, FOREIGN KEY (uid) REFERENCES articles(id)
    )""")
    connection.execute("CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    connection.execute("""CREATE TABLE IF NOT EXISTS monthly_census (
        period TEXT NOT NULL, source TEXT NOT NULL,
        census_total INTEGER NOT NULL, full_text_scanned INTEGER NOT NULL,
        full_text_epu INTEGER NOT NULL, is_complete INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (period, source)
    )""")
    return connection


def _read_url_with_headers(url, limit=5_000_000):
    """Fetch URL content and response headers; respects monkeypatched _read_url in unit tests."""
    if _read_url is not _DEFAULT_READ_URL:
        return _read_url(url, limit=limit), {}
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    })
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            content = response.read(limit + 1)
            if len(content) > limit:
                raise ValueError("Response exceeds the size limit")
            headers = {k.lower(): v for k, v in response.headers.items()}
            return content, headers
    except urllib.error.HTTPError as http_err:
        if http_err.code == 400:
            raise
        return _read_url(url, limit=limit), {}


def _read_url(url, limit=2_000_000):
    request = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    })
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            content = response.read(limit + 1)
            if len(content) > limit:
                raise ValueError("Response exceeds the size limit")
            return content
    except urllib.error.HTTPError as http_err:
        if http_err.code not in (401, 403, 429, 503):
            raise
        # Attempt Chrome TLS impersonation if curl_cffi is installed
        try:
            from curl_cffi import requests as cureq
            resp = cureq.get(url, impersonate="chrome", timeout=15)
            if 200 <= resp.status_code < 300 and resp.content:
                if len(resp.content) > limit:
                    raise ValueError("Response exceeds the size limit")
                return resp.content
        except ImportError:
            pass
        except (OSError, ValueError):
            pass
        # Optional FlareSolverr failover if explicitly configured for Cloudflare-protected feeds
        flaresolverr_url = _clean_env_value(os.environ.get("FLARESOLVERR_URL", ""))
        if flaresolverr_url:
            try:
                fs_payload = json.dumps({
                    "cmd": "request.get",
                    "url": url,
                    "maxTimeout": 25000,
                }).encode("utf-8")
                fs_req = urllib.request.Request(
                    flaresolverr_url,
                    data=fs_payload,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(fs_req, timeout=30) as response:
                    fs_data = json.loads(response.read(limit + 1).decode("utf-8", errors="replace"))
                solved = (fs_data.get("solution") or {}).get("response")
                if isinstance(solved, str) and solved.strip():
                    encoded = solved.encode("utf-8")
                    if len(encoded) <= limit:
                        return encoded
            except (OSError, ValueError):
                pass
        # Optional ScraperAPI failover if explicitly configured (supports both SCRAPER_API_KEY and SCRAPERAPI_KEY)
        scraper_key = _clean_env_value(
            os.environ.get("SCRAPER_API_KEY", "")
            or os.environ.get("SCRAPERAPI_KEY", "")
        )
        if scraper_key:
            proxy_url = "https://api.scraperapi.com/?" + urllib.parse.urlencode({
                "api_key": scraper_key,
                "url": url,
            })
            with urllib.request.urlopen(urllib.request.Request(proxy_url), timeout=25) as response:
                content = response.read(limit + 1)
                if len(content) > limit:
                    raise ValueError("Response exceeds the size limit")
                return content
        raise


_DEFAULT_READ_URL = _read_url


def _parse_outlet_feed(content):
    root = ET.fromstring(content)
    if root.tag.rsplit("}", 1)[-1].lower() not in ("rss", "feed", "rdf"):
        raise ValueError("Response is not an RSS or Atom feed")
    return parse_feed(content)


def _strip_html_text(raw_html):
    if not isinstance(raw_html, str) or not raw_html:
        return ""
    parser = _Paragraphs()
    parser.feed(raw_html)
    extracted = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    if extracted:
        return extracted
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw_html)).strip()


def _is_js_wall_text(text):
    lowered = (text or "").strip().lower()
    if not lowered:
        return True
    return (
        "requires javascript" in lowered
        or "enable javascript" in lowered
        or "just a moment" in lowered
    )


def _parse_wp_json_feed(content):
    posts = json.loads(content.decode("utf-8", errors="replace"))
    if not isinstance(posts, list):
        raise ValueError("Response is not a WordPress post list")
    entries = []
    for post in posts:
        if not isinstance(post, dict):
            continue
        title = _strip_html_text((post.get("title") or {}).get("rendered", ""))
        body = _strip_html_text((post.get("content") or {}).get("rendered", ""))
        excerpt = _strip_html_text((post.get("excerpt") or {}).get("rendered", ""))
        chosen_body = body if len(body) >= len(excerpt) else excerpt
        link = str(post.get("link") or "").strip()
        published = str(post.get("date_gmt") or post.get("date") or "").strip()
        if published and not published.endswith("Z") and "+" not in published:
            published += "Z"
        text = f"{title}. {chosen_body}".strip() if chosen_body else title
        if title and text and link and published:
            entries.append({
                "title": title,
                "text": text,
                "published": published,
                "source": "",
                "link": link,
                "is_rich_body": len(chosen_body) >= 400 and not _is_js_wall_text(chosen_body),
            })
    return entries


def count_sitemap_urls(sitemap_url, month_prefix):
    """Count URL entries containing YYYY-MM; sitemap indexes are not article lists."""
    if not isinstance(month_prefix, str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month_prefix):
        raise ValueError("Invalid sitemap month")
    root = ET.fromstring(_read_url(sitemap_url))
    if root.tag.rsplit("}", 1)[-1] != "urlset":
        raise ValueError("Expected a sitemap urlset, not a sitemap index")
    return sum(
        1 for url in root.findall("{*}url")
        if any(month_prefix in (loc.text or "") for loc in url.findall("{*}loc"))
    )


class _Paragraphs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.ignored = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "nav", "header", "footer", "aside"):
            self.ignored += 1
        if tag == "p":
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "nav", "header", "footer", "aside") and self.ignored:
            self.ignored -= 1
        if tag == "p" and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if self.depth and not self.ignored:
            self.parts.append(data)


class _RestrictedRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self, hosts):
        self.hosts = (hosts,) if isinstance(hosts, str) else tuple(hosts)

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _is_outlet_url(newurl, self.hosts):
            raise urllib.error.HTTPError(newurl, code, "Redirect outside authorized outlet", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _is_outlet_url(url, host_or_hosts):
    try:
        parsed = urllib.parse.urlsplit(url)
        hosts = (host_or_hosts,) if isinstance(host_or_hosts, str) else tuple(host_or_hosts)
        allowed_hostnames = set()
        for host in hosts:
            allowed_hostnames.add(host)
            allowed_hostnames.add("www." + host)
        return (parsed.scheme == "https" and parsed.hostname in allowed_hostnames
                and not parsed.username and not parsed.password and parsed.port in (None, 443))
    except ValueError:
        return False


def _parse_authorized_hosts():
    authorized = {value.strip().lower() for value in os.environ.get(
        "EPU_FULL_TEXT_AUTHORIZED_HOSTS", "").split(",") if value.strip()}
    unknown = authorized - VALID_AUTHORIZED_HOSTS
    if unknown:
        raise ValueError("EPU_FULL_TEXT_AUTHORIZED_HOSTS contains an unsupported host.")
    return authorized


def _source_authorized_hosts(source, authorized_hosts):
    outlet_hosts = OUTLET_HOSTS.get(source, (HOSTS[source],))
    if not any(host in authorized_hosts for host in outlet_hosts):
        return ()
    return outlet_hosts


def fetch_authorized_body(source, url, authorized_hosts, robots_cache=None):
    """Fetch only explicitly authorized outlet URLs permitted by robots.txt."""
    outlet_hosts = _source_authorized_hosts(source, authorized_hosts)
    if not outlet_hosts or not _is_outlet_url(url, outlet_hosts):
        return None
    parsed = urllib.parse.urlsplit(url)
    opener = urllib.request.build_opener(_RestrictedRedirect(outlet_hosts))
    robots_url = f"https://{parsed.hostname}/robots.txt"
    try:
        cached_rules = robots_cache.get(parsed.hostname) if robots_cache is not None else None
        if cached_rules == "__cf_blocked__":
            return None
        rules = cached_rules
        if rules is None:
            request = urllib.request.Request(robots_url, headers={"User-Agent": USER_AGENT})
            with opener.open(request, timeout=10) as response:
                robots = response.read(500_001)
            if len(robots) > 500_000:
                raise ValueError("robots.txt exceeds the size limit")
            rules = urllib.robotparser.RobotFileParser()
            rules.parse(robots.decode("utf-8", errors="replace").splitlines())
            if robots_cache is not None:
                robots_cache[parsed.hostname] = rules
        if not rules.can_fetch(USER_AGENT, url):
            logging.info("EPU full text excluded by robots.txt: %s", source)
            return None
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with opener.open(request, timeout=12) as response:
            content = response.read(2_000_001)
        if len(content) > 2_000_000:
            raise ValueError("Article exceeds the size limit")
        parser = _Paragraphs()
        parser.feed(content.decode("utf-8", errors="replace"))
        body = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
        if body and not _is_js_wall_text(body):
            return body
        # Fallback for JS-rendered WordPress outlets (e.g. zimbabwe-independent.com) via same-host wp-json
        slug = parsed.path.rstrip("/").rsplit("/", 1)[-1]
        if slug and re.fullmatch(r"[A-Za-z0-9_-]{3,160}", slug):
            wp_url = f"https://{parsed.hostname}/wp-json/wp/v2/posts?" + urllib.parse.urlencode({
                "slug": slug,
                "_fields": "content,excerpt",
            })
            if rules.can_fetch(USER_AGENT, wp_url):
                wp_req = urllib.request.Request(wp_url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
                with opener.open(wp_req, timeout=12) as wp_resp:
                    wp_raw = wp_resp.read(1_000_001)
                if len(wp_raw) <= 1_000_000:
                    wp_posts = json.loads(wp_raw.decode("utf-8", errors="replace"))
                    if isinstance(wp_posts, list) and wp_posts:
                        rendered = (wp_posts[0].get("content") or {}).get("rendered", "")
                        wp_body = _strip_html_text(rendered)
                        if wp_body and not _is_js_wall_text(wp_body):
                            return wp_body
        return None
    except urllib.error.HTTPError as error:
        if error.code in (401, 403) and robots_cache is not None and parsed.hostname:
            robots_cache[parsed.hostname] = "__cf_blocked__"
            logging.info("EPU host %s returned HTTP %s (Cloudflare/WAF); skipping further direct body fetches this run", parsed.hostname, error.code)
        else:
            logging.warning("EPU full text unavailable for %s: %s", source, error)
        return None
    except (OSError, ValueError, UnicodeError) as error:
        logging.warning("EPU full text unavailable for %s: %s", source, error)
        return None


def _full_text_backfill_limit():
    raw = os.environ.get("EPU_FULL_TEXT_BACKFILL_LIMIT", str(DEFAULT_FULL_TEXT_BACKFILL_LIMIT)).strip()
    try:
        return max(0, min(200, int(raw)))
    except ValueError:
        return DEFAULT_FULL_TEXT_BACKFILL_LIMIT


def _backfill_authorized_articles(db, authorized, robots_cache):
    limit = _full_text_backfill_limit()
    if not authorized or limit <= 0:
        return 0
    rows = db.execute(
        "SELECT id, source, title, url, text FROM articles "
        "WHERE text_kind = 'rss' ORDER BY period DESC, captured_at DESC LIMIT ?",
        (limit * 4,),
    ).fetchall()
    upgraded = 0
    attempted = 0
    for article_id, source, title, url, existing_text in rows:
        if attempted >= limit:
            break
        if source not in HOSTS:
            continue
        outlet_hosts = _source_authorized_hosts(source, authorized)
        if not outlet_hosts or not _is_outlet_url(url, outlet_hosts):
            continue
        attempted += 1
        body = fetch_authorized_body(source, url, authorized, robots_cache=robots_cache)
        time.sleep(0.35)
        if not body or len(body) < 120:
            continue
        full_text = f"{title}. {body}" if title else body
        if len(full_text) <= len(existing_text or ""):
            continue
        is_epu = int(is_epu_article(full_text))
        db.execute(
            "UPDATE articles SET text = ?, text_kind = 'full', is_epu = ? WHERE id = ?",
            (full_text, is_epu, article_id),
        )
        db.execute(
            "UPDATE article_audit SET scoring_scope = 'full_article', is_epu = ? WHERE uid = ?",
            (is_epu, article_id),
        )
        upgraded += 1
    return upgraded


def collect_once():
    authorized = _parse_authorized_hosts()
    robots_cache = {}
    now = datetime.now(timezone.utc).isoformat()
    min_period = _min_archive_period()
    statuses = {}
    with closing(connect_archive()) as db, db:
        for source, urls in FEEDS.items():
            successes = 0
            added = 0
            usable_items = 0
            feed_errors = []
            blocked_hosts = set()
            feed_urls = list(urls) + [FALLBACK_FEEDS[source]]
            bing_url = BING_FALLBACK_FEEDS.get(source)
            for url in feed_urls:
                if url == FALLBACK_FEEDS[source] and usable_items >= 20:
                    continue
                url_host = (urllib.parse.urlparse(url).hostname or "").lower()
                if url_host and url_host in blocked_hosts and url != FALLBACK_FEEDS[source]:
                    continue
                try:
                    entries = _parse_outlet_feed(_read_url(url))
                except (OSError, ValueError, ET.ParseError) as error:
                    err_text = str(error)
                    if ("401" in err_text or "403" in err_text) and url_host and url != FALLBACK_FEEDS[source]:
                        blocked_hosts.add(url_host)
                    feed_errors.append(err_text)
                    logging.debug("EPU RSS mirror unavailable for %s (%s): %s", source, url_host or url, error)
                    continue
                successes += 1
                for entry in entries:
                    if url == FALLBACK_FEEDS[source]:
                        src_lc = str(entry.get("source") or "").strip().lower()
                        primary_ch = (INDEXED_OUTLET_CHANNELS.get(source) or ())[0:1]
                        trusted = {
                            ts for ch in primary_ch
                            for ts in ch.get("trusted_sources", ())
                        }
                        if ALIASES.get(src_lc) != source and src_lc not in trusted:
                            continue
                    text = entry.get("text", "").strip()
                    link = entry.get("link", "").strip()
                    published = entry.get("published", "")
                    if not text or not link or not published:
                        continue
                    try:
                        date = parsedate_to_datetime(published)
                    except (TypeError, ValueError, OverflowError):
                        try:
                            date = datetime.fromisoformat(published.replace("Z", "+00:00"))
                        except ValueError:
                            continue
                    if date is None:
                        continue
                    period = date.strftime("%Y-%m")
                    if period < min_period:
                        continue
                    title = entry.get("title", "").strip()
                    if not title:
                        continue
                    usable_items += 1
                    identity = f"{source}|{date.strftime('%Y-%m-%d')}|{title.strip().lower()}"
                    article_id = hashlib.sha256(identity.encode("utf-8")).hexdigest()
                    if db.execute("SELECT 1 FROM articles WHERE id = ?", (article_id,)).fetchone():
                        continue
                    body = fetch_authorized_body(source, link, authorized, robots_cache=robots_cache)
                    if _source_authorized_hosts(source, authorized) and _is_outlet_url(
                        link, _source_authorized_hosts(source, authorized)
                    ):
                        time.sleep(0.35)
                    if body:
                        text = title + ". " + body
                    is_epu = int(is_epu_article(text))
                    db.execute(
                        "INSERT INTO articles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (article_id, source, period, title, link, text,
                         "full" if body else "rss", is_epu, now),
                    )
                    db.execute(
                        "INSERT INTO article_audit VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (article_id, now, source, period,
                         "full_article" if body else "title_and_snippet",
                         "google_news_rss" if url == FALLBACK_FEEDS[source] else "direct_rss",
                         is_epu),
                    )
                    added += 1
            wp_json_url = WP_JSON_FEEDS.get(source)
            if wp_json_url and usable_items < 25:
                try:
                    wp_entries = _parse_wp_json_feed(_read_url(wp_json_url))
                    if wp_entries:
                        successes += 1
                    for entry in wp_entries:
                        text = entry.get("text", "").strip()
                        link = entry.get("link", "").strip()
                        published = entry.get("published", "")
                        title = entry.get("title", "").strip()
                        if not text or not link or not published or not title:
                            continue
                        try:
                            date = datetime.fromisoformat(published.replace("Z", "+00:00"))
                        except ValueError:
                            continue
                        period = date.strftime("%Y-%m")
                        if period < min_period:
                            continue
                        usable_items += 1
                        identity = f"{source}|{date.strftime('%Y-%m-%d')}|{title.strip().lower()}"
                        article_id = hashlib.sha256(identity.encode("utf-8")).hexdigest()
                        existing = db.execute("SELECT text_kind, LENGTH(text) FROM articles WHERE id = ?", (article_id,)).fetchone()
                        if existing:
                            if existing[0] == "rss" and entry.get("is_rich_body") and len(text) > int(existing[1] or 0):
                                is_epu = int(is_epu_article(text))
                                db.execute(
                                    "UPDATE articles SET text = ?, text_kind = 'full', is_epu = ? WHERE id = ?",
                                    (text, is_epu, article_id),
                                )
                                db.execute(
                                    "UPDATE article_audit SET scoring_scope = 'full_article', is_epu = ? WHERE uid = ?",
                                    (is_epu, article_id),
                                )
                            continue
                        is_rich = bool(entry.get("is_rich_body"))
                        is_epu = int(is_epu_article(text))
                        db.execute(
                            "INSERT INTO articles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (article_id, source, period, title, link, text,
                             "full" if is_rich else "rss", is_epu, now),
                        )
                        db.execute(
                            "INSERT INTO article_audit VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (article_id, now, source, period,
                             "full_article" if is_rich else "title_and_snippet",
                             "direct_wp_json", is_epu),
                        )
                        added += 1
                except (OSError, ValueError) as error:
                    feed_errors.append(str(error))
                    logging.debug("EPU WP-JSON feed unavailable for %s: %s", source, error)
            if successes == 0 and source in ("The Chronicle", "Business Weekly"):
                idx_added, idx_usable, idx_ok = _collect_indexed_recent(db, source, min_period, now)
                added += idx_added
                usable_items += idx_usable
                if idx_ok:
                    successes += 1
            if successes == 0 and bing_url:
                try:
                    bing_entries = _parse_outlet_feed(_read_url(bing_url))
                    successes += 1
                    outlet_hosts = OUTLET_HOSTS.get(source, (HOSTS[source],))
                    for entry in bing_entries:
                        text = entry.get("text", "").strip()
                        link = entry.get("link", "").strip()
                        published = entry.get("published", "")
                        src_tag = str(entry.get("source") or "").strip().lower()
                        link_lc = link.lower()
                        host_match = any(h in link_lc for h in outlet_hosts)
                        alias_match = ALIASES.get(src_tag) == source
                        if not (host_match or alias_match):
                            continue
                        if not text or not link or not published:
                            continue
                        try:
                            date = parsedate_to_datetime(published)
                        except (TypeError, ValueError, OverflowError):
                            try:
                                date = datetime.fromisoformat(published.replace("Z", "+00:00"))
                            except ValueError:
                                continue
                        if date is None:
                            continue
                        period = date.strftime("%Y-%m")
                        if period < min_period:
                            continue
                        title = entry.get("title", "").strip()
                        if not title:
                            continue
                        usable_items += 1
                        identity = f"{source}|{date.strftime('%Y-%m-%d')}|{title.strip().lower()}"
                        article_id = hashlib.sha256(identity.encode("utf-8")).hexdigest()
                        if db.execute("SELECT 1 FROM articles WHERE id = ?", (article_id,)).fetchone():
                            continue
                        is_epu = int(is_epu_article(text))
                        db.execute(
                            "INSERT INTO articles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (article_id, source, period, title, link, text, "rss", is_epu, now),
                        )
                        db.execute(
                            "INSERT INTO article_audit VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (article_id, now, source, period, "title_and_snippet", "bing_news_rss", is_epu),
                        )
                        added += 1
                except (OSError, ValueError, ET.ParseError) as error:
                    feed_errors.append(str(error))
                    logging.debug("EPU Bing fallback unavailable for %s: %s", source, error)
            if successes == 0 and feed_errors:
                logging.warning("EPU all feeds unavailable for %s: %s", source, feed_errors[0])
            statuses[source] = {
                "available": successes > 0, "feeds_ok": successes,
                "usable_items": usable_items, "articles_added": added,
            }
        backfilled = _backfill_authorized_articles(db, authorized, robots_cache)
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('last_collection', ?)",
                   (json.dumps({"updated_at": now, "sources": statuses, "full_text_backfilled": backfilled}),))
    return statuses


def _validate_period(period):
    value = str(period or "").strip()
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
        raise ValueError(f"Invalid period '{value}'; expected YYYY-MM.")
    if value < "2020-01":
        raise ValueError("Backfill start period must be 2020-01 or later.")
    return value


def _next_period(period):
    year, month = (int(part) for part in period.split("-"))
    if month == 12:
        return f"{year + 1:04d}-01"
    return f"{year:04d}-{month + 1:02d}"


def _iter_periods(start_period, end_period):
    start = _validate_period(start_period)
    end = _validate_period(end_period)
    if start > end:
        raise ValueError("Backfill start period cannot be after end period.")
    periods = []
    cur = start
    while cur <= end:
        periods.append(cur)
        if len(periods) > 84:
            raise ValueError("Backfill range cannot exceed 84 months per run.")
        cur = _next_period(cur)
    return periods


def _clean_syndicated_title(title):
    cleaned = str(title or "").strip()
    cleaned = re.sub(r"\s*[-–|]\s*(Herald\.co\.zw|PressReader|Chronicle \(Zimbabwe\)|Business Weekly)\s*$", "", cleaned, flags=re.I)
    cleaned = re.sub(r"\s*\|\s*Chronicle \(Zimbabwe\)\s*$", "", cleaned, flags=re.I)
    return cleaned.strip() or str(title or "").strip()


def _parse_entry_date(published):
    if not published:
        return None
    try:
        return parsedate_to_datetime(published)
    except (TypeError, ValueError, OverflowError):
        try:
            return datetime.fromisoformat(str(published).replace("Z", "+00:00"))
        except ValueError:
            return None


def _upsert_backfill_article(
    db, source, period, date_ymd, title, link, text, is_rich, origin_type, now,
    force_epu=False, scoring_scope=None,
):
    identity = f"{source}|{date_ymd}|{title.strip().lower()}"
    article_id = hashlib.sha256(identity.encode("utf-8")).hexdigest()
    computed_epu = 1 if (force_epu or is_epu_article(text)) else 0
    scope = scoring_scope or ("full_article" if is_rich else "title_and_snippet")
    kind = "full" if is_rich else ("indexed" if scope == "indexed_full_text" else "rss")
    existing = db.execute(
        "SELECT text_kind, LENGTH(text), is_epu FROM articles WHERE id = ?",
        (article_id,),
    ).fetchone()
    if existing:
        ex_kind, ex_len, ex_epu = existing
        if ex_kind != "full" and is_rich and len(text) > int(ex_len or 0):
            db.execute(
                "UPDATE articles SET text = ?, text_kind = 'full', is_epu = ? WHERE id = ?",
                (text, computed_epu, article_id),
            )
            db.execute(
                "UPDATE article_audit SET scoring_scope = 'full_article', is_epu = ? WHERE uid = ?",
                (computed_epu, article_id),
            )
            return "upgraded"
        if force_epu and int(ex_epu or 0) == 0:
            new_kind = ex_kind if ex_kind == "full" else "indexed"
            db.execute(
                "UPDATE articles SET is_epu = 1, text_kind = ? WHERE id = ?",
                (new_kind, article_id),
            )
            db.execute(
                "UPDATE article_audit SET scoring_scope = ?, origin_type = ?, is_epu = 1 WHERE uid = ?",
                (scope, origin_type, article_id),
            )
            return "upgraded"
        return "skipped"
    db.execute(
        "INSERT INTO articles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (article_id, source, period, title, link, text, kind, computed_epu, now),
    )
    db.execute(
        "INSERT INTO article_audit VALUES (?, ?, ?, ?, ?, ?, ?)",
        (article_id, now, source, period, scope, origin_type, computed_epu),
    )
    return "added"


def _is_expected_upstream_http_block(err):
    if isinstance(err, urllib.error.HTTPError) and err.code in (401, 403, 429, 503):
        return True
    err_text = str(err or "")
    return any(code in err_text for code in ("401", "403", "429", "503"))


def _fetch_gnews_channel(query, trusted_sources, source):
    locale_params = (
        {"q": query, "hl": "en-ZW", "gl": "ZW", "ceid": "ZW:en"},
        {"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"},
    )
    entries = None
    last_err = None
    for idx, params in enumerate(locale_params):
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(params)
        try:
            entries = _parse_outlet_feed(_read_url(url))
            break
        except (OSError, ValueError, ET.ParseError) as err:
            last_err = err
            if idx == 0 and _is_expected_upstream_http_block(err):
                time.sleep(0.35)
                continue
            raise
    if entries is None:
        if last_err:
            raise last_err
        return []
    matched = []
    for entry in entries:
        src_lc = str(entry.get("source") or "").strip().lower()
        if ALIASES.get(src_lc) != source and src_lc not in trusted_sources:
            continue
        matched.append(entry)
    return matched


def _collect_indexed_recent(db, source, min_period, now):
    """Two-pass recent (30-day) full-text indexed BBD collection for Cloudflare-gated Zimpapers desks."""
    channels = INDEXED_OUTLET_CHANNELS.get(source, ())
    if not channels:
        return 0, 0, False
    added = 0
    usable = 0
    any_ok = False
    seen_all = set()
    for ch in channels:
        trusted = tuple(ch.get("trusted_sources", ()))
        origin = ch.get("origin", "gnews_fulltext_query")
        for is_epu_pass in (False, True):
            q = f"{ch['query']} {INDEXED_BBD_EPU_QUERY} when:30d" if is_epu_pass else f"{ch['query']} when:30d"
            try:
                entries = _fetch_gnews_channel(q, trusted, source)
                any_ok = True
            except (OSError, ValueError, ET.ParseError) as err:
                if _is_expected_upstream_http_block(err):
                    logging.debug("EPU indexed recent unavailable for %s: %s", source, err)
                else:
                    logging.warning("EPU indexed recent error for %s: %s", source, err)
                continue
            for entry in entries:
                dt = _parse_entry_date(entry.get("published", ""))
                if dt is None:
                    continue
                period = dt.strftime("%Y-%m")
                if period < min_period:
                    continue
                title = _clean_syndicated_title(entry.get("title", ""))
                text = entry.get("text", "").strip()
                link = entry.get("link", "").strip()
                if not title or not text or not link:
                    continue
                key = f"{dt.strftime('%Y-%m-%d')}|{title.lower()}"
                if key not in seen_all:
                    seen_all.add(key)
                    usable += 1
                outcome = _upsert_backfill_article(
                    db, source, period, dt.strftime("%Y-%m-%d"),
                    title, link, text, False,
                    origin if is_epu_pass else f"{origin}_base",
                    now,
                    force_epu=is_epu_pass,
                    scoring_scope="indexed_full_text",
                )
                if outcome == "added":
                    added += 1
            time.sleep(0.12)
    return added, usable, any_ok


def _backfill_indexed_outlet(db, source, period, next_p, now):
    """Two-pass historical BBD search (Pass 1: outlet denominator, Pass 2: full-text tripartite EPU hits)."""
    channels = INDEXED_OUTLET_CHANNELS.get(source, ())
    seen_total = {}
    seen_epu = {}
    src_added = 0
    src_upgraded = 0
    for ch in channels:
        trusted = tuple(ch.get("trusted_sources", ()))
        origin = ch.get("origin", "gnews_fulltext_query")
        base_q = f"{ch['query']} after:{period}-01 before:{next_p}-01"
        epu_q = f"{ch['query']} {INDEXED_BBD_EPU_QUERY} after:{period}-01 before:{next_p}-01"
        for is_epu_pass, q in ((False, base_q), (True, epu_q)):
            try:
                entries = _fetch_gnews_channel(q, trusted, source)
            except (OSError, ValueError, ET.ParseError) as err:
                if _is_expected_upstream_http_block(err):
                    logging.debug("EPU backfill indexed unavailable for %s (%s): %s", source, period, err)
                else:
                    logging.warning("EPU backfill indexed error for %s (%s): %s", source, period, err)
                entries = []
            for entry in entries:
                dt = _parse_entry_date(entry.get("published", ""))
                if dt is None or dt.strftime("%Y-%m") != period:
                    continue
                title = _clean_syndicated_title(entry.get("title", ""))
                text = entry.get("text", "").strip()
                link = entry.get("link", "").strip()
                if not title or not text or not link:
                    continue
                date_ymd = dt.strftime("%Y-%m-%d")
                key = f"{date_ymd}|{title.lower()}"
                rec = (date_ymd, title, link, text, origin)
                seen_total.setdefault(key, rec)
                if is_epu_pass or is_epu_article(text):
                    seen_epu[key] = rec
            time.sleep(0.15)
    for key, (date_ymd, title, link, text, origin) in seen_total.items():
        is_epu_hit = key in seen_epu
        outcome = _upsert_backfill_article(
            db, source, period, date_ymd, title, link, text, False,
            origin if is_epu_hit else f"{origin}_base",
            now,
            force_epu=is_epu_hit,
            scoring_scope="indexed_full_text",
        )
        if outcome == "added":
            src_added += 1
        elif outcome == "upgraded":
            src_upgraded += 1
    scanned_total = len(seen_total)
    scanned_epu = len(seen_epu)
    if scanned_total > 0:
        existing_census = db.execute(
            "SELECT census_total, full_text_scanned, full_text_epu, is_complete "
            "FROM monthly_census WHERE period = ? AND source = ?",
            (period, source),
        ).fetchone()
        if existing_census:
            if scanned_total >= int(existing_census[1] or 0) or scanned_epu > int(existing_census[2] or 0):
                db.execute(
                    "UPDATE monthly_census SET census_total = ?, full_text_scanned = ?, "
                    "full_text_epu = ?, is_complete = 0, updated_at = ? "
                    "WHERE period = ? AND source = ?",
                    (max(scanned_total, int(existing_census[0] or 0)),
                     scanned_total, scanned_epu, now, period, source),
                )
        else:
            db.execute(
                "INSERT INTO monthly_census VALUES (?, ?, ?, ?, ?, ?, ?)",
                (period, source, scanned_total, scanned_total, scanned_epu, 0, now),
            )
    return scanned_total, src_added, src_upgraded


def backfill_period(db, period, max_pages_per_month=1, sources=None, now=None):
    """Backfill one YYYY-MM month from open WordPress REST APIs and Google News date-range RSS."""
    period = _validate_period(period)
    next_p = _next_period(period)
    pages_limit = max(1, min(5, int(max_pages_per_month)))
    target_sources = list(SOURCES) if not sources else [s for s in sources if s in SOURCES]
    if not target_sources:
        raise ValueError("No valid outlets specified for backfill.")
    now = now or datetime.now(timezone.utc).isoformat()
    after_iso = f"{period}-01T00:00:00Z"
    before_iso = f"{next_p}-01T00:00:00Z"
    period_added = 0
    period_upgraded = 0
    by_source = {}

    for source in target_sources:
        src_added = 0
        src_upgraded = 0
        src_fetched = 0
        wp_base = WP_JSON_BASE_URLS.get(source)
        if wp_base:
            census_published = 0
            scanned_total = 0
            scanned_epu = 0
            reached_end = False
            store_all_bodies = period >= "2026-01"
            for page in range(1, pages_limit + 1):
                query = urllib.parse.urlencode({
                    "after": after_iso,
                    "before": before_iso,
                    "per_page": 100,
                    "page": page,
                    "orderby": "date",
                    "order": "desc",
                    "_fields": "date_gmt,link,title,content,excerpt",
                })
                url = f"{wp_base}?{query}"
                try:
                    raw, headers = _read_url_with_headers(url, limit=5_000_000)
                    entries = _parse_wp_json_feed(raw)
                    wp_total_hdr = headers.get("x-wp-total")
                    if wp_total_hdr and str(wp_total_hdr).isdigit():
                        census_published = max(census_published, int(wp_total_hdr))
                except urllib.error.HTTPError as err:
                    if err.code == 400:
                        reached_end = True
                        break
                    if _is_expected_upstream_http_block(err):
                        logging.debug("EPU backfill WP-JSON unavailable for %s (%s p%d): %s", source, period, page, err)
                    else:
                        logging.warning("EPU backfill WP-JSON error for %s (%s p%d): %s", source, period, page, err)
                    break
                except (OSError, ValueError) as err:
                    if _is_expected_upstream_http_block(err):
                        logging.debug("EPU backfill WP-JSON unavailable for %s (%s p%d): %s", source, period, page, err)
                    else:
                        logging.warning("EPU backfill WP-JSON error for %s (%s p%d): %s", source, period, page, err)
                    break
                if not entries:
                    reached_end = True
                    break
                src_fetched += len(entries)
                for entry in entries:
                    title = entry.get("title", "").strip()
                    text = entry.get("text", "").strip()
                    link = entry.get("link", "").strip()
                    published = entry.get("published", "")
                    if not title or not text or not link or not published:
                        continue
                    try:
                        dt = datetime.fromisoformat(published.replace("Z", "+00:00"))
                    except ValueError:
                        continue
                    if dt.strftime("%Y-%m") != period:
                        continue
                    is_rich = bool(entry.get("is_rich_body"))
                    epu_hit = is_epu_article(text)
                    scanned_total += 1
                    if epu_hit:
                        scanned_epu += 1
                    # Disk-safe archival: always store EPU-matched articles + all >=2026 articles;
                    # pre-2026 non-EPU counts are persisted compactly in monthly_census
                    if store_all_bodies or epu_hit:
                        outcome = _upsert_backfill_article(
                            db, source, period, dt.strftime("%Y-%m-%d"),
                            title, link, text, is_rich,
                            "historical_wp_json", now,
                        )
                        if outcome == "added":
                            src_added += 1
                        elif outcome == "upgraded":
                            src_upgraded += 1
                if len(entries) < 100:
                    reached_end = True
                    break
                time.sleep(0.15)
            if scanned_total > 0 or census_published > 0:
                effective_published = max(census_published, scanned_total)
                is_complete = int(reached_end or (effective_published > 0 and scanned_total >= effective_published))
                existing_census = db.execute(
                    "SELECT census_total, full_text_scanned, full_text_epu, is_complete "
                    "FROM monthly_census WHERE period = ? AND source = ?",
                    (period, source),
                ).fetchone()
                if existing_census:
                    # Keep whichever scan achieved deeper coverage for this month
                    if scanned_total >= int(existing_census[1] or 0):
                        db.execute(
                            "UPDATE monthly_census SET census_total = ?, full_text_scanned = ?, "
                            "full_text_epu = ?, is_complete = ?, updated_at = ? "
                            "WHERE period = ? AND source = ?",
                            (max(effective_published, int(existing_census[0] or 0)),
                             scanned_total, scanned_epu, max(is_complete, int(existing_census[3] or 0)),
                             now, period, source),
                        )
                else:
                    db.execute(
                        "INSERT INTO monthly_census VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (period, source, effective_published, scanned_total, scanned_epu, is_complete, now),
                    )
        elif source in INDEXED_OUTLET_CHANNELS:
            src_fetched, src_added, src_upgraded = _backfill_indexed_outlet(
                db, source, period, next_p, now,
            )
        period_added += src_added
        period_upgraded += src_upgraded
        by_source[source] = {"fetched": src_fetched, "added": src_added, "upgraded": src_upgraded}

    return {
        "period": period,
        "articles_added": period_added,
        "articles_upgraded": period_upgraded,
        "by_source": by_source,
    }


def backfill_archive(start_period=None, end_period=None, max_pages_per_month=1, sources=None):
    """Run month-by-month historical archive backfill and persist progress metadata."""
    start = _validate_period(start_period or _min_archive_period())
    end = _validate_period(end_period or datetime.now(timezone.utc).strftime("%Y-%m"))
    pages_limit = max(1, min(5, int(max_pages_per_month)))
    periods = list(reversed(_iter_periods(start, end)))
    now = datetime.now(timezone.utc).isoformat()
    total_added = 0
    total_upgraded = 0
    by_period = {}

    for period in periods:
        with closing(connect_archive()) as db, db:
            result = backfill_period(
                db, period, max_pages_per_month=pages_limit, sources=sources, now=now,
            )
            total_added += result["articles_added"]
            total_upgraded += result["articles_upgraded"]
            by_period[period] = {
                "added": result["articles_added"],
                "upgraded": result["articles_upgraded"],
            }

    summary = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "start_period": start,
        "end_period": end,
        "max_pages_per_month": pages_limit,
        "months_processed": len(periods),
        "articles_added": total_added,
        "articles_upgraded": total_upgraded,
        "by_period": by_period,
    }
    with closing(connect_archive()) as db, db:
        db.execute(
            "INSERT OR REPLACE INTO metadata VALUES ('last_backfill', ?)",
            (json.dumps(summary),),
        )
    return summary


def _auto_backfill_sparse_months():
    """Prioritize deepening actual 2025-2026 data (3-page core full-text + 2025 Zimpapers) and fill any uncensused gaps."""
    flag = _clean_env_value(os.environ.get("EPU_AUTO_HISTORICAL_BACKFILL", "")).lower()
    if flag != "true":
        return None
    raw_limit = _clean_env_value(os.environ.get("EPU_AUTO_BACKFILL_MONTHS_PER_CYCLE", "6"))
    try:
        months_per_cycle = max(1, min(12, int(raw_limit)))
    except ValueError:
        months_per_cycle = 6
    min_period = _min_archive_period()
    current_period = datetime.now(timezone.utc).strftime("%Y-%m")
    all_periods = list(reversed(_iter_periods(min_period, current_period)))

    with closing(connect_archive()) as db:
        core_placeholders = ",".join("?" for _ in CORE_BBD_SOURCES)
        census_outlets_by_period = dict(db.execute(
            f"SELECT period, COUNT(DISTINCT source) FROM monthly_census "
            f"WHERE period >= ? AND source IN ({core_placeholders}) AND full_text_scanned >= 10 "
            f"GROUP BY period",
            (min_period, *CORE_BBD_SOURCES),
        ).fetchall())
        # Track incomplete 2026+ core months still capped at shallow page-1 (<250 articles while more exist)
        shallow_2026_periods = {
            row[0] for row in db.execute(
                f"SELECT DISTINCT period FROM monthly_census "
                f"WHERE period >= '2026-01' AND source IN ({core_placeholders}) "
                f"AND is_complete = 0 AND full_text_scanned < 250 AND census_total > full_text_scanned",
                CORE_BBD_SOURCES,
            ).fetchall()
        }
        # Track Zimpapers indexed coverage (Chronicle + Business Weekly) across 2025-2026+
        zimpapers_outlets = ("The Chronicle", "Business Weekly")
        zimpapers_placeholders = ",".join("?" for _ in zimpapers_outlets)
        zimpapers_by_period = dict(db.execute(
            f"SELECT period, COUNT(DISTINCT source) FROM monthly_census "
            f"WHERE period >= '2025-01' AND source IN ({zimpapers_placeholders}) AND full_text_scanned >= 10 "
            f"GROUP BY period",
            zimpapers_outlets,
        ).fetchall())
        row = db.execute("SELECT value FROM metadata WHERE key='auto_census_attempted'").fetchone()
        attempted = set(json.loads(row[0])) if row else set()
        z_row = db.execute("SELECT value FROM metadata WHERE key='auto_zimpapers_2025_attempted'").fetchone()
        z_attempted = set(json.loads(z_row[0])) if z_row else set()
        deep_row = db.execute("SELECT value FROM metadata WHERE key='auto_deep_2026_attempted'").fetchone()
        deep_attempted = set(json.loads(deep_row[0])) if deep_row else set()

    # Build prioritized work queue:
    # 1) Current month live deep refresh + incomplete 2026 core months (pages=3 -> up to 300 full articles/outlet/mo)
    # 2) 2025-2026 months missing Chronicle/Business Weekly indexed BBD coverage
    # 3) Any remaining uncensused older months
    tasks = []
    seen_periods = set()
    for p in all_periods:
        if len(tasks) >= months_per_cycle:
            break
        needs_core = int(census_outlets_by_period.get(p, 0)) < 3 and (p == current_period or p not in attempted)
        needs_deep = p >= "2026-01" and (p == current_period or (p in shallow_2026_periods and p not in deep_attempted))
        needs_zimp = p >= "2025-01" and int(zimpapers_by_period.get(p, 0)) < 2 and (p == current_period or p not in z_attempted)
        if not (needs_core or needs_deep or needs_zimp):
            continue
        if p in seen_periods:
            continue
        seen_periods.add(p)
        if needs_deep:
            tasks.append((p, 3, None, "deep_actual"))
        elif needs_core:
            tasks.append((p, 1, None, "core_gap"))
        else:
            tasks.append((p, 1, ["The Herald", "The Chronicle", "Business Weekly"], "zimpapers_enrich"))

    if not tasks:
        return None

    now = datetime.now(timezone.utc).isoformat()
    total_added = 0
    total_upgraded = 0
    by_period = {}
    for period, pages_n, target_sources, mode in tasks:
        with closing(connect_archive()) as db, db:
            result = backfill_period(
                db, period, max_pages_per_month=pages_n, sources=target_sources, now=now,
            )
            total_added += result["articles_added"]
            total_upgraded += result["articles_upgraded"]
            by_period[period] = {
                "mode": mode,
                "pages": pages_n,
                "added": result["articles_added"],
                "upgraded": result["articles_upgraded"],
            }
            if period != current_period:
                if target_sources is None:
                    attempted.add(period)
                    db.execute(
                        "INSERT OR REPLACE INTO metadata VALUES ('auto_census_attempted', ?)",
                        (json.dumps(sorted(attempted)),),
                    )
                if mode == "deep_actual":
                    deep_attempted.add(period)
                    db.execute(
                        "INSERT OR REPLACE INTO metadata VALUES ('auto_deep_2026_attempted', ?)",
                        (json.dumps(sorted(deep_attempted)),),
                    )
                if period >= "2025-01":
                    z_attempted.add(period)
                    db.execute(
                        "INSERT OR REPLACE INTO metadata VALUES ('auto_zimpapers_2025_attempted', ?)",
                        (json.dumps(sorted(z_attempted)),),
                    )
    summary = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "auto_deep_actual",
        "months_processed": len(tasks),
        "periods": [t[0] for t in tasks],
        "articles_added": total_added,
        "articles_upgraded": total_upgraded,
        "by_period": by_period,
    }
    with closing(connect_archive()) as db, db:
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('last_backfill', ?)", (json.dumps(summary),))
    return summary


def load_archive():
    min_period = _min_archive_period()
    with closing(connect_archive()) as db:
        grouped = db.execute(
            "SELECT period, source, SUM(is_epu), COUNT(*), MAX(captured_at) "
            "FROM articles WHERE period >= ? GROUP BY period, source ORDER BY period",
            (min_period,),
        ).fetchall()
        census_rows = db.execute(
            "SELECT period, source, census_total, full_text_scanned, full_text_epu, is_complete, updated_at "
            "FROM monthly_census WHERE period >= ? ORDER BY period",
            (min_period,),
        ).fetchall()
        state = db.execute("SELECT value FROM metadata WHERE key='last_collection'").fetchone()
        sheet = db.execute("SELECT value FROM metadata WHERE key='sheet_sync'").fetchone()
        health = db.execute("SELECT value FROM metadata WHERE key='pipeline_health'").fetchone()
        backfill_meta = db.execute("SELECT value FROM metadata WHERE key='last_backfill'").fetchone()
        audit = db.execute(
            "SELECT month, source, scoring_scope, origin_type, is_epu, COUNT(*) "
            "FROM article_audit GROUP BY month, source, scoring_scope, origin_type, is_epu "
            "ORDER BY month, source"
        ).fetchall()
        kind_counts = dict(db.execute(
            "SELECT text_kind, COUNT(*) FROM articles WHERE period >= ? GROUP BY text_kind",
            (min_period,),
        ).fetchall())
        article_full_by_ps = dict(db.execute(
            "SELECT period || '|' || source, COUNT(*) FROM articles "
            "WHERE period >= ? AND text_kind = 'full' GROUP BY period, source",
            (min_period,),
        ).fetchall())
        article_rows = db.execute(
            "SELECT period, source, title, url, text, text_kind, is_epu, captured_at "
            "FROM articles WHERE period >= ? ORDER BY period DESC, (text_kind = 'full') DESC, captured_at DESC",
            (min_period,),
        ).fetchall()
    try:
        authorized_hosts = sorted(_parse_authorized_hosts())
    except ValueError:
        authorized_hosts = []
    # Compute live tripartite lexicon telemetry directly from archived articles
    pillar_term_counts = {
        "economy": {},
        "policy": {},
        "uncertainty": {},
    }
    outlet_term_counts = {src: {"economy": {}, "policy": {}, "uncertainty": {}} for src in SOURCES}
    period_term_counts = {}
    period_pillars = {}
    period_channel_counts = {}
    driver_pairs = {}
    sample_matches = []
    matches_per_period = {}
    matches_per_period_source = {}
    for period, source, title, article_url, text, text_kind, is_epu, _captured_at in article_rows:
        terms = extract_epu_terms(text)
        epu_flag = bool(is_epu)
        p_entry = period_pillars.setdefault(period, {
            "period": period, "economy_articles": 0, "policy_articles": 0,
            "uncertainty_articles": 0, "epu_articles": 0, "total_articles": 0,
        })
        p_entry["total_articles"] += 1
        if terms["economy"]:
            p_entry["economy_articles"] += 1
        if terms["policy"]:
            p_entry["policy_articles"] += 1
        if terms["uncertainty"]:
            p_entry["uncertainty_articles"] += 1
        if epu_flag:
            p_entry["epu_articles"] += 1
            ch_list = extract_policy_channels(text)
            ch_bucket = period_channel_counts.setdefault(period, {"_epu_total": 0})
            ch_bucket["_epu_total"] += 1
            for ch_key in ch_list:
                ch_bucket[ch_key] = ch_bucket.get(ch_key, 0) + 1
            p_cnt = matches_per_period.get(period, 0)
            ps_cnt = matches_per_period_source.get((period, source), 0)
            if len(sample_matches) < 108 and p_cnt < 9 and ps_cnt < 2:
                matches_per_period[period] = p_cnt + 1
                matches_per_period_source[(period, source)] = ps_cnt + 1
                safe_url = article_url if isinstance(article_url, str) and article_url.startswith("https://") else ""
                clean_body = re.sub(r"\s+", " ", (text or "")).strip()
                # Extract a short informative excerpt beyond the title
                title_clean = (title or "").strip()
                excerpt_src = clean_body[len(title_clean):].lstrip(" .:-—") if title_clean and clean_body.lower().startswith(title_clean.lower()) else clean_body
                snippet = excerpt_src[:180].rstrip()
                if len(excerpt_src) > 180:
                    snippet += "…"
                sample_matches.append({
                    "period": period,
                    "source": source,
                    "title": title_clean[:140],
                    "url": safe_url,
                    "snippet": snippet,
                    "text_kind": text_kind,
                    "channels": ch_list,
                    "economy": terms["economy"][:6],
                    "policy": terms["policy"][:6],
                    "uncertainty": terms["uncertainty"][:6],
                })
            # Track top policy x uncertainty co-occurrence drivers per EPU article
            for pol_w in terms["policy"][:3]:
                for unc_w in terms["uncertainty"][:3]:
                    pair_key = (pol_w, unc_w)
                    driver_pairs[pair_key] = driver_pairs.get(pair_key, 0) + 1
        p_terms = period_term_counts.setdefault(period, {"economy": {}, "policy": {}, "uncertainty": {}})
        for pillar in ("economy", "policy", "uncertainty"):
            for word in terms[pillar]:
                slot = pillar_term_counts[pillar].setdefault(word, [0, 0])
                slot[0] += 1
                if epu_flag:
                    slot[1] += 1
                pt_slot = p_terms[pillar].setdefault(word, [0, 0])
                pt_slot[0] += 1
                if epu_flag:
                    pt_slot[1] += 1
                if source in outlet_term_counts:
                    o_slot = outlet_term_counts[source][pillar].setdefault(word, [0, 0])
                    o_slot[0] += 1
                    if epu_flag:
                        o_slot[1] += 1

    def _top_terms(bucket, limit=20):
        ranked = sorted(bucket.items(), key=lambda kv: (-kv[1][1], -kv[1][0], kv[0]))[:limit]
        return [{"term": term, "all_articles": counts[0], "epu_articles": counts[1]} for term, counts in ranked]

    top_driver_pairs = [
        {"policy": pair[0], "uncertainty": pair[1], "count": cnt}
        for pair, cnt in sorted(driver_pairs.items(), key=lambda kv: (-kv[1], kv[0]))[:15]
    ]
    lexicon_telemetry = {
        "pillars": {p: _top_terms(pillar_term_counts[p], 20) for p in ("economy", "policy", "uncertainty")},
        "by_outlet": {
            src: {p: _top_terms(outlet_term_counts[src][p], 10) for p in ("economy", "policy", "uncertainty")}
            for src in SOURCES
        },
        "by_period": [period_pillars[k] for k in sorted(period_pillars.keys())],
        "by_period_terms": {
            per: {p: _top_terms(period_term_counts[per][p], 8) for p in ("economy", "policy", "uncertainty")}
            for per in sorted(period_term_counts.keys())
        },
        "driver_pairs": top_driver_pairs,
        "sample_matches": sample_matches,
    }
    rows = {}
    updated = {}
    census_map = {}
    for period, source, count, total, captured_at in grouped:
        if source not in SOURCES:
            raise ValueError("Archive contains an unrecognized outlet.")
        row = rows.setdefault(period, [period] + [0] * (2 * len(SOURCES)))
        index = 1 + SOURCES.index(source) * 2
        row[index:index + 2] = [count, total]
        updated[period] = max(updated.get(period, ""), captured_at)

    total_census_published = 0
    extra_full_scanned = 0
    indexed_scanned_total = 0
    for period, source, c_total, ft_scanned, ft_epu, is_complete, c_updated in census_rows:
        if source not in SOURCES:
            continue
        census_map[(period, source)] = {
            "census_total": int(c_total),
            "full_text_scanned": int(ft_scanned),
            "is_complete": bool(is_complete),
        }
        ps_key = f"{period}|{source}"
        if source in CORE_BBD_SOURCES:
            total_census_published += int(c_total)
            stored_full = int(article_full_by_ps.get(ps_key, 0))
            if int(ft_scanned) > stored_full:
                extra_full_scanned += int(ft_scanned) - stored_full
        else:
            indexed_scanned_total += int(ft_scanned)
        row = rows.setdefault(period, [period] + [0] * (2 * len(SOURCES)))
        index = 1 + SOURCES.index(source) * 2
        cur_epu, cur_total = row[index], row[index + 1]
        if source in CORE_BBD_SOURCES and int(ft_scanned) > 0:
            # Pure apples-to-apples full-text BBD counts (prevents old RSS-only headlines from diluting full-text shares)
            row[index] = int(ft_epu)
            row[index + 1] = int(ft_scanned)
        elif source in INDEXED_OUTLET_CHANNELS and int(ft_scanned) > 0:
            # Two-pass indexed full-text BBD counts for Chronicle, Business Weekly, and Herald
            row[index] = int(ft_epu)
            row[index + 1] = int(ft_scanned)
        elif int(ft_scanned) > cur_total:
            row[index] = max(cur_epu, int(ft_epu))
            row[index + 1] = int(ft_scanned)
        elif int(ft_epu) > cur_epu and int(ft_epu) <= cur_total:
            row[index] = int(ft_epu)
        updated[period] = max(updated.get(period, ""), c_updated)

    series, bbd_calibration = compute_bbd_series(list(rows.values()))
    for item in series:
        item["updated_at"] = updated[item["period"]]
        for src in SOURCES:
            c_info = census_map.get((item["period"], src))
            if c_info and src in item["counts"]:
                item["counts"][src]["census_total"] = c_info["census_total"]
                item["counts"][src]["census_complete"] = c_info["is_complete"]

    period_totals_for_channels = {
        item["period"]: sum(int((item["counts"].get(s) or {}).get("total", 0)) for s in SOURCES)
        for item in series
    }
    categorical_epu = compute_categorical_series(period_channel_counts, period_totals_for_channels)

    total_full_scored = int(kind_counts.get("full", 0)) + extra_full_scanned
    bbd_calibration["full_text_scored_total"] = total_full_scored
    bbd_calibration["census_published_total"] = total_census_published
    notice_text = (
        f"KUVHURA Zimbabwe EPU Index — Baker-Bloom-Davis (2016) Full-Text Methodology "
        f"(4-outlet balanced core panel; fixed base {BBD_BASE_START} to {BBD_BASE_END} = 100)."
        if bbd_calibration["baseline_locked"]
        else f"KUVHURA Zimbabwe EPU Index — Baker-Bloom-Davis (2016) Full-Text Methodology "
             f"(4-outlet core panel; building {BBD_BASE_START} to {BBD_BASE_END} base: "
             f"{bbd_calibration['base_months_populated']}/{bbd_calibration['base_months_target']} months)."
    )
    return {
        "type": "epu_rss_sample", "available": bool(series), "methodology_version": METHODOLOGY,
        "sources": list(SOURCES), "core_sources": list(CORE_BBD_SOURCES),
        "series": series,
        "categorical_epu": categorical_epu,
        "bbd_calibration": bbd_calibration,
        "updated_at": max(updated.values(), default=None),
        "collection": json.loads(state[0]) if state else None,
        "backfill": json.loads(backfill_meta[0]) if backfill_meta else None,
        "sheet_sync": json.loads(sheet[0]) if sheet else {"status": "not_attempted"},
        "pipeline_health": json.loads(health[0]) if health else None,
        "full_text": {
            "enabled": bool(authorized_hosts) or total_full_scored > 0,
            "authorized_hosts": authorized_hosts,
            "full_article_count": total_full_scored,
            "indexed_full_text_count": max(indexed_scanned_total, int(kind_counts.get("indexed", 0))),
            "rss_only_count": int(kind_counts.get("rss", 0)),
            "census_published_total": total_census_published,
        },
        "lexicon_telemetry": lexicon_telemetry,
        "audit_summary": [
            {"period": period, "source": source, "scoring_scope": scope,
             "origin_type": origin, "is_epu": bool(is_epu), "count": count}
            for period, source, scope, origin, is_epu, count in audit
        ],
        "notice": notice_text,
    }, list(rows.values())


def search_archive_articles(query="", period="", source="", channel="", epu_only=True, limit=40):
    """Read-only parameterized search across all archived articles in SQLite."""
    clean_q = str(query or "").strip()[:80]
    clean_period = str(period or "").strip()
    if clean_period and not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", clean_period):
        clean_period = ""
    clean_source = str(source or "").strip()
    if clean_source and clean_source not in SOURCES:
        clean_source = ""
    clean_channel = str(channel or "").strip().lower()
    if clean_channel and clean_channel not in POLICY_CHANNEL_KEYS:
        clean_channel = ""
    safe_limit = max(1, min(50, int(limit or 40)))
    min_period = _min_archive_period()

    clauses = ["period >= ?"]
    params = [min_period]
    if epu_only:
        clauses.append("is_epu = 1")
    if clean_period:
        clauses.append("period = ?")
        params.append(clean_period)
    if clean_source:
        clauses.append("source = ?")
        params.append(clean_source)
    if clean_q:
        like_pat = f"%{clean_q.lower()}%"
        clauses.append("(LOWER(title) LIKE ? OR LOWER(text) LIKE ?)")
        params.extend([like_pat, like_pat])

    sql_limit = 250 if clean_channel else safe_limit
    where_sql = " AND ".join(clauses)
    with closing(connect_archive()) as db:
        total_archive = db.execute(
            "SELECT COUNT(*) FROM articles WHERE period >= ?",
            (min_period,),
        ).fetchone()[0]
        matched_rows = db.execute(
            f"SELECT period, source, title, url, text, text_kind, is_epu, captured_at "
            f"FROM articles WHERE {where_sql} "
            f"ORDER BY period DESC, (text_kind = 'full') DESC, captured_at DESC LIMIT ?",
            (*params, sql_limit),
        ).fetchall()

    results = []
    for per, src, title, article_url, text, text_kind, is_epu_val, _cap in matched_rows:
        ch_list = extract_policy_channels(text)
        if clean_channel and clean_channel not in ch_list:
            continue
        terms = extract_epu_terms(text)
        safe_url = article_url if isinstance(article_url, str) and article_url.startswith("https://") else ""
        clean_body = re.sub(r"\s+", " ", (text or "")).strip()
        title_clean = (title or "").strip()
        excerpt_src = (
            clean_body[len(title_clean):].lstrip(" .:-—")
            if title_clean and clean_body.lower().startswith(title_clean.lower())
            else clean_body
        )
        snippet = excerpt_src[:200].rstrip()
        if len(excerpt_src) > 200:
            snippet += "…"
        results.append({
            "period": per,
            "source": src,
            "title": title_clean[:160],
            "url": safe_url,
            "snippet": snippet,
            "text_kind": text_kind,
            "is_epu": bool(is_epu_val),
            "channels": ch_list,
            "economy": terms["economy"][:6],
            "policy": terms["policy"][:6],
            "uncertainty": terms["uncertainty"][:6],
        })
        if len(results) >= safe_limit:
            break
    return {
        "ok": True,
        "available": True,
        "archive_articles_total": int(total_archive),
        "total_matched": len(results),
        "count": len(results),
        "filters": {
            "q": clean_q, "period": clean_period, "source": clean_source,
            "channel": clean_channel, "epu_only": bool(epu_only), "limit": safe_limit,
        },
        "articles": results,
    }


def _clean_env_value(raw_value):
    value = str(raw_value or "").strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
        value = value[1:-1].strip()
    return value


def _sanitize_sync_error(error, token=""):
    message = str(error or "Unknown Sheets sync error").strip()
    if token:
        message = message.replace(token, "[REDACTED]")
    message = re.sub(r"https?://\S+", "[REDACTED_URL]", message)
    return message[:240]


def sync_sheet(rows):
    url = _clean_env_value(os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", ""))
    token = _clean_env_value(
        os.environ.get("GOOGLE_SHEETS_WEB_APP_TOKEN", "")
        or os.environ.get("SYNC_TOKEN", "")
    )
    if not url or not token:
        raise RuntimeError("The EPU Sheets URL or token is not configured.")
    request = urllib.request.Request(
        url, data=json.dumps({"token": token, "type": "epu_archive_v3", "rows": rows}).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": USER_AGENT},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw_body = response.read(500_000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as http_err:
        raise RuntimeError(f"Sheets bridge returned HTTP {http_err.code}.") from http_err
    try:
        result = json.loads(raw_body)
    except json.JSONDecodeError as parse_err:
        raise RuntimeError(
            "Sheets bridge returned non-JSON HTML; verify Apps Script Web App deployment and access settings."
        ) from parse_err
    if not isinstance(result, dict):
        raise RuntimeError("The Sheets bridge did not confirm the EPU archive update.")
    if result.get("status") != "success":
        bridge_msg = str(result.get("message") or "Unknown bridge error").strip()
        if "invalid telemetry rows" in bridge_msg.lower():
            bridge_msg += " (redeploy Apps Script with epu_archive_v3 support)"
        elif "unauthorized" in bridge_msg.lower():
            bridge_msg += " (match GOOGLE_SHEETS_WEB_APP_TOKEN to Apps Script Script Property SYNC_TOKEN)"
        raise RuntimeError(f"Sheets bridge rejected EPU update: {bridge_msg}")
    if result.get("epuRowsWritten") != len(rows):
        raise RuntimeError("The Sheets bridge did not confirm the EPU archive update.")


def collect_and_sync():
    started = time.monotonic()
    statuses = collect_once()
    auto_backfill = None
    try:
        auto_backfill = _auto_backfill_sparse_months()
    except (OSError, ValueError) as error:
        logging.warning("EPU automatic historical backfill failed: %s", error)
    _, rows = load_archive()
    now = datetime.now(timezone.utc).isoformat()
    token = _clean_env_value(
        os.environ.get("GOOGLE_SHEETS_WEB_APP_TOKEN", "")
        or os.environ.get("SYNC_TOKEN", "")
    )
    apps_script_flag = _clean_env_value(os.environ.get("EPU_APPS_SCRIPT_SYNC", "")).lower()
    if apps_script_flag == "false":
        sheet_status = {"status": "disabled", "updated_at": now}
    else:
        try:
            sync_sheet(rows)
            sheet_status = {"status": "ok", "updated_at": now}
        except (OSError, ValueError, RuntimeError) as error:
            safe_reason = _sanitize_sync_error(error, token=token)
            logging.warning("EPU sample collected but Sheets sync failed: %s", safe_reason)
            sheet_status = {"status": "error", "error": safe_reason, "updated_at": now}
    unavailable = [source for source, status in statuses.items() if not status["available"]]
    health = {
        "last_run_at": datetime.now(timezone.utc).isoformat(),
        "duration_sec": round(time.monotonic() - started, 2),
        "records_ingested": sum(status["articles_added"] for status in statuses.values())
        + (int(auto_backfill.get("articles_added", 0)) if auto_backfill else 0),
        "unavailable_feed_count": len(unavailable),
        "unavailable_feeds": unavailable,
        "sheet_sync_ok": sheet_status["status"] == "ok",
    }
    with closing(connect_archive()) as db, db:
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('sheet_sync', ?)", (json.dumps(sheet_status),))
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('pipeline_health', ?)", (json.dumps(health),))
    return statuses


def _parse_backfill_cli_args(args):
    start_period = None
    end_period = None
    pages = 1
    sources = None
    idx = 0
    while idx < len(args):
        flag = args[idx]
        if flag == "--start" and idx + 1 < len(args):
            start_period = args[idx + 1]
            idx += 2
        elif flag == "--end" and idx + 1 < len(args):
            end_period = args[idx + 1]
            idx += 2
        elif flag == "--pages" and idx + 1 < len(args):
            pages = int(args[idx + 1])
            idx += 2
        elif flag == "--sources" and idx + 1 < len(args):
            sources = [s.strip() for s in args[idx + 1].split(",") if s.strip()]
            idx += 2
        else:
            raise SystemExit(f"Unknown backfill argument: {flag}")
    return start_period, end_period, pages, sources


def _parse_search_cli_args(args):
    q = ""
    period = ""
    source = ""
    channel = ""
    epu_only = True
    limit = 40
    idx = 0
    while idx < len(args):
        flag = args[idx]
        if flag == "--q" and idx + 1 < len(args):
            q = args[idx + 1]
            idx += 2
        elif flag == "--period" and idx + 1 < len(args):
            period = args[idx + 1]
            idx += 2
        elif flag == "--source" and idx + 1 < len(args):
            source = args[idx + 1]
            idx += 2
        elif flag == "--channel" and idx + 1 < len(args):
            channel = args[idx + 1]
            idx += 2
        elif flag == "--limit" and idx + 1 < len(args):
            limit = int(args[idx + 1])
            idx += 2
        elif flag == "--all":
            epu_only = False
            idx += 1
        else:
            raise SystemExit(f"Unknown search argument: {flag}")
    return q, period, source, channel, epu_only, limit


if __name__ == "__main__":
    if sys.argv[1:] == ["collect"]:
        collect_and_sync()
    elif sys.argv[1:] == ["read"]:
        print(json.dumps(load_archive()[0], allow_nan=False))
    elif len(sys.argv) >= 2 and sys.argv[1] == "backfill":
        start_p, end_p, pages_n, srcs = _parse_backfill_cli_args(sys.argv[2:])
        result = backfill_archive(start_period=start_p, end_period=end_p, max_pages_per_month=pages_n, sources=srcs)
        print(json.dumps(result, allow_nan=False))
    elif len(sys.argv) >= 2 and sys.argv[1] == "search":
        q, per, src, ch, epu_only, lim = _parse_search_cli_args(sys.argv[2:])
        print(json.dumps(search_archive_articles(
            query=q, period=per, source=src, channel=ch, epu_only=epu_only, limit=lim,
        ), allow_nan=False))
    else:
        raise SystemExit("Usage: epu_collector.py collect|read|backfill|search ...")
