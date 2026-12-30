#!/usr/bin/env python3
"""
BDG Source & Query Expansion Bot (0 Brave, 0 AI, Pi-3 friendly / Pi-5 ready).
Runs 3x/day via cron (09:45, 15:45, 21:45 PT):
  1. Rotates across fresh, low-saturation US industrial metros & verticals
     (OpenStreetMap Overpass) plus untapped Federal CMS NPI specialties.
  2. Tracks yield per query bucket; auto-retires any bucket returning 0 fresh
     sites for 3 consecutive runs (30-day cooldown) so compute never stalls.
  3. Upserts email-ready, audited leads straight into Cakeboot (bdg-us-industrial
     or bdg-medical-dental) via POST /api/leads/upsert.
  4. Banks live domains missing extractable emails (JS-rendered / obfuscated)
     into /home/chris/bdg-bridge/pi5_enrich_bank.jsonl so the incoming
     Raspberry Pi 5 (8GB + NVMe) can run Playwright enrichment on day one.
  5. Posts concise status updates to #bdg Slack and reports telemetry to
     Cakeboot Automation Health (pi-source-expander).
"""
import argparse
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
STATE_PATH = "/home/chris/bdg-bridge/.source_expander_state.json"
PI5_BANK_PATH = "/home/chris/bdg-bridge/pi5_enrich_bank.jsonl"

CTX = ssl._create_unverified_context()
COOLDOWN_DAYS = 30
SATURATION_STREAK = 3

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

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

EXCLUDED_DOMAINS = (
    "facebook.com", "instagram.com", "yelp.com", "linkedin.com", "twitter.com", "x.com",
    "google.com", "maps.google", "bbb.org", "yellowpages.com", "manta.com", "mapquest.com",
    "amazon.com", "apple.com", "youtube.com", "tiktok.com", "pinterest.com", "wikipedia.org",
    "indeed.com", "glassdoor.com", "ziprecruiter.com", "gov",
)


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
    return {"osm_idx": 0, "npi_idx": 0, "buckets": {}, "runs": 0, "total_banked": 0, "total_upserted": 0}


def save_state(st):
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)


def is_bucket_cooled_down(buckets, key):
    info = buckets.get(key) or {}
    cd = info.get("cooldown_until")
    if not cd:
        return True
    try:
        return datetime.datetime.utcnow() >= datetime.datetime.fromisoformat(cd)
    except Exception:
        return True


def record_bucket_result(buckets, key, fresh_count):
    info = buckets.get(key) or {"runs": 0, "zero_streak": 0, "total_fresh": 0, "cooldown_until": None}
    info["runs"] = int(info.get("runs", 0)) + 1
    info["total_fresh"] = int(info.get("total_fresh", 0)) + fresh_count
    info["last_run"] = datetime.datetime.utcnow().isoformat(timespec="seconds")
    newly_saturated = False
    if fresh_count == 0:
        info["zero_streak"] = int(info.get("zero_streak", 0)) + 1
        if info["zero_streak"] >= SATURATION_STREAK:
            info["cooldown_until"] = (datetime.datetime.utcnow() + datetime.timedelta(days=COOLDOWN_DAYS)).isoformat(timespec="seconds")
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
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-SourceExpander/1.0"},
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
        if "." not in host or any(bad in host for bad in EXCLUDED_DOMAINS) or host.endswith(".org"):
            return ""
        return host
    except Exception:
        return ""


def slugify_org(name):
    s = re.sub(r"\b(inc|llc|pc|dds|dmd|dc|od|md|pa|pllc|corp|corporation|professional|group|associates|of|the|and|a)\b", "", name.lower())
    return re.sub(r"[^a-z0-9]+", "", s)


def probe_domain(dom):
    for scheme in ("https", "http"):
        try:
            t0 = time.time()
            req = urllib.request.Request(
                f"{scheme}://{dom}",
                headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Audit/2.0)"},
            )
            with urllib.request.urlopen(req, timeout=6, context=CTX) as r:
                body = r.read(65536).decode("utf-8", errors="ignore")
                ms = int((time.time() - t0) * 1000)
                if r.status < 400 and len(body) > 350:
                    return {
                        "url": r.geturl(),
                        "html": body,
                        "ttfb_ms": ms,
                        "https_ok": r.geturl().startswith("https://"),
                    }
        except Exception:
            continue
    return None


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
    # Extract contact email matching domain
    emails = re.findall(r"[a-zA-Z0-9._%+-]+@" + re.escape(dom), html, re.I)
    email = emails[0].lower() if emails else ""
    if not email:
        # fallback: mailto anywhere on page
        mt = re.findall(r'mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})', html, re.I)
        for m in mt:
            ml = m.lower()
            if not any(b in ml for b in ("example.com", "sentry", "wixpress", "wordpress")):
                email = ml
                break
    return issues, email


