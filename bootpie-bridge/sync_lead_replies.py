#!/usr/bin/env python3
"""
Polls sales@bootstrapdigitalgroup.com and info@bootstrapdigitalgroup.com Maildirs
on cPanel via UAPI Fileman and pushes inbound prospect replies & email opt-outs
to Cakeboot v2.0 (POST /api/webhooks/lead-reply).
"""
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
STATE_PATH = "/home/chris/bdg-bridge/.lead_replies_state.json"
# Only inspect emails received on/after Cakeboot v2.0 outreach launch (2026-12-04 UTC)
MIN_MTIME = 1796342400

SKIP_SENDER_SUBSTRINGS = (
    "@bootstrapdigitalgroup.com",
    "mailer-daemon@",
    "postmaster@",
    "noreply@",
    "no-reply@",
    "@brevo.com",
    "@sendinblue.com",
    "@cloudflare.com",
    "@google.com",
    "@namecheap.com",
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
    parts = email.header.decode_header(val)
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
            txt = payload.decode(charset, errors="replace")
            if ctype == "text/plain":
                plain_parts.append(txt)
            elif ctype == "text/html":
                html_parts.append(txt)
    else:
        payload = msg.get_payload(decode=True)
        if payload:
            charset = msg.get_content_charset() or "utf-8"
            txt = payload.decode(charset, errors="replace")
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


def main():
    import time
    _t0 = time.monotonic()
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
        raise RuntimeError("Missing BDG_HUB_TOKEN in bdg-hub.env")

    ctx = ssl.create_default_context()

    def uapi(mod, fn, params):
        url = f"https://{host}:2083/execute/{mod}/{fn}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"Authorization": f"cpanel {user}:{tok}"})
        with urllib.request.urlopen(req, context=ctx, timeout=25) as r:
            return json.loads(r.read().decode())

    state = {"seen_ids": []}
    if os.path.exists(STATE_PATH):
        try:
            state = json.load(open(STATE_PATH, encoding="utf-8"))
        except Exception:
            state = {"seen_ids": []}
    seen = set(state.get("seen_ids") or [])
    seen_msg_keys = set(state.get("seen_msg_keys") or [])

    candidates = []
    for box in ("sales", "info"):
        for folder in ("new", "cur"):
            d = f"/home/wogach/mail/bootstrapdigitalgroup.com/{box}/{folder}"
            res = uapi("Fileman", "list_files", {"dir": d})
            for item in res.get("data") or []:
                fname = item.get("file") or ""
                if not fname or fname.startswith("."):
                    continue
                mtime = int(item.get("mtime") or 0)
                if mtime < MIN_MTIME:
                    continue
                base_id = f"{box}:{fname.split(':2,')[0]}"
                if base_id in seen:
                    continue
                candidates.append((mtime, box, d, fname, base_id))

    candidates.sort(key=lambda x: x[0])
    batch = []
    newly_seen = []
    newly_msg_keys = []

    for mtime, box, d, fname, base_id in candidates[-60:]:
        content_res = uapi("Fileman", "get_file_content", {"dir": d, "file": fname})
        raw = (content_res.get("data") or {}).get("content", "")
        if not raw:
            continue
        msg = email.message_from_string(raw)
        _, addr = email.utils.parseaddr(decode_hdr(msg.get("From")))
        addr = (addr or "").strip().lower()
        newly_seen.append(base_id)
        if not addr or "@" not in addr:
            continue
        if any(s in addr for s in SKIP_SENDER_SUBSTRINGS):
            continue

        subj = decode_hdr(msg.get("Subject"))
        body_txt = extract_body_text(msg)[:2500]
        dt_str = datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        try:
            parsed_dt = email.utils.parsedate_to_datetime(msg.get("Date") or "")
            if parsed_dt:
                dt_str = parsed_dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        except Exception:
            pass

        # Cross-mailbox dedup (same message mirrored in sales@ and info@)
        msg_id = (msg.get("Message-ID") or "").strip().lower()
        msg_key = f"mid:{msg_id}" if msg_id else f"sig:{addr}|{subj[:80].lower()}|{dt_str[:13]}"
        if msg_key in seen_msg_keys or msg_key in newly_msg_keys:
            continue
        newly_msg_keys.append(msg_key)

        # Standard RFC auto-reply / OOO header detection
        auto_submitted = (msg.get("Auto-Submitted") or "").strip().lower()
        precedence = (msg.get("Precedence") or "").strip().lower()
        x_autoreply = (msg.get("X-Autoreply") or "").strip().lower()
        x_auto_resp = (msg.get("X-Auto-Response-Suppress") or "").strip().lower()
        is_auto_hdr = (
            (auto_submitted and auto_submitted != "no")
            or precedence in ("auto_reply", "junk", "bulk")
            or x_autoreply in ("yes", "true", "1")
            or ("all" in x_auto_resp or "oof" in x_auto_resp or "autoreply" in x_auto_resp)
        )

        batch.append(
            {
                "from_email": addr,
                "subject": subj[:240],
                "body_text": body_txt,
                "received_at": dt_str,
                "auto_reply": is_auto_hdr,
            }
        )

    result_summary = {"scanned": len(newly_seen), "posted": len(batch), "matched": 0, "replied": 0, "unsubscribed": 0}
    if batch:
        req = urllib.request.Request(
            f"{hub_url}/api/webhooks/lead-reply",
            data=json.dumps({"replies": batch}).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {hub_tok}",
                "Content-Type": "application/json",
                "User-Agent": "BDG-Bootpie-ReplySync/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, context=ctx, timeout=20) as resp:
            resp_data = json.loads(resp.read().decode())
            result_summary.update(
                {
                    "matched": resp_data.get("matched", 0),
                    "replied": resp_data.get("replied", 0),
                    "unsubscribed": resp_data.get("unsubscribed", 0),
                }
            )

    if newly_seen or newly_msg_keys:
        merged = list(state.get("seen_ids") or []) + newly_seen
        state["seen_ids"] = merged[-1500:]
        merged_mk = list(state.get("seen_msg_keys") or []) + newly_msg_keys
        state["seen_msg_keys"] = merged_mk[-1500:]
        os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
        with open(STATE_PATH, "w", encoding="utf-8") as f:
            json.dump(state, f)

    print(json.dumps(result_summary))
    try:
        import sys
        _dir = os.path.dirname(os.path.abspath(__file__))
        if _dir not in sys.path:
            sys.path.insert(0, _dir)
        import hub_telemetry
        hub_telemetry.report_run("pi-lead-replies-sync", "success", int((time.monotonic() - _t0) * 1000), json.dumps(result_summary)[:180], runtime="bootpie_cron", category="leads")
    except Exception as _te:
        import sys
        print(f"[WARN] telemetry report failed: {_te}", file=sys.stderr)


if __name__ == "__main__":
    main()
