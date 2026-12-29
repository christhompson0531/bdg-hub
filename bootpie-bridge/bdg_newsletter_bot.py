#!/usr/bin/env python3
"""
BDG Monthly Newsletter Bot (0 Brave, runs 1st of every month at 09:00 PT).
  1. Pulls live Client Fleet Uptime & SSL Brag Metrics from Cakeboot (/api/marketing/brag-metrics).
  2. Pulls the latest published blog post from bootstrapdigitalgroup.com via WP REST API.
  3. Folds in 5-star Google Reviews + live brag metrics into an Outlook/Dark-Mode-safe HTML newsletter.
  4. Saves the edition to Cakeboot (/api/marketing/newsletter-editions) and emails subscribers via Brevo
     (with 1-click CAN-SPAM unsubscribe per subscriber), or sends a preview with --preview.
  5. Reports run telemetry to Automation Health (pi-monthly-newsletter).
"""
import argparse
import datetime
import html
import json
import os
import re
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
BREVO_ENV = "/home/chris/.config/bootstrap/brevo.env"

FIVE_STAR_REVIEWS = [
    {
        "quote": "Chris and Bootstrap Digital Group transformed our website reliability and speed. Everything just works — and whenever we need an update, it's handled fast and cleanly.",
        "author": "Verified 5-Star Google Review · Silicon Valley SMB Client",
    },
    {
        "quote": "Best technical partner we've worked with. Proactive SSL, zero downtime, transparent pricing, and real engineering instead of fluff.",
        "author": "Verified 5-Star Google Review · Long-Term BDG Partner",
    },
]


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
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-NewsletterBot/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{hub_url.rstrip('/')}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def fetch_latest_blog_post():
    try:
        req = urllib.request.Request(
            "https://bootstrapdigitalgroup.com/wp-json/wp/v2/posts?per_page=1&_fields=title,link,excerpt,date",
            headers={"User-Agent": "BDG-NewsletterBot/1.0"},
        )
        with urllib.request.urlopen(req, timeout=12) as r:
            posts = json.loads(r.read().decode("utf-8", errors="replace"))
            if posts:
                p = posts[0]
                title = html.unescape(re.sub(r"<[^>]+>", "", (p.get("title") or {}).get("rendered", "")).strip())
                excerpt = html.unescape(re.sub(r"<[^>]+>", "", (p.get("excerpt") or {}).get("rendered", "")).strip())[:240]
                return {"title": title, "link": p.get("link") or "https://bootstrapdigitalgroup.com/", "excerpt": excerpt}
    except Exception:
        pass
    return {
        "title": "Launching Cakeboot 2.0: How We Built an Autonomous Agency Operating System",
        "link": "https://bootstrapdigitalgroup.com/",
        "excerpt": "Behind the scenes of how Bootstrap Digital Group automated 24/7 uptime monitoring, SSL protection, AI triage, and client onboarding on Cloudflare Workers & Raspberry Pi.",
    }


