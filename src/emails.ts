export function escEmail(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailAction {
  label: string;
  url: string;
  variant?: 'primary' | 'secondary';
}

export interface BrandedEmailKvRow {
  label: string;
  valueHtml: string;
}

/**
 * Modern Cakeboot v2.0 transactional email shell.
 * Table-safe for Outlook/Gmail/Apple Mail while directly matching Cakeboot v2.0's
 * slate-navy (#0f172a), royal blue (#2563eb / #3b82f6), and clean card surface aesthetic.
 */
export function renderCakebootTransactionalEmail(opts: {
  companyName: string;
  categoryBadge: string;
  headline: string;
  subheadline?: string;
  stagingBannerHtml?: string;
  introHtml?: string;
  kvRows?: BrandedEmailKvRow[];
  calloutTitle?: string;
  calloutHtml?: string;
  actions?: BrandedEmailAction[];
  directLinkUrl?: string;
  footerNoteHtml?: string;
  isStaging?: boolean;
}): string {
  const company = escEmail(opts.companyName || 'Bootstrap Digital Group');
  const badge = escEmail(opts.categoryBadge || 'NOTIFICATION');
  const envBadge = opts.isStaging
    ? `<span style="display:inline-block;margin-left:8px;padding:3px 8px;border-radius:999px;background:rgba(245,158,11,0.22);border:1px solid rgba(245,158,11,0.55);color:#fde68a;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;">Staging</span>`
    : '';

  const kvTableHtml =
    opts.kvRows && opts.kvRows.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:16px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
          ${opts.kvRows
            .map(
              (r, idx) => `<tr>
              <td style="padding:10px 14px;width:148px;vertical-align:top;font-size:12.5px;font-weight:600;color:#64748b;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${escEmail(r.label)}</td>
              <td style="padding:10px 14px;vertical-align:top;font-size:13.5px;color:#0f172a;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${r.valueHtml}</td>
            </tr>`
            )
            .join('')}
        </table>`
      : '';

  const calloutBlock = opts.calloutHtml
    ? `<div style="margin:16px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #2563eb;border-radius:10px;">
        ${opts.calloutTitle ? `<div style="font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#475569;margin-bottom:6px;">${escEmail(opts.calloutTitle)}</div>` : ''}
        <div style="font-size:14px;line-height:1.62;color:#1e293b;">${opts.calloutHtml}</div>
      </div>`
    : '';

  const actionsBlock =
    opts.actions && opts.actions.length > 0
      ? `<div style="margin:22px 0 10px;">
          ${opts.actions
            .map((a) => {
              const isSecondary = a.variant === 'secondary';
              const style = isSecondary
                ? 'display:inline-block;background:#ffffff;color:#0f172a;text-decoration:none;font-weight:600;font-size:13.5px;padding:11px 18px;border-radius:9px;border:1px solid #cbd5e1;margin:4px 8px 4px 0;'
                : 'display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13.5px;padding:12px 22px;border-radius:9px;margin:4px 8px 4px 0;box-shadow:0 2px 6px rgba(37,99,235,0.22);';
              return `<a href="${escEmail(a.url)}" target="_blank" rel="noopener noreferrer" style="${style}">${escEmail(a.label)}</a>`;
            })
            .join('')}
        </div>`
      : '';

  const directLinkBlock = opts.directLinkUrl
    ? `<p style="margin:10px 0 0;font-size:11.5px;color:#64748b;word-break:break-all;line-height:1.45;">Direct link: <a href="${escEmail(opts.directLinkUrl)}" style="color:#2563eb;text-decoration:none;">${escEmail(opts.directLinkUrl)}</a></p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escEmail(opts.headline)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #dbe3ef;border-radius:14px;overflow:hidden;box-shadow:0 6px 20px rgba(15,23,42,0.06);">
          <!-- Cakeboot v2.0 Brand Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#0b1120 0%,#172554 60%,#1e3a8a 100%);background-color:#0f172a;padding:20px 26px;border-bottom:2px solid #3b82f6;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td valign="middle">
                    <div style="display:inline-block;vertical-align:middle;width:30px;height:30px;line-height:30px;text-align:center;border-radius:8px;background:linear-gradient(135deg,#2563eb,#3b82f6);color:#fde047;font-weight:800;font-size:15px;margin-right:10px;border:1px solid rgba(147,197,253,0.45);">&#9889;</div>
                    <span style="vertical-align:middle;color:#f8fafc;font-size:15.5px;font-weight:700;letter-spacing:-0.01em;">${company}</span>
                    ${envBadge}
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(59,130,246,0.2);border:1px solid rgba(147,197,253,0.38);color:#bfdbfe;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">${badge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:26px 26px 22px;">
              ${opts.stagingBannerHtml || ''}
              <h1 style="margin:0 0 6px;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;letter-spacing:-0.01em;">${escEmail(opts.headline)}</h1>
              ${opts.subheadline ? `<p style="margin:0 0 16px;font-size:13.5px;color:#64748b;line-height:1.5;">${escEmail(opts.subheadline)}</p>` : ''}
              ${opts.introHtml ? `<div style="font-size:14.5px;line-height:1.65;color:#1e293b;margin-top:10px;">${opts.introHtml}</div>` : ''}
              ${kvTableHtml}
              ${calloutBlock}
              ${actionsBlock}
              ${directLinkBlock}
              ${opts.footerNoteHtml ? `<div style="margin-top:18px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:13px;line-height:1.55;color:#475569;">${opts.footerNoteHtml}</div>` : ''}
            </td>
          </tr>

          <!-- Cakeboot v2.0 Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 26px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td style="font-size:12px;color:#64748b;line-height:1.5;">
                    <strong style="color:#334155;">${company}</strong> &middot; Web, Cloud, Security &amp; AI Automation<br />
                    Santa Clara, CA &middot; <a href="https://bootstrapdigitalgroup.com/" style="color:#2563eb;text-decoration:none;">bootstrapdigitalgroup.com</a>
                  </td>
                  <td align="right" valign="top" style="font-size:11px;color:#94a3b8;white-space:nowrap;">
                    Cakeboot v2.0
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Clean, high-deliverability Cakeboot v2.0 1-to-1 outreach email formatter.
 * Preserves natural personal readability for Gmail Primary / Outlook Focused Inbox
 * while styling typography, subtle brand footer, and mandatory 1-click + reply opt-out line.
 */
export function formatOutreachEmailWithUnsubscribe(opts: {
  plainBody: string;
  unsubscribeUrl: string;
  companyName: string;
  isTestMode: boolean;
  intendedEmail?: string;
  rootDomain?: string;
}): { htmlContent: string; textContent: string } {
  const cleanBody = opts.plainBody.trim();
  const alreadyHasUnsub = /click here to unsubscribe|\/unsubscribe\//i.test(cleanBody);

  const textOptOut = `If you don't want to hear from us again on this, click here to unsubscribe (${opts.unsubscribeUrl}) or reply and just let us know.\nGetting too many of these kinds of messages? We can also help cut down your spam and tighten up your website forms — just reply if you'd like a hand.`;
  const textContent = alreadyHasUnsub ? cleanBody : `${cleanBody}\n\n---\n${textOptOut}`;

  const testBanner = opts.isTestMode
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;padding:10px 14px;border-radius:9px;color:#92400e;font-size:12.5px;margin-bottom:16px;line-height:1.45;"><strong>OUTREACH TEST MODE</strong> &mdash; Intended To: <code>${escEmail(opts.intendedEmail || '(none)')}</code> (${escEmail(opts.rootDomain || '')})</div>`
    : '';

  const bodyHtml = escEmail(cleanBody).replace(/\n/g, '<br />');
  const htmlOptOut = alreadyHasUnsub
    ? ''
    : `<div style="margin-top:24px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.55;color:#64748b;">
        <div style="margin-bottom:4px;color:#475569;"><strong>${escEmail(opts.companyName || 'Bootstrap Digital Group')}</strong> &middot; Santa Clara, CA &middot; <a href="https://bootstrapdigitalgroup.com/" style="color:#2563eb;text-decoration:none;">bootstrapdigitalgroup.com</a></div>
        <div>If you don&rsquo;t want to hear from us again on this, <a href="${escEmail(opts.unsubscribeUrl)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline;">click here to unsubscribe</a> or reply and just let us know.</div>
        <div style="margin-top:4px;">Getting too many of these kinds of messages? We can also help cut down your spam and tighten up your website forms &mdash; just reply if you&rsquo;d like a hand.</div>
      </div>`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="max-width:600px;padding:16px 18px;font-size:14.5px;line-height:1.65;color:#0f172a;">
    ${testBanner}
    <div>${bodyHtml}</div>
    ${htmlOptOut}
  </div>
</body>
</html>`;

  return { htmlContent, textContent };
}

export function renderUnsubscribePageHtml(opts: {
  companyName: string;
  token: string;
  email: string;
  rootDomain: string;
  alreadyUnsubscribed: boolean;
  justConfirmed: boolean;
  isStaging: boolean;
  actionPath?: string;
}): string {
  const company = escEmail(opts.companyName || 'Bootstrap Digital Group');
  const formAction = opts.actionPath || `/unsubscribe/${opts.token}`;
  const stagingNote = opts.isStaging
    ? `<div style="background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.45);color:#fbbf24;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:14px;">Staging Cakeboot v2.0 Unsubscribe Endpoint</div>`
    : '';

  let innerHtml = '';
  if (opts.justConfirmed || opts.alreadyUnsubscribed) {
    innerHtml = `<div style="background:rgba(16,185,129,.14);border:1px solid rgba(16,185,129,.4);color:#34d399;padding:14px 16px;border-radius:10px;font-size:14px;line-height:1.55;margin-bottom:14px;">
      <strong>You&rsquo;re unsubscribed.</strong><br />
      We&rsquo;ve added <strong>${escEmail(opts.email || opts.rootDomain)}</strong>${opts.rootDomain && opts.email ? ` (<code>${escEmail(opts.rootDomain)}</code>)` : ''} to our permanent Do-Not-Contact guardrail list. You won&rsquo;t receive any further outreach emails from us.
    </div>
    <p style="font-size:12.5px;color:var(--muted);line-height:1.5;">Thank you for letting us know. If you ever need web, hosting, SSL, or security help down the road, you can always reach us at <a href="https://bootstrapdigitalgroup.com/" style="color:var(--accent);">bootstrapdigitalgroup.com</a>.</p>`;
  } else {
    innerHtml = `<p style="font-size:14px;color:var(--text);line-height:1.55;margin-bottom:14px;">
      Click below to unsubscribe <strong>${escEmail(opts.email || opts.rootDomain)}</strong> from future outreach messages from ${company}.
    </p>
    <form method="POST" action="${escEmail(formAction)}">
      <label for="reason" style="display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:6px;">Optional feedback (helps us improve)</label>
      <input id="reason" name="reason" type="text" maxlength="240" placeholder="Optional note..." style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:14px;margin-bottom:14px;" />
      <button type="submit" style="width:100%;padding:11px 16px;border:none;border-radius:9px;background:#ef4444;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;">Confirm Unsubscribe &amp; Do Not Contact</button>
    </form>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Email Preferences — ${company}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root{--bg:#0b1120;--card:#111827;--border:#263348;--text:#f1f5f9;--muted:#94a3b8;--accent:#3b82f6}
  @media(prefers-color-scheme:light){:root{--bg:#f1f5f9;--card:#ffffff;--border:#cbd5e1;--text:#0f172a;--muted:#475569;--accent:#2563eb}}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:var(--bg);color:var(--text);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
  .box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:28px;width:100%;max-width:460px;box-shadow:0 10px 28px rgba(0,0,0,.18)}
  .eyebrow{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);margin-bottom:6px}
  h1{font-size:20px;margin-bottom:14px}
  code{font-size:12.5px}
</style>
</head>
<body>
  <div class="box">
    ${stagingNote}
    <div class="eyebrow">${company} &middot; Email Preferences</div>
    <h1>Unsubscribe / Do Not Contact</h1>
    ${innerHtml}
  </div>
</body>
</html>`;
}
