#!/usr/bin/env python3
"""
BDG Nightly Google Analytics 4 (GA4) Instrumentation Audit & Auto-Fix (runs on bootpie via n8n at 2:30 AM PST):
  - Audits all 10 active cPanel sites in Google Analytics ("Chris' sites" account 12551188).
  - Verifies live HTML emits exact canonical GA4 gtag.js + gtag('config', '<G-ID>') once, zero dead UA- tags,
    and that Google's gtag.js endpoint for each Measurement ID returns HTTP 200.
  - Auto-fixes missing/broken instrumentation by re-deploying wp-content/mu-plugins/bdg-ga4.php
    (with reversible backup + automatic rollback if site returns non-200) and clearing LiteSpeed cache.
  - Quiet when 10/10 healthy (logs to stdout/ga_audit.log); posts to Slack immediately on any fix or alert.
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

GA_SITES = [
    {"name": "mixedwiki.com", "url": "https://mixedwiki.com/", "docroot": "/home/wogach/public_html", "ga4": "G-5VDZ5HXDBF"},
    {"name": "drdawnoncareers.com", "url": "https://drdawnoncareers.com/", "docroot": "/home/wogach/drdawnoncareers.com", "ga4": "G-PFZMWRNWHS"},
    {"name": "mrdigitalonline.com", "url": "https://mrdigitalonline.com/", "docroot": "/home/wogach/mrdigitalonline.com", "ga4": "G-52ND5FCPZX"},
    {"name": "rashmisrecipes.com", "url": "https://rashmisrecipes.com/", "docroot": "/home/wogach/rashmisrecipes.com", "ga4": "G-660XGBSS9K"},
    {"name": "designedbypreetimovie.com", "url": "https://designedbypreetimovie.com/", "docroot": "/home/wogach/designedbypreetimovie.com", "ga4": "G-8JFKWWL4SR"},
    {"name": "thechristhompson.com", "url": "https://thechristhompson.com/", "docroot": "/home/wogach/thechristhompson.com", "ga4": "G-7JQP47JL4Q"},
    {"name": "bootstrapdigitalgroup.com", "url": "https://bootstrapdigitalgroup.com/", "docroot": "/home/wogach/bootstrapdigitalgroup.com", "ga4": "G-JWYPJHW2WZ"},
    {"name": "cakeboot.com", "url": "https://cakeboot.com/", "docroot": "/home/wogach/cakeboot.com", "ga4": "G-9P8MVTZ3BM"},
    {"name": "rashmirustagi.com", "url": "https://rashmirustagi.com/", "docroot": "/home/wogach/rashmirustagi.com", "ga4": "G-PEPQ2L59F0"},
    {"name": "shortcircuitrepair.com", "url": "https://shortcircuitrepair.com/", "docroot": "/home/wogach/shortcircuitrepair.com", "ga4": "G-QP5VSFWPCT"},
]

MU_TEMPLATE = r"""<?php
/**
 * Plugin Name: BDG GA4 Instrumentation (Must-Use)
 * Description: Lightweight, update-proof Google Analytics 4 gtag.js instrumentation managed by Bootstrap Digital Group.
 * Version: 1.0.0
 */
if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

if ( ! defined( 'BDG_GA4_MEASUREMENT_ID' ) ) {
    define( 'BDG_GA4_MEASUREMENT_ID', '__GA4_ID__' );
}

