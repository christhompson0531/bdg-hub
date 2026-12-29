#!/usr/bin/python3
"""Checks real backup artifacts on AX86U + Pi and reports telemetry to Cakeboot."""
import glob, os, sys, time
sys.path.insert(0, "/home/chris/bdg-bridge")
import hub_telemetry

def check_latest(pattern, svc_key, max_age_hours, unit_label, div, extra):
    files = sorted(glob.glob(pattern))
    if not files:
        hub_telemetry.report_run(svc_key, "error", 0, f"No files matched {pattern}", runtime="bootpie_cron", category="backups")
        return
    p = files[-1]
    age_h = (time.time() - os.path.getmtime(p)) / 3600.0
    sz = round(os.path.getsize(p) / div, 1)
    msg = f"{os.path.basename(p)} ({sz} {unit_label}, age {age_h:.1f}h, {len(files)} retained {extra})"
    status = "success" if age_h <= max_age_hours else "error"
    hub_telemetry.report_run(svc_key, status, 1000, msg, runtime="bootpie_cron", category="backups")
    print(f"[{svc_key}] {status}: {msg}")

check_latest("/mnt/ax86u-misc/bootpie-backups/daily/bootpie-state-*.tar.gz", "pi-daily-backup", 30, "MB", 1024*1024, "on AX86U")
check_latest("/mnt/ax86u-misc/bootpie-backups/weekly-images/bootpie-card-*.img.gz", "pi-weekly-image-backup", 192, "GB", 1024**3, "on AX86U")
check_latest("/home/chris/family-os/backups/family-os-backup-*.tar.gz.enc", "family-os-backup", 30, "KB", 1024, "AES-256 Pi+AX86U")
