#!/usr/bin/env python3
"""Lightweight idle-aware site uptime & TLS expiry monitor for bootpie."""
import argparse
import concurrent.futures
import datetime
import fcntl
import json
import os
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

URLS = [
    "https://bootstrapdigitalgroup.com",
    "https://cakeboot.bootstrapdigitalgroup.com",
    "https://mixedwiki.com",
    "https://mixedwiki.com/verda",
    "https://cakeboot.com",
    "https://echoandglowphoto.com",
    "https://mrdigitalonline.com",
    "https://thechristhompson.com",
    "https://rashmirustagi.com",
    "https://rashmisrecipes.com",
    "https://designedbypreetimovie.com",
    "https://drdawnoncareers.com",
    "https://execpsyc.com",
    "https://workpsyc.com",
    "https://careerpsyc.com",
    "https://shortcircuitrepair.com",
    "https://shortcircuitrepair.com/contacts/administration",
    "https://thecorecompanies.com",
    "https://corebuildersgc.com",
    "https://corebuildersgc.co",
    "https://adamflowerstenor.com",
    "http://dawnmariegraham.com",
    "http://dawnoncareers.com",
    "http://drdawngraham.com",
]

STATE_FILE = "/tmp/bdg_uptime_state.json"
LOCK_FILE = "/tmp/bdg_uptime.lock"
HEAVY_SCRIPTS = (
    "lead_scanner.py",
    "offsite_backup.py",
    "weekly_security_audit.py",
    "sync_sites_health.py",
    "nightly_ga_audit.py",
)
COOLDOWN_SEC = 115          # >= ~2 minutes between runs
MAX_SECOND_IN_MIN = 20      # require >= 40s left in the current minute
MAX_LOAD_1M = 1.5
CONSECUTIVE_FAILURES_THRESHOLD = 2
DOWN_COOLDOWN_SEC = 4 * 3600
SSL_WARN_DAYS = 7
SLACK_WEBHOOK = ""  # Redacted for GitHub; set in ~/.config/bootstrap/slack.env on Bootpie


def is_heavy_job_running():
    try:
        for pid in os.listdir("/proc"):
            if not pid.isdigit():
                continue
            try:
                with open(f"/proc/{pid}/cmdline", "rb") as f:
                    cmd = f.read().replace(b"\x00", b" ").decode("utf-8", "ignore")
                if any(s in cmd for s in HEAVY_SCRIPTS):
                    return True
            except OSError:
                continue
    except OSError:
        pass
    return False


def load_state():
    try:
        with open(STATE_FILE, "r") as f:
            return json.load(f)
    except Exception:
        return {"last_run": 0, "sites": {}, "ssl_warned_at": {}}


def save_state(state):
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(state, f)
    os.replace(tmp, STATE_FILE)


def post_slack(text):
    req = urllib.request.Request(
        SLACK_WEBHOOK,
        data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        r.read()


def check_http(url):
    for attempt in range(2):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Uptime/2.0)"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=8) as r:
                if 200 <= r.status < 400:
                    return {"ok": True, "status": r.status}
                return {"ok": False, "msg": f"HTTP {r.status}"}
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                return {"ok": True, "status": e.code}
            return {"ok": False, "msg": f"HTTP {e.code}"}
        except Exception as e:
            if attempt == 0:
                time.sleep(1.2)
                continue
            return {"ok": False, "msg": str(e)}
    return {"ok": False, "msg": "Unknown HTTP error"}


def check_tls(hostname, port=443):
    ctx = ssl.create_default_context()
    for attempt in range(2):
        try:
            with socket.create_connection((hostname, port), timeout=8) as sock:
                with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                    cert = ssock.getpeercert()
                    not_after = cert.get("notAfter")
                    if not not_after:
                        return {"ok": False, "msg": "Missing notAfter"}
                    exp_dt = datetime.datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=datetime.timezone.utc)
                    now_dt = datetime.datetime.now(datetime.timezone.utc)
                    days = (exp_dt - now_dt).total_seconds() / 86400.0
                    if days <= 0:
                        return {"ok": False, "msg": "TLS expired (" + exp_dt.strftime("%Y-%m-%d") + ")"}
                    return {"ok": True, "days": days, "expires": exp_dt.strftime("%Y-%m-%d")}
        except Exception as e:
            if attempt == 0:
                time.sleep(1.2)
                continue
            return {"ok": False, "msg": f"TLS error: {e}"}
    return {"ok": False, "msg": "Unknown TLS error"}


def check_one(url):
    parsed = urllib.parse.urlparse(url)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        f_http = ex.submit(check_http, url)
        f_tls = ex.submit(check_tls, parsed.hostname, parsed.port or 443) if parsed.scheme == "https" else None
        http_res = f_http.result()
        tls_res = f_tls.result() if f_tls else None
    return url, http_res, tls_res




