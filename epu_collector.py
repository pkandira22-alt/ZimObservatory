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

from epu_telemetry import ALIASES, SOURCES, compute_sample_series, extract_epu_terms, is_epu_article
from kuvhura_social_telemetry_pipeline import parse_feed


USER_AGENT = "ZimObservatoryResearchBot/1.0"
METHODOLOGY = "bbd_zw_v3_seven_outlet_rss"
DEFAULT_MIN_ARCHIVE_PERIOD = "2026-01"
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
    "Zimbabwe Independent": ("https://theindependent.co.zw/feed/",),
}
WP_JSON_FEEDS = {
    "NewsDay": "https://www.newsday.co.zw/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content,excerpt",
    "Daily News": "https://dailynews.co.zw/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content,excerpt",
    "The Financial Gazette": "https://fingaz.co.zw/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content,excerpt",
    "Zimbabwe Independent": "https://zimbabwe-independent.com/wp-json/wp/v2/posts?per_page=30&_fields=date_gmt,link,title,content,excerpt",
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
    "The Chronicle": ("chronicle.co.zw", "heraldonline.co.zw"),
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
    "The Herald": "site:heraldonline.co.zw OR site:herald.co.zw when:30d",
    "The Chronicle": "site:chronicle.co.zw when:30d",
    "NewsDay": "site:newsday.co.zw when:30d",
    "Daily News": "site:dailynews.co.zw when:30d",
    "Business Weekly": "site:businessweekly.co.zw OR site:ebusinessweekly.co.zw when:30d",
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
    "The Herald": "site:herald.co.zw OR site:heraldonline.co.zw",
    "The Chronicle": "site:chronicle.co.zw",
    "NewsDay": "site:newsday.co.zw",
    "Daily News": "site:dailynews.co.zw",
    "Business Weekly": "site:businessweekly.co.zw OR site:ebusinessweekly.co.zw",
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
    return connection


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
        if http_err.code not in (403, 429, 503):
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
        rules = robots_cache.get(parsed.hostname) if robots_cache is not None else None
        if rules is None:
            request = urllib.request.Request(robots_url, headers={"User-Agent": USER_AGENT})
            with opener.open(request, timeout=15) as response:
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
        with opener.open(request, timeout=15) as response:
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
                with opener.open(wp_req, timeout=15) as wp_resp:
                    wp_raw = wp_resp.read(1_000_001)
                if len(wp_raw) <= 1_000_000:
                    wp_posts = json.loads(wp_raw.decode("utf-8", errors="replace"))
                    if isinstance(wp_posts, list) and wp_posts:
                        rendered = (wp_posts[0].get("content") or {}).get("rendered", "")
                        wp_body = _strip_html_text(rendered)
                        if wp_body and not _is_js_wall_text(wp_body):
                            return wp_body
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
            feed_urls = list(urls) + [FALLBACK_FEEDS[source]]
            bing_url = BING_FALLBACK_FEEDS.get(source)
            for url in feed_urls:
                if url == FALLBACK_FEEDS[source] and usable_items >= 20:
                    continue
                try:
                    entries = _parse_outlet_feed(_read_url(url))
                except (OSError, ValueError, ET.ParseError) as error:
                    logging.warning("EPU RSS feed unavailable for %s: %s", source, error)
                    continue
                successes += 1
                for entry in entries:
                    if url == FALLBACK_FEEDS[source] and ALIASES.get(
                            str(entry.get("source") or "").strip().lower()) != source:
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
                    logging.warning("EPU WP-JSON feed unavailable for %s: %s", source, error)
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
                    logging.warning("EPU Bing fallback unavailable for %s: %s", source, error)
            statuses[source] = {
                "available": successes > 0, "feeds_ok": successes,
                "usable_items": usable_items, "articles_added": added,
            }
        backfilled = _backfill_authorized_articles(db, authorized, robots_cache)
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('last_collection', ?)",
                   (json.dumps({"updated_at": now, "sources": statuses, "full_text_backfilled": backfilled}),))
    return statuses


