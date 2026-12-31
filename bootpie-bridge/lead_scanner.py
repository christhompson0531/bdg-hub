#!/usr/bin/env python3
"""
BDG Hub v2 — $0/mo Local-to-Global Lead Discovery, Form-Only Email Enricher & 6-Point Website Auditor
Runs on Raspberry Pi (bootpie) via n8n (2x/day) or on-demand.

Upgrades (2026-12-13):
  - Loads 100% of existing domains, blocklist & DNC guardrails via GET /api/leads/scout-state (fixes 200-lead cap)
  - Hard monthly Brave Search API quota ledger (.brave_quota.json) capped at 995/1,000 free monthly queries ($0 overage)
  - Dynamic self-pacing per-run query budget across remaining runs in the UTC billing month
  - Automatic Brave Email Enrichment for form-only qualified leads (converts form-only -> 1-click Brevo email leads)
  - Persistent cursor (.lead_scout_cursor.json) across 24 SMB verticals & D1-valid rings: local -> state -> national -> global
"""
import argparse
import calendar
import concurrent.futures
import datetime
import json
import math
import os
import re
import socket
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

ENV_PATH = os.environ.get("BDG_HUB_ENV", "/home/chris/.config/bootstrap/bdg-hub.env")
BRAVE_KEY_PATH = os.environ.get("BDG_BRAVE_KEY_PATH", "/home/chris/.config/bootstrap/brave.key")
QUOTA_STATE_PATH = os.environ.get("BDG_BRAVE_QUOTA_PATH", "/home/chris/bdg-bridge/.brave_quota.json")
CURSOR_STATE_PATH = os.environ.get("BDG_SCOUT_CURSOR_PATH", "/home/chris/bdg-bridge/.lead_scout_cursor.json")

# Hard monthly ceiling strictly below Brave's 1,000/month ($5.00) free credit -> $0.00 guaranteed bill
DEFAULT_MONTHLY_BRAVE_CAP = 995

env = dict(line.strip().split("=", 1) for line in open(ENV_PATH) if "=" in line and not line.startswith("#"))
HUB_URL = env["BDG_HUB_URL"].strip("\"'").rstrip("/")
TOKEN = env["BDG_HUB_API_TOKEN"].strip("\"'")

NOW_UTC = datetime.datetime.now(datetime.timezone.utc)
CURRENT_YEAR = NOW_UTC.year

# Geo bounding boxes for OSM fallback (keyed by D1-valid geo_ring values)
GEO_RINGS = {
    "local": ("37.18,-122.12,37.45,-121.72", "San Jose / Silicon Valley", "CA", "US"),
    "state": ("37.10,-122.55,38.05,-121.65", "California", "CA", "US"),
    "national": ("30.15,-97.95,30.45,-97.55", "United States", "TX", "US"),
    "global": ("49.19,-123.27,49.32,-123.02", "International", "BC", "CA"),
}

# Each city entry: (city_name, state_or_region, country_code, search_suffix)
RING_LOCATIONS = {
    "local": [
        ("San Jose", "CA", "US", "San Jose CA"),
        ("Santa Clara", "CA", "US", "Santa Clara CA"),
        ("Sunnyvale", "CA", "US", "Sunnyvale CA"),
        ("Mountain View", "CA", "US", "Mountain View CA"),
        ("Palo Alto", "CA", "US", "Palo Alto CA"),
        ("Campbell", "CA", "US", "Campbell CA"),
        ("Los Gatos", "CA", "US", "Los Gatos CA"),
        ("Cupertino", "CA", "US", "Cupertino CA"),
        ("Milpitas", "CA", "US", "Milpitas CA"),
        ("Saratoga", "CA", "US", "Saratoga CA"),
        ("Morgan Hill", "CA", "US", "Morgan Hill CA"),
        ("Fremont", "CA", "US", "Fremont CA"),
        ("Redwood City", "CA", "US", "Redwood City CA"),
        ("San Mateo", "CA", "US", "San Mateo CA"),
    ],
    "state": [
        ("Oakland", "CA", "US", "Oakland CA"),
        ("Walnut Creek", "CA", "US", "Walnut Creek CA"),
        ("Pleasanton", "CA", "US", "Pleasanton CA"),
        ("Berkeley", "CA", "US", "Berkeley CA"),
        ("San Rafael", "CA", "US", "San Rafael Marin CA"),
        ("Santa Cruz", "CA", "US", "Santa Cruz CA"),
        ("Monterey", "CA", "US", "Monterey CA"),
        ("Sacramento", "CA", "US", "Sacramento CA"),
        ("San Diego", "CA", "US", "San Diego CA"),
        ("Irvine", "CA", "US", "Irvine CA"),
        ("Pasadena", "CA", "US", "Pasadena CA"),
        ("Santa Barbara", "CA", "US", "Santa Barbara CA"),
        ("Newport Beach", "CA", "US", "Newport Beach CA"),
        ("San Luis Obispo", "CA", "US", "San Luis Obispo CA"),
    ],
    "national": [
        ("Austin", "TX", "US", "Austin TX"),
        ("Bellevue", "WA", "US", "Bellevue WA"),
        ("Seattle", "WA", "US", "Seattle WA"),
        ("Scottsdale", "AZ", "US", "Scottsdale AZ"),
        ("Denver", "CO", "US", "Denver CO"),
        ("Boulder", "CO", "US", "Boulder CO"),
        ("Dallas", "TX", "US", "Dallas TX"),
        ("Nashville", "TN", "US", "Nashville TN"),
        ("Raleigh", "NC", "US", "Raleigh NC"),
        ("Miami", "FL", "US", "Miami FL"),
        ("Boston", "MA", "US", "Boston MA"),
        ("Charlotte", "NC", "US", "Charlotte NC"),
    ],
    "heartland": [
        ("Boise", "ID", "US", "Boise ID"),
        ("Spokane", "WA", "US", "Spokane WA"),
        ("Missoula", "MT", "US", "Missoula MT"),
        ("Fort Collins", "CO", "US", "Fort Collins CO"),
        ("Bend", "OR", "US", "Bend OR"),
        ("St. George", "UT", "US", "St. George UT"),
        ("Madison", "WI", "US", "Madison WI"),
        ("Des Moines", "IA", "US", "Des Moines IA"),
        ("Omaha", "NE", "US", "Omaha NE"),
        ("Grand Rapids", "MI", "US", "Grand Rapids MI"),
        ("Sioux Falls", "SD", "US", "Sioux Falls SD"),
        ("Fargo", "ND", "US", "Fargo ND"),
        ("Lexington", "KY", "US", "Lexington KY"),
        ("Fort Wayne", "IN", "US", "Fort Wayne IN"),
        ("Greenville", "SC", "US", "Greenville SC"),
        ("Chattanooga", "TN", "US", "Chattanooga TN"),
        ("Huntsville", "AL", "US", "Huntsville AL"),
        ("Savannah", "GA", "US", "Savannah GA"),
        ("Roanoke", "VA", "US", "Roanoke VA"),
        ("Wilmington", "NC", "US", "Wilmington NC"),
        ("Portland", "ME", "US", "Portland ME"),
        ("Burlington", "VT", "US", "Burlington VT"),
        ("Portsmouth", "NH", "US", "Portsmouth NH"),
        ("Lancaster", "PA", "US", "Lancaster PA"),
    ],
    "industrial": [
        ("Akron", "OH", "US", "Akron OH"),
        ("Toledo", "OH", "US", "Toledo OH"),
        ("Dayton", "OH", "US", "Dayton OH"),
        ("Waukesha", "WI", "US", "Waukesha WI"),
        ("Green Bay", "WI", "US", "Green Bay WI"),
        ("Rockford", "IL", "US", "Rockford IL"),
        ("Peoria", "IL", "US", "Peoria IL"),
        ("Elkhart", "IN", "US", "Elkhart IN"),
        ("South Bend", "IN", "US", "South Bend IN"),
        ("Kalamazoo", "MI", "US", "Kalamazoo MI"),
        ("Erie", "PA", "US", "Erie PA"),
        ("York", "PA", "US", "York PA"),
        ("Wichita", "KS", "US", "Wichita KS"),
        ("Tulsa", "OK", "US", "Tulsa OK"),
        ("Cedar Rapids", "IA", "US", "Cedar Rapids IA"),
        ("Knoxville", "TN", "US", "Knoxville TN"),
        ("Birmingham", "AL", "US", "Birmingham AL"),
        ("Louisville", "KY", "US", "Louisville KY"),
    ],
    "global": [
        ("Vancouver", "BC", "CA", "Vancouver BC Canada"),
        ("Toronto", "ON", "CA", "Toronto ON Canada"),
        ("Calgary", "AB", "CA", "Calgary AB Canada"),
        ("London", "UK", "GB", "London UK"),
        ("Manchester", "UK", "GB", "Manchester UK"),
        ("Sydney", "NSW", "AU", "Sydney Australia"),
        ("Melbourne", "VIC", "AU", "Melbourne Australia"),
        ("Auckland", "NZ", "NZ", "Auckland New Zealand"),
    ],
}

