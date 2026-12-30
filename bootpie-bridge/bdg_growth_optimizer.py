#!/usr/bin/env python3
"""
BDG Autonomous Growth, Conversion & Capacity Upgrade Advisor Bot (0 Brave, 0 AI).
Runs daily at 07:30 PT via cron:
  1. Measures per-campaign conversion funnel (sent -> open -> click -> reply -> won)
     and Lead Monetization ($10 packs + free 5-pack samples).
  2. Automatically promotes winning campaigns & reallocates email bandwidth via
     POST /api/campaigns/rebalance (keeping exploration floor for active campaigns).
  3. Checks Cloudflare D1, Brevo, and Brave thresholds and sends deduped (24h)
     upgrade advisories to #general when it is time to scale.
  4. Reports run telemetry to Cakeboot Automation Health (pi-growth-optimizer).
"""
import datetime
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
STATE_PATH = "/home/chris/bdg-bridge/.growth_optimizer_state.json"


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def hub_api(hub_url, token, method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-GrowthOptimizer/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    base = hub_url.rstrip("/")
    req = urllib.request.Request(f"{base}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def post_slack(webhook, text):
    if not webhook:
        return False
    req = urllib.request.Request(
        webhook,
        data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            return True
    except Exception:
        return False


def load_state():
    if os.path.exists(STATE_PATH):
        try:
            return json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            pass
    return {"alerts": {}}


def save_state(st):
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    hub_url = hub["BDG_HUB_URL"]
    token = hub["BDG_HUB_API_TOKEN"]
    general_wh = slack.get("SLACK_WEBHOOK") or slack.get("SLACK_WEBHOOK_URL") or ""
    private_wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_PRIVATE_WEBHOOK_URL") or general_wh

    perf = hub_api(hub_url, token, "GET", "/api/campaigns/performance")
    caps = hub_api(hub_url, token, "GET", "/api/capacities")

    budget = int(perf.get("outreach_daily_budget") or 235)
    campaigns = perf.get("campaigns") or []
    mon = perf.get("monetization") or {}

    active = [c for c in campaigns if c.get("status") == "active" and c.get("slug") != "bdg-spam-buyers"]
    total_queue_ready = sum(int(c.get("queue_ready") or 0) for c in active)
    total_sent = sum(int(c.get("sent") or 0) for c in active)
    total_replied = sum(int(c.get("replied") or 0) for c in active)
    total_won = sum(int(c.get("won") or 0) for c in active)

    rebalance_note = "hold (gathering baseline signal)"
    signal_camps = [c for c in active if int(c.get("sent") or 0) >= 20]
    if len(signal_camps) >= 2 and total_queue_ready > 0:
        # Only allocate budget to campaigns that actually have email-ready leads waiting (never starve total daily send!)
        funded = [c for c in active if int(c.get("queue_ready") or 0) > 0]
        floor = 10 if len(funded) > 1 else 0
        alloc = {c["slug"]: 0 for c in active}
        remaining = max(0, budget - floor * len(funded))
        weights = {}
        for c in funded:
            slug = c["slug"]
            alloc[slug] = floor
            q = int(c.get("queue_ready") or 0)
            score = max(1.0, float(c.get("conversion_score") or 0) + 15.0)
            weights[slug] = score * (1.0 if q >= 25 else 0.4)
        w_sum = sum(weights.values()) or 1.0
        for c in funded:
            slug = c["slug"]
            share = int(round(remaining * (weights[slug] / w_sum)))
            alloc[slug] = min(int(c.get("queue_ready") or 0), alloc[slug] + share)
        diff = budget - sum(alloc.values())
        if diff != 0 and funded:
            for c in sorted(funded, key=lambda x: -(int(x.get("queue_ready") or 0) - alloc[x["slug"]])):
                slug = c["slug"]
                room = int(c.get("queue_ready") or 0) - alloc[slug]
                if diff > 0 and room > 0:
                    add = min(diff, room)
                    alloc[slug] += add
                    diff -= add
                elif diff < 0 and alloc[slug] > floor:
                    sub = min(-diff, alloc[slug] - floor)
                    alloc[slug] -= sub
                    diff += sub
                if diff == 0:
                    break

        changed = any(int(c.get("daily_cap") or 0) != alloc.get(c["slug"]) for c in active)
        if changed:
            hub_api(hub_url, token, "POST", "/api/campaigns/rebalance", {
                "allocations": alloc,
                "reason": "Auto-promoted top-converting campaigns with exploration floor",
            })
            parts = [f"{k.replace('bdg-', '')}={v}" for k, v in sorted(alloc.items(), key=lambda kv: -kv[1])]
            rebalance_note = "rebalanced: " + ", ".join(parts)

    st = load_state()
    alerts = st.setdefault("alerts", {})
    today = datetime.date.today().isoformat()
    metrics = {m.get("metric_key"): m for m in (caps.get("metrics") or [])}
    advisories = []

    today_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    d1_read_pct = float((metrics.get(f"d1_reads_{today_utc}") or metrics.get("cf_d1_daily_reads") or {}).get("pct") or 0)
    d1_write_pct = float((metrics.get("cf_d1_daily_writes") or {}).get("pct") or 0)
    if (d1_read_pct >= 85 or d1_write_pct >= 88) and alerts.get("cf_paid_5") != today:
        advisories.append(
            f"⚡ *Upgrade Suggested — Cloudflare Workers Paid ($5/mo):* D1 Reads `{d1_read_pct:.0f}%` / D1 Writes `{d1_write_pct:.0f}%`. Upgrading unlocks 25B reads/mo & 50M writes/mo so Bootpie harvests 24/7 with zero write-brakes."
        )
        alerts["cf_paid_5"] = today

    brevo_pct = float((metrics.get("brevo_daily_emails") or {}).get("pct") or 0)
    paid_packs = int(mon.get("customers") or 0)
    if total_queue_ready >= 500 and brevo_pct >= 90 and (total_replied >= 1 or paid_packs >= 1) and alerts.get("brevo_20k") != today:
        advisories.append(
            f"📈 *Upgrade Suggested — Brevo Starter 20k (~$29-$32/mo):* Queue has `{total_queue_ready}` email-ready leads, daily Brevo usage is `{brevo_pct:.0f}%`, and replies/conversions are proven (`{total_replied}` replies, `{paid_packs}` paid). Jump straight to **Starter 20k (~667/day)** — skip Starter 5k ($9)!"
        )
        alerts["brevo_20k"] = today

    if total_queue_ready < 200 and alerts.get("brave_paid") != today:
        advisories.append(
            f"🔎 *Lead Supply Watch:* Email-ready queue dropped to `{total_queue_ready}` (<200). Consider running extra 0-Brave OSM/NPI sweeps or adding $5 Brave Search credits."
        )
        alerts["brave_paid"] = today

    if advisories:
        post_slack(general_wh, "\n".join(advisories))
        save_state(st)

    if st.get("last_digest_date") != today:
        top4 = sorted(active, key=lambda c: float(c.get("conversion_score") or 0), reverse=True)[:4]
        top_str = " | ".join(
            f"{c['slug'].replace('bdg-', '')} (`{c['daily_cap']}/d`, {c['open_rate']}% open, {c['reply_rate']}% reply)"
            for c in top4
        )
        lines = [
            f"📊 *BDG Daily Conversion & Growth Scorecard ({today})*",
            f"• Outreach: `{total_sent}` sent · `{total_replied}` replies · `{total_won}` won · `{total_queue_ready}` email-ready queued",
            f"• Lead Monetization ($10 Pack): `{int(mon.get('counter_offered') or 0)}` pitched · `{int(mon.get('samples_sent') or 0)}` free 5-packs · `{paid_packs}` paid (`${float(mon.get('revenue_earned') or 0):.2f}`)",
            f"• Bandwidth Optimizer: {rebalance_note}",
            f"• Top Campaigns: {top_str}",
        ]
        post_slack(private_wh, "\n".join(lines))
        st["last_digest_date"] = today
        save_state(st)

    summary = f"queue={total_queue_ready}, sent={total_sent}, replied={total_replied}, won={total_won}, paid_packs={paid_packs} | {rebalance_note} | advisories={len(advisories)}"
    report_run("pi-growth-optimizer", "ok", int((time.time() - t0) * 1000), summary)
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-growth-optimizer", "error", 0, f"Failed: {exc}")
        raise
