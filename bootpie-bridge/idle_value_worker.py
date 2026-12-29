#!/usr/bin/env python3
"""
BDG Idle Value Worker (runs every 30 min via cron, zero AI tokens):
  Checks if bootpie is idle (loadavg < 1.2, MemAvailable >= 180 MiB, n8n up,
  and /tmp/bdg_free_harvest.lock free). When idle, runs ONE highest-ROI chunk:
    1. Expiring SCR Brave quota (last 7 days of month & SCR < 850/995)
    2. Free OSM local refill (bdg-local, 0 BDG Brave)
    3. Free OSM national harvest (bdg-usa-heartland, 0 BDG Brave)
    4. Free OSM industrial harvest (bdg-us-industrial, 0 BDG Brave)
  Never touches BDG Brave quota (995/mo). Reports telemetry as pi-idle-value-worker.
"""
import calendar
import datetime
import fcntl
import json
import os
import subprocess
import sys
import time
import urllib.request

LOCK_PATH = "/tmp/bdg_free_harvest.lock"
STATE_PATH = "/home/chris/bdg-bridge/.idle_value_state.json"
SCR_QUOTA_PATH = "/home/chris/bdg-bridge/.scr_brave_quota.json"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
BRIDGE_DIR = "/home/chris/bdg-bridge"


def load_json(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


def mem_available_mb():
    try:
        for line in open("/proc/meminfo"):
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) / 1024.0
    except Exception:
        pass
    return 999.0


def n8n_healthy():
    try:
        with urllib.request.urlopen("http://127.0.0.1:5678/healthz", timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


def post_slack(text):
    if not os.path.exists(SLACK_ENV):
        return
    env = {}
    for line in open(SLACK_ENV):
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.strip().split("=", 1)
            env[k] = v.strip().strip("\"").strip("\x27")
    url = env.get("SLACK_PRIVATE_WEBHOOK") or env.get("SLACK_WEBHOOK_URL")
    if not url:
        return
    body = json.dumps({"text": text}).encode()
    try:
        urllib.request.urlopen(urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}), timeout=10)
    except Exception:
        pass


def report(status, dur_ms, msg):
    try:
        sys.path.insert(0, BRIDGE_DIR)
        import hub_telemetry
        hub_telemetry.report_run("pi-idle-value-worker", status, dur_ms, msg, runtime="bootpie_cron", category="leads")
    except Exception:
        pass


