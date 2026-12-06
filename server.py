#!/usr/bin/env python3
import html as html_lib
from importlib import import_module
import json
import logging
import os
import re
import sqlite3
from http.client import HTTPException
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from io import BytesIO
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from threading import Lock
from datetime import datetime, timezone
try:
    FieldStorage = getattr(import_module("cgi"), "FieldStorage", None)
except ModuleNotFoundError:  # Python 3.13+ removed cgi
    FieldStorage = None
import mimetypes
from email.parser import BytesParser
from email.policy import default

HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", 8000))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "data.db")
INDEX_PATH = os.path.join(BASE_DIR, "index.html")
ENV_PATH = os.path.join(BASE_DIR, ".env")
GEMINI_MODELS = ("gemini-3.8-flash", "gemini-3.1-flash-lite")
SOCIAL_CACHE = {"expires_at": 0, "payload": None}
SOCIAL_CACHE_LOCK = Lock()
YOUTUBE_CACHE = {"expires_at": 0, "result": None}
YOUTUBE_CACHE_TTL_SECONDS = 1800
YOUTUBE_PUBLIC_FEEDS_TTL_SECONDS = 900
HASHTAG_PATTERN = re.compile(r"(?<![\w&])#(?:[A-Za-z][\w-]*|[0-9]+[A-Za-z][\w-]*)", re.UNICODE)
YOUTUBE_VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{6,20}$")
YOUTUBE_CHANNEL_ID_PATTERN = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
YOUTUBE_API_KEY_ENV_NAMES = (
    "YOUTUBE_API_KEY",
    "YOUTUBE_DATA_API_KEY",
    "YOUTUBE_KEY",
    "YT_API_KEY",
    "GOOGLE_YOUTUBE_API_KEY",
)
YOUTUBE_ZIMBABWE_PUBLIC_CHANNELS = (
    ("UCbRLXDWleeg-7sHuJ_b8wog", "Open Parly ZW"),
    ("UCnnFhHSWNNPjIUxPGqevy0w", "Parliament of Zimbabwe"),
    ("UCksaANJdN739zAMRapwxB1Q", "CITEZW"),
    ("UCrCiK3Ej1lDggxiYG1tmnCw", "263Chat"),
    ("UCGXpCeZNe7kzeHqMlg96Ebg", "BUSTOP TV"),
    ("UC8z43AxZwpXkEfNqJopiCew", "SlyMediaTv"),
)
X_PUBLIC_INDEX_RSS_URLS = (
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(politics+OR+parliament+OR+ZANU+OR+Mnangagwa+OR+Chiwenga+OR+Chamisa+OR+constitution+OR+CAB3+OR+2030+OR+succession+OR+politburo+OR+judiciary+OR+SADC+OR+election+OR+opposition)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(economy+OR+inflation+OR+ZiG+OR+ZWG+OR+RBZ+OR+monetary+policy+OR+dollarization+OR+exchange+rate+OR+parallel+market+OR+forex+OR+ZSE+OR+VFEX+OR+banking+OR+liquidity)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(Treasury+OR+budget+OR+Mthuli+OR+ZIMRA+OR+tax+OR+VAT+OR+IMTT+OR+debt+OR+arrears+OR+IMF+OR+World+Bank+OR+fiscal+OR+austerity+OR+tariff+OR+subsidy)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(corruption+OR+ZACC+OR+Auditor-General+OR+tender+OR+procurement+OR+PRAZ+OR+Mutapa+OR+ZINARA+OR+ZESA+OR+Tagwirei+OR+Chivayo+OR+mining+OR+lithium+OR+gold+OR+land+reform+OR+cartel)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(diaspora+OR+remittances+OR+wages+OR+salaries+OR+unemployment+OR+informal+sector+OR+vendors+OR+civil+servants+OR+pension+OR+cost+of+living+OR+fuel+OR+agriculture+OR+tobacco+OR+drought)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
    "https://news.google.com/rss/search?q=site:x.com+Zimbabwe+(protest+OR+strike+OR+stayaway+OR+resistance+OR+human+rights+OR+PVO+Bill+OR+ZCTU+OR+teachers+OR+nurses+OR+doctors+OR+water+crisis+OR+load+shedding+OR+demolitions+OR+healthcare+OR+Starlink+OR+censorship)+-cricket+-rugby+-football+-soccer+when:7d&hl=en-ZW&gl=ZW&ceid=ZW:en",
)
X_PUBLIC_INDEX_RSS_URL = X_PUBLIC_INDEX_RSS_URLS[0]
YOUTUBE_MODEL_QUERIES = (
    "Zimbabwe (politics OR parliament OR ZANU OR Mnangagwa OR Chiwenga OR Chamisa OR constitution OR CAB3 OR 2030 OR succession OR politburo OR judiciary OR military OR SADC OR election OR opposition OR war veterans) -cricket -rugby -football -soccer -highlights -prophecy -music -comedy",
    "Zimbabwe (economy OR inflation OR ZiG OR ZWG OR RBZ OR Treasury OR budget OR Mthuli OR ZIMRA OR tax OR debt OR arrears OR IMF OR World Bank OR forex OR exchange rate OR dollarization OR monetary policy OR ZSE OR VFEX) -cricket -rugby -football -soccer -highlights -prophecy -music -comedy",
    "Zimbabwe (corruption OR ZACC OR Auditor-General OR tender OR procurement OR PRAZ OR Mutapa OR ZINARA OR ZESA OR Tagwirei OR Chivayo OR state capture OR mining OR lithium OR gold OR diamonds OR land reform OR title deeds OR cartel) -cricket -rugby -football -soccer -highlights -prophecy -music -comedy -excavator -machinery",
    "Zimbabwe (diaspora OR remittances OR wages OR salaries OR civil servants OR unemployment OR informal economy OR vendors OR cost of living OR fuel OR agriculture OR tobacco OR maize OR drought OR food security) -cricket -rugby -football -soccer -highlights -prophecy -music -comedy",
    "Zimbabwe (protest OR strike OR stayaway OR resistance OR human rights OR PVO Bill OR civil society OR ZCTU OR teachers OR nurses OR doctors OR water crisis OR load shedding OR power cuts OR demolitions OR healthcare OR Starlink OR censorship) -cricket -rugby -football -soccer -highlights -prophecy -music -comedy",
)
YOUTUBE_MODEL_QUERY = YOUTUBE_MODEL_QUERIES[0]
X_CACHE = {"expires_at": 0, "result": None}
X_CACHE_TTL_SECONDS = 900

SOCIAL_NOISE_EXCLUDE_RE = re.compile(
    r"\b(cricket|rugby|football|soccer|chevrons|sables|warriors\s+fc|dynamos|highlanders|caps\s+united|"
    r"premier\s+soccer|castle\s+lager|world\s+cup|nations\s+cup|one\s+day\s+match|t20|odi|test\s+match|"
    r"wickets?|innings|overs|balls\s+left|runs\s+off|century\s+for|batting|bowling|match\s+highlights|"
    r"extended\s+highlights|live\s+fan\s+chat|audio\s+commentar|milton\s+shumba|sikandar\s+raza|"
    r"brian\s+bennett|blessing\s+muzarabani|sean\s+williams|zimdancehall|sungura|amapiano|"
    r"official\s+music\s+video|lyric\s+video|gospel\s+song|prophecy|prophet\s+says|sermon|"
    r"pastor\s+predicts|comedy\s+skit|standup\s+comedy|cooking\s+vlog|travel\s+vlog|backpacking|"
    r"kino\s+yves|how\s+to\s+buy\s+crypto|buy\s+crypto\s+in\s+zimbabwe|buy\s+usdt|recipe|safari\s+tour|"
    r"victoria\s+falls\s+hotel|wildlife\s+photography|road\s+traffic\s+accident|fatal\s+road\s+accident|"
    r"accident\s+update|accident\s+scene|fatal\s+crash|wellness\s+and\s+cancer\s+campaign|"
    r"prize-winning\s+story|earthmoving\s+equipment|construction\s+machinery|mining\s+equipment|"
    r"mining\s+machinery|excavators?\s+for\s+sale|bulldozer|heavy\s+machinery\s+supplier)\b",
    re.IGNORECASE,
)

