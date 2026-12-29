#!/usr/bin/env python3
"""Shared telemetry reporter for bootpie scripts -> BDG Hub /api/automations/report."""
import json
import os
import sys
import urllib.request

ENV_PATH = os.path.expanduser("~/.config/bootstrap/bdg-hub.env")


def report_run(
    service_key,
    status="success",
    duration_ms=0,
    summary="",
    error_message="",
    details=None,
    runtime="bootpie_n8n",
    category="operations",
    trigger_type="cron",
):
    try:
        env = {}
        with open(ENV_PATH, "r") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip("\x27\"")
        url = env["BDG_HUB_URL"].rstrip("/") + "/api/automations/report"
        tok = env["BDG_HUB_API_TOKEN"]
        payload = {
            "service_key": service_key,
            "runtime": runtime,
            "category": category,
            "status": status,
            "duration_ms": int(duration_ms),
            "trigger_type": trigger_type,
            "summary": str(summary or "")[:500],
            "error_message": str(error_message or "")[:800],
            "details": details if isinstance(details, dict) else {},
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {tok}",
                "User-Agent": "BDG-Bridge/2.0",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            r.read()
        return True
    except Exception as e:
        print(f"[hub_telemetry] warn ({service_key}): {e}", file=sys.stderr)
        return False
