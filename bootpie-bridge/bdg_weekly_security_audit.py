#!/usr/bin/env python3
"""
BDG Weekly Comprehensive Security Audit & Safe Auto-Heal (pi-weekly-security-audit).
Runs weekly Mondays at 06:30 AM PT on bootpie3/bootpie5:
  1. Host & Secret Hygiene (safe auto-heal): enforces chmod 600 on ~/.config/bootstrap/*,
     checks sshd PasswordAuthentication, and counts pending apt security updates.
  2. Cakeboot & BDG Auth/TLS Posture: verifies HTTPS + HSTS + unauthenticated /api/* -> 401.
  3. Cloudflare Zone Posture: checks SSL mode (strict), Always Use HTTPS, Min TLS >= 1.2
     on BDG zones (when cloudflare.env token is present).
  4. Family OS Encrypted Backup Freshness: checks ~/family-os/backup.log (<36h).
  5. Reports to Automation Health (pi-weekly-security-audit) & posts scorecard to #bdg-private.
"""
import argparse
import glob
import json
import os
import ssl
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

CONF_DIR = os.path.expanduser("~/.config/bootstrap")
SLACK_ENV = os.path.join(CONF_DIR, "slack.env")
HUB_ENV = os.path.join(CONF_DIR, "bdg-hub.env")
CF_ENV = os.path.join(CONF_DIR, "cloudflare.env")
CTX = ssl.create_default_context()


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def check_and_heal_secrets():
    healed = []
    checked = 0
    for fp in sorted(glob.glob(os.path.join(CONF_DIR, "*"))):
        if not os.path.isfile(fp):
            continue
        checked += 1
        mode = stat.S_IMODE(os.stat(fp).st_mode)
        if mode & 0o077:
            os.chmod(fp, 0o600)
            healed.append(os.path.basename(fp))
    return checked, healed


def check_host_hardening():
    issues = []
    # Check sshd PasswordAuthentication
    try:
        out = subprocess.check_output(["grep", "-Rih", "PasswordAuthentication", "/etc/ssh/sshd_config", "/etc/ssh/sshd_config.d/"], stderr=subprocess.DEVNULL, text=True)
        lines = [l.strip().lower() for l in out.splitlines() if l.strip() and not l.strip().startswith("#")]
        if any("passwordauthentication yes" in l for l in lines):
            issues.append("sshd PasswordAuthentication is enabled")
    except Exception:
        pass

    # Check pending security updates (non-destructive dry check)
    sec_updates = 0
    try:
        out = subprocess.check_output(["apt-get", "-s", "upgrade"], stderr=subprocess.DEVNULL, text=True, timeout=20)
        sec_updates = sum(1 for l in out.splitlines() if l.startswith("Inst ") and "-security" in l.lower())
        if sec_updates > 0:
            issues.append(f"{sec_updates} pending apt security update(s)")
    except Exception:
        pass

    # Check Family OS encrypted backup freshness (<36h)
    backup_log = os.path.expanduser("~/family-os/backup.log")
    if os.path.exists(backup_log):
        age_h = (time.time() - os.path.getmtime(backup_log)) / 3600.0
        if age_h > 36:
            issues.append(f"Family OS backup.log stale ({age_h:.1f}h old)")
    return issues, sec_updates


def check_endpoints():
    issues = []
    # Public HTTPS + HSTS checks
    for url in [
        "https://cakeboot.bootstrapdigitalgroup.com/",
        "https://try.cakeboot.com/",
        "https://bootstrapdigitalgroup.com/",
    ]:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BDG-SecAudit/1.0"})
            with urllib.request.urlopen(req, timeout=10, context=CTX) as r:
                hdrs = {k.lower(): v for k, v in r.headers.items()}
                if "strict-transport-security" not in hdrs:
                    issues.append(f"Missing HSTS header on {url}")
        except urllib.error.HTTPError as e:
            if e.code >= 500:
                issues.append(f"{url} returned HTTP {e.code}")
        except Exception as e:
            issues.append(f"{url} unreachable: {e}")

    # Auth enforcement check: unauthenticated /api/transactions must return 401
    try:
        req = urllib.request.Request(
            "https://cakeboot.bootstrapdigitalgroup.com/api/transactions",
            headers={"User-Agent": "BDG-SecAudit/1.0"},
        )
        with urllib.request.urlopen(req, timeout=10, context=CTX) as r:
            if r.status == 200:
                issues.append("CRITICAL: /api/transactions returned 200 without auth!")
    except urllib.error.HTTPError as e:
        if e.code not in (401, 403):
            issues.append(f"/api/transactions unauth returned HTTP {e.code} (expected 401)")
    except Exception:
        pass
    return issues


