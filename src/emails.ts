export function escEmail(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const BDG_MAILING_ADDRESS = '6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120';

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
 * Translates any raw Python/TLS SSL exception strings into plain, human-friendly English
 * so cold outreach never leaks technical stack/exception fragments to prospects.
 */
export function sanitizeOutreachPlainBody(plainBody: string): string {
  return plainBody
    .replace(
      /Invalid SSL certificate \(\[SSL:[^\n)]*Hostname mismatch[^\n)]*\)(\s*\(site only works over insecure HTTP\))?/gi,
      'SSL certificate mismatch — browsers show a security warning when visitors load the site'
    )
    .replace(
      /Invalid SSL certificate \(\[SSL:[^\n)]*self[- ]signed[^\n)]*\)(\s*\(site only works over insecure HTTP\))?/gi,
      'Self-signed SSL certificate — browsers show an untrusted security warning to visitors'
    )
    .replace(
      /Invalid SSL certificate \(\[SSL:[^\n)]*expired[^\n)]*\)(\s*\(site only works over insecure HTTP\))?/gi,
      'Expired SSL certificate — browsers block or warn visitors before loading the site'
    )
    .replace(
      /Invalid SSL certificate \(\[SSL:[^\n)]*\)(\s*\(site only works over insecure HTTP\))?/gi,
      'Invalid SSL certificate — browsers show a security warning when visitors load the site'
    );
}

/**
 * Modern Cakeboot v2.0 transactional email shell.
 * Outlook Desktop (MSO Word engine), Gmail, Apple Mail, and Dark Mode safe.
 */
