#!/usr/bin/env python3
"""
Shared lead scoring, MX check, and outreach draft generator for BDG lead pipelines.
Matches computeLeadRevenueScore() in src/index.ts.
"""
import json
import re
import urllib.parse
import urllib.request

ROLE_DESK_LOCALS = {
    "info", "contact", "office", "hello", "admin", "sales", "service",
    "support", "team", "help", "inquiry", "inquiries", "frontdesk",
    "appointments", "estimates", "quotes", "billing",
}
HIGH_VALUE_CAT_RE = re.compile(
    r"(contractor|plumber|hvac|electrician|roofer|roofing|builder|construction|"
    r"dentist|clinic|veterinary|doctor|lawyer|attorney|accountant|cpa|"
    r"car_repair|auto|manufacturing|machinist|welder|landscap|solar|remodel|"
    r"kitchen|flooring|glass|locksmith|chiropractor|optician|optometrist|"
    r"orthodontist|architect|engineer|property_management|industrial)",
    re.I,
)


def classify_email_kind(email):
    em = (email or "").strip().lower()
    if "@" not in em:
        return "none"
    local = em.split("@", 1)[0]
    return "role_desk" if local in ROLE_DESK_LOCALS else "named_person"


def compute_lead_score(
    root_domain,
    contact_email="",
    contact_form_url="",
    mx_valid=False,
    category="",
    issues=None,
    issues_json="",
    has_ssl_issue=False,
    has_mobile_issue=False,
    stale_copyright_year=None,
    ttfb_ms=None,
    broken_links_count=0,
):
    score = 20
    email = (contact_email or "").strip().lower()
    root = (root_domain or "").strip().lower()
    if email and mx_valid:
        score += 10
    elif email:
        score += 5
    elif (contact_form_url or "").strip():
        score += 3

    if email and root and (email.endswith("@" + root) or email.endswith("." + root)):
        score += 5
    if classify_email_kind(email) == "role_desk":
        score += 5
    if HIGH_VALUE_CAT_RE.search(category or ""):
        score += 10

    codes = set()
    parsed = issues
    if parsed is None and issues_json:
        try:
            parsed = json.loads(issues_json)
        except Exception:
            parsed = []
    for it in (parsed or []):
        if isinstance(it, str):
            codes.add(it.replace("-", "_"))
        elif isinstance(it, dict) and it.get("code"):
            codes.add(str(it["code"]).replace("-", "_"))

    if has_ssl_issue:
        codes.add("no_https")
    if has_mobile_issue:
        codes.add("no_mobile_viewport")
    if stale_copyright_year and int(stale_copyright_year) <= 2024:
        codes.add("stale_copyright")
    if ttfb_ms and int(ttfb_ms) > 2500:
        codes.add("slow_ttfb")
    if broken_links_count and int(broken_links_count) > 0:
        codes.add("broken_links")

    if codes & {"no_https", "ssl_error", "ssl_expiring"}:
        score += 18
    if "no_mobile_viewport" in codes:
        score += 14
    if "slow_ttfb" in codes:
        score += 12
    if "stale_copyright" in codes:
        score += 10
    if "mixed_content" in codes:
        score += 8
    if "broken_links" in codes:
        score += 8
    if "missing_cookie_banner" in codes:
        score += 5

    return min(100, max(10, score))


def check_mx_doh(email, timeout=4):
    em = (email or "").strip().lower()
    if "@" not in em:
        return False
    dom = em.split("@", 1)[1]
    url = f"https://1.1.1.1/dns-query?name={urllib.parse.quote(dom)}&type=MX"
    req = urllib.request.Request(url, headers={"Accept": "application/dns-json", "User-Agent": "BDG-Bridge/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.loads(r.read().decode("utf-8", errors="ignore"))
            if data.get("Status") == 0 and any(a.get("type") == 15 for a in (data.get("Answer") or [])):
                return True
    except Exception:
        pass
    return False


def build_outreach_draft(root_domain, company_name="", city="", state="", issues=None):
    issues = issues or []
    if not issues:
        return "", ""
    co = re.sub(r"\s+", " ", (company_name or "").strip())
    if not co or co.lower() == root_domain.lower() or len(co) < 3:
        greeting = "Hi there,"
    else:
        greeting = f"Hi {co} team,"
    bullets = "\n".join(
        f"• {it.get('detail', it) if isinstance(it, dict) else str(it)}"
        for it in issues[:3]
    )
    city_phrase = f"in {city}" if city else "in California"
    subject = f"Quick note on {root_domain}"
    body = (
        f"{greeting}\n\n"
        f"I'm Chris Thompson with Bootstrap Digital Group {city_phrase}. While checking business sites in your area, "
        f"I noticed a quick technical issue on {root_domain} that could be costing you prospective clients:\n\n"
        f"{bullets}\n\n"
        f"We modernize and fix these cleanly without needing a disruptive full rebuild — and we can also help with "
        f"small website changes or office automations (like QuickBooks syncing, automated invoicing/alerts, spam filtering, "
        f"and lead follow-ups) either hosted by us or set up to run right from a spare computer in your office.\n\n"
        f"Happy to send over a quick 2-minute summary of what we spotted or get that updated for you—just let me know!\n\n"
        f"Best,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com"
    )
    return subject, body
