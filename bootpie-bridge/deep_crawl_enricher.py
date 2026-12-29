#!/usr/bin/env python3
"""
BDG Zero-AI Deep-Crawl Form-Only Enricher ($0, 0 Brave queries).
Pulls `formOnlyQualified` leads from Cakeboot v2.0 /api/leads/scout-state,
deep-crawls common contact/about/team/privacy/quote/rfq pages directly,
filters out masked/junk emails via lead_scanner.extract_emails(), verifies
DNS MX records, and PATCHes verified emails into Cakeboot v2.0.
"""
import argparse
import concurrent.futures
import json
import os
import sys
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
import lead_scanner as ls

SEEN_FILE = "/home/chris/bdg-bridge/.deep_crawl_seen.json"
SUBPATHS = [
    "/contact", "/contact-us", "/contactus", "/about", "/about-us",
    "/team", "/staff", "/quote", "/request-quote", "/rfq",
    "/privacy-policy", "/privacy", "/terms",
]


def load_seen():
    try:
        return set(json.load(open(SEEN_FILE)))
    except Exception:
        return set()


def save_seen(s):
    with open(SEEN_FILE, "w") as f:
        json.dump(sorted(list(s))[-2000:], f)


def crawl_one(row, dnc_emails):
    lid = int(row["id"])
    root = str(row.get("root_domain") or "").strip().lower()
    if not root:
        return lid, root, ""
    base_urls = []
    if row.get("contact_form_url"):
        base_urls.append(str(row["contact_form_url"]))
    for sp in SUBPATHS:
        base_urls.append(f"https://{root}{sp}")

    found = []
    for u in base_urls[:10]:
        page = ls.fetch_url(u, timeout=6, allow_insecure=True)
        body = page.get("body") or ""
        if not body:
            continue
        ems = ls.extract_emails(body, root, dnc_emails=dnc_emails)
        # Prefer emails matching the business domain first
        own = [e for e in ems if e.endswith("@" + root) or e.endswith("." + root)]
        candidates = own or ems
        for em in candidates:
            if ls.check_mx_valid(em):
                return lid, root, em
    return lid, root, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    import time
    t0 = time.monotonic()
    state = ls.api("GET", "/api/leads/scout-state")
    dnc_emails = {e.lower() for e in (state.get("dncEmails") or [])}
    form_only = state.get("formOnlyQualified") or []
    seen = load_seen()

    todo = [r for r in form_only if int(r["id"]) not in seen][: args.limit]
    print(f"[DEEP-CRAWL] formOnlyQualified={len(form_only)} | todo={len(todo)} (0 Brave queries, 0 AI)", flush=True)
    if not todo:
        try:
            import hub_telemetry
            msg = f"formOnlyQualified={len(form_only)}, todo=0 (all caught up; 0 Brave, 0 AI)"
            hub_telemetry.report_run("pi-deep-crawl-enricher", "success", int((time.monotonic() - t0) * 1000), msg, runtime="bootpie_cron", category="leads")
        except Exception:
            pass
        return 0

    enriched = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for lid, root, em in ex.map(lambda r: crawl_one(r, dnc_emails), todo):
            seen.add(lid)
            if em:
                print(f"[DEEP-CRAWL HIT] Lead #{lid} ({root}) -> {em} (MX verified!)", flush=True)
                if not args.dry_run:
                    try:
                        ls.api("PATCH", f"/api/leads/{lid}", {"contact_email": em, "mx_valid": True})
                        enriched += 1
                    except Exception as e:
                        print(f"[WARN] PATCH #{lid} failed: {e}", flush=True)

    if not args.dry_run:
        save_seen(seen)
    msg = f"attempted={len(todo)} enriched={enriched} (0 Brave, 0 AI)"
    print(f"[DEEP-CRAWL DONE] {msg}", flush=True)
    if not args.dry_run:
        try:
            import hub_telemetry
            hub_telemetry.report_run("pi-deep-crawl-enricher", "success", int((time.monotonic() - t0) * 1000), msg, runtime="bootpie_cron", category="leads")
        except Exception:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
