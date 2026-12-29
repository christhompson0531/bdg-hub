#!/usr/bin/env python3
"""
BDG AI-Assisted Site Self-Healer (/home/chris/bdg-bridge/auto_heal_site.py)
Triggered by uptime_check.py on 2 consecutive site failures (or run manually with --dry-run).
Uses read-only cPanel UAPI evidence + optional Gemini Flash triage + deterministic fallback,
executes ONLY pre-approved reversible playbooks with automatic rollback on failed verification,
and reports results to Slack (#general) and Cakeboot 2.0 Automation Health (pi-site-healer).
"""
import argparse
import datetime
import json
import os
import re
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
import hub_telemetry

CPANEL_ENV = "/home/chris/.config/bootstrap/cpanel.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
GEMINI_KEY_PATH = "/home/chris/.config/bootstrap/gemini.key"
COOLDOWN_FILE = "/tmp/bdg_heal_cooldown.json"
COOLDOWN_SEC = 2 * 3600

# cPanel docroots on business127.web-hosting.com
SITE_DOCROOTS = {
    "bootstrapdigitalgroup.com": "/home/wogach/bootstrapdigitalgroup.com",
    "mixedwiki.com": "/home/wogach/public_html",
    "cakeboot.com": "/home/wogach/cakeboot.com",
    "echoandglowphoto.com": "/home/wogach/echoandglowphoto.com",
    "rashmirustagi.com": "/home/wogach/rashmirustagi.com",
    "rashmisrecipes.com": "/home/wogach/rashmisrecipes.com",
    "designedbypreetimovie.com": "/home/wogach/designedbypreetimovie.com",
    "drdawnoncareers.com": "/home/wogach/drdawnoncareers.com",
    "shortcircuitrepair.com": "/home/wogach/shortcircuitrepair.com",
    "mrdigitalonline.com": "/home/wogach/mrdigitalonline.com",
    "thechristhompson.com": "/home/wogach/thechristhompson.com",
    "execpsyc.com": "/home/wogach/execpsyc.com",
    "workpsyc.com": "/home/wogach/workpsyc.com",
    "careerpsyc.com": "/home/wogach/careerpsyc.com",
    "adamflowerstenor.com": "/home/wogach/adamflowerstenor.com",
}

# Only non-Cloudflare Origin CA sites may use Let's Encrypt auto-renew
LETSENCRYPT_DOMAINS = {"execpsyc.com", "workpsyc.com", "careerpsyc.com", "adamflowerstenor.com"}
ALLOWED_ACTIONS = {"disable_crashing_plugin", "restore_htaccess_backup", "purge_lscache", "renew_ssl", "escalate_only"}


def load_kv(path):
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, "r", encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def post_slack(text):
    env = load_kv(SLACK_ENV)
    wh = env.get("SLACK_WEBHOOK", "")
    if not wh:
        return False
    req = urllib.request.Request(
        wh,
        data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "BDG-Healer/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            r.read()
        return True
    except Exception:
        return False


def uapi(host, user, tok, mod, fn, params=None, post=False):
    url = f"https://{host}:2083/execute/{mod}/{fn}"
    headers = {"Authorization": f"cpanel {user}:{tok}"}
    data = None
    if post:
        data = urllib.parse.urlencode(params or {}).encode("utf-8")
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if post else "GET")
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode("utf-8"))


def api2_fileop(host, user, tok, op, sourcefiles, destfiles=None):
    params = {
        "cpanel_jsonapi_apiversion": "2",
        "cpanel_jsonapi_module": "Fileman",
        "cpanel_jsonapi_func": "fileop",
        "op": op,
        "sourcefiles": sourcefiles,
    }
    if destfiles:
        params["destfiles"] = destfiles
    url = f"https://{host}:2083/json-api/cpanel?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": f"cpanel {user}:{tok}"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode("utf-8"))


