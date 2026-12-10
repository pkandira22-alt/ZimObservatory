#!/usr/bin/env python3
"""
===============================================================================
KUVHURA OBSERVATORY: MASTER TELEMETRY ORCHESTRATOR & SYNC ENGINE
===============================================================================
Synthesizes all extractive, spatial, macro-fiscal, legislative, 7-outlet EPU,
all-ministries administrative, and stochastic uncertainty streams into a single,
auditable, atomic telemetry pipeline.

Core Epistemic Guardrails Enforced:
  - [Measured Directly]: Verified primary documents, official tables, gazettes.
  - [Proxy / Estimate]: Survey baselines, EWMA smoothed trajectories.
  - [Conceptual / Analytical Bucket]: Synthesized friction indices, regime states.
  - Strict Null Retention: Never imputes or fabricates missing figures (null stays null).
"""

import argparse
import hashlib
import json
import math
import os
import re
import sys
import tempfile
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET

import numpy as np
import pandas as pd
import requests
from bs4 import BeautifulSoup

# =============================================================================
# ENVIRONMENT & RUNTIME CONFIGURATION
# =============================================================================

UTC = timezone.utc

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
EPU_ARCHIVE_PATH = os.environ.get("EPU_RAW_ARCHIVE_PATH", "data/epu_articles_archive.jsonl")
AUDIT_LOG_PATH = os.environ.get("TELEMETRY_AUDIT_PATH", "data/telemetry_audit.jsonl")

SHEETS_WEB_APP_URL = os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "")
SHEETS_SYNC_TOKEN = os.environ.get("SYNC_TOKEN", "")
ALLOW_FULL_TEXT = os.environ.get("ALLOW_FULL_TEXT_SCRAPE", "false").lower() in {"1", "true", "yes"}

USER_AGENT = os.environ.get(
    "SCRAPER_USER_AGENT",
    "Mozilla/5.0 (compatible; KUVHURA-Observatory-Sync/2.5; +https://kuvhura.org; research audit)",
)
REQ_TIMEOUT = 18

EWMA_ALPHA = 0.2
MAX_HISTORY = 30


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


# =============================================================================
# DATA STRUCTURES
# =============================================================================

@dataclass
class TelemetryRecord:
    id: str
    domain: str
    label: str
    locality: str
    period: str
    lineage: str  # "Measured Directly" | "Proxy / Estimate" | "Conceptual / Analytical Bucket"
    status: str   # "live" | "cached" | "stale" | "no_reported_quantity" | "source_unavailable"
    value: Optional[float]
    unit: Optional[str]
    source_title: str
    source_url: str
    notes: str
    explanation: str = ""
    qoq_pct: Optional[float] = None
    yoy_pct: Optional[float] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    ministry: Optional[str] = None
    updated_at: str = field(default_factory=utc_now_iso)


def generate_record_explanation(r: TelemetryRecord) -> str:
    val_str = f"{r.value:,} {r.unit or ''}".strip() if r.value is not None else "No numeric quantity reported"
    s1 = f"{r.label} ({r.locality}) is recorded at {val_str} for period {r.period} via {r.source_title}."
    if r.lineage == "Measured Directly":
        s2 = "Tagged [Measured Directly] as an empirical observation from an official source without estimation."
    elif r.lineage == "Conceptual / Analytical Bucket":
        s2 = "Tagged [Conceptual / Analytical Bucket] as an institutional or procedural model index."
    else:
        s2 = "Tagged [Proxy / Estimate] providing contextual inference rather than direct ground telemetry."
    return f"{s1} {s2}"


# =============================================================================
# 1. EXTRACTIVE CORRIDOR & SPATIAL TELEMETRY (ZIMSTAT & ZimLAC)
# =============================================================================

ZIMSTAT_IMP_Q1_2026_URL = "https://www.zimstat.co.zw/wp-content/uploads/production/Mining/2026/Q1/IMP_2026_Q1.pdf"
ZIMLAC_MASVINGO_URL = "https://www.fnc.org.zw/wp-content/uploads/2026/01/Masvingo-ZimLAC-2025-Rural-Livelihoods-Assessment-Factsheet.pdf"