def build_newsletter(brag, post, month_label, unsub_url):
    uptime = brag.get("fleet_uptime_pct", 99.9)
    active_sites = brag.get("active_sites", 20)
    sites_up = brag.get("sites_up", active_sites)
    checks_total = brag.get("uptime_checks_total", 0)
    automations = brag.get("active_automations", 44)
    rev = FIVE_STAR_REVIEWS[datetime.date.today().month % len(FIVE_STAR_REVIEWS)]
    subject = f"BDG {month_label} Dispatch: {uptime}% Client Uptime, Cakeboot 2.0 & Engineering Notes"

    text_content = (
        f"Bootstrap Digital Group — {month_label} Newsletter\n\n"
        f"BY THE NUMBERS (LIVE CLIENT FLEET BRAG METRICS):\n"
        f"- Managed Client Uptime: {uptime}% ({sites_up}/{active_sites} active sites UP)\n"
        f"- Automated Health & SSL Checks Logged: {checks_total:,}+\n"
        f"- Autonomous Systems Running 24/7: {automations}\n"
        f"- Google Rating: 5.0 / 5.0 Stars\n\n"
        f"FEATURED ON THE BDG BLOG:\n"
        f"{post['title']}\n{post['excerpt']}\nRead more: {post['link']}\n\n"
        f"5-STAR CLIENT SPOTLIGHT:\n"
        f"\"{rev['quote']}\" — {rev['author']}\n"
        f"Loved working with us? Leave a quick 5-star Google review: {brag.get('google_reviews_url')}\n\n"
        f"Need a quick performance, SSL, mobile, or AI automation tune-up this month? Just reply directly to this email.\n\n"
        f"Best,\nChris Thompson\nBootstrap Digital Group | 6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120\n"
        f"Unsubscribe: {unsub_url}\n"
    )

    html_content = f"""<!doctype html>
<html>
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px 12px;background:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#111a2e;border:1px solid #24324d;border-radius:14px;overflow:hidden;">
    <tr><td style="padding:26px 28px 18px;background:linear-gradient(135deg,#0f172a,#1e3a5f);border-bottom:1px solid #24324d;">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#34d399;font-weight:700;">Bootstrap Digital Group &middot; {html.escape(month_label)} Dispatch</div>
      <h1 style="margin:8px 0 6px;font-size:22px;line-height:1.25;color:#f8fafc;">{uptime}% Client Uptime &amp; Inside Cakeboot 2.0</h1>
      <p style="margin:0;font-size:13.5px;color:#cbd5e1;">Monthly engineering highlights, live client reliability metrics, and practical web tips from San Jose, CA.</p>
    </td></tr>
    <tr><td style="padding:20px 28px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0b1220;border:1px solid #24324d;border-radius:10px;margin-bottom:20px;">
        <tr>
          <td style="padding:14px;text-align:center;width:33%;border-right:1px solid #1e2d47;">
            <div style="font-size:22px;font-weight:800;color:#34d399;">{uptime}%</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Client Fleet Uptime</div>
          </td>
          <td style="padding:14px;text-align:center;width:33%;border-right:1px solid #1e2d47;">
            <div style="font-size:22px;font-weight:800;color:#60a5fa;">{active_sites}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Sites Guarded 24/7</div>
          </td>
          <td style="padding:14px;text-align:center;width:33%;">
            <div style="font-size:22px;font-weight:800;color:#fbbf24;">5.0 &#9733;</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Google Rating</div>
          </td>
        </tr>
      </table>

      <h2 style="margin:0 0 8px;font-size:16px;color:#93c5fd;">Latest From the BDG Engineering Blog</h2>
      <div style="background:#0b1220;border:1px solid #24324d;border-radius:10px;padding:16px;margin-bottom:20px;">
        <div style="font-size:15.5px;font-weight:700;color:#f8fafc;margin-bottom:6px;">{html.escape(post['title'])}</div>
        <p style="margin:0 0 12px;font-size:13.5px;line-height:1.55;color:#cbd5e1;">{html.escape(post['excerpt'])}</p>
        <a href="{html.escape(post['link'])}" style="display:inline-block;background:#10b981;color:#042f2e;font-weight:700;font-size:13px;padding:9px 16px;border-radius:8px;text-decoration:none;">Read the Full Post &rarr;</a>
      </div>

      <h2 style="margin:0 0 8px;font-size:16px;color:#fbbf24;">&#9733;&#9733;&#9733;&#9733;&#9733; 5-Star Client Spotlight</h2>
      <div style="background:rgba(251,191,36,.08);border-left:3px solid #fbbf24;border-radius:6px;padding:12px 14px;margin-bottom:20px;">
        <p style="margin:0 0 6px;font-size:13.5px;font-style:italic;color:#f1f5f9;">&ldquo;{html.escape(rev['quote'])}&rdquo;</p>
        <div style="font-size:12px;color:#94a3b8;">&mdash; {html.escape(rev['author'])}</div>
      </div>

      <p style="margin:0 0 14px;font-size:13.5px;line-height:1.55;color:#cbd5e1;">Have a site speed, SSL, mobile, or AI automation question on your mind? Hit reply anytime &mdash; no tickets, no pressure, just direct engineering help.</p>
      <p style="margin:0;font-size:13.5px;color:#f8fafc;">Best,<br/><strong>Chris Thompson</strong><br/><span style="color:#94a3b8;font-size:12px;">Bootstrap Digital Group &middot; San Jose, CA</span></p>
    </td></tr>
    <tr><td style="padding:14px 28px;background:#0b1220;border-top:1px solid #1e2d47;font-size:11px;color:#64748b;text-align:center;">
      Bootstrap Digital Group &middot; 6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120<br/>
      <a href="{html.escape(unsub_url)}" style="color:#60a5fa;">1-Click Unsubscribe</a> &middot; <a href="{html.escape(brag.get('google_reviews_url', 'https://bootstrapdigitalgroup.com'))}" style="color:#60a5fa;">Leave a 5-Star Google Review</a>
    </td></tr>
  </table>
</body>
</html>"""
    return subject, html_content, text_content


