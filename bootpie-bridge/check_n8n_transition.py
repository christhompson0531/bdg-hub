#!/usr/bin/env python3
"""
Single-transition n8n online/offline watcher for Bootpie Game Mode (e.g., Double Dragon).
Sends EXACTLY ONE Slack message when n8n goes offline:
  "n8n for the bootpie is offline"
Stays completely silent while n8n remains stopped, and sends EXACTLY ONE message on recovery:
  "n8n for the bootpie is back online"
"""
import json
import os
import subprocess
import urllib.request

STATE_FILE = "/home/chris/bdg-bridge/.n8n_online_state.json"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"


def load_env(path):
    d = {}
    if not os.path.exists(path):
        return d
    for line in open(path):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            d[k.strip()] = v.strip().strip("\"\x27")
    return d


def is_n8n_running():
    res = subprocess.run(["pgrep", "-f", "^n8n$|^node.*n8n"], capture_output=True, text=True)
    if res.returncode == 0 and res.stdout.strip():
        return True
    # Fallback HTTP check on local port 5678
    try:
        with urllib.request.urlopen("http://127.0.0.1:5678/healthz", timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


def post_slack(msg):
    hub = load_env(HUB_ENV)
    hub_url = hub.get("BDG_HUB_URL", "").rstrip("/")
    tok = hub.get("BDG_HUB_API_TOKEN", "")
    # Prefer #bdg-private via /api/upwork/notify; fallback to slack.env webhook
    if hub_url and tok:
        try:
            req = urllib.request.Request(
                f"{hub_url}/api/upwork/notify",
                data=json.dumps({"text": msg}).encode("utf-8"),
                method="POST",
                headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "User-Agent": "BDG-N8nGuard/1.0"},
            )
            with urllib.request.urlopen(req, timeout=10) as r:
                if r.status == 200:
                    return True
        except Exception:
            pass
    slack_url = load_env(SLACK_ENV).get("SLACK_WEBHOOK", "")
    if slack_url:
        req = urllib.request.Request(slack_url, data=json.dumps({"text": msg}).encode("utf-8"), headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status == 200
    return False


def main():
    cur = is_n8n_running()
    prev = None
    try:
        prev = json.load(open(STATE_FILE)).get("online")
    except Exception:
        prev = cur  # Seed without false alert on first install

    if prev is True and cur is False:
        post_slack("n8n for the bootpie is offline")
        print("[N8N] Transition online -> offline (sent 1 Slack notice)")
    elif prev is False and cur is True:
        post_slack("n8n for the bootpie is back online")
        print("[N8N] Transition offline -> online (sent 1 Slack notice)")
    else:
        print(f"[N8N] No transition (online={cur})")

    with open(STATE_FILE, "w") as f:
        json.dump({"online": cur}, f)


if __name__ == "__main__":
    main()