def probe_http(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-Healer/1.0)"})
        with urllib.request.urlopen(req, timeout=10) as r:
            body = r.read(2048).decode("utf-8", "ignore")
            return {
                "ok": 200 <= r.status < 400,
                "status": r.status,
                "cf_cache": r.headers.get("cf-cache-status", ""),
                "server": r.headers.get("server", ""),
                "snippet": body[:300],
            }
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read(1024).decode("utf-8", "ignore")
        except Exception:
            pass
        return {"ok": False, "status": e.code, "cf_cache": e.headers.get("cf-cache-status", "") if e.headers else "", "snippet": body[:300]}
    except Exception as e:
        return {"ok": False, "status": 0, "error": str(e), "snippet": ""}


def probe_tls(hostname):
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((hostname, 443), timeout=8) as sock:
            with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                cert = ssock.getpeercert()
                na = cert.get("notAfter")
                exp = datetime.datetime.strptime(na, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=datetime.timezone.utc)
                days = (exp - datetime.datetime.now(datetime.timezone.utc)).total_seconds() / 86400.0
                return {"ok": days > 0, "days_left": round(days, 1), "expires": exp.strftime("%Y-%m-%d")}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def gather_evidence(domain, url):
    ev = {
        "domain": domain,
        "url": url,
        "http": probe_http(url),
        "tls": probe_tls(domain) if url.startswith("https://") else None,
        "docroot": SITE_DOCROOTS.get(domain, ""),
        "error_log_tail": "",
        "recent_plugins": [],
        "htaccess_backups": [],
    }
    if not ev["docroot"]:
        return ev

    cp = load_kv(CPANEL_ENV)
    host, user, tok = cp.get("CPANEL_HOST"), cp.get("CPANEL_USER"), cp.get("CPANEL_API_TOKEN")
    if not (host and user and tok):
        return ev

    try:
        lg = uapi(host, user, tok, "Fileman", "get_file_content", {"dir": ev["docroot"], "file": "error_log"})
        content = (lg.get("data") or {}).get("content", "")
        if content:
            ev["error_log_tail"] = "\n".join(content.splitlines()[-35:])
    except Exception:
        pass

    try:
        files = uapi(host, user, tok, "Fileman", "list_files", {"dir": ev["docroot"]}).get("data") or []
        ev["htaccess_backups"] = sorted(
            [f["file"] for f in files if str(f.get("file", "")).startswith(".htaccess.bak-")],
            reverse=True,
        )[:3]
    except Exception:
        pass

    try:
        pdir = f"{ev['docroot']}/wp-content/plugins"
        pfiles = uapi(host, user, tok, "Fileman", "list_files", {"dir": pdir}).get("data") or []
        now_ts = time.time()
        ev["recent_plugins"] = [
            f["file"]
            for f in pfiles
            if f.get("type") == "dir" and (now_ts - float(f.get("mtime") or 0)) <= 48 * 3600
        ][:10]
    except Exception:
        pass

    return ev


def deterministic_triage(ev):
    http_st = ev["http"].get("status", 0)
    err_log = ev.get("error_log_tail") or ""
    tls = ev.get("tls") or {}
    dom = ev["domain"]

    if ev["http"].get("ok") and (not tls or tls.get("ok", True)):
        return {"action": "escalate_only", "target": "", "reason": "Site currently responds healthy; no action needed.", "already_healthy": True}

    # 1. Expired Let's Encrypt cert on non-Origin-CA domain
    if dom in LETSENCRYPT_DOMAINS and (http_st == 526 or (tls and not tls.get("ok", True))):
        return {"action": "renew_ssl", "target": dom, "reason": f"TLS failure on Let's Encrypt domain {dom}"}

    # 2. PHP Fatal Error naming a specific WP plugin
    m = re.search(r"PHP Fatal error:.*?wp-content/plugins/([A-Za-z0-9._-]+)/", err_log)
    if m and ev.get("docroot"):
        plugin_slug = m.group(1)
        return {
            "action": "disable_crashing_plugin",
            "target": plugin_slug,
            "reason": f"PHP Fatal error in error_log points to plugin '{plugin_slug}'",
        }

    # 3. HTTP 500 with available .htaccess backup
    if http_st == 500 and ev.get("htaccess_backups"):
        return {
            "action": "restore_htaccess_backup",
            "target": ev["htaccess_backups"][0],
            "reason": f"HTTP 500 detected and backup {ev['htaccess_backups'][0]} is available",
        }

    # 4. Transient 503 / LiteSpeed error
    if http_st == 503 and ev.get("docroot"):
        return {"action": "purge_lscache", "target": dom, "reason": "HTTP 503 detected; attempting safe LiteSpeed cache clear"}

    return {
        "action": "escalate_only",
        "target": "",
        "reason": f"No safe auto-remediation matched (HTTP {http_st}, error={ev['http'].get('error', '')})",
    }


