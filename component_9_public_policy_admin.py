"""
KUVHURA Component 9: All-Ministries Public Policy, Administration & Local Government Telemetry

Ingests statutory/gazette/bill signals across Zimbabwe's ministries (Health, Education,
Higher Education, Finance, Local Government, Agriculture, etc.), pairs them with periodic
fiscal/audit anchors, computes per-ministry signal counts, and updates the rolling
sub-national & cross-ministry friction stream while preserving strict data lineage.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

UTC = timezone.utc

USER_AGENT = "KUVHURA-Observatory-Telemetry/1.1 (+https://kuvhura.org)"
REQUEST_TIMEOUT = 20
MAX_HISTORY = 30
EWMA_ALPHA = 0.2

CACHE_PATH = os.environ.get("TELEMETRY_CACHE_PATH", "telemetry_cache.json")
SHEETS_WEB_APP_URL = os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "")
SHEETS_SYNC_TOKEN = os.environ.get("SYNC_TOKEN", "")

VERITAS_SI_URL = "https://www.veritaszim.net/statutoryinst"
VERITAS_BILLS_URL = "https://www.veritaszim.net/bills"

MINISTRY_CATALOG: List[Tuple[str, Tuple[str, ...]]] = [
    (
        "Health and Child Care",
        (
            "health",
            "hospital",
            "clinic",
            "medical",
            "pharmaceutical",
            "medicine",
            "public health",
            "epidemic",
            "disease",
            "cholera",
            "malaria",
            "mohcc",
            "natpharm",
        ),
    ),
    (
        "Primary and Secondary Education",
        (
            "primary and secondary education",
            "basic education",
            "school",
            "schools",
            "zimsec",
            "teacher",
            "teachers",
            "curriculum",
            "tuition",
            "examination",
        ),
    ),
    (
        "Higher and Tertiary Education, Innovation, Science and Technology",
        (
            "higher and tertiary",
            "tertiary education",
            "university",
            "universities",
            "polytechnic",
            "college",
            "hexco",
            "zimche",
            "innovation",
            "science and technology",
        ),
    ),
    (
        "Local Government, Public Works and National Housing",
        (
            "local government",
            "rural district council",
            "urban council",
            "municipality",
            "city of harare",
            "city of bulawayo",
            "devolution",
            "by-law",
            "by-laws",
            "tariff",
            "public works",
            "housing",
            "mlgpw",
        ),
    ),
    (
        "Finance, Economic Development and Investment Promotion",
        (
            "finance",
            "treasury",
            "budget",
            "tax",
            "imtt",
            "paye",
            "customs",
            "zimra",
            "reserve bank",
            "rbz",
            "zig",
            "monetary",
            "public debt",
            "procurement",
            "praz",
        ),
    ),
    (
        "Lands, Agriculture, Fisheries, Water and Rural Development",
        (
            "agriculture",
            "agricultural",
            "farming",
            "farmer",
            "cereal",
            "grain",
            "gmb",
            "livestock",
            "veterinary",
            "irrigation",
            "water",
            "dam",
            "lands",
            "fisheries",
            "rural development",
            "zimlac",
            "zimvac",
        ),
    ),
    (
        "Mines and Mining Development",
        (
            "mines and mining",
            "mining",
            "mineral",
            "minerals",
            "gold",
            "platinum",
            "nickel",
            "lithium",
            "emrlo",
            "claim",
            "prospecting",
        ),
    ),
    (
        "Energy and Power Development",
        (
            "energy and power",
            "electricity",
            "zesa",
            "zwpc",
            "power",
            "grid",
            "fuel",
            "petroleum",
            "zera",
            "solar",
        ),
    ),
    (
        "Transport and Infrastructural Development",
        (
            "transport",
            "roads",
            "road",
            "zinara",
            "railway",
            "aviation",
            "airport",
            "border post",
            "infrastructure",
        ),
    ),
    (
        "Public Service, Labour and Social Welfare",
        (
            "public service",
            "civil service",
            "labour",
            "labor",
            "employment",
            "wage",
            "wages",
            "pension",
            "nssa",
            "social welfare",
            "social protection",
        ),
    ),
    (
        "Environment, Climate and Wildlife",
        (
            "environment",
            "environmental",
            "ema",
            "climate",
            "carbon",
            "wildlife",
            "forestry",
            "pollution",
            "wetland",
        ),
    ),
    (
        "Justice, Legal and Parliamentary Affairs",
        (
            "justice",
            "legal",
            "parliamentary legal committee",
            "plc",
            "court",
            "courts",
            "constitution",
            "constitutional",
            "attorney-general",
            "judiciary",
        ),
    ),
    (
        "Home Affairs and Cultural Heritage",
        (
            "home affairs",
            "police",
            "zrp",
            "immigration",
            "passport",
            "civil registry",
            "cultural heritage",
        ),
    ),
    (
        "Defence",
        (
            "defence",
            "defense",
            "zdf",
            "military",
            "armed forces",
        ),
    ),
    (
        "Foreign Affairs and International Trade",
        (
            "foreign affairs",
            "international trade",
            "diplomatic",
            "embassy",
            "trade agreement",
            "export",
            "tariff schedule",
        ),
    ),
    (
        "Information, Publicity and Broadcasting Services",
        (
            "information",
            "broadcasting",
            "media",
            "zbc",
            "press",
            "publicity",
        ),
    ),
    (
        "Information Communication Technology, Postal and Courier Services",
        (
            "information communication technology",
            "ict",
            "postal",
            "courier",
            "telecommunications",
            "potraz",
            "cyber",
            "digital",
        ),
    ),
    (
        "Industry and Commerce",
        (
            "industry and commerce",
            "manufacturing",
            "industrial",
            "commerce",
            "retail",
            "import licence",
            "import license",
            "consumer",
        ),
    ),
    (
        "Tourism and Hospitality Industry",
        (
            "tourism",
            "hospitality",
            "parks and wildlife",
        ),
    ),
    (
        "Youth, Sport, Arts and Recreation",
        (
            "youth",
            "sport",
            "sports",
            "arts",
            "recreation",
            "culture",
        ),
    ),
    (
        "Women Affairs, Community, Small and Medium Enterprises Development",
        (
            "women affairs",
            "gender",
            "small and medium enterprises",
            "sme",
            "smes",
            "community development",
        ),
    ),
    (
        "Veterans of the Liberation Struggle Affairs",
        (
            "veterans",
            "liberation struggle",
        ),
    ),
]


@dataclass
class TelemetryRecord:
    record_id: str
    module: str
    ministry: str
    indicator: str
    locality: str
    period: str
    cadence: str  # "live_weekly" | "event_driven" | "quarterly" | "annual"
    lineage: str  # "Measured Directly" | "Proxy / Estimate" | "Conceptual / Analytical Bucket"
    status: str   # "live" | "cached" | "stale" | "no_reported_quantity" | "source_unavailable"
    value: Optional[float]
    unit: str
    source_name: str
    source_url: str
    fetched_at: str
    analytical_note: str
    metadata: Dict[str, Any] = field(default_factory=dict)


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def make_id(*parts: str) -> str:
    digest = hashlib.sha256("::".join(parts).encode("utf-8")).hexdigest()[:12]
    return f"pol_admin_{digest}"


def fetch_html(url: str) -> Optional[str]:
    try:
        resp = requests.get(
            url,
            headers={"User-Agent": USER_AGENT},
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        return resp.text
    except requests.RequestException:
        return None


def classify_ministry(text: str) -> str:
    lowered = text.lower()
    best_ministry = "Cross-Ministry / Unspecified"
    best_hits = 0

    for ministry_name, keywords in MINISTRY_CATALOG:
        hits = sum(1 for kw in keywords if kw in lowered)
        if hits > best_hits:
            best_hits = hits
            best_ministry = ministry_name

    return best_ministry


def parse_veritas_items(
    html: Optional[str],
    base_url: str,
    item_kind: str,
    fetched_at: str,
) -> List[Dict[str, str]]:
    """Extracts statutory instruments or bills and tags each item with a ministry."""
    if not html:
        return []

    soup = BeautifulSoup(html, "html.parser")
    items: List[Dict[str, str]] = []
    seen = set()

    for link in soup.select("a[href]"):
        title = " ".join(link.get_text(" ", strip=True).split())
        href = link.get("href", "").strip()
        if not title or len(title) < 10:
            continue

        lowered = title.lower()
        is_match = (
            bool(re.search(r"\bsi\s*\d+|\bstatutory instrument\b|\bgazette\b", lowered))
            if item_kind == "si"
            else bool(re.search(r"\bbill\b|\bh\.b\.|\bs\.b\.|\bact\b", lowered))
        )

        matched_ministry = classify_ministry(title)
        if is_match or matched_ministry != "Cross-Ministry / Unspecified":
            full_url = urljoin(base_url, href)
            if full_url in seen:
                continue
            seen.add(full_url)
            items.append(
                {
                    "kind": item_kind,
                    "title": title,
                    "url": full_url,
                    "ministry": matched_ministry,
                    "captured_at": fetched_at,
                }
            )

    return items[:60]


def update_stochastic_stream(
    existing_stream: Optional[Dict[str, Any]],
    raw_value: float,
    timestamp: str,
) -> Dict[str, Any]:
    """Updates rolling 10-point sample std dev and EWMA without mutating raw empirical records."""
    history: List[Dict[str, Any]] = list((existing_stream or {}).get("history", []))
    history.append({"timestamp": timestamp, "value": round(raw_value, 4)})
    history = history[-MAX_HISTORY:]

    values = [pt["value"] for pt in history]
    prev_smoothed = (existing_stream or {}).get("smoothed", raw_value)
    smoothed = (
        raw_value
        if len(values) == 1
        else (EWMA_ALPHA * raw_value + (1.0 - EWMA_ALPHA) * float(prev_smoothed))
    )

    window = values[-10:]
    if len(window) >= 2:
        mean_w = sum(window) / len(window)
        variance = sum((x - mean_w) ** 2 for x in window) / (len(window) - 1)
        std_10 = math.sqrt(variance)
    else:
        std_10 = 0.0

    if raw_value >= 70:
        regime = "Acute Stress"
    elif raw_value >= 45:
        regime = "Elevated Friction"
    else:
        regime = "Contained"

    return {
        "raw": round(raw_value, 2),
        "smoothed": round(smoothed, 2),
        "volatility_std_10": round(std_10, 2),
        "regime": regime,
        "sample_count": len(values),
        "updated_at": timestamp,
        "history": history,
    }


def compute_cross_ministry_friction_score(
    total_instrument_signals: int,
    active_ministries_count: int,
    devolution_disbursement_ratio: Optional[float],
    unapproved_council_budgets: Optional[int],
    audit_qualified_councils_pct: Optional[float],
) -> float:
    """
    Conceptual / Analytical Bucket (0-100):
    Captures cross-ministry statutory/legislative activity alongside local-government
    fiscal and audit bottlenecks.
    """
    score = 25.0

    score += min(total_instrument_signals * 1.5, 20.0)
    score += min(active_ministries_count * 1.5, 15.0)

    if devolution_disbursement_ratio is not None:
        shortfall = max(0.0, 1.0 - max(0.0, min(1.0, devolution_disbursement_ratio)))
        score += shortfall * 15.0

    if unapproved_council_budgets is not None:
        score += min(unapproved_council_budgets * 1.25, 10.0)

    if audit_qualified_councils_pct is not None:
        score += (max(0.0, min(100.0, audit_qualified_councils_pct)) / 100.0) * 15.0

    return round(min(100.0, max(0.0, score)), 2)


def collect_all_ministries_policy_admin_telemetry(
    existing_cache: Optional[Dict[str, Any]] = None,
    treasury_devolution_anchor: Optional[Dict[str, Any]] = None,
    oag_audit_anchor: Optional[Dict[str, Any]] = None,
    ministry_anchors: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Builds Component 9 telemetry across all ministries and local government,
    preserving strict lineage tags and explicit missing-data states.
    """
    now = utc_now_iso()
    period_ym = now[:7]
    ministry_anchors = ministry_anchors or {}

    si_html = fetch_html(VERITAS_SI_URL)
    bills_html = fetch_html(VERITAS_BILLS_URL)

    si_items = parse_veritas_items(si_html, VERITAS_SI_URL, "si", now)
    bill_items = parse_veritas_items(bills_html, VERITAS_BILLS_URL, "bill", now)
    all_items = si_items + bill_items

    counts_by_ministry: Dict[str, List[Dict[str, str]]] = {
        name: [] for name, _ in MINISTRY_CATALOG
    }
    counts_by_ministry["Cross-Ministry / Unspecified"] = []

    for item in all_items:
        counts_by_ministry.setdefault(item["ministry"], []).append(item)

    records: List[TelemetryRecord] = []

    # 1. Per-Ministry Statutory & Legislative Signal Counts (Measured Directly when feed reachable)
    feed_reachable = (si_html is not None) or (bills_html is not None)
    for ministry_name, matched_items in counts_by_ministry.items():
        anchor = ministry_anchors.get(ministry_name, {})
        records.append(
            TelemetryRecord(
                record_id=make_id("ministry_signal", ministry_name, period_ym),
                module="component_9_public_policy_admin",
                ministry=ministry_name,
                indicator="Tracked Statutory Instruments & Bills (Ministry-Mapped)",
                locality=anchor.get("locality", "National / Sub-National"),
                period=period_ym,
                cadence="live_weekly",
                lineage="Measured Directly",
                status="live" if feed_reachable else "source_unavailable",
                value=float(len(matched_items)) if feed_reachable else None,
                unit="count",
                source_name="Veritas Zimbabwe Statutory Instruments & Bills Trackers",
                source_url=VERITAS_SI_URL,
                fetched_at=now,
                analytical_note=(
                    f"{len(matched_items)} matched statutory/bill items mapped to {ministry_name}."
                    if feed_reachable
                    else f"Source feed unavailable during fetch for {ministry_name}."
                ),
                metadata={
                    "recent_items": matched_items[:5],
                    "sector_note": anchor.get("note"),
                },
            )
        )

    # 2. Periodic Local Government & Intergovernmental Anchors
    dev_ratio = (treasury_devolution_anchor or {}).get("disbursement_ratio")
    records.append(
        TelemetryRecord(
            record_id=make_id("treasury_devolution_ratio", period_ym),
            module="component_9_public_policy_admin",
            ministry="Finance, Economic Development and Investment Promotion",
            indicator="Devolution Transfer Execution Ratio (Disbursed vs. Budgeted)",
            locality="Provinces & 92 Local Authorities",
            period=(treasury_devolution_anchor or {}).get("period", "2026 Budget / Quarterly"),
            cadence="quarterly",
            lineage="Measured Directly" if dev_ratio is not None else "Proxy / Estimate",
            status="cached" if dev_ratio is not None else "no_reported_quantity",
            value=float(dev_ratio) if dev_ratio is not None else None,
            unit="ratio_0_1",
            source_name=(treasury_devolution_anchor or {}).get(
                "source_name", "Ministry of Finance Quarterly Treasury Bulletin"
            ),
            source_url="https://www.zimtreasury.gov.zw",
            fetched_at=now,
            analytical_note=(
                "Tracks actual Treasury devolution releases against statutory/budgeted allocations."
                if dev_ratio is not None
                else "No reported disbursement quantity ingested; preserved as null rather than imputed."
            ),
        )
    )

    qualified_pct = (oag_audit_anchor or {}).get("qualified_or_adverse_pct")
    unapproved_budgets = (oag_audit_anchor or {}).get("unapproved_council_budgets")
    records.append(
        TelemetryRecord(
            record_id=make_id("oag_local_authorities_audit", period_ym),
            module="component_9_public_policy_admin",
            ministry="Local Government, Public Works and National Housing",
            indicator="Local Authorities Qualified/Adverse Audit Share",
            locality="Urban & Rural District Councils (92)",
            period=(oag_audit_anchor or {}).get("period", "Latest OAG Local Authorities Report"),
            cadence="annual",
            lineage="Measured Directly" if qualified_pct is not None else "Proxy / Estimate",
            status="cached" if qualified_pct is not None else "no_reported_quantity",
            value=float(qualified_pct) if qualified_pct is not None else None,
            unit="pct",
            source_name="Office of the Auditor-General Zimbabwe",
            source_url="https://www.auditorgeneral.gov.zw",
            fetched_at=now,
            analytical_note=(
                "Share of audited local authorities with qualified, adverse, or disclaimed opinions."
                if qualified_pct is not None
                else "No structured OAG table ingested yet; preserved as null rather than imputed."
            ),
        )
    )

    # 3. Derived Cross-Ministry & Local Government Friction Score (Conceptual / Analytical Bucket)
    active_ministries = sum(1 for items in counts_by_ministry.values() if len(items) > 0)
    friction_score = compute_cross_ministry_friction_score(
        total_instrument_signals=len(all_items),
        active_ministries_count=active_ministries,
        devolution_disbursement_ratio=dev_ratio,
        unapproved_council_budgets=unapproved_budgets,
        audit_qualified_councils_pct=qualified_pct,
    )
    records.append(
        TelemetryRecord(
            record_id=make_id("cross_ministry_admin_friction", period_ym),
            module="component_9_public_policy_admin",
            ministry="Cross-Ministry / Unspecified",
            indicator="Cross-Ministry Policy, Administration & Local Gov Friction",
            locality="National / Sub-National Governance Layer",
            period=period_ym,
            cadence="live_weekly",
            lineage="Conceptual / Analytical Bucket",
            status="live",
            value=friction_score,
            unit="score_0_100",
            source_name="KUVHURA Component 9 Multi-Ministry & Local Gov Model",
            source_url=VERITAS_SI_URL,
            fetched_at=now,
            analytical_note=(
                "Analytical bucket combining ministry-mapped statutory/bill signals, active ministry breadth, "
                "devolution transfer ratios, council budget delays, and OAG audit flags."
            ),
            metadata={"active_ministries_count": active_ministries},
        )
    )

    prev_stream = (
        (existing_cache or {})
        .get("stochastic_streams", {})
        .get("cross_ministry_admin_friction")
    )
    updated_stream = update_stochastic_stream(prev_stream, friction_score, now)

    return {
        "module_id": "component_9_public_policy_admin",
        "title": "Public Policy, Administration & Local Government (All Ministries)",
        "updated_at": now,
        "summary": {
            "total_tracked_instruments_and_bills": len(all_items),
            "ministries_with_active_signals": active_ministries,
            "total_cataloged_ministries": len(MINISTRY_CATALOG),
        },
        "records": [asdict(r) for r in records],
        "stochastic_stream": {
            "cross_ministry_admin_friction": updated_stream,
        },
    }


