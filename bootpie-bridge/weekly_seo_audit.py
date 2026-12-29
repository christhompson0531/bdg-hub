#!/usr/bin/env python3
"""
BDG Weekly Automated SEO & Tag Audit (zero AI tokens):
  - Dynamically pulls all active domains from Cakeboot GET /api/sites
    (so every new domain added to Cakeboot is automatically audited).
  - Checks HTTP 200, <title>, meta description, canonical, viewport,
    Open Graph (og:title), JSON-LD schema, GA4/GTM, and sitemap.xml.
  - Reports to Cakeboot Automation Health as pi-seo-audit and posts to
    #bdg-private only if gaps are found.
"""
import json, os, re, ssl, sys, time, urllib.error, urllib.request

BRIDGE_DIR = "/home/chris/bdg-bridge"
HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
FALLBACK_SITES = [
    "bootstrapdigitalgroup.com", "shortcircuitrepair.com", "thecorecompanies.com",
    "adamflowerstenor.com", "careerpsyc.com", "execpsyc.com", "workpsyc.com",
    "drdawnoncareers.com", "echoandglowphoto.com", "cakeboot.com", "mixedwiki.com",
    "mrdigitalonline.com", "rashmirustagi.com", "rashmisrecipes.com",
    "thechristhompson.com", "designedbypreetimovie.com",
]


def load_env(path):
    d = {}
    if os.path.exists(path):
        for line in open(path):
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.strip().split("=", 1)
                d[k] = v.strip().strip("\"").strip("\x27")
    return d


def fetch_domains():
    env = load_env(HUB_ENV)
    url = env.get("BDG_HUB_URL", "").rstrip("/")
    tok = env.get("BDG_HUB_API_TOKEN", "")
    if not url or not tok:
        return FALLBACK_SITES
    try:
        req = urllib.request.Request(
            f"{url}/api/sites",
            headers={"Authorization": f"Bearer {tok}", "User-Agent": "BDG-SEOAudit/2.0", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode())
        doms = sorted({
            str(s.get("domain", "")).strip().lower().removeprefix("www.")
            for s in (data.get("sites") or [])
            if s.get("domain") and not s.get("inactive")
        })
        return doms or FALLBACK_SITES
    except Exception:
        return FALLBACK_SITES


def fetch_url(url, ctx):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-SEOAudit/2.0)"})
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=12) as r:
            return r.status, r.read(300000).decode("utf-8", "ignore")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception:
        return 0, ""


def audit_site(domain, ctx):
    st, html = fetch_url(f"https://{domain}/?seo_chk=1", ctx)
    if st != 200 or not html:
        return [f"HTTP {st}"]
    tm = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    tl = len(re.sub(r"\s+", " ", tm.group(1)).strip()) if tm else 0
    dm = re.search(r"<meta[^>]+name=[\"\x27]description[\"\x27][^>]+content=[\"\x27](.*?)[\"\x27]", html, re.I | re.S)
    if not dm:
        dm = re.search(r"<meta[^>]+content=[\"\x27](.*?)[\"\x27][^>]+name=[\"\x27]description[\"\x27]", html, re.I | re.S)
    dl = len(dm.group(1).strip()) if dm else 0
    issues = []
    if tl == 0 or tl > 65:
        issues.append(f"title={tl}")
    if dl == 0 or dl > 170:
        issues.append(f"desc={dl}")
    if not re.search(r"rel=[\"\x27]canonical[\"\x27]", html, re.I):
        issues.append("no-canon")
    if not re.search(r"name=[\"\x27]viewport[\"\x27]", html, re.I):
        issues.append("no-vp")
    if not re.search(r"property=[\"\x27]og:title[\"\x27]", html, re.I):
        issues.append("no-OG")
    if not re.search(r"application/ld\+json", html, re.I):
        issues.append("no-schema")
    if not re.search(r"gtag\(|G-[A-Z0-9]{6,}|GTM-[A-Z0-9]+|googletagmanager\.com", html, re.I):
        issues.append("no-GA")
    sm_st, _ = fetch_url(f"https://{domain}/sitemap_index.xml", ctx)
    if sm_st != 200:
        sm_st, _ = fetch_url(f"https://{domain}/sitemap.xml", ctx)
    if sm_st != 200:
        issues.append("no-smap")
    return issues


def post_slack(text):
    env = load_env(SLACK_ENV)
    url = env.get("SLACK_PRIVATE_WEBHOOK") or env.get("SLACK_WEBHOOK_URL")
    if not url:
        return
    try:
        req = urllib.request.Request(url, data=json.dumps({"text": text}).encode(), headers={"Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=10)
    except Exception:
        pass


def main():
    t0 = time.monotonic()
    ctx = ssl.create_default_context()
    domains = fetch_domains()
    flagged = {}
    for d in domains:
        issues = audit_site(d, ctx)
        if issues:
            flagged[d] = issues
    clean_cnt = len(domains) - len(flagged)
    dur_ms = int((time.monotonic() - t0) * 1000)
    summary = f"{clean_cnt}/{len(domains)} sites SEO clean ({len(flagged)} flagged)"
    print(f"[SEO-AUDIT] {summary}", flush=True)
    for d, iss in flagged.items():
        print("  - %s: %s" % (d, ", ".join(iss)), flush=True)
    if flagged:
        lines = ["• `%s`: %s" % (d, ", ".join(iss)) for d, iss in sorted(flagged.items())[:12]]
        post_slack(f":mag: *BDG Weekly SEO & Tag Audit* — {summary}\n" + "\n".join(lines))
    try:
        sys.path.insert(0, BRIDGE_DIR)
        import hub_telemetry
        hub_telemetry.report_run("pi-seo-audit", "success", dur_ms, summary, runtime="bootpie_cron", category="security")
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