MODEL_RELEVANCE_RE = re.compile(
    r"\b(zanu[\s-]?pf|zanupf|zanu|mnangagwa|chiwenga|mohadi|chamisa|ccc|mdc|mwonzora|tshabangu|"
    r"politburo|central\s+committee|presidium|factionalism|succession|lacoste|g40|ruling\s+party|"
    r"shadow\s+cabinet|parliament|parlzim|hansard|national\s+assembly|senate|speaker\s+of\s+parliament|"
    r"portfolio\s+committee|public\s+accounts\s+committee|order\s+paper|constitution|constitutional|"
    r"constitutionalism|cab3|2030|vision\s+2030|term\s+extension|term\s+limit|amendment|referendum|"
    r"cabinet|minister|ministry|executive|presidency|state\s+house|government|regime|hegemony|"
    r"authoritarian|autocracy|opposition|coalition|election|electoral|by-election|harmonised\s+elections?|"
    r"delimitation|voter\s+roll|voter\s+registration|ballot|rigging|electoral\s+reform|zec|sadc|"
    r"african\s+union|sanctions|zidera|ofac|magnitsky|brics|foreign\s+policy|diplomacy|sovereignty|"
    r"geopolitics|bilateral|judiciary|judicial|high\s+court|supreme\s+court|constitutional\s+court|"
    r"magistrate|chief\s+justice|malaba|prosecutor|lawfare|court\s+ruling|court\s+challenge|"
    r"impeachment|recall|recalls|no\s+confidence|walkout|arrest|arrested|detention|remand|bail|"
    r"abduction|political\s+prisoner|zrp|police|riot\s+police|military|zdf|army|cio|intelligence|"
    r"security\s+sector|securitization|militarization|coercion|coercive|war\s+veterans?|geza|mukonori|"
    r"repression|crackdown|impunity|tear\s+gas|censorship|propaganda|disinformation|misinformation|"
    r"internet\s+shutdown|throttling|surveillance|cyber\s+bill|pvo\s+bill|pvo\s+act|human\s+rights|"
    r"civil\s+liberties|democracy|democratic|democratization|rule\s+of\s+law|separation\s+of\s+powers|"
    r"checks\s+and\s+balances|state\s+capture|devolution|municipality|city\s+council|local\s+authorit|"
    r"local\s+government|mayor|town\s+clerk|councillor|governor|governance|public\s+administration|"
    r"policy|bill|statute|statutory\s+instrument|gazette|legislation|lawmaker|mps?|commission\s+of\s+inquiry|"
    r"economy|economic|economics|political\s+economy|macroeconomic|macroeconomy|zimeconomy|zimbudget|"
    r"zimpolitics|inflation|hyperinflation|deflation|cpi|zig|zwg|zimdollar|rtgs|bond\s+note|dollarization|"
    r"de-dollarization|dedollarization|multi[\s-]?currency|mono[\s-]?currency|rbz|reserve\s+bank|"
    r"central\s+bank|monetary\s+policy|mpc|interest\s+rate|bank\s+rate|liquidity|money\s+supply|"
    r"gold[\s-]backed|gold\s+reserves|mushayavanhu|mangudya|exchange\s+rate|interbank|willing[\s-]buyer|"
    r"auction\s+rate|parallel\s+market|black\s+market|forex|foreign\s+currency|foreign\s+exchange|currency|"
    r"devaluation|depreciation|convertibility|nostro|ecocash|mobile\s+money|banking|commercial\s+bank|"
    r"microfinance|financial\s+sector|capital\s+controls|capital\s+flight|zse|vfex|stock\s+exchange|"
    r"bond\s+market|treasury\s+bills?|t[\s-]bills?|treasury|zimtreasury|ministry\s+of\s+finance|budget|"
    r"national\s+budget|mid[\s-]term\s+budget|budget\s+deficit|budget\s+presentation|finance\s+bill|"
    r"finance\s+act|appropriation|mthuli|ncube|fiscal|fiscal\s+policy|fiscal\s+space|public\s+finance|"
    r"public\s+expenditure|expenditure|revenue|debt|public\s+debt|sovereign\s+debt|external\s+debt|"
    r"domestic\s+debt|debt\s+distress|debt\s+restructuring|arrears|structured\s+dialogue|paris\s+club|"
    r"imf|staff\s+monitored|article\s+iv|world\s+bank|afdb|afreximbank|zimstat|zimra|tax|taxation|vat|"
    r"imtt|paye|corporate\s+tax|wealth\s+tax|sugar\s+tax|royalt(?:y|ies)|customs|excise|tariff|tariffs|"
    r"tollgate|toll\s+fees?|levy|levies|subsidy|subsidies|austerity|ipsas|gdp|recession|stagnation|"
    r"economic\s+growth|balance\s+of\s+payments|current\s+account|trade\s+deficit|exports?|imports?|fdi|"
    r"foreign\s+direct\s+investment|investment|trade|zida|industrialization|deindustrialization|"
    r"manufacturing|capacity\s+utilization|czi|zncc|private\s+sector|smes|formalization|"
    r"business\s+environment|ok\s+zimbabwe|retail\s+sector|corruption|corrupt|graft|bribery|embezzlement|"
    r"misappropriation|kickback|patronage|clientelism|nepotism|cronyism|oligarch|tenderpreneur|"
    r"rent[\s-]seeking|rent\s+extraction|zacc|auditor[\s-]?general|oag|audit\s+report|audit\s+discrepancy|"
    r"unvouched|tender|praz|procurement|looting|plunder|cartel|monopoly|oligopoly|smuggl|illicit|"
    r"money\s+laundering|fiu|asset\s+recovery|forfeiture|gold\s+mafia|al\s+jazeera|geo\s+pomona|pomona|"
    r"drax|tagwirei|sakunda|wicknell|chivayo|sakupwanya|betterbrands|parastatal|parastatals|state[\s-]owned|"
    r"soe|mutapa|sovereign\s+wealth|zinara|zesa|zetdc|zpc|zupco|netone|telone|econet|starlink|potraz|zbc|"
    r"gmb|cottco|nssa|cmed|kariba|hwange|air\s+zimbabwe|nrz|zisco(?:steel)?|zcdc|mmcz|fidelity\s+gold|"
    r"fidelity\s+printers|petrotrade|noic|zera|mining|mine|miners|artisanal|makorokoza|lithium|gold|"
    r"diamond|diamonds|platinum|chrome|coal|nickel|manhize|dinson|mineral|minerals|beneficiation|"
    r"concessions?|special\s+grant|marange|chiadzwa|bikita|great\s+dyke|zimplats|mimosa|land\s+reform|"
    r"land\s+tenure|title\s+deeds?|offer\s+letter|99[\s-]year\s+lease|communal\s+land|resettlement|"
    r"land\s+grab|land\s+barons?|compensation|agriculture|agrarian|command\s+agriculture|pfumvudza|tobacco|"
    r"grain|maize|wheat|farmers?|diaspora|remittance|remittances|brain\s+drain|emigration|migration|zep|"
    r"mukuru|poverty|inequality|unemployment|youth\s+unemployment|informal\s+sector|informal\s+economy|"
    r"informalization|vendors?|vending|mbare|tuckshops?|civil\s+serv|public\s+sector|salary|salaries|wages|"
    r"living\s+wage|minimum\s+wage|pension|pensioners|fuel|diesel|petrol|transport\s+fare|kombi|"
    r"mushikashika|price\s+hike|basic\s+commodities|cost\s+of\s+living|protest|protests|demonstration|"
    r"strike|strikes|industrial\s+action|job\s+action|go[\s-]slow|stayaway|petition|shutdown|boycott|"
    r"resistance|uprising|dissent|activis|mobiliz|civic|civil\s+society|grassroots|social\s+movement|"
    r"trade\s+union|labou?r\s+union|labou?r|zctu|artuz|ptuz|zimta|teachers|nurses|doctors|zhda|zinasu|"
    r"students|whistleblower|accountability|transparency|chin'ono|hopewell|mahere|sikhala|bhoroma|"
    r"newshawks|zimlive|openparly|veritas|zlhr|misa|kubatana|crisis\s+coalition|citezw|zimrights|"
    r"heal\s+zimbabwe|zesn|load\s+shedding|power\s+cut|blackout|electricity|energy\s+tariff|energy\s+crisis|"
    r"water\s+crisis|water\s+rationing|borehole|sewer|sewage|refuse\s+collection|service\s+delivery|"
    r"potholes|road\s+rehab|rates|cholera|typhoid|hospital|healthcare|clinic|maternity|drug\s+shortage|"
    r"parirenyatwa|mpilo|school\s+fees|school|education|demolition|demolitions|eviction|evictions|housing|"
    r"drought|el\s+nino|famine|hunger|food\s+security|food\s+aid|infrastructure|freedom|liberation|"
    r"civic\s+space|media\s+freedom|press\s+freedom|journalist|journalists|chitungwiza|epworth|gweru|"
    r"mutare|masvingo|marondera|kwekwe|kadoma|chinhoyi|bindura|beitbridge|matabeleland|gukurahundi)\b",
    re.IGNORECASE,
)

