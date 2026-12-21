import { renderCakebootTransactionalEmail, type BrandedEmailKvRow } from './emails';

export interface PublicServiceItem {
  id: number;
  category_name: string;
  name: string;
}

export interface FormEmailEnv {
  DB: D1Database;
  BREVO_API_KEY?: string;
  SENDER_EMAIL?: string;
  SENDER_NAME?: string;
  STAGING_MODE?: string;
  STAGING_TEST_EMAIL?: string;
  APP_BASE_URL?: string;
}

function esc(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getAppBaseUrl(env: { APP_BASE_URL?: string; STAGING_MODE?: string }, reqUrl?: string): string {
  if (reqUrl) {
    try {
      const origin = new URL(reqUrl).origin;
      if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
        return origin.replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid URL
    }
  }
  const configured = String(env.APP_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return env.STAGING_MODE === 'true'
    ? 'https://cakeboot-staging.bootstrapdigitalgroup.com'
    : 'https://cakeboot.bootstrapdigitalgroup.com';
}

async function hmacSign(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${payload}.${hex}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createFormChallenge(secret: string): Promise<{ question: string; token: string }> {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const a = 2 + (bytes[0] % 9);
  const b = 1 + (bytes[1] % 9);
  const ts = Math.floor(Date.now() / 1000);
  const token = await hmacSign(secret || 'bdg-form-challenge', `fch:${a}:${b}:${ts}`);
  return { question: `What is ${a} + ${b}?`, token };
}

export async function verifyFormChallenge(
  secret: string,
  token: string,
  answer: string
): Promise<{ ok: boolean; reason?: string }> {
  if (!token || !answer) return { ok: false, reason: 'Please complete the security math check.' };
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return { ok: false, reason: 'Invalid security token. Please refresh the form and try again.' };
  const payload = token.slice(0, dot);
  const expected = await hmacSign(secret || 'bdg-form-challenge', payload);
  if (!constantTimeEqual(token, expected)) {
    return { ok: false, reason: 'Expired or invalid security check. Please refresh and try again.' };
  }
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'fch') {
    return { ok: false, reason: 'Invalid security check format.' };
  }
  const a = Number(parts[1]);
  const b = Number(parts[2]);
  const ts = Number(parts[3]);
  const now = Math.floor(Date.now() / 1000);
  if (!ts || now - ts > 3600 || now - ts < -30) {
    return { ok: false, reason: 'This form session expired. Please refresh the page and submit again.' };
  }
  if (now - ts < 1) {
    return { ok: false, reason: 'Please wait a moment before submitting.' };
  }
  if (Number(String(answer).trim()) !== a + b) {
    return { ok: false, reason: 'Incorrect answer for the security math check. Please try again.' };
  }
  return { ok: true };
}

export function isLikelyFormSpam(fields: { name?: string; email?: string; message?: string; extra?: string }): boolean {
  const combined = `${fields.name || ''} ${fields.email || ''} ${fields.message || ''} ${fields.extra || ''}`.toLowerCase();
  const urlMatches = combined.match(/https?:\/\/|www\./g) || [];
  if (urlMatches.length > 4) return true;
  const spamPatterns = [
    /\bcasino\b/,
    /\bviagra\b/,
    /\bcialis\b/,
    /\bcrypto\s*(giveaway|airdrop|investment)\b/,
    /\bporn\b/,
    /\badult\s*dating\b/,
    /\bbuy\s*backlinks\b/,
    /\btelegram\s*:@/i,
  ];
  return spamPatterns.some((rx) => rx.test(combined));
}

export async function sendFormNotificationsViaBrevo(
  env: FormEmailEnv,
  opts: {
    kind: 'inquiry' | 'ticket' | 'applicant';
    recordId: number;
    companyName: string;
    submitterName: string;
    submitterEmail: string;
    submitterPhone?: string;
    selectedItems?: string[];
    details?: string;
    extraLines?: Array<{ label: string; value: string }>;
    reqUrl?: string;
  }
): Promise<{ adminSent: boolean; customerSent: boolean; targetBaseUrl: string }> {
  const baseUrl = getAppBaseUrl(env, opts.reqUrl);
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    return { adminSent: false, customerSent: false, targetBaseUrl: baseUrl };
  }

  const isStaging = env.STAGING_MODE === 'true';
  const stagingInbox = (env.STAGING_TEST_EMAIL || 'info@bootstrapdigitalgroup.com').trim();
  const fromEmail = (env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com').trim();
  const fromName = (env.SENDER_NAME || opts.companyName || 'Bootstrap Digital Group').trim();
  const adminRecipient = isStaging ? stagingInbox : fromEmail;

  const isApplicant = opts.kind === 'applicant';
  const isTicket = opts.kind === 'ticket';
  const adminPath = isApplicant ? `/applicants?id=${opts.recordId}` : `/inquiries?id=${opts.recordId}`;
  const adminViewUrl = `${baseUrl}${adminPath}`;
  const ctaLabel = isApplicant ? 'LOGIN AND VIEW APPLICANT' : 'LOGIN AND VIEW INQUIRY';
  const kindTitle = isApplicant
    ? 'New Career Application'
    : isTicket
      ? 'Existing Customer Service Request'
      : 'New Website Inquiry';

  const rawAdminSubject = isApplicant
    ? `BDG New Applicant — ${opts.submitterName}`
    : isTicket
      ? `BDG Customer Service Request — ${opts.submitterName}`
      : `BDG New Inquiry — ${opts.submitterName}`;
  const adminSubject = isStaging ? `[STAGING] ${rawAdminSubject}` : rawAdminSubject;

  const stagingBannerHtml = isStaging
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;border-radius:9px;font-size:12.5px;margin-bottom:16px;line-height:1.45;"><strong>STAGING ENVIRONMENT</strong> &mdash; Submitted against Staging Cakeboot. Links below point strictly to <code>${esc(baseUrl)}</code>.</div>`
    : '';

  const kvRows: BrandedEmailKvRow[] = [
    { label: 'Name', valueHtml: `<strong>${esc(opts.submitterName)}</strong>` },
    { label: 'Email', valueHtml: `<a href="mailto:${esc(opts.submitterEmail)}" style="color:#2563eb;text-decoration:none;font-weight:600;">${esc(opts.submitterEmail)}</a>` },
  ];
  if (opts.submitterPhone) {
    kvRows.push({
      label: 'Phone / Contact',
      valueHtml: `<a href="tel:${esc(opts.submitterPhone)}" style="color:#2563eb;text-decoration:none;">${esc(opts.submitterPhone)}</a>`,
    });
  }
  if (opts.selectedItems && opts.selectedItems.length > 0) {
    kvRows.push({
      label: isApplicant ? 'Role(s) Applied For' : 'Selected Services',
      valueHtml: opts.selectedItems.map((x) => `&bull; ${esc(x)}`).join('<br />'),
    });
  }
  for (const extra of opts.extraLines || []) {
    if (extra.value) {
      kvRows.push({ label: extra.label, valueHtml: esc(extra.value) });
    }
  }

  const adminHtml = renderCakebootTransactionalEmail({
    companyName: opts.companyName,
    categoryBadge: isApplicant ? 'CAREERS' : isTicket ? 'SERVICE TICKET' : 'NEW INQUIRY',
    headline: `${kindTitle} (#${opts.recordId})`,
    subheadline: `Submitted by ${opts.submitterName} — hit Reply to respond directly.`,
    stagingBannerHtml,
    kvRows,
    calloutTitle: isApplicant ? 'Applicant Notes' : isTicket ? 'Service Request Details' : 'Project & Inquiry Details',
    calloutHtml: opts.details ? esc(opts.details).replace(/\n/g, '<br />') : undefined,
    actions: [{ label: ctaLabel, url: adminViewUrl, variant: 'primary' }],
    directLinkUrl: adminViewUrl,
    isStaging,
  });

  const adminTextLines = [
    isStaging ? `[STAGING ENVIRONMENT — ${baseUrl}]` : '',
    `${opts.companyName} — ${kindTitle} (#${opts.recordId})`,
    '',
    `Name: ${opts.submitterName}`,
    `Email: ${opts.submitterEmail}`,
    opts.submitterPhone ? `Phone / Contact: ${opts.submitterPhone}` : '',
    opts.selectedItems?.length ? `${isApplicant ? 'Role(s)' : 'Selected Services'}: ${opts.selectedItems.join(', ')}` : '',
    ...(opts.extraLines || []).filter((x) => x.value).map((x) => `${x.label}: ${x.value}`),
    opts.details ? `\nDetails:\n${opts.details}` : '',
    `\n${ctaLabel}: ${adminViewUrl}`,
  ].filter(Boolean);

  let adminSent = false;
  try {
    const adminResp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        replyTo: { name: opts.submitterName, email: opts.submitterEmail },
        to: [{ email: adminRecipient, name: opts.companyName }],
        subject: adminSubject,
        htmlContent: adminHtml,
        textContent: adminTextLines.join('\n'),
        tags: isStaging ? [`bdg-${opts.kind}`, 'staging-test'] : [`bdg-${opts.kind}`],
      }),
    });
    adminSent = adminResp.ok;
  } catch (err) {
    console.error('Failed sending admin form notification via Brevo:', err);
  }

  // Submitter thank-you confirmation email (redirected safely to STAGING_TEST_EMAIL when in staging)
  const customerToEmail = isStaging ? stagingInbox : opts.submitterEmail;
  const responseWindow = isApplicant ? 'two business days' : 'one business day';
  const rawCustomerSubject = `${opts.companyName} - Thank You`;
  const customerSubject = isStaging
    ? `[STAGING for ${opts.submitterEmail}] ${rawCustomerSubject}`
    : rawCustomerSubject;

  const customerStagingNote = isStaging
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;border-radius:9px;font-size:12.5px;margin-bottom:16px;line-height:1.45;"><strong>STAGING TEST MODE</strong> &mdash; Intended recipient: <code>${esc(opts.submitterEmail)}</code> &middot; View in Staging Cakeboot: <a href="${esc(adminViewUrl)}" style="color:#92400e;font-weight:600;">${esc(adminViewUrl)}</a></div>`
    : '';

  const submissionTypeLabel = isApplicant ? 'application' : isTicket ? 'service request' : 'inquiry';
  const customerSummaryRows: BrandedEmailKvRow[] = [
    { label: 'Reference #', valueHtml: `<strong>#${opts.recordId}</strong>` },
    { label: 'Expected Response', valueHtml: `<span style="color:#059669;font-weight:700;">Within ${esc(responseWindow)}</span>` },
  ];
  if (opts.selectedItems && opts.selectedItems.length > 0) {
    customerSummaryRows.push({
      label: isApplicant ? 'Role(s)' : 'Topic(s)',
      valueHtml: opts.selectedItems.map((x) => esc(x)).join(', '),
    });
  }

  const customerHtml = renderCakebootTransactionalEmail({
    companyName: opts.companyName,
    categoryBadge: 'CONFIRMATION',
    headline: `We received your ${submissionTypeLabel}`,
    subheadline: `Thank you for contacting ${opts.companyName}.`,
    stagingBannerHtml: customerStagingNote,
    introHtml: `<p style="margin:0 0 12px;">Hello <strong>${esc(opts.submitterName)}</strong>,</p><p style="margin:0;">Thank you for your interest in ${esc(opts.companyName)}! Our team has received your ${submissionTypeLabel} and will review and respond within <strong>${esc(responseWindow)}</strong>.</p>`,
    kvRows: customerSummaryRows,
    actions: [{ label: 'Visit Bootstrap Digital Group', url: 'https://bootstrapdigitalgroup.com/', variant: 'secondary' }],
    footerNoteHtml: `Need to add anything urgent? Simply reply to this email and it will reach our team directly.`,
    isStaging,
  });

  const customerText = [
    isStaging ? `[STAGING TEST MODE — Intended To: ${opts.submitterEmail} | Staging Record: ${adminViewUrl}]\n` : '',
    `Hello ${opts.submitterName},`,
    '',
    `Thank you for your interest in ${opts.companyName}! We have received your ${isApplicant ? 'application' : isTicket ? 'service request' : 'inquiry'} and will respond within ${responseWindow}.`,
    '',
    'Thanks,',
    opts.companyName,
    'https://bootstrapdigitalgroup.com/',
  ]
    .filter(Boolean)
    .join('\n');

  let customerSent = false;
  try {
    const custResp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        replyTo: { name: fromName, email: fromEmail },
        to: [{ email: customerToEmail, name: opts.submitterName }],
        subject: customerSubject,
        htmlContent: customerHtml,
        textContent: customerText,
        tags: isStaging ? [`bdg-${opts.kind}-ack`, 'staging-test'] : [`bdg-${opts.kind}-ack`],
      }),
    });
    customerSent = custResp.ok;
  } catch (err) {
    console.error('Failed sending customer confirmation email via Brevo:', err);
  }

  return { adminSent, customerSent, targetBaseUrl: baseUrl };
}

