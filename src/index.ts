import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { generateInvoicePdf, type PdfInvoiceItem, type PdfInvoiceRecord } from './pdf';
import { renderDashboardHtml } from './ui';

type AppEnv = Env & {
  FILES?: R2Bucket;
  API_TOKEN?: string;
  ADMIN_PASSWORD?: string;
  VAULT_ENCRYPTION_KEY?: string;
  BUSINESS_NAME?: string;
  USER_AVATAR_URL?: string;
  OUTREACH_SENDER_EMAIL?: string;
  N8N_SHEET_SYNC_WEBHOOK_URL?: string;
};

type AppVariables = {
  cspNonce: string;
};

const app = new Hono<{ Bindings: AppEnv; Variables: AppVariables }>();

// Restrict CORS strictly to public health check; authenticated APIs are same-origin or server-to-server Bearer
app.use('/api/health', cors());

// Global security headers + per-request CSP nonce + no-store on sensitive responses
app.use('*', async (c, next) => {
  const nonce = generateUrlSafeToken(16);
  c.set('cspNonce', nonce);
  await next();
  const p = c.req.path;
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('X-Frame-Options', 'DENY');
  c.res.headers.set('Referrer-Policy', 'no-referrer');
  c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (p !== '/favicon.svg' && p !== '/favicon.ico') {
    const isAuthPage =
      p === '/login' ||
      p === '/login/2fa' ||
      p === '/logout' ||
      p === '/auth/verify' ||
      p === '/auth/reset';
    const scriptPolicy = isAuthPage
      ? `script-src 'self' 'nonce-${nonce}'`
      : `script-src 'self' 'unsafe-inline'; script-src-elem 'self' 'nonce-${nonce}'`;
    c.res.headers.set(
      'Content-Security-Policy',
      `default-src 'self'; ${scriptPolicy}; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
    );
    if (!c.res.headers.has('Cache-Control')) {
      c.res.headers.set('Cache-Control', 'no-store');
    }
  }
});

app.onError((err, c) => {
  console.error('Unhandled worker error:', err);
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Internal server error' }, 500);
  }
  return c.text('Internal server error', 500);
});

const APP_ROUTES = [
  'overview',
  'ecosystem',
  'leads',
  'invoices',
  'ledger',
  'clients',
  'inquiries',
  'applicants',
  'employees',
  'team',
  'services',
  'sites',
  'vault',
  'settings',
] as const;

interface CompanySettings {
  company_name: string;
  legal_name: string;
  tagline: string;
  website: string;
  location: string;
  timezone: string;
  currency: string;
  billing_email: string;
  outreach_email: string;
  phone: string;
  invoice_prefix: string;
  payment_terms: string;
  payment_methods: string;
  default_tax_rate: number;
  invoice_footer: string;
  outreach_daily_cap: number;
  admin_display_name: string;
  admin_avatar_url: string;
  session_ttl_days: number;
  admin_totp_enabled: boolean;
  updated_at?: string;
}

async function getCompanySettings(db: D1Database, env: AppEnv): Promise<CompanySettings> {
  const row = await db.prepare('SELECT * FROM company_settings WHERE id = 1').first<Record<string, unknown>>();
  const rawTtl = Number(row?.session_ttl_days ?? 7);
  const ttlDays = Number.isFinite(rawTtl) && rawTtl >= 1 && rawTtl <= 30 ? Math.round(rawTtl) : 7;
  return {
    company_name: String(row?.company_name || env.BUSINESS_NAME || 'Bootstrap Digital Group'),
    legal_name: String(row?.legal_name || ''),
    tagline: String(row?.tagline || 'Cakeboot v2.0 by BDG'),
    website: String(row?.website || ''),
    location: String(row?.location || ''),
    timezone: String(row?.timezone || 'America/Los_Angeles'),
    currency: String(row?.currency || 'USD'),
    billing_email: String(row?.billing_email || env.SENDER_EMAIL || ''),
    outreach_email: String(row?.outreach_email || env.OUTREACH_SENDER_EMAIL || ''),
    phone: String(row?.phone || ''),
    invoice_prefix: String(row?.invoice_prefix || 'BDG-'),
    payment_terms: String(row?.payment_terms || 'Net 30'),
    payment_methods: String(row?.payment_methods || 'ACH, Zelle, Check, Square'),
    default_tax_rate: Number(row?.default_tax_rate ?? 0),
    invoice_footer: String(row?.invoice_footer || 'Thank you for your business.'),
    outreach_daily_cap: Number(row?.outreach_daily_cap ?? 25),
    admin_display_name: String(row?.admin_display_name || 'admin'),
    admin_avatar_url: String(row?.admin_avatar_url || env.USER_AVATAR_URL || ''),
    session_ttl_days: ttlDays,
    admin_totp_enabled: Boolean(Number(row?.admin_totp_enabled || 0)),
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  };
}

async function logAudit(
  db: D1Database,
  req: Request,
  env: AppEnv,
  entry: { actor: string; role: string; action: string; target?: string; details?: string }
): Promise<void> {
  try {
    const ipHash = await getAuthRateKey(req, env.ADMIN_PASSWORD || env.VAULT_ENCRYPTION_KEY || 'bdg-audit');
    await db
      .prepare('INSERT INTO audit_logs (actor, role, action, target, ip_hash, details) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(
        entry.actor || 'unknown',
        entry.role || 'unknown',
        entry.action,
        String(entry.target || '').slice(0, 160),
        ipHash.slice(0, 16),
        String(entry.details || '').slice(0, 300)
      )
      .run();
  } catch {
    // Audit logging must never break primary request flow
  }
}

function safeNextPath(raw: string | undefined): string {
  if (!raw) return '/';
  const s = raw.trim();
  if (!s.startsWith('/') || s.startsWith('//')) return '/';
  const base = s.split('?')[0].slice(1);
  if (s === '/' || (APP_ROUTES as readonly string[]).includes(base)) return s;
  return '/';
}

async function signSession(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${payload}.${hex}`;
}

type AppRole = 'associate' | 'partner' | 'director' | 'admin';
const ROLE_RANK: Record<AppRole, number> = { associate: 1, partner: 2, director: 3, admin: 4 };

function normalizeRole(r: unknown): AppRole {
  const s = String(r || '').toLowerCase().trim();
  if (s === 'admin' || s === 'director' || s === 'partner' || s === 'associate') return s;
  return 'associate';
}

function parseSessionParts(cookieHeader: string): { username: string; role: AppRole; issuedAt: number; authMethod: 'password' | 'magic' } | null {
  const m = cookieHeader.match(/(?:^|;\s*)bdg_session=([^;]+)/);
  if (!m) return null;
  const val = decodeURIComponent(m[1]);
  const dot = val.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = val.slice(0, dot);
  const parts = payload.split(':');
  if (parts.length === 2) {
    return { username: parts[0] || 'admin', role: 'admin', issuedAt: Number(parts[1] || 0), authMethod: 'password' };
  }
  if (parts.length >= 3) {
    return {
      username: parts[0] || 'admin',
      role: normalizeRole(parts[1]),
      issuedAt: Number(parts[2] || 0),
      authMethod: parts[3] === 'magic' ? 'magic' : 'password',
    };
  }
  return null;
}

async function resolveRequestRole(
  req: Request,
  env: AppEnv
): Promise<{
  username: string;
  displayName: string;
  actualRole: AppRole;
  effectiveRole: AppRole;
  isPreview: boolean;
  authMethod: 'password' | 'magic' | 'bearer';
  hasPassword: boolean;
}> {
  const auth = req.headers.get('Authorization') || '';
  const apiToken = env.API_TOKEN?.trim();
  if (apiToken && auth.startsWith('Bearer ') && timingSafeMatch(auth.slice(7).trim(), apiToken)) {
    return { username: 'automation', displayName: 'Automation', actualRole: 'admin', effectiveRole: 'admin', isPreview: false, authMethod: 'bearer', hasPassword: true };
  }
  const cookie = req.headers.get('Cookie') || '';
  const sess = parseSessionParts(cookie);
  let username = sess?.username || 'admin';
  let displayName = username;
  let actualRole: AppRole = sess?.role || 'admin';
  const authMethod: 'password' | 'magic' = sess?.authMethod || 'password';
  let hasPassword = true;

  // Enforce live D1 role and pull exact case-sensitive employee name from team_members
  if (username.includes('@')) {
    const member = await env.DB.prepare('SELECT name, role, status, password_hash FROM team_members WHERE LOWER(TRIM(email)) = ?')
      .bind(username.toLowerCase())
      .first<{ name: string; role: string; status: string; password_hash?: string }>();
    if (member) {
      actualRole = normalizeRole(member.role);
      if (member.name && member.name.trim()) displayName = member.name.trim();
      hasPassword = Boolean(member.password_hash && member.password_hash.trim());
    }
  } else if (username === 'admin') {
    const adminRow = await env.DB.prepare(
      "SELECT name FROM team_members WHERE role = 'admin' AND status = 'active' ORDER BY id ASC LIMIT 1"
    ).first<{ name: string }>();
    if (adminRow?.name && adminRow.name.trim()) {
      displayName = adminRow.name.trim();
    }
  }

  let effectiveRole: AppRole = actualRole;
  let isPreview = false;
  if (actualRole === 'admin') {
    const pm = cookie.match(/(?:^|;\s*)bdg_preview_role=([^;]+)/);
    if (pm) {
      const pr = decodeURIComponent(pm[1]).trim();
      if (pr === 'director' || pr === 'partner' || pr === 'associate') {
        effectiveRole = pr;
        isPreview = true;
      }
    }
  }
  return { username, displayName, actualRole, effectiveRole, isPreview, authMethod, hasPassword };
}

async function verifySessionCookie(cookieHeader: string, secret: string, maxAgeSec = 7 * 86400): Promise<boolean> {
  const m = cookieHeader.match(/(?:^|;\s*)bdg_session=([^;]+)/);
  if (!m) return false;
  const val = decodeURIComponent(m[1]);
  const dot = val.lastIndexOf('.');
  if (dot <= 0) return false;
  const payload = val.slice(0, dot);
  const parsed = parseSessionParts(cookieHeader);
  if (!parsed || !parsed.issuedAt || Date.now() - parsed.issuedAt > maxAgeSec * 1000) return false;
  const expected = await signSession(secret, payload);
  return timingSafeMatch(val, expected);
}

async function getAuthRateKey(req: Request, secret: string): Promise<string> {
  const ip =
    req.headers.get('CF-Connecting-IP') ||
    (req.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
    'unknown';
  const signed = await signSession(secret || 'bdg-fallback', `ip:${ip}`);
  return signed.slice(-32);
}

async function getAuthAttemptState(db: D1Database, key: string): Promise<{ failed_count: number; locked_until: number; wait_sec: number }> {
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare('SELECT failed_count, locked_until, last_attempt_at FROM auth_attempts WHERE key = ?')
    .bind(key)
    .first<{ failed_count: number; locked_until: number; last_attempt_at: number }>();
  if (!row) return { failed_count: 0, locked_until: 0, wait_sec: 0 };
  const waitSec = Math.max(0, Number(row.locked_until || 0) - now);
  if (waitSec === 0 && now - Number(row.last_attempt_at || 0) > 1800) {
    await db.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(key).run();
    return { failed_count: 0, locked_until: 0, wait_sec: 0 };
  }
  return { failed_count: Number(row.failed_count || 0), locked_until: Number(row.locked_until || 0), wait_sec: waitSec };
}

function lockoutSecondsForFailures(count: number): number {
  if (count < 3) return 0;
  if (count === 3) return 30;
  if (count === 4) return 120;
  if (count === 5) return 300;
  if (count === 6) return 900;
  return 1800;
}

async function recordAuthFailure(db: D1Database, key: string): Promise<{ failed_count: number; wait_sec: number }> {
  const now = Math.floor(Date.now() / 1000);
  const cur = await getAuthAttemptState(db, key);
  const nextCount = cur.failed_count + 1;
  const waitSec = lockoutSecondsForFailures(nextCount);
  const lockedUntil = waitSec > 0 ? now + waitSec : 0;
  await db
    .prepare(
      `INSERT INTO auth_attempts (key, failed_count, locked_until, last_attempt_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         failed_count = excluded.failed_count,
         locked_until = excluded.locked_until,
         last_attempt_at = excluded.last_attempt_at`
    )
    .bind(key, nextCount, lockedUntil, now)
    .run();
  return { failed_count: nextCount, wait_sec: waitSec };
}

async function createLoginChallenge(secret: string): Promise<{ question: string; token: string }> {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const a = 3 + (bytes[0] % 13);
  const b = 2 + (bytes[1] % 12);
  const ts = Math.floor(Date.now() / 1000);
  const token = await signSession(secret, `ch:${a}:${b}:${ts}`);
  return { question: `Security check: What is ${a} + ${b}?`, token };
}

async function verifyLoginChallenge(secret: string, token: string, answer: string): Promise<boolean> {
  if (!token) return false;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const expected = await signSession(secret, payload);
  if (!timingSafeMatch(token, expected)) return false;
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'ch') return false;
  const a = Number(parts[1]);
  const b = Number(parts[2]);
  const ts = Number(parts[3]);
  const now = Math.floor(Date.now() / 1000);
  if (!ts || now - ts > 600 || now - ts < -30) return false;
  return Number(answer.trim()) === a + b;
}

const CAKEBOOT_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#1e3a8a"/>
      <stop offset="100%" stop-color="#2563eb"/>
    </linearGradient>
    <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
    <linearGradient id="frost" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#93c5fd"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#bg)" stroke="#60a5fa" stroke-opacity="0.45" stroke-width="2"/>
  <path d="M35 8 L24 23 H32 L29 31 L41 16 H33 Z" fill="url(#spark)"/>
  <rect x="17" y="31" width="30" height="7" rx="3.5" fill="#f8fafc"/>
  <path d="M17 35.5 Q22 39 27 35.5 T37 35.5 T47 35.5 L47 39 Q47 40.5 45.5 40.5 H18.5 Q17 40.5 17 39 Z" fill="url(#frost)"/>
  <rect x="13" y="42" width="38" height="8" rx="4" fill="#e2e8f0"/>
  <rect x="10" y="51.5" width="44" height="4.5" rx="2.25" fill="#60a5fa"/>
</svg>`;

app.get('/favicon.svg', () =>
  new Response(CAKEBOOT_FAVICON_SVG, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
  })
);
app.get('/favicon.ico', () =>
  new Response(CAKEBOOT_FAVICON_SVG, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
  })
);

function authPageShell(title: string, businessName: string, subtitle: string, bodyHtml: string, scriptHtml = ''): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(title)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root{--bg:#0b1120;--card:#111827;--border:#263348;--text:#f1f5f9;--muted:#94a3b8;--accent:#3b82f6;--surface2:#1e293b}
  @media(prefers-color-scheme:light){:root{--bg:#f1f5f9;--card:#fff;--border:#cbd5e1;--text:#0f172a;--muted:#475569;--accent:#2563eb;--surface2:#e2e8f0}}
  *{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;background:var(--bg);color:var(--text);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
  .box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:28px;width:100%;max-width:400px}
  h1{font-size:20px;margin-bottom:4px}p.sub{font-size:13px;color:var(--muted);margin-bottom:18px}
  label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:5px}
  .lbl-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:5px}
  .lbl-row label{margin-bottom:0}
  .link{color:var(--accent);font-size:12px;text-decoration:none;font-weight:500;cursor:pointer;background:none;border:none;padding:0;width:auto}
  .link:hover{text-decoration:underline}
  input{width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:14px;margin-bottom:14px}
  button.primary{width:100%;padding:10px;border:none;border-radius:8px;background:var(--accent);color:#fff;font-size:14px;font-weight:600;cursor:pointer}
  button.primary:disabled{opacity:.45;cursor:not-allowed}
  button.secondary{width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:transparent;color:var(--text);font-size:13.5px;font-weight:600;cursor:pointer}
  button.secondary:hover{background:var(--surface2)}
  .divider{display:flex;align-items:center;gap:10px;margin:16px 0;color:var(--muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.06em}
  .divider::before,.divider::after{content:'';flex:1;height:1px;background:var(--border)}
  .err{background:rgba(239,68,68,.15);border:1px solid rgba(239,68,68,.4);color:#f87171;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;line-height:1.45}
  .ok{background:rgba(16,185,129,.14);border:1px solid rgba(16,185,129,.4);color:#34d399;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;line-height:1.45}
  .ch-box{background:rgba(59,130,246,.08);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:14px}
  .ch-box input{margin-bottom:0}
  .hidden{display:none}
</style></head><body><div class="box">
<h1>${escapeHtml(businessName)}</h1><p class="sub">${escapeHtml(subtitle)}</p>
${bodyHtml}
</div>${scriptHtml}</body></html>`;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateUrlSafeToken(byteLen = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  return uint8ToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function resolveAuthEmailTarget(
  emailRaw: string,
  purpose: 'magic_login' | 'password_reset',
  env: AppEnv
): Promise<{ email: string; username: string; role: AppRole; isAdminEmail: boolean; deliverDirectInStaging: boolean } | null> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const cs = await getCompanySettings(env.DB, env);
  const adminEmails = new Set(
    [cs.billing_email, env.SENDER_EMAIL, env.STAGING_TEST_EMAIL]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const member = await env.DB.prepare(
    "SELECT email, name, role FROM team_members WHERE LOWER(TRIM(email)) = ? AND status = 'active' AND role != 'candidate'"
  )
    .bind(email)
    .first<{ email: string; name: string; role: string }>();

  if (member) {
    const role = normalizeRole(member.role);
    const isAdmin = role === 'admin';
    return {
      email: member.email.trim().toLowerCase(),
      username: member.email.trim().toLowerCase(),
      role,
      isAdminEmail: isAdmin,
      deliverDirectInStaging: isAdmin || adminEmails.has(email),
    };
  }
  if (adminEmails.has(email)) {
    return { email, username: 'admin', role: 'admin', isAdminEmail: true, deliverDirectInStaging: true };
  }
  return null;
}

async function sendAuthEmailViaBrevo(
  env: AppEnv,
  opts: { toEmail: string; subject: string; htmlContent: string; textContent: string }
): Promise<boolean> {
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return false;
  const cs = await getCompanySettings(env.DB, env);
  const senderEmail = env.SENDER_EMAIL || cs.billing_email || 'info@bootstrapdigitalgroup.com';
  const senderName = env.SENDER_NAME || cs.company_name || 'Bootstrap Digital Group';
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: opts.toEmail }],
      subject: opts.subject,
      htmlContent: opts.htmlContent,
      textContent: opts.textContent,
    }),
  });
  return res.ok;
}

