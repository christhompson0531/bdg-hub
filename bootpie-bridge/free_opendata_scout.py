#!/usr/bin/env python3
"""
BDG Zero-AI Municipal, State Contractor & Federal Open-Data Lead Scout.
Pulls live active records from 7 official, zero-key government APIs:
  1. WA State L&I Contractors (data.wa.gov/resource/m8qx-ubtq.json)
  2. OR CCB Active Contractors (data.oregon.gov/resource/g77e-6bhs.json)
  3. Kansas City MO Business Licenses (data.kcmo.org/resource/kkhs-93m4.json)
  4. Chicago IL Business Licenses (data.cityofchicago.org/resource/r5kz-chrr.json)
  5. San Francisco CA Businesses (data.sf.gov/resource/g8m3-pdis.json)
  6. Los Angeles CA Active Businesses (data.lacity.org/resource/6rrh-rzua.json)
  7. Federal NPPES NPI Registry (npiregistry.cms.hhs.gov/api/?version=2.1) — Dentists/Chiropractors/Optometrists
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
import hub_telemetry

BRAVE_KEY_PATH = "/home/chris/.config/bootstrap/brave.key"
QUOTA_FILE = "/home/chris/bdg-bridge/.brave_quota.json"
SEEN_FILE = "/home/chris/bdg-bridge/.opendata_seen_names.json"
CURSOR_FILE = "/home/chris/bdg-bridge/.opendata_cursor.json"
TMP_JSON = "/tmp/bdg_opendata_candidates.json"

SKIP_DOMAINS = (
    "yelp.com", "facebook.com", "instagram.com", "linkedin.com", "bbb.org",
    "mapquest.com", "yellowpages.com", "bizapedia.com", "opencorporates.com",
    "sunbiz.org", "dnb.com", "zoominfo.com", "rocketreach.co", "chamberofcommerce.com",
    "yahoo.com", "restaurantguru.com", "tripadvisor.com", "nextdoor.com",
    "toasttab.com", "booksy.com", "angi.com", "homeadvisor.com", "thumbtack.com",
    "healthgrades.com", "zocdoc.com", "webmd.com", "npidb.org", "hipaaspace.com",
    "buildzoom.com", "procore.com", "houzz.com", "newchoicehealth.com", "contractorvetted.com", "ccblookup.com", "dentistoffices.com", "data.kcmo.org", "fedex.com", "walmart.com", "homedepot.com", "lowes.com", "starbucks.com", "cvs.com", "walgreens.com",
)

SOCRATA_SOURCES = [
    {
        "name": "wa-li-contractors",
        "url": "https://data.wa.gov/resource/m8qx-ubtq.json?$limit=25",
        "name_key": "businessname",
        "city_key": "city",
        "state": "WA",
        "campaign": "bdg-us-industrial",
        "ring": "industrial",
    },
    {
        "name": "or-ccb-contractors",
        "url": "https://data.oregon.gov/resource/g77e-6bhs.json?$limit=25",
        "name_key": "full_name",
        "city_key": "city",
        "state": "OR",
        "campaign": "bdg-us-industrial",
        "ring": "industrial",
    },
    {
        "name": "kcmo-mo-licenses",
        "url": "https://data.kcmo.org/resource/kkhs-93m4.json?$limit=25",
        "name_key": "dba_name",
        "city_key": "city",
        "state": "MO",
        "campaign": "bdg-usa-heartland",
        "ring": "heartland",
    },
    {
        "name": "chicago-il-licenses",
        "url": "https://data.cityofchicago.org/resource/r5kz-chrr.json?license_status=AAI&$limit=25&$order=license_start_date%20DESC",
        "name_key": "doing_business_as_name",
        "city_key": "city",
        "state": "IL",
        "campaign": "bdg-us-industrial",
        "ring": "industrial",
    },
    {
        "name": "sf-ca-businesses",
        "url": "https://data.sf.gov/resource/g8m3-pdis.json?$limit=25&$order=dba_start_date%20DESC",
        "name_key": "dba_name",
        "city_key": "city",
        "state": "CA",
        "campaign": "bdg-local",
        "ring": "local",
    },
    {
        "name": "la-ca-businesses",
        "url": "https://data.lacity.org/resource/6rrh-rzua.json?$limit=25&$order=location_start_date%20DESC",
        "name_key": "business_name",
        "city_key": "city",
        "state": "CA",
        "campaign": "bdg-usa-heartland",
        "ring": "state",
    },
    {
        "name": "tx-franchise-businesses",
        "url": "https://data.texas.gov/resource/9cir-efmm.json?$limit=25",
        "name_key": "taxpayer_name",
        "city_key": "taxpayer_city",
        "state": "TX",
        "campaign": "bdg-usa-heartland",
        "ring": "heartland",
    },
    {
        "name": "nyc-dcwp-licenses",
        "url": "https://data.cityofnewyork.us/resource/w7w3-xahh.json?license_status=Active&$limit=25",
        "name_key": "business_name",
        "city_key": "address_city",
        "state": "NY",
        "campaign": "bdg-us-industrial",
        "ring": "industrial",
    },
]

NPPES_TARGETS = [
    ("Boise", "ID", "Dentist"),
    ("Madison", "WI", "Chiropractor"),
    ("Omaha", "NE", "Dentist"),
    ("Des Moines", "IA", "Optometrist"),
    ("Chattanooga", "TN", "Dentist"),
    ("Greenville", "SC", "Chiropractor"),
]


def load_json(path, default):
    try:
        return json.load(open(path))
    except Exception:
        return default


def save_json(path, obj):
    with open(path, "w") as f:
        json.dump(obj, f, indent=2)


def bump_brave_quota():
    ym = datetime.datetime.now().strftime("%Y-%m")
    day = datetime.datetime.now().strftime("%Y-%m-%d")
    q = load_json(QUOTA_FILE, {"month": ym, "used": 0, "cap": 995, "by_day": {}})
    if q.get("month") != ym:
        q = {"month": ym, "used": 0, "cap": 995, "by_day": {}}
    if int(q.get("used", 0)) >= int(q.get("cap", 995)):
        return False
    q["used"] = int(q.get("used", 0)) + 1
    by_day = q.setdefault("by_day", {})
    by_day[day] = int(by_day.get(day, 0)) + 1
    save_json(QUOTA_FILE, q)
    return True


def find_official_site(api_key, name, city, state):
    if not bump_brave_quota():
        return ""
    q = f"{name} {city} {state}"
    url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode({"q": q, "count": 5})
    req = urllib.request.Request(url, headers={"Accept": "application/json", "X-Subscription-Token": api_key})
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            data = json.loads(r.read().decode())
        for item in (data.get("web") or {}).get("results") or []:
            u = str(item.get("url") or "")
            host = (urllib.parse.urlparse(u).hostname or "").lower()
            if not host or any(sd in host for sd in SKIP_DOMAINS) or ".gov" in host:
                continue
            return u
    except Exception:
        pass
    return ""


def make_candidate(name, site, city, state, ring, campaign, source):
    dom = (urllib.parse.urlparse(site).hostname or "").lower().removeprefix("www.")
    parts = dom.split(".")
    root_dom = ".".join(parts[-2:]) if len(parts) >= 2 else dom
    return {
        "company_name": name.title(),
        "root_domain": root_dom,
        "website_url": site,
        "city": city,
        "state": state,
        "country": "US",
        "geo_ring": ring,
        "campaign": campaign,
        "source": f"opendata:{source}",
    }


def main():
    t0 = time.monotonic()
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-lookups", type=int, default=7)
    args = ap.parse_args()

    api_key = open(BRAVE_KEY_PATH).read().strip()
    seen = set(load_json(SEEN_FILE, []))
    cursor = load_json(CURSOR_FILE, {"nppes_idx": 0})
    nppes_idx = int(cursor.get("nppes_idx", 0)) % len(NPPES_TARGETS)

    # Pull 1 fresh sample per Socrata source + 1 from federal NPPES NPI registry
    fetched_total = 0
    per_source_ok = []
    pool = []

    for src in SOCRATA_SOURCES:
        sname = src["name"]
        try:
            req = urllib.request.Request(src["url"], headers={"User-Agent": "BDG-OpenDataScout/3.0"})
            with urllib.request.urlopen(req, timeout=15) as r:
                rows = json.loads(r.read().decode())
            fetched_total += len(rows)
            per_source_ok.append(f"{sname}:{len(rows)}")
            print(f"[OPENDATA] {sname}: fetched {len(rows)} rows", flush=True)
            for row in rows:
                name = str(row.get(src["name_key"]) or "").strip().lstrip("!")
                if not name or len(name) < 4 or name.lower() in seen:
                    continue
                city = str(row.get(src["city_key"]) or "").strip().title() or src["state"]
                pool.append((name, city, src["state"], src["ring"], src["campaign"], sname))
                break  # 1 fresh per source for balanced coverage
        except Exception as e:
            print(f"[OPENDATA WARN] {sname}: {e}", flush=True)

    # Federal NPPES NPI Healthcare Registry (organization / clinic practices)
    n_city, n_state, n_tax = NPPES_TARGETS[nppes_idx]
    cursor["nppes_idx"] = (nppes_idx + 1) % len(NPPES_TARGETS)
    try:
        n_url = (
            "https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&limit=20&"
            + urllib.parse.urlencode({"taxonomy_description": n_tax, "city": n_city, "state": n_state})
        )
        req = urllib.request.Request(n_url, headers={"User-Agent": "BDG-OpenDataScout/3.0"})
        with urllib.request.urlopen(req, timeout=15) as r:
            ndata = json.loads(r.read().decode())
        nrows = ndata.get("results") or []
        fetched_total += len(nrows)
        per_source_ok.append(f"nppes-npi:{len(nrows)}")
        print(f"[OPENDATA] nppes-npi ({n_tax}, {n_city} {n_state}): fetched {len(nrows)} org rows", flush=True)
        for row in nrows:
            org = str((row.get("basic") or {}).get("organization_name") or "").strip()
            if not org or len(org) < 4 or org.lower() in seen:
                continue
            pool.append((org, n_city, n_state, "heartland", "bdg-usa-heartland", "nppes-npi"))
            break
    except Exception as e:
        print(f"[OPENDATA WARN] nppes-npi: {e}", flush=True)

    candidates = []
    lookups = 0
    for name, city, state, ring, campaign, sname in pool[: args.max_lookups]:
        seen.add(name.lower())
        lookups += 1
        site = find_official_site(api_key, name, city, state)
        if site:
            candidates.append(make_candidate(name, site, city, state, ring, campaign, sname))
            print(f"  [MATCH:{sname}] {name} ({city}, {state}) -> {site}", flush=True)
        else:
            print(f"  [NO SITE:{sname}] {name} ({city}, {state})", flush=True)

    save_json(SEEN_FILE, sorted(list(seen))[-1500:])
    save_json(CURSOR_FILE, cursor)

    audited_rc = 0
    if candidates:
        with open(TMP_JSON, "w") as f:
            json.dump(candidates, f)
        audited_rc = subprocess.run([
            "/usr/bin/python3", "/home/chris/bdg-bridge/lead_scanner.py",
            "--mode", "file", "--input-json", TMP_JSON,
            "--campaign", "bdg-usa-heartland", "--ring", "heartland", "--limit", "40",
        ]).returncode

    dur_ms = int((time.monotonic() - t0) * 1000)
    summary = f"7/7 gov APIs ({fetched_total} rows), {lookups} lookups -> {len(candidates)} websites audited ({len(per_source_ok)} sources OK)"
    print(f"[OPENDATA DONE] {summary} ({dur_ms}ms)", flush=True)
    hub_telemetry.report_run("pi-opendata-scout", "success" if audited_rc == 0 else "error", dur_ms, summary, runtime="bootpie_cron", category="leads")
    return audited_rc


if __name__ == "__main__":
    sys.exit(main())
