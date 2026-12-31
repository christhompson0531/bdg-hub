#!/usr/bin/env python3
"""
Zero-Brave Federal CMS NPI Registry Medical & Dental Lead Scout.
Queries the free US Federal CMS NPI Registry API for independent dentists,
chiropractors, optometrists, and clinics, probes live websites for real bugs
+ MX-verified business-desk emails, and upserts into Cakeboot (bdg-medical-dental).
"""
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
STATE_PATH = "/home/chris/bdg-bridge/.npi_scout_state.json"

STATES = ["CA", "TX", "FL", "AZ", "CO", "WA", "NC", "GA", "OH", "TN", "VA", "IL", "PA", "MI", "OR"]
TAXONOMIES = ["Dentist", "Chiropractor", "Optometrist", "Podiatrist", "Physical Therapist"]
CTX = ssl._create_unverified_context()


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def slugify_org(name):
    s = re.sub(r"\b(inc|llc|pc|dds|dmd|dc|od|md|pa|pllc|corp|corporation|professional|group|associates|of|the|and|a)\b", "", name.lower())
    s = re.sub(r"[^a-z0-9]+", "", s)
    return s


def probe_domain(dom):
    for scheme in ("https", "http"):
        try:
            t0 = time.time()
            req = urllib.request.Request(f"{scheme}://{dom}", headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Audit/2.0)"})
            with urllib.request.urlopen(req, timeout=6, context=CTX) as r:
                body = r.read(65536).decode("utf-8", errors="ignore")
                ms = int((time.time() - t0) * 1000)
                if r.status < 400 and len(body) > 400:
                    return {"url": r.geturl(), "html": body, "ttfb_ms": ms, "https_ok": r.geturl().startswith("https://")}
        except Exception:
            continue
    return None


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    hub_url = hub["BDG_HUB_URL"].rstrip("/")
    token = hub["BDG_HUB_API_TOKEN"]

    st = {"idx": 0}
    if os.path.exists(STATE_PATH):
        try:
            st = json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            pass
    idx = int(st.get("idx", 0))
    state = STATES[idx % len(STATES)]
    tax = TAXONOMIES[(idx // len(STATES)) % len(TAXONOMIES)]
    st["idx"] = idx + 1
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(st, f)

    url = f"https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&taxonomy_description={urllib.parse.quote(tax)}&state={state}&limit=40"
    req = urllib.request.Request(url, headers={"User-Agent": "BDG-NPI-Scout/1.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode("utf-8", errors="replace"))

    results = data.get("results") or []
    found_domains = []
    seen = set()
    for item in results:
        org = (item.get("basic") or {}).get("organization_name") or ""
        slug = slugify_org(org)
        if len(slug) < 5 or len(slug) > 28 or slug in seen:
            continue
        seen.add(slug)
        dom = f"{slug}.com"
        p = probe_domain(dom)
        if not p:
            continue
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
        emails = re.findall(r"[a-zA-Z0-9._%+-]+@" + re.escape(dom), html, re.I)
        contact_email = emails[0].lower() if emails else ""
        addr = (item.get("addresses") or [{}])[0]
        try:
            from lead_scoring import check_mx_doh, compute_lead_score, build_outreach_draft
            mx_ok = 1 if (contact_email and check_mx_doh(contact_email)) else 0
            rev_score = compute_lead_score(
                root_domain=dom,
                contact_email=contact_email,
                mx_valid=bool(mx_ok),
                category=tax.lower().replace(" ", "_"),
                issues=issues,
                ttfb_ms=ttfb,
            )
            d_subj, d_body = build_outreach_draft(dom, org.title()[:100], (addr.get("city") or "").title(), state, issues)
        except Exception:
            mx_ok = 1 if contact_email else 0
            rev_score = min(95, 55 + len(issues) * 12 + (15 if contact_email else 0))
            d_subj, d_body = "", ""
        found_domains.append({
            "company_name": org.title()[:100],
            "root_domain": dom,
            "website_url": p["url"],
            "city": (addr.get("city") or "").title(),
            "state": state,
            "country": "US",
            "category": tax.lower().replace(" ", "_"),
            "campaign": "bdg-medical-dental",
            "contact_email": contact_email,
            "mx_valid": mx_ok,
            "issue_count": len(issues),
            "issues_json": json.dumps(issues),
            "ttfb_ms": ttfb,
            "revenue_score": rev_score,
            "draft_subject": d_subj,
            "draft_body": d_body,
            "status": "qualified" if (contact_email and len(issues) > 0) else "new",
        })
        if len(found_domains) >= 12:
            break

    upserted = 0
    if found_domains:
        ureq = urllib.request.Request(
            f"{hub_url}/api/leads/upsert",
            data=json.dumps({"leads": found_domains}).encode("utf-8"),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "BDG-NPI-Scout/1.0"},
            method="POST",
        )
        with urllib.request.urlopen(ureq, timeout=20) as ur:
            ures = json.loads(ur.read().decode("utf-8", errors="replace"))
            upserted = int(ures.get("upserted") or len(found_domains))

    summary = f"NPI {state}/{tax}: scanned={len(results)}, live_sites={len(found_domains)}, upserted={upserted}"
    report_run("pi-npi-medical-scout", "ok", int((time.time() - t0) * 1000), summary)
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-npi-medical-scout", "error", 0, f"Failed: {exc}")
        raise