def ai_triage(ev):
    if not os.path.isfile(GEMINI_KEY_PATH):
        return None
    key = open(GEMINI_KEY_PATH, "r").read().strip()
    if not key:
        return None
    prompt = (
        "You are a cautious site reliability engineer. Given the JSON evidence for a down website, "
        "return ONLY a JSON object with keys: action, target, reason. "
        "Allowed action values: disable_crashing_plugin, restore_htaccess_backup, purge_lscache, renew_ssl, escalate_only. "
        "Only pick disable_crashing_plugin if error_log_tail clearly shows a PHP Fatal error inside wp-content/plugins/<slug>/. "
        "Only pick renew_ssl if domain is in LETSENCRYPT_DOMAINS. Otherwise pick escalate_only.\n"
        f"LETSENCRYPT_DOMAINS: {sorted(LETSENCRYPT_DOMAINS)}\n"
        f"EVIDENCE:\n{json.dumps(ev)[:3500]}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={urllib.parse.quote(key)}"
    body = json.dumps({"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseMimeType": "application/json"}}).encode()
    try:
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=15) as r:
            res = json.loads(r.read().decode())
        txt = res["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(txt)
        if parsed.get("action") in ALLOWED_ACTIONS:
            return parsed
    except Exception:
        return None
    return None


def verify_post_heal(domain, url):
    time.sleep(2)
    res = probe_http(url)
    if not res.get("ok"):
        return False, f"Still HTTP {res.get('status')} ({res.get('error', '')})"
    if domain == "shortcircuitrepair.com":
        admin_res = probe_http("https://shortcircuitrepair.com/contacts/administration")
        if not admin_res.get("ok") or admin_res.get("cf_cache", "").upper() == "HIT":
            return False, f"SCR admin guardrail check failed (status={admin_res.get('status')}, cache={admin_res.get('cf_cache')})"
    return True, f"Verified HTTP {res.get('status')}"


def execute_playbook(ev, decision, dry_run=False):
    action = decision.get("action", "escalate_only")
    target = decision.get("target", "")
    dom = ev["domain"]
    docroot = ev.get("docroot", "")
    today = datetime.datetime.now().strftime("%Y%m%d")

    if action == "escalate_only" or decision.get("already_healthy"):
        return {"healed": False, "applied": False, "note": decision.get("reason", "")}

    if dry_run:
        return {"healed": False, "applied": False, "note": f"[DRY-RUN] Would execute {action}({target}): {decision.get('reason')}"}

    cp = load_kv(CPANEL_ENV)
    host, user, tok = cp.get("CPANEL_HOST"), cp.get("CPANEL_USER"), cp.get("CPANEL_API_TOKEN")

    if action == "disable_crashing_plugin" and docroot and target:
        src = f"{docroot}/wp-content/plugins/{target}"
        dst = f"{docroot}/wp-content/plugins/{target}.disabled-heal-{today}"
        api2_fileop(host, user, tok, "rename", src, dst)
        ok, vnote = verify_post_heal(dom, ev["url"])
        if ok:
            return {"healed": True, "applied": True, "note": f"Disabled plugin `{target}` ({vnote}). Rollback: rename `{dst}` back to `{src}`."}
        # Auto-rollback
        api2_fileop(host, user, tok, "rename", dst, src)
        return {"healed": False, "applied": False, "note": f"Disabled `{target}` but site stayed down ({vnote}) — auto-rolled back."}

    if action == "restore_htaccess_backup" and docroot and target:
        cur_ht = (uapi(host, user, tok, "Fileman", "get_file_content", {"dir": docroot, "file": ".htaccess"}).get("data") or {}).get("content", "")
        bak_ht = (uapi(host, user, tok, "Fileman", "get_file_content", {"dir": docroot, "file": target}).get("data") or {}).get("content", "")
        if not bak_ht:
            return {"healed": False, "applied": False, "note": f"Backup {target} was empty; aborted."}
        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": f".htaccess.broken-{today}", "content": cur_ht}, post=True)
        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": ".htaccess", "content": bak_ht}, post=True)
        ok, vnote = verify_post_heal(dom, ev["url"])
        if ok:
            return {"healed": True, "applied": True, "note": f"Restored `.htaccess` from `{target}` ({vnote}). Broken file saved to `.htaccess.broken-{today}`."}
        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": ".htaccess", "content": cur_ht}, post=True)
        return {"healed": False, "applied": False, "note": f"Restored `{target}` but site stayed down ({vnote}) — auto-rolled back."}

    if action == "renew_ssl" and dom in LETSENCRYPT_DOMAINS:
        proc = subprocess.run(["/usr/bin/python3", "/home/chris/ssl-renew/auto_renew.py", "--domains", dom, "--force"], capture_output=True, text=True)
        ok, vnote = verify_post_heal(dom, ev["url"])
        return {"healed": ok and proc.returncode == 0, "applied": True, "note": f"SSL renew exit={proc.returncode}, {vnote}"}

    return {"healed": False, "applied": False, "note": f"Escalated: {decision.get('reason')}"}


def check_cooldown(domain):
    try:
        data = json.load(open(COOLDOWN_FILE))
    except Exception:
        data = {}
    last = float(data.get(domain, 0))
    if time.time() - last < COOLDOWN_SEC:
        return False
    data[domain] = time.time()
    with open(COOLDOWN_FILE, "w") as f:
        json.dump(data, f)
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url", help="Failing URL or domain (e.g. https://drdawnoncareers.com)")
    parser.add_argument("--dry-run", action="store_true", help="Diagnose only without modifying files or posting to Slack")
    args = parser.parse_args()

    url = args.url if args.url.startswith("http") else f"https://{args.url}"
    domain = (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.")
    t0 = time.time()

    if not args.dry_run and not check_cooldown(domain):
        print(f"[auto_heal] Cooldown active for {domain}; skipping.")
        return 0

    ev = gather_evidence(domain, url)
    decision = ai_triage(ev) or deterministic_triage(ev)
    outcome = execute_playbook(ev, decision, dry_run=args.dry_run)
    dur_ms = int((time.time() - t0) * 1000)

    report = {"domain": domain, "url": url, "decision": decision, "outcome": outcome, "dry_run": args.dry_run}
    print(json.dumps(report, indent=2))

    if not args.dry_run:
        if outcome["healed"]:
            post_slack(f"✅ *Auto-Healed Site:* `{domain}`\n• *Action:* `{decision['action']}`\n• *Details:* {outcome['note']}")
        elif not decision.get("already_healthy"):
            tail_preview = (ev.get("error_log_tail") or "no error_log")[-300:]
            post_slack(f"🩺 *AI Site Triage (Human Needed):* `{domain}`\n• *Decision:* `{decision['action']}` — {decision['reason']}\n• *Outcome:* {outcome['note']}\n• *Error Log:* ```{tail_preview}```")

        hub_telemetry.report_run(
            "pi-site-healer",
            "success" if (outcome["healed"] or decision.get("already_healthy")) else "error",
            dur_ms,
            summary=f"{domain}: {decision['action']} -> {outcome['note'][:180]}",
            error_message="" if (outcome["healed"] or decision.get("already_healthy")) else outcome["note"][:300],
            details={"domain": domain, "action": decision["action"], "healed": outcome["healed"]},
            runtime="bootpie_cron",
            category="uptime",
            trigger_type="webhook",
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