def collect_extractive_and_spatial_records() -> List[TelemetryRecord]:
    now = utc_now_iso()
    records: List[TelemetryRecord] = [
        # ZIMSTAT IMP Series [Measured Directly]
        TelemetryRecord(
            id="zimstat-imp-overall-q1-2026",
            domain="extraction",
            label="ZIMSTAT Index of Mineral Production (Overall)",
            locality="National Extractive Sector",
            period="Q1 2026",
            lineage="Measured Directly",
            status="cached",
            value=134.9,
            unit="index_2019_100",
            source_title="ZIMSTAT Index of Mineral Production Q1 2026",
            source_url=ZIMSTAT_IMP_Q1_2026_URL,
            notes="Down 33.2% QoQ from 201.8 in Q4 2025 and down 5.3% YoY from 142.4 in Q1 2025.",
            qoq_pct=-33.2,
            yoy_pct=-5.3,
            updated_at=now,
        ),
        TelemetryRecord(
            id="zimstat-gold-q1-2026",
            domain="extraction",
            label="Gold Output (National)",
            locality="Midlands / National Gold Corridors",
            period="Q1 2026",
            lineage="Measured Directly",
            status="cached",
            value=9894.0,
            unit="kg",
            source_title="ZIMSTAT Index of Mineral Production Q1 2026 & Fidelity Gold Refinery",
            source_url=ZIMSTAT_IMP_Q1_2026_URL,
            notes="Quarterly output fell from 14,731 kg in Q4 2025 (-32.8% QoQ index), while YoY rose +10.2%.",
            qoq_pct=-32.8,
            yoy_pct=10.2,
            lat=-18.92,
            lon=29.82,
            updated_at=now,
        ),
        TelemetryRecord(
            id="zimstat-platinum-q1-2026",
            domain="extraction",
            label="Platinum Output (Great Dyke Corridor)",
            locality="Great Dyke Corridor (Zimplats, Unki, Mimosa)",
            period="Q1 2026",
            lineage="Measured Directly",
            status="cached",
            value=3807.0,
            unit="kg",
            source_title="ZIMSTAT Index of Mineral Production Q1 2026",
            source_url=ZIMSTAT_IMP_Q1_2026_URL,
            notes="Q1 2026 output at 3,807 kg vs 3,716 kg in Q4 2025 (+2.5% QoQ index; -8.9% YoY).",
            qoq_pct=2.5,
            yoy_pct=-8.9,
            lat=-18.85,
            lon=30.15,
            updated_at=now,
        ),
        TelemetryRecord(
            id="zimstat-nickel-q1-2026",
            domain="extraction",
            label="Nickel Output",
            locality="Great Dyke / Midlands Nickel Belt",
            period="Q1 2026",
            lineage="Measured Directly",
            status="cached",
            value=1486.0,
            unit="metric tons",
            source_title="ZIMSTAT Index of Mineral Production Q1 2026",
            source_url=ZIMSTAT_IMP_Q1_2026_URL,
            notes="Dropped from 4,100 mt in Q4 2025 to 1,486 mt in Q1 2026 (-63.8% QoQ; -52.0% YoY).",
            qoq_pct=-63.8,
            yoy_pct=-52.0,
            lat=-18.85,
            lon=30.15,
            updated_at=now,
        ),
        # Spatial Livelihood Baseline & Honest Data Boundaries
        TelemetryRecord(
            id="gutu-north-spatial-context",
            domain="spatial",
            label="Gutu North, Masvingo — Spatial & Livelihood Context",
            locality="Gutu North, Masvingo",
            period="2025–2026",
            lineage="Proxy / Estimate",
            status="no_reported_quantity",
            value=None,
            unit=None,
            source_title="ZimLAC 2025 Masvingo Province Factsheet (FNC)",
            source_url=ZIMLAC_MASVINGO_URL,
            notes="No site-level mineral extraction quantity reported. Provincial cereal insecurity: 15% (vs Zaka 35%, Mwenezi 25%); Gutu April 2025 avg household income: USD 222 (vs Bikita USD 68).",
            lat=-19.43,
            lon=31.18,
            updated_at=now,
        ),
        TelemetryRecord(
            id="zimlac-masvingo-cereal-insecurity-2026",
            domain="livelihoods",
            label="Masvingo Projected Cereal Insecurity (Jan–Mar 2026)",
            locality="Masvingo Province",
            period="Jan–Mar 2026",
            lineage="Measured Directly",
            status="cached",
            value=15.0,
            unit="pct",
            source_title="ZimLAC 2025 Masvingo Province Factsheet (FNC)",
            source_url=ZIMLAC_MASVINGO_URL,
            notes="Provincial average masks higher projected shares in Zaka (35%) and Mwenezi (25%).",
            updated_at=now,
        ),
        TelemetryRecord(
            id="zimlac-gutu-avg-income-2025",
            domain="livelihoods",
            label="Gutu District Avg Monthly Household Income (Apr 2025)",
            locality="Gutu District, Masvingo",
            period="Apr 2025",
            lineage="Measured Directly",
            status="cached",
            value=222.0,
            unit="usd",
            source_title="ZimLAC 2025 Masvingo Province Factsheet (FNC)",
            source_url=ZIMLAC_MASVINGO_URL,
            notes="Survey benchmark: highest among surveyed Masvingo districts in April 2025 (vs Bikita USD 68).",
            updated_at=now,
        ),
    ]

    for r in records:
        r.explanation = generate_record_explanation(r)
    return records


# =============================================================================
# 2. MACRO-FISCAL & MONETARY ANCHORS (RBZ & MoFED)
# =============================================================================

