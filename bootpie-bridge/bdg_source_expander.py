#!/usr/bin/env python3
"""
BDG Source & Query Expansion Bot (Hourly, dynamic Brave allocator, Pi-3 friendly / Pi-5 ready).
Runs 1x/hour via cron (45 * * * *):
  1. Rotates across fresh, low-saturation US industrial metros & verticals
     (OpenStreetMap Overpass) plus untapped Federal CMS NPI specialties.
  2. Tracks yield per query bucket; auto-retires any bucket returning 0 fresh
     sites for 3 consecutive runs (30-day cooldown).
  3. Probes homepage + /contact, /contact-us, /about HTML (0 Brave) and strips
     stray `www.` prefixes from extracted email domains (e.g. info@www.foo.com).
  4. Dynamic Brave Budget Allocator: reads/updates the shared .brave_quota.json
     ledger with lead_scanner.py; when monthly surplus allows, uses a small dynamic
     slice (up to 8/day, 3/run) to find emails on high-ACV domains missing HTML emails.
     Automatically drops to 0 when the monthly cap is reached and wakes up on the 1st.
  5. Upserts email-ready audited leads into Cakeboot via POST /api/leads/upsert.
  6. Banks ALL live unqualified discoveries into pi5_enrich_bank.jsonl with clean
     reason tags so the incoming Raspberry Pi 5 (8GB + NVMe) has a ready backlog.
  7. Posts signal-rich updates to #bdg (on finds, retirements, or every 4th run)
     and reports telemetry to Cakeboot Automation Health (pi-source-expander).
"""
import argparse
import calendar
import datetime
import json
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
BRAVE_KEY_PATH = "/home/chris/.config/bootstrap/brave.key"
GOOGLE_PLACES_KEY_PATH = "/home/chris/.config/bootstrap/google_places.key"
BRAVE_QUOTA_PATH = "/home/chris/bdg-bridge/.brave_quota.json"
PLACES_QUOTA_PATH = "/home/chris/bdg-bridge/.places_quota.json"
STATE_PATH = "/home/chris/bdg-bridge/.source_expander_state.json"
PI5_BANK_PATH = "/home/chris/bdg-bridge/pi5_enrich_bank.jsonl"

CTX = ssl._create_unverified_context()
COOLDOWN_DAYS = 30
SATURATION_STREAK = 3
EXPANDER_BRAVE_DAILY_MAX = 8
EXPANDER_BRAVE_RUN_MAX = 3
PLACES_DAILY_CAP = 100
PLACES_MONTHLY_CAP = 2800  # Safely inside Google's $200/mo free tier credit
PLACES_RUN_MAX = 2         # 2 text searches/hour = up to 40 real websites/hour!

# Fresh, affluent/industrial secondary US metros (bbox: south,west,north,east)
OSM_METROS = [
    ("Grand Rapids, MI", "42.86,-85.82,43.06,-85.53"),
    ("Wichita, KS", "37.58,-97.50,37.80,-97.18"),
    ("Tulsa, OK", "36.02,-96.08,36.24,-95.78"),
    ("Greenville, SC", "34.76,-82.52,34.96,-82.24"),
    ("Allentown, PA", "40.54,-75.60,40.68,-75.38"),
    ("Huntsville, AL", "34.62,-86.72,34.84,-86.44"),
    ("Rockford, IL", "42.18,-89.18,42.36,-88.94"),
    ("Akron, OH", "40.98,-81.64,41.18,-81.40"),
    ("Dayton, OH", "39.66,-84.32,39.86,-84.06"),
    ("Syracuse, NY", "42.98,-76.26,43.14,-76.02"),
    ("Knoxville, TN", "35.88,-84.10,36.06,-83.80"),
    ("Louisville, KY", "38.12,-85.90,38.34,-85.56"),
    ("Fort Wayne, IN", "40.98,-85.26,41.18,-85.00"),
    ("Cedar Rapids, IA", "41.90,-91.80,42.08,-91.52"),
    ("Fargo, ND", "46.78,-96.92,46.96,-96.70"),
    ("Spokane, WA", "47.58,-117.56,47.76,-117.28"),
]

# High-ACV B2B tags matching our top-converting bdg-us-industrial vertical
OSM_VERTICALS = [
    ("industrial_craft", '[~"craft"~"metal_construction|welding|machinist|hvac|electrician|plumber|electronics_repair|toolmaker|sheet_metal"]'),
    ("industrial_office", '["office"~"company|manufacturing|engineering|it|logistics|energy"]'),
    ("industrial_landuse", '["industrial"~"machine_shop|manufacturing|factory|warehouse"]'),
]

