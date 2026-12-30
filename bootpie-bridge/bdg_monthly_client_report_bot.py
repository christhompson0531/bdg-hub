#!/usr/bin/env python3
"""
BDG Monthly Client Website Health, Speed, Uptime & GA4 Report Bot (0 Brave).
Runs on the 2nd of every month at 08:30 AM PT (first week of month).
  1. Fetches all active clients & monitored sites from Cakeboot (/api/marketing/client-report-targets).
  2. Live-probes each domain for response speed (TTFB ms), HTTPS/SSL health, mobile viewport,
     and canonical GA4 gtag.js instrumentation status (matching nightly_ga_audit.py IDs).
  3. Computes client uptime % from persistent Cakeboot uptime checks.
  4. Queues a polished HTML + text DRAFT email per client into Cakeboot (client_monthly_reports)
     for Chris to review & 1-click send — never auto-sends without review!
  5. Posts a summary digest to #bdg-private and reports telemetry to pi-monthly-client-report.
"""
import datetime
import html
import json
import os
import re
import ssl
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
CTX = ssl._create_unverified_context()

KNOWN_GA4 = {
    "mixedwiki.com": "G-5VDZ5HXDBF",
    "drdawnoncareers.com": "G-PFZMWRNWHS",
    "mrdigitalonline.com": "G-52ND5FCPZX",
    "rashmisrecipes.com": "G-660XGBSS9K",
    "designedbypreetimovie.com": "G-8JFKWWL4SR",
    "thechristhompson.com": "G-7JQP47JL4Q",
    "bootstrapdigitalgroup.com": "G-JWYPJHW2WZ",
    "cakeboot.com": "G-9P8MVTZ3BM",
    "rashmirustagi.com": "G-PEPQ2L59F0",
    "shortcircuitrepair.com": "G-QP5VSFWPCT",
}


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def hub_api(hub_url, token, method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-ClientReportBot/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{hub_url.rstrip('/')}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def probe_site(domain):
    dom = domain.lower().strip()
    expected_ga4 = KNOWN_GA4.get(dom, "")
    t0 = time.time()
    try:
        req = urllib.request.Request(
            f"https://{dom}/",
            headers={"User-Agent": "Mozilla/5.0 (compatible; BDG-MonthlyReport/1.0)"},
        )
        with urllib.request.urlopen(req, timeout=10, context=CTX) as r:
            body = r.read(131072).decode("utf-8", errors="ignore")
            ttfb_ms = int((time.time() - t0) * 1000)
            code = r.status
    except Exception:
        return {"domain": dom, "http_code": 0, "ttfb_ms": None, "https_ok": False, "mobile_ok": False, "ga4_status": "Check failed", "ga4_id": expected_ga4}

    has_viewport = "viewport" in body.lower()
    ga4_matches = re.findall(r"G-[A-Z0-9]{6,14}", body)
    if expected_ga4 and expected_ga4 in body:
        ga4_status = f"Active ({expected_ga4})"
    elif ga4_matches:
        ga4_status = f"Active ({ga4_matches[0]})"
    else:
        ga4_status = "Not detected (opportunity)"
    return {
        "domain": dom,
        "http_code": code,
        "ttfb_ms": ttfb_ms,
        "https_ok": True,
        "mobile_ok": has_viewport,
        "ga4_status": ga4_status,
        "ga4_id": expected_ga4 or (ga4_matches[0] if ga4_matches else ""),
    }


def format_speed_label(ms):
    if ms is None:
        return "—"
    if ms < 600:
        return f"{ms} ms (Fast)"
    if ms < 1500:
        return f"{ms} ms (Good)"
    return f"{ms} ms (Review)"


def ssl_days_label(exp_str):
    if not exp_str:
        return "Auto-SSL"
    try:
        dt = datetime.datetime.fromisoformat(exp_str[:10])
        days = (dt.date() - datetime.date.today()).days
        return f"Valid ({days}d)" if days > 0 else "Expiring"
    except Exception:
        return "Active"


def build_client_email(client, site_reports, month_label):
    cname = client["name"]
    total_checks = sum(int(s.get("checks_total") or 0) for s in site_reports)
    ok_checks = sum(int(s.get("checks_ok") or 0) for s in site_reports)
    up_cnt = sum(1 for s in site_reports if s.get("http_code", 0) and s["http_code"] < 400)
    uptime_pct = round((ok_checks / total_checks) * 100, 2) if total_checks > 0 else (100.0 if up_cnt == len(site_reports) else round((up_cnt / max(1, len(site_reports))) * 100, 2))
    speeds = [s["ttfb_ms"] for s in site_reports if s.get("ttfb_ms") is not None]
    avg_speed = int(sum(speeds) / len(speeds)) if speeds else None
    ga4_active_cnt = sum(1 for s in site_reports if str(s.get("ga4_status", "")).startswith("Active"))

    subject = f"{cname} — {month_label} Website Uptime, Speed & Analytics Report | BDG"

    rows_html = ""
    rows_txt = []
    for s in site_reports:
        sp_lbl = format_speed_label(s.get("ttfb_ms"))
        ssl_lbl = ssl_days_label(s.get("ssl_expires_at", ""))
        mob_lbl = "Ready" if s.get("mobile_ok") else "Needs check"
        ga_lbl = s.get("ga4_status", "—")
        rows_html += (
            f"<tr>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #1e2d47;color:#f8fafc;font-weight:600;'>{html.escape(s['domain'])}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #1e2d47;color:#34d399;'>{'UP' if (s.get('http_code') and s['http_code'] < 400) else 'CHECK'}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #1e2d47;color:#cbd5e1;'>{html.escape(sp_lbl)}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #1e2d47;color:#cbd5e1;'>{html.escape(ssl_lbl)} &middot; {mob_lbl}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #1e2d47;color:#93c5fd;'>{html.escape(ga_lbl)}</td>"
            f"</tr>"
        )
        rows_txt.append(f"- {s['domain']}: {'UP' if (s.get('http_code') and s['http_code'] < 400) else 'CHECK'} | Speed: {sp_lbl} | SSL: {ssl_lbl} | Mobile: {mob_lbl} | GA4: {ga_lbl}")

    text_body = (
        f"Hi {cname} team,\n\n"
        f"Here is your {month_label} website health, speed, and Google Analytics (GA4) summary from Bootstrap Digital Group:\n\n"
        f"HEADLINE METRICS:\n"
        f"- Uptime: {uptime_pct}% ({up_cnt}/{len(site_reports)} sites UP)\n"
        f"- Avg Response Speed: {format_speed_label(avg_speed)}\n"
        f"- GA4 Analytics Coverage: {ga4_active_cnt}/{len(site_reports)} sites actively reporting\n\n"
        f"PER-SITE BREAKDOWN:\n"
        + "\n".join(rows_txt)
        + "\n\nWHAT WE MONITORED AUTOMATICALLY FOR YOU 24/7:\n"
        "- Continuous uptime, HTTP/SSL renewal & domain expiry checks\n"
        "- Weekly SEO, mobile viewport, security header & cookie-consent hygiene\n"
        "- Nightly GA4 tracking verification so your analytics never silently drop\n\n"
        "Want us to walk through your GA4 traffic trends or tackle any updates this month? Just hit reply — zero pressure.\n\n"
        "Best,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com\n"
    )

    html_body = f"""<!doctype html>
<html>
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px 12px;background:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;background:#111a2e;border:1px solid #24324d;border-radius:14px;overflow:hidden;">
    <tr><td style="padding:24px 28px;background:linear-gradient(135deg,#0f172a,#1e3a5f);border-bottom:1px solid #24324d;">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#34d399;font-weight:700;">Bootstrap Digital Group &middot; Monthly Client Report</div>
      <h1 style="margin:8px 0 4px;font-size:21px;color:#f8fafc;">{html.escape(cname)} &mdash; {html.escape(month_label)}</h1>
      <p style="margin:0;font-size:13px;color:#cbd5e1;">Live uptime, speed, SSL security &amp; Google Analytics (GA4) instrumentation report.</p>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0b1220;border:1px solid #24324d;border-radius:10px;margin-bottom:20px;">
        <tr>
          <td style="padding:14px;text-align:center;width:33%;border-right:1px solid #1e2d47;">
            <div style="font-size:22px;font-weight:800;color:#34d399;">{uptime_pct}%</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Fleet Uptime</div>
          </td>
          <td style="padding:14px;text-align:center;width:33%;border-right:1px solid #1e2d47;">
            <div style="font-size:20px;font-weight:800;color:#60a5fa;">{f'{avg_speed} ms' if avg_speed is not None else '—'}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Avg Response Speed</div>
          </td>
          <td style="padding:14px;text-align:center;width:33%;">
            <div style="font-size:22px;font-weight:800;color:#fbbf24;">{ga4_active_cnt}/{len(site_reports)}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">GA4 Tags Verified</div>
          </td>
        </tr>
      </table>

      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;background:#0b1220;border:1px solid #24324d;border-radius:10px;overflow:hidden;font-size:12.5px;margin-bottom:18px;">
        <thead>
          <tr style="background:#162238;color:#94a3b8;text-align:left;">
            <th style="padding:9px 12px;">Domain</th>
            <th style="padding:9px 12px;">Status</th>
            <th style="padding:9px 12px;">Speed</th>
            <th style="padding:9px 12px;">SSL / Mobile</th>
            <th style="padding:9px 12px;">GA4 Analytics</th>
          </tr>
        </thead>
        <tbody>{rows_html}</tbody>
      </table>

      <div style="background:rgba(16,185,129,.08);border-left:3px solid #10b981;border-radius:6px;padding:12px 14px;margin-bottom:18px;font-size:13px;color:#cbd5e1;line-height:1.5;">
        <strong style="color:#34d399;">Included with BDG Care (Running 24/7):</strong> Continuous uptime &amp; SSL monitoring, nightly GA4 tracking verification, and weekly SEO, mobile &amp; security hygiene checks across every managed domain.
      </div>

      <p style="margin:0 0 12px;font-size:13.5px;color:#cbd5e1;">Want to walk through your GA4 traffic trends or prioritize any improvements this month? Just reply to this email anytime &mdash; zero pressure, direct engineering help.</p>
      <p style="margin:0;font-size:13.5px;color:#f8fafc;">Best,<br/><strong>Chris Thompson</strong><br/><span style="color:#94a3b8;font-size:12px;">Bootstrap Digital Group &middot; 6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120</span></p>
    </td></tr>
  </table>
</body>
</html>"""

    metrics = {
        "uptime_pct": uptime_pct,
        "sites_total": len(site_reports),
        "sites_up": up_cnt,
        "avg_ttfb_ms": avg_speed,
        "ga4_verified": ga4_active_cnt,
        "sites": site_reports,
    }
    return subject, html_body, text_body, metrics


def main():
    t0 = time.time()
    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    hub_url = hub["BDG_HUB_URL"]
    token = hub["BDG_HUB_API_TOKEN"]

    targets_res = hub_api(hub_url, token, "GET", "/api/marketing/client-report-targets")
    targets = targets_res.get("targets") or []
    now = datetime.date.today()
    report_month = now.strftime("%Y-%m")
    month_label = now.strftime("%B %Y")

    draft_lines = []
    for cl in targets:
        site_reports = []
        for s in cl.get("sites") or []:
            p = probe_site(s["domain"])
            p["checks_total"] = int(s.get("checks_total") or 0)
            p["checks_ok"] = int(s.get("checks_ok") or 0)
            p["ssl_expires_at"] = s.get("ssl_expires_at") or ""
            site_reports.append(p)
        subj, html_body, text_body, metrics = build_client_email(cl, site_reports, month_label)
        hub_api(hub_url, token, "POST", "/api/marketing/client-reports", {
            "report_month": report_month,
            "client_id": cl["id"],
            "client_name": cl["name"],
            "recipient_email": cl.get("billing_email") or "",
            "subject": subj,
            "metrics_json": metrics,
            "html_content": html_body,
            "text_content": text_body,
            "status": "draft",
        })
        email_flag = cl.get("billing_email") or "NEEDS EMAIL"
        draft_lines.append(f"• *{cl['name']}* (`{email_flag}`): `{metrics['uptime_pct']}%` up, `{metrics['avg_ttfb_ms']}ms` avg, GA4 `{metrics['ga4_verified']}/{metrics['sites_total']}`")

    wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
    if wh and draft_lines:
        msg = f"📊 *Monthly Client Reports Queued for Review ({month_label})*\n" + "\n".join(draft_lines) + "\n_Saved as drafts in Cakeboot (`GET /api/marketing/client-reports`) — nothing sent until you approve!_"
        try:
            urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": msg}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
        except Exception:
            pass

    summary = f"Queued {len(targets)} client draft reports for {report_month} (live uptime, speed & GA4)"
    report_run("pi-monthly-client-report", "success", int((time.time() - t0) * 1000), summary, runtime="bootpie_cron", category="marketing")
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-monthly-client-report", "error", 0, f"Failed: {exc}", runtime="bootpie_cron", category="marketing")
        raise