EXCLUDED_HASHTAGS = {
    "#shorts", "#short", "#viral", "#fyp", "#foryou", "#trending", "#explore", "#reels", "#tiktok",
    "#youtube", "#subscribe", "#follow", "#like", "#share", "#love", "#video", "#live", "#watch",
    "#cricket", "#zimbabwecricket", "#rugby", "#football", "#soccer", "#sports", "#sport", "#athletics",
    "#dance", "#music", "#amapiano", "#zimdancehall", "#sungura", "#comedy", "#funny", "#entertainment",
    "#prophecy", "#gospel", "#sermon", "#travel", "#safari", "#tourism", "#wildlife", "#nature",
    "#photography", "#art", "#fashion", "#food", "#recipe", "#fitness", "#wellness", "#lifestyle",
    "#history", "#africanhistory", "#greatzimbabwe", "#chile", "#ireland", "#worldrugby", "#nationscup",
    "#majorshiftinzimbabweanfootball", "#brianbennett", "#miltonshumba", "#sikandarraza",
    "#earthmovingequipment", "#constructionmachinery", "#miningequipment", "#miningmachinery", "#getthepicture",
}

HASHTAG_NOISE_RE = re.compile(
    r"(cricket|rugby|football|soccer|sport|dance|music|amapiano|comedy|safari|travel|prophecy|recipe|"
    r"shorts|viral|fyp|reels|tiktok|chile|ireland|shumba|bennett|raza|earthmoving|machinery|equipment)",
    re.IGNORECASE,
)


def _is_model_relevant_social_item(text, extra_meta=""):
    combined = re.sub(r"\s+", " ", f"{text or ''} {extra_meta or ''}").strip()
    if not combined:
        return False
    if SOCIAL_NOISE_EXCLUDE_RE.search(combined):
        return False
    return bool(MODEL_RELEVANCE_RE.search(combined))


def _is_model_relevant_hashtag(tag):
    key = (tag or "").strip().lower()
    if len(key) < 3 or key in EXCLUDED_HASHTAGS:
        return False
    return not bool(HASHTAG_NOISE_RE.search(key))


def _is_placeholder_key(value):
    if not value:
        return True
    trimmed = value.strip()
    return (
        not trimmed
        or trimmed in ("MY_GEMINI_API_KEY", "your_gemini_api_key", "your_api_key_here")
        or "placeholder" in trimmed.lower()
        or trimmed.startswith("TODO")
    )


def get_gemini_api_key():
    if os.path.isfile(ENV_PATH):
        try:
            with open(ENV_PATH, "r", encoding="utf-8") as handle:
                for line in handle:
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    k, v = stripped.split("=", 1)
                    if k.strip() in ("GEMINI_API_KEY", "GEMINIKEY"):
                        val = v.strip().strip('"').strip("'")
                        if not _is_placeholder_key(val):
                            return val
        except OSError:
            pass
    for env_name in ("GEMINI_API_KEY", "GEMINIKEY"):
        val = os.environ.get(env_name, "").strip()
        if not _is_placeholder_key(val):
            return val
    return None


def get_youtube_api_key():
    for env_name in YOUTUBE_API_KEY_ENV_NAMES:
        val = os.environ.get(env_name, "").strip()
        if not _is_placeholder_key(val):
            return val
    if os.path.isfile(ENV_PATH):
        try:
            with open(ENV_PATH, "r", encoding="utf-8") as handle:
                for line in handle:
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    k, v = stripped.split("=", 1)
                    if k.strip() in YOUTUBE_API_KEY_ENV_NAMES:
                        val = v.strip().strip('"').strip("'")
                        if not _is_placeholder_key(val):
                            return val
        except OSError:
            pass
    return None


CARTO_TILE_STYLE_TEMPLATES = {
    "voyager": "https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
    "dark_all": "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    "light_all": "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
    "positron": "https://basemaps.cartocdn.com/rastertiles/positron/{z}/{x}/{y}.png",
}
MAP_TILE_ROUTE_RE = re.compile(r"^/api/maps/tiles/([a-z_]+)/(\d+)/(\d+)/(\d+)\.png$")
MAP_TILE_CACHE = {}
MAP_TILE_CACHE_LOCK = Lock()
MAP_TILE_CACHE_MAX = 400
MAP_TILE_CACHE_TTL_SECONDS = 3600


def get_carto_maps_api_key():
    for env_name in ("CARTO_MAPS_API_KEY", "MAPS_API_KEY"):
        val = os.environ.get(env_name, "").strip()
        if not _is_placeholder_key(val):
            return val
    if os.path.isfile(ENV_PATH):
        try:
            with open(ENV_PATH, "r", encoding="utf-8") as handle:
                for line in handle:
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    k, v = stripped.split("=", 1)
                    if k.strip() in ("CARTO_MAPS_API_KEY", "MAPS_API_KEY"):
                        val = v.strip().strip('"').strip("'")
                        if not _is_placeholder_key(val):
                            return val
        except OSError:
            pass
    return None


def resolve_carto_tile_upstream_url(style_raw, z_raw, x_raw, y_raw, api_key=None):
    style = str(style_raw or "").strip().lower()
    template = CARTO_TILE_STYLE_TEMPLATES.get(style)
    if not template:
        return None
    if not (str(z_raw).isdigit() and str(x_raw).isdigit() and str(y_raw).isdigit()):
        return None
    z, x, y = int(z_raw), int(x_raw), int(y_raw)
    if z < 0 or z > 19:
        return None
    max_index = 1 << z
    if x < 0 or x >= max_index or y < 0 or y >= max_index:
        return None
    base_url = template.format(z=z, x=x, y=y)
    clean_key = (api_key or "").strip()
    url = f"{base_url}?{urlencode({'key': clean_key})}" if clean_key else base_url
    return {"style": style, "z": z, "x": x, "y": y, "base_url": base_url, "url": url}


def fetch_proxied_carto_tile(style_raw, z_raw, x_raw, y_raw):
    api_key = get_carto_maps_api_key()
    resolved = resolve_carto_tile_upstream_url(style_raw, z_raw, x_raw, y_raw, api_key)
    if not resolved:
        return 400, None, None
    cache_key = f"{resolved['style']}/{resolved['z']}/{resolved['x']}/{resolved['y']}"
    now_ts = datetime.now(timezone.utc).timestamp()
    with MAP_TILE_CACHE_LOCK:
        cached = MAP_TILE_CACHE.get(cache_key)
        if cached and cached["expires_at"] > now_ts:
            return 200, cached["data"], cached["content_type"]

    candidates = [resolved["url"], resolved["base_url"]] if api_key else [resolved["base_url"]]
    for upstream_url in candidates:
        req = Request(
            upstream_url,
            headers={
                "User-Agent": "KUVHURA-Observatory/1.0",
                "Accept": "image/png,image/*;q=0.8",
            },
        )
        try:
            with urlopen(req, timeout=8) as resp:
                content_type = (resp.headers.get("Content-Type") or "image/png").split(";")[0].strip()
                if not content_type.lower().startswith("image/"):
                    continue
                data = resp.read()
                if not data:
                    continue
                with MAP_TILE_CACHE_LOCK:
                    if len(MAP_TILE_CACHE) >= MAP_TILE_CACHE_MAX:
                        MAP_TILE_CACHE.pop(next(iter(MAP_TILE_CACHE)))
                    MAP_TILE_CACHE[cache_key] = {
                        "data": data,
                        "content_type": content_type,
                        "expires_at": now_ts + MAP_TILE_CACHE_TTL_SECONDS,
                    }
                return 200, data, content_type
        except (HTTPError, URLError, HTTPException, OSError, TimeoutError):
            continue
    return 502, None, None


def check_gemini_status():
    api_key = get_gemini_api_key()
    if not api_key:
        return 200, {"configured": False, "available": False}
    req = Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODELS[0]}",
        headers={"x-goog-api-key": api_key},
    )
    try:
        with urlopen(req, timeout=8) as response:
            if response.status == 200:
                return 200, {"configured": True, "available": True}
            return 502, {
                "configured": True,
                "available": False,
                "error": f"Gemini rejected the model availability check (HTTP {response.status}).",
            }
    except HTTPError as err:
        return 502, {
            "configured": True,
            "available": False,
            "error": f"Gemini rejected the model availability check (HTTP {err.code}).",
        }
    except (URLError, OSError, TimeoutError):
        return 502, {
            "configured": True,
            "available": False,
            "error": "Gemini could not be reached from the backend.",
        }


