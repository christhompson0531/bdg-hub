#!/usr/bin/env python3
"""
BDG Pi Auto-Fix Watchdog (runs every 15 minutes via system crontab):
  1. Auto-heals any stale (>1.35x expected) or failing Pi/SCR automation once per 30m cooldown.
  2. Caps bridge/family-os log files cleanly at 500 KB (keeps last 250 KB) to prevent SD fill.
  3. Checks disk space on / (>80%) and /mnt/ax86u-misc (>92%), alerting #bdg-private Slack (24h cooldown).
"""
import datetime
import glob
import json
import os
import shutil
import subprocess
import time
import urllib.request

ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
STATE_PATH = "/home/chris/bdg-bridge/.pi_watchdog_state.json"
COOLDOWN_SEC = 1800  # 30 min per service
DISK_ALERT_COOLDOWN_SEC = 86400  # 24h
MAX_LOG_BYTES = 512 * 1024
KEEP_LOG_BYTES = 256 * 1024

SERVICE_CMDS = {
    "scr-brevo-outreach": ["/usr/bin/python3", "/home/chris/bdg-bridge/scr_brevo_sync.py"],
    "pi-sites-health": ["/usr/bin/python3", "/home/chris/bdg-bridge/sync_sites_health.py"],
    "pi-idle-value-worker": ["/usr/bin/python3", "/home/chris/bdg-bridge/idle_value_worker.py"],
    "pi-capacities-sync": ["/usr/bin/python3", "/home/chris/bdg-bridge/sync_capacities.py"],
    "pi-lead-replies-sync": ["/usr/bin/python3", "/home/chris/bdg-bridge/sync_lead_replies.py"],
    "pi-spam-buyers-sync": ["/usr/bin/python3", "/home/chris/bdg-bridge/sync_spam_buyers.py"],
    "pi-intent-feed-monitor": ["/usr/bin/python3", "/home/chris/bdg-bridge/intent_feed_monitor.py"],
    "pi-upwork-monitor": ["/usr/bin/python3", "/home/chris/bdg-bridge/upwork_monitor.py"],
    "pi-deep-crawl-enricher": ["/usr/bin/flock", "-n", "/tmp/bdg_free_harvest.lock", "/usr/bin/python3", "/home/chris/bdg-bridge/deep_crawl_enricher.py", "--limit", "40"],
    "pi-scr-dealer-scout": ["/usr/bin/python3", "/home/chris/bdg-bridge/scr_dealer_scout.py"],
    "pi-ga4-audit": ["/usr/bin/python3", "/home/chris/bdg-bridge/nightly_ga_audit.py"],
    "pi-uptime-check": ["/usr/bin/python3", "/home/chris/bdg-bridge/uptime_check.py"],
    "pi-ssl-renew": ["/usr/bin/python3", "/home/chris/ssl-renew/auto_renew.py"],
    "pi-seo-audit": ["/usr/bin/python3", "/home/chris/bdg-bridge/weekly_seo_audit.py"],
    "pi-domain-hygiene": ["/usr/bin/python3", "/home/chris/bdg-bridge/weekly_domain_hygiene.py"],
    "pi-security-audit": ["/usr/bin/python3", "/home/chris/bdg-bridge/weekly_security_audit.py"],
    "pi-offsite-backup": ["/usr/bin/python3", "/home/chris/bdg-bridge/offsite_backup.py"],
}


def load_env(path):
    if not os.path.exists(path):
        return {}
    return dict(
        line.strip().split("=", 1)
        for line in open(path)
        if "=" in line and not line.strip().startswith("#")
    )


def rotate_logs():
    trimmed = []
    patterns = [
        "/home/chris/bdg-bridge/*.log",
        "/home/chris/family-os/*.log",
        "/tmp/uptime_check.log",
        "/tmp/sync_lead_replies.log",
        "/tmp/sync_spam_buyers.log",
    ]
    for pat in patterns:
        for fp in glob.glob(pat):
            try:
                sz = os.path.getsize(fp)
                if sz > MAX_LOG_BYTES:
                    with open(fp, "rb") as f:
                        f.seek(-KEEP_LOG_BYTES, os.SEEK_END)
                        tail = f.read()
                    nl = tail.find(b"\n")
                    if nl > 0:
                        tail = tail[nl + 1:]
                    with open(fp, "wb") as f:
                        f.write(tail)
                    trimmed.append(f"{os.path.basename(fp)} ({sz//1024}K->{len(tail)//1024}K)")
            except Exception:
                pass
    return trimmed