BRAVE_VERTICALS = [
    ("plumber", "plumber"),
    ("hvac air conditioning repair", "hvac"),
    ("roofing contractor", "roofing"),
    ("family cosmetic dentist", "dentist"),
    ("veterinary animal hospital", "veterinary"),
    ("independent auto repair shop", "car_repair"),
    ("licensed electrician contractor", "electrician"),
    ("kitchen bath remodeling contractor", "remodeling"),
    ("hardwood flooring contractor", "flooring"),
    ("chiropractor clinic", "chiropractor"),
    ("optometrist eye care clinic", "optometrist"),
    ("cpa tax accounting firm", "accountant"),
    ("family law estate planning attorney", "lawyer"),
    ("med spa dermatology clinic", "clinic"),
    ("orthodontist dental clinic", "orthodontist"),
    ("commercial property management", "property_management"),
    ("solar panel installer contractor", "solar"),
    ("custom home builder general contractor", "builder"),
    ("physical therapy clinic", "clinic"),
    ("landscaping tree service contractor", "landscaping"),
    ("cnc machine shop precision manufacturing", "manufacturing"),
    ("auto glass window repair", "glass"),
    ("commercial locksmith security", "locksmith"),
    ("architecture structural engineering firm", "architect"),
]

INDUSTRIAL_VERTICALS = [
    ("cnc machine shop precision machining", "manufacturing"),
    ("custom metal fabrication welding shop", "manufacturing"),
    ("tool and die stamping shop", "manufacturing"),
    ("sheet metal fabrication laser cutting", "manufacturing"),
    ("hydraulic cylinder pump repair shop", "industrial_repair"),
    ("industrial electric motor repair rewinding", "industrial_repair"),
    ("powder coating metal finishing shop", "manufacturing"),
    ("plastic injection molding manufacturer", "manufacturing"),
    ("industrial automation controls integrator", "industrial_automation"),
    ("commercial refrigeration mechanical contractor", "industrial_hvac"),
    ("custom steel fabrication structural", "manufacturing"),
    ("precision grinding swiss machining", "manufacturing"),
]

SCR_DEALER_VERTICALS = [
    ("car audio stereo installation shop", "auto_audio"),
    ("european auto repair specialist", "auto_specialist"),
    ("classic car restoration shop", "auto_restoration"),
    ("independent used car dealership", "auto_dealer"),
    ("rv camper service repair center", "rv_service"),
    ("marine boat electronics repair", "marine_repair"),
]

EXCLUDED_TLDS = (".gov", ".edu", ".mil", ".org", ".gov.uk", ".ac.uk", ".gov.au", ".gc.ca")
AGENCY_KEYWORDS = (
    "seo", "digitalmarketing", "webdesign", "webdev", "marketingagency",
    "creativeagency", "brandingagency", "socialmedia", "designstudio", "mediagroup",
)
CHAIN_DOMAINS = {
    "walmart.com", "target.com", "homedepot.com", "lowes.com", "costco.com",
    "starbucks.com", "mcdonalds.com", "subway.com", "cvs.com", "walgreens.com",
    "safeway.com", "traderjoes.com", "wholefoodsmarket.com", "chevron.com", "shell.com",
    "valvoline.com", "jiffylube.com", "firestonecompleteautocare.com", "pepboys.com", "fixauto.com",
    "autozone.com", "oreillyauto.com", "napaonline.com", "ups.com", "fedex.com",
    "usps.com", "chase.com", "wellsfargo.com", "bankofamerica.com", "citibank.com",
    "att.com", "verizon.com", "t-mobile.com", "comcast.com", "xfinity.com",
    "kaiserpermanente.org", "sutterhealth.org", "stanfordhealthcare.org", "yelp.com",
    "yelp.ca", "yelp.co.uk", "facebook.com", "instagram.com", "linkedin.com",
    "twitter.com", "x.com", "youtube.com", "tiktok.com", "google.com",
    "sites.google.com", "wixsite.com", "blogspot.com", "wordpress.com", "linktr.ee",
    "square.site", "toasttab.com", "doordash.com", "ubereats.com", "grubhub.com",
    "opentable.com", "vagaro.com", "mindbodyonline.com", "fresha.com", "booksy.com",
    "zocdoc.com", "healthgrades.com", "webmd.com", "avvo.com", "justia.com",
    "findlaw.com", "martindale.com", "expertise.com", "bark.com", "birdeye.com",
    "threebestrated.com", "porch.com", "buildzoom.com", "homeadvisor.com",
    "realtor.com", "zillow.com", "redfin.com", "compass.com", "kw.com",
    "coldwellbanker.com", "sothebysrealty.com", "cbre.com", "marriott.com",
    "hilton.com", "ihg.com", "hyatt.com", "bestwestern.com", "wyndhamhotels.com",
    "hertz.com", "enterprise.com", "avis.com", "uhaul.com", "publicstorage.com",
    "extraspace.com", "cubesmart.com", "24hourfitness.com", "orangetheory.com",
    "planetfitness.com", "anytimefitness.com", "petco.com", "petsmart.com",
    "banfield.com", "vca.com", "vcahospitals.com", "aspen-dental.com",
    "western-dental.com", "westerndental.com", "lenscrafters.com", "pearle-vision.com",
    "pearlevision.com", "hrblock.com", "jacksonhewitt.com", "edwardjones.com",
    "statefarm.com", "allstate.com", "farmers.com", "geico.com", "progressive.com",
    "libertymutual.com", "aaa.com", "calstate.aaa.com", "chamberofcommerce.com",
    "manta.com", "superpages.com", "dexknows.com", "citysearch.com", "tripadvisor.com",
    "trustpilot.com", "glassdoor.com", "reddit.com", "quora.com", "medium.com",
}
JUNK_EMAIL_DOMAINS = {
    "example.com", "sentry.io", "sentry.wixpress.com", "sentry-next.wixpress.com",
    "wixpress.com", "wix.com", "squarespace.com", "wordpress.org", "w3.org",
    "schema.org", "googleapis.com", "googleusercontent.com", "cloudflare.com",
    "gravatar.com", "godaddy.com", "namecheap.com", "domain.com", "email.com",
    "yoursite.com", "yourdomain.com", "company.com", "test.com", "latofonts.com",
    "fontawesome.com", "bootstrap.com",
}
JUNK_EMAILS = {
    "impallari@gmail.com", "micah@micahrich.com", "contact@sansoxygen.com",
    "hello@rfuenzalida.com", "mymail@mailservice.com", "xe.iaso@techaro.lol",
    "info@weomedia.com",
}
HIGH_VALUE_CATS = (
    "contractor", "plumber", "hvac", "electrician", "roofer", "roofing", "builder",
    "construction", "dentist", "clinic", "veterinary", "doctor", "lawyer", "attorney",
    "accountant", "cpa", "car_repair", "auto", "manufacturing", "machinist", "welder",
    "landscap", "solar", "remodel", "kitchen", "flooring", "glass", "locksmith",
    "chiropractor", "optician", "optometrist", "orthodontist", "architect", "engineer",
    "property_management",
)


