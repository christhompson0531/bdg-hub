#!/usr/bin/env python3
"""
Harvests inbound B2B cold-pitch spam from cPanel Maildirs:
  - info@bootstrapdigitalgroup.com (.Junk/new, .Junk/cur, .spam/new, .spam/cur)
  - sales@bootstrapdigitalgroup.com (new, cur — cold pitches only)
and WP spam inquiries, classifies & tags SEO / Website-Bug / White-Label / Lead-Gen
agencies in Cakeboot v2.0 (POST /api/spam-buyers/upsert), and auto-graduates matured
(21d+) untouched BDG First-Look leads into the Partner Pool once daily.
"""
import argparse
import email
import email.header
import email.utils
import html
import json
import os
import re
import ssl
import urllib.parse
import urllib.request
from datetime import datetime, timezone

CPANEL_ENV = "/home/chris/.config/bootstrap/cpanel.env"
HUB_ENV = "/home/chris/.config/bootstrap/bdg-hub.env"
STATE_PATH = "/home/chris/bdg-bridge/.spam_buyers_state.json"

SKIP_SENDER_SUBSTRINGS = (
    "@bootstrapdigitalgroup.com",
    "@cakeboot.com",
    "@mixedwiki.com",
    "mailer-daemon@",
    "postmaster@",
    "noreply@",
    "no-reply@",
    "donotreply@",
    "do-not-reply@",
    "bounce@",
    "bounces@",
    "@brevo.com",
    "@sendinblue.com",
    "@cloudflare.com",
    "@google.com",
    "@youtube.com",
    "@namecheap.com",
    "@chase.com",
    "@alertsp.chase.com",
    "@citi.com",
    "@citibank.com",
    "@calendly.com",
    "@slack.com",
    "@github.com",
    "@dreamhost.com",
    "@godaddy.com",
    "@secureserver.net",
    "@paypal.com",
    "@squareup.com",
    "@stripe.com",
    "@intuit.com",
    "@wordpress.org",
    "@upptime.js.org",
    "@letsencrypt.org",
)

MAILDIR_SOURCES = [
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/.Junk/new", "imap_info_junk", False),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/.Junk/cur", "imap_info_junk", False),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/.spam/new", "imap_info_spam", False),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/.spam/cur", "imap_info_spam", False),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/sales/new", "imap_sales_cold", True),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/sales/cur", "imap_sales_cold", True),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/new", "imap_info_inbox_cold", True),
    ("/home/wogach/mail/bootstrapdigitalgroup.com/info/cur", "imap_info_inbox_cold", True),
]

COLD_PITCH_RE = re.compile(
    r"\b(seo|backlink|guest\s*post|first\s*page|google\s*ranking|domain\s*authority|"
    r"website\s*(audit|redesign|errors|bugs|issues)|broken\s*link|page\s*speed|"
    r"white[\s-]*label|dedicated\s*developer|offshore|outsource|"
    r"lead\s*generation|b2b\s*(leads|data|contacts|list)|email\s*list|appointment\s*setting|"
    r"ppc|google\s*ads|facebook\s*ads|meta\s*ads|marketing\s*agency)\b",
    re.I,
)


def load_env(path):
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def decode_hdr(val):
    if not val:
        return ""
    try:
        parts = email.header.decode_header(val)
    except Exception:
        return str(val).strip()
    out = []
    for chunk, enc in parts:
        if isinstance(chunk, bytes):
            out.append(chunk.decode(enc or "utf-8", errors="replace"))
        else:
            out.append(str(chunk))
    return "".join(out).strip()


