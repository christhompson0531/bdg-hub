#!/usr/bin/env python3
"""
BDG Weekly Encrypted Off-Site Backup -> Cloudflare KV (bdg-offsite-backups, 1 GB Free Tier)
  1. Exports full Cakeboot 2.0 D1 database (bdg-hub-db) via bdg-backup-vault Worker.
  2. Safely copies bootpie n8n database.sqlite (online SQLite backup API, zero downtime!)
     + /home/chris/bdg-bridge, /home/chris/ssl-renew (configs/scripts), /home/chris/bootpie-health (scripts), /home/chris/n8n.
  3. Compresses (gzip -9) & encrypts (AES-256-CBC PBKDF2) locally before upload.
  4. Saves encrypted D1 copy locally to /mnt/ax86u-misc/bootpie-backups/d1/ as well.
  5. Retains last 8 weekly snapshots per kind in Cloudflare KV (~55 MB total / 1,000 MB free).
"""
import datetime
import gzip
import json
import time
import hub_telemetry
import os
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
import urllib.request

ENV_PATH = "/home/chris/.config/bootstrap/backup.env"
SLACK_WEBHOOK = ""  # Redacted for GitHub; set in ~/.config/bootstrap/slack.env on Bootpie
KEEP_COUNT = 8

env = dict(l.strip().split("=", 1) for l in open(ENV_PATH) if "=" in l and not l.startswith("#"))
WORKER_URL = env["BACKUP_WORKER_URL"].rstrip("/")
API_TOKEN = env["BACKUP_API_TOKEN"]
ENC_KEY = env["BACKUP_ENC_KEY"]