def query_gemini_model(prompt):
    api_key = get_gemini_api_key()
    if not api_key:
        return 503, {"error": "Gemini is not configured on this app host."}
    body = json.dumps({"contents": [{"role": "user", "parts": [{"text": prompt}]}]}).encode("utf-8")
    last_error = "Gemini could not complete the request."
    for model in GEMINI_MODELS:
        req = Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            data=body,
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(req, timeout=20) as response:
                result = json.loads(response.read().decode("utf-8"))
                parts = result.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                answer = "".join(part.get("text", "") for part in parts)
                if answer:
                    return 200, {"answer": answer, "model": model}
                last_error = "Gemini returned no response."
        except HTTPError as err:
            try:
                err_body = json.loads(err.read().decode("utf-8"))
                last_error = err_body.get("error", {}).get("message") or f"Gemini HTTP {err.code}"
            except Exception:
                last_error = f"Gemini HTTP {err.code}"
            if err.code in (429, 503) or err.code >= 500:
                continue
            return 502, {"error": last_error}
        except (URLError, OSError, TimeoutError, ValueError) as err:
            last_error = str(err)
    return 502, {"error": last_error}
SOCIAL_FEEDS = (
    (
        "Bluesky (Core)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Politics)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe politics', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Parliament)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe parliament', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Economy)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe economy', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Inflation)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe inflation', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Corruption)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe corruption', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Mining)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe mining', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Bluesky (Civic)",
        f"https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?{urlencode({'q': 'Zimbabwe protest', 'sort': 'latest', 'limit': '100'})}",
    ),
    (
        "Mastodon (mastodon.social)",
        "https://mastodon.social/api/v1/timelines/tag/Zimbabwe?limit=40",
    ),
    (
        "Mastodon (mastodon.online)",
        "https://mastodon.online/api/v1/timelines/tag/Zimbabwe?limit=40",
    ),
    (
        "Mastodon (mas.to)",
        "https://mas.to/api/v1/timelines/tag/Zimbabwe?limit=40",
    ),
)
LOGGER = logging.getLogger(__name__)


class _HTMLTextParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def _plain_text(html):
    parser = _HTMLTextParser()
    parser.feed(html or "")
    return re.sub(r"\s+", " ", html_lib.unescape(" ".join(parser.parts))).strip()


def _sanitize_youtube_video_id(raw_id):
    value = str(raw_id or "").strip()
    return value if YOUTUBE_VIDEO_ID_PATTERN.match(value) else ""


def _parse_non_negative_int(value):
    try:
        num = int(value)
        return num if num >= 0 else 0
    except (TypeError, ValueError):
        return 0


def _redact_api_key(message):
    return re.sub(r"key=[^&\s]+", "key=[REDACTED]", str(message or ""), flags=re.IGNORECASE)


def _fetch_youtube_source(api_key, now_ts):
    if YOUTUBE_CACHE["result"] is not None and YOUTUBE_CACHE["expires_at"] > now_ts:
        return YOUTUBE_CACHE["result"]

    search_items_by_id = {}
    succeeded_search_queries = 0
    last_error = None

    for query in YOUTUBE_MODEL_QUERIES:
        search_qs = urlencode({
            "part": "snippet",
            "type": "video",
            "order": "date",
            "maxResults": "50",
            "q": query,
            "key": api_key,
        })
        search_url = f"https://www.googleapis.com/youtube/v3/search?{search_qs}"
        request = Request(
            search_url,
            headers={"Accept": "application/json", "User-Agent": "KUVHURA-Observatory/1.0"},
        )
        try:
            with urlopen(request, timeout=10) as response:
                payload = json.loads(response.read().decode("utf-8"))
            succeeded_search_queries += 1
            for item in payload.get("items") or []:
                vid = _sanitize_youtube_video_id((item.get("id") or {}).get("videoId"))
                if vid and vid not in search_items_by_id:
                    search_items_by_id[vid] = item
        except HTTPError as err:
            reason = ""
            try:
                err_body = json.loads(err.read().decode("utf-8"))
                reason = str(
                    (err_body.get("error", {}).get("errors") or [{}])[0].get("reason")
                    or err_body.get("error", {}).get("status")
                    or ""
                ).strip()
            except Exception:
                reason = ""
            detail = f"{reason} (HTTP {err.code})" if reason else f"HTTP {err.code}"
            last_error = f"YouTube Data API v3 error: {detail}"
        except Exception as exc:
            last_error = _redact_api_key(exc)

    if succeeded_search_queries == 0:
        raise RuntimeError(last_error or "YouTube Data API v3 search failed") from None

    search_items = list(search_items_by_id.values())
    video_ids = list(search_items_by_id.keys())

    details_by_id = {}
    detail_batches_completed = 0
    for start_idx in range(0, len(video_ids), 50):
        chunk = video_ids[start_idx:start_idx + 50]
        if not chunk:
            continue
        try:
            details_qs = urlencode({
                "part": "snippet,statistics",
                "id": ",".join(chunk),
                "key": api_key,
            })
            details_req = Request(
                f"https://www.googleapis.com/youtube/v3/videos?{details_qs}",
                headers={"Accept": "application/json", "User-Agent": "KUVHURA-Observatory/1.0"},
            )
            with urlopen(details_req, timeout=10) as d_resp:
                details_payload = json.loads(d_resp.read().decode("utf-8"))
                detail_batches_completed += 1
                for d_item in details_payload.get("items") or []:
                    vid = _sanitize_youtube_video_id(d_item.get("id"))
                    if vid:
                        details_by_id[vid] = d_item
        except Exception:
            pass

    posts = []
    videos = []
    channels = set()
    total_views = 0
    total_likes = 0
    total_comments = 0
    for item in search_items:
        vid = _sanitize_youtube_video_id((item.get("id") or {}).get("videoId"))
        detail = details_by_id.get(vid) if vid else None
        snippet = (detail or {}).get("snippet") or item.get("snippet") or {}
        stats = (detail or {}).get("statistics") or {}
        title = re.sub(r"\s+", " ", html_lib.unescape(snippet.get("title") or "")).strip()
        description = re.sub(r"\s+", " ", html_lib.unescape(snippet.get("description") or "")).strip()
        channel = re.sub(r"\s+", " ", html_lib.unescape(snippet.get("channelTitle") or "")).strip()
        published_at = snippet.get("publishedAt") or (item.get("snippet") or {}).get("publishedAt")
        url = f"https://www.youtube.com/watch?v={vid}" if vid else ""
        tags = snippet.get("tags") or []
        extra_meta = f"{channel} {' '.join(str(t) for t in tags if t)}".strip()
        combined = f"{title} {description}".strip()
        if not _is_model_relevant_social_item(combined, extra_meta):
            continue
        views = _parse_non_negative_int(stats.get("viewCount"))
        likes = _parse_non_negative_int(stats.get("likeCount"))
        comments = _parse_non_negative_int(stats.get("commentCount"))
        total_views += views
        total_likes += likes
        total_comments += comments
        if channel:
            channels.add(channel)
        posts.append({
            "text": combined,
            "created_at": published_at,
            "url": url,
        })
        if vid and title:
            clean_tags = [t for t in dict.fromkeys(HASHTAG_PATTERN.findall(combined)) if _is_model_relevant_hashtag(t)][:6]
            videos.append({
                "videoId": vid,
                "title": title,
                "channelTitle": channel or "YouTube Channel",
                "publishedAt": published_at,
                "url": url,
                "viewCount": views,
                "likeCount": likes,
                "commentCount": comments,
                "hashtags": clean_tags,
            })

    videos.sort(
        key=lambda v: (
            v["viewCount"] + v["likeCount"] * 5 + v["commentCount"] * 10,
            v["publishedAt"] or "",
        ),
        reverse=True,
    )
    meta = {
        "configured": True,
        "status": "connected",
        "transport": "youtube_api_v3",
        "quotaUnitsPerRefresh": succeeded_search_queries * 100 + detail_batches_completed,
        "cacheWindowMinutes": YOUTUBE_CACHE_TTL_SECONDS // 60,
        "videosSampled": len(videos),
        "enrichedWithStats": bool(details_by_id),
        "uniqueChannels": len(channels),
        "totalViews": total_views,
        "totalLikes": total_likes,
        "totalComments": total_comments,
        "topVideos": videos[:50],
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "refreshIntervalSeconds": YOUTUBE_CACHE_TTL_SECONDS,
        "message": None,
    }
    result = ("YouTube", posts, meta)
    YOUTUBE_CACHE["result"] = result
    YOUTUBE_CACHE["expires_at"] = now_ts + YOUTUBE_CACHE_TTL_SECONDS
    return result


