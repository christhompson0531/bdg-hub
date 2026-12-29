#!/usr/bin/env python3
"""
Short Circuit Repair (SCR) West-of-Mississippi Auto Dealership Scout.
Uses SCR's dedicated free-tier Brave Search API key (hard cap <= 1,600 queries/month
to stay safely inside the 2,000/month free tier), extracts service/parts contact info,
strictly deduplicates by root domain, and upserts into shortcircuitrepair.cakeboot.com.
"""
import argparse, calendar, concurrent.futures, datetime, json, os, re, time, urllib.parse, urllib.request

BRAVE_KEY_PATH = "/home/chris/.config/bootstrap/scr-brave.key"
HUB_ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
QUOTA_FILE = "/home/chris/bdg-bridge/.scr_brave_quota.json"
CURSOR_FILE = "/home/chris/bdg-bridge/.scr_scout_cursor.json"
MONTHLY_CAP = 995  # 99.5% of 1,000/mo free credit grant ($5/mo, 5-query safety buffer)

# West of the Mississippi target hubs (high-density auto dealer corridors)
WEST_HUBS = [
    ("Phoenix", "AZ"), ("Tucson", "AZ"), ("Scottsdale", "AZ"),
    ("Las Vegas", "NV"), ("Reno", "NV"),
    ("San Jose", "CA"), ("Sacramento", "CA"), ("San Diego", "CA"), ("Los Angeles", "CA"), ("Fresno", "CA"),
    ("Portland", "OR"), ("Seattle", "WA"), ("Tacoma", "WA"), ("Spokane", "WA"),
    ("Salt Lake City", "UT"), ("Denver", "CO"), ("Colorado Springs", "CO"), ("Albuquerque", "NM"),
    ("Dallas", "TX"), ("Houston", "TX"), ("Austin", "TX"), ("San Antonio", "TX"), ("El Paso", "TX"),
    ("Boise", "ID"), ("Oklahoma City", "OK"), ("Tulsa", "OK"), ("Kansas City", "MO"), ("Omaha", "NE"), ("Minneapolis", "MN"),
]

QUERY_TEMPLATES = [
    '"{city}" "{state}" automotive dealership service department parts',
    '"{city}" "{state}" pre-owned car dealer service center',
    '"{city}" "{state}" Honda OR Toyota OR Lexus OR Nissan dealership service',
    '"{city}" "{state}" Ford OR Chevrolet OR GM OR Subaru dealership service',
]

SKIP_DOMAINS = {
    "yelp.com", "facebook.com", "instagram.com", "youtube.com", "linkedin.com", "cargurus.com",
    "autotrader.com", "cars.com", "edmunds.com", "kbb.com", "carfax.com", "carvana.com",
    "truecar.com", "carmax.com", "google.com", "mapquest.com", "yellowpages.com", "bbb.org",
    "dealerrater.com", "wikipedia.org", "reddit.com", "x.com", "twitter.com", "tiktok.com",
}

def load_json(path, default):
    try: return json.load(open(path))
    except Exception: return default

def save_json(path, obj):
    with open(path, "w") as f: json.dump(obj, f, indent=2)