// Public login & logout routes
app.get('/login', async (c) => {
  const err = c.req.query('err') || '';
  const sent = c.req.query('sent') || '';
  const mode = c.req.query('mode') || 'password';
  const nextPath = safeNextPath(c.req.query('next'));
  const cs = await getCompanySettings(c.env.DB, c.env);
  const businessName = cs.company_name;
  const appName = cs.tagline || 'Cakeboot v2.0 by BDG';
  const { fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const rateSecret = fallback || sessionSecret;
  const rateKey = await getAuthRateKey(c.req.raw, rateSecret);
  const state = await getAuthAttemptState(c.env.DB, rateKey);
  const needChallenge = Boolean(rateSecret) && state.failed_count >= 2;
  const challenge = needChallenge ? await createLoginChallenge(rateSecret) : null;

  let banner = '';
  if (sent === 'magic') {
    banner = `<div class="ok">If that email matches an authorized account, a 15-minute single-use sign-in link has been sent. Check your inbox!</div>`;
  } else if (sent === 'reset') {
    banner = `<div class="ok">If that email matches an admin account, a 15-minute password reset link has been sent. Check your inbox!</div>`;
  } else if (err === 'ratelimit') {
    banner = `<div class="err">Too many email requests. Please wait 15 minutes before requesting another link.</div>`;
  } else if (err === 'token') {
    banner = `<div class="err">That sign-in or reset link is invalid, expired, or has already been used. Request a fresh link below.</div>`;
  } else if (state.wait_sec > 0) {
    banner = `<div class="err" id="lock-banner">Too many failed attempts (${state.failed_count}). Please wait <strong id="lock-cd">${state.wait_sec}</strong>s before trying again.</div>`;
  } else if (err === 'challenge') {
    banner = `<div class="err">Incorrect security check answer. Please try again.</div>`;
  } else if (err === '1') {
    const rem = Math.max(0, 3 - state.failed_count);
    const extra = rem > 0 ? ` (${rem} attempt${rem === 1 ? '' : 's'} left before temporary lockout)` : '';
    banner = `<div class="err">Invalid username or password.${extra}</div>`;
  }

  const stagingBanner =
    c.env.STAGING_MODE === 'true'
      ? `<div style="background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.45);color:#f59e0b;padding:10px 12px;border-radius:8px;font-size:12px;margin-bottom:14px;line-height:1.45"><strong>STAGING ENVIRONMENT</strong> — Isolated demo data only. All outbound emails are redirected strictly to <code>${escapeHtml(c.env.STAGING_TEST_EMAIL || 'staging test inbox')}</code>.</div>`
      : '';

  const bodyHtml = `${stagingBanner}${banner}
<div id="pane-password"${mode !== 'password' ? ' class="hidden"' : ''}>
  <form method="POST" action="/login">
    <input type="hidden" name="next" value="${escapeHtml(nextPath)}"/>
    <label for="u">Username or Email</label><input id="u" name="username" placeholder="admin or you@company.com" required autocomplete="username"/>
    <div class="lbl-row">
      <label for="p">Password</label>
      <button type="button" class="link" data-pane="reset">Forgot password?</button>
    </div>
    <input id="p" name="password" type="password" required autocomplete="current-password" autofocus/>
    ${
      challenge
        ? `<div class="ch-box">
             <label for="ch">${escapeHtml(challenge.question)}</label>
             <input type="hidden" name="ch_token" value="${escapeHtml(challenge.token)}"/>
             <input id="ch" name="ch_answer" inputmode="numeric" required placeholder="Enter number" autocomplete="off"/>
           </div>`
        : ''
    }
    <button type="submit" class="primary" id="submit-btn"${state.wait_sec > 0 ? ' disabled' : ''}>${state.wait_sec > 0 ? `Locked (${state.wait_sec}s)` : 'Sign In'}</button>
  </form>
  <div class="divider">or</div>
  <button type="button" class="secondary" data-pane="magic">Sign in with Email Link</button>
</div>

<div id="pane-magic"${mode !== 'magic' ? ' class="hidden"' : ''}>
  <form method="POST" action="/auth/request-link">
    <input type="hidden" name="purpose" value="magic_login"/>
    <input type="hidden" name="next" value="${escapeHtml(nextPath)}"/>
    <label for="m-email">Work Email Address</label>
    <input id="m-email" name="email" type="email" required placeholder="you@company.com" autocomplete="email"/>
    <button type="submit" class="primary">Send One-Time Sign-In Link</button>
  </form>
  <div style="text-align:center;margin-top:14px">
    <button type="button" class="link" data-pane="password">&larr; Back to password sign in</button>
  </div>
</div>

<div id="pane-reset"${mode !== 'reset' ? ' class="hidden"' : ''}>
  <form method="POST" action="/auth/request-link">
    <input type="hidden" name="purpose" value="password_reset"/>
    <label for="r-email">Work Email Address</label>
    <input id="r-email" name="email" type="email" required placeholder="you@company.com" autocomplete="email"/>
    <button type="submit" class="primary">Send Password Reset Link</button>
  </form>
  <div style="text-align:center;margin-top:14px">
    <button type="button" class="link" data-pane="password">&larr; Back to password sign in</button>
  </div>
</div>`;

  const nonce = c.get('cspNonce');
  const scriptHtml = `<script nonce="${nonce}">
function switchPane(name) {
  ['password','magic','reset'].forEach(p => {
    const el = document.getElementById('pane-' + p);
    if (el) el.classList.toggle('hidden', p !== name);
  });
  const focusId = name === 'magic' ? 'm-email' : name === 'reset' ? 'r-email' : 'p';
  const f = document.getElementById(focusId);
  if (f) f.focus();
}
document.querySelectorAll('[data-pane]').forEach(btn => {
  btn.addEventListener('click', () => switchPane(btn.getAttribute('data-pane')));
});
${
  state.wait_sec > 0
    ? `(function(){
  let rem = ${state.wait_sec};
  const cd = document.getElementById('lock-cd');
  const btn = document.getElementById('submit-btn');
  const banner = document.getElementById('lock-banner');
  const t = setInterval(() => {
    rem--;
    if (rem <= 0) {
      clearInterval(t);
      if (btn) { btn.disabled = false; btn.textContent = 'Sign In'; }
      if (banner) banner.remove();
      return;
    }
    if (cd) cd.textContent = String(rem);
    if (btn) btn.textContent = 'Locked (' + rem + 's)';
  }, 1000);
})();`
    : ''
}
</script>`;

  return c.html(authPageShell(`Sign In — ${appName}`, businessName, `${appName} · Sign In`, bodyHtml, scriptHtml), 200, {
    'Cache-Control': 'no-store',
  });
});

app.post('/auth/request-link', async (c) => {
  const form = await c.req.parseBody();
  const purpose = String(form.purpose || '') === 'password_reset' ? 'password_reset' : 'magic_login';
  const email = String(form.email || '').trim().toLowerCase();
  const nextPath = safeNextPath(String(form.next || '/'));

  const { fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const ipKey = `emailreq:${await getAuthRateKey(c.req.raw, fallback || sessionSecret)}`;
  const now = Math.floor(Date.now() / 1000);
  // Opportunistic cleanup of expired auth tokens (>24h past expiry)
  await c.env.DB.prepare('DELETE FROM auth_tokens WHERE expires_at < ?').bind(now - 86400).run();
  const rl = await c.env.DB.prepare('SELECT failed_count, last_attempt_at FROM auth_attempts WHERE key = ?')
    .bind(ipKey)
    .first<{ failed_count: number; last_attempt_at: number }>();
  const recentCount = rl && now - Number(rl.last_attempt_at || 0) < 900 ? Number(rl.failed_count || 0) : 0;
  if (recentCount >= 3) {
    return c.redirect(`/login?err=ratelimit&mode=${purpose === 'password_reset' ? 'reset' : 'magic'}`);
  }
  await c.env.DB.prepare(
    `INSERT INTO auth_attempts (key, failed_count, locked_until, last_attempt_at) VALUES (?, ?, 0, ?)
     ON CONFLICT(key) DO UPDATE SET failed_count = excluded.failed_count, last_attempt_at = excluded.last_attempt_at`
  )
    .bind(ipKey, recentCount + 1, now)
    .run();

  const target = await resolveAuthEmailTarget(email, purpose, c.env);
  if (target) {
    const rawToken = generateUrlSafeToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = now + 900; // 15 minutes
    await c.env.DB.prepare(
      `INSERT INTO auth_tokens (token_hash, purpose, email, username, role, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(tokenHash, purpose, target.email, target.username, target.role, expiresAt, now)
      .run();

    const origin = new URL(c.req.url).origin;
    const cs = await getCompanySettings(c.env.DB, c.env);
    const isStagingNonAdmin = c.env.STAGING_MODE === 'true' && !target.deliverDirectInStaging && Boolean(c.env.STAGING_TEST_EMAIL);
    const deliverTo = isStagingNonAdmin ? String(c.env.STAGING_TEST_EMAIL) : target.email;
    const stagingPrefix = isStagingNonAdmin ? `[STAGING for ${target.email}] ` : '';

    if (purpose === 'magic_login') {
      const link = `${origin}/auth/verify?token=${encodeURIComponent(rawToken)}${nextPath !== '/' ? `&next=${encodeURIComponent(nextPath)}` : ''}`;
      await sendAuthEmailViaBrevo(c.env, {
        toEmail: deliverTo,
        subject: `${stagingPrefix}Your one-time sign-in link — ${cs.company_name}`,
        textContent: `Click to sign in to ${cs.company_name} (${cs.tagline}):\n\n${link}\n\nThis single-use link expires in 15 minutes. If you did not request it, you can safely ignore this email.`,
        htmlContent: `<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a">
          <h2 style="margin:0 0 8px">${escapeHtml(cs.company_name)}</h2>
          <p style="color:#475569;font-size:14px;margin:0 0 18px">Sign in to ${escapeHtml(cs.tagline)} as <strong>${escapeHtml(target.username)}</strong> (${escapeHtml(target.role)}):</p>
          <p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">Sign In Now</a></p>
          <p style="color:#64748b;font-size:12px;line-height:1.5">This single-use link expires in <strong>15 minutes</strong>. If you did not request it, you can safely ignore this email.</p>
        </div>`,
      });
      await logAudit(c.env.DB, c.req.raw, c.env, { actor: target.username, role: target.role, action: 'auth.magic_link_sent', target: target.email });
    } else {
      const link = `${origin}/auth/reset?token=${encodeURIComponent(rawToken)}`;
      await sendAuthEmailViaBrevo(c.env, {
        toEmail: deliverTo,
        subject: `${stagingPrefix}Reset your admin password — ${cs.company_name}`,
        textContent: `Reset your ${cs.company_name} admin password:\n\n${link}\n\nThis single-use link expires in 15 minutes. If you did not request a password reset, ignore this email.`,
        htmlContent: `<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a">
          <h2 style="margin:0 0 8px">${escapeHtml(cs.company_name)}</h2>
          <p style="color:#475569;font-size:14px;margin:0 0 18px">A password reset was requested for your admin account. Click below to choose a new password:</p>
          <p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">Reset Password</a></p>
          <p style="color:#64748b;font-size:12px;line-height:1.5">This single-use link expires in <strong>15 minutes</strong> and will sign out all other active sessions once completed.</p>
        </div>`,
      });
      await logAudit(c.env.DB, c.req.raw, c.env, { actor: 'admin', role: 'admin', action: 'auth.password_reset_sent', target: target.email });
    }
  }

  return c.redirect(`/login?sent=${purpose === 'password_reset' ? 'reset' : 'magic'}&mode=${purpose === 'password_reset' ? 'reset' : 'magic'}`);
});

// Magic link confirmation page (POST consumes token so email link-scanners cannot burn single-use tokens)
app.get('/auth/verify', async (c) => {
  const token = String(c.req.query('token') || '').trim();
  const nextPath = safeNextPath(c.req.query('next'));
  if (!token) return c.redirect('/login?err=token');
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await c.env.DB.prepare(
    "SELECT email, username, role, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'magic_login'"
  )
    .bind(tokenHash)
    .first<{ email: string; username: string; role: string; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at !== null || row.expires_at < now) {
    return c.redirect('/login?err=token');
  }
  const cs = await getCompanySettings(c.env.DB, c.env);
  const bodyHtml = `<p style="font-size:13.5px;color:var(--muted);margin-bottom:18px;line-height:1.5">Signing in as <strong style="color:var(--text)">${escapeHtml(row.username)}</strong> (${escapeHtml(row.role)}).</p>
<form method="POST" action="/auth/verify">
  <input type="hidden" name="token" value="${escapeHtml(token)}"/>
  <input type="hidden" name="next" value="${escapeHtml(nextPath)}"/>
  <button type="submit" class="primary">Complete Sign-In</button>
</form>`;
  return c.html(authPageShell(`Verify Sign-In — ${cs.company_name}`, cs.company_name, `${cs.tagline} · Email Sign-In`, bodyHtml), 200, {
    'Cache-Control': 'no-store',
  });
});

app.post('/auth/verify', async (c) => {
  const form = await c.req.parseBody();
  const token = String(form.token || '').trim();
  const nextPath = safeNextPath(String(form.next || '/'));
  if (!token) return c.redirect('/login?err=token');
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await c.env.DB.prepare(
    "SELECT email, username, role, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'magic_login'"
  )
    .bind(tokenHash)
    .first<{ email: string; username: string; role: string; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at !== null || row.expires_at < now) {
    return c.redirect('/login?err=token');
  }
  const upd = await c.env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
    .bind(now, tokenHash)
    .run();
  if (upd.meta.changes === 0) return c.redirect('/login?err=token');

  const { fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const rateKey = await getAuthRateKey(c.req.raw, fallback || sessionSecret);
  await c.env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(rateKey).run();

  const cs = await getCompanySettings(c.env.DB, c.env);
  const maxAge = cs.session_ttl_days * 86400;
  const role = normalizeRole(row.role);
  const sessToken = await signSession(sessionSecret, `${row.username}:${role}:${Date.now()}:magic`);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: row.username, role, action: 'auth.magic_link_login', target: row.email });
  const headers = new Headers({ Location: nextPath, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', `bdg_session=${encodeURIComponent(sessToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  headers.append('Set-Cookie', 'bdg_preview_role=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'bdg_logged_out=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers });
});

app.get('/auth/reset', async (c) => {
  const token = String(c.req.query('token') || '').trim();
  const err = c.req.query('err') || '';
  if (!token) return c.redirect('/login?err=token');
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await c.env.DB.prepare(
    "SELECT email, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'password_reset'"
  )
    .bind(tokenHash)
    .first<{ email: string; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at !== null || row.expires_at < now) {
    return c.redirect('/login?err=token');
  }
  const cs = await getCompanySettings(c.env.DB, c.env);
  const errHtml =
    err === 'short'
      ? '<div class="err">Password must be at least 10 characters long.</div>'
      : err === 'mismatch'
        ? '<div class="err">Passwords do not match.</div>'
        : '';
  const bodyHtml = `${errHtml}
<form method="POST" action="/auth/reset">
  <input type="hidden" name="token" value="${escapeHtml(token)}"/>
  <label for="np">New Admin Password (min 10 chars)</label>
  <input id="np" name="new_password" type="password" minlength="10" required autocomplete="new-password" autofocus/>
  <label for="cp">Confirm New Password</label>
  <input id="cp" name="confirm_password" type="password" minlength="10" required autocomplete="new-password"/>
  <button type="submit" class="primary">Set New Password &amp; Sign In</button>
</form>`;
  return c.html(authPageShell(`Reset Password — ${cs.company_name}`, cs.company_name, `${cs.tagline} · Set New Admin Password`, bodyHtml), 200, {
    'Cache-Control': 'no-store',
  });
});

app.post('/auth/reset', async (c) => {
  const form = await c.req.parseBody();
  const token = String(form.token || '').trim();
  const newPw = String(form.new_password || '');
  const confirmPw = String(form.confirm_password || '');
  if (!token) return c.redirect('/login?err=token');
  if (newPw.length < 10) return c.redirect(`/auth/reset?token=${encodeURIComponent(token)}&err=short`);
  if (newPw !== confirmPw) return c.redirect(`/auth/reset?token=${encodeURIComponent(token)}&err=mismatch`);

  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await c.env.DB.prepare(
    "SELECT email, username, role, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'password_reset'"
  )
    .bind(tokenHash)
    .first<{ email: string; username: string; role: string; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at !== null || row.expires_at < now) {
    return c.redirect('/login?err=token');
  }
  const upd = await c.env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
    .bind(now, tokenHash)
    .run();
  if (upd.meta.changes === 0) return c.redirect('/login?err=token');

  const newHash = await hashPasswordPbkdf2(newPw);
  const targetRole = normalizeRole(row.role);
  if (row.username.includes('@')) {
    await c.env.DB.prepare('UPDATE team_members SET password_hash = ? WHERE LOWER(TRIM(email)) = ?')
      .bind(newHash, row.username.toLowerCase())
      .run();
  }
  if (row.username === 'admin' || targetRole === 'admin') {
    await c.env.DB.prepare("UPDATE company_settings SET admin_password_hash = ?, updated_at = datetime('now') WHERE id = 1")
      .bind(newHash)
      .run();
    if (row.username === 'admin') {
      await c.env.DB.prepare("UPDATE team_members SET password_hash = ? WHERE role = 'admin' AND status = 'active'")
        .bind(newHash)
        .run();
    }
  }

  const { fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const rateKey = await getAuthRateKey(c.req.raw, fallback || sessionSecret);
  await c.env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(rateKey).run();

  const cs = await getCompanySettings(c.env.DB, c.env);
  const maxAge = cs.session_ttl_days * 86400;
  const sessToken = await signSession(sessionSecret, `${row.username}:${targetRole}:${Date.now()}:pw`);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: row.username, role: targetRole, action: 'auth.password_reset_complete', target: row.email });
  const headers = new Headers({ Location: '/overview', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', `bdg_session=${encodeURIComponent(sessToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  headers.append('Set-Cookie', 'bdg_preview_role=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'bdg_logged_out=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers });
});

async function hashPasswordPbkdf2(password: string): Promise<string> {
  const iterations = 100000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, keyMat, 256);
  return `pbkdf2_sha256$${iterations}$${uint8ToBase64(salt)}$${uint8ToBase64(new Uint8Array(bits))}`;
}

async function verifyPasswordPbkdf2(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!iterations || iterations < 10000 || iterations > 200000) return false;
  const salt = Uint8Array.from(atob(parts[2]), (ch) => ch.charCodeAt(0));
  const expectedB64 = parts[3];
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, keyMat, 256);
  const actualB64 = uint8ToBase64(new Uint8Array(bits));
  return timingSafeMatch(actualB64, expectedB64);
}

async function getAdminAuthSecrets(db: D1Database, env: AppEnv): Promise<{ hash: string; fallback: string; sessionSecret: string }> {
  const fallback = env.ADMIN_PASSWORD?.trim() || '';
  const row = await db.prepare('SELECT admin_password_hash FROM company_settings WHERE id = 1').first<{ admin_password_hash?: string }>();
  const hash = (row?.admin_password_hash || '').trim();
  const base = fallback || env.VAULT_ENCRYPTION_KEY?.trim() || '';
  const sessionSecret = hash ? `${base}:${hash.slice(-20)}` : base;
  return { hash, fallback, sessionSecret };
}

async function verifyAdminPassword(candidate: string, db: D1Database, env: AppEnv): Promise<boolean> {
  if (!candidate) return false;
  const { hash, fallback } = await getAdminAuthSecrets(db, env);
  if (hash) return verifyPasswordPbkdf2(candidate, hash);
  if (fallback) return timingSafeMatch(candidate, fallback);
  return false;
}

app.post('/login', async (c) => {
  const { hash, fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const form = await c.req.parseBody();
  const nextPath = safeNextPath(String(form.next || '/'));
  const nextQs = nextPath !== '/' ? `&next=${encodeURIComponent(nextPath)}` : '';
  if (!hash && !fallback) return c.redirect(nextPath);

  const rateSecret = fallback || sessionSecret;
  const rateKey = await getAuthRateKey(c.req.raw, rateSecret);
  const state = await getAuthAttemptState(c.env.DB, rateKey);
  if (state.wait_sec > 0) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `/login?locked=1${nextQs}`,
        'Retry-After': String(state.wait_sec),
        'Cache-Control': 'no-store',
      },
    });
  }

  // Enforce signed challenge after 2+ failed attempts
  if (state.failed_count >= 2) {
    const chToken = String(form.ch_token || '');
    const chAnswer = String(form.ch_answer || '');
    const chOk = await verifyLoginChallenge(rateSecret, chToken, chAnswer);
    if (!chOk) {
      await new Promise((r) => setTimeout(r, 450));
      await recordAuthFailure(c.env.DB, rateKey);
      return c.redirect(`/login?err=challenge${nextQs}`);
    }
  }

  const user = String(form.username || '').trim().toLowerCase();
  const pass = String(form.password || '');
  let loginOk = false;
  let loginUsername = 'admin';
  let loginRole: AppRole = 'admin';

  if (user === 'admin') {
    loginOk = await verifyAdminPassword(pass, c.env.DB, c.env);
  } else if (user.includes('@')) {
    const member = await c.env.DB.prepare(
      "SELECT email, role, password_hash FROM team_members WHERE LOWER(TRIM(email)) = ? AND status = 'active' AND role != 'candidate'"
    )
      .bind(user)
      .first<{ email: string; role: string; password_hash?: string }>();
    if (member) {
      const mRole = normalizeRole(member.role);
      const mHash = (member.password_hash || '').trim();
      if (mHash) {
        loginOk = await verifyPasswordPbkdf2(pass, mHash);
      } else if (mRole === 'admin') {
        loginOk = await verifyAdminPassword(pass, c.env.DB, c.env);
      }
      if (loginOk) {
        loginUsername = member.email.trim().toLowerCase();
        loginRole = mRole;
      }
    }
  }

  if (loginOk) {
    const cs = await getCompanySettings(c.env.DB, c.env);
    if (loginRole === 'admin' && cs.admin_totp_enabled) {
      const pendingToken = await signSession(sessionSecret, `2fa:${loginUsername}:${Date.now()}`);
      await logAudit(c.env.DB, c.req.raw, c.env, { actor: loginUsername, role: 'admin', action: 'auth.login_2fa_challenge' });
      const headers = new Headers({ Location: `/login/2fa${nextPath !== '/' ? `?next=${encodeURIComponent(nextPath)}` : ''}`, 'Cache-Control': 'no-store' });
      headers.append('Set-Cookie', `bdg_2fa_pending=${encodeURIComponent(pendingToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=300`);
      return new Response(null, { status: 302, headers });
    }
    await c.env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(rateKey).run();
    const maxAge = cs.session_ttl_days * 86400;
    const token = await signSession(sessionSecret, `${loginUsername}:${loginRole}:${Date.now()}:pw`);
    await logAudit(c.env.DB, c.req.raw, c.env, { actor: loginUsername, role: loginRole, action: 'auth.login_success' });
    const headers = new Headers({ Location: nextPath, 'Cache-Control': 'no-store' });
    headers.append('Set-Cookie', `bdg_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
    headers.append('Set-Cookie', 'bdg_preview_role=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    headers.append('Set-Cookie', 'bdg_logged_out=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    return new Response(null, { status: 302, headers });
  }

  await new Promise((r) => setTimeout(r, 450));
  const failRes = await recordAuthFailure(c.env.DB, rateKey);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: user || 'unknown', role: 'unauthenticated', action: 'auth.login_failed', details: `attempt #${failRes.failed_count}` });
  return c.redirect(`/login?err=1${nextQs}`);
});

async function verifyPending2faCookie(cookieHeader: string, secret: string): Promise<string | null> {
  const m = cookieHeader.match(/(?:^|;\s*)bdg_2fa_pending=([^;]+)/);
  if (!m) return null;
  const val = decodeURIComponent(m[1]);
  const dot = val.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = val.slice(0, dot);
  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== '2fa' || !parts[1]) return null;
  const issued = Number(parts[2] || 0);
  if (!issued || Date.now() - issued > 300 * 1000) return null;
  const expected = await signSession(secret, payload);
  return timingSafeMatch(val, expected) ? parts[1] : null;
}

app.get('/login/2fa', async (c) => {
  const nextPath = safeNextPath(c.req.query('next'));
  const err = c.req.query('err') || '';
  const { sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const cookie = c.req.header('Cookie') || '';
  if (!sessionSecret || !(await verifyPending2faCookie(cookie, sessionSecret))) {
    return c.redirect('/login');
  }
  const cs = await getCompanySettings(c.env.DB, c.env);
  const errHtml = err === '1' ? '<div class="err">Invalid 6-digit authenticator code. Please try again.</div>' : '';
  const bodyHtml = `${errHtml}
<form method="POST" action="/login/2fa">
  <input type="hidden" name="next" value="${escapeHtml(nextPath)}"/>
  <label for="totp-code">Authenticator App Code (6 digits)</label>
  <input id="totp-code" name="code" inputmode="numeric" pattern="[0-9\\s]{6,8}" maxlength="8" required autocomplete="one-time-code" placeholder="000 000" autofocus/>
  <button type="submit" class="primary">Verify &amp; Sign In</button>
</form>
<div style="text-align:center;margin-top:14px">
  <a class="link" href="/login">&larr; Back to sign in</a>
</div>`;
  return c.html(authPageShell(`Two-Factor Verification — ${cs.company_name}`, cs.company_name, `${cs.tagline} · 2FA Verification`, bodyHtml), 200, {
    'Cache-Control': 'no-store',
  });
});

app.post('/login/2fa', async (c) => {
  const form = await c.req.parseBody();
  const nextPath = safeNextPath(String(form.next || '/'));
  const code = String(form.code || '').replace(/\s+/g, '');
  const { fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const cookie = c.req.header('Cookie') || '';
  const pendingUser = sessionSecret ? await verifyPending2faCookie(cookie, sessionSecret) : null;
  if (!pendingUser) {
    return c.redirect('/login');
  }
  const rateSecret = fallback || sessionSecret;
  const rateKey = await getAuthRateKey(c.req.raw, rateSecret);
  const state = await getAuthAttemptState(c.env.DB, rateKey);
  if (state.wait_sec > 0) return c.redirect('/login?locked=1');

  const row = await c.env.DB.prepare('SELECT admin_totp_secret_enc FROM company_settings WHERE id = 1').first<{ admin_totp_secret_enc?: string }>();
  const seed = row?.admin_totp_secret_enc ? await decryptVaultText(row.admin_totp_secret_enc, c.env) : '';
  if (seed && (await verifyTotpCode(seed, code))) {
    await c.env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(rateKey).run();
    const cs = await getCompanySettings(c.env.DB, c.env);
    const maxAge = cs.session_ttl_days * 86400;
    const token = await signSession(sessionSecret, `${pendingUser}:admin:${Date.now()}:pw`);
    await logAudit(c.env.DB, c.req.raw, c.env, { actor: pendingUser, role: 'admin', action: 'auth.login_2fa_success' });
    const headers = new Headers({ Location: nextPath, 'Cache-Control': 'no-store' });
    headers.append('Set-Cookie', `bdg_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
    headers.append('Set-Cookie', 'bdg_2fa_pending=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    headers.append('Set-Cookie', 'bdg_logged_out=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    return new Response(null, { status: 302, headers });
  }

  await new Promise((r) => setTimeout(r, 450));
  await recordAuthFailure(c.env.DB, rateKey);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: 'admin', role: 'unauthenticated', action: 'auth.login_2fa_failed' });
  return c.redirect(`/login/2fa?err=1${nextPath !== '/' ? `&next=${encodeURIComponent(nextPath)}` : ''}`);
});

// POST-only logout prevents cross-site logout CSRF; GET /logout shows a safe confirmation button
app.post('/logout', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'auth.logout' });
  const headers = new Headers({ Location: '/login', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', 'bdg_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'bdg_2fa_pending=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'bdg_preview_role=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'bdg_logged_out=1; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000');
  return new Response(null, { status: 302, headers });
});

app.get('/logout', async (c) => {
  const cs = await getCompanySettings(c.env.DB, c.env);
  const bodyHtml = `<p style="font-size:13.5px;color:var(--muted);margin-bottom:18px;line-height:1.5">Click below to sign out of your active session.</p>
<form method="POST" action="/logout">
  <button type="submit" class="primary">Confirm Sign Out</button>
</form>
<div style="text-align:center;margin-top:14px">
  <a class="link" href="/overview">&larr; Return to dashboard</a>
</div>`;
  return c.html(authPageShell(`Sign Out — ${cs.company_name}`, cs.company_name, `${cs.tagline} · Sign Out`, bodyHtml), 200, {
    'Cache-Control': 'no-store',
  });
});

// Protect UI & API when ADMIN_PASSWORD or API_TOKEN is configured (production edge safety)
app.use('*', async (c, next) => {
  if (
    c.req.path === '/api/health' ||
    c.req.path === '/login' ||
    c.req.path === '/login/2fa' ||
    c.req.path === '/logout' ||
    c.req.path === '/auth/request-link' ||
    c.req.path === '/auth/verify' ||
    c.req.path === '/auth/reset' ||
    c.req.path === '/favicon.svg' ||
    c.req.path === '/favicon.ico' ||
    /^\/i\/[A-Za-z0-9_-]{24,64}$/.test(c.req.path)
  ) {
    return next();
  }
  const { hash, fallback, sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const apiToken = c.env.API_TOKEN?.trim();
  if (!hash && !fallback && !apiToken) return next(); // local dev without auth secrets

  const auth = c.req.header('Authorization') || '';
  if (apiToken && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token && timingSafeMatch(token, apiToken)) return next();
  }
  if (sessionSecret) {
    const cookie = c.req.header('Cookie') || '';
    const cs = await getCompanySettings(c.env.DB, c.env);
    if (cookie && (await verifySessionCookie(cookie, sessionSecret, cs.session_ttl_days * 86400))) {
      // If session belongs to a team member email, verify they are still active in D1
      const parsed = parseSessionParts(cookie);
      if (parsed && parsed.username.includes('@')) {
        const activeMember = await c.env.DB.prepare(
          "SELECT id FROM team_members WHERE LOWER(TRIM(email)) = ? AND status = 'active' AND role != 'candidate'"
        )
          .bind(parsed.username.toLowerCase())
          .first<{ id: number }>();
        if (activeMember) return next();
      } else {
        return next();
      }
    }
    const loggedOut = /(?:^|;\s*)bdg_logged_out=1(?:;|$)/.test(cookie);
    if (!loggedOut && auth.startsWith('Basic ')) {
      try {
        const decoded = atob(auth.slice(6).trim());
        const idx = decoded.indexOf(':');
        const pass = idx >= 0 ? decoded.slice(idx + 1) : '';
        if (pass && (await verifyAdminPassword(pass, c.env.DB, c.env))) return next();
      } catch {
        // fall through
      }
    }
  }
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const target = safeNextPath(c.req.path);
  return c.redirect(target !== '/' ? `/login?next=${encodeURIComponent(target)}` : '/login');
});

// Enforce Role-Based Access Control across Finance (Director+), Admin (Vault, Settings, Team writes), and Operations writes (Director+)
app.use('*', async (c, next) => {
  const p = c.req.path;
  const m = c.req.method;

  const isAdminPage = p === '/vault' || p === '/settings';
  const isAdminApi =
    p === '/api/vault' ||
    p.startsWith('/api/vault/') ||
    p === '/api/settings' ||
    p === '/api/audit-logs' ||
    p.startsWith('/api/auth/totp/') ||
    (m === 'POST' && p.startsWith('/api/applicants/') && p.endsWith('/hire')) ||
    ((p === '/api/team' || p.startsWith('/api/team/')) && m !== 'GET');

  const isFinancePage = p === '/invoices' || p === '/ledger' || p === '/ecosystem';
  const isFinanceApi =
    p === '/api/invoices' ||
    p.startsWith('/api/invoices/') ||
    p === '/api/transactions' ||
    p.startsWith('/api/transactions/') ||
    p === '/api/ecosystem' ||
    p.startsWith('/api/ecosystem/');

  const isClientNotePost = m === 'POST' && /^\/api\/clients\/\d+\/notes$/.test(p);
  const isSiteHealthWebhook = m === 'PATCH' && p.startsWith('/api/sites/') && p.endsWith('/health');
  const isDirectorWriteApi =
    ((p === '/api/clients' || p.startsWith('/api/clients/')) && m !== 'GET' && !isClientNotePost) ||
    ((p === '/api/sites' || p.startsWith('/api/sites/')) && m !== 'GET' && !isSiteHealthWebhook) ||
    ((p === '/api/services' || p.startsWith('/api/services/')) && m !== 'GET') ||
    (m === 'DELETE' && (p.startsWith('/api/leads/') || p.startsWith('/api/inquiries/') || p.startsWith('/api/applicants/'))) ||
    (m === 'POST' && (p.endsWith('/send') || p.endsWith('/convert')) && p.startsWith('/api/leads/'));

  if (!isAdminPage && !isAdminApi && !isFinancePage && !isFinanceApi && !isDirectorWriteApi) return next();

  const ctx = await resolveRequestRole(c.req.raw, c.env);

  if (isAdminPage || isAdminApi) {
    if (ctx.effectiveRole !== 'admin') {
      if (isAdminApi) {
        return c.json({ error: 'Access denied: Admin role required.' }, 403);
      }
      return c.redirect('/overview?denied=admin');
    }
  }

  if (isFinancePage || isFinanceApi || isDirectorWriteApi) {
    if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) {
      if (isFinanceApi || isDirectorWriteApi) {
        return c.json({ error: 'Access denied: Director or Admin role required.' }, 403);
      }
      return c.redirect('/overview?denied=finance');
    }
  }

  return next();
});

// Self-service password change/reset for any authenticated user (skips current password after verified email-token sign-in or first-time setup)
app.post('/api/auth/change-password', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.authMethod === 'bearer') return c.json({ error: 'Sign in with a user session to change password' }, 403);
  const b = await c.req.json<{ current_password?: string; new_password?: string; confirm_password?: string }>();
  const cur = String(b.current_password || '');
  const nextPw = String(b.new_password || '');
  const confirm = String(b.confirm_password || '');

  const canSkipCurrent = ctx.authMethod === 'magic' || !ctx.hasPassword;
  if (!canSkipCurrent) {
    let curOk = false;
    if (ctx.username.includes('@')) {
      const m = await c.env.DB.prepare('SELECT password_hash FROM team_members WHERE LOWER(TRIM(email)) = ?')
        .bind(ctx.username.toLowerCase())
        .first<{ password_hash?: string }>();
      if (m?.password_hash) curOk = await verifyPasswordPbkdf2(cur, m.password_hash);
      else if (ctx.actualRole === 'admin') curOk = await verifyAdminPassword(cur, c.env.DB, c.env);
    } else {
      curOk = await verifyAdminPassword(cur, c.env.DB, c.env);
    }
    if (!curOk) {
      return c.json({ error: 'Current password is incorrect.' }, 400);
    }
  }
  if (nextPw.length < 10) {
    return c.json({ error: 'New password must be at least 10 characters long.' }, 400);
  }
  if (nextPw !== confirm) {
    return c.json({ error: 'New password and confirmation do not match.' }, 400);
  }

  const newHash = await hashPasswordPbkdf2(nextPw);
  if (ctx.username.includes('@')) {
    await c.env.DB.prepare('UPDATE team_members SET password_hash = ? WHERE LOWER(TRIM(email)) = ?')
      .bind(newHash, ctx.username.toLowerCase())
      .run();
  }
  if (ctx.username === 'admin' || ctx.actualRole === 'admin') {
    await c.env.DB.prepare("UPDATE company_settings SET admin_password_hash = ?, updated_at = datetime('now') WHERE id = 1")
      .bind(newHash)
      .run();
    if (ctx.username === 'admin') {
      await c.env.DB.prepare("UPDATE team_members SET password_hash = ? WHERE role = 'admin' AND status = 'active'")
        .bind(newHash)
        .run();
    }
  }

  const { sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const cs = await getCompanySettings(c.env.DB, c.env);
  const maxAge = cs.session_ttl_days * 86400;
  const newToken = await signSession(sessionSecret, `${ctx.username}:${ctx.actualRole}:${Date.now()}:pw`);
  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: canSkipCurrent ? 'auth.password_set_via_email_session' : 'auth.password_changed',
  });
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', `bdg_session=${encodeURIComponent(newToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  return new Response(JSON.stringify({ ok: true, rotatedAllSessions: ctx.actualRole === 'admin' }), { status: 200, headers });
});

// Admin-only TOTP 2FA setup / enable / disable
app.post('/api/auth/totp/setup', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.actualRole !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  const cs = await getCompanySettings(c.env.DB, c.env);
  const { sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const secret = generateBase32Secret(20);
  const issuer = encodeURIComponent(cs.company_name || 'Bootstrap Digital Group');
  const label = encodeURIComponent(`${cs.company_name || 'BDG'}:admin`);
  const otpauthUri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  const setupToken = await signSession(sessionSecret || 'totp-setup', `totpsetup:${secret}:${Date.now()}`);
  return c.json({ ok: true, secret, otpauthUri, setupToken });
});

app.post('/api/auth/totp/enable', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.actualRole !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  const b = await c.req.json<{ setupToken?: string; code?: string }>();
  const setupToken = String(b.setupToken || '').trim();
  const code = String(b.code || '').replace(/\s+/g, '');
  const { sessionSecret } = await getAdminAuthSecrets(c.env.DB, c.env);
  const dot = setupToken.lastIndexOf('.');
  if (dot <= 0) return c.json({ error: 'Invalid setup session. Click Set Up 2FA again.' }, 400);
  const payload = setupToken.slice(0, dot);
  const expected = await signSession(sessionSecret || 'totp-setup', payload);
  if (!timingSafeMatch(setupToken, expected)) return c.json({ error: 'Invalid setup token' }, 400);
  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== 'totpsetup') return c.json({ error: 'Invalid setup token' }, 400);
  const secret = parts[1];
  const issued = Number(parts[2] || 0);
  if (!issued || Date.now() - issued > 600 * 1000) return c.json({ error: 'Setup expired. Start again.' }, 400);

  if (!(await verifyTotpCode(secret, code))) {
    return c.json({ error: 'Code did not match. Check your authenticator app and try again.' }, 400);
  }

  const enc = await encryptVaultText(secret, c.env);
  await c.env.DB.prepare("UPDATE company_settings SET admin_totp_secret_enc = ?, admin_totp_enabled = 1, updated_at = datetime('now') WHERE id = 1")
    .bind(enc)
    .run();
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'auth.totp_enabled' });
  return c.json({ ok: true, adminTotpEnabled: true });
});

app.post('/api/auth/totp/disable', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.actualRole !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  const b = await c.req.json<{ password?: string }>();
  if (!(await verifyAdminPassword(String(b.password || ''), c.env.DB, c.env))) {
    return c.json({ error: 'Admin password is required to disable 2FA.' }, 400);
  }
  await c.env.DB.prepare("UPDATE company_settings SET admin_totp_secret_enc = '', admin_totp_enabled = 0, updated_at = datetime('now') WHERE id = 1").run();
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'auth.totp_disabled' });
  return c.json({ ok: true, adminTotpEnabled: false });
});