def _parse_youtube_atom_feed(xml_text, fallback_channel="YouTube Channel"):
    feed_author_match = re.search(r"<author>\s*<name[^>]*>([\s\S]*?)</name>", xml_text or "", flags=re.IGNORECASE)
    feed_author = re.sub(
        r"\s+", " ", html_lib.unescape(feed_author_match.group(1) if feed_author_match else fallback_channel)
    ).strip() or fallback_channel
    items = []
    for entry_match in re.finditer(r"<entry\b[^>]*>([\s\S]*?)</entry>", xml_text or "", flags=re.IGNORECASE):
        entry = entry_match.group(1)
        vid_match = re.search(r"<yt:videoId[^>]*>([\s\S]*?)</yt:videoId>", entry, flags=re.IGNORECASE)
        vid = _sanitize_youtube_video_id(vid_match.group(1) if vid_match else "")
        if not vid:
            continue
        title_match = re.search(r"<title[^>]*>([\s\S]*?)</title>", entry, flags=re.IGNORECASE)
        title = re.sub(r"\s+", " ", html_lib.unescape(title_match.group(1) if title_match else "")).strip()
        if not title:
            continue
        desc_match = re.search(r"<media:description[^>]*>([\s\S]*?)</media:description>", entry, flags=re.IGNORECASE)
        description = re.sub(r"\s+", " ", html_lib.unescape(desc_match.group(1) if desc_match else "")).strip()
        author_match = re.search(r"<author>\s*<name[^>]*>([\s\S]*?)</name>", entry, flags=re.IGNORECASE)
        channel = re.sub(
            r"\s+", " ", html_lib.unescape(author_match.group(1) if author_match else feed_author)
        ).strip() or feed_author
        pub_match = re.search(r"<(?:published|updated)[^>]*>([\s\S]*?)</(?:published|updated)>", entry, flags=re.IGNORECASE)
        published_at = pub_match.group(1).strip() if pub_match else ""
        views_match = re.search(r'<media:statistics[^>]*\bviews="(\d+)"', entry, flags=re.IGNORECASE)
        likes_match = re.search(r'<media:starRating[^>]*\bcount="(\d+)"', entry, flags=re.IGNORECASE)
        views = _parse_non_negative_int(views_match.group(1) if views_match else 0)
        likes = _parse_non_negative_int(likes_match.group(1) if likes_match else 0)
        url = f"https://www.youtube.com/watch?v={vid}"
        combined = f"{title} {description}".strip()
        items.append({
            "videoId": vid,
            "title": title,
            "description": description,
            "channelTitle": channel,
            "publishedAt": published_at,
            "url": url,
            "viewCount": views,
            "likeCount": likes,
            "commentCount": 0,
            "hashtags": list(dict.fromkeys(HASHTAG_PATTERN.findall(combined)))[:6],
        })
    return items


def _fetch_youtube_public_atom_feeds(now_ts, configured=False):
    if YOUTUBE_CACHE["result"] is not None and YOUTUBE_CACHE["expires_at"] > now_ts:
        return YOUTUBE_CACHE["result"]

    posts = []
    videos = []
    seen_ids = set()
    channels = set()
    total_views = 0
    total_likes = 0

    for channel_id, label in YOUTUBE_ZIMBABWE_PUBLIC_CHANNELS:
        if not YOUTUBE_CHANNEL_ID_PATTERN.match(channel_id):
            continue
        feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
        req = Request(
            feed_url,
            headers={
                "Accept": "application/atom+xml, application/xml, text/xml",
                "User-Agent": "KUVHURA-Observatory/1.0",
            },
        )
        try:
            with urlopen(req, timeout=8) as resp:
                xml_text = resp.read().decode("utf-8", errors="replace")
        except Exception:
            continue
        for item in _parse_youtube_atom_feed(xml_text, label)[:15]:
            if item["videoId"] in seen_ids:
                continue
            seen_ids.add(item["videoId"])
            combined = f"{item['title']} {item['description']}".strip()
            if not _is_model_relevant_social_item(combined, item["channelTitle"]):
                continue
            total_views += item["viewCount"]
            total_likes += item["likeCount"]
            channels.add(item["channelTitle"])
            clean_tags = [t for t in item["hashtags"] if _is_model_relevant_hashtag(t)]
            posts.append({
                "text": combined,
                "created_at": item["publishedAt"],
                "url": item["url"],
            })
            videos.append({
                "videoId": item["videoId"],
                "title": item["title"],
                "channelTitle": item["channelTitle"],
                "publishedAt": item["publishedAt"],
                "url": item["url"],
                "viewCount": item["viewCount"],
                "likeCount": item["likeCount"],
                "commentCount": 0,
                "hashtags": clean_tags,
            })

    if not videos:
        raise RuntimeError("YouTube public channel feeds are temporarily unavailable.")

    videos.sort(key=lambda v: (v["publishedAt"] or "", v["viewCount"]), reverse=True)
    top_videos = sorted(
        videos[:60],
        key=lambda v: (str(v["publishedAt"] or "")[:10], v["viewCount"] + v["likeCount"] * 5),
        reverse=True,
    )[:50]
    meta = {
        "configured": configured,
        "status": "connected",
        "transport": "youtube_public_feeds",
        "quotaUnitsPerRefresh": 0,
        "cacheWindowMinutes": YOUTUBE_PUBLIC_FEEDS_TTL_SECONDS // 60,
        "videosSampled": len(videos),
        "enrichedWithStats": False,
        "uniqueChannels": len(channels),
        "totalViews": total_views,
        "totalLikes": total_likes,
        "totalComments": 0,
        "topVideos": top_videos,
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "refreshIntervalSeconds": YOUTUBE_PUBLIC_FEEDS_TTL_SECONDS,
        "message": None,
    }
    result = ("YouTube", posts, meta)
    YOUTUBE_CACHE["result"] = result
    YOUTUBE_CACHE["expires_at"] = now_ts + YOUTUBE_PUBLIC_FEEDS_TTL_SECONDS
    return result


def _sanitize_safe_x_url(raw_url):
    try:
        parsed = urlparse(str(raw_url or "").strip())
        host = (parsed.hostname or "").lower()
        if parsed.scheme == "https" and host in ("x.com", "www.x.com", "twitter.com", "news.google.com"):
            return parsed.geturl()
    except Exception:
        pass
    return ""


def _parse_x_public_rss_feed(xml_text):
    import email.utils as email_utils

    items = []
    for match in re.finditer(r"<item\b[^>]*>([\s\S]*?)</item>", xml_text or "", flags=re.IGNORECASE):
        entry = match.group(1)
        title_match = re.search(r"<title[^>]*>([\s\S]*?)</title>", entry, flags=re.IGNORECASE)
        raw_title = html_lib.unescape(title_match.group(1) if title_match else "")
        raw_title = re.sub(r"<[^>]+>", " ", raw_title)
        raw_title = re.sub(r"\s+-\s+X\s*$", "", raw_title, flags=re.IGNORECASE)
        text = re.sub(r"\s+", " ", raw_title).strip()
        if not text:
            continue
        pub_match = re.search(r"<pubDate[^>]*>([\s\S]*?)</pubDate>", entry, flags=re.IGNORECASE)
        created_at = ""
        if pub_match:
            try:
                parsed_dt = email_utils.parsedate_to_datetime(pub_match.group(1).strip())
                if parsed_dt.tzinfo is None:
                    parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
                created_at = parsed_dt.astimezone(timezone.utc).isoformat(timespec="seconds")
            except Exception:
                created_at = ""
        link_match = re.search(r"<link[^>]*>([\s\S]*?)</link>", entry, flags=re.IGNORECASE)
        url = _sanitize_safe_x_url(html_lib.unescape(link_match.group(1) if link_match else ""))
        items.append({
            "text": text,
            "created_at": created_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "url": url,
            "hashtags": list(dict.fromkeys(HASHTAG_PATTERN.findall(text)))[:6],
        })
    return items