def extract_body_text(msg):
    plain_parts = []
    html_parts = []
    if msg.is_multipart():
        for part in msg.walk():
            ctype = part.get_content_type()
            disp = str(part.get("Content-Disposition") or "")
            if "attachment" in disp.lower():
                continue
            payload = part.get_payload(decode=True)
            if not payload:
                continue
            charset = part.get_content_charset() or "utf-8"
            try:
                txt = payload.decode(charset, errors="replace")
            except LookupError:
                txt = payload.decode("utf-8", errors="replace")
            if ctype == "text/plain":
                plain_parts.append(txt)
            elif ctype == "text/html":
                html_parts.append(txt)
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            charset = msg.get_content_charset() or "utf-8"
            try:
                txt = payload.decode(charset, errors="replace")
            except LookupError:
                txt = payload.decode("utf-8", errors="replace")
            if msg.get_content_type() == "text/html":
                html_parts.append(txt)
            else:
                plain_parts.append(txt)

    if plain_parts:
        return "\n".join(plain_parts).strip()
    if html_parts:
        raw_html = "\n".join(html_parts)
        raw_html = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.S | re.I)
        raw_html = re.sub(r"<br\s*/?>|</p>|</div>", "\n", raw_html, flags=re.I)
        raw_html = re.sub(r"<[^>]+>", " ", raw_html)
        return html.unescape(raw_html).strip()
    return ""


def is_skipped_sender(addr):
    if not addr or "@" not in addr:
        return True
    a = addr.strip().lower()
    return any(s in a for s in SKIP_SENDER_SUBSTRINGS)


def pick_sender(msg):
    from_name, from_addr = email.utils.parseaddr(decode_hdr(msg.get("From")))
    rt_name, rt_addr = email.utils.parseaddr(decode_hdr(msg.get("Reply-To")))
    from_addr = (from_addr or "").strip().lower()
    rt_addr = (rt_addr or "").strip().lower()
    if rt_addr and "@" in rt_addr and not is_skipped_sender(rt_addr):
        return (rt_name or from_name or "").strip(), rt_addr
    return (from_name or "").strip(), from_addr


