"""EPU collector: Accumulate RSS article sample with full-text scraping and EPU scoring."""

import hashlib
import json
import os
import re
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse
import xml.etree.ElementTree as ET

import numpy as np
import pandas as pd
import requests
from bs4 import BeautifulSoup

METHODOLOGY_VERSION = "bbd_zw_v2_7outlets"

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
ARCHIVE_PATH = os.environ.get("EPU_RAW_ARCHIVE_PATH", "data/epu_articles_archive.jsonl")
SHEETS_WEB_APP_URL = os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "")
SHEETS_SYNC_TOKEN = os.environ.get("SYNC_TOKEN", "")
ALLOW_FULL_TEXT = os.environ.get("ALLOW_FULL_TEXT_SCRAPE", "false").lower() in {
    "1",
    "true",
    "yes",
}
MIN_VALID_YEAR = int(os.environ.get("EPU_MIN_VALID_YEAR", "2020"))

HEADERS = {
    "User-Agent": os.environ.get(
        "SCRAPER_USER_AGENT",
        "Mozilla/5.0 (compatible; ZimObservatoryBot/2.0; +https://kuvhura.org)",
    )
}

CANONICAL_SOURCES = [
    "The Herald",
    "The Chronicle",
    "NewsDay",
    "Daily News",
    "Business Weekly",
    "The Financial Gazette",
    "Zimbabwe Independent",
]

OUTLET_FEEDS = {
    "The Herald": [
        "https://www.herald.co.zw/feed/",
        "https://www.herald.co.zw/category/business/feed/",
        "https://news.google.com/rss/search?q=site:herald.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "The Chronicle": [
        "https://www.chronicle.co.zw/feed/",
        "https://www.chronicle.co.zw/category/business/feed/",
        "https://news.google.com/rss/search?q=site:chronicle.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "NewsDay": [
        "https://www.newsday.co.zw/feed/",
        "https://news.google.com/rss/search?q=site:newsday.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "Daily News": [
        "https://dailynews.co.zw/feed/",
        "https://news.google.com/rss/search?q=site:dailynews.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "Business Weekly": [
        "https://www.businessweekly.co.zw/feed/",
        "https://news.google.com/rss/search?q=site:businessweekly.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "The Financial Gazette": [
        "https://fingaz.co.zw/feed/",
        "https://news.google.com/rss/search?q=site:fingaz.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
    "Zimbabwe Independent": [
        "https://www.theindependent.co.zw/feed/",
        "https://news.google.com/rss/search?q=site:theindependent.co.zw&hl=en-ZW&gl=ZW&ceid=ZW:en",
    ],
}

ECONOMY_TERMS = [
    r"\beconomy\b", r"\beconomic\b", r"\binflation\b", r"\bcurrency\b",
    r"\bzig\b", r"\bexchange rate\b", r"\bgdp\b", r"\binterest rate\b",
    r"\bliquidity\b", r"\bmarket\b", r"\bdeficit\b", r"\bdevaluation\b",
    r"\bprice control\w*\b", r"\breserve money\b",
]

POLICY_TERMS = [
    r"\brbz\b", r"\breserve bank\b", r"\bministry of finance\b",
    r"\btreasury\b", r"\bparliament\b", r"\bgovernment\b",
    r"\bregulation\w*\b", r"\bstatutory instrument\w*\b",
    r"\bs\.?i\.?\s*\d+\b", r"\btax\w*\b", r"\btariff\w*\b",
    r"\bbudget\b", r"\bpolicy\b", r"\bgazette\w*\b", r"\bdecree\w*\b",
]

UNCERTAINTY_TERMS = [
    r"\buncertain\w*\b", r"\bvolatil\w*\b", r"\brisk\w*\b",
    r"\bunclear\b", r"\bunpredictabl\w*\b", r"\bspeculation\b",
    r"\bshock\w*\b", r"\bpanic\b", r"\binstability\b",
    r"\bturmoil\b", r"\bcrisis\b", r"\bhesitation\b", r"\bdispute\w*\b",
]

ECONOMY_RE = re.compile("|".join(ECONOMY_TERMS), flags=re.IGNORECASE)
POLICY_RE = re.compile("|".join(POLICY_TERMS), flags=re.IGNORECASE)
UNCERTAINTY_RE = re.compile("|".join(UNCERTAINTY_TERMS), flags=re.IGNORECASE)

ARTICLE_SELECTORS = [
    "div.entry-content",
    "div.post-content",
    "div.article-body",
    "div.td-post-content",
    "article",
    "main",
]
NOISE_SELECTORS = [
    "script", "style", "noscript", "nav", "header", "footer",
    "aside", "form", "iframe", ".sharedaddy", ".jp-relatedposts",
    ".related-posts", ".post-tags", ".advert", ".advertisement",
]
PAYWALL_PHRASES = [
    "subscribe to continue reading",
    "subscription required",
    "already a subscriber? log in",
    "sign in to read the full article",
    "this content is for subscribers",
]


def clean_text(val: str) -> str:
    return re.sub(r"\s+", " ", val or "").strip()


def normalize_source_name(source: str) -> str:
    s = str(source).strip().lower()
    if "herald" in s:
        return "The Herald"
    if "chronicle" in s:
        return "The Chronicle"
    if "newsday" in s or "news day" in s:
        return "NewsDay"
    if "dailynews" in s or "daily news" in s:
        return "Daily News"
    if "business weekly" in s:
        return "Business Weekly"
    if "financial gazette" in s or "fingaz" in s:
        return "The Financial Gazette"
    if "independent" in s:
        return "Zimbabwe Independent"
    return str(source).strip()


def parse_article_date(raw_date: str) -> str | None:
    """Return ISO date string if valid and within sane year bounds, else None."""
    now_year = datetime.now(timezone.utc).year + 1
    dt = None
    if raw_date:
        try:
            dt = parsedate_to_datetime(raw_date)
        except Exception:
            try:
                dt = pd.to_datetime(raw_date, errors="coerce")
                if pd.isna(dt):
                    dt = None
                elif hasattr(dt, "to_pydatetime"):
                    dt = dt.to_pydatetime()
            except Exception:
                dt = None

    if dt is None:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)

    if dt.year < MIN_VALID_YEAR or dt.year > now_year:
        return None
    return dt.strftime("%Y-%m-%d")