function renderEmbedShell(opts: {
  title: string;
  cspNonce: string;
  isStaging: boolean;
  bodyHtml: string;
  scriptBody: string;
}): string {
  const stagingPill = opts.isStaging
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:16px;font-weight:600;">STAGING FORM — Submissions route to Staging Cakeboot (cakeboot-staging.bootstrapdigitalgroup.com).</div>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(opts.title)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root {
    --bg: #ffffff;
    --surface: #f8fafc;
    --border: #cbd5e1;
    --border-soft: #e2e8f0;
    --text: #0f172a;
    --muted: #475569;
    --accent: #2563eb;
    --accent-hover: #1d4ed8;
    --ok-bg: #ecfdf5;
    --ok-border: #10b981;
    --ok-text: #065f46;
    --err-bg: #fef2f2;
    --err-border: #ef4444;
    --err-text: #991b1b;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 12px 16px 24px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  .wrap { max-width: 960px; margin: 0 auto; }
  .intro { text-align: center; font-size: 16px; font-weight: 600; color: var(--text); margin: 8px 0 20px; }
  .grid-main { display: grid; grid-template-columns: 1fr 260px; gap: 28px; align-items: start; }
  @media (max-width: 760px) { .grid-main { grid-template-columns: 1fr; } }
  h3.sec { font-size: 16px; font-weight: 700; margin: 0 0 12px; padding-bottom: 8px; border-bottom: 1px solid var(--border-soft); color: var(--text); display: flex; justify-content: space-between; align-items: center; }
  h3.sec small { font-size: 12px; font-weight: 500; color: var(--muted); }
  .cat-block { margin-bottom: 14px; }
  .cat-title { font-size: 13.5px; font-weight: 700; color: #1e293b; margin: 0 0 6px; text-transform: uppercase; letter-spacing: .03em; }
  .chk-row { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 6px; font-size: 14px; color: #334155; cursor: pointer; }
  .chk-row input[type="checkbox"] { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); cursor: pointer; flex-shrink: 0; }
  .side-card { background: var(--surface); border: 1px solid var(--border-soft); border-radius: 10px; padding: 16px; }
  .side-card h4 { margin: 0 0 8px; font-size: 14.5px; color: var(--text); }
  .side-card p { margin: 0 0 12px; font-size: 13px; color: var(--muted); }
  .btn-outline { display: inline-block; padding: 7px 13px; font-size: 13px; font-weight: 600; color: #334155; background: #fff; border: 1px solid var(--border); border-radius: 7px; text-decoration: none; transition: all .15s; }
  .btn-outline:hover { border-color: var(--accent); color: var(--accent); }
  .row-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .row-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  @media (max-width: 680px) { .row-3, .row-2 { grid-template-columns: 1fr; } }
  .fg { margin-bottom: 14px; }
  .fg label { display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 5px; }
  input[type="text"], input[type="email"], input[type="url"], textarea {
    width: 100%;
    padding: 10px 12px;
    font-size: 14px;
    font-family: inherit;
    color: var(--text);
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 8px;
    transition: border-color .15s, box-shadow .15s;
  }
  input:focus, textarea:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
  }
  .sec-box {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    background: var(--surface);
    border: 1px solid var(--border-soft);
    padding: 10px 14px;
    border-radius: 8px;
    margin-bottom: 16px;
  }
  .sec-box label { font-size: 13.5px; font-weight: 600; color: var(--text); margin: 0; }
  .sec-box input { width: 110px; margin: 0; padding: 7px 10px; }
  .btn-submit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 160px;
    padding: 11px 22px;
    font-size: 14.5px;
    font-weight: 600;
    color: #ffffff;
    background: var(--accent);
    border: none;
    border-radius: 8px;
    cursor: pointer;
    transition: background .15s;
  }
  .btn-submit:hover { background: var(--accent-hover); }
  .btn-submit:disabled { opacity: 0.6; cursor: not-allowed; }
  .alert { padding: 14px 16px; border-radius: 10px; font-size: 14px; margin-top: 14px; display: none; }
  .alert.ok { display: block; background: var(--ok-bg); border: 1px solid var(--ok-border); color: var(--ok-text); }
  .alert.err { display: block; background: var(--err-bg); border: 1px solid var(--err-border); color: var(--err-text); }
  .hp-wrap { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
</style>
</head>
<body>
<div class="wrap">
  ${stagingPill}
  ${opts.bodyHtml}
</div>
<script nonce="${esc(opts.cspNonce)}">
function notifyParentHeight() {
  try {
    var h = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    window.parent.postMessage({ type: 'bdg-cakeboot-resize', height: h + 16 }, '*');
  } catch (e) {}
}
window.addEventListener('load', notifyParentHeight);
window.addEventListener('resize', notifyParentHeight);
${opts.scriptBody}
</script>
</body>
</html>`;
}

export function renderEmbeddedContactFormHtml(opts: {
  companyName: string;
  services: PublicServiceItem[];
  challengeQuestion: string;
  challengeToken: string;
  cspNonce: string;
  isStaging: boolean;
  turnstileSitekey?: string;
}): string {
  const useTurnstile = Boolean(opts.turnstileSitekey && opts.turnstileSitekey.trim());
  const categoryOrder = ['Websites', 'Hosting', 'Software', 'Digital Marketing & Design', 'Security'];
  const grouped = new Map<string, PublicServiceItem[]>();
  for (const s of opts.services) {
    const cat = s.category_name || 'General';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(s);
  }
  const orderedCats = [
    ...categoryOrder.filter((c) => grouped.has(c)),
    ...[...grouped.keys()].filter((c) => !categoryOrder.includes(c)),
  ];

  const categoriesHtml = orderedCats
    .map((cat) => {
      const items = grouped.get(cat) || [];
      return `<div class="cat-block">
        <div class="cat-title">${esc(cat)}</div>
        ${items
          .map(
            (item) => `<label class="chk-row">
              <input type="checkbox" name="services" value="${esc(item.name)}" />
              <span>${esc(item.name)}</span>
            </label>`
          )
          .join('')}
      </div>`;
    })
    .join('');

  const bodyHtml = `
  <div class="intro">Please use this form to submit an inquiry. We will respond within one business day.</div>
  <form id="bdg-contact-form" novalidate>
    <div class="hp-wrap" aria-hidden="true">
      <label>Leave blank<input type="text" name="website_hp" tabindex="-1" autocomplete="off" /></label>
    </div>
    <input type="hidden" name="ch_token" id="ch_token" value="${esc(opts.challengeToken)}" />

    <div class="grid-main">
      <div>
        <h3 class="sec">Tell us what you are looking for:</h3>
        ${categoriesHtml}
      </div>
      <div class="side-card">
        <h4>Interested in careers?</h4>
        <p>Join our partner &amp; business development network.</p>
        <a class="btn-outline" href="https://bootstrapdigitalgroup.com/careers/" target="_parent">Apply now</a>
        <div style="height:16px"></div>
        <h4>Existing customer?</h4>
        <p>Need help with hosting, SSL, or site updates?</p>
        <a class="btn-outline" href="https://bootstrapdigitalgroup.com/raise-your-ticket/" target="_parent">Open a service request</a>
      </div>
    </div>

    <div class="fg" style="margin-top:8px;">
      <label for="requirement">Project &amp; Inquiry Details *</label>
      <textarea id="requirement" name="requirement" rows="4" required placeholder="Please provide any additional details you would like to share"></textarea>
    </div>

    <h3 class="sec" style="margin-top:18px;">Contact Details <small>* required fields</small></h3>
    <div class="row-3">
      <div class="fg">
        <label for="name">Name *</label>
        <input type="text" id="name" name="name" required maxlength="200" placeholder="Your full name" />
      </div>
      <div class="fg">
        <label for="email">Email *</label>
        <input type="email" id="email" name="email" required maxlength="200" placeholder="you@company.com" />
      </div>
      <div class="fg">
        <label for="phone">Phone, WhatsApp or Discord</label>
        <input type="text" id="phone" name="phone" maxlength="120" placeholder="Optional" />
      </div>
    </div>

    ${
      useTurnstile
        ? `<div class="sec-box" style="display:flex;align-items:center;justify-content:flex-start;min-height:68px;">
      <div class="cf-turnstile" id="cf-turnstile-contact" data-sitekey="${esc(opts.turnstileSitekey!)}" data-action="contact" data-theme="auto"></div>
    </div>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`
        : `<div class="sec-box">
      <label for="ch_answer" id="ch_label">Security check: ${esc(opts.challengeQuestion)} *</label>
      <input type="text" inputmode="numeric" id="ch_answer" name="ch_answer" required placeholder="Answer" autocomplete="off" />
    </div>`
    }

    <button type="submit" class="btn-submit" id="submit-btn">Submit Inquiry</button>
    <div id="form-alert" class="alert" role="status"></div>
  </form>`;

  const scriptBody = `
document.getElementById('bdg-contact-form').addEventListener('submit', async function(e) {
  e.preventDefault();
  var alertEl = document.getElementById('form-alert');
  var btn = document.getElementById('submit-btn');
  alertEl.className = 'alert';
  alertEl.textContent = '';

  var checked = Array.from(document.querySelectorAll('input[name="services"]:checked')).map(function(el) { return el.value; });
  if (checked.length === 0) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please select at least one service above.';
    notifyParentHeight();
    return;
  }
  var name = document.getElementById('name').value.trim();
  var email = document.getElementById('email').value.trim();
  var requirement = document.getElementById('requirement').value.trim();
  var useTurnstile = ${useTurnstile ? 'true' : 'false'};
  var chAnswerEl = document.getElementById('ch_answer');
  var chAnswer = chAnswerEl ? chAnswerEl.value.trim() : '';
  var tsEl = document.querySelector('input[name="cf-turnstile-response"]');
  var tsToken = tsEl ? tsEl.value.trim() : '';
  if (!name || !email || !requirement || (!useTurnstile && !chAnswer)) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please fill in all required fields and complete the security check.';
    notifyParentHeight();
    return;
  }
  if (useTurnstile && !tsToken) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please complete the security verification before submitting.';
    notifyParentHeight();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Submitting...';
  try {
    var payload = {
      kind: 'inquiry',
      name: name,
      email: email,
      phone: document.getElementById('phone').value.trim(),
      services: checked,
      requirement: requirement,
      website_hp: document.querySelector('input[name="website_hp"]').value,
      ch_token: document.getElementById('ch_token').value,
      ch_answer: chAnswer
    };
    if (useTurnstile) payload['cf-turnstile-response'] = tsToken;
    var resp = await fetch('/api/public/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    var data = await resp.json().catch(function() { return {}; });
    if (resp.ok && data.ok) {
      document.getElementById('bdg-contact-form').reset();
      if (data.nextChallenge && document.getElementById('ch_label')) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert ok';
      alertEl.textContent = data.message || 'Thank you for your interest in Bootstrap Digital Group! We have received your inquiry and will respond within one business day.';
    } else {
      if (data.nextChallenge && document.getElementById('ch_label')) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert err';
      alertEl.textContent = data.error || 'Could not submit inquiry. Please try again.';
    }
    if (useTurnstile && window.turnstile && typeof window.turnstile.reset === 'function') {
      try { window.turnstile.reset('#cf-turnstile-contact'); } catch (e) {}
    }
  } catch (err) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Network error while submitting. Please try again.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit Inquiry';
    notifyParentHeight();
  }
});`;

  return renderEmbedShell({
    title: `Contact — ${opts.companyName}`,
    cspNonce: opts.cspNonce,
    isStaging: opts.isStaging,
    bodyHtml,
    scriptBody,
  });
}

export function renderEmbeddedCareersFormHtml(opts: {
  companyName: string;
  challengeQuestion: string;
  challengeToken: string;
  cspNonce: string;
  isStaging: boolean;
}): string {
  const roles = [
    'Partner - Sales & Business Development - Commission only to start',
    'Associate - Sales & Business Development - Commission only to start',
  ];

  const bodyHtml = `
  <div class="intro">Please use this form to submit your application. We will respond within two business days.</div>
  <form id="bdg-careers-form" novalidate>
    <div class="hp-wrap" aria-hidden="true">
      <label>Leave blank<input type="text" name="website_hp" tabindex="-1" autocomplete="off" /></label>
    </div>
    <input type="hidden" name="ch_token" id="ch_token" value="${esc(opts.challengeToken)}" />

    <h3 class="sec">Application Details</h3>
    <div class="cat-block">
      ${roles
        .map(
          (r) => `<label class="chk-row">
            <input type="checkbox" name="roles" value="${esc(r)}" />
            <span>${esc(r)}</span>
          </label>`
        )
        .join('')}
    </div>

    <h3 class="sec" style="margin-top:18px;">Applicant Profile Details <small>* required fields</small></h3>
    <div class="row-2">
      <div class="fg">
        <label for="name">Name *</label>
        <input type="text" id="name" name="name" required maxlength="200" placeholder="Your full name" />
      </div>
      <div class="fg">
        <label for="mobile">Phone, WhatsApp or Discord</label>
        <input type="text" id="mobile" name="mobile" maxlength="120" placeholder="Optional" />
      </div>
    </div>
    <div class="fg">
      <label for="email">Email *</label>
      <input type="email" id="email" name="email" required maxlength="200" placeholder="you@example.com" />
    </div>

    <h3 class="sec" style="margin-top:18px;">More Information</h3>
    <div class="row-2">
      <div class="fg">
        <label for="profile_link">LinkedIn / Profile Link</label>
        <input type="text" id="profile_link" name="profile_link" maxlength="255" placeholder="https://linkedin.com/in/..." />
      </div>
      <div class="fg">
        <label for="heard_from">Where did you hear about us?</label>
        <input type="text" id="heard_from" name="heard_from" maxlength="200" placeholder="LinkedIn, Google, referral..." />
      </div>
    </div>
    <div class="fg">
      <label for="schedule">What is your availability and current schedule?</label>
      <input type="text" id="schedule" name="schedule" maxlength="255" placeholder="e.g. Part-time, flexible weekdays..." />
    </div>
    <div class="fg">
      <label for="comment">Anything else you would like to add?</label>
      <textarea id="comment" name="comment" rows="4" placeholder="Share relevant background or questions"></textarea>
    </div>

    <div class="sec-box">
      <label for="ch_answer" id="ch_label">Security check: ${esc(opts.challengeQuestion)} *</label>
      <input type="text" inputmode="numeric" id="ch_answer" name="ch_answer" required placeholder="Answer" autocomplete="off" />
    </div>

    <button type="submit" class="btn-submit" id="submit-btn">Submit Application</button>
    <div id="form-alert" class="alert" role="status"></div>
  </form>`;

  const scriptBody = `
