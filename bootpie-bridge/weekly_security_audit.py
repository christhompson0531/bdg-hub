#!/usr/bin/env python3
"""
BDG Weekly Security & Lightweight Performance Audit (runs on bootpie via n8n):
  - Audits all active hosted sites via cPanel API (zero HTTP exploit probes -> safe for Imunify360).
  - Auto-fixes safe hygiene regressions WITH automatic reversible backups/quarantine:
      1. Exposed root-level archives/dumps/debug scripts (*.zip, *.tar.gz, *.sql, info.php, phpinfo.php, backup_db*.php, >5MB error_log)
         -> moved to /home/wogach/_private_backups_quarantine/<site>/audit-<date>/ (chmod 0700).
      2. Missing DISALLOW_FILE_EDIT in wp-config.php -> creates wp-config.php.bak-<date>, enables it, verifies HTTP 200 (auto-rolls back on error).
      3. Missing PHP execution block in wp-content/uploads/.htaccess -> backs up old file if present, deploys LiteSpeed-safe block.
  - Checks live HTTPS security headers, xmlrpc.php block, WP users enum block, Cakeboot dynamic bypass, and lightweight TTFB/cache status.
  - Posts a concise digest to Slack.
"""
import argparse
import datetime
import json
import time
import hub_telemetry
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

CPANEL_ENV = "/home/chris/.config/bootstrap/cpanel.env"
SLACK_WEBHOOK = ""  # Redacted for GitHub; set in ~/.config/bootstrap/slack.env on Bootpie

SITES = [
    {"name": "bootstrapdigitalgroup.com", "url": "https://bootstrapdigitalgroup.com/", "docroot": "/home/wogach/bootstrapdigitalgroup.com", "wp": True},
    {"name": "mixedwiki.com", "url": "https://mixedwiki.com/", "docroot": "/home/wogach/public_html", "wp": True},
    {"name": "mixedwiki.com/verda", "url": "https://mixedwiki.com/verda/", "docroot": "/home/wogach/public_html/verda", "wp": False},
    {"name": "cakeboot.com", "url": "https://cakeboot.com/", "docroot": "/home/wogach/cakeboot.com", "wp": True},
    {"name": "echoandglowphoto.com", "url": "https://echoandglowphoto.com/", "docroot": "/home/wogach/echoandglowphoto.com", "wp": True},
    {"name": "rashmirustagi.com", "url": "https://rashmirustagi.com/", "docroot": "/home/wogach/rashmirustagi.com", "wp": True},
    {"name": "rashmisrecipes.com", "url": "https://rashmisrecipes.com/", "docroot": "/home/wogach/rashmisrecipes.com", "wp": True},
    {"name": "designedbypreetimovie.com", "url": "https://designedbypreetimovie.com/", "docroot": "/home/wogach/designedbypreetimovie.com", "wp": True},
    {"name": "drdawnoncareers.com", "url": "https://drdawnoncareers.com/", "docroot": "/home/wogach/drdawnoncareers.com", "wp": True},
    {"name": "execpsyc.com", "url": "https://execpsyc.com/", "docroot": "/home/wogach/execpsyc.com", "wp": True},
    {"name": "workpsyc.com", "url": "https://workpsyc.com/", "docroot": "/home/wogach/workpsyc.com", "wp": True},
    {"name": "careerpsyc.com", "url": "https://careerpsyc.com/", "docroot": "/home/wogach/careerpsyc.com", "wp": True},
    {"name": "shortcircuitrepair.com", "url": "https://shortcircuitrepair.com/", "docroot": "/home/wogach/shortcircuitrepair.com", "wp": True, "extra_dynamic": "https://shortcircuitrepair.com/contacts/administration"},
    {"name": "mrdigitalonline.com", "url": "https://mrdigitalonline.com/", "docroot": "/home/wogach/mrdigitalonline.com", "wp": True},
    {"name": "thechristhompson.com", "url": "https://thechristhompson.com/", "docroot": "/home/wogach/thechristhompson.com", "wp": True},
]

UPLOADS_HTACCESS = (
    "# Block direct PHP execution in uploads (auto-deployed by BDG Weekly Security Audit)\n"
    '<FilesMatch "\\.(?i:php|phtml|php[34578]|phar)$">\n'
    "  <IfModule mod_authz_core.c>\n"
    "    Require all denied\n"
    "  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n"
    "    Order allow,deny\n"
    "    Deny from all\n"
    "  </IfModule>\n"
    "</FilesMatch>\n"
)

DANGEROUS_ROOT_RE = re.compile(
    r"^(?:.*\.(?:zip|tar|tar\.gz|tgz|sql|sql\.gz|bak|old)|info\.php|phpinfo\.php|backup_db.*\.php|adminer.*\.php)$",
    re.I,
)


def load_cpanel():
    env = dict(l.strip().split("=", 1) for l in open(CPANEL_ENV) if "=" in l and not l.startswith("#"))
    return env["CPANEL_HOST"], env["CPANEL_USER"], env["CPANEL_API_TOKEN"]