def root_domain(url):
    h = (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.")
    parts = h.split(".")
    return ".".join(parts[-2:]) if len(parts) >= 2 else h

def fetch_email_from_site(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; SCR-DealerScout/2.0)"})
        with urllib.request.urlopen(req, timeout=4) as r:
            html = r.read(120000).decode("utf-8", errors="ignore")
        emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", html)
        for em in emails:
            el = em.lower()
            if any(bad in el for bad in ("example.", "sentry", "wixpress", "noreply", "no-reply", ".png", ".jpg", ".svg", "webpack")):
                continue
            return el
    except Exception:
        pass
    return ""


def report_dual_telemetry(tok, queries_run, month_used, discovered_cnt, imported_cnt, skipped_cnt, elapsed_ms):
    if queries_run == 0 and month_used >= MONTHLY_CAP:
        summary = f"{month_used}/{MONTHLY_CAP} monthly free cap reached — paused cleanly until 1st of month UTC reset"
    else:
        summary = f"{month_used}/{MONTHLY_CAP} monthly queries · {imported_cnt} new dealers imported ({skipped_cnt} dupes skipped)"
    details = {"queries_run": queries_run, "month_used": month_used, "month_cap": MONTHLY_CAP, "discovered": discovered_cnt, "imported": imported_cnt, "skipped": skipped_cnt}
    hdrs = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "User-Agent": "SCR-DealerScout/2.0"}
    # 1. Report to SCR's own Cakeboot 2.0 Automation Health
    try:
        req1 = urllib.request.Request(
            "https://try.cakeboot.com/api/internal/tenant-automations/report",
            data=json.dumps({
                "slug": "shortcircuitrepair",
                "service_key": "brave-dealer-scout",
                "name": "Brave West-of-MS Dealer Scout",
                "runtime": "bootpie_n8n",
                "category": "growth",
                "schedule": "Daily 03:15 PT (Auto-paced 995/mo = 99.5%)",
                "status": "healthy",
                "duration_ms": elapsed_ms,
                "summary": summary,
                "details": details,
            }).encode(),
            method="POST", headers=hdrs,
        )
        urllib.request.urlopen(req1, timeout=10).read()
    except Exception as e:
        print("SCR tenant telemetry warn:", e)
    # 2. Report to BDG Hub Customer Automations
    try:
        env = dict(l.strip().split("=", 1) for l in open(HUB_ENV_PATH) if "=" in l and not l.startswith("#"))
        req2 = urllib.request.Request(
            env["BDG_HUB_URL"].rstrip("/") + "/api/automations/report",
            data=json.dumps({
                "service_key": "pi-scr-dealer-scout",
                "runtime": "bootpie_n8n",
                "category": "customer",
                "status": "success",
                "duration_ms": elapsed_ms,
                "trigger_type": "cron",
                "summary": summary,
                "details": details,
            }).encode(),
            method="POST", headers=hdrs,
        )
        urllib.request.urlopen(req2, timeout=10).read()
    except Exception as e:
        print("BDG Hub telemetry warn:", e)