document.getElementById('bdg-careers-form').addEventListener('submit', async function(e) {
  e.preventDefault();
  var alertEl = document.getElementById('form-alert');
  var btn = document.getElementById('submit-btn');
  alertEl.className = 'alert';
  alertEl.textContent = '';

  var checked = Array.from(document.querySelectorAll('input[name="roles"]:checked')).map(function(el) { return el.value; });
  if (checked.length === 0) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please select at least one role above.';
    notifyParentHeight();
    return;
  }
  var name = document.getElementById('name').value.trim();
  var email = document.getElementById('email').value.trim();
  var chAnswer = document.getElementById('ch_answer').value.trim();
  if (!name || !email || !chAnswer) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please fill in your name, email, and the security check.';
    notifyParentHeight();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Submitting...';
  try {
    var resp = await fetch('/api/public/applicants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        email: email,
        mobile: document.getElementById('mobile').value.trim(),
        profile_link: document.getElementById('profile_link').value.trim(),
        heard_from: document.getElementById('heard_from').value.trim(),
        schedule: document.getElementById('schedule').value.trim(),
        comment: document.getElementById('comment').value.trim(),
        roles: checked,
        website_hp: document.querySelector('input[name="website_hp"]').value,
        ch_token: document.getElementById('ch_token').value,
        ch_answer: chAnswer
      })
    });
    var data = await resp.json().catch(function() { return {}; });
    if (resp.ok && data.ok) {
      document.getElementById('bdg-careers-form').reset();
      if (data.nextChallenge) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert ok';
      alertEl.textContent = data.message || 'Thank you for applying to Bootstrap Digital Group! We have received your application and will respond within two business days.';
    } else {
      if (data.nextChallenge) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert err';
      alertEl.textContent = data.error || 'Could not submit application. Please try again.';
    }
  } catch (err) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Network error while submitting. Please try again.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit Application';
    notifyParentHeight();
  }
});`;

  return renderEmbedShell({
    title: `Careers — ${opts.companyName}`,
    cspNonce: opts.cspNonce,
    isStaging: opts.isStaging,
    bodyHtml,
    scriptBody,
  });
}

export function renderEmbeddedTicketFormHtml(opts: {
  companyName: string;
  challengeQuestion: string;
  challengeToken: string;
  cspNonce: string;
  isStaging: boolean;
}): string {
  const bodyHtml = `
  <div class="intro">Existing customer service request — describe what you need and our team will respond promptly.</div>
  <form id="bdg-ticket-form" novalidate>
    <div class="hp-wrap" aria-hidden="true">
      <label>Leave blank<input type="text" name="website_hp" tabindex="-1" autocomplete="off" /></label>
    </div>
    <input type="hidden" name="ch_token" id="ch_token" value="${esc(opts.challengeToken)}" />

    <h3 class="sec">Your Details <small>* required fields</small></h3>
    <div class="row-3">
      <div class="fg">
        <label for="name">Name *</label>
        <input type="text" id="name" name="name" required maxlength="200" placeholder="Your name" />
      </div>
      <div class="fg">
        <label for="email">Email *</label>
        <input type="email" id="email" name="email" required maxlength="200" placeholder="you@company.com" />
      </div>
      <div class="fg">
        <label for="phone">Website / Ticket # / Phone</label>
        <input type="text" id="phone" name="phone" maxlength="140" placeholder="e.g. yoursite.com or phone" />
      </div>
    </div>

    <div class="fg">
      <label for="requirement">How can we help? *</label>
      <textarea id="requirement" name="requirement" rows="5" required placeholder="Describe the update, SSL/hosting request, or issue..."></textarea>
    </div>

    <div class="sec-box">
      <label for="ch_answer" id="ch_label">Security check: ${esc(opts.challengeQuestion)} *</label>
      <input type="text" inputmode="numeric" id="ch_answer" name="ch_answer" required placeholder="Answer" autocomplete="off" />
    </div>

    <button type="submit" class="btn-submit" id="submit-btn">Submit Service Request</button>
    <div id="form-alert" class="alert" role="status"></div>
  </form>`;

  const scriptBody = `
