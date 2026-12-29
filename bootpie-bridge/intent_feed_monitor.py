#!/usr/bin/env python3
"""
BDG Zero-Brave High-Intent Freelance & Contract Feed Monitor.
Polls 3 free, zero-key public APIs/RSS feeds (0 Brave queries, $0 Connects):
  1. Hacker News Algolia API (recent WordPress / n8n / Cloudflare / Next.js freelance comments)
  2. We Work Remotely RSS (remote programming/contract gigs)
  3. Remotive JSON API (remote web/automation contract gigs)
Alerts #bdg-private via /api/upwork/notify when score >= 75/100.
Reports telemetry as pi-intent-feed-monitor.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

sys.path.insert(0, "/home/chris/bdg-bridge")
import hub_telemetry

HUB_ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
SEEN_FILE = "/home/chris/bdg-bridge/.intent_feed_seen.json"
UA = "BDG-Intent-Monitor/1.0 (+https://bootstrapdigitalgroup.com)"

DISQUALIFY_RE = re.compile(
    r"\b(on-site|onsite|hybrid|full[- ]time employee|w-2|40 hrs/week|for hire|\[for hire\]|looking for work|seeking role|i am available|my portfolio|unpaid|equity only|intern(?:ship)?)\b",
    re.I,
)
INTENT_RE = re.compile(
    r"\b(contract(?:or)?|freelance|part[- ]time|project[- ]based|consultant|hourly|fixed[- ]price|hiring|looking for (?:a|an)|need (?:a|an|help))\b",
    re.I,
)
TECH_WEIGHTS = (
    ("cloudflare", 18),
    ("n8n", 20),
    ("webhook", 12),
    ("api integration", 12),
    ("wordpress", 10),
    ("elementor", 12),
    ("ssl", 12),
    ("next.js", 10),
    ("nextjs", 10),
    ("automation", 10),
    ("security", 8),
    ("page speed", 10),
    ("core web vitals", 10),
)


def load_seen():
    try:
        return set(json.load(open(SEEN_FILE)))
    except Exception:
        return set()


def save_seen(seen):
    tmp = SEEN_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(sorted(list(seen))[-1000:], f, indent=2)
    os.replace(tmp, SEEN_FILE)


def fetch_text(url, accept="application/json"):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode("utf-8", errors="replace")


def score_item(title, body, require_intent=True):
    text = title + " " + body
    low = text.lower()
    if DISQUALIFY_RE.search(text):
        return 0, ""
    if require_intent and not INTENT_RE.search(text):
        return 0, ""
    score = 55
    hits = []
    for kw, pts in TECH_WEIGHTS:
        if kw in low:
            hits.append(kw)
            score += pts
    if not hits:
        return 0, ""
    return min(100, score), ", ".join(hits[:4])


def poll_hn():
    items = []
    try:
        q = urllib.parse.quote("n8n OR Cloudflare OR WordPress OR Elementor")
        url = "https://hn.algolia.com/api/v1/search_by_date?query=" + q + "&tags=comment&hitsPerPage=20"
        data = json.loads(fetch_text(url))
        for h in data.get("hits") or []:
            oid = str(h.get("objectID") or "")
            if not oid:
                continue
            txt = re.sub(r"<[^>]+>", " ", str(h.get("comment_text") or ""))
            txt = re.sub(r"\s+", " ", txt).strip()
            story = str(h.get("story_title") or "Hacker News")
            if not re.search(r"hiring|freelancer|contract", story, re.I):
                continue
            sc, hits = score_item(story, txt, require_intent=True)
            if sc >= 75:
                items.append({
                    "id": "hn:" + oid,
                    "source": "HN",
                    "title": story + ": " + txt[:70] + "...",
                    "url": "https://news.ycombinator.com/item?id=" + oid,
                    "score": sc,
                    "reason": "match: " + hits,
                })
    except Exception as e:
        print("[INTENT] HN warn:", e, flush=True)
    return items


def poll_wwr():
    items = []
    try:
        xml_txt = fetch_text("https://weworkremotely.com/remote-jobs.rss", accept="application/rss+xml, text/xml")
        root = ET.fromstring(xml_txt)
        for node in root.findall("./channel/item")[:40]:
            title = (node.findtext("title") or "").strip()
            link = (node.findtext("link") or "").strip()
            desc = re.sub(r"<[^>]+>", " ", (node.findtext("description") or "")).strip()
            if not link:
                continue
            sc, hits = score_item(title, desc, require_intent=True)
            if sc >= 75:
                items.append({
                    "id": "wwr:" + link,
                    "source": "WWR",
                    "title": title[:110],
                    "url": link,
                    "score": sc,
                    "reason": "match: " + hits,
                })
    except Exception as e:
        print("[INTENT] WWR warn:", e, flush=True)
    return items


def poll_remotive():
    items = []
    try:
        data = json.loads(fetch_text("https://remotive.com/api/remote-jobs?limit=40"))
        for j in data.get("jobs") or []:
            jtype = str(j.get("job_type") or "").lower()
            if jtype and jtype not in ("contract", "freelance", "part_time"):
                continue
            title = str(j.get("title") or "").strip()
            link = str(j.get("url") or "").strip()
            desc = re.sub(r"<[^>]+>", " ", str(j.get("description") or "")).strip()
            if not link:
                continue
            sc, hits = score_item(title, desc, require_intent=False)
            if sc >= 75:
                items.append({
                    "id": "rem:" + str(j.get("id", link)),
                    "source": "Remotive",
                    "title": (title + " (" + str(j.get("company_name", "")) + ")")[:110],
                    "url": link,
                    "score": sc,
                    "reason": (jtype or "contract") + " · match: " + hits,
                })
    except Exception as e:
        print("[INTENT] Remotive warn:", e, flush=True)
    return items


def post_slack(matches):
    env = dict(l.strip().split("=", 1) for l in open(HUB_ENV_PATH) if "=" in l and not l.startswith("#"))
    hub_url = env.get("BDG_HUB_URL", "https://cakeboot.bootstrapdigitalgroup.com").strip().rstrip("/")
    tok = env["BDG_HUB_API_TOKEN"].strip()
    lines = [":satellite: *High-Intent Contract Leads (0 Brave / $0 Connects)* (reply in Antigravity to draft):"]
    for m in matches[:6]:
        lines.append("• *[%s %s/100]* <%s|%s>\n  _%s_" % (m["source"], m["score"], m["url"], m["title"], m["reason"]))
    payload = json.dumps({"text": "\n".join(lines)}).encode()
    req = urllib.request.Request(
        hub_url + "/api/upwork/notify",
        data=payload,
        method="POST",
        headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json", "User-Agent": UA},
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.status


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    t0 = time.monotonic()
    seen = load_seen()
    raw = poll_hn() + poll_wwr() + poll_remotive()
    fresh = []
    for item in raw:
        if item["id"] in seen:
            continue
        seen.add(item["id"])
        fresh.append(item)
    fresh.sort(key=lambda x: x["score"], reverse=True)
    save_seen(seen)

    msg = "Scanned HN/WWR/Remotive (0 Brave): %d candidates -> %d new matches" % (len(raw), len(fresh))
    print("[INTENT] " + msg, flush=True)
    if fresh and not args.dry_run:
        try:
            st = post_slack(fresh)
            print("[INTENT] Notified #bdg-private (HTTP %s)" % st, flush=True)
        except Exception as e:
            print("[INTENT] Slack warn:", e, flush=True)
    if not args.dry_run:
        try:
            hub_telemetry.report_run(
                "pi-intent-feed-monitor",
                "success",
                int((time.monotonic() - t0) * 1000),
                msg,
                runtime="bootpie_cron",
                category="leads",

            )
        except Exception as e:
            print("[INTENT] Telemetry warn:", e, flush=True)


if __name__ == "__main__":
    main()