app.get('/api/audit-logs', async (c) => {
  const limit = Math.max(10, Math.min(250, Number(c.req.query('limit') || 60)));
  const action = (c.req.query('action') || '').trim();
  const where = action ? 'WHERE action LIKE ?' : '';
  const stmt = c.env.DB.prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ?`);
  const { results } = action ? await stmt.bind(`${action}%`, limit).all() : await stmt.bind(limit).all();
  return c.json({ logs: results || [] });
});

// Admin-only role preview switcher (lets Admin verify Partner/Director/Associate restrictions live)
app.post('/api/auth/preview-role', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.actualRole !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  const { role } = await c.req.json<{ role?: string }>();
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  if (role === 'director' || role === 'partner' || role === 'associate') {
    headers.append('Set-Cookie', `bdg_preview_role=${role}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`);
    return new Response(JSON.stringify({ ok: true, previewRole: role }), { status: 200, headers });
  }
  headers.append('Set-Cookie', 'bdg_preview_role=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(JSON.stringify({ ok: true, previewRole: null }), { status: 200, headers });
});

function timingSafeMatch(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.byteLength !== bb.byteLength) return false;
  return crypto.subtle.timingSafeEqual(ab, bb);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensureInvoiceShareToken(db: D1Database, invoiceId: number): Promise<string> {
  const row = await db.prepare('SELECT share_token FROM invoices WHERE id = ?').bind(invoiceId).first<{ share_token?: string | null }>();
  if (row?.share_token && row.share_token.trim().length >= 24) {
    return row.share_token.trim();
  }
  const token = generateUrlSafeToken(24);
  await db
    .prepare("UPDATE invoices SET share_token = ?, share_created_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .bind(token, invoiceId)
    .run();
  return token;
}

async function archiveInvoicePdf(
  db: D1Database,
  env: AppEnv,
  invoiceId: number,
  invoiceNo: string,
  pdfBytes: Uint8Array
): Promise<void> {
  const b64 = uint8ToBase64(pdfBytes);
  await db
    .prepare(
      `INSERT INTO invoice_pdfs (invoice_id, invoice_no, pdf_base64, size_bytes, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(invoice_id) DO UPDATE SET
         invoice_no = excluded.invoice_no,
         pdf_base64 = excluded.pdf_base64,
         size_bytes = excluded.size_bytes,
         updated_at = datetime('now')`
    )
    .bind(invoiceId, invoiceNo, b64, pdfBytes.byteLength)
    .run();
  if (env.FILES) {
    const key = `invoices/invoice-${invoiceNo}.pdf`;
    await env.FILES.put(key, pdfBytes, { httpMetadata: { contentType: 'application/pdf' } });
    await db.prepare('UPDATE invoices SET r2_pdf_key = ? WHERE id = ?').bind(key, invoiceId).run();
  }
}

async function refreshArchivedInvoicePdf(db: D1Database, env: AppEnv, invoiceId: number): Promise<void> {
  const row = await db
    .prepare(
      `SELECT i.*, c.name AS client_name, c.billing_email AS client_email, p.invoice_id AS has_archive
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       LEFT JOIN invoice_pdfs p ON p.invoice_id = i.id
       WHERE i.id = ? AND i.is_deleted = 0`
    )
    .bind(invoiceId)
    .first<PdfInvoiceRecord & { share_token?: string | null; has_archive?: number | null }>();
  if (!row || (!row.share_token && !row.has_archive)) return;
  const [{ results }, cs] = await Promise.all([
    db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC').bind(invoiceId).all<PdfInvoiceItem>(),
    getCompanySettings(db, env),
  ]);
  const pdfBytes = await generateInvoicePdf(row, results, cs);
  await archiveInvoicePdf(db, env, invoiceId, row.invoice_no, pdfBytes);
}

function parseEmailList(raw: string | undefined): Array<{ email: string }> {
  if (!raw) return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    .map((email) => ({ email }));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    // invalid URL
  }
  return '';
}

// Protect webhook / external mutation routes when API_TOKEN is configured
async function checkWebhookAuth(req: Request, env: AppEnv): Promise<boolean> {
  const expected = env.API_TOKEN?.trim();
  if (!expected) return true; // local dev without token configured
  const header = req.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return false;
  return timingSafeMatch(token, expected);
}

// === UI (SPA routes for every tab) ===
function getSessionUsername(cookieHeader: string): string {
  const m = cookieHeader.match(/(?:^|;\s*)bdg_session=([^;]+)/);
  if (!m) return 'admin';
  const val = decodeURIComponent(m[1]);
  const user = val.split(':')[0]?.trim();
  return user || 'admin';
}

const buildDashboardHtml = async (env: AppEnv, req: Request, cspNonce: string) => {
  const [cs, ctx] = await Promise.all([getCompanySettings(env.DB, env), resolveRequestRole(req, env)]);
  const displayUser =
    ctx.username === 'admin' && cs.admin_display_name && cs.admin_display_name.toLowerCase() !== 'admin'
      ? cs.admin_display_name
      : ctx.displayName;
  return renderDashboardHtml({
    businessName: cs.company_name,
    appName: cs.tagline || 'Cakeboot v2.0 by BDG',
    username: displayUser,
    role: ctx.effectiveRole,
    actualRole: ctx.actualRole,
    isPreview: ctx.isPreview,
    avatarUrl: cs.admin_avatar_url || env.USER_AVATAR_URL || '',
    stagingMode: env.STAGING_MODE === 'true',
    stagingTestEmail: env.STAGING_TEST_EMAIL || 'test@example.com',
    cspNonce,
    canResetPasswordDirect: ctx.authMethod === 'magic' || !ctx.hasPassword,
    authMethod: ctx.authMethod,
    defaultInvoiceNote: cs.invoice_footer || '',
  });
};

app.get('/', async (c) => c.html(await buildDashboardHtml(c.env, c.req.raw, c.get('cspNonce'))));
for (const route of APP_ROUTES) {
  app.get(`/${route}`, async (c) => c.html(await buildDashboardHtml(c.env, c.req.raw, c.get('cspNonce'))));
}

app.get('/api/health', async (c) => {
  return c.json({ ok: true, service: 'bdg-hub', timestamp: new Date().toISOString() });
});

// === Dashboard KPIs ===
app.get('/api/dashboard', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const canViewFinance = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director;
  const year = c.req.query('year') || '2026';
  const dateLike = year === 'all' ? '%' : `${year}-%`;
  const [rev, exp, contractor, unpaid, billable, siteStats, upcoming, byCat, yearsRes] = await Promise.all([
    c.env.DB.prepare("SELECT COALESCE(SUM(amount),0) as total, COUNT(*) as cnt FROM transactions WHERE type='revenue' AND tx_date LIKE ?")
      .bind(dateLike)
      .first<{ total: number; cnt: number }>(),
    c.env.DB.prepare("SELECT COALESCE(SUM(amount),0) as total, COUNT(*) as cnt FROM transactions WHERE type='expense' AND tx_date LIKE ?")
      .bind(dateLike)
      .first<{ total: number; cnt: number }>(),
    c.env.DB.prepare("SELECT COALESCE(SUM(amount),0) as total FROM transactions WHERE type='expense' AND category='contractor' AND tx_date LIKE ?")
      .bind(dateLike)
      .first<{ total: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(payable_amount),0) as total FROM invoices WHERE status IN ('unpaid','closed','invoiced') AND is_deleted=0")
      .first<{ cnt: number; total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as cnt, COALESCE(SUM(amount),0) as total FROM transactions WHERE is_billable=1 AND billed_invoice_id IS NULL')
      .first<{ cnt: number; total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as total, SUM(CASE WHEN cdn_provider="cloudflare" THEN 1 ELSE 0 END) as cf_cdn, SUM(CASE WHEN uptime_status="down" THEN 1 ELSE 0 END) as down FROM sites')
      .first<{ total: number; cf_cdn: number; down: number }>(),
    c.env.DB.prepare("SELECT id, name, billing_cadence, recurring_amount, next_billing_date, payment_method, status FROM clients WHERE status IN ('active','retiring') AND next_billing_date IS NOT NULL ORDER BY next_billing_date ASC LIMIT 8")
      .all(),
    c.env.DB.prepare("SELECT category, ROUND(SUM(amount),2) as total, COUNT(*) as cnt FROM transactions WHERE type='expense' AND tx_date LIKE ? GROUP BY category ORDER BY total DESC")
      .bind(dateLike)
      .all(),
    c.env.DB.prepare("SELECT DISTINCT substr(tx_date, 1, 4) AS y FROM transactions WHERE length(tx_date) >= 4 ORDER BY y DESC").all(),
  ]);

  const revenue = Number((rev?.total ?? 0).toFixed(2));
  const expenses = Number((exp?.total ?? 0).toFixed(2));
  const net = Number((revenue - expenses).toFixed(2));
  const marginPct = revenue > 0 ? Number(((net / revenue) * 100).toFixed(2)) : 0;

  return c.json({
    year,
    canViewFinance,
    availableYears: canViewFinance ? (yearsRes.results || []).map((r: Record<string, unknown>) => String(r.y)) : [],
    kpis: {
      revenue: canViewFinance ? revenue : 0,
      revenueCount: canViewFinance ? (rev?.cnt ?? 0) : 0,
      expenses: canViewFinance ? expenses : 0,
      expenseCount: canViewFinance ? (exp?.cnt ?? 0) : 0,
      net: canViewFinance ? net : 0,
      marginPct: canViewFinance ? marginPct : 0,
      contractorTotal: canViewFinance ? Number((contractor?.total ?? 0).toFixed(2)) : 0,
      unpaidCount: canViewFinance ? (unpaid?.cnt ?? 0) : 0,
      unpaidTotal: canViewFinance ? Number((unpaid?.total ?? 0).toFixed(2)) : 0,
      unbilledPassThroughCount: canViewFinance ? (billable?.cnt ?? 0) : 0,
      unbilledPassThroughTotal: canViewFinance ? Number((billable?.total ?? 0).toFixed(2)) : 0,
      sitesTotal: siteStats?.total ?? 0,
      sitesCloudflareCdn: siteStats?.cf_cdn ?? 0,
      sitesDown: siteStats?.down ?? 0,
    },
    upcomingBilling: canViewFinance ? upcoming.results : [],
    expensesByCategory: canViewFinance ? byCat.results : [],
  });
});

// === Clients ===
app.get('/api/clients', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const canViewFinance = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director;
  const isAdmin = ctx.effectiveRole === 'admin';
  const { results } = await c.env.DB.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM invoices i WHERE i.client_id = c.id AND i.is_deleted = 0) AS invoice_count,
      (SELECT COALESCE(SUM(i.payable_amount),0) FROM invoices i WHERE i.client_id = c.id AND i.is_deleted = 0 AND i.status IN ('unpaid','closed','invoiced')) AS open_balance,
      (SELECT COUNT(*) FROM sites s WHERE s.client_id = c.id) AS site_count,
      (SELECT COUNT(*) FROM domain_secrets ds WHERE ds.client_id = c.id) AS secret_count,
      (SELECT COUNT(*) FROM client_notes cn WHERE cn.client_id = c.id) AS note_count
    FROM clients c
    ORDER BY CASE c.status WHEN 'active' THEN 0 WHEN 'retiring' THEN 1 ELSE 2 END, c.name ASC
  `).all();
  const clients = (results || []).map((row: Record<string, unknown>) => ({
    ...row,
    ...(canViewFinance ? {} : { recurring_amount: 0, open_balance: 0, invoice_count: 0 }),
    ...(isAdmin ? {} : { secret_count: 0 }),
  }));
  return c.json({ clients, canViewFinance, isAdmin });
});