def _fetch_x_public_index_feed(now_ts):
    if X_CACHE["result"] is not None and X_CACHE["expires_at"] > now_ts:
        return X_CACHE["result"]
    seen_keys = set()
    parsed = []
    for rss_url in X_PUBLIC_INDEX_RSS_URLS:
        req = Request(
            rss_url,
            headers={
                "Accept": "application/rss+xml, application/xml, text/xml",
                "User-Agent": "KUVHURA-Observatory/1.0",
            },
        )
        try:
            with urlopen(req, timeout=8) as resp:
                xml_text = resp.read().decode("utf-8", errors="replace")
        except Exception:
            continue
        for item in _parse_x_public_rss_feed(xml_text):
            if not _is_model_relevant_social_item(item.get("text", "")):
                continue
            dedupe_key = item.get("url") or item.get("text", "").lower()
            if dedupe_key in seen_keys:
                continue
            seen_keys.add(dedupe_key)
            parsed.append({
                **item,
                "hashtags": [t for t in item.get("hashtags", []) if _is_model_relevant_hashtag(t)],
            })
    if not parsed:
        raise RuntimeError("X public index feed returned no model-relevant posts.")
    parsed.sort(key=lambda item: item["created_at"] or "", reverse=True)
    meta = {
        "configured": bool((os.environ.get("X_BEARER_TOKEN") or "").strip()),
        "status": "connected",
        "transport": "x_public_index",
        "postsSampled": len(parsed),
        "topPosts": [
            {
                "text": item["text"][:220],
                "createdAt": item["created_at"],
                "url": item["url"],
                "hashtags": item["hashtags"],
            }
            for item in parsed[:50]
        ],
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "refreshIntervalSeconds": X_CACHE_TTL_SECONDS,
        "message": None,
    }
    result = ("X", parsed, meta)
    X_CACHE["result"] = result
    X_CACHE["expires_at"] = now_ts + X_CACHE_TTL_SECONDS
    return result


def _fetch_social_source(feed):
    source, url = feed
    request = Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "KUVHURA-Observatory/1.0"},
    )
    with urlopen(request, timeout=8) as response:
        payload = json.loads(response.read().decode("utf-8"))

    posts = []
    if source.startswith("Bluesky"):
        for item in payload.get("posts", []):
            record = item.get("record", {})
            text = record.get("text", "")
            if not _is_model_relevant_social_item(text):
                continue
            posts.append({
                "text": text,
                "created_at": record.get("createdAt"),
                "url": item.get("uri"),
            })
    else:
        if not isinstance(payload, list):
            raise ValueError("Mastodon returned an invalid status list")
        for item in payload:
            text = _plain_text(item.get("content", ""))
            if not _is_model_relevant_social_item(text):
                continue
            posts.append({
                "text": text,
                "created_at": item.get("created_at"),
                "url": item.get("url"),
            })
    return source, posts


def connect_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = connect_db()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY,
            period TEXT,
            locality TEXT,
            entity TEXT,
            category TEXT,
            typology TEXT,
            narrative TEXT,
            evidence TEXT,
            amount REAL,
            praxisLink TEXT,
            status TEXT,
            created_at TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS attachments (
            id TEXT PRIMARY KEY,
            filename TEXT,
            summary TEXT,
            report_id TEXT,
            created_at TEXT,
            content BLOB
        )
        """
    )
    conn.commit()
    conn.close()


def parse_report_from_payload(payload):
    return {
        "id": payload.get("id") or f"BE-{int(datetime.now(timezone.utc).timestamp()*1000)}",
        "period": payload.get("period") or "Live Backend",
        "locality": payload.get("locality") or "Unspecified locality",
        "entity": payload.get("entity") or "Backend flagged report",
        "category": payload.get("category") or "Municipal",
        "typology": payload.get("typology") or "Backend flagged corruption",
        "narrative": payload.get("narrative") or "Reported via backend ingestion pipeline",
        "evidence": payload.get("evidence") or "Live backend submission",
        "amount": float(payload.get("amount") or 0),
        "praxisLink": payload.get("praxisLink") or "Power Asymmetry (P)",
        "status": payload.get("status") or "Live Backend",
    }


def store_report(report):
    conn = connect_db()
    conn.execute(
        """
        INSERT OR REPLACE INTO reports (id, period, locality, entity, category, typology, narrative, evidence, amount, praxisLink, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            report["id"],
            report["period"],
            report["locality"],
            report["entity"],
            report["category"],
            report["typology"],
            report["narrative"],
            report["evidence"],
            float(report["amount"]),
            report["praxisLink"],
            report["status"],
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
        ),
    )
    conn.commit()
    conn.close()


