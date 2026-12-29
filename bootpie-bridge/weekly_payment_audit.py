#!/usr/bin/env python3
"""
BDG Weekly Registrar & Hosting Payment Availability Audit (runs on bootpie via n8n Mondays at 6:15 AM PST):
  - Polls Cakeboot v2 Secret Vault (/api/vault/payment-health?warn_days=62) for all monitored GoDaddy,
    Namecheap, and DreamHost accounts.
  - Verifies every monitored account has at least one valid, non-expired form of payment on file.
  - Alerts Slack (#general) whenever:
      1) Any monitored account has NO valid non-expired payment method (expired or unverified), OR
      2) 2 months (<= 62 days) or less remain before ALL valid forms of payment on an account expire.
  - Quiet on Slack when all monitored accounts have at least one valid payment method > 62 days out.
"""
import argparse
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HUB_ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
SLACK_ENV_PATH = "/home/chris/.config/bootstrap/slack.env"
DEFAULT_WARN_DAYS = 62


def load_kv_file(path):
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


def fetch_json_with_retry(url, token, retries=3, delay_sec=4):
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "User-Agent": "BDG-Bridge/2.0",
                    "Accept": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(delay_sec)
    raise RuntimeError(f"Failed fetching {url} after {retries} attempts: {last_err}")


def post_slack(webhook_url, text, retries=3):
    if not webhook_url or "REDACTED" in webhook_url:
        raise RuntimeError("SLACK_WEBHOOK is not configured in environment or slack.env")
    payload = json.dumps({"text": text}).encode("utf-8")
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                webhook_url,
                data=payload,
                method="POST",
                headers={"Content-Type": "application/json", "User-Agent": "BDG-Bridge/2.0"},
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.status
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(3)
    raise RuntimeError(f"Slack webhook post failed after {retries} attempts: {last_err}")


def summarize_cards(cards):
    if not cards:
        return "no card recorded in Vault yet"
    parts = []
    for c in cards:
        brand = c.get("brand") or "Card"
        last4 = f" ••{c['last4']}" if c.get("last4") else ""
        exp = f" ({c['expires_on']})" if c.get("expires_on") else " (no expiry)"
        st = c.get("status") or ""
        tag = " [DEFAULT]" if c.get("is_primary") else ""
        if st == "expired":
            parts.append(f"{brand}{last4}{exp} EXPIRED{tag}")
        else:
            days = c.get("days_remaining")
            d_txt = f", {days}d left" if isinstance(days, int) else ""
            parts.append(f"{brand}{last4}{exp}{d_txt}{tag}")
    return "; ".join(parts)


def evaluate_report(data, hub_url):
    warn_days = data.get("warn_days_threshold", DEFAULT_WARN_DAYS)
    accounts = data.get("accounts") or []
    expired_accts = [a for a in accounts if a.get("status") == "expired"]
    unverified_accts = [a for a in accounts if a.get("status") == "unverified"]
    expiring_accts = [a for a in accounts if a.get("status") == "expiring_soon"]
    healthy_accts = [a for a in accounts if a.get("status") == "ok"]

    needs_alert = bool(expired_accts or unverified_accts or expiring_accts)
    if not needs_alert:
        return False, (
            f"OK: {len(healthy_accts)}/{len(accounts)} monitored registrar/hosting accounts "
            f"have valid payment methods > {warn_days} days out."
        )

    lines = [
        f":credit_card: *BDG Weekly Registrar & Hosting Payment Alert* "
        f"(`{len(healthy_accts)}/{len(accounts)}` healthy, threshold `<={warn_days}d` / ~2 months)"
    ]
    if expired_accts:
        lines.append("\n:rotating_light: *NO VALID CARD — ALL SAVED CARDS EXPIRED:*")
        for a in expired_accts:
            lines.append(
                f"• *{a.get('client_name')}* — `{a.get('account_label')}` (`{a.get('username')}`): "
                f"{summarize_cards(a.get('cards'))}"
            )
    if expiring_accts:
        lines.append(f"\n:warning: *ALL VALID PAYMENT METHODS EXPIRE WITHIN <= 2 MONTHS ({warn_days} DAYS):*")
        for a in expiring_accts:
            lines.append(
                f"• *{a.get('client_name')}* — `{a.get('account_label')}` (`{a.get('username')}`) — "
                f"furthest valid expiry `{a.get('furthest_expiry')}` (`{a.get('max_days_remaining')}d` left): "
                f"{summarize_cards(a.get('cards'))}"
            )
    if unverified_accts:
        lines.append("\n:mag: *CARD VERIFICATION NEEDED IN CAKEBOOT VAULT:*")
        for a in unverified_accts:
            lines.append(
                f"• *{a.get('client_name')}* — `{a.get('account_label')}` (`{a.get('username')}`): "
                f"monitored account has no verified payment card recorded yet"
            )

    lines.append(f"\nReview & update cards in Cakeboot v2 Secret Vault: {hub_url.rstrip('/')}/vault")
    return True, "\n".join(lines)