def is_epu_article(text: str) -> bool:
    if not isinstance(text, str) or not text.strip():
        return False
    return bool(
        ECONOMY_RE.search(text)
        and POLICY_RE.search(text)
        and UNCERTAINTY_RE.search(text)
    )


def article_uid(url: str, title: str) -> str:
    clean_url = urlparse(url)._replace(query="", fragment="").geturl().rstrip("/")
    digest = hashlib.sha256(f"{clean_url}|{title.strip().lower()}".encode("utf-8")).hexdigest()
    return digest[:20]


def fetch_full_body(url: str, timeout: int = 15) -> tuple[str, str, bool]:
    """Returns (body_text, status, full_text_used)."""
    if not ALLOW_FULL_TEXT:
        return "", "disabled", False
    if not url or "news.google.com" in urlparse(url).netloc:
        return "", "skipped_aggregator", False

    try:
        resp = requests.get(url, headers=HEADERS, timeout=timeout)
        resp.raise_for_status()
    except requests.RequestException as exc:
        return "", f"http_error:{type(exc).__name__}", False

    soup = BeautifulSoup(resp.text, "html.parser")
    for sel in NOISE_SELECTORS:
        for el in soup.select(sel):
            el.decompose()

    container = None
    for sel in ARTICLE_SELECTORS:
        found = soup.select_one(sel)
        if found:
            container = found
            break

    target = container or soup.body
    if not target:
        return "", "no_body", False

    paras = [clean_text(p.get_text(" ", strip=True)) for p in target.find_all(["p", "h2", "h3"])]
    body = clean_text(" ".join(p for p in paras if len(p) > 25))
    lower = body.lower()
    if len(lower) < 250 or any(phrase in lower for phrase in PAYWALL_PHRASES):
        return "", "paywalled_or_short", False

    return body, "ok", True