def fetch_reports():
    conn = connect_db()
    rows = conn.execute(
        "SELECT * FROM reports ORDER BY created_at DESC, id DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def calculate_risk_weight(category, amount):
    category_weights = {
        "Syndicate": 2000,
        "Police": 1500,
        "Judicial": 1400,
        "Traditional": 1100,
        "Municipal": 700,
        "Line Ministry": 900,
        "Other": 500,
    }
    return (float(amount) or 0) + category_weights.get(category, 500)


def fetch_risk_hotspots():
    reports = fetch_reports()
    risk = {}
    for item in reports:
        locality = (item.get("locality") or "Unspecified locality").strip()
        risk[locality] = risk.get(locality, 0) + calculate_risk_weight(item.get("category"), item.get("amount"))
    rankings = [
        {"locality": key, "score": int(value)}
        for key, value in sorted(risk.items(), key=lambda kv: kv[1], reverse=True)[:5]
    ]
    return rankings


def fetch_social_hashtag_trends():
    now = datetime.now(timezone.utc)
    with SOCIAL_CACHE_LOCK:
        if SOCIAL_CACHE["payload"] and SOCIAL_CACHE["expires_at"] > now.timestamp():
            return SOCIAL_CACHE["payload"]

    web_app_url = (os.environ.get("GOOGLE_SHEETS_WEB_APP_URL") or "").strip()
    if web_app_url:
        try:
            result = fetch_sheet_social_hashtag_trends(web_app_url)
        except (HTTPException, OSError, URLError, ValueError) as exc:
            LOGGER.warning("Google Sheets social telemetry failed: %s", exc)
            result = {
                "available": False,
                "source": "Google Sheets RSS bridge",
                "sources": ["Google Sheets RSS bridge"],
                "sampleType": "rss-sheet",
                "updatedAt": now.isoformat(timespec="seconds"),
                "scannedPosts": 0,
                "hashtags": [],
                "message": f"Google Sheets telemetry is unavailable: {exc}",
            }
        with SOCIAL_CACHE_LOCK:
            SOCIAL_CACHE["payload"] = result
            SOCIAL_CACHE["expires_at"] = now.timestamp() + (120 if result["available"] else 30)
        return result

    fetched_posts = []
    failed_sources = []
    youtube_api_key = get_youtube_api_key()
    youtube_meta = {
        "configured": bool(youtube_api_key),
        "status": "unavailable",
        "transport": "unavailable",
        "quotaUnitsPerRefresh": 0,
        "cacheWindowMinutes": YOUTUBE_CACHE_TTL_SECONDS // 60,
        "videosSampled": 0,
        "enrichedWithStats": False,
        "uniqueChannels": 0,
        "totalViews": 0,
        "totalLikes": 0,
        "totalComments": 0,
        "topVideos": [],
        "updatedAt": now.isoformat(timespec="seconds"),
        "refreshIntervalSeconds": YOUTUBE_CACHE_TTL_SECONDS,
        "message": "YouTube stream is temporarily unavailable.",
    }
    x_meta = {
        "configured": bool((os.environ.get("X_BEARER_TOKEN") or "").strip()),
        "status": "unavailable",
        "transport": "unavailable",
        "postsSampled": 0,
        "topPosts": [],
        "updatedAt": now.isoformat(timespec="seconds"),
        "refreshIntervalSeconds": X_CACHE_TTL_SECONDS,
        "message": "X stream is temporarily unavailable.",
    }
    max_workers = len(SOCIAL_FEEDS) + 2
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = [executor.submit(_fetch_social_source, feed) for feed in SOCIAL_FEEDS]
        x_future = executor.submit(_fetch_x_public_index_feed, now.timestamp())
        yt_future = (
            executor.submit(_fetch_youtube_source, youtube_api_key, now.timestamp())
            if youtube_api_key
            else executor.submit(_fetch_youtube_public_atom_feeds, now.timestamp(), False)
        )
        for feed, future in zip(SOCIAL_FEEDS, futures):
            source = feed[0]
            try:
                fetched_posts.append(future.result())
            except Exception as exc:
                LOGGER.warning("Social feed %s failed: %s", source, exc)
                failed_sources.append(source)
        try:
            x_source, x_posts, x_meta = x_future.result()
            fetched_posts.append((x_source, x_posts))
        except Exception as exc:
            LOGGER.warning("Social feed X failed: %s", exc)
            failed_sources.append("X")
            x_meta = {**x_meta, "message": str(exc)}
        try:
            yt_source, yt_posts, youtube_meta = yt_future.result()
            fetched_posts.append((yt_source, yt_posts))
        except Exception as exc:
            safe_err = _redact_api_key(exc)
            if youtube_api_key:
                try:
                    yt_source, yt_posts, youtube_meta = _fetch_youtube_public_atom_feeds(now.timestamp(), True)
                    fetched_posts.append((yt_source, yt_posts))
                except Exception:
                    LOGGER.warning("Social feed YouTube failed: %s", safe_err)
                    failed_sources.append("YouTube")
                    youtube_meta = {
                        **youtube_meta,
                        "configured": True,
                        "status": "unavailable",
                        "message": safe_err,
                    }
            else:
                LOGGER.warning("Social feed YouTube failed: %s", safe_err)
                failed_sources.append("YouTube")
                youtube_meta = {
                    **youtube_meta,
                    "configured": False,
                    "status": "unavailable",
                    "message": safe_err,
                }

    parsed_posts = []
    seen_posts = set()
    for source, posts in fetched_posts:
        for item in posts:
            identity = item["url"] or (source, item["text"], item["created_at"])
            if identity in seen_posts:
                continue
            seen_posts.add(identity)
            created_at = item["created_at"]
            try:
                created = datetime.fromisoformat(created_at.replace("Z", "+00:00")) if created_at else None
                if created and created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
            except (TypeError, ValueError):
                created = None
            parsed_posts.append({
                "text": item["text"],
                "created": created,
                "source": source,
            })

    parsed_posts.sort(
        key=lambda post: post["created"] or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    split_at = (len(parsed_posts) + 1) // 2
    latest_sample = parsed_posts[:split_at]
    earlier_sample = parsed_posts[split_at:]
    tag_counts = {}
    for sample_name, sample in (("latest", latest_sample), ("earlier", earlier_sample)):
        for post in sample:
            if not _is_model_relevant_social_item(post["text"]):
                continue
            for tag in HASHTAG_PATTERN.findall(post["text"]):
                if not _is_model_relevant_hashtag(tag):
                    continue
                key = tag.casefold()
                if key not in tag_counts:
                    tag_counts[key] = {"tag": tag, "latestMentions": 0, "earlierMentions": 0}
                field = "latestMentions" if sample_name == "latest" else "earlierMentions"
                tag_counts[key][field] += 1

    trends = []
    for item in tag_counts.values():
        latest_count = item["latestMentions"]
        earlier_count = item["earlierMentions"]
        if earlier_count == 0:
            trajectory = "new" if latest_count else "no baseline"
            change_pct = None
        else:
            latest_rate = latest_count / max(1, len(latest_sample))
            earlier_rate = earlier_count / max(1, len(earlier_sample))
            change_pct = round(((latest_rate - earlier_rate) / earlier_rate) * 100)
            trajectory = "rising" if change_pct >= 20 else "falling" if change_pct <= -20 else "steady"
        trends.append({
            "tag": item["tag"],
            "mentions": latest_count + earlier_count,
            "latestMentions": latest_count,
            "earlierMentions": earlier_count,
            "changePct": change_pct,
            "trajectory": trajectory,
        })
    trends.sort(key=lambda item: (item["latestMentions"], item["mentions"]), reverse=True)

    available_sources = list(dict.fromkeys(post["source"] for post in parsed_posts))
    valid_dates = [post["created"] for post in parsed_posts if post["created"]]
    result = {
        "available": bool(parsed_posts),
        "source": " + ".join(available_sources) if available_sources else "Bluesky and Mastodon public feeds",
        "sources": available_sources,
        "failedSources": failed_sources,
        "query": "Zimbabwe",
        "updatedAt": now.isoformat(timespec="seconds"),
        "scannedPosts": len(parsed_posts),
        "latestSamplePosts": len(latest_sample),
        "earlierSamplePosts": len(earlier_sample),
        "coverageStart": min(valid_dates).isoformat(timespec="seconds") if valid_dates else None,
        "coverageEnd": max(valid_dates).isoformat(timespec="seconds") if valid_dates else None,
        "hashtags": trends[:50],
        "x": x_meta,
        "youtube": youtube_meta,
    }
    if not parsed_posts:
        result["message"] = "No matching public posts could be retrieved from Bluesky, Mastodon, or YouTube feeds."

    with SOCIAL_CACHE_LOCK:
        SOCIAL_CACHE["payload"] = result
        SOCIAL_CACHE["expires_at"] = now.timestamp() + (120 if result["available"] else 30)
    return result


def fetch_sheet_social_hashtag_trends(web_app_url):
    request = Request(
        web_app_url,
        headers={"Accept": "application/json", "User-Agent": "KUVHURA-Observatory/1.0"},
    )
    with urlopen(request, timeout=10) as response:
        payload = json.loads(response.read().decode("utf-8"))

    if not isinstance(payload, dict) or not isinstance(payload.get("rows"), list):
        raise ValueError("Google Apps Script returned an invalid telemetry response")

    trends = []
    for row in payload["rows"]:
        if not isinstance(row, list) or len(row) < 5:
            raise ValueError("Google Sheets contains a malformed telemetry row")
        timestamp, hashtag, mentions, velocity, polarization = row[:5]
        if not isinstance(hashtag, str) or not hashtag.strip():
            raise ValueError("Google Sheets contains a telemetry row without a hashtag")
        try:
            mentions = int(float(mentions))
            velocity = float(velocity)
            polarization = float(polarization)
        except (TypeError, ValueError, OverflowError) as exc:
            raise ValueError("Google Sheets contains non-numeric telemetry metrics") from exc

        trends.append({
            "tag": hashtag.strip(),
            "mentions": mentions,
            "latestMentions": mentions,
            "earlierMentions": 0,
            "changePct": None,
            "trajectory": "estimated",
            "narrativeVelocity": velocity,
            "polarizationIndex": polarization,
            "timestamp": timestamp,
        })

    trends.sort(key=lambda item: item["mentions"], reverse=True)
    updated_at = payload.get("updatedAt") or (trends[0]["timestamp"] if trends else None)
    return {
        "available": bool(trends),
        "source": "Google Sheets RSS bridge",
        "sources": ["Google Sheets RSS bridge"],
        "sampleType": "rss-sheet",
        "updatedAt": updated_at,
        "scannedPosts": 0,
        "hashtags": trends[:8],
        "message": None if trends else "The SocialTelemetry sheet does not contain a telemetry sample yet.",
    }


def respond_json(handler, status, payload):
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type")
    handler.end_headers()
    handler.wfile.write(body)


def parse_multipart_form(body, content_type):
    if not content_type or "multipart/form-data" not in content_type:
        return {}

    boundary = content_type.split("boundary=")[-1].strip("\"") if "boundary=" in content_type else None
    if not boundary:
        return {}

    chunks = body.split(f"--{boundary}".encode("utf-8"))
    results = {}
    for chunk in chunks[1:-1]:
        if not chunk.strip():
            continue
        if chunk.startswith(b"--"):
            continue
        chunk = chunk.lstrip(b"\r\n")
        if b"\r\n\r\n" in chunk:
            header_bytes, value_bytes = chunk.split(b"\r\n\r\n", 1)
        elif b"\n\n" in chunk:
            header_bytes, value_bytes = chunk.split(b"\n\n", 1)
        else:
            continue
        value_bytes = value_bytes.rstrip(b"\r\n")
        headers = BytesParser(policy=default).parsebytes(header_bytes + b"\r\n\r\n")
        disposition = headers.get("Content-Disposition", "")
        name = None
        filename = None
        if "name=" in disposition:
            name = disposition.split("name=")[1].split(";")[0].strip('"')
        if "filename=" in disposition:
            filename = disposition.split("filename=")[1].split(";")[0].strip('"')
        if name:
            if filename:
                results[name] = {"filename": filename, "content": value_bytes}
            else:
                results[name] = value_bytes.decode("utf-8", errors="ignore")
    return results


def serve_file(handler, file_path):
    if not os.path.exists(file_path):
        handler.send_error(404)
        return
    with open(file_path, "rb") as f:
        content = f.read()
    content_type, _ = mimetypes.guess_type(file_path)
    if not content_type:
        content_type = "application/octet-stream"
    handler.send_response(200)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(content)))
    handler.end_headers()
    handler.wfile.write(content)


def serve_file_head(handler, file_path):
    if not os.path.exists(file_path):
        handler.send_error(404)
        return
    with open(file_path, "rb") as f:
        content = f.read()
    content_type, _ = mimetypes.guess_type(file_path)
    if not content_type:
        content_type = "application/octet-stream"
    handler.send_response(200)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(content)))
    handler.end_headers()


