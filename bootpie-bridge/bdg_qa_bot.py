#!/usr/bin/env python3
"""
BDG Daily Autonomous QA & Smoke-Test Bot (pi-qa-bot).
Runs daily at 06:00 AM PT via cron:
  1. Syntax-compiles every Python script in /home/chris/bdg-bridge/.
  2. Live-checks core production endpoints (Cakeboot health, BDG WP homepage,
     Cakeboot 2.0 blog post, digitalwebprosdirect 301 redirect, brag-metrics,
     finance reconcile-status, campaigns performance).
  3. Verifies AI call-screen webhook blocks a synthetic robocall (allow=False).
  4. Quiet on 100% green; alerts #bdg-private ONLY if a check fails!
  5. Reports telemetry to Cakeboot Automation Health (pi-qa-bot).
"""
import glob
import json
import os
import py_compile
import ssl
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
CTX = ssl._create_unverified_context()


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    hub_url = hub["BDG_HUB_URL"].rstrip("/")
    token = hub["BDG_HUB_API_TOKEN"]
    hdrs = {"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-QABot/1.0"}

    passed = 0
    failures = []

    # 1. Python syntax QA across every Bootpie script
    py_files = sorted(glob.glob("/home/chris/bdg-bridge/*.py"))
    py_errors = []
    for pf in py_files:
        try:
            py_compile.compile(pf, doraise=True)
        except Exception as e:
            py_errors.append(f"{os.path.basename(pf)}: {e}")
    if py_errors:
        failures.append("py_compile: " + "; ".join(py_errors[:3]))
    else:
        passed += 1

    # 2. Public HTTP/301 checks
    public_checks = [
        ("Cakeboot /api/health", f"{hub_url}/api/health", 200),
        ("BDG WP Homepage", "https://bootstrapdigitalgroup.com/", 200),
        ("Cakeboot 2.0 Blog Post", "https://bootstrapdigitalgroup.com/launching-cakeboot-2-0-autonomous-agency-operating-system/", 200),
    ]
    for label, url, expected in public_checks:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BDG-QABot/1.0"})
            with urllib.request.urlopen(req, timeout=12, context=CTX) as r:
                if r.status == expected:
                    passed += 1
                else:
                    failures.append(f"{label}: HTTP {r.status} != {expected}")
        except Exception as e:
            failures.append(f"{label}: {e}")

    # 3. Verify digitalwebprosdirect.com 301 redirect
    try:
        opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=CTX))
        req = urllib.request.Request("https://digitalwebprosdirect.com/", headers={"User-Agent": "BDG-QABot/1.0"})
        try:
            resp = opener.open(req, timeout=10)
            code = resp.status
            loc = resp.headers.get("Location", "")
        except urllib.error.HTTPError as he:
            code = he.code
            loc = he.headers.get("Location", "")
        if code == 301 and "bootstrapdigitalgroup.com" in loc:
            passed += 1
        else:
            failures.append(f"dwp 301 redirect: HTTP {code} -> {loc}")
    except Exception as e:
        failures.append(f"dwp 301 redirect: {e}")

    # 4. Authenticated Cakeboot API checks
    for label, path in [
        ("brag-metrics", "/api/marketing/brag-metrics"),
        ("reconcile-status", "/api/finance/reconcile-status"),
        ("campaigns/performance", "/api/campaigns/performance"),
    ]:
        try:
            req = urllib.request.Request(f"{hub_url}{path}", headers=hdrs)
            with urllib.request.urlopen(req, timeout=15) as r:
                d = json.loads(r.read().decode("utf-8", errors="replace"))
                if d.get("ok"):
                    passed += 1
                else:
                    failures.append(f"{label}: ok!=true")
        except Exception as e:
            failures.append(f"{label}: {e}")

    # 5. Synthetic robocall block check
    try:
        req = urllib.request.Request(
            f"{hub_url}/api/webhooks/call-screen",
            data=json.dumps({"from_number": "+10000000000", "transcript": "Press 1 to verify your Google Business listing."}).encode(),
            headers={**hdrs, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as r:
            d = json.loads(r.read().decode("utf-8", errors="replace"))
            if d.get("ok") and d.get("allow") is False:
                passed += 1
            else:
                failures.append(f"call-screen: unexpected {d}")
    except Exception as e:
        failures.append(f"call-screen: {e}")

    total = passed + len(failures)
    if failures:
        wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
        if wh:
            msg = f"🧪 *BDG Daily QA Bot — {len(failures)} FAILURE(S)* ({passed}/{total} passed)\n" + "\n".join(f"• {f}" for f in failures)
            try:
                urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": msg}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
            except Exception:
                pass
        summary = f"QA FAILED: {passed}/{total} passed ({len(failures)} issue(s): {failures[0][:80]})"
        report_run("pi-qa-bot", "error", int((time.time() - t0) * 1000), summary, runtime="bootpie_cron", category="operations")
        print(summary)
    else:
        summary = f"QA ALL GREEN: {passed}/{total} checks passed ({len(py_files)} Python scripts compiled cleanly)"
        report_run("pi-qa-bot", "success", int((time.time() - t0) * 1000), summary, runtime="bootpie_cron", category="operations")
        print("OK:", summary)


if __name__ == "__main__":
    main()