def load_archive():
    min_period = _min_archive_period()
    with closing(connect_archive()) as db:
        grouped = db.execute(
            "SELECT period, source, SUM(is_epu), COUNT(*), MAX(captured_at) "
            "FROM articles WHERE period >= ? GROUP BY period, source ORDER BY period",
            (min_period,),
        ).fetchall()
        state = db.execute("SELECT value FROM metadata WHERE key='last_collection'").fetchone()
        sheet = db.execute("SELECT value FROM metadata WHERE key='sheet_sync'").fetchone()
        health = db.execute("SELECT value FROM metadata WHERE key='pipeline_health'").fetchone()
        audit = db.execute(
            "SELECT month, source, scoring_scope, origin_type, is_epu, COUNT(*) "
            "FROM article_audit GROUP BY month, source, scoring_scope, origin_type, is_epu "
            "ORDER BY month, source"
        ).fetchall()
        kind_counts = dict(db.execute(
            "SELECT text_kind, COUNT(*) FROM articles WHERE period >= ? GROUP BY text_kind",
            (min_period,),
        ).fetchall())
        article_rows = db.execute(
            "SELECT period, source, title, text, text_kind, is_epu, captured_at "
            "FROM articles WHERE period >= ? ORDER BY period DESC, captured_at DESC",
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
    period_pillars = {}
    sample_matches = []
    for period, source, title, text, text_kind, is_epu, _captured_at in article_rows:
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
            if len(sample_matches) < 15:
                sample_matches.append({
                    "period": period,
                    "source": source,
                    "title": (title or "")[:140],
                    "text_kind": text_kind,
                    "economy": terms["economy"][:6],
                    "policy": terms["policy"][:6],
                    "uncertainty": terms["uncertainty"][:6],
                })
        for pillar in ("economy", "policy", "uncertainty"):
            for word in terms[pillar]:
                slot = pillar_term_counts[pillar].setdefault(word, [0, 0])
                slot[0] += 1
                if epu_flag:
                    slot[1] += 1
                if source in outlet_term_counts:
                    o_slot = outlet_term_counts[source][pillar].setdefault(word, [0, 0])
                    o_slot[0] += 1
                    if epu_flag:
                        o_slot[1] += 1

    def _top_terms(bucket, limit=20):
        ranked = sorted(bucket.items(), key=lambda kv: (-kv[1][1], -kv[1][0], kv[0]))[:limit]
        return [{"term": term, "all_articles": counts[0], "epu_articles": counts[1]} for term, counts in ranked]

    lexicon_telemetry = {
        "pillars": {p: _top_terms(pillar_term_counts[p], 20) for p in ("economy", "policy", "uncertainty")},
        "by_outlet": {
            src: {p: _top_terms(outlet_term_counts[src][p], 10) for p in ("economy", "policy", "uncertainty")}
            for src in SOURCES
        },
        "by_period": [period_pillars[k] for k in sorted(period_pillars.keys())],
        "sample_matches": sample_matches,
    }
    rows = {}
    updated = {}
    for period, source, count, total, captured_at in grouped:
        if source not in SOURCES:
            raise ValueError("Archive contains an unrecognized outlet.")
        row = rows.setdefault(period, [period] + [0] * (2 * len(SOURCES)))
        index = 1 + SOURCES.index(source) * 2
        row[index:index + 2] = [count, total]
        updated[period] = max(updated.get(period, ""), captured_at)
    series = compute_sample_series(list(rows.values()))
    for item in series:
        item["updated_at"] = updated[item["period"]]
    return {
        "type": "epu_rss_sample", "available": bool(series), "methodology_version": METHODOLOGY,
        "sources": list(SOURCES), "series": series,
        "updated_at": max(updated.values(), default=None),
        "collection": json.loads(state[0]) if state else None,
        "sheet_sync": json.loads(sheet[0]) if sheet else {"status": "not_attempted"},
        "pipeline_health": json.loads(health[0]) if health else None,
        "full_text": {
            "enabled": bool(authorized_hosts),
            "authorized_hosts": authorized_hosts,
            "full_article_count": int(kind_counts.get("full", 0)),
            "rss_only_count": int(kind_counts.get("rss", 0)),
        },
        "lexicon_telemetry": lexicon_telemetry,
        "audit_summary": [
            {"period": period, "source": source, "scoring_scope": scope,
             "origin_type": origin, "is_epu": bool(is_epu), "count": count}
            for period, source, scope, origin, is_epu, count in audit
        ],
        "notice": "Accumulated RSS sample, not a complete archive or official EPU index.",
    }, list(rows.values())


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
        "records_ingested": sum(status["articles_added"] for status in statuses.values()),
        "unavailable_feed_count": len(unavailable),
        "unavailable_feeds": unavailable,
        "sheet_sync_ok": sheet_status["status"] == "ok",
    }
    with closing(connect_archive()) as db, db:
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('sheet_sync', ?)", (json.dumps(sheet_status),))
        db.execute("INSERT OR REPLACE INTO metadata VALUES ('pipeline_health', ?)", (json.dumps(health),))
    return statuses


if __name__ == "__main__":
    if sys.argv[1:] == ["collect"]:
        collect_and_sync()
    elif sys.argv[1:] == ["read"]:
        print(json.dumps(load_archive()[0], allow_nan=False))
    else:
        raise SystemExit("Usage: epu_collector.py collect|read")
