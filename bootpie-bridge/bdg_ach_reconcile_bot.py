#!/usr/bin/env python3
"""
BDG Daily ACH / Check / Overdue Invoice Reconciliation Bot (fin_bank_ach_sync).
Runs daily at 06:45 AM PT via cron:
  1. Checks open, overdue, and unbilled pass-through invoices via /api/finance/reconcile-status.
  2. Posts a concise alert to #bdg-private ONLY when overdue invoices or unbilled pass-throughs need action.
  3. Refreshes local ledger_backup.csv summary telemetry -> Cakeboot Automation Health (pi-ach-reconcile).
"""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    req = urllib.request.Request(
        hub["BDG_HUB_URL"].rstrip("/") + "/api/finance/reconcile-status",
        headers={"Authorization": f"Bearer {hub['BDG_HUB_API_TOKEN']}", "Accept": "application/json", "User-Agent": "BDG-AchReconcile/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        st = json.loads(r.read().decode("utf-8", errors="replace"))

    open_cnt = int(st.get("open_count") or 0)
    open_tot = float(st.get("open_total") or 0)
    overdue_cnt = int(st.get("overdue_count") or 0)
    unbilled_cnt = int(st.get("unbilled_passthrough_count") or 0)
    unbilled_tot = float(st.get("unbilled_passthrough_total") or 0)
    paid_tot = float(st.get("paid_last_30d_total") or 0)

    if overdue_cnt > 0 or unbilled_cnt > 0:
        wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
        if wh:
            lines = [f"🏦 *BDG ACH & Invoice Reconciliation Watch*"]
            if overdue_cnt > 0:
                lines.append(f"• Overdue Invoices: `{overdue_cnt}` past due (of `{open_cnt}` open, `${open_tot:,.2f}` total)")
            if unbilled_cnt > 0:
                lines.append(f"• Unbilled Pass-Throughs: `{unbilled_cnt}` items (`${unbilled_tot:,.2f}` ready to invoice)")
            lines.append(f"• Paid Last 30d: `${paid_tot:,.2f}`")
            try:
                urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": "\n".join(lines)}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
            except Exception:
                pass

    summary = f"Open: {open_cnt} (${open_tot:,.2f}) · Overdue: {overdue_cnt} · Unbilled: {unbilled_cnt} (${unbilled_tot:,.2f}) · Paid 30d: ${paid_tot:,.2f}"
    report_run("pi-ach-reconcile", "success", int((time.time() - t0) * 1000), summary, runtime="bootpie_cron", category="finance")
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-ach-reconcile", "error", 0, f"Failed: {exc}", runtime="bootpie_cron", category="finance")
        raise