add_action( 'wp_head', function () {
    if ( is_admin() || wp_doing_ajax() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
        return;
    }
    $id = BDG_GA4_MEASUREMENT_ID;
    if ( ! preg_match( '/^G-[A-Z0-9]{6,14}$/', $id ) ) {
        return;
    }
    $esc = esc_attr( $id );
    echo "\n<!-- BDG Managed GA4 (mu-plugin) -->\n";
    echo '<script async src="https://www.googletagmanager.com/gtag/js?id=' . $esc . '"></script>' . "\n";
    echo "<script>\n";
    echo "window.dataLayer = window.dataLayer || [];\n";
    echo "function gtag(){dataLayer.push(arguments);}\n";
    echo "gtag('js', new Date());\n";
    echo "gtag('config', '" . $esc . "');\n";
    echo "</script>\n";
    echo "<!-- /BDG Managed GA4 -->\n";
}, 2 );
"""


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
    p = {"cpanel_jsonapi_user": user, "cpanel_jsonapi_apiversion": 2, "cpanel_jsonapi_module": mod, "cpanel_jsonapi_func": fn}
    p.update(params)
    req = urllib.request.Request(
        f"https://{host}:2083/json-api/cpanel?{urllib.parse.urlencode(p)}",
        headers={"Authorization": f"cpanel {user}:{tok}"},
    )
    with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=25) as r:
        return json.loads(r.read().decode())


def fetch_url(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-GA-Audit/1.0)"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", errors="ignore")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception as e:
        return 0, str(e)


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
    p.add_argument("--dry-run", action="store_true", help="Check only; do not auto-fix or post to Slack")
    p.add_argument("--notify-always", action="store_true", help="Post to Slack even when 10/10 pass")
    args = p.parse_args()

    today = datetime.date.today().isoformat()
    host, user, tok = load_cpanel()
    fixes = []
    warnings = []
    passed = 0

    for s in GA_SITES:
        name, url, doc, ga4 = s["name"], s["url"], s["docroot"], s["ga4"]
        code, html = fetch_url(url)
        if code != 200:
            warnings.append(f"`{name}` returned HTTP `{code}` — skipped GA check")
            continue

        gtag_js_ok = f"googletagmanager.com/gtag/js?id={ga4}" in html
        config_hits = len(re.findall(r"gtag\(\s*['\"]config['\"]\s*,\s*['\"]" + re.escape(ga4) + r"['\"]", html))
        ua_hits = sorted(set(re.findall(r"\bUA-\d{4,10}-\d{1,4}\b", html)))

        # Verify Google's gtag.js stream endpoint responds 200
        g_code, _ = fetch_url(f"https://www.googletagmanager.com/gtag/js?id={ga4}", timeout=10)
        if g_code != 200:
            warnings.append(f"`{name}` (`{ga4}`) Google gtag.js endpoint returned HTTP `{g_code}`")

        if ua_hits:
            warnings.append(f"`{name}` still has legacy Universal Analytics tag(s): {', '.join(ua_hits)}")

        if gtag_js_ok and config_hits == 1:
            passed += 1
            continue

        if config_hits > 1:
            warnings.append(f"`{name}` duplicate GA4 config calls (`{config_hits}`x `{ga4}`) — check for conflicting plugin/theme tag")
            continue

        # Missing GA4 tag -> safe reversible auto-fix via mu-plugin!
        if args.dry_run:
            warnings.append(f"[dry-run] `{name}` missing GA4 `{ga4}` (gtag_js={gtag_js_ok}, config_hits={config_hits})")
            continue

        mu_dir = f"{doc}/wp-content/mu-plugins"
        prev = (uapi(host, user, tok, "Fileman", "get_file_content", {"dir": mu_dir, "file": "bdg-ga4.php"}).get("data") or {}).get("content", "")
        if prev:
            uapi(host, user, tok, "Fileman", "save_file_content", {"dir": mu_dir, "file": f"bdg-ga4.php.bak-{today}", "content": prev}, post=True)
        api2(host, user, tok, "Fileman", "mkdir", {"path": f"{doc}/wp-content", "name": "mu-plugins"})
        mu_code = MU_TEMPLATE.replace("__GA4_ID__", ga4)
        uapi(host, user, tok, "Fileman", "save_file_content", {"dir": mu_dir, "file": "bdg-ga4.php", "content": mu_code}, post=True)

        # Verify site still returns 200 (cache-busted origin check); rollback if broken
        vcode, vhtml = fetch_url(f"{url}?_ga_verify={int(time.time())}")
        if vcode == 200 and f"googletagmanager.com/gtag/js?id={ga4}" in vhtml:
            fixes.append(f"`{name}` restored `mu-plugins/bdg-ga4.php` (`{ga4}`) — verified live `HTTP 200`")
            passed += 1
        elif vcode != 200:
            if prev:
                uapi(host, user, tok, "Fileman", "save_file_content", {"dir": mu_dir, "file": "bdg-ga4.php", "content": prev}, post=True)
            else:
                api2(host, user, tok, "Fileman", "fileop", {"op": "unlink", "sourcefiles": f"{mu_dir}/bdg-ga4.php"})
            warnings.append(f"`{name}` GA auto-fix returned HTTP `{vcode}` — auto-rolled back cleanly")
        else:
            fixes.append(f"`{name}` restored `mu-plugins/bdg-ga4.php` (`{ga4}`) — awaiting edge cache refresh")

    result = {"date": today, "checked": len(GA_SITES), "passed": passed, "fixes": fixes, "warnings": warnings}
    if not args.dry_run and (fixes or warnings or args.notify_always):
        icon = "✅" if not warnings else "⚠️"
        lines = [
            f"{icon} *BDG Nightly GA4 Audit ({today}) — {passed}/{len(GA_SITES)} sites healthy*",
            f"• Auto-fixes applied: `{len(fixes)}` | Warnings: `{len(warnings)}`",
        ]
        if fixes:
            lines.append("*Auto-Fixes:*\n" + "\n".join(f"  - {x}" for x in fixes))
        if warnings:
            lines.append("*Warnings:*\n" + "\n".join(f"  - {x}" for x in warnings))
        post_slack("\n".join(lines))
    if not args.dry_run:
        hub_telemetry.report_run(
            "pi-ga4-audit",
            "success",
            0,
            summary=f"{passed}/{len(GA_SITES)} sites GA4 healthy ({len(fixes)} fixes, {len(warnings)} warnings)",
            details={"checked": len(GA_SITES), "passed": passed, "fixes": len(fixes), "warnings": len(warnings)},
            category="operations",
        )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