def api(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/json", "User-Agent": "BDG-LeadScout/3.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{HUB_URL}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode())


def load_json_state(path, default_factory):
    if os.path.exists(path):
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            pass
    return default_factory()


def save_json_state(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=2)
    os.replace(tmp, path)


class BraveQuotaLedger:
    """Tracks exact monthly Brave Search API queries and enforces a hard cap <= 995/month ($0 overage)."""

    def __init__(self, cap=DEFAULT_MONTHLY_BRAVE_CAP):
        self.month_key = NOW_UTC.strftime("%Y-%m")
        self.today_key = NOW_UTC.strftime("%Y-%m-%d")
        self.cap = cap
        state = load_json_state(QUOTA_STATE_PATH, lambda: {})
        if state.get("month") != self.month_key:
            # Seed 2026-12 at 70 to account for Dec 7-13 pre-ledger runs; future months start cleanly at 0
            initial_used = 70 if self.month_key == "2026-12" else 0
            state = {"month": self.month_key, "used": initial_used, "cap": cap, "by_day": {}}
        state["cap"] = cap
        self.state = state
        save_json_state(QUOTA_STATE_PATH, self.state)

    @property
    def used(self):
        return int(self.state.get("used", 0))

    @property
    def remaining(self):
        return max(0, self.cap - self.used)

    def compute_run_budget(self, runs_per_day=2, override=None):
        if override is not None and override > 0:
            return min(override, self.remaining)
        if self.remaining <= 0:
            return 0
        days_in_month = calendar.monthrange(NOW_UTC.year, NOW_UTC.month)[1]
        days_left = max(1, days_in_month - NOW_UTC.day + 1)
        runs_left = max(1, days_left * runs_per_day)
        paced = math.ceil(self.remaining / runs_left)
        return min(self.remaining, max(8, min(28, paced)))

    def search(self, api_key, query, count=20):
        if self.remaining <= 0:
            return []
        url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode({"q": query, "count": count})
        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json",
                "X-Subscription-Token": api_key,
                "User-Agent": "BDG-LeadScout/3.0",
            },
        )
        self.state["used"] = self.used + 1
        by_day = self.state.setdefault("by_day", {})
        by_day[self.today_key] = int(by_day.get(self.today_key, 0)) + 1
        save_json_state(QUOTA_STATE_PATH, self.state)

        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode())
        time.sleep(0.25)
        return (data.get("web") or {}).get("results") or []


def extract_root_domain(url_or_dom):
    s = (url_or_dom or "").strip().lower()
    if not s:
        return ""
    if "://" not in s:
        s = "https://" + s
    try:
        host = urllib.parse.urlparse(s).hostname or ""
    except Exception:
        return ""
    host = host.strip(".").lower()
    if host.startswith("www."):
        host = host[4:]
    parts = host.split(".")
    if len(parts) < 2:
        return ""
    if len(parts) >= 3 and parts[-2] in ("co", "com", "org", "net", "gov", "ac") and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def is_excluded_domain(root_dom, company=""):
    if not root_dom or "." not in root_dom:
        return True
    if any(root_dom.endswith(tld) for tld in EXCLUDED_TLDS):
        return True
    if root_dom in CHAIN_DOMAINS:
        return True
    compact = re.sub(r"[^a-z]", "", (root_dom + " " + company).lower())
    if any(kw in compact for kw in AGENCY_KEYWORDS):
        return True
    return False


def check_mx_valid(email_addr):
    if not email_addr or "@" not in email_addr:
        return False
    dom = email_addr.split("@", 1)[1].strip().lower()
    try:
        url = f"https://cloudflare-dns.com/dns-query?name={urllib.parse.quote(dom)}&type=MX"
        req = urllib.request.Request(url, headers={"Accept": "application/dns-json", "User-Agent": "BDG-LeadScout/3.0"})
        with urllib.request.urlopen(req, timeout=6) as r:
            d = json.loads(r.read().decode())
            return bool(d.get("Answer"))
    except Exception:
        return False


def check_tls_direct(domain):
    ctx = ssl.create_default_context()
    for host in (domain, f"www.{domain}"):
        try:
            with socket.create_connection((host, 443), timeout=7) as sock:
                with ctx.wrap_socket(sock, server_hostname=host) as ssock:
                    cert = ssock.getpeercert()
                    not_after = cert.get("notAfter")
                    if not_after:
                        dt = datetime.datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=datetime.timezone.utc)
                        days = (dt - datetime.datetime.now(datetime.timezone.utc)).days
                        if days < 0:
                            return {"ok": False, "code": "ssl_expired", "detail": f"SSL certificate expired on {dt.strftime('%Y-%m-%d')}"}
                        if days <= 14:
                            return {"ok": False, "code": "ssl_expiring", "detail": f"SSL certificate expires in {days} days ({dt.strftime('%Y-%m-%d')})"}
                    return {"ok": True, "host": host}
        except ssl.SSLCertVerificationError as e:
            err_l = str(e).lower()
            if "hostname mismatch" in err_l or "ip address mismatch" in err_l:
                msg = "SSL certificate mismatch — browsers show a security warning when visitors load the site"
            elif "expired" in err_l:
                msg = "Expired SSL certificate — browsers warn visitors before loading the site"
            elif "self-signed" in err_l or "self signed" in err_l:
                msg = "Self-signed SSL certificate — browsers show an untrusted security warning to visitors"
            else:
                msg = "Invalid SSL certificate — browsers show a security warning when visitors load the site"
            return {"ok": False, "code": "ssl_invalid", "detail": msg}
        except ssl.SSLError as e:
            return {"ok": False, "code": "ssl_error", "detail": "HTTPS/TLS handshake error — modern browsers may block or warn visitors"}
        except Exception:
            continue
    return {"ok": False, "code": "no_https", "detail": "HTTPS (port 443) unreachable"}


def fetch_url(url, timeout=10, method="GET", allow_insecure=False):
    ctx = ssl._create_unverified_context() if allow_insecure else ssl.create_default_context()
    req = urllib.request.Request(
        url,
        method=method,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
    )
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            ttfb_ms = int((time.monotonic() - t0) * 1000)
            body = r.read(200_000).decode("utf-8", errors="ignore") if method == "GET" else ""
            return {"status": r.status, "final_url": r.geturl(), "body": body, "ttfb_ms": ttfb_ms, "err": None}
    except urllib.error.HTTPError as e:
        return {"status": e.code, "final_url": url, "body": "", "ttfb_ms": int((time.monotonic() - t0) * 1000), "err": f"http_{e.code}"}
    except Exception as e:
        return {"status": 0, "final_url": url, "body": "", "ttfb_ms": None, "err": str(e)[:80]}


PLACEHOLDER_LOCAL_PARTS = {
    "noreply", "no-reply", "donotreply", "mailer-daemon", "postmaster", "abuse", "privacy", "webmaster-noreply",
    "doe", "jdoe", "johndoe", "john.doe", "janedoe", "jane.doe", "yourname", "your.name", "firstname", "lastname",
    "first.last", "name", "username", "user", "sample", "example", "test", "testing", "placeholder", "someone", "email",
}