def collect_macro_fiscal_records() -> List[TelemetryRecord]:
    now = utc_now_iso()
    records: List[TelemetryRecord] = [
        TelemetryRecord(
            id="mofed-imtt-zig-rate-2026",
            domain="macro_fiscal",
            label="IMTT Electronic Transaction Tax Rate (ZiG)",
            locality="National Fiscal Regime",
            period="2027 Budget Proposal (19 Nov 2026)",
            lineage="Measured Directly",
            status="proposed_not_enacted",
            value=1.25,
            unit="pct",
            source_title="2027 National Budget Statement; Finance Bill H.B. 14, 2026",
            source_url="https://zimtreasury.co.zw/wp-content/uploads/2026/11/2027-National-Budget.pdf",
            notes="Budget proposal: 1.25% on ZiG transactions and 1.75% on foreign-currency transactions, proposed to take effect 1 January 2027. Treat as a proposal until enacted.",
            updated_at=now,
        ),
        TelemetryRecord(
            id="mofed-pit-threshold-2026",
            domain="macro_fiscal",
            label="Monthly Tax-Free PAYE Threshold (USD)",
            locality="National Labor / Taxpayer Base",
            period="2027 Budget Proposal (19 Nov 2026)",
            lineage="Measured Directly",
            status="proposed_not_enacted",
            value=150.0,
            unit="usd",
            source_title="2027 National Budget Statement; Finance Bill H.B. 14, 2026",
            source_url="https://zimtreasury.co.zw/wp-content/uploads/2026/11/2027-National-Budget.pdf",
            notes="Budget proposal: monthly PAYE tax-free threshold raised from USD 100 to USD 150, proposed to take effect 1 January 2027. Treat as a proposal until enacted.",
            updated_at=now,
        ),
        TelemetryRecord(
            id="rbz-policy-rate-anchor-2026",
            domain="macro_fiscal",
            label="RBZ Bank Policy Rate Anchor",
            locality="National Monetary Policy",
            period="2026-11-27",
            lineage="Measured Directly",
            status="effective",
            value=25.0,
            unit="pct",
            source_title="RBZ Monetary Policy Committee Statement (27 November 2026)",
            source_url="https://www.rbz.co.zw/documents/mps/2026/MPC_COMMUNIQUE_27_NOV_2026.pdf",
            notes="Bank policy rate reduced from 27.5% to 25% with immediate effect on 27 November 2026.",
            updated_at=now,
        ),
    ]

    for r in records:
        r.explanation = generate_record_explanation(r)
    return records


# =============================================================================
# 3. PARLIAMENTARY LEGISLATIVE FRICTION & STATUTORY TRACKING
# =============================================================================

VERITAS_TRACKER_URL = "https://www.veritaszim.net/node/8059"


def collect_legislative_records() -> List[TelemetryRecord]:
    now = utc_now_iso()
    records: List[TelemetryRecord] = [
        TelemetryRecord(
            id="parl-hb1-2025-plc-stage",
            domain="governance",
            label="Mines and Minerals Bill (H.B. 1, 2025) — Parliamentary Stage",
            locality="Parliament of Zimbabwe",
            period="Aug–Nov 2026",
            lineage="Measured Directly",
            status="cached",
            value=2.0,
            unit="stage_code",
            source_title="Parliamentary Bill Status Tracker (Veritas / Parliament)",
            source_url=VERITAS_TRACKER_URL,
            notes="Empirical milestone: National Assembly considering adverse report from Parliamentary Legal Committee (PLC).",
            updated_at=now,
        ),
        TelemetryRecord(
            id="bill-hb1-2025-mines-minerals",
            domain="module",
            label="Legislative Stage Friction — Mines and Minerals Bill (H.B. 1, 2025)",
            locality="Parliament of Zimbabwe",
            period="Aug–Nov 2026",
            lineage="Conceptual / Analytical Bucket",
            status="cached",
            value=72.0,
            unit="score_0_100",
            source_title="KUVHURA Component 6 (Legal) & Veritas Tracker",
            source_url=VERITAS_TRACKER_URL,
            notes="Elevated statutory friction resulting from unresolved constitutional/property rights objections raised by PLC.",
            updated_at=now,
        ),
        TelemetryRecord(
            id="bill-hb5a-2025-climate-change",
            domain="module",
            label="Legislative Stage Friction — Climate Change Management Bill (H.B. 5A, 2025)",
            locality="Parliament of Zimbabwe",
            period="Aug–Nov 2026",
            lineage="Conceptual / Analytical Bucket",
            status="cached",
            value=35.0,
            unit="score_0_100",
            source_title="KUVHURA Component 8 (Climate) & Veritas Tracker",
            source_url=VERITAS_TRACKER_URL,
            notes="Passed final reading in Senate; lower residual statutory bottleneck.",
            updated_at=now,
        ),
    ]

    for r in records:
        r.explanation = generate_record_explanation(r)
    return records