def cf_d1_usage_today():
    try:
        cf_env = {}
        cf_path = "/home/chris/.config/bootstrap/cloudflare.env"
        if not os.path.exists(cf_path):
            return 0, 0
        for line in open(cf_path):
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.strip().split("=", 1)
                cf_env[k] = v.strip().strip("\"\x27")
        tok = cf_env.get("CLOUDFLARE_API_TOKEN", "")
        acct = cf_env.get("CLOUDFLARE_ACCOUNT_ID", "")
        if not tok or not acct:
            return 0, 0
        today_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
        gql = {
            "query": "query($acct: string!, $d: string!) { viewer { accounts(filter: {accountTag: $acct}) { d1AnalyticsAdaptiveGroups(limit: 10, filter: {date_geq: $d, date_leq: $d}) { sum { rowsRead rowsWritten } } } } }",
            "variables": {"acct": acct, "d": today_utc},
        }
        req = urllib.request.Request(
            "https://api.cloudflare.com/client/v4/graphql",
            data=json.dumps(gql).encode("utf-8"),
            headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            gdata = json.loads(r.read().decode())
        groups = (((gdata.get("data") or {}).get("viewer") or {}).get("accounts") or [{}])[0].get("d1AnalyticsAdaptiveGroups") or []
        rr = sum(int((g.get("sum") or {}).get("rowsRead", 0) or 0) for g in groups)
        rw = sum(int((g.get("sum") or {}).get("rowsWritten", 0) or 0) for g in groups)
        return rr, rw
    except Exception:
        return 0, 0


def format_result_summary(task_name, rc, stdout, dur_s):
    lines = [ln.strip() for ln in (stdout or "").splitlines() if ln.strip()]
    if rc != 0:
        tail = " | ".join(lines[-2:])[:160]
        return f"{task_name} failed (exit {rc}, {dur_s}s): {tail}" if tail else f"{task_name} failed (exit {rc}, {dur_s}s)"
    # Parse lead_scanner.py JSON SUMMARY line if present
    for ln in reversed(lines):
        if ln.startswith("SUMMARY:"):
            try:
                s = json.loads(ln[len("SUMMARY:"):].strip())
                aud = int(s.get("audited_alive", 0) or 0)
                iss = int(s.get("with_issues", 0) or 0)
                qual = int(s.get("qualified", 0) or 0)
                em = int(s.get("qualified_email_ready", 0) or 0)
                ins = int(s.get("inserted", 0) or 0)
                if aud == 0:
                    return f"{task_name} ({dur_s}s): 0 fresh sites found"
                return f"{task_name} ({dur_s}s): {aud} audited · {iss} issues · {qual} qualified ({em} email-ready) · {ins} inserted"
            except Exception:
                pass
    # Parse scr_dealer_scout.py summary
    if "scr-dealer-scout" in task_name:
        joined = " | ".join(lines[-3:])
        if "HTTP Error 402" in joined:
            return f"{task_name} ({dur_s}s): paused (HTTP 402 — free credits exhausted)"
        return f"{task_name} ({dur_s}s): " + joined[:140]
    # Clean fallback
    tail = " | ".join(lines[-1:])[:160]
    return f"{task_name} ({dur_s}s): {tail}" if tail else f"{task_name} ({dur_s}s): ok"


def main():
    t0 = time.monotonic()

    # Non-blocking harvest lock
    lock_fd = open(LOCK_PATH, "a+")
    try:
        fcntl.flock(lock_fd.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        dur = int((time.monotonic() - t0) * 1000)
        msg = "Skipped: another harvest job is already running"
        print(f"[IDLE] {msg}")
        report("success", dur, msg)
        return 0

    try:
        load1 = os.getloadavg()[0]
        avail_mb = mem_available_mb()
        if load1 >= 1.2:
            msg = f"Skipped: Pi CPU busy (load {load1:.2f})"
            print(f"[IDLE] {msg}")
            report("success", int((time.monotonic() - t0) * 1000), msg)
            return 0
        swap_free_mb = 0.0
        try:
            for _l in open("/proc/meminfo"):
                if _l.startswith("SwapFree:"):
                    swap_free_mb = int(_l.split()[1]) / 1024.0
                    break
        except Exception:
            pass
        min_mem = 64.0 if swap_free_mb >= 1500.0 else 180.0
        if avail_mb < min_mem:
            msg = f"Skipped: low memory ({avail_mb:.0f} MiB free, {swap_free_mb:.0f} MiB swap)"
            print(f"[IDLE] {msg}")
            report("success", int((time.monotonic() - t0) * 1000), msg)
            return 0
        if not n8n_healthy():
            msg = "Skipped: n8n offline (game mode)"
            print(f"[IDLE] {msg}")
            report("success", int((time.monotonic() - t0) * 1000), msg)
            return 0

        now = datetime.datetime.now()
        last_day = calendar.monthrange(now.year, now.month)[1]
        days_left = last_day - now.day
        ym = now.strftime("%Y-%m")
        scr_q = load_json(SCR_QUOTA_PATH, {"month": ym, "used": 0})
        scr_used = int(scr_q.get("used", 0)) if scr_q.get("month") == ym else 0

        state = load_json(STATE_PATH, {"idx": 0})
        idx = int(state.get("idx", 0))

        # Priority 1: burn expiring SCR Brave quota in last 7 days of month (< 85% of 995)
        if days_left <= 7 and scr_used < 850 and state.get("scr_402_month") != ym:
            task_name = f"scr-dealer-scout (used={scr_used}/995, {days_left}d left)"
            cmd = ["/usr/bin/python3", f"{BRIDGE_DIR}/scr_dealer_scout.py", "--max-queries", "15"]
        else:
            d1_reads, d1_writes = cf_d1_usage_today()
            if d1_reads >= 4_000_000:
                msg = f"Skipped: D1 read brake ({d1_reads / 1_000_000:.2f}M / 4.00M rows read)"
                print(f"[IDLE] {msg}")
                report("success", int((time.monotonic() - t0) * 1000), msg)
                return 0
            if d1_writes >= 85_000:
                today_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
                alert_flag = os.path.join(BRIDGE_DIR, ".d1_writes_85_alert_date.txt")
                try:
                    prev_d = open(alert_flag).read().strip() if os.path.exists(alert_flag) else ""
                    if prev_d != today_utc:
                        env_s = {}
                        if os.path.exists(SLACK_ENV):
                            for _l in open(SLACK_ENV):
                                if "=" in _l and not _l.strip().startswith("#"):
                                    _k, _v = _l.strip().split("=", 1)
                                    env_s[_k.strip()] = _v.strip().strip("\"").strip("\x27")
                        _gen_url = env_s.get("SLACK_WEBHOOK") or env_s.get("SLACK_WEBHOOK_URL")
                        if _gen_url:
                            _body = json.dumps({"text": f":warning: *D1 Rows Written hit 85%* ({d1_writes:,} / 100,000 today UTC `{today_utc}`) — pausing idle discovery campaigns until 4:00 PM PT reset."}).encode()
                            urllib.request.urlopen(urllib.request.Request(_gen_url, data=_body, headers={"Content-Type": "application/json"}), timeout=10)
                            with open(alert_flag, "w") as _af:
                                _af.write(today_utc)
                except Exception:
                    pass
                msg = f"Skipped: D1 write brake ({d1_writes:,} / 85,000 rows written — 85%)"
                print(f"[IDLE] {msg}")
                report("success", int((time.monotonic() - t0) * 1000), msg)
                return 0
            # Priority 2-4: rotate free 0-Brave tasks (bias local refill)
            cycle = [
                ("osm-local", ["/usr/bin/python3", f"{BRIDGE_DIR}/lead_scanner.py", "--mode", "osm", "--ring", "local", "--campaign", "bdg-local", "--limit", "80"]),
                ("osm-national", ["/usr/bin/python3", f"{BRIDGE_DIR}/lead_scanner.py", "--mode", "osm", "--ring", "national", "--campaign", "bdg-usa-heartland", "--limit", "80"]),
                ("osm-industrial", ["/usr/bin/python3", f"{BRIDGE_DIR}/lead_scanner.py", "--mode", "osm", "--ring", "industrial", "--campaign", "bdg-us-industrial", "--limit", "80"]),
            ]
            task_name, cmd = cycle[idx % len(cycle)]
            state["idx"] = (idx + 1) % len(cycle)
            save_json(STATE_PATH, state)

        print(f"[IDLE] Running {task_name} (load1={load1:.2f}, mem={avail_mb:.0f}MiB)", flush=True)
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
        dur = int((time.monotonic() - t0) * 1000)
        dur_s = max(1, dur // 1000)
        raw_tail = " | ".join(line.strip() for line in (res.stdout or "").splitlines()[-3:] if line.strip())
        msg = format_result_summary(task_name, res.returncode, res.stdout, dur_s)
        print(f"[IDLE] Done: {msg}", flush=True)
        if "HTTP Error 402" in raw_tail and "scr-dealer-scout" in task_name:
            state["scr_402_month"] = ym
            save_json(STATE_PATH, state)
        report("success" if res.returncode == 0 else "error", dur, msg)

        if res.returncode == 0 and ("qualified" in msg or "imported" in raw_tail):
            if "0 qualified" not in msg and "0 fresh sites" not in msg and "imported\x27: 0" not in raw_tail:
                post_slack(f":gear: *Bootpie Idle Worker* — {msg}")
        return res.returncode
    except Exception as e:
        dur = int((time.monotonic() - t0) * 1000)
        msg = f"error: {e}"
        print(f"[IDLE] {msg}", file=sys.stderr)
        report("error", dur, msg)
        return 1
    finally:
        try:
            fcntl.flock(lock_fd.fileno(), fcntl.LOCK_UN)
            lock_fd.close()
        except Exception:
            pass


if __name__ == "__main__":
    sys.exit(main())