# Untapped CMS NPI specialties & states
NPI_STATES = ["MI", "KS", "OK", "SC", "PA", "AL", "IN", "IA", "WI", "MO", "KY", "TN", "UT", "MN", "NE"]
NPI_TAXONOMIES = ["Orthodontist", "Endodontist", "Oral Surgery", "Dermatology", "Audiologist", "Prosthodontist"]

# Public zero-key Socrata Open-Data business/contractor license registries
SOCRATA_FEEDS = [
    ("tx_tdlr", "TX TDLR Contractors", "https://data.texas.gov/resource/7358-krk7.json", "TX", "bdg-us-industrial", "tx_contractor"),
    ("chi_biz", "Chicago Business Licenses", "https://data.cityofchicago.org/resource/r5kz-chrr.json", "IL", "bdg-usa-heartland", "local_business"),
    ("ny_corps", "NY Active Corporations", "https://data.ny.gov/resource/n9v6-gdp6.json", "NY", "bdg-us-industrial", "ny_corp"),
    ("la_biz", "LA Active Businesses", "https://data.lacity.org/resource/6rrh-rzua.json", "CA", "bdg-local", "la_business"),
]

# Google Places API (New) Text Search queries (high-ACV industrial & medical)
PLACES_QUERIES = [
    ("CNC machine shop", "bdg-us-industrial", "cnc_machine_shop"),
    ("metal fabrication shop", "bdg-us-industrial", "metal_fabrication"),
    ("commercial HVAC contractor", "bdg-us-industrial", "commercial_hvac"),
    ("hydraulic repair service", "bdg-us-industrial", "hydraulic_repair"),
    ("industrial electrical contractor", "bdg-us-industrial", "industrial_electric"),
    ("tool and die shop", "bdg-us-industrial", "tool_and_die"),
    ("independent dental practice", "bdg-medical-dental", "dentist"),
    ("chiropractor clinic", "bdg-medical-dental", "chiropractor"),
]
PLACES_CITIES = [
    "Grand Rapids, MI", "Wichita, KS", "Tulsa, OK", "Greenville, SC",
    "Allentown, PA", "Huntsville, AL", "Rockford, IL", "Akron, OH",
    "Dayton, OH", "Knoxville, TN", "Louisville, KY", "Fort Wayne, IN",
    "Omaha, NE", "Des Moines, IA", "Boise, ID", "Spokane, WA",
]

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

EXCLUDED_DOMAINS = (
    "facebook.com", "instagram.com", "yelp.com", "linkedin.com", "twitter.com", "x.com",
    "google.com", "maps.google", "bbb.org", "yellowpages.com", "manta.com", "mapquest.com",
    "amazon.com", "apple.com", "youtube.com", "tiktok.com", "pinterest.com", "wikipedia.org",
    "indeed.com", "glassdoor.com", "ziprecruiter.com",
)


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc)


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def post_slack(webhook, text):
    if not webhook:
        return False
    req = urllib.request.Request(
        webhook,
        data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            return True
    except Exception:
        return False


def load_state():
    if os.path.exists(STATE_PATH):
        try:
            return json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            pass
    return {"osm_idx": 0, "npi_idx": 0, "buckets": {}, "runs": 0, "total_banked": 0, "total_upserted": 0, "brave_by_day": {}}


def save_state(st):
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)


def load_brave_quota():
    now = utc_now()
    mk = now.strftime("%Y-%m")
    default_cap = 990
    if os.path.exists(BRAVE_QUOTA_PATH):
        try:
            q = json.load(open(BRAVE_QUOTA_PATH, encoding="utf-8"))
            if q.get("month") == mk:
                return q
            default_cap = int(q.get("cap", 990) or 990)
        except Exception:
            pass
    return {"month": mk, "used": 0, "cap": default_cap, "by_day": {}}


def save_brave_quota(q):
    with open(BRAVE_QUOTA_PATH, "w", encoding="utf-8") as f:
        json.dump(q, f, indent=2)


