#!/usr/bin/env python3
"""
BDG Weekly Domain Hygiene Audit (zero AI tokens):
  Dynamically pulls all active domains from Cakeboot GET /api/sites and checks:
    1. Accidental noindex / robots.txt Disallow: / (silent SEO killer)
    2. Mixed-content http:// assets on https:// homepages
    3. Key security headers (X-Content-Type-Options, X-Frame-Options/CSP, HSTS)
    4. Email auth DNS (SPF & DMARC via Cloudflare DoH)
    5. Domain registration expiry (<= 30d via public RDAP)
  Reports to Cakeboot Automation Health as pi-domain-hygiene and alerts #bdg-private on issues.
"""
import datetime, json, os, re, ssl, sys, time, urllib.error, urllib.parse, urllib.request

BRIDGE_DIR = "/home/chris/bdg-bridge"
HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"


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
        return []
    req = urllib.request.Request(
        f"{url}/api/sites",
        headers={"Authorization": f"Bearer {tok}", "User-Agent": "BDG-DomainHygiene/1.0", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode())
    return sorted({
        str(s.get("domain", "")).strip().lower().removeprefix("www.")
        for s in (data.get("sites") or [])
        if s.get("domain") and not s.get("inactive")
    })


def dns_txt(name):
    url = "https://cloudflare-dns.com/dns-query?" + urllib.parse.urlencode({"name": name, "type": "TXT"})
    req = urllib.request.Request(url, headers={"accept": "application/dns-json"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            data = json.loads(r.read().decode())
        return [str(a.get("data", "")).strip("\"") for a in (data.get("Answer") or [])]
    except Exception:
        return []


def rdap_days_left(domain):
    try:
        req = urllib.request.Request(f"https://rdap.org/domain/{domain}", headers={"User-Agent": "BDG-DomainHygiene/1.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.loads(r.read().decode())
        for ev in data.get("events") or []:
            if ev.get("eventAction") == "expiration" and ev.get("eventDate"):
                dt = datetime.datetime.fromisoformat(ev["eventDate"].replace("Z", "+00:00"))
                return (dt - datetime.datetime.now(datetime.timezone.utc)).days
    except Exception:
        return None
    return None


def check_domain(domain, ctx):
    issues = []
    # 1. Homepage headers + noindex + mixed content
    try:
        req = urllib.request.Request(f"https://{domain}/", headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Hygiene/1.0)"})
        with urllib.request.urlopen(req, context=ctx, timeout=12) as r:
            hdrs = {k.lower(): v for k, v in r.headers.items()}
            html = r.read(250000).decode("utf-8", "ignore")
        if re.search(r"<meta[^>]+name=[\"\x27]robots[\"\x27][^>]+content=[\"\x27][^\"\x27]*noindex", html, re.I):
            issues.append("NOINDEX")
        if re.search(r"src=[\"\x27]http://", html, re.I):
            issues.append("mixed-http")
        if "strict-transport-security" not in hdrs:
            issues.append("no-HSTS")
        if "x-content-type-options" not in hdrs:
            issues.append("no-nosniff")
        if "x-frame-options" not in hdrs and "frame-ancestors" not in hdrs.get("content-security-policy", ""):
            issues.append("no-XFO")
        _tracker_re = re.compile(
            r"(googletagmanager\.com/gtag|googletagmanager\.com/gtm\.js|google-analytics\.com/analytics\.js|connect\.facebook\.net/[^\s>]*fbevents\.js|\bfbq\(|hotjar\.com|js\.hs-scripts\.com|analytics\.tiktok\.com|snap\.licdn\.com/li\.lms-analytics|googlesyndication\.com)",
            re.I,
        )
        _cmp_re = re.compile(
            r"(cookieyes|onetrust|cookiebot|complianz|cmplz|borlabs-cookie|termly\.io|iubenda|quantcast\.mgr|usercentrics|didomi|cookie-law-info|gdpr-cookie|cookie-notice|cookieconsent|cookie-banner|cookienotice|cky-consent|wp-consent-api|moove_gdpr)",
            re.I,
        )
        if _tracker_re.search(html) and not _cmp_re.search(html):
            issues.append("no-cookie-banner")
    except Exception as e:
        issues.append(f"fetch-err")

    # 2. robots.txt accidental block-all
    try:
        req = urllib.request.Request(f"https://{domain}/robots.txt", headers={"User-Agent": "BDG-Hygiene/1.0"})
        with urllib.request.urlopen(req, context=ctx, timeout=8) as r:
            rb = r.read(20000).decode("utf-8", "ignore")
        if re.search(r"user-agent:\s*\*\s*\n\s*disallow:\s*/\s*$", rb, re.I | re.M):
            issues.append("robots-block-all")
    except Exception:
        pass

    # 3. SPF & DMARC
    txts = dns_txt(domain)
    if not any("v=spf1" in t.lower() for t in txts):
        issues.append("no-SPF")
    dmarc = dns_txt(f"_dmarc.{domain}")
    if not any("v=dmarc1" in t.lower() for t in dmarc):
        issues.append("no-DMARC")

    # 4. Domain expiry via RDAP (only warn <= 30d)
    days = rdap_days_left(domain)
    if days is not None and days <= 30:
        issues.append(f"DOMAIN-EXP={days}d")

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
        iss = check_domain(d, ctx)
        if iss:
            flagged[d] = iss
    clean_cnt = len(domains) - len(flagged)
    dur_ms = int((time.monotonic() - t0) * 1000)
    summary = "%d/%d domains hygiene-clean (%d flagged)" % (clean_cnt, len(domains), len(flagged))
    print("[HYGIENE] " + summary, flush=True)
    for d, iss in sorted(flagged.items()):
        print("  - %s: %s" % (d, ", ".join(iss)), flush=True)
    if flagged:
        lines = ["• `%s`: %s" % (d, ", ".join(iss)) for d, iss in sorted(flagged.items())[:15]]
        post_slack(":shield: *BDG Weekly Domain Hygiene Audit* — %s\n%s" % (summary, "\n".join(lines)))
    try:
        sys.path.insert(0, BRIDGE_DIR)
        import hub_telemetry
        hub_telemetry.report_run("pi-domain-hygiene", "success", dur_ms, summary, runtime="bootpie_cron", category="security")
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