document.getElementById('bdg-ticket-form').addEventListener('submit', async function(e) {
  e.preventDefault();
  var alertEl = document.getElementById('form-alert');
  var btn = document.getElementById('submit-btn');
  alertEl.className = 'alert';
  alertEl.textContent = '';

  var name = document.getElementById('name').value.trim();
  var email = document.getElementById('email').value.trim();
  var requirement = document.getElementById('requirement').value.trim();
  var chAnswer = document.getElementById('ch_answer').value.trim();
  if (!name || !email || !requirement || !chAnswer) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Please fill in all required fields and the security check.';
    notifyParentHeight();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Submitting...';
  try {
    var resp = await fetch('/api/public/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'ticket',
        name: name,
        email: email,
        phone: document.getElementById('phone').value.trim(),
        services: ['Existing Customer Service Request'],
        requirement: requirement,
        website_hp: document.querySelector('input[name="website_hp"]').value,
        ch_token: document.getElementById('ch_token').value,
        ch_answer: chAnswer
      })
    });
    var data = await resp.json().catch(function() { return {}; });
    if (resp.ok && data.ok) {
      document.getElementById('bdg-ticket-form').reset();
      if (data.nextChallenge) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert ok';
      alertEl.textContent = data.message || 'Thank you! Your service request has been logged and sent to our team.';
    } else {
      if (data.nextChallenge) {
        document.getElementById('ch_token').value = data.nextChallenge.token;
        document.getElementById('ch_label').textContent = 'Security check: ' + data.nextChallenge.question + ' *';
      }
      alertEl.className = 'alert err';
      alertEl.textContent = data.error || 'Could not submit service request. Please try again.';
    }
  } catch (err) {
    alertEl.className = 'alert err';
    alertEl.textContent = 'Network error while submitting. Please try again.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit Service Request';
    notifyParentHeight();
  }
});`;

  return renderEmbedShell({
    title: `Service Request — ${opts.companyName}`,
    cspNonce: opts.cspNonce,
    isStaging: opts.isStaging,
    bodyHtml,
    scriptBody,
  });
}