app.post('/api/clients', async (c) => {
  const body = await c.req.json<Record<string, unknown>>();
  const name = String(body.name || '').trim();
  if (!name) return c.json({ error: 'Client name is required' }, 400);
  const res = await c.env.DB.prepare(
    `INSERT INTO clients (name, status, billing_email, billing_cc, payment_method, billing_cadence, recurring_amount, next_billing_date, platform, vault_item_id, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      name,
      String(body.status || 'active'),
      String(body.billing_email || ''),
      String(body.billing_cc || ''),
      String(body.payment_method || 'ach'),
      String(body.billing_cadence || 'ad_hoc'),
      Number(body.recurring_amount || 0),
      body.next_billing_date ? String(body.next_billing_date) : null,
      String(body.platform || ''),
      String(body.vault_item_id || ''),
      String(body.notes || '')
    )
    .run();
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.patch('/api/clients/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  await c.env.DB.prepare(
    `UPDATE clients SET
      name = COALESCE(NULLIF(?, ''), name),
      status = COALESCE(?, status),
      billing_email = COALESCE(?, billing_email),
      billing_cc = COALESCE(?, billing_cc),
      payment_method = COALESCE(?, payment_method),
      billing_cadence = COALESCE(?, billing_cadence),
      recurring_amount = COALESCE(?, recurring_amount),
      next_billing_date = COALESCE(?, next_billing_date),
      platform = COALESCE(?, platform),
      notes = COALESCE(?, notes),
      updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      b.name !== undefined ? String(b.name).trim() : null,
      b.status ? String(b.status) : null,
      b.billing_email !== undefined ? String(b.billing_email) : null,
      b.billing_cc !== undefined ? String(b.billing_cc) : null,
      b.payment_method ? String(b.payment_method) : null,
      b.billing_cadence ? String(b.billing_cadence) : null,
      b.recurring_amount !== undefined ? Number(b.recurring_amount) : null,
      b.next_billing_date !== undefined ? (b.next_billing_date ? String(b.next_billing_date) : null) : null,
      b.platform !== undefined ? String(b.platform) : null,
      b.notes !== undefined ? String(b.notes) : null,
      id
    )
    .run();
  return c.json({ ok: true, id });
});

app.delete('/api/clients/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const invCnt = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM invoices WHERE client_id = ? AND is_deleted = 0')
    .bind(id)
    .first<{ cnt: number }>();
  if (Number(invCnt?.cnt || 0) > 0) {
    return c.json(
      { error: `This project has ${invCnt?.cnt} invoice(s). Archive it instead of deleting so invoice history stays intact.` },
      409
    );
  }
  const existing = await c.env.DB.prepare('SELECT name FROM clients WHERE id = ?').bind(id).first<{ name: string }>();
  await c.env.DB.prepare('UPDATE sites SET client_id = NULL WHERE client_id = ?').bind(id).run();
  await c.env.DB.prepare('UPDATE domain_secrets SET client_id = NULL WHERE client_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM client_notes WHERE client_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM clients WHERE id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'client.delete', target: existing?.name || `client#${id}` });
  return c.json({ ok: true, id });
});

// Project / Client Conversations & Notes
app.get('/api/clients/:id/notes', async (c) => {
  const id = Number(c.req.param('id'));
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM client_notes WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT 100'
  )
    .bind(id)
    .all();
  return c.json({ notes: results || [] });
});

app.post('/api/clients/:id/notes', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ body?: string }>();
  const body = String(b.body || '').trim();
  if (!body) return c.json({ error: 'Message cannot be empty' }, 400);
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const res = await c.env.DB.prepare(
    'INSERT INTO client_notes (client_id, author, author_role, body) VALUES (?, ?, ?, ?)'
  )
    .bind(id, ctx.displayName || ctx.username, ctx.effectiveRole, body)
    .run();
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.delete('/api/clients/:id/notes/:noteId', async (c) => {
  const id = Number(c.req.param('id'));
  const noteId = Number(c.req.param('noteId'));
  await c.env.DB.prepare('DELETE FROM client_notes WHERE id = ? AND client_id = ?').bind(noteId, id).run();
  return c.json({ ok: true, id: noteId });
});

// === Invoices ===
app.get('/api/invoices', async (c) => {
  const clientId = c.req.query('client_id') || 'all';
  const status = c.req.query('status') || 'all';
  const year = c.req.query('year') || 'all';
  const month = c.req.query('month') || 'all';

  const clauses = ['i.is_deleted = 0'];
  const binds: unknown[] = [];
  if (clientId && clientId !== 'all') {
    clauses.push('i.client_id = ?');
    binds.push(Number(clientId));
  }
  if (status && status !== 'all') {
    clauses.push('i.status = ?');
    binds.push(status);
  }
  if (year !== 'all' && month !== 'all') {
    clauses.push('i.invoice_date LIKE ?');
    binds.push(`${year}-${month.padStart(2, '0')}-%`);
  } else if (year !== 'all') {
    clauses.push('i.invoice_date LIKE ?');
    binds.push(`${year}-%`);
  } else if (month !== 'all') {
    clauses.push('substr(i.invoice_date, 6, 2) = ?');
    binds.push(month.padStart(2, '0'));
  }

  const where = clauses.join(' AND ');
  const [rowsRes, sumRes, yearsRes, clientsRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT i.*, c.name AS client_name, c.billing_email, c.billing_cc
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
      WHERE ${where}
      ORDER BY i.invoice_date DESC, i.id DESC
      LIMIT 400
    `)
      .bind(...binds)
      .all(),
    c.env.DB.prepare(`
      SELECT
        COALESCE(SUM(i.payable_amount), 0) AS total_billed,
        COALESCE(SUM(CASE WHEN i.status = 'paid' THEN i.payable_amount ELSE 0 END), 0) AS paid_total,
        SUM(CASE WHEN i.status = 'paid' THEN 1 ELSE 0 END) AS paid_count,
        COALESCE(SUM(CASE WHEN i.status IN ('unpaid','closed','invoiced') THEN i.payable_amount ELSE 0 END), 0) AS open_total,
        SUM(CASE WHEN i.status IN ('unpaid','closed','invoiced') THEN 1 ELSE 0 END) AS open_count,
        COUNT(*) AS cnt
      FROM invoices i
      WHERE ${where}
    `)
      .bind(...binds)
      .first<{
        total_billed: number;
        paid_total: number;
        paid_count: number;
        open_total: number;
        open_count: number;
        cnt: number;
      }>(),
    c.env.DB.prepare("SELECT DISTINCT substr(invoice_date, 1, 4) AS y FROM invoices WHERE is_deleted = 0 AND length(invoice_date) >= 4 ORDER BY y DESC").all(),
    c.env.DB.prepare('SELECT id, name FROM clients ORDER BY name ASC').all(),
  ]);

  return c.json({
    invoices: rowsRes.results || [],
    summary: {
      totalBilled: Number((sumRes?.total_billed ?? 0).toFixed(2)),
      paidTotal: Number((sumRes?.paid_total ?? 0).toFixed(2)),
      paidCount: Number(sumRes?.paid_count ?? 0),
      openTotal: Number((sumRes?.open_total ?? 0).toFixed(2)),
      openCount: Number(sumRes?.open_count ?? 0),
      count: Number(sumRes?.cnt ?? 0),
    },
    availableYears: (yearsRes.results || []).map((r: Record<string, unknown>) => String(r.y)),
    clients: clientsRes.results || [],
  });
});

app.get('/api/invoices/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const invoice = await c.env.DB.prepare(
    `SELECT i.*, c.name AS client_name, c.billing_email, c.billing_cc
     FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = ?`
  )
    .bind(id)
    .first();
  if (!invoice) return c.json({ error: 'Invoice not found' }, 404);
  const items = await c.env.DB.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC').bind(id).all();
  const logs = await c.env.DB.prepare('SELECT * FROM email_logs WHERE invoice_id = ? ORDER BY id DESC LIMIT 10').bind(id).all();
  return c.json({ invoice, items: items.results, emailLogs: logs.results });
});

app.post('/api/invoices', async (c) => {
  const body = await c.req.json<{
    client_id: number;
    invoice_date?: string;
    due_date?: string | null;
    billing_address?: string;
    tax_rate?: number;
    status?: string;
    remark?: string;
    items: Array<{ entry_date?: string; description: string; qty: number; unit_price: number; is_taxable?: number; source_transaction_id?: number }>;
  }>();

  if (!body.client_id || !Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: 'client_id and at least one line item are required' }, 400);
  }
  const invoiceDate = body.invoice_date || new Date().toISOString().slice(0, 10);
  const dueDate = body.due_date ? String(body.due_date) : null;
  const initStatus = body.status === 'closed' ? 'closed' : 'unpaid';
  const taxRate = Number(body.tax_rate || 0);
  let subtotal = 0;
  let taxAmount = 0;
  for (const item of body.items) {
    const lt = Number(item.qty || 1) * Number(item.unit_price || 0);
    subtotal += lt;
    if (item.is_taxable) taxAmount += (lt * taxRate) / 100;
  }
  subtotal = Number(subtotal.toFixed(2));
  taxAmount = Number(taxAmount.toFixed(2));
  const payable = Number((subtotal + taxAmount).toFixed(2));
  const cs = await getCompanySettings(c.env.DB, c.env);
  const prefix = (cs.invoice_prefix || 'BDG-').replace(/[^A-Za-z0-9_-]/g, '') || 'BDG-';
  const invoiceNo = `${prefix}${Date.now().toString().slice(-8)}`;

  const ins = await c.env.DB.prepare(
    `INSERT INTO invoices (client_id, invoice_no, invoice_date, due_date, billing_address, shipping_address, subtotal, tax_rate, tax_amount, payable_amount, status, remark)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      body.client_id,
      invoiceNo,
      invoiceDate,
      dueDate,
      body.billing_address || '',
      body.billing_address || '',
      subtotal,
      taxRate,
      taxAmount,
      payable,
      initStatus,
      body.remark || ''
    )
    .run();

  const invoiceId = Number(ins.meta.last_row_id);
  for (const item of body.items) {
    const lt = Number((Number(item.qty || 1) * Number(item.unit_price || 0)).toFixed(2));
    await c.env.DB.prepare(
      `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total, source_transaction_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        invoiceId,
        item.entry_date || invoiceDate,
        item.description,
        Number(item.qty || 1),
        Number(item.unit_price || 0),
        item.is_taxable ? 1 : 0,
        lt,
        item.source_transaction_id || null
      )
      .run();
    if (item.source_transaction_id) {
      await c.env.DB.prepare('UPDATE transactions SET billed_invoice_id = ? WHERE id = ?')
        .bind(invoiceId, item.source_transaction_id)
        .run();
    }
  }

  return c.json({ ok: true, id: invoiceId, invoice_no: invoiceNo, payable_amount: payable }, 201);
});

app.patch('/api/invoices/:id/status', async (c) => {
  const id = Number(c.req.param('id'));
  const { status, payment_ref, log_revenue } = await c.req.json<{ status: string; payment_ref?: string; log_revenue?: boolean }>();
  if (!['unpaid', 'closed', 'invoiced', 'paid'].includes(status)) {
    return c.json({ error: 'Invalid status. Allowed: unpaid, closed, invoiced, paid' }, 400);
  }
  const paidAt = status === 'paid' ? new Date().toISOString() : null;
  await c.env.DB.prepare(
    `UPDATE invoices SET status = ?, paid_at = COALESCE(?, paid_at), payment_ref = COALESCE(?, payment_ref), updated_at = datetime('now') WHERE id = ?`
  )
    .bind(status, paidAt, payment_ref ?? null, id)
    .run();

  if (status === 'paid' && log_revenue) {
    const inv = await c.env.DB.prepare(
      'SELECT i.invoice_no, i.payable_amount, i.client_id, c.name AS client_name FROM invoices i JOIN clients c ON c.id=i.client_id WHERE i.id=?'
    )
      .bind(id)
      .first<{ invoice_no: string; payable_amount: number; client_id: number; client_name: string }>();
    if (inv) {
      await c.env.DB.prepare(
        `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, invoice_id, payment_source, external_source_id)
         VALUES (?, 'revenue', 'client_payment', ?, ?, ?, ?, 'other', ?) ON CONFLICT(external_source_id) DO NOTHING`
      )
        .bind(
          new Date().toISOString().slice(0, 10),
          `${inv.client_name} — Invoice #${inv.invoice_no}`,
          inv.payable_amount,
          inv.client_id,
          id,
          `inv-paid-${inv.invoice_no}`
        )
        .run();
    }
  }
  await refreshArchivedInvoicePdf(c.env.DB, c.env, id);
  return c.json({ ok: true, id, status });
});

app.patch('/api/invoices/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{
    invoice_date?: string;
    due_date?: string | null;
    status?: string;
    tax_rate?: number;
    remark?: string;
    billing_address?: string;
    items?: Array<{ entry_date?: string; description: string; qty: number; unit_price: number; is_taxable?: number }>;
  }>();
  const existing = await c.env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND is_deleted = 0')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Invoice not found' }, 404);

  const invoiceDate = b.invoice_date !== undefined ? String(b.invoice_date) : String(existing.invoice_date);
  const dueDate = b.due_date !== undefined ? (b.due_date ? String(b.due_date) : null) : (existing.due_date ? String(existing.due_date) : null);
  const status = b.status && ['unpaid', 'closed', 'invoiced', 'paid'].includes(b.status) ? b.status : String(existing.status);
  const taxRate = b.tax_rate !== undefined ? Number(b.tax_rate) : Number(existing.tax_rate || 0);
  const remark = b.remark !== undefined ? String(b.remark).trim() : String(existing.remark || '');
  const billingAddress = b.billing_address !== undefined ? String(b.billing_address).trim() : String(existing.billing_address || '');

  let subtotal = Number(existing.subtotal || 0);
  let taxAmount = Number(existing.tax_amount || 0);
  let payable = Number(existing.payable_amount || 0);

  if (Array.isArray(b.items) && b.items.length > 0) {
    subtotal = 0;
    let taxableSub = 0;
    for (const it of b.items) {
      const lt = Number(it.qty || 0) * Number(it.unit_price || 0);
      subtotal += lt;
      if (it.is_taxable) taxableSub += lt;
    }
    subtotal = Number(subtotal.toFixed(2));
    taxAmount = Number(((taxableSub * taxRate) / 100).toFixed(2));
    payable = Number((subtotal + taxAmount).toFixed(2));

    await c.env.DB.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').bind(id).run();
    for (const it of b.items) {
      const qty = Number(it.qty || 0);
      const unit = Number(it.unit_price || 0);
      const lt = Number((qty * unit).toFixed(2));
      await c.env.DB.prepare(
        `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, it.entry_date || invoiceDate, String(it.description || '').trim(), qty, unit, it.is_taxable ? 1 : 0, lt)
        .run();
    }
  } else if (b.tax_rate !== undefined) {
    const { results: curItems } = await c.env.DB.prepare('SELECT line_total, is_taxable FROM invoice_items WHERE invoice_id = ?').bind(id).all();
    const taxableSub = (curItems || []).reduce((acc: number, it: Record<string, unknown>) => acc + (it.is_taxable ? Number(it.line_total || 0) : 0), 0);
    taxAmount = Number(((taxableSub * taxRate) / 100).toFixed(2));
    payable = Number((subtotal + taxAmount).toFixed(2));
  }

  await c.env.DB.prepare(
    `UPDATE invoices SET invoice_date = ?, due_date = ?, status = ?, tax_rate = ?, subtotal = ?, tax_amount = ?, payable_amount = ?, remark = ?, billing_address = ?, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(invoiceDate, dueDate, status, taxRate, subtotal, taxAmount, payable, remark, billingAddress, id)
    .run();
  await refreshArchivedInvoicePdf(c.env.DB, c.env, id);
  return c.json({ ok: true, id, payable_amount: payable });
});

app.delete('/api/invoices/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const inv = await c.env.DB.prepare('SELECT invoice_no FROM invoices WHERE id = ?').bind(id).first<{ invoice_no: string }>();
  await c.env.DB.prepare("UPDATE invoices SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?").bind(id).run();
  await c.env.DB.prepare('UPDATE transactions SET billed_invoice_id = NULL WHERE billed_invoice_id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'invoice.delete', target: inv?.invoice_no || `invoice#${id}` });
  return c.json({ ok: true, id });
});

app.get('/api/invoices/:id/pdf', async (c) => {
  const id = Number(c.req.param('id'));
  const invoice = await c.env.DB.prepare(
    `SELECT i.*, c.name AS client_name, c.billing_email AS client_email FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = ?`
  )
    .bind(id)
    .first<PdfInvoiceRecord>();
  if (!invoice) return c.json({ error: 'Invoice not found' }, 404);
  const [{ results }, cs] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC').bind(id).all<PdfInvoiceItem>(),
    getCompanySettings(c.env.DB, c.env),
  ]);

  const pdfBytes = await generateInvoicePdf(invoice, results, cs);
  await archiveInvoicePdf(c.env.DB, c.env, id, invoice.invoice_no, pdfBytes);

  const disp = c.req.query('download') === '1' ? 'attachment' : 'inline';
  return new Response(pdfBytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disp}; filename="invoice-${invoice.invoice_no}.pdf"`,
    },
  });
});

// Public tokenized invoice PDF share link (stored in Cloudflare D1 / R2, no Box dependency)
app.get('/i/:token', async (c) => {
  const token = String(c.req.param('token') || '').trim();
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) {
    return c.text('Invoice link not found.', 404);
  }
  const invoice = await c.env.DB.prepare(
    `SELECT i.*, c.name AS client_name, c.billing_email AS client_email
     FROM invoices i JOIN clients c ON c.id = i.client_id
     WHERE i.share_token = ? AND i.is_deleted = 0`
  )
    .bind(token)
    .first<PdfInvoiceRecord & { id: number; r2_pdf_key?: string | null }>();
  if (!invoice) {
    return c.text('Invoice link not found or revoked.', 404);
  }

  let pdfBytes: Uint8Array | null = null;
  if (c.env.FILES && invoice.r2_pdf_key) {
    const obj = await c.env.FILES.get(invoice.r2_pdf_key);
    if (obj) pdfBytes = new Uint8Array(await obj.arrayBuffer());
  }
  if (!pdfBytes) {
    const archived = await c.env.DB.prepare('SELECT pdf_base64 FROM invoice_pdfs WHERE invoice_id = ?')
      .bind(invoice.id)
      .first<{ pdf_base64: string }>();
    if (archived?.pdf_base64) {
      pdfBytes = base64ToUint8(archived.pdf_base64);
    }
  }
  if (!pdfBytes) {
    const [{ results }, cs] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC').bind(invoice.id).all<PdfInvoiceItem>(),
      getCompanySettings(c.env.DB, c.env),
    ]);
    pdfBytes = await generateInvoicePdf(invoice, results, cs);
    await archiveInvoicePdf(c.env.DB, c.env, invoice.id, invoice.invoice_no, pdfBytes);
  }

  const disp = c.req.query('download') === '1' ? 'attachment' : 'inline';
  return new Response(pdfBytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disp}; filename="invoice-${invoice.invoice_no}.pdf"`,
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Cache-Control': 'private, no-store',
    },
  });
});

