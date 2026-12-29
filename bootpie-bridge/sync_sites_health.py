#!/usr/bin/env python3
"""Sync live HTTP uptime & TLS SSL expiry for all tracked domains into BDG Hub v2."""
import datetime
import json
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request
import time
import hub_telemetry

ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
env = dict(line.strip().split("=", 1) for line in open(ENV_PATH) if "=" in line and not line.startswith("#"))
HUB_URL = env["BDG_HUB_URL"].rstrip("/")
TOKEN = env["BDG_HUB_API_TOKEN"]


def api(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/json", "User-Agent": "BDG-Bridge/2.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{HUB_URL}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode())


def check_ssl(domain):
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((domain, 443), timeout=8) as sock:
            with ctx.wrap_socket(sock, server_hostname=domain) as ssock:
                cert = ssock.getpeercert()
                not_after = cert.get("notAfter")
                if not_after:
                    dt = datetime.datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z")
                    return dt.strftime("%Y-%m-%d")
    except Exception:
        return None
    return None


def check_http(domain):
    for url in (f"https://{domain}/", f"https://www.{domain}/", f"http://{domain}/"):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BDG-Hub-Monitor/2.0"})
            with urllib.request.urlopen(req, timeout=10) as r:
                if 200 <= r.status < 400:
                    return "up"
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                return "up"
        except Exception:
            continue
    return "down"


def main():
    sites = api("GET", "/api/sites").get("sites", [])
    summary = {"checked": 0, "up": 0, "down": 0, "ssl_updated": 0}
    for s in sites:
        domain = s["domain"]
        status = check_http(domain)
        ssl_exp = check_ssl(domain)
        payload = {"uptime_status": status}
        if ssl_exp:
            payload["ssl_expires_at"] = ssl_exp
            summary["ssl_updated"] += 1
        api("PATCH", f"/api/sites/{urllib.parse.quote(domain)}/health", payload)
        summary["checked"] += 1
        summary[status] += 1
        exp_str = ssl_exp or "n/a"
        print(f"  {domain:30s} status={status:4s} ssl_expires={exp_str}")
    print("SUMMARY:", json.dumps(summary))

    # Brevo lead signal sync now runs natively every 15m on Cloudflare (cf-brevo-sync)


if __name__ == "__main__":
    _t0 = time.time()
    try:
        main()
        hub_telemetry.report_run("pi-sites-health", "success", int((time.time() - _t0) * 1000), summary="Sites health & ecosystem sync completed", category="uptime")
    except Exception as _e:
        hub_telemetry.report_run("pi-sites-health", "error", int((time.time() - _t0) * 1000), error_message=str(_e), category="uptime")
        raise

import subprocess
subprocess.run(["/usr/bin/python3", "/home/chris/bdg-bridge/sync_ecosystem.py"], check=False)