def fetch_outlet_items(source_name: str, feed_urls: list[str]) -> tuple[list[dict], bool]:
    """Try feeds in order; return (items, any_feed_succeeded)."""
    items = []
    any_ok = False

    for feed_url in feed_urls:
        try:
            resp = requests.get(feed_url, headers=HEADERS, timeout=15)
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
            feed_items = root.findall(".//item")
            any_ok = True

            for node in feed_items:
                title = clean_text(node.findtext("title") or "")
                link = clean_text(node.findtext("link") or "")
                pub_raw = clean_text(node.findtext("pubDate") or "")
                desc_html = node.findtext("description") or ""
                desc = clean_text(BeautifulSoup(desc_html, "html.parser").get_text(" ", strip=True))

                iso_date = parse_article_date(pub_raw)
                if not title or not link or not iso_date:
                    continue

                items.append({
                    "id": article_uid(link, title),
                    "date": iso_date,
                    "source": source_name,
                    "url": link,
                    "title": title,
                    "text": clean_text(f"{title}. {desc}"),
                    "feed_url": feed_url,
                })

            if feed_items:
                break
        except Exception as exc:
            print(f"[WARN] {source_name} feed failed ({feed_url}): {exc}")

    return items, any_ok


def load_seen_ids(archive_path: str) -> set[str]:
    seen = set()
    if not os.path.exists(archive_path):
        return seen
    with open(archive_path, "r", encoding="utf-8") as f:
        for line in f:
            try:
                rec = json.loads(line)
                if "id" in rec:
                    seen.add(rec["id"])
            except json.JSONDecodeError:
                continue
    return seen


def collect_articles() -> tuple[list[dict], list[str]]:
    os.makedirs(os.path.dirname(ARCHIVE_PATH) or ".", exist_ok=True)
    seen = load_seen_ids(ARCHIVE_PATH)
    new_records = []
    unavailable_outlets = []

    for source in CANONICAL_SOURCES:
        candidates, ok = fetch_outlet_items(source, OUTLET_FEEDS[source])
        if not ok or len(candidates) == 0:
            unavailable_outlets.append(source)

        for art in candidates:
            if art["id"] in seen:
                continue

            body, ft_status, ft_used = fetch_full_body(art["url"])
            if ft_used and body:
                art["text"] = clean_text(f"{art['title']}. {body}")
                art["scoring_scope"] = "full_article"
            else:
                art["scoring_scope"] = "title_and_snippet"

            art["full_text_status"] = ft_status
            art["is_epu"] = int(is_epu_article(art["text"]))
            art["captured_at"] = datetime.now(timezone.utc).isoformat()
            seen.add(art["id"])
            new_records.append(art)

            if ft_used:
                time.sleep(1.2)

    if new_records:
        with open(ARCHIVE_PATH, "a", encoding="utf-8") as f:
            for rec in new_records:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    return new_records, unavailable_outlets