app.post('/api/invoices/:id/send', async (c) => {
  const id = Number(c.req.param('id'));
  const apiKey = c.env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    return c.json({ error: 'BREVO_API_KEY secret is not configured. Add it to .dev.vars or `wrangler secret put BREVO_API_KEY`.' }, 400);
  }
  const body = await c.req.json<{
    to_emails?: string;
    cc_emails?: string;
    bcc_emails?: string;
    subject?: string;
    message?: string;
    test_mode?: boolean;
  }>();

  const invoice = await c.env.DB.prepare(
    `SELECT i.*, c.name AS client_name, c.billing_email, c.billing_cc
     FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.id = ? AND i.is_deleted = 0`
  )
    .bind(id)
    .first<PdfInvoiceRecord & { billing_email: string; billing_cc: string }>();
  if (!invoice) return c.json({ error: 'Invoice not found' }, 404);
  if (invoice.status !== 'closed') {
    return c.json({ error: 'Only Closed invoices are qualified to send via Brevo.' }, 400);
  }

  const { results: items } = await c.env.DB.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
    .bind(id)
    .all<PdfInvoiceItem>();

  const isStaging = c.env.STAGING_MODE === 'true';
  const isTestMode = isStaging ? true : Boolean(body.test_mode);
  const testEmail = c.env.STAGING_TEST_EMAIL || 'test@example.com';
  const toList = isTestMode ? [{ email: testEmail }] : parseEmailList(body.to_emails || invoice.billing_email);
  const ccList = isTestMode ? [] : parseEmailList(body.cc_emails ?? invoice.billing_cc);
  const bccList = isTestMode ? [] : parseEmailList(body.bcc_emails || testEmail);

  if (toList.length === 0) return c.json({ error: 'At least one valid recipient email is required' }, 400);

  let subject = (body.subject || `Bootstrap Digital Group Invoice #${invoice.invoice_no} — ${invoice.client_name}`).trim();
  if (isTestMode && !subject.toUpperCase().includes('[TEST]')) subject = `[TEST] ${subject}`;

  const cs = await getCompanySettings(c.env.DB, c.env);
  const shareToken = await ensureInvoiceShareToken(c.env.DB, id);
  const shareOrigin = new URL(c.req.url).origin;
  const shareUrl = `${shareOrigin}/i/${shareToken}`;
  const downloadUrl = `${shareUrl}?download=1`;

  const plainBody = (
    body.message ||
    `Hi ${invoice.client_name} team,\n\nPlease find attached Invoice #${invoice.invoice_no} dated ${invoice.invoice_date} in the amount of $${Number(invoice.payable_amount).toFixed(2)} from ${c.env.SENDER_NAME}.\n\nBest,\n${c.env.SENDER_NAME}`
  ).trim();

  const textContent = plainBody.includes(shareUrl)
    ? plainBody
    : `${plainBody}\n\nView Invoice Online: ${shareUrl}\nDownload PDF: ${downloadUrl}`;

  const shareCardHtml = `<div style="margin-top:20px;padding:16px 18px;border:1px solid #dbe3ed;border-radius:10px;background:#f8fafc;">
    <div style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">Invoice #${escapeHtml(invoice.invoice_no)} · $${Number(invoice.payable_amount).toFixed(2)}</div>
    <div style="margin-bottom:10px;">
      <a href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:13.5px;padding:10px 18px;border-radius:8px;margin-right:10px;">View Invoice Online</a>
      <a href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#ffffff;color:#1e293b;text-decoration:none;font-weight:600;font-size:13px;padding:9px 14px;border-radius:8px;border:1px solid #cbd5e1;">Download PDF</a>
    </div>
    <div style="font-size:11.5px;color:#64748b;word-break:break-all;">Direct link: <a href="${escapeHtml(shareUrl)}" style="color:#2563eb;">${escapeHtml(shareUrl)}</a></div>
  </div>`;

  let htmlContent = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:#1e293b;max-width:600px;">${escapeHtml(plainBody).replace(/\n/g, '<br>')}${shareCardHtml}</div>`;
  if (isTestMode) {
    htmlContent = `<p style="background:#fef3c7;border:1px solid #f59e0b;padding:8px 12px;color:#92400e;font-size:12px;"><strong>STAGING TEST MODE</strong> — Intended To: ${escapeHtml(body.to_emails || invoice.billing_email || '(none)')}</p>${htmlContent}`;
  }

  const pdfBytes = await generateInvoicePdf(invoice, items, cs);
  await archiveInvoicePdf(c.env.DB, c.env, id, invoice.invoice_no, pdfBytes);

  const brevoPayload: Record<string, unknown> = {
    sender: { email: c.env.SENDER_EMAIL, name: c.env.SENDER_NAME },
    replyTo: { email: c.env.SENDER_EMAIL, name: c.env.SENDER_NAME },
    to: toList,
    subject,
    htmlContent,
    textContent,
    attachment: [{ name: `invoice-${invoice.invoice_no}.pdf`, content: uint8ToBase64(pdfBytes) }],
    tags: isTestMode ? ['bdg-invoice', 'staging-test'] : ['bdg-invoice'],
  };
  if (ccList.length > 0) brevoPayload.cc = ccList;
  if (bccList.length > 0) brevoPayload.bcc = bccList;

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(brevoPayload),
  });
  const respData = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  const sentToStr = toList.map((t) => t.email).join(', ');

  await c.env.DB.prepare(
    `INSERT INTO email_logs (invoice_id, to_emails, cc_emails, subject, is_test_mode, brevo_message_id, http_status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      sentToStr,
      ccList.map((x) => x.email).join(', '),
      subject,
      isTestMode ? 1 : 0,
      respData.messageId || '',
      resp.status,
      resp.ok ? '' : respData.message || `HTTP ${resp.status}`
    )
    .run();

  if (!resp.ok) {
    return c.json({ error: respData.message || `Brevo returned HTTP ${resp.status}` }, 502);
  }

  await c.env.DB.prepare(
    `UPDATE invoices SET status = 'invoiced', sent_at = datetime('now'), sent_to = ?, brevo_message_id = ?, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(sentToStr, respData.messageId || '', id)
    .run();

  return c.json({ ok: true, messageId: respData.messageId || '', sentTo: sentToStr, testMode: isTestMode, status: 'invoiced', shareToken, shareUrl });
});

// === Financial Ledger (NEEDs 5, 9, 10) ===
app.get('/api/transactions', async (c) => {
  const year = c.req.query('year') || '2026';
  const month = c.req.query('month') || 'all';
  const type = c.req.query('type') || 'all';
  const category = c.req.query('category') || 'all';
  const billableOnly = c.req.query('billable') === '1';

  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (year !== 'all' && month !== 'all') {
    clauses.push('t.tx_date LIKE ?');
    binds.push(`${year}-${month.padStart(2, '0')}-%`);
  } else if (year !== 'all') {
    clauses.push('t.tx_date LIKE ?');
    binds.push(`${year}-%`);
  } else if (month !== 'all') {
    clauses.push('substr(t.tx_date, 6, 2) = ?');
    binds.push(month.padStart(2, '0'));
  }
  if (type && type !== 'all') {
    clauses.push('t.type = ?');
    binds.push(type);
  }
  if (category && category !== 'all') {
    clauses.push('t.category = ?');
    binds.push(category);
  }
  if (billableOnly) {
    clauses.push('t.is_billable = 1 AND t.billed_invoice_id IS NULL');
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rowsRes, sumRes, yearsRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT t.*, c.name AS client_name
      FROM transactions t
      LEFT JOIN clients c ON c.id = t.client_id
      ${where}
      ORDER BY t.tx_date DESC, t.id DESC
      LIMIT 1200
    `)
      .bind(...binds)
      .all(),
    c.env.DB.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN t.type='revenue' THEN t.amount ELSE 0 END), 0) AS revenue,
        COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount ELSE 0 END), 0) AS expenses,
        COUNT(*) AS cnt
      FROM transactions t
      ${where}
    `)
      .bind(...binds)
      .first<{ revenue: number; expenses: number; cnt: number }>(),
    c.env.DB.prepare("SELECT DISTINCT substr(tx_date, 1, 4) AS y FROM transactions WHERE length(tx_date) >= 4 ORDER BY y DESC").all(),
  ]);

  const revenue = Number((sumRes?.revenue ?? 0).toFixed(2));
  const expenses = Number((sumRes?.expenses ?? 0).toFixed(2));
  return c.json({
    transactions: rowsRes.results || [],
    summary: {
      revenue,
      expenses,
      net: Number((revenue - expenses).toFixed(2)),
      count: sumRes?.cnt ?? 0,
    },
    availableYears: (yearsRes.results || []).map((r: Record<string, unknown>) => String(r.y)),
  });
});

app.post('/api/transactions/import', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const body = await c.req.json<{
    items: Array<{
      tx_date: string;
      type: 'revenue' | 'expense';
      category?: string;
      description: string;
      amount: number;
      payment_source?: string;
      external_source_id: string;
      notes?: string;
    }>;
  }>();
  const items = Array.isArray(body.items) ? body.items : [];
  let inserted = 0;
  let skipped = 0;
  for (const it of items) {
    if (!it.tx_date || !it.description || !it.amount || !it.external_source_id) continue;
    const res = await c.env.DB.prepare(
      `INSERT INTO transactions (tx_date, type, category, description, amount, payment_source, is_billable, external_source_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT(external_source_id) DO NOTHING`
    )
      .bind(
        it.tx_date,
        it.type === 'revenue' ? 'revenue' : 'expense',
        String(it.category || 'other'),
        String(it.description).trim(),
        Number(it.amount),
        String(it.payment_source || 'other'),
        String(it.external_source_id),
        String(it.notes || '')
      )
      .run();
    if (res.meta.changes > 0) inserted++;
    else skipped++;
  }
  return c.json({ ok: true, inserted, skipped });
});

app.post('/api/transactions', async (c) => {
  const body = await c.req.json<Record<string, unknown>>();
  const txDate = String(body.tx_date || new Date().toISOString().slice(0, 10));
  const type = body.type === 'revenue' ? 'revenue' : 'expense';
  const desc = String(body.description || '').trim();
  const amount = Number(body.amount || 0);
  if (!desc || !amount) return c.json({ error: 'description and non-zero amount are required' }, 400);

  const extId = body.external_source_id ? String(body.external_source_id) : `manual-${crypto.randomUUID()}`;
  const res = await c.env.DB.prepare(
    `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, invoice_id, payment_source, is_billable, external_source_id, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(external_source_id) DO NOTHING`
  )
    .bind(
      txDate,
      type,
      String(body.category || 'other'),
      desc,
      amount,
      body.client_id ? Number(body.client_id) : null,
      body.invoice_id ? Number(body.invoice_id) : null,
      String(body.payment_source || 'other'),
      body.is_billable ? 1 : 0,
      extId,
      String(body.notes || '')
    )
    .run();

  // Optional async forward to bootpie n8n Google Sheet sync webhook
  const syncUrl = c.env.N8N_SHEET_SYNC_WEBHOOK_URL?.trim();
  if (syncUrl && res.meta.changes > 0) {
    c.executionCtx.waitUntil(
      fetch(syncUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: res.meta.last_row_id, tx_date: txDate, type, description: desc, amount, category: body.category || 'other' }),
      }).catch(() => {})
    );
  }

  return c.json({ ok: true, id: res.meta.last_row_id, inserted: res.meta.changes > 0 }, 201);
});

app.patch('/api/transactions/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  await c.env.DB.prepare(
    `UPDATE transactions SET
      tx_date = COALESCE(NULLIF(?, ''), tx_date),
      type = COALESCE(?, type),
      category = COALESCE(NULLIF(?, ''), category),
      description = COALESCE(NULLIF(?, ''), description),
      amount = COALESCE(?, amount),
      payment_source = COALESCE(NULLIF(?, ''), payment_source),
      is_billable = COALESCE(?, is_billable),
      notes = COALESCE(?, notes)
     WHERE id = ?`
  )
    .bind(
      b.tx_date !== undefined ? String(b.tx_date).trim() : null,
      b.type && ['revenue', 'expense'].includes(String(b.type)) ? String(b.type) : null,
      b.category !== undefined ? String(b.category).trim() : null,
      b.description !== undefined ? String(b.description).trim() : null,
      b.amount !== undefined ? Number(b.amount) : null,
      b.payment_source !== undefined ? String(b.payment_source).trim() : null,
      b.is_billable !== undefined ? (b.is_billable ? 1 : 0) : null,
      b.notes !== undefined ? String(b.notes).trim() : null,
      id
    )
    .run();
  return c.json({ ok: true, id });
});

app.delete('/api/transactions/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT description, amount FROM transactions WHERE id = ?').bind(id).first<{ description: string; amount: number }>();
  await c.env.DB.prepare('DELETE FROM transactions WHERE id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'transaction.delete', target: existing ? `${existing.description} ($${existing.amount})` : `tx#${id}` });
  return c.json({ ok: true, id });
});

// === Bank Deposit Auto-Reconciliation Webhook (NEED 10) ===
app.post('/api/webhooks/payment', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const { amount, payer, tx_date, payment_source, external_source_id } = await c.req.json<{
    amount: number;
    payer?: string;
    tx_date?: string;
    payment_source?: string;
    external_source_id?: string;
  }>();
  const amt = Number(amount || 0);
  if (!amt) return c.json({ error: 'amount is required' }, 400);

  const { results: matches } = await c.env.DB.prepare(
    `SELECT i.id, i.invoice_no, i.client_id, i.payable_amount, c.name AS client_name
     FROM invoices i JOIN clients c ON c.id = i.client_id
     WHERE i.is_deleted = 0 AND i.status IN ('unpaid', 'closed', 'invoiced') AND ABS(i.payable_amount - ?) < 0.01`
  )
    .bind(amt)
    .all<{ id: number; invoice_no: string; client_id: number; payable_amount: number; client_name: string }>();

  const dateStr = tx_date || new Date().toISOString().slice(0, 10);
  const extId = external_source_id || `pay-${dateStr}-${amt}-${crypto.randomUUID().slice(0, 8)}`;

  if (matches.length === 1) {
    const inv = matches[0];
    await c.env.DB.prepare(
      `UPDATE invoices SET status='paid', paid_at=?, payment_ref=?, updated_at=datetime('now') WHERE id=?`
    )
      .bind(dateStr, `${payment_source || 'bank'}:${payer || 'deposit'}`, inv.id)
      .run();
    await c.env.DB.prepare(
      `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, invoice_id, payment_source, external_source_id)
       VALUES (?, 'revenue', 'client_payment', ?, ?, ?, ?, ?, ?) ON CONFLICT(external_source_id) DO NOTHING`
    )
      .bind(dateStr, `${inv.client_name} (Auto-matched Invoice #${inv.invoice_no})`, amt, inv.client_id, inv.id, payment_source || 'citibank', extId)
      .run();
    return c.json({ ok: true, matched: true, invoice_id: inv.id, invoice_no: inv.invoice_no, client_name: inv.client_name });
  }

  return c.json({ ok: true, matched: false, candidateCount: matches.length, candidates: matches });
});

// === Sites, Domains & SSL Registry (NEED 2) ===
app.get('/api/sites', async (c) => {
  const { results } = await c.env.DB.prepare(`
    SELECT s.*, c.name AS client_name,
      (SELECT COUNT(*) FROM domain_secrets ds WHERE LOWER(ds.domain) = LOWER(s.domain) OR ds.site_id = s.id) AS secret_count
    FROM sites s
    LEFT JOIN clients c ON c.id = s.client_id
    ORDER BY s.domain ASC
  `).all();
  return c.json({ sites: results });
});

app.post('/api/sites', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  const domain = normalizeVaultDomain(String(b.domain || ''));
  if (!domain) return c.json({ error: 'Domain is required' }, 400);
  const res = await c.env.DB.prepare(
    `INSERT INTO sites (domain, client_id, host_provider, registrar, cdn_provider, ssl_provider, uptime_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      domain,
      b.client_id ? Number(b.client_id) : null,
      String(b.host_provider || 'namecheap_cpanel').trim(),
      String(b.registrar || 'namecheap').trim(),
      String(b.cdn_provider || 'none').trim(),
      String(b.ssl_provider || 'letsencrypt').trim(),
      String(b.uptime_status || 'unknown').trim(),
      String(b.notes || '').trim()
    )
    .run();
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.patch('/api/sites/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  const domain = b.domain !== undefined ? normalizeVaultDomain(String(b.domain)) : null;
  await c.env.DB.prepare(
    `UPDATE sites SET
      domain = COALESCE(NULLIF(?, ''), domain),
      client_id = ?,
      host_provider = COALESCE(NULLIF(?, ''), host_provider),
      registrar = COALESCE(NULLIF(?, ''), registrar),
      cdn_provider = COALESCE(NULLIF(?, ''), cdn_provider),
      ssl_provider = COALESCE(NULLIF(?, ''), ssl_provider),
      uptime_status = COALESCE(NULLIF(?, ''), uptime_status),
      notes = COALESCE(?, notes),
      updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      domain,
      b.client_id ? Number(b.client_id) : null,
      b.host_provider !== undefined ? String(b.host_provider).trim() : null,
      b.registrar !== undefined ? String(b.registrar).trim() : null,
      b.cdn_provider !== undefined ? String(b.cdn_provider).trim() : null,
      b.ssl_provider !== undefined ? String(b.ssl_provider).trim() : null,
      b.uptime_status !== undefined ? String(b.uptime_status).trim() : null,
      b.notes !== undefined ? String(b.notes).trim() : null,
      id
    )
    .run();
  return c.json({ ok: true, id });
});

app.delete('/api/sites/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('UPDATE domain_secrets SET site_id = NULL WHERE site_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM sites WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

app.patch('/api/sites/:domain/health', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const domain = c.req.param('domain').toLowerCase();
  const body = await c.req.json<{ uptime_status?: string; ssl_expires_at?: string; domain_expires_at?: string }>();
  await c.env.DB.prepare(
    `UPDATE sites SET
      uptime_status = COALESCE(?, uptime_status),
      ssl_expires_at = COALESCE(?, ssl_expires_at),
      domain_expires_at = COALESCE(?, domain_expires_at),
      last_checked_at = datetime('now'),
      updated_at = datetime('now')
     WHERE LOWER(domain) = ?`
  )
    .bind(body.uptime_status ?? null, body.ssl_expires_at ?? null, body.domain_expires_at ?? null, domain)
    .run();
  return c.json({ ok: true, domain });
});