def check_cloudflare_zones():
    cf = load_env(CF_ENV)
    tok = cf.get("CLOUDFLARE_API_TOKEN") or cf.get("CF_API_TOKEN") or ""
    if not tok:
        return [], 0
    issues = []
    checked = 0
    for zname in ("bootstrapdigitalgroup.com", "cakeboot.com", "shadowplanapp.com"):
        try:
            req = urllib.request.Request(
                f"https://api.cloudflare.com/client/v4/zones?name={zname}",
                headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
            )
            zres = json.loads(urllib.request.urlopen(req, timeout=10).read().decode())
            zones = zres.get("result") or []
            if not zones:
                continue
            zid = zones[0]["id"]
            checked += 1
            sreq = urllib.request.Request(
                f"https://api.cloudflare.com/client/v4/zones/{zid}/settings",
                headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
            )
            sres = json.loads(urllib.request.urlopen(sreq, timeout=10).read().decode())
            smap = {x["id"]: x["value"] for x in (sres.get("result") or [])}
            if smap.get("ssl") not in ("strict", "full"):
                issues.append(f"CF {zname}: ssl={smap.get('ssl')} (recommend strict)")
            if smap.get("always_use_https") != "on":
                issues.append(f"CF {zname}: always_use_https={smap.get('always_use_https')}")
            if str(smap.get("min_tls_version") or "") < "1.2":
                issues.append(f"CF {zname}: min_tls_version={smap.get('min_tls_version')}")
        except Exception:
            continue
    return issues, checked


def post_slack(msg):
    sl = load_env(SLACK_ENV)
    hub = load_env(HUB_ENV)
    wh = sl.get("SLACK_FINANCE_WEBHOOK_URL") or hub.get("SLACK_FINANCE_WEBHOOK_URL") or sl.get("SLACK_WEBHOOK")
    if not wh:
        return False
    req = urllib.request.Request(
        wh,
        data=json.dumps({"text": msg}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.status < 300


def main():
    t0 = time.monotonic()
    p = argparse.ArgumentParser()
    p.add_argument("--no-slack", action="store_true")
    args = p.parse_args()

    sec_checked, healed_files = check_and_heal_secrets()
    host_issues, sec_updates = check_host_hardening()
    endpoint_issues = check_endpoints()
    cf_issues, cf_checked = check_cloudflare_zones()

    all_issues = host_issues + endpoint_issues + cf_issues
    healed_note = f"auto-healed {len(healed_files)} secret file perms" if healed_files else "0 perms needed heal"
    summary = (
        f"Secrets {sec_checked} ({healed_note}) · CF zones {cf_checked} · "
        f"Auth/HSTS OK={len(endpoint_issues) == 0} · Issues={len(all_issues)}"
    )
    print("OK:", summary)
    if healed_files:
        print("  Healed:", ", ".join(healed_files))
    for iss in all_issues:
        print("  Issue:", iss)

    if not args.no_slack:
        lines = [
            f":shield: *BDG Weekly Comprehensive Security Audit*",
            f"• *Secrets Hygiene:* `{sec_checked}` config files checked (`{healed_note}`)",
            f"• *Endpoints & Auth:* {'All HTTPS/HSTS/401 checks passed' if not endpoint_issues else f'{len(endpoint_issues)} issue(s)'}",
            f"• *Cloudflare Zones:* `{cf_checked}` checked",
        ]
        if all_issues:
            lines.append("• *Action Needed:*")
            for iss in all_issues[:8]:
                lines.append(f"  - {iss}")
        else:
            lines.append("• *Overall:* All checks green ✅")
        try:
            post_slack("\n".join(lines))
        except Exception as e:
            print(f"[WARN] Slack post failed: {e}")

    report_run(
        "pi-weekly-security-audit",
        "success",
        int((time.monotonic() - t0) * 1000),
        summary,
        runtime="bootpie_cron",
        category="security",
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-weekly-security-audit", "error", 0, f"Failed: {exc}", runtime="bootpie_cron", category="security")
        raise