def hub_post(ctx, hub_url, hub_tok, path, payload):
    req = urllib.request.Request(
        f"{hub_url}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {hub_tok}",
            "Content-Type": "application/json",
            "User-Agent": "BDG-Bootpie-SpamBuyerSync/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, context=ctx, timeout=25) as resp:
        return json.loads(resp.read().decode())


def main():
    import time
    _t0 = time.monotonic()
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=80, help="Max unseen messages to inspect this run")
    args = ap.parse_args()

    cenv = load_env(CPANEL_ENV)
    henv = load_env(HUB_ENV)
    host = cenv["CPANEL_HOST"]
    user = cenv["CPANEL_USER"]
    tok = cenv["CPANEL_API_TOKEN"]
    hub_url = (os.environ.get("BDG_HUB_URL") or henv.get("BDG_HUB_URL") or "https://cakeboot.bootstrapdigitalgroup.com").rstrip("/")
    hub_tok = (
        os.environ.get("BDG_HUB_API_TOKEN")
        or os.environ.get("BDG_HUB_TOKEN")
        or henv.get("BDG_HUB_API_TOKEN")
        or henv.get("BDG_HUB_TOKEN")
        or henv.get("API_TOKEN")
        or ""
    )
    if not hub_tok:
        raise RuntimeError("Missing BDG_HUB_API_TOKEN in bdg-hub.env")

    ctx = ssl.create_default_context()

    def uapi(mod, fn, params):
        url = f"https://{host}:2083/execute/{mod}/{fn}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"Authorization": f"cpanel {user}:{tok}"})
        with urllib.request.urlopen(req, context=ctx, timeout=25) as r:
            return json.loads(r.read().decode())

    state = {"seen_ids": [], "last_daily_housekeeping": ""}
    if os.path.exists(STATE_PATH):
        try:
            state = json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            state = {"seen_ids": [], "last_daily_housekeeping": ""}
    seen = set(state.get("seen_ids") or [])

    candidates = []
    for folder_dir, channel, require_pitch_kw in MAILDIR_SOURCES:
        try:
            res = uapi("Fileman", "list_files", {"dir": folder_dir})
        except Exception:
            continue
        for item in res.get("data") or []:
            fname = item.get("file") or ""
            if not fname or fname.startswith("."):
                continue
            mtime = int(item.get("mtime") or 0)
            base_id = f"{channel}:{fname.split(':2,')[0]}"
            if base_id in seen:
                continue
            candidates.append((mtime, folder_dir, fname, channel, require_pitch_kw, base_id))

    candidates.sort(key=lambda x: x[0])
    batch = []
    newly_seen = []

    for mtime, folder_dir, fname, channel, require_pitch_kw, base_id in candidates[-args.max :]:
        try:
            content_res = uapi("Fileman", "get_file_content", {"dir": folder_dir, "file": fname})
        except Exception:
            continue
        raw = (content_res.get("data") or {}).get("content", "")
        newly_seen.append(base_id)
        if not raw:
            continue

        msg = email.message_from_string(raw)
        sender_name, sender_addr = pick_sender(msg)
        if is_skipped_sender(sender_addr):
            continue

        subj = decode_hdr(msg.get("Subject"))
        # Skip genuine replies to BDG's own outbound outreach on sales@
        if re.match(r"^re:\s*quick\s+(fix|heads-up|note|question)\b", subj, flags=re.I):
            continue

        body_txt = extract_body_text(msg)[:2500]
        if require_pitch_kw and not COLD_PITCH_RE.search(f"{subj}\n{body_txt}"):
            continue

        dt_str = datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        try:
            parsed_dt = email.utils.parsedate_to_datetime(msg.get("Date") or "")
            if parsed_dt:
                dt_str = parsed_dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        except Exception:
            pass

        batch.append(
            {
                "sender_email": sender_addr,
                "sender_name": sender_name[:140],
                "subject": subj[:220],
                "body_text": body_txt,
                "source_channel": channel,
                "received_at": dt_str,
            }
        )

    inserted = 0
    updated = 0
    skipped = 0
    for idx in range(0, len(batch), 40):
        chunk = batch[idx : idx + 40]
        r = hub_post(ctx, hub_url, hub_tok, "/api/spam-buyers/upsert", {"items": chunk})
        inserted += int(r.get("inserted", 0))
        updated += int(r.get("updated", 0))
        skipped += int(r.get("skipped", 0))

    # Import any spam-marked WP inquiries into spam_prospects
    inq_res = hub_post(ctx, hub_url, hub_tok, "/api/spam-buyers/import-inquiries", {})

    # Once per UTC day, auto-release matured (21d+) untouched BDG First-Look leads to Partner Pool
    today_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    matured_released = 0
    if state.get("last_daily_housekeeping") != today_utc:
        rel_res = hub_post(ctx, hub_url, hub_tok, "/api/monetize/release-matured", {"mode": "matured_only"})
        matured_released = int(rel_res.get("released", 0))
        state["last_daily_housekeeping"] = today_utc

    if newly_seen or state.get("last_daily_housekeeping") == today_utc:
        merged = list(state.get("seen_ids") or []) + newly_seen
        state["seen_ids"] = merged[-3500:]
        os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
        with open(STATE_PATH, "w", encoding="utf-8") as f:
            json.dump(state, f)

    _sum = {
        "scanned_maildir": len(newly_seen),
        "candidate_pitches": len(batch),
        "inserted": inserted,
        "updated": updated,
        "skipped": skipped,
        "wp_inquiries_inserted": inq_res.get("inserted", 0),
        "wp_inquiries_updated": inq_res.get("updated", 0),
        "matured_released": matured_released,
    }
    print(json.dumps(_sum))
    try:
        import sys
        _dir = os.path.dirname(os.path.abspath(__file__))
        if _dir not in sys.path:
            sys.path.insert(0, _dir)
        import hub_telemetry
        _human = (
            f"Scanned {_sum['scanned_maildir']} emails · {_sum['candidate_pitches']} pitches "
            f"({_sum['inserted']} new, {_sum['updated']} updated) · "
            f"WP inquiries: {_sum['wp_inquiries_inserted']} new/{_sum['wp_inquiries_updated']} upd · "
            f"Matured released: {_sum['matured_released']}"
        )
        hub_telemetry.report_run("pi-spam-buyers-sync", "success", int((time.monotonic() - _t0) * 1000), _human[:180], runtime="bootpie_cron", category="leads")
    except Exception as _te:
        import sys
        print(f"[WARN] telemetry report failed: {_te}", file=sys.stderr)


if __name__ == "__main__":
    main()