// === Lead Discovery, Audit & Outreach Engine (Multi-Campaign, Zero Duplicates) ===
app.get('/api/leads/summary', async (c) => {
  const campaign = c.req.query('campaign');
  const where = campaign && campaign !== 'all' ? 'WHERE campaign = ?' : '';
  const binds = campaign && campaign !== 'all' ? [campaign] : [];
  const row = await c.env.DB.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END) as qualified,
      SUM(CASE WHEN status = 'qualified' AND contact_email != '' AND mx_valid = 1 THEN 1 ELSE 0 END) as ready_email,
      SUM(CASE WHEN status = 'qualified' AND contact_email = '' AND contact_form_url != '' THEN 1 ELSE 0 END) as form_only,
      SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent,
      SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) as replied,
      SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) as won
    FROM leads ${where}
  `)
    .bind(...binds)
    .first();
  return c.json({ summary: row || {} });
});

app.get('/api/leads', async (c) => {
  const campaign = c.req.query('campaign');
  const status = c.req.query('status');
  const contact = c.req.query('contact');
  const minIssues = Number(c.req.query('min_issues') || 0);
  const clauses: string[] = ['1=1'];
  const binds: unknown[] = [];

  if (campaign && campaign !== 'all') {
    clauses.push('campaign = ?');
    binds.push(campaign);
  }
  if (status && status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }
  if (minIssues > 0) {
    clauses.push('issue_count >= ?');
    binds.push(minIssues);
  }
  if (contact === 'email') {
    clauses.push("contact_email != ''");
  } else if (contact === 'form') {
    clauses.push("contact_email = '' AND contact_form_url != ''");
  }

  const { results } = await c.env.DB.prepare(`
    SELECT * FROM leads
    WHERE ${clauses.join(' AND ')}
    ORDER BY
      CASE status WHEN 'qualified' THEN 0 WHEN 'replied' THEN 1 WHEN 'new' THEN 2 WHEN 'sent' THEN 3 WHEN 'won' THEN 4 ELSE 5 END,
      issue_count DESC, revenue_score DESC, id DESC
    LIMIT 200
  `)
    .bind(...binds)
    .all();
  return c.json({ leads: results });
});

app.get('/api/leads/blocklist', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT root_domain, reason FROM lead_blocklist ORDER BY root_domain ASC').all();
  return c.json({ blocklist: results });
});

app.post('/api/leads/upsert', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const body = await c.req.json<{ leads?: Array<Record<string, unknown>> } | Record<string, unknown>>();
  const items = Array.isArray((body as { leads?: unknown[] }).leads)
    ? ((body as { leads: Array<Record<string, unknown>> }).leads)
    : [body as Record<string, unknown>];

  let inserted = 0;
  let updated = 0;
  let skippedBlocked = 0;

  for (const item of items) {
    const rootDomain = String(item.root_domain || '').toLowerCase().replace(/^www\./, '').trim();
    const campaign = String(item.campaign || 'bdg-local').trim();
    if (!rootDomain) continue;

    const blocked = await c.env.DB.prepare('SELECT root_domain FROM lead_blocklist WHERE root_domain = ?').bind(rootDomain).first();
    if (blocked) {
      skippedBlocked++;
      continue;
    }

    const existing = await c.env.DB.prepare('SELECT id, status FROM leads WHERE campaign = ? AND root_domain = ?')
      .bind(campaign, rootDomain)
      .first<{ id: number; status: string }>();

    if (existing && ['sent', 'replied', 'won', 'dismissed', 'do_not_contact'].includes(existing.status)) {
      continue; // Never overwrite finalized or contacted leads
    }

    const issuesJson = typeof item.issues_json === 'string' ? item.issues_json : JSON.stringify(item.issues || []);
    const issueCount = Number(item.issue_count || 0);
    const hasContact = Boolean(String(item.contact_email || '').trim() || String(item.contact_form_url || '').trim());
    const computedStatus = String(item.status || (issueCount > 0 && hasContact ? 'qualified' : 'new'));

    if (!existing) {
      await c.env.DB.prepare(`
        INSERT INTO leads (
          campaign, root_domain, company_name, website_url, city, state, country, geo_ring, category, source,
          issues_json, issue_count, has_ssl_issue, has_mobile_issue, stale_copyright_year, broken_links_count,
          ttfb_ms, revenue_score, contact_email, contact_form_url, mx_valid, draft_subject, draft_body, status, audited_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `)
        .bind(
          campaign,
          rootDomain,
          String(item.company_name || rootDomain),
          String(item.website_url || `https://${rootDomain}`),
          String(item.city || ''),
          String(item.state || ''),
          String(item.country || 'US'),
          String(item.geo_ring || 'local'),
          String(item.category || ''),
          String(item.source || 'osm'),
          issuesJson,
          issueCount,
          item.has_ssl_issue ? 1 : 0,
          item.has_mobile_issue ? 1 : 0,
          item.stale_copyright_year ? Number(item.stale_copyright_year) : null,
          Number(item.broken_links_count || 0),
          item.ttfb_ms ? Number(item.ttfb_ms) : null,
          Number(item.revenue_score || 50),
          String(item.contact_email || ''),
          String(item.contact_form_url || ''),
          item.mx_valid ? 1 : 0,
          String(item.draft_subject || ''),
          String(item.draft_body || ''),
          computedStatus
        )
        .run();
      inserted++;
    } else {
      await c.env.DB.prepare(`
        UPDATE leads SET
          company_name = COALESCE(NULLIF(?, ''), company_name),
          issues_json = ?, issue_count = ?, has_ssl_issue = ?, has_mobile_issue = ?,
          stale_copyright_year = ?, broken_links_count = ?, ttfb_ms = ?, revenue_score = ?,
          contact_email = COALESCE(NULLIF(?, ''), contact_email),
          contact_form_url = COALESCE(NULLIF(?, ''), contact_form_url),
          mx_valid = ?, draft_subject = COALESCE(NULLIF(?, ''), draft_subject),
          draft_body = COALESCE(NULLIF(?, ''), draft_body),
          status = ?, audited_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `)
        .bind(
          String(item.company_name || ''),
          issuesJson,
          issueCount,
          item.has_ssl_issue ? 1 : 0,
          item.has_mobile_issue ? 1 : 0,
          item.stale_copyright_year ? Number(item.stale_copyright_year) : null,
          Number(item.broken_links_count || 0),
          item.ttfb_ms ? Number(item.ttfb_ms) : null,
          Number(item.revenue_score || 50),
          String(item.contact_email || ''),
          String(item.contact_form_url || ''),
          item.mx_valid ? 1 : 0,
          String(item.draft_subject || ''),
          String(item.draft_body || ''),
          computedStatus,
          existing.id
        )
        .run();
      updated++;
    }
  }
  return c.json({ ok: true, inserted, updated, skippedBlocked });
});

app.patch('/api/leads/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json<Record<string, unknown>>();
  const lead = await c.env.DB.prepare('SELECT id, root_domain FROM leads WHERE id = ?').bind(id).first<{ id: number; root_domain: string }>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);

  const allowedStatuses = ['new', 'qualified', 'approved', 'sent', 'replied', 'won', 'dismissed', 'do_not_contact'];
  const status = body.status ? String(body.status) : null;
  if (status && !allowedStatuses.includes(status)) return c.json({ error: 'Invalid lead status' }, 400);

  await c.env.DB.prepare(`
    UPDATE leads SET
      status = COALESCE(?, status),
      contact_email = COALESCE(?, contact_email),
      draft_subject = COALESCE(?, draft_subject),
      draft_body = COALESCE(?, draft_body),
      updated_at = datetime('now')
    WHERE id = ?
  `)
    .bind(
      status,
      body.contact_email !== undefined ? String(body.contact_email) : null,
      body.draft_subject !== undefined ? String(body.draft_subject) : null,
      body.draft_body !== undefined ? String(body.draft_body) : null,
      id
    )
    .run();

  if (status === 'do_not_contact') {
    await c.env.DB.prepare("INSERT OR IGNORE INTO lead_blocklist (root_domain, reason) VALUES (?, 'do_not_contact')")
      .bind(lead.root_domain)
      .run();
  }
  return c.json({ ok: true, id, status });
});

app.delete('/api/leads/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

app.post('/api/leads/:id/send', async (c) => {
  const id = Number(c.req.param('id'));
  const apiKey = c.env.BREVO_API_KEY?.trim();
  if (!apiKey) return c.json({ error: 'BREVO_API_KEY secret is not configured.' }, 400);

  const lead = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);
  if (lead.status === 'do_not_contact') return c.json({ error: 'Lead is on Do Not Contact list.' }, 400);

  const body = await c.req.json<{ to_email?: string; subject?: string; message?: string; test_mode?: boolean }>();
  const isStaging = c.env.STAGING_MODE === 'true';
  const isTestMode = isStaging ? true : Boolean(body.test_mode);
  const testEmail = c.env.STAGING_TEST_EMAIL || 'test@example.com';
  const targetEmail = (body.to_email || String(lead.contact_email || '')).trim();
  if (!isTestMode && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    return c.json({ error: 'A valid recipient email address is required.' }, 400);
  }

  // Enforce safe daily outreach cap (max 25 live outreach emails/day) to protect domain reputation
  if (!isTestMode) {
    const sentToday = await c.env.DB.prepare("SELECT COUNT(*) as cnt FROM leads WHERE status = 'sent' AND date(sent_at) = date('now')")
      .first<{ cnt: number }>();
    if ((sentToday?.cnt ?? 0) >= 25) {
      return c.json({ error: 'Daily safe outreach cap (25/day) reached. Try again tomorrow.' }, 429);
    }
  }

  const fromEmail = c.env.OUTREACH_SENDER_EMAIL || c.env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = c.env.SENDER_NAME || 'Bootstrap Digital Group';
  let subject = (body.subject || String(lead.draft_subject || `Quick fix for ${lead.root_domain}`)).trim();
  if (isTestMode && !subject.toUpperCase().includes('[TEST]')) subject = `[TEST] ${subject}`;

  const plainBody = (body.message || String(lead.draft_body || '')).trim();
  if (!plainBody) return c.json({ error: 'Email body cannot be empty.' }, 400);

  let htmlContent = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:#1e293b;">${escapeHtml(plainBody).replace(/\n/g, '<br>')}</div>`;
  if (isTestMode) {
    htmlContent = `<p style="background:#fef3c7;border:1px solid #f59e0b;padding:8px 12px;color:#92400e;font-size:12px;"><strong>OUTREACH TEST MODE</strong> — Intended To: ${escapeHtml(targetEmail || '(none)')} (${escapeHtml(String(lead.root_domain))})</p>${htmlContent}`;
  }

  const sendTo = isTestMode ? testEmail : targetEmail;
  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      replyTo: { email: fromEmail, name: fromName },
      to: [{ email: sendTo }],
      subject,
      htmlContent,
      textContent: plainBody,
      tags: isTestMode ? ['bdg-lead', 'staging-test', String(lead.campaign)] : ['bdg-lead', String(lead.campaign)],
    }),
  });
  const respData = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) return c.json({ error: respData.message || `Brevo returned HTTP ${resp.status}` }, 502);

  if (!isTestMode) {
    await c.env.DB.prepare(
      `UPDATE leads SET status = 'sent', sent_at = datetime('now'), sent_from = ?, brevo_message_id = ?, draft_subject = ?, draft_body = ?, contact_email = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(fromEmail, respData.messageId || '', subject, plainBody, targetEmail, id)
      .run();
  }
  return c.json({ ok: true, sentTo: sendTo, fromEmail, messageId: respData.messageId || '', testMode: isTestMode });
});

app.post('/api/leads/:id/convert', async (c) => {
  const id = Number(c.req.param('id'));
  const lead = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);
  if (lead.converted_client_id) return c.json({ ok: true, client_id: lead.converted_client_id, alreadyConverted: true });

  const ins = await c.env.DB.prepare(
    `INSERT INTO clients (name, status, billing_email, payment_method, billing_cadence, platform, notes)
     VALUES (?, 'active', ?, 'ach', 'ad_hoc', ?, ?)`
  )
    .bind(
      String(lead.company_name || lead.root_domain),
      String(lead.contact_email || ''),
      String(lead.category || 'Website'),
      `Converted from ${lead.campaign} lead (${lead.root_domain}).`
    )
    .run();
  const clientId = Number(ins.meta.last_row_id);
  await c.env.DB.prepare("UPDATE leads SET status = 'won', converted_client_id = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(clientId, id)
    .run();
  return c.json({ ok: true, client_id: clientId });
});

// === Living Ecosystem Map (Auto-Updated Architecture & Autonomy Score) ===
app.get('/api/ecosystem', async (c) => {
  const [procs, leadsQ, sitesQ, invQ, txQ, clientsQ, finQ] = await Promise.all([
    c.env.DB.prepare(`
      SELECT * FROM ecosystem_processes
      ORDER BY department ASC,
        CASE autonomy WHEN 'autopilot' THEN 0 WHEN 'approval' THEN 1 WHEN 'manual' THEN 2 ELSE 3 END,
        name ASC
    `).all<{
      process_key: string;
      department: string;
      name: string;
      tool_stack: string;
      autonomy: string;
      status: string;
      schedule: string;
      n8n_workflow_id: string;
      notes: string;
      last_synced_at: string;
    }>(),
    c.env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status='qualified' THEN 1 ELSE 0 END) as waiting, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) as sent, SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) as won FROM leads").first<{ total: number; waiting: number; sent: number; won: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN uptime_status='up' THEN 1 ELSE 0 END) as up, SUM(CASE WHEN uptime_status='down' THEN 1 ELSE 0 END) as down FROM sites").first<{ total: number; up: number; down: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('unpaid','closed','invoiced') THEN 1 ELSE 0 END) as open_cnt FROM invoices WHERE is_deleted=0").first<{ total: number; open_cnt: number }>(),
    c.env.DB.prepare("SELECT SUM(CASE WHEN is_billable=1 AND billed_invoice_id IS NULL THEN 1 ELSE 0 END) as unbilled FROM transactions").first<{ unbilled: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as active FROM clients WHERE status='active'").first<{ active: number }>(),
    c.env.DB.prepare("SELECT ROUND(COALESCE(SUM(CASE WHEN type='revenue' THEN amount ELSE 0 END),0),2) as rev, ROUND(COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0),2) as exp FROM transactions WHERE tx_date LIKE '2026-%'").first<{ rev: number; exp: number }>(),
  ]);

  const list = procs.results || [];
  const total = list.length || 1;
  const autopilot = list.filter((p) => p.autonomy === 'autopilot' && p.status === 'live').length;
  const approval = list.filter((p) => p.autonomy === 'approval' && p.status === 'live').length;
  const planned = list.filter((p) => p.status === 'planned').length;
  // Weighted autonomy score: autopilot=100%, 1-click approval=65%, manual/planned=0%
  const autonomyScore = Math.round(((autopilot * 1.0 + approval * 0.65) / total) * 100);

  return c.json({
    autonomy: {
      score: autonomyScore,
      total: list.length,
      autopilot,
      approval,
      planned,
    },
    liveTelemetry: {
      activeClients: clientsQ?.active ?? 0,
      invoicesTotal: invQ?.total ?? 0,
      openInvoices: invQ?.open_cnt ?? 0,
      unbilledPassThroughs: txQ?.unbilled ?? 0,
      revenue2026: finQ?.rev ?? 0,
      expenses2026: finQ?.exp ?? 0,
      sitesTotal: sitesQ?.total ?? 0,
      sitesUp: sitesQ?.up ?? 0,
      sitesDown: sitesQ?.down ?? 0,
      leadsAudited: leadsQ?.total ?? 0,
      leadsWaitingApproval: leadsQ?.waiting ?? 0,
      leadsSent: leadsQ?.sent ?? 0,
      leadsWon: leadsQ?.won ?? 0,
    },
    processes: list,
    updatedAt: new Date().toISOString(),
  });
});

app.post('/api/ecosystem/sync', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const body = await c.req.json<{ processes: Array<Record<string, unknown>> }>();
  const items = Array.isArray(body.processes) ? body.processes : [];
  let synced = 0;
  for (const p of items) {
    const key = String(p.process_key || '').trim();
    if (!key) continue;
    await c.env.DB.prepare(`
      INSERT INTO ecosystem_processes (process_key, department, name, tool_stack, autonomy, status, schedule, n8n_workflow_id, notes, last_synced_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(process_key) DO UPDATE SET
        department=excluded.department, name=excluded.name, tool_stack=excluded.tool_stack,
        autonomy=excluded.autonomy, status=excluded.status, schedule=excluded.schedule,
        n8n_workflow_id=excluded.n8n_workflow_id, notes=excluded.notes,
        last_synced_at=datetime('now'), updated_at=datetime('now')
    `)
      .bind(
        key,
        String(p.department || 'operations'),
        String(p.name || key),
        String(p.tool_stack || ''),
        String(p.autonomy || 'planned'),
        String(p.status || 'planned'),
        String(p.schedule || ''),
        String(p.n8n_workflow_id || ''),
        String(p.notes || '')
      )
      .run();
    synced++;
  }
  return c.json({ ok: true, synced });
});

// === Cakeboot CRM Parity APIs (Inquiries, Applicants, Team/Partners, Services) ===
app.get('/api/inquiries', async (c) => {
  const status = c.req.query('status') || 'real';
  const year = c.req.query('year') || 'all';
  const month = c.req.query('month') || 'all';
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (status === 'real') clauses.push("status != 'spam'");
  else if (status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }
  if (year !== 'all' && month !== 'all') {
    clauses.push('created_at LIKE ?');
    binds.push(`${year}-${month.padStart(2, '0')}-%`);
  } else if (year !== 'all') {
    clauses.push('created_at LIKE ?');
    binds.push(`${year}-%`);
  } else if (month !== 'all') {
    clauses.push('substr(created_at, 6, 2) = ?');
    binds.push(month.padStart(2, '0'));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rowsRes, yearsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM inquiries ${where} ORDER BY created_at DESC, id DESC LIMIT 300`).bind(...binds).all(),
    c.env.DB.prepare("SELECT DISTINCT substr(created_at, 1, 4) AS y FROM inquiries WHERE length(created_at) >= 4 ORDER BY y DESC").all(),
  ]);
  return c.json({
    inquiries: rowsRes.results || [],
    availableYears: (yearsRes.results || []).map((r: Record<string, unknown>) => String(r.y)),
  });
});

app.patch('/api/inquiries/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const { status } = await c.req.json<{ status: string }>();
  if (!['new', 'reviewed', 'converted', 'spam', 'archived'].includes(status)) return c.json({ error: 'Invalid status' }, 400);
  await c.env.DB.prepare('UPDATE inquiries SET status = ?, is_viewed = 1 WHERE id = ?').bind(status, id).run();
  return c.json({ ok: true, id, status });
});

app.delete('/api/inquiries/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM inquiries WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

app.get('/api/applicants', async (c) => {
  const status = c.req.query('status') || 'real';
  const year = c.req.query('year') || 'all';
  const month = c.req.query('month') || 'all';
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (status === 'real') clauses.push("status != 'spam'");
  else if (status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }
  if (year !== 'all' && month !== 'all') {
    clauses.push('created_at LIKE ?');
    binds.push(`${year}-${month.padStart(2, '0')}-%`);
  } else if (year !== 'all') {
    clauses.push('created_at LIKE ?');
    binds.push(`${year}-%`);
  } else if (month !== 'all') {
    clauses.push('substr(created_at, 6, 2) = ?');
    binds.push(month.padStart(2, '0'));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rowsRes, yearsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM applicants ${where} ORDER BY created_at DESC, id DESC LIMIT 300`).bind(...binds).all(),
    c.env.DB.prepare("SELECT DISTINCT substr(created_at, 1, 4) AS y FROM applicants WHERE length(created_at) >= 4 ORDER BY y DESC").all(),
  ]);
  return c.json({
    applicants: rowsRes.results || [],
    availableYears: (yearsRes.results || []).map((r: Record<string, unknown>) => String(r.y)),
  });
});

app.patch('/api/applicants/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const { status } = await c.req.json<{ status: string }>();
  if (!['new', 'reviewing', 'hired', 'spam', 'archived'].includes(status)) return c.json({ error: 'Invalid status' }, 400);
  await c.env.DB.prepare('UPDATE applicants SET status = ? WHERE id = ?').bind(status, id).run();
  return c.json({ ok: true, id, status });
});

app.post('/api/applicants/:id/hire', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ role?: string }>().catch(() => ({} as { role?: string }));
  const role = b.role && ['associate', 'partner', 'director'].includes(b.role) ? b.role : 'associate';
  const appRow = await c.env.DB.prepare('SELECT * FROM applicants WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!appRow) return c.json({ error: 'Applicant not found' }, 404);
  const email = String(appRow.email || '').trim().toLowerCase();
  if (email) {
    const dup = await c.env.DB.prepare('SELECT id, name FROM team_members WHERE LOWER(TRIM(email)) = ?').bind(email).first<{ id: number; name: string }>();
    if (dup) {
      await c.env.DB.prepare("UPDATE applicants SET status = 'hired' WHERE id = ?").bind(id).run();
      return c.json({ ok: true, team_id: dup.id, note: `Already on team as ${dup.name}; applicant marked hired.` });
    }
  }
  const res = await c.env.DB.prepare(
    `INSERT INTO team_members (role, name, email, mobile, city, state, profile_link, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`
  )
    .bind(
      role,
      String(appRow.name || 'New Team Member'),
      email,
      String(appRow.mobile || ''),
      String(appRow.city || ''),
      String(appRow.state || ''),
      sanitizeHttpUrl(appRow.profile_link),
      String(appRow.comment || '')
    )
    .run();
  await c.env.DB.prepare("UPDATE applicants SET status = 'hired' WHERE id = ?").bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'applicant.hire', target: `${String(appRow.name)} (${role})` });
  return c.json({ ok: true, team_id: res.meta.last_row_id }, 201);
});

app.delete('/api/applicants/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM applicants WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

app.get('/api/team', async (c) => {
  const role = c.req.query('role') || 'all';
  const status = c.req.query('status') || 'all';
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (role !== 'all') {
    clauses.push('role = ?');
    binds.push(role);
  }
  if (status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM team_members ${where} ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'director' THEN 1 WHEN 'partner' THEN 2 WHEN 'associate' THEN 3 ELSE 4 END, name ASC`
  )
    .bind(...binds)
    .all();
  return c.json({ team: results });
});

app.post('/api/team', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  const name = String(b.name || '').trim();
  if (!name) return c.json({ error: 'Name is required' }, 400);
  const email = String(b.email || '').trim().toLowerCase();
  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return c.json({ error: 'Please enter a valid email address.' }, 400);
    }
    const dup = await c.env.DB.prepare('SELECT id, name FROM team_members WHERE LOWER(TRIM(email)) = ?')
      .bind(email)
      .first<{ id: number; name: string }>();
    if (dup) {
      return c.json({ error: `Email "${email}" is already assigned to ${dup.name}. Each team member must have a unique email.` }, 409);
    }
  }
  const role = ['admin', 'director', 'partner', 'associate', 'candidate'].includes(String(b.role)) ? String(b.role) : 'associate';
  const res = await c.env.DB.prepare(
    `INSERT INTO team_members (role, name, email, mobile, city, state, profile_link, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`
  )
    .bind(role, name, email, String(b.mobile || ''), String(b.city || ''), String(b.state || ''), sanitizeHttpUrl(b.profile_link), String(b.notes || ''))
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'team.create', target: `${name} (${role})` });
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.patch('/api/team/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  let nextEmail: string | null = null;
  if (b.email !== undefined) {
    nextEmail = String(b.email || '').trim().toLowerCase();
    if (nextEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        return c.json({ error: 'Please enter a valid email address.' }, 400);
      }
      const dup = await c.env.DB.prepare('SELECT id, name FROM team_members WHERE LOWER(TRIM(email)) = ? AND id != ?')
        .bind(nextEmail, id)
        .first<{ id: number; name: string }>();
      if (dup) {
        return c.json({ error: `Email "${nextEmail}" is already assigned to ${dup.name}. Each team member must have a unique email.` }, 409);
      }
    }
  }
  const nextRole =
    b.role && ['admin', 'director', 'partner', 'associate', 'candidate'].includes(String(b.role)) ? String(b.role) : null;
  const nextStatus = b.status && ['active', 'inactive'].includes(String(b.status)) ? String(b.status) : null;
  await c.env.DB.prepare(
    `UPDATE team_members SET
      name = COALESCE(NULLIF(?, ''), name),
      role = COALESCE(?, role),
      email = COALESCE(?, email),
      mobile = COALESCE(?, mobile),
      city = COALESCE(?, city),
      state = COALESCE(?, state),
      status = COALESCE(?, status)
     WHERE id = ?`
  )
    .bind(
      b.name !== undefined ? String(b.name).trim() : null,
      nextRole,
      nextEmail,
      b.mobile !== undefined ? String(b.mobile) : null,
      b.city !== undefined ? String(b.city) : null,
      b.state !== undefined ? String(b.state) : null,
      nextStatus,
      id
    )
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'team.update',
    target: `team#${id}`,
    details: [nextRole ? `role=${nextRole}` : '', nextStatus ? `status=${nextStatus}` : ''].filter(Boolean).join(', '),
  });
  return c.json({ ok: true, id });
});