def check_disks(state, now_ts):
    alerts = []
    checks = [("/", 80, "bootpie SD card"), ("/mnt/ax86u-misc", 92, "AX86 router USB backup drive")]
    stats = {}
    for mount, thresh, label in checks:
        if not os.path.exists(mount):
            continue
        u = shutil.disk_usage(mount)
        pct = round((u.used / u.total) * 100.0, 1) if u.total else 0.0
        free_gb = round(u.free / (1024 ** 3), 1)
        stats[mount] = {"pct": pct, "free_gb": free_gb}
        if pct >= thresh:
            alerts.append(f"• *{label}* (`{mount}`): *{pct}%* used ({free_gb} GB free, threshold {thresh}%)")

    alerted = False
    if alerts and (now_ts - float(state.get("_disk_alert_ts", 0)) >= DISK_ALERT_COOLDOWN_SEC):
        # Prefer private Slack webhook if configured, fallback to slack.env
        slack_url = load_env(SLACK_ENV).get("SLACK_PRIVATE_WEBHOOK") or load_env(SLACK_ENV).get("SLACK_WEBHOOK_URL")
        if slack_url:
            body = json.dumps({"text": ":floppy_disk: *bootpie Disk Space Warning*\n" + "\n".join(alerts)}).encode()
            try:
                req = urllib.request.Request(slack_url.strip().strip("\"").strip("\x27"), data=body, headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=10):
                    alerted = True
                    state["_disk_alert_ts"] = now_ts
            except Exception:
                pass
    return stats, alerts, alerted


def main():
    t_run_start = time.monotonic()
    env = load_env(ENV_PATH)
    url = env["BDG_HUB_URL"].rstrip("/") + "/api/automations?summary_only=1"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": "Bearer " + env["BDG_HUB_API_TOKEN"],
            "User-Agent": "BDG-Bridge/2.0",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode())

    services = data.get("services", data.get("automations", []))
    now_dt = datetime.datetime.now(datetime.timezone.utc)
    now_ts = time.time()

    state = {}
    if os.path.exists(STATE_PATH):
        try:
            state = json.load(open(STATE_PATH))
        except Exception:
            state = {}

    healed, skipped, failed = [], [], []
    for s in services:
        sk = s.get("service_key", "")
        if sk not in SERVICE_CMDS or not s.get("enabled", 1):
            continue
        st = s.get("status", "unknown")
        lr = s.get("last_run_at") or ""
        exp = float(s.get("expected_interval_min") or 60)
        age_min = None
        if lr:
            try:
                dt = datetime.datetime.fromisoformat(lr.replace(" ", "T").replace("Z", "")).replace(tzinfo=datetime.timezone.utc)
                age_min = (now_dt - dt).total_seconds() / 60.0
            except Exception:
                pass

        is_stale = age_min is not None and age_min > exp * 1.35
        is_failing = st == "failing"
        if not is_stale and not is_failing:
            continue

        if now_ts - float(state.get(sk, 0)) < COOLDOWN_SEC:
            skipped.append(f"{sk} (cooldown)")
            continue

        state[sk] = now_ts
        json.dump(state, open(STATE_PATH, "w"))
        try:
            res = subprocess.run(SERVICE_CMDS[sk], capture_output=True, text=True, timeout=180)
            if res.returncode == 0:
                healed.append(sk)
            else:
                failed.append(f"{sk}: rc={res.returncode}")
        except Exception as e:
            failed.append(f"{sk}: {e}")

    trimmed = rotate_logs()
    disk_stats, disk_alerts, disk_alerted = check_disks(state, now_ts)
    json.dump(state, open(STATE_PATH, "w"))

    print(json.dumps({
        "ts": now_dt.isoformat(),
        "healed": healed,
        "skipped": skipped,
        "failed": failed,
        "logs_trimmed": trimmed,
        "disks": disk_stats,
        "disk_alerts": len(disk_alerts),
    }))
    try:
        import hub_telemetry
        hub_telemetry.report_run("pi-watchdog", "success", int((time.monotonic() - t_run_start) * 1000), f"healed={len(healed)}, failed={len(failed)}", runtime="bootpie_cron", category="operations")
    except Exception:
        pass


if __name__ == "__main__":
    main()
