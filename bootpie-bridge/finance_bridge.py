#!/usr/bin/env python3
"""
BDG Hub v2 Finance Bridge (runs on bootpie via n8n):
  1. Parses Chase Visa, Namecheap receipt, and Citibank/Mercury/Relay/Zelle alert emails
     (including Gmail-forwarded alerts).
  2. Auto-posts monthly $27.25 Home Internet deduction on month-end (idempotent).
  3. Backs up current year ledger transactions locally to /home/chris/bdg-bridge/ledger_backup.csv.
"""
import argparse
import base64
import csv
import datetime
import hashlib
import json
import re
import urllib.request

ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
env = dict(line.strip().split("=", 1) for line in open(ENV_PATH) if "=" in line and not line.startswith("#"))
HUB_URL = env["BDG_HUB_URL"].rstrip("/")
TOKEN = env["BDG_HUB_API_TOKEN"]

BILLABLE_DOMAINS = (
    "rashmirustagi.com", "rashmisrecipes.com", "designedbypreetimovie.com",
    "drdawnoncareers.com", "workpsyc.com", "execpsyc.com", "careerpsyc.com",
    "shortcircuitrepair.com", "echoandglowphoto.com", "adamflowerstenor.com",
    "mbacswp.com", "thecorecompanies.com", "corebuildersgc.com", "corebuildersgc.co",
    "mrdigitalonline.com", "thechristhompson.com",
)


def api(method, path, body=None, dry_run=False):
    if dry_run:
        return {"dry_run": True, "method": method, "path": path, "body": body}
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/json", "User-Agent": "BDG-Bridge/2.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{HUB_URL}{path}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode())


def strip_html(html):
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", html or "", flags=re.S | re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    return re.sub(r"\s+", " ", txt).strip()


def classify_expense(desc):
    d = desc.lower()
    if "ssl" in d or "positivessl" in d:
        return "ssl"
    if "domain" in d or "namecheap" in d or ".com" in d:
        return "domain"
    if "hosting" in d or "stellar" in d or "dreamhost" in d or "cloudflare" in d:
        return "hosting"
    if any(k in d for k in ("openai", "chatgpt", "gemini", "github", "copilot", "brave", "vpn", "google workspace", "claude", "anthropic")):
        return "ai_software"
    if any(k in d for k in ("koushik", "fiverr", "upwork")):
        return "contractor"
    if "express copy" in d or "mailbox" in d:
        return "mailbox"
    return "other"