app.delete('/api/team/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT name, role, email FROM team_members WHERE id = ?').bind(id).first<{ name: string; role: string; email: string }>();
  if (!existing) return c.json({ error: 'Team member not found' }, 404);
  if (existing.role === 'admin') {
    const adminCnt = await c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM team_members WHERE role = 'admin' AND status = 'active'").first<{ cnt: number }>();
    if (Number(adminCnt?.cnt || 0) <= 1) {
      return c.json({ error: 'Cannot delete the last active Admin account.' }, 400);
    }
  }
  await c.env.DB.prepare('DELETE FROM team_members WHERE id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'team.delete', target: `${existing.name} (${existing.email || existing.role})` });
  return c.json({ ok: true, id });
});

app.get('/api/services', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM service_catalog ORDER BY category_name ASC, name ASC').all();
  return c.json({ services: results });
});

app.post('/api/services', async (c) => {
  const b = await c.req.json<{ category_name?: string; name?: string; status?: string }>();
  const name = String(b.name || '').trim();
  const cat = String(b.category_name || 'General').trim() || 'General';
  if (!name) return c.json({ error: 'Service name is required' }, 400);
  const st = b.status === 'inactive' ? 'inactive' : 'active';
  const res = await c.env.DB.prepare('INSERT INTO service_catalog (category_name, name, status) VALUES (?, ?, ?)')
    .bind(cat, name, st)
    .run();
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.patch('/api/services/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ category_name?: string; name?: string; status?: string }>();
  await c.env.DB.prepare(
    `UPDATE service_catalog SET
      category_name = COALESCE(NULLIF(?, ''), category_name),
      name = COALESCE(NULLIF(?, ''), name),
      status = COALESCE(?, status)
     WHERE id = ?`
  )
    .bind(
      b.category_name !== undefined ? String(b.category_name).trim() : null,
      b.name !== undefined ? String(b.name).trim() : null,
      b.status && ['active', 'inactive'].includes(b.status) ? b.status : null,
      id
    )
    .run();
  return c.json({ ok: true, id });
});

app.delete('/api/services/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM service_catalog WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

// === Company & Account Settings ===
app.get('/api/settings', async (c) => {
  const settings = await getCompanySettings(c.env.DB, c.env);
  return c.json({
    settings,
    runtime: {
      stagingMode: c.env.STAGING_MODE === 'true',
      hasBrevoKey: Boolean(c.env.BREVO_API_KEY),
      hasApiToken: Boolean(c.env.API_TOKEN),
      hasAdminPassword: Boolean(c.env.ADMIN_PASSWORD),
      adminTotpEnabled: settings.admin_totp_enabled,
      sessionTtlDays: settings.session_ttl_days,
    },
  });
});

app.patch('/api/settings', async (c) => {
  const b = await c.req.json<Partial<CompanySettings>>();
  const companyName = b.company_name !== undefined ? String(b.company_name).trim() : null;
  if (companyName !== null && !companyName) {
    return c.json({ error: 'Company name cannot be empty' }, 400);
  }
  const ttlDays = b.session_ttl_days !== undefined ? Math.max(1, Math.min(30, Math.round(Number(b.session_ttl_days)))) : null;
  await c.env.DB.prepare(
    `UPDATE company_settings SET
      company_name = COALESCE(NULLIF(?, ''), company_name),
      legal_name = COALESCE(?, legal_name),
      tagline = COALESCE(NULLIF(?, ''), tagline),
      website = COALESCE(?, website),
      location = COALESCE(?, location),
      timezone = COALESCE(NULLIF(?, ''), timezone),
      currency = COALESCE(NULLIF(?, ''), currency),
      billing_email = COALESCE(?, billing_email),
      outreach_email = COALESCE(?, outreach_email),
      phone = COALESCE(?, phone),
      invoice_prefix = COALESCE(NULLIF(?, ''), invoice_prefix),
      payment_terms = COALESCE(NULLIF(?, ''), payment_terms),
      payment_methods = COALESCE(?, payment_methods),
      default_tax_rate = COALESCE(?, default_tax_rate),
      invoice_footer = COALESCE(?, invoice_footer),
      outreach_daily_cap = COALESCE(?, outreach_daily_cap),
      admin_display_name = COALESCE(NULLIF(?, ''), admin_display_name),
      admin_avatar_url = COALESCE(?, admin_avatar_url),
      session_ttl_days = COALESCE(?, session_ttl_days),
      updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(
      companyName,
      b.legal_name !== undefined ? String(b.legal_name).trim() : null,
      b.tagline !== undefined ? String(b.tagline).trim() : null,
      b.website !== undefined ? sanitizeHttpUrl(b.website) : null,
      b.location !== undefined ? String(b.location).trim() : null,
      b.timezone !== undefined ? String(b.timezone).trim() : null,
      b.currency !== undefined ? String(b.currency).trim() : null,
      b.billing_email !== undefined ? String(b.billing_email).trim() : null,
      b.outreach_email !== undefined ? String(b.outreach_email).trim() : null,
      b.phone !== undefined ? String(b.phone).trim() : null,
      b.invoice_prefix !== undefined ? String(b.invoice_prefix).trim() : null,
      b.payment_terms !== undefined ? String(b.payment_terms).trim() : null,
      b.payment_methods !== undefined ? String(b.payment_methods).trim() : null,
      b.default_tax_rate !== undefined ? Number(b.default_tax_rate) : null,
      b.invoice_footer !== undefined ? String(b.invoice_footer).trim() : null,
      b.outreach_daily_cap !== undefined ? Math.max(1, Math.min(300, Number(b.outreach_daily_cap))) : null,
      b.admin_display_name !== undefined ? String(b.admin_display_name).trim() : null,
      b.admin_avatar_url !== undefined ? sanitizeHttpUrl(b.admin_avatar_url) : null,
      ttlDays
    )
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'settings.update', target: 'company_settings' });
  const settings = await getCompanySettings(c.env.DB, c.env);
  return c.json({ ok: true, settings });
});

// === Employee & Workforce Dashboard (cross-department aggregation) ===
app.get('/api/employee-dashboard', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const canViewFinance = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director;
  const year = c.req.query('year') || '2026';
  const [teamRes, contractorTotalRes, revenueTotalRes, contractorTxsRes, appCountsRes, recentAppsRes, clientRes, siteRes, serviceRes] =
    await Promise.all([
      c.env.DB.prepare(
        `SELECT * FROM team_members
         ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,
                  CASE role WHEN 'admin' THEN 0 WHEN 'director' THEN 1 WHEN 'partner' THEN 2 WHEN 'associate' THEN 3 ELSE 4 END,
                  name ASC`
      ).all(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
         FROM transactions WHERE type = 'expense' AND category = 'contractor' AND strftime('%Y', tx_date) = ?`
      )
        .bind(year)
        .first<{ total: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM transactions WHERE type = 'revenue' AND strftime('%Y', tx_date) = ?`
      )
        .bind(year)
        .first<{ total: number }>(),
      c.env.DB.prepare(
        `SELECT id, tx_date, description, payment_source, amount
         FROM transactions WHERE type = 'expense' AND category = 'contractor' AND strftime('%Y', tx_date) = ?
         ORDER BY tx_date DESC, id DESC LIMIT 15`
      )
        .bind(year)
        .all(),
      c.env.DB.prepare(
        `SELECT
           SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_cnt,
           SUM(CASE WHEN status = 'reviewing' THEN 1 ELSE 0 END) AS reviewing_cnt,
           SUM(CASE WHEN status = 'hired' THEN 1 ELSE 0 END) AS hired_cnt,
           SUM(CASE WHEN status = 'spam' THEN 1 ELSE 0 END) AS spam_cnt,
           COUNT(*) AS total_cnt
         FROM applicants`
      ).first<{ new_cnt: number; reviewing_cnt: number; hired_cnt: number; spam_cnt: number; total_cnt: number }>(),
      c.env.DB.prepare(
        `SELECT id, name, email, city, state, schedule, profile_link, status, created_at
         FROM applicants WHERE status != 'spam'
         ORDER BY CASE status WHEN 'reviewing' THEN 0 WHEN 'new' THEN 1 WHEN 'hired' THEN 2 ELSE 3 END, id DESC
         LIMIT 8`
      ).all(),
      c.env.DB.prepare(
        `SELECT id, name, status, platform, billing_cadence, recurring_amount
         FROM clients WHERE status IN ('active', 'retiring')
         ORDER BY recurring_amount DESC, name ASC`
      ).all(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN uptime_status = 'up' THEN 1 ELSE 0 END) AS up_cnt,
                SUM(CASE WHEN uptime_status = 'down' THEN 1 ELSE 0 END) AS down_cnt
         FROM sites`
      ).first<{ total: number; up_cnt: number; down_cnt: number }>(),
      c.env.DB.prepare(
        `SELECT category_name, COUNT(*) AS cnt
         FROM service_catalog WHERE status = 'active'
         GROUP BY category_name ORDER BY cnt DESC, category_name ASC`
      ).all(),
    ]);

  const team = (teamRes.results || []) as Array<Record<string, unknown>>;
  const roleCounts = { admin: 0, director: 0, partner: 0, associate: 0, active: 0, inactive: 0 };
  for (const m of team) {
    if (m.status === 'active') {
      roleCounts.active++;
      const r = String(m.role || 'associate') as keyof typeof roleCounts;
      if (r in roleCounts) roleCounts[r]++;
    } else {
      roleCounts.inactive++;
    }
  }
  const contractorTotal = Number((contractorTotalRes?.total ?? 0).toFixed(2));
  const revenueTotal = Number((revenueTotalRes?.total ?? 0).toFixed(2));
  const contractorPctOfRev = revenueTotal > 0 ? Number(((contractorTotal / revenueTotal) * 100).toFixed(1)) : 0;

  return c.json({
    year,
    canViewFinance,
    kpis: {
      activeTeam: roleCounts.active,
      inactiveTeam: roleCounts.inactive,
      roleCounts,
      contractorTotal: canViewFinance ? contractorTotal : 0,
      contractorPayoutCount: canViewFinance ? (contractorTotalRes?.cnt ?? 0) : 0,
      contractorPctOfRev: canViewFinance ? contractorPctOfRev : 0,
      realApplicants: Number(appCountsRes?.new_cnt ?? 0) + Number(appCountsRes?.reviewing_cnt ?? 0) + Number(appCountsRes?.hired_cnt ?? 0),
      applicantsNew: Number(appCountsRes?.new_cnt ?? 0),
      applicantsReviewing: Number(appCountsRes?.reviewing_cnt ?? 0),
      applicantsHired: Number(appCountsRes?.hired_cnt ?? 0),
      activeClients: (clientRes.results || []).filter((cl: Record<string, unknown>) => cl.status === 'active').length,
      sitesTotal: Number(siteRes?.total ?? 0),
      sitesUp: Number(siteRes?.up_cnt ?? 0),
      sitesDown: Number(siteRes?.down_cnt ?? 0),
    },
    team,
    contractorPayouts: canViewFinance ? (contractorTxsRes.results || []) : [],
    recentApplicants: recentAppsRes.results || [],
    activeClients: (clientRes.results || []).map((cl: Record<string, unknown>) =>
      canViewFinance ? cl : { ...cl, recurring_amount: 0 }
    ),
    serviceCoverage: serviceRes.results || [],
  });
});

// === Encrypted Domain Secret Vault (AES-256-GCM at rest) ===
async function importVaultKey(env: AppEnv): Promise<CryptoKey> {
  const rawKey = env.VAULT_ENCRYPTION_KEY?.trim();
  if (!rawKey) throw new Error('VAULT_ENCRYPTION_KEY is not configured');
  let keyBytes: Uint8Array;
  try {
    const decoded = Uint8Array.from(atob(rawKey), (ch) => ch.charCodeAt(0));
    keyBytes = decoded.byteLength === 32 ? decoded : new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawKey)));
  } catch {
    keyBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawKey)));
  }
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptVaultText(plain: string, env: AppEnv): Promise<string> {
  if (!plain) return '';
  const key = await importVaultKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return `v1:${uint8ToBase64(iv)}:${uint8ToBase64(new Uint8Array(ct))}`;
}

async function decryptVaultText(blob: string, env: AppEnv): Promise<string> {
  if (!blob) return '';
  if (!blob.startsWith('v1:')) return '';
  const parts = blob.split(':');
  if (parts.length !== 3) return '';
  const key = await importVaultKey(env);
  const iv = Uint8Array.from(atob(parts[1]), (ch) => ch.charCodeAt(0));
  const ct = Uint8Array.from(atob(parts[2]), (ch) => ch.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return new TextDecoder().decode(plain);
}

function extractBase32Secret(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.toLowerCase().startsWith('otpauth://')) {
    try {
      const u = new URL(s);
      const sec = u.searchParams.get('secret') || '';
      return sec.replace(/[\s-]+/g, '').toUpperCase();
    } catch {
      return '';
    }
  }
  return s.replace(/[\s-]+/g, '').toUpperCase();
}

function base32ToBytes(b32: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = b32.replace(/=+$/g, '').replace(/[\s-]+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function generateBase32Secret(byteLen = 20): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

async function generateTotpCodeAt(base32Secret: string, counter: number): Promise<string> {
  const keyBytes = base32ToBytes(base32Secret);
  if (keyBytes.byteLength === 0) throw new Error('Invalid TOTP seed');
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

async function generateTotpCode(base32Secret: string): Promise<{ code: string; remaining: number; period: number }> {
  const period = 30;
  const nowSec = Math.floor(Date.now() / 1000);
  const counter = Math.floor(nowSec / period);
  const remaining = period - (nowSec % period);
  const code = await generateTotpCodeAt(base32Secret, counter);
  return { code, remaining, period };
}

async function verifyTotpCode(base32Secret: string, candidate: string): Promise<boolean> {
  const clean = candidate.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const counter = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    const expected = await generateTotpCodeAt(base32Secret, counter + delta);
    if (timingSafeMatch(clean, expected)) return true;
  }
  return false;
}

const VAULT_CATS = new Set(['cms', 'hosting', 'ftp', 'email', 'cdn', 'registrar', 'plugin', 'other']);

interface VaultPaymentCard {
  brand: string;
  last4: string;
  exp_month: number | null;
  exp_year: number | null;
  no_expiry?: boolean;
  is_primary?: boolean;
  label?: string;
}

interface EvaluatedPaymentCard extends VaultPaymentCard {
  expires_on: string | null;
  days_remaining: number | null;
  status: 'valid' | 'expiring_soon' | 'expired';
}

interface AccountPaymentHealth {
  monitored: boolean;
  status: 'unmonitored' | 'ok' | 'expiring_soon' | 'expired' | 'unverified';
  total_cards: number;
  valid_card_count: number;
  expired_card_count: number;
  max_days_remaining: number | null;
  furthest_expiry: string | null;
  primary_expired: boolean;
  cards: EvaluatedPaymentCard[];
}

function sanitizePaymentCards(raw: unknown): { ok: true; cards: VaultPaymentCard[] } | { ok: false; error: string } {
  let list: unknown[] = [];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, cards: [] };
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { ok: false, error: 'payment_cards must be a JSON array' };
      list = parsed;
    } catch {
      return { ok: false, error: 'Invalid payment_cards JSON' };
    }
  } else if (Array.isArray(raw)) {
    list = raw;
  } else if (raw === null || raw === undefined) {
    return { ok: true, cards: [] };
  } else {
    return { ok: false, error: 'payment_cards must be an array' };
  }

  if (list.length > 20) return { ok: false, error: 'At most 20 payment methods allowed per account' };
  const out: VaultPaymentCard[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const brand = String(rec.brand || 'Card').trim().slice(0, 24) || 'Card';
    const rawLast4 = String(rec.last4 || '').trim();
    const digitsOnly = rawLast4.replace(/\D+/g, '');
    if (digitsOnly.length > 4) {
      return { ok: false, error: 'Store only the last 4 digits — never store a full card number' };
    }
    const noExpiry = Boolean(rec.no_expiry) || /^(paypal|ach|bank)$/i.test(brand);
    let expMonth: number | null = null;
    let expYear: number | null = null;
    if (!noExpiry) {
      expMonth = Number(rec.exp_month);
      expYear = Number(rec.exp_year);
      if (expYear >= 0 && expYear < 100) expYear += 2000;
      if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) {
        return { ok: false, error: `Invalid expiration month on ${brand} ${digitsOnly || ''}`.trim() };
      }
      if (!Number.isInteger(expYear) || expYear < 2000 || expYear > 2100) {
        return { ok: false, error: `Invalid expiration year on ${brand} ${digitsOnly || ''}`.trim() };
      }
    }
    out.push({
      brand,
      last4: digitsOnly || rawLast4.slice(0, 4),
      exp_month: expMonth,
      exp_year: expYear,
      ...(noExpiry ? { no_expiry: true } : {}),
      is_primary: Boolean(rec.is_primary),
      label: String(rec.label || '').trim().slice(0, 48),
    });
  }
  return { ok: true, cards: out };
}

function parseStoredPaymentCards(jsonText: unknown): VaultPaymentCard[] {
  const res = sanitizePaymentCards(typeof jsonText === 'string' && jsonText.trim() ? jsonText : '[]');
  return res.ok ? res.cards : [];
}

function evaluateAccountPaymentHealth(
  monitored: boolean,
  cards: VaultPaymentCard[],
  warnDays = 62,
  nowMs = Date.now()
): AccountPaymentHealth {
  const evaluated: EvaluatedPaymentCard[] = cards.map((card) => {
    if (card.no_expiry || !card.exp_month || !card.exp_year) {
      return {
        ...card,
        expires_on: null,
        days_remaining: null,
        status: 'valid',
      };
    }
    // Credit card expires at the end of the last day of exp_month / exp_year (UTC)
    const endOfMonthMs = Date.UTC(card.exp_year, card.exp_month, 0, 23, 59, 59, 999);
    const daysRemaining = Math.floor((endOfMonthMs - nowMs) / 86_400_000);
    const mm = String(card.exp_month).padStart(2, '0');
    const expiresOn = `${mm}/${card.exp_year}`;
    const status: 'valid' | 'expiring_soon' | 'expired' =
      daysRemaining < 0 ? 'expired' : daysRemaining <= warnDays ? 'expiring_soon' : 'valid';
    return {
      ...card,
      expires_on: expiresOn,
      days_remaining: daysRemaining,
      status,
    };
  });

  const validCards = evaluated.filter((c) => c.status !== 'expired');
  const expiredCount = evaluated.length - validCards.length;
  const primaryExpired = evaluated.some((c) => Boolean(c.is_primary) && c.status === 'expired');

  let maxDays: number | null = null;
  let furthestExpiry: string | null = null;
  for (const vc of validCards) {
    if (vc.days_remaining === null) {
      maxDays = 99999;
      furthestExpiry = 'no-expiry';
      break;
    }
    if (maxDays === null || vc.days_remaining > maxDays) {
      maxDays = vc.days_remaining;
      furthestExpiry = vc.expires_on;
    }
  }

  let accountStatus: AccountPaymentHealth['status'];
  if (!monitored && evaluated.length === 0) {
    accountStatus = 'unmonitored';
  } else if (evaluated.length === 0) {
    accountStatus = 'unverified';
  } else if (validCards.length === 0) {
    accountStatus = 'expired';
  } else if (maxDays !== null && maxDays <= warnDays) {
    accountStatus = 'expiring_soon';
  } else {
    accountStatus = 'ok';
  }

  return {
    monitored,
    status: accountStatus,
    total_cards: evaluated.length,
    valid_card_count: validCards.length,
    expired_card_count: expiredCount,
    max_days_remaining: maxDays === 99999 ? null : maxDays,
    furthest_expiry: furthestExpiry,
    primary_expired: primaryExpired,
    cards: evaluated,
  };
}