def main():
    t0 = time.time()
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", action="store_true", help="Generate draft edition & notify Slack without emailing all subscribers")
    ap.add_argument("--send", action="store_true", help="Send to all active newsletter subscribers via Brevo")
    args = ap.parse_args()

    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    brevo = load_env(BREVO_ENV)
    hub_url = hub["BDG_HUB_URL"]
    token = hub["BDG_HUB_API_TOKEN"]

    brag = hub_api(hub_url, token, "GET", "/api/marketing/brag-metrics")
    subs_res = hub_api(hub_url, token, "GET", "/api/marketing/newsletter-subscribers")
    subs = subs_res.get("subscribers") or []
    post = fetch_latest_blog_post()

    now = datetime.date.today()
    edition_key = now.strftime("%Y-%m")
    month_label = now.strftime("%B %Y")
    sample_unsub = f"{hub_url.rstrip('/')}/unsubscribe-newsletter/preview"
    subject, html_body, text_body = build_newsletter(brag, post, month_label, sample_unsub)

    sent_count = 0
    brevo_key = brevo.get("BREVO_API_KEY") or hub.get("BREVO_API_KEY") or ""
    if args.send and brevo_key and subs:
        for s in subs:
            em = (s.get("email") or "").strip().lower()
            if not em:
                continue
            unsub = f"{hub_url.rstrip('/')}/unsubscribe-newsletter/{s.get('unsubscribe_token') or ''}"
            _, h_i, t_i = build_newsletter(brag, post, month_label, unsub)
            req = urllib.request.Request(
                "https://api.brevo.com/v3/smtp/email",
                data=json.dumps({
                    "sender": {"email": "info@bootstrapdigitalgroup.com", "name": "Bootstrap Digital Group"},
                    "replyTo": {"email": "info@bootstrapdigitalgroup.com", "name": "Chris Thompson — BDG"},
                    "to": [{"email": em, "name": s.get("name") or ""}],
                    "subject": subject,
                    "htmlContent": h_i,
                    "textContent": t_i,
                    "headers": {"List-Unsubscribe": f"<{unsub}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"},
                    "tags": ["bdg-monthly-newsletter", edition_key],
                }).encode("utf-8"),
                headers={"api-key": brevo_key, "Content-Type": "application/json", "Accept": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=15):
                    sent_count += 1
            except Exception:
                pass

    status = "sent" if (args.send and sent_count > 0) else "draft"
    hub_api(hub_url, token, "POST", "/api/marketing/newsletter-editions", {
        "edition_key": edition_key,
        "subject": subject,
        "html_content": html_body,
        "text_content": text_body,
        "recipient_count": sent_count if status == "sent" else len(subs),
        "status": status,
    })

    wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
    if wh:
        msg = (
            f"📰 *BDG Monthly Newsletter ({month_label}) — {status.upper()}*\n"
            f"• Subject: `{subject}`\n"
            f"• Brag Metrics: `{brag.get('fleet_uptime_pct')}%` uptime across `{brag.get('active_sites')}` sites · `5.0 ★` Google Rating\n"
            f"• Subscribers: `{len(subs)}` active (`{sent_count}` sent)"
        )
        try:
            urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": msg}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
        except Exception:
            pass

    summary = f"{edition_key} ({status}): uptime={brag.get('fleet_uptime_pct')}%, subs={len(subs)}, sent={sent_count}"
    report_run("pi-monthly-newsletter", "ok", int((time.time() - t0) * 1000), summary)
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-monthly-newsletter", "error", 0, f"Failed: {exc}")
        raise