def run_self_test():
    hub = "https://cakeboot.bootstrapdigitalgroup.com"
    # Case 1: Healthy (>62d) including an old expired backup card -> must NOT alert
    ok_flag, msg = evaluate_report(
        {
            "warn_days_threshold": 62,
            "accounts": [
                {
                    "client_name": "BDG",
                    "account_label": "Namecheap",
                    "username": "bigstud4ubaby",
                    "status": "ok",
                    "max_days_remaining": 570,
                    "furthest_expiry": "06/2028",
                    "cards": [
                        {"brand": "Visa", "last4": "1603", "expires_on": "06/2028", "days_remaining": 570, "status": "valid", "is_primary": True},
                        {"brand": "MasterCard", "last4": "1140", "expires_on": "12/2025", "days_remaining": -342, "status": "expired", "is_primary": False},
                    ],
                }
            ],
        },
        hub,
    )
    assert ok_flag is False, f"Expected no alert when backup expired & primary valid >62d, got: {msg}"

    # Case 2: All valid cards expire within <= 62 days -> MUST alert
    alert_flag, msg2 = evaluate_report(
        {
            "warn_days_threshold": 62,
            "accounts": [
                {
                    "client_name": "Client A",
                    "account_label": "GoDaddy",
                    "username": "userA",
                    "status": "expiring_soon",
                    "max_days_remaining": 45,
                    "furthest_expiry": "01/2027",
                    "cards": [
                        {"brand": "Visa", "last4": "1234", "expires_on": "01/2027", "days_remaining": 45, "status": "expiring_soon", "is_primary": True}
                    ],
                }
            ],
        },
        hub,
    )
    assert alert_flag is True and "EXPIRE WITHIN <= 2 MONTHS" in msg2

    # Case 3: All cards expired -> MUST alert critical
    crit_flag, msg3 = evaluate_report(
        {
            "warn_days_threshold": 62,
            "accounts": [
                {
                    "client_name": "Client B",
                    "account_label": "DreamHost",
                    "username": "userB",
                    "status": "expired",
                    "max_days_remaining": None,
                    "furthest_expiry": None,
                    "cards": [
                        {"brand": "MasterCard", "last4": "1140", "expires_on": "12/2025", "days_remaining": -342, "status": "expired", "is_primary": True}
                    ],
                }
            ],
        },
        hub,
    )
    assert crit_flag is True and "ALL SAVED CARDS EXPIRED" in msg3
    print("SELF-TEST PASSED (3/3 scenarios verified).")


def main():
    parser = argparse.ArgumentParser(description="Weekly registrar & hosting payment card expiry monitor")
    parser.add_argument("--warn-days", type=int, default=DEFAULT_WARN_DAYS, help="Alert threshold in days (default: 62)")
    parser.add_argument("--as-of", type=str, default="", help="Optional YYYY-MM-DD simulation date")
    parser.add_argument("--dry-run", action="store_true", help="Evaluate live API without posting to Slack")
    parser.add_argument("--skip-unverified", action="store_true", help="Exclude unverified accounts from Slack alert")
    parser.add_argument("--self-test", action="store_true", help="Run unit tests and exit")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return 0

    hub_env = load_kv_file(HUB_ENV_PATH)
    slack_env = load_kv_file(SLACK_ENV_PATH)
    hub_url = (os.environ.get("BDG_HUB_URL") or hub_env.get("BDG_HUB_URL") or "https://cakeboot.bootstrapdigitalgroup.com").rstrip("/")
    token = os.environ.get("BDG_HUB_API_TOKEN") or hub_env.get("BDG_HUB_API_TOKEN") or ""
    slack_webhook = os.environ.get("SLACK_WEBHOOK") or slack_env.get("SLACK_WEBHOOK") or hub_env.get("SLACK_WEBHOOK") or ""

    if not token:
        print("ERROR: BDG_HUB_API_TOKEN missing", file=sys.stderr)
        return 1

    qs = {"warn_days": str(args.warn_days)}
    if args.as_of:
        qs["as_of"] = args.as_of
    api_url = f"{hub_url}/api/vault/payment-health?{urllib.parse.urlencode(qs)}"
    data = fetch_json_with_retry(api_url, token)

    if args.skip_unverified:
        data["accounts"] = [a for a in (data.get("accounts") or []) if a.get("status") != "unverified"]

    ts = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    should_alert, message = evaluate_report(data, hub_url)
    print(f"[{ts}] {message}")

    if should_alert and not args.dry_run:
        status_code = post_slack(slack_webhook, message)
        print(f"[{ts}] Slack alert posted (HTTP {status_code}).")
    elif should_alert and args.dry_run:
        print(f"[{ts}] DRY-RUN: Slack alert suppressed.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
