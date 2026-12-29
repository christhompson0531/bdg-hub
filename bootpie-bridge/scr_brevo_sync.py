#!/usr/bin/env python3
"""
Short Circuit Repair - Brevo Dealer Outreach & Sync.
Polls SCR's Brevo account & transactional events API and reports live health to:
  1. SCR Cakeboot 2.0 Automation Health (shortcircuitrepair.cakeboot.com)
  2. BDG Hub Customer Automations (cakeboot.bootstrapdigitalgroup.com/automations)
Outbound sending stays safely gated (OUTBOUND_ENABLED=False) until unveil.
"""
import json, os, time, urllib.request

BREVO_KEY_PATH = "/home/chris/.config/bootstrap/scr-brevo.key"
HUB_ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
OUTBOUND_ENABLED = False

def main():
    t0 = time.time()
    brevo_key = open(BREVO_KEY_PATH).read().strip()
    env = dict(l.strip().split("=", 1) for l in open(HUB_ENV_PATH) if "=" in l and not l.startswith("#"))
    tok = env["BDG_HUB_API_TOKEN"]

    # Check account status
    acct_req = urllib.request.Request(
        "https://api.brevo.com/v3/account",
        headers={"api-key": brevo_key, "Accept": "application/json", "User-Agent": "SCR-BrevoSync/2.0"},
    )
    with urllib.request.urlopen(acct_req, timeout=15) as r:
        acct = json.loads(r.read().decode())

    # Check recent events (last 50)
    ev_req = urllib.request.Request(
        "https://api.brevo.com/v3/smtp/statistics/events?limit=50",
        headers={"api-key": brevo_key, "Accept": "application/json", "User-Agent": "SCR-BrevoSync/2.0"},
    )
    with urllib.request.urlopen(ev_req, timeout=15) as r:
        ev_data = json.loads(r.read().decode())
    events = ev_data.get("events") or []
    plan_credits = 0
    for p in acct.get("plan") or []:
        if p.get("type") == "free":
            plan_credits = int(p.get("credits") or 0)

    elapsed_ms = int((time.time() - t0) * 1000)
    mode = "active" if OUTBOUND_ENABLED else "connected (outbound paused)"
    summary = f"Brevo {mode} · {len(events)} recent events synced · {plan_credits} free credits remaining"
    details = {
        "email": acct.get("email"),
        "events_synced": len(events),
        "free_credits_remaining": plan_credits,
        "outbound_enabled": OUTBOUND_ENABLED,
    }
    hdrs = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "User-Agent": "SCR-BrevoSync/2.0"}

    # 1. Report to SCR Cakeboot 2.0 Automation Health
    req1 = urllib.request.Request(
        "https://try.cakeboot.com/api/internal/tenant-automations/report",
        data=json.dumps({
            "slug": "shortcircuitrepair",
            "service_key": "brevo-dealer-outreach",
            "name": "Brevo Dealer Outreach & Sync",
            "runtime": "bootpie_n8n",
            "category": "email",
            "schedule": "Hourly Sync (Outbound Paused)",
            "status": "healthy",
            "duration_ms": elapsed_ms,
            "summary": summary,
            "details": details,
        }).encode(),
        method="POST", headers=hdrs,
    )
    urllib.request.urlopen(req1, timeout=15).read()

    # 2. Report to BDG Hub Customer Automations
    req2 = urllib.request.Request(
        env["BDG_HUB_URL"].rstrip("/") + "/api/automations/report",
        data=json.dumps({
            "service_key": "scr-brevo-outreach",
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
    urllib.request.urlopen(req2, timeout=15).read()
    print("SCR_BREVO_SYNC_OK:", summary)

if __name__ == "__main__":
    main()