def query_overpass(bbox, tag_filter):
    q = f'[out:json][timeout:25];(node["website"]{tag_filter}({bbox});way["website"]{tag_filter}({bbox}););out center tags 35;'
    data = urllib.parse.urlencode({"data": q}).encode("utf-8")
    for ep in OVERPASS_URLS:
        try:
            req = urllib.request.Request(ep, data=data, headers={"User-Agent": "BDG-SourceExpander/1.0"}, method="POST")
            with urllib.request.urlopen(req, timeout=28) as r:
                return (json.loads(r.read().decode("utf-8", errors="replace")).get("elements") or [])
        except Exception:
            continue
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
            "User-Agent": "BDG-SourceExpander/1.0",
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

    st = load_state()
    buckets = st.setdefault("buckets", {})
    known_doms = fetch_known_hub_domains(hub_url, token)
    bank_doms = load_existing_bank_domains()

    newly_saturated = []
    tested_labels = []
    upserted_leads = []
    banked_leads = []
    probed_count = 0

    # === 1. Pick next non-saturated OSM industrial metro + vertical ===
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
            issues, email = analyze_probe(dom, p)
            name = (tags.get("name") or dom).strip()[:100]
            if email and issues:
                upserted_leads.append({
                    "company_name": name,
                    "root_domain": dom,
                    "website_url": p["url"],
                    "contact_email": email,
                    "city": city,
                    "state": state,
                    "country": "US",
                    "category": vname,
                    "campaign": "bdg-us-industrial",
                    "source": "source_expander_osm",
                    "issues_json": json.dumps(issues),
                    "issue_count": len(issues),
                    "qualification_status": "qualified",
                })
                known_doms.add(dom)
            else:
                # Bank for Pi 5 Playwright JS email extraction & deep audit
                banked_leads.append({
                    "ts": datetime.datetime.utcnow().isoformat(timespec="seconds"),
                    "company_name": name,
                    "root_domain": dom,
                    "website_url": p["url"],
                    "contact_email": email,
                    "city": city,
                    "state": state,
                    "country": "US",
                    "category": vname,
                    "campaign": "bdg-us-industrial",
                    "source": "source_expander_osm",
                    "issues": issues,
                    "reason": "no_email" if not email else "needs_deep_audit",
                })
                bank_doms.add(dom)
        if record_bucket_result(buckets, key, fresh):
            newly_saturated.append(key)

    # === 2. Pick next non-saturated Federal CMS NPI specialty + state ===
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
            req = urllib.request.Request(url, headers={"User-Agent": "BDG-SourceExpander/1.0"})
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
            issues, email = analyze_probe(dom, p)
            addr = (item.get("addresses") or [{}])[0]
            city = (addr.get("city") or "").title()
            if email and issues:
                upserted_leads.append({
                    "company_name": org.title()[:100],
                    "root_domain": dom,
                    "website_url": p["url"],
                    "contact_email": email,
                    "city": city,
                    "state": nstate,
                    "country": "US",
                    "category": ntax.lower().replace(" ", "_"),
                    "campaign": "bdg-medical-dental",
                    "source": "source_expander_npi",
                    "issues_json": json.dumps(issues),
                    "issue_count": len(issues),
                    "qualification_status": "qualified",
                })
                known_doms.add(dom)
            else:
                banked_leads.append({
                    "ts": datetime.datetime.utcnow().isoformat(timespec="seconds"),
                    "company_name": org.title()[:100],
                    "root_domain": dom,
                    "website_url": p["url"],
                    "contact_email": email,
                    "city": city,
                    "state": nstate,
                    "country": "US",
                    "category": ntax.lower().replace(" ", "_"),
                    "campaign": "bdg-medical-dental",
                    "source": "source_expander_npi",
                    "issues": issues,
                    "reason": "no_email" if not email else "needs_deep_audit",
                })
                bank_doms.add(dom)
        if record_bucket_result(buckets, key, fresh):
            newly_saturated.append(key)

    upserted_n = 0
    banked_n = 0
    if not args.dry_run:
        if upserted_leads:
            try:
                upserted_n = upsert_leads(hub_url, token, upserted_leads)
            except Exception as e:
                print(f"upsert warning: {e}", file=sys.stderr)
        banked_n = append_to_pi5_bank(banked_leads)
        st["runs"] = int(st.get("runs", 0)) + 1
        st["total_upserted"] = int(st.get("total_upserted", 0)) + upserted_n
        st["total_banked"] = len(bank_doms)
        save_state(st)

    total_bank_now = len(bank_doms)
    saturated_total = sum(1 for v in buckets.values() if v.get("cooldown_until"))
    duration_ms = int((time.time() - t0) * 1000)

    summary = (
        f"tested={', '.join(tested_labels)} | probed={probed_count} | "
        f"qualified_upserted={upserted_n} | banked_pi5={banked_n} (bank_total={total_bank_now}) | "
        f"saturated_buckets={saturated_total}"
    )
    print(f"OK: {summary}")

    if not args.dry_run:
        try:
            report_run("pi-source-expander", "ok", duration_ms, summary)
        except Exception:
            pass

        if not args.no_slack:
            sat_note = f"\n• *Retired (30d cooldown):* {', '.join(newly_saturated)}" if newly_saturated else ""
            msg = (
                f":compass: *Source Expander Update* (`pi-source-expander` · run #{st['runs']})\n"
                f"• *Buckets tested:* {', '.join(tested_labels)}\n"
                f"• *Probed:* {probed_count} live domains | *Qualified → Cakeboot:* {upserted_n} | *Banked for Pi 5:* +{banked_n} (**{total_bank_now}** total)\n"
                f"• *Saturation tracked:* {saturated_total} bucket(s) in 30d cooldown{sat_note}"
            )
            post_slack(webhook, msg)


if __name__ == "__main__":
    main()