function normalizeVaultDomain(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
}

app.get('/api/vault', async (c) => {
  const domain = (c.req.query('domain') || '').trim().toLowerCase();
  const clientId = (c.req.query('client_id') || '').trim();
  const category = (c.req.query('category') || 'all').trim().toLowerCase();
  const billing = (c.req.query('billing') || 'all').trim().toLowerCase();
  const q = (c.req.query('q') || '').trim().toLowerCase();

  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (domain && domain !== 'all') {
    clauses.push('LOWER(ds.domain) = ?');
    binds.push(domain);
  }
  if (clientId && clientId !== 'all') {
    if (clientId === 'unassigned') {
      clauses.push('ds.client_id IS NULL');
    } else {
      clauses.push('ds.client_id = ?');
      binds.push(Number(clientId));
    }
  }
  if (category && category !== 'all') {
    clauses.push('ds.category = ?');
    binds.push(category);
  }
  if (billing === 'monitored') {
    clauses.push('ds.billing_monitored = 1');
  }
  if (q) {
    clauses.push(
      '(LOWER(ds.domain) LIKE ? OR LOWER(ds.customer_group) LIKE ? OR LOWER(COALESCE(cl.name, "")) LIKE ? OR LOWER(ds.account_label) LIKE ? OR LOWER(ds.username) LIKE ? OR LOWER(ds.login_url) LIKE ? OR LOWER(ds.payment_cards_json) LIKE ?)'
    );
    const like = `%${q}%`;
    binds.push(like, like, like, like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rowsRes, domRes, sitesRes, clientsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ds.id, ds.site_id, ds.client_id, cl.name AS client_name, cl.status AS client_status, ds.domain, ds.customer_group,
              ds.account_label, ds.category, ds.login_url, ds.username,
              ds.has_password, ds.has_notes, ds.has_totp, ds.has_backup_codes, ds.twofa_hint,
              ds.billing_monitored, ds.payment_cards_json, ds.payment_verified_at,
              ds.created_at, ds.updated_at
       FROM domain_secrets ds
       LEFT JOIN clients cl ON cl.id = ds.client_id
       ${where}
       ORDER BY COALESCE(cl.name, ds.customer_group, ds.domain) ASC, ds.domain ASC, ds.category ASC, ds.account_label ASC`
    )
      .bind(...binds)
      .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT domain, customer_group, COUNT(*) AS cnt
       FROM domain_secrets
       GROUP BY domain
       ORDER BY domain ASC`
    ).all(),
    c.env.DB.prepare('SELECT id, domain, client_id FROM sites ORDER BY domain ASC').all(),
    c.env.DB.prepare(
      `SELECT c.id, c.name, c.status,
              (SELECT COUNT(*) FROM domain_secrets ds WHERE ds.client_id = c.id) AS secret_count
       FROM clients c ORDER BY c.name ASC`
    ).all(),
  ]);

  const enriched = (rowsRes.results || []).map((row) => {
    const monitored = Boolean(Number(row.billing_monitored || 0));
    const cards = parseStoredPaymentCards(row.payment_cards_json);
    const health = evaluateAccountPaymentHealth(monitored, cards, 62);
    return {
      ...row,
      billing_monitored: monitored ? 1 : 0,
      payment_cards: cards,
      payment_health: health,
    };
  });

  const secrets =
    billing === 'alerts'
      ? enriched.filter(
          (r) =>
            r.billing_monitored === 1 &&
            (r.payment_health.status === 'expiring_soon' ||
              r.payment_health.status === 'expired' ||
              r.payment_health.status === 'unverified')
        )
      : enriched;

  return c.json({
    encrypted: Boolean(c.env.VAULT_ENCRYPTION_KEY),
    secrets,
    domains: domRes.results || [],
    knownSites: sitesRes.results || [],
    clients: clientsRes.results || [],
  });
});

app.get('/api/vault/payment-health', async (c) => {
  const rawWarn = Number(c.req.query('warn_days') || 62);
  const warnDays = Number.isFinite(rawWarn) ? Math.min(365, Math.max(7, Math.floor(rawWarn))) : 62;
  const asOfParam = (c.req.query('as_of') || '').trim();
  let evalMs = Date.now();
  if (/^\d{4}-\d{2}-\d{2}$/.test(asOfParam)) {
    const parsedMs = Date.parse(`${asOfParam}T12:00:00Z`);
    if (Number.isFinite(parsedMs)) evalMs = parsedMs;
  }

  const rowsRes = await c.env.DB.prepare(
    `SELECT ds.id, ds.client_id, cl.name AS client_name, cl.status AS client_status,
            ds.domain, ds.customer_group, ds.account_label, ds.category, ds.login_url, ds.username,
            ds.billing_monitored, ds.payment_cards_json, ds.payment_verified_at, ds.updated_at
     FROM domain_secrets ds
     LEFT JOIN clients cl ON cl.id = ds.client_id
     WHERE ds.billing_monitored = 1
     ORDER BY COALESCE(cl.name, ds.customer_group, ds.domain) ASC, ds.account_label ASC`
  ).all<Record<string, unknown>>();

  let healthyCount = 0;
  let warningCount = 0;
  let criticalCount = 0;
  let unverifiedCount = 0;

  const accounts = (rowsRes.results || []).map((row) => {
    const cards = parseStoredPaymentCards(row.payment_cards_json);
    const health = evaluateAccountPaymentHealth(true, cards, warnDays, evalMs);
    if (health.status === 'ok') healthyCount++;
    else if (health.status === 'expiring_soon') warningCount++;
    else if (health.status === 'unverified') {
      criticalCount++;
      unverifiedCount++;
    } else {
      criticalCount++;
    }
    return {
      id: Number(row.id),
      client_id: row.client_id ? Number(row.client_id) : null,
      client_name: String(row.client_name || row.customer_group || 'Bootstrap Digital Group'),
      client_status: String(row.client_status || 'internal'),
      domain: String(row.domain || ''),
      account_label: String(row.account_label || ''),
      category: String(row.category || ''),
      username: String(row.username || ''),
      login_url: String(row.login_url || ''),
      payment_verified_at: String(row.payment_verified_at || ''),
      status: health.status,
      valid_card_count: health.valid_card_count,
      expired_card_count: health.expired_card_count,
      max_days_remaining: health.max_days_remaining,
      furthest_expiry: health.furthest_expiry,
      primary_expired: health.primary_expired,
      cards: health.cards,
    };
  });

  return c.json(
    {
      ok: true,
      checked_at: new Date(evalMs).toISOString(),
      warn_days_threshold: warnDays,
      total_monitored: accounts.length,
      healthy_count: healthyCount,
      warning_count: warningCount,
      critical_count: criticalCount,
      unverified_count: unverifiedCount,
      needs_attention: warningCount > 0 || criticalCount > 0,
      accounts,
    },
    200,
    { 'Cache-Control': 'no-store' }
  );
});

app.post('/api/vault', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  let domain = normalizeVaultDomain(String(b.domain || ''));
  const accountLabel = String(b.account_label || '').trim();
  const explicitClientId = b.client_id ? Number(b.client_id) : null;
  if (!domain && explicitClientId) domain = 'client-wide';
  if (!domain || !accountLabel) {
    return c.json({ error: 'Domain (or Client) and Account Label are required' }, 400);
  }
  const cat = VAULT_CATS.has(String(b.category || '')) ? String(b.category) : 'cms';
  const password = String(b.password || '');
  const notes = String(b.notes || '');
  const totpSecret = extractBase32Secret(String(b.totp_secret || ''));
  const backupCodes = String(b.backup_codes || '').trim();

  const cardsInput = b.payment_cards !== undefined ? b.payment_cards : b.payment_cards_json;
  const cardsParsed = sanitizePaymentCards(cardsInput);
  if (!cardsParsed.ok) return c.json({ error: cardsParsed.error }, 400);
  const billingMonitored = Boolean(b.billing_monitored) ? 1 : 0;
  const paymentVerifiedAt =
    b.payment_verified_at !== undefined
      ? String(b.payment_verified_at || '').trim().slice(0, 32)
      : cardsParsed.cards.length > 0
        ? new Date().toISOString().slice(0, 10)
        : '';

  const [passwordEnc, notesEnc, totpEnc, backupEnc] = await Promise.all([
    password ? encryptVaultText(password, c.env) : Promise.resolve(''),
    notes ? encryptVaultText(notes, c.env) : Promise.resolve(''),
    totpSecret ? encryptVaultText(totpSecret, c.env) : Promise.resolve(''),
    backupCodes ? encryptVaultText(backupCodes, c.env) : Promise.resolve(''),
  ]);

  const site = await c.env.DB.prepare('SELECT id, client_id FROM sites WHERE LOWER(domain) = ?')
    .bind(domain)
    .first<{ id: number; client_id: number | null }>();
  const clientId = explicitClientId ?? site?.client_id ?? null;

  const res = await c.env.DB.prepare(
    `INSERT INTO domain_secrets (site_id, client_id, domain, customer_group, account_label, category, login_url, username,
       password_enc, notes_enc, totp_secret_enc, backup_codes_enc, has_password, has_notes, has_totp, has_backup_codes, twofa_hint,
       billing_monitored, payment_cards_json, payment_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      site?.id ?? null,
      clientId,
      domain,
      String(b.customer_group || '').trim(),
      accountLabel,
      cat,
      sanitizeHttpUrl(b.login_url),
      String(b.username || '').trim(),
      passwordEnc,
      notesEnc,
      totpEnc,
      backupEnc,
      password ? 1 : 0,
      notes ? 1 : 0,
      totpSecret ? 1 : 0,
      backupCodes ? 1 : 0,
      String(b.twofa_hint || '').trim(),
      billingMonitored,
      JSON.stringify(cardsParsed.cards),
      paymentVerifiedAt
    )
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.create', target: `${domain} / ${accountLabel}` });
  return c.json({ ok: true, id: res.meta.last_row_id }, 201);
});

app.patch('/api/vault/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  const existing = await c.env.DB.prepare('SELECT * FROM domain_secrets WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Secret not found' }, 404);

  let domain = b.domain !== undefined ? normalizeVaultDomain(String(b.domain)) : String(existing.domain);
  const clientId =
    b.client_id !== undefined ? (b.client_id ? Number(b.client_id) : null) : existing.client_id ? Number(existing.client_id) : null;
  if (!domain) domain = 'client-wide';
  const site = await c.env.DB.prepare('SELECT id FROM sites WHERE LOWER(domain) = ?').bind(domain).first<{ id: number }>();
  const cat = b.category !== undefined && VAULT_CATS.has(String(b.category)) ? String(b.category) : String(existing.category);

  let passwordEnc = String(existing.password_enc || '');
  let hasPassword = Number(existing.has_password || 0);
  if (b.clear_password === true) {
    passwordEnc = '';
    hasPassword = 0;
  } else if (typeof b.password === 'string' && b.password.length > 0) {
    passwordEnc = await encryptVaultText(b.password, c.env);
    hasPassword = 1;
  }

  let notesEnc = String(existing.notes_enc || '');
  let hasNotes = Number(existing.has_notes || 0);
  if (b.notes !== undefined) {
    const nStr = String(b.notes || '');
    notesEnc = nStr ? await encryptVaultText(nStr, c.env) : '';
    hasNotes = nStr ? 1 : 0;
  }

  let totpEnc = String(existing.totp_secret_enc || '');
  let hasTotp = Number(existing.has_totp || 0);
  if (b.clear_totp === true) {
    totpEnc = '';
    hasTotp = 0;
  } else if (typeof b.totp_secret === 'string' && b.totp_secret.trim().length > 0) {
    const clean = extractBase32Secret(b.totp_secret);
    if (clean) {
      totpEnc = await encryptVaultText(clean, c.env);
      hasTotp = 1;
    }
  }

  let backupEnc = String(existing.backup_codes_enc || '');
  let hasBackup = Number(existing.has_backup_codes || 0);
  if (b.backup_codes !== undefined) {
    const bcStr = String(b.backup_codes || '').trim();
    backupEnc = bcStr ? await encryptVaultText(bcStr, c.env) : '';
    hasBackup = bcStr ? 1 : 0;
  }

  const billingMonitored =
    b.billing_monitored !== undefined ? (Boolean(b.billing_monitored) ? 1 : 0) : Number(existing.billing_monitored || 0) ? 1 : 0;

  let paymentCardsJson = String(existing.payment_cards_json || '[]');
  let paymentVerifiedAt = String(existing.payment_verified_at || '');
  if (b.payment_cards !== undefined || b.payment_cards_json !== undefined) {
    const cardsParsed = sanitizePaymentCards(b.payment_cards !== undefined ? b.payment_cards : b.payment_cards_json);
    if (!cardsParsed.ok) return c.json({ error: cardsParsed.error }, 400);
    paymentCardsJson = JSON.stringify(cardsParsed.cards);
    if (b.payment_verified_at === undefined && cardsParsed.cards.length > 0) {
      paymentVerifiedAt = new Date().toISOString().slice(0, 10);
    }
  }
  if (b.payment_verified_at !== undefined) {
    paymentVerifiedAt = String(b.payment_verified_at || '').trim().slice(0, 32);
  }

  await c.env.DB.prepare(
    `UPDATE domain_secrets SET
      site_id = ?, client_id = ?, domain = ?, customer_group = ?, account_label = ?, category = ?,
      login_url = ?, username = ?, password_enc = ?, notes_enc = ?, totp_secret_enc = ?, backup_codes_enc = ?,
      has_password = ?, has_notes = ?, has_totp = ?, has_backup_codes = ?, twofa_hint = ?,
      billing_monitored = ?, payment_cards_json = ?, payment_verified_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      site?.id ?? null,
      clientId,
      domain,
      b.customer_group !== undefined ? String(b.customer_group).trim() : String(existing.customer_group || ''),
      b.account_label !== undefined && String(b.account_label).trim() ? String(b.account_label).trim() : String(existing.account_label),
      cat,
      b.login_url !== undefined ? sanitizeHttpUrl(b.login_url) : String(existing.login_url || ''),
      b.username !== undefined ? String(b.username).trim() : String(existing.username || ''),
      passwordEnc,
      notesEnc,
      totpEnc,
      backupEnc,
      hasPassword,
      hasNotes,
      hasTotp,
      hasBackup,
      b.twofa_hint !== undefined ? String(b.twofa_hint).trim() : String(existing.twofa_hint || ''),
      billingMonitored,
      paymentCardsJson,
      paymentVerifiedAt,
      id
    )
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.update', target: `${domain} / ${String(existing.account_label || '')}` });
  return c.json({ ok: true, id });
});

app.post('/api/vault/:id/totp', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT id, domain, account_label, totp_secret_enc FROM domain_secrets WHERE id = ?')
    .bind(id)
    .first<{ id: number; domain: string; account_label: string; totp_secret_enc: string }>();
  if (!row || !row.totp_secret_enc) return c.json({ error: 'No 2FA seed configured for this account' }, 404);
  const seed = await decryptVaultText(row.totp_secret_enc, c.env);
  if (!seed) return c.json({ error: 'Unable to decrypt 2FA seed' }, 500);
  const totp = await generateTotpCode(seed);
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.totp', target: `${row.domain} / ${row.account_label}` });
  return c.json({ ok: true, id: row.id, ...totp }, 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/vault/:id/reveal', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT id, domain, account_label, password_enc, notes_enc, backup_codes_enc, has_totp FROM domain_secrets WHERE id = ?')
    .bind(id)
    .first<{ id: number; domain: string; account_label: string; password_enc: string; notes_enc: string; backup_codes_enc: string; has_totp: number }>();
  if (!row) return c.json({ error: 'Secret not found' }, 404);
  const [password, notes, backup_codes] = await Promise.all([
    decryptVaultText(row.password_enc, c.env),
    decryptVaultText(row.notes_enc, c.env),
    decryptVaultText(row.backup_codes_enc, c.env),
  ]);
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.reveal', target: `${row.domain} / ${row.account_label}` });
  return c.json({ ok: true, id: row.id, password, notes, backup_codes, has_totp: Boolean(row.has_totp) }, 200, {
    'Cache-Control': 'no-store',
  });
});

app.delete('/api/vault/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT domain, account_label FROM domain_secrets WHERE id = ?').bind(id).first<{ domain: string; account_label: string }>();
  await c.env.DB.prepare('DELETE FROM domain_secrets WHERE id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.delete', target: existing ? `${existing.domain} / ${existing.account_label}` : `vault#${id}` });
  return c.json({ ok: true, id });
});

app.post('/api/vault/import', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const body = await c.req.json<{
    items: Array<{
      id?: number;
      client_id?: number | null;
      domain: string;
      customer_group?: string;
      account_label: string;
      category?: string;
      login_url?: string;
      username?: string;
      password?: string;
      notes?: string;
      totp_secret?: string;
      backup_codes?: string;
      twofa_hint?: string;
    }>;
  }>();
  const items = Array.isArray(body.items) ? body.items : [];
  const sitesRes = await c.env.DB.prepare('SELECT id, domain, client_id FROM sites').all();
  const siteMap = new Map<string, { id: number; client_id: number | null }>();
  for (const s of (sitesRes.results || []) as Array<{ id: number; domain: string; client_id: number | null }>) {
    siteMap.set(s.domain.toLowerCase(), { id: s.id, client_id: s.client_id });
  }
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  for (const it of items) {
    const domain = normalizeVaultDomain(it.domain || 'client-wide') || 'client-wide';
    const label = String(it.account_label || '').trim();
    const username = String(it.username || '').trim();
    if (!label && !it.id) continue;

    const totpClean = extractBase32Secret(String(it.totp_secret || ''));
    const backupStr = String(it.backup_codes || '').trim();
    const pw = String(it.password || '');
    const nt = String(it.notes || '');

    // Direct update by ID (for attaching 2FA/backup codes to existing record)
    if (it.id) {
      const existing = await c.env.DB.prepare('SELECT * FROM domain_secrets WHERE id = ?')
        .bind(it.id)
        .first<Record<string, unknown>>();
      if (!existing) {
        skipped++;
        continue;
      }
      const totpEnc = totpClean ? await encryptVaultText(totpClean, c.env) : String(existing.totp_secret_enc || '');
      const backupEnc = backupStr ? await encryptVaultText(backupStr, c.env) : String(existing.backup_codes_enc || '');
      const hint = it.twofa_hint !== undefined ? String(it.twofa_hint).trim() : String(existing.twofa_hint || '');
      const nextClientId = it.client_id !== undefined ? it.client_id : existing.client_id ?? null;
      await c.env.DB.prepare(
        `UPDATE domain_secrets SET
          client_id = ?, totp_secret_enc = ?, backup_codes_enc = ?,
          has_totp = ?, has_backup_codes = ?, twofa_hint = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(nextClientId, totpEnc, backupEnc, totpEnc ? 1 : 0, backupEnc ? 1 : 0, hint, it.id)
        .run();
      updated++;
      continue;
    }

    const dup = await c.env.DB.prepare(
      'SELECT id, totp_secret_enc, backup_codes_enc FROM domain_secrets WHERE LOWER(domain) = ? AND LOWER(account_label) = ? AND LOWER(username) = ?'
    )
      .bind(domain, label.toLowerCase(), username.toLowerCase())
      .first<{ id: number; totp_secret_enc: string; backup_codes_enc: string }>();
    if (dup) {
      if (totpClean || backupStr) {
        const totpEnc = totpClean ? await encryptVaultText(totpClean, c.env) : dup.totp_secret_enc;
        const backupEnc = backupStr ? await encryptVaultText(backupStr, c.env) : dup.backup_codes_enc;
        await c.env.DB.prepare(
          `UPDATE domain_secrets SET totp_secret_enc = ?, backup_codes_enc = ?, has_totp = ?, has_backup_codes = ?,
            twofa_hint = COALESCE(NULLIF(?, ''), twofa_hint), updated_at = datetime('now') WHERE id = ?`
        )
          .bind(totpEnc, backupEnc, totpEnc ? 1 : 0, backupEnc ? 1 : 0, String(it.twofa_hint || '').trim(), dup.id)
          .run();
        updated++;
      } else {
        skipped++;
      }
      continue;
    }
    const cat = VAULT_CATS.has(String(it.category || '')) ? String(it.category) : 'cms';
    const [pwEnc, ntEnc, totpEnc, backupEnc] = await Promise.all([
      pw ? encryptVaultText(pw, c.env) : Promise.resolve(''),
      nt ? encryptVaultText(nt, c.env) : Promise.resolve(''),
      totpClean ? encryptVaultText(totpClean, c.env) : Promise.resolve(''),
      backupStr ? encryptVaultText(backupStr, c.env) : Promise.resolve(''),
    ]);
    const siteInfo = siteMap.get(domain);
    const clientId = it.client_id !== undefined ? it.client_id : siteInfo?.client_id ?? null;
    await c.env.DB.prepare(
      `INSERT INTO domain_secrets (site_id, client_id, domain, customer_group, account_label, category, login_url, username,
         password_enc, notes_enc, totp_secret_enc, backup_codes_enc, has_password, has_notes, has_totp, has_backup_codes, twofa_hint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        siteInfo?.id ?? null,
        clientId,
        domain,
        String(it.customer_group || '').trim(),
        label,
        cat,
        String(it.login_url || '').trim(),
        username,
        pwEnc,
        ntEnc,
        totpEnc,
        backupEnc,
        pw ? 1 : 0,
        nt ? 1 : 0,
        totpClean ? 1 : 0,
        backupStr ? 1 : 0,
        String(it.twofa_hint || '').trim()
      )
      .run();
    inserted++;
  }
  return c.json({ ok: true, inserted, updated, skipped });
});

export default app;