def parse_and_ingest_email(sender, subject, body_text, date_iso=None, dry_run=False):
    today = (date_iso or datetime.date.today().isoformat())[:10]
    clean = strip_html(body_text)
    # Inspect sender + subject + first 600 chars of body so Gmail-forwarded bank alerts also match
    hdr_and_lead = f"{sender} {subject} {clean[:600]}".lower()
    clean_low = clean.lower()
    h = hashlib.sha256(f"{sender}|{subject}|{clean[:250]}".encode()).hexdigest()[:16]

    # 0. SBIC Bank Remittance Confirmation (State Bank of India California -> Koushik / contractors)
    if ("sbic.bank" in hdr_and_lead or "sbic bank remittance" in hdr_and_lead) and "confirmation" in f"{subject} {clean[:300]}".lower():
        if "completed" not in clean_low:
            return {"skipped": True, "reason": "sbic_not_completed"}
        ref_m = re.search(r"reference\s*number\s*[:#]?\s*([A-Z0-9]{6,})", clean, re.I) or re.search(r"(OPFC[A-Z0-9]+)", f"{subject} {clean}", re.I)
        rec_m = re.search(r"recipient\s*:\s*([A-Za-z][A-Za-z .'-]{1,60}?)(?:\s+reference|\s+completed|$)", clean, re.I)
        amt_m = re.search(r"\$([\d,]+\.\d{2})", clean)
        if not amt_m:
            return {"skipped": True, "reason": "sbic_no_amount"}
        ref = ref_m.group(1).upper() if ref_m else h
        recipient = re.sub(r"\s+", " ", rec_m.group(1)).strip() if rec_m else "Koushik Bhadra"
        amount = float(amt_m.group(1).replace(",", ""))
        desc = f"SBIC Bank Remittance - {recipient} (Ref {ref})"
        ext_id = f"sbic-{ref}"
        cat = "contractor" if "koushik" in recipient.lower() else classify_expense(desc)
        res = api("POST", "/api/transactions/import", {"items": [{
            "tx_date": today,
            "type": "expense",
            "category": cat,
            "description": desc,
            "amount": amount,
            "payment_source": "sbic",
            "external_source_id": ext_id,
            "notes": f"Auto-parsed from SBIC Bank Remittance confirmation ({subject})",
        }]}, dry_run=dry_run)
        return {"parsed": "sbic_remittance", "ref": ref, "recipient": recipient, "amount": amount, "category": cat, "result": res}

    # 1. Namecheap Receipt
    if "namecheap" in hdr_and_lead and ("receipt" in hdr_and_lead or "order summary" in clean_low):
        rid_m = re.search(r"receipt\s*(?:id)?\s*#?(\d+)", clean, re.I)
        amt_m = re.search(r"(?:total|charged|amount)[^$]{0,30}\$([\d,]+\.\d{2})", clean, re.I) or re.search(r"\$([\d,]+\.\d{2})", clean)
        if not amt_m:
            return {"skipped": True, "reason": "no_amount_found"}
        amt = float(amt_m.group(1).replace(",", ""))
        doms = sorted(set(re.findall(r"\b[a-z0-9-]+\.(?:com|org|net|co|io)\b", clean_low)))
        doms = [d for d in doms if d not in ("namecheap.com", "gmail.com", "bootstrapdigitalgroup.com")]
        is_billable = any(d in BILLABLE_DOMAINS for d in doms)
        rid = rid_m.group(1) if rid_m else h
        dom_str = ", ".join(doms[:3])
        desc = f"Namecheap receipt #{rid}" + (f" ({dom_str})" if dom_str else "")
        ext_id = f"namecheap-{rid}"
        res = api("POST", "/api/transactions", {
            "tx_date": today, "type": "expense", "category": classify_expense(desc + " " + clean[:400]),
            "description": desc, "amount": amt, "payment_source": "chase_visa",
            "is_billable": is_billable, "external_source_id": ext_id,
        }, dry_run=dry_run)
        return {"source": "namecheap", "description": desc, "amount": amt, "is_billable": is_billable, "result": res}

    # 2. Chase Visa Transaction / Credit Alert
    if "chase" in hdr_and_lead and any(k in clean_low for k in ("transaction", "charge", "spent", "authorized", "merchant", "credit pending", "refund")):
        amt_m = re.search(r"\$([\d,]+\.\d{2})", clean)
        if not amt_m:
            return {"skipped": True, "reason": "no_chase_amount"}
        amt = float(amt_m.group(1).replace(",", ""))
        merch_m = re.search(r"(?:with|at|merchant[:\s]+)([A-Za-z0-9 *&._/-]{2,50}?)(?:\s+on\s+|\s+for\s+|\.|,|\n|$)", clean, re.I)
        merch = merch_m.group(1).strip() if merch_m else subject[:50]
        is_credit = any(k in clean_low for k in ("credit pending", "refund", "credit of $", "credit has posted"))
        if is_credit:
            desc = f"Credit/Refund: {merch} (Chase Visa)"
            res = api("POST", "/api/transactions", {
                "tx_date": today, "type": "revenue", "category": "other",
                "description": desc, "amount": amt, "payment_source": "chase_visa",
                "is_billable": False, "external_source_id": f"chase-cr-{h}",
            }, dry_run=dry_run)
            return {"source": "chase_credit", "description": desc, "amount": amt, "result": res}
        desc = f"{merch} (Chase Visa)"
        res = api("POST", "/api/transactions", {
            "tx_date": today, "type": "expense", "category": classify_expense(desc),
            "description": desc, "amount": amt, "payment_source": "chase_visa",
            "is_billable": False, "external_source_id": f"chase-{h}",
        }, dry_run=dry_run)
        return {"source": "chase", "description": desc, "amount": amt, "result": res}

    # 2b. Square / PayPal / Zelle Lead Pack Sale Receipt ($10 / $50 / $125 / $149) -> Closed-loop Finance + CSV Fulfillment
    if any(k in hdr_and_lead for k in ("squareup.com", "square", "paypal.com", "paypal", "zelle")):
        pay_amt_m = re.search(r"\$\s*(10(?:\.00)?|50(?:\.00)?|125(?:\.00)?|149(?:\.00)?)\b", clean)
        is_incoming = any(k in clean_low for k in ("received", "you got paid", "payment of", "paid you", "sent you", "payment link", "order", "receipt"))
        if pay_amt_m and is_incoming:
            amt = float(pay_amt_m.group(1))
            found_emails = [
                e.lower() for e in re.findall(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", clean)
                if not re.search(r"(bootstrapdigitalgroup\.com|squareup\.com|paypal\.com|brevo\.com|citi\.com|citibank\.com|zellepay\.com|noreply|no-reply|donotreply|support@|service@)", e, re.I)
            ]
            if found_emails:
                pay_src = "square" if "square" in hdr_and_lead else "paypal" if "paypal" in hdr_and_lead else "zelle"
                res = api("POST", "/api/webhooks/lead-pack-sale", {
                    "buyer_email": found_emails[0],
                    "amount": amt,
                    "payment_source": pay_src,
                    "external_source_id": f"fb-{pay_src}-{h}",
                    "tx_date": today,
                }, dry_run=dry_run)
                return {"source": f"{pay_src}_lead_pack_sale", "amount": amt, "buyer_email": found_emails[0], "result": res}

    # 3. Citibank / Mercury / Relay / Zelle Deposit or Debit Alert
    if any(b in hdr_and_lead for b in ("citi", "citibank", "mercury", "relay", "zelle")):
        amt_m = re.search(r"\$([\d,]+\.\d{2})", clean)
        if not amt_m:
            return {"skipped": True, "reason": "no_bank_amount"}
        amt = float(amt_m.group(1).replace(",", ""))
        bank = "mercury" if "mercury" in hdr_and_lead else "relay" if "relay" in hdr_and_lead else "citibank"
        is_deposit = any(k in clean_low for k in ("deposit", "credit", "received", "sent you", "direct deposit", "incoming"))
        is_debit = any(k in clean_low for k in ("withdrawal", "debit", "check #", "check number", "payment sent", "you sent", "paid", "cleared"))
        if is_deposit:
            payer_m = re.search(r"(?:from|by)\s+([A-Za-z0-9 &.,_-]{2,50}?)(?:\s+on\s+|\s+for\s+|\.|,|\n|$)", clean, re.I)
            payer = payer_m.group(1).strip() if payer_m else subject[:60]
            res = api("POST", "/api/webhooks/payment", {
                "amount": amt, "payer": payer, "tx_date": today,
                "payment_source": bank, "external_source_id": f"{bank}-dep-{h}",
            }, dry_run=dry_run)
            return {"source": f"{bank}_deposit", "amount": amt, "payer": payer, "result": res}
        if is_debit:
            desc = f"{subject[:60]} ({bank})"
            res = api("POST", "/api/transactions", {
                "tx_date": today, "type": "expense", "category": classify_expense(desc + " " + clean[:200]),
                "description": desc, "amount": amt, "payment_source": bank,
                "is_billable": False, "external_source_id": f"{bank}-deb-{h}",
            }, dry_run=dry_run)
            return {"source": f"{bank}_debit", "amount": amt, "description": desc, "result": res}

    return {"skipped": True, "reason": "unrecognized_email_type"}


def ensure_monthly_home_internet(dry_run=False):
    today = datetime.date.today()
    tomorrow = today + datetime.timedelta(days=1)
    if tomorrow.month != today.month:
        ym = today.strftime("%Y-%m")
        return api("POST", "/api/transactions", {
            "tx_date": today.isoformat(), "type": "expense", "category": "home_office",
            "description": "Internet - Home tax deduction (25%)", "amount": 27.25,
            "payment_source": "home_deduction", "is_billable": False,
            "external_source_id": f"home-internet-{ym}",
        }, dry_run=dry_run)
    return {"checked": True, "not_month_end": True}


def backup_ledger_csv():
    year = str(datetime.date.today().year)
    txs = api("GET", f"/api/transactions?year={year}").get("transactions", [])
    out = "/home/chris/bdg-bridge/ledger_backup.csv"
    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["tx_date", "type", "category", "description", "amount", "payment_source", "is_billable", "external_source_id"])
        for t in txs:
            w.writerow([t.get("tx_date"), t.get("type"), t.get("category"), t.get("description"), t.get("amount"), t.get("payment_source"), t.get("is_billable"), t.get("external_source_id")])
    return {"backed_up_rows": len(txs), "path": out}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--email-json", help="JSON string with {from, subject, body, date}")
    p.add_argument("--email-b64", help="Base64-encoded UTF-8 JSON with {from, subject, body, date}")
    p.add_argument("--dry-run", action="store_true", help="Parse only without posting to BDG Hub")
    args = p.parse_args()
    out = {}
    em = None
    if args.email_b64:
        em = json.loads(base64.b64decode(args.email_b64).decode("utf-8"))
    elif args.email_json:
        em = json.loads(args.email_json)
    if em is not None:
        out["ingest"] = parse_and_ingest_email(
            em.get("from", ""), em.get("subject", ""), em.get("body", ""), em.get("date"), dry_run=args.dry_run
        )
    if not args.dry_run:
        out["monthly_deduction"] = ensure_monthly_home_internet()
        out["backup"] = backup_ledger_csv()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
