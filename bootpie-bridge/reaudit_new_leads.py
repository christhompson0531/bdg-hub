#!/usr/bin/env python3
"""
Lightweight concurrent re-auditor for existing D1 status='new' leads that already have emails.
Checks: HTTPS, mobile viewport, slow TTFB (>2.5s), stale copyright, mixed content,
and missing cookie consent banner when tracking/analytics scripts are present.
Promotes newly qualified leads straight via POST /api/leads/upsert.
"""
import concurrent.futures
import json
import os
import re
import ssl
import sys
import time
import urllib.request

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
CTX = ssl._create_unverified_context()
CURRENT_YEAR = 2026

TRACKER_RE = re.compile(
    r"(googletagmanager\.com/gtag|googletagmanager\.com/gtm\.js|google-analytics\.com/analytics\.js|connect\.facebook\.net/[^\s>]*fbevents\.js|\bfbq\(|hotjar\.com|js\.hs-scripts\.com|analytics\.tiktok\.com|snap\.licdn\.com/li\.lms-analytics|googlesyndication\.com)",
    re.I,
)
CMP_RE = re.compile(
    r"(cookieyes|onetrust|cookiebot|complianz|cmplz|borlabs-cookie|termly\.io|iubenda|quantcast\.mgr|usercentrics|didomi|cookie-law-info|gdpr-cookie|cookie-notice|cookieconsent|cookie-banner|cookienotice|cky-consent|wp-consent-api|moove_gdpr)",
    re.I,
)


def load_env(path):
    out = {}
    for line in open(path, encoding="utf-8", errors="ignore"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def audit_one(row):
    dom = row["root_domain"]
    res = None
    for scheme in ("https", "http"):
        try:
            t0 = time.time()
            req = urllib.request.Request(
                f"{scheme}://{dom}",
                headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Audit/2.0)"},
            )
            with urllib.request.urlopen(req, timeout=6, context=CTX) as r:
                body = r.read(131072).decode("utf-8", errors="ignore")
                ms = int((time.time() - t0) * 1000)
                if r.status < 400 and len(body) > 300:
                    res = {"url": r.geturl(), "html": body, "ttfb_ms": ms, "https_ok": r.geturl().startswith("https://")}
                    break
        except Exception:
            continue
    if not res:
        return None

    html = res["html"]
    ttfb = res["ttfb_ms"]
    issues = []
    if not res["https_ok"]:
        issues.append({"code": "no_https", "detail": "Site does not redirect to HTTPS"})
    if "viewport" not in html.lower():
        issues.append({"code": "no_mobile_viewport", "detail": "Missing mobile viewport meta tag"})
    if ttfb > 2500:
        issues.append({"code": "slow_ttfb", "detail": f"Slow server response time ({ttfb / 1000:.1f}s TTFB)"})
    years = [int(y) for y in re.findall(r"(?:©|&copy;|copyright)\s*(20[012]\d)\b", html, re.I)]
    if years and max(years) <= CURRENT_YEAR - 2:
        issues.append({"code": "stale_copyright", "detail": f"Footer copyright year is outdated (© {max(years)})"})
    if res["https_ok"] and re.search(r'(?:src|href)=["\']http://[^"\']+\.(?:js|css|jpg|png)', html, re.I):
        issues.append({"code": "mixed_content", "detail": "HTTPS page loads insecure http:// assets"})
    if TRACKER_RE.search(html) and not CMP_RE.search(html):
        issues.append({"code": "missing_cookie_banner", "detail": "Tracking/analytics scripts detected with no visible cookie consent banner"})

    if not issues:
        return None

    from lead_scoring import check_mx_doh, compute_lead_score, build_outreach_draft
    mx_ok = check_mx_doh(row["contact_email"]) if row.get("contact_email") else False
    rev_score = compute_lead_score(
        root_domain=dom,
        contact_email=row.get("contact_email") or "",
        mx_valid=mx_ok,
        category=row.get("category") or "",
        issues=issues,
        ttfb_ms=ttfb,
    )
    d_subj, d_body = build_outreach_draft(dom, row.get("company_name") or dom, row.get("city") or "", row.get("state") or "", issues)

    return {
        "company_name": row.get("company_name") or dom,
        "root_domain": dom,
        "website_url": res["url"],
        "contact_email": row["contact_email"],
        "campaign": row["campaign"],
        "source": row.get("source") or "reaudit_2026_12",
        "issues_json": json.dumps(issues),
        "issue_count": len(issues),
        "ttfb_ms": ttfb,
        "mx_valid": 1 if mx_ok else 0,
        "revenue_score": rev_score,
        "draft_subject": d_subj,
        "draft_body": d_body,
        "qualification_status": "qualified",
    }


def main():
    targets_path = sys.argv[1]
    targets = json.load(open(targets_path, encoding="utf-8"))
    hub = load_env(HUB_ENV)
    hub_url = hub["BDG_HUB_URL"].rstrip("/")
    token = hub["BDG_HUB_API_TOKEN"]

    promoted = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        for res in ex.map(audit_one, targets):
            if res:
                promoted.append(res)

    print(f"Scanned {len(targets)} -> {len(promoted)} newly qualified!")

    upserted = 0
    for i in range(0, len(promoted), 50):
        chunk = promoted[i : i + 50]
        req = urllib.request.Request(
            f"{hub_url}/api/leads/upsert",
            data=json.dumps({"leads": chunk}).encode("utf-8"),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "BDG-Bridge/2.0"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as r:
            resp = json.loads(r.read().decode())
            upserted += int(resp.get("inserted", 0)) + int(resp.get("updated", 0))
    print(f"Upserted to Cakeboot: {upserted}")


if __name__ == "__main__":
    main()