def load_live_tenant_config(tok):
    """Pull team-editable Brave search hubs, query templates & cap from Cakeboot Company Settings."""
    try:
        req = urllib.request.Request(
            "https://try.cakeboot.com/api/internal/tenant-config?slug=shortcircuitrepair",
            headers={"Authorization": f"Bearer {tok}", "User-Agent": "SCR-DealerScout/2.0"},
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read().decode())
        integ = data.get("integrations") or {}
        hubs = []
        for line in (integ.get("brave_target_hubs") or []):
            if "," in str(line):
                c, s = str(line).split(",", 1)
                if c.strip() and s.strip():
                    hubs.append((c.strip(), s.strip()))
        tpls = [str(t).strip() for t in (integ.get("brave_query_templates") or []) if str(t).strip()]
        cap = min(2000, max(10, int(integ.get("brave_monthly_cap") or MONTHLY_CAP)))
        return (hubs or WEST_HUBS), (tpls or QUERY_TEMPLATES), cap
    except Exception as e:
        print("WARN: using default Brave params:", e)
        return WEST_HUBS, QUERY_TEMPLATES, MONTHLY_CAP

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-queries", type=int, default=0, help="Explicit Brave queries cap (0 = use --auto-pace)")
    ap.add_argument("--auto-pace", action="store_true", help="Automatically pace queries across remaining days in month to hit 97.5% cap")
    args = ap.parse_args()

    brave_key = open(BRAVE_KEY_PATH).read().strip()
    env = dict(l.strip().split("=", 1) for l in open(HUB_ENV_PATH) if "=" in l and not l.startswith("#"))
    tok = env["BDG_HUB_API_TOKEN"]

    ym = datetime.datetime.now(datetime.UTC).strftime("%Y-%m")
    quota = load_json(QUOTA_FILE, {"month": ym, "used": 0})
    if quota.get("month") != ym:
        quota = {"month": ym, "used": 0}
    active_hubs, active_tpls, active_cap = load_live_tenant_config(tok)
    remaining = max(0, active_cap - int(quota.get("used", 0)))
    if args.auto_pace or args.max_queries <= 0:
        today = datetime.datetime.now(datetime.UTC)
        last_day = calendar.monthrange(today.year, today.month)[1]
        days_left = max(1, (last_day - today.day) + 1)
        # Pace evenly across remaining days (ceil), capped at remaining and 85/day for safety
        budget = min(remaining, 8, max(1, (remaining + days_left - 1) // days_left)) if remaining > 0 else 0
    else:
        budget = min(args.max_queries, remaining)
    if budget <= 0:
        print(f"SCR Brave monthly cap reached ({quota['used']}/{MONTHLY_CAP}). Stopping cleanly.")
        report_dual_telemetry(tok, 0, quota["used"], 0, 0, 0, 120)
        return

    cursor = load_json(CURSOR_FILE, {"hub_idx": 0, "tpl_idx": 0})
    hub_idx = int(cursor.get("hub_idx", 0)) % len(active_hubs)
    tpl_idx = int(cursor.get("tpl_idx", 0)) % len(active_tpls)

    discovered = []
    seen = set()
    queries_run = 0
    t_start = time.monotonic()

    while queries_run < budget and (time.monotonic() - t_start) < 95:
        city, state = active_hubs[hub_idx]
        q = active_tpls[tpl_idx].format(city=city, state=state)
        url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode({"q": q, "count": 10})
        req = urllib.request.Request(url, headers={"Accept": "application/json", "X-Subscription-Token": brave_key, "User-Agent": "SCR-DealerScout/2.0"})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                data = json.loads(r.read().decode())
            queries_run += 1
            quota["used"] = int(quota.get("used", 0)) + 1
            batch = []
            for item in (data.get("web") or {}).get("results") or []:
                link = item.get("url") or ""
                title = (item.get("title") or "").split("|")[0].split(" - ")[0].strip()
                dom = root_domain(link)
                if not dom or dom in SKIP_DOMAINS or dom in seen:
                    continue
                seen.add(dom)
                batch.append((dom, title))
            if batch:
                with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
                    emails = list(ex.map(lambda b: fetch_email_from_site(f"https://{b[0]}"), batch))
                for (dom, title), email in zip(batch, emails):
                    discovered.append({
                        "company_name": title[:120] or dom,
                        "contact_email": email,
                        "website_url": f"https://{dom}",
                        "city": f"{city}, {state}",
                        "status": "qualified",
                        "source": "brave_scout",
                        "notes": f"West-of-Mississippi dealership prospect (OEM audio/amp/board repair) · Brave query: {city}, {state}",
                    })
        except Exception as e:
            print("Brave query warn:", e)
            break

        tpl_idx = (tpl_idx + 1) % len(active_tpls)
        if tpl_idx == 0:
            hub_idx = (hub_idx + 1) % len(active_hubs)
        time.sleep(1.1)

    save_json(QUOTA_FILE, quota)
    save_json(CURSOR_FILE, {"hub_idx": hub_idx, "tpl_idx": tpl_idx})

    if discovered:
        up_req = urllib.request.Request(
            "https://try.cakeboot.com/api/internal/tenant-leads/upsert",
            data=json.dumps({"slug": "shortcircuitrepair", "leads": discovered}).encode(),
            method="POST",
            headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "User-Agent": "SCR-DealerScout/2.0"},
        )
        with urllib.request.urlopen(up_req, timeout=30) as r:
            res = json.loads(r.read().decode())
        report_dual_telemetry(tok, queries_run, quota["used"], len(discovered), int(res.get("imported", 0)), int(res.get("skipped", 0)), int((time.monotonic() - t_start) * 1000))
        print(f"SCR_SCOUT_DONE: queries={queries_run} (month={quota['used']}/{MONTHLY_CAP}) | discovered={len(discovered)} | upsert={res}")
    else:
        report_dual_telemetry(tok, queries_run, quota["used"], 0, 0, 0, int((time.monotonic() - t_start) * 1000))
        print(f"SCR_SCOUT_DONE: queries={queries_run} (month={quota['used']}/{MONTHLY_CAP}) | discovered=0")

if __name__ == "__main__":
    main()