def push_to_sheets(payload_rows: list[list[Any]], updated_at: str) -> tuple[bool, str]:
    """Push Component 9 policy/admin rows to Google Sheets via Apps Script."""
    if not SHEETS_WEB_APP_URL or not SHEETS_SYNC_TOKEN:
        return False, "GOOGLE_SHEETS_WEB_APP_URL or SYNC_TOKEN not configured"

    try:
        resp = requests.post(
            SHEETS_WEB_APP_URL,
            json={
                "token": SHEETS_SYNC_TOKEN,
                "type": "policy_admin_ministries",
                "rows": payload_rows,
            },
            timeout=20,
        )
        resp.raise_for_status()
        return True, resp.text[:200]
    except Exception as exc:
        return False, str(exc)


def run_pipeline(
    treasury_devolution_anchor: Optional[Dict[str, Any]] = None,
    oag_audit_anchor: Optional[Dict[str, Any]] = None,
    ministry_anchors: Optional[Dict[str, Dict[str, Any]]] = None,
) -> dict:
    """
    Run the complete Component 9 pipeline:
    1. Collect all ministry telemetry
    2. Update local cache
    3. Push to Google Sheets (PolicyAdminMinistries sheet)
    4. Return unified telemetry payload
    """
    # Load existing cache
    existing_cache = {}
    if os.path.exists(CACHE_PATH):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                cache_data = json.load(f)
                existing_cache = cache_data.get("component_9_public_policy_admin", {})
        except Exception as e:
            print(f"[Component 9] Cache load error: {e}")
            existing_cache = {}

    # Collect telemetry
    payload = collect_all_ministries_policy_admin_telemetry(
        existing_cache=existing_cache,
        treasury_devolution_anchor=treasury_devolution_anchor,
        oag_audit_anchor=oag_audit_anchor,
        ministry_anchors=ministry_anchors,
    )

    # Update local cache FIRST (before sheets sync) so dashboard never waits on Google
    try:
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            full_cache = json.load(f)
    except Exception:
        full_cache = {}

    full_cache["component_9_public_policy_admin"] = payload
    full_cache["component_9_public_policy_admin_updated_at"] = payload["updated_at"]

    try:
        with open(CACHE_PATH, "w", encoding="utf-8") as f:
            json.dump(full_cache, f, indent=2)
    except Exception as e:
        print(f"[Component 9] Cache write error: {e}")

    # Prepare rows for sheets: Per-ministry records
    payload_rows = []
    for rec in payload["records"]:
        # Format: [ministry, indicator, period, value, unit, lineage, status, fetched_at, analytical_note, record_id]
        value_str = (
            str(rec["value"]) if rec["value"] is not None else ""
        )
        payload_rows.append([
            rec["ministry"],
            rec["indicator"],
            rec["period"],
            value_str,
            rec["unit"],
            rec["lineage"],
            rec["status"],
            rec["fetched_at"],
            rec["analytical_note"],
            rec["record_id"],
        ])

    # Push to sheets
    sync_ok, sync_detail = push_to_sheets(payload_rows, payload["updated_at"])

    return {
        "module_id": payload["module_id"],
        "title": payload["title"],
        "updated_at": payload["updated_at"],
        "summary": payload["summary"],
        "records_count": len(payload["records"]),
        "sheets_sync": {
            "success": sync_ok,
            "detail": sync_detail,
            "rows_pushed": len(payload_rows),
        },
        "stochastic_stream": payload["stochastic_stream"],
    }


if __name__ == "__main__":
    import sys

    result = run_pipeline()
    print(json.dumps(result, indent=2))
    sys.exit(0 if result.get("sheets_sync", {}).get("success") else 1)
