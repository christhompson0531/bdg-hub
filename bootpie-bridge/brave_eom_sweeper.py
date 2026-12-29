#!/usr/bin/env python3
"""
BDG Efficiency Engine — Zero-AI End-of-Month Brave Quota Sweeper.
Checks .brave_quota.json; if surplus free monthly Brave queries would otherwise
go unused before month-end reset, runs alternating Industrial & Heartland
lead_scanner.py cycles (pure Python, zero AI tokens) under flock.
"""
import argparse
import calendar
import datetime
import fcntl
import json
import os
import subprocess
import sys

QUOTA_FILE = "/home/chris/bdg-bridge/.brave_quota.json"
LOCK_FILE = "/tmp/bdg_brave_sweeper.lock"
SCANNER = "/home/chris/bdg-bridge/lead_scanner.py"
PYTHON = "/usr/bin/python3"

# Reserve ~45 queries per remaining full day for regular daily Heartland + Industrial crons
DAILY_CRON_RESERVE = 45
# Keep a hard 5-query safety buffer below the 995 cap
SAFETY_BUFFER = 25


def load_quota():
    import time
    t0 = time.monotonic()
    now = datetime.datetime.now()
    ym = now.strftime("%Y-%m")
    try:
        with open(QUOTA_FILE, "r") as f:
            data = json.load(f)
        if data.get("month") == ym:
            return int(data.get("used", 0)), int(data.get("cap", 995))
    except Exception:
        pass
    return 0, 995


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-cycles", type=int, default=4, help="Max scanner cycles per invocation")
    parser.add_argument("--force", action="store_true", help="Ignore day-of-month check")
    parser.add_argument("--dry-run", action="store_true", help="Print plan without running scanner")
    args = parser.parse_args()

    lock_fd = open(LOCK_FILE, "w")
    try:
        fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("[SWEEPER] Another Brave sweeper run is already active; exiting.", flush=True)
        return 0

    now = datetime.datetime.now()
    last_day = calendar.monthrange(now.year, now.month)[1]
    days_remaining_after_today = max(0, last_day - now.day)

    if not args.force and days_remaining_after_today > 4:
        print(f"[SWEEPER] {now.strftime("%Y-%m-%d")}: {days_remaining_after_today} days left; waiting until last 5 days of month.", flush=True)
        return 0

    used, cap = load_quota()
    remaining = max(0, cap - used)
    reserved = days_remaining_after_today * DAILY_CRON_RESERVE + SAFETY_BUFFER
    surplus = max(0, remaining - reserved)

    print(
        f"[SWEEPER] {now.strftime("%Y-%m-%d %H:%M")} | used={used}/{cap} remaining={remaining} "
        f"| days_after_today={days_remaining_after_today} reserved={reserved} surplus={surplus}",
        flush=True,
    )

    if surplus < 25:
        print("[SWEEPER] No significant surplus to sweep; done.", flush=True)
        return 0

    if args.dry_run:
        print(f"[SWEEPER] DRY-RUN: would run up to {args.max_cycles} cycles to harvest ~{surplus} surplus queries.", flush=True)
        return 0

    # Alternate Industrial (higher bug rate & resale value) and Heartland
    targets = [
        ("industrial", "bdg-us-industrial"),
        ("heartland", "bdg-usa-heartland"),
    ]

    for i in range(args.max_cycles):
        used, cap = load_quota()
        remaining = max(0, cap - used)
        surplus = max(0, remaining - reserved)
        if surplus < 25:
            print(f"[SWEEPER] Surplus exhausted (used={used}/{cap}, remaining={remaining}). Stopping.", flush=True)
            break

        ring, campaign = targets[i % len(targets)]
        q_budget = min(45, surplus)
        cmd = [
            PYTHON,
            SCANNER,
            "--mode", "brave",
            "--ring", ring,
            "--campaign", campaign,
            "--brave-queries", str(q_budget),
            "--enrich-queries", "6",
            "--limit", "180",
        ]
        print(f"[SWEEPER] Cycle {i+1}/{args.max_cycles}: {campaign} (budget={q_budget}, limit=180)...", flush=True)
        proc = subprocess.run(cmd, capture_output=False)
        if proc.returncode != 0:
            print(f"[SWEEPER] Cycle {i+1} exited with code {proc.returncode}; continuing.", flush=True)

    used_end, cap_end = load_quota()
    msg = f"Final quota: {used_end}/{cap_end} ({cap_end - used_end} remaining)"
    print(f"[SWEEPER] Done! {msg}.", flush=True)
    try:
        import hub_telemetry
        hub_telemetry.report_run("pi-brave-eom-sweeper", "success", int((time.monotonic() - t0) * 1000), msg, runtime="bootpie_cron", category="leads")
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
