#!/usr/bin/env python3
"""
BDG Cakeboot -> Tenant Cakeboot (cakeboot-saas) Change Promoter & Reviewer.
Runs 3x/day on bootpie3:
  1. Fetches recent commits on christhompson0531/bdg-hub (main) since last cursor.
  2. Inspects changed files & diff hunks to classify each commit:
     - PORTABLE_UI_UX: shared tabs (overview, ecosystem, automations, leads, invoices, ledger, clients, sites, team, settings)
     - BDG_ONLY: bootpie-bridge/, applicants, spam-buyers, family-os, BDG-specific briefings
     - MIXED / REVIEW: touches shared backend + BDG-only logic
  3. Posts a concise Promotion Digest to #bdg-private (only when new portable/reviewable commits exist)
     so Chris & Koushik can review & promote BDG Cakeboot improvements to *.cakeboot.com/* (including SCR).
  4. Reports run status to BDG Hub Automation Health (pi-saas-promoter).
"""
import argparse
import json
import os
import re
import time
import urllib.request

STATE_PATH = os.path.expanduser("~/.config/bootstrap/saas_promoter_state.json")
HUB_ENV_PATH = os.path.expanduser("~/.config/bootstrap/bdg-hub.env")
SLACK_ENV_PATH = os.path.expanduser("~/.config/bootstrap/slack.env")
REPO = "christhompson0531/bdg-hub"

SHARED_TABS_RE = re.compile(
    r"(tab-overview|tab-ecosystem|tab-automations|tab-leads|tab-invoices|tab-ledger|"
    r"tab-clients|tab-sites|tab-team|tab-settings|renderTransactionsTable|"
    r"openUnbilledPassThroughs|loadEcosystem|loadLeads|loadInvoices|loadClients|loadSites)",
    re.I,
)
BDG_ONLY_RE = re.compile(
    r"(applicants|spam.?buyer|cf-growth-advisor|CALENDLY_URL|holiday_pause|"
    r"family.?os|bootpie-bridge/|migrations/)",
    re.I,
)


def load_env(path):
    out = {}
    if not os.path.exists(path):
        return out
    for line in open(path, encoding="utf-8", errors="ignore"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def gh_get(url):
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/vnd.github+json", "User-Agent": "BDG-SaaS-Promoter/1.0"},
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def classify_commit(commit_detail):
    sha = commit_detail["sha"][:7]
    msg = (commit_detail.get("commit", {}).get("message") or "").splitlines()[0]
    files = commit_detail.get("files") or []
    filenames = [f.get("filename", "") for f in files]

    # Purely bootpie-bridge / docs / migrations -> BDG_ONLY
    if filenames and all(
        fn.startswith(("bootpie-bridge/", "docs/", "migrations/", "scripts/", "tests/"))
        for fn in filenames
    ):
        return {"sha": sha, "msg": msg, "bucket": "BDG_ONLY", "targets": []}

    patch_blob = "\n".join((f.get("patch") or "")[:3000] for f in files)
    combined = msg + "\n" + "\n".join(filenames) + "\n" + patch_blob

    has_shared = bool(SHARED_TABS_RE.search(combined)) or any(fn == "src/ui.ts" for fn in filenames)
    has_bdg_only = bool(BDG_ONLY_RE.search(msg + "\n" + "\n".join(filenames)))

    targets = []
    if any(fn == "src/ui.ts" for fn in filenames):
        targets.append("cakeboot-saas/src/ui.ts")
    if any(fn == "src/index.ts" for fn in filenames):
        targets.append("cakeboot-saas/src/index.ts or growth-features.ts")

    if has_shared and not has_bdg_only:
        return {"sha": sha, "msg": msg, "bucket": "PORTABLE", "targets": targets}
    if has_shared and has_bdg_only:
        return {"sha": sha, "msg": msg, "bucket": "MIXED", "targets": targets}
    if has_bdg_only:
        return {"sha": sha, "msg": msg, "bucket": "BDG_ONLY", "targets": []}
    return {"sha": sha, "msg": msg, "bucket": "REVIEW", "targets": targets}


def post_slack(msg):
    sl = load_env(SLACK_ENV_PATH)
    hub = load_env(HUB_ENV_PATH)
    wh = sl.get("SLACK_FINANCE_WEBHOOK_URL") or hub.get("SLACK_FINANCE_WEBHOOK_URL") or sl.get("SLACK_WEBHOOK_URL")
    if not wh:
        return False
    req = urllib.request.Request(
        wh,
        data=json.dumps({"text": msg}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.status < 300


def main():
    t0 = time.monotonic()
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--lookback", type=int, default=10)
    args = p.parse_args()

    state = {}
    if os.path.exists(STATE_PATH):
        try:
            state = json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            state = {}
    last_sha = state.get("last_sha", "")

    commits = gh_get(f"https://api.github.com/repos/{REPO}/commits?sha=main&per_page={args.lookback}")
    new_commits = []
    for c in commits:
        if c["sha"] == last_sha and not args.dry_run:
            break
        new_commits.append(c)

    classified = []
    for c in reversed(new_commits):
        detail = gh_get(f"https://api.github.com/repos/{REPO}/commits/{c['sha']}")
        classified.append(classify_commit(detail))

    portable = [x for x in classified if x["bucket"] in ("PORTABLE", "MIXED", "REVIEW")]
    bdg_only = [x for x in classified if x["bucket"] == "BDG_ONLY"]

    summary = f"Scanned {len(classified)} bdg-hub commits: {len(portable)} portable/reviewable, {len(bdg_only)} BDG-only"
    print("OK:", summary)
    for x in classified:
        print(f"  [{x['bucket']}] {x['sha']} {x['msg']} -> {', '.join(x['targets']) or '-'}")

    if not args.dry_run:
        if commits:
            os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
            json.dump({"last_sha": commits[0]["sha"], "updated_at": time.time()}, open(STATE_PATH, "w"))

        if portable:
            lines = [
                f":rocket: *Cakeboot Tenant Promotion Queue* (`bdg-hub` → `cakeboot-saas` / `*.cakeboot.com` + SCR)",
                f"Found *{len(portable)}* recent BDG Cakeboot change(s) eligible to promote:",
            ]
            for x in portable[:8]:
                tgt = f" → `{', '.join(x['targets'])}`" if x["targets"] else ""
                lines.append(f"• `[{x['bucket']}]` `{x['sha']}` {x['msg']}{tgt}")
            lines.append("Run promotion review in Antigravity to port & deploy to `cakeboot-saas` (`try.cakeboot.com` + `shortcircuitrepair.cakeboot.com`).")
            try:
                post_slack("\n".join(lines))
            except Exception as e:
                print(f"[WARN] Slack post failed: {e}")

        try:
            from hub_telemetry import report_run
            report_run(
                "pi-saas-promoter",
                "success",
                int((time.monotonic() - t0) * 1000),
                summary,
                runtime="bootpie_cron",
                category="operations",
            )
        except Exception as e:
            print(f"[WARN] Telemetry failed: {e}")


if __name__ == "__main__":
    main()