export function renderCakebootTransactionalEmail(opts: {
  companyName: string;
  categoryBadge: string;
  headline: string;
  subheadline?: string;
  preheader?: string;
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
  const preheaderText = escEmail(opts.preheader || opts.subheadline || opts.headline);
  const envBadge = opts.isStaging
    ? `<span style="display:inline-block;margin-left:8px;padding:3px 8px;border-radius:999px;background-color:#78350f;border:1px solid #f59e0b;color:#fde68a;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;">Staging</span>`
    : '';

  const kvTableHtml =
    opts.kvRows && opts.kvRows.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="cb-surface" style="width:100%;border-collapse:collapse;margin:16px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
          ${opts.kvRows
            .map(
              (r, idx) => `<tr>
              <td width="34%" class="cb-muted cb-border" style="padding:10px 14px;width:34%;min-width:110px;vertical-align:top;font-size:12.5px;font-weight:600;color:#64748b;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${escEmail(r.label)}</td>
              <td class="cb-text cb-border" style="padding:10px 14px;vertical-align:top;font-size:13.5px;color:#0f172a;word-break:break-word;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${r.valueHtml}</td>
            </tr>`
            )
            .join('')}
        </table>`
      : '';

  const calloutBlock = opts.calloutHtml
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="cb-surface" style="width:100%;border-collapse:collapse;margin:16px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #2563eb;border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;">
            ${opts.calloutTitle ? `<div class="cb-muted" style="font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#475569;margin-bottom:6px;">${escEmail(opts.calloutTitle)}</div>` : ''}
            <div class="cb-text" style="font-size:14px;line-height:1.62;color:#1e293b;">${opts.calloutHtml}</div>
          </td>
        </tr>
      </table>`
    : '';

  // Bulletproof table-cell buttons so Classic Outlook Desktop preserves padding & background color
  const actionsBlock =
    opts.actions && opts.actions.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 10px;">
          <tr>
            ${opts.actions
              .map((a, idx) => {
                const isSecondary = a.variant === 'secondary';
                const bg = isSecondary ? '#ffffff' : '#2563eb';
                const fg = isSecondary ? '#0f172a' : '#ffffff';
                const border = isSecondary ? '1px solid #cbd5e1' : '1px solid #2563eb';
                const cls = isSecondary ? 'cb-btn-secondary' : 'cb-btn-primary';
                return `<td style="${idx > 0 ? 'padding-left:10px;' : ''}padding-top:4px;padding-bottom:4px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center" bgcolor="${bg}" class="${cls}" style="background-color:${bg};border:${border};border-radius:8px;mso-padding-alt:11px 20px;">
                        <a href="${escEmail(a.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13.5px;font-weight:700;color:${fg};text-decoration:none;border-radius:8px;">${escEmail(a.label)}</a>
                      </td>
                    </tr>
                  </table>
                </td>`;
              })
              .join('')}
          </tr>
        </table>`
      : '';

  const directLinkBlock = opts.directLinkUrl
    ? `<p class="cb-muted" style="margin:10px 0 0;font-size:11.5px;color:#64748b;word-break:break-all;line-height:1.45;">Direct link: <a href="${escEmail(opts.directLinkUrl)}" style="color:#2563eb;text-decoration:none;">${escEmail(opts.directLinkUrl)}</a></p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<title>${escEmail(opts.headline)}</title>
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: dark) {
    body, .cb-outer { background-color: #0b1120 !important; color: #e2e8f0 !important; }
    .cb-card { background-color: #111827 !important; border-color: #263348 !important; }
    .cb-surface { background-color: #1e293b !important; border-color: #334155 !important; }
    .cb-footer { background-color: #0f172a !important; border-top-color: #263348 !important; }
    .cb-text, h1 { color: #f1f5f9 !important; }
    .cb-muted { color: #94a3b8 !important; }
    .cb-border { border-top-color: #334155 !important; }
    .cb-btn-secondary { background-color: #1e293b !important; border-color: #475569 !important; }
    .cb-btn-secondary a { color: #f1f5f9 !important; }
  }
</style>
</head>
<body class="cb-outer" style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <!-- Inbox Preheader (hidden in body, shown in Gmail/Apple Mail preview) -->
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    ${preheaderText}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="cb-outer" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" align="center"><tr><td><![endif]-->
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="cb-card" style="max-width:600px;background-color:#ffffff;border:1px solid #dbe3ef;border-radius:14px;overflow:hidden;">
          <!-- Cakeboot v2.0 Brand Header (Outlook table-safe) -->
          <tr>
            <td bgcolor="#0f172a" style="background-color:#0f172a;background-image:linear-gradient(135deg,#0b1120 0%,#172554 60%,#1e3a8a 100%);padding:20px 24px;border-bottom:2px solid #3b82f6;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="36" height="30" align="center" valign="middle" style="width:36px;height:30px;"><img src="https://bootstrapdigitalgroup.com/wp-content/uploads/2021/04/f-logo-1-150x100.png" alt="BDG" width="36" height="24" style="display:block;border:0;outline:none;text-decoration:none;border-radius:4px;" /></td>
                        <td style="padding-left:10px;color:#f8fafc;font-size:15.5px;font-weight:700;letter-spacing:-0.01em;">${company}${envBadge}</td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#1e3a8a;border:1px solid #3b82f6;color:#bfdbfe;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">${badge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:26px 24px 22px;">
              ${opts.stagingBannerHtml || ''}
              <h1 style="margin:0 0 6px;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;letter-spacing:-0.01em;">${escEmail(opts.headline)}</h1>
              ${opts.subheadline ? `<p class="cb-muted" style="margin:0 0 16px;font-size:13.5px;color:#64748b;line-height:1.5;">${escEmail(opts.subheadline)}</p>` : ''}
              ${opts.introHtml ? `<div class="cb-text" style="font-size:14.5px;line-height:1.65;color:#1e293b;margin-top:10px;">${opts.introHtml}</div>` : ''}
              ${kvTableHtml}
              ${calloutBlock}
              ${actionsBlock}
              ${directLinkBlock}
              ${opts.footerNoteHtml ? `<div class="cb-muted cb-border" style="margin-top:18px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:13px;line-height:1.55;color:#475569;">${opts.footerNoteHtml}</div>` : ''}
            </td>
          </tr>

          <!-- Cakeboot v2.0 Footer -->
          <tr>
            <td bgcolor="#f8fafc" class="cb-footer" style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td class="cb-muted" style="font-size:12px;color:#64748b;line-height:1.5;">
                    <strong class="cb-text" style="color:#334155;">${company}</strong> &middot; Web, Cloud, Security &amp; AI Automation<br />
                    ${BDG_MAILING_ADDRESS} &middot; <a href="https://bootstrapdigitalgroup.com/" style="color:#2563eb;text-decoration:none;">bootstrapdigitalgroup.com</a>
                  </td>
                  <td align="right" valign="top" style="font-size:11px;color:#94a3b8;white-space:nowrap;">
                    Cakeboot v2.0
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Clean, high-deliverability Cakeboot v2.0 1-to-1 outreach email formatter.
 * Transparent background + color-scheme support so it blends natively into Gmail/Apple Mail/Outlook
 * Light & Dark modes like a real human-typed email, with CAN-SPAM mailing address & 1-click opt-out.
 */
export function formatOutreachEmailWithUnsubscribe(opts: {
  plainBody: string;
  unsubscribeUrl: string;
  companyName: string;
  isTestMode: boolean;
  intendedEmail?: string;
  rootDomain?: string;
}): { htmlContent: string; textContent: string } {
  const cleanBody = sanitizeOutreachPlainBody(opts.plainBody.trim());
  const alreadyHasUnsub = /click here to unsubscribe|\/unsubscribe\//i.test(cleanBody);
  const company = opts.companyName || 'Bootstrap Digital Group';

  const textOptOut = [
    `${company} · ${BDG_MAILING_ADDRESS}`,
    `If you don't want to hear from us again on this, click here to unsubscribe (${opts.unsubscribeUrl}) or reply and just let us know.`,
    `Getting too many of these kinds of messages? We can also help cut down your spam and tighten up your website forms — just reply if you'd like a hand.`,
  ].join('\n');
  const textContent = alreadyHasUnsub ? cleanBody : `${cleanBody}\n\n---\n${textOptOut}`;

  const testBanner = opts.isTestMode
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;padding:10px 14px;border-radius:9px;color:#92400e;font-size:12.5px;margin-bottom:16px;line-height:1.45;"><strong>OUTREACH TEST MODE</strong> &mdash; Intended To: <code>${escEmail(opts.intendedEmail || '(none)')}</code> (${escEmail(opts.rootDomain || '')})</div>`
    : '';

  // Render paragraphs with clean <p> margins and linkify bare https:// URLs cleanly
  const paragraphs = cleanBody.split(/\n{2,}/).map((para) => {
    const escaped = escEmail(para)
      .replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline;">$1</a>'
      )
      .replace(/\n/g, '<br />');
    return `<p style="margin:0 0 14px 0;">${escaped}</p>`;
  });
  const bodyHtml = paragraphs.join('');

  const htmlOptOut = alreadyHasUnsub
    ? ''
    : `<div class="bdg-outreach-footer" style="margin-top:22px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.55;color:#64748b;">
        <div style="margin-bottom:4px;">${escEmail(company)} &middot; ${BDG_MAILING_ADDRESS}</div>
        <div>If you don&rsquo;t want to hear from us again on this, <a href="${escEmail(opts.unsubscribeUrl)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline;">click here to unsubscribe</a> or reply and just let us know.</div>
        <div style="margin-top:4px;">Getting too many of these kinds of messages? We can also help cut down your spam and tighten up your website forms &mdash; just reply if you&rsquo;d like a hand.</div>
      </div>`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: dark) {
    .bdg-outreach-wrap { color: #e2e8f0 !important; }
    .bdg-outreach-footer { color: #94a3b8 !important; border-top-color: #334155 !important; }
    a { color: #60a5fa !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600"><tr><td><![endif]-->
  <div class="bdg-outreach-wrap" style="max-width:600px;padding:12px 16px;font-size:14.5px;line-height:1.65;color:#0f172a;">
    ${testBanner}
    ${bodyHtml}
    ${htmlOptOut}
  </div>
  <!--[if mso]></td></tr></table><![endif]-->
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
