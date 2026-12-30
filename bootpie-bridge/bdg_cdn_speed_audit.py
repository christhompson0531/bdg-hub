#!/usr/bin/env python3
"""
BDG Weekly CDN Unification, Speed Audit & Koushik AI Handoff Bot (ops_cdn_speed_koushik).
Runs weekly Mondays at 07:15 AM PT via cron:
  1. Fetches all active monitored sites from Cakeboot (/api/sites).
  2. Live-probes each site for TTFB response speed (ms), HTTPS status, and Cloudflare CDN header.
  3. Identifies slow outliers (>1500ms) or direct-origin sites NOT behind Cloudflare CDN.
  4. Posts a concise Koushik AI Handoff queue summary to #bdg-private (only non-automated human tasks).
  5. Reports telemetry to Cakeboot Automation Health (pi-cdn-speed-audit).
"""
import json
import os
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


def probe_cdn_speed(domain):
    t0 = time.time()
    try:
        req = urllib.request.Request(f"https://{domain}/", method="GET", headers={"User-Agent": "BDG-CdnSpeedAudit/1.0"})
        with urllib.request.urlopen(req, timeout=10, context=CTX) as r:
            r.read(8192)
            ms = int((time.time() - t0) * 1000)
            hdrs = {k.lower(): v for k, v in r.headers.items()}
            is_cf = "cf-ray" in hdrs or "cloudflare" in hdrs.get("server", "").lower()
            return {"domain": domain, "status": r.status, "ttfb_ms": ms, "cloudflare": is_cf}
    except Exception:
        return {"domain": domain, "status": 0, "ttfb_ms": None, "cloudflare": False}


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    req = urllib.request.Request(
        hub["BDG_HUB_URL"].rstrip("/") + "/api/sites",
        headers={"Authorization": f"Bearer {hub['BDG_HUB_API_TOKEN']}", "Accept": "application/json", "User-Agent": "BDG-CdnSpeedAudit/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        sites = [s for s in (json.loads(r.read().decode()).get("sites") or []) if not s.get("is_inactive")]

    results = [probe_cdn_speed(s["domain"]) for s in sites]
    speeds = [x["ttfb_ms"] for x in results if x["ttfb_ms"] is not None]
    avg_ms = int(sum(speeds) / len(speeds)) if speeds else 0
    cf_cnt = sum(1 for x in results if x["cloudflare"])
    slow = [x for x in results if (x["ttfb_ms"] or 0) > 1500]
    direct = [x for x in results if x["status"] and not x["cloudflare"]]

    wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
    if wh:
        lines = [
            f"⚡ *BDG Weekly CDN, Speed & Koushik AI Handoff Report*",
            f"• Active Fleet: `{len(results)}` sites · Avg TTFB: `{avg_ms} ms` · Cloudflare CDN: `{cf_cnt}/{len(results)}`",
        ]
        if slow:
            lines.append("• Slow Outliers (>1.5s, Koushik candidate): " + ", ".join(f"`{x['domain']}` ({x['ttfb_ms']}ms)" for x in slow[:5]))
        if direct:
            lines.append("• Direct-Origin (not behind Cloudflare CDN): " + ", ".join(f"`{x['domain']}`" for x in direct[:6]))
        if not slow and not direct:
            lines.append("• All sites fast & unified behind Cloudflare CDN ✅")
        try:
            urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": "\n".join(lines)}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
        except Exception:
            pass

    summary = f"Audited {len(results)} sites · avg {avg_ms}ms · CF CDN {cf_cnt}/{len(results)} · slow={len(slow)} · direct={len(direct)}"
    report_run("pi-cdn-speed-audit", "success", int((time.time() - t0) * 1000), summary, runtime="bootpie_cron", category="operations")
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-cdn-speed-audit", "error", 0, f"Failed: {exc}", runtime="bootpie_cron", category="operations")
        raise
