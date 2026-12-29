#!/usr/bin/env python3
"""
BDG Zero-AI Upwork High-Confidence Gig Monitor.
Uses 2 Brave queries/run (<= 60/month, ~6% of free cap) to surface fresh
100%-AI-deliverable Upwork gigs (Cloudflare Workers, n8n/API automations,
WordPress speed/SSL/security/Elementor fixes) and alerts #bdg-private via
bdg-hub /api/upwork/notify so Chris can signal to apply.
"""
import argparse
import datetime
import json
import os
import re
import urllib.parse
import urllib.request

BRAVE_KEY_PATH = "/home/chris/.config/bootstrap/brave.key"
HUB_ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
QUOTA_FILE = "/home/chris/bdg-bridge/.brave_quota.json"
SEEN_FILE = "/home/chris/bdg-bridge/.upwork_seen.json"

QUERIES = [
    "site:upwork.com/freelance-jobs/apply (\"Cloudflare\" OR \"n8n\" OR \"WordPress speed\" OR \"WordPress security\" OR \"Elementor\")",
    "site:upwork.com/freelance-jobs/apply (\"API integration\" OR \"webhook\" OR \"SSL\" OR \"Next.js\" OR \"Cloudflare Workers\")",
]

DISQUALIFY_RE = re.compile(
    r"\b(on-site|onsite|hybrid|full-time|part-time|40 hrs/week|daily standup|video call|zoom call|voice|phone support|illustrator|video editor|3d)\b",
    re.I,
)
BUDGET_FIXED_RE = re.compile(r"\$([0-9,]+(?:\.[0-9]+)?)\s*Fixed", re.I)
BUDGET_HOURLY_RE = re.compile(r"\$([0-9]+(?:\.[0-9]+)?)\s*[-–]\s*\$([0-9]+(?:\.[0-9]+)?)\s*/hr", re.I)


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


def score_gig(title, desc):
    text = f"{title} {desc}"
    if DISQUALIFY_RE.search(text):
        return 0, "disqualified (calls/onsite/non-AI)"

    budget_label = "See listing"
    score = 60

    m_fix = BUDGET_FIXED_RE.search(title)
    if m_fix:
        amt = float(m_fix.group(1).replace(",", ""))
        if amt < 150:
            return 0, f"low fixed budget (${amt:.0f})"
        budget_label = f"${amt:,.0f} Fixed"
        if amt >= 250:
            score += 20
        if amt >= 500:
            score += 10
    else:
        m_hr = BUDGET_HOURLY_RE.search(title)
        if m_hr:
            hi = float(m_hr.group(2))
            if hi < 35:
                return 0, f"low hourly (${hi:.0f}/hr)"
            budget_label = f"${m_hr.group(1)}-${m_hr.group(2)}/hr"
            score += 15

    hits = []
    for kw, pts in (
        ("cloudflare", 15), ("n8n", 15), ("webhook", 10), ("api", 8),
        ("wordpress", 8), ("elementor", 8), ("ssl", 10), ("security", 8), ("speed", 8),
    ):
        if kw in text.lower():
            hits.append(kw)
            score += pts

    if not hits:
        return 0, "no core BDG tech match"
    return min(100, score), f"{budget_label} · match: {", ".join(hits[:4])}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    brave_key = open(BRAVE_KEY_PATH).read().strip()
    env = dict(l.strip().split("=", 1) for l in open(HUB_ENV_PATH) if "=" in l and not l.startswith("#"))
    hub_url = env.get("BDG_HUB_URL", "https://cakeboot.bootstrapdigitalgroup.com").strip().rstrip("/")
    tok = env["BDG_HUB_API_TOKEN"].strip()

    import time
    t0 = time.monotonic()
    seen = set(load_json(SEEN_FILE, []))
    matches = []

    for q in QUERIES:
        if not bump_brave_quota():
            print("[UPWORK] Brave monthly cap reached; stopping cleanly.")
            break
        url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode({"q": q, "count": 10, "freshness": "pw"})
        req = urllib.request.Request(url, headers={"Accept": "application/json", "X-Subscription-Token": brave_key})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                data = json.loads(r.read().decode())
        except Exception as e:
            print("[UPWORK] Brave query error:", e)
            continue

        for item in (data.get("web") or {}).get("results") or []:
            u = str(item.get("url") or "").split("?")[0]
            if not u or u in seen:
                continue
            title = str(item.get("title") or "")
            desc = str(item.get("description") or "")
            score, reason = score_gig(title, desc)
            seen.add(u)
            if score >= 75:
                clean_title = title.split(" - Freelance Job")[0].strip()
                matches.append({"title": clean_title, "url": u, "score": score, "reason": reason, "snippet": desc[:180]})

    save_json(SEEN_FILE, sorted(list(seen))[-500:])
    print(f"[UPWORK] Scanned {len(QUERIES)} queries -> {len(matches)} high-confidence 100%-AI matches.")
    if not args.dry_run:
        try:
            import hub_telemetry
            hub_telemetry.report_run("pi-upwork-monitor", "success", int((time.monotonic() - t0) * 1000), f"Scanned {len(QUERIES)} queries -> {len(matches)} matches", runtime="bootpie_cron", category="leads")
        except Exception:
            pass

    if matches and not args.dry_run:
        lines = [":dart: *Upwork High-Confidence 100%-AI Gigs Found* (reply in Antigravity to apply):"]
        for m in matches[:5]:
            lines.append("• *[%s/100]* <%s|%s>\n  _%s_" % (m["score"], m["url"], m["title"], m["reason"]))
        payload = json.dumps({"text": "\n".join(lines)}).encode()
        req = urllib.request.Request(
            f"{hub_url}/api/upwork/notify",
            data=payload,
            method="POST",
            headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "User-Agent": "BDG-Upwork-Monitor/1.0"},
        )
        with urllib.request.urlopen(req, timeout=15) as r:
            print("[UPWORK] Notified #bdg-private:", r.read().decode())


if __name__ == "__main__":
    main()
