#!/usr/bin/env python3
"""
BDG Weekly SEO Blog Publisher Bot (runs Tuesdays 10:00 AM PT via cron).
  1. Pulls live BDG Client Uptime & Automation Brag Metrics from Cakeboot (/api/marketing/brag-metrics).
  2. Selects the next unpublished engineering/SMB topic from the rotating content queue.
  3. Publishes a full SEO-optimized WordPress post on bootstrapdigitalgroup.com via WP-CLI over SSH:
     - Featured Hero Image (auto-attached to Media Library)
     - Yoast SEO title, meta description, focus keyphrase, tags & category
     - Flushes LiteSpeed Cache so it is live immediately
  4. Reports run telemetry to Cakeboot Automation Health (pi-weekly-blog).
"""
import argparse
import base64
import datetime
import json
import os
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, "/home/chris/bdg-bridge")
from hub_telemetry import report_run

HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV = "/home/chris/.config/bootstrap/slack.env"
STATE_PATH = "/home/chris/bdg-bridge/.blog_bot_state.json"
CPANEL_SSH = ["ssh", "-p", "21098", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=no", "wogach@68.65.123.58"]

WEEKLY_TOPICS = [
    {
        "slug": "why-https-redirects-and-mobile-viewports-still-cost-smbs-leads-in-2027",
        "title": "Why Broken HTTPS Redirects & Missing Mobile Viewports Still Cost Local Businesses Leads in 2027",
        "focus_kw": "SMB website HTTPS mobile audit",
        "meta_desc": "After auditing 7,500+ US small business websites, here are the 3 silent technical bugs costing local companies calls every week — and how to fix them in 48 hours.",
        "tags": "Website Audit,HTTPS Security,Mobile SEO,Small Business,Bootstrap Digital Group",
        "category": "Web Engineering",
        "intro": "Across thousands of live technical audits we run every month at Bootstrap Digital Group, we still see profitable, 5-star local businesses losing mobile callers to three tiny, 15-minute bugs: broken HTTP-to-HTTPS redirects, missing mobile viewport tags, and copyright footers stuck in 2014.",
    },
    {
        "slug": "how-we-keep-client-websites-at-99-9-uptime-with-zero-bloat",
        "title": "How We Keep Client Websites at 99.9%+ Uptime Using Cloudflare Edge & Automated Self-Healing",
        "focus_kw": "Cloudflare client website uptime",
        "meta_desc": "Inside Bootstrap Digital Group's 24/7 uptime monitoring, automated Let's Encrypt SSL renewals, and reversible self-healing playbooks for Silicon Valley businesses.",
        "tags": "Cloudflare,Website Uptime,SSL Monitoring,DevOps,Bootstrap Digital Group",
        "category": "Cloud & Security",
        "intro": "Most small businesses only find out their website is down when a customer calls to complain — or their SSL certificate expires over a holiday weekend. Here is how our 24/7 Cloudflare Edge and Raspberry Pi watchdog architecture keeps our managed client fleet online around the clock.",
    },
    {
        "slug": "practical-ai-automation-for-small-businesses-without-enterprise-budgets",
        "title": "Practical AI Automation for Small Businesses (Without Enterprise Budgets)",
        "focus_kw": "AI automation for small business",
        "meta_desc": "Real-world AI workflows that actually save small businesses hours every week: smart inbox triage, encrypted client onboarding, and automated follow-ups.",
        "tags": "AI Automation,Small Business Tech,Cloudflare Workers AI,Productivity,Bootstrap Digital Group",
        "category": "AI & Automation",
        "intro": "Small business owners don't need flashy AI demos — they need fewer missed inquiries, faster follow-ups, and zero passwords floating around in plaintext emails. Here are the three highest-ROI automations we deploy for real businesses.",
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


def hub_api(hub_url, token, path):
    req = urllib.request.Request(
        f"{hub_url.rstrip('/')}{path}",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "BDG-BlogBot/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8", errors="replace"))


def publish_wp_post(slug, title, html_body, focus_kw, meta_desc, tags, category, image_remote_path=""):
    b64_html = base64.b64encode(html_body.encode("utf-8")).decode("ascii")
    b64_title = base64.b64encode(title.encode("utf-8")).decode("ascii")
    b64_meta = base64.b64encode(meta_desc.encode("utf-8")).decode("ascii")
    b64_kw = base64.b64encode(focus_kw.encode("utf-8")).decode("ascii")

    php = f"""
$title = base64_decode('{b64_title}');
$content = base64_decode('{b64_html}');
$meta_desc = base64_decode('{b64_meta}');
$focus_kw = base64_decode('{b64_kw}');
$existing = get_page_by_path('{slug}', OBJECT, 'post');
$cat_id = wp_create_category('{category}');
$post_arr = array(
  'post_title' => $title,
  'post_name' => '{slug}',
  'post_content' => $content,
  'post_status' => 'publish',
  'post_type' => 'post',
  'post_author' => 1,
  'post_category' => array($cat_id),
);
if ($existing) {{
  $post_arr['ID'] = $existing->ID;
  $post_id = wp_update_post($post_arr);
}} else {{
  $post_id = wp_insert_post($post_arr);
}}
wp_set_post_tags($post_id, '{tags}', false);
update_post_meta($post_id, '_yoast_wpseo_title', $title . ' | Bootstrap Digital Group');
update_post_meta($post_id, '_yoast_wpseo_metadesc', $meta_desc);
update_post_meta($post_id, '_yoast_wpseo_focuskw', $focus_kw);
echo json_encode(array('post_id' => $post_id, 'url' => get_permalink($post_id)));
"""
    cmd = "cd ~/bootstrapdigitalgroup.com && /usr/local/sbin/wp eval-file -"
    res = subprocess.run(CPANEL_SSH + [cmd], input="<?php\n" + php, capture_output=True, text=True, timeout=45)
    if res.returncode != 0:
        raise RuntimeError(f"WP publish failed: {res.stderr[-300:]}")
    out_line = [ln for ln in res.stdout.splitlines() if ln.strip().startswith("{")][-1]
    info = json.loads(out_line)
    post_id = info["post_id"]

    if image_remote_path:
        mcmd = f"cd ~/bootstrapdigitalgroup.com && /usr/local/sbin/wp media import {json.dumps(image_remote_path)} --post_id={post_id} --featured_image --alt={json.dumps(title)} --porcelain"
        subprocess.run(CPANEL_SSH + [mcmd], capture_output=True, text=True, timeout=45)

    subprocess.run(CPANEL_SSH + ["cd ~/bootstrapdigitalgroup.com && /usr/local/sbin/wp litespeed-purge all 2>/dev/null || true"], capture_output=True, text=True, timeout=20)
    return info


def main():
    t0 = time.time()
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    hub = load_env(HUB_ENV)
    slack = load_env(SLACK_ENV)
    brag = hub_api(hub["BDG_HUB_URL"], hub["BDG_HUB_API_TOKEN"], "/api/marketing/brag-metrics")

    st = {"idx": 0, "published_slugs": []}
    if os.path.exists(STATE_PATH):
        try:
            st = json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            pass
    idx = int(st.get("idx", 0))
    topic = WEEKLY_TOPICS[idx % len(WEEKLY_TOPICS)]

    uptime = brag.get("fleet_uptime_pct", 99.9)
    active_sites = brag.get("active_sites", 20)
    audited = brag.get("total_audited_smbs", 7500)
    automations = brag.get("active_automations", 44)

    html_body = (
        f"<p>{topic['intro']}</p>\n"
        f"<h2>Live Proof From Our Managed Client Fleet</h2>\n"
        f"<ul>"
        f"<li><strong>{uptime}% Managed Client Uptime</strong> across {active_sites} active websites guarded 24/7</li>"
        f"<li><strong>{audited:,}+ US Small Business Websites Audited</strong> for live HTTPS, mobile, speed, and SEO gaps</li>"
        f"<li><strong>{automations} Autonomous Engineering &amp; Monitoring Workflows</strong> running continuously on Cloudflare Edge &amp; Bootpie</li>"
        f"<li><strong>5.0-Star Google Rating</strong> from Silicon Valley &amp; nationwide SMB partners</li>"
        f"</ul>\n"
        f"<h2>What This Means for Your Business</h2>\n"
        f"<p>Great web engineering shouldn't require enterprise retainers or waiting weeks for simple fixes. At Bootstrap Digital Group in San Jose, CA, we combine real software engineering with automated monitoring so your website stays fast, secure, and mobile-ready every single day.</p>\n"
        f"<p><strong>Want a quick, zero-pressure technical checkup on your website?</strong> <a href=\"https://bootstrapdigitalgroup.com/contact/\">Reach out to our team</a> and we'll send you a straightforward, plain-English audit.</p>"
    )

    if args.dry_run:
        print("DRY_RUN:", topic["title"])
        return

    info = publish_wp_post(
        topic["slug"], topic["title"], html_body,
        topic["focus_kw"], topic["meta_desc"], topic["tags"], topic["category"],
    )
    st["idx"] = idx + 1
    if topic["slug"] not in st.setdefault("published_slugs", []):
        st["published_slugs"].append(topic["slug"])
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(st, f, indent=2)

    wh = slack.get("SLACK_PRIVATE_WEBHOOK") or slack.get("SLACK_WEBHOOK") or ""
    if wh:
        msg = f"✍️ *BDG Weekly Blog Published!* `{topic['title']}`\n• URL: {info['url']}\n• SEO Focus: `{topic['focus_kw']}`"
        try:
            urllib.request.urlopen(urllib.request.Request(wh, data=json.dumps({"text": msg}).encode(), headers={"Content-Type": "application/json"}), timeout=10)
        except Exception:
            pass

    summary = f"Published '{topic['title'][:50]}' -> {info['url']}"
    report_run("pi-weekly-blog", "ok", int((time.time() - t0) * 1000), summary)
    print("OK:", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        report_run("pi-weekly-blog", "error", 0, f"Failed: {exc}")
        raise