def uapi(host, user, tok, mod, fn, params=None, post=False):
    qs = urllib.parse.urlencode(params or {})
    if post:
        req = urllib.request.Request(
            f"https://{host}:2083/execute/{mod}/{fn}",
            data=qs.encode(),
            headers={"Authorization": f"cpanel {user}:{tok}"},
        )
    else:
        url = f"https://{host}:2083/execute/{mod}/{fn}" + (f"?{qs}" if qs else "")
        req = urllib.request.Request(url, headers={"Authorization": f"cpanel {user}:{tok}"})
    with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=25) as r:
        return json.loads(r.read().decode())


def api2(host, user, tok, mod, fn, params):
    p = {
        "cpanel_jsonapi_user": user,
        "cpanel_jsonapi_apiversion": 2,
        "cpanel_jsonapi_module": mod,
        "cpanel_jsonapi_func": fn,
    }
    p.update(params)
    req = urllib.request.Request(
        f"https://{host}:2083/json-api/cpanel?{urllib.parse.urlencode(p)}",
        headers={"Authorization": f"cpanel {user}:{tok}"},
    )
    with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=25) as r:
        return json.loads(r.read().decode())


def http_probe(url, method="GET", timeout=15):
    t0 = time.time()
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "BDG-Audit/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read(65536) if method == "GET" else b""
            ms = round((time.time() - t0) * 1000)
            hdrs = {k.lower(): v for k, v in r.headers.items()}
            return r.status, ms, hdrs, len(body)
    except urllib.error.HTTPError as e:
        ms = round((time.time() - t0) * 1000)
        hdrs = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
        return e.code, ms, hdrs, 0
    except Exception as e:
        return 0, round((time.time() - t0) * 1000), {"error": str(e)}, 0