def worker_req(method, path, data=None, headers=None, timeout=60):
    hdrs = {"Authorization": f"Bearer {API_TOKEN}", "User-Agent": "BDG-Backup/1.0"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(f"{WORKER_URL}{path}", data=data, method=method, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def encrypt_bytes(raw_bytes):
    with tempfile.TemporaryDirectory() as td:
        in_p = os.path.join(td, "in.bin")
        out_p = os.path.join(td, "out.enc")
        with open(in_p, "wb") as f:
            f.write(raw_bytes)
        sub_env = dict(os.environ, BDG_ENC_PASS=ENC_KEY)
        subprocess.run(
            ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-salt",
             "-in", in_p, "-out", out_p, "-pass", "env:BDG_ENC_PASS"],
            check=True, env=sub_env,
        )
        return open(out_p, "rb").read()


def post_slack(text):
    try:
        req = urllib.request.Request(
            SLACK_WEBHOOK,
            data=json.dumps({"text": text}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=15).read()
    except Exception:
        pass


def main():
    stamp = datetime.date.today().isoformat()
    report = {"date": stamp}

    # 1. Full Cakeboot 2.0 D1 dump
    d1_raw = worker_req("GET", "/d1-dump", timeout=60)
    d1_meta = json.loads(d1_raw.decode("utf-8"))
    d1_gz = gzip.compress(d1_raw, compresslevel=9)
    d1_enc = encrypt_bytes(d1_gz)
    d1_key = f"d1-{stamp}.json.gz.enc"
    d1_up = json.loads(worker_req("PUT", f"/snapshot/{d1_key}", data=d1_enc, headers={"X-Backup-Kind": "d1"}).decode())
    report["d1"] = {
        "key": d1_key,
        "tables": d1_meta.get("table_count"),
        "rows": d1_meta.get("total_rows"),
        "enc_bytes": len(d1_enc),
        "sha256": d1_up.get("sha256", "")[:12],
    }

    # Also save local encrypted D1 copy to AX86 router drive if mounted
    ax_d1 = "/mnt/ax86u-misc/bootpie-backups/d1"
    if os.path.isdir("/mnt/ax86u-misc/bootpie-backups"):
        os.makedirs(ax_d1, exist_ok=True)
        with open(os.path.join(ax_d1, d1_key), "wb") as f:
            f.write(d1_enc)
        # Keep last 12 on router drive
        old_local = sorted(os.listdir(ax_d1))
        for fn in old_local[:-12]:
            try:
                os.remove(os.path.join(ax_d1, fn))
            except Exception:
                pass

    # 2. bootpie n8n database + BDG automation configs/scripts (online backup, zero n8n downtime!)
    with tempfile.TemporaryDirectory() as td:
        raw_db = os.path.join(td, "n8n_raw.sqlite")
        clean_db = os.path.join(td, "n8n_database.sqlite")
        subprocess.run(["docker", "cp", "n8n:/home/node/.n8n/database.sqlite", raw_db], check=True)
        # Use sqlite3 online backup API into clean file (compact + consistent)
        src = sqlite3.connect(raw_db)
        dst = sqlite3.connect(clean_db)
        src.backup(dst)
        dst.close()
        src.close()

        tar_path = os.path.join(td, "bootpie.tar.gz")
        with tarfile.open(tar_path, "w:gz", compresslevel=9) as tf:
            tf.add(clean_db, arcname="n8n/database.sqlite")
            for base_dir, skip_names in [
                ("/home/chris/bdg-bridge", {"__pycache__"}),
                ("/home/chris/n8n", {"database.sqlite.bak-20261206"}),
                ("/home/chris/bootpie-health", {"cloudflared", "__pycache__"}),
                ("/home/chris/ssl-renew", {"dehydrated", "__pycache__"}),
                ("/home/chris/.config/bootstrap", set()),
            ]:
                if not os.path.isdir(base_dir):
                    continue
                for root, dirs, files in os.walk(base_dir):
                    dirs[:] = [d for d in dirs if d not in skip_names]
                    for fn in files:
                        if fn in skip_names or fn.endswith(".log") or fn.endswith(".bak"):
                            continue
                        full = os.path.join(root, fn)
                        rel = os.path.relpath(full, "/home/chris")
                        tf.add(full, arcname=rel)
        pi_enc = encrypt_bytes(open(tar_path, "rb").read())

    pi_key = f"bootpie-{stamp}.tar.gz.enc"
    pi_up = json.loads(worker_req("PUT", f"/snapshot/{pi_key}", data=pi_enc, headers={"X-Backup-Kind": "bootpie"}, timeout=120).decode())
    report["bootpie"] = {
        "key": pi_key,
        "enc_bytes": len(pi_enc),
        "sha256": pi_up.get("sha256", "")[:12],
    }

    # 3. Prune snapshots beyond KEEP_COUNT per prefix
    snaps = json.loads(worker_req("GET", "/snapshots").decode()).get("keys", [])
    pruned = []
    for prefix in ("d1-", "bootpie-"):
        matching = sorted([k["name"] for k in snaps if k["name"].startswith(prefix)])
        for old_key in matching[:-KEEP_COUNT]:
            worker_req("DELETE", f"/snapshot/{old_key}")
            pruned.append(old_key)
    report["pruned"] = pruned
    report["total_kv_snapshots"] = len(snaps) - len(pruned)

    d1_kb = round(len(d1_enc) / 1024, 1)
    pi_mb = round(len(pi_enc) / (1024 * 1024), 2)
    post_slack(
        f"☁️ *BDG Off-Site Encrypted Backup Complete ({stamp})*\n"
        f"• Cakeboot 2.0 D1 (`bdg-hub-db`): `{d1_meta.get('table_count')} tables / {d1_meta.get('total_rows')} rows` → `{d1_kb} KB` encrypted (Cloudflare KV + AX86)\n"
        f"• `bootpie` n8n + automation stack: `{pi_mb} MB` encrypted (Cloudflare KV, zero n8n downtime)\n"
        f"• Retained snapshots in Cloudflare KV: `{report['total_kv_snapshots']}` (pruned: `{len(pruned)}`)"
    )
    print(json.dumps(report))


if __name__ == "__main__":
    _t0 = time.time()
    try:
        main()
        hub_telemetry.report_run("pi-offsite-backup", "success", int((time.time() - _t0) * 1000), summary="Off-site encrypted backup (D1 + bootpie) uploaded to Cloudflare KV", category="backups")
    except Exception as _e:
        hub_telemetry.report_run("pi-offsite-backup", "error", int((time.time() - _t0) * 1000), error_message=str(_e), category="backups")
        raise