def extract_emails(html_text, root_domain, dnc_emails=None):
    if not html_text:
        return []
    dnc_emails = dnc_emails or set()
    # Strip HTML input placeholder="..." values so placeholder examples like jdoe@domain.com are never mistaken for real contacts
    cleaned_html = re.sub(r'\bplaceholder\s*=\s*["\'][^"\']*["\']', " ", html_text, flags=re.I)
    decoded = cleaned_html.replace("&#64;", "@").replace("[at]", "@").replace("(at)", "@")
    raw = set(re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", decoded))
    clean = []
    for em in raw:
        em = em.strip().lower().strip(".")
        if em in dnc_emails or em in JUNK_EMAILS:
            continue
        local, _, dom = em.partition("@")
        if not local or not dom:
            continue
        if any(dom == jd or dom.endswith("." + jd) for jd in JUNK_EMAIL_DOMAINS):
            continue
        if dom.startswith("sentry.") or (re.fullmatch(r"[0-9a-f]{32}", local) and "sentry" in dom):
            continue
        if any(em.endswith(ext) for ext in (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js", ".woff", ".ttf")):
            continue
        if len(local) <= 1 or local in PLACEHOLDER_LOCAL_PARTS or local in {"first", "firstl", "firstlast", "flast", "first.last", "firstname", "last", "lastname", "doej", "jdoe", "johndoe", "janedoe", "jane", "john", "fname", "lname", "email", "name", "user", "example", "sample", "test"}:
            continue
        clean.append(em)
    clean.sort(
        key=lambda e: (
            0 if (e.endswith("@" + root_domain) or e.endswith("." + root_domain)) else 1,
            0 if e.split("@")[0] in ("info", "contact", "office", "hello", "admin", "sales", "service") else 1,
            e,
        )
    )
    return clean



def retry_hard_bounced_leads(api_key, ledger, cursor, bounced_rows, dnc_emails, max_queries=2):
    """Try finding an alternate non-bounced email for high-score leads whose first email hard-bounced."""
    if not bounced_rows:
        return {"attempted": 0, "retried": 0}
    attempted_ids = set(cursor.get("bounce_retry_ids") or [])
    attempted = 0
    retried = 0
    for row in bounced_rows:
        if attempted >= max_queries:
            break
        lid = int(row["id"])
        root = str(row.get("root_domain") or "").strip().lower()
        bounced = str(row.get("bounced_email") or "").strip().lower()
        if not root or lid in attempted_ids:
            continue
        attempted += 1
        attempted_ids.add(lid)
        skip_emails = set(dnc_emails) | ({bounced} if bounced else set())
        found = []
        for u in [f"https://{root}/contact", f"https://{root}/about", f"https://{root}/"]:
            page = fetch_url(u, timeout=7, allow_insecure=True)
            if page.get("body"):
                for em in extract_emails(page["body"], root, dnc_emails=skip_emails):
                    if (em.endswith("@" + root) or em.endswith("." + root)) and em.lower() not in skip_emails:
                        found.append(em)
            if found:
                break
        if not found and api_key and ledger.remaining > 0:
            try:
                results = ledger.search(api_key, f"\"{root}\" (\"@{root}\" OR \"email\")", count=8)
                blob = " ".join(str(x.get("title") or "") + " " + str(x.get("description") or "") for x in results)
                for em in extract_emails(blob, root, dnc_emails=skip_emails):
                    if (em.endswith("@" + root) or em.endswith("." + root)) and em.lower() not in skip_emails:
                        found.append(em)
            except Exception:
                pass
        if found and check_mx_valid(found):
            try:
                api("POST", "/api/leads/upsert", {"leads": [{"campaign": row.get("campaign") or "bdg-local", "root_domain": root, "contact_email": found[0], "retry_secondary_email": True}]})
                retried += 1
                print(f"[INFO] Secondary email queued for {root}: {found[0]} (replaced bounced {bounced})", flush=True)
            except Exception as e:
                print(f"[WARN] Secondary email upsert failed for {root}: {e}", flush=True)
    cursor["bounce_retry_ids"] = sorted(attempted_ids)[-500:]
    return {"attempted": attempted, "retried": retried}


def enrich_form_only_leads(api_key, ledger, cursor, form_only_rows, dnc_emails, max_queries=4):
    """Spend up to max_queries Brave searches per run finding public owner/office emails for form-only qualified leads."""
    if not api_key or max_queries <= 0 or ledger.remaining <= 0 or not form_only_rows:
        return {"attempted": 0, "enriched": 0}

    attempted_ids = set(cursor.get("enriched_attempted_ids") or [])
    attempted = 0
    enriched = 0

    for row in form_only_rows:
        if attempted >= max_queries or ledger.remaining <= 0:
            break
        lid = int(row["id"])
        root = str(row.get("root_domain") or "").strip().lower()
        if not root or lid in attempted_ids:
            continue

        attempted += 1
        attempted_ids.add(lid)
        q = f'"{root}" ("@{root}" OR "email" OR "contact")'
        try:
            results = ledger.search(api_key, q, count=10)
        except Exception as e:
            print(f"[WARN] Brave enrichment query failed for {root}: {e}", flush=True)
            continue

        blob_parts = []
        extra_urls = []
        for item in results:
            blob_parts.append(str(item.get("title") or ""))
            blob_parts.append(str(item.get("description") or ""))
            for s in item.get("extra_snippets") or []:
                blob_parts.append(str(s))
            u = str(item.get("url") or "")
            if extract_root_domain(u) == root and len(extra_urls) < 3:
                extra_urls.append(u)

        emails = extract_emails(" ".join(blob_parts), root, dnc_emails=dnc_emails)
        # Only accept emails matching the business domain or clearly extracted from their own pages
        own_emails = [e for e in emails if e.endswith("@" + root) or e.endswith("." + root)]

        if not own_emails:
            for u in extra_urls + [f"https://{root}/about", f"https://{root}/about-us", f"https://{root}/privacy-policy"]:
                page = fetch_url(u, timeout=7, allow_insecure=True)
                if page["body"]:
                    page_emails = extract_emails(page["body"], root, dnc_emails=dnc_emails)
                    if page_emails:
                        own_emails = page_emails
                        break

        chosen = ""
        for candidate_em in own_emails:
            if check_mx_valid(candidate_em):
                chosen = candidate_em
                break

        if chosen:
            try:
                api("PATCH", f"/api/leads/{lid}", {"contact_email": chosen, "mx_valid": True})
                enriched += 1
                print(f"[ENRICHED] Lead #{lid} ({root}) -> {chosen} (MX verified!)", flush=True)
            except Exception as e:
                print(f"[WARN] Failed patching enriched email for lead #{lid}: {e}", flush=True)

    cursor["enriched_attempted_ids"] = sorted(list(attempted_ids))[-1000:]
    return {"attempted": attempted, "enriched": enriched}


def discover_brave_leads_progressive(api_key, ledger, cursor, campaign, start_ring, query_budget, target_candidates, skip_domains):
    """
    Uses persistent cursor across local -> state -> national -> global rings so every run explores
    fresh vertical x city pairs and naturally expands outward as local niches saturate.
    """
    if not api_key or query_budget <= 0 or ledger.remaining <= 0:
        return [], {}

    if campaign == "scr-dealers":
        verticals = SCR_DEALER_VERTICALS
    elif campaign == "bdg-us-industrial":
        verticals = INDUSTRIAL_VERTICALS
    else:
        verticals = BRAVE_VERTICALS
    if start_ring == "industrial" or campaign == "bdg-us-industrial":
        ring_sequence = ["industrial"]
        ordered_rings = ["industrial"]
    elif start_ring == "heartland" or campaign == "bdg-usa-heartland":
        ring_sequence = ["heartland"]
        ordered_rings = ["heartland"]
    else:
        ring_sequence = ["local", "state", "national", "global"]
        if start_ring in ring_sequence:
            idx0 = ring_sequence.index(start_ring)
            ordered_rings = ring_sequence[idx0:] + ring_sequence[:idx0]
        else:
            ordered_rings = ring_sequence

    # Allocate ~60% of queries to primary ring (local), ~25% to state, ~15% to national/global, plus dynamic spillover
    ring_cursors = cursor.setdefault("rings", {})
    found = []
    seen = set()
    queries_by_ring = {}
    queries_used = 0

    # Build a weighted schedule of rings across query_budget slots
    slot_rings = []
    for i in range(query_budget):
        mod = i % 10
        if mod < 6:
            slot_rings.append(ordered_rings[0])
        elif mod < 8:
            slot_rings.append(ordered_rings[1 % len(ordered_rings)])
        elif mod < 9:
            slot_rings.append(ordered_rings[2 % len(ordered_rings)])
        else:
            slot_rings.append(ordered_rings[3 % len(ordered_rings)])

    low_yield_streak = 0
    ring_shift = 0

    for base_ring in slot_rings:
        if queries_used >= query_budget or ledger.remaining <= 0 or len(found) >= target_candidates:
            break

        # Auto-shift outward if current primary ring had 3 low-yield queries in a row
        eff_idx = (ring_sequence.index(base_ring) + ring_shift) % len(ring_sequence)
        ring_name = ring_sequence[eff_idx]
        locs = RING_LOCATIONS[ring_name]
        combo_total = len(verticals) * len(locs)

        pos = int(ring_cursors.get(f"{campaign}:{ring_name}", 0)) % combo_total
        v_idx = (pos // len(locs)) % len(verticals)
        c_idx = pos % len(locs)
        # Step by coprime stride so back-to-back queries vary both city and vertical
        stride = 7 if combo_total % 7 != 0 else 5
        ring_cursors[f"{campaign}:{ring_name}"] = (pos + stride) % combo_total

        v_query, v_cat = verticals[v_idx]
        city, state_code, country_code, loc_query = locs[c_idx]
        q = f"{v_query} {loc_query}"

        try:
            results = ledger.search(api_key, q, count=20)
            queries_used += 1
            queries_by_ring[ring_name] = queries_by_ring.get(ring_name, 0) + 1
        except Exception as e:
            print(f"[WARN] Brave search failed for {q!r}: {e}", flush=True)
            continue

        added_this_query = 0
        for item in results:
            u = item.get("url") or ""
            title = (item.get("title") or "").split("|")[0].split(" - ")[0].strip()
            root = extract_root_domain(u)
            if not root or root in seen or root in skip_domains or is_excluded_domain(root, title):
                continue
            parsed = urllib.parse.urlparse(u)
            path_low = (parsed.path or "").lower()
            if any(seg in path_low for seg in ("/blog/", "/news/", "/article/", "/top-10", "/best-", "/directory/", "/category/")):
                continue
            seen.add(root)
            added_this_query += 1
            found.append(
                {
                    "campaign": campaign,
                    "root_domain": root,
                    "company_name": (title[:80] if title else root),
                    "website_url": f"https://{root}",
                    "city": city,
                    "state": state_code,
                    "country": country_code,
                    "geo_ring": "national" if ring_name in ("heartland", "industrial") else ring_name,
                    "category": v_cat,
                    "source": "brave",
                    "seed_email": "",
                }
            )
            if len(found) >= target_candidates:
                break

        if added_this_query < 2 and ring_name == ordered_rings[0]:
            low_yield_streak += 1
            if low_yield_streak >= 3:
                ring_shift = min(3, ring_shift + 1)
                low_yield_streak = 0
        else:
            low_yield_streak = 0

    return found, queries_by_ring


OVERPASS_MIRRORS = [
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]


def query_overpass_with_failover(query, per_try_timeout=35):
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err = None
    for attempt in range(2):
        for mirror in OVERPASS_MIRRORS:
            try:
                req = urllib.request.Request(
                    mirror,
                    data=data,
                    headers={"User-Agent": "BDG-LeadScout/3.0 (info@bootstrapdigitalgroup.com)"},
                )
                with urllib.request.urlopen(req, timeout=per_try_timeout) as r:
                    return json.loads(r.read().decode())
            except Exception as e:
                last_err = f"{mirror}: {e}"
                time.sleep(2 + attempt * 3)
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


OSM_METRO_BBOXES = {
    "local": [
        ("37.20,-122.05,37.45,-121.75", "San Jose", "CA"),
        ("37.42,-122.25,37.65,-121.95", "Fremont / Palo Alto", "CA"),
        ("37.65,-122.35,37.90,-121.95", "Oakland / Walnut Creek", "CA"),
        ("37.35,-122.20,37.55,-121.95", "Sunnyvale / Mountain View", "CA"),
        ("38.45,-121.65,38.75,-121.25", "Sacramento", "CA"),
        ("36.65,-119.95,36.90,-119.65", "Fresno", "CA"),
        ("36.90,-122.15,37.10,-121.85", "Santa Cruz", "CA"),
    ],
    "national": [
        ("33.35,-112.25,33.65,-111.85", "Phoenix", "AZ"),
        ("39.60,-105.15,39.88,-104.80", "Denver", "CO"),
        ("30.18,-97.90,30.42,-97.62", "Austin", "TX"),
        ("32.70,-96.95,32.95,-96.65", "Dallas", "TX"),
        ("29.65,-95.55,29.90,-95.25", "Houston", "TX"),
        ("29.35,-98.65,29.58,-98.35", "San Antonio", "TX"),
        ("38.98,-94.75,39.20,-94.45", "Kansas City", "MO"),
        ("38.55,-90.40,38.75,-90.15", "St. Louis", "MO"),
        ("41.18,-96.15,41.35,-95.88", "Omaha", "NE"),
        ("44.88,-93.45,45.08,-93.10", "Minneapolis", "MN"),
        ("42.98,-88.08,43.15,-87.85", "Milwaukee", "WI"),
        ("39.68,-86.30,39.90,-86.02", "Indianapolis", "IN"),
        ("39.88,-83.15,40.12,-82.85", "Columbus", "OH"),
        ("36.08,-86.92,36.28,-86.62", "Nashville", "TN"),
        ("35.12,-80.98,35.35,-80.70", "Charlotte", "NC"),
        ("35.70,-78.78,35.92,-78.52", "Raleigh", "NC"),
        ("33.65,-84.52,33.90,-84.25", "Atlanta", "GA"),
        ("27.85,-82.60,28.10,-82.35", "Tampa", "FL"),
        ("28.45,-81.52,28.65,-81.25", "Orlando", "FL"),
        ("40.65,-112.05,40.88,-111.75", "Salt Lake City", "UT"),
        ("43.52,-116.38,43.72,-116.12", "Boise", "ID"),
        ("45.42,-122.80,45.62,-122.50", "Portland", "OR"),
        ("47.50,-122.45,47.72,-122.22", "Seattle", "WA"),
        ("36.05,-115.30,36.28,-115.02", "Las Vegas", "NV"),
        ("35.02,-106.75,35.22,-106.48", "Albuquerque", "NM"),
        ("35.38,-97.68,35.58,-97.38", "Oklahoma City", "OK"),
    ],
    "industrial": [
        ("42.25,-83.25,42.50,-82.90", "Detroit", "MI"),
        ("41.38,-81.82,41.60,-81.52", "Cleveland", "OH"),
        ("39.02,-84.65,39.25,-84.35", "Cincinnati", "OH"),
        ("40.35,-80.12,40.55,-79.82", "Pittsburgh", "PA"),
        ("42.82,-78.98,43.02,-78.72", "Buffalo", "NY"),
        ("38.15,-85.85,38.35,-85.55", "Louisville", "KY"),
        ("41.72,-87.85,41.95,-87.58", "Chicago", "IL"),
        ("39.88,-75.28,40.10,-75.02", "Philadelphia", "PA"),
        ("32.68,-97.45,32.88,-97.18", "Fort Worth", "TX"),
        ("36.08,-96.05,36.25,-95.78", "Tulsa", "OK"),
    ],
}
OSM_CURSOR_PATH = "/home/chris/bdg-bridge/.osm_metro_cursor.json"


def discover_osm_leads(geo_ring="local", limit=60):
    metros = OSM_METRO_BBOXES.get(geo_ring) or OSM_METRO_BBOXES["national"]
    cur = load_json_state(OSM_CURSOR_PATH, lambda: {})
    idx = int(cur.get(geo_ring, 0)) % len(metros)
    bbox, region_label, default_state = metros[idx]
    cur[geo_ring] = (idx + 1) % len(metros)
    save_json_state(OSM_CURSOR_PATH, cur)
    default_country = "US"
    print(f"[OSM] Rotating ring={geo_ring} metro={region_label}, {default_state} ({idx+1}/{len(metros)})", flush=True)

    sub_queries = [
        f'[out:json][timeout:25];(node["website"]["craft"]({bbox});way["website"]["craft"]({bbox});node["website"]["amenity"~"dentist|veterinary|clinic|doctors|pharmacy|optician"]({bbox}););out tags center {limit * 2};',
        f'[out:json][timeout:25];(node["website"]["office"~"company|lawyer|accountant|architect|engineer|construction|tax_advisor|financial|consulting|estate_agent|insurance"]({bbox});way["website"]["office"~"company|lawyer|accountant|architect|engineer|construction|tax_advisor|financial|consulting|estate_agent|insurance"]({bbox}););out tags center {limit * 2};',
        f'[out:json][timeout:25];(node["website"]["shop"~"car_repair|hairdresser|beauty|furniture|hardware|bakery|bicycle|florist|jewelry|optician|pet|tailor"]({bbox}););out tags center {limit * 2};',
    ]
    all_elements = []
    for sq in sub_queries:
        try:
            res = query_overpass_with_failover(sq)
            all_elements.extend(res.get("elements", []))
        except Exception as e:
            print(f"[WARN] OSM fallback sub-query skipped: {e}", flush=True)
        time.sleep(1.2)

    found = []
    seen = set()
    for el in all_elements:
        tags = el.get("tags") or {}
        website = tags.get("website") or tags.get("contact:website") or ""
        name = tags.get("name") or ""
        root = extract_root_domain(website)
        if not root or root in seen or is_excluded_domain(root, name):
            continue
        seen.add(root)
        cat = tags.get("craft") or tags.get("office") or tags.get("shop") or tags.get("amenity") or "business"
        city = tags.get("addr:city") or region_label
        state = tags.get("addr:state") or default_state
        email_seed = tags.get("email") or tags.get("contact:email") or ""
        found.append(
            {
                "root_domain": root,
                "company_name": name or root,
                "website_url": website if website.startswith("http") else f"https://{root}",
                "city": city,
                "state": state,
                "country": default_country,
                "geo_ring": geo_ring if geo_ring in GEO_RINGS else "local",
                "category": cat.replace("_", " "),
                "source": "osm",
                "seed_email": email_seed,
            }
        )
        if len(found) >= limit:
            break
    return found


def audit_lead(candidate, dnc_emails=None):
    root = candidate["root_domain"]
    issues = []
    has_ssl_issue = False
    has_mobile_issue = False
    stale_year = None
    broken_links = 0

    tls = check_tls_direct(root)
    page = fetch_url(f"https://{root}/", timeout=10, allow_insecure=False)
    if page["status"] == 0:
        page = fetch_url(f"https://www.{root}/", timeout=10, allow_insecure=False)
    if page["status"] == 0 and not tls["ok"]:
        http_page = fetch_url(f"http://{root}/", timeout=10, allow_insecure=True)
        if http_page["status"] in (200, 301, 302):
            page = http_page
            has_ssl_issue = True
            issues.append({"code": tls["code"], "detail": tls["detail"] + " (site only works over insecure HTTP)"})
    elif not tls["ok"] and tls["code"] in ("ssl_expired", "ssl_invalid", "ssl_expiring"):
        insec = fetch_url(f"https://{root}/", timeout=10, allow_insecure=True)
        if insec["status"] in (200, 301, 302):
            page = insec
            has_ssl_issue = True
            issues.append({"code": tls["code"], "detail": tls["detail"]})
    else:
        http_check = fetch_url(f"http://{root}/", timeout=7, method="GET")
        if http_check["status"] == 200 and http_check["final_url"].startswith("http://"):
            has_ssl_issue = True
            issues.append({"code": "no_https_redirect", "detail": "HTTP version does not automatically redirect visitors to HTTPS"})

    if page["status"] == 0 or page["status"] == 403 or not page["body"]:
        return None

    html_body = page["body"]
    final_url = page["final_url"]
    ttfb_ms = page["ttfb_ms"]

    if not re.search(r'<meta[^>]+name=["\']viewport["\']', html_body, re.I):
        has_mobile_issue = True
        issues.append({"code": "no_mobile_viewport", "detail": "Missing mobile viewport configuration (not mobile-friendly)"})

    years = [int(y) for y in re.findall(r"(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})", html_body, re.I)]
    years = [y for y in years if 2005 <= y <= CURRENT_YEAR + 1]
    if years:
        max_y = max(years)
        if max_y <= CURRENT_YEAR - 2:
            stale_year = max_y
            issues.append({"code": "stale_copyright", "detail": f"Footer copyright year is outdated (© {max_y})"})

    if ttfb_ms and ttfb_ms > 2500:
        issues.append({"code": "slow_ttfb", "detail": f"Slow server response time ({ttfb_ms / 1000:.1f}s TTFB)"})

    # Smart cookie-consent check: only flag when real tracking/ad scripts load with no visible CMP/cookie banner
    _tracker_re = re.compile(
        r"(googletagmanager\.com/gtag|googletagmanager\.com/gtm\.js|google-analytics\.com/analytics\.js|connect\.facebook\.net/[^\s>]*fbevents\.js|\bfbq\(|hotjar\.com|js\.hs-scripts\.com|analytics\.tiktok\.com|snap\.licdn\.com/li\.lms-analytics|googlesyndication\.com)",
        re.I,
    )
    _cmp_re = re.compile(
        r"(cookieyes|onetrust|cookiebot|complianz|cmplz|borlabs-cookie|termly\.io|iubenda|quantcast\.mgr|usercentrics|didomi|cookie-law-info|gdpr-cookie|cookie-notice|cookieconsent|cookie-banner|cookienotice|cky-consent|wp-consent-api|moove_gdpr)",
        re.I,
    )
    if _tracker_re.search(html_body) and not _cmp_re.search(html_body):
        issues.append({"code": "missing_cookie_banner", "detail": "Tracking/analytics scripts detected with no visible cookie consent banner"})

    hrefs = re.findall(r'href=["\']([^"\'#]+)["\']', html_body, re.I)
    internal_urls = []
    contact_form_url = ""
    about_url = ""
    seen_u = set()
    for href in hrefs:
        if href.startswith(("mailto:", "tel:", "javascript:")):
            continue
        full = urllib.parse.urljoin(final_url, href)
        if extract_root_domain(full) != root:
            continue
        if any(full.lower().endswith(ext) for ext in (".jpg", ".jpeg", ".png", ".gif", ".svg", ".css", ".js", ".pdf", ".ico", ".xml", ".woff", ".woff2")):
            continue
        if full in seen_u or full.rstrip("/") == final_url.rstrip("/"):
            continue
        seen_u.add(full)
        if re.search(r"contact|quote|estimate|appointment|schedule", full, re.I) and not contact_form_url:
            contact_form_url = full
        if re.search(r"/about|/team|/our-team|/privacy", full, re.I) and not about_url:
            about_url = full
        internal_urls.append(full)

    broken_examples = []
    for u in internal_urls[:6]:
        r = fetch_url(u, timeout=6, method="HEAD", allow_insecure=has_ssl_issue)
        if r["status"] in (404, 410, 500, 502, 503):
            r2 = fetch_url(u, timeout=6, method="GET", allow_insecure=has_ssl_issue)
            if r2["status"] in (404, 410, 500, 502, 503):
                broken_links += 1
                broken_examples.append(f"{urllib.parse.urlparse(u).path or '/'} ({r2['status']})")
    if broken_links > 0:
        issues.append({"code": "broken_links", "detail": f"{broken_links} broken internal link(s): {', '.join(broken_examples[:2])}"})

    emails = []
    if candidate.get("seed_email"):
        emails.append(candidate["seed_email"].strip().lower())
    emails.extend(extract_emails(html_body, root, dnc_emails=dnc_emails))
    if not emails and contact_form_url:
        cpage = fetch_url(contact_form_url, timeout=8, allow_insecure=has_ssl_issue)
        if cpage["body"]:
            emails.extend(extract_emails(cpage["body"], root, dnc_emails=dnc_emails))
    if not emails and about_url:
        apage = fetch_url(about_url, timeout=7, allow_insecure=has_ssl_issue)
        if apage["body"]:
            emails.extend(extract_emails(apage["body"], root, dnc_emails=dnc_emails))
    if not contact_form_url and re.search(r"<form\b", html_body, re.I):
        contact_form_url = final_url

    contact_email = emails[0] if emails else ""
    mx_valid = check_mx_valid(contact_email) if contact_email else False

    try:
        from lead_scoring import compute_lead_score
        score = compute_lead_score(
            root_domain=root,
            contact_email=contact_email,
            contact_form_url=contact_form_url,
            mx_valid=mx_valid,
            category=candidate.get("category") or "",
            issues=issues,
            has_ssl_issue=bool(has_ssl_issue),
            has_mobile_issue=bool(has_mobile_issue),
            stale_copyright_year=stale_year,
            ttfb_ms=ttfb_ms,
            broken_links_count=broken_links,
        )
    except Exception:
        score = 45
        cat_low = (candidate.get("category") or "").lower()
        if any(k in cat_low for k in HIGH_VALUE_CATS):
            score += 20
        if contact_email and mx_valid:
            score += 10
        score = min(100, score + min(25, len(issues) * 10))

    company = candidate.get("company_name") or root
    if company == root:
        tm = re.search(r"<title[^>]*>(.*?)</title>", html_body, re.I | re.S)
        if tm:
            t_clean = re.sub(r"\s+", " ", tm.group(1)).strip()
            t_clean = re.split(r"\s*[|\-–—:]\s*", t_clean)[0].strip()
            if 2 < len(t_clean) < 55:
                company = t_clean

    ring_val = candidate.get("geo_ring", "local")
    if ring_val not in ("local", "state", "national", "global"):
        ring_val = "local"

    issue_bullets = "\n".join(f"• {it['detail']}" for it in issues[:3])
    city_phrase = (
        "in San Jose"
        if ring_val == "local"
        else "in the Bay Area, California"
    )
    first_name = (candidate.get("contact_name") or "").strip().split(" ")[0]
    def _clean_salutation(name_str, c_city, c_state):
        s = re.sub(r"\s+", " ", (name_str or "").strip())
        # Strip common title prefixes/separators
        s = re.sub(r"^(?:welcome\s+to|about|home\s*[-|:]?)\s+", "", s, flags=re.I)
        # Strip "in/for <City>, <State>" and trailing "and Surrounding Areas"
        s = re.sub(r"\s+(?:in|for|serving|of|near)\s+[A-Z][a-zA-Z.\s]+(?:,\s*[A-Z]{2})?(?:\s+and\s+surrounding\s+areas?)?\b.*$", "", s, flags=re.I)
        if c_city:
            s = re.sub(r"\b" + re.escape(c_city) + r"(?:,?\s*(?:" + re.escape(c_state or "") + r"|[A-Z]{2}))?\b", "", s, flags=re.I)
        if c_state and len(c_state) == 2:
            s = re.sub(r"(?:,\s*|\s+)" + re.escape(c_state) + r"\b", "", s)
        s = re.sub(r"\b\d{5}\b", "", s)
        s = re.sub(r"\s*[-–—|:,]+\s*$", "", s)
        s = re.sub(r"\s+", " ", s).strip()
        if not s or len(s) < 3 or s.lower() in ("home", "welcome", "homepage", "about", "contact", "index"):
            return ""
        return s

    clean_co = _clean_salutation(company, candidate.get("city", ""), candidate.get("state", ""))
    greeting = f"Hi {first_name}," if first_name else (f"Hi {clean_co} team," if clean_co else "Hi there,")
    draft_subject = f"Quick note on {root}"
    draft_body = (
        f"{greeting}\n\n"
        f"I'm Chris Thompson with Bootstrap Digital Group {city_phrase}. While checking business sites in your area, "
        f"I noticed a quick technical issue on {root} that could be costing you prospective clients:\n\n"
        f"{issue_bullets}\n\n"
        f"We modernize and fix these cleanly without needing a disruptive full rebuild — and we can also help with "
        f"small website changes or office automations (like QuickBooks syncing, automated invoicing/alerts, spam filtering, "
        f"and lead follow-ups) either hosted by us or set up to run right from a spare computer in your office.\n\n"
        f"Happy to send over a quick 2-minute summary of what we spotted or get that updated for you—just let me know!\n\n"
        f"Best,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com"
    ) if issues else ""

    return {
        "campaign": candidate.get("campaign", "bdg-local"),
        "root_domain": root,
        "company_name": company,
        "website_url": final_url,
        "city": candidate.get("city", ""),
        "state": candidate.get("state", ""),
        "country": candidate.get("country", "US"),
        "geo_ring": ring_val,
        "category": candidate.get("category", ""),
        "source": candidate.get("source", "brave"),
        "issues": issues,
        "issue_count": len(issues),
        "has_ssl_issue": has_ssl_issue,
        "has_mobile_issue": has_mobile_issue,
        "stale_copyright_year": stale_year,
        "broken_links_count": broken_links,
        "ttfb_ms": ttfb_ms,
        "revenue_score": score,
        "contact_email": contact_email,
        "contact_form_url": contact_form_url,
        "mx_valid": mx_valid,
        "draft_subject": draft_subject if issues else "",
        "draft_body": draft_body,
        "status": "qualified" if (len(issues) > 0 and (contact_email or contact_form_url)) else "new",
    }


def main():
    t_run_start = time.monotonic()
    p = argparse.ArgumentParser()
    p.add_argument("--mode", choices=["osm", "brave", "file"], default="brave")
    p.add_argument("--ring", choices=["local", "state", "national", "global", "heartland", "industrial", "bayarea", "california"], default="local")
    p.add_argument("--campaign", default="bdg-local")
    p.add_argument("--limit", type=int, default=65)
    p.add_argument("--brave-queries", type=int, default=0, help="Optional override for Brave queries this run (0 = auto-paced within 995/mo cap)")
    p.add_argument("--enrich-queries", type=int, default=4, help="Max Brave queries per run dedicated to form-only lead email enrichment")
    p.add_argument("--monthly-cap", type=int, default=DEFAULT_MONTHLY_BRAVE_CAP, help="Hard monthly Brave query ceiling (<=995 keeps $0 overage)")
    p.add_argument("--runs-per-day", type=int, default=2)
    p.add_argument("--input-json", help="JSON list of candidate businesses (for --mode file)")
    p.add_argument("--no-cache", action="store_true", help="Bypass 2h local scout-state cache")
    args = p.parse_args()

    norm_ring = {"bayarea": "state", "california": "state"}.get(args.ring, args.ring)

    # 1. Load complete domain, blocklist, DNC & form-only state (2h local cache saves ~6,000 D1 reads/run)
    scout_cache_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".scout_state_cache.json")
    scout_state = None
    try:
        if not args.no_cache and os.path.isfile(scout_cache_path):
            cached = json.load(open(scout_cache_path))
            age_s = time.time() - float(cached.get("ts", 0))
            if 0 <= age_s < 7200 and isinstance(cached.get("data"), dict):
                scout_state = cached["data"]
                print(f"[INFO] Loaded scout-state from local cache (age={int(age_s)}s)", flush=True)
        if scout_state is None:
            scout_state = api("GET", "/api/leads/scout-state")
            tmp_c = scout_cache_path + ".tmp"
            with open(tmp_c, "w") as _cf:
                json.dump({"ts": time.time(), "data": scout_state}, _cf)
            os.replace(tmp_c, scout_cache_path)
        existing_domains = {d.lower() for d in (scout_state.get("existingDomains") or [])}
        blocklist = {d.lower() for d in (scout_state.get("blocklistDomains") or [])}
        dnc_emails = {e.lower() for e in (scout_state.get("dncEmails") or [])}
        form_only_rows = scout_state.get("formOnlyQualified") or []
        bounced_high_rows = scout_state.get("hardBouncedHighScore") or []
    except Exception:
        existing_leads = api("GET", "/api/leads?status=all&limit=5000").get("leads", [])
        existing_domains = {x["root_domain"].lower() for x in existing_leads}
        blocklist = {x["root_domain"].lower() for x in api("GET", "/api/leads/blocklist").get("blocklist", [])}
        dnc_emails = set()
        form_only_rows = []
        bounced_high_rows = []

    skip = existing_domains | blocklist
    print(
        f"[INFO] Loaded {len(existing_domains)} existing leads (all campaigns), {len(blocklist)} blocklisted/DNC domains, "
        f"& {len(form_only_rows)} form-only qualified leads needing email enrichment.",
        flush=True,
    )

    brave_key = open(BRAVE_KEY_PATH).read().strip() if os.path.isfile(BRAVE_KEY_PATH) else ""
    ledger = BraveQuotaLedger(cap=min(990, max(100, args.monthly_cap)))
    cursor = load_json_state(CURSOR_STATE_PATH, lambda: {"rings": {}, "enriched_attempted_ids": []})

    if args.mode == "osm":
        run_budget = 0
        enrich_budget = 0
        discovery_budget = 0
    else:
        run_budget = ledger.compute_run_budget(runs_per_day=args.runs_per_day, override=(args.brave_queries or None))
        enrich_budget = min(max(0, args.enrich_queries), max(0, run_budget // 4)) if form_only_rows else 0
        discovery_budget = max(0, run_budget - enrich_budget)

    print(
        f"[INFO] Brave Monthly Quota [{ledger.month_key}]: {ledger.used}/{ledger.cap} used ({ledger.remaining} free remaining) "
        f"-> Run budget={run_budget} queries (discovery={discovery_budget}, enrichment={enrich_budget}).",
        flush=True,
    )

    # 2. Enrich existing form-only qualified leads with MX-verified business emails
    enrich_stats = {"attempted": 0, "enriched": 0}
    if args.mode == "brave" and enrich_budget > 0:
        enrich_stats = enrich_form_only_leads(brave_key, ledger, cursor, form_only_rows, dnc_emails, max_queries=enrich_budget)
        save_json_state(CURSOR_STATE_PATH, cursor)

    if args.mode == "brave" and bounced_high_rows:
        try:
            retry_hard_bounced_leads(brave_key, ledger, cursor, bounced_high_rows, dnc_emails, max_queries=2)
        except Exception as e:
            print(f"[WARN] retry_hard_bounced_leads skipped: {e}", flush=True)
        save_json_state(CURSOR_STATE_PATH, cursor)

    # 3. Discover fresh SMB domains progressively across local -> state -> national -> global
    queries_by_ring = {}
    if args.mode == "brave":
        raw_cands, queries_by_ring = discover_brave_leads_progressive(
            brave_key,
            ledger,
            cursor,
            args.campaign,
            norm_ring,
            discovery_budget,
            target_candidates=max(args.limit + 15, 75),
            skip_domains=skip,
        )
        save_json_state(CURSOR_STATE_PATH, cursor)
        if len(raw_cands) < 10:
            try:
                osm_hits = discover_osm_leads(norm_ring, limit=args.limit)
                for c in osm_hits:
                    rd = c["root_domain"]
                    if rd not in skip and all(x["root_domain"] != rd for x in raw_cands):
                        c["campaign"] = args.campaign
                        raw_cands.append(c)
            except Exception as e:
                print(f"[WARN] OSM Overpass fallback unavailable: {e}", flush=True)
        print(
            f"[INFO] Discovery complete: {len(raw_cands)} fresh non-duplicate candidates across rings={queries_by_ring}.",
            flush=True,
        )
    elif args.mode == "osm":
        raw_cands = []
        try:
            osm_hits = discover_osm_leads(norm_ring, limit=args.limit)
            for c in osm_hits:
                rd = c["root_domain"]
                if rd not in skip and all(x["root_domain"] != rd for x in raw_cands):
                    c["campaign"] = args.campaign
                    raw_cands.append(c)
        except Exception as e:
            print(f"[WARN] OSM Overpass unavailable: {e}", flush=True)
        print(f"[INFO] OSM-only discovery complete (0 Brave): {len(raw_cands)} fresh non-duplicate candidates.", flush=True)
    else:
        raw_cands = json.load(open(args.input_json))
        for c in raw_cands:
            c["campaign"] = args.campaign

    candidates = [c for c in raw_cands if c["root_domain"] not in skip and not is_excluded_domain(c["root_domain"], c.get("company_name", ""))][: args.limit]
    print(f"[INFO] Auditing {len(candidates)} fresh, non-duplicate candidates...", flush=True)

    audited = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(audit_lead, cand, dnc_emails) for cand in candidates]
        for fut in concurrent.futures.as_completed(futs):
            try:
                res = fut.result()
                if res:
                    audited.append(res)
            except Exception:
                pass

    qualified = [a for a in audited if a["status"] == "qualified"]
    email_ready = [a for a in qualified if a.get("contact_email") and a.get("mx_valid")]
    with_issues = [a for a in audited if a["issue_count"] > 0]
    print(
        f"[INFO] Audited={len(audited)}, WithIssues={len(with_issues)}, Qualified={len(qualified)} (EmailReady={len(email_ready)})",
        flush=True,
    )

    total_ins = total_upd = total_blk = 0
    for i in range(0, len(audited), 20):
        batch = audited[i : i + 20]
        r = api("POST", "/api/leads/upsert", {"leads": batch})
        total_ins += r.get("inserted", 0)
        total_upd += r.get("updated", 0)
        total_blk += r.get("skippedBlocked", 0)

    # Append newly audited domains to local scout-state cache so dedup stays live between 2h refreshes
    try:
        if audited and os.path.isfile(scout_cache_path):
            cached = json.load(open(scout_cache_path))
            if isinstance(cached.get("data"), dict):
                ex = set(d.lower() for d in (cached["data"].get("existingDomains") or []))
                before_n = len(ex)
                for a in audited:
                    rd = str(a.get("root_domain") or "").strip().lower()
                    if rd:
                        ex.add(rd)
                if len(ex) > before_n:
                    cached["data"]["existingDomains"] = sorted(ex)
                    tmp_c = scout_cache_path + ".tmp"
                    with open(tmp_c, "w") as _cf:
                        json.dump(cached, _cf)
                    os.replace(tmp_c, scout_cache_path)
    except Exception:
        pass

    print(
        "SUMMARY:",
        json.dumps(
            {
                "timestamp_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                "campaign": args.campaign,
                "brave_month": ledger.month_key,
                "brave_used_month": ledger.used,
                "brave_cap_month": ledger.cap,
                "brave_remaining_month": ledger.remaining,
                "queries_by_ring": queries_by_ring,
                "form_only_enriched": enrich_stats["enriched"],
                "form_only_attempted": enrich_stats["attempted"],
                "candidates": len(candidates),
                "audited_alive": len(audited),
                "with_issues": len(with_issues),
                "qualified": len(qualified),
                "qualified_email_ready": len(email_ready),
                "inserted": total_ins,
                "updated": total_upd,
                "skipped_blocked": total_blk,
            }
        ),
        flush=True,
    )
    try:
        import sys
        _dir = os.path.dirname(os.path.abspath(__file__))
        if _dir not in sys.path:
            sys.path.insert(0, _dir)
        import hub_telemetry
        _svc = "pi-osm-nightly" if args.mode == "osm" else ("pi-brave-industrial" if args.ring == "industrial" else ("pi-brave-heartland" if args.ring == "heartland" else ""))
        if _svc:
            _dur = int((time.monotonic() - t_run_start) * 1000)
            _msg = f"{len(audited)} audited, {len(with_issues)} issues, {len(qualified)} qual ({len(email_ready)} email-ready)"
            hub_telemetry.report_run(_svc, "success", _dur, _msg, runtime="bootpie_cron", category="leads")
    except Exception as _te:
        import sys
        print(f"[WARN] telemetry report failed: {_te}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