class AppHandler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_HEAD(self):
        url = urlparse(self.path)
        path = url.path

        if path == "/api/health":
            respond_json(self, 200, {"status": "ok"})
            return

        if path in ("/", "/index.html"):
            serve_file_head(self, INDEX_PATH)
            return

        file_path = os.path.join(BASE_DIR, path.lstrip("/"))
        if os.path.isfile(file_path):
            serve_file_head(self, file_path)
            return

        self.send_error(404)

    def do_GET(self):
        url = urlparse(self.path)
        path = url.path

        if path == "/api/reports":
            respond_json(self, 200, fetch_reports())
            return

        if path == "/api/risk":
            respond_json(self, 200, fetch_risk_hotspots())
            return

        if path == "/api/social/hashtags":
            respond_json(self, 200, fetch_social_hashtag_trends())
            return

        if path == "/api/landportal/signals":
            cache_path = os.environ.get("TELEMETRY_CACHE_PATH", os.path.join(BASE_DIR, "telemetry_cache.json"))
            signals = []
            updated_at = None
            last_dataset = None
            try:
                if os.path.isfile(cache_path):
                    with open(cache_path, "r", encoding="utf-8") as handle:
                        raw_cache = json.load(handle)
                    if isinstance(raw_cache, dict):
                        raw_signals = raw_cache.get("landportal_zwe_signals")
                        if isinstance(raw_signals, list):
                            signals = raw_signals[:15]
                        updated_at = raw_cache.get("landportal_updated_at")
                        last_dataset = raw_cache.get("landportal_last_dataset")
            except Exception:
                signals = []
            measured = sum(1 for item in signals if isinstance(item, dict) and item.get("lineage") == "Measured Directly")
            respond_json(self, 200, {
                "available": True,
                "country": "Zimbabwe",
                "maxRecords": 15,
                "count": len(signals),
                "measuredCount": measured,
                "proxyCount": len(signals) - measured,
                "updatedAt": updated_at,
                "lastDataset": last_dataset,
                "signals": signals,
            })
            return

        if path == "/api/extraction-reports":
            cache_path = os.environ.get("TELEMETRY_CACHE_PATH", os.path.join(BASE_DIR, "telemetry_cache.json"))
            reports = []
            updated_at = None
            try:
                if os.path.isfile(cache_path):
                    with open(cache_path, "r", encoding="utf-8") as handle:
                        raw_cache = json.load(handle)
                    if isinstance(raw_cache, dict):
                        raw_reports = raw_cache.get("extraction_reports")
                        if isinstance(raw_reports, list):
                            reports = raw_reports
                        updated_at = raw_cache.get("extraction_reports_updated_at")
                        if not updated_at and reports:
                            updated_at = reports[0].get("updated_at") if reports else None
            except Exception:
                reports = []
            measured = sum(1 for item in reports if isinstance(item, dict) and item.get("lineage") == "Measured Directly")
            respond_json(self, 200, {
                "available": len(reports) > 0,
                "country": "Zimbabwe",
                "count": len(reports),
                "measuredCount": measured,
                "updatedAt": updated_at,
                "reports": reports,
            })
            return

        if path == "/api/ai/status":
            status_code, payload = check_gemini_status()
            respond_json(self, status_code, payload)
            return

        if path == "/api/maps/status":
            respond_json(self, 200, {
                "provider": "carto",
                "keyConfigured": bool(get_carto_maps_api_key()),
                "styles": list(CARTO_TILE_STYLE_TEMPLATES.keys()),
            })
            return

        tile_match = MAP_TILE_ROUTE_RE.match(path)
        if tile_match:
            status_code, tile_bytes, content_type = fetch_proxied_carto_tile(*tile_match.groups())
            if status_code == 200 and tile_bytes:
                self.send_response(200)
                self.send_header("Content-Type", content_type or "image/png")
                self.send_header("Content-Length", str(len(tile_bytes)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                self.wfile.write(tile_bytes)
                return
            respond_json(
                self,
                status_code,
                {"error": "Invalid map tile style or coordinates." if status_code == 400 else "Map tile upstream unavailable."},
            )
            return

        if path == "/api/health":
            respond_json(self, 200, {"status": "ok"})
            return

        if path in ("/", "/index.html"):
            serve_file(self, INDEX_PATH)
            return

        if path in (
            "/public/assets/aistudio/Code_Generated_Image_eb225bc7.png",
            "/assets/aistudio/Code_Generated_Image_eb225bc7.png",
        ):
            asset_path = os.path.join(BASE_DIR, "public", "assets", "aistudio", "Code_Generated_Image_eb225bc7.png")
            if os.path.isfile(asset_path):
                serve_file(self, asset_path)
                return

        public_files = {
            "/index.html",
            "/structural-telemetry.html",
            "/systemic-risk.html",
            "/epu_telemetry_dashboard.html",
            "/api-config.js",
            "/chart-interactions.js",
            "/observatory-console.js",
            "/observatory-layers.css",
            "/observatory-layers.js",
            "/political-economy-timeseries.js",
            "/manifest.json",
            "/service-worker.js",
            "/icon.svg",
            "/pwa-192x192.png",
            "/pwa-512x512.png",
            "/pwa-maskable-512x512.png",
            "/apple-touch-icon.png",
            "/favicon.ico",
        }
        if path in public_files:
            file_path = os.path.join(BASE_DIR, path.lstrip("/"))
            if os.path.isfile(file_path):
                serve_file(self, file_path)
                return

        self.send_error(404)

    def do_POST(self):
        url = urlparse(self.path)
        path = url.path

        if path == "/api/ai/query":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                respond_json(self, 400, {"error": "Invalid JSON body"})
                return
            prompt = payload.get("prompt", "") if isinstance(payload, dict) else ""
            if not isinstance(prompt, str) or not prompt.strip() or len(prompt.strip()) > 12000:
                respond_json(self, 400, {"error": "A prompt of 1–12,000 characters is required."})
                return
            status_code, result = query_gemini_model(prompt.strip())
            respond_json(self, status_code, result)
            return

        if path == "/api/reports":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                respond_json(self, 400, {"error": "Invalid JSON body"})
                return

            report = parse_report_from_payload(payload)
            store_report(report)
            respond_json(self, 201, {"message": "Report saved", "report": report})
            return

        if path == "/api/attachments":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            content_type = self.headers.get("Content-Type", "")
            if FieldStorage is not None:
                form = FieldStorage(
                    fp=BytesIO(raw),
                    headers=self.headers,
                    environ={
                        "REQUEST_METHOD": "POST",
                        "CONTENT_TYPE": content_type,
                        "CONTENT_LENGTH": str(length),
                    },
                )
                uploaded_file = form["file"] if "file" in form else None
                if uploaded_file is None or not hasattr(uploaded_file, "filename") or not uploaded_file.filename:
                    respond_json(self, 400, {"error": "No file uploaded"})
                    return
                file_bytes = uploaded_file.file.read()
                file_name = uploaded_file.filename
            else:
                parsed = parse_multipart_form(raw, content_type)
                file_entry = parsed.get("file")
                if not isinstance(file_entry, dict) or not file_entry.get("filename"):
                    respond_json(self, 400, {"error": "No file uploaded"})
                    return
                file_name = file_entry["filename"]
                file_bytes = file_entry["content"]
            text_preview = ""
            try:
                text_preview = file_bytes.decode("utf-8", errors="ignore")
            except Exception:
                text_preview = ""

            summary = text_preview[:500] or f"Attachment: {file_name} was received and stored for backend review."
            report = {
                "id": f"ATT-{int(datetime.now(timezone.utc).timestamp()*1000)}",
                "period": "Live Backend",
                "locality": "Unspecified locality",
                "entity": "Attachment Ingestion",
                "category": "Municipal",
                "typology": "Attachment-derived corruption signal",
                "narrative": summary,
                "evidence": "File Attachment / Backend Ingestion",
                "amount": 0,
                "praxisLink": "Power Asymmetry (P)",
                "status": "Live Backend",
            }
            store_report(report)

            conn = connect_db()
            conn.execute(
                "INSERT INTO attachments (id, filename, summary, report_id, created_at, content) VALUES (?, ?, ?, ?, ?, ?)",
                (
                    report["id"],
                    file_name,
                    summary,
                    report["id"],
                    datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    file_bytes,
                ),
            )
            conn.commit()
            conn.close()

            respond_json(self, 201, {"message": "Attachment saved", "report": report})
            return

        respond_json(self, 404, {"error": "Not found"})


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), AppHandler)
    print(f"KUVHURA backend running on http://{HOST}:{PORT}")
    server.serve_forever()