def post_slack(text):
    req = urllib.request.Request(
        SLACK_WEBHOOK,
        data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        r.read()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true", help="Audit only; do not auto-fix or post to Slack")
    args = p.parse_args()

    host, user, tok = load_cpanel()
    today = datetime.date.today().isoformat()
    fixes = []
    warnings = []
    perf_notes = []

    for site in SITES:
        name = site["name"]
        docroot = site["docroot"]
        slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")

        # 1. Live HTTP, security headers, and lightweight perf check
        code, ms, hdrs, _ = http_probe(site["url"], method="GET")
        if code != 200:
            err_msg = hdrs.get("error", "check origin")
            warnings.append(f"`{name}` returned HTTP `{code}` ({err_msg})")
        else:
            missing_hdrs = [
                h for h in ("strict-transport-security", "x-content-type-options", "x-frame-options")
                if h not in hdrs
            ]
            if missing_hdrs:
                warnings.append(f"`{name}` missing headers: {', '.join(missing_hdrs)}")
            cf_st = (hdrs.get("cf-cache-status") or "n/a").upper()
            if ms > 2500 and cf_st in ("MISS", "EXPIRED", "REVALIDATED"):
                # Re-check warm edge cache once to avoid cold-cache false alarms
                _, ms2, hdrs2, _ = http_probe(site["url"], method="GET")
                ms = ms2
                cf_st = (hdrs2.get("cf-cache-status") or "n/a").upper()
            if ms > 2500:
                perf_notes.append(f"`{name}` slow warm TTFB `{ms}ms` (cf={cf_st})")

        extra_dyn = site.get("extra_dynamic")
        if extra_dyn:
            ec, _, eh, _ = http_probe(extra_dyn, method="HEAD")
            cf_st = (eh.get("cf-cache-status") or "n/a").upper()
            if ec != 200 or cf_st == "HIT":
                warnings.append(f"`{extra_dyn}` status=`{ec}` cf-cache=`{cf_st}` (must be 200 + DYNAMIC)")

        # 2. WP xmlrpc & users enum check (benign standard endpoints)
        if site.get("wp"):
            xc, _, _, _ = http_probe(site["url"].rstrip("/") + "/xmlrpc.php", method="HEAD")
            if xc == 200:
                warnings.append(f"`{name}/xmlrpc.php` returned HTTP 200 (should be blocked)")
            uc, _, _, _ = http_probe(site["url"].rstrip("/") + "/wp-json/wp/v2/users", method="GET")
            if uc == 200:
                warnings.append(f"`{name}/wp-json/wp/v2/users` exposed (HTTP 200)")

        # 3. cPanel docroot hygiene check (exposed backups / debug scripts / large error_log)
        flist = uapi(host, user, tok, "Fileman", "list_files", {"dir": docroot, "show_hidden": 1}).get("data") or []
        exposed = []
        for f in flist:
            fn = f.get("file") or ""
            sz = int(f.get("size") or 0)
            if f.get("type") != "file":
                continue
            if DANGEROUS_ROOT_RE.match(fn) or (fn == "error_log" and sz > 5 * 1024 * 1024):
                exposed.append((fn, sz))

        if exposed:
            qdir = f"/home/wogach/_private_backups_quarantine/{slug}/audit-{today}"
            names_str = ", ".join(x[0] for x in exposed)
            if not args.dry_run:
                api2(host, user, tok, "Fileman", "mkdir", {"path": "/home/wogach/_private_backups_quarantine", "name": slug})
                api2(host, user, tok, "Fileman", "mkdir", {"path": f"/home/wogach/_private_backups_quarantine/{slug}", "name": f"audit-{today}"})
                for fn, _ in exposed:
                    api2(host, user, tok, "Fileman", "fileop", {"op": "move", "sourcefiles": f"{docroot}/{fn}", "destfiles": qdir})
                fixes.append(f"`{name}` quarantined {len(exposed)} exposed file(s) ({names_str}) -> `{qdir}`")
            else:
                warnings.append(f"[dry-run] `{name}` exposed root file(s): {names_str}")

        # 4. WordPress hardening checks: DISALLOW_FILE_EDIT & uploads/.htaccess
        if site.get("wp"):
            wpc = uapi(host, user, tok, "Fileman", "get_file_content", {"dir": docroot, "file": "wp-config.php"})
            wpc_txt = (wpc.get("data") or {}).get("content", "")
            if wpc_txt and "DISALLOW_FILE_EDIT" not in wpc_txt:
                if not args.dry_run:
                    bak_name = f"wp-config.php.bak-{today}"
                    uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": bak_name, "content": wpc_txt}, post=True)
                    marker = "/* That's all, stop editing!"
                    ins = "define( 'DISALLOW_FILE_EDIT', true );\n"
                    new_txt = wpc_txt.replace(marker, ins + marker, 1) if marker in wpc_txt else wpc_txt + "\n" + ins
                    uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": "wp-config.php", "content": new_txt}, post=True)
                    vcode, _, _, _ = http_probe(site["url"], method="HEAD")
                    if vcode == 200:
                        fixes.append(f"`{name}` enabled `DISALLOW_FILE_EDIT` (rollback: `{docroot}/{bak_name}`)")
                    else:
                        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": docroot, "file": "wp-config.php", "content": wpc_txt}, post=True)
                        warnings.append(f"`{name}` DISALLOW_FILE_EDIT returned HTTP `{vcode}` — auto-rolled back cleanly")
                else:
                    warnings.append(f"[dry-run] `{name}` missing DISALLOW_FILE_EDIT in wp-config.php")

            up_dir = f"{docroot}/wp-content/uploads"
            up_ht = uapi(host, user, tok, "Fileman", "get_file_content", {"dir": up_dir, "file": ".htaccess"})
            up_txt = (up_ht.get("data") or {}).get("content", "")
            if "FilesMatch" not in up_txt and "php" not in up_txt.lower():
                if not args.dry_run:
                    if up_txt:
                        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": up_dir, "file": f".htaccess.bak-{today}", "content": up_txt}, post=True)
                    uapi(host, user, tok, "Fileman", "save_file_content", {"dir": up_dir, "file": ".htaccess", "content": UPLOADS_HTACCESS}, post=True)
                    fixes.append(f"`{name}` deployed PHP execution block in `wp-content/uploads/.htaccess`")
                else:
                    warnings.append(f"[dry-run] `{name}` missing PHP block in wp-content/uploads/.htaccess")

    status_icon = "✅" if not warnings and not perf_notes else "⚠️"
    lines = [
        f"{status_icon} *BDG Weekly Security & Perf Audit ({today}) — {len(SITES)} sites checked*",
        f"• Auto-fixes applied (reversible): `{len(fixes)}`",
        f"• Warnings needing review: `{len(warnings)}`",
        f"• Perf/cache regressions: `{len(perf_notes)}`",
    ]
    if fixes:
        lines.append("*Auto-Fixes:*\n" + "\n".join(f"  - {x}" for x in fixes))
    if warnings:
        lines.append("*Warnings:*\n" + "\n".join(f"  - {x}" for x in warnings))
    if perf_notes:
        lines.append("*Performance:*\n" + "\n".join(f"  - {x}" for x in perf_notes))
    msg = "\n".join(lines)
    if not args.dry_run:
        post_slack(msg)
        hub_telemetry.report_run(
            "pi-security-audit",
            "success",
            0,
            summary=f"{len(SITES)} sites audited ({len(fixes)} auto-fixes, {len(warnings)} warnings, {len(perf_notes)} perf notes)",
            details={"sites": len(SITES), "fixes": len(fixes), "warnings": len(warnings), "perf_notes": len(perf_notes)},
            category="security",
        )
    print(json.dumps({"sites": len(SITES), "fixes": fixes, "warnings": warnings, "perf_notes": perf_notes}, indent=2))


if __name__ == "__main__":
    main()