def compute_dynamic_brave_allowance(q, st):
    """Dynamic monthly allocator shared with lead_scanner.py."""
    now = utc_now()
    today_key = now.strftime("%Y-%m-%d")
    used = int(q.get("used", 0))
    cap = int(q.get("cap", 990))
    remaining_month = max(0, cap - used)
    if remaining_month <= 0:
        return 0, remaining_month, 0
    days_in_month = calendar.monthrange(now.year, now.month)[1]
    days_left = max(1, days_in_month - now.day + 1)
    daily_pace = remaining_month / days_left
    # Reserve up to 20% of daily pace for expander enrichment, capped at 8/day & 3/run
    exp_daily_budget = min(EXPANDER_BRAVE_DAILY_MAX, max(1, int(daily_pace * 0.20)))
    exp_used_today = int((st.get("brave_by_day") or {}).get(today_key, 0))
    exp_remaining_today = max(0, exp_daily_budget - exp_used_today)
    return min(EXPANDER_BRAVE_RUN_MAX, exp_remaining_today, remaining_month), remaining_month, exp_daily_budget


def brave_email_lookup(api_key, dom):
    """Search Brave for a business email on the target domain."""
    if not api_key:
        return ""
    query = f'"@{dom}" OR ("{dom}" "contact" "email")'
    url = f"https://api.search.brave.com/res/v1/web/search?q={urllib.parse.quote(query)}&count=5"
    req = urllib.request.Request(
        url,
        headers={
            "X-Subscription-Token": api_key,
            "Accept": "application/json",
            "User-Agent": "BDG-SourceExpander/1.1",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
        blob = json.dumps(data.get("web", {}).get("results", []))
        return extract_clean_email(blob, dom)
    except Exception:
        return ""


def is_bucket_cooled_down(buckets, key):
    info = buckets.get(key) or {}
    cd = info.get("cooldown_until")
    if not cd:
        return True
    try:
        dt = datetime.datetime.fromisoformat(cd)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return utc_now() >= dt
    except Exception:
        return True


def record_bucket_result(buckets, key, fresh_count):
    info = buckets.get(key) or {"runs": 0, "zero_streak": 0, "total_fresh": 0, "cooldown_until": None}
    info["runs"] = int(info.get("runs", 0)) + 1
    info["total_fresh"] = int(info.get("total_fresh", 0)) + fresh_count
    info["last_run"] = utc_now().isoformat(timespec="seconds")
    newly_saturated = False
    if fresh_count == 0:
        info["zero_streak"] = int(info.get("zero_streak", 0)) + 1
        if info["zero_streak"] >= SATURATION_STREAK:
            info["cooldown_until"] = (utc_now() + datetime.timedelta(days=COOLDOWN_DAYS)).isoformat(timespec="seconds")
            newly_saturated = True
    else:
        info["zero_streak"] = 0
        info["cooldown_until"] = None
    buckets[key] = info
    return newly_saturated


def load_existing_bank_domains():
    doms = set()
    if os.path.exists(PI5_BANK_PATH):
        with open(PI5_BANK_PATH, encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    d = json.loads(line).get("root_domain")
                    if d:
                        doms.add(d.lower())
                except Exception:
                    continue
    return doms


def fetch_known_hub_domains(hub_url, token):
    req = urllib.request.Request(
        f"{hub_url}/api/leads/domains",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-SourceExpander/1.1"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
            items = data.get("domains") or data.get("results") or data
            if isinstance(items, list):
                return set(str(x).lower().strip() for x in items if x)
    except Exception:
        pass
    return set()


def root_domain_from_url(url):
    if not url:
        return ""
    u = url.strip()
    if not u.startswith(("http://", "https://")):
        u = "https://" + u
    try:
        host = urllib.parse.urlparse(u).netloc.lower().split(":")[0]
        if host.startswith("www."):
            host = host[4:]
        if "." not in host or any(bad in host for bad in EXCLUDED_DOMAINS) or host.endswith((".org", ".gov", ".edu")):
            return ""
        return host
    except Exception:
        return ""


def slugify_org(name):
    s = re.sub(r"\b(inc|llc|pc|dds|dmd|dc|od|md|pa|pllc|corp|corporation|professional|group|associates|of|the|and|a)\b", "", name.lower())
    return re.sub(r"[^a-z0-9]+", "", s)


def normalize_email(raw):
    e = (raw or "").strip().lower().strip(".,;:'\"()<>")
    e = re.sub(r"@www\.", "@", e)
    if not re.match(r"^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$", e):
        return ""
    if any(b in e for b in (
        "example.com", "sentry", "wixpress", "wordpress", "squarespace", "domain.com",
        "impallari@gmail.com", "micahrich.com", "sansoxygen.com", "rfuenzalida.com",
        "mymail@mailservice.com", "techaro.lol", "weomedia.com",
        ".png", ".jpg", ".webp", ".svg",
    )):
        return ""
    return e


def extract_clean_email(html, dom):
    # 1. Exact domain match (allowing optional www. which we strip)
    m_dom = re.findall(r"[a-zA-Z0-9._%+-]+@(?:www\.)?" + re.escape(dom), html, re.I)
    for raw in m_dom:
        e = normalize_email(raw)
        if e:
            return e
    # 2. Mailto links anywhere on page
    mt = re.findall(r'mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})', html, re.I)
    for raw in mt:
        e = normalize_email(raw)
        if e:
            return e
    return ""


def fetch_html(url, timeout=5):
    try:
        t0 = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Audit/2.0)"})
        with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
            body = r.read(65536).decode("utf-8", errors="ignore")
            ms = int((time.time() - t0) * 1000)
            if r.status < 400 and len(body) > 250:
                return {"url": r.geturl(), "html": body, "ttfb_ms": ms, "https_ok": r.geturl().startswith("https://")}
    except Exception:
        return None
    return None


def probe_domain(dom):
    for scheme in ("https", "http"):
        res = fetch_html(f"{scheme}://{dom}", timeout=6)
        if res:
            return res
    return None


def probe_contact_pages(base_url, dom):
    """Lightweight /contact, /contact-us, /about HTML email probe (0 Brave)."""
    parsed = urllib.parse.urlparse(base_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    for path in ("/contact", "/contact-us", "/about"):
        res = fetch_html(origin + path, timeout=5)
        if not res:
            continue
        em = extract_clean_email(res["html"], dom)
        if em:
            return em, path
    return "", ""


def analyze_probe(dom, p):
    html = p["html"]
    ttfb = p["ttfb_ms"]
    issues = []
    if not p["https_ok"]:
        issues.append({"code": "no-https", "detail": "Site does not redirect to HTTPS"})
    if "viewport" not in html.lower():
        issues.append({"code": "no-mobile-viewport", "detail": "Missing mobile viewport meta tag"})
    if ttfb > 2500:
        issues.append({"code": "slow-ttfb", "detail": f"Slow server response ({ttfb}ms)"})
    yr_m = re.search(r"(?:©|&copy;|copyright)\s*(20[01]\d|202[0-3])\b", html, re.I)
    if yr_m:
        issues.append({"code": "stale-copyright", "detail": f"Stale copyright year ({yr_m.group(1)})"})
    email = extract_clean_email(html, dom)
    return issues, email


def bank_reason(email, issues):
    if not email and not issues:
        return "no_email_and_needs_audit"
    if not email:
        return "no_email"
    return "needs_deep_audit"


def query_overpass(bbox, tag_filter):
    q = f'[out:json][timeout:25];(node["website"]{tag_filter}({bbox});way["website"]{tag_filter}({bbox}););out center tags 35;'
    data = urllib.parse.urlencode({"data": q}).encode("utf-8")
    for ep in OVERPASS_URLS:
        try:
            req = urllib.request.Request(ep, data=data, headers={"User-Agent": "BDG-SourceExpander/1.1"}, method="POST")
            with urllib.request.urlopen(req, timeout=28) as r:
                return (json.loads(r.read().decode("utf-8", errors="replace")).get("elements") or [])
        except Exception:
            continue
    return []


def load_places_quota():
    now = utc_now()
    mk = now.strftime("%Y-%m")
    if os.path.exists(PLACES_QUOTA_PATH):
        try:
            q = json.load(open(PLACES_QUOTA_PATH, encoding="utf-8"))
            if q.get("month") == mk:
                return q
        except Exception:
            pass
    return {"month": mk, "used": 0, "by_day": {}}


def save_places_quota(q):
    with open(PLACES_QUOTA_PATH, "w", encoding="utf-8") as f:
        json.dump(q, f, indent=2)


def query_google_places(api_key, text_query):
    """Calls Google Places API (New) Text Search with minimal field mask for websiteUri."""
    if not api_key:
        return []
    url = "https://places.googleapis.com/v1/places:searchText"
    payload = json.dumps({"textQuery": text_query, "maxResultCount": 20}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": "places.displayName,places.websiteUri,places.formattedAddress",
            "User-Agent": "BDG-SourceExpander/1.2",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode("utf-8", errors="replace"))
        return data.get("places") or []
    except Exception:
        return []


def query_socrata_businesses(feed_id, base_url, offset):
    """Pulls real licensed businesses from zero-key public Socrata datasets."""
    if feed_id == "tx_tdlr":
        # Filter for corporate/LLC commercial names rather than individual surnames
        where = "business_name like '%LLC%' OR business_name like '%INC%' OR business_name like '%SERVICE%' OR business_name like '%HEATING%' OR business_name like '%ELECTRIC%'"
        url = f"{base_url}?$where={urllib.parse.quote(where)}&$limit=35&$offset={offset}"
    else:
        url = f"{base_url}?$limit=35&$offset={offset}"
    req = urllib.request.Request(url, headers={"User-Agent": "BDG-SourceExpander/1.2"})
    try:
        with urllib.request.urlopen(req, timeout=18) as r:
            return json.loads(r.read().decode("utf-8", errors="replace")) or []
    except Exception:
        return []


def query_usaspending_contractors(page):
    """Pulls US small-to-mid federal contract recipients ($25k-$500k) via free USASpending API."""
    url = "https://api.usaspending.gov/api/v2/search/spending_by_award/"
    payload = {
        "filters": {
            "award_type_codes": ["A", "B", "C", "D"],
            "recipient_locations": [{"country": "USA"}],
            "award_amounts": [{"lower_bound": 25000, "upper_bound": 500000}],
        },
        "fields": ["Recipient Name", "Award Amount", "Place of Performance State Code"],
        "limit": 30,
        "page": page,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "BDG-SourceExpander/1.3"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=18) as r:
            return (json.loads(r.read().decode("utf-8", errors="replace")).get("results") or [])
    except Exception:
        return []


def upsert_leads(hub_url, token, leads):
    if not leads:
        return 0
    payload = json.dumps({"leads": leads}).encode("utf-8")
    req = urllib.request.Request(
        f"{hub_url}/api/leads/upsert",
        data=payload,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "BDG-SourceExpander/1.1",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as r:
        resp = json.loads(r.read().decode("utf-8", errors="replace"))
        return int(resp.get("inserted", 0)) + int(resp.get("updated", 0))


def append_to_pi5_bank(items):
    if not items:
        return 0
    with open(PI5_BANK_PATH, "a", encoding="utf-8") as f:
        for it in items:
            f.write(json.dumps(it) + "\n")
    return len(items)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--no-slack", action="store_true")
    args = parser.parse_args()

    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    hub_url = hub["BDG_HUB_URL"].rstrip("/")
    token = hub["BDG_HUB_API_TOKEN"]
    webhook = slack.get("SLACK_WEBHOOK", "")
    brave_key = open(BRAVE_KEY_PATH, encoding="utf-8").read().strip() if os.path.isfile(BRAVE_KEY_PATH) else ""
    places_key = open(GOOGLE_PLACES_KEY_PATH, encoding="utf-8").read().strip() if os.path.isfile(GOOGLE_PLACES_KEY_PATH) else ""

    st = load_state()
    buckets = st.setdefault("buckets", {})
    brave_q = load_brave_quota()
    places_q = load_places_quota()
    brave_allowance, brave_remaining_month, brave_daily_alloc = compute_dynamic_brave_allowance(brave_q, st)
    brave_used_this_run = 0
    places_used_this_run = 0
    today_key = utc_now().strftime("%Y-%m-%d")

    known_doms = fetch_known_hub_domains(hub_url, token)
    bank_doms = load_existing_bank_domains()

    newly_saturated = []
    tested_labels = []
    upserted_leads = []
    banked_leads = []
    probed_count = 0
    contact_hits = 0
    brave_email_hits = 0

    def handle_candidate(name, dom, p, city, nstate, category, campaign, source):
        nonlocal brave_used_this_run, contact_hits, brave_email_hits
        issues, email = analyze_probe(dom, p)
        email_source = "homepage" if email else ""
        if not email:
            em_c, cpath = probe_contact_pages(p["url"], dom)
            if em_c:
                email = em_c
                email_source = f"html:{cpath}"
                contact_hits += 1
        if not email and brave_key and brave_used_this_run < brave_allowance:
            em_b = brave_email_lookup(brave_key, dom)
            brave_used_this_run += 1
            brave_q["used"] = int(brave_q.get("used", 0)) + 1
            brave_q.setdefault("by_day", {})[today_key] = int(brave_q.get("by_day", {}).get(today_key, 0)) + 1
            st.setdefault("brave_by_day", {})[today_key] = int(st.get("brave_by_day", {}).get(today_key, 0)) + 1
            if em_b:
                email = em_b
                email_source = "brave"
                brave_email_hits += 1

        if email and issues:
            try:
                from lead_scoring import check_mx_doh, compute_lead_score, build_outreach_draft
                mx_ok = 1 if check_mx_doh(email) else 0
                rev_score = compute_lead_score(
                    root_domain=dom,
                    contact_email=email,
                    mx_valid=bool(mx_ok),
                    category=category,
                    issues=issues,
                    ttfb_ms=p.get("ttfb_ms"),
                )
                d_subj, d_body = build_outreach_draft(dom, name, city, nstate, issues)
            except Exception:
                mx_ok, rev_score, d_subj, d_body = 0, 50, "", ""
            upserted_leads.append({
                "company_name": name,
                "root_domain": dom,
                "website_url": p["url"],
                "contact_email": email,
                "city": city,
                "state": nstate,
                "country": "US",
                "category": category,
                "campaign": campaign,
                "source": source,
                "issues_json": json.dumps(issues),
                "issue_count": len(issues),
                "ttfb_ms": p.get("ttfb_ms"),
                "mx_valid": mx_ok,
                "revenue_score": rev_score,
                "draft_subject": d_subj,
                "draft_body": d_body,
                "qualification_status": "qualified",
            })
            known_doms.add(dom)
        else:
            banked_leads.append({
                "ts": utc_now().isoformat(timespec="seconds"),
                "company_name": name,
                "root_domain": dom,
                "website_url": p["url"],
                "contact_email": email,
                "email_source": email_source,
                "city": city,
                "state": nstate,
                "country": "US",
                "category": category,
                "campaign": campaign,
                "source": source,
                "issues": issues,
                "reason": bank_reason(email, issues),
            })
            bank_doms.add(dom)

    # === 1. Next non-saturated OSM industrial metro + vertical ===
    osm_total = len(OSM_METROS) * len(OSM_VERTICALS)
    osm_choice = None
    for off in range(osm_total):
        idx = (int(st.get("osm_idx", 0)) + off) % osm_total
        metro, bbox = OSM_METROS[idx % len(OSM_METROS)]
        vname, vfilter = OSM_VERTICALS[(idx // len(OSM_METROS)) % len(OSM_VERTICALS)]
        key = f"osm|{metro}|{vname}"
        if is_bucket_cooled_down(buckets, key):
            osm_choice = (idx, metro, bbox, vname, vfilter, key)
            st["osm_idx"] = idx + 1
            break

    if osm_choice:
        _, metro, bbox, vname, vfilter, key = osm_choice
        city, state = [p.strip() for p in metro.split(",", 1)]
        tested_labels.append(f"OSM `{metro}` ({vname})")
        elems = query_overpass(bbox, vfilter)
        fresh = 0
        seen_local = set()
        for el in elems[:30]:
            tags = el.get("tags") or {}
            dom = root_domain_from_url(tags.get("website") or tags.get("contact:website") or "")
            if not dom or dom in seen_local or dom in known_doms or dom in bank_doms:
                continue
            seen_local.add(dom)
            fresh += 1
            probed_count += 1
            p = probe_domain(dom)
            if not p:
                continue
            name = (tags.get("name") or dom).strip()[:100]
            handle_candidate(name, dom, p, city, state, vname, "bdg-us-industrial", "source_expander_osm")
        if record_bucket_result(buckets, key, fresh):
            newly_saturated.append(key)

    # === 2. Next non-saturated Federal CMS NPI specialty + state ===
    npi_total = len(NPI_STATES) * len(NPI_TAXONOMIES)
    npi_choice = None
    for off in range(npi_total):
        idx = (int(st.get("npi_idx", 0)) + off) % npi_total
        nstate = NPI_STATES[idx % len(NPI_STATES)]
        ntax = NPI_TAXONOMIES[(idx // len(NPI_STATES)) % len(NPI_TAXONOMIES)]
        key = f"npi|{nstate}|{ntax}"
        if is_bucket_cooled_down(buckets, key):
            npi_choice = (idx, nstate, ntax, key)
            st["npi_idx"] = idx + 1
            break

    if npi_choice:
        _, nstate, ntax, key = npi_choice
        tested_labels.append(f"CMS NPI `{nstate}` ({ntax})")
        url = f"https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&taxonomy_description={urllib.parse.quote(ntax)}&state={nstate}&limit=30"
        fresh = 0
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BDG-SourceExpander/1.1"})
            with urllib.request.urlopen(req, timeout=15) as r:
                items = (json.loads(r.read().decode("utf-8", errors="replace")).get("results") or [])
        except Exception:
            items = []
        seen_local = set()
        for item in items:
            org = (item.get("basic") or {}).get("organization_name") or ""
            slug = slugify_org(org)
            if len(slug) < 5 or len(slug) > 28:
                continue
            dom = f"{slug}.com"
            if dom in seen_local or dom in known_doms or dom in bank_doms:
                continue
            seen_local.add(dom)
            probed_count += 1
            p = probe_domain(dom)
            if not p:
                continue
            fresh += 1
            addr = (item.get("addresses") or [{}])[0]
            city = (addr.get("city") or "").title()
            handle_candidate(org.title()[:100], dom, p, city, nstate, ntax.lower().replace(" ", "_"), "bdg-medical-dental", "source_expander_npi")
        if record_bucket_result(buckets, key, fresh):
            newly_saturated.append(key)

    # === 3. Next Public Socrata Open-Data Contractor / Business License Feed (0 Brave, 0 API key) ===
    s_idx = int(st.get("socrata_idx", 0))
    feed_id, feed_label, feed_url, feed_state, feed_camp, feed_cat = SOCRATA_FEEDS[s_idx % len(SOCRATA_FEEDS)]
    s_offset = (s_idx // len(SOCRATA_FEEDS)) * 35 % 3500
    st["socrata_idx"] = s_idx + 1
    s_key = f"socrata|{feed_id}|{s_offset}"
    if is_bucket_cooled_down(buckets, s_key):
        tested_labels.append(f"{feed_label} (@{s_offset})")
        rows = query_socrata_businesses(feed_id, feed_url, s_offset)
        fresh = 0
        seen_local = set()
        for row in rows:
            raw_name = (
                row.get("doing_business_as_name")
                or row.get("business_name")
                or row.get("current_entity_name")
                or row.get("legal_name")
                or ""
            ).strip()
            slug = slugify_org(raw_name)
            if len(slug) < 5 or len(slug) > 28:
                continue
            dom = f"{slug}.com"
            if dom in seen_local or dom in known_doms or dom in bank_doms:
                continue
            seen_local.add(dom)
            probed_count += 1
            p = probe_domain(dom)
            if not p:
                continue
            fresh += 1
            city = (row.get("city") or row.get("dos_process_city") or row.get("business_county") or "").strip().title()
            rstate = (row.get("state") or row.get("dos_process_state") or feed_state).strip().upper()[:2]
            handle_candidate(raw_name.title()[:100], dom, p, city, rstate, feed_cat, feed_camp, f"source_expander_{feed_id}")
        if record_bucket_result(buckets, s_key, fresh):
            newly_saturated.append(s_key)

    # === 3b. USASpending Federal Small Contractors ($25k-$500k US awards, 0 API key) ===
    usa_page = (int(st.get("usa_page", 1)) - 1) % 100 + 1
    st["usa_page"] = usa_page + 1
    u_key = f"usaspending|p{usa_page}"
    if is_bucket_cooled_down(buckets, u_key):
        tested_labels.append(f"USASpending (p{usa_page})")
        u_rows = query_usaspending_contractors(usa_page)
        fresh = 0
        seen_local = set()
        for row in u_rows:
            raw_name = str(row.get("Recipient Name") or "").strip()
            slug = slugify_org(raw_name)
            if len(slug) < 5 or len(slug) > 28:
                continue
            dom = f"{slug}.com"
            if dom in seen_local or dom in known_doms or dom in bank_doms:
                continue
            seen_local.add(dom)
            probed_count += 1
            p = probe_domain(dom)
            if not p:
                continue
            fresh += 1
            ustate = str(row.get("Place of Performance State Code") or "US").strip().upper()[:2]
            handle_candidate(raw_name.title()[:100], dom, p, "", ustate, "federal_contractor", "bdg-us-industrial", "source_expander_usaspending")
        if record_bucket_result(buckets, u_key, fresh):
            newly_saturated.append(u_key)

    # === 4. Google Places API (New) — hard-capped inside $200/mo free tier ===
    places_day_used = int((places_q.get("by_day") or {}).get(today_key, 0))
    places_mo_used = int(places_q.get("used", 0))
    if places_key and places_day_used < PLACES_DAILY_CAP and places_mo_used < PLACES_MONTHLY_CAP:
        p_total = len(PLACES_CITIES) * len(PLACES_QUERIES)
        for _ in range(min(PLACES_RUN_MAX, PLACES_DAILY_CAP - places_day_used, PLACES_MONTHLY_CAP - places_mo_used)):
            p_idx = int(st.get("places_idx", 0)) % p_total
            st["places_idx"] = p_idx + 1
            pcity = PLACES_CITIES[p_idx % len(PLACES_CITIES)]
            pq_txt, pcamp, pcat = PLACES_QUERIES[(p_idx // len(PLACES_CITIES)) % len(PLACES_QUERIES)]
            p_key = f"places|{pcity}|{pcat}"
            if not is_bucket_cooled_down(buckets, p_key):
                continue
            tested_labels.append(f"Places `{pcity}` ({pcat})")
            places_items = query_google_places(places_key, f"{pq_txt} in {pcity}")
            places_used_this_run += 1
            places_q["used"] = int(places_q.get("used", 0)) + 1
            places_q.setdefault("by_day", {})[today_key] = int(places_q.get("by_day", {}).get(today_key, 0)) + 1
            fresh = 0
            seen_local = set()
            city_only, state_only = [x.strip() for x in pcity.split(",", 1)]
            for pl in places_items:
                dom = root_domain_from_url(pl.get("websiteUri") or "")
                if not dom or dom in seen_local or dom in known_doms or dom in bank_doms:
                    continue
                seen_local.add(dom)
                fresh += 1
                probed_count += 1
                p = probe_domain(dom)
                if not p:
                    continue
                disp = ((pl.get("displayName") or {}).get("text") or dom).strip()[:100]
                handle_candidate(disp, dom, p, city_only, state_only, pcat, pcamp, "source_expander_places")
            if record_bucket_result(buckets, p_key, fresh):
                newly_saturated.append(p_key)

    upserted_n = 0
    banked_n = 0
    if not args.dry_run:
        if upserted_leads:
            try:
                upserted_n = upsert_leads(hub_url, token, upserted_leads)
            except Exception as e:
                print(f"upsert warning: {e}", file=sys.stderr)
        banked_n = append_to_pi5_bank(banked_leads)
        if brave_used_this_run > 0:
            save_brave_quota(brave_q)
        if places_used_this_run > 0:
            save_places_quota(places_q)
        st["runs"] = int(st.get("runs", 0)) + 1
        st["total_upserted"] = int(st.get("total_upserted", 0)) + upserted_n
        st["total_banked"] = len(bank_doms)
        save_state(st)

    total_bank_now = len(bank_doms)
    saturated_total = sum(1 for v in buckets.values() if v.get("cooldown_until"))
    duration_ms = int((time.time() - t0) * 1000)
    tested_short = ", ".join(
        t.replace("OSM `", "").replace("CMS NPI `", "NPI ").replace("`", "")
        for t in tested_labels
    )
    summary = (
        f"{tested_short} · Probed {probed_count} ({contact_hits} /contact, {brave_email_hits} Brave)"
        f" · +{upserted_n} qualified · +{banked_n} banked ({total_bank_now} in Pi 5 bank)"
        f" · Brave {brave_used_this_run}/{brave_allowance} ({brave_remaining_month} mo left)"
    )
    print(f"OK: {summary}")

    if not args.dry_run:
        try:
            report_run(
                "pi-source-expander",
                "success",
                duration_ms,
                summary,
                name="Source & Query Expander",
                runtime="bootpie_cron",
                category="leads",
                schedule="Hourly (:45)",
                expected_interval_min=90,
            )
        except Exception:
            pass

        # Signal-rich #bdg posting: post when leads found/banked, buckets retired, or every 4th run heartbeat
        should_post = (upserted_n > 0 or banked_n > 0 or len(newly_saturated) > 0 or (st["runs"] % 4 == 0))
        if not args.no_slack and should_post:
            sat_note = f"\n• *Retired (30d cooldown):* {', '.join(newly_saturated)}" if newly_saturated else ""
            msg = (
                f":compass: *Source Expander Update* (`pi-source-expander` · run #{st['runs']})\n"
                f"• *Buckets:* {', '.join(tested_labels)}\n"
                f"• *Probed:* {probed_count} | `/contact` hits: {contact_hits} | Brave email hits: {brave_email_hits}\n"
                f"• *Qualified → Cakeboot:* {upserted_n} | *Banked for Pi 5:* +{banked_n} (**{total_bank_now}** total)\n"
                f"• *Brave budget:* `{brave_used_this_run}/{brave_allowance}` this run (`{brave_remaining_month}` left in month · dynamic alloc `{brave_daily_alloc}/day`){sat_note}"
            )
            post_slack(webhook, msg)


if __name__ == "__main__":
    main()