def check_bdg_hub_canary():
    """External canary check: verifies bdg-hub /api/automations returns 200 with live services."""
    try:
        env = {}
        with open(os.path.expanduser("~/.config/bootstrap/bdg-hub.env")) as f:
            for line in f:
                if "=" in line and not line.startswith("#"):
                    k, v = line.strip().split("=", 1)
                    env[k.strip()] = v.strip().strip("\x27\"")
        url = env["BDG_HUB_URL"].rstrip("/") + "/api/automations?summary_only=1"
        tok = env["BDG_HUB_API_TOKEN"]
        req = urllib.request.Request(
            url,
            headers={"Authorization": f"Bearer {tok}", "User-Agent": "BDG-Uptime-Canary/2.0"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            body = json.loads(r.read().decode("utf-8", errors="replace"))
            svcs = body.get("services") or []
            if r.status == 200 and len(svcs) >= 10:
                return {"ok": True, "status": 200, "services": len(svcs)}
            return {"ok": False, "msg": f"HTTP {r.status}, services={len(svcs)}"}
    except urllib.error.HTTPError as e:
        return {"ok": False, "msg": f"HTTP {e.code} on /api/automations (possible bad deploy)"}
    except Exception as e:
        return {"ok": False, "msg": str(e)}


def report_telemetry(up_count, total_count, elapsed_s, alerts_count, site_updates=None):
    try:
        env = {}
        with open(os.path.expanduser("~/.config/bootstrap/bdg-hub.env")) as f:
            for line in f:
                if "=" in line and not line.startswith("#"):
                    k, v = line.strip().split("=", 1)
                    env[k.strip()] = v.strip().strip("\x27\"")
        url = env["BDG_HUB_URL"].rstrip("/") + "/api/automations/report"
        tok = env["BDG_HUB_API_TOKEN"]
        payload = {
            "service_key": "pi-uptime-check",
            "runtime": "bootpie_cron",
            "category": "uptime",
            "status": "success",
            "duration_ms": int(elapsed_s * 1000),
            "trigger_type": "cron",
            "summary": f"{up_count}/{total_count} sites up in {elapsed_s:.2f}s (alerts={alerts_count})",
            "details": {"up": up_count, "total": total_count, "alerts": alerts_count},
            "site_updates": site_updates or [],
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Authorization": f"Bearer {tok}", "User-Agent": "BDG-Bridge/2.0", "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            r.read()
    except Exception as e:
        print(f"Telemetry report warn: {e}", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Bypass time-window, cooldown, and idle guards")
    args = parser.parse_args()

    lock_f = open(LOCK_FILE, "w")
    try:
        fcntl.flock(lock_f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return 0

    now = time.time()
    state = load_state()

    if not args.force:
        sec = datetime.datetime.now().second
        if sec > MAX_SECOND_IN_MIN:
            return 0
        if now - float(state.get("last_run", 0)) < COOLDOWN_SEC:
            return 0
        if os.getloadavg()[0] >= MAX_LOAD_1M or is_heavy_job_running():
            return 0

    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(check_one, URLS))

    today_la = datetime.datetime.now(ZoneInfo("America/Los_Angeles")).strftime("%Y-%m-%d")
    site_state = state.setdefault("sites", {})
    ssl_warned = state.setdefault("ssl_warned_at", {})
    alerts = []
    up_count = 0
    site_map = {}

    for url, http_res, tls_res in results:
        healthy = http_res["ok"] and (tls_res is None or tls_res["ok"])
        _dom = (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.")
        if _dom and _dom not in site_map:
            site_map[_dom] = {"domain": _dom, "status": "up" if healthy else "down", "ssl_expires_at": (tls_res or {}).get("expires") or ""}
        prev = site_state.get(url, {"failures": 0, "alerted": False, "last_alert": 0})
        if healthy:
            up_count += 1
            if prev.get("alerted"):
                ssl_note = f" (SSL valid, {int(tls_res["days"])}d left)" if tls_res else ""
                alerts.append(f"✅ *Site Recovered:* {url}\n• Status: HTTP {http_res["status"]}{ssl_note}")
            site_state[url] = {"failures": 0, "alerted": False, "last_alert": 0}
            if tls_res and tls_res["ok"]:
                if tls_res["days"] <= SSL_WARN_DAYS:
                    if ssl_warned.get(url) != today_la:
                        alerts.append(f"⚠️ *SSL expiration warning:* {url}\n• Certificate expires in {int(tls_res["days"])} day(s) ({tls_res["expires"]})")
                        ssl_warned[url] = today_la
                else:
                    ssl_warned.pop(url, None)
        else:
            failures = int(prev.get("failures", 0)) + 1
            alerted = bool(prev.get("alerted", False))
            last_alert = float(prev.get("last_alert", 0))
            err_msg = http_res["msg"] if not http_res["ok"] else tls_res["msg"]
            if failures == CONSECUTIVE_FAILURES_THRESHOLD:
                try:
                    subprocess.Popen(['/usr/bin/python3', '/home/chris/bdg-bridge/auto_heal_site.py', url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                except Exception:
                    pass
            if failures >= CONSECUTIVE_FAILURES_THRESHOLD and (not alerted or (now - last_alert) >= DOWN_COOLDOWN_SEC):
                alerts.append(f"🚨 *Site Alert:* {url}\n• Details: {err_msg}\n• Consecutive failed runs: {failures}")
                alerted = True
                last_alert = now
            site_state[url] = {"failures": failures, "alerted": alerted, "last_alert": last_alert}

    state["last_run"] = time.time()
    save_state(state)

    for msg in alerts:
        try:
            post_slack(msg)
        except Exception as e:
            print(f"Slack post error: {e}", file=sys.stderr)

    elapsed = time.time() - t0
    last_d1_sync = float(state.get("last_d1_sync", 0))
    if alerts or (now - last_d1_sync) >= 900 or args.force:
        report_telemetry(up_count, len(URLS), elapsed, len(alerts), list(site_map.values()))
        state["last_d1_sync"] = time.time()
        save_state(state)
    print(f"[uptime_check] {up_count}/{len(URLS)} up in {elapsed:.2f}s (alerts={len(alerts)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