def load_archive_df() -> pd.DataFrame:
    if not os.path.exists(ARCHIVE_PATH):
        return pd.DataFrame(columns=["date", "source", "text", "is_epu", "captured_at"])
    rows = []
    with open(ARCHIVE_PATH, "r", encoding="utf-8") as f:
        for line in f:
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    if not rows:
        return pd.DataFrame(columns=["date", "source", "text", "is_epu", "captured_at"])
    df = pd.DataFrame(rows)
    df["source"] = df["source"].apply(normalize_source_name)
    df["date_dt"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.dropna(subset=["date_dt"])
    df["month"] = df["date_dt"].dt.strftime("%Y-%m")
    return df


def compute_epu_table(df: pd.DataFrame) -> list[dict]:
    if df.empty:
        return []

    months = sorted(df["month"].unique())
    records = []

    # Build monthly C_{i,t} and N_{i,t} per source
    x_matrix = pd.DataFrame(index=months, columns=CANONICAL_SOURCES, dtype=float)
    raw_cells = {}

    for m in months:
        sub = df[df["month"] == m]
        month_info = {"month": m, "outlets": {}}
        for src in CANONICAL_SOURCES:
            s_df = sub[sub["source"] == src]
            n_it = int(len(s_df))
            c_it = int(s_df["is_epu"].sum()) if n_it > 0 else 0
            x_val = (c_it / n_it) if n_it > 0 else np.nan
            x_matrix.loc[m, src] = x_val
            month_info["outlets"][src] = {
                "epu": c_it,
                "total": n_it,
                "share": round(float(x_val), 4) if pd.notna(x_val) else None,
            }
        raw_cells[m] = month_info

    # Y_{i,t} = X_{i,t} / std(X_i) across periods with data
    stds = x_matrix.std(axis=0, ddof=1, skipna=True).replace(0, np.nan)
    y_matrix = x_matrix.divide(stds, axis=1)
    z_series = y_matrix.mean(axis=1, skipna=True)

    valid_z = z_series.dropna()
    z_baseline = valid_z.mean() if not valid_z.empty else np.nan

    epu_vals = []
    for m in months:
        z_val = z_series.loc[m]
        if pd.isna(z_val) or pd.isna(z_baseline) or z_baseline == 0:
            epu_val = None
        else:
            epu_val = round(float(z_val * (100.0 / z_baseline)), 2)
        epu_vals.append(epu_val)

    epu_series = pd.Series(epu_vals, index=months, dtype=float)
    ma3_series = epu_series.rolling(3, min_periods=1).mean()

    for m in months:
        rec = raw_cells[m]
        rec["z_mean"] = round(float(z_series.loc[m]), 4) if pd.notna(z_series.loc[m]) else None
        rec["epu_index"] = None if pd.isna(epu_series.loc[m]) else round(float(epu_series.loc[m]), 2)
        rec["epu_3m_ma"] = None if pd.isna(ma3_series.loc[m]) else round(float(ma3_series.loc[m]), 2)
        # Improvement 1: Add sample_depth = count of outlets with non-zero articles
        active_outlets = sum(1 for outlet_data in rec["outlets"].values() if outlet_data.get("total", 0) > 0)
        rec["sample_depth"] = active_outlets
        records.append(rec)

    return list(reversed(records))


def push_to_sheets_nonblocking(table_rows: list[dict], updated_at: str) -> tuple[bool, str]:
    if not SHEETS_WEB_APP_URL or not SHEETS_SYNC_TOKEN:
        return False, "GOOGLE_SHEETS_WEB_APP_URL or SYNC_TOKEN not configured"

    payload_rows = []
    for r in reversed(table_rows):
        o = r["outlets"]
        payload_rows.append([
            r["month"],
            f"{o['The Herald']['epu']} / {o['The Herald']['total']}",
            f"{o['NewsDay']['epu']} / {o['NewsDay']['total']}",
            f"{o['Business Weekly']['epu']} / {o['Business Weekly']['total']}",
            r["epu_index"] if r["epu_index"] is not None else "",
            r["epu_3m_ma"] if r["epu_3m_ma"] is not None else "",
            updated_at,
        ])

    try:
        resp = requests.post(
            SHEETS_WEB_APP_URL,
            json={
                "token": SHEETS_SYNC_TOKEN,
                "type": "epu_rss_sample",
                "rows": payload_rows,
            },
            timeout=20,
        )
        resp.raise_for_status()
        return True, resp.text[:200]
    except Exception as exc:
        return False, str(exc)


def run_pipeline() -> dict:
    new_arts, unavailable = collect_articles()
    df = load_archive_df()
    table = compute_epu_table(df)
    now_iso = datetime.now(timezone.utc).isoformat()
    last_added = df["captured_at"].max() if not df.empty and "captured_at" in df.columns else now_iso

    # 1. Update local cache FIRST so dashboard/API never waits on Google Sheets
    cache = {}
    if os.path.exists(CACHE_PATH):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                cache = json.load(f)
        except Exception:
            cache = {}

    epu_block = {
        "available": len(table) > 0,
        "methodology_version": METHODOLOGY_VERSION,
        "full_text_enabled": ALLOW_FULL_TEXT,
        "updated_at": now_iso,
        "last_article_added": last_added,
        "new_articles_ingested": len(new_arts),
        "unavailable_feeds": unavailable,
        "sheet_sync": {"ok": False, "detail": "pending"},
        "experimental": True,
        "calibration_status": "uncalibrated",
        "rows": table,
    }
    cache["zimbabwe_epu"] = epu_block

    with open(CACHE_PATH, "w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2, ensure_ascii=False)

    # 2. Non-blocking push to Google Sheets
    sync_ok, sync_detail = push_to_sheets_nonblocking(table, now_iso)
    epu_block["sheet_sync"] = {"ok": sync_ok, "detail": sync_detail}
    cache["zimbabwe_epu"] = epu_block
    with open(CACHE_PATH, "w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2, ensure_ascii=False)

    return epu_block


if __name__ == "__main__":
    result = run_pipeline()
    print(f"Updated cache: {result['available']} | New articles: {result['new_articles_ingested']} | Sheet sync ok: {result['sheet_sync']['ok']}")