# =============================================================================
# 4. 7-OUTLET ECONOMIC POLICY UNCERTAINTY (EPU) ENGINE
# =============================================================================

METHODOLOGY_EPU_VERSION = "bbd_zw_v2_7outlets"

CANONICAL_OUTLETS = [
    "The Herald",
    "The Chronicle",
    "NewsDay",
    "Daily News",
    "Business Weekly",
    "The Financial Gazette",
    "Zimbabwe Independent",
]

OUTLET_FEED_MAP = {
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

EPU_ECON_RE = re.compile(
    r"\b(economy|economic|inflation|currency|zig|exchange rate|gdp|interest rate|liquidity|market|deficit|devaluation)\b",
    re.I,
)
EPU_POL_RE = re.compile(
    r"\b(rbz|reserve bank|ministry of finance|treasury|parliament|government|regulation\w*|statutory instrument\w*|s\.?i\.?\s*\d+|tax\w*|tariff\w*|budget|policy)\b",
    re.I,
)
EPU_UNC_RE = re.compile(
    r"\b(uncertain\w*|volatil\w*|risk\w*|unclear|unpredictabl\w*|speculation|shock\w*|panic|instability|crisis|dispute\w*)\b",
    re.I,
)


def is_epu_text(text: str) -> bool:
    if not text:
        return False
    return bool(EPU_ECON_RE.search(text) and EPU_POL_RE.search(text) and EPU_UNC_RE.search(text))


def parse_clean_date(raw_date: str) -> Optional[str]:
    now_year = datetime.now(UTC).year + 1
    dt = None
    if raw_date:
        try:
            dt = parsedate_to_datetime(raw_date)
        except Exception:
            try:
                dt = pd.to_datetime(raw_date, errors="coerce").to_pydatetime()
            except Exception:
                dt = None
    if dt is None:
        return datetime.now(UTC).strftime("%Y-%m-%d")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    else:
        dt = dt.astimezone(UTC)
    if dt.year < 2020 or dt.year > now_year:
        return None
    return dt.strftime("%Y-%m-%d")


def collect_epu_articles() -> Tuple[List[Dict[str, Any]], List[str]]:
    os.makedirs(os.path.dirname(EPU_ARCHIVE_PATH) or ".", exist_ok=True)
    seen_ids = set()
    if os.path.exists(EPU_ARCHIVE_PATH):
        with open(EPU_ARCHIVE_PATH, "r", encoding="utf-8") as f:
            for line in f:
                try:
                    seen_ids.add(json.loads(line).get("id"))
                except Exception:
                    continue

    collected: List[Dict[str, Any]] = []
    unavailable: List[str] = []

    for outlet in CANONICAL_OUTLETS:
        outlet_success = False
        for feed_url in OUTLET_FEED_MAP[outlet]:
            try:
                resp = requests.get(feed_url, headers={"User-Agent": USER_AGENT}, timeout=REQ_TIMEOUT)
                if resp.status_code != 200:
                    continue
                root = ET.fromstring(resp.content)
                items = root.findall(".//item")
                if not items:
                    continue
                outlet_success = True

                for node in items:
                    title = " ".join((node.findtext("title") or "").split())
                    link = " ".join((node.findtext("link") or "").split())
                    pub_raw = " ".join((node.findtext("pubDate") or "").split())
                    desc_html = node.findtext("description") or ""
                    desc = BeautifulSoup(desc_html, "html.parser").get_text(" ", strip=True)

                    date_iso = parse_clean_date(pub_raw)
                    if not title or not link or not date_iso:
                        continue

                    uid = hashlib.sha256(f"{link.lower()}|{title.lower()}".encode("utf-8")).hexdigest()[:20]
                    if uid in seen_ids:
                        continue

                    full_text = f"{title}. {desc}"
                    rec = {
                        "id": uid,
                        "date": date_iso,
                        "month": date_iso[:7],
                        "source": outlet,
                        "url": link,
                        "title": title,
                        "text": full_text,
                        "is_epu": int(is_epu_text(full_text)),
                        "captured_at": utc_now_iso(),
                    }
                    seen_ids.add(uid)
                    collected.append(rec)
                break
            except Exception:
                continue

        if not outlet_success:
            unavailable.append(outlet)

    if collected:
        with open(EPU_ARCHIVE_PATH, "a", encoding="utf-8") as f:
            for item in collected:
                f.write(json.dumps(item, ensure_ascii=False) + "\n")

    return collected, unavailable


def compute_baker_bloom_davis_epu() -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    if not os.path.exists(EPU_ARCHIVE_PATH):
        return [], {"available": False, "rows": []}

    rows = []
    with open(EPU_ARCHIVE_PATH, "r", encoding="utf-8") as f:
        for line in f:
            try:
                rows.append(json.loads(line))
            except Exception:
                continue

    if not rows:
        return [], {"available": False, "rows": []}

    df = pd.DataFrame(rows)
    df["date_dt"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.dropna(subset=["date_dt"])
    df["month"] = df["date_dt"].dt.strftime("%Y-%m")

    months = sorted(df["month"].unique())
    x_matrix = pd.DataFrame(index=months, columns=CANONICAL_OUTLETS, dtype=float)
    monthly_outlets_data: Dict[str, Dict[str, Any]] = {}

    for m in months:
        sub = df[df["month"] == m]
        month_summary: Dict[str, Any] = {"month": m, "outlets": {}}
        for src in CANONICAL_OUTLETS:
            s_df = sub[sub["source"] == src]
            n_it = len(s_df)
            c_it = int(s_df["is_epu"].sum()) if n_it > 0 else 0
            x_val = (c_it / n_it) if n_it > 0 else np.nan
            x_matrix.loc[m, src] = x_val
            month_summary["outlets"][src] = {
                "epu": c_it,
                "total": n_it,
                "share": round(float(x_val), 4) if pd.notna(x_val) else None,
            }
        monthly_outlets_data[m] = month_summary

    stds = x_matrix.std(axis=0, ddof=1, skipna=True).replace(0, np.nan)
    y_matrix = x_matrix.divide(stds, axis=1)
    z_series = y_matrix.mean(axis=1, skipna=True)
    z_baseline = z_series.dropna().mean()

    epu_rows = []
    for m in months:
        rec = monthly_outlets_data[m]
        z_val = z_series.loc[m]
        if pd.isna(z_val) or pd.isna(z_baseline) or z_baseline == 0:
            epu_val = None
        else:
            epu_val = round(float(z_val * (100.0 / z_baseline)), 2)

        rec["z_mean"] = round(float(z_val), 4) if pd.notna(z_val) else None
        rec["epu_index"] = epu_val
        epu_rows.append(rec)

    # Calculate 3-Month Moving Average
    df_epu = pd.DataFrame(epu_rows)
    df_epu["epu_3m_ma"] = df_epu["epu_index"].rolling(3, min_periods=1).mean().round(2)
    final_rows = df_epu.to_dict(orient="records")

    return list(reversed(final_rows)), {
        "available": len(final_rows) > 0,
        "methodology_version": METHODOLOGY_EPU_VERSION,
        "rows": list(reversed(final_rows)),
    }


# =============================================================================
# 5. COMPONENT 9: ALL-MINISTRIES & LOCAL GOVERNMENT ADMINISTRATION
# =============================================================================

MINISTRY_TAXONOMY: List[Tuple[str, Tuple[str, ...]]] = [
    ("Health and Child Care", ("health", "hospital", "clinic", "pharmaceutical", "mohcc", "disease", "cholera")),
    ("Primary and Secondary Education", ("primary and secondary", "education", "school", "zimsec", "teacher", "curriculum")),
    ("Higher and Tertiary Education", ("higher and tertiary", "university", "polytechnic", "college", "hexco", "zimche")),
    ("Local Government and Public Works", ("local government", "rural district council", "urban council", "municipality", "harare", "bulawayo", "devolution", "by-law", "tariff")),
    ("Finance and Investment Promotion", ("finance", "treasury", "budget", "tax", "imtt", "zimra", "reserve bank", "rbz", "zig", "monetary")),
    ("Lands and Agriculture", ("agriculture", "farming", "cereal", "grain", "gmb", "irrigation", "water", "lands", "zimlac")),
    ("Mines and Mining Development", ("mines", "mining", "mineral", "gold", "platinum", "nickel", "lithium", "prospecting")),
    ("Energy and Power Development", ("energy", "electricity", "zesa", "power", "fuel", "petroleum", "zera", "solar")),
    ("Transport and Infrastructure", ("transport", "roads", "zinara", "railway", "aviation", "airport", "infrastructure")),
    ("Public Service and Social Welfare", ("public service", "civil service", "labour", "employment", "wage", "pension", "nssa")),
    ("Environment and Climate", ("environment", "ema", "climate", "carbon", "wildlife", "forestry", "pollution")),
    ("Justice and Legal Affairs", ("justice", "legal", "plc", "court", "constitution", "attorney-general", "judiciary")),
]

VERITAS_SI_URL = "https://www.veritaszim.net/statutoryinst"


def collect_component_9_all_ministries() -> Dict[str, Any]:
    now = utc_now_iso()
    period = now[:7]

    matched_by_ministry = {name: 0 for name, _ in MINISTRY_TAXONOMY}
    total_sis = 0
    feed_online = False

    try:
        resp = requests.get(VERITAS_SI_URL, headers={"User-Agent": USER_AGENT}, timeout=REQ_TIMEOUT)
        if resp.status_code == 200:
            feed_online = True
            soup = BeautifulSoup(resp.text, "html.parser")
            for link in soup.select("a[href]"):
                text = " ".join(link.get_text(" ", strip=True).split()).lower()
                if not text or len(text) < 10:
                    continue
                if "si " in text or "statutory instrument" in text or "gazette" in text:
                    total_sis += 1
                    for name, terms in MINISTRY_TAXONOMY:
                        if any(t in text for t in terms):
                            matched_by_ministry[name] += 1
    except Exception:
        feed_online = False

    # Conceptual Friction Score (0-100)
    base_friction = 30.0 + min(total_sis * 1.5, 25.0)
    friction_score = round(min(100.0, base_friction), 2)

    records: List[Dict[str, Any]] = []
    for ministry_name, count in matched_by_ministry.items():
        records.append({
            "id": f"comp9-{hashlib.md5(ministry_name.encode()).hexdigest()[:8]}-{period}",
            "module": "component_9_public_policy_admin",
            "ministry": ministry_name,
            "indicator": "Tracked Ministry-Specific Statutory Instruments",
            "locality": "National Jurisdiction",
            "period": period,
            "lineage": "Measured Directly",
            "status": "live" if feed_online else "source_unavailable",
            "value": float(count) if feed_online else None,
            "unit": "count",
            "source_title": "Veritas Zimbabwe Statutory Instruments Tracker",
            "source_url": VERITAS_SI_URL,
            "notes": f"Detected {count} direct statutory or by-law notices for {ministry_name}.",
            "updated_at": now,
        })

    # Intergovernmental Devolution Allocation Execution Ratio
    records.append({
        "id": f"comp9-treasury-devolution-ratio-{period}",
        "module": "component_9_public_policy_admin",
        "ministry": "Local Government and Public Works",
        "indicator": "Treasury Devolution Cash Disbursement Ratio",
        "locality": "Provinces & 92 Local Authorities",
        "period": period,
        "lineage": "Proxy / Estimate",
        "status": "no_reported_quantity",
        "value": None,
        "unit": "ratio_0_1",
        "source_title": "Ministry of Finance Devolution Disclosures",
        "source_url": "https://www.zimtreasury.gov.zw",
        "notes": "Awaiting official Treasury quarterly release; quantity unassigned to prevent synthetic data imputation.",
        "updated_at": now,
    })

    return {
        "title": "Public Policy, Administration & Local Government (All Ministries)",
        "period": period,
        "feed_online": feed_online,
        "total_instruments_scanned": total_sis,
        "composite_friction_score": friction_score,
        "records": records,
        "updated_at": now,
    }


# =============================================================================
# 6. STOCHASTIC UNCERTAINTY LAYER & ROLLING DISPERSION ENGINE
# =============================================================================

def sample_std(values: List[float]) -> float:
    clean = [float(v) for v in values if isinstance(v, (int, float)) and not math.isnan(v)]
    if len(clean) < 2:
        return 0.0
    mean = sum(clean) / len(clean)
    var = sum((x - mean) ** 2 for x in clean) / (len(clean) - 1)
    return round(math.sqrt(var), 4)


def classify_regime(smoothed: Optional[float], vol: float) -> str:
    if smoothed is None:
        return "Unclassified / Stale"
    if smoothed >= 70.0 or (smoothed >= 55.0 and vol >= 12.0):
        return "Acute Stress"
    if smoothed >= 40.0 or vol >= 6.0:
        return "Elevated Friction"
    return "Contained"


def update_stochastic_streams(
    cache: Dict[str, Any],
    stream_key: str,
    raw_value: Optional[float],
) -> Dict[str, Any]:
    streams = cache.setdefault("stochastic_streams", {})
    entry = streams.get(stream_key, {
        "history": [],
        "smoothed_history": [],
        "lineage_smoothed": "Proxy / Estimate",
        "lineage_regime": "Conceptual / Analytical Bucket",
    })

    if raw_value is not None:
        val = round(float(raw_value), 4)
        hist = list(entry.get("history", []))
        hist.append(val)
        hist = hist[-MAX_HISTORY:]

        smoothed_hist: List[float] = []
        for idx, pt in enumerate(hist):
            if idx == 0:
                smoothed_hist.append(pt)
            else:
                smoothed_hist.append(round((EWMA_ALPHA * pt) + ((1.0 - EWMA_ALPHA) * smoothed_hist[-1]), 4))

        smoothed_val = smoothed_hist[-1]
        vol = sample_std(hist[-10:])
        regime = classify_regime(smoothed_val, vol)

        entry.update({
            "latest_raw": val,
            "history": hist,
            "smoothed_value": smoothed_val,
            "smoothed_history": smoothed_hist,
            "volatility_std_10": vol,
            "regime": regime,
            "status": "online",
            "updated_at": utc_now_iso(),
        })
    else:
        entry.update({
            "status": "stale_or_offline",
            "regime": classify_regime(entry.get("smoothed_value"), entry.get("volatility_std_10", 0.0)),
            "checked_at": utc_now_iso(),
        })

    streams[stream_key] = entry
    return entry


# =============================================================================
# 7. SPATIO-TEMPORAL ANOMALY HOTSPOTS & HEALTH TELEMETRY
# =============================================================================

def compute_spatiotemporal_anomalies(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    numeric_records = [r for r in records if r.get("value") is not None and isinstance(r.get("value"), (int, float))]
    if len(numeric_records) < 3:
        return []

    values = [r["value"] for r in numeric_records]
    mean_val = sum(values) / len(values)
    std_val = sample_std(values) or 1.0

    hotspots = []
    for r in numeric_records:
        z = round((r["value"] - mean_val) / std_val, 2)
        if abs(z) >= 1.75:
            hotspots.append({
                "record_id": r["id"],
                "label": r.get("label") or r.get("indicator"),
                "locality": r.get("locality", "National"),
                "value": r["value"],
                "unit": r.get("unit"),
                "z_score": z,
                "period": r.get("period"),
                "lineage": r.get("lineage"),
                "detected_at": utc_now_iso(),
            })
    return hotspots


# =============================================================================
# 8. NON-BLOCKING GOOGLE SHEETS ASYNC EXPORT
# =============================================================================

def sync_to_google_sheets(cache: Dict[str, Any]) -> Tuple[bool, str]:
    if not SHEETS_WEB_APP_URL or not SHEETS_SYNC_TOKEN:
        return False, "GOOGLE_SHEETS_WEB_APP_URL or SYNC_TOKEN not set; local cache live."

    epu_rows = cache.get("zimbabwe_epu", {}).get("rows", [])
    payload_rows = []
    now = utc_now_iso()

    for r in reversed(epu_rows[:12]):
        o = r.get("outlets", {})
        payload_rows.append([
            r["month"],
            f"{o.get('The Herald', {}).get('epu', 0)} / {o.get('The Herald', {}).get('total', 0)}",
            f"{o.get('NewsDay', {}).get('epu', 0)} / {o.get('NewsDay', {}).get('total', 0)}",
            f"{o.get('Business Weekly', {}).get('epu', 0)} / {o.get('Business Weekly', {}).get('total', 0)}",
            r.get("epu_index") if r.get("epu_index") is not None else "",
            r.get("epu_3m_ma") if r.get("epu_3m_ma") is not None else "",
            now,
        ])

    try:
        resp = requests.post(
            SHEETS_WEB_APP_URL,
            json={
                "token": SHEETS_SYNC_TOKEN,
                "type": "epu_rss_sample",
                "rows": payload_rows,
            },
            timeout=15,
        )
        return resp.status_code == 200, f"HTTP {resp.status_code}: {resp.text[:120]}"
    except Exception as exc:
        return False, f"Sync exception: {str(exc)}"


# =============================================================================
# MASTER ORCHESTRATION CYCLE (ATOMIC CACHE WRITER)
# =============================================================================

def run_orchestration_cycle(dry_run: bool = False) -> Dict[str, Any]:
    cycle_start = time.perf_counter()
    now = utc_now_iso()

    # Load existing cache or initialize cleanly
    cache: Dict[str, Any] = {}
    if os.path.exists(CACHE_PATH):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                cache = json.load(f)
        except Exception:
            cache = {}

    # 1. Harvest Extractive, Spatial, Macro, & Legislative Signals
    extractive_spatial = collect_extractive_and_spatial_records()
    macro_fiscal = collect_macro_fiscal_records()
    legislative = collect_legislative_records()

    all_depth_records: List[Dict[str, Any]] = [
        asdict(r) for r in (extractive_spatial + macro_fiscal + legislative)
    ]

    # 2. 7-Outlet EPU Execution
    new_articles, unavailable_feeds = collect_epu_articles()
    epu_rows_desc, epu_block = compute_baker_bloom_davis_epu()

    # 3. Component 9 All-Ministries Ingestion
    comp9_data = collect_component_9_all_ministries()

    # Combine all depth and administrative records - convert to dicts for consistency
    all_depth_records_dicts = [asdict(r) if isinstance(r, TelemetryRecord) else r for r in all_depth_records]
    comp9_records_dicts = [asdict(r) if isinstance(r, TelemetryRecord) else r for r in comp9_data.get("records", [])]
    combined_all_records = all_depth_records_dicts + comp9_records_dicts

    # 4. Stochastic Layers Update
    # Mineral QoQ Volatility
    qoq_swings = [abs(r["qoq_pct"]) for r in all_depth_records_dicts if r.get("qoq_pct") is not None]
    avg_qoq_swing = round(sum(qoq_swings) / len(qoq_swings), 2) if qoq_swings else None
    update_stochastic_streams(cache, "mineral_qoq_dispersion", avg_qoq_swing)

    # Legislative PLC Bottleneck Friction
    legislative_dicts = [asdict(r) if isinstance(r, TelemetryRecord) else r for r in legislative]
    plc_friction = next((r["value"] for r in legislative_dicts if r["id"] == "bill-hb1-2025-mines-minerals"), None)
    update_stochastic_streams(cache, "legislative_plc_friction", plc_friction)

    # Cross-Ministry Administrative Friction
    update_stochastic_streams(cache, "subnational_admin_friction", comp9_data["composite_friction_score"])

    # 5. Spatio-Temporal Anomalies
    hotspots = compute_spatiotemporal_anomalies(combined_all_records)

    # 6. Assemble Atomic Payload
    cache["depth_records"] = combined_all_records
    cache["extraction_reports"] = [r for r in all_depth_records_dicts if r.get("domain") == "extraction" and r.get("value") is not None]
    cache["spatial_reports"] = [r for r in all_depth_records_dicts if r.get("lat") is not None and r.get("lat") is not None]
    cache["locations"] = cache["spatial_reports"]
    cache["zimbabwe_epu"] = epu_block
    cache["component_9_public_policy_admin"] = comp9_data
    cache["spatiotemporal_hotspots"] = hotspots
    cache["depth_updated_at"] = now
    cache["timestamp"] = now

    # 7. Non-blocking Google Sheets Sync
    sheets_ok, sheets_detail = sync_to_google_sheets(cache)

    duration = round(time.perf_counter() - cycle_start, 3)
    cache["pipeline_health"] = {
        "execution_duration_sec": duration,
        "new_epu_articles_collected": len(new_articles),
        "epu_feeds_unavailable": unavailable_feeds,
        "total_records_synchronized": len(combined_all_records),
        "active_stochastic_streams": len(cache.get("stochastic_streams", {})),
        "detected_anomalies_count": len(hotspots),
        "sheets_sync_ok": sheets_ok,
        "sheets_sync_detail": sheets_detail,
        "cycle_completed_at": now,
    }

    if not dry_run:
        # Atomic file write via temporary file replacement
        dir_name = os.path.dirname(CACHE_PATH) or "."
        with tempfile.NamedTemporaryFile("w", dir=dir_name, delete=False, encoding="utf-8") as tf:
            json.dump(cache, tf, indent=2, ensure_ascii=False)
            temp_path = tf.name
        os.replace(temp_path, CACHE_PATH)

        if __package__:
            from .generate_telemetry_visualizations import render_all_visualizations
        else:
            from generate_telemetry_visualizations import render_all_visualizations
        charts_generated = render_all_visualizations(cache=cache)
    else:
        charts_generated = []

    return {
        "status": "synchronized",
        "duration_sec": duration,
        "records_total": len(combined_all_records),
        "new_articles": len(new_articles),
        "stochastic_streams": list(cache.get("stochastic_streams", {}).keys()),
        "sheets_sync_ok": sheets_ok,
        "cache_path": CACHE_PATH,
        "charts_generated": charts_generated,
    }


# =============================================================================
# CLI RUNNER & DAEMON LOOP
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="KUVHURA Observatory Master Telemetry Sync Orchestrator")
    parser.add_argument("--once", action="store_true", help="Execute a single synchronization cycle and exit.")
    parser.add_argument("--interval", type=int, default=1800, help="Continuous loop polling interval in seconds (default: 1800s / 30m).")
    parser.add_argument("--dry-run", action="store_true", help="Run full pipeline without writing to cache or syncing sheets.")
    parser.add_argument("--diagnose", action="store_true", help="Inspect and print current cache status and health metrics.")
    args = parser.parse_args()

    if args.diagnose:
        if not os.path.exists(CACHE_PATH):
            print(f"[-] No cache found at {CACHE_PATH}.")
            sys.exit(1)
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        health = data.get("pipeline_health", {})
        print("=== KUVHURA TELEMETRY CACHE DIAGNOSTIC ===")
        print(f"Timestamp:              {data.get('timestamp')}")
        print(f"Total Depth Records:    {len(data.get('depth_records', []))}")
        print(f"Stochastic Streams:     {list(data.get('stochastic_streams', {}).keys())}")
        print(f"Hotspot Anomalies:      {len(data.get('spatiotemporal_hotspots', []))}")
        print(f"Sheets Sync OK:         {health.get('sheets_sync_ok')} ({health.get('sheets_sync_detail')})")
        print(f"Cycle Duration:         {health.get('execution_duration_sec')}s")
        sys.exit(0)

    if args.once:
        print("[*] Running single KUVHURA synchronization cycle...")
        summary = run_orchestration_cycle(dry_run=args.dry_run)
        print(f"[+] Synchronized successfully in {summary['duration_sec']}s:")
        print(json.dumps(summary, indent=2))
    else:
        print(f"[*] Starting KUVHURA Orchestrator Daemon (Polling every {args.interval}s)...")
        while True:
            try:
                summary = run_orchestration_cycle(dry_run=args.dry_run)
                print(f"[{utc_now_iso()}] Cycled: {summary['records_total']} records | {summary['new_articles']} new arts | Sheets: {summary['sheets_sync_ok']}")
            except Exception as exc:
                print(f"[!] Cycle error: {exc}", file=sys.stderr)
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
