#!/usr/bin/env python3
"""
BDG Capacities & Quotas Collector (Zero-AI, Hourly).
Polls cPanel/Namecheap (disk, inodes), Brave BDG + SCR monthly quotas,
Bootpie hardware (RAM, SD, temp, AX86U disk), and posts to Cakeboot v2.0
POST /api/capacities/report (which fires 24h-deduped #bdg-private warnings).
"""
import json
import os
import shutil
import ssl
import subprocess
import time
import urllib.request

import sys
sys.path.insert(0, "/home/chris/bdg-bridge")
import hub_telemetry

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
CPANEL_ENV = "/home/chris/.config/bootstrap/cpanel.env"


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


def load_json(path, default):
    try:
        return json.load(open(path))
    except Exception:
        return default


def main():
    t0 = time.monotonic()
    hub = load_env(HUB_ENV)
    hub_url = hub["BDG_HUB_URL"].rstrip("/")
    tok = hub["BDG_HUB_API_TOKEN"]

    metrics = []

    # 1. cPanel / Namecheap Quota (Disk & Inodes)
    cp = load_env(CPANEL_ENV)
    if cp.get("CPANEL_HOST") and cp.get("CPANEL_API_TOKEN"):
        host = cp["CPANEL_HOST"]
        if not host.startswith("http"):
            host = "https://" + host
        if ":2083" not in host:
            host = host.rstrip("/") + ":2083"
        try:
            req = urllib.request.Request(
                f"{host}/execute/Quota/get_quota_info",
                headers={"Authorization": "cpanel " + cp["CPANEL_USER"] + ":" + cp["CPANEL_API_TOKEN"]},
            )
            with urllib.request.urlopen(req, context=ssl.create_default_context(), timeout=15) as r:
                q = (json.loads(r.read().decode()).get("data") or {})
            mb_used = float(q.get("megabytes_used", 0))
            mb_lim = float(q.get("megabyte_limit", 51200) or 51200)
            in_used = int(q.get("inodes_used", 0))
            in_lim = int(q.get("inode_limit", 600000) or 600000)
            metrics.append({
                "metric_key": "cpanel_disk_mb",
                "provider": "Namecheap / cPanel",
                "label": "Shared Hosting Disk Space",
                "used_value": round(mb_used / 1024, 2),
                "limit_value": round(mb_lim / 1024, 2),
                "unit": "GB",
                "reset_note": "Rolling storage",
                "warn_pct": 75,
                "crit_pct": 85,
                "upgrade_hint": "Prune old backups/error_log or upgrade Stellar Plus/Business",
                "source": "cpanel_uapi",
            })
            metrics.append({
                "metric_key": "cpanel_inodes",
                "provider": "Namecheap / cPanel",
                "label": "Shared Hosting File Count (Inodes)",
                "used_value": in_used,
                "limit_value": in_lim,
                "unit": "inodes",
                "reset_note": "Hard cPanel limit",
                "warn_pct": 75,
                "crit_pct": 85,
                "upgrade_hint": "Clean old WP cache/maildir/quarantine files before hitting 600k",
                "source": "cpanel_uapi",
            })
            try:
                ru_req = urllib.request.Request(
                    f"{host}/execute/ResourceUsage/get_usages",
                    headers={"Authorization": "cpanel " + cp["CPANEL_USER"] + ":" + cp["CPANEL_API_TOKEN"]},
                )
                with urllib.request.urlopen(ru_req, context=__import__("ssl").create_default_context(), timeout=15) as rr:
                    ru_map = {x.get("id"): x for x in (json.loads(rr.read().decode()).get("data") or [])}
                mysql_it = ru_map.get("cachedmysqldiskusage") or {}
                my_used_mb = round(float(mysql_it.get("usage") or 0) / (1024 * 1024), 1)
                my_lim_mb = round(float(mysql_it.get("maximum") or 26843545600) / (1024 * 1024), 1)
                metrics.append({
                    "metric_key": "cpanel_mysql_mb",
                    "provider": "Namecheap / cPanel",
                    "label": "MySQL Database Storage (24 DBs)",
                    "used_value": my_used_mb,
                    "limit_value": my_lim_mb,
                    "unit": "MB",
                    "reset_note": "WordPress DBs (watch wp_options bloat)",
                    "warn_pct": 75,
                    "crit_pct": 85,
                    "upgrade_hint": "Prune revisions/transients on largest DBs",
                    "source": "cpanel_uapi",
                })
                bw_it = ru_map.get("bandwidth") or {}
                bw_gb = round(float(bw_it.get("usage") or 0) / (1024 ** 3), 2)
                metrics.append({
                    "metric_key": "cpanel_bandwidth_gb",
                    "provider": "Namecheap / cPanel",
                    "label": "Monthly Bandwidth (Unmetered)",
                    "used_value": bw_gb,
                    "limit_value": 500,
                    "unit": "GB",
                    "reset_note": "Resets 1st of month (soft ref 500 GB)",
                    "warn_pct": 80,
                    "crit_pct": 95,
                    "upgrade_hint": "Check for bot/scraper spikes if rising sharply",
                    "source": "cpanel_uapi",
                })
            except Exception as _re:
                print("[CAP] ResourceUsage warn:", _re, flush=True)
        except Exception as e:
            print("[CAP] cPanel warn:", e, flush=True)

    # 2. Brave Search API (BDG + SCR)
    bq = load_json("/home/chris/bdg-bridge/.brave_quota.json", {"used": 0, "cap": 995})
    metrics.append({
        "metric_key": "brave_bdg_monthly",
        "provider": "Brave Search API",
        "label": "BDG Monthly Search Quota",
        "used_value": int(bq.get("used", 0)),
        "limit_value": int(bq.get("cap", 995)),
        "unit": "queries/mo",
        "reset_note": "Resets 1st of month (soft cap 995 / 1,000 free)",
        "warn_pct": 80,
        "crit_pct": 95,
        "upgrade_hint": "Extra queries: $5 per 1,000 (hold until ROI trigger fires)",
        "source": "bootpie_quota_file",
    })
    sq = load_json("/home/chris/bdg-bridge/.scr_brave_quota.json", {"used": 0})
    metrics.append({
        "metric_key": "brave_scr_monthly",
        "provider": "Brave Search API",
        "label": "SCR Dealer Scout Monthly Quota",
        "used_value": int(sq.get("used", 0)),
        "limit_value": 995,
        "unit": "queries/mo",
        "reset_note": "Resets 1st of month (soft cap 995 / 1,000 free)",
        "warn_pct": 80,
        "crit_pct": 95,
        "upgrade_hint": "Dedicated SCR free key",
        "source": "bootpie_quota_file",
    })

    # 3. Bootpie Hardware (SD, RAM, Temp, AX86U share)
    du_root = shutil.disk_usage("/")
    metrics.append({
        "metric_key": "bootpie_sd_disk",
        "provider": "Bootpie Hardware",
        "label": "SD Card Root Storage (/)",
        "used_value": round(du_root.used / (1024**3), 2),
        "limit_value": round(du_root.total / (1024**3), 2),
        "unit": "GB",
        "reset_note": "Continuous",
        "warn_pct": 75,
        "crit_pct": 85,
        "upgrade_hint": "Trim n8n executions & rotated logs",
        "source": "bootpie_os",
    })
    if os.path.ismount("/mnt/ax86u-misc"):
        du_ax = shutil.disk_usage("/mnt/ax86u-misc")
        metrics.append({
            "metric_key": "bootpie_ax86u_disk",
            "provider": "Bootpie Hardware",
            "label": "AX86U Router Backup Share",
            "used_value": round(du_ax.used / (1024**3), 1),
            "limit_value": round(du_ax.total / (1024**3), 1),
            "unit": "GB",
            "reset_note": "Monitor only",
            "warn_pct": 92,
            "crit_pct": 96,
            "upgrade_hint": "Prune old media/archives on router USB drive",
            "source": "bootpie_os",
        })
    try:
        meminfo = {}
        for line in open("/proc/meminfo"):
            parts = line.split()
            if len(parts) >= 2:
                meminfo[parts[0].rstrip(":")] = int(parts[1])
        mem_total_mb = round(meminfo.get("MemTotal", 977000) / 1024, 1)
        mem_avail_mb = round(meminfo.get("MemAvailable", 0) / 1024, 1)
        mem_used_mb = round(mem_total_mb - mem_avail_mb, 1)
        swap_total_gb = round(meminfo.get("SwapTotal", 0) / (1024 * 1024), 1)
        swap_free_gb = round(meminfo.get("SwapFree", 0) / (1024 * 1024), 1)
        metrics.append({
            "metric_key": "bootpie_ram",
            "provider": "Bootpie Hardware",
            "label": "RAM Utilization (1 GB Pi + Swap)",
            "used_value": mem_used_mb,
            "limit_value": mem_total_mb,
            "unit": "MB",
            "reset_note": f"Live · Swap {swap_free_gb}/{swap_total_gb} GB free (warn only if offline)",
            "warn_pct": 101,
            "crit_pct": 101,
            "upgrade_hint": "Normal on 1 GB Pi with swap; check pi-capacities-sync if stale/offline",
            "source": "bootpie_os",
        })
    except Exception:
        pass
    try:
        temp_c = float(open("/sys/class/thermal/thermal_zone0/temp").read().strip()) / 1000.0
        metrics.append({
            "metric_key": "bootpie_temp_c",
            "provider": "Bootpie Hardware",
            "label": "CPU Temperature",
            "used_value": round(temp_c, 1),
            "limit_value": 85.0,
            "unit": "°C",
            "reset_note": "Throttles at 80–85°C",
            "warn_pct": 82,
            "crit_pct": 92,
            "upgrade_hint": "Check heatsink/airflow",
            "source": "bootpie_os",
        })
    except Exception:
        pass

    # 4. Cloudflare D1 (known storage baseline; read-cap note)
    metrics.append({
        "metric_key": "cf_d1_storage_mb",
        "provider": "Cloudflare",
        "label": "D1 Database Storage (bdg-hub-db)",
        "used_value": 8.11,
        "limit_value": 5120.0,
        "unit": "MB",
        "reset_note": "5M reads/day free (0036 indexes active)",
        "warn_pct": 75,
        "crit_pct": 85,
        "upgrade_hint": "Workers Paid $5/mo unlocks 25B D1 row reads/mo + higher subrequest limits",
        "source": "cf_baseline",
    })

    # 5. External / Manual Thresholds
    metrics.append({
        "metric_key": "upwork_connects",
        "provider": "Upwork",
        "label": "Available Proposal Connects (info@)",
        "used_value": 9,
        "limit_value": 23,
        "unit": "connects left",
        "pct": 60.9,
        "reset_note": "Manual snapshot (Dec 26)",
        "warn_pct": 85,
        "crit_pct": 95,
        "upgrade_hint": "Top up Connects when high-confidence 100%-AI gigs appear",
        "source": "manual_snapshot",
    })
    # Real Cloudflare D1 rows read today (UTC) via GraphQL Analytics API
    try:
        cf_env = load_env("/home/chris/.config/bootstrap/cloudflare.env")
        cf_tok = cf_env.get("CLOUDFLARE_API_TOKEN", "").strip().strip("\"\x27")
        cf_acct = cf_env.get("CLOUDFLARE_ACCOUNT_ID", "").strip().strip("\"\x27")
        if cf_tok and cf_acct:
            import datetime as _dt
            today_utc = _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%d")
            gql = {
                "query": "query($acct: string!, $d: string!) { viewer { accounts(filter: {accountTag: $acct}) { d1AnalyticsAdaptiveGroups(limit: 10, filter: {date_geq: $d, date_leq: $d}) { sum { rowsRead rowsWritten readQueries writeQueries } } workersInvocationsAdaptive(limit: 20, filter: {date_geq: $d, date_leq: $d}) { sum { requests errors } } } } }",
                "variables": {"acct": cf_acct, "d": today_utc},
            }
            greq = urllib.request.Request(
                "https://api.cloudflare.com/client/v4/graphql",
                data=json.dumps(gql).encode("utf-8"),
                headers={"Authorization": f"Bearer {cf_tok}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(greq, timeout=15) as gr:
                gdata = json.loads(gr.read().decode())
            acct_node = (((gdata.get("data") or {}).get("viewer") or {}).get("accounts") or [{}])[0]
            groups = acct_node.get("d1AnalyticsAdaptiveGroups") or []
            rows_read = sum(int((g.get("sum") or {}).get("rowsRead", 0) or 0) for g in groups)
            rows_written = sum(int((g.get("sum") or {}).get("rowsWritten", 0) or 0) for g in groups)
            read_q = sum(int((g.get("sum") or {}).get("readQueries", 0) or 0) for g in groups)
            write_q = sum(int((g.get("sum") or {}).get("writeQueries", 0) or 0) for g in groups)
            wgroups = acct_node.get("workersInvocationsAdaptive") or []
            worker_reqs = sum(int((g.get("sum") or {}).get("requests", 0) or 0) for g in wgroups)
            worker_errs = sum(int((g.get("sum") or {}).get("errors", 0) or 0) for g in wgroups)
            metrics.append({
                "metric_key": f"d1_reads_{today_utc}",
                "provider": "Cloudflare",
                "label": "D1 Rows Read Today (All 4 DBs)",
                "used_value": rows_read,
                "limit_value": 5000000,
                "unit": "rows/day",
                "pct": round((rows_read / 5000000.0) * 100.0, 2),
                "reset_note": f"{read_q:,} queries today · resets midnight UTC (4 PM PT)",
                "warn_pct": 75,
                "crit_pct": 85,
                "upgrade_hint": "Workers Paid $5/mo unlocks 25B D1 row reads/mo + higher subrequest limits",
                "source": "cf_graphql",
            })
            metrics.append({
                "metric_key": "cf_d1_daily_writes",
                "provider": "Cloudflare",
                "label": "D1 Rows Written Today (All 4 DBs)",
                "used_value": rows_written,
                "limit_value": 100000,
                "unit": "writes/day",
                "pct": round((rows_written / 100000.0) * 100.0, 2),
                "reset_note": f"{write_q:,} write queries today · resets midnight UTC (4 PM PT)",
                "warn_pct": 85,
                "crit_pct": 95,
                "upgrade_hint": "Workers Paid $5/mo unlocks 50M D1 row writes/mo",
                "source": "cf_graphql",
            })
            metrics.append({
                "metric_key": "cf_workers_requests_today",
                "provider": "Cloudflare",
                "label": "Workers Requests Today (All 6 Workers)",
                "used_value": worker_reqs,
                "limit_value": 100000,
                "unit": "reqs/day",
                "pct": round((worker_reqs / 100000.0) * 100.0, 2),
                "reset_note": f"{worker_errs:,} errors today · resets midnight UTC (4 PM PT)",
                "warn_pct": 75,
                "crit_pct": 90,
                "upgrade_hint": "Workers Paid $5/mo includes 10M reqs/mo",
                "source": "cf_graphql",
            })
            print(f"[CAP] CF D1 GraphQL {today_utc}: {rows_read:,} rowsRead across {read_q:,} queries", flush=True)
            # Fire 1x/day #general Slack warning if D1 hits 3,000,000 (60% of 5M free cap)
            d1_alert_flag = "/home/chris/bdg-bridge/.d1_3m_alert_date.txt"
            last_alert_d = open(d1_alert_flag).read().strip() if os.path.exists(d1_alert_flag) else ""
            if rows_read >= 3_000_000 and last_alert_d != today_utc:
                senv = load_env("/home/chris/.config/bootstrap/slack.env")
                gen_url = (senv.get("SLACK_WEBHOOK") or senv.get("SLACK_WEBHOOK_URL") or "").strip().strip("\"\x27")
                if gen_url:
                    msg = f":warning: *Cloudflare D1 Watch — 3M Daily Row Reads Reached*\n• Date (UTC): `{today_utc}`\n• `rowsRead`: *{rows_read:,} / 5,000,000* ({rows_read/50000:.1f}%) across `{read_q:,}` queries\n• Note: Idle BDG brake triggers at *4M*; consider Workers Paid ($5/mo) if this keeps hitting."
                    try:
                        urllib.request.urlopen(
                            urllib.request.Request(gen_url, data=json.dumps({"text": msg}).encode("utf-8"), headers={"Content-Type": "application/json"}),
                            timeout=10,
                        )
                        with open(d1_alert_flag, "w") as df:
                            df.write(today_utc)
                        print(f"[CAP] Sent 3M D1 #general warning for {today_utc}", flush=True)
                    except Exception as _se:
                        print(f"[CAP WARN] 3M D1 Slack failed: {_se}", flush=True)
    except Exception as e:
        print(f"[CAP WARN] CF D1 GraphQL failed: {e}", flush=True)

    metrics.append({
        "metric_key": "dreamhost_hosting",
        "provider": "DreamHost",
        "label": "Client Legacy Hosting (External Account)",
        "used_value": 1,
        "limit_value": 1,
        "unit": "account active",
        "pct": 100.0,
        "reset_note": "No public quota API; 1/1 active = OK",
        "warn_pct": 101,
        "crit_pct": 101,
        "upgrade_hint": "Tracked under Secret Vault & weekly payment audit",
        "source": "manual_snapshot",
    })

    req = urllib.request.Request(
        f"{hub_url}/api/capacities/report",
        data=json.dumps({"metrics": metrics}).encode("utf-8"),
        method="POST",
        headers={"Authorization": f"Bearer {tok}", "User-Agent": "BDG-Capacities/1.0", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        body = r.read().decode()
    dur_ms = int((time.monotonic() - t0) * 1000)
    print(f"[CAP] Reported {len(metrics)} metrics -> {body} ({dur_ms}ms)", flush=True)
    hub_telemetry.report_run("pi-capacities-sync", "success", dur_ms, f"Synced {len(metrics)} capacity metrics (cPanel/Brave/Bootpie/CF)", runtime="bootpie_cron", category="operations")


if __name__ == "__main__":
    main()
