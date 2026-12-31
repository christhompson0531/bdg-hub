import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  formatOutreachEmailWithUnsubscribe,
  renderCakebootTransactionalEmail,
  renderUnsubscribePageHtml,
  type BrandedEmailKvRow,
} from './emails';
import {
  createFormChallenge,
  getAppBaseUrl,
  isLikelyFormSpam,
  renderEmbeddedCareersFormHtml,
  renderEmbeddedContactFormHtml,
  renderEmbeddedTicketFormHtml,
  sendFormNotificationsViaBrevo,
  verifyFormChallenge,
  type PublicServiceItem,
} from './forms';
import { generateInvoicePdf, type PdfInvoiceItem, type PdfInvoiceRecord } from './pdf';
import {
  BDG_LEAD_PACK_PAYMENT_LINKS,
  buildLeadPackPaymentLines,
  classifyInboundSpamPitch,
  classifyLeadEmailKind,
  maskSampleValue,
} from './monetize';
import { renderDashboardHtml } from './ui';

type AppEnv = Env & {
  FILES?: R2Bucket;
  AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  API_TOKEN?: string;
  ADMIN_PASSWORD?: string;
  VAULT_ENCRYPTION_KEY?: string;
  BUSINESS_NAME?: string;
  USER_AVATAR_URL?: string;
  OUTREACH_SENDER_EMAIL?: string;
  N8N_SHEET_SYNC_WEBHOOK_URL?: string;
  BREVO_WEBHOOK_SECRET?: string;
  TURNSTILE_SITEKEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;
  SLACK_WEBHOOK_URL?: string;
  SLACK_FINANCE_WEBHOOK_URL?: string;
  SQUARE_ACCESS_TOKEN?: string;
  SQUARE_LOCATION_ID?: string;
};

type AppVariables = {
  cspNonce: string;
};

const app = new Hono<{ Bindings: AppEnv; Variables: AppVariables }>();

// Restrict CORS strictly to public health check and BDG public form intake; authenticated APIs are same-origin or server-to-server Bearer
app.use('/api/health', cors());
app.use(
  '/api/public/*',
  cors({
    origin: (origin) => {
      if (!origin) return '';
      if (
        /^https:\/\/([a-z0-9-]+\.)?bootstrapdigitalgroup\.com$/i.test(origin) ||
        /^https:\/\/([a-z0-9-]+\.)?cakeboot\.com$/i.test(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ) {
        return origin;
      }
      return '';
    },
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
  })
);

// Global security headers + per-request CSP nonce + no-store on sensitive responses
app.use('*', async (c, next) => {
  const nonce = generateUrlSafeToken(16);
  c.set('cspNonce', nonce);
  await next();
  const p = c.req.path;
  const isEmbedPage = p.startsWith('/embed/');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  if (!isEmbedPage) {
    c.res.headers.set('X-Frame-Options', 'DENY');
  }
  c.res.headers.set('Referrer-Policy', 'no-referrer');
  c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (p !== '/favicon.svg' && p !== '/favicon.ico') {
    const isAuthPage =
      isEmbedPage ||
      p.startsWith('/unsubscribe/') ||
      p.startsWith('/unsubscribe-buyer/') ||
      p === '/login' ||
      p === '/login/2fa' ||
      p === '/logout' ||
      p === '/auth/verify' ||
      p === '/auth/reset';
    const scriptPolicy = isEmbedPage
      ? `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`
      : isAuthPage
        ? `script-src 'self' 'nonce-${nonce}'`
        : `script-src 'self' 'unsafe-inline'; script-src-elem 'self' 'nonce-${nonce}'`;
    const frameSrc = isEmbedPage ? `frame-src https://challenges.cloudflare.com; ` : '';
    const connectSrc = isEmbedPage ? `connect-src 'self' https://challenges.cloudflare.com;` : `connect-src 'self';`;
    const frameAncestors = isEmbedPage
      ? "frame-ancestors 'self' https://bootstrapdigitalgroup.com https://*.bootstrapdigitalgroup.com https://cakeboot.com https://*.cakeboot.com"
      : "frame-ancestors 'none'";
    c.res.headers.set(
      'Content-Security-Policy',
      `default-src 'self'; ${scriptPolicy}; ${frameSrc}style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' data:; ${connectSrc} ${frameAncestors}; base-uri 'self'; form-action 'self'`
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
  'automations',
  'capacities',
  'leads',
  'monetize',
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
  outreach_auto_send_enabled: boolean;
  outreach_auto_send_daily_cap: number;
  outreach_auto_send_campaign: string;
  outreach_require_approval: boolean;
  spam_auto_send_enabled: boolean;
  spam_auto_send_daily_cap: number;
  ai_auto_reply_enabled: boolean;
  ai_auto_reply_min_confidence: number;
  ai_auto_reply_delay_min: number;
  admin_display_name: string;
  admin_avatar_url: string;
  session_ttl_days: number;
  admin_totp_enabled: boolean;
  brave_enabled: boolean;
  brave_monthly_quota: number;
  has_brave_api_key: boolean;
  brave_api_key_hint: string;
  brevo_enabled: boolean;
  brevo_sender_name: string;
  brevo_sender_email: string;
  has_brevo_api_key: boolean;
  brevo_api_key_hint: string;
  has_brevo_webhook_secret: boolean;
  updated_at?: string;
}

function maskApiKeyHint(k: string): string {
  const s = k.trim();
  if (!s) return '';
  if (s.length <= 8) return '••••' + s.slice(-2);
  return s.slice(0, 4) + '••••' + s.slice(-4);
}

let _companySettingsCache: { ts: number; value: CompanySettings } | null = null;
let _scoutStateCache: { ts: number; payload: Record<string, unknown> } | null = null;
let _campaignsCache: { ts: number; payload: Record<string, unknown> } | null = null;
let _monetizeOverviewCache: { ts: number; payload: Record<string, unknown> } | null = null;
let _automationsCache: { ts: number; payload: Record<string, unknown> } | null = null;
let _capacitiesCache: { ts: number; payload: Record<string, unknown> } | null = null;

async function getCompanySettings(db: D1Database, env: AppEnv): Promise<CompanySettings> {
  if (_companySettingsCache && Date.now() - _companySettingsCache.ts < 60_000) {
    return _companySettingsCache.value;
  }
  const row = await db.prepare('SELECT * FROM company_settings WHERE id = 1').first<Record<string, unknown>>();
  const rawTtl = Number(row?.session_ttl_days ?? 7);
  const ttlDays = Number.isFinite(rawTtl) && rawTtl >= 1 && rawTtl <= 30 ? Math.round(rawTtl) : 7;
  const value: CompanySettings = {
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
    outreach_daily_cap: Number(row?.outreach_daily_cap ?? 0),
    outreach_auto_send_enabled: Boolean(Number(row?.outreach_auto_send_enabled ?? 1)),
    outreach_auto_send_daily_cap: Math.max(1, Math.min(300, Math.round(Number(row?.outreach_auto_send_daily_cap ?? 10)))),
    outreach_auto_send_campaign: String(row?.outreach_auto_send_campaign || 'bdg-local'),
    outreach_require_approval: Boolean(Number(row?.outreach_require_approval ?? 0)),
    spam_auto_send_enabled: Boolean(Number(row?.spam_auto_send_enabled ?? 1)),
    spam_auto_send_daily_cap: Math.max(1, Math.min(200, Math.round(Number(row?.spam_auto_send_daily_cap ?? 3)))),
    ai_auto_reply_enabled: Boolean(Number(row?.ai_auto_reply_enabled ?? 0)),
    ai_auto_reply_min_confidence: Math.max(50, Math.min(100, Math.round(Number(row?.ai_auto_reply_min_confidence ?? 85)))),
    ai_auto_reply_delay_min: Math.max(5, Math.min(1440, Math.round(Number(row?.ai_auto_reply_delay_min ?? 120)))),
    admin_display_name: String(row?.admin_display_name || 'admin'),
    admin_avatar_url: String(row?.admin_avatar_url || env.USER_AVATAR_URL || ''),
    session_ttl_days: ttlDays,
    admin_totp_enabled: Boolean(Number(row?.admin_totp_enabled || 0)),
    brave_enabled: Boolean(Number(row?.brave_enabled ?? 1)),
    brave_monthly_quota: Math.max(0, Math.round(Number(row?.brave_monthly_quota ?? 995))),
    has_brave_api_key: Boolean(String(row?.brave_api_key_enc || '').trim()),
    brave_api_key_hint: String(row?.brave_api_key_hint || ''),
    brevo_enabled: Boolean(Number(row?.brevo_enabled ?? 1)),
    brevo_sender_name: String(row?.brevo_sender_name || ''),
    brevo_sender_email: String(row?.brevo_sender_email || ''),
    has_brevo_api_key: Boolean(String(row?.brevo_api_key_enc || '').trim() || env.BREVO_API_KEY?.trim()),
    brevo_api_key_hint: String(row?.brevo_api_key_hint || (env.BREVO_API_KEY?.trim() ? 'Worker Secret' : '')),
    has_brevo_webhook_secret: Boolean(String(row?.brevo_webhook_secret_enc || '').trim() || env.BREVO_WEBHOOK_SECRET?.trim()),
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  };
  _companySettingsCache = { ts: Date.now(), value };
  return value;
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
  <form method="POST" action="/login" autocomplete="on">
    <input type="hidden" name="next" value="${escapeHtml(nextPath)}"/>
    <label for="u">Username or Email</label><input id="u" name="username" type="text" placeholder="admin or you@company.com" required autocomplete="username" autofocus/>
    <div class="lbl-row">
      <label for="p">Password</label>
      <button type="button" class="link" data-pane="reset">Forgot password?</button>
    </div>
    <input id="p" name="password" type="password" required autocomplete="current-password"/>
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

    const origin = getAppBaseUrl(c.env, c.req.url);
    const cs = await getCompanySettings(c.env.DB, c.env);
    const isStagingNonAdmin = c.env.STAGING_MODE === 'true' && !target.deliverDirectInStaging && Boolean(c.env.STAGING_TEST_EMAIL);
    const deliverTo = isStagingNonAdmin ? String(c.env.STAGING_TEST_EMAIL) : target.email;
    const stagingPrefix = isStagingNonAdmin ? `[STAGING for ${target.email}] ` : '';

    const isStagingEnv = c.env.STAGING_MODE === 'true';
    const authStagingBanner = isStagingNonAdmin
      ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;border-radius:9px;font-size:12.5px;margin-bottom:16px;"><strong>STAGING REDIRECT</strong> &mdash; Intended recipient: <code>${escapeHtml(target.email)}</code></div>`
      : '';

    if (purpose === 'magic_login') {
      const link = `${origin}/auth/verify?token=${encodeURIComponent(rawToken)}${nextPath !== '/' ? `&next=${encodeURIComponent(nextPath)}` : ''}`;
      await sendAuthEmailViaBrevo(c.env, {
        toEmail: deliverTo,
        subject: `${stagingPrefix}Your one-time sign-in link — ${cs.company_name}`,
        textContent: `Click to sign in to ${cs.company_name} (${cs.tagline}):\n\n${link}\n\nThis single-use link expires in 15 minutes. If you did not request it, you can safely ignore this email.`,
        htmlContent: renderCakebootTransactionalEmail({
          companyName: cs.company_name,
          categoryBadge: 'SIGN-IN LINK',
          headline: `One-time sign-in to ${cs.tagline}`,
          subheadline: 'Passwordless encrypted session authentication.',
          stagingBannerHtml: authStagingBanner,
          kvRows: [
            { label: 'Account', valueHtml: `<strong>${escapeHtml(target.username)}</strong>` },
            { label: 'Role', valueHtml: `<span style="text-transform:capitalize;font-weight:600;">${escapeHtml(target.role)}</span>` },
            { label: 'Expires In', valueHtml: '15 minutes (single-use)' },
          ],
          actions: [{ label: 'Sign In to Cakeboot v2.0', url: link, variant: 'primary' }],
          directLinkUrl: link,
          footerNoteHtml: 'If you did not request this sign-in link, you can safely ignore this email — your account remains protected.',
          isStaging: isStagingEnv,
        }),
      });
      await logAudit(c.env.DB, c.req.raw, c.env, { actor: target.username, role: target.role, action: 'auth.magic_link_sent', target: target.email });
    } else {
      const link = `${origin}/auth/reset?token=${encodeURIComponent(rawToken)}`;
      await sendAuthEmailViaBrevo(c.env, {
        toEmail: deliverTo,
        subject: `${stagingPrefix}Reset your admin password — ${cs.company_name}`,
        textContent: `Reset your ${cs.company_name} admin password:\n\n${link}\n\nThis single-use link expires in 15 minutes. If you did not request a password reset, ignore this email.`,
        htmlContent: renderCakebootTransactionalEmail({
          companyName: cs.company_name,
          categoryBadge: 'SECURITY',
          headline: 'Reset your Cakeboot v2.0 password',
          subheadline: `A password reset was requested for ${target.email}.`,
          stagingBannerHtml: authStagingBanner,
          introHtml: '<p style="margin:0;">Click below to choose a new password. Completing this reset automatically signs out all other active sessions.</p>',
          actions: [{ label: 'Reset Password', url: link, variant: 'primary' }],
          directLinkUrl: link,
          footerNoteHtml: 'This single-use link expires in <strong>15 minutes</strong>. If you did not request a password reset, no action is needed.',
          isStaging: isStagingEnv,
        }),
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
    _companySettingsCache = null;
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
    c.req.path === '/api/webhooks/brevo' ||
    c.req.path === '/api/public/form-config' ||
    c.req.path === '/api/public/inquiries' ||
    c.req.path === '/api/public/applicants' ||
    c.req.path === '/embed/contact' ||
    c.req.path === '/embed/careers' ||
    c.req.path === '/embed/ticket' ||
    c.req.path === '/login' ||
    c.req.path === '/login/2fa' ||
    c.req.path === '/logout' ||
    c.req.path === '/auth/request-link' ||
    c.req.path === '/auth/verify' ||
    c.req.path === '/auth/reset' ||
    c.req.path === '/favicon.svg' ||
    c.req.path === '/favicon.ico' ||
    /^\/i\/[A-Za-z0-9_-]{24,64}$/.test(c.req.path) ||
    /^\/secure-intake\/[A-Za-z0-9_-]{24,80}$/.test(c.req.path) ||
    /^\/unsubscribe\/[A-Za-z0-9_-]{16,80}$/.test(c.req.path) ||
    /^\/unsubscribe-buyer\/[A-Za-z0-9_-]{16,80}$/.test(c.req.path) ||
    /^\/unsubscribe-newsletter\/[A-Za-z0-9_-]{16,80}$/.test(c.req.path)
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
  const reqUrl = new URL(c.req.url);
  const target = safeNextPath(reqUrl.pathname + reqUrl.search);
  return c.redirect(target !== '/' ? `/login?next=${encodeURIComponent(target)}` : '/login');
});

// Enforce Role-Based Access Control across Finance (Director+), Vault Read (Partner+), Admin (Vault writes, Settings, Team writes), and Operations writes (Director+)
app.use('*', async (c, next) => {
  const p = c.req.path;
  const m = c.req.method;

  const isVaultPage = p === '/vault';
  const isVaultReadApi =
    (p === '/api/vault' && m === 'GET') ||
    (m === 'POST' && /^\/api\/vault\/\d+\/(reveal|totp)$/.test(p));
  const isVaultWriteApi =
    (p === '/api/vault' && m === 'POST') ||
    (p === '/api/vault/group-status' && m === 'POST') ||
    (p === '/api/vault/groups' && m === 'POST') ||
    (m === 'PATCH' && /^\/api\/vault\/\d+$/.test(p));

  const isAdminPage = p === '/settings';
  const isAdminApi =
    (p === '/api/vault' && m !== 'GET' && !isVaultWriteApi) ||
    (p.startsWith('/api/vault/') && !isVaultReadApi && !isVaultWriteApi) ||
    p === '/api/settings' ||
    p === '/api/audit-logs' ||
    p.startsWith('/api/auth/totp/') ||
    (m === 'POST' && p.startsWith('/api/applicants/') && p.endsWith('/hire'));

  const isFinancePage = p === '/invoices' || p === '/ledger' || p === '/ecosystem' || p === '/automations' || p === '/capacities' || p === '/monetize';
  const isSpamBuyerUpsertWebhook = m === 'POST' && p === '/api/spam-buyers/upsert';
  const isAutomationReportWebhook = m === 'POST' && p === '/api/automations/report';
  const isCapacitiesReportWebhook = m === 'POST' && p === '/api/capacities/report';
  const isFinanceApi =
    p === '/api/invoices' ||
    p.startsWith('/api/invoices/') ||
    p === '/api/transactions' ||
    p.startsWith('/api/transactions/') ||
    p === '/api/ecosystem' ||
    p.startsWith('/api/ecosystem/') ||
    ((p === '/api/automations' || p.startsWith('/api/automations/')) && !isAutomationReportWebhook) ||
    ((p === '/api/capacities' || p.startsWith('/api/capacities/')) && !isCapacitiesReportWebhook) ||
    p === '/api/monetize' ||
    p.startsWith('/api/monetize/') ||
    ((p === '/api/spam-buyers' || p.startsWith('/api/spam-buyers/')) && !isSpamBuyerUpsertWebhook);

  const isClientNotePost = m === 'POST' && /^\/api\/clients\/\d+\/notes$/.test(p);
  const isSiteHealthWebhook = m === 'PATCH' && p.startsWith('/api/sites/') && p.endsWith('/health');
  const isDirectorWriteApi =
    ((p === '/api/clients' || p.startsWith('/api/clients/')) && m !== 'GET' && !isClientNotePost) ||
    ((p === '/api/sites' || p.startsWith('/api/sites/')) && m !== 'GET' && !isSiteHealthWebhook) ||
    ((p === '/api/services' || p.startsWith('/api/services/')) && m !== 'GET') ||
    ((p === '/api/team' || p.startsWith('/api/team/')) && m !== 'GET') ||
    (m === 'DELETE' && (p.startsWith('/api/leads/') || p.startsWith('/api/inquiries/') || p.startsWith('/api/applicants/'))) ||
    (m === 'POST' && p.endsWith('/reply') && (p.startsWith('/api/inquiries/') || p.startsWith('/api/applicants/'))) ||
    (m === 'POST' && (p.endsWith('/send') || p.endsWith('/convert')) && p.startsWith('/api/leads/')) ||
    (p.startsWith('/api/leads/auto-send') && m !== 'GET');

  if (!isVaultPage && !isVaultReadApi && !isAdminPage && !isAdminApi && !isFinancePage && !isFinanceApi && !isDirectorWriteApi) return next();

  const ctx = await resolveRequestRole(c.req.raw, c.env);

  if (isVaultPage || isVaultReadApi) {
    if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.partner) {
      if (isVaultReadApi) {
        return c.json({ error: 'Access denied: Partner, Director, or Admin role required.' }, 403);
      }
      return c.redirect('/overview?denied=vault');
    }
  }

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
    _companySettingsCache = null;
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
  _companySettingsCache = null;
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
  _companySettingsCache = null;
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

// Verify Brevo Outbound Webhook requests (supports Authorization: Bearer <token>, Authorization: Basic <user:token>, or X-Brevo-Secret)
function checkBrevoWebhookAuth(req: Request, env: AppEnv): boolean {
  const secrets = [env.BREVO_WEBHOOK_SECRET?.trim(), env.API_TOKEN?.trim()].filter((s): s is string => Boolean(s));
  if (secrets.length === 0) return true; // local dev without token configured

  const matchesAny = (candidate: string): boolean => {
    const clean = candidate.trim();
    if (!clean) return false;
    return secrets.some((sec) => timingSafeMatch(clean, sec));
  };

  const auth = req.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) {
    if (matchesAny(auth.slice(7))) return true;
  } else if (auth.startsWith('Basic ')) {
    try {
      const decoded = atob(auth.slice(6).trim());
      const idx = decoded.indexOf(':');
      const user = idx >= 0 ? decoded.slice(0, idx) : decoded;
      const pass = idx >= 0 ? decoded.slice(idx + 1) : '';
      if (matchesAny(pass) || matchesAny(user)) return true;
    } catch {
      // ignore invalid base64
    }
  }

  const headerSecret = req.headers.get('X-Brevo-Secret') || req.headers.get('X-Webhook-Secret') || '';
  if (headerSecret && matchesAny(headerSecret)) return true;
  return false;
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

let _dashActivityCache: { ts: number; value: { found24h: number; qual24h: number; leadEmails24h: number; spamEmails24h: number; hotOpens7d: number; engagedLeads7d: number; engagedBuyers7d: number } } | null = null;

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
    c.env.DB.prepare('SELECT COUNT(*) as total, SUM(CASE WHEN cdn_provider="cloudflare" THEN 1 ELSE 0 END) as cf_cdn, SUM(CASE WHEN uptime_status="down" THEN 1 ELSE 0 END) as down FROM sites WHERE COALESCE(is_inactive, 0) = 0')
      .first<{ total: number; cf_cdn: number; down: number }>(),
    c.env.DB.prepare("SELECT id, name, billing_cadence, recurring_amount, next_billing_date, payment_method, status FROM clients WHERE status IN ('active','retiring') AND next_billing_date IS NOT NULL ORDER BY next_billing_date ASC LIMIT 8")
      .all(),
    c.env.DB.prepare("SELECT category, ROUND(SUM(amount),2) as total, COUNT(*) as cnt FROM transactions WHERE type='expense' AND tx_date LIKE ? GROUP BY category ORDER BY total DESC")
      .bind(dateLike)
      .all(),
    c.env.DB.prepare("SELECT DISTINCT substr(tx_date, 1, 4) AS y FROM transactions WHERE length(tx_date) >= 4 ORDER BY y DESC").all(),
  ]);

  let activity = _dashActivityCache && Date.now() - _dashActivityCache.ts < 60_000 ? _dashActivityCache.value : null;
  if (!activity) {
    const [lead24, sent24, spam24, hot7, engLeads7, engBuyers7] = await Promise.all([
      c.env.DB.prepare("SELECT COUNT(*) AS found_24h, SUM(CASE WHEN status IN ('qualified','approved') THEN 1 ELSE 0 END) AS qual_24h FROM leads WHERE created_at >= datetime('now', '-24 hours')")
        .first<{ found_24h: number; qual_24h: number }>()
        .catch(() => null),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM lead_outreach_attempts WHERE is_test_mode = 0 AND sent_at >= datetime('now', '-24 hours')")
        .first<{ cnt: number }>()
        .catch(() => null),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM spam_prospects WHERE pitched_at IS NOT NULL AND pitched_at >= datetime('now', '-24 hours')")
        .first<{ cnt: number }>()
        .catch(() => null),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM leads
         WHERE status NOT IN ('replied', 'won', 'do_not_contact', 'archived', 'dismissed')
           AND sent_at IS NOT NULL
           AND sent_at >= datetime('now', '-7 days')
           AND (
             (clicked_at IS NOT NULL AND (julianday(clicked_at) - julianday(sent_at)) * 86400 >= 120)
             OR (SELECT COUNT(*) FROM brevo_events be WHERE be.lead_id = leads.id AND be.event_type IN ('opened','proxy_opened','clicked') AND (julianday(be.event_at) - julianday(leads.sent_at)) * 86400 >= 120) >= 2
           )`
      )
        .first<{ cnt: number }>()
        .catch(() => null),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM leads WHERE (status = 'replied' OR replied_at IS NOT NULL) AND COALESCE(replied_at, updated_at) >= datetime('now', '-7 days')")
        .first<{ cnt: number }>()
        .catch(() => null),
      c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM spam_prospects WHERE (status = 'replied' OR replied_at IS NOT NULL) AND COALESCE(replied_at, updated_at) >= datetime('now', '-7 days')")
        .first<{ cnt: number }>()
        .catch(() => null),
    ]);
    activity = {
      found24h: Number(lead24?.found_24h || 0),
      qual24h: Number(lead24?.qual_24h || 0),
      leadEmails24h: Number(sent24?.cnt || 0),
      spamEmails24h: Number(spam24?.cnt || 0),
      hotOpens7d: Number(hot7?.cnt || 0),
      engagedLeads7d: Number(engLeads7?.cnt || 0),
      engagedBuyers7d: Number(engBuyers7?.cnt || 0),
    };
    _dashActivityCache = { ts: Date.now(), value: activity };
  }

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
      leadsFound24h: activity.found24h,
      leadsQualified24h: activity.qual24h,
      emailsSent24h: activity.leadEmails24h + activity.spamEmails24h,
      leadEmailsSent24h: activity.leadEmails24h,
      spamEmailsSent24h: activity.spamEmails24h,
      hotOpens7d: activity.hotOpens7d,
      engagedProspects7d: activity.engagedLeads7d + activity.engagedBuyers7d,
      engagedLeads7d: activity.engagedLeads7d,
      engagedBuyers7d: activity.engagedBuyers7d,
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

app.get('/api/clients/:id/overview', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client id' }, 400);
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const canViewFinance = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director;
  const canViewVault = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.partner;

  const client = await c.env.DB.prepare('SELECT * FROM clients WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!client) return c.json({ error: 'Client not found' }, 404);

  const [sitesRes, notesRes, invRes, txRes, vaultRes, teamRes, cardsRes] = await Promise.all([
    c.env.DB.prepare(
      'SELECT id, domain, host_provider, registrar, cdn_provider, ssl_provider, ssl_expires_at, domain_expires_at, uptime_status, last_checked_at, admin_url, notes FROM sites WHERE client_id = ? ORDER BY domain ASC'
    ).bind(id).all<Record<string, unknown>>(),
    c.env.DB.prepare(
      'SELECT id, client_id, author, author_role, body, created_at FROM client_notes WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT 100'
    ).bind(id).all<Record<string, unknown>>(),
    canViewFinance
      ? c.env.DB.prepare(
          'SELECT id, invoice_no, invoice_date, due_date, payable_amount, status, sent_at, paid_at, payment_ref, share_token FROM invoices WHERE client_id = ? AND is_deleted = 0 ORDER BY invoice_date DESC, id DESC LIMIT 25'
        ).bind(id).all<Record<string, unknown>>()
      : Promise.resolve({ results: [] as Record<string, unknown>[] }),
    canViewFinance
      ? c.env.DB.prepare(
          'SELECT id, tx_date, type, category, description, amount, payment_source, is_billable, billed_invoice_id FROM transactions WHERE client_id = ? ORDER BY tx_date DESC, id DESC LIMIT 25'
        ).bind(id).all<Record<string, unknown>>()
      : Promise.resolve({ results: [] as Record<string, unknown>[] }),
    canViewVault
      ? c.env.DB.prepare(
          'SELECT id, domain, account_label, category, login_url, username, has_password, has_totp, payment_verified_at FROM domain_secrets WHERE client_id = ? ORDER BY category ASC, account_label ASC'
        ).bind(id).all<Record<string, unknown>>()
      : Promise.resolve({ results: [] as Record<string, unknown>[] }),
    c.env.DB.prepare(
      `SELECT id, name, email, role, status, managed_client_ids FROM team_members
       WHERE status = 'active' AND role IN ('admin', 'director', 'partner', 'associate')
       ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'director' THEN 1 WHEN 'partner' THEN 2 WHEN 'associate' THEN 3 ELSE 4 END, name ASC`
    ).all<Record<string, unknown>>(),
    canViewFinance
      ? c.env.DB.prepare(
          `SELECT id, client_id, card_label, brand, cardholder_name, last4, exp_month, exp_year, billing_zip,
                  is_default, has_full_number, has_cvv, notes, created_at, updated_at
           FROM client_payment_cards WHERE client_id = ? ORDER BY is_default DESC, id DESC`
        ).bind(id).all<Record<string, unknown>>()
      : Promise.resolve({ results: [] as Record<string, unknown>[] }),
  ]);

  const sites = sitesRes.results || [];
  const invoices = invRes.results || [];
  const transactions = txRes.results || [];
  const vault = vaultRes.results || [];
  const notes = notesRes.results || [];
  const paymentCards = cardsRes.results || [];
  const accessScopeByRole: Record<string, string> = {
    admin: 'Full Access (Finance + Cards + Vault + Ops + Settings)',
    director: 'Finance + Cards + Vault + Ops',
    partner: 'Vault + Ops (No Finance / No Cards)',
    associate: 'Ops Only (No Finance / No Vault)',
  };
  const accountsWithAccess = (teamRes.results || [])
    .filter((m) => {
      if (String(m.role || '') === 'admin') return true;
      try {
        const arr = JSON.parse(String(m.managed_client_ids || '[]'));
        if (Array.isArray(arr) && (arr.includes('all') || arr.includes(id) || arr.includes(String(id)))) return true;
      } catch {
        // ignore
      }
      return false;
    })
    .map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email || '',
      role: String(m.role || 'associate'),
      access_scope: accessScopeByRole[String(m.role || 'associate')] || 'Ops Only',
    }));

  const paidTotal = canViewFinance
    ? invoices.filter((i) => i.status === 'paid').reduce((a, i) => a + Number(i.payable_amount || 0), 0)
    : 0;
  const openInvoices = canViewFinance
    ? invoices.filter((i) => ['unpaid', 'closed', 'invoiced', 'sent'].includes(String(i.status || '')))
    : [];
  const openTotal = openInvoices.reduce((a, i) => a + Number(i.payable_amount || 0), 0);
  const unbilledTx = canViewFinance
    ? transactions.filter((t) => Number(t.is_billable || 0) === 1 && !t.billed_invoice_id)
    : [];
  const unbilledTotal = unbilledTx.reduce((a, t) => a + Number(t.amount || 0), 0);

  const safeClient = {
    ...client,
    ...(canViewFinance ? {} : { recurring_amount: 0 }),
  };

  return c.json({
    ok: true,
    client: safeClient,
    canViewFinance,
    canViewVault,
    kpis: {
      sitesTotal: sites.length,
      sitesUp: sites.filter((s) => s.uptime_status === 'up').length,
      sitesDown: sites.filter((s) => s.uptime_status === 'down').length,
      sitesCloudflare: sites.filter((s) => String(s.cdn_provider || '').toLowerCase().includes('cloudflare')).length,
      paidTotal: Math.round(paidTotal * 100) / 100,
      openTotal: Math.round(openTotal * 100) / 100,
      openCount: openInvoices.length,
      invoiceCount: invoices.length,
      unbilledCount: unbilledTx.length,
      unbilledTotal: Math.round(unbilledTotal * 100) / 100,
      vaultCount: vault.length,
      noteCount: notes.length,
      cardCount: paymentCards.length,
      accessCount: accountsWithAccess.length,
    },
    sites,
    invoices,
    transactions,
    vault,
    notes,
    accountsWithAccess,
    paymentCards,
  });
});

// Client Payment Credit Cards (Director/Admin Only, AES-256-GCM Encrypted Optional PAN/CVV)
app.post('/api/clients/:id/cards', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const clientId = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  const brand = String(b.brand || 'Visa').trim().slice(0, 32);
  const expMonth = Number(b.exp_month);
  let expYear = Number(b.exp_year);
  if (expYear > 0 && expYear < 100) expYear += 2000;
  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) return c.json({ error: 'Expiration month must be 1–12' }, 400);
  if (!Number.isInteger(expYear) || expYear < 2000 || expYear > 2099) return c.json({ error: 'Expiration year must be 2000–2099' }, 400);

  const rawPan = String(b.card_number || '').replace(/\D+/g, '');
  let last4 = String(b.last4 || '').replace(/\D+/g, '').slice(-4);
  if (rawPan.length >= 12) last4 = rawPan.slice(-4);
  if (!/^\d{4}$/.test(last4)) return c.json({ error: 'Enter the last 4 digits (or a valid card number)' }, 400);

  const rawCvv = String(b.cvv || '').replace(/\D+/g, '').slice(0, 4);
  const panEnc = rawPan.length >= 12 ? await encryptVaultText(rawPan, c.env) : '';
  const cvvEnc = rawCvv.length >= 3 ? await encryptVaultText(rawCvv, c.env) : '';
  const isDefault = b.is_default ? 1 : 0;

  if (isDefault) {
    await c.env.DB.prepare('UPDATE client_payment_cards SET is_default = 0 WHERE client_id = ?').bind(clientId).run();
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO client_payment_cards (
      client_id, card_label, brand, cardholder_name, last4, exp_month, exp_year, billing_zip,
      is_default, card_number_enc, cvv_enc, has_full_number, has_cvv, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    clientId,
    String(b.card_label || '').trim().slice(0, 80),
    brand,
    String(b.cardholder_name || '').trim().slice(0, 120),
    last4,
    expMonth,
    expYear,
    String(b.billing_zip || '').trim().slice(0, 20),
    isDefault,
    panEnc,
    cvvEnc,
    panEnc ? 1 : 0,
    cvvEnc ? 1 : 0,
    String(b.notes || '').trim().slice(0, 500)
  ).run();

  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'client_card.create', target: `client:${clientId} ${brand} *${last4}` });
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
});

app.patch('/api/clients/:id/cards/:cardId', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const clientId = Number(c.req.param('id'));
  const cardId = Number(c.req.param('cardId'));
  const existing = await c.env.DB.prepare('SELECT * FROM client_payment_cards WHERE id = ? AND client_id = ?').bind(cardId, clientId).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Card not found' }, 404);

  const b = await c.req.json<Record<string, unknown>>();
  const brand = b.brand !== undefined ? String(b.brand).trim().slice(0, 32) : String(existing.brand || 'Visa');
  const expMonth = b.exp_month !== undefined ? Number(b.exp_month) : Number(existing.exp_month);
  let expYear = b.exp_year !== undefined ? Number(b.exp_year) : Number(existing.exp_year);
  if (expYear > 0 && expYear < 100) expYear += 2000;
  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) return c.json({ error: 'Invalid expiration month' }, 400);
  if (!Number.isInteger(expYear) || expYear < 2000 || expYear > 2099) return c.json({ error: 'Invalid expiration year' }, 400);

  let last4 = b.last4 !== undefined ? String(b.last4).replace(/\D+/g, '').slice(-4) : String(existing.last4);
  let panEnc = String(existing.card_number_enc || '');
  let hasPan = Number(existing.has_full_number || 0);
  if (b.clear_sensitive === true) {
    panEnc = '';
    hasPan = 0;
  } else if (typeof b.card_number === 'string' && b.card_number.replace(/\D+/g, '').length >= 12) {
    const clean = b.card_number.replace(/\D+/g, '');
    last4 = clean.slice(-4);
    panEnc = await encryptVaultText(clean, c.env);
    hasPan = 1;
  }
  if (!/^\d{4}$/.test(last4)) return c.json({ error: 'Last 4 digits required' }, 400);

  let cvvEnc = String(existing.cvv_enc || '');
  let hasCvv = Number(existing.has_cvv || 0);
  if (b.clear_sensitive === true) {
    cvvEnc = '';
    hasCvv = 0;
  } else if (typeof b.cvv === 'string' && b.cvv.replace(/\D+/g, '').length >= 3) {
    cvvEnc = await encryptVaultText(b.cvv.replace(/\D+/g, '').slice(0, 4), c.env);
    hasCvv = 1;
  }

  const isDefault = b.is_default !== undefined ? (b.is_default ? 1 : 0) : Number(existing.is_default || 0);
  if (isDefault) {
    await c.env.DB.prepare('UPDATE client_payment_cards SET is_default = 0 WHERE client_id = ?').bind(clientId).run();
  }

  await c.env.DB.prepare(
    `UPDATE client_payment_cards SET
      card_label = ?, brand = ?, cardholder_name = ?, last4 = ?, exp_month = ?, exp_year = ?, billing_zip = ?,
      is_default = ?, card_number_enc = ?, cvv_enc = ?, has_full_number = ?, has_cvv = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ? AND client_id = ?`
  ).bind(
    b.card_label !== undefined ? String(b.card_label).trim().slice(0, 80) : String(existing.card_label || ''),
    brand,
    b.cardholder_name !== undefined ? String(b.cardholder_name).trim().slice(0, 120) : String(existing.cardholder_name || ''),
    last4,
    expMonth,
    expYear,
    b.billing_zip !== undefined ? String(b.billing_zip).trim().slice(0, 20) : String(existing.billing_zip || ''),
    isDefault,
    panEnc,
    cvvEnc,
    hasPan,
    hasCvv,
    b.notes !== undefined ? String(b.notes).trim().slice(0, 500) : String(existing.notes || ''),
    cardId,
    clientId
  ).run();

  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'client_card.update', target: `client:${clientId} card:${cardId} *${last4}` });
  return c.json({ ok: true, id: cardId });
});

app.post('/api/clients/:id/cards/:cardId/reveal', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const clientId = Number(c.req.param('id'));
  const cardId = Number(c.req.param('cardId'));
  const row = await c.env.DB.prepare('SELECT brand, last4, card_number_enc, cvv_enc FROM client_payment_cards WHERE id = ? AND client_id = ?').bind(cardId, clientId).first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Card not found' }, 404);

  const cardNumber = row.card_number_enc ? await decryptVaultText(String(row.card_number_enc), c.env) : '';
  const cvv = row.cvv_enc ? await decryptVaultText(String(row.cvv_enc), c.env) : '';
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'client_card.reveal', target: `client:${clientId} ${row.brand} *${row.last4}` });
  return c.json({ ok: true, card_number: cardNumber, cvv });
});

app.delete('/api/clients/:id/cards/:cardId', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const clientId = Number(c.req.param('id'));
  const cardId = Number(c.req.param('cardId'));
  await c.env.DB.prepare('DELETE FROM client_payment_cards WHERE id = ? AND client_id = ?').bind(cardId, clientId).run();
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'client_card.delete', target: `client:${clientId} card:${cardId}` });
  return c.json({ ok: true, id: cardId });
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
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
});

function parseHubCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  return rows;
}

function findHubCsvCol(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  for (const cand of candidates) {
    const idx = norm.findIndex((h) => h === cand || h.includes(cand));
    if (idx >= 0) return idx;
  }
  return -1;
}

app.post('/api/leads/import-csv', async (c) => {
  const b = await c.req.json<{ csv?: string; campaign?: string }>().catch(() => ({ csv: '', campaign: 'bdg-local' }));
  const rows = parseHubCsv(b.csv || '');
  if (rows.length < 2) return c.json({ error: 'CSV must include a header row and at least 1 data row.' }, 400);
  const hdr = rows[0];
  const iComp = findHubCsvCol(hdr, ['company name', 'company', 'business', 'organization', 'name']);
  const iEmail = findHubCsvCol(hdr, ['contact email', 'email', 'e-mail']);
  const iDom = findHubCsvCol(hdr, ['root domain', 'domain', 'website', 'url']);
  const iCity = findHubCsvCol(hdr, ['city', 'location']);
  const iPhone = findHubCsvCol(hdr, ['phone', 'telephone']);
  const iIssues = findHubCsvCol(hdr, ['notes', 'issues', 'summary', 'description']);
  if (iComp < 0 && iEmail < 0 && iDom < 0) return c.json({ error: 'CSV header must include Company, Email, or Website/Domain.' }, 400);

  const campaign = String(b.campaign || 'bdg-local').trim() || 'bdg-local';
  let imported = 0;
  let skipped = 0;
  for (const r of rows.slice(1, 501)) {
    const comp = (iComp >= 0 ? r[iComp] : '') || '';
    const email = (iEmail >= 0 ? r[iEmail] : '').toLowerCase();
    let dom = (iDom >= 0 ? r[iDom] : '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].trim();
    if (!dom && email.includes('@')) dom = email.split('@')[1];
    if (!dom && comp) dom = comp.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv-lead';
    if (!comp && !email && !dom) { skipped++; continue; }
    const res = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO leads (root_domain, website_url, company_name, contact_email, contact_phone, city, campaign, source, status, score, issues_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'csv_import', 'qualified', 65, ?)`
    )
      .bind(
        dom.slice(0, 140),
        dom.includes('.') && !dom.endsWith('.csv-lead') ? `https://${dom}` : '',
        (comp || dom).slice(0, 160),
        email.slice(0, 160),
        (iPhone >= 0 ? r[iPhone] || '' : '').slice(0, 40),
        (iCity >= 0 ? r[iCity] || '' : '').slice(0, 80),
        campaign,
        (iIssues >= 0 ? r[iIssues] || '' : 'Imported via CSV').slice(0, 500)
      )
      .run();
    if (Number(res.meta.changes || 0) > 0) imported++;
    else skipped++;
  }
  return c.json({ ok: true, imported, skipped });
});

app.post('/api/clients/import-csv', async (c) => {
  const b = await c.req.json<{ csv?: string }>().catch(() => ({ csv: '' }));
  const rows = parseHubCsv(b.csv || '');
  if (rows.length < 2) return c.json({ error: 'CSV must include a header row and at least 1 data row.' }, 400);
  const hdr = rows[0];
  const iName = findHubCsvCol(hdr, ['client name', 'client', 'project', 'company', 'name']);
  const iEmail = findHubCsvCol(hdr, ['billing email', 'email']);
  const iPay = findHubCsvCol(hdr, ['payment method', 'payment']);
  const iCad = findHubCsvCol(hdr, ['billing cadence', 'cadence', 'frequency']);
  const iAmt = findHubCsvCol(hdr, ['recurring amount', 'recurring', 'amount', 'retainer']);
  const iPlat = findHubCsvCol(hdr, ['platform', 'stack', 'cms']);
  const iNotes = findHubCsvCol(hdr, ['notes', 'note']);
  if (iName < 0) return c.json({ error: 'CSV header must include a Client or Name column.' }, 400);

  let imported = 0;
  let skipped = 0;
  for (const r of rows.slice(1, 501)) {
    const name = (r[iName] || '').trim();
    if (!name) { skipped++; continue; }
    const rawAmt = (iAmt >= 0 ? r[iAmt] || '0' : '0').replace(/[^0-9.-]/g, '');
    await c.env.DB.prepare(
      `INSERT INTO clients (name, status, billing_email, payment_method, billing_cadence, recurring_amount, platform, notes)
       VALUES (?, 'active', ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        name.slice(0, 140),
        (iEmail >= 0 ? r[iEmail] || '' : '').slice(0, 140),
        (iPay >= 0 && r[iPay] ? r[iPay].toLowerCase().slice(0, 20) : 'ach'),
        (iCad >= 0 && r[iCad] ? r[iCad].toLowerCase().slice(0, 30) : 'ad_hoc'),
        Number(rawAmt) || 0,
        (iPlat >= 0 ? r[iPlat] || '' : '').slice(0, 80),
        (iNotes >= 0 ? r[iNotes] || '' : 'Imported via CSV').slice(0, 500)
      )
      .run();
    imported++;
  }
  return c.json({ ok: true, imported, skipped });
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
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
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
  if (status === 'paid') {
    const invRow = await c.env.DB.prepare('SELECT client_id FROM invoices WHERE id = ?').bind(id).first<{ client_id: number }>();
    if (invRow?.client_id && c.env.API_TOKEN) {
      c.executionCtx.waitUntil(
        fetch('https://try.cakeboot.com/api/internal/partner-payment-sync', {
          method: 'POST',
          headers: { Authorization: `Bearer ${c.env.API_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ bdg_client_id: invRow.client_id, paid_date: new Date().toISOString().slice(0, 10) }),
        }).catch(() => {})
      );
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
  const shareOrigin = getAppBaseUrl(c.env, c.req.url);
  const shareUrl = `${shareOrigin}/i/${shareToken}`;
  const downloadUrl = `${shareUrl}?download=1`;

  const plainBody = (
    body.message ||
    `Hi ${invoice.client_name} team,\n\nPlease find attached Invoice #${invoice.invoice_no} dated ${invoice.invoice_date} in the amount of $${Number(invoice.payable_amount).toFixed(2)} from ${c.env.SENDER_NAME}.\n\nBest,\n${c.env.SENDER_NAME}`
  ).trim();

  const textContent = plainBody.includes(shareUrl)
    ? plainBody
    : `${plainBody}\n\nView Invoice Online: ${shareUrl}\nDownload PDF: ${downloadUrl}`;

  const invStagingBanner = isTestMode
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;padding:10px 14px;border-radius:9px;color:#92400e;font-size:12.5px;margin-bottom:16px;line-height:1.45;"><strong>${isStaging ? 'STAGING' : 'TEST'} MODE</strong> &mdash; Intended To: <code>${escapeHtml(body.to_emails || invoice.billing_email || '(none)')}</code></div>`
    : '';

  const invKvRows: BrandedEmailKvRow[] = [
    { label: 'Client / Project', valueHtml: `<strong>${escapeHtml(invoice.client_name)}</strong>` },
    { label: 'Invoice Number', valueHtml: `<code>#${escapeHtml(invoice.invoice_no)}</code>` },
    { label: 'Invoice Date', valueHtml: escapeHtml(invoice.invoice_date) },
    {
      label: 'Amount Due',
      valueHtml: `<span style="font-size:15px;font-weight:800;color:#0f172a;">$${Number(invoice.payable_amount).toFixed(2)}</span>`,
    },
    { label: 'Attached PDF', valueHtml: `<code>invoice-${escapeHtml(invoice.invoice_no)}.pdf</code>` },
  ];
  if (cs.payment_methods) {
    invKvRows.push({ label: 'Payment Methods', valueHtml: escapeHtml(cs.payment_methods) });
  }

  const htmlContent = renderCakebootTransactionalEmail({
    companyName: cs.company_name,
    categoryBadge: 'INVOICE',
    headline: `Invoice #${invoice.invoice_no} — $${Number(invoice.payable_amount).toFixed(2)}`,
    subheadline: `${cs.payment_terms || 'Net 30'} · PDF attached & available online below.`,
    stagingBannerHtml: invStagingBanner,
    introHtml: escapeHtml(plainBody).replace(/\n/g, '<br />'),
    kvRows: invKvRows,
    actions: [
      { label: 'View Invoice Online', url: shareUrl, variant: 'primary' },
      { label: 'Download PDF', url: downloadUrl, variant: 'secondary' },
    ],
    directLinkUrl: shareUrl,
    footerNoteHtml: cs.invoice_footer ? escapeHtml(cs.invoice_footer) : undefined,
    isStaging,
  });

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

const INTERNAL_BDG_DOMAINS = new Set([
  'bootstrapdigitalgroup.com',
  'cakeboot.com',
  'mixedwiki.com',
  'shadowplanapp.com',
  'shadowplan.io',
  'thechristhompson.com',
]);

function detectRegistrarInfo(description: string): {
  vendor: 'Namecheap' | 'DreamHost' | 'GoDaddy';
  kind: 'SSL' | 'Domain' | 'Hosting' | 'Add-on' | 'Registrar';
  domains: string[];
} | null {
  const low = description.toLowerCase();
  let vendor: 'Namecheap' | 'DreamHost' | 'GoDaddy' | null = null;
  if (/name\s*cheap/.test(low)) vendor = 'Namecheap';
  else if (/dream\s*host/.test(low)) vendor = 'DreamHost';
  else if (/go\s*daddy/.test(low)) vendor = 'GoDaddy';
  if (!vendor) return null;

  let kind: 'SSL' | 'Domain' | 'Hosting' | 'Add-on' | 'Registrar' = 'Registrar';
  if (/\bssl\b|certificate|positivessl/.test(low)) kind = 'SSL';
  else if (/\bfastvpn\b|\bvpn\b|private email|workspace|email/.test(low)) kind = 'Add-on';
  else if (/\bhosting\b|\bserver\b|\bvps\b|\bdreamhost\b/.test(low) && !/\bdomain\b/.test(low)) kind = 'Hosting';
  else if (/\bdomain\b|\brenewal\b|\bregistration\b/.test(low)) kind = 'Domain';

  const matches = low.match(/\b(?:[a-z0-9-]+\.)+(?:com|org|net|co|io|ai|us|biz|info|app|dev)\b/g) || [];
  const domains = Array.from(new Set(matches.map((d) => d.replace(/^www\./, ''))));
  return { vendor, kind, domains };
}

function stripOldRegistrarTag(desc: string): string {
  return desc.replace(/\s*\[(?:Namecheap|DreamHost|GoDaddy)\s*·[^\]]+\]\s*$/i, '').trim();
}

async function recalcInvoiceTotals(db: D1Database, invoiceId: number): Promise<void> {
  const inv = await db.prepare('SELECT tax_rate FROM invoices WHERE id = ?').bind(invoiceId).first<{ tax_rate: number }>();
  const taxRate = Number(inv?.tax_rate || 0);
  const { results } = await db
    .prepare('SELECT line_total, is_taxable FROM invoice_items WHERE invoice_id = ?')
    .bind(invoiceId)
    .all<{ line_total: number; is_taxable: number }>();
  let subtotal = 0;
  let taxable = 0;
  for (const r of results || []) {
    const lt = Number(r.line_total || 0);
    subtotal += lt;
    if (Number(r.is_taxable || 0) === 1) taxable += lt;
  }
  const taxAmount = Math.round(taxable * (taxRate / 100) * 100) / 100;
  const payable = Math.round((subtotal + taxAmount) * 100) / 100;
  await db
    .prepare(
      "UPDATE invoices SET subtotal = ?, tax_amount = ?, payable_amount = ?, updated_at = datetime('now') WHERE id = ?"
    )
    .bind(Math.round(subtotal * 100) / 100, taxAmount, payable, invoiceId)
    .run();
}

async function reconcilePassThroughCharges(
  db: D1Database,
  opts: { autoInvoice?: boolean; minDate?: string; txIds?: number[] } = {}
): Promise<{
  scanned: number;
  tagged: number;
  matchedClients: number;
  internalCount: number;
  needsReviewCount: number;
  invoicedItems: number;
  createdInvoices: number;
  actions: Array<{ txId: number; description: string; status: string; invoiceNo?: string }>;
}> {
  const autoInvoice = opts.autoInvoice !== false;
  const minDate = opts.minDate || '2026-09-01';

  const [siteRows, clientRows] = await Promise.all([
    db.prepare('SELECT domain, client_id FROM sites WHERE client_id IS NOT NULL').all<{ domain: string; client_id: number }>(),
    db.prepare('SELECT id, name, billing_email FROM clients').all<{ id: number; name: string; billing_email: string }>(),
  ]);
  const clientById = new Map<number, { id: number; name: string; billing_email: string }>();
  for (const cl of clientRows.results || []) clientById.set(Number(cl.id), cl);

  const domainToClient = new Map<string, number>();
  for (const s of siteRows.results || []) {
    const d = String(s.domain || '').toLowerCase().replace(/^www\./, '').trim();
    if (d) domainToClient.set(d, Number(s.client_id));
  }

  let txQuery = "SELECT id, tx_date, type, category, description, amount, client_id, is_billable, billed_invoice_id, COALESCE(pass_through_verified, 0) AS pass_through_verified FROM transactions WHERE type = 'expense'";
  const binds: Array<string | number> = [];
  if (opts.txIds && opts.txIds.length > 0) {
    txQuery += ` AND id IN (${opts.txIds.map(() => '?').join(',')})`;
    binds.push(...opts.txIds);
  }
  txQuery += ' ORDER BY tx_date ASC, id ASC';
  const txRes = await db.prepare(txQuery).bind(...binds).all<{
    id: number;
    tx_date: string;
    type: string;
    category: string;
    description: string;
    amount: number;
    client_id: number | null;
    is_billable: number;
    billed_invoice_id: number | null;
    pass_through_verified: number;
  }>();

  let scanned = 0;
  let tagged = 0;
  let matchedClients = 0;
  let internalCount = 0;
  let needsReviewCount = 0;
  let invoicedItems = 0;
  let createdInvoices = 0;
  const actions: Array<{ txId: number; description: string; status: string; invoiceNo?: string }> = [];

  for (const tx of txRes.results || []) {
    if (!opts.txIds?.length && tx.tx_date < minDate) continue;
    const baseDesc = stripOldRegistrarTag(tx.description || '');
    const info = detectRegistrarInfo(baseDesc);
    if (!info && !(tx.is_billable && tx.client_id)) continue;
    scanned++;

    let matchedClientId: number | null = tx.client_id ? Number(tx.client_id) : null;
    let isInternal = false;

    if (!matchedClientId) {
      for (const d of info.domains) {
        if (INTERNAL_BDG_DOMAINS.has(d)) {
          isInternal = true;
          break;
        }
        if (domainToClient.has(d)) {
          matchedClientId = domainToClient.get(d)!;
          break;
        }
      }
      if (!matchedClientId && !isInternal) {
        const low = baseDesc.toLowerCase();
        if (/\brashmi/.test(low)) matchedClientId = 5;
        else if (/\bdr\s*dawn|\bdrdawn|\bcareerpsyc|\bexecpsyc|\bworkpsyc/.test(low)) matchedClientId = 7;
        else if (/\bmba\b|\bmbacswp/.test(low)) matchedClientId = 6;
        else if (/\bshort\s*circuit/.test(low)) matchedClientId = 2;
        else if (/\bcore\s*builder/.test(low)) matchedClientId = 4;
        else if (/\bthe\s*core\s*compan|\bcore\s*compan/.test(low)) matchedClientId = 3;
        else if (/\bfastvpn\b/.test(low)) isInternal = true;
      }
      // Prior-year anniversary fallback: match unlabeled registrar renewals (e.g., "NAME-CHEAP.COM* H5F9")
      // against unique client registrar charges from ~1 year earlier (±5 days, similar amount).
      if (!matchedClientId && !isInternal && info.domains.length === 0 && /^\d{4}-\d{2}-\d{2}$/.test(tx.tx_date)) {
        const dt = new Date(`${tx.tx_date}T00:00:00Z`);
        const pyStart = new Date(dt);
        pyStart.setUTCFullYear(pyStart.getUTCFullYear() - 1);
        pyStart.setUTCDate(pyStart.getUTCDate() - 5);
        const pyEnd = new Date(dt);
        pyEnd.setUTCFullYear(pyEnd.getUTCFullYear() - 1);
        pyEnd.setUTCDate(pyEnd.getUTCDate() + 5);
        const hist = await db
          .prepare(
            `SELECT DISTINCT client_id FROM transactions
             WHERE client_id IS NOT NULL
               AND type = 'expense'
               AND category IN ('domain', 'ssl', 'hosting')
               AND tx_date BETWEEN ? AND ?
               AND ABS(amount - ?) <= 5.0`
          )
          .bind(pyStart.toISOString().slice(0, 10), pyEnd.toISOString().slice(0, 10), Number(tx.amount || 0))
          .all<{ client_id: number }>();
        if ((hist.results || []).length === 1) {
          matchedClientId = Number(hist.results[0].client_id);
        }
      }
    }

    const domLabel = info && info.domains.length ? ` · ${info.domains.join(', ')}` : '';
    let tagSuffix = '';
    let newBillable = tx.is_billable ? 1 : 0;

    if (info) {
      if (matchedClientId && clientById.has(matchedClientId)) {
        const clName = clientById.get(matchedClientId)!.name;
        tagSuffix = ` [${info.vendor} · ${info.kind}${domLabel} → Pass-Through: ${clName}]`;
        newBillable = 1;
        matchedClients++;
      } else if (isInternal) {
        tagSuffix = ` [${info.vendor} · ${info.kind}${domLabel} → Internal BDG]`;
        internalCount++;
      } else {
        tagSuffix = ` [${info.vendor} · ${info.kind}${domLabel} → Review: Assign Client]`;
        needsReviewCount++;
      }
    }

    const newDesc = tagSuffix ? `${baseDesc}${tagSuffix}` : (tx.description || baseDesc);
    if (newDesc !== tx.description || (matchedClientId && matchedClientId !== tx.client_id) || newBillable !== tx.is_billable) {
      await db
        .prepare('UPDATE transactions SET description = ?, client_id = COALESCE(?, client_id), is_billable = ? WHERE id = ?')
        .bind(newDesc, matchedClientId, newBillable, tx.id)
        .run();
      tagged++;
    }

    // Auto-invoice verified unbilled pass-through charges onto the latest unpaid invoice (or open a new one)
    const isVerified = Boolean(tx.pass_through_verified) || Boolean(opts.txIds && opts.txIds.length > 0);
    if (
      autoInvoice &&
      isVerified &&
      matchedClientId &&
      newBillable === 1 &&
      !tx.billed_invoice_id &&
      tx.tx_date >= minDate &&
      Number(tx.amount) > 0
    ) {
      let inv = await db
        .prepare(
          "SELECT id, invoice_no FROM invoices WHERE client_id = ? AND is_deleted = 0 AND status IN ('draft', 'unpaid', 'open', 'overdue') ORDER BY invoice_date DESC, id DESC LIMIT 1"
        )
        .bind(matchedClientId)
        .first<{ id: number; invoice_no: string }>();

      let invoiceId: number;
      let invoiceNo: string;
      if (inv) {
        invoiceId = inv.id;
        invoiceNo = inv.invoice_no;
      } else {
        const ym = tx.tx_date.slice(0, 7).replace('-', '');
        invoiceNo = `BDG-PT-${ym}-${matchedClientId}-${tx.id}`;
        const due = new Date(`${tx.tx_date}T00:00:00Z`);
        due.setUTCDate(due.getUTCDate() + 30);
        const dueStr = due.toISOString().slice(0, 10);
        const ins = await db
          .prepare(
            `INSERT INTO invoices (client_id, invoice_no, invoice_date, due_date, subtotal, tax_rate, tax_amount, payable_amount, status, remark)
             VALUES (?, ?, ?, ?, 0, 0, 0, 0, 'unpaid', ?)`
          )
          .bind(matchedClientId, invoiceNo, tx.tx_date, dueStr, 'Auto-created for registrar pass-through charge.')
          .run();
        invoiceId = Number(ins.meta.last_row_id);
        createdInvoices++;
      }

      const itemDesc = baseDesc || `${info?.vendor || 'Pass-Through'} ${info?.kind || 'Charge'}${domLabel} (${tx.tx_date})`;
      await db
        .prepare(
          `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total, source_transaction_id)
           VALUES (?, ?, ?, 1, ?, 0, ?, ?)`
        )
        .bind(invoiceId, tx.tx_date, itemDesc, Number(tx.amount), Number(tx.amount), tx.id)
        .run();

      await recalcInvoiceTotals(db, invoiceId);
      await db.prepare('UPDATE transactions SET billed_invoice_id = ? WHERE id = ?').bind(invoiceId, tx.id).run();
      invoicedItems++;
      actions.push({ txId: tx.id, description: newDesc, status: inv ? 'added_to_open_invoice' : 'created_new_invoice', invoiceNo });
    }
  }

  return { scanned, tagged, matchedClients, internalCount, needsReviewCount, invoicedItems, createdInvoices, actions };
}

function advanceBillingDate(dateStr: string, cadence: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (cadence === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (cadence === 'quarterly') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (cadence === 'every_4_months') d.setUTCMonth(d.getUTCMonth() + 4);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

function formatRecurringPeriod(startDate: string, cadence: string): string {
  const start = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return startDate;
  const end = new Date(start.getTime());
  if (cadence === 'monthly') end.setUTCMonth(end.getUTCMonth() + 1);
  else if (cadence === 'quarterly') end.setUTCMonth(end.getUTCMonth() + 3);
  else if (cadence === 'every_4_months') end.setUTCMonth(end.getUTCMonth() + 4);
  else end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  const fmt = (dt: Date) => dt.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `${fmt(start)} - ${fmt(end)}`;
}

async function generateRecurringDraftInvoices(
  db: D1Database,
  opts: { asOfDate?: string; dryRun?: boolean } = {}
) {
  const asOf = opts.asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.asOfDate)
    ? opts.asOfDate
    : new Date().toISOString().slice(0, 10);
  const dueClients = await db
    .prepare(
      `SELECT id, name, billing_cadence, recurring_amount, next_billing_date
       FROM clients
       WHERE status = 'active'
         AND billing_cadence IN ('monthly', 'quarterly', 'every_4_months', 'annual', 'annual_dec')
         AND COALESCE(recurring_amount, 0) > 0
         AND next_billing_date IS NOT NULL
         AND next_billing_date != ''
         AND next_billing_date <= ?
       ORDER BY next_billing_date ASC, id ASC`
    )
    .bind(asOf)
    .all<{ id: number; name: string; billing_cadence: string; recurring_amount: number; next_billing_date: string }>();

  const results: Array<{ clientId: number; name: string; status: string; invoiceNo?: string; total?: number; nextBillingDate?: string; passthroughCount?: number }> = [];
  let created = 0;

  for (const cl of dueClients.results || []) {
    const openInv = await db
      .prepare(
        `SELECT id, invoice_no FROM invoices
         WHERE client_id = ? AND is_deleted = 0 AND status IN ('unpaid', 'closed')
         ORDER BY invoice_date DESC, id DESC LIMIT 1`
      )
      .bind(cl.id)
      .first<{ id: number; invoice_no: string }>();

    if (openInv) {
      results.push({ clientId: cl.id, name: cl.name, status: 'skipped_open_invoice', invoiceNo: openInv.invoice_no });
      continue;
    }

    const ym = cl.next_billing_date.slice(0, 7).replace('-', '');
    const invoiceNo = `BDG-REC-${ym}-${cl.id}`;
    const nextDate = advanceBillingDate(cl.next_billing_date, cl.billing_cadence);
    const period = formatRecurringPeriod(cl.next_billing_date, cl.billing_cadence);

    if (opts.dryRun) {
      results.push({ clientId: cl.id, name: cl.name, status: 'would_create', invoiceNo, total: Number(cl.recurring_amount), nextBillingDate: nextDate });
      continue;
    }

    const due = new Date(`${asOf}T00:00:00Z`);
    due.setUTCDate(due.getUTCDate() + 30);
    const dueStr = due.toISOString().slice(0, 10);

    const ins = await db
      .prepare(
        `INSERT INTO invoices (client_id, invoice_no, invoice_date, due_date, subtotal, tax_rate, tax_amount, payable_amount, status, remark)
         VALUES (?, ?, ?, ?, 0, 0, 0, 0, 'unpaid', ?)`
      )
      .bind(cl.id, invoiceNo, asOf, dueStr, 'Auto-drafted recurring invoice. Review before sending.')
      .run();
    const invoiceId = Number(ins.meta.last_row_id);

    await db
      .prepare(
        `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total)
         VALUES (?, ?, ?, 1, ?, 0, ?)`
      )
      .bind(
        invoiceId,
        asOf,
        `${cl.name} - Hosting, CDN, Maintenance, Security, Backup // ${period}`,
        Number(cl.recurring_amount),
        Number(cl.recurring_amount)
      )
      .run();

    // Attach any unbilled pass-through expenses accrued for this client
    const ptRows = await db
      .prepare(
        `SELECT id, tx_date, description, amount FROM transactions
         WHERE client_id = ? AND is_billable = 1 AND billed_invoice_id IS NULL
         ORDER BY tx_date ASC, id ASC`
      )
      .bind(cl.id)
      .all<{ id: number; tx_date: string; description: string; amount: number }>();

    let ptCount = 0;
    for (const pt of ptRows.results || []) {
      await db
        .prepare(
          `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total, source_transaction_id)
           VALUES (?, ?, ?, 1, ?, 0, ?, ?)`
        )
        .bind(invoiceId, pt.tx_date, `${pt.description} (pass-through from ${pt.tx_date})`, Number(pt.amount), Number(pt.amount), pt.id)
        .run();
      await db.prepare('UPDATE transactions SET billed_invoice_id = ? WHERE id = ?').bind(invoiceId, pt.id).run();
      ptCount++;
    }

    await recalcInvoiceTotals(db, invoiceId);
    const updatedInv = await db.prepare('SELECT payable_amount FROM invoices WHERE id = ?').bind(invoiceId).first<{ payable_amount: number }>();
    await db
      .prepare('UPDATE clients SET next_billing_date = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .bind(nextDate, cl.id)
      .run();
    await db
      .prepare(
        `INSERT INTO audit_logs (actor, action, target, details)
         VALUES ('system-cron', 'auto_recurring_invoice', ?, ?)`
      )
      .bind(invoiceNo, `client=${cl.name} total=${updatedInv?.payable_amount ?? cl.recurring_amount} passthrough=${ptCount} next=${nextDate}`)
      .run()
      .catch(() => {});

    created++;
    results.push({
      clientId: cl.id,
      name: cl.name,
      status: 'created_draft',
      invoiceNo,
      total: Number(updatedInv?.payable_amount ?? cl.recurring_amount),
      nextBillingDate: nextDate,
      passthroughCount: ptCount,
    });
  }

  return { asOf, checked: (dueClients.results || []).length, created, results };
}

app.post('/api/invoices/generate-recurring', async (c) => {
  const b = await c.req.json<{ asOfDate?: string; dryRun?: boolean }>().catch(() => ({} as { asOfDate?: string; dryRun?: boolean }));
  const res = await generateRecurringDraftInvoices(c.env.DB, {
    asOfDate: b.asOfDate,
    dryRun: Boolean(b.dryRun),
  });
  return c.json({ ok: true, ...res });
});

app.post('/api/invoices/reconcile-payment', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const b = await c.req.json<{
    amount: number;
    sender?: string;
    ref?: string;
    txDate?: string;
    source?: string;
    description?: string;
    dryRun?: boolean;
  }>().catch(() => ({ amount: 0 } as { amount: number; sender?: string; ref?: string; txDate?: string; source?: string; description?: string; dryRun?: boolean }));

  const amount = Number(b.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return c.json({ error: 'Positive numeric amount is required.' }, 400);
  }
  const sender = String(b.sender || '').trim();
  const ref = String(b.ref || '').trim();
  const txDate = (b.txDate && /^\d{4}-\d{2}-\d{2}$/.test(b.txDate)) ? b.txDate : new Date().toISOString().slice(0, 10);
  const source = String(b.source || 'zelle').trim().toLowerCase();
  const description = String(b.description || `${source.toUpperCase()} payment${sender ? ' from ' + sender : ''}${ref ? ' (Ref: ' + ref + ')' : ''}`).trim();

  const matchesRes = await c.env.DB.prepare(
    `SELECT i.id, i.invoice_no, i.client_id, i.payable_amount, i.status, c.name AS client_name, c.billing_email
     FROM invoices i
     JOIN clients c ON c.id = i.client_id
     WHERE i.is_deleted = 0
       AND i.status IN ('unpaid', 'closed', 'invoiced')
       AND ABS(i.payable_amount - ?) < 0.01
     ORDER BY i.invoice_date ASC, i.id ASC`
  )
    .bind(amount)
    .all<{ id: number; invoice_no: string; client_id: number; payable_amount: number; status: string; client_name: string; billing_email: string }>();

  let candidates = matchesRes.results || [];
  if (candidates.length > 1 && (sender || description)) {
    const hay = `${sender} ${description}`.toLowerCase();
    const narrowed = candidates.filter((inv) => {
      const nameParts = inv.client_name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      const emailDomain = (inv.billing_email || '').toLowerCase().split('@')[1] || '';
      return nameParts.some((w) => hay.includes(w)) || (emailDomain && hay.includes(emailDomain)) || hay.includes(inv.invoice_no.toLowerCase());
    });
    if (narrowed.length > 0) candidates = narrowed;
  }

  if (candidates.length === 0) {
    return c.json({ ok: true, matched: false, status: 'no_match', amount, sender, ref });
  }
  if (candidates.length > 1) {
    return c.json({
      ok: true,
      matched: false,
      status: 'needs_review',
      amount,
      candidates: candidates.map((inv) => ({ id: inv.id, invoiceNo: inv.invoice_no, clientName: inv.client_name, amount: inv.payable_amount })),
    });
  }

  const target = candidates[0];
  if (b.dryRun) {
    return c.json({ ok: true, matched: true, dryRun: true, invoiceId: target.id, invoiceNo: target.invoice_no, clientName: target.client_name, amount: target.payable_amount });
  }

  await c.env.DB.prepare(
    `UPDATE invoices
     SET status = 'paid',
         paid_at = datetime('now'),
         payment_ref = CASE WHEN ? != '' THEN ? ELSE payment_ref END,
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(ref || `${source}:${txDate}`, ref || `${source}:${txDate}`, target.id)
    .run();

  const extId = ref ? `pay:${source}:${ref}` : `pay:${source}:${target.invoice_no}:${txDate}`;
  const existingTx = await c.env.DB.prepare('SELECT id FROM transactions WHERE external_source_id = ? LIMIT 1').bind(extId).first<{ id: number }>();
  if (!existingTx) {
    await c.env.DB.prepare(
      `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, invoice_id, payment_source, is_billable, external_source_id, notes)
       VALUES (?, 'revenue', 'client_payment', ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT(external_source_id) DO NOTHING`
    )
      .bind(txDate, description, target.payable_amount, target.client_id, target.id, source, extId, `Auto-reconciled against invoice #${target.invoice_no}`)
      .run()
      .catch(() => {});
  }

  if (target.client_id && c.env.API_TOKEN) {
    c.executionCtx.waitUntil(
      fetch('https://try.cakeboot.com/api/internal/partner-payment-sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.env.API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ bdg_client_id: target.client_id, paid_date: txDate }),
      }).catch(() => {})
    );
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (actor, action, target, details)
     VALUES ('system-webhook', 'auto_reconcile_payment', ?, ?)`
  )
    .bind(target.invoice_no, `client=${target.client_name} amount=${target.payable_amount} source=${source} ref=${ref || 'n/a'}`)
    .run()
    .catch(() => {});

  return c.json({
    ok: true,
    matched: true,
    status: 'marked_paid',
    invoiceId: target.id,
    invoiceNo: target.invoice_no,
    clientName: target.client_name,
    amount: target.payable_amount,
    paymentRef: ref || `${source}:${txDate}`,
  });
});

app.post('/api/transactions/reconcile-passthrough', async (c) => {
  const b = await c.req.json<{ autoInvoice?: boolean; minDate?: string }>().catch(() => ({} as { autoInvoice?: boolean; minDate?: string }));
  const res = await reconcilePassThroughCharges(c.env.DB, {
    autoInvoice: b.autoInvoice !== false,
    minDate: b.minDate || '2026-09-01',
  });
  return c.json({ ok: true, ...res });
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
  if (inserted > 0) {
    c.executionCtx.waitUntil(reconcilePassThroughCharges(c.env.DB, { autoInvoice: true, minDate: '2026-09-01' }).catch(() => {}));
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

  if (res.meta.changes > 0 && res.meta.last_row_id) {
    await reconcilePassThroughCharges(c.env.DB, {
      autoInvoice: true,
      minDate: '2026-09-01',
      txIds: [Number(res.meta.last_row_id)],
    }).catch(() => {});
  }

  return c.json({ ok: true, id: res.meta.last_row_id, inserted: res.meta.changes > 0 }, 201);
});

app.patch('/api/transactions/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  const hasClientId = Object.prototype.hasOwnProperty.call(b, 'client_id');
  const nextClientId = hasClientId ? (b.client_id ? Number(b.client_id) : null) : null;
  await c.env.DB.prepare(
    `UPDATE transactions SET
      tx_date = COALESCE(NULLIF(?, ''), tx_date),
      type = COALESCE(?, type),
      category = COALESCE(NULLIF(?, ''), category),
      description = COALESCE(NULLIF(?, ''), description),
      amount = COALESCE(?, amount),
      client_id = CASE WHEN ? = 1 THEN ? ELSE client_id END,
      payment_source = COALESCE(NULLIF(?, ''), payment_source),
      is_billable = COALESCE(?, is_billable),
      pass_through_verified = CASE WHEN ? = 1 THEN ? WHEN ? = 1 THEN 1 ELSE pass_through_verified END,
      notes = COALESCE(?, notes)
     WHERE id = ?`
  )
    .bind(
      b.tx_date !== undefined ? String(b.tx_date).trim() : null,
      b.type && ['revenue', 'expense'].includes(String(b.type)) ? String(b.type) : null,
      b.category !== undefined ? String(b.category).trim() : null,
      b.description !== undefined ? String(b.description).trim() : null,
      b.amount !== undefined ? Number(b.amount) : null,
      hasClientId ? 1 : 0,
      nextClientId,
      b.payment_source !== undefined ? String(b.payment_source).trim() : null,
      b.is_billable !== undefined ? (b.is_billable ? 1 : 0) : null,
      b.pass_through_verified !== undefined ? 1 : 0,
      b.pass_through_verified ? 1 : 0,
      hasClientId ? 1 : 0,
      b.notes !== undefined ? String(b.notes).trim() : null,
      id
    )
    .run();
  let invoiced = null;
  if (b.pass_through_verified) {
    invoiced = await reconcilePassThroughCharges(c.env.DB, {
      autoInvoice: true,
      minDate: '2026-09-01',
      txIds: [id],
    });
  }
  return c.json({ ok: true, id, invoiced });
});

app.delete('/api/transactions/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT description, amount FROM transactions WHERE id = ?').bind(id).first<{ description: string; amount: number }>();
  await c.env.DB.prepare('DELETE FROM transactions WHERE id = ?').bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'transaction.delete', target: existing ? `${existing.description} ($${existing.amount})` : `tx#${id}` });
  return c.json({ ok: true, id });
});

// === Secure One-Time Client Credential Intake (AES-256-GCM straight to Vault) ===
app.post('/api/intake-tokens', async (c) => {
  const b = await c.req.json<{
    company_name?: string;
    contact_name?: string;
    contact_email?: string;
    domain?: string;
    lead_id?: number;
    inquiry_id?: number;
    project_summary?: string;
    payment_link_url?: string;
    ttl_days?: number;
  }>().catch(() => ({} as Record<string, unknown>));

  const domain = String(b.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const company = String(b.company_name || domain || 'Client').trim();
  if (!domain) return c.json({ error: 'domain is required' }, 400);

  const token = generateUrlSafeToken(28);
  const ttlDays = Math.max(1, Math.min(30, Number(b.ttl_days || 14)));
  const expiresAt = new Date(Date.now() + ttlDays * 86400 * 1000).toISOString().slice(0, 19).replace('T', ' ');

  await c.env.DB.prepare(
    `INSERT INTO client_intake_tokens (token, company_name, contact_name, contact_email, domain, lead_id, inquiry_id, project_summary, payment_link_url, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      token,
      company,
      String(b.contact_name || '').trim(),
      String(b.contact_email || '').trim().toLowerCase(),
      domain,
      b.lead_id ? Number(b.lead_id) : null,
      b.inquiry_id ? Number(b.inquiry_id) : null,
      String(b.project_summary || 'Website Quick-Fix & Security/Mobile Optimization').trim(),
      String(b.payment_link_url || '').trim(),
      expiresAt
    )
    .run();

  const baseUrl = getAppBaseUrl(c.env, c.req.url);
  return c.json({ ok: true, token, url: `${baseUrl}/secure-intake/${token}`, expires_at: expiresAt }, 201);
});

app.get('/secure-intake/:token', async (c) => {
  const token = c.req.param('token');
  const row = await c.env.DB.prepare('SELECT * FROM client_intake_tokens WHERE token = ? LIMIT 1')
    .bind(token)
    .first<Record<string, unknown>>();

  const pageShell = (title: string, bodyHtml: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Bootstrap Digital Group</title>
  <style>
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#0b1220; color:#e2e8f0; line-height:1.5; padding:24px 16px; }
    .wrap { max-width:680px; margin:0 auto; }
    .card { background:#111a2e; border:1px solid #24324d; border-radius:14px; padding:24px; box-shadow:0 16px 40px rgba(0,0,0,.35); }
    h1 { margin:0 0 6px; font-size:22px; color:#f8fafc; }
    h2 { margin:20px 0 10px; font-size:15px; color:#93c5fd; border-bottom:1px solid #1e2d47; padding-bottom:6px; }
    .sub { color:#94a3b8; font-size:13.5px; margin-bottom:16px; }
    .badge { display:inline-block; background:rgba(16,185,129,.14); border:1px solid rgba(16,185,129,.4); color:#34d399; border-radius:999px; padding:4px 12px; font-size:12px; font-weight:600; margin-bottom:14px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    @media (max-width:600px) { .grid { grid-template-columns:1fr; } }
    label { display:block; font-size:12.5px; font-weight:600; color:#cbd5e1; margin-bottom:4px; }
    input, textarea { width:100%; box-sizing:border-box; background:#0b1220; border:1px solid #2a3a58; color:#f8fafc; border-radius:8px; padding:9px 11px; font-size:14px; margin-bottom:10px; }
    input:focus, textarea:focus { outline:none; border-color:#3b82f6; }
    .btn { display:inline-block; background:#10b981; color:#042f2e; font-weight:700; border:none; border-radius:9px; padding:12px 20px; font-size:14.5px; cursor:pointer; text-decoration:none; }
    .btn:hover { background:#34d399; }
    .pay-box { background:rgba(59,130,246,.1); border:1px solid rgba(59,130,246,.35); border-radius:10px; padding:12px 14px; margin-bottom:16px; font-size:13px; }
    .foot { text-align:center; color:#64748b; font-size:12px; margin-top:16px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">${bodyHtml}</div>
    <div class="foot">Bootstrap Digital Group &middot; 6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120 &middot; <a href="https://bootstrapdigitalgroup.com" style="color:#60a5fa;">bootstrapdigitalgroup.com</a></div>
  </div>
</body>
</html>`;

  if (!row) {
    return c.html(pageShell('Link Not Found', '<h1>Secure Intake Link Not Found</h1><p class="sub">This one-time link is invalid or has been removed. Please reply to Chris Thompson at Bootstrap Digital Group for a fresh link.</p>'), 404);
  }
  if (row.submitted_at) {
    return c.html(pageShell('Already Submitted', '<div class="badge">Encrypted &amp; Received</div><h1>Credentials Already Submitted</h1><p class="sub">For your security, this one-time link was automatically deactivated right after your submission was encrypted into our vault. If you need to share additional access, just reply to Chris and we will generate a fresh link.</p>'));
  }
  if (String(row.expires_at || '') < new Date().toISOString().slice(0, 19).replace('T', ' ')) {
    return c.html(pageShell('Link Expired', '<h1>Secure Intake Link Expired</h1><p class="sub">For security, this link has expired. Reply to Chris Thompson at Bootstrap Digital Group and we will send you a fresh link immediately.</p>'), 410);
  }

  const payHtml = row.payment_link_url
    ? `<div class="pay-box"><strong>Quick 1-Click Payment:</strong> Ready to kick off? <a href="${escapeHtml(String(row.payment_link_url))}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;font-weight:700;">Pay securely online via Square (Card / Apple Pay / Google Pay) &rarr;</a></div>`
    : '';

  return c.html(
    pageShell(
      `Secure Onboarding — ${String(row.company_name || row.domain)}`,
      `<div class="badge">HTTPS Encrypted &middot; AES-256-GCM Vault &middot; One-Time Link</div>
      <h1>Secure Website Access Intake</h1>
      <p class="sub"><strong>${escapeHtml(String(row.company_name || ''))}</strong> (${escapeHtml(String(row.domain || ''))}) &mdash; ${escapeHtml(String(row.project_summary || ''))}<br/>Please submit your login details below instead of sending passwords over email. This link burns immediately after you click Submit.</p>
      ${payHtml}
      <form method="POST" action="/secure-intake/${escapeHtml(token)}">
        <h2>1. Domain Registrar / DNS Access (e.g., GoDaddy, Network Solutions, Namecheap, Cloudflare)</h2>
        <div class="grid">
          <div><label>Registrar / Provider Name</label><input name="reg_provider" placeholder="e.g., GoDaddy or Network Solutions" /></div>
          <div><label>Login URL (optional)</label><input name="reg_url" placeholder="https://..." /></div>
        </div>
        <div class="grid">
          <div><label>Username / Email</label><input name="reg_user" autocomplete="off" /></div>
          <div><label>Password</label><input name="reg_pass" type="password" autocomplete="new-password" /></div>
        </div>
        <div><label>2FA Phone / Email / Notes (if 2-step verification is enabled)</label><input name="reg_2fa" placeholder="e.g., Text goes to 800-950-2653 or jason@..." /></div>

        <h2>2. Web Hosting / cPanel / FTP / CMS Access (e.g., WordPress, cPanel, Bluehost, HostGator)</h2>
        <div class="grid">
          <div><label>Hosting / CMS Provider</label><input name="host_provider" placeholder="e.g., WordPress, cPanel, Bluehost" /></div>
          <div><label>Login URL (optional)</label><input name="host_url" placeholder="https://..." /></div>
        </div>
        <div class="grid">
          <div><label>Username / Email</label><input name="host_user" autocomplete="off" /></div>
          <div><label>Password</label><input name="host_pass" type="password" autocomplete="new-password" /></div>
        </div>

        <h2>3. Project Notes &amp; Best Contact</h2>
        <div><label>Anything else we should know? (e.g., don't touch email MX records, best time to call for 2FA code)</label><textarea name="notes" rows="3" placeholder="Optional notes..."></textarea></div>
        <div style="margin-top:14px;"><button type="submit" class="btn">Encrypt &amp; Submit Securely</button></div>
      </form>`
    )
  );
});

app.post('/secure-intake/:token', async (c) => {
  const token = c.req.param('token');
  const row = await c.env.DB.prepare('SELECT * FROM client_intake_tokens WHERE token = ? LIMIT 1')
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row || row.submitted_at) {
    return c.text('This secure intake link is invalid or has already been used.', 410);
  }

  const fd = await c.req.parseBody();
  const str = (k: string) => String(fd[k] || '').trim();
  const domain = String(row.domain || '').trim();
  const company = String(row.company_name || domain).trim();

  const regProvider = str('reg_provider');
  const regUrl = str('reg_url');
  const regUser = str('reg_user');
  const regPass = str('reg_pass');
  const reg2fa = str('reg_2fa');
  const hostProvider = str('host_provider');
  const hostUrl = str('host_url');
  const hostUser = str('host_user');
  const hostPass = str('host_pass');
  const extraNotes = str('notes');

  let savedCount = 0;
  if (regProvider || regUser || regPass) {
    const passEnc = regPass ? await encryptVaultText(regPass, c.env) : '';
    const notesEnc = extraNotes ? await encryptVaultText(`Submitted via Secure Intake (${domain}): ${extraNotes}`, c.env) : '';
    await c.env.DB.prepare(
      `INSERT INTO domain_secrets (domain, customer_group, account_label, category, login_url, username, password_enc, notes_enc, has_password, has_notes, twofa_hint, created_at, updated_at)
       VALUES (?, ?, ?, 'registrar', ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    )
      .bind(domain, company, `${regProvider || 'Domain Registrar / DNS'} (Client Intake)`, regUrl, regUser, passEnc, notesEnc, regPass ? 1 : 0, extraNotes ? 1 : 0, reg2fa)
      .run();
    savedCount++;
  }

  if (hostProvider || hostUser || hostPass) {
    const passEnc = hostPass ? await encryptVaultText(hostPass, c.env) : '';
    const notesEnc = extraNotes ? await encryptVaultText(`Submitted via Secure Intake (${domain}): ${extraNotes}`, c.env) : '';
    await c.env.DB.prepare(
      `INSERT INTO domain_secrets (domain, customer_group, account_label, category, login_url, username, password_enc, notes_enc, has_password, has_notes, twofa_hint, created_at, updated_at)
       VALUES (?, ?, ?, 'hosting', ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    )
      .bind(domain, company, `${hostProvider || 'Web Hosting / CMS'} (Client Intake)`, hostUrl, hostUser, passEnc, notesEnc, hostPass ? 1 : 0, extraNotes ? 1 : 0, reg2fa)
      .run();
    savedCount++;
  }

  if (savedCount === 0 && extraNotes) {
    const notesEnc = await encryptVaultText(`Client Intake Notes (${domain}): ${extraNotes}`, c.env);
    await c.env.DB.prepare(
      `INSERT INTO domain_secrets (domain, customer_group, account_label, category, login_url, username, password_enc, notes_enc, has_password, has_notes, twofa_hint, created_at, updated_at)
       VALUES (?, ?, ?, 'other', '', ?, '', ?, 0, 1, ?, datetime('now'), datetime('now'))`
    )
      .bind(domain, company, 'Client Onboarding Notes', String(row.contact_email || ''), notesEnc, reg2fa)
      .run();
    savedCount++;
  }

  const savedLabels: string[] = [];
  if (regProvider || regUser || regPass) savedLabels.push(`${regProvider || 'Registrar'} (${regUser || 'saved'})`);
  if (hostProvider || hostUser || hostPass) savedLabels.push(`${hostProvider || 'Hosting'} (${hostUser || 'saved'})`);

  // Auto-convert lead -> client if linked, and link newly saved domain_secrets to client_id
  let linkedClientId: number | null = null;
  if (row.lead_id) {
    const ld = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(Number(row.lead_id)).first<Record<string, unknown>>();
    if (ld) {
      if (ld.converted_client_id) {
        linkedClientId = Number(ld.converted_client_id);
      } else {
        const insCl = await c.env.DB.prepare(
          `INSERT INTO clients (name, status, billing_email, payment_method, billing_cadence, platform, notes)
           VALUES (?, 'active', ?, 'ach', 'ad_hoc', ?, ?)`
        )
          .bind(
            String(ld.company_name || company || domain),
            String(ld.contact_email || row.contact_email || ''),
            String(ld.category || 'Website'),
            `Auto-converted on Secure Intake submission (${domain}).`
          )
          .run();
        linkedClientId = Number(insCl.meta.last_row_id);
        await c.env.DB.prepare("UPDATE leads SET status = 'won', converted_client_id = ?, updated_at = datetime('now') WHERE id = ?")
          .bind(linkedClientId, Number(row.lead_id))
          .run();
      }
      if (linkedClientId) {
        await c.env.DB.prepare(
          "UPDATE domain_secrets SET client_id = ?, updated_at = datetime('now') WHERE client_id IS NULL AND LOWER(domain) = ? AND created_at >= datetime('now', '-5 minutes')"
        ).bind(linkedClientId, domain).run().catch(() => {});
      }
    }
  }

  const contactFirst = String(row.contact_name || '').trim().split(' ')[0] || 'there';
  const autoSubj = `Re: ${domain} — Secure Onboarding Received`;
  const autoBody =
    `Hi ${contactFirst},\n\n` +
    `Thank you — we received your secure onboarding details for ${domain} (${savedLabels.join(', ') || 'encrypted in Vault'}), ` +
    `and we truly appreciate your trust. You are in good hands.\n\n` +
    `For complete peace of mind: your credentials were encrypted with AES-256-GCM directly into our private Vault ` +
    `(never stored in plain email), the one-time link is now burned, and we are happy to permanently delete your credentials ` +
    `whenever you wish.\n\n` +
    `We are reviewing access now. If your account prompts for a one-time 2FA verification code, feel free to reply with 1 or 2 times ` +
    `that work for you so we can coordinate the quick handoff.\n\n` +
    `Best,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`;

  const clientIp = c.req.header('CF-Connecting-IP') || '';
  await c.env.DB.prepare(
    `UPDATE client_intake_tokens
     SET submitted_at = datetime('now'), submitted_ip = ?,
         auto_reply_subject = ?, auto_reply_body = ?,
         auto_reply_confidence = 92,
         auto_reply_send_after = datetime('now', '+15 minutes')
     WHERE id = ?`
  )
    .bind(clientIp, autoSubj, autoBody, Number(row.id))
    .run();

  const slackWh = c.env.SLACK_FINANCE_WEBHOOK_URL?.trim() || c.env.SLACK_WEBHOOK_URL?.trim();
  if (slackWh) {
    const inqLink = row.inquiry_id
      ? `https://cakeboot.bootstrapdigitalgroup.com/inquiries?id=${Number(row.inquiry_id)}`
      : 'https://cakeboot.bootstrapdigitalgroup.com/vault';
    await fetch(slackWh, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text:
          `<!channel> :rotating_light: *CLIENT CREDENTIALS SUBMITTED — ACTION WINDOW (15m)*\n` +
          `• *Client:* *${company}* (\`${domain}\`)\n` +
          `• *Saved:* ${savedLabels.join(', ') || `${savedCount} record(s)`} (AES-256-GCM Vault, link burned)\n` +
          `• *Auto-Reply (92% confidence):* Queued to send in *15 min* unless canceled/edited\n` +
          `• *Review:* ${inqLink}`,
      }),
    }).catch(() => {});
  }

  return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Credentials Encrypted — Bootstrap Digital Group</title></head><body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#0b1220;color:#e2e8f0;padding:32px 16px;"><div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #24324d;border-radius:14px;padding:28px;"><div style="display:inline-block;background:rgba(16,185,129,.15);border:1px solid rgba(16,185,129,.45);color:#34d399;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;margin-bottom:12px;">AES-256-GCM Encrypted &middot; One-Time Link Burned</div><h1 style="margin:0 0 10px;font-size:22px;color:#f8fafc;">Thank You — Access Received Securely!</h1><p style="color:#94a3b8;font-size:14.5px;line-height:1.6;">Your access details for <strong>${escapeHtml(domain)}</strong> have been encrypted directly into Bootstrap Digital Group's secure vault and this link has been permanently deactivated. Chris Thompson has been notified and will follow up shortly.</p></div></body></html>`);
});

// === On-the-Fly 1-Click Square Payment Link Creator (Persistent Production API) ===
app.post('/api/payments/square-link', async (c) => {
  const token = c.env.SQUARE_ACCESS_TOKEN?.trim();
  const locationId = c.env.SQUARE_LOCATION_ID?.trim();
  if (!token || !locationId) {
    return c.json({ error: 'SQUARE_ACCESS_TOKEN / SQUARE_LOCATION_ID not configured' }, 400);
  }
  const b = await c.req.json<{
    title?: string;
    amount_usd?: number;
    description?: string;
    redirect_url?: string;
  }>().catch(() => ({} as Record<string, unknown>));

  const title = String(b.title || 'Bootstrap Digital Group — Services').trim().slice(0, 250);
  const amountUsd = Number(b.amount_usd || 0);
  if (!Number.isFinite(amountUsd) || amountUsd < 1 || amountUsd > 50000) {
    return c.json({ error: 'amount_usd must be between 1 and 50000' }, 400);
  }
  const amountCents = Math.round(amountUsd * 100);
  const payload: Record<string, unknown> = {
    idempotency_key: crypto.randomUUID(),
    description: String(b.description || title).trim().slice(0, 4000),
    quick_pay: {
      name: title,
      price_money: { amount: amountCents, currency: 'USD' },
      location_id: locationId,
    },
    checkout_options: {
      ask_for_shipping_address: false,
      allow_tipping: false,
      ...(b.redirect_url ? { redirect_url: String(b.redirect_url).trim() } : {}),
    },
  };

  const resp = await fetch('https://connect.squareup.com/v2/online-checkout/payment-links', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Square-Version': '2024-11-20',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    payment_link?: { id?: string; url?: string; long_url?: string; order_id?: string };
    errors?: Array<{ detail?: string; code?: string }>;
  };
  if (!resp.ok || !data.payment_link?.url) {
    const errMsg = data.errors?.map((e) => e.detail || e.code).join('; ') || `Square HTTP ${resp.status}`;
    return c.json({ ok: false, error: errMsg }, 502);
  }
  return c.json({
    ok: true,
    url: data.payment_link.url,
    long_url: data.payment_link.long_url || data.payment_link.url,
    payment_link_id: data.payment_link.id || '',
    order_id: data.payment_link.order_id || '',
    title,
    amount_usd: amountUsd,
  });
});

async function autoSubscribeNewsletter(
  db: D1Database,
  opts: { email: string; name?: string; companyName?: string; clientId?: number; source?: string }
): Promise<void> {
  const em = String(opts.email || '').trim().toLowerCase();
  if (!em || !em.includes('@')) return;
  const tok = generateUrlSafeToken(20);
  await db.prepare(
    `INSERT OR IGNORE INTO newsletter_subscribers (email, name, company_name, client_id, source, status, unsubscribe_token)
     VALUES (?, ?, ?, ?, ?, 'subscribed', ?)`
  )
    .bind(
      em,
      String(opts.name || '').trim(),
      String(opts.companyName || opts.name || '').trim(),
      opts.clientId || null,
      String(opts.source || 'auto_client'),
      tok
    )
    .run()
    .catch(() => {});
}

// === Public 1-Click Newsletter Unsubscribe (CAN-SPAM) ===
app.get('/unsubscribe-newsletter/:token', async (c) => {
  const tok = c.req.param('token');
  await c.env.DB.prepare(
    "UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = datetime('now') WHERE unsubscribe_token = ?"
  )
    .bind(tok)
    .run();
  return c.html(
    `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Unsubscribed — Bootstrap Digital Group</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#0b1220;color:#e2e8f0;padding:40px 16px;text-align:center;"><div style="max-width:480px;margin:0 auto;background:#111a2e;border:1px solid #24324d;border-radius:14px;padding:28px;"><h2 style="margin:0 0 10px;color:#f8fafc;">You've Been Unsubscribed</h2><p style="color:#94a3b8;font-size:14px;">You will no longer receive the Bootstrap Digital Group monthly newsletter. If this was a mistake, just reply to Chris anytime.</p></div></body></html>`
  );
});

// === Brag Metrics & Newsletter APIs ===
app.get('/api/marketing/brag-metrics', async (c) => {
  const [siteRow, subRow, leadRow, autoRow, edRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS active_sites,
        SUM(CASE WHEN uptime_status = 'up' THEN 1 ELSE 0 END) AS sites_up,
        SUM(CASE WHEN ssl_expires_at IS NOT NULL AND ssl_expires_at > datetime('now') THEN 1 ELSE 0 END) AS ssl_healthy,
        COALESCE(SUM(uptime_checks_total), 0) AS checks_total,
        COALESCE(SUM(uptime_checks_ok), 0) AS checks_ok
      FROM sites
      WHERE COALESCE(is_inactive, 0) = 0
    `).first<Record<string, number>>(),
    c.env.DB.prepare("SELECT COUNT(*) AS active_subscribers FROM newsletter_subscribers WHERE status = 'subscribed'")
      .first<{ active_subscribers: number }>()
      .catch(() => ({ active_subscribers: 0 })),
    c.env.DB.prepare('SELECT COUNT(*) AS total_audited_smbs FROM leads').first<{ total_audited_smbs: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS active_automations FROM ecosystem_processes WHERE status = 'live'")
      .first<{ active_automations: number }>()
      .catch(() => ({ active_automations: 44 })),
    c.env.DB.prepare('SELECT edition_key, subject, recipient_count, status, sent_at, created_at FROM newsletter_editions ORDER BY created_at DESC LIMIT 6')
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const s = siteRow || {};
  const checksTotal = Number(s.checks_total || 0);
  const checksOk = Number(s.checks_ok || 0);
  const activeSites = Number(s.active_sites || 0);
  const sitesUp = Number(s.sites_up || 0);
  const fleetUptimePct =
    checksTotal > 0
      ? Number(((checksOk / checksTotal) * 100).toFixed(2))
      : activeSites > 0
        ? Number(((sitesUp / activeSites) * 100).toFixed(2))
        : 100;

  return c.json({
    ok: true,
    fleet_uptime_pct: fleetUptimePct,
    active_sites: activeSites,
    sites_up: sitesUp,
    ssl_healthy: Number(s.ssl_healthy || 0),
    uptime_checks_total: checksTotal,
    uptime_checks_ok: checksOk,
    total_audited_smbs: Number(leadRow?.total_audited_smbs || 0),
    active_automations: Number(autoRow?.active_automations || 44),
    active_newsletter_subscribers: Number(subRow?.active_subscribers || 0),
    google_rating: 5.0,
    google_reviews_url: 'https://www.google.com/search?q=Bootstrap+Digital+Group+San+Jose+reviews',
    recent_editions: edRes.results || [],
  });
});

app.get('/api/marketing/newsletter-subscribers', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, email, name, company_name, client_id, source, unsubscribe_token, subscribed_at FROM newsletter_subscribers WHERE status = 'subscribed' ORDER BY id ASC"
  ).all();
  return c.json({ ok: true, count: (results || []).length, subscribers: results || [] });
});

app.post('/api/marketing/newsletter-editions', async (c) => {
  const b = await c.req.json<{
    edition_key?: string;
    subject?: string;
    html_content?: string;
    text_content?: string;
    recipient_count?: number;
    status?: string;
  }>().catch(() => ({} as Record<string, unknown>));
  const key = String(b.edition_key || new Date().toISOString().slice(0, 7)).trim();
  const status = b.status === 'sent' ? 'sent' : 'draft';
  await c.env.DB.prepare(
    `INSERT INTO newsletter_editions (edition_key, subject, html_content, text_content, recipient_count, status, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'sent' THEN datetime('now') ELSE NULL END)
     ON CONFLICT(edition_key) DO UPDATE SET
       subject = excluded.subject,
       html_content = excluded.html_content,
       text_content = excluded.text_content,
       recipient_count = excluded.recipient_count,
       status = excluded.status,
       sent_at = CASE WHEN excluded.status = 'sent' THEN datetime('now') ELSE newsletter_editions.sent_at END`
  )
    .bind(
      key,
      String(b.subject || ''),
      String(b.html_content || ''),
      String(b.text_content || ''),
      Number(b.recipient_count || 0),
      status,
      status
    )
    .run();
  return c.json({ ok: true, edition_key: key, status });
});

// === Monthly Client Site Health, Speed, Uptime & GA4 Report APIs ===
app.get('/api/marketing/client-report-targets', async (c) => {
  const [clientsRes, sitesRes] = await Promise.all([
    c.env.DB.prepare("SELECT id, name, billing_email, billing_cc FROM clients WHERE status = 'active' ORDER BY name ASC").all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT id, client_id, domain, uptime_status, ssl_expires_at, last_checked_at,
              COALESCE(uptime_checks_total, 0) AS checks_total,
              COALESCE(uptime_checks_ok, 0) AS checks_ok
       FROM sites
       WHERE COALESCE(is_inactive, 0) = 0 AND client_id IS NOT NULL
       ORDER BY domain ASC`
    ).all<Record<string, unknown>>(),
  ]);
  const sitesByClient = new Map<number, Array<Record<string, unknown>>>();
  for (const s of sitesRes.results || []) {
    const cid = Number(s.client_id);
    if (!sitesByClient.has(cid)) sitesByClient.set(cid, []);
    sitesByClient.get(cid)!.push(s);
  }
  const targets = (clientsRes.results || [])
    .map((cl) => ({
      id: Number(cl.id),
      name: String(cl.name || ''),
      billing_email: String(cl.billing_email || '').trim(),
      billing_cc: String(cl.billing_cc || '').trim(),
      sites: sitesByClient.get(Number(cl.id)) || [],
    }))
    .filter((t) => t.sites.length > 0);
  return c.json({ ok: true, count: targets.length, targets });
});

app.get('/api/marketing/client-reports', async (c) => {
  const month = String(c.req.query('month') || '').trim();
  const stmt = month
    ? c.env.DB.prepare('SELECT id, report_month, client_id, client_name, recipient_email, subject, metrics_json, status, sent_at, created_at, updated_at FROM client_monthly_reports WHERE report_month = ? ORDER BY client_name ASC').bind(month)
    : c.env.DB.prepare('SELECT id, report_month, client_id, client_name, recipient_email, subject, metrics_json, status, sent_at, created_at, updated_at FROM client_monthly_reports ORDER BY report_month DESC, client_name ASC LIMIT 50');
  const { results } = await stmt.all();
  return c.json({ ok: true, count: (results || []).length, reports: results || [] });
});

app.post('/api/marketing/client-reports', async (c) => {
  const b = await c.req.json<{
    report_month?: string;
    client_id?: number;
    client_name?: string;
    recipient_email?: string;
    subject?: string;
    metrics_json?: unknown;
    html_content?: string;
    text_content?: string;
    status?: string;
  }>().catch(() => ({} as Record<string, unknown>));
  const reportMonth = String(b.report_month || new Date().toISOString().slice(0, 7)).trim();
  const clientId = Number(b.client_id || 0);
  if (!clientId) return c.json({ error: 'client_id is required' }, 400);
  const metricsStr = typeof b.metrics_json === 'string' ? b.metrics_json : JSON.stringify(b.metrics_json || {});
  const status = b.status === 'sent' ? 'sent' : 'draft';
  await c.env.DB.prepare(
    `INSERT INTO client_monthly_reports (report_month, client_id, client_name, recipient_email, subject, metrics_json, html_content, text_content, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(report_month, client_id) DO UPDATE SET
       client_name = excluded.client_name,
       recipient_email = COALESCE(NULLIF(excluded.recipient_email, ''), client_monthly_reports.recipient_email),
       subject = excluded.subject,
       metrics_json = excluded.metrics_json,
       html_content = excluded.html_content,
       text_content = excluded.text_content,
       status = CASE WHEN client_monthly_reports.status = 'sent' THEN 'sent' ELSE excluded.status END,
       updated_at = datetime('now')`
  )
    .bind(
      reportMonth,
      clientId,
      String(b.client_name || '').trim(),
      String(b.recipient_email || '').trim().toLowerCase(),
      String(b.subject || '').trim(),
      metricsStr,
      String(b.html_content || ''),
      String(b.text_content || ''),
      status
    )
    .run();
  return c.json({ ok: true, report_month: reportMonth, client_id: clientId, status });
});

app.post('/api/marketing/client-reports/:id/send', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT * FROM client_monthly_reports WHERE id = ? LIMIT 1')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Report not found' }, 404);
  const body = await c.req.json<{ to_email?: string }>().catch(() => ({} as { to_email?: string }));
  const toEmail = String(body.to_email || row.recipient_email || '').trim().toLowerCase();
  if (!toEmail || !toEmail.includes('@')) return c.json({ error: 'Valid recipient email is required' }, 400);
  const apiKey = c.env.BREVO_API_KEY?.trim();
  if (!apiKey) return c.json({ error: 'BREVO_API_KEY is not configured' }, 400);

  const cs = await getCompanySettings(c.env.DB, c.env);
  const fromEmail = c.env.OUTREACH_SENDER_EMAIL || c.env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = c.env.SENDER_NAME || cs.company_name;
  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      replyTo: { email: fromEmail, name: fromName },
      to: [{ email: toEmail, name: String(row.client_name || '') }],
      subject: String(row.subject || 'Your Monthly Website Health Report — Bootstrap Digital Group'),
      htmlContent: String(row.html_content || ''),
      textContent: String(row.text_content || ''),
      tags: ['bdg-monthly-client-report', String(row.report_month || '')],
    }),
  });
  const rj = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) return c.json({ ok: false, error: rj.message || `Brevo HTTP ${resp.status}` }, 502);

  await c.env.DB.prepare("UPDATE client_monthly_reports SET status = 'sent', recipient_email = ?, sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .bind(toEmail, id)
    .run();
  return c.json({ ok: true, id, sent_to: toEmail, message_id: rj.messageId || '' });
});

// === Finance ACH / Check / Overdue Invoice Reconciliation Status API (fin_bank_ach_sync) ===
app.get('/api/finance/reconcile-status', async (c) => {
  const [openRes, autoPaidRow, unbilledRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT i.id, i.invoice_no, i.client_id, c.name AS client_name, i.payable_amount, i.status, i.invoice_date, i.due_date, i.paid_at,
              CASE WHEN i.due_date IS NOT NULL AND i.due_date != '' AND i.due_date < date('now') THEN 1 ELSE 0 END AS is_overdue
       FROM invoices i
       LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.is_deleted = 0 AND i.status IN ('unpaid', 'closed', 'invoiced')
       ORDER BY is_overdue DESC, i.due_date ASC, i.id ASC`
    ).all<Record<string, unknown>>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt, ROUND(COALESCE(SUM(amount), 0), 2) AS total FROM transactions WHERE type = 'revenue' AND category = 'client_payment' AND tx_date >= date('now', '-30 days')"
    ).first<{ cnt: number; total: number }>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt, ROUND(COALESCE(SUM(amount), 0), 2) AS total FROM transactions WHERE is_billable = 1 AND billed_invoice_id IS NULL"
    ).first<{ cnt: number; total: number }>(),
  ]);
  const open = openRes.results || [];
  const overdue = open.filter((r) => Number(r.is_overdue || 0) === 1);
  return c.json({
    ok: true,
    open_count: open.length,
    open_total: Number(open.reduce((s, r) => s + Number(r.payable_amount || 0), 0).toFixed(2)),
    overdue_count: overdue.length,
    overdue_invoices: overdue,
    open_invoices: open,
    paid_last_30d_count: Number(autoPaidRow?.cnt || 0),
    paid_last_30d_total: Number(autoPaidRow?.total || 0),
    unbilled_passthrough_count: Number(unbilledRow?.cnt || 0),
    unbilled_passthrough_total: Number(unbilledRow?.total || 0),
  });
});

// === AI Spam Call & Voicemail Screening Webhook (inbox_turnstile_phone) ===
app.post('/api/webhooks/call-screen', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const b = await c.req.json<{
    from_number?: string;
    caller_name?: string;
    transcript?: string;
    source?: string;
  }>().catch(() => ({} as Record<string, unknown>));

  const fromNum = String(b.from_number || '').trim();
  const callerName = String(b.caller_name || '').trim();
  const transcript = String(b.transcript || '').trim().slice(0, 1200);
  if (!fromNum && !transcript) return c.json({ error: 'from_number or transcript is required' }, 400);

  let category = 'real_lead';
  let allow = true;
  let confidence = 65;
  let summary = transcript.slice(0, 140) || `Inbound call from ${fromNum}`;

  const spamRx = /\b(google\s+business\s+listing|verify\s+your\s+google|auto\s+warranty|student\s+loan|merchant\s+services|credit\s+card\s+processing|seo\s+ranking|press\s+1|press\s+2|final\s+notice|tax\s+relief|irs\s+lawsuit|medicare\s+benefits)\b/i;
  if (spamRx.test(transcript)) {
    category = 'robocall_spam';
    allow = false;
    confidence = 95;
    summary = 'Blocked known robocall / spam pitch pattern';
  } else if (c.env.AI && transcript.length >= 15) {
    try {
      const raw = (await c.env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
        messages: [
          { role: 'system', content: 'Return strictly valid JSON with keys: category (real_lead|existing_client|robocall_spam|sales_pitch), allow (boolean), confidence (0-100), summary (max 120 chars). No markdown.' },
          { role: 'user', content: `Classify this inbound voicemail/call for Bootstrap Digital Group (Silicon Valley web engineering agency).\nFrom: ${fromNum} (${callerName})\nTranscript: ${transcript}` },
        ],
        max_tokens: 180,
        temperature: 0.1,
      })) as { response?: string };
      const m = String(raw?.response || '').match(/\{[\s\S]*\}/);
      if (m) {
        const p = JSON.parse(m[0]) as { category?: string; allow?: boolean; confidence?: number; summary?: string };
        if (p.category) category = String(p.category);
        if (typeof p.allow === 'boolean') allow = p.allow;
        if (Number.isFinite(Number(p.confidence))) confidence = Math.max(0, Math.min(100, Math.round(Number(p.confidence))));
        if (p.summary) summary = String(p.summary).slice(0, 140);
      }
    } catch {
      // keep safe default (allow = true) so real leads are never blocked
    }
  }

  if (allow && c.env.SLACK_WEBHOOK_URL?.trim()) {
    await fetch(c.env.SLACK_WEBHOOK_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `📞 *Verified Inbound Call (${category})* from \`${fromNum || 'Unknown'}\`${callerName ? ` (${callerName})` : ''} · conf ${confidence}%\n> ${summary}`,
      }),
    }).catch(() => {});
  }

  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: 'system',
    role: 'system',
    action: allow ? 'call_screen.allow' : 'call_screen.block',
    target: fromNum || 'unknown',
    details: `${category} (${confidence}%): ${summary}`,
  });

  return c.json({ ok: true, allow, category, confidence, summary });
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

  const { results: rawMatches } = await c.env.DB.prepare(
    `SELECT i.id, i.invoice_no, i.client_id, i.payable_amount, c.name AS client_name, c.billing_email
     FROM invoices i JOIN clients c ON c.id = i.client_id
     WHERE i.is_deleted = 0 AND i.status IN ('unpaid', 'closed', 'invoiced') AND ABS(i.payable_amount - ?) < 0.01`
  )
    .bind(amt)
    .all<{ id: number; invoice_no: string; client_id: number; payable_amount: number; client_name: string; billing_email: string }>();

  let matches = rawMatches || [];
  if (matches.length > 1 && payer) {
    const hay = payer.toLowerCase();
    const narrowed = matches.filter((inv) => {
      const nameParts = inv.client_name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      const emailDomain = (inv.billing_email || '').toLowerCase().split('@')[1] || '';
      return nameParts.some((w) => hay.includes(w)) || (emailDomain && hay.includes(emailDomain)) || hay.includes(inv.invoice_no.toLowerCase());
    });
    if (narrowed.length > 0) matches = narrowed;
  }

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

function csvEscapeCell(v: unknown): string {
  const s = String(v ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function fetchCompliantLeadPack(
  db: D1Database,
  packSize: number,
  opts: { markExported: boolean; preferBugs?: boolean }
): Promise<{ rows: Array<Record<string, unknown>>; csv: string }> {
  const lim = Math.max(1, Math.min(200, Math.round(packSize || 30)));
  const { results } = await db.prepare(`
    SELECT id, company_name, root_domain, website_url, city, state, country, category, contact_email, email_kind,
           issue_count, issues_json, ttfb_ms, revenue_score, audited_at
    FROM leads
    WHERE contact_email != ''
      AND mx_valid = 1
      AND email_kind = 'role_desk'
      AND status NOT IN ('do_not_contact')
      AND unsubscribed_at IS NULL
      AND LOWER(TRIM(contact_email)) NOT IN (SELECT LOWER(TRIM(email)) FROM lead_do_not_contact WHERE email != '')
      AND LOWER(TRIM(root_domain)) NOT IN (SELECT LOWER(TRIM(root_domain)) FROM lead_do_not_contact WHERE root_domain != '')
    ORDER BY
      ${opts.preferBugs !== false ? 'CASE WHEN issue_count > 0 THEN 0 ELSE 1 END,' : ''}
      COALESCE(exported_count, 0) ASC,
      revenue_score DESC,
      issue_count DESC,
      id DESC
    LIMIT ?
  `)
    .bind(lim)
    .all<Record<string, unknown>>();

  const rawRows = results || [];
  const header = [
    'company_name',
    'domain',
    'website_url',
    'business_email',
    'email_type',
    'mx_verified',
    'city',
    'state',
    'vertical',
    'ttfb_ms',
    'issue_count',
    'technical_signals',
    'audited_at',
  ];

  const mapped = rawRows.map((r) => {
    let issuesSummary = 'Clean HTTPS / Mobile Ready';
    try {
      const arr = JSON.parse(String(r.issues_json || '[]')) as Array<{ detail?: string } | string>;
      if (arr.length > 0) {
        issuesSummary = arr.map((x) => (typeof x === 'string' ? x : x.detail || '')).filter(Boolean).join('; ');
      }
    } catch {
      // ignore
    }
    return {
      id: Number(r.id),
      company_name: String(r.company_name || r.root_domain || ''),
      domain: String(r.root_domain || ''),
      website_url: String(r.website_url || (r.root_domain ? `https://${r.root_domain}` : '')),
      business_email: String(r.contact_email || ''),
      email_type: String(r.email_kind || 'role_desk'),
      mx_verified: 'Yes (Cloudflare DoH)',
      city: String(r.city || ''),
      state: String(r.state || ''),
      vertical: String(r.category || ''),
      ttfb_ms: r.ttfb_ms ?? '',
      issue_count: Number(r.issue_count || 0),
      technical_signals: issuesSummary,
      audited_at: String(r.audited_at || '').slice(0, 10),
    };
  });

  if (opts.markExported && mapped.length > 0) {
    for (const row of mapped) {
      await db.prepare('UPDATE leads SET exported_count = COALESCE(exported_count, 0) + 1 WHERE id = ?').bind(row.id).run();
    }
  }

  const csvLines = [
    header.join(','),
    ...mapped.map((m) =>
      [
        m.company_name,
        m.domain,
        m.website_url,
        m.business_email,
        m.email_type,
        m.mx_verified,
        m.city,
        m.state,
        m.vertical,
        m.ttfb_ms,
        m.issue_count,
        m.technical_signals,
        m.audited_at,
      ]
        .map(csvEscapeCell)
        .join(',')
    ),
  ];

  return { rows: mapped, csv: csvLines.join('\r\n') };
}

async function fulfillLeadPackSale(
  env: AppEnv,
  opts: {
    buyerEmail: string;
    buyerName?: string;
    amount: number;
    paymentSource: string;
    externalSourceId: string;
    packSize?: number;
    txDate?: string;
    dryRun?: boolean;
  }
): Promise<Record<string, unknown>> {
  const buyerEmail = String(opts.buyerEmail || '').trim().toLowerCase();
  if (!buyerEmail || !buyerEmail.includes('@')) {
    return { ok: false, error: 'Valid buyer_email is required' };
  }
  const amount = Number(opts.amount || BDG_LEAD_PACK_PAYMENT_LINKS.specialPriceUsd);
  const packSize = Number(opts.packSize || (amount >= 45 ? 50 : BDG_LEAD_PACK_PAYMENT_LINKS.specialLeadCount));
  const paymentSource = String(opts.paymentSource || 'square').trim().toLowerCase();
  const txDate = String(opts.txDate || new Date().toISOString().slice(0, 10));
  const extId = String(opts.externalSourceId || `leadpack-${paymentSource}-${txDate}-${buyerEmail}`).slice(0, 180);

  // Idempotency check in BDG Finance Hub transactions
  const existingTx = await env.DB.prepare('SELECT id, amount, tx_date FROM transactions WHERE external_source_id = ? LIMIT 1')
    .bind(extId)
    .first<{ id: number; amount: number; tx_date: string }>();
  if (existingTx) {
    return { ok: true, duplicate: true, transaction_id: existingTx.id, buyer_email: buyerEmail, external_source_id: extId };
  }

  const { rows, csv } = await fetchCompliantLeadPack(env.DB, packSize, { markExported: !opts.dryRun, preferBugs: true });
  if (rows.length === 0) {
    return { ok: false, error: 'No compliant role_desk leads available for pack delivery' };
  }

  if (opts.dryRun) {
    return {
      ok: true,
      dry_run: true,
      buyer_email: buyerEmail,
      amount,
      pack_size: rows.length,
      payment_source: paymentSource,
      sample_domains: rows.slice(0, 5).map((r) => r.domain),
    };
  }

  // 1. Log closed-loop revenue in BDG Finance Hub (transactions)
  const desc = `Lead Pack Sale (${rows.length} Pre-Audited SMBs) — ${opts.buyerName ? `${opts.buyerName} <${buyerEmail}>` : buyerEmail} via ${paymentSource.toUpperCase()}`;
  const txRes = await env.DB.prepare(
    `INSERT INTO transactions (tx_date, type, category, description, amount, payment_source, external_source_id)
     VALUES (?, 'revenue', 'lead_pack_sale', ?, ?, ?, ?)
     ON CONFLICT(external_source_id) DO NOTHING`
  )
    .bind(txDate, desc, amount, paymentSource, extId)
    .run();

  // 2. Mark buyer as customer in spam_prospects (or create a customer record)
  const existingBuyer = await env.DB.prepare('SELECT id, notes FROM spam_prospects WHERE LOWER(TRIM(sender_email)) = ? LIMIT 1')
    .bind(buyerEmail)
    .first<{ id: number; notes: string | null }>();
  const saleStamp = `[PAID $${amount.toFixed(2)} ${paymentSource.toUpperCase()} ${txDate} — ${rows.length} leads delivered]`;
  if (existingBuyer) {
    const nextNotes = [String(existingBuyer.notes || '').trim(), saleStamp].filter(Boolean).join('\n');
    await env.DB.prepare(
      `UPDATE spam_prospects
       SET status = 'customer',
           revenue_earned = COALESCE(revenue_earned, 0) + ?,
           notes = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(amount, nextNotes, existingBuyer.id)
      .run();
  } else {
    const dom = (buyerEmail.split('@')[1] || '').replace(/^www\./, '');
    await env.DB.prepare(
      `INSERT INTO spam_prospects (
        sender_email, sender_name, sender_domain, company_name, is_freemail, pitch_category, tags_json,
        source_channel, pitch_count, last_subject, pitch_snippet, buyer_fit_score, recommended_offer,
        status, revenue_earned, notes, first_seen_at, last_seen_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, 'lead_gen_lists', '["paid-pack-buyer"]', ?, 1, 'Direct $10 Lead Pack Purchase', ?, 98, 'End-of-2026 Special ($10 / 30 SMBs)', 'customer', ?, ?, datetime('now'), datetime('now'), datetime('now'))`
    )
      .bind(buyerEmail, opts.buyerName || '', dom, dom, paymentSource, desc, amount, saleStamp)
      .run();
  }

  // 3. Deliver the CSV pack immediately via Brevo email attachment
  let emailDelivered = false;
  let brevoMessageId = '';
  let emailError = '';
  const apiKey = env.BREVO_API_KEY?.trim();
  const cs = await getCompanySettings(env.DB, env);
  const fromEmail = env.OUTREACH_SENDER_EMAIL || env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = env.SENDER_NAME || cs.company_name;
  const csvFileName = `BDG-${rows.length}-PreAudited-SMB-Leads-${txDate}.csv`;

  if (apiKey) {
    const greet = opts.buyerName ? opts.buyerName.split(/\s+/)[0] : 'there';
    const previewLines = rows
      .slice(0, 5)
      .map((r, i) => `${i + 1}. ${r.company_name} (${r.domain}) — ${r.business_email} | ${r.technical_signals}`)
      .join('\n');
    const textBody = [
      `Hi ${greet},`,
      '',
      `Thank you for your $${amount.toFixed(2)} order via ${paymentSource.toUpperCase()}!`,
      '',
      `Attached is your fresh pack of ${rows.length} pre-audited US SMB leads (${csvFileName}). Every row includes:`,
      `- Verified business website & live-audited technical signals (SSL, mobile, TTFB, broken links, copyright/SEO)`,
      `- MX-verified public business-desk contact email (role-desk compliant)`,
      `- City, state, and business vertical`,
      '',
      `Quick preview (first 5 of ${rows.length}):`,
      previewLines,
      '',
      `Need a custom vertical, larger pack, or a $149/mo recurring feed? Just reply to this email and we'll set you up.`,
      '',
      `Best,`,
      `Chris Thompson`,
      `Bootstrap Digital Group | San Jose, CA`,
      `https://bootstrapdigitalgroup.com`,
    ].join('\n');

    const htmlBody = `<div style="font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; font-size: 14px; line-height: 1.55; color: #1e293b;">${textBody
      .split('\n')
      .map((l) => (l ? `<p style="margin:0 0 10px 0;">${escapeHtml(l)}</p>` : ''))
      .join('')}</div>`;

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: fromEmail, name: fromName },
        replyTo: { email: fromEmail, name: fromName },
        to: [{ email: buyerEmail, ...(opts.buyerName ? { name: opts.buyerName } : {}) }],
        subject: `Your ${rows.length} Pre-Audited SMB Leads (${csvFileName}) — Bootstrap Digital Group`,
        htmlContent: htmlBody,
        textContent: textBody,
        attachment: [{ name: csvFileName, content: encodeUtf8Base64(csv) }],
        tags: ['bdg-lead-pack-fulfillment'],
      }),
    });
    const rj = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (resp.ok) {
      emailDelivered = true;
      brevoMessageId = String(rj.messageId || '');
    } else {
      emailError = rj.message || `Brevo HTTP ${resp.status}`;
    }
  } else {
    emailError = 'BREVO_API_KEY not configured';
  }

  // 4. Notify Slack (#general / finance)
  const slackWh = env.SLACK_FINANCE_WEBHOOK_URL?.trim() || env.SLACK_WEBHOOK_URL?.trim();
  if (slackWh) {
    await fetch(slackWh, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `💰 *NEW LEAD PACK SALE!* *$${amount.toFixed(2)}* via *${paymentSource.toUpperCase()}* from \`${buyerEmail}\` — logged in BDG Finance Hub & *${rows.length}-lead CSV* ${emailDelivered ? 'auto-delivered via Brevo ✅' : `delivery failed: ${emailError} ⚠️`}`,
      }),
    }).catch(() => {});
  }

  _monetizeOverviewCache = null;

  return {
    ok: true,
    duplicate: false,
    transaction_id: txRes.meta.last_row_id || null,
    buyer_email: buyerEmail,
    amount,
    payment_source: paymentSource,
    external_source_id: extId,
    leads_delivered: rows.length,
    csv_filename: csvFileName,
    email_delivered: emailDelivered,
    brevo_message_id: brevoMessageId,
    ...(emailError ? { email_error: emailError } : {}),
  };
}

// === Closed-Loop Lead Pack Sale Fulfillment Webhook (Square / PayPal / Zelle / Stripe) ===
app.post('/api/webhooks/lead-pack-sale', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const b = await c.req.json<{
    buyer_email?: string;
    buyer_name?: string;
    amount?: number;
    payment_source?: string;
    external_source_id?: string;
    pack_size?: number;
    tx_date?: string;
    dry_run?: boolean;
  }>().catch(() => ({} as Record<string, unknown>));

  const res = await fulfillLeadPackSale(c.env, {
    buyerEmail: String(b.buyer_email || ''),
    buyerName: String(b.buyer_name || ''),
    amount: Number(b.amount || BDG_LEAD_PACK_PAYMENT_LINKS.specialPriceUsd),
    paymentSource: String(b.payment_source || 'square'),
    externalSourceId: String(b.external_source_id || ''),
    packSize: b.pack_size ? Number(b.pack_size) : undefined,
    txDate: b.tx_date ? String(b.tx_date) : undefined,
    dryRun: Boolean(b.dry_run),
  });
  return c.json(res, res.ok ? 200 : 400);
});

// === Tracked Free 5-Lead Sample Pack Sender ===
app.post('/api/monetize/send-sample', async (c) => {
  const b = await c.req.json<{ buyer_id?: number; buyer_email?: string; buyer_name?: string }>().catch(() => ({} as { buyer_id?: number; buyer_email?: string; buyer_name?: string }));
  let buyerEmail = String(b.buyer_email || '').trim().toLowerCase();
  let buyerName = String(b.buyer_name || '').trim();
  let buyerRow: { id: number; sender_email: string; sender_name: string | null; notes: string | null } | null = null;

  if (b.buyer_id) {
    buyerRow = await c.env.DB.prepare('SELECT id, sender_email, sender_name, notes FROM spam_prospects WHERE id = ? LIMIT 1')
      .bind(Number(b.buyer_id))
      .first();
  } else if (buyerEmail) {
    buyerRow = await c.env.DB.prepare('SELECT id, sender_email, sender_name, notes FROM spam_prospects WHERE LOWER(TRIM(sender_email)) = ? LIMIT 1')
      .bind(buyerEmail)
      .first();
  }
  if (buyerRow) {
    buyerEmail = buyerRow.sender_email.trim().toLowerCase();
    if (!buyerName) buyerName = String(buyerRow.sender_name || '').trim();
  }
  if (!buyerEmail || !buyerEmail.includes('@')) return c.json({ error: 'buyer_email or buyer_id is required' }, 400);

  const apiKey = c.env.BREVO_API_KEY?.trim();
  if (!apiKey) return c.json({ error: 'BREVO_API_KEY is not configured' }, 400);

  const { rows, csv } = await fetchCompliantLeadPack(c.env.DB, 5, { markExported: true, preferBugs: true });
  if (rows.length === 0) return c.json({ error: 'No compliant leads available' }, 400);

  const cs = await getCompanySettings(c.env.DB, c.env);
  const fromEmail = c.env.OUTREACH_SENDER_EMAIL || c.env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = c.env.SENDER_NAME || cs.company_name;
  const csvFileName = `BDG-Free-5-SMB-Sample-Pack.csv`;
  const greet = buyerName ? buyerName.split(/\s+/)[0] : 'there';

  const textBody = [
    `Hi ${greet},`,
    '',
    `Here is your free 5-company sample pack of live-audited US SMB leads (attached as ${csvFileName}).`,
    '',
    `Every row has live-verified website issues and an MX-validated business desk email.`,
    '',
    `If your team likes the quality, you can grab our End-of-2026 Special — 30 fresh pre-audited SMB leads for $10 flat (instant CSV delivery right after payment):`,
    ...buildLeadPackPaymentLines(),
    '',
    `Best,`,
    `Chris Thompson`,
    `Bootstrap Digital Group | San Jose, CA`,
    `https://bootstrapdigitalgroup.com`,
  ].join('\n');

  const htmlBody = `<div style="font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif; font-size: 14px; line-height: 1.55; color: #1e293b;">${textBody
    .split('\n')
    .map((l) => (l ? `<p style="margin:0 0 10px 0;">${escapeHtml(l)}</p>` : ''))
    .join('')}</div>`;

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      replyTo: { email: fromEmail, name: fromName },
      to: [{ email: buyerEmail, ...(buyerName ? { name: buyerName } : {}) }],
      subject: `Your Free 5-Company SMB Sample Pack — Bootstrap Digital Group`,
      htmlContent: htmlBody,
      textContent: textBody,
      attachment: [{ name: csvFileName, content: encodeUtf8Base64(csv) }],
      tags: ['bdg-lead-pack-sample'],
    }),
  });
  const rj = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) return c.json({ ok: false, error: rj.message || `Brevo HTTP ${resp.status}` }, 502);

  if (buyerRow) {
    const stamp = `[SAMPLE_SENT ${new Date().toISOString().slice(0, 10)} — 5 leads]`;
    const nextNotes = [String(buyerRow.notes || '').trim(), stamp].filter(Boolean).join('\n');
    await c.env.DB.prepare("UPDATE spam_prospects SET notes = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(nextNotes, buyerRow.id)
      .run();
  }
  _monetizeOverviewCache = null;

  return c.json({ ok: true, buyer_email: buyerEmail, leads_sent: rows.length, message_id: rj.messageId || '' });
});

// === Sites, Domains & SSL Registry (NEED 2) ===
app.get('/api/sites', async (c) => {
  const [sitesRes, groupsRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT s.*, c.name AS client_name, c.status AS client_status,
        (SELECT COUNT(*) FROM domain_secrets ds WHERE LOWER(ds.domain) = LOWER(s.domain) OR ds.site_id = s.id) AS secret_count
      FROM sites s
      LEFT JOIN clients c ON c.id = s.client_id
      ORDER BY COALESCE(c.name, NULLIF(s.group_name, ''), 'BDG / Misc') ASC, s.domain ASC
    `).all(),
    c.env.DB.prepare('SELECT id, name, is_inactive FROM site_groups ORDER BY name ASC').all().catch(() => ({ results: [] })),
  ]);
  return c.json({ sites: sitesRes.results || [], customGroups: groupsRes.results || [] });
});

app.post('/api/sites/groups', async (c) => {
  const b = await c.req.json<{ name?: string; inactive?: boolean }>().catch(() => ({} as { name?: string; inactive?: boolean }));
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) return c.json({ error: 'Group name is required' }, 400);
  const inactiveVal = b.inactive ? 1 : 0;
  await c.env.DB.prepare(
    'INSERT INTO site_groups (name, is_inactive) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET is_inactive = excluded.is_inactive'
  )
    .bind(name, inactiveVal)
    .run();
  return c.json({ ok: true, name, inactive: Boolean(inactiveVal) }, 201);
});

app.post('/api/sites/group-status', async (c) => {
  const b = await c.req.json<{ groupKey?: string; inactive?: boolean }>().catch(() => ({} as { groupKey?: string; inactive?: boolean }));
  const groupKey = String(b.groupKey || '').trim();
  const inactiveVal = b.inactive ? 1 : 0;
  if (!groupKey) return c.json({ error: 'groupKey is required' }, 400);

  const res = await c.env.DB.prepare(
    `UPDATE sites SET is_inactive = ?
     WHERE LOWER(TRIM(COALESCE(
       (SELECT c.name FROM clients c WHERE c.id = sites.client_id),
       NULLIF(TRIM(sites.group_name), ''),
       'BDG / Misc'
     ))) = LOWER(TRIM(?))`
  )
    .bind(inactiveVal, groupKey)
    .run();
  await c.env.DB.prepare('UPDATE site_groups SET is_inactive = ? WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))')
    .bind(inactiveVal, groupKey)
    .run();
  return c.json({ ok: true, groupKey, inactive: Boolean(inactiveVal), updated: res.meta.changes });
});

app.delete('/api/sites/groups', async (c) => {
  const b = await c.req.json<{ groupKey?: string; deleteSites?: boolean }>().catch(() => ({} as { groupKey?: string; deleteSites?: boolean }));
  const groupKey = String(b.groupKey || '').trim();
  if (!groupKey) return c.json({ error: 'groupKey is required' }, 400);

  const cntRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM sites
     WHERE LOWER(TRIM(COALESCE(
       (SELECT c.name FROM clients c WHERE c.id = sites.client_id),
       NULLIF(TRIM(sites.group_name), ''),
       'BDG / Misc'
     ))) = LOWER(TRIM(?))`
  )
    .bind(groupKey)
    .first<{ cnt: number }>();

  const siteCount = cntRow?.cnt ?? 0;
  if (siteCount > 0 && !b.deleteSites) {
    return c.json({ error: `Group "${groupKey}" contains ${siteCount} site(s). Confirm deletion to remove them.`, siteCount, requiresConfirm: true }, 409);
  }
  let deletedSites = 0;
  if (siteCount > 0) {
    const del = await c.env.DB.prepare(
      `DELETE FROM sites
       WHERE LOWER(TRIM(COALESCE(
         (SELECT c.name FROM clients c WHERE c.id = sites.client_id),
         NULLIF(TRIM(sites.group_name), ''),
         'BDG / Misc'
       ))) = LOWER(TRIM(?))`
    )
      .bind(groupKey)
      .run();
    deletedSites = del.meta.changes;
  }
  await c.env.DB.prepare('DELETE FROM site_groups WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))').bind(groupKey).run();
  return c.json({ ok: true, groupKey, deletedSites });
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
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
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
  let invoiced = null;
  if (b.pass_through_verified) {
    invoiced = await reconcilePassThroughCharges(c.env.DB, {
      autoInvoice: true,
      minDate: '2026-09-01',
      txIds: [id],
    });
  }
  return c.json({ ok: true, id, invoiced });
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

// === Lead Discovery, Audit & Outreach Engine (Multi-Campaign, Zero Duplicates, DNC Guardrails) ===
interface DncGuardrailStatus {
  blocked: boolean;
  source: string;
  reason: string;
  optedOutAt: string;
  blockedAttempts: number;
  matchedBy: 'email' | 'domain' | 'lead' | '';
}

async function lookupDncGuardrail(
  db: D1Database,
  emailRaw: string,
  domainRaw: string,
  leadId?: number
): Promise<DncGuardrailStatus> {
  const email = String(emailRaw || '').trim().toLowerCase();
  const domain = String(domainRaw || '').trim().toLowerCase().replace(/^www\./, '');

  try {
    if (email) {
      const byEmail = await db
        .prepare(
          'SELECT source, reason, created_at, blocked_attempts FROM lead_do_not_contact WHERE LOWER(TRIM(email)) = ? ORDER BY id DESC LIMIT 1'
        )
        .bind(email)
        .first<{ source: string; reason: string; created_at: string; blocked_attempts: number }>();
      if (byEmail) {
        return {
          blocked: true,
          source: byEmail.source || 'manual',
          reason: byEmail.reason || 'Unsubscribed / Do Not Contact',
          optedOutAt: byEmail.created_at || '',
          blockedAttempts: Number(byEmail.blocked_attempts || 0),
          matchedBy: 'email',
        };
      }
    }
    if (domain) {
      const byDomain = await db
        .prepare(
          'SELECT source, reason, created_at, blocked_attempts FROM lead_do_not_contact WHERE LOWER(TRIM(root_domain)) = ? ORDER BY id DESC LIMIT 1'
        )
        .bind(domain)
        .first<{ source: string; reason: string; created_at: string; blocked_attempts: number }>();
      if (byDomain) {
        return {
          blocked: true,
          source: byDomain.source || 'manual',
          reason: byDomain.reason || 'Domain on Do Not Contact list',
          optedOutAt: byDomain.created_at || '',
          blockedAttempts: Number(byDomain.blocked_attempts || 0),
          matchedBy: 'domain',
        };
      }
    }
  } catch {
    // Fallback gracefully if migration 0019 not yet applied
  }

  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (leadId) {
    clauses.push('id = ?');
    binds.push(leadId);
  }
  if (email) {
    clauses.push('LOWER(TRIM(contact_email)) = ?');
    binds.push(email);
  }
  if (domain) {
    clauses.push('LOWER(TRIM(root_domain)) = ?');
    binds.push(domain);
  }
  if (clauses.length > 0) {
    const leadDnc = await db
      .prepare(
        `SELECT status, unsubscribe_source, unsubscribe_reason, unsubscribed_at, updated_at
         FROM leads
         WHERE (${clauses.join(' OR ')})
           AND (status = 'do_not_contact' OR unsubscribed_at IS NOT NULL OR brevo_status IN ('unsubscribed', 'spam'))
         ORDER BY unsubscribed_at DESC, updated_at DESC LIMIT 1`
      )
      .bind(...binds)
      .first<{
        status: string;
        unsubscribe_source?: string;
        unsubscribe_reason?: string;
        unsubscribed_at?: string;
        updated_at?: string;
      }>();
    if (leadDnc) {
      return {
        blocked: true,
        source: leadDnc.unsubscribe_source || 'manual',
        reason: leadDnc.unsubscribe_reason || 'Requested no contact / unsubscribed',
        optedOutAt: leadDnc.unsubscribed_at || leadDnc.updated_at || '',
        blockedAttempts: 0,
        matchedBy: 'lead',
      };
    }
  }

  return { blocked: false, source: '', reason: '', optedOutAt: '', blockedAttempts: 0, matchedBy: '' };
}

async function recordLeadOptOut(
  db: D1Database,
  opts: {
    leadId?: number | null;
    email?: string;
    rootDomain?: string;
    source: 'link' | 'reply' | 'brevo' | 'manual';
    reason?: string;
    eventAt?: string;
  }
): Promise<void> {
  const email = String(opts.email || '').trim().toLowerCase();
  const domain = String(opts.rootDomain || '').trim().toLowerCase().replace(/^www\./, '');
  const reason = String(opts.reason || 'Requested no contact').trim().slice(0, 400);
  const ts = opts.eventAt || new Date().toISOString().slice(0, 19).replace('T', ' ');

  const matchClauses: string[] = [];
  const matchBinds: unknown[] = [];
  if (opts.leadId) {
    matchClauses.push('id = ?');
    matchBinds.push(opts.leadId);
  }
  if (email) {
    matchClauses.push('LOWER(TRIM(contact_email)) = ?');
    matchBinds.push(email);
  }
  if (domain) {
    matchClauses.push('LOWER(TRIM(root_domain)) = ?');
    matchBinds.push(domain);
  }

  if (matchClauses.length > 0) {
    await db
      .prepare(
        `UPDATE leads SET
          status = 'do_not_contact',
          pool_status = 'bdg_protected',
          unsubscribed_at = COALESCE(unsubscribed_at, ?),
          unsubscribe_source = CASE WHEN unsubscribe_source = '' THEN ? ELSE unsubscribe_source END,
          unsubscribe_reason = CASE WHEN ? != '' THEN ? ELSE unsubscribe_reason END,
          brevo_status = CASE WHEN ? IN ('link', 'brevo') THEN 'unsubscribed' ELSE brevo_status END,
          updated_at = datetime('now')
         WHERE ${matchClauses.join(' OR ')}`
      )
      .bind(ts, opts.source, reason, reason, opts.source, ...matchBinds)
      .run();
  }

  const existingDnc = await db
    .prepare(
      `SELECT id FROM lead_do_not_contact
       WHERE (? != '' AND LOWER(TRIM(email)) = ?) OR (? != '' AND LOWER(TRIM(root_domain)) = ?)
       LIMIT 1`
    )
    .bind(email, email, domain, domain)
    .first<{ id: number }>();

  if (existingDnc) {
    await db
      .prepare('UPDATE lead_do_not_contact SET source = ?, reason = CASE WHEN ? != \'\' THEN ? ELSE reason END WHERE id = ?')
      .bind(opts.source, reason, reason, existingDnc.id)
      .run();
  } else if (email || domain) {
    await db
      .prepare('INSERT INTO lead_do_not_contact (email, root_domain, lead_id, source, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(email, domain, opts.leadId || null, opts.source, reason, ts)
      .run();
  }

  if (domain) {
    await db
      .prepare('INSERT OR IGNORE INTO lead_blocklist (root_domain, reason) VALUES (?, ?)')
      .bind(domain, `do_not_contact_${opts.source}`)
      .run();
  }
  _scoutStateCache = null;

  if (email || opts.leadId) {
    await db
      .prepare(
        `UPDATE lead_outreach_attempts
         SET delivery_status = 'unsubscribed', status_detail = ?, status_updated_at = datetime('now')
         WHERE id = (
           SELECT id FROM lead_outreach_attempts
           WHERE is_test_mode = 0 AND ((? != '' AND LOWER(TRIM(to_email)) = ?) OR (? IS NOT NULL AND lead_id = ?))
           ORDER BY sent_at DESC, id DESC LIMIT 1
         )`
      )
      .bind(reason, email, email, opts.leadId || null, opts.leadId || null)
      .run();
  }
}

async function recordBlockedContactAttemptAndNotify(
  env: AppEnv,
  req: Request,
  opts: {
    leadId: number;
    companyName: string;
    targetEmail: string;
    rootDomain: string;
    actor: string;
    role: string;
    dnc: DncGuardrailStatus;
  }
): Promise<void> {
  const email = opts.targetEmail.trim().toLowerCase();
  const domain = opts.rootDomain.trim().toLowerCase();
  await env.DB.prepare("UPDATE leads SET last_blocked_attempt_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .bind(opts.leadId)
    .run();
  await env.DB.prepare(
    `UPDATE lead_do_not_contact
     SET blocked_attempts = blocked_attempts + 1, last_blocked_at = datetime('now')
     WHERE (? != '' AND LOWER(TRIM(email)) = ?) OR (? != '' AND LOWER(TRIM(root_domain)) = ?)`
  )
    .bind(email, email, domain, domain)
    .run();

  await logAudit(env.DB, req, env, {
    actor: opts.actor,
    role: opts.role,
    action: 'lead.guardrail_blocked_send',
    target: `${email || domain} (#${opts.leadId})`,
    details: `Blocked live outreach to opted-out contact (source=${opts.dnc.source}, optedOutAt=${opts.dnc.optedOutAt})`,
  });

  // Notify admin inbox via Brevo so repeat contact attempts never go unnoticed
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return;
  const cs = await getCompanySettings(env.DB, env);
  const isStaging = env.STAGING_MODE === 'true';
  const baseUrl = getAppBaseUrl(env, req.url);
  const adminTo = isStaging ? (env.STAGING_TEST_EMAIL || 'info@bootstrapdigitalgroup.com') : (env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com');
  const fromEmail = env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = env.SENDER_NAME || cs.company_name;
  const leadsUrl = `${baseUrl}/leads`;

  const html = renderCakebootTransactionalEmail({
    companyName: cs.company_name,
    categoryBadge: 'DNC GUARDRAIL',
    headline: `Blocked outreach to opted-out contact (${opts.companyName || domain})`,
    subheadline: 'Cakeboot v2.0 intercepted an attempt to email a Do-Not-Contact prospect.',
    kvRows: [
      { label: 'Prospect', valueHtml: `<strong>${escapeHtml(opts.companyName || domain)}</strong> (<code>${escapeHtml(domain)}</code>)` },
      { label: 'Blocked Recipient', valueHtml: `<code>${escapeHtml(email || '(none)')}</code>` },
      { label: 'Opt-Out Source', valueHtml: escapeHtml(opts.dnc.source || 'do_not_contact') },
      { label: 'Opt-Out Timestamp', valueHtml: escapeHtml(opts.dnc.optedOutAt || 'Recorded') },
      { label: 'Reason / Note', valueHtml: escapeHtml(opts.dnc.reason || 'Requested no contact') },
      { label: 'Triggered By', valueHtml: `${escapeHtml(opts.actor)} (${escapeHtml(opts.role)})` },
    ],
    actions: [{ label: 'Review Leads & Guardrails', url: leadsUrl, variant: 'primary' }],
    directLinkUrl: leadsUrl,
    isStaging,
  });

  await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: adminTo }],
      subject: `${isStaging ? '[STAGING] ' : ''}Guardrail Alert: Blocked outreach to unsubscribed contact (${email || domain})`,
      htmlContent: html,
      textContent: `Cakeboot v2.0 DNC Guardrail blocked an attempt by ${opts.actor} to email ${email} (${domain}). Opt-out source: ${opts.dnc.source} (${opts.dnc.optedOutAt}). Reason: ${opts.dnc.reason}. Review at ${leadsUrl}`,
      tags: isStaging ? ['bdg-guardrail', 'staging-test'] : ['bdg-guardrail'],
    }),
  }).catch(() => {});
}

app.get('/unsubscribe/:token', async (c) => {
  const token = String(c.req.param('token') || '').trim();
  const cs = await getCompanySettings(c.env.DB, c.env);
  const lead = await c.env.DB.prepare(
    'SELECT id, company_name, root_domain, contact_email, status, unsubscribed_at FROM leads WHERE unsubscribe_token = ? LIMIT 1'
  )
    .bind(token)
    .first<{ id: number; company_name: string; root_domain: string; contact_email: string; status: string; unsubscribed_at: string | null }>();

  if (!lead) {
    return c.html(
      renderUnsubscribePageHtml({
        companyName: cs.company_name,
        token: '',
        email: 'Unknown or expired link',
        rootDomain: '',
        alreadyUnsubscribed: true,
        justConfirmed: false,
        isStaging: c.env.STAGING_MODE === 'true',
      }),
      200
    );
  }

  const dnc = await lookupDncGuardrail(c.env.DB, lead.contact_email, lead.root_domain, lead.id);
  return c.html(
    renderUnsubscribePageHtml({
      companyName: cs.company_name,
      token,
      email: lead.contact_email,
      rootDomain: lead.root_domain,
      alreadyUnsubscribed: dnc.blocked || lead.status === 'do_not_contact' || Boolean(lead.unsubscribed_at),
      justConfirmed: false,
      isStaging: c.env.STAGING_MODE === 'true',
    })
  );
});

app.post('/unsubscribe/:token', async (c) => {
  const token = String(c.req.param('token') || '').trim();
  const cs = await getCompanySettings(c.env.DB, c.env);
  const lead = await c.env.DB.prepare(
    'SELECT id, company_name, root_domain, contact_email, status, unsubscribed_at FROM leads WHERE unsubscribe_token = ? LIMIT 1'
  )
    .bind(token)
    .first<{ id: number; company_name: string; root_domain: string; contact_email: string; status: string; unsubscribed_at: string | null }>();

  if (!lead) {
    return c.text('Unsubscribe link not found.', 404);
  }

  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const isOneClick = String(form['List-Unsubscribe'] || '') === 'One-Click';
  const reason = isOneClick
    ? 'One-click List-Unsubscribe header opt-out'
    : String(form.reason || '').trim().slice(0, 240) || 'Clicked email unsubscribe link';

  await recordLeadOptOut(c.env.DB, {
    leadId: lead.id,
    email: lead.contact_email,
    rootDomain: lead.root_domain,
    source: 'link',
    reason,
  });

  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: lead.contact_email || lead.root_domain,
    role: 'public',
    action: 'lead.unsubscribed_link',
    target: `${lead.contact_email} (${lead.root_domain})`,
    details: reason,
  });

  if (isOneClick) {
    return c.json({ ok: true, unsubscribed: true });
  }

  return c.html(
    renderUnsubscribePageHtml({
      companyName: cs.company_name,
      token,
      email: lead.contact_email,
      rootDomain: lead.root_domain,
      alreadyUnsubscribed: true,
      justConfirmed: true,
      isStaging: c.env.STAGING_MODE === 'true',
    })
  );
});

function classifyReplyIntent(text: string): {
  intent: 'pricing_quote' | 'automation_inquiry' | 'schedule_call' | 'more_info' | 'general_reply';
  label: string;
} {
  const t = text.toLowerCase();
  if (/\b(call|phone|zoom|meet|meeting|chat|schedule|calendar|tomorrow|next week|this week)\b/.test(t)) {
    return { intent: 'schedule_call', label: 'Wants a Quick Call' };
  }
  if (/\b(how much|cost|price|pricing|quote|rate|rates|estimate|fee|charge|budget|ballpark)\b/.test(t)) {
    return { intent: 'pricing_quote', label: 'Asking for Pricing / Quote' };
  }
  if (/\b(quickbooks|automat|workflow|n8n|zapier|spam|contact form|captcha)\b/.test(t)) {
    return { intent: 'automation_inquiry', label: 'Asking About Automation / Spam' };
  }
  if (/\b(interested|tell me more|more info|details|breakdown|what did you find|send it|send over|sure|yes|sounds good|go ahead)\b/.test(t)) {
    return { intent: 'more_info', label: 'Interested / Wants Breakdown' };
  }
  return { intent: 'general_reply', label: 'General Reply' };
}

function buildLeadReplyDraft(info: {
  companyName: string;
  rootDomain: string;
  issuesJson: string;
  replyText: string;
}): { intentLabel: string; draftText: string } {
  const { intent, label } = classifyReplyIntent(info.replyText);
  let issueLines: string[] = [];
  try {
    const parsed = JSON.parse(info.issuesJson || '[]');
    if (Array.isArray(parsed)) {
      issueLines = parsed
        .map((it) => (it && typeof it === 'object' ? String((it as { detail?: unknown }).detail || '').trim() : ''))
        .filter(Boolean)
        .slice(0, 4);
    }
  } catch {
    issueLines = [];
  }

  const issueBullets = issueLines.length
    ? issueLines.map((d) => `• ${d}`).join('\n')
    : `• The technical issue(s) we flagged on ${info.rootDomain}`;

  const greeting = info.companyName && !info.companyName.includes('—') && info.companyName.length < 40
    ? `Hi ${info.companyName} team,`
    : 'Hi there,';

  const sig = `\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`;

  if (intent === 'pricing_quote') {
    return {
      intentLabel: label,
      draftText:
        `${greeting}\n\nThanks for getting back to me! Here's straightforward pricing for ${info.rootDomain}:\n\n` +
        `• Quick-Fix Package (flat fee): $150–$250 total to resolve:\n${issueBullets}\n` +
        `• Small Website Changes / Ad-Hoc: $95/hr standard (we can offer our $60/hr intro rate for your first 5 hours)\n` +
        `• Ongoing AI Monitoring & Auto-Fix Care Plan (optional): $79/mo starter or $149/mo standard (weekly automated checks + fixes as issues come up)\n` +
        `• Office Automations (QuickBooks syncing, form/spam tightening, n8n): $450–$950 setup depending on workflow\n\n` +
        `No redesign required and no long-term lock-in. Want me to knock out the quick fix first so you can see how we work?${sig}`,
    };
  }

  if (intent === 'automation_inquiry') {
    return {
      intentLabel: label,
      draftText:
        `${greeting}\n\nThanks for replying! Yes—we set up practical office automations for local businesses using n8n (either hosted by us or on a spare machine in your office so you own it):\n\n` +
        `• QuickBooks / invoicing & receipt syncing\n` +
        `• Contact form hardening & spam filtering\n` +
        `• Lead notifications, follow-ups, and spreadsheet syncing\n\n` +
        `Most single-workflow setups run $450–$950 flat (optional $99–$199/mo care plan), and we can bundle the website fix on ${info.rootDomain} for $150–$250.\n\n` +
        `What's the one repetitive task eating the most time for your team right now?${sig}`,
    };
  }

  if (intent === 'schedule_call') {
    return {
      intentLabel: label,
      draftText:
        `${greeting}\n\nHappy to hop on a quick 10–15 minute call to walk through ${info.rootDomain} and answer any questions.\n\n` +
        `What day/time works best for you this week (Pacific Time), and what's the best phone number or email for a quick calendar invite?\n\n` +
        `For reference, we'll cover:\n${issueBullets}\n` +
        `(Usually a quick $150–$250 flat fix, with no redesign needed.)${sig}`,
    };
  }

  if (intent === 'more_info') {
    return {
      intentLabel: label,
      draftText:
        `${greeting}\n\nGlad to hear from you! Here's what we spotted on ${info.rootDomain}:\n\n${issueBullets}\n\n` +
        `We typically knock these out same-day as a flat $150–$250 quick fix (no redesign needed). If you ever need small site updates afterward, our standard rate is $95/hr (with a $60/hr intro rate for first-time clients), and we also offer automated weekly monitoring/auto-fix plans starting at $79/mo.\n\n` +
        `If you'd like us to take a closer look, just reply and let me know who handles your website/hosting logins (or I can send a quick checklist to your web guy).${sig}`,
    };
  }

  return {
    intentLabel: label,
    draftText:
      `${greeting}\n\nThanks for getting back to me about ${info.rootDomain}! Happy to help however is easiest.\n\n` +
      `Quick recap of what we spotted:\n${issueBullets}\n\n` +
      `Our quick-fix flat fee is usually $150–$250 (no redesign required), or $95/hr standard ($60/hr intro rate for your first project). Let me know if you'd like a quick breakdown or want us to take care of it.${sig}`,
  };
}

async function pullRotatingSample5Pack(db: D1Database): Promise<
  Array<{ id: number; company_name: string; root_domain: string; city: string; category: string; contact_email: string; exported_count: number }>
> {
  const { results } = await db
    .prepare(
      `SELECT id, company_name, root_domain, city, category, contact_email, COALESCE(exported_count, 0) AS exported_count
       FROM leads
       WHERE pool_status = 'partner_pool'
         AND email_kind = 'role_desk'
         AND COALESCE(mx_valid, 0) = 1
         AND COALESCE(TRIM(contact_email), '') != ''
         AND unsubscribed_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM lead_do_not_contact d
           WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
              OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
         )
       ORDER BY COALESCE(exported_count, 0) ASC, revenue_score DESC, RANDOM()
       LIMIT 5`
    )
    .all<{ id: number; company_name: string; root_domain: string; city: string; category: string; contact_email: string; exported_count: number }>();

  const rows = results || [];
  if (rows.length > 0) {
    const ids = rows.map((r) => r.id);
    await db
      .prepare(`UPDATE leads SET exported_count = COALESCE(exported_count, 0) + 1 WHERE id IN (${ids.map(() => '?').join(',')})`)
      .bind(...ids)
      .run();
  }
  return rows;
}

async function sendBuyerReplyAlertEmail(
  env: AppEnv,
  reqUrl: string,
  info: {
    buyerId: number;
    companyName: string;
    senderEmail: string;
    pitchCategory: string;
    subject: string;
    replyText: string;
    receivedAt: string;
  }
): Promise<void> {
  if (env.STAGING_MODE === 'true') return;
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return;
  const cs = await getCompanySettings(env.DB, env);
  const senderEmail = env.OUTREACH_SENDER_EMAIL || env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const senderName = env.SENDER_NAME || cs.company_name || 'Bootstrap Digital Group';
  const notifyTo = 'christhompson0531@gmail.com';
  const baseUrl = getAppBaseUrl(env, reqUrl);
  const monetizeUrl = `${baseUrl}/monetize`;

  const wantsSample =
    /^\s*(?:yes[,.!\s]+)?(?:please\s+)?send\s+(?:the\s+|a\s+)?(?:sample|5[\s-]*pack)\b/im.test(`${info.subject}\n${info.replyText}`) ||
    /\b(?:send|share|email|shoot\s+over|forward|request(?:ing)?|want|love\s+(?:to\s+see|a)|like\s+(?:to\s+see|a)|interested\s+in)\b.{0,30}\b(?:sample(?:\s+pack)?|5[\s-]*pack|test\s*(?:pack|list|leads))\b/i.test(
      `${info.subject}\n${info.replyText}`
    );
  const sampleRows = wantsSample ? await pullRotatingSample5Pack(env.DB) : [];
  const sampleLines = sampleRows.length
    ? sampleRows
        .map(
          (r, idx) =>
            `${idx + 1}. ${r.company_name || r.root_domain} (${r.city || 'Bay Area'}) — ${r.category || 'Local SMB'} — ${r.contact_email}`
        )
        .join('\n')
    : '';

  const draftText = wantsSample && sampleRows.length
    ? `Hi there,\n\nGlad to connect! Here's a fresh rotated 5-lead sample pack from our pre-audited US/California SMB pool (verified website issues + MX-checked emails, never recycled from our last sample):\n\n${sampleLines}\n\nPricing:\n• Intro Special — 50 pre-audited SMBs (verified website bugs + MX-checked emails): $50 one-time (normally $125)\n• Ongoing fresh monthly feed: $149/mo\n\nWant me to send over an invoice for your $50 intro 50-pack?\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA`
    : `Hi there,\n\nThanks for getting back to me! Happy to share a fresh 5-lead sample pack from our pre-audited US/California SMB pool (verified website issues + MX-checked emails) so you can verify quality first.\n\nPricing:\n• Intro Special — 50 pre-audited SMBs (verified website bugs + MX-checked emails): $50 one-time (normally $125)\n• Ongoing fresh monthly feed: $149/mo\n\nJust reply "send sample" and I'll shoot over 5 fresh leads right away.\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA`;

  const cleanText = (info.replyText || '(empty body)').slice(0, 4000);
  const badge = wantsSample ? 'Sample 5-Pack Requested' : 'Buyer Reply';
  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;color:#0f172a;line-height:1.5;">
      <div style="background:#0f172a;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;">
        <strong style="font-size:15px;">Spam-Agency Buyer Reply — ${escapeHtml(info.companyName)}</strong>
      </div>
      <div style="border:1px solid #cbd5e1;border-top:none;border-radius:0 0 10px 10px;padding:18px;background:#fff;">
        <p style="margin:0 0 8px;font-size:13px;color:#475569;">
          <strong>Tag:</strong> <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:600;font-size:12px;">${escapeHtml(badge)}</span><br/>
          <strong>From:</strong> ${escapeHtml(info.senderEmail)} (Buyer #${info.buyerId} · ${escapeHtml(info.pitchCategory)})<br/>
          <strong>Subject:</strong> ${escapeHtml(info.subject || '(no subject)')}<br/>
          <strong>Received:</strong> ${escapeHtml(info.receivedAt)} UTC
        </p>
        <div style="margin:12px 0 16px;padding:12px 14px;background:#f8fafc;border-left:3px solid #f59e0b;border-radius:6px;white-space:pre-wrap;font-size:14px;">${escapeHtml(cleanText)}</div>
        <div style="margin:16px 0;padding:14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">
          <div style="font-size:12px;font-weight:700;color:#166534;text-transform:uppercase;margin-bottom:8px;">Suggested Reply Draft${wantsSample && sampleRows.length ? ' (Includes Fresh Rotated 5-Pack)' : ''}</div>
          <div style="white-space:pre-wrap;font-size:13.5px;">${escapeHtml(draftText)}</div>
        </div>
        <p style="margin:14px 0 0;font-size:13px;color:#475569;">
          Hit <strong>Reply</strong> in Gmail to respond directly to <strong>${escapeHtml(info.senderEmail)}</strong>, or open <a href="${escapeHtml(monetizeUrl)}" style="color:#2563eb;">Lead Monetization</a> (includes 1-click <strong>Send 5-Pack</strong> button).
        </p>
      </div>
    </div>`;

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: senderEmail, name: senderName },
      replyTo: { email: info.senderEmail },
      to: [{ email: notifyTo }],
      subject: `Lead Buyer [${badge}]: ${info.companyName}${info.subject ? ` — ${info.subject}` : ''}`,
      htmlContent,
      textContent: `Buyer Reply [${badge}] — ${info.companyName}\nFrom: ${info.senderEmail}\n\n${cleanText}\n\n--- SUGGESTED REPLY DRAFT ---\n${draftText}\n\n${monetizeUrl}`,
      tags: ['bdg-spam-buyer-reply-alert'],
    }),
  });
  if (!resp.ok) {
    console.error(JSON.stringify({ event: 'buyer_reply_alert_failed', status: resp.status, buyerId: info.buyerId }));
  }
}

async function sendLeadReplyAlertEmail(
  env: AppEnv,
  reqUrl: string,
  info: {
    leadId: number;
    companyName: string;
    rootDomain: string;
    issuesJson: string;
    fromEmail: string;
    subject: string;
    replyText: string;
    receivedAt: string;
  }
): Promise<void> {
  if (env.STAGING_MODE === 'true') return;
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return;
  const cs = await getCompanySettings(env.DB, env);
  const senderEmail = env.OUTREACH_SENDER_EMAIL || env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const senderName = env.SENDER_NAME || cs.company_name || 'Bootstrap Digital Group';
  const notifyTo = 'christhompson0531@gmail.com';
  const baseUrl = getAppBaseUrl(env, reqUrl);
  const leadsUrl = `${baseUrl}/leads`;

  const draft = buildLeadReplyDraft({
    companyName: info.companyName,
    rootDomain: info.rootDomain,
    issuesJson: info.issuesJson,
    replyText: info.replyText,
  });

  const cleanText = (info.replyText || '(empty body)').slice(0, 4000);
  const emailSubject = `Lead Reply [${draft.intentLabel}]: ${info.rootDomain}${info.subject ? ` — ${info.subject}` : ''}`;
  const slackAlertWh = env.SLACK_FINANCE_WEBHOOK_URL?.trim() || env.SLACK_WEBHOOK_URL?.trim();
  if (slackAlertWh) {
    const snippet = (info.replyText || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    await fetch(slackAlertWh, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text:
          `<!channel> :rotating_light: *PROSPECT REPLIED (${draft.intentLabel})*\n` +
          `• *Prospect:* *${info.companyName || info.rootDomain}* (\`${info.rootDomain}\`) <${info.fromEmail}>\n` +
          `• *Snippet:* "${snippet}"\n` +
          `• *Review:* https://cakeboot.bootstrapdigitalgroup.com/leads`,
      }),
    }).catch(() => {});
  }
  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;color:#0f172a;line-height:1.5;">
      <div style="background:#0f172a;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:15px;">New Prospect Reply — ${escapeHtml(info.rootDomain)}</strong>
      </div>
      <div style="border:1px solid #cbd5e1;border-top:none;border-radius:0 0 10px 10px;padding:18px;background:#ffffff;">
        <p style="margin:0 0 8px;font-size:13px;color:#475569;">
          <strong>Intent:</strong> <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-weight:600;font-size:12px;">${escapeHtml(draft.intentLabel)}</span><br/>
          <strong>From:</strong> ${escapeHtml(info.fromEmail)}<br/>
          <strong>Domain:</strong> ${escapeHtml(info.rootDomain)} (Lead #${info.leadId})<br/>
          <strong>Subject:</strong> ${escapeHtml(info.subject || '(no subject)')}<br/>
          <strong>Received:</strong> ${escapeHtml(info.receivedAt)} UTC
        </p>
        <div style="margin:12px 0 16px;padding:12px 14px;background:#f8fafc;border-left:3px solid #2563eb;border-radius:6px;white-space:pre-wrap;font-size:14px;color:#0f172a;">${escapeHtml(cleanText)}</div>
        <div style="margin:16px 0;padding:14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">
          <div style="font-size:12px;font-weight:700;color:#166534;text-transform:uppercase;letter-spacing:.03em;margin-bottom:8px;">Suggested Reply Draft (Review, Edit &amp; Copy-Paste)</div>
          <div style="white-space:pre-wrap;font-size:13.5px;color:#0f172a;">${escapeHtml(draft.draftText)}</div>
        </div>
        <p style="margin:16px 0 0;font-size:13px;color:#475569;">
          Hit <strong>Reply</strong> in Gmail to respond directly to <strong>${escapeHtml(info.fromEmail)}</strong>, or open <a href="${escapeHtml(leadsUrl)}" style="color:#2563eb;">Cakeboot Leads &amp; Outreach</a>.
        </p>
      </div>
    </div>`;
  const textContent = [
    `New Prospect Reply [${draft.intentLabel}] — ${info.rootDomain} (Lead #${info.leadId})`,
    `From: ${info.fromEmail}`,
    `Subject: ${info.subject || '(no subject)'}`,
    `Received: ${info.receivedAt} UTC`,
    '',
    '--- PROSPECT MESSAGE ---',
    cleanText,
    '',
    '--- SUGGESTED REPLY DRAFT (REVIEW, EDIT & PASTE) ---',
    draft.draftText,
    '',
    `Hit Reply to respond directly to ${info.fromEmail}, or open: ${leadsUrl}`,
  ].join('\n');

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: senderEmail, name: senderName },
      replyTo: { email: info.fromEmail },
      to: [{ email: notifyTo }],
      subject: emailSubject,
      htmlContent,
      textContent,
      tags: ['bdg-lead-reply-alert'],
    }),
  });
  if (!resp.ok) {
    console.error(JSON.stringify({ event: 'lead_reply_alert_failed', status: resp.status, leadId: info.leadId }));
  }
}

function detectNonBuyerPitch(subject: string, text: string): { isJunk: boolean; reason: string } {
  const combined = `${String(subject || '')}\n${String(text || '').slice(0, 4000)}`;
  // Explicit buyer intent always wins so we never drop a real customer
  if (/\b(buy|purchase|order\s+(?:a|the|50)|5[\s-]*pack|send\s+(?:a\s+|the\s+|me\s+)?sample|test\s+(?:pack|list|leads)|\$50|\$125|\$149|how\s+much|pricing|overflow\s+(?:smb\s+)?leads|interested\s+in\s+(?:your\s+)?leads|invoice)\b/i.test(combined)) {
    return { isJunk: false, reason: '' };
  }
  if (/\b(collaborate\s+with\s+you|available\s+for\s+new\s+work|currently\s+looking\s+for\s+work|looking\s+for\s+work|view\s+my\s+portfolio|my\s+rates\s+are\s+flexible|here['’]?s\s+my\s+work.{0,20}portfolio|hire\s+me|ai-assisted\s+workflows|long-term\s+design\s+partner|guest\s+post|link\s+exchange|backlink\s+package|white[\s-]*label\s+rates|send\s+you\s+my\s+portfolio)\b/i.test(combined)) {
    return { isJunk: true, reason: 'vendor_self_pitch' };
  }
  // Long unsolicited SEO/marketing essay with zero buyer intent
  if (String(text || '').trim().length > 1200) {
    return { isJunk: true, reason: 'unsolicited_long_pitch' };
  }
  return { isJunk: false, reason: '' };
}

type AiReplyTriage = {
  is_real: boolean;
  sentiment: 'positive' | 'neutral' | 'negative' | 'opt_out' | 'spam_pitch' | 'auto_reply';
  confidence: number;
  summary: string;
  reply_draft: string;
  used_ai: boolean;
};

async function triageInboundReplyWithAI(
  env: AppEnv,
  opts: { kind: 'lead' | 'buyer'; from: string; subject: string; text: string; companyName?: string; rootDomain?: string; issuesJson?: string }
): Promise<AiReplyTriage> {
  const cleanBody = String(opts.text || '').trim().slice(0, 1400);
  const cleanSubj = String(opts.subject || '').trim().slice(0, 200);
  const auto = detectAutoReply(cleanSubj, cleanBody);
  if (auto.isAuto) {
    return { is_real: false, sentiment: 'auto_reply', confidence: 95, summary: `Auto-reply (${auto.reason})`, reply_draft: '', used_ai: false };
  }
  if (opts.kind === 'buyer') {
    const junk = detectNonBuyerPitch(cleanSubj, cleanBody);
    if (junk.isJunk) {
      return { is_real: false, sentiment: 'spam_pitch', confidence: 92, summary: `Filtered vendor self-pitch (${junk.reason})`, reply_draft: '', used_ai: false };
    }
  }
  let issuesSummary = '';
  if (opts.issuesJson) {
    try {
      const arr = JSON.parse(opts.issuesJson) as Array<{ detail?: string; code?: string } | string>;
      issuesSummary = (Array.isArray(arr) ? arr : [])
        .map((x) => (typeof x === 'string' ? x : x.detail || x.code || ''))
        .filter(Boolean)
        .slice(0, 5)
        .join('; ');
    } catch {
      issuesSummary = '';
    }
  }
  const fallbackDraft =
    opts.kind === 'lead'
      ? `Hi ${opts.companyName || 'there'},\n\nThanks for getting back to me! Here's a quick recap of what we spotted on ${opts.rootDomain || 'your site'}${issuesSummary ? `: ${issuesSummary}` : ''}.\n\nFor our End-of-Year Special (available through midnight 1/1/2027), we're taking $100 off our normal $195 quick-fix rate — so it's $95 flat total (usually done within 24–48 hours, no redesign or lock-in required). We're also completely open to whatever you prefer if you'd like to share feedback or tackle other priorities beyond the flaws we spotted.\n\nNo pressure at all and I won't nag you — just reply if you'd like to kick off or chat through what makes the most sense for your business.\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`
      : '';
  if (!env.AI || (!cleanBody && !cleanSubj)) {
    return { is_real: true, sentiment: 'neutral', confidence: 65, summary: cleanBody.slice(0, 160) || cleanSubj, reply_draft: fallbackDraft, used_ai: false };
  }
  try {
    const contextDesc =
      opts.kind === 'lead'
        ? `We sent cold outreach to ${opts.companyName || opts.rootDomain || 'a small business'} (${opts.rootDomain || ''}) offering to fix verified website issues${issuesSummary ? ` (${issuesSummary})` : ''}. Our End-of-Year Special pricing: $95 flat-fee quick-fix ($100 off our normal $195 rate, available through midnight 1/1/2027, 24-48h turnaround, no redesign), plus optional $79/mo care plan. BDG service philosophy: always respectful, zero-pressure, explicitly reassure them we will not nag/pester them, and stay flexible & consultative (open to whatever the client prefers and happy to gather feedback or handle other priorities in addition to the flaws we already found).`
        : `We sent a counter-offer to an agency offering our End-of-Year Flash Special (87% off, available through midnight 1/1/2027): 30 pre-audited US/CA SMBs (verified website bugs + MX emails) for $10 flat (normally $75 at $2.50/lead). 1-Click Square checkout: ${BDG_LEAD_PACK_PAYMENT_LINKS.square}, Zelle: ${BDG_LEAD_PACK_PAYMENT_LINKS.zelleTag}, or reply "5" for a free 5-lead sample pack. BDG service philosophy: respectful, zero-pressure, never nag, open to whatever format/vertical they prefer.`;
    const prompt =
      `You are a strict B2B email triage + reply assistant for Chris Thompson at Bootstrap Digital Group (San Jose, CA). ${contextDesc}\n` +
      `Analyze this inbound reply and return ONLY valid JSON with keys:\n` +
      `- "is_real": boolean (true ONLY if a real human is responding meaningfully to our outreach/offer; false if spam, vendor/freelancer pitching us their services or portfolio, auto-reply/OOO, bounce, or nonsense)\n` +
      `- "sentiment": one of "positive", "neutral", "negative", "opt_out", "spam_pitch", "auto_reply"\n` +
      `- "confidence": integer 0-100 representing your confidence in both classification and reply_draft quality\n` +
      `- "summary": short 1-sentence summary (max 140 chars)\n` +
      `- "reply_draft": concise, natural, zero-pressure plain-text reply from Chris Thompson (if is_real is true; empty string if false). Include the specific verified issues, the End-of-Year Special ($95 flat — $100 off our usual $195 rate, good through midnight 1/1/2027) if they asked for details, reassure them we won't nag, and invite their feedback/preferences on anything else they'd like addressed. Sign as Chris Thompson, Bootstrap Digital Group | San Jose, CA.\n\n` +
      `From: ${opts.from}\nSubject: ${cleanSubj}\nBody:\n${cleanBody || '(no body)'}`;

    const raw = (await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
      messages: [
        { role: 'system', content: 'Return strictly valid JSON with keys is_real, sentiment, confidence, summary, reply_draft. No markdown fences.' },
        { role: 'user', content: prompt },
      ],
      max_tokens: 450,
      temperature: 0.2,
    })) as { response?: string };
    const respStr = String(raw?.response || '').trim();
    const jsonMatch = respStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { is_real?: unknown; sentiment?: unknown; confidence?: unknown; summary?: unknown; reply_draft?: unknown };
      const allowed = new Set(['positive', 'neutral', 'negative', 'opt_out', 'spam_pitch', 'auto_reply']);
      const sentRaw = String(parsed.sentiment || 'neutral').toLowerCase();
      const sentiment = (allowed.has(sentRaw) ? sentRaw : 'neutral') as AiReplyTriage['sentiment'];
      const isReal = Boolean(parsed.is_real) && !['spam_pitch', 'auto_reply', 'opt_out'].includes(sentiment);
      const confNum = Number(parsed.confidence);
      const confidence = Number.isFinite(confNum) ? Math.max(0, Math.min(100, Math.round(confNum))) : 75;
      const summary = String(parsed.summary || cleanBody.slice(0, 140) || cleanSubj).replace(/\s+/g, ' ').trim().slice(0, 160);
      const replyDraft = isReal ? String(parsed.reply_draft || fallbackDraft).trim().slice(0, 3000) : '';
      return { is_real: isReal, sentiment, confidence, summary, reply_draft: replyDraft, used_ai: true };
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'ai_triage_error', error: String(err) }));
  }
  return { is_real: true, sentiment: 'neutral', confidence: 65, summary: cleanBody.slice(0, 160) || cleanSubj, reply_draft: fallbackDraft, used_ai: false };
}

function detectAutoReply(subject: string, text: string): { isAuto: boolean; reason: string } {
  const s = String(subject || '').trim();
  const t = String(text || '').slice(0, 1500);
  if (/^(automatic\s+reply|auto[\s-]*reply|auto[\s-]*response|autoreply|out\s+of\s+(?:the\s+)?office|ooo\b|vacation\s+(?:reply|response|auto)|away\s+from\s+(?:the\s+)?office|delivery\s+status\s+notification|undeliverable|returned\s+mail|mail\s+delivery\s+(?:failed|subsystem)|postmaster)/i.test(s)) {
    return { isAuto: true, reason: 'auto_reply_subject' };
  }
  if (/\b(this\s+is\s+an\s+automated\s+(?:reply|response|message|email)|auto[\s-]*generated\s+(?:reply|response|message)|please\s+do\s+not\s+reply\s+to\s+this\s+(?:email|message)|out\s+of\s+(?:the\s+)?office|away\s+from\s+(?:the\s+)?office|currently\s+out\s+of\s+(?:the\s+)?office|on\s+vacation\s+until|office\s+(?:is|will\s+be)\s+closed|closed\s+for\s+(?:the\s+)?holidays?|closed\s+(?:till|until)\s+(?:the\s+)?(?:first|1st|jan|monday|tuesday|next|\d)|will\s+be\s+closed\s+(?:till|until|through|from)|will\s+return\s+(?:on\s+)?(?:jan|monday|tuesday|\d)|back\s+in\s+(?:the\s+)?office|reopen(?:s|ing)?\s+(?:on\s+)?(?:jan|monday|tuesday|\d)|limited\s+access\s+to\s+email|thank\s+you\s+for\s+(?:emailing|contacting).{0,80}(?:will\s+be\s+closed|out\s+of\s+(?:the\s+)?office|on\s+vacation)|happy\s+holidays.{0,120}(?:closed|reopen|return|office))\b/i.test(t)) {
    return { isAuto: true, reason: 'auto_reply_ooo_body' };
  }
  if (/\b(no\s+longer\s+(?:with|at|employed\s+by)|my\s+last\s+day\s+(?:with|at|was|is)|transitioning\s+into\s+a\s+new\s+journey\s+outside|please\s+update\s+your\s+contact\s+to\s+the\s+appropriate\s+person|no\s+longer\s+works?\s+(?:here|at|with)|this\s+(?:email\s+)?(?:address|box|inbox|account)\s+is\s+(?:no\s+longer\s+monitored|inactive|unmonitored))\b/i.test(t)) {
    return { isAuto: true, reason: 'former_employee_auto_reply' };
  }
  if (/\b(this\s+email\s+is\s+to\s+inform\s+you\s+that\s+we['’]?ve\s+received\s+your\s+(?:message|email|inquiry|request)|thank\s+you\s+for\s+(?:contacting|reaching\s+out\s+to).{0,120}(?:received\s+your\s+(?:message|email|inquiry|request)|will\s+(?:respond|get\s+back)|case\s*#|ticket\s*#)|(?:case|ticket|request)\s*(?:#|number|id)\s*:?\s*[a-z0-9-]{4,}|case\s+subject\s*:|please\s+make\s+a\s+note\s+of\s+(?:case|ticket|request)\s*#)\b/i.test(t)) {
    return { isAuto: true, reason: 'support_ticket_auto_ack' };
  }
  if (/\[?(?:case|ticket|request)\s*#?\s*\d{5,}\]?/i.test(s)) {
    return { isAuto: true, reason: 'support_ticket_subject' };
  }
  return { isAuto: false, reason: '' };
}

app.post('/api/webhooks/lead-reply', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const body = await c.req.json<{
    replies?: Array<{ from_email?: string; subject?: string; body_text?: string; received_at?: string; opt_out?: boolean; auto_reply?: boolean }>;
    from_email?: string;
    subject?: string;
    body_text?: string;
    received_at?: string;
    opt_out?: boolean;
    auto_reply?: boolean;
  }>();

  const items = Array.isArray(body.replies) ? body.replies : [body];
  let matched = 0;
  let unsubscribed = 0;
  let replied = 0;
  let autoRepliesIgnored = 0;

  const optOutRegex =
    /\b(unsubscribe|remove\s+me|stop\s+(emailing|contacting|sending)|take\s+me\s+off|do\s+not\s+(contact|email)|don'?t\s+(contact|email|message)|opt[\s-]*out|not\s+interested|no\s+longer\s+interested|leave\s+(me|us)\s+alone|please\s+remove)\b/i;

  for (const item of items) {
    const fromEmail = String(item.from_email || '').trim().toLowerCase();
    if (!fromEmail || !fromEmail.includes('@')) continue;
    const emailDomain = fromEmail.split('@')[1]?.replace(/^www\./, '') || '';
    const subj = String(item.subject || '').trim();
    const rawText = String(item.body_text || '').trim();
    // Strip quoted original message lines so our own quoted unsubscribe footer never false-triggers opt-out on positive replies
    const freshLines: string[] = [];
    for (const ln of rawText.split(/\r?\n/)) {
      const t = ln.trim();
      if (/^>+/.test(t)) continue;
      if (/^(on .+ wrote:|-----original message-----|from:\s+bootstrap digital group|---\s*$)/i.test(t)) break;
      if (/if you don['’]?t want to hear from us again on this/i.test(t)) continue;
      freshLines.push(ln);
    }
    const text = freshLines.join('\n').trim();
    const snippet = (text || subj).replace(/\s+/g, ' ').slice(0, 280);
    const ts = item.received_at
      ? String(item.received_at).slice(0, 19).replace('T', ' ')
      : new Date().toISOString().slice(0, 19).replace('T', ' ');

    // Skip automatic replies, OOO / holiday closures, bounce notifications, and former-employee notices
    const autoCheck = item.auto_reply
      ? { isAuto: true, reason: 'auto_reply_header' }
      : detectAutoReply(subj, text || rawText);
    if (autoCheck.isAuto && !Boolean(item.opt_out) && !optOutRegex.test(`${subj}\n${text.slice(0, 300)}`)) {
      autoRepliesIgnored++;
      console.log(JSON.stringify({ event: 'lead_reply_auto_suppressed', from: fromEmail, reason: autoCheck.reason, subject: subj.slice(0, 120) }));
      continue;
    }

    // Match by exact contact_email first, then by non-freemail root_domain on a sent lead
    const freemailDomains = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'aol.com', 'sbcglobal.net', 'comcast.net']);
    let lead = await c.env.DB.prepare(
      'SELECT id, company_name, root_domain, contact_email, status, issues_json, ai_reply_status, replied_at FROM leads WHERE LOWER(TRIM(contact_email)) = ? ORDER BY sent_at DESC, id DESC LIMIT 1'
    )
      .bind(fromEmail)
      .first<{ id: number; company_name: string; root_domain: string; contact_email: string; status: string; issues_json: string; ai_reply_status?: string; replied_at?: string | null }>();

    if (!lead && emailDomain && !freemailDomains.has(emailDomain)) {
      lead = await c.env.DB.prepare(
        'SELECT id, company_name, root_domain, contact_email, status, issues_json, ai_reply_status, replied_at FROM leads WHERE LOWER(TRIM(root_domain)) = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC, id DESC LIMIT 1'
      )
        .bind(emailDomain)
        .first<{ id: number; company_name: string; root_domain: string; contact_email: string; status: string; issues_json: string; ai_reply_status?: string; replied_at?: string | null }>();
    }

    if (!lead) {
      // Check if this reply came from a tagged Spam-Agency buyer we actually pitched
      const buyer = await c.env.DB.prepare(
        "SELECT id, sender_email, sender_domain, company_name, pitch_category, status FROM spam_prospects WHERE LOWER(TRIM(sender_email)) = ? AND (pitched_at IS NOT NULL OR status IN ('counter_offered', 'customer')) LIMIT 1"
      )
        .bind(fromEmail)
        .first<{ id: number; sender_email: string; sender_domain: string; company_name: string; pitch_category: string; status: string }>();
      if (!buyer) continue;
      matched++;

      const buyerOptOut = Boolean(item.opt_out) || optOutRegex.test(`${subj}\n${text.slice(0, 600)}`);
      if (buyerOptOut) {
        await c.env.DB.prepare(
          "UPDATE spam_prospects SET status = 'do_not_contact', unsubscribed_at = COALESCE(unsubscribed_at, ?), replied_at = COALESCE(replied_at, ?), reply_snippet = CASE WHEN ? != '' THEN ? ELSE reply_snippet END, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(ts, ts, snippet, snippet, buyer.id)
          .run();
        await recordLeadOptOut(c.env.DB, {
          email: fromEmail,
          rootDomain: buyer.sender_domain,
          source: 'reply',
          reason: snippet || 'Opt-out reply from spam buyer',
          eventAt: ts,
        });
        unsubscribed++;
      } else {
        const triage = await triageInboundReplyWithAI(c.env, { kind: 'buyer', from: fromEmail, subject: subj, text: text || rawText });
        if (triage.sentiment === 'opt_out') {
          await recordLeadOptOut(c.env.DB, {
            email: fromEmail,
            rootDomain: buyer.sender_domain,
            source: 'reply',
            reason: triage.summary || snippet || 'AI-detected opt-out reply',
            eventAt: ts,
          });
          unsubscribed++;
          continue;
        }
        if (!triage.is_real) {
          await c.env.DB.prepare(
            "UPDATE spam_prospects SET status = CASE WHEN status = 'customer' THEN status ELSE 'ignored_scam' END, reply_snippet = ?, updated_at = datetime('now') WHERE id = ?"
          )
            .bind(`[AI: ${triage.sentiment}] ${triage.summary || snippet}`.slice(0, 500), buyer.id)
            .run();
          autoRepliesIgnored++;
          continue;
        }
        const taggedBuyerSnippet = `[AI: ${triage.sentiment.charAt(0).toUpperCase() + triage.sentiment.slice(1)}] ${triage.summary || snippet}`.slice(0, 500);
        await c.env.DB.prepare(
          "UPDATE spam_prospects SET status = CASE WHEN status = 'customer' THEN status ELSE 'replied' END, replied_at = COALESCE(replied_at, ?), reply_snippet = CASE WHEN ? != '' THEN ? ELSE reply_snippet END, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(ts, taggedBuyerSnippet, taggedBuyerSnippet, buyer.id)
          .run();
        await sendBuyerReplyAlertEmail(c.env, c.req.url, {
          buyerId: buyer.id,
          companyName: buyer.company_name || buyer.sender_domain,
          senderEmail: fromEmail,
          pitchCategory: buyer.pitch_category,
          subject: subj,
          replyText: text || rawText,
          receivedAt: ts,
        }).catch((err) => {
          console.error(JSON.stringify({ event: 'buyer_reply_alert_error', error: String(err), buyerId: buyer.id }));
        });
        replied++;
      }
      continue;
    }
    matched++;

    const isOptOut = Boolean(item.opt_out) || optOutRegex.test(`${subj}\n${text.slice(0, 600)}`);
    if (isOptOut) {
      await c.env.DB.prepare(
        'UPDATE leads SET replied_at = COALESCE(replied_at, ?), reply_snippet = CASE WHEN ? != \'\' THEN ? ELSE reply_snippet END WHERE id = ?'
      )
        .bind(ts, snippet, snippet, lead.id)
        .run();
      await recordLeadOptOut(c.env.DB, {
        leadId: lead.id,
        email: fromEmail,
        rootDomain: lead.root_domain,
        source: 'reply',
        reason: snippet || 'Opt-out reply received via email',
        eventAt: ts,
      });
      unsubscribed++;
    } else {
      const triage = await triageInboundReplyWithAI(c.env, {
        kind: 'lead',
        from: fromEmail,
        subject: subj,
        text: text || rawText,
        companyName: String(lead.company_name || ''),
        rootDomain: lead.root_domain,
        issuesJson: String(lead.issues_json || '[]'),
      });
      if (triage.sentiment === 'opt_out') {
        await recordLeadOptOut(c.env.DB, {
          leadId: lead.id,
          email: fromEmail,
          rootDomain: lead.root_domain,
          source: 'reply',
          reason: triage.summary || snippet || 'AI-detected opt-out reply',
          eventAt: ts,
        });
        unsubscribed++;
        continue;
      }
      if (!triage.is_real) {
        autoRepliesIgnored++;
        continue;
      }
      const taggedLeadSnippet = `[AI: ${triage.sentiment.charAt(0).toUpperCase() + triage.sentiment.slice(1)}] ${triage.summary || snippet}`.slice(0, 500);
      const aiSubj = subj ? (subj.toLowerCase().startsWith('re:') ? subj : `Re: ${subj}`) : `Re: Quick note on ${lead.root_domain}`;
      await c.env.DB.prepare(
        `UPDATE leads SET
          status = CASE WHEN status IN ('won', 'do_not_contact') THEN status ELSE 'replied' END,
          replied_at = COALESCE(replied_at, ?),
          reply_snippet = CASE WHEN COALESCE(reply_snippet, '') = '' AND ? != '' THEN ? ELSE reply_snippet END,
          ai_reply_subject = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') AND ? != '' THEN ? ELSE ai_reply_subject END,
          ai_reply_draft = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') AND ? != '' THEN ? ELSE ai_reply_draft END,
          ai_reply_sentiment = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') THEN ? ELSE ai_reply_sentiment END,
          ai_reply_confidence = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') THEN ? ELSE ai_reply_confidence END,
          ai_reply_status = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') AND ? != '' THEN 'ready' ELSE ai_reply_status END,
          draft_subject = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') AND ? != '' THEN ? ELSE draft_subject END,
          draft_body = CASE WHEN COALESCE(ai_reply_status, '') NOT IN ('ready', 'sent') AND ? != '' THEN ? ELSE draft_body END,
          updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(
          ts,
          taggedLeadSnippet,
          taggedLeadSnippet,
          triage.reply_draft,
          aiSubj,
          triage.reply_draft,
          triage.reply_draft,
          triage.sentiment,
          triage.confidence,
          triage.reply_draft,
          triage.reply_draft,
          aiSubj,
          triage.reply_draft,
          triage.reply_draft,
          lead.id
        )
        .run();
      await c.env.DB.prepare(
        `UPDATE lead_outreach_attempts
         SET delivery_status = 'replied', status_detail = ?, status_updated_at = datetime('now')
         WHERE id = (
           SELECT id FROM lead_outreach_attempts WHERE lead_id = ? AND is_test_mode = 0 ORDER BY sent_at DESC, id DESC LIMIT 1
         )`
      )
        .bind(taggedLeadSnippet.slice(0, 180), lead.id)
        .run();
      // Skip forwarding duplicate or already-settled replies (e.g. same reply mirrored across sales@ and info@,
      // or a reply already triaged/responded to earlier in the day).
      const priorAiStatus = String(lead.ai_reply_status || '').toLowerCase();
      const priorRepliedAt = String(lead.replied_at || '');
      const alreadyTriagedOrSettled = priorAiStatus === 'ready' || priorAiStatus === 'sent' || (Boolean(priorRepliedAt) && priorRepliedAt >= ts);
      const laterOutboundRow = await c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM lead_outreach_attempts WHERE lead_id = ? AND direction = 'outbound' AND is_test_mode = 0 AND sent_at >= ?`
      ).bind(lead.id, ts).first<{ cnt: number }>();
      const alreadyAnswered = Number(laterOutboundRow?.cnt || 0) > 0;

      if (alreadyTriagedOrSettled || alreadyAnswered) {
        console.log(JSON.stringify({
          event: 'lead_reply_alert_suppressed_duplicate_or_settled',
          leadId: lead.id,
          rootDomain: lead.root_domain,
          priorAiStatus,
          alreadyAnswered,
        }));
      } else {
        await sendLeadReplyAlertEmail(c.env, c.req.url, {
          leadId: lead.id,
          companyName: String(lead.company_name || ''),
          rootDomain: lead.root_domain,
          issuesJson: String(lead.issues_json || '[]'),
          fromEmail,
          subject: subj,
          replyText: text || rawText,
          receivedAt: ts,
        }).catch((err) => {
          console.error(JSON.stringify({ event: 'lead_reply_alert_error', error: String(err), leadId: lead.id }));
        });
      }
      replied++;
    }
  }

  return c.json({ ok: true, matched, replied, unsubscribed, auto_replies_ignored: autoRepliesIgnored });
});

// === Lead & Monetization Campaigns (Create, View, Stats) ===
// === Campaign Conversion Funnel & Auto-Rebalance API (BDG Growth Optimizer) ===
app.get('/api/campaigns/performance', async (c) => {
  const [campRes, perfRes, monRow, cs] = await Promise.all([
    c.env.DB.prepare('SELECT slug, name, status, daily_cap FROM lead_campaigns ORDER BY daily_cap DESC, slug ASC').all<{
      slug: string;
      name: string;
      status: string;
      daily_cap: number;
    }>(),
    c.env.DB.prepare(`
      SELECT
        campaign,
        COUNT(*) AS total_leads,
        SUM(CASE WHEN status IN ('qualified', 'approved') AND contact_email != '' AND mx_valid = 1 AND unsubscribed_at IS NULL THEN 1 ELSE 0 END) AS queue_ready,
        SUM(CASE WHEN sent_at IS NOT NULL OR status IN ('sent', 'replied', 'won') THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN delivered_at IS NOT NULL AND delivered_at != '' THEN 1 ELSE 0 END) AS delivered,
        SUM(CASE WHEN opened_at IS NOT NULL AND opened_at != '' THEN 1 ELSE 0 END) AS opened,
        SUM(CASE WHEN clicked_at IS NOT NULL AND clicked_at != '' THEN 1 ELSE 0 END) AS clicked,
        SUM(CASE WHEN replied_at IS NOT NULL AND replied_at != '' AND status NOT IN ('do_not_contact') THEN 1 ELSE 0 END) AS replied,
        SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS won,
        SUM(CASE WHEN brevo_status IN ('hard_bounce', 'invalid') OR bounce_type = 'hard' THEN 1 ELSE 0 END) AS hard_bounces
      FROM leads
      GROUP BY campaign
    `).all<Record<string, unknown>>(),
    c.env.DB.prepare(`
      SELECT
        SUM(CASE WHEN status IN ('counter_offered', 'replied', 'customer') THEN 1 ELSE 0 END) AS counter_offered,
        SUM(CASE WHEN notes LIKE '%[SAMPLE_SENT%' THEN 1 ELSE 0 END) AS samples_sent,
        SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS replied,
        SUM(CASE WHEN status = 'customer' THEN 1 ELSE 0 END) AS customers,
        COALESCE(SUM(revenue_earned), 0) AS revenue_earned
      FROM spam_prospects
    `).first<Record<string, number>>().catch(() => ({} as Record<string, number>)),
    getCompanySettings(c.env.DB, c.env),
  ]);

  const perfBySlug = new Map<string, Record<string, unknown>>();
  for (const r of perfRes.results || []) {
    perfBySlug.set(String(r.campaign || ''), r);
  }

  const campaigns = (campRes.results || []).map((camp) => {
    const p = perfBySlug.get(camp.slug) || {};
    const sent = Number(p.sent || 0);
    const opened = Number(p.opened || 0);
    const clicked = Number(p.clicked || 0);
    const replied = Number(p.replied || 0);
    const won = Number(p.won || 0);
    const hardBounces = Number(p.hard_bounces || 0);
    const openRate = sent > 0 ? Number(((opened / sent) * 100).toFixed(1)) : 0;
    const clickRate = sent > 0 ? Number(((clicked / sent) * 100).toFixed(1)) : 0;
    const replyRate = sent > 0 ? Number(((replied / sent) * 100).toFixed(2)) : 0;
    const bounceRate = sent > 0 ? Number(((hardBounces / sent) * 100).toFixed(1)) : 0;
    const conversionScore = Number((won * 100 + replyRate * 50 + clickRate * 20 + openRate * 2 - bounceRate * 5).toFixed(2));
    return {
      slug: camp.slug,
      name: camp.name,
      status: camp.status,
      daily_cap: Number(camp.daily_cap || 0),
      total_leads: Number(p.total_leads || 0),
      queue_ready: Number(p.queue_ready || 0),
      sent,
      opened,
      clicked,
      replied,
      won,
      hard_bounces: hardBounces,
      open_rate: openRate,
      click_rate: clickRate,
      reply_rate: replyRate,
      bounce_rate: bounceRate,
      conversion_score: conversionScore,
    };
  });

  return c.json({
    ok: true,
    outreach_daily_budget: Number(cs.outreach_auto_send_daily_cap || 235),
    spam_daily_budget: Number(cs.spam_auto_send_daily_cap || 45),
    campaigns,
    monetization: monRow || {},
  });
});

app.post('/api/campaigns/rebalance', async (c) => {
  const b = await c.req.json<{ allocations?: Record<string, number>; reason?: string }>().catch(() => ({} as { allocations?: Record<string, number>; reason?: string }));
  const alloc = b.allocations || {};
  const cs = await getCompanySettings(c.env.DB, c.env);
  const maxBudget = Number(cs.outreach_auto_send_daily_cap || 235);
  const entries = Object.entries(alloc).filter(([slug, cap]) => slug && slug !== 'bdg-spam-buyers' && Number.isFinite(Number(cap)) && Number(cap) >= 0);
  if (entries.length === 0) return c.json({ error: 'allocations map is required' }, 400);

  const totalRequested = entries.reduce((sum, [, cap]) => sum + Math.round(Number(cap)), 0);
  if (totalRequested > maxBudget) {
    return c.json({ error: `Total allocated (${totalRequested}) exceeds daily outreach budget (${maxBudget})` }, 400);
  }

  for (const [slug, cap] of entries) {
    await c.env.DB.prepare('UPDATE lead_campaigns SET daily_cap = ? WHERE slug = ?')
      .bind(Math.round(Number(cap)), slug)
      .run();
  }
  _campaignsCache = null;
  return c.json({ ok: true, total_allocated: totalRequested, max_budget: maxBudget, updated: entries.length, reason: String(b.reason || '') });
});

app.get('/api/campaigns', async (c) => {
  if (_campaignsCache && Date.now() - _campaignsCache.ts < 60_000) {
    return c.json(_campaignsCache.payload);
  }
  const [campsRes, leadStatsRes, spamStatsRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM lead_campaigns ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, id ASC`
    ).all<Record<string, unknown>>(),
    c.env.DB.prepare(`
      SELECT campaign,
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END) AS qualified,
        SUM(CASE WHEN sent_at IS NOT NULL THEN 1 ELSE 0 END) AS contacted,
        SUM(CASE WHEN status IN ('replied', 'won') THEN 1 ELSE 0 END) AS replied,
        SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) AS won
      FROM leads GROUP BY campaign
    `).all<Record<string, unknown>>(),
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'qualified_buyer' THEN 1 ELSE 0 END) AS qualified,
        SUM(CASE WHEN status IN ('counter_offered', 'replied', 'customer') THEN 1 ELSE 0 END) AS contacted,
        SUM(CASE WHEN status IN ('replied', 'customer') THEN 1 ELSE 0 END) AS replied,
        SUM(CASE WHEN status = 'customer' THEN 1 ELSE 0 END) AS won,
        COALESCE(SUM(revenue_earned), 0) AS revenue_earned
      FROM spam_prospects WHERE status != 'ignored_scam'
    `).first<Record<string, number>>().catch(() => ({} as Record<string, number>)),
  ]);

  const byLeadCamp = new Map<string, Record<string, unknown>>();
  for (const r of leadStatsRes.results || []) byLeadCamp.set(String(r.campaign || ''), r);

  const campaigns = (campsRes.results || []).map((camp) => {
    const slug = String(camp.slug || '');
    const isSpam = String(camp.campaign_type || '') === 'spam_to_buyer';
    const st = isSpam ? (spamStatsRow || {}) : (byLeadCamp.get(slug) || {});
    return {
      ...camp,
      stats: {
        total: Number(st.total || 0),
        qualified: Number(st.qualified || 0),
        contacted: Number(st.contacted || 0),
        replied: Number(st.replied || 0),
        won: Number(st.won || 0),
        revenue_earned: Number((st as Record<string, unknown>).revenue_earned || 0),
      },
    };
  });

  const payload = { ok: true, campaigns };
  _campaignsCache = { ts: Date.now(), payload };
  return c.json(payload);
});

app.post('/api/campaigns', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const b = await c.req.json<Record<string, unknown>>();
  const name = String(b.name || '').trim().slice(0, 120);
  if (!name) return c.json({ error: 'Campaign name is required' }, 400);
  const rawSlug = String(b.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  if (!rawSlug) return c.json({ error: 'Valid slug is required' }, 400);
  const ctype = String(b.campaign_type || 'outbound_leads') === 'spam_to_buyer' ? 'spam_to_buyer' : 'outbound_leads';
  const status = ['active', 'paused', 'archived'].includes(String(b.status || 'active')) ? String(b.status || 'active') : 'active';
  const dailyCap = Math.max(1, Math.min(200, Number(b.daily_cap || 25)));

  try {
    const ins = await c.env.DB.prepare(
      `INSERT INTO lead_campaigns (slug, name, campaign_type, target_audience, offer_summary, status, daily_cap, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      rawSlug,
      name,
      ctype,
      String(b.target_audience || '').trim().slice(0, 400),
      String(b.offer_summary || '').trim().slice(0, 400),
      status,
      dailyCap,
      String(b.notes || '').trim().slice(0, 800)
    ).run();
    _campaignsCache = null;
    return c.json({ ok: true, id: ins.meta.last_row_id, slug: rawSlug }, 201);
  } catch (err) {
    return c.json({ error: String(err).includes('UNIQUE') ? 'A campaign with that slug already exists' : String(err) }, 409);
  }
});

app.patch('/api/campaigns/:id', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) return c.json({ error: 'Director or Admin access required' }, 403);
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT * FROM lead_campaigns WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Campaign not found' }, 404);
  const b = await c.req.json<Record<string, unknown>>();
  const status = b.status && ['active', 'paused', 'archived'].includes(String(b.status)) ? String(b.status) : String(existing.status);
  const ctype = b.campaign_type && ['outbound_leads', 'spam_to_buyer'].includes(String(b.campaign_type)) ? String(b.campaign_type) : String(existing.campaign_type);
  await c.env.DB.prepare(
    `UPDATE lead_campaigns SET
      name = ?, campaign_type = ?, target_audience = ?, offer_summary = ?, status = ?, daily_cap = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).bind(
    b.name !== undefined && String(b.name).trim() ? String(b.name).trim().slice(0, 120) : String(existing.name),
    ctype,
    b.target_audience !== undefined ? String(b.target_audience).trim().slice(0, 400) : String(existing.target_audience || ''),
    b.offer_summary !== undefined ? String(b.offer_summary).trim().slice(0, 400) : String(existing.offer_summary || ''),
    status,
    b.daily_cap !== undefined ? Math.max(1, Math.min(200, Number(b.daily_cap || 25))) : Number(existing.daily_cap || 25),
    b.notes !== undefined ? String(b.notes).trim().slice(0, 800) : String(existing.notes || ''),
    id
  ).run();
  _campaignsCache = null;
  return c.json({ ok: true, id });
});

const _leadsSummaryCache = new Map<string, { ts: number; payload: Record<string, unknown> }>();
const LEADS_SUMMARY_CACHE_MS = 60_000;

app.get('/api/leads/domains', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const { results } = await c.env.DB.prepare('SELECT DISTINCT root_domain FROM leads WHERE root_domain != \'\'').all<{ root_domain: string }>();
  const domains = (results || []).map((r) => r.root_domain);
  return c.json({ ok: true, count: domains.length, domains });
});

app.get('/api/leads/summary', async (c) => {
  const campaign = c.req.query('campaign');
  const isFiltered = Boolean(campaign && campaign !== 'all');
  const cacheKey = isFiltered ? String(campaign) : 'all';
  const bypass = c.req.query('fresh') === '1';
  if (!bypass) {
    const hit = _leadsSummaryCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < LEADS_SUMMARY_CACHE_MS) {
      return c.json(hit.payload);
    }
  }
  const where = isFiltered ? 'WHERE campaign = ?' : '';
  const binds = isFiltered ? [campaign] : [];

  const [row, attemptsRow, todayRow, dncBlocksRow, byCampaignRes, recentRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END) as qualified,
        SUM(CASE WHEN status = 'qualified' AND contact_email != '' AND mx_valid = 1 THEN 1 ELSE 0 END) as ready_email,
        SUM(CASE WHEN status = 'qualified' AND contact_email = '' AND contact_form_url != '' THEN 1 ELSE 0 END) as form_only,
        SUM(CASE WHEN status = 'dismissed' THEN 1 ELSE 0 END) as dismissed,
        SUM(CASE WHEN sent_at IS NOT NULL OR status IN ('sent', 'replied', 'won') THEN 1 ELSE 0 END) as prospects_contacted,
        SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent,
        SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) as replied,
        SUM(CASE WHEN status IN ('replied', 'won') OR (replied_at IS NOT NULL AND status != 'do_not_contact') THEN 1 ELSE 0 END) as responded,
        SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) as won,
        SUM(CASE WHEN brevo_status IN ('delivered', 'proxy_opened', 'opened', 'clicked') OR delivered_at IS NOT NULL THEN 1 ELSE 0 END) as delivered,
        SUM(CASE WHEN brevo_status IN ('proxy_opened', 'opened', 'clicked') OR opened_at IS NOT NULL THEN 1 ELSE 0 END) as opened,
        SUM(CASE WHEN brevo_status IN ('opened', 'clicked') THEN 1 ELSE 0 END) as direct_opened,
        SUM(CASE WHEN brevo_status = 'proxy_opened' THEN 1 ELSE 0 END) as proxy_opened,
        SUM(COALESCE(open_count, 0)) as total_open_events,
        SUM(CASE WHEN brevo_status = 'clicked' OR clicked_at IS NOT NULL THEN 1 ELSE 0 END) as clicked,
        SUM(COALESCE(click_count, 0)) as total_click_events,
        SUM(CASE WHEN brevo_status IN ('hard_bounce', 'soft_bounce', 'invalid', 'blocked', 'error') OR bounced_at IS NOT NULL THEN 1 ELSE 0 END) as bounced_total,
        SUM(CASE WHEN brevo_status IN ('hard_bounce', 'invalid', 'blocked') OR bounce_type IN ('hard', 'invalid', 'blocked') THEN 1 ELSE 0 END) as hard_bounced,
        SUM(CASE WHEN brevo_status IN ('soft_bounce', 'deferred', 'error') OR bounce_type IN ('soft', 'deferred', 'error') THEN 1 ELSE 0 END) as soft_bounced,
        SUM(CASE WHEN status = 'do_not_contact' OR unsubscribed_at IS NOT NULL OR brevo_status IN ('unsubscribed', 'spam') OR EXISTS (SELECT 1 FROM lead_do_not_contact d WHERE (d.root_domain != '' AND LOWER(TRIM(d.root_domain)) = LOWER(TRIM(leads.root_domain))) OR (d.email != '' AND leads.contact_email != '' AND LOWER(TRIM(d.email)) = LOWER(TRIM(leads.contact_email)))) THEN 1 ELSE 0 END) as dnc_total,
        SUM(CASE WHEN unsubscribe_source = 'link' THEN 1 ELSE 0 END) as unsub_via_link,
        SUM(CASE WHEN unsubscribe_source = 'reply' THEN 1 ELSE 0 END) as unsub_via_reply,
        SUM(CASE WHEN unsubscribe_source = 'brevo' OR (unsubscribe_source = '' AND brevo_status IN ('unsubscribed', 'spam')) THEN 1 ELSE 0 END) as unsub_via_brevo,
        SUM(CASE WHEN status = 'do_not_contact' AND unsubscribe_source IN ('', 'manual') AND brevo_status NOT IN ('unsubscribed', 'spam') THEN 1 ELSE 0 END) as unsub_manual
      FROM leads ${where}
    `)
      .bind(...binds)
      .first<Record<string, number>>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as cnt, COUNT(DISTINCT LOWER(to_email)) as uniq_emails FROM lead_outreach_attempts WHERE is_test_mode = 0 ${isFiltered ? 'AND campaign = ?' : ''}`
    )
      .bind(...binds)
      .first<{ cnt: number; uniq_emails: number }>()
      .catch(() => ({ cnt: 0, uniq_emails: 0 })),
    c.env.DB.prepare("SELECT COUNT(*) as cnt FROM lead_outreach_attempts WHERE is_test_mode = 0 AND date(sent_at) = date('now')")
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 })),
    c.env.DB.prepare('SELECT COALESCE(SUM(blocked_attempts), 0) as blocked_cnt, COUNT(*) as registry_cnt FROM lead_do_not_contact')
      .first<{ blocked_cnt: number; registry_cnt: number }>()
      .catch(() => ({ blocked_cnt: 0, registry_cnt: 0 })),
    c.env.DB.prepare(`
      SELECT
        campaign,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'qualified' THEN 1 ELSE 0 END) as qualified,
        SUM(CASE WHEN sent_at IS NOT NULL OR status IN ('sent', 'replied', 'won') THEN 1 ELSE 0 END) as contacted,
        SUM(COALESCE(outreach_count, CASE WHEN sent_at IS NOT NULL THEN 1 ELSE 0 END)) as messages_sent,
        SUM(CASE WHEN brevo_status IN ('delivered', 'proxy_opened', 'opened', 'clicked') OR delivered_at IS NOT NULL THEN 1 ELSE 0 END) as delivered,
        SUM(CASE WHEN brevo_status IN ('proxy_opened', 'opened', 'clicked') OR opened_at IS NOT NULL THEN 1 ELSE 0 END) as opened,
        SUM(CASE WHEN brevo_status = 'clicked' OR clicked_at IS NOT NULL THEN 1 ELSE 0 END) as clicked,
        SUM(CASE WHEN status IN ('replied', 'won') OR (replied_at IS NOT NULL AND status != 'do_not_contact') THEN 1 ELSE 0 END) as responded,
        SUM(CASE WHEN brevo_status IN ('hard_bounce', 'soft_bounce', 'invalid', 'blocked', 'error') OR bounced_at IS NOT NULL THEN 1 ELSE 0 END) as bounced,
        SUM(CASE WHEN status = 'do_not_contact' OR unsubscribed_at IS NOT NULL OR brevo_status IN ('unsubscribed', 'spam') THEN 1 ELSE 0 END) as dnc,
        SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END) as won
      FROM leads
      GROUP BY campaign
      ORDER BY contacted DESC, total DESC
    `).all(),
    c.env.DB.prepare(`
      SELECT id, campaign, company_name, root_domain, contact_email, status, brevo_status, outreach_count,
             sent_at, delivered_at, opened_at, clicked_at, bounced_at, bounce_type, bounce_reason,
             replied_at, reply_snippet, unsubscribed_at, unsubscribe_source, unsubscribe_reason, updated_at
      FROM leads
      ${isFiltered ? 'WHERE campaign = ? AND' : 'WHERE'} (sent_at IS NOT NULL OR status IN ('replied', 'won', 'do_not_contact') OR unsubscribed_at IS NOT NULL OR bounced_at IS NOT NULL)
      ORDER BY COALESCE(replied_at, unsubscribed_at, bounced_at, clicked_at, opened_at, delivered_at, sent_at, updated_at) DESC
      LIMIT 15
    `)
      .bind(...binds)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const base = row || {};
  const contacted = Number(base.prospects_contacted || base.sent || 0);
  const totalMessages = Math.max(Number(attemptsRow?.cnt || 0), contacted);
  const payload = {
    summary: {
      ...base,
      prospects_contacted: contacted,
      total_messages_sent: totalMessages,
      followups_sent: Math.max(0, totalMessages - contacted),
      unique_emails_contacted: Number(attemptsRow?.uniq_emails || contacted),
      sent_today: Number(todayRow?.cnt || 0),
      daily_cap: 25,
      guardrail_blocks: Number(dncBlocksRow?.blocked_cnt || 0),
      dnc_registry_count: Number(dncBlocksRow?.registry_cnt || 0),
    },
    byCampaign: byCampaignRes?.results || [],
    recentActivity: recentRes?.results || [],
  };
  _leadsSummaryCache.set(cacheKey, { ts: Date.now(), payload });
  return c.json(payload);
});

app.get('/api/leads', async (c) => {
  const campaign = c.req.query('campaign');
  const status = c.req.query('status');
  const contact = c.req.query('contact');
  const brevo = c.req.query('brevo');
  const minIssues = Number(c.req.query('min_issues') || 0);
  const clauses: string[] = ['1=1'];
  const binds: unknown[] = [];

  if (campaign && campaign !== 'all') {
    clauses.push('campaign = ?');
    binds.push(campaign);
  }
  if (status && status !== 'all') {
    if (status === 'contacted') {
      clauses.push("(sent_at IS NOT NULL OR COALESCE(outreach_count, 0) > 0 OR status IN ('sent', 'replied', 'won'))");
    } else if (status === 'followups') {
      clauses.push("COALESCE(outreach_count, 0) >= 2");
    } else if (status === 'dnc_won') {
      clauses.push("status IN ('won', 'do_not_contact')");
    } else {
      clauses.push('status = ?');
      binds.push(status);
    }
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
  if (brevo === 'hot_opens') {
    clauses.push(
      "(status NOT IN ('replied', 'won', 'do_not_contact', 'archived', 'dismissed') AND sent_at IS NOT NULL AND (" +
        "(clicked_at IS NOT NULL AND (julianday(clicked_at) - julianday(sent_at)) * 86400 >= 120) OR " +
        "(SELECT COUNT(*) FROM brevo_events be WHERE be.lead_id = leads.id AND be.event_type IN ('opened','proxy_opened','clicked') AND (julianday(be.event_at) - julianday(leads.sent_at)) * 86400 >= 120) >= 2" +
      "))"
    );
  } else if (brevo === 'opened') {
    clauses.push("(brevo_status IN ('opened', 'proxy_opened', 'clicked') OR opened_at IS NOT NULL)");
  } else if (brevo === 'clicked') {
    clauses.push("(brevo_status = 'clicked' OR clicked_at IS NOT NULL)");
  } else if (brevo === 'delivered_unopened') {
    clauses.push("(brevo_status = 'delivered' AND opened_at IS NULL)");
  } else if (brevo === 'bounced') {
    clauses.push("(brevo_status IN ('hard_bounce', 'soft_bounce', 'blocked', 'invalid', 'error') OR bounced_at IS NOT NULL)");
  } else if (brevo === 'hard_bounce') {
    clauses.push("(brevo_status IN ('hard_bounce', 'invalid') OR bounce_type = 'hard')");
  } else if (brevo === 'unsubscribed') {
    clauses.push("(status = 'do_not_contact' OR brevo_status IN ('spam', 'unsubscribed') OR unsubscribed_at IS NOT NULL)");
  } else if (brevo === 'responded') {
    clauses.push("(status IN ('replied', 'won') OR (replied_at IS NOT NULL AND status != 'do_not_contact'))");
  } else if (brevo === 'followups') {
    clauses.push("COALESCE(outreach_count, 0) >= 2");
  }

  const rawLimit = Number(c.req.query('limit') || 250);
  const safeLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(5000, Math.round(rawLimit))) : 250;

  const orderClause =
    brevo === 'hot_opens'
      ? 'open_count DESC, revenue_score DESC, issue_count DESC'
      : 'revenue_score DESC, issue_count DESC';

  const { results } = await c.env.DB.prepare(`
    SELECT leads.*,
      CASE WHEN leads.sent_at IS NOT NULL OR COALESCE(leads.brevo_status, '') != ''
        THEN (SELECT COUNT(*) FROM brevo_events be WHERE be.lead_id = leads.id AND be.event_type IN ('opened','proxy_opened','clicked'))
        ELSE 0
      END AS open_count
    FROM leads
    WHERE ${clauses.join(' AND ')}
    ORDER BY ${orderClause},
      CASE status WHEN 'qualified' THEN 0 WHEN 'replied' THEN 1 WHEN 'new' THEN 2 WHEN 'sent' THEN 3 WHEN 'won' THEN 4 ELSE 5 END,
      id DESC
    LIMIT ?
  `)
    .bind(...binds, safeLimit)
    .all();
  return c.json({ leads: results });
});

app.get('/api/leads/scout-state', async (c) => {
  if (c.req.query('nocache') !== '1' && _scoutStateCache && Date.now() - _scoutStateCache.ts < 300_000) {
    return c.json(_scoutStateCache.payload);
  }
  const [domRes, blkRes, dncRes, formOnlyRes, bounceRetryRes] = await Promise.all([
    c.env.DB.prepare('SELECT DISTINCT LOWER(TRIM(root_domain)) AS d FROM leads WHERE TRIM(root_domain) != \'\'').all<{ d: string }>(),
    c.env.DB.prepare('SELECT DISTINCT LOWER(TRIM(root_domain)) AS d FROM lead_blocklist WHERE TRIM(root_domain) != \'\'').all<{ d: string }>(),
    c.env.DB.prepare('SELECT LOWER(TRIM(email)) AS e, LOWER(TRIM(root_domain)) AS d FROM lead_do_not_contact').all<{ e: string; d: string }>().catch(() => ({ results: [] as Array<{ e: string; d: string }> })),
    c.env.DB.prepare(
      `SELECT id, campaign, root_domain, company_name, website_url, city, state, draft_subject, draft_body
       FROM leads
       WHERE status = 'qualified' AND TRIM(COALESCE(contact_email, '')) = '' AND TRIM(COALESCE(contact_form_url, '')) != ''
       ORDER BY revenue_score DESC, issue_count DESC, id ASC
       LIMIT 25`
    ).all(),
    c.env.DB.prepare(
      `SELECT id, campaign, root_domain, company_name, website_url, contact_email AS bounced_email, revenue_score
       FROM leads
       WHERE brevo_status IN ('hard_bounce', 'invalid')
         AND revenue_score >= 60
         AND TRIM(COALESCE(root_domain, '')) != ''
         AND status != 'won'
       ORDER BY revenue_score DESC, id DESC
       LIMIT 15`
    ).all(),
  ]);

  const blockDomains = new Set<string>();
  for (const r of blkRes.results || []) if (r.d) blockDomains.add(r.d);
  const dncEmails = new Set<string>();
  for (const r of dncRes.results || []) {
    if (r.d) blockDomains.add(r.d);
    if (r.e) dncEmails.add(r.e);
  }

  const payload = {
    existingDomains: (domRes.results || []).map((r) => r.d).filter(Boolean),
    blocklistDomains: Array.from(blockDomains),
    dncEmails: Array.from(dncEmails),
    formOnlyQualified: formOnlyRes.results || [],
    hardBouncedHighScore: bounceRetryRes.results || [],
  };
  _scoutStateCache = { ts: Date.now(), payload };
  return c.json(payload);
});

app.get('/api/leads/blocklist', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT root_domain, reason FROM lead_blocklist ORDER BY root_domain ASC').all();
  return c.json({ blocklist: results });
});

app.post('/api/leads', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  const company = String(b.company_name || '').trim();
  const rawDomain = String(b.root_domain || b.website_url || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const email = String(b.contact_email || '').trim().toLowerCase();
  const campaign = String(b.campaign || 'bdg-local').trim() || 'bdg-local';
  if (!company && !rawDomain && !email) {
    return c.json({ error: 'Company name, domain, or email is required' }, 400);
  }
  const rootDomain = rawDomain || (email.includes('@') ? email.split('@')[1] : company.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.local');
  const websiteUrl = b.website_url ? sanitizeHttpUrl(b.website_url) : (rawDomain ? `https://${rawDomain}` : '');
  const status = String(b.status || (email ? 'qualified' : 'new'));
  const notes = String(b.notes || '').trim();
  const res = await c.env.DB.prepare(
    `INSERT INTO leads (
       campaign, root_domain, company_name, website_url, city, state, country, geo_ring, category, source,
       issues_json, issue_count, revenue_score, contact_email, contact_form_url, mx_valid, draft_subject, draft_body, status,
       pool_status, email_kind, audited_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'US', 'local', ?, 'manual', '[]', 0, 50, ?, ?, ?, ?, ?, ?, 'bdg_first_look', ?, datetime('now'))`
  )
    .bind(
      campaign,
      rootDomain,
      company || rootDomain,
      websiteUrl,
      String(b.city || '').trim(),
      String(b.state || '').trim(),
      String(b.category || 'manual').trim(),
      email,
      String(b.contact_form_url || '').trim(),
      email ? 1 : 0,
      String(b.draft_subject || `Quick note for ${company || rootDomain}`).trim(),
      notes || String(b.draft_body || '').trim(),
      status,
      classifyLeadEmailKind(email)
    )
    .run();
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
});

app.post('/api/saas/trial-notify', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const b = await c.req.json<Record<string, unknown>>();
  const slug = String(b.slug || '').trim().toLowerCase();
  const company = String(b.company_name || slug).trim();
  const contactName = String(b.contact_name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const website = String(b.website || '').trim();
  const eventKind = String(b.event || 'provisioned').trim();
  const sandboxUrl = `https://${slug}.cakeboot.com`;

  // Ensure campaign exists
  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO lead_campaigns (slug, name, campaign_type, status, description)
     VALUES ('cakeboot-saas-trial', 'Cakeboot SaaS Trials', 'outbound_leads', 'active', 'Inbound Cakeboot v2.0 30-day sandbox evaluation signups')`
  ).run().catch(() => {});

  // Upsert lead into BDG Hub tagged cakeboot-saas-trial
  const rootDom = website
    ? website.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
    : `${slug}.cakeboot.com`;
  const existing = await c.env.DB.prepare(
    "SELECT id FROM leads WHERE campaign = 'cakeboot-saas-trial' AND (LOWER(contact_email) = ? OR LOWER(root_domain) = ?) LIMIT 1"
  )
    .bind(email, rootDom)
    .first<{ id: number }>();

  const draftSubj = `Welcome to your Cakeboot v2.0 sandbox (${company})`;
  const draftBody = `Trial Event: ${eventKind}\nSandbox: ${sandboxUrl}\nContact: ${contactName} <${email}>\nMarketing Opt-In: ${b.marketing_opt_in ? 'Yes' : 'No'}`;
  if (existing) {
    await c.env.DB.prepare(
      `UPDATE leads SET company_name = ?, website_url = ?, draft_body = ?, status = CASE WHEN status IN ('sent', 'replied', 'won', 'do_not_contact', 'dismissed') THEN status ELSE 'qualified' END, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(company, sandboxUrl, draftBody, existing.id)
      .run();
  } else {
    await c.env.DB.prepare(
      `INSERT INTO leads (
         campaign, root_domain, company_name, website_url, city, state, country, geo_ring, category, source,
         issues_json, issue_count, revenue_score, contact_email, mx_valid, draft_subject, draft_body,
         status, pool_status, email_kind, audited_at
       ) VALUES ('cakeboot-saas-trial', ?, ?, ?, '', '', 'US', 'local', 'saas_trial', 'cakeboot_trial', '[]', 0, 95, ?, 1, ?, ?, 'qualified', 'bdg_protected', ?, datetime('now'))`
    )
      .bind(rootDom, company, sandboxUrl, email, draftSubj, draftBody, classifyLeadEmailKind(email))
      .run();
  }

  let slackPosted = false;
  const wh = c.env.SLACK_FINANCE_WEBHOOK_URL?.trim() || c.env.SLACK_WEBHOOK_URL?.trim();
  if (wh) {
    const icon = eventKind === 'verified' || eventKind === 'provisioned' ? ':rocket:' : eventKind === 'capacity_warning' ? ':warning:' : ':sparkles:';
    const text =
      `${icon} *Cakeboot v2.0 SaaS Trial (${eventKind})*\n` +
      `• *Company:* ${company} (\`${slug}.cakeboot.com\`)\n` +
      `• *Contact:* ${contactName || 'Prospect'} <${email}>\n` +
      (website ? `• *Website:* ${website}\n` : '') +
      `• *Marketing Opt-In:* ${b.marketing_opt_in ? 'Yes' : 'No'}\n` +
      `• *Sandbox:* ${sandboxUrl}\n` +
      `• *BDG Lead:* Tagged \`cakeboot-saas-trial\` in Cakeboot Hub`;
    const sRes = await fetch(wh, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    slackPosted = Boolean(sRes && sRes.ok);
  }
  return c.json({ ok: true, slackPosted });
});

function computeLeadRevenueScore(opts: {
  rootDomain: string;
  contactEmail?: string;
  contactFormUrl?: string;
  mxValid?: number | boolean;
  emailKind?: string;
  category?: string;
  issuesJson?: string;
  hasSslIssue?: number | boolean;
  hasMobileIssue?: number | boolean;
  staleCopyrightYear?: number | null;
  ttfbMs?: number | null;
  brokenLinksCount?: number;
}): number {
  let score = 20;
  const email = String(opts.contactEmail || '').trim().toLowerCase();
  const root = String(opts.rootDomain || '').trim().toLowerCase();
  const mx = Boolean(opts.mxValid);
  if (email && mx) score += 10;
  else if (email) score += 5;
  else if (String(opts.contactFormUrl || '').trim()) score += 3;

  if (email && root && (email.endsWith('@' + root) || email.endsWith('.' + root))) score += 5;
  if (opts.emailKind === 'role_desk') score += 5;

  const cat = String(opts.category || '').toLowerCase();
  if (/(contractor|plumber|hvac|electrician|roofer|roofing|builder|construction|dentist|clinic|veterinary|doctor|lawyer|attorney|accountant|cpa|car_repair|auto|manufacturing|machinist|welder|landscap|solar|remodel|kitchen|flooring|glass|locksmith|chiropractor|optician|optometrist|orthodontist|architect|engineer|property_management|industrial)/.test(cat)) {
    score += 10;
  }

  const codes = new Set<string>();
  try {
    const parsed = JSON.parse(String(opts.issuesJson || '[]')) as Array<{ code?: string } | string>;
    for (const it of parsed) {
      const c = typeof it === 'string' ? it : String(it?.code || '');
      if (c) codes.add(c);
    }
  } catch {
    // ignore malformed issues_json
  }
  if (opts.hasSslIssue) codes.add('no_https');
  if (opts.hasMobileIssue) codes.add('no_mobile_viewport');
  if (opts.staleCopyrightYear && Number(opts.staleCopyrightYear) <= 2024) codes.add('stale_copyright');
  if (opts.ttfbMs && Number(opts.ttfbMs) > 2500) codes.add('slow_ttfb');
  if (opts.brokenLinksCount && Number(opts.brokenLinksCount) > 0) codes.add('broken_links');

  if (codes.has('no_https') || codes.has('ssl_error') || codes.has('ssl_expiring')) score += 18;
  if (codes.has('no_mobile_viewport')) score += 14;
  if (codes.has('slow_ttfb')) score += 12;
  if (codes.has('stale_copyright')) score += 10;
  if (codes.has('mixed_content')) score += 8;
  if (codes.has('broken_links')) score += 8;
  if (codes.has('missing_cookie_banner')) score += 5;

  return Math.min(100, Math.max(10, score));
}

app.post('/api/leads/upsert', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const body = await c.req.json<{ leads?: Array<Record<string, unknown>> } | Record<string, unknown>>();
  const items = Array.isArray((body as { leads?: unknown[] }).leads)
    ? ((body as { leads: Array<Record<string, unknown>> }).leads)
    : [body as Record<string, unknown>];

  let inserted = 0;
  let updated = 0;
  let skippedBlocked = 0;

  // Preload blocklist & DNC registry once per batch instead of 3 D1 queries per item
  const [blockRows, dncRows] = await Promise.all([
    c.env.DB.prepare('SELECT root_domain FROM lead_blocklist').all<{ root_domain: string }>(),
    c.env.DB.prepare('SELECT email, root_domain FROM lead_do_not_contact').all<{ email: string; root_domain: string }>(),
  ]);
  const blockedDomains = new Set((blockRows.results || []).map((r) => String(r.root_domain || '').toLowerCase().trim()).filter(Boolean));
  const dncEmails = new Set((dncRows.results || []).map((r) => String(r.email || '').toLowerCase().trim()).filter(Boolean));
  const dncDomains = new Set((dncRows.results || []).map((r) => String(r.root_domain || '').toLowerCase().trim()).filter(Boolean));

  for (const item of items) {
    const rootDomain = String(item.root_domain || '').toLowerCase().replace(/^www\./, '').trim();
    const emailLower = String(item.contact_email || '').toLowerCase().trim();
    const campaign = String(item.campaign || 'bdg-local').trim();
    if (!rootDomain) continue;

    if (blockedDomains.has(rootDomain) || dncDomains.has(rootDomain) || (emailLower && dncEmails.has(emailLower))) {
      skippedBlocked++;
      continue;
    }

    const existing = await c.env.DB.prepare('SELECT id, status, brevo_status, contact_email, mx_valid, category FROM leads WHERE campaign = ? AND root_domain = ?')
      .bind(campaign, rootDomain)
      .first<{ id: number; status: string; brevo_status: string; contact_email: string; mx_valid: number; category: string }>();

    const isSecondaryRetry =
      Boolean(item.retry_secondary_email) &&
      existing &&
      ['hard_bounce', 'invalid'].includes(String(existing.brevo_status || '')) &&
      String(item.contact_email || '').trim().toLowerCase() !== String(existing.contact_email || '').trim().toLowerCase() &&
      Boolean(String(item.contact_email || '').trim());

    if (isSecondaryRetry && existing) {
      const nextEmail = String(item.contact_email || '').trim();
      await c.env.DB.prepare(
        `UPDATE leads SET
          contact_email = ?,
          email_kind = ?,
          mx_valid = 1,
          status = 'qualified',
          brevo_status = '',
          bounced_at = NULL,
          bounce_type = '',
          bounce_reason = '',
          outreach_count = 0,
          unsubscribe_source = '',
          unsubscribe_reason = '',
          updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(nextEmail, classifyLeadEmailKind(nextEmail), existing.id)
        .run();
      updated++;
      continue;
    }

    if (existing && ['sent', 'replied', 'won', 'dismissed', 'archived', 'do_not_contact'].includes(existing.status)) {
      continue; // Never overwrite finalized or contacted leads
    }

    const issuesJson = typeof item.issues_json === 'string' ? item.issues_json : JSON.stringify(item.issues || []);
    const issueCount = Number(item.issue_count || 0);
    const contactEmailStr = String(item.contact_email || '').trim();
    const emailKind = classifyLeadEmailKind(contactEmailStr);
    const hasContact = Boolean(contactEmailStr || String(item.contact_form_url || '').trim());
    const computedStatus = String(item.status || (issueCount > 0 && hasContact ? 'qualified' : 'new'));
    const computedPoolStatus =
      ['sent', 'replied', 'won', 'do_not_contact'].includes(computedStatus)
        ? 'bdg_protected'
        : issueCount > 0
          ? 'bdg_first_look'
          : 'partner_pool';

    const resolvedMxValid = item.mx_valid !== undefined ? (item.mx_valid ? 1 : 0) : Number(existing?.mx_valid || 0);
    const resolvedCategory = String(item.category || existing?.category || '');
    const resolvedRevenueScore =
      item.revenue_score !== undefined
        ? Number(item.revenue_score)
        : computeLeadRevenueScore({
            rootDomain,
            contactEmail: contactEmailStr || existing?.contact_email || '',
            contactFormUrl: String(item.contact_form_url || ''),
            mxValid: resolvedMxValid,
            emailKind,
            category: resolvedCategory,
            issuesJson,
            hasSslIssue: Boolean(item.has_ssl_issue),
            hasMobileIssue: Boolean(item.has_mobile_issue),
            staleCopyrightYear: item.stale_copyright_year ? Number(item.stale_copyright_year) : null,
            ttfbMs: item.ttfb_ms ? Number(item.ttfb_ms) : null,
            brokenLinksCount: Number(item.broken_links_count || 0),
          });

    if (!existing) {
      await c.env.DB.prepare(`
        INSERT INTO leads (
          campaign, root_domain, company_name, website_url, city, state, country, geo_ring, category, source,
          issues_json, issue_count, has_ssl_issue, has_mobile_issue, stale_copyright_year, broken_links_count,
          ttfb_ms, revenue_score, contact_email, contact_form_url, mx_valid, draft_subject, draft_body, status,
          pool_status, bdg_first_look_until, email_kind, audited_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+21 days'), ?, datetime('now'))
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
          resolvedRevenueScore,
          contactEmailStr,
          String(item.contact_form_url || ''),
          resolvedMxValid,
          String(item.draft_subject || ''),
          String(item.draft_body || ''),
          computedStatus,
          computedPoolStatus,
          emailKind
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
          email_kind = CASE WHEN ? != '' THEN ? ELSE email_kind END,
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
          resolvedRevenueScore,
          contactEmailStr,
          String(item.contact_form_url || ''),
          resolvedMxValid,
          String(item.draft_subject || ''),
          String(item.draft_body || ''),
          emailKind,
          emailKind,
          computedStatus,
          existing.id
        )
        .run();
      updated++;
    }
  }
  if (inserted > 0 || updated > 0) {
    _scoutStateCache = null;
    _campaignsCache = null;
  }
  return c.json({ ok: true, inserted, updated, skippedBlocked });
});

app.patch('/api/leads/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json<Record<string, unknown>>();
  const lead = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);

  const allowedStatuses = ['new', 'qualified', 'approved', 'sent', 'replied', 'won', 'dismissed', 'do_not_contact'];
  const status = body.status ? String(body.status) : null;
  if (status && !allowedStatuses.includes(status)) return c.json({ error: 'Invalid lead status' }, 400);

  const allowedBrevoStatuses = ['', 'sent', 'delivered', 'proxy_opened', 'opened', 'clicked', 'soft_bounce', 'hard_bounce', 'blocked', 'invalid', 'deferred', 'spam', 'unsubscribed', 'error'];
  const nextBrevoStatus = body.brevo_status !== undefined ? String(body.brevo_status).trim() : String(lead.brevo_status || '');
  if (!allowedBrevoStatuses.includes(nextBrevoStatus)) {
    return c.json({ error: 'Invalid Brevo status' }, 400);
  }

  const normOptTs = (v: unknown, cur: unknown): string | null => {
    if (v === undefined) return cur ? String(cur) : null;
    const s = String(v ?? '').trim();
    return s ? s.replace('T', ' ') : null;
  };

  const nextDeliveredAt = normOptTs(body.delivered_at, lead.delivered_at);
  const nextOpenedAt = normOptTs(body.opened_at, lead.opened_at);
  const nextClickedAt = normOptTs(body.clicked_at, lead.clicked_at);
  const nextBouncedAt = normOptTs(body.bounced_at, lead.bounced_at);
  const nextUnsubAt = normOptTs(body.unsubscribed_at, lead.unsubscribed_at);
  const nextBounceType = body.bounce_type !== undefined ? String(body.bounce_type ?? '').trim() : String(lead.bounce_type || '');
  const nextBounceReason = body.bounce_reason !== undefined ? String(body.bounce_reason ?? '').trim() : String(lead.bounce_reason || '');

  const nextMxValid = body.mx_valid !== undefined ? (body.mx_valid ? 1 : 0) : null;
  const nextEmailVal = body.contact_email !== undefined ? String(body.contact_email).trim() : null;
  const nextEmailKind = nextEmailVal !== null ? classifyLeadEmailKind(nextEmailVal) : null;
  let nextPoolStatus: string | null = null;
  if (body.pool_status !== undefined && ['bdg_first_look', 'partner_pool', 'bdg_protected'].includes(String(body.pool_status))) {
    nextPoolStatus = String(body.pool_status);
  } else if (status && ['sent', 'replied', 'won', 'do_not_contact'].includes(status)) {
    nextPoolStatus = 'bdg_protected';
  } else if (status === 'dismissed') {
    nextPoolStatus = 'partner_pool';
  }

  await c.env.DB.prepare(`
    UPDATE leads SET
      status = COALESCE(?, status),
      pool_status = COALESCE(?, pool_status),
      contact_email = COALESCE(?, contact_email),
      email_kind = COALESCE(?, email_kind),
      mx_valid = COALESCE(?, mx_valid),
      draft_subject = COALESCE(?, draft_subject),
      draft_body = COALESCE(?, draft_body),
      brevo_status = ?,
      delivered_at = ?,
      opened_at = ?,
      clicked_at = ?,
      bounced_at = ?,
      bounce_type = ?,
      bounce_reason = ?,
      unsubscribed_at = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `)
    .bind(
      status,
      nextPoolStatus,
      nextEmailVal,
      nextEmailKind,
      nextMxValid,
      body.draft_subject !== undefined ? String(body.draft_subject) : null,
      body.draft_body !== undefined ? String(body.draft_body) : null,
      nextBrevoStatus,
      nextDeliveredAt,
      nextOpenedAt,
      nextClickedAt,
      nextBouncedAt,
      nextBounceType,
      nextBounceReason,
      nextUnsubAt,
      id
    )
    .run();

  if (status === 'do_not_contact' || nextBrevoStatus === 'spam' || nextBrevoStatus === 'unsubscribed') {
    await recordLeadOptOut(c.env.DB, {
      leadId: id,
      email: String(body.contact_email ?? lead.contact_email ?? ''),
      rootDomain: String(lead.root_domain || ''),
      source: nextBrevoStatus === 'spam' || nextBrevoStatus === 'unsubscribed' ? 'brevo' : 'manual',
      reason: nextBounceReason || 'Marked Do Not Contact in Cakeboot',
    });
  } else {
    const leavingManualDnc =
      (status && status !== 'do_not_contact' && String(lead.status || '') === 'do_not_contact') ||
      Boolean(body.undo_dnc);
    if (leavingManualDnc) {
      const dom = String(lead.root_domain || '').trim().toLowerCase();
      const em = String(body.contact_email ?? lead.contact_email ?? '').trim().toLowerCase();
      await c.env.DB.prepare(
        "DELETE FROM lead_do_not_contact WHERE source = 'manual' AND (lead_id = ? OR (? != '' AND LOWER(TRIM(root_domain)) = ?) OR (? != '' AND LOWER(TRIM(email)) = ?))"
      ).bind(id, dom, dom, em, em).run();
    }
    if (status === 'replied') {
      await c.env.DB.prepare("UPDATE leads SET replied_at = COALESCE(replied_at, datetime('now')) WHERE id = ?").bind(id).run();
    }
  }
  return c.json({
    ok: true,
    id,
    status: status || lead.status,
    previous_status: String(lead.status || ''),
    previous_pool_status: String(lead.pool_status || ''),
    brevo_status: nextBrevoStatus,
  });
});

app.get('/api/leads/:id/outreach-history', async (c) => {
  const id = Number(c.req.param('id'));
  const lead = await c.env.DB.prepare('SELECT id, root_domain, contact_email, status, outreach_count FROM leads WHERE id = ?')
    .bind(id)
    .first<{ id: number; root_domain: string; contact_email: string; status: string; outreach_count?: number }>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);

  const queryEmail = String(c.req.query('email') ?? lead.contact_email ?? '')
    .trim()
    .toLowerCase();
  const dnc = await lookupDncGuardrail(c.env.DB, queryEmail, lead.root_domain, id);

  let totalAttempts = 0;
  let recentAttempts: Array<Record<string, unknown>> = [];
  try {
    if (queryEmail) {
      const [cntRow, listRes] = await Promise.all([
        c.env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM lead_outreach_attempts WHERE is_test_mode = 0 AND LOWER(TRIM(to_email)) = ?'
        )
          .bind(queryEmail)
          .first<{ cnt: number }>(),
        c.env.DB.prepare(
          `SELECT id, lead_id, campaign, root_domain, to_email, from_email, subject, brevo_message_id,
                  delivery_status, status_detail, sent_at, status_updated_at,
                  COALESCE(direction, 'outbound') AS direction, COALESCE(body_text, '') AS body_text
           FROM lead_outreach_attempts
           WHERE is_test_mode = 0 AND LOWER(TRIM(to_email)) = ?
           ORDER BY sent_at DESC, id DESC
           LIMIT 15`
        )
          .bind(queryEmail)
          .all<Record<string, unknown>>(),
      ]);
      totalAttempts = Number(cntRow?.cnt || 0);
      recentAttempts = listRes.results || [];
    } else {
      const [cntRow, listRes] = await Promise.all([
        c.env.DB.prepare('SELECT COUNT(*) as cnt FROM lead_outreach_attempts WHERE is_test_mode = 0 AND lead_id = ?')
          .bind(id)
          .first<{ cnt: number }>(),
        c.env.DB.prepare(
          `SELECT id, lead_id, campaign, root_domain, to_email, from_email, subject, brevo_message_id,
                  delivery_status, status_detail, sent_at, status_updated_at
           FROM lead_outreach_attempts
           WHERE is_test_mode = 0 AND lead_id = ?
           ORDER BY sent_at DESC, id DESC
           LIMIT 5`
        )
          .bind(id)
          .all<Record<string, unknown>>(),
      ]);
      totalAttempts = Number(cntRow?.cnt || 0);
      recentAttempts = listRes.results || [];
    }
  } catch {
    totalAttempts = Number(lead.outreach_count || 0);
  }

  return c.json({
    leadId: id,
    email: queryEmail,
    rootDomain: lead.root_domain,
    totalAttempts,
    recentAttempts,
    dncGuardrail: dnc,
  });
});

app.get('/api/leads/:id/events', async (c) => {
  const id = Number(c.req.param('id'));
  try {
    const { results } = await c.env.DB.prepare(
      'SELECT id, event_type, event_at, email, message_id, reason, link, source FROM brevo_events WHERE lead_id = ? ORDER BY event_at DESC, id DESC LIMIT 30'
    )
      .bind(id)
      .all();
    return c.json({ events: results || [] });
  } catch {
    return c.json({ events: [] });
  }
});

app.delete('/api/leads/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(id).run();
  return c.json({ ok: true, id });
});

async function getLiveOutreachSentTodayBreakdown(db: D1Database): Promise<{ initial: number; followUps: number; total: number }> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN LOWER(TRIM(subject)) LIKE 're:%' THEN 1 ELSE 0 END) AS follow_ups
       FROM lead_outreach_attempts
       WHERE is_test_mode = 0 AND date(sent_at) = date('now')`
    )
    .first<{ total: number; follow_ups: number }>()
    .catch(() => null);
  if (!row) {
    const fallback = await db
      .prepare("SELECT COUNT(*) as cnt FROM leads WHERE status = 'sent' AND date(sent_at) = date('now')")
      .first<{ cnt: number }>();
    const n = Number(fallback?.cnt || 0);
    return { initial: n, followUps: 0, total: n };
  }
  const total = Number(row.total || 0);
  const followUps = Number(row.follow_ups || 0);
  return { initial: Math.max(0, total - followUps), followUps, total };
}

async function countLiveOutreachSentToday(db: D1Database): Promise<number> {
  const b = await getLiveOutreachSentTodayBreakdown(db);
  return b.initial;
}

async function getActiveOutboundCampaigns(
  db: D1Database,
  primaryCampaign: string,
  fallbackCap: number
): Promise<{
  campaigns: Array<{ id?: number; slug: string; name: string; daily_cap: number }>;
  combinedDailyCap: number;
}> {
  const { results } = await db
    .prepare(
      `SELECT id, slug, name, daily_cap FROM lead_campaigns
       WHERE campaign_type = 'outbound_leads' AND status = 'active' AND daily_cap > 0
       ORDER BY CASE WHEN slug = ? THEN 0 ELSE 1 END, id ASC`
    )
    .bind(primaryCampaign)
    .all<{ id: number; slug: string; name: string; daily_cap: number }>();
  const campaigns =
    results && results.length > 0
      ? results
      : [{ slug: primaryCampaign, name: primaryCampaign, daily_cap: fallbackCap || 50 }];
  const combinedDailyCap = campaigns.reduce((sum, x) => sum + Number(x.daily_cap || 0), 0);
  return { campaigns, combinedDailyCap };
}

async function getAutoSendReadyCount(db: D1Database, campaigns: string | string[], requireApproval = false): Promise<number> {
  const list = (Array.isArray(campaigns) ? campaigns : [campaigns]).filter(Boolean);
  if (!list.length) return 0;
  const statusFilter = requireApproval ? `status = 'approved'` : `status IN ('approved', 'qualified')`;
  const placeholders = list.map(() => '?').join(',');
  const row = await db
    .prepare(
      `SELECT COUNT(*) as cnt FROM leads
       WHERE campaign IN (${placeholders})
         AND ${statusFilter}
         AND COALESCE(outreach_count, 0) = 0
         AND COALESCE(contact_email, '') != ''
         AND COALESCE(mx_valid, 0) = 1
         AND COALESCE(TRIM(draft_body), '') != ''
         AND NOT EXISTS (
           SELECT 1 FROM lead_do_not_contact d
           WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
              OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
         )`
    )
    .bind(...list)
    .first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

async function getPendingApprovalCount(db: D1Database, campaign?: string): Promise<number> {
  const campClause = campaign && campaign !== 'all' ? 'AND campaign = ?' : '';
  const sql = `SELECT COUNT(*) as cnt FROM leads
       WHERE status = 'qualified'
         ${campClause}
         AND COALESCE(outreach_count, 0) = 0
         AND COALESCE(contact_email, '') != ''
         AND COALESCE(TRIM(draft_body), '') != ''
         AND NOT EXISTS (
           SELECT 1 FROM lead_do_not_contact d
           WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
              OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
         )`;
  const stmt = db.prepare(sql);
  const row = campClause
    ? await stmt.bind(campaign).first<{ cnt: number }>()
    : await stmt.first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

async function sendLeadOutreachEmail(
  env: AppEnv,
  reqUrl: string,
  lead: Record<string, unknown>,
  opts: {
    toEmail?: string;
    subject?: string;
    message?: string;
    testMode: boolean;
    enforceDailyCap?: boolean;
  }
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  sentTo?: string;
  fromEmail?: string;
  messageId?: string;
  testMode?: boolean;
  unsubscribeUrl?: string;
  rateLimited?: boolean;
}> {
  const id = Number(lead.id);
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return { ok: false, status: 400, error: 'BREVO_API_KEY secret is not configured.' };

  const cs = await getCompanySettings(env.DB, env);
  const targetEmail = (opts.toEmail || String(lead.contact_email || '')).trim().toLowerCase();
  const testEmail = env.STAGING_TEST_EMAIL || 'test@example.com';

  if (!opts.testMode && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    return { ok: false, status: 400, error: 'A valid recipient email address is required.' };
  }

  // Only enforce manual cap if configured > 0 (0 = no manual cap)
  if (!opts.testMode && opts.enforceDailyCap && cs.outreach_daily_cap > 0) {
    const sentToday = await countLiveOutreachSentToday(env.DB);
    if (sentToday >= cs.outreach_daily_cap) {
      return {
        ok: false,
        status: 429,
        rateLimited: true,
        error: `Daily outreach cap (${cs.outreach_daily_cap}/day) reached. Adjust it in Settings or Leads & Outreach.`,
      };
    }
  }

  // Ensure persistent per-lead unsubscribe token
  let unsubToken = String(lead.unsubscribe_token || '').trim();
  if (!unsubToken) {
    unsubToken = generateUrlSafeToken(20);
    await env.DB.prepare('UPDATE leads SET unsubscribe_token = ? WHERE id = ?').bind(unsubToken, id).run();
  }
  const baseUrl = getAppBaseUrl(env, reqUrl);
  const unsubscribeUrl = `${baseUrl}/unsubscribe/${encodeURIComponent(unsubToken)}`;

  const fromEmail = env.OUTREACH_SENDER_EMAIL || env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = env.SENDER_NAME || cs.company_name || 'Bootstrap Digital Group';
  let subject = (opts.subject || String(lead.draft_subject || `Quick note on ${lead.root_domain}`)).trim();
  if (opts.testMode && !subject.toUpperCase().includes('[TEST]')) subject = `[TEST] ${subject}`;

  const plainBody = (opts.message || String(lead.draft_body || '')).trim();
  if (!plainBody) return { ok: false, status: 400, error: 'Email body cannot be empty.' };

  const formatted = formatOutreachEmailWithUnsubscribe({
    plainBody,
    unsubscribeUrl,
    companyName: cs.company_name,
    isTestMode: opts.testMode,
    intendedEmail: targetEmail,
    rootDomain: String(lead.root_domain || ''),
  });

  const sendTo = opts.testMode ? testEmail : targetEmail;
  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      replyTo: { email: fromEmail, name: fromName },
      to: [{ email: sendTo }],
      subject,
      htmlContent: formatted.htmlContent,
      textContent: formatted.textContent,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      tags: opts.testMode ? ['bdg-lead', 'staging-test', String(lead.campaign)] : ['bdg-lead', String(lead.campaign)],
    }),
  });
  const respData = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status === 429 ? 429 : 502,
      rateLimited: resp.status === 429,
      error: respData.message || `Brevo returned HTTP ${resp.status}`,
    };
  }

  await env.DB.prepare(
    `INSERT INTO lead_outreach_attempts (
      lead_id, campaign, root_domain, to_email, from_email, subject, brevo_message_id, is_test_mode, delivery_status, direction, body_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent', 'outbound', ?)`
  )
    .bind(
      id,
      String(lead.campaign || 'bdg-local'),
      String(lead.root_domain || ''),
      targetEmail || sendTo,
      fromEmail,
      subject,
      respData.messageId || '',
      opts.testMode ? 1 : 0,
      plainBody.slice(0, 4000)
    )
    .run();

  if (!opts.testMode) {
    await env.DB.prepare(
      `UPDATE leads SET
        status = CASE WHEN status IN ('replied', 'won') THEN status ELSE 'sent' END,
        pool_status = 'bdg_protected',
        sent_at = datetime('now'),
        sent_from = ?,
        brevo_message_id = ?,
        outreach_count = COALESCE(outreach_count, 0) + 1,
        brevo_status = 'sent',
        brevo_last_event = 'sent',
        brevo_last_event_at = datetime('now'),
        draft_subject = ?,
        draft_body = ?,
        contact_email = ?,
        ai_reply_status = CASE WHEN ai_reply_status = 'ready' THEN 'sent' ELSE ai_reply_status END,
        updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(fromEmail, respData.messageId || '', subject, plainBody, targetEmail, id)
      .run();
  }

  return {
    ok: true,
    sentTo: sendTo,
    fromEmail,
    messageId: respData.messageId || '',
    testMode: opts.testMode,
    unsubscribeUrl,
  };
}

async function runAutoSendBatch(
  env: AppEnv,
  opts: { maxToSend?: number; reqUrl?: string; ignoreEnabledFlag?: boolean } = {}
): Promise<{
  skipped?: boolean;
  reason?: string;
  campaign: string;
  dailyCap: number;
  sentTodayBefore: number;
  sentNow: number;
  sentTodayAfter: number;
  sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }>;
  errors: Array<{ id: number; root_domain: string; error: string }>;
}> {
  const cs = await getCompanySettings(env.DB, env);
  const primaryCampaign = cs.outreach_auto_send_campaign || 'bdg-usa-heartland';

  // Load all active outbound_leads campaigns so Heartland, Industrial, and Local all auto-send concurrently under their own caps
  const { results: activeCampaignRows } = await env.DB.prepare(
    `SELECT slug, daily_cap FROM lead_campaigns
     WHERE campaign_type = 'outbound_leads' AND status = 'active' AND daily_cap > 0
     ORDER BY CASE WHEN slug = ? THEN 0 ELSE 1 END, id ASC`
  )
    .bind(primaryCampaign)
    .all<{ slug: string; daily_cap: number }>();

  const activeCampaigns = (activeCampaignRows && activeCampaignRows.length > 0)
    ? activeCampaignRows
    : [{ slug: primaryCampaign, daily_cap: cs.outreach_auto_send_daily_cap || 50 }];
  const combinedDailyCap = activeCampaigns.reduce((sum, c) => sum + Number(c.daily_cap || 0), 0);

  if (env.STAGING_MODE === 'true') {
    return {
      skipped: true,
      reason: 'staging_mode',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore: 0,
      sentNow: 0,
      sentTodayAfter: 0,
      sentLeads: [],
      errors: [],
    };
  }
  if (!env.BREVO_API_KEY?.trim()) {
    return {
      skipped: true,
      reason: 'missing_brevo_key',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore: 0,
      sentNow: 0,
      sentTodayAfter: 0,
      sentLeads: [],
      errors: [],
    };
  }
  if (!opts.ignoreEnabledFlag && !cs.outreach_auto_send_enabled) {
    const sentTodayBefore = await countLiveOutreachSentToday(env.DB);
    return {
      skipped: true,
      reason: 'disabled',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore,
      sentNow: 0,
      sentTodayAfter: sentTodayBefore,
      sentLeads: [],
      errors: [],
    };
  }
  // Hold new 1st-contact cold sends until Tuesday, Jan 5, 2027 (7:00 AM ET / 12:00 UTC)
  // Follow-ups (Touch 2, Hot Opens, Touch 3) stay active.
  if (!opts.ignoreEnabledFlag && Date.now() < Date.parse('2027-01-05T12:00:00Z')) {
    const sentTodayBefore = await countLiveOutreachSentToday(env.DB);
    return {
      skipped: true,
      reason: 'holiday_pause_until_2027_01_05_tue',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore,
      sentNow: 0,
      sentTodayAfter: sentTodayBefore,
      sentLeads: [],
      errors: [],
    };
  }

  const sentTodayBefore = await countLiveOutreachSentToday(env.DB);
  const { results: sentByCampRows } = await env.DB.prepare(
    `SELECT campaign, COUNT(*) AS cnt FROM lead_outreach_attempts
     WHERE is_test_mode = 0 AND date(sent_at) = date('now') AND LOWER(TRIM(subject)) NOT LIKE 're:%'
     GROUP BY campaign`
  ).all<{ campaign: string; cnt: number }>();
  const sentByCamp = new Map((sentByCampRows || []).map((r) => [r.campaign, Number(r.cnt || 0)]));

  const totalRemaining = Math.max(0, combinedDailyCap - sentTodayBefore);
  if (totalRemaining <= 0) {
    return {
      skipped: true,
      reason: 'daily_cap_reached',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore,
      sentNow: 0,
      sentTodayAfter: sentTodayBefore,
      sentLeads: [],
      errors: [],
    };
  }

  const bounceStats = await env.DB.prepare(
    `SELECT
       COUNT(*) as sent_24h,
       SUM(CASE WHEN brevo_status IN ('hard_bounce', 'invalid') OR bounce_type = 'hard' THEN 1 ELSE 0 END) as hard_24h
     FROM leads
     WHERE sent_at >= datetime('now', '-24 hours')`
  ).first<{ sent_24h: number; hard_24h: number }>();
  const sent24h = Number(bounceStats?.sent_24h || 0);
  const hard24h = Number(bounceStats?.hard_24h || 0);
  if ((sent24h < 20 && hard24h >= 3) || (sent24h >= 20 && hard24h / sent24h > 0.05)) {
    await logAudit(env.DB, new Request('https://internal/cron'), env, {
      actor: 'cron',
      role: 'system',
      action: 'lead.bounce_circuit_breaker',
      target: primaryCampaign,
      details: `Paused auto-send: ${hard24h}/${sent24h} (${((hard24h / sent24h) * 100).toFixed(1)}%) 24h hard-bounce rate exceeds 5%`,
    });
    return {
      skipped: true,
      reason: 'bounce_circuit_breaker',
      campaign: primaryCampaign,
      dailyCap: combinedDailyCap,
      sentTodayBefore: 0,
      sentNow: 0,
      sentTodayAfter: 0,
      sentLeads: [],
      errors: [],
    };
  }

  const maxBatch = Math.max(1, Math.min(10, totalRemaining, Math.round(Number(opts.maxToSend ?? 5))));
  const statusClause = cs.outreach_require_approval ? `status = 'approved'` : `status IN ('approved', 'qualified')`;

  // Pre-load DNC & engaged-buyer block sets ONCE to eliminate O(N*M) correlated NOT EXISTS scans (saves ~215k D1 reads/run!)
  const [dncRowsRes, spBlockedRes] = await Promise.all([
    env.DB.prepare("SELECT LOWER(TRIM(email)) AS em, LOWER(TRIM(root_domain)) AS dom FROM lead_do_not_contact").all<{ em: string; dom: string }>(),
    env.DB.prepare(
      "SELECT LOWER(TRIM(sender_email)) AS em FROM spam_prospects WHERE replied_at IS NOT NULL OR status IN ('replied', 'customer', 'do_not_contact')"
    ).all<{ em: string }>(),
  ]);
  const blockedEmails = new Set<string>();
  const blockedDomains = new Set<string>();
  for (const r of dncRowsRes.results || []) {
    if (r.em) blockedEmails.add(r.em);
    if (r.dom) blockedDomains.add(r.dom);
  }
  for (const r of spBlockedRes.results || []) {
    if (r.em) blockedEmails.add(r.em);
  }

  const selectReadySql = `SELECT * FROM leads
     WHERE campaign = ?
       AND ${statusClause}
       AND COALESCE(outreach_count, 0) = 0
       AND replied_at IS NULL
       AND COALESCE(TRIM(reply_snippet), '') = ''
       AND COALESCE(contact_email, '') != ''
       AND COALESCE(mx_valid, 0) = 1
       AND COALESCE(TRIM(draft_body), '') != ''
       AND LOWER(TRIM(contact_email)) NOT IN (
         SELECT LOWER(TRIM(contact_email)) FROM leads
         WHERE status IN ('sent', 'replied', 'won', 'do_not_contact')
           AND COALESCE(contact_email, '') != ''
       )
     ORDER BY CASE WHEN status = 'approved' THEN 0 ELSE 1 END, revenue_score DESC, issue_count DESC, CASE WHEN email_kind = 'role_desk' THEN 0 ELSE 1 END, id ASC
     LIMIT ?`;

  // Pick active campaigns sorted by lowest % of their daily_cap used today (balanced round-robin)
  const sortedCampaigns = [...activeCampaigns]
    .map((c) => {
      const cap = Number(c.daily_cap || 0);
      const sent = sentByCamp.get(c.slug) || 0;
      const rem = Math.max(0, cap - sent);
      return { slug: c.slug, cap, sent, rem, ratio: cap > 0 ? sent / cap : 1 };
    })
    .filter((c) => c.rem > 0)
    .sort((a, b) => a.ratio - b.ratio);

  let effectiveCampaign = primaryCampaign;
  let dailyCap = combinedDailyCap;
  let results: Array<Record<string, unknown>> = [];
  for (const camp of sortedCampaigns) {
    const take = Math.min(maxBatch, camp.rem);
    const campRes = await env.DB.prepare(selectReadySql)
      .bind(camp.slug, Math.max(take * 3, 30))
      .all<Record<string, unknown>>();
    const seenBatchEmails = new Set<string>();
    const filtered = (campRes.results || []).filter((l) => {
      const em = String(l.contact_email || '').trim().toLowerCase();
      const dom = String(l.root_domain || '').trim().toLowerCase();
      if (!em || blockedEmails.has(em) || blockedDomains.has(dom) || seenBatchEmails.has(em)) return false;
      // Prime-time only for Touch 1: Tue-Thu 7:00-10:59 AM recipient local time
      if (!opts.ignoreEnabledFlag) {
        const tz = inferLeadTimezone(String(l.state || ''), String(l.city || ''), String(l.country || 'US'));
        if (getLocalSendPriority(tz, true) !== 0) return false;
      }
      seenBatchEmails.add(em);
      return true;
    }).sort((a, b) => {
      const pa = getLocalSendPriority(inferLeadTimezone(String(a.state || ''), String(a.city || ''), String(a.country || 'US')), true);
      const pb = getLocalSendPriority(inferLeadTimezone(String(b.state || ''), String(b.city || ''), String(b.country || 'US')), true);
      if (pa !== pb) return pa - pb;
      return Number(b.revenue_score || 0) - Number(a.revenue_score || 0);
    });
    if (filtered.length > 0) {
      effectiveCampaign = camp.slug;
      dailyCap = camp.cap;
      results = filtered.slice(0, take);
      break;
    }
  }

  const candidates = results || [];
  const sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; root_domain: string; error: string }> = [];
  const reqUrl = opts.reqUrl || env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';

  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await sleepMs(1500);
    const lead = candidates[i];
    const id = Number(lead.id);
    const email = String(lead.contact_email || '').trim().toLowerCase();
    const rootDomain = String(lead.root_domain || '');

    // Double-check DNC guardrail before sending
    const dnc = await lookupDncGuardrail(env.DB, email, rootDomain, id);
    if (dnc.blocked) continue;

    const res = await sendLeadOutreachEmail(env, reqUrl, lead, {
      toEmail: email,
      testMode: false,
      enforceDailyCap: false, // auto-send enforces its own dailyCap above
    });
    if (res.ok) {
      sentLeads.push({ id, root_domain: rootDomain, email, messageId: res.messageId || '' });
    } else {
      errors.push({ id, root_domain: rootDomain, error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }

  const campSentBefore = sentByCamp.get(effectiveCampaign) || 0;
  return {
    campaign: effectiveCampaign,
    dailyCap,
    sentTodayBefore: campSentBefore,
    sentNow: sentLeads.length,
    sentTodayAfter: campSentBefore + sentLeads.length,
    sentLeads,
    errors,
  };
}

function inferLeadTimezone(state?: string | null, city?: string | null, country?: string | null): string {
  const c = String(country || 'US').trim().toUpperCase();
  const s = String(state || '').trim().toUpperCase();
  const ct = String(city || '').trim().toLowerCase();
  if (c && c !== 'US' && c !== 'USA' && c !== 'UNITED STATES') {
    if (c === 'CA' || c === 'CANADA') {
      if (['BC', 'YT'].includes(s)) return 'America/Vancouver';
      if (['AB', 'NT'].includes(s)) return 'America/Edmonton';
      if (['MB', 'SK'].includes(s)) return 'America/Winnipeg';
      return 'America/Toronto';
    }
    if (c === 'GB' || c === 'UK') return 'Europe/London';
    if (c === 'AU') return 'Australia/Sydney';
    return 'America/Los_Angeles';
  }
  const splitCityTz: Record<string, Record<string, string>> = {
    TX: { 'el paso': 'America/Denver' },
    FL: { 'pensacola': 'America/Chicago', 'panama city': 'America/Chicago', 'tallahassee': 'America/New_York' },
    TN: { 'memphis': 'America/Chicago', 'nashville': 'America/Chicago', 'clarksville': 'America/Chicago', 'knoxville': 'America/New_York', 'chattanooga': 'America/New_York' },
    KY: { 'louisville': 'America/New_York', 'lexington': 'America/New_York', 'bowling green': 'America/Chicago', 'owensboro': 'America/Chicago' },
    IN: { 'gary': 'America/Chicago', 'evansville': 'America/Chicago' },
    OR: { 'ontario': 'America/Denver' },
    ID: { 'coeur d\'alene': 'America/Los_Angeles', 'lewiston': 'America/Los_Angeles' },
    KS: { 'goodland': 'America/Denver' },
    NE: { 'scottsbluff': 'America/Denver' },
    ND: { 'dickinson': 'America/Denver' },
    SD: { 'rapid city': 'America/Denver' },
  };
  if (splitCityTz[s] && splitCityTz[s][ct]) return splitCityTz[s][ct];
  const stateTz: Record<string, string> = {
    CT: 'America/New_York', DE: 'America/New_York', FL: 'America/New_York', GA: 'America/New_York',
    IN: 'America/New_York', KY: 'America/New_York', ME: 'America/New_York', MD: 'America/New_York',
    MA: 'America/New_York', MI: 'America/New_York', NH: 'America/New_York', NJ: 'America/New_York',
    NY: 'America/New_York', NC: 'America/New_York', OH: 'America/New_York', PA: 'America/New_York',
    RI: 'America/New_York', SC: 'America/New_York', VT: 'America/New_York', VA: 'America/New_York',
    WV: 'America/New_York', DC: 'America/New_York',
    AL: 'America/Chicago', AR: 'America/Chicago', IL: 'America/Chicago', IA: 'America/Chicago',
    KS: 'America/Chicago', LA: 'America/Chicago', MN: 'America/Chicago', MS: 'America/Chicago',
    MO: 'America/Chicago', NE: 'America/Chicago', ND: 'America/Chicago', OK: 'America/Chicago',
    SD: 'America/Chicago', TN: 'America/Chicago', TX: 'America/Chicago', WI: 'America/Chicago',
    CO: 'America/Denver', ID: 'America/Denver', MT: 'America/Denver', NM: 'America/Denver',
    UT: 'America/Denver', WY: 'America/Denver',
    AZ: 'America/Phoenix',
    CA: 'America/Los_Angeles', NV: 'America/Los_Angeles', OR: 'America/Los_Angeles', WA: 'America/Los_Angeles',
    AK: 'America/Anchorage', HI: 'Pacific/Honolulu',
  };
  return stateTz[s] || 'America/Los_Angeles';
}

function getLocalSendPriority(tz: string, preferMidweek: boolean, now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const wd = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hr = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const isWeekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(wd);
    const isMidweek = ['Tue', 'Wed', 'Thu'].includes(wd);
    const isMorning = hr >= 7 && hr <= 10;
    const isBizHours = hr >= 7 && hr <= 16;
    if (preferMidweek) {
      if (isMidweek && isMorning) return 0;
      if (isWeekday && isMorning) return 1;
      if (isMidweek && isBizHours) return 2;
      if (isWeekday && isBizHours) return 3;
      return 4;
    }
    if (isWeekday && isMorning) return 0;
    if (isWeekday && isBizHours) return 1;
    return 2;
  } catch {
    return 2;
  }
}

async function generateIssueMitigationNote(env: AppEnv, rootDomain: string, issuesJson: unknown): Promise<string> {
  let details: string[] = [];
  try {
    const parsed = (typeof issuesJson === 'string' ? JSON.parse(issuesJson) : issuesJson) as Array<{ code?: string; detail?: string } | string>;
    if (Array.isArray(parsed)) {
      details = parsed.map((x) => (typeof x === 'string' ? x : String(x?.detail || x?.code || ''))).filter(Boolean).slice(0, 3);
    }
  } catch {
    details = [];
  }
  const fallback = details.length > 0
    ? `Specifically, we'd address ${details[0].toLowerCase()}${details.length > 1 ? ` (plus ${details.length - 1} other quick item${details.length > 2 ? 's' : ''})` : ''} without rebuilding your site — typically wrapped up in 24–48 hours with zero downtime.`
    : `Specifically, we can fix the technical issues we flagged on ${rootDomain} cleanly without a full rebuild — usually within 24–48 hours and zero downtime.`;

  if (!env.AI || details.length === 0) return fallback;
  try {
    const prompt = `Write 1-2 short, plain-English, non-salesy sentences (max 45 words total) explaining how a small web agency mitigates these verified issues on ${rootDomain}: ${details.join('; ')}. Do NOT include greetings, signatures, exclamation marks, or hype. Just state the practical fix and zero-downtime approach.`;
    const raw = (await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
      prompt,
      max_tokens: 90,
      temperature: 0.25,
    })) as { response?: string };
    const text = String(raw?.response || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, ' ');
    if (text.length >= 20 && text.length <= 340) return text;
  } catch {
    // fall back cleanly
  }
  return fallback;
}

async function runAutoFollowUpBatch(
  env: AppEnv,
  opts: { maxToSend?: number; minDays?: number; dryRun?: boolean } = {}
) {
  if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) {
    return { skipped: true, reason: 'staging_or_missing_key', sentNow: 0, sentLeads: [], errors: [] };
  }
  const cs = await getCompanySettings(env.DB, env);
  if (!cs.outreach_auto_send_enabled) {
    return { skipped: true, reason: 'disabled', sentNow: 0, sentLeads: [], errors: [] };
  }
  const maxToSend = Math.max(1, Math.min(25, Math.round(Number(opts.maxToSend ?? 15))));
  const minDays = Math.max(3, Math.min(30, Math.round(Number(opts.minDays ?? 5))));
  const { results } = await env.DB.prepare(
    `SELECT * FROM leads
     WHERE status = 'sent'
       AND COALESCE(outreach_count, 0) = 1
       AND brevo_status IN ('delivered', 'opened', 'clicked')
       AND replied_at IS NULL
       AND COALESCE(TRIM(reply_snippet), '') = ''
       AND unsubscribed_at IS NULL
       AND bounced_at IS NULL
       AND sent_at IS NOT NULL
       AND sent_at <= datetime('now', ?)
       AND COALESCE(contact_email, '') != ''
       AND NOT EXISTS (
         SELECT 1 FROM lead_do_not_contact d
         WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
            OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
       )
       AND NOT EXISTS (
         SELECT 1 FROM spam_prospects sp
         WHERE lower(trim(sp.sender_email)) = lower(trim(leads.contact_email))
           AND (sp.replied_at IS NOT NULL OR sp.status IN ('replied', 'customer', 'do_not_contact'))
       )
     ORDER BY (CASE WHEN brevo_status = 'clicked' THEN 0 WHEN brevo_status = 'opened' THEN 1 ELSE 2 END), sent_at ASC
     LIMIT ?`
  )
    .bind(`-${minDays} days`, maxToSend * 3)
    .all<Record<string, unknown>>();

  const candidates = (results || [])
    .sort((a, b) => {
      const pa = getLocalSendPriority(inferLeadTimezone(String(a.state || ''), String(a.city || ''), String(a.country || 'US')), false);
      const pb = getLocalSendPriority(inferLeadTimezone(String(b.state || ''), String(b.city || ''), String(b.country || 'US')), false);
      if (pa !== pb) return pa - pb;
      return Number(b.revenue_score || 0) - Number(a.revenue_score || 0);
    })
    .slice(0, maxToSend);
  if (opts.dryRun) {
    return {
      dryRun: true,
      candidates: candidates.map((l) => ({ id: Number(l.id), root_domain: String(l.root_domain || ''), email: String(l.contact_email || ''), brevo_status: String(l.brevo_status || ''), tz: inferLeadTimezone(String(l.state || ''), String(l.city || ''), String(l.country || 'US')) })),
    };
  }

  const reqUrl = env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';
  const sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; root_domain: string; error: string }> = [];

  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await sleepMs(1500);
    const lead = candidates[i];
    const id = Number(lead.id);
    const email = String(lead.contact_email || '').trim().toLowerCase();
    const rootDomain = String(lead.root_domain || '');
    const company = String(lead.company_name || rootDomain).trim();
    const dnc = await lookupDncGuardrail(env.DB, email, rootDomain, id);
    if (dnc.blocked) continue;

    const mitigation = await generateIssueMitigationNote(env, rootDomain, lead.issues_json);
    const origSubject = String(lead.draft_subject || `Quick heads-up on ${rootDomain}`).trim();
    const subject = origSubject.toLowerCase().startsWith('re:') ? origSubject : `Re: ${origSubject}`;
    const body = `Hi ${company} team,\n\nQuick follow-up on my note about ${rootDomain} in case it got buried.\n\n${mitigation}\n\nHappy to share a short 2-minute breakdown or handle it this week — no worries at all if it isn't a priority right now.\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`;

    const res = await sendLeadOutreachEmail(env, reqUrl, lead, {
      toEmail: email,
      subject,
      message: body,
      testMode: false,
      enforceDailyCap: false,
    });
    if (res.ok) {
      sentLeads.push({ id, root_domain: rootDomain, email, messageId: res.messageId || '' });
    } else {
      errors.push({ id, root_domain: rootDomain, error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }

  return { sentNow: sentLeads.length, sentLeads, errors };
}

async function runHotOpensFollowUpBatch(
  env: AppEnv,
  opts: { maxToSend?: number; minHours?: number; dryRun?: boolean } = {}
) {
  if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) {
    return { skipped: true, reason: 'staging_or_missing_key', sentNow: 0, sentLeads: [], errors: [] };
  }
  const cs = await getCompanySettings(env.DB, env);
  if (!cs.outreach_auto_send_enabled) {
    return { skipped: true, reason: 'disabled', sentNow: 0, sentLeads: [], errors: [] };
  }
  const maxToSend = Math.max(1, Math.min(25, Math.round(Number(opts.maxToSend ?? 20))));
  const minHours = Math.max(4, Math.min(168, Math.round(Number(opts.minHours ?? 24))));
  const { results } = await env.DB.prepare(
    `SELECT leads.*,
       (CASE WHEN clicked_at IS NOT NULL AND (julianday(clicked_at) - julianday(sent_at)) * 86400 >= 120 THEN 1 ELSE 2 END) AS hot_tier,
       (SELECT COUNT(*) FROM brevo_events be
        WHERE be.lead_id = leads.id
          AND be.event_type IN ('opened','clicked')
          AND (julianday(be.event_at) - julianday(leads.sent_at)) * 86400 >= 120) AS real_open_events,
       (SELECT COUNT(*) FROM brevo_events be
        WHERE be.lead_id = leads.id
          AND be.event_type IN ('opened','proxy_opened','clicked')
          AND (julianday(be.event_at) - julianday(leads.sent_at)) * 86400 >= 120) AS human_open_events
     FROM leads
     WHERE status = 'sent'
       AND COALESCE(outreach_count, 0) = 1
       AND replied_at IS NULL
       AND COALESCE(TRIM(reply_snippet), '') = ''
       AND unsubscribed_at IS NULL
       AND bounced_at IS NULL
       AND sent_at IS NOT NULL
       AND COALESCE(contact_email, '') != ''
       AND (
         (clicked_at IS NOT NULL AND (julianday(clicked_at) - julianday(sent_at)) * 86400 >= 120 AND sent_at <= datetime('now', ?))
         OR (
           sent_at <= datetime('now', '-48 hours')
           AND (
             SELECT COUNT(*) FROM brevo_events be
             WHERE be.lead_id = leads.id
               AND be.event_type IN ('opened','proxy_opened','clicked')
               AND (julianday(be.event_at) - julianday(leads.sent_at)) * 86400 >= 120
           ) >= 2
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM lead_do_not_contact d
         WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
            OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
       )
       AND NOT EXISTS (
         SELECT 1 FROM spam_prospects sp
         WHERE lower(trim(sp.sender_email)) = lower(trim(leads.contact_email))
           AND (sp.replied_at IS NOT NULL OR sp.status IN ('replied', 'customer', 'do_not_contact'))
       )
     ORDER BY hot_tier ASC, real_open_events DESC, human_open_events DESC, revenue_score DESC, sent_at ASC
     LIMIT ?`
  )
    .bind(`-${minHours} hours`, maxToSend * 3)
    .all<Record<string, unknown>>();

  const candidates = (results || [])
    .sort((a, b) => {
      const ta = Number(a.hot_tier || 2);
      const tb = Number(b.hot_tier || 2);
      if (ta !== tb) return ta - tb;
      const pa = getLocalSendPriority(inferLeadTimezone(String(a.state || ''), String(a.city || ''), String(a.country || 'US')), false);
      const pb = getLocalSendPriority(inferLeadTimezone(String(b.state || ''), String(b.city || ''), String(b.country || 'US')), false);
      if (pa !== pb) return pa - pb;
      return Number(b.revenue_score || 0) - Number(a.revenue_score || 0);
    })
    .slice(0, maxToSend);
  if (opts.dryRun) {
    return {
      dryRun: true,
      candidates: candidates.map((l) => ({
        id: Number(l.id),
        root_domain: String(l.root_domain || ''),
        email: String(l.contact_email || ''),
        brevo_status: String(l.brevo_status || ''),
        hot_tier: Number(l.hot_tier || 2),
        real_open_events: Number(l.real_open_events || 0),
        human_open_events: Number(l.human_open_events || 0),
        tz: inferLeadTimezone(String(l.state || ''), String(l.city || ''), String(l.country || 'US')),
      })),
    };
  }

  const reqUrl = env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';
  const sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; root_domain: string; error: string }> = [];

  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await sleepMs(1500);
    const lead = candidates[i];
    const id = Number(lead.id);
    const email = String(lead.contact_email || '').trim().toLowerCase();
    const rootDomain = String(lead.root_domain || '');
    const company = String(lead.company_name || rootDomain).trim();
    const dnc = await lookupDncGuardrail(env.DB, email, rootDomain, id);
    if (dnc.blocked) continue;

    const isTier1Click = Number(lead.hot_tier || 2) === 1;
    const mitigation = await generateIssueMitigationNote(env, rootDomain, lead.issues_json);
    const origSubject = String(lead.draft_subject || `Quick heads-up on ${rootDomain}`).trim();
    const subject = origSubject.toLowerCase().startsWith('re:') ? origSubject : `Re: ${origSubject}`;
    const opener = isTier1Click
      ? `Saw you had a chance to check out my note on ${rootDomain} — wanted to share a quick line on how we'd tackle it:`
      : `Quick follow-up on my note about ${rootDomain} — in case it's on your radar this week:`;
    const body = `Hi ${company} team,\n\n${opener}\n\n${mitigation}\n\nHappy to send over the 2-minute breakdown or knock this out for you — no pressure at all if timing isn't right.\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`;

    const res = await sendLeadOutreachEmail(env, reqUrl, lead, {
      toEmail: email,
      subject,
      message: body,
      testMode: false,
      enforceDailyCap: false,
    });
    if (res.ok) {
      sentLeads.push({ id, root_domain: rootDomain, email, messageId: res.messageId || '' });
    } else {
      errors.push({ id, root_domain: rootDomain, error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }

  return { sentNow: sentLeads.length, sentLeads, errors };
}

async function runTouch3EngagedFollowUpBatch(
  env: AppEnv,
  opts: { maxToSend?: number; minDays?: number; dryRun?: boolean } = {}
) {
  if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) {
    return { skipped: true, reason: 'staging_or_missing_key', sentNow: 0, sentLeads: [], errors: [] };
  }
  const cs = await getCompanySettings(env.DB, env);
  if (!cs.outreach_auto_send_enabled) {
    return { skipped: true, reason: 'disabled', sentNow: 0, sentLeads: [], errors: [] };
  }
  const maxToSend = Math.max(1, Math.min(20, Math.round(Number(opts.maxToSend ?? 10))));
  const minDays = Math.max(3, Math.min(30, Math.round(Number(opts.minDays ?? 5))));
  const { results } = await env.DB.prepare(
    `SELECT * FROM leads
     WHERE status = 'sent'
       AND COALESCE(outreach_count, 0) = 2
       AND (brevo_status IN ('opened', 'clicked') OR opened_at IS NOT NULL OR clicked_at IS NOT NULL)
       AND replied_at IS NULL
       AND COALESCE(TRIM(reply_snippet), '') = ''
       AND unsubscribed_at IS NULL
       AND bounced_at IS NULL
       AND sent_at IS NOT NULL
       AND sent_at <= datetime('now', ?)
       AND COALESCE(contact_email, '') != ''
       AND NOT EXISTS (
         SELECT 1 FROM lead_do_not_contact d
         WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
            OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
       )
       AND NOT EXISTS (
         SELECT 1 FROM spam_prospects sp
         WHERE lower(trim(sp.sender_email)) = lower(trim(leads.contact_email))
           AND (sp.replied_at IS NOT NULL OR sp.status IN ('replied', 'customer', 'do_not_contact'))
       )
     ORDER BY (CASE WHEN clicked_at IS NOT NULL THEN 0 ELSE 1 END), revenue_score DESC, sent_at ASC
     LIMIT ?`
  )
    .bind(`-${minDays} days`, maxToSend * 3)
    .all<Record<string, unknown>>();

  const candidates = (results || [])
    .sort((a, b) => {
      const pa = getLocalSendPriority(inferLeadTimezone(String(a.state || ''), String(a.city || ''), String(a.country || 'US')), false);
      const pb = getLocalSendPriority(inferLeadTimezone(String(b.state || ''), String(b.city || ''), String(b.country || 'US')), false);
      if (pa !== pb) return pa - pb;
      return Number(b.revenue_score || 0) - Number(a.revenue_score || 0);
    })
    .slice(0, maxToSend);

  if (opts.dryRun) {
    return {
      dryRun: true,
      candidates: candidates.map((l) => ({
        id: Number(l.id),
        root_domain: String(l.root_domain || ''),
        email: String(l.contact_email || ''),
        brevo_status: String(l.brevo_status || ''),
        tz: inferLeadTimezone(String(l.state || ''), String(l.city || ''), String(l.country || 'US')),
      })),
    };
  }

  const reqUrl = env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';
  const calendlyUrl = String((env as unknown as Record<string, unknown>).CALENDLY_URL || '').trim();
  const scheduleLine = calendlyUrl
    ? `Or if it's easier, you can grab a quick slot on Calendly whenever works for you: ${calendlyUrl}`
    : `Or if you'd prefer a quick link to pick a time on Calendly, just reply "link" and I'll send it over.`;

  const sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; root_domain: string; error: string }> = [];

  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await sleepMs(1500);
    const lead = candidates[i];
    const id = Number(lead.id);
    const email = String(lead.contact_email || '').trim().toLowerCase();
    const rootDomain = String(lead.root_domain || '');
    const company = String(lead.company_name || rootDomain).trim();
    const dnc = await lookupDncGuardrail(env.DB, email, rootDomain, id);
    if (dnc.blocked) continue;

    const origSubject = String(lead.draft_subject || `Quick heads-up on ${rootDomain}`).trim();
    const subject = origSubject.toLowerCase().startsWith('re:') ? origSubject : `Re: ${origSubject}`;
    const body = `Hi ${company} team,\n\nLast quick note from me on ${rootDomain} — I definitely don't want to crowd your inbox.\n\nIf you'd like to talk through the items we spotted, we're happy to do a brief phone call during your business hours with the founder/director of Bootstrap Digital Group. ${scheduleLine}\n\nWhatever you're most comfortable with — and if now isn't the right time, no problem at all.\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA\nhttps://bootstrapdigitalgroup.com`;

    const res = await sendLeadOutreachEmail(env, reqUrl, lead, {
      toEmail: email,
      subject,
      message: body,
      testMode: false,
      enforceDailyCap: false,
    });
    if (res.ok) {
      sentLeads.push({ id, root_domain: rootDomain, email, messageId: res.messageId || '' });
    } else {
      errors.push({ id, root_domain: rootDomain, error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }

  return { sentNow: sentLeads.length, sentLeads, errors };
}

app.post('/api/leads/touch3-followup', async (c) => {
  const b = await c.req.json<{ maxToSend?: number; minDays?: number; dryRun?: boolean }>().catch(() => ({} as { maxToSend?: number; minDays?: number; dryRun?: boolean }));
  const res = await runTouch3EngagedFollowUpBatch(c.env, {
    maxToSend: b.maxToSend,
    minDays: b.minDays,
    dryRun: Boolean(b.dryRun),
  });
  return c.json({ ok: true, ...res });
});

app.post('/api/leads/auto-followup', async (c) => {
  const b = await c.req.json<{ maxToSend?: number; minDays?: number; dryRun?: boolean }>().catch(() => ({} as { maxToSend?: number; minDays?: number; dryRun?: boolean }));
  const res = await runAutoFollowUpBatch(c.env, {
    maxToSend: b.maxToSend,
    minDays: b.minDays,
    dryRun: Boolean(b.dryRun),
  });
  return c.json({ ok: true, ...res });
});

app.post('/api/leads/hot-opens-followup', async (c) => {
  const b = await c.req.json<{ maxToSend?: number; minHours?: number; dryRun?: boolean }>().catch(() => ({} as { maxToSend?: number; minHours?: number; dryRun?: boolean }));
  const res = await runHotOpensFollowUpBatch(c.env, {
    maxToSend: b.maxToSend,
    minHours: b.minHours,
    dryRun: Boolean(b.dryRun),
  });
  return c.json({ ok: true, ...res });
});

async function runAiAutoReplyBatch(env: AppEnv, opts: { maxToSend?: number; dryRun?: boolean } = {}) {
  if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) {
    return { skipped: true, reason: 'staging_or_missing_key', sentNow: 0, sentLeads: [], errors: [] };
  }
  const cs = await getCompanySettings(env.DB, env);
  if (!cs.ai_auto_reply_enabled) {
    return { skipped: true, reason: 'disabled', sentNow: 0, sentLeads: [], errors: [] };
  }
  const maxToSend = Math.max(1, Math.min(5, Math.round(Number(opts.maxToSend ?? 3))));
  const { results } = await env.DB.prepare(
    `SELECT * FROM leads
     WHERE status = 'replied'
       AND ai_reply_status = 'ready'
       AND ai_reply_confidence >= ?
       AND COALESCE(TRIM(ai_reply_draft), '') != ''
       AND COALESCE(TRIM(contact_email), '') != ''
       AND replied_at IS NOT NULL
       AND replied_at <= datetime('now', ?)
       AND unsubscribed_at IS NULL
       AND bounced_at IS NULL
     ORDER BY ai_reply_confidence DESC, replied_at ASC
     LIMIT ?`
  )
    .bind(cs.ai_auto_reply_min_confidence, `-${cs.ai_auto_reply_delay_min} minutes`, maxToSend)
    .all<Record<string, unknown>>();

  const candidates = results || [];
  if (opts.dryRun) {
    return {
      dryRun: true,
      candidates: candidates.map((l) => ({
        id: Number(l.id),
        root_domain: String(l.root_domain || ''),
        email: String(l.contact_email || ''),
        confidence: Number(l.ai_reply_confidence || 0),
        sentiment: String(l.ai_reply_sentiment || ''),
      })),
    };
  }
  const reqUrl = env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';
  const sentLeads: Array<{ id: number; root_domain: string; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; root_domain: string; error: string }> = [];
  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await sleepMs(1500);
    const lead = candidates[i];
    const id = Number(lead.id);
    const email = String(lead.contact_email || '').trim().toLowerCase();
    const rootDomain = String(lead.root_domain || '');
    const dnc = await lookupDncGuardrail(env.DB, email, rootDomain, id);
    if (dnc.blocked) continue;
    const subject = String(lead.ai_reply_subject || lead.draft_subject || `Re: Quick note on ${rootDomain}`).trim();
    const message = String(lead.ai_reply_draft || '').trim();
    const res = await sendLeadOutreachEmail(env, reqUrl, lead, {
      toEmail: email,
      subject,
      message,
      testMode: false,
      enforceDailyCap: false,
    });
    if (res.ok) {
      sentLeads.push({ id, root_domain: rootDomain, email, messageId: res.messageId || '' });
    } else {
      errors.push({ id, root_domain: rootDomain, error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }
  return { sentNow: sentLeads.length, sentLeads, errors };
}

app.get('/api/leads/ai-reply-config', async (c) => {
  const cs = await getCompanySettings(c.env.DB, c.env);
  const readyRow = await c.env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM leads WHERE status = 'replied' AND ai_reply_status = 'ready' AND COALESCE(TRIM(ai_reply_draft), '') != ''"
  )
    .first<{ cnt: number }>()
    .catch(() => null);
  return c.json({
    ok: true,
    enabled: cs.ai_auto_reply_enabled,
    minConfidence: cs.ai_auto_reply_min_confidence,
    delayMin: cs.ai_auto_reply_delay_min,
    readyCount: Number(readyRow?.cnt || 0),
  });
});

app.patch('/api/leads/ai-reply-config', async (c) => {
  const b = await c.req.json<{ enabled?: boolean; minConfidence?: number; delayMin?: number }>().catch(() => ({} as { enabled?: boolean; minConfidence?: number; delayMin?: number }));
  const enabledVal = b.enabled !== undefined ? (b.enabled ? 1 : 0) : null;
  const minConfVal = b.minConfidence !== undefined ? Math.max(50, Math.min(100, Math.round(Number(b.minConfidence)))) : null;
  const delayVal = b.delayMin !== undefined ? Math.max(5, Math.min(1440, Math.round(Number(b.delayMin)))) : null;
  await c.env.DB.prepare(
    `UPDATE company_settings SET
      ai_auto_reply_enabled = COALESCE(?, ai_auto_reply_enabled),
      ai_auto_reply_min_confidence = COALESCE(?, ai_auto_reply_min_confidence),
      ai_auto_reply_delay_min = COALESCE(?, ai_auto_reply_delay_min),
      updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(enabledVal, minConfVal, delayVal)
    .run();
  _companySettingsCache = null;
  const cs = await getCompanySettings(c.env.DB, c.env);
  return c.json({
    ok: true,
    enabled: cs.ai_auto_reply_enabled,
    minConfidence: cs.ai_auto_reply_min_confidence,
    delayMin: cs.ai_auto_reply_delay_min,
  });
});

app.get('/api/leads/auto-send', async (c) => {
  const cs = await getCompanySettings(c.env.DB, c.env);
  const campaign = cs.outreach_auto_send_campaign || 'bdg-local';
  const { campaigns: activeCampaigns, combinedDailyCap } = await getActiveOutboundCampaigns(
    c.env.DB,
    campaign,
    cs.outreach_auto_send_daily_cap
  );
  const [breakdown, readyCount, pendingApprovalCount, sentByCampRes] = await Promise.all([
    getLiveOutreachSentTodayBreakdown(c.env.DB),
    getAutoSendReadyCount(c.env.DB, activeCampaigns.map((x) => x.slug), cs.outreach_require_approval),
    getPendingApprovalCount(c.env.DB),
    c.env.DB.prepare(
      `SELECT campaign, COUNT(*) AS cnt FROM lead_outreach_attempts
       WHERE is_test_mode = 0 AND date(sent_at) = date('now') AND LOWER(TRIM(subject)) NOT LIKE 're:%'
       GROUP BY campaign`
    ).all<{ campaign: string; cnt: number }>(),
  ]);
  const sentByCamp = new Map((sentByCampRes.results || []).map((r) => [r.campaign, Number(r.cnt || 0)]));
  return c.json({
    enabled: cs.outreach_auto_send_enabled,
    dailyCap: combinedDailyCap,
    manualDailyCap: cs.outreach_daily_cap,
    campaign,
    requireApproval: cs.outreach_require_approval,
    pendingApprovalCount,
    sentToday: breakdown.initial,
    followUpsToday: breakdown.followUps,
    totalSentToday: breakdown.total,
    remainingToday: Math.max(0, combinedDailyCap - breakdown.initial),
    readyCount,
    activeCampaigns: activeCampaigns.map((x) => ({
      slug: x.slug,
      name: x.name,
      dailyCap: Number(x.daily_cap || 0),
      sentToday: sentByCamp.get(x.slug) || 0,
    })),
    spamDailyCap: cs.spam_auto_send_daily_cap,
    stagingMode: c.env.STAGING_MODE === 'true',
  });
});

app.patch('/api/leads/auto-send', async (c) => {
  const b = await c.req.json<{ enabled?: boolean; dailyCap?: number; campaign?: string; requireApproval?: boolean }>().catch(() => ({} as { enabled?: boolean; dailyCap?: number; campaign?: string; requireApproval?: boolean }));
  const enabledVal = b.enabled !== undefined ? (b.enabled ? 1 : 0) : null;
  const dailyCapVal = b.dailyCap !== undefined ? Math.max(1, Math.min(300, Math.round(Number(b.dailyCap)))) : null;
  const campaignVal = b.campaign !== undefined && String(b.campaign).trim() ? String(b.campaign).trim() : null;
  const requireApprovalVal = b.requireApproval !== undefined ? (b.requireApproval ? 1 : 0) : null;

  await c.env.DB.prepare(
    `UPDATE company_settings SET
      outreach_auto_send_enabled = COALESCE(?, outreach_auto_send_enabled),
      outreach_auto_send_daily_cap = COALESCE(?, outreach_auto_send_daily_cap),
      outreach_auto_send_campaign = COALESCE(?, outreach_auto_send_campaign),
      outreach_require_approval = COALESCE(?, outreach_require_approval),
      updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(enabledVal, dailyCapVal, campaignVal, requireApprovalVal)
    .run();
  _companySettingsCache = null;
  _campaignsCache = null;

  const cs = await getCompanySettings(c.env.DB, c.env);

  if (dailyCapVal !== null) {
    const { results: activeRows } = await c.env.DB.prepare(
      `SELECT id, slug, daily_cap FROM lead_campaigns
       WHERE campaign_type = 'outbound_leads' AND status = 'active' AND daily_cap > 0
       ORDER BY CASE WHEN slug = ? THEN 0 ELSE 1 END, id ASC`
    )
      .bind(cs.outreach_auto_send_campaign)
      .all<{ id: number; slug: string; daily_cap: number }>();

    if (activeRows && activeRows.length > 0) {
      const totalWeight = activeRows.reduce((s, r) => s + Math.max(1, Number(r.daily_cap || 0)), 0);
      const minEach = dailyCapVal >= activeRows.length ? 1 : 0;
      const allocs = activeRows.map((r) => {
        const raw = (dailyCapVal * Math.max(1, Number(r.daily_cap || 0))) / totalWeight;
        return Math.max(minEach, Math.floor(raw));
      });
      let diff = dailyCapVal - allocs.reduce((s, v) => s + v, 0);
      if (diff > 0) {
        allocs[0] += diff;
      } else if (diff < 0) {
        // Trim from largest allocations down while keeping minEach
        const idxs = activeRows.map((_, i) => i).sort((a, b) => allocs[b] - allocs[a]);
        for (const i of idxs) {
          if (diff >= 0) break;
          const canTake = Math.max(0, allocs[i] - minEach);
          const take = Math.min(canTake, -diff);
          allocs[i] -= take;
          diff += take;
        }
      }
      await Promise.all(
        activeRows.map((r, i) =>
          c.env.DB.prepare(`UPDATE lead_campaigns SET daily_cap = ?, updated_at = datetime('now') WHERE id = ?`)
            .bind(allocs[i], r.id)
            .run()
        )
      );
    }
  }

  const { campaigns: activeCampaigns, combinedDailyCap } = await getActiveOutboundCampaigns(
    c.env.DB,
    cs.outreach_auto_send_campaign,
    cs.outreach_auto_send_daily_cap
  );
  const [sentToday, readyCount, pendingApprovalCount] = await Promise.all([
    countLiveOutreachSentToday(c.env.DB),
    getAutoSendReadyCount(c.env.DB, activeCampaigns.map((x) => x.slug), cs.outreach_require_approval),
    getPendingApprovalCount(c.env.DB),
  ]);
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'outreach.auto_send.update',
    target: `enabled=${cs.outreach_auto_send_enabled},cap=${combinedDailyCap},campaign=${cs.outreach_auto_send_campaign},requireApproval=${cs.outreach_require_approval}`,
  });
  return c.json({
    ok: true,
    enabled: cs.outreach_auto_send_enabled,
    dailyCap: combinedDailyCap,
    campaign: cs.outreach_auto_send_campaign,
    requireApproval: cs.outreach_require_approval,
    pendingApprovalCount,
    sentToday,
    remainingToday: Math.max(0, combinedDailyCap - sentToday),
    readyCount,
  });
});

app.post('/api/leads/bulk-approve', async (c) => {
  const b = await c.req
    .json<{ ids?: number[]; campaign?: string; approveAll?: boolean }>()
    .catch(() => ({} as { ids?: number[]; campaign?: string; approveAll?: boolean }));
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  let approvedCount = 0;

  if (Array.isArray(b.ids) && b.ids.length > 0) {
    const cleanIds = b.ids.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n) && n > 0).slice(0, 200);
    if (cleanIds.length > 0) {
      const placeholders = cleanIds.map(() => '?').join(',');
      const res = await c.env.DB.prepare(
        `UPDATE leads SET status = 'approved', updated_at = datetime('now')
         WHERE id IN (${placeholders}) AND status = 'qualified'
           AND NOT EXISTS (
             SELECT 1 FROM lead_do_not_contact d
             WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
                OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
           )`
      )
        .bind(...cleanIds)
        .run();
      approvedCount = Number(res.meta?.changes || 0);
    }
  } else if (b.approveAll) {
    const camp = b.campaign && b.campaign !== 'all' ? String(b.campaign).trim() : '';
    const sql = `UPDATE leads SET status = 'approved', updated_at = datetime('now')
      WHERE status = 'qualified'
        ${camp ? 'AND campaign = ?' : ''}
        AND COALESCE(outreach_count, 0) = 0
        AND COALESCE(contact_email, '') != ''
        AND COALESCE(TRIM(draft_body), '') != ''
        AND NOT EXISTS (
          SELECT 1 FROM lead_do_not_contact d
          WHERE (d.email != '' AND lower(d.email) = lower(leads.contact_email))
             OR (d.root_domain != '' AND lower(d.root_domain) = lower(leads.root_domain))
        )`;
    const stmt = c.env.DB.prepare(sql);
    const res = camp ? await stmt.bind(camp).run() : await stmt.run();
    approvedCount = Number(res.meta?.changes || 0);
  }

  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'leads.bulk_approve',
    target: `approved=${approvedCount},campaign=${b.campaign || 'all'}`,
  });
  return c.json({ ok: true, approvedCount });
});

app.post('/api/leads/auto-send/run', async (c) => {
  const b = await c.req.json<{ maxToSend?: number }>().catch(() => ({} as { maxToSend?: number }));
  const result = await runAutoSendBatch(c.env, {
    maxToSend: b.maxToSend ?? 1,
    reqUrl: c.req.url,
    ignoreEnabledFlag: true,
  });
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'outreach.auto_send.run',
    target: `sent=${result.sentNow},campaign=${result.campaign}`,
  });
  return c.json({ ok: result.errors.length === 0 || result.sentNow > 0, ...result });
});

app.post('/api/leads/:id/send', async (c) => {
  const id = Number(c.req.param('id'));
  const lead = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!lead) return c.json({ error: 'Lead not found' }, 404);

  const body = await c.req.json<{ to_email?: string; subject?: string; message?: string; test_mode?: boolean }>();
  const isStaging = c.env.STAGING_MODE === 'true';
  const isTestMode = isStaging ? true : Boolean(body.test_mode);
  const targetEmail = (body.to_email || String(lead.contact_email || '')).trim().toLowerCase();

  // Enforce Do-Not-Contact / Unsubscribe Guardrail across email, domain, and lead record
  const dnc = await lookupDncGuardrail(c.env.DB, targetEmail, String(lead.root_domain || ''), id);
  if (dnc.blocked && !isTestMode) {
    const ctx = await resolveRequestRole(c.req.raw, c.env);
    await recordBlockedContactAttemptAndNotify(c.env, c.req.raw, {
      leadId: id,
      companyName: String(lead.company_name || lead.root_domain || ''),
      targetEmail,
      rootDomain: String(lead.root_domain || ''),
      actor: ctx.username,
      role: ctx.actualRole,
      dnc,
    });
    return c.json(
      {
        error: `GUARDRAIL BLOCKED: ${targetEmail || lead.root_domain} requested no contact (${dnc.source || 'DNC'} on ${dnc.optedOutAt || 'record'}${dnc.reason ? ` — "${dnc.reason}"` : ''}). Live email was blocked and logged.`,
        guardrailBlocked: true,
        dnc,
      },
      409
    );
  }

  const res = await sendLeadOutreachEmail(c.env, c.req.url, lead, {
    toEmail: body.to_email,
    subject: body.subject,
    message: body.message,
    testMode: isTestMode,
    enforceDailyCap: true,
  });
  if (!res.ok) {
    return c.json({ error: res.error || 'Failed to send email' }, (res.status || 502) as 400 | 429 | 502);
  }
  return c.json({
    ok: true,
    sentTo: res.sentTo,
    fromEmail: res.fromEmail,
    messageId: res.messageId,
    testMode: res.testMode,
    unsubscribeUrl: res.unsubscribeUrl,
    guardrailWarning: dnc.blocked ? dnc : null,
  });
});

// === Brevo Transactional Signal Sync & Real-Time Webhook Ingestion ===
type NormalizedBrevoEventType =
  | 'sent'
  | 'delivered'
  | 'proxy_opened'
  | 'opened'
  | 'clicked'
  | 'soft_bounce'
  | 'hard_bounce'
  | 'blocked'
  | 'invalid'
  | 'deferred'
  | 'error'
  | 'spam'
  | 'unsubscribed';

function normalizeBrevoMsgId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/^<|>$/g, '')
    .trim();
}

function normalizeBrevoEventType(raw: unknown): NormalizedBrevoEventType | null {
  const k = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  switch (k) {
    case 'request':
    case 'requests':
    case 'sent':
      return 'sent';
    case 'delivered':
      return 'delivered';
    case 'opened':
    case 'open':
    case 'opens':
    case 'uniqueopened':
    case 'firstopening':
      return 'opened';
    case 'proxyopen':
    case 'uniqueproxyopen':
    case 'loadedbyproxy':
      return 'proxy_opened';
    case 'click':
    case 'clicks':
    case 'clicked':
    case 'uniqueclick':
      return 'clicked';
    case 'hardbounce':
    case 'hardbounces':
      return 'hard_bounce';
    case 'softbounce':
    case 'softbounces':
    case 'bounce':
    case 'bounces':
      return 'soft_bounce';
    case 'blocked':
      return 'blocked';
    case 'invalid':
    case 'invalidemail':
      return 'invalid';
    case 'deferred':
      return 'deferred';
    case 'error':
      return 'error';
    case 'spam':
    case 'complaint':
    case 'complaints':
      return 'spam';
    case 'unsubscribed':
    case 'unsubscribe':
      return 'unsubscribed';
    default:
      return null;
  }
}

function normalizeBrevoTimestamp(ev: Record<string, unknown>): string {
  const epochRaw = ev.ts_event ?? ev.ts_epoch;
  if (epochRaw !== undefined && epochRaw !== null && epochRaw !== '') {
    const num = Number(epochRaw);
    if (Number.isFinite(num) && num > 1_000_000_000) {
      const ms = num > 10_000_000_000 ? num : num * 1000;
      return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
    }
  }
  const dateStr = String(ev.date || '').trim();
  if (dateStr) {
    if (dateStr.includes('T') || /[+-]\d{2}:?\d{2}$|Z$/i.test(dateStr)) {
      const parsed = Date.parse(dateStr);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).toISOString().slice(0, 19).replace('T', ' ');
      }
    }
    const plainMatch = dateStr.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
    if (plainMatch) {
      const t = plainMatch[2].length === 5 ? `${plainMatch[2]}:00` : plainMatch[2];
      return `${plainMatch[1]} ${t}`;
    }
  }
  const fallbackEpoch = Number(ev.ts || 0);
  if (Number.isFinite(fallbackEpoch) && fallbackEpoch > 1_000_000_000) {
    const ms = fallbackEpoch > 10_000_000_000 ? fallbackEpoch : fallbackEpoch * 1000;
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  }
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

async function recomputeLeadBrevoSignals(db: D1Database, leadId: number): Promise<void> {
  const lead = await db
    .prepare('SELECT id, root_domain, status FROM leads WHERE id = ?')
    .bind(leadId)
    .first<{ id: number; root_domain: string; status: string }>();
  if (!lead) return;

  const { results: rows } = await db
    .prepare('SELECT event_type, event_at, reason FROM brevo_events WHERE lead_id = ? ORDER BY event_at ASC, id ASC')
    .bind(leadId)
    .all<{ event_type: string; event_at: string; reason: string }>();
  if (!rows || rows.length === 0) return;

  let hasSent = false;
  let deliveredAt: string | null = null;
  let openedAt: string | null = null;
  let lastOpenedAt: string | null = null;
  let openCount = 0;
  let hasDirectOpen = false;
  let hasProxyOpen = false;
  let clickedAt: string | null = null;
  let clickCount = 0;
  let bouncedAt: string | null = null;
  let bounceType = '';
  let bounceReason = '';
  let bounceRank = 0;
  let unsubscribedAt: string | null = null;
  let hasSpam = false;
  let hasUnsub = false;

  const failureRank: Record<string, { rank: number; type: string }> = {
    hard_bounce: { rank: 6, type: 'hard' },
    invalid: { rank: 5, type: 'invalid' },
    blocked: { rank: 4, type: 'blocked' },
    error: { rank: 3, type: 'error' },
    soft_bounce: { rank: 2, type: 'soft' },
    deferred: { rank: 1, type: 'deferred' },
  };

  for (const r of rows) {
    const t = r.event_type;
    const at = r.event_at;
    if (t === 'sent') hasSent = true;
    if (t === 'delivered' && !deliveredAt) deliveredAt = at;
    if (t === 'opened' || t === 'proxy_opened') {
      if (!openedAt) openedAt = at;
      lastOpenedAt = at;
      openCount++;
      if (t === 'opened') hasDirectOpen = true;
      if (t === 'proxy_opened') hasProxyOpen = true;
    }
    if (t === 'clicked') {
      if (!clickedAt) clickedAt = at;
      if (!openedAt) openedAt = at;
      lastOpenedAt = at;
      clickCount++;
    }
    if (failureRank[t]) {
      const info = failureRank[t];
      if (info.rank >= bounceRank) {
        bounceRank = info.rank;
        bounceType = info.type;
        bouncedAt = at;
      }
      if (r.reason) bounceReason = r.reason;
    }
    if (t === 'spam') {
      hasSpam = true;
      if (!unsubscribedAt) unsubscribedAt = at;
    }
    if (t === 'unsubscribed') {
      hasUnsub = true;
      if (!unsubscribedAt) unsubscribedAt = at;
    }
  }

  if (clickCount > 0 && openCount === 0) openCount = 1;

  let brevoStatus = '';
  if (hasSpam) brevoStatus = 'spam';
  else if (hasUnsub) brevoStatus = 'unsubscribed';
  else if (bounceType === 'hard') brevoStatus = 'hard_bounce';
  else if (bounceType === 'invalid') brevoStatus = 'invalid';
  else if (bounceType === 'blocked') brevoStatus = 'blocked';
  else if (clickCount > 0) brevoStatus = 'clicked';
  else if (hasDirectOpen) brevoStatus = 'opened';
  else if (hasProxyOpen) brevoStatus = 'proxy_opened';
  else if (deliveredAt) brevoStatus = 'delivered';
  else if (bounceType === 'error') brevoStatus = 'error';
  else if (bounceType === 'soft') brevoStatus = 'soft_bounce';
  else if (bounceType === 'deferred') brevoStatus = 'deferred';
  else if (hasSent) brevoStatus = 'sent';

  // Clear transient soft/deferred bounce display if the email subsequently delivered/opened
  if (deliveredAt && (bounceType === 'soft' || bounceType === 'deferred')) {
    bounceType = '';
    bouncedAt = null;
  }

  const lastRow = rows[rows.length - 1];
  await db
    .prepare(`
      UPDATE leads SET
        brevo_status = ?,
        delivered_at = ?,
        opened_at = ?,
        last_opened_at = ?,
        open_count = ?,
        clicked_at = ?,
        click_count = ?,
        bounced_at = ?,
        bounce_type = ?,
        bounce_reason = ?,
        unsubscribed_at = ?,
        brevo_last_event = ?,
        brevo_last_event_at = ?,
        brevo_synced_at = datetime('now'),
        updated_at = datetime('now')
      WHERE id = ?
    `)
    .bind(
      brevoStatus,
      deliveredAt,
      openedAt,
      lastOpenedAt,
      openCount,
      clickedAt,
      clickCount,
      bouncedAt,
      bounceType,
      bounceReason,
      unsubscribedAt,
      lastRow.event_type,
      lastRow.event_at,
      leadId
    )
    .run();

  // Keep latest outreach attempt status synchronized with Brevo telemetry
  if (brevoStatus) {
    await db
      .prepare(
        `UPDATE lead_outreach_attempts
         SET delivery_status = CASE WHEN delivery_status = 'replied' AND ? NOT IN ('unsubscribed', 'spam') THEN delivery_status ELSE ? END,
             status_detail = CASE WHEN ? != '' THEN ? ELSE status_detail END,
             status_updated_at = datetime('now')
         WHERE id = (
           SELECT id FROM lead_outreach_attempts WHERE lead_id = ? AND is_test_mode = 0 ORDER BY sent_at DESC, id DESC LIMIT 1
         )`
      )
      .bind(brevoStatus, brevoStatus, bounceReason, bounceReason, leadId)
      .run()
      .catch(() => {});
  }

  if ((hasSpam || hasUnsub) && lead.status !== 'won') {
    const leadEmailRow = await db.prepare('SELECT contact_email FROM leads WHERE id = ?').bind(leadId).first<{ contact_email: string }>();
    await recordLeadOptOut(db, {
      leadId,
      email: leadEmailRow?.contact_email || '',
      rootDomain: lead.root_domain,
      source: 'brevo',
      reason: hasSpam ? 'Brevo spam complaint' : 'Brevo unsubscribe event',
      eventAt: unsubscribedAt || undefined,
    }).catch(() => {});
  } else if ((brevoStatus === 'hard_bounce' || brevoStatus === 'invalid') && lead.status !== 'won') {
    const leadEmailRow = await db.prepare('SELECT contact_email FROM leads WHERE id = ?').bind(leadId).first<{ contact_email: string }>();
    const bouncedEmail = String(leadEmailRow?.contact_email || '').trim().toLowerCase();
    const reasonText = bounceReason || `Brevo ${brevoStatus}`;
    if (bouncedEmail) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO lead_do_not_contact (email, root_domain, lead_id, source, reason, created_at)
           VALUES (?, '', ?, 'brevo_hard_bounce', ?, datetime('now'))`
        )
        .bind(bouncedEmail, leadId, reasonText)
        .run()
        .catch(() => {});
    }
    await db
      .prepare(
        `UPDATE leads
         SET status = CASE WHEN status = 'won' THEN status ELSE 'do_not_contact' END,
             unsubscribe_source = CASE WHEN unsubscribe_source = '' THEN 'brevo_hard_bounce' ELSE unsubscribe_source END,
             unsubscribe_reason = CASE WHEN unsubscribe_reason = '' THEN ? ELSE unsubscribe_reason END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(reasonText, leadId)
      .run()
      .catch(() => {});
  }
}

async function retireStaleNonResponders(db: D1Database, opts: { minDays?: number } = {}): Promise<{ retired: number }> {
  const minDays = Math.max(7, Math.min(90, Math.round(Number(opts.minDays ?? 14))));
  const res = await db
    .prepare(
      `UPDATE leads
       SET status = 'archived',
           updated_at = datetime('now')
       WHERE status = 'sent'
         AND COALESCE(outreach_count, 0) >= 2
         AND replied_at IS NULL
         AND sent_at IS NOT NULL
         AND sent_at <= datetime('now', ?)`
    )
    .bind(`-${minDays} days`)
    .run();
  await db.prepare("DELETE FROM automation_runs WHERE created_at < datetime('now', '-8 days')").run().catch(() => null);
  return { retired: Number(res.meta?.changes ?? 0) };
}

async function ingestBrevoEvents(
  db: D1Database,
  rawEvents: Array<Record<string, unknown>>,
  source: 'webhook' | 'poll'
): Promise<{ processed: number; insertedEvents: number; matchedEvents: number; leadsUpdated: number; touchedLeadIds: number[] }> {
  let processed = 0;
  let insertedEvents = 0;
  let matchedEvents = 0;
  const touchedLeads = new Set<number>();

  for (const ev of rawEvents) {
    if (!ev || typeof ev !== 'object') continue;
    const normType = normalizeBrevoEventType(ev.event);
    if (!normType) continue;
    processed++;

    const normMsgId = normalizeBrevoMsgId(ev['message-id'] ?? ev.messageId ?? ev.message_id);
    const email = String(ev.email || '')
      .trim()
      .toLowerCase();
    const subject = String(ev.subject || '').trim();
    const tags = Array.isArray(ev.tags)
      ? ev.tags.map((t) => String(t)).join('|')
      : String(ev.tag ?? ev.tags ?? '').trim();
    const reason = String(ev.reason || '').trim().slice(0, 500);
    const link = String(ev.link || '').trim().slice(0, 500);
    const eventAt = normalizeBrevoTimestamp(ev);

    const isStagingTest = tags.toLowerCase().includes('staging-test') || subject.toUpperCase().includes('[TEST]');
    let leadId: number | null = null;

    if (normMsgId) {
      const byMsg = await db
        .prepare('SELECT id FROM leads WHERE brevo_message_id = ? OR brevo_message_id = ? LIMIT 1')
        .bind(normMsgId, `<${normMsgId}>`)
        .first<{ id: number }>();
      if (byMsg) leadId = byMsg.id;
    }

    if (!leadId && !isStagingTest && email) {
      const isLeadOutreach =
        tags.toLowerCase().includes('bdg-lead') ||
        /^quick (heads-up|fix|note|question)\b/i.test(subject);
      if (isLeadOutreach) {
        const byEmail = await db
          .prepare(
            `SELECT id, brevo_message_id FROM leads
             WHERE LOWER(TRIM(contact_email)) = ?
             ORDER BY CASE WHEN sent_at IS NOT NULL THEN 0 ELSE 1 END, sent_at DESC, id DESC
             LIMIT 1`
          )
          .bind(email)
          .first<{ id: number; brevo_message_id: string }>();
        if (byEmail) {
          leadId = byEmail.id;
          if (!byEmail.brevo_message_id && normMsgId) {
            await db
              .prepare('UPDATE leads SET brevo_message_id = ? WHERE id = ? AND (brevo_message_id IS NULL OR brevo_message_id = \'\')')
              .bind(`<${normMsgId}>`, byEmail.id)
              .run();
          }
        }
      }
    }

    if (leadId) matchedEvents++;

    const singleOccurrence =
      normType === 'sent' ||
      normType === 'delivered' ||
      normType === 'hard_bounce' ||
      normType === 'invalid' ||
      normType === 'blocked' ||
      normType === 'error' ||
      normType === 'spam' ||
      normType === 'unsubscribed';
    const keyAnchor = normMsgId || `${email}|${subject.slice(0, 60)}`;
    const eventKey = singleOccurrence ? `${keyAnchor}|${normType}` : `${keyAnchor}|${normType}|${eventAt.slice(0, 16)}`;

    const ins = await db
      .prepare(
        `INSERT INTO brevo_events (event_key, lead_id, message_id, email, event_type, event_at, subject, tags, reason, link, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_key) DO UPDATE SET
           lead_id = COALESCE(brevo_events.lead_id, excluded.lead_id),
           reason = CASE WHEN brevo_events.reason = '' AND excluded.reason != '' THEN excluded.reason ELSE brevo_events.reason END,
           link = CASE WHEN brevo_events.link = '' AND excluded.link != '' THEN excluded.link ELSE brevo_events.link END
         WHERE (brevo_events.lead_id IS NULL AND excluded.lead_id IS NOT NULL)
            OR (brevo_events.reason = '' AND excluded.reason != '')
            OR (brevo_events.link = '' AND excluded.link != '')`
      )
      .bind(eventKey, leadId, normMsgId ? `<${normMsgId}>` : '', email, normType, eventAt, subject.slice(0, 200), tags.slice(0, 200), reason, link, source)
      .run();

    if ((ins.meta?.changes ?? 0) > 0) {
      insertedEvents++;
      if (leadId) touchedLeads.add(leadId);
    }
  }

  const touchedLeadIds = Array.from(touchedLeads);
  for (const lid of touchedLeadIds) {
    await recomputeLeadBrevoSignals(db, lid);
  }

  return {
    processed,
    insertedEvents,
    matchedEvents,
    leadsUpdated: touchedLeadIds.length,
    touchedLeadIds,
  };
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncBrevoEventsFromApi(
  env: AppEnv,
  opts: { days?: number; maxEvents?: number } = {}
): Promise<{
  fetched: number;
  processed: number;
  insertedEvents: number;
  matchedEvents: number;
  leadsUpdated: number;
  touchedLeadIds: number[];
  rateLimited?: boolean;
  retryAfterSeconds?: number;
}> {
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) throw new Error('BREVO_API_KEY secret is not configured.');

  const days = Math.max(1, Math.min(30, Math.round(Number(opts.days || 14))));
  const maxEvents = Math.max(25, Math.min(500, Math.round(Number(opts.maxEvents || 200))));
  const pageSize = Math.min(100, maxEvents);
  const allEvents: Array<Record<string, unknown>> = [];
  let rateLimited = false;
  let retryAfterSeconds: number | undefined;

  for (let offset = 0; offset < maxEvents; offset += pageSize) {
    if (offset > 0) await sleepMs(1200);
    const url = `https://api.brevo.com/v3/smtp/statistics/events?days=${days}&limit=${pageSize}&offset=${offset}&sort=desc`;

    let resp: Response | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      resp = await fetch(url, {
        method: 'GET',
        headers: { 'api-key': apiKey, Accept: 'application/json' },
      });
      if (resp.status !== 429) break;

      const retryHeader = resp.headers.get('retry-after');
      const parsedRetry = retryHeader ? Number(retryHeader) : NaN;
      retryAfterSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? Math.ceil(parsedRetry) : 30;
      if (attempt < 3) {
        const waitMs = Math.min(4000, Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry * 1000 : attempt * 1500);
        await sleepMs(waitMs);
      }
    }

    if (!resp) break;
    if (resp.status === 429) {
      rateLimited = true;
      if (allEvents.length > 0) break;
      const err = new Error(
        `Brevo rate limit reached (HTTP 429). Please wait ~${retryAfterSeconds || 30}s and try again.`
      ) as Error & { status?: number; retryAfterSeconds?: number };
      err.status = 429;
      err.retryAfterSeconds = retryAfterSeconds || 30;
      throw err;
    }
    if (!resp.ok) {
      const errBody = (await resp.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message || `Brevo statistics API returned HTTP ${resp.status}`);
    }
    const data = (await resp.json().catch(() => ({}))) as { events?: Array<Record<string, unknown>> };
    const batch = Array.isArray(data.events) ? data.events : [];
    allEvents.push(...batch);
    if (batch.length < pageSize) break;
  }

  // Process oldest-to-newest for clean chronological audit ordering
  allEvents.reverse();
  const res = await ingestBrevoEvents(env.DB, allEvents, 'poll');
  return {
    fetched: allEvents.length,
    ...res,
    ...(rateLimited ? { rateLimited: true, retryAfterSeconds: retryAfterSeconds || 30 } : {}),
  };
}

app.post('/api/webhooks/brevo', async (c) => {
  if (!checkBrevoWebhookAuth(c.req.raw, c.env)) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const payload = await c.req.json<Record<string, unknown> | Array<Record<string, unknown>>>().catch(() => null);
  if (!payload) return c.json({ error: 'Invalid JSON payload' }, 400);
  const events = Array.isArray(payload) ? payload : [payload];
  const stats = await ingestBrevoEvents(c.env.DB, events, 'webhook');
  return c.json({ ok: true, source: 'webhook', ...stats });
});

app.post('/api/leads/sync-brevo', async (c) => {
  const body = await c.req.json<{ days?: number; max_events?: number }>().catch(() => ({} as { days?: number; max_events?: number }));
  try {
    const stats = await syncBrevoEventsFromApi(c.env, {
      days: body.days ?? 14,
      maxEvents: body.max_events ?? 200,
    });
    return c.json({ ok: true, source: 'poll', ...stats });
  } catch (err) {
    const status = (err as { status?: number })?.status === 429 ? 429 : 502;
    const retryAfterSeconds = (err as { retryAfterSeconds?: number })?.retryAfterSeconds;
    return c.json(
      {
        error: err instanceof Error ? err.message : String(err),
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      },
      status
    );
  }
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
  // Link any credentials previously submitted via secure intake for this lead/domain
  const rootDom = String(lead.root_domain || '').trim().toLowerCase();
  if (rootDom) {
    await c.env.DB.prepare(
      `UPDATE domain_secrets SET client_id = ?, updated_at = datetime('now')
       WHERE client_id IS NULL AND (
         notes_enc != '' OR account_label LIKE '%(Client Intake)%'
       ) AND id IN (
         SELECT ds.id FROM domain_secrets ds
         JOIN client_intake_tokens cit ON (cit.lead_id = ? OR LOWER(cit.domain) = ?)
         WHERE ds.client_id IS NULL AND ds.created_at >= cit.created_at
       )`
    ).bind(clientId, id, rootDom).run().catch(() => {});
  }
  const leadEmail = String(lead.contact_email || '').trim().toLowerCase();
  if (leadEmail && leadEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: leadEmail,
      name: String(lead.company_name || lead.root_domain),
      companyName: String(lead.company_name || lead.root_domain),
      clientId,
      source: 'auto_lead_convert',
    });
  }
  return c.json({ ok: true, client_id: clientId });
});

// === Automation Health & Execution Telemetry (/automations) ===
async function recordAutomationRun(
  db: D1Database,
  opts: {
    serviceKey: string;
    name?: string;
    runtime?: string;
    category?: string;
    schedule?: string;
    expectedIntervalMin?: number;
    status: 'success' | 'error' | 'skipped';
    durationMs: number;
    triggerType?: 'cron' | 'manual' | 'webhook' | 'email';
    summary?: string;
    errorMessage?: string;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  const key = opts.serviceKey.trim();
  if (!key) return;
  const isErr = opts.status === 'error';
  const isOk = opts.status === 'success';
  const summary = String(opts.summary || '').slice(0, 500);
  const errMsg = String(opts.errorMessage || '').slice(0, 800);
  const detailsJson = JSON.stringify(opts.details || {}).slice(0, 4000);
  const dur = Math.max(0, Math.round(opts.durationMs || 0));

  try {
    await db
      .prepare(
        `INSERT INTO automation_services (
           service_key, name, runtime, category, schedule, expected_interval_min,
           status, last_run_at, last_success_at, last_duration_ms, last_summary, last_error,
           consecutive_failures, total_runs, total_failures, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), CASE WHEN ? THEN datetime('now') ELSE '' END, ?, ?, ?, CASE WHEN ? THEN 1 ELSE 0 END, 1, CASE WHEN ? THEN 1 ELSE 0 END, datetime('now'))
         ON CONFLICT(service_key) DO UPDATE SET
           status = CASE WHEN ? THEN 'failing' ELSE 'healthy' END,
           last_run_at = datetime('now'),
           last_success_at = CASE WHEN ? THEN datetime('now') ELSE automation_services.last_success_at END,
           last_duration_ms = ?,
           last_summary = CASE WHEN ? != '' THEN ? ELSE automation_services.last_summary END,
           last_error = CASE WHEN ? THEN ? ELSE '' END,
           consecutive_failures = CASE WHEN ? THEN automation_services.consecutive_failures + 1 ELSE 0 END,
           total_runs = automation_services.total_runs + 1,
           total_failures = automation_services.total_failures + (CASE WHEN ? THEN 1 ELSE 0 END),
           updated_at = datetime('now')`
      )
      .bind(
        key,
        opts.name || key,
        opts.runtime || 'cloudflare_worker',
        opts.category || 'operations',
        opts.schedule || '',
        opts.expectedIntervalMin || 60,
        isErr ? 'failing' : 'healthy',
        isOk ? 1 : 0,
        dur,
        summary,
        errMsg,
        isErr ? 1 : 0,
        isErr ? 1 : 0,
        isErr ? 1 : 0,
        isOk ? 1 : 0,
        dur,
        summary,
        summary,
        isErr ? 1 : 0,
        errMsg,
        isErr ? 1 : 0,
        isErr ? 1 : 0
      )
      .run();

    await db
      .prepare(
        `INSERT INTO automation_runs (service_key, status, duration_ms, trigger_type, summary, error_message, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(key, opts.status, dur, opts.triggerType || 'cron', summary, errMsg, detailsJson)
      .run();

    // Keep table lean: prune runs older than 14 days
    await db.prepare("DELETE FROM automation_runs WHERE created_at < datetime('now', '-14 days')").run();
  } catch (e) {
    console.error(JSON.stringify({ event: 'automation_telemetry_error', serviceKey: key, error: String(e) }));
  }
}

async function runTrackedAutomation(
  env: AppEnv,
  serviceKey: string,
  triggerType: 'cron' | 'manual',
  fn: () => Promise<{ summary: string; details?: Record<string, unknown> }>
): Promise<{ ok: boolean; durationMs: number; summary?: string; error?: string; details?: Record<string, unknown> }> {
  const t0 = Date.now();
  try {
    const res = await fn();
    const durationMs = Date.now() - t0;
    await recordAutomationRun(env.DB, {
      serviceKey,
      status: 'success',
      durationMs,
      triggerType,
      summary: res.summary,
      details: res.details,
    });
    return { ok: true, durationMs, summary: res.summary, details: res.details };
  } catch (err) {
    const durationMs = Date.now() - t0;
    const error = String(err);
    await recordAutomationRun(env.DB, {
      serviceKey,
      status: 'error',
      durationMs,
      triggerType,
      errorMessage: error,
    });
    return { ok: false, durationMs, error };
  }
}

async function executeCloudflareAutomation(key: string, env: AppEnv, triggerType: 'cron' | 'manual') {
  if (key === 'cf-brevo-sync') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await syncBrevoEventsFromApi(env, { days: 3, maxEvents: 200 });
      return { summary: `Scanned ${r.fetched} events (${r.matchedEvents} matched, ${r.leadsUpdated} leads updated)`, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-outreach-send') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await runAutoSendBatch(env, { maxToSend: 20 });
      const msg = r.skipped ? `Skipped (${r.reason || 'disabled'})` : `Sent ${r.sentNow} (${r.campaign}: ${r.sentTodayAfter}/${r.dailyCap} today)`;
      return { summary: msg, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-spam-send') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await runSpamBuyerAutoSendBatch(env, { maxToSend: 4 });
      const msg = r.skipped ? `Skipped (${r.reason || 'disabled'})` : `Sent ${r.sentNow} spam-buyer offers (${r.sentTodayAfter}/${r.dailyCap} today)`;
      return { summary: msg, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-passthrough-reconcile') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await reconcilePassThroughCharges(env.DB, { autoInvoice: true, minDate: '2026-09-01' });
      return { summary: `Scanned ${r.scanned} txs (${r.invoicedItems} invoiced, ${r.createdInvoices} new invoices)`, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-recurring-invoices') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await generateRecurringDraftInvoices(env.DB);
      return { summary: `Generated ${r.created} recurring draft invoices`, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-day5-followup') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await runAutoFollowUpBatch(env, { maxToSend: 15, minDays: 5 });
      const r3 = await runTouch3EngagedFollowUpBatch(env, { maxToSend: 10, minDays: 5 });
      const sent = 'sentNow' in r ? Number(r.sentNow || 0) : 0;
      const sent3 = 'sentNow' in r3 ? Number(r3.sentNow || 0) : 0;
      const msg = 'skipped' in r && r.skipped ? `Skipped (${r.reason || 'disabled'})` : `Sent ${sent} Day-5 Touch-2 + ${sent3} Engaged Touch-3 follow-ups`;
      return { summary: msg, details: { touch2: r, touch3: r3 } as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-hot-opens-followup') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await runHotOpensFollowUpBatch(env, { maxToSend: 20, minHours: 24 });
      const sent = 'sentNow' in r ? Number(r.sentNow || 0) : 0;
      const msg = 'skipped' in r && r.skipped ? `Skipped (${r.reason || 'disabled'})` : `Sent ${sent} Tiered Hot-Opens follow-ups`;
      return { summary: msg, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-retire-cold-leads') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const r = await retireStaleNonResponders(env.DB, { minDays: 14 });
      return { summary: `Archived ${r.retired} cold non-responder leads`, details: r as unknown as Record<string, unknown> };
    });
  }
  if (key === 'cf-payment-audit') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const data = await computeVaultPaymentHealth(env.DB, 62, Date.now());
      const needsAlert = Boolean(data.needs_attention);
      let slackPosted = false;
      if (needsAlert && env.SLACK_WEBHOOK_URL?.trim()) {
        const lines: string[] = [
          `:credit_card: *BDG Weekly Registrar & Hosting Payment Alert* (\`${data.healthy_count}/${data.total_monitored}\` healthy, threshold \`<=62d\`)`,
        ];
        for (const a of data.accounts) {
          if (a.status === 'ok') continue;
          lines.push(`• *${a.client_name}* — \`${a.account_label}\` (\`${a.username}\`): \`${a.status}\`${a.furthest_expiry ? ` (exp ${a.furthest_expiry})` : ''}`);
        }
        lines.push(`Review in Cakeboot Vault: https://cakeboot.bootstrapdigitalgroup.com/vault`);
        const sRes = await fetch(env.SLACK_WEBHOOK_URL.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: lines.join('\n') }),
        });
        slackPosted = sRes.ok;
      }
      return {
        summary: `${data.healthy_count}/${data.total_monitored} monitored accounts healthy (${data.warning_count} warning, ${data.critical_count} critical)${slackPosted ? ' — Slack alerted' : ''}`,
        details: {
          healthy: data.healthy_count,
          total: data.total_monitored,
          warning: data.warning_count,
          critical: data.critical_count,
          unverified: data.unverified_count,
          slack_posted: slackPosted,
        },
      };
    });
  }
  if (key === 'cf-sites-health') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const { results } = await env.DB.prepare('SELECT id, domain FROM sites WHERE COALESCE(is_inactive, 0) = 0 ORDER BY domain ASC').all<{ id: number; domain: string }>();
      const sites = results || [];
      let up = 0;
      let down = 0;
      await Promise.all(
        sites.map(async (s) => {
          const dom = String(s.domain || '').trim();
          if (!dom) return;
          let status: 'up' | 'down' = 'down';
          for (const url of [`https://${dom}/`, `https://www.${dom}/`, `http://${dom}/`]) {
            try {
              const res = await fetch(url, {
                method: 'GET',
                redirect: 'follow',
                headers: { 'User-Agent': 'BDG-Hub-Monitor/2.0' },
                signal: AbortSignal.timeout(8000),
              });
              if ((res.status >= 200 && res.status < 400) || res.status === 401 || res.status === 403) {
                status = 'up';
                break;
              }
            } catch {
              continue;
            }
          }
          if (status === 'up') up++;
          else down++;
          await env.DB.prepare(
            "UPDATE sites SET uptime_status = ?, uptime_checks_total = COALESCE(uptime_checks_total, 0) + 1, uptime_checks_ok = COALESCE(uptime_checks_ok, 0) + CASE WHEN ? = 'up' THEN 1 ELSE 0 END, last_checked_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
          )
            .bind(status, status, s.id)
            .run();
        })
      );
      return {
        summary: `Checked ${sites.length} sites (${up} up, ${down} down)`,
        details: { checked: sites.length, up, down },
      };
    });
  }
  if (key === 'cf-watchdog') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const { results } = await env.DB.prepare(
        "SELECT * FROM automation_services WHERE enabled = 1 AND service_key != 'cf-watchdog'"
      ).all<Record<string, unknown>>();
      const nowMs = Date.now();
      const autoFixed: string[] = [];
      const stillFailing: Array<{ key: string; name: string; issue: string }> = [];
      let inlineRetriesUsed = 0;

      for (const s of results || []) {
        const svcKey = String(s.service_key || '');
        const svcName = String(s.name || svcKey);
        const status = String(s.status || 'unknown');
        const lastRun = String(s.last_run_at || '');
        const expMin = Number(s.expected_interval_min || 60);
        let ageMin: number | null = null;
        if (lastRun) {
          const parsed = Date.parse(lastRun.replace(' ', 'T') + (lastRun.endsWith('Z') ? '' : 'Z'));
          if (!Number.isNaN(parsed)) ageMin = Math.max(0, Math.round((nowMs - parsed) / 60000));
        }
        const isStale = ageMin !== null && ageMin > expMin * 1.5;
        const isFailing = status === 'failing';
        if (!isFailing && !isStale) continue;

        const issueDesc = isFailing
          ? `Failing (${Number(s.consecutive_failures || 1)}x): ${String(s.last_error || 'Error')}`
          : `Stale (${ageMin}m since last run, expected <= ${Math.round(expMin * 1.5)}m)`;

        // Auto first-pass fix: cap at 1 inline CF Worker retry per invocation & skip heavy fan-out jobs to stay under CF's 50-subrequest free limit
        const canRetryInline =
          svcKey.startsWith('cf-') &&
          svcKey !== 'cf-inbound-email-push' &&
          svcKey !== 'cf-sites-health' &&
          (triggerType === 'manual' || inlineRetriesUsed < 1);
        if (canRetryInline) {
          inlineRetriesUsed++;
          const retryRes = await executeCloudflareAutomation(svcKey, env, 'cron');
          if (retryRes && retryRes.ok) {
            autoFixed.push(`${svcKey} (${retryRes.summary || 'recovered'})`);
            continue;
          }
          stillFailing.push({
            key: svcKey,
            name: svcName,
            issue: retryRes?.error ? `Auto-retry failed: ${retryRes.error}` : issueDesc,
          });
        } else {
          stillFailing.push({ key: svcKey, name: svcName, issue: issueDesc });
        }
      }

      let slackAlerted = false;
      if (stillFailing.length > 0 && env.SLACK_WEBHOOK_URL?.trim()) {
        // 6-hour cooldown check via audit_logs
        const recentAlert = await env.DB.prepare(
          "SELECT id FROM audit_logs WHERE action = 'watchdog.slack_alert' AND created_at >= datetime('now', '-6 hours') LIMIT 1"
        ).first();
        if (!recentAlert || triggerType === 'manual') {
          const lines = [
            `:rotating_light: *BDG Automation Watchdog — ${stillFailing.length} service(s) need attention*`,
            ...stillFailing.map((x) => `• *${x.name}* (\`${x.key}\`): ${x.issue}`),
            ...(autoFixed.length ? [`\n:white_check_mark: Auto-fixed on 1st retry: ${autoFixed.join(', ')}`] : []),
            `Inspect: https://cakeboot.bootstrapdigitalgroup.com/automations`,
          ];
          const sRes = await fetch(env.SLACK_WEBHOOK_URL.trim(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: lines.join('\n') }),
          });
          slackAlerted = sRes.ok;
          if (slackAlerted) {
            await logAudit(env.DB, new Request('https://internal/cron'), env, {
              actor: 'cron',
              role: 'system',
              action: 'watchdog.slack_alert',
              target: stillFailing.map((x) => x.key).join(','),
              details: `${stillFailing.length} failing/stale`,
            });
          }
        }
      }

      return {
        summary: `Checked ${(results || []).length} services: ${autoFixed.length} auto-fixed, ${stillFailing.length} still needing attention${slackAlerted ? ' (Slack alerted)' : ''}`,
        details: { checked: (results || []).length, auto_fixed: autoFixed, still_failing: stillFailing, slack_alerted: slackAlerted },
      };
    });
  }
  if (key === 'cf-monthly-digest') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const year = new Date().toISOString().slice(0, 4);
      const [fin, inv, unbilled, leads] = await Promise.all([
        env.DB.prepare(
          "SELECT ROUND(COALESCE(SUM(CASE WHEN type='revenue' THEN amount ELSE 0 END),0),2) as rev, ROUND(COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0),2) as exp FROM transactions WHERE tx_date LIKE ?"
        )
          .bind(`${year}-%`)
          .first<{ rev: number; exp: number }>(),
        env.DB.prepare(
          "SELECT COUNT(*) as open_cnt, ROUND(COALESCE(SUM(payable_amount),0),2) as open_amt FROM invoices WHERE is_deleted=0 AND status IN ('unpaid','closed','invoiced')"
        ).first<{ open_cnt: number; open_amt: number }>(),
        env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM transactions WHERE is_billable=1 AND billed_invoice_id IS NULL'
        ).first<{ cnt: number }>(),
        env.DB.prepare(
          "SELECT SUM(CASE WHEN status='replied' THEN 1 ELSE 0 END) as replied, SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) as won, SUM(CASE WHEN status='qualified' THEN 1 ELSE 0 END) as qualified FROM leads"
        ).first<{ replied: number; won: number; qualified: number }>(),
      ]);
      const rev = Number(fin?.rev || 0);
      const exp = Number(fin?.exp || 0);
      const net = Number((rev - exp).toFixed(2));
      const openCnt = Number(inv?.open_cnt || 0);
      const openAmt = Number(inv?.open_amt || 0);
      const unbilledCnt = Number(unbilled?.cnt || 0);
      const msg = [
        `:bar_chart: *BDG Monthly Executive Digest (${year} YTD)*`,
        `• *Revenue:* $${rev.toLocaleString()} | *Expenses:* $${exp.toLocaleString()} | *Net:* $${net.toLocaleString()}`,
        `• *Open Invoices:* ${openCnt} ($${openAmt.toLocaleString()}) | *Unbilled Pass-Throughs:* ${unbilledCnt}`,
        `• *Leads:* ${leads?.qualified || 0} qualified · ${leads?.replied || 0} replied · ${leads?.won || 0} won`,
        `Open Hub: https://cakeboot.bootstrapdigitalgroup.com/overview`,
      ].join('\n');

      let slackPosted = false;
      // Only post financial digest to dedicated private webhook (never #general)
      if (env.SLACK_FINANCE_WEBHOOK_URL?.trim()) {
        const sRes = await fetch(env.SLACK_FINANCE_WEBHOOK_URL.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg }),
        });
        slackPosted = sRes.ok;
      }
      return {
        summary: `YTD Rev $${rev} | Exp $${exp} | Net $${net} | Open ${openCnt}${slackPosted ? ' (posted to private Slack)' : ' (set SLACK_FINANCE_WEBHOOK_URL for private Slack)'}`,
        details: { year, revenue: rev, expenses: exp, net, open_invoices: openCnt, open_amount: openAmt, unbilled_passthroughs: unbilledCnt, slack_posted: slackPosted },
      };
    });
  }

  if (key === 'cf-growth-advisor') {
    return runTrackedAutomation(env, key, triggerType, async () => {
      const year = new Date().toISOString().slice(0, 4);
      const dayIdx = Math.floor(Date.now() / 86400000);
      const quotes = [
        'Small daily outreach compounds into recurring retainers — keep the flywheel spinning!',
        'Every warm open is a business owner already thinking about their website — follow up while you are top of mind.',
        'Automate the routine, focus your energy on relationships and high-margin SaaS & retainer growth.',
        'Consistency beats intensity: 15 targeted pitches a day builds an unstoppable pipeline.',
        'Turn every client win into a repeatable productized offer on Cakeboot v2.0.',
        'Cashflow clarity + proactive follow-up = predictable agency growth.',
        'One great dealership or SaaS customer this week pays for your entire cloud stack for years.',
      ];
      const motivation = quotes[dayIdx % quotes.length];

      const [closedInv, unconfirmedPt, leadStats, hotOpensRes, saasLeads, downSites, roiRes, expanderRunsRes] = await Promise.all([
        env.DB.prepare(
          "SELECT COUNT(*) as closed_cnt, ROUND(COALESCE(SUM(payable_amount),0),2) as closed_amt FROM invoices WHERE is_deleted=0 AND status = 'closed'"
        ).first<{ closed_cnt: number; closed_amt: number }>(),
        env.DB.prepare(
          'SELECT COUNT(*) as cnt FROM transactions WHERE is_billable=1 AND billed_invoice_id IS NULL AND COALESCE(pass_through_verified, 0) = 0'
        ).first<{ cnt: number }>(),
        env.DB.prepare(
          `SELECT
             SUM(CASE WHEN status='qualified' THEN 1 ELSE 0 END) as qualified,
             SUM(CASE WHEN status='replied' THEN 1 ELSE 0 END) as replied,
             SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) as won,
             SUM(CASE WHEN sent_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) as sent_7d
           FROM leads`
        ).first<{ qualified: number; replied: number; won: number; sent_7d: number }>(),
        env.DB.prepare(
          `SELECT l.id, l.company_name, l.city, l.contact_email, l.root_domain,
             (SELECT COUNT(*) FROM brevo_events be WHERE be.lead_id = l.id AND be.event_type IN ('opened','proxy_opened','clicked')) AS opens
           FROM leads l
           WHERE l.status NOT IN ('replied','won','do_not_contact','archived')
             AND (l.clicked_at IS NOT NULL OR l.brevo_status='clicked' OR (SELECT COUNT(*) FROM brevo_events be WHERE be.lead_id = l.id AND be.event_type IN ('opened','proxy_opened','clicked')) >= 2)
           ORDER BY opens DESC, l.id DESC
           LIMIT 5`
        ).all<{ id: number; company_name: string; city: string; contact_email: string; root_domain: string; opens: number }>(),
        env.DB.prepare("SELECT COUNT(*) as cnt FROM leads WHERE campaign = 'cakeboot-saas-trial'").first<{ cnt: number }>(),
        env.DB.prepare("SELECT COUNT(*) as cnt FROM sites WHERE uptime_status='down' AND COALESCE(is_inactive, 0) = 0").first<{ cnt: number }>(),
        env.DB.prepare(
          `SELECT
             campaign,
             SUM(CASE WHEN status='qualified' AND COALESCE(contact_email,'') != '' AND COALESCE(mx_valid,0)=1 THEN 1 ELSE 0 END) AS email_ready,
             SUM(CASE WHEN status='sent' OR sent_at IS NOT NULL THEN 1 ELSE 0 END) AS sent,
             SUM(CASE WHEN opened_at IS NOT NULL AND opened_at != '' THEN 1 ELSE 0 END) AS opened,
             SUM(CASE WHEN clicked_at IS NOT NULL AND clicked_at != '' THEN 1 ELSE 0 END) AS clicked,
             SUM(CASE WHEN replied_at IS NOT NULL AND replied_at != '' THEN 1 ELSE 0 END) AS replied,
             SUM(CASE WHEN brevo_status IN ('hard_bounce','invalid') OR bounce_type='hard' THEN 1 ELSE 0 END) AS hard_bounce
           FROM leads
           WHERE campaign IN ('bdg-usa-heartland','bdg-us-industrial','bdg-local')
           GROUP BY campaign`
        ).all<{ campaign: string; email_ready: number; sent: number; opened: number; clicked: number; replied: number; hard_bounce: number }>(),
        env.DB.prepare(
          `SELECT summary FROM automation_runs
           WHERE service_key = 'pi-source-expander' AND created_at >= datetime('now', '-24 hours')
           ORDER BY id DESC LIMIT 30`
        ).all<{ summary: string }>().catch(() => ({ results: [] as Array<{ summary: string }> })),
      ]);

      const roiOrder = ['bdg-usa-heartland', 'bdg-us-industrial', 'bdg-local'];
      const roiMap = new Map((roiRes.results || []).map((r) => [r.campaign, r]));
      const roiRows = roiOrder.map((c) => roiMap.get(c) || { campaign: c, email_ready: 0, sent: 0, opened: 0, clicked: 0, replied: 0, hard_bounce: 0 });
      const totalEmailReady = roiRows.reduce((acc, r) => acc + Number(r.email_ready || 0), 0);
      const runwayDays = Number((totalEmailReady / 235).toFixed(1));
      const braveTrigger = totalEmailReady < 470
        ? `*EVALUATE $5/mo* (${totalEmailReady} ready ≈ ${runwayDays}d runway < 2d target @ 235/day)`
        : `*HOLD $0/mo* (${totalEmailReady} ready ≈ ${runwayDays}d runway @ 235/day)`;
      const fmtPct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '0%');
      const roiLines = roiRows.map((r) => {
        const s = Number(r.sent || 0);
        const rdy = Number(r.email_ready || 0);
        if (s === 0) return `  • \`${r.campaign}\`: *${rdy}* ready · 0 sent yet`;
        return `  • \`${r.campaign}\`: *${rdy}* ready · *${s}* sent · *${fmtPct(Number(r.opened || 0), s)}* open · *${fmtPct(Number(r.clicked || 0), s)}* click · *${Number(r.replied || 0)}* repl · *${fmtPct(Number(r.hard_bounce || 0), s)}* bounce`;
      });

      // Opportunities & Waste Detector (flags unused capacity, 0-yield/402 sources, expiring quotas, & top campaigns)
      const [capRows, leadSvcRows, activeCapRow] = await Promise.all([
        env.DB.prepare("SELECT metric_key, used_value, limit_value, pct FROM capacity_metrics WHERE metric_key IN ('brave_bdg_monthly','brave_scr_monthly') OR metric_key LIKE 'd1_reads_%' ORDER BY updated_at DESC LIMIT 6")
          .all<{ metric_key: string; used_value: number; limit_value: number; pct: number }>()
          .catch(() => ({ results: [] })),
        env.DB.prepare("SELECT service_key, last_summary, status FROM automation_services WHERE runtime = 'bootpie_cron' AND category = 'leads'")
          .all<{ service_key: string; last_summary: string; status: string }>()
          .catch(() => ({ results: [] })),
        env.DB.prepare("SELECT COALESCE(SUM(daily_cap), 0) AS cap FROM lead_campaigns WHERE campaign_type = 'outbound_leads' AND status = 'active'")
          .first<{ cap: number }>()
          .catch(() => ({ cap: 235 })),
      ]);
      const opportunities: string[] = [];
      const totalSent = roiRows.reduce((a, r) => a + Number(r.sent || 0), 0);
      const totalHardB = roiRows.reduce((a, r) => a + Number(r.hard_bounce || 0), 0);
      const hbRate = totalSent > 0 ? totalHardB / totalSent : 0;
      const curOutCap = Number(activeCapRow?.cap || 235);
      if (curOutCap < 235 && totalEmailReady >= curOutCap * 2 && hbRate < 0.02) {
        opportunities.push(`  • *Unused Brevo headroom:* *${totalEmailReady}* ready queue & *${(hbRate * 100).toFixed(1)}%* hard bounce — safe to raise outbound cap from \`${curOutCap}\` toward \`235\` (285 total w/ spam + follow-up).`);
      }
      if (totalEmailReady < 400) {
        opportunities.push(`  • *Low queue runway:* *${totalEmailReady}* email-ready leads (~${runwayDays}d) — boost OSM metro sweeps or check Brave.`);
      }
      const winner = roiRows
        .filter((r) => Number(r.sent || 0) >= 10)
        .sort((a, b) => ((Number(b.replied || 0) * 5 + Number(b.opened || 0)) / Number(b.sent)) - ((Number(a.replied || 0) * 5 + Number(a.opened || 0)) / Number(a.sent)))[0];
      if (winner) {
        const ws = Number(winner.sent || 0);
        opportunities.push(`  • *Top campaign:* \`${winner.campaign}\` (*${fmtPct(Number(winner.opened || 0), ws)}* open, *${Number(winner.replied || 0)}* repl) — prioritize queue share.`);
      }
      for (const sv of leadSvcRows.results || []) {
        const ls = String(sv.last_summary || '');
        if (/402|Payment Required/i.test(ls)) {
          opportunities.push(`  • *Blocked API key:* \`${sv.service_key}\` hit \`HTTP 402\` — add billing or wait for monthly reset.`);
        } else if (/Audited=0|0 audited/i.test(ls) && sv.service_key !== 'pi-deep-crawl-enricher') {
          opportunities.push(`  • *Zero-yield source:* \`${sv.service_key}\` returned \`0 audited\` — rotate metros/categories.`);
        }
      }
      const nowD = new Date();
      const daysLeftMo = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() + 1, 0)).getUTCDate() - nowD.getUTCDate();
      for (const cp of capRows.results || []) {
        if (cp.metric_key.startsWith('brave_') && daysLeftMo <= 7 && Number(cp.pct || 0) < 50) {
          opportunities.push(`  • *Expiring quota:* \`${cp.metric_key}\` at *${cp.pct}%* with *${daysLeftMo}d* left before reset.`);
        }
        if (cp.metric_key.startsWith('d1_reads_') && Number(cp.pct || 0) >= 80) {
          opportunities.push(`  • *D1 read watch:* \`${cp.metric_key}\` hit *${cp.pct}%* (*${Number(cp.used_value || 0).toLocaleString()}*/5M).`);
        }
      }
      const oppLines = opportunities.length ? opportunities : ['  • All sources, quotas, and send caps look well-balanced!'];

      const closedCnt = Number(closedInv?.closed_cnt || 0);
      const closedAmt = Number(closedInv?.closed_amt || 0);
      const unconfirmedPtCnt = Number(unconfirmedPt?.cnt || 0);
      const hotOpens = hotOpensRes.results || [];
      const qualCnt = Number(leadStats?.qualified || 0);
      const repliedCnt = Number(leadStats?.replied || 0);
      const sent7d = Number(leadStats?.sent_7d || 0);
      const saasCnt = Number(saasLeads?.cnt || 0);
      const downCnt = Number(downSites?.cnt || 0);

      // 24h Source & Query Expander rollup
      const expRows = expanderRunsRes.results || [];
      let expProbed = 0;
      let expQual = 0;
      let expBanked = 0;
      let expBankTotal = 0;
      for (const er of expRows) {
        const sm = String(er.summary || '');
        const mp = sm.match(/Probed\s+(\d+)/i);
        const mq = sm.match(/\+(\d+)\s+qualified/i);
        const mb = sm.match(/\+(\d+)\s+banked\s+\((\d+)\s+in Pi 5 bank\)/i);
        if (mp) expProbed += Number(mp[1]);
        if (mq) expQual += Number(mq[1]);
        if (mb) {
          expBanked += Number(mb[1]);
          if (!expBankTotal) expBankTotal = Number(mb[2]);
        }
      }
      const expLine = expRows.length
        ? `• Source Expander (24h): *${expRows.length}* runs · *${expProbed}* probed · *+${expQual}* qualified · *+${expBanked}* banked (*${expBankTotal}* in Pi 5 bank)`
        : `• Source Expander (24h): No runs logged`;

      const actions: string[] = [];
      if (repliedCnt > 0) actions.push(`*Reply to ${repliedCnt} warm lead response(s)* in Leads & Outreach — fastest path to closed revenue.`);
      if (hotOpens.length > 0) actions.push(`*Follow up with ${hotOpens.length} Hot Open(s)* (opened your pitch 2+ times without replying — send a 2-line personal check-in or call).`);
      if (closedCnt > 0) actions.push(`*Send ${closedCnt} closed invoice(s) ($${closedAmt.toLocaleString()})* ready for customer delivery.`);
      if (unconfirmedPtCnt > 0 && actions.length < 3) actions.push(`*Validate & assign ${unconfirmedPtCnt} unconfirmed pass-through charge(s)* to a customer or BDG.`);
      if (qualCnt > 0 && actions.length < 3) actions.push(`*Review ${qualCnt} qualified lead(s)* in the queue (sent ${sent7d} in the last 7d).`);
      if (actions.length < 3) actions.push(`*Promote Cakeboot v2.0 30-day trials* (\`try.cakeboot.com\`) — ${saasCnt} trial lead(s) captured so far.`);

      const hotLines = hotOpens.length
        ? hotOpens.map((h) => `  • *${h.company_name || h.root_domain}*${h.city ? ` (${h.city})` : ''} — ${h.opens} opens (${h.contact_email || h.root_domain})`).join('\n')
        : '  • None right now — keep outreach flowing!';

      const msg = [
        `:sunrise: *Good Morning Chris — BDG Daily Growth & Revenue Briefing*`,
        `_${motivation}_`,
        ``,
        `*1. Actionable Billing (${year})*`,
        `• Closed Invoices (ready to send): *${closedCnt}* ($${closedAmt.toLocaleString()}) | Unconfirmed Pass-Throughs: *${unconfirmedPtCnt}*`,
        ``,
        `*2. :fire: Hot Opens (2+ Opens / Clicked, No Reply Yet)*`,
        hotLines,
        ``,
        `*3. Pipeline, SaaS & Ops Pulse*`,
        `• Leads: *${qualCnt}* qualified · *${sent7d}* sent (7d) · *${repliedCnt}* replied · *${saasCnt}* Cakeboot SaaS trial leads`,
        expLine,
        `• Sites: *${downCnt === 0 ? 'All monitored sites healthy' : downCnt + ' site(s) flagged down'}*`,
        ``,
        `*4. Experiment ROI Scoreboard (Brave Spend Gate)*`,
        ...roiLines,
        `• Brave Gate: ${braveTrigger}`,
        ``,
        `*5. :mag: Opportunities & Waste Detector*`,
        ...oppLines,
        ``,
        `*Today's Top 3 Revenue Moves*`,
        ...actions.slice(0, 3).map((a, i) => `${i + 1}. ${a}`),
        ``,
        `Open Hot Opens: https://cakeboot.bootstrapdigitalgroup.com/leads | Automations: https://cakeboot.bootstrapdigitalgroup.com/automations`,
      ].join('\n');

      let slackPosted = false;
      if (env.SLACK_FINANCE_WEBHOOK_URL?.trim()) {
        const sRes = await fetch(env.SLACK_FINANCE_WEBHOOK_URL.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg }),
        });
        slackPosted = sRes.ok;
      }
      return {
        summary: `Daily 7 AM briefing: ${hotOpens.length} hot opens, ${closedCnt} closed inv ($${closedAmt}), ${unconfirmedPtCnt} unconfirmed PT, ${totalEmailReady} email-ready (${runwayDays}d)${slackPosted ? ' -> #bdg-private' : ''}`,
        details: { closed_invoices: closedCnt, closed_amount: closedAmt, unconfirmed_passthroughs: unconfirmedPtCnt, hot_opens: hotOpens.length, qualified: qualCnt, email_ready: totalEmailReady, runway_days: runwayDays, expander_runs_24h: expRows.length, roi_scoreboard: roiRows, slack_posted: slackPosted },
      };
    });
  }
  return null;
}

function unwrapSrsEmail(raw: string): string {
  const s = String(raw || '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  if (at <= 0) return s;
  const local = s.slice(0, at);
  // SRS0=<hash>=<timestamp>=<orig_domain>=<orig_local>@<forward_domain>
  const m0 = local.match(/^srs0=[^=]+=[^=]+=([^=]+)=(.+)$/);
  if (m0 && m0[1] && m0[2]) return `${m0[2]}@${m0[1]}`;
  // SRS1=<hash>=<orig_fwd>=<hash2>=<tt>=<orig_domain>=<orig_local>@<forward_domain>
  const m1 = local.match(/^srs1=.*=([^=]+)=(.+)$/);
  if (m1 && m1[1] && m1[2] && m1[1].includes('.')) return `${m1[2]}@${m1[1]}`;
  return s;
}

app.post('/api/webhooks/inbound-email', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const t0 = Date.now();
  const b = await c.req.json<Record<string, unknown>>();
  const rawFrom = String(b.from || '').trim().toLowerCase();
  const from = unwrapSrsEmail(rawFrom);
  const subject = String(b.subject || '').trim();
  const text = String(b.text || b.body || '').trim();
  const snippet = (subject ? `${subject} — ` : '') + text.slice(0, 260);
  if (!from) return c.json({ error: 'from email is required' }, 400);

  // 0. Real-time Square / PayPal / Zelle $10 Lead Pack payment receipt auto-fulfillment
  const isPaymentReceiptSender = /(@squareup\.com|@messaging\.squareup\.com|@paypal\.com|@mail\.paypal\.com|zelle|citibank|mercury|relay)/i.test(from + ' ' + subject);
  if (isPaymentReceiptSender) {
    const combinedPay = `${subject}\n${text}`;
    const amtM = combinedPay.match(/\$\s*(10(?:\.00)?|50(?:\.00)?|125(?:\.00)?|149(?:\.00)?)\b/);
    const isIncomingPay = /(received|you got paid|payment of|paid you|sent you|order|receipt|payment link|completed)/i.test(combinedPay);
    if (amtM && isIncomingPay) {
      const amtVal = Number(amtM[1]);
      // Extract buyer email from body (skip our own & payment provider emails)
      const allEmails = (combinedPay.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])
        .map((e) => e.toLowerCase())
        .filter((e) => !/(bootstrapdigitalgroup\.com|squareup\.com|paypal\.com|brevo\.com|citi\.com|citibank\.com|zellepay\.com|noreply|no-reply|donotreply|support@|service@)/i.test(e));
      const buyerEmail = allEmails[0] || '';
      if (buyerEmail) {
        const paySource = /square/i.test(from + ' ' + subject)
          ? 'square'
          : /paypal/i.test(from + ' ' + subject)
            ? 'paypal'
            : 'zelle';
        const extId = `rcpt-${paySource}-${amtVal}-${buyerEmail}-${new Date().toISOString().slice(0, 10)}`;
        const fulfill = await fulfillLeadPackSale(c.env, {
          buyerEmail,
          amount: amtVal,
          paymentSource: paySource,
          externalSourceId: extId,
        });
        await recordAutomationRun(c.env.DB, {
          serviceKey: 'cf-inbound-email-push',
          status: fulfill.ok ? 'ok' : 'error',
          durationMs: Date.now() - t0,
          summary: `lead_pack_sale (${paySource} $${amtVal}): ${buyerEmail} -> ${fulfill.email_delivered ? 'CSV delivered' : fulfill.duplicate ? 'duplicate' : 'logged'}`,
        });
        return c.json({ ok: true, action: 'lead_pack_sale', fulfill });
      }
    }
  }

  const isOptOut = /\b(unsubscribe|opt[\s-]?out|remove\s+me|stop\s+emailing|do\s+not\s+contact|take\s+me\s+off)\b/i.test(text + ' ' + subject);
  const matchedLead = await c.env.DB.prepare(
    `SELECT id, company_name, root_domain, status, issues_json FROM leads WHERE LOWER(TRIM(contact_email)) = ? ORDER BY sent_at DESC, id DESC LIMIT 1`
  )
    .bind(from)
    .first<{ id: number; company_name: string; root_domain: string; status: string; issues_json: string }>();

  let action = 'unmatched';
  let matchedBuyerId: number | null = null;
  let aiSentiment: string | undefined;
  if (matchedLead) {
    const triage = await triageInboundReplyWithAI(c.env, {
      kind: 'lead',
      from,
      subject,
      text,
      companyName: String(matchedLead.company_name || ''),
      rootDomain: matchedLead.root_domain,
      issuesJson: String(matchedLead.issues_json || '[]'),
    });
    aiSentiment = triage.sentiment;
    if ((isOptOut || triage.sentiment === 'opt_out') && matchedLead.status !== 'won') {
      await recordLeadOptOut(c.env.DB, {
        leadId: matchedLead.id,
        email: from,
        rootDomain: matchedLead.root_domain,
        source: 'reply',
        reason: triage.summary || snippet.slice(0, 240) || 'Replied with opt-out request',
      });
      action = 'lead_opt_out';
    } else if (!triage.is_real) {
      action = `ai_filtered_${triage.sentiment}`;
    } else {
      const tagged = `[AI: ${triage.sentiment.charAt(0).toUpperCase() + triage.sentiment.slice(1)}] ${triage.summary || snippet}`.slice(0, 500);
      const aiSubj = subject ? (subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`) : `Re: Quick note on ${matchedLead.root_domain}`;
      await c.env.DB.prepare(
        `UPDATE leads SET status = CASE WHEN status IN ('won', 'do_not_contact') THEN status ELSE 'replied' END,
           replied_at = COALESCE(replied_at, datetime('now')),
           reply_snippet = CASE WHEN ? != '' THEN ? ELSE reply_snippet END,
           ai_reply_subject = CASE WHEN ? != '' THEN ? ELSE ai_reply_subject END,
           ai_reply_draft = CASE WHEN ? != '' THEN ? ELSE ai_reply_draft END,
           ai_reply_sentiment = ?,
           ai_reply_confidence = ?,
           ai_reply_status = CASE WHEN ? != '' THEN 'ready' ELSE ai_reply_status END,
           draft_subject = CASE WHEN ? != '' THEN ? ELSE draft_subject END,
           draft_body = CASE WHEN ? != '' THEN ? ELSE draft_body END,
           updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(
          tagged,
          tagged,
          triage.reply_draft,
          aiSubj,
          triage.reply_draft,
          triage.reply_draft,
          triage.sentiment,
          triage.confidence,
          triage.reply_draft,
          triage.reply_draft,
          aiSubj,
          triage.reply_draft,
          triage.reply_draft,
          matchedLead.id
        )
        .run();
      await c.env.DB.prepare(
        `INSERT INTO lead_outreach_attempts (lead_id, campaign, root_domain, to_email, from_email, subject, is_test_mode, delivery_status, direction, body_text)
         VALUES (?, 'inbound', ?, ?, ?, ?, 0, 'replied', 'inbound', ?)`
      )
        .bind(matchedLead.id, matchedLead.root_domain, from, from, subject || 'Inbound Reply', text.slice(0, 4000))
        .run()
        .catch(() => {});
      _dashActivityCache = null;
      action = `lead_replied:${triage.sentiment}(${triage.confidence}%)`;
    }
  } else {
    const matchedBuyer = await c.env.DB.prepare(
      `SELECT id, sender_domain, status FROM spam_prospects WHERE LOWER(TRIM(sender_email)) = ? LIMIT 1`
    )
      .bind(from)
      .first<{ id: number; sender_domain: string; status: string }>();
    if (matchedBuyer) {
      matchedBuyerId = matchedBuyer.id;
      const triage = await triageInboundReplyWithAI(c.env, { kind: 'buyer', from, subject, text });
      aiSentiment = triage.sentiment;
      if ((isOptOut || triage.sentiment === 'opt_out') && matchedBuyer.status !== 'customer') {
        await recordLeadOptOut(c.env.DB, {
          email: from,
          rootDomain: matchedBuyer.sender_domain,
          source: 'reply',
          reason: triage.summary || snippet.slice(0, 240) || 'Spam buyer replied with opt-out',
        });
        action = 'buyer_opt_out';
      } else if (!triage.is_real) {
        await c.env.DB.prepare(
          `UPDATE spam_prospects SET status = CASE WHEN status = 'customer' THEN status ELSE 'ignored_scam' END,
             reply_snippet = ?, updated_at = datetime('now') WHERE id = ?`
        )
          .bind(`[AI: ${triage.sentiment}] ${triage.summary || snippet}`.slice(0, 500), matchedBuyer.id)
          .run();
        _monetizeOverviewCache = null;
        action = `ai_filtered_${triage.sentiment}`;
      } else {
        const tagged = `[AI: ${triage.sentiment.charAt(0).toUpperCase() + triage.sentiment.slice(1)}] ${triage.summary || snippet}`.slice(0, 500);
        await c.env.DB.prepare(
          `UPDATE spam_prospects SET status = CASE WHEN status IN ('customer', 'do_not_contact') THEN status ELSE 'replied' END,
             replied_at = COALESCE(replied_at, datetime('now')),
             reply_snippet = CASE WHEN ? != '' THEN ? ELSE reply_snippet END,
             updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(tagged, tagged, matchedBuyer.id)
          .run();
        _monetizeOverviewCache = null;
        _dashActivityCache = null;
        action = `buyer_replied:${triage.sentiment}`;
      }
    }
  }

  const prettyAction =
    action === 'unmatched'
      ? `Non-lead inbound (${from})`
      : action === 'lead_opt_out'
        ? `Lead opt-out processed (${from})`
        : action === 'buyer_opt_out'
          ? `Buyer opt-out processed (${from})`
          : action.startsWith('ai_filtered_')
            ? `Filtered ${action.replace('ai_filtered_', '')} (${from})`
            : action.startsWith('lead_replied:')
              ? `Lead reply → ${matchedLead?.root_domain || from} (${aiSentiment || 'triaged'})`
              : action.startsWith('buyer_replied:')
                ? `Buyer reply (${aiSentiment || 'triaged'}) from ${from}`
                : `${action}: ${from}`;

  await recordAutomationRun(c.env.DB, {
    serviceKey: 'cf-inbound-email-push',
    name: 'Inbound Email Push Router',
    runtime: 'cloudflare_email',
    category: 'inbox',
    schedule: 'Real-time Push',
    expectedIntervalMin: 1440,
    status: 'success',
    durationMs: Date.now() - t0,
    triggerType: 'email',
    summary: prettyAction,
    details: { from, raw_from: rawFrom !== from ? rawFrom : undefined, subject: subject.slice(0, 120), action, ai_sentiment: aiSentiment, lead_id: matchedLead?.id ?? null, buyer_id: matchedBuyerId },
  });
  return c.json({ ok: true, action, ai_sentiment: aiSentiment, from, lead_id: matchedLead?.id ?? null, buyer_id: matchedBuyerId });
});

app.get('/api/automations', async (c) => {
  const filterKey = (c.req.query('service_key') || '').trim();
  const filterStatus = (c.req.query('status') || '').trim();
  const summaryOnly = c.req.query('summary_only') === '1';
  const limit = Math.min(200, Math.max(10, Number(c.req.query('limit') || 100)));

  if (!summaryOnly && !filterKey && !filterStatus && limit === 100 && _automationsCache && Date.now() - _automationsCache.ts < 30_000) {
    return c.json(_automationsCache.payload);
  }

  if (summaryOnly) {
    const svcRes = await c.env.DB.prepare('SELECT * FROM automation_services ORDER BY runtime ASC, category ASC, name ASC').all<Record<string, unknown>>();
    const nowMs = Date.now();
    const services = (svcRes.results || []).map((s) => {
      const lastRunAt = String(s.last_run_at || '');
      const expMin = Number(s.expected_interval_min || 60);
      let ageMin: number | null = null;
      if (lastRunAt) {
        const parsed = Date.parse(lastRunAt.replace(' ', 'T') + (lastRunAt.endsWith('Z') ? '' : 'Z'));
        if (!Number.isNaN(parsed)) ageMin = Math.max(0, Math.round((nowMs - parsed) / 60000));
      }
      let healthState = String(s.status || 'unknown');
      if (healthState !== 'failing' && ageMin !== null && ageMin > expMin * 1.5) {
        healthState = 'stale';
      }
      return { ...s, health_state: healthState, age_min: ageMin };
    });
    const healthyCount = services.filter((s) => s.health_state === 'healthy').length;
    const failingCount = services.filter((s) => s.health_state === 'failing').length;
    const staleCount = services.filter((s) => s.health_state === 'stale').length;
    return c.json({
      kpis: {
        totalServices: services.length,
        healthyCount,
        failingCount,
        staleCount,
        runs24h: 0,
        errors24h: 0,
        failureRate24h: 0,
      },
      services,
      runs: [],
      summaryOnly: true,
      updatedAt: new Date().toISOString(),
    });
  }

  const [svcRes, stats24Res, stats7dRes, campRes, campSentRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM automation_services ORDER BY runtime ASC, category ASC, name ASC').all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT service_key,
              COUNT(*) as runs_24h,
              SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as errors_24h,
              ROUND(AVG(duration_ms), 0) as avg_ms_24h
       FROM automation_runs
       WHERE created_at >= datetime('now', '-24 hours')
       GROUP BY service_key`
    ).all<{ service_key: string; runs_24h: number; errors_24h: number; avg_ms_24h: number }>(),
    c.env.DB.prepare(
      `SELECT service_key,
              COUNT(*) as runs_7d,
              SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) as errors_7d
       FROM automation_runs
       WHERE created_at >= datetime('now', '-7 days')
       GROUP BY service_key`
    ).all<{ service_key: string; runs_7d: number; errors_7d: number }>(),
    c.env.DB.prepare(`SELECT slug, name, status, daily_cap FROM lead_campaigns`).all<{ slug: string; name: string; status: string; daily_cap: number }>(),
    c.env.DB.prepare(
      `SELECT campaign, COUNT(*) AS sent_today
       FROM lead_outreach_attempts
       WHERE direction = 'outbound' AND is_test_mode = 0
         AND sent_at >= datetime('now', '-8 hours', 'start of day', '+8 hours')
       GROUP BY campaign`
    ).all<{ campaign: string; sent_today: number }>(),
  ]);

  let runsSql = 'SELECT r.*, s.name as service_name, s.runtime FROM automation_runs r LEFT JOIN automation_services s ON s.service_key = r.service_key WHERE 1=1';
  const binds: unknown[] = [];
  if (filterKey) {
    runsSql += ' AND r.service_key = ?';
    binds.push(filterKey);
  }
  if (filterStatus) {
    runsSql += ' AND r.status = ?';
    binds.push(filterStatus);
  }
  runsSql += ' ORDER BY r.id DESC LIMIT ?';
  binds.push(limit);
  const runsRes = await c.env.DB.prepare(runsSql).bind(...binds).all<Record<string, unknown>>();

  const map24 = new Map((stats24Res.results || []).map((r) => [r.service_key, r]));
  const map7d = new Map((stats7dRes.results || []).map((r) => [r.service_key, r]));
  const nowMs = Date.now();

  const services = (svcRes.results || []).map((s) => {
    const key = String(s.service_key || '');
    const st24 = map24.get(key);
    const st7d = map7d.get(key);
    const lastRunAt = String(s.last_run_at || '');
    const expMin = Number(s.expected_interval_min || 60);
    let ageMin: number | null = null;
    if (lastRunAt) {
      const parsed = Date.parse(lastRunAt.replace(' ', 'T') + (lastRunAt.endsWith('Z') ? '' : 'Z'));
      if (!Number.isNaN(parsed)) ageMin = Math.max(0, Math.round((nowMs - parsed) / 60000));
    }
    let healthState = String(s.status || 'unknown');
    if (healthState !== 'failing' && ageMin !== null && ageMin > expMin * 1.5) {
      healthState = 'stale';
    }
    const runs24h = Number(st24?.runs_24h || 0);
    const errors24h = Number(st24?.errors_24h || 0);
    const runs7d = Number(st7d?.runs_7d || 0);
    const errors7d = Number(st7d?.errors_7d || 0);
    return {
      ...s,
      health_state: healthState,
      age_min: ageMin,
      runs_24h: runs24h,
      errors_24h: errors24h,
      failure_rate_24h: runs24h > 0 ? Number(((errors24h / runs24h) * 100).toFixed(1)) : 0,
      avg_ms_24h: Number(st24?.avg_ms_24h || s.last_duration_ms || 0),
      runs_7d: runs7d,
      errors_7d: errors7d,
      failure_rate_7d: runs7d > 0 ? Number(((errors7d / runs7d) * 100).toFixed(1)) : 0,
    };
  });

  const total24h = services.reduce((acc, s) => acc + s.runs_24h, 0);
  const errors24h = services.reduce((acc, s) => acc + s.errors_24h, 0);
  const healthyCount = services.filter((s) => s.health_state === 'healthy').length;
  const failingCount = services.filter((s) => s.health_state === 'failing').length;
  const staleCount = services.filter((s) => s.health_state === 'stale').length;

  const sentByCamp = new Map((campSentRes.results || []).map((r) => [String(r.campaign || ''), Number(r.sent_today || 0)]));
  const campaignStats: Record<string, { name: string; status: string; daily_cap: number; sent_today: number }> = {};
  let totalCap = 0;
  let totalSentToday = 0;
  for (const camp of (campRes.results || [])) {
    const slug = String(camp.slug || '');
    const cap = Number(camp.daily_cap || 0);
    const sent = sentByCamp.get(slug) || 0;
    campaignStats[slug] = { name: String(camp.name || slug), status: String(camp.status || ''), daily_cap: cap, sent_today: sent };
    if (String(camp.status || '') === 'active') totalCap += cap;
    totalSentToday += sent;
  }
  campaignStats.__all__ = { name: 'All Active Campaigns', status: 'active', daily_cap: totalCap, sent_today: totalSentToday };

  const payload = {
    kpis: {
      totalServices: services.length,
      healthyCount,
      failingCount,
      staleCount,
      runs24h: total24h,
      errors24h,
      failureRate24h: total24h > 0 ? Number(((errors24h / total24h) * 100).toFixed(1)) : 0,
    },
    services,
    campaign_stats: campaignStats,
    runs: runsRes.results || [],
    updatedAt: new Date().toISOString(),
  };
  if (!filterKey && !filterStatus && limit === 100) {
    _automationsCache = { ts: Date.now(), payload };
  }
  return c.json(payload);
});

app.get('/api/capacities', async (c) => {
  if (_capacitiesCache && Date.now() - _capacitiesCache.ts < 30_000) {
    return c.json(_capacitiesCache.payload);
  }
  const [rowsRes, sentBreakdown, leadsCnt, spamSentToday] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM capacity_metrics ORDER BY pct DESC, provider ASC, label ASC').all<Record<string, unknown>>(),
    getLiveOutreachSentTodayBreakdown(c.env.DB),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM leads').first<{ cnt: number }>(),
    countSpamOffersSentToday(c.env.DB),
  ]);
  const liveBrevoUsed = sentBreakdown.total + spamSentToday;
  const metrics = (rowsRes.results || []).slice();
  // Always inject live Brevo daily send metric directly from D1
  const existingBrevoIdx = metrics.findIndex((m) => m.metric_key === 'brevo_daily_sends');
  const brevoCard = {
    metric_key: 'brevo_daily_sends',
    provider: 'Brevo Email',
    label: 'Daily Emails Sent (Outreach + Follow-ups + Spam)',
    used_value: liveBrevoUsed,
    limit_value: 300,
    unit: 'emails/day',
    pct: Number(((liveBrevoUsed / 300) * 100).toFixed(1)),
    reset_note: 'Resets midnight UTC (4 PM PT)',
    warn_pct: 75,
    crit_pct: 90,
    upgrade_hint: 'Starter $9/mo unlocks 5,000/mo+ without daily 300 cap',
    source: 'd1_live',
    updated_at: new Date().toISOString(),
  };
  if (existingBrevoIdx >= 0) metrics[existingBrevoIdx] = brevoCard;
  else metrics.push(brevoCard);

  const warnCount = metrics.filter((m) => Number(m.pct || 0) >= Number(m.warn_pct || 75) && Number(m.pct || 0) < Number(m.crit_pct || 85)).length;
  const critCount = metrics.filter((m) => Number(m.pct || 0) >= Number(m.crit_pct || 85)).length;
  // Option A: expose live D1 daily read estimate vs 5,000,000/day free cap
  const todayUtc = new Date().toISOString().slice(0, 10);
  const readKey = `d1_reads_${todayUtc}`;
  const readRow = await c.env.DB.prepare('SELECT used_value FROM capacity_metrics WHERE metric_key = ?').bind(readKey).first<{ used_value: number }>();
  const estReadsToday = Number(readRow?.used_value || 0);
  const d1ReadIdx = metrics.findIndex((m) => m.metric_key === 'cf_d1_daily_reads');
  const d1ReadCard = {
    metric_key: 'cf_d1_daily_reads',
    provider: 'Cloudflare',
    label: 'D1 Rows Read Today (Live CF GraphQL)',
    used_value: estReadsToday,
    limit_value: 5000000,
    unit: 'rows/day',
    pct: Number(((estReadsToday / 5000000) * 100).toFixed(2)),
    reset_note: 'Resets midnight UTC (4 PM PT)',
    warn_pct: 75,
    crit_pct: 85,
    upgrade_hint: 'Workers Paid $5/mo unlocks 25B rows read/mo (5,000x free cap)',
    source: 'd1_in_worker',
    updated_at: new Date().toISOString(),
  };
  if (d1ReadIdx >= 0) metrics[d1ReadIdx] = d1ReadCard;
  else metrics.push(d1ReadCard);
  const visibleMetrics = metrics
    .filter((m) => !String(m.metric_key || '').startsWith('d1_reads_'))
    .sort((a, b) => Number(b.pct || 0) - Number(a.pct || 0));
  const finalWarn = visibleMetrics.filter((m) => Number(m.pct || 0) >= Number(m.warn_pct || 75) && Number(m.pct || 0) < Number(m.crit_pct || 85)).length;
  const finalCrit = visibleMetrics.filter((m) => Number(m.pct || 0) >= Number(m.crit_pct || 85)).length;
  const payload = {
    ok: true,
    metrics: visibleMetrics,
    summary: {
      total: visibleMetrics.length,
      warnCount: finalWarn,
      critCount: finalCrit,
      healthyCount: Math.max(0, visibleMetrics.length - finalWarn - finalCrit),
      leadsTotal: Number(leadsCnt?.cnt || 0),
      brevoToday: liveBrevoUsed,
    },
    updatedAt: new Date().toISOString(),
  };
  _capacitiesCache = { ts: Date.now(), payload };
  return c.json(payload);
});

app.post('/api/capacities/report', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const b = await c.req.json<{ metrics?: Array<Record<string, unknown>> }>().catch(() => ({} as { metrics?: Array<Record<string, unknown>> }));
  const items = Array.isArray(b.metrics) ? b.metrics : [];
  if (!items.length) return c.json({ error: 'metrics array is required' }, 400);

  const alerts: string[] = [];
  for (const m of items) {
    const key = String(m.metric_key || '').trim();
    if (!key) continue;
    const used = Number(m.used_value || 0);
    const lim = Number(m.limit_value || 0);
    const pct = lim > 0 ? Number(((used / lim) * 100).toFixed(1)) : Number(m.pct || 0);
    const warnPct = Number(m.warn_pct ?? 75);
    const critPct = Number(m.crit_pct ?? 85);
    const prev = await c.env.DB.prepare('SELECT alerted_at FROM capacity_metrics WHERE metric_key = ?')
      .bind(key)
      .first<{ alerted_at: string | null }>();

    let shouldAlert = false;
    if (pct >= warnPct) {
      const lastMs = prev?.alerted_at ? Date.parse(prev.alerted_at + (prev.alerted_at.endsWith('Z') ? '' : 'Z')) : 0;
      if (!lastMs || Date.now() - lastMs > 24 * 60 * 60 * 1000) {
        shouldAlert = true;
      }
    }

    await c.env.DB.prepare(
      `INSERT INTO capacity_metrics (metric_key, provider, label, used_value, limit_value, unit, pct, reset_note, warn_pct, crit_pct, upgrade_hint, source, alerted_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(metric_key) DO UPDATE SET
         provider = excluded.provider,
         label = excluded.label,
         used_value = excluded.used_value,
         limit_value = excluded.limit_value,
         unit = excluded.unit,
         pct = excluded.pct,
         reset_note = excluded.reset_note,
         warn_pct = excluded.warn_pct,
         crit_pct = excluded.crit_pct,
         upgrade_hint = excluded.upgrade_hint,
         source = excluded.source,
         alerted_at = CASE WHEN ? = 1 THEN datetime('now') WHEN excluded.pct < excluded.warn_pct THEN NULL ELSE capacity_metrics.alerted_at END,
         updated_at = datetime('now')`
    )
      .bind(
        key,
        String(m.provider || 'Other'),
        String(m.label || key),
        used,
        lim,
        String(m.unit || ''),
        pct,
        String(m.reset_note || ''),
        warnPct,
        critPct,
        String(m.upgrade_hint || ''),
        String(m.source || 'bootpie'),
        shouldAlert ? new Date().toISOString() : (prev?.alerted_at || null),
        shouldAlert ? 1 : 0
      )
      .run();

    if (shouldAlert) {
      const icon = pct >= critPct ? ':rotating_light:' : ':warning:';
      alerts.push(`${icon} *${String(m.provider || 'System')} — ${String(m.label || key)}:* *${pct}%* (${used}/${lim} ${String(m.unit || '')})${m.upgrade_hint ? `\n  _Tip: ${String(m.upgrade_hint)}_` : ''}`);
    }
  }

  let slackSent = false;
  if (alerts.length > 0 && c.env.SLACK_FINANCE_WEBHOOK_URL?.trim()) {
    const sRes = await fetch(c.env.SLACK_FINANCE_WEBHOOK_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `:bar_chart: *BDG Capacity & Quota Early Warning*\n${alerts.join('\n')}\nView dashboard: https://cakeboot.bootstrapdigitalgroup.com/capacities`,
      }),
    });
    slackSent = sRes.ok;
  }

  // Auto-prune stale prior-day d1_reads_YYYY-MM-DD rows so yesterday's quota never lingers as a false alarm
  const todayUtcKey = `d1_reads_${new Date().toISOString().slice(0, 10)}`;
  await c.env.DB.prepare("DELETE FROM capacity_metrics WHERE metric_key LIKE 'd1_reads_%' AND metric_key != ?")
    .bind(todayUtcKey)
    .run()
    .catch(() => {});

  _capacitiesCache = null;
  return c.json({ ok: true, upserted: items.length, alertsSent: alerts.length, slackSent });
});

app.post('/api/upwork/notify', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const webhook = c.env.SLACK_FINANCE_WEBHOOK_URL?.trim();
  if (!webhook) return c.json({ error: 'SLACK_FINANCE_WEBHOOK_URL is not configured' }, 400);
  const b = await c.req.json<{ text?: string }>().catch(() => ({} as { text?: string }));
  const text = String(b.text || '').trim();
  if (!text) return c.json({ error: 'text is required' }, 400);
  const sRes = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return c.json({ ok: sRes.ok, status: sRes.status });
});

app.post('/api/automations/report', async (c) => {
  if (!(await checkWebhookAuth(c.req.raw, c.env))) return c.json({ error: 'Unauthorized' }, 401);
  const b = await c.req.json<Record<string, unknown>>();
  const key = String(b.service_key || '').trim();
  if (!key) return c.json({ error: 'service_key is required' }, 400);
  const rawStatus = String(b.status || 'success').toLowerCase();
  const status: 'success' | 'error' | 'skipped' = rawStatus === 'error' ? 'error' : rawStatus === 'skipped' ? 'skipped' : 'success';
  await recordAutomationRun(c.env.DB, {
    serviceKey: key,
    name: b.name ? String(b.name) : undefined,
    runtime: b.runtime ? String(b.runtime) : 'bootpie_cron',
    category: b.category ? String(b.category) : 'operations',
    schedule: b.schedule ? String(b.schedule) : undefined,
    expectedIntervalMin: b.expected_interval_min ? Number(b.expected_interval_min) : undefined,
    status,
    durationMs: Number(b.duration_ms || 0),
    triggerType: (b.trigger_type === 'manual' || b.trigger_type === 'webhook' || b.trigger_type === 'email') ? b.trigger_type : 'cron',
    summary: String(b.summary || ''),
    errorMessage: String(b.error_message || ''),
    details: (b.details && typeof b.details === 'object') ? (b.details as Record<string, unknown>) : {},
  });
  if (Array.isArray(b.site_updates) && b.site_updates.length > 0) {
    const stmts = b.site_updates
      .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object' && u.domain))
      .slice(0, 100)
      .map((u) => {
        const dom = String(u.domain).trim().toLowerCase();
        const st = u.status === 'up' ? 'up' : 'down';
        const exp = u.ssl_expires_at ? String(u.ssl_expires_at).trim().slice(0, 20) : '';
        return c.env.DB.prepare(
          `UPDATE sites
           SET uptime_status = ?,
               uptime_checks_total = COALESCE(uptime_checks_total, 0) + 1,
               uptime_checks_ok = COALESCE(uptime_checks_ok, 0) + CASE WHEN ? = 'up' THEN 1 ELSE 0 END,
               ssl_expires_at = COALESCE(NULLIF(?, ''), ssl_expires_at),
               last_checked_at = datetime('now'),
               updated_at = datetime('now')
           WHERE LOWER(domain) = ?
             AND (
               COALESCE(uptime_status, '') != ?
               OR (NULLIF(?, '') IS NOT NULL AND COALESCE(ssl_expires_at, '') != ?)
               OR last_checked_at IS NULL
               OR last_checked_at < datetime('now', '-60 minutes')
             )`
        ).bind(st, st, exp, dom, st, exp, exp);
      });
    if (stmts.length > 0) {
      await c.env.DB.batch(stmts).catch(() => {});
    }
  }
  _automationsCache = null;
  return c.json({ ok: true, service_key: key, status });
});

app.post('/api/automations/:key/run', async (c) => {
  const key = c.req.param('key');
  const res = await executeCloudflareAutomation(key, c.env, 'manual');
  if (!res) return c.json({ error: 'Manual trigger is only supported for Cloudflare Worker tasks' }, 400);
  _automationsCache = null;
  return c.json(res, res.ok ? 200 : 500);
});

app.get('/api/automations/:key/details', async (c) => {
  const key = c.req.param('key').trim();
  const svc = await c.env.DB.prepare('SELECT * FROM automation_services WHERE service_key = ?').bind(key).first<Record<string, unknown>>();
  if (!svc) return c.json({ error: 'Service not found' }, 404);

  const runsRes = await c.env.DB.prepare(
    'SELECT * FROM automation_runs WHERE service_key = ? ORDER BY id DESC LIMIT 20'
  )
    .bind(key)
    .all<Record<string, unknown>>();

  let liveDetails: Record<string, unknown> = {};
  if (key === 'pi-uptime-check' || key === 'cf-sites-health' || key === 'pi-sites-health' || key === 'pi-ssl-renew') {
    const sitesRes = await c.env.DB.prepare(
      'SELECT id, domain, uptime_status, cdn_provider, ssl_provider, ssl_expires_at, last_checked_at, is_inactive FROM sites ORDER BY is_inactive ASC, domain ASC'
    ).all<Record<string, unknown>>();
    const sites = sitesRes.results || [];
    liveDetails = {
      kind: 'sites',
      total: sites.length,
      up: sites.filter((s) => !s.is_inactive && s.uptime_status === 'up').length,
      down: sites.filter((s) => !s.is_inactive && s.uptime_status === 'down').length,
      sites,
    };
  } else if (key === 'cf-payment-audit') {
    const ph = await computeVaultPaymentHealth(c.env.DB, 62, Date.now());
    liveDetails = {
      kind: 'payment_accounts',
      warn_days: ph.warn_days_threshold,
      healthy: ph.healthy_count,
      warning: ph.warning_count,
      critical: ph.critical_count,
      accounts: ph.accounts,
    };
  } else if (key === 'cf-brevo-sync' || key === 'cf-outreach-send' || key === 'cf-day5-followup' || key === 'cf-hot-opens-followup' || key === 'cf-retire-cold-leads') {
    const [cs, counts, dncCnt] = await Promise.all([
      getCompanySettings(c.env.DB, c.env),
      c.env.DB.prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN status='qualified' THEN 1 ELSE 0 END) as qualified,
           SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) as sent,
           SUM(CASE WHEN COALESCE(outreach_count,0)>=2 THEN 1 ELSE 0 END) as followups,
           SUM(CASE WHEN status='replied' THEN 1 ELSE 0 END) as replied,
           SUM(CASE WHEN status='archived' THEN 1 ELSE 0 END) as archived,
           SUM(CASE WHEN status='do_not_contact' THEN 1 ELSE 0 END) as dnc,
           SUM(CASE WHEN brevo_status IN ('hard_bounce','invalid') THEN 1 ELSE 0 END) as hard_bounced
         FROM leads`
      ).first<Record<string, unknown>>(),
      c.env.DB.prepare('SELECT COUNT(*) as cnt FROM lead_do_not_contact').first<{ cnt: number }>(),
    ]);
    liveDetails = {
      kind: 'leads_pipeline',
      settings: {
        auto_send_enabled: cs.outreach_auto_send_enabled,
        daily_cap: cs.outreach_auto_send_daily_cap,
        campaign: cs.outreach_auto_send_campaign,
      },
      counts: { ...(counts || {}), dnc_registry: dncCnt?.cnt ?? 0 },
    };
  } else if (key === 'cf-spam-send') {
    const [cs, sp] = await Promise.all([
      getCompanySettings(c.env.DB, c.env),
      c.env.DB.prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) as new_cnt,
                SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) as sent_cnt,
                SUM(CASE WHEN status='replied' THEN 1 ELSE 0 END) as replied_cnt,
                SUM(CASE WHEN status='do_not_contact' THEN 1 ELSE 0 END) as dnc_cnt
         FROM spam_prospects`
      ).first<Record<string, unknown>>(),
    ]);
    liveDetails = {
      kind: 'spam_pipeline',
      settings: { enabled: cs.spam_auto_send_enabled, daily_cap: cs.spam_auto_send_daily_cap },
      counts: sp || {},
    };
  } else if (key === 'cf-passthrough-reconcile' || key === 'cf-recurring-invoices') {
    const [unbilled, openInv] = await Promise.all([
      c.env.DB.prepare("SELECT COUNT(*) as cnt FROM transactions WHERE is_billable=1 AND billed_invoice_id IS NULL").first<{ cnt: number }>(),
      c.env.DB.prepare("SELECT COUNT(*) as cnt FROM invoices WHERE is_deleted=0 AND status IN ('unpaid','closed','invoiced')").first<{ cnt: number }>(),
    ]);
    liveDetails = {
      kind: 'billing_summary',
      unbilled_passthroughs: unbilled?.cnt ?? 0,
      open_invoices: openInv?.cnt ?? 0,
    };
  }

  return c.json({ ok: true, service: svc, runs: runsRes.results || [], liveDetails });
});

app.patch('/api/automations/:key', async (c) => {
  const key = c.req.param('key').trim();
  const b = await c.req.json<Record<string, unknown>>();
  const expMin = b.expected_interval_min !== undefined ? Math.max(1, Math.min(43200, Math.round(Number(b.expected_interval_min)))) : null;
  const schedule = b.schedule !== undefined ? String(b.schedule).trim().slice(0, 80) : null;
  const enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : null;

  await c.env.DB.prepare(
    `UPDATE automation_services SET
       expected_interval_min = COALESCE(?, expected_interval_min),
       schedule = COALESCE(NULLIF(?, ''), schedule),
       enabled = COALESCE(?, enabled),
       updated_at = datetime('now')
     WHERE service_key = ?`
  )
    .bind(expMin, schedule, enabled, key)
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM automation_services WHERE service_key = ?').bind(key).first();
  return c.json({ ok: true, service: updated });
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
    c.env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN uptime_status='up' THEN 1 ELSE 0 END) as up, SUM(CASE WHEN uptime_status='down' THEN 1 ELSE 0 END) as down FROM sites WHERE COALESCE(is_inactive, 0) = 0").first<{ total: number; up: number; down: number }>(),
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

// === Public Website Form Embeds & Intake APIs (Replaces Legacy /contacts/ Iframes & Emails) ===
async function checkPublicFormRateLimit(db: D1Database, req: Request, secret: string): Promise<{ allowed: boolean; waitSec: number }> {
  const ipKey = `pubform:${await getAuthRateKey(req, secret)}`;
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare('SELECT failed_count, locked_until, last_attempt_at FROM auth_attempts WHERE key = ?')
    .bind(ipKey)
    .first<{ failed_count: number; locked_until: number; last_attempt_at: number }>();
  if (row) {
    const waitSec = Math.max(0, Number(row.locked_until || 0) - now);
    if (waitSec > 0) return { allowed: false, waitSec };
    if (now - Number(row.last_attempt_at || 0) > 900) {
      await db.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(ipKey).run();
    }
  }
  const nextCount = row && now - Number(row.last_attempt_at || 0) <= 900 ? Number(row.failed_count || 0) + 1 : 1;
  const lockedUntil = nextCount > 8 ? now + 900 : 0;
  await db
    .prepare(
      `INSERT INTO auth_attempts (key, failed_count, locked_until, last_attempt_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         failed_count = excluded.failed_count,
         locked_until = excluded.locked_until,
         last_attempt_at = excluded.last_attempt_at`
    )
    .bind(ipKey, nextCount, lockedUntil, now)
    .run();
  if (lockedUntil > 0) return { allowed: false, waitSec: 900 };
  return { allowed: true, waitSec: 0 };
}

app.get('/embed/contact', async (c) => {
  const [cs, svcRes, secrets] = await Promise.all([
    getCompanySettings(c.env.DB, c.env),
    c.env.DB.prepare("SELECT id, category_name, name FROM service_catalog WHERE status = 'active' ORDER BY id ASC").all<PublicServiceItem>(),
    getAdminAuthSecrets(c.env.DB, c.env),
  ]);
  const ch = await createFormChallenge(secrets.sessionSecret || secrets.fallback || 'bdg-form');
  return c.html(
    renderEmbeddedContactFormHtml({
      companyName: cs.company_name,
      services: svcRes.results || [],
      challengeQuestion: ch.question,
      challengeToken: ch.token,
      cspNonce: c.get('cspNonce'),
      isStaging: c.env.STAGING_MODE === 'true',
      turnstileSitekey: c.env.TURNSTILE_SITEKEY?.trim() && c.env.TURNSTILE_SECRET?.trim() ? c.env.TURNSTILE_SITEKEY.trim() : undefined,
    })
  );
});

app.get('/embed/careers', async (c) => {
  const [cs, secrets] = await Promise.all([getCompanySettings(c.env.DB, c.env), getAdminAuthSecrets(c.env.DB, c.env)]);
  const ch = await createFormChallenge(secrets.sessionSecret || secrets.fallback || 'bdg-form');
  return c.html(
    renderEmbeddedCareersFormHtml({
      companyName: cs.company_name,
      challengeQuestion: ch.question,
      challengeToken: ch.token,
      cspNonce: c.get('cspNonce'),
      isStaging: c.env.STAGING_MODE === 'true',
    })
  );
});

app.get('/embed/ticket', async (c) => {
  const [cs, secrets] = await Promise.all([getCompanySettings(c.env.DB, c.env), getAdminAuthSecrets(c.env.DB, c.env)]);
  const ch = await createFormChallenge(secrets.sessionSecret || secrets.fallback || 'bdg-form');
  return c.html(
    renderEmbeddedTicketFormHtml({
      companyName: cs.company_name,
      challengeQuestion: ch.question,
      challengeToken: ch.token,
      cspNonce: c.get('cspNonce'),
      isStaging: c.env.STAGING_MODE === 'true',
    })
  );
});

app.get('/api/public/form-config', async (c) => {
  const [cs, svcRes, secrets] = await Promise.all([
    getCompanySettings(c.env.DB, c.env),
    c.env.DB.prepare("SELECT id, category_name, name FROM service_catalog WHERE status = 'active' ORDER BY id ASC").all<PublicServiceItem>(),
    getAdminAuthSecrets(c.env.DB, c.env),
  ]);
  const ch = await createFormChallenge(secrets.sessionSecret || secrets.fallback || 'bdg-form');
  return c.json({
    companyName: cs.company_name,
    isStaging: c.env.STAGING_MODE === 'true',
    appBaseUrl: getAppBaseUrl(c.env, c.req.url),
    services: svcRes.results || [],
    challenge: ch,
  });
});

app.post('/api/public/inquiries', async (c) => {
  const body = await c.req
    .json<{
      kind?: 'inquiry' | 'ticket';
      name?: string;
      email?: string;
      phone?: string;
      services?: string[];
      requirement?: string;
      website_hp?: string;
      ch_token?: string;
      ch_answer?: string;
      'cf-turnstile-response'?: string;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const secrets = await getAdminAuthSecrets(c.env.DB, c.env);
  const formSecret = secrets.sessionSecret || secrets.fallback || 'bdg-form';
  const nextChallenge = await createFormChallenge(formSecret);

  // Silent honeypot drop for bots
  if (String(body.website_hp || '').trim() !== '') {
    return c.json({ ok: true, nextChallenge, message: 'Thank you for your interest in Bootstrap Digital Group!' });
  }

  const rl = await checkPublicFormRateLimit(c.env.DB, c.req.raw, formSecret);
  if (!rl.allowed) {
    return c.json({ error: 'Too many submissions from this network. Please try again in a few minutes.', nextChallenge }, 429);
  }

  const kindCheck: 'inquiry' | 'ticket' = body.kind === 'ticket' ? 'ticket' : 'inquiry';
  const useTurnstile =
    kindCheck === 'inquiry' &&
    Boolean(c.env.TURNSTILE_SITEKEY?.trim()) &&
    Boolean(c.env.TURNSTILE_SECRET?.trim());

  if (useTurnstile) {
    const token = String(body['cf-turnstile-response'] || '').trim();
    const expectedAction = 'contact';
    const expectedHostnames = new Set(
      String(c.env.TURNSTILE_HOSTNAMES || '')
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    );
    if (!token || token.length > 2048 || expectedHostnames.size === 0) {
      return c.json({ error: 'Security verification failed. Please try again.' }, 403);
    }
    const clientIp = c.req.header('CF-Connecting-IP') || '';
    let result: { success?: boolean; action?: string; hostname?: string } = {};
    try {
      const svResp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          secret: c.env.TURNSTILE_SECRET!.trim(),
          response: token,
          ...(clientIp ? { remoteip: clientIp } : {}),
        }),
      });
      if (!svResp.ok) throw new Error(`siteverify ${svResp.status}`);
      result = (await svResp.json()) as { success?: boolean; action?: string; hostname?: string };
    } catch {
      return c.json({ error: 'Security verification unavailable. Please try again.' }, 403);
    }
    if (!result.success || result.action !== expectedAction || !expectedHostnames.has(String(result.hostname || ''))) {
      return c.json({ error: 'Security verification failed. Please try again.' }, 403);
    }
  } else {
    const chCheck = await verifyFormChallenge(formSecret, String(body.ch_token || ''), String(body.ch_answer || ''));
    if (!chCheck.ok) {
      return c.json({ error: chCheck.reason || 'Invalid security check.', nextChallenge }, 400);
    }
  }

  const name = String(body.name || '').trim().slice(0, 200);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const phone = String(body.phone || '').trim().slice(0, 140);
  const requirementRaw = String(body.requirement || '').trim().slice(0, 15000);
  const services = Array.isArray(body.services)
    ? body.services.map((s) => String(s || '').trim().slice(0, 160)).filter(Boolean).slice(0, 15)
    : [];
  const kind: 'inquiry' | 'ticket' = body.kind === 'ticket' ? 'ticket' : 'inquiry';

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: 'Please enter a valid name and email address.', nextChallenge }, 400);
  }
  if (!requirementRaw) {
    return c.json({ error: 'Please include details about your inquiry.', nextChallenge }, 400);
  }
  if (kind === 'inquiry' && services.length === 0) {
    return c.json({ error: 'Please select at least one service.', nextChallenge }, 400);
  }

  const prefix =
    kind === 'ticket'
      ? '[Existing Customer Service Request]'
      : services.length > 0
        ? `[Services: ${services.join(', ')}]`
        : '';
  const fullRequirement = prefix ? `${prefix}\n${requirementRaw}` : requirementRaw;
  const spam = isLikelyFormSpam({ name, email, message: requirementRaw });
  const status = spam ? 'spam' : 'new';

  const ins = await c.env.DB.prepare(
    'INSERT INTO inquiries (name, email, phone, requirement, status, is_viewed) VALUES (?, ?, ?, ?, ?, 0)'
  )
    .bind(name, email, phone, fullRequirement, status)
    .run();
  const recordId = Number(ins.meta.last_row_id || 0);

  let emailResult = { adminSent: false, customerSent: false, targetBaseUrl: getAppBaseUrl(c.env, c.req.url) };
  if (!spam && recordId > 0) {
    const cs = await getCompanySettings(c.env.DB, c.env);
    emailResult = await sendFormNotificationsViaBrevo(c.env, {
      kind,
      recordId,
      companyName: cs.company_name,
      submitterName: name,
      submitterEmail: email,
      submitterPhone: phone,
      selectedItems: services,
      details: requirementRaw,
      reqUrl: c.req.url,
    });
  }

  return c.json(
    {
      ok: true,
      id: recordId,
      appBaseUrl: emailResult.targetBaseUrl,
      emailSent: emailResult.adminSent,
      nextChallenge,
      message:
        kind === 'ticket'
          ? 'Thank you! Your service request has been received and sent to our team. We will respond within one business day.'
          : 'Thank you for your interest in Bootstrap Digital Group! We have received your inquiry and will respond within one business day.',
    },
    201
  );
});

app.post('/api/public/applicants', async (c) => {
  const body = await c.req
    .json<{
      name?: string;
      email?: string;
      mobile?: string;
      city?: string;
      state?: string;
      profile_link?: string;
      heard_from?: string;
      schedule?: string;
      comment?: string;
      roles?: string[];
      website_hp?: string;
      ch_token?: string;
      ch_answer?: string;
      'cf-turnstile-response'?: string;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const secrets = await getAdminAuthSecrets(c.env.DB, c.env);
  const formSecret = secrets.sessionSecret || secrets.fallback || 'bdg-form';
  const nextChallenge = await createFormChallenge(formSecret);

  if (String(body.website_hp || '').trim() !== '') {
    return c.json({ ok: true, nextChallenge, message: 'Thank you for applying to Bootstrap Digital Group!' });
  }

  const rl = await checkPublicFormRateLimit(c.env.DB, c.req.raw, formSecret);
  if (!rl.allowed) {
    return c.json({ error: 'Too many submissions from this network. Please try again in a few minutes.', nextChallenge }, 429);
  }

  const chCheck = await verifyFormChallenge(formSecret, String(body.ch_token || ''), String(body.ch_answer || ''));
  if (!chCheck.ok) {
    return c.json({ error: chCheck.reason || 'Invalid security check.', nextChallenge }, 400);
  }

  const name = String(body.name || '').trim().slice(0, 200);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const mobile = String(body.mobile || '').trim().slice(0, 120);
  const city = String(body.city || '').trim().slice(0, 120);
  const state = String(body.state || '').trim().slice(0, 120);
  const profileLink = String(body.profile_link || '').trim().slice(0, 255);
  const heardFrom = String(body.heard_from || '').trim().slice(0, 200);
  const schedule = String(body.schedule || '').trim().slice(0, 255);
  const commentRaw = String(body.comment || '').trim().slice(0, 15000);
  const roles = Array.isArray(body.roles)
    ? body.roles.map((r) => String(r || '').trim().slice(0, 160)).filter(Boolean).slice(0, 10)
    : [];

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: 'Please enter a valid name and email address.', nextChallenge }, 400);
  }
  if (roles.length === 0) {
    return c.json({ error: 'Please select at least one role.', nextChallenge }, 400);
  }

  const fullComment = `[Applied for: ${roles.join(', ')}]${commentRaw ? `\n${commentRaw}` : ''}`;
  const spam = isLikelyFormSpam({ name, email, message: commentRaw, extra: `${profileLink} ${heardFrom}` });
  const status = spam ? 'spam' : 'new';

  const ins = await c.env.DB.prepare(
    `INSERT INTO applicants (name, email, mobile, city, state, profile_link, heard_from, schedule, comment, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(name, email, mobile, city, state, profileLink, heardFrom, schedule, fullComment, status)
    .run();
  const recordId = Number(ins.meta.last_row_id || 0);

  let emailResult = { adminSent: false, customerSent: false, targetBaseUrl: getAppBaseUrl(c.env, c.req.url) };
  if (!spam && recordId > 0) {
    const cs = await getCompanySettings(c.env.DB, c.env);
    emailResult = await sendFormNotificationsViaBrevo(c.env, {
      kind: 'applicant',
      recordId,
      companyName: cs.company_name,
      submitterName: name,
      submitterEmail: email,
      submitterPhone: mobile,
      selectedItems: roles,
      details: commentRaw,
      extraLines: [
        { label: 'Profile / LinkedIn', value: profileLink },
        { label: 'Heard From', value: heardFrom },
        { label: 'Availability', value: schedule },
      ],
      reqUrl: c.req.url,
    });
  }

  return c.json(
    {
      ok: true,
      id: recordId,
      appBaseUrl: emailResult.targetBaseUrl,
      emailSent: emailResult.adminSent,
      nextChallenge,
      message:
        'Thank you for applying to Bootstrap Digital Group! We have received your application and will respond within two business days.',
    },
    201
  );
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

app.get('/api/inquiries/:id/history', async (c) => {
  const id = Number(c.req.param('id'));
  const inq = await c.env.DB.prepare('SELECT * FROM inquiries WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!inq) return c.json({ error: 'Inquiry not found' }, 404);

  const email = String(inq.email || '').trim().toLowerCase();
  const reqStr = String(inq.requirement || '');
  const mLead = reqStr.match(/Lead\s*#(\d+)/i);
  let lead: Record<string, unknown> | null = null;
  if (mLead) {
    lead = await c.env.DB.prepare(
      'SELECT id, company_name, root_domain, campaign, status, revenue_score, issues_json, contact_email FROM leads WHERE id = ?'
    ).bind(Number(mLead[1])).first<Record<string, unknown>>();
  }
  if (!lead && email) {
    lead = await c.env.DB.prepare(
      'SELECT id, company_name, root_domain, campaign, status, revenue_score, issues_json, contact_email FROM leads WHERE LOWER(TRIM(contact_email)) = ? ORDER BY id DESC LIMIT 1'
    ).bind(email).first<Record<string, unknown>>();
  }

  const leadId = lead ? Number(lead.id) : 0;
  let messages: Array<Record<string, unknown>> = [];
  let events: Array<Record<string, unknown>> = [];
  if (email || leadId > 0) {
    const [msgRes, evRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT id, lead_id, campaign, root_domain, to_email, from_email, subject,
                delivery_status, status_detail, sent_at,
                COALESCE(direction, 'outbound') AS direction, COALESCE(body_text, '') AS body_text
         FROM lead_outreach_attempts
         WHERE is_test_mode = 0 AND (
           (? != '' AND LOWER(TRIM(to_email)) = ?)
           OR (? > 0 AND lead_id = ?)
         )
         ORDER BY sent_at ASC, id ASC
         LIMIT 50`
      ).bind(email, email, leadId, leadId).all<Record<string, unknown>>().catch(() => ({ results: [] })),
      leadId > 0
        ? c.env.DB.prepare(
            `SELECT event_type, event_at, link_url
             FROM brevo_events
             WHERE lead_id = ?
             ORDER BY event_at DESC, id DESC
             LIMIT 15`
          ).bind(leadId).all<Record<string, unknown>>().catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
    ]);
    messages = msgRes.results || [];
    events = evRes.results || [];
  }

  return c.json({ ok: true, inquiry: inq, lead, messages, events });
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

app.post('/api/inquiries/:id/reply', async (c) => {
  const id = Number(c.req.param('id'));
  const apiKey = c.env.BREVO_API_KEY?.trim();
  if (!apiKey) return c.json({ error: 'BREVO_API_KEY is not configured.' }, 500);
  const row = await c.env.DB.prepare('SELECT * FROM inquiries WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Inquiry not found' }, 404);
  const body = await c.req.json<{ subject?: string; message?: string }>().catch(() => ({} as { subject?: string; message?: string }));
  const msg = String(body.message || '').trim();
  if (!msg) return c.json({ error: 'Reply message cannot be empty.' }, 400);
  const targetEmail = String(row.email || '').trim();
  if (!targetEmail) return c.json({ error: 'Inquiry has no email address.' }, 400);

  const cs = await getCompanySettings(c.env.DB, c.env);
  const isStaging = c.env.STAGING_MODE === 'true';
  const baseUrl = getAppBaseUrl(c.env, c.req.url);
  const sendTo = isStaging ? (c.env.STAGING_TEST_EMAIL || targetEmail) : targetEmail;
  const rawSubject = String(body.subject || `Re: Your inquiry with ${cs.company_name}`).trim();
  const subject = isStaging && !rawSubject.startsWith('[STAGING') ? `[STAGING for ${targetEmail}] ${rawSubject}` : rawSubject;
  const fromEmail = c.env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = c.env.SENDER_NAME || cs.company_name;

  const replyStagingBanner = isStaging
    ? `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;border-radius:9px;font-size:12.5px;margin-bottom:16px;"><strong>STAGING TEST MODE</strong> &mdash; Intended To: <code>${escapeHtml(targetEmail)}</code> &middot; Staging record: <a href="${escapeHtml(`${baseUrl}/inquiries?id=${id}`)}" style="color:#92400e;font-weight:600;">${escapeHtml(`${baseUrl}/inquiries?id=${id}`)}</a></div>`
    : '';

  const htmlContent = renderCakebootTransactionalEmail({
    companyName: cs.company_name,
    categoryBadge: 'RESPONSE',
    headline: rawSubject,
    subheadline: `Reply from ${cs.company_name}`,
    stagingBannerHtml: replyStagingBanner,
    introHtml: escapeHtml(msg).replace(/\n/g, '<br />'),
    actions: [{ label: 'Visit Bootstrap Digital Group', url: 'https://bootstrapdigitalgroup.com/', variant: 'secondary' }],
    footerNoteHtml: 'You can reply directly to this email if you have any additional questions or details to share.',
    isStaging,
  });

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      replyTo: { name: fromName, email: fromEmail },
      to: [{ email: sendTo, name: String(row.name || '') }],
      subject,
      htmlContent,
      textContent: msg,
      tags: isStaging ? ['bdg-inquiry-reply', 'staging-test'] : ['bdg-inquiry-reply'],
    }),
  });
  const respData = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) return c.json({ error: respData.message || `Brevo HTTP ${resp.status}` }, 502);

  await c.env.DB.prepare("UPDATE inquiries SET status = 'reviewed', is_viewed = 1 WHERE id = ?").bind(id).run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'inquiry.reply_sent', target: `${targetEmail} (#${id})` });
  return c.json({ ok: true, id, sentTo: sendTo, isStaging, messageId: respData.messageId || '' });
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
  const b = await c.req.json<Record<string, unknown>>();
  if (b.status !== undefined && !['new', 'reviewing', 'hired', 'spam', 'archived'].includes(String(b.status))) {
    return c.json({ error: 'Invalid status' }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE applicants SET
      status = COALESCE(?, status),
      name = COALESCE(NULLIF(?, ''), name),
      email = COALESCE(?, email),
      mobile = COALESCE(?, mobile),
      city = COALESCE(?, city),
      state = COALESCE(?, state),
      profile_link = COALESCE(?, profile_link),
      schedule = COALESCE(?, schedule),
      comment = COALESCE(?, comment)
     WHERE id = ?`
  )
    .bind(
      b.status !== undefined ? String(b.status) : null,
      b.name !== undefined ? String(b.name).trim() : null,
      b.email !== undefined ? String(b.email).trim().toLowerCase() : null,
      b.mobile !== undefined ? String(b.mobile).trim() : null,
      b.city !== undefined ? String(b.city).trim() : null,
      b.state !== undefined ? String(b.state).trim() : null,
      b.profile_link !== undefined ? sanitizeHttpUrl(b.profile_link) : null,
      b.schedule !== undefined ? String(b.schedule).trim() : null,
      b.comment !== undefined ? String(b.comment).trim() : null,
      id
    )
    .run();
  return c.json({ ok: true, id, status: b.status });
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
    `SELECT id, legacy_user_id, role, name, email, mobile, city, state, profile_link, notes, status, managed_client_ids, created_at FROM team_members ${where} ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'director' THEN 1 WHEN 'partner' THEN 2 WHEN 'associate' THEN 3 ELSE 4 END, name ASC`
  )
    .bind(...binds)
    .all();
  return c.json({ team: results });
});

// === Lead Monetization & Spam-to-Buyer Exchange Engine ===
app.get('/unsubscribe-buyer/:token', async (c) => {
  const token = String(c.req.param('token') || '').trim();
  const cs = await getCompanySettings(c.env.DB, c.env);
  const row = await c.env.DB.prepare(
    'SELECT id, sender_email, sender_domain, status, unsubscribed_at FROM spam_prospects WHERE unsubscribe_token = ? LIMIT 1'
  )
    .bind(token)
    .first<{ id: number; sender_email: string; sender_domain: string; status: string; unsubscribed_at: string | null }>();
  if (!row) {
    return c.html(
      renderUnsubscribePageHtml({
        companyName: cs.company_name,
        token: '',
        email: 'Unknown or expired link',
        rootDomain: '',
        alreadyUnsubscribed: true,
        justConfirmed: false,
        isStaging: c.env.STAGING_MODE === 'true',
      })
    );
  }
  return c.html(
    renderUnsubscribePageHtml({
      companyName: cs.company_name,
      token,
      email: row.sender_email,
      rootDomain: row.sender_domain,
      alreadyUnsubscribed: row.status === 'do_not_contact' || Boolean(row.unsubscribed_at),
      justConfirmed: false,
      isStaging: c.env.STAGING_MODE === 'true',
      actionPath: `/unsubscribe-buyer/${token}`,
    })
  );
});

app.post('/unsubscribe-buyer/:token', async (c) => {
  const token = String(c.req.param('token') || '').trim();
  const cs = await getCompanySettings(c.env.DB, c.env);
  const row = await c.env.DB.prepare(
    'SELECT id, sender_email, sender_domain FROM spam_prospects WHERE unsubscribe_token = ? LIMIT 1'
  )
    .bind(token)
    .first<{ id: number; sender_email: string; sender_domain: string }>();
  if (!row) return c.text('Not found', 404);
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const isOneClick = String(form['List-Unsubscribe'] || '') === 'One-Click';
  const reason = String(form.reason || 'Unsubscribed via partner email link').trim().slice(0, 240);

  await c.env.DB.prepare(
    "UPDATE spam_prospects SET status = 'do_not_contact', unsubscribed_at = COALESCE(unsubscribed_at, datetime('now')), notes = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(reason, row.id)
    .run();
  await recordLeadOptOut(c.env.DB, {
    email: row.sender_email,
    rootDomain: row.sender_domain,
    source: 'link',
    reason,
  });

  if (isOneClick) return c.json({ ok: true });
  return c.html(
    renderUnsubscribePageHtml({
      companyName: cs.company_name,
      token,
      email: row.sender_email,
      rootDomain: row.sender_domain,
      alreadyUnsubscribed: true,
      justConfirmed: true,
      isStaging: c.env.STAGING_MODE === 'true',
    })
  );
});

app.get('/api/monetize/overview', async (c) => {
  if (_monetizeOverviewCache && Date.now() - _monetizeOverviewCache.ts < 60_000) {
    return c.json(_monetizeOverviewCache.payload);
  }
  const [invRow, vertRes, buyersRow, bdgFirstLookRes] = await Promise.all([
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS total_domains,
        SUM(CASE WHEN contact_email != '' AND mx_valid = 1 THEN 1 ELSE 0 END) AS total_mx_emails,
        SUM(CASE WHEN contact_email != '' AND mx_valid = 1 AND email_kind = 'role_desk' THEN 1 ELSE 0 END) AS role_desk_emails,
        SUM(CASE WHEN contact_email != '' AND mx_valid = 1 AND email_kind = 'named_corp' THEN 1 ELSE 0 END) AS named_corp_emails,
        SUM(CASE WHEN contact_email != '' AND mx_valid = 1 AND email_kind = 'freemail' THEN 1 ELSE 0 END) AS freemail_emails,
        SUM(CASE WHEN pool_status = 'bdg_first_look' AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact') THEN 1 ELSE 0 END) AS bdg_first_look_total,
        SUM(CASE WHEN pool_status = 'bdg_first_look' AND contact_email != '' AND mx_valid = 1 AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact') THEN 1 ELSE 0 END) AS bdg_first_look_mx,
        SUM(CASE WHEN pool_status = 'bdg_first_look' AND status = 'qualified' AND sent_at IS NULL AND bdg_first_look_until IS NOT NULL AND bdg_first_look_until <= datetime('now') THEN 1 ELSE 0 END) AS matured_first_look,
        SUM(CASE WHEN pool_status = 'partner_pool' AND issue_count > 0 AND contact_email != '' AND mx_valid = 1 AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact') THEN 1 ELSE 0 END) AS partner_bug_mx,
        SUM(CASE WHEN pool_status = 'partner_pool' AND issue_count = 0 AND contact_email != '' AND mx_valid = 1 AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact') THEN 1 ELSE 0 END) AS partner_clean_mx,
        SUM(CASE WHEN pool_status = 'bdg_protected' OR status IN ('sent', 'replied', 'won', 'do_not_contact') THEN 1 ELSE 0 END) AS bdg_protected_total
      FROM leads
    `).first<Record<string, number>>(),
    c.env.DB.prepare(`
      SELECT
        CASE
          WHEN LOWER(category) IN ('hvac', 'plumber', 'roofing', 'electrician', 'remodeling', 'flooring', 'landscaping', 'solar', 'builder', 'contractor', 'glass', 'locksmith') THEN 'Home Services & Contractors'
          WHEN LOWER(category) IN ('dentist', 'orthodontist', 'chiropractor', 'optometrist', 'veterinary', 'clinic') THEN 'Dental, Medical & Wellness'
          WHEN LOWER(category) IN ('accountant', 'lawyer', 'architect', 'property_management') THEN 'Legal, CPA & Professional'
          ELSE 'Auto, Manufacturing & Local SMB'
        END AS vertical_group,
        COUNT(*) AS total_domains,
        SUM(CASE WHEN contact_email != '' AND mx_valid = 1 THEN 1 ELSE 0 END) AS mx_emails,
        SUM(CASE WHEN pool_status = 'bdg_first_look' AND contact_email != '' AND mx_valid = 1 THEN 1 ELSE 0 END) AS bdg_first_look_mx,
        SUM(CASE WHEN pool_status = 'partner_pool' AND contact_email != '' AND mx_valid = 1 AND status != 'do_not_contact' THEN 1 ELSE 0 END) AS partner_ready_mx,
        SUM(CASE WHEN pool_status = 'partner_pool' AND email_kind = 'role_desk' AND mx_valid = 1 AND status != 'do_not_contact' THEN 1 ELSE 0 END) AS partner_role_desk_mx
      FROM leads
      GROUP BY vertical_group
      ORDER BY partner_ready_mx DESC
    `).all(),
    c.env.DB.prepare(`
      SELECT
        COUNT(*) AS total_captured,
        SUM(CASE WHEN status = 'qualified_buyer' THEN 1 ELSE 0 END) AS qualified_buyers,
        SUM(CASE WHEN status = 'counter_offered' THEN 1 ELSE 0 END) AS counter_offered,
        SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS replied,
        SUM(CASE WHEN status = 'customer' THEN 1 ELSE 0 END) AS customers,
        SUM(CASE WHEN notes LIKE '%[SAMPLE_SENT%' THEN 1 ELSE 0 END) AS samples_sent,
        SUM(CASE WHEN status = 'ignored_scam' THEN 1 ELSE 0 END) AS ignored_scams,
        SUM(CASE WHEN pitch_count >= 2 AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS repeat_spammers,
        SUM(CASE WHEN pitch_category = 'seo_backlinks' AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS cat_seo,
        SUM(CASE WHEN pitch_category = 'web_bugs_redesign' AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS cat_web_bugs,
        SUM(CASE WHEN pitch_category = 'white_label_dev' AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS cat_white_label,
        SUM(CASE WHEN pitch_category = 'social_ppc_ads' AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS cat_social_ppc,
        SUM(CASE WHEN pitch_category = 'lead_gen_lists' AND status != 'ignored_scam' THEN 1 ELSE 0 END) AS cat_lead_gen,
        COALESCE(SUM(revenue_earned), 0) AS revenue_earned
      FROM spam_prospects
    `).first<Record<string, number>>().catch(() => ({} as Record<string, number>)),
    c.env.DB.prepare(`
      SELECT id, company_name, root_domain, city, state, category, contact_email, email_kind, issue_count, revenue_score, bdg_first_look_until
      FROM leads
      WHERE pool_status = 'bdg_first_look' AND status = 'qualified' AND contact_email != '' AND mx_valid = 1
      ORDER BY revenue_score DESC, issue_count DESC
      LIMIT 12
    `).all(),
  ]);

  const inv = invRow || {};
  const partnerClean = Number(inv.partner_clean_mx || 0);
  const partnerBugs = Number(inv.partner_bug_mx || 0);
  const bdgFirstLookMx = Number(inv.bdg_first_look_mx || 0);
  const totalPartnerReady = partnerClean + partnerBugs;

  // Real-world B2B market valuation benchmarks
  const rawBulkBenchmark = Math.round(totalPartnerReady * 0.15);
  const singlePackValue = Math.round(partnerClean * 2.25 + partnerBugs * 6.0);
  const fiveBuyerNonExclusiveValue = singlePackValue * 5;
  const projectedMonthlyMrr10Buyers = 10 * 149;

  const payload = {
    inventory: inv,
    byVertical: vertRes.results || [],
    bdgFirstLookTop: bdgFirstLookRes.results || [],
    spamBuyers: buyersRow || {},
    valuation: {
      totalPartnerReady,
      bdgFirstLookMx,
      rawBulkBenchmark,
      singlePackValue,
      fiveBuyerNonExclusiveValue,
      projectedMonthlyMrr10Buyers,
      monthlyDiscoveryPaceMx: 720,
    },
  };
  _monetizeOverviewCache = { ts: Date.now(), payload };
  return c.json(payload);
});

app.post('/api/monetize/release-matured', async (c) => {
  const body = await c.req.json<{ mode?: 'matured_only' | 'lead_ids'; lead_ids?: number[] }>().catch(() => ({ mode: 'matured_only' as const }));
  let released = 0;
  if (body.mode === 'lead_ids' && Array.isArray(body.lead_ids) && body.lead_ids.length > 0) {
    for (const rawId of body.lead_ids.slice(0, 100)) {
      const lid = Number(rawId);
      const r = await c.env.DB.prepare(
        `UPDATE leads SET pool_status = 'partner_pool', updated_at = datetime('now')
         WHERE id = ? AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact') AND unsubscribed_at IS NULL`
      )
        .bind(lid)
        .run();
      released += Number(r.meta?.changes || 0);
    }
  } else {
    const r = await c.env.DB.prepare(
      `UPDATE leads SET pool_status = 'partner_pool', updated_at = datetime('now')
       WHERE pool_status = 'bdg_first_look'
         AND status NOT IN ('sent', 'replied', 'won', 'do_not_contact')
         AND unsubscribed_at IS NULL
         AND bdg_first_look_until IS NOT NULL
         AND bdg_first_look_until <= datetime('now')`
    ).run();
    released = Number(r.meta?.changes || 0);
  }
  _monetizeOverviewCache = null;
  return c.json({ ok: true, released });
});

app.get('/api/monetize/export-pack', async (c) => {
  const pool = c.req.query('pool') || 'all_partner';
  const vertical = c.req.query('vertical') || 'all';
  const compliance = c.req.query('compliance') || 'role_desk_only';
  const mode = c.req.query('mode') || 'sample5';

  const clauses: string[] = [
    "pool_status = 'partner_pool'",
    "contact_email != ''",
    'mx_valid = 1',
    "status NOT IN ('sent', 'replied', 'won', 'do_not_contact')",
    'unsubscribed_at IS NULL',
    'LOWER(TRIM(contact_email)) NOT IN (SELECT LOWER(TRIM(email)) FROM lead_do_not_contact WHERE email != \'\')',
    'LOWER(TRIM(root_domain)) NOT IN (SELECT LOWER(TRIM(root_domain)) FROM lead_do_not_contact WHERE root_domain != \'\')',
  ];

  if (pool === 'clean') clauses.push('issue_count = 0');
  else if (pool === 'bugs') clauses.push('issue_count > 0');

  if (compliance === 'role_desk_only') clauses.push("email_kind = 'role_desk'");
  else if (compliance === 'corp_only') clauses.push("email_kind IN ('role_desk', 'named_corp')");

  if (vertical === 'home_services') {
    clauses.push("LOWER(category) IN ('hvac', 'plumber', 'roofing', 'electrician', 'remodeling', 'flooring', 'landscaping', 'solar', 'builder', 'contractor', 'glass', 'locksmith')");
  } else if (vertical === 'medical_dental') {
    clauses.push("LOWER(category) IN ('dentist', 'orthodontist', 'chiropractor', 'optometrist', 'veterinary', 'clinic')");
  } else if (vertical === 'pro_services') {
    clauses.push("LOWER(category) IN ('accountant', 'lawyer', 'architect', 'property_management')");
  } else if (vertical === 'auto_mfg') {
    clauses.push("LOWER(category) NOT IN ('hvac', 'plumber', 'roofing', 'electrician', 'remodeling', 'flooring', 'landscaping', 'solar', 'builder', 'contractor', 'glass', 'locksmith', 'dentist', 'orthodontist', 'chiropractor', 'optometrist', 'veterinary', 'clinic', 'accountant', 'lawyer', 'architect', 'property_management')");
  }

  const lim = mode === 'sample5' ? 5 : 500;
  const { results } = await c.env.DB.prepare(`
    SELECT id, company_name, root_domain, website_url, city, state, country, category, contact_email, email_kind,
           issue_count, issues_json, has_ssl_issue, has_mobile_issue, stale_copyright_year, broken_links_count, ttfb_ms, revenue_score, audited_at
    FROM leads
    WHERE ${clauses.join(' AND ')}
    ORDER BY revenue_score DESC, issue_count DESC, id DESC
    LIMIT ?
  `)
    .bind(lim)
    .all<Record<string, unknown>>();

  const isSample = mode === 'sample5';
  const rows = (results || []).map((r) => {
    let issuesSummary = 'Clean HTTPS / Mobile Ready';
    try {
      const arr = JSON.parse(String(r.issues_json || '[]')) as Array<{ detail?: string } | string>;
      if (arr.length > 0) {
        issuesSummary = arr.map((x) => (typeof x === 'string' ? x : x.detail || '')).filter(Boolean).join('; ');
      }
    } catch {
      // ignore
    }
    const dom = String(r.root_domain || '');
    const em = String(r.contact_email || '');
    const comp = String(r.company_name || dom);
    return {
      company_name: isSample ? maskSampleValue(comp, 'company') : comp,
      domain: isSample ? maskSampleValue(dom, 'domain') : dom,
      business_email: isSample ? maskSampleValue(em, 'email') : em,
      email_type: String(r.email_kind || 'business'),
      mx_verified: 'Yes (Cloudflare DoH)',
      city: String(r.city || ''),
      state: String(r.state || ''),
      vertical: String(r.category || ''),
      ttfb_ms: r.ttfb_ms ?? '',
      issue_count: Number(r.issue_count || 0),
      technical_signals: issuesSummary,
      audited_at: String(r.audited_at || '').slice(0, 10),
    };
  });

  if (!isSample && results && results.length > 0) {
    const ids = results.map((r) => Number(r.id)).filter(Boolean);
    for (const lid of ids.slice(0, 200)) {
      await c.env.DB.prepare('UPDATE leads SET exported_count = COALESCE(exported_count, 0) + 1 WHERE id = ?').bind(lid).run();
    }
  }

  return c.json({ ok: true, mode, count: rows.length, records: rows });
});

app.get('/api/spam-buyers', async (c) => {
  const category = c.req.query('category') || 'all';
  const status = c.req.query('status') || 'actionable';
  const clauses: string[] = ['1=1'];
  const binds: unknown[] = [];

  if (category !== 'all') {
    clauses.push('pitch_category = ?');
    binds.push(category);
  }
  if (status === 'actionable') {
    clauses.push("status NOT IN ('ignored_scam', 'do_not_contact')");
  } else if (status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }

  const { results } = await c.env.DB.prepare(`
    SELECT * FROM spam_prospects
    WHERE ${clauses.join(' AND ')}
    ORDER BY
      CASE status WHEN 'replied' THEN 0 WHEN 'customer' THEN 1 WHEN 'qualified_buyer' THEN 2 WHEN 'counter_offered' THEN 3 WHEN 'captured' THEN 4 ELSE 5 END,
      buyer_fit_score DESC, pitch_count DESC, last_seen_at DESC
    LIMIT 300
  `)
    .bind(...binds)
    .all();

  return c.json({ buyers: results || [] });
});

async function upsertSpamProspectRecord(
  db: D1Database,
  item: {
    sender_email?: string;
    sender_name?: string;
    subject?: string;
    body_text?: string;
    source_channel?: string;
    received_at?: string;
  }
): Promise<'inserted' | 'updated' | 'skipped'> {
  const email = String(item.sender_email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'skipped';
  if (
    email.endsWith('@bootstrapdigitalgroup.com') ||
    email.endsWith('@mixedwiki.com') ||
    email.startsWith('noreply@') ||
    email.startsWith('no-reply@') ||
    email.startsWith('mailer-daemon@') ||
    email.startsWith('postmaster@')
  ) {
    return 'skipped';
  }

  const classified = classifyInboundSpamPitch({
    senderEmail: email,
    senderName: item.sender_name,
    subject: item.subject,
    bodyText: item.body_text,
  });

  const ts = item.received_at
    ? String(item.received_at).slice(0, 19).replace('T', ' ')
    : new Date().toISOString().slice(0, 19).replace('T', ' ');
  const snippet = `${item.subject ? `[${item.subject}] ` : ''}${String(item.body_text || '').replace(/\s+/g, ' ').trim()}`.slice(0, 420);

  const existing = await db
    .prepare('SELECT id, pitch_count, status, tags_json FROM spam_prospects WHERE LOWER(sender_email) = ?')
    .bind(email)
    .first<{ id: number; pitch_count: number; status: string; tags_json: string }>();

  if (!existing) {
    const unsubTok = generateUrlSafeToken(20);
    await db
      .prepare(
        `INSERT INTO spam_prospects (
          sender_email, sender_name, sender_domain, company_name, is_freemail, pitch_category, tags_json,
          source_channel, pitch_count, last_subject, pitch_snippet, buyer_fit_score, recommended_offer,
          status, draft_subject, draft_body, unsubscribe_token, first_seen_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        email,
        String(item.sender_name || '').trim().slice(0, 140),
        classified.senderDomain,
        classified.inferredCompany,
        classified.isFreemail ? 1 : 0,
        classified.category,
        JSON.stringify(classified.tags),
        String(item.source_channel || 'imap_junk').slice(0, 40),
        String(item.subject || '').trim().slice(0, 220),
        snippet,
        classified.buyerFitScore,
        classified.recommendedOffer,
        classified.initialStatus,
        classified.draftSubject,
        classified.draftBody,
        unsubTok,
        ts,
        ts
      )
      .run();
    return 'inserted';
  }

  let mergedTags = classified.tags;
  try {
    const prev = JSON.parse(existing.tags_json || '[]') as string[];
    mergedTags = Array.from(new Set([...prev, ...classified.tags]));
  } catch {
    // ignore
  }
  const nextCount = Number(existing.pitch_count || 1) + 1;
  const boostedScore = Math.min(99, classified.buyerFitScore + Math.min(12, (nextCount - 1) * 4));

  await db
    .prepare(
      `UPDATE spam_prospects SET
        pitch_count = ?,
        tags_json = ?,
        last_subject = CASE WHEN ? != '' THEN ? ELSE last_subject END,
        pitch_snippet = CASE WHEN ? != '' THEN ? ELSE pitch_snippet END,
        buyer_fit_score = MAX(buyer_fit_score, ?),
        last_seen_at = CASE WHEN ? > last_seen_at THEN ? ELSE last_seen_at END,
        updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(
      nextCount,
      JSON.stringify(mergedTags),
      String(item.subject || '').trim().slice(0, 220),
      String(item.subject || '').trim().slice(0, 220),
      snippet,
      snippet,
      boostedScore,
      ts,
      ts,
      existing.id
    )
    .run();
  return 'updated';
}

app.post('/api/spam-buyers/upsert', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const webhookOk = await checkWebhookAuth(c.req.raw, c.env);
  if (!webhookOk && ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  const body = await c.req.json<{ items?: Array<Record<string, unknown>> } | Record<string, unknown>>();
  const items = Array.isArray((body as { items?: unknown[] }).items)
    ? ((body as { items: Array<Record<string, unknown>> }).items)
    : [body as Record<string, unknown>];

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of items) {
    const res = await upsertSpamProspectRecord(c.env.DB, {
      sender_email: String(item.sender_email || item.from_email || ''),
      sender_name: String(item.sender_name || item.from_name || ''),
      subject: String(item.subject || ''),
      body_text: String(item.body_text || item.snippet || ''),
      source_channel: String(item.source_channel || 'imap_junk'),
      received_at: item.received_at ? String(item.received_at) : undefined,
    });
    if (res === 'inserted') inserted++;
    else if (res === 'updated') updated++;
    else skipped++;
  }
  if (inserted > 0 || updated > 0) _monetizeOverviewCache = null;
  return c.json({ ok: true, inserted, updated, skipped });
});

app.post('/api/spam-buyers/import-inquiries', async (c) => {
  const body = await c.req.json<{ include_all?: boolean }>().catch(() => ({} as { include_all?: boolean }));
  const includeAll = body.include_all !== false; // Default true: pull spam + B2B agency pitches from all inquiries
  const statusClause = includeAll ? "status IN ('spam', 'new', 'reviewed')" : "status = 'spam'";
  const { results } = await c.env.DB.prepare(
    `SELECT name, email, requirement, status, created_at FROM inquiries
     WHERE TRIM(COALESCE(email, '')) != ''
       AND ${statusClause}
       AND LOWER(TRIM(email)) NOT LIKE '%@bootstrapdigitalgroup.com'
       AND LOWER(TRIM(email)) NOT LIKE '%@cakeboot.com'
       AND LOWER(TRIM(email)) != 'christhompson0531@gmail.com'
       AND LOWER(TRIM(email)) NOT IN (SELECT LOWER(TRIM(sender_email)) FROM spam_prospects)`
  ).all<{ name: string; email: string; requirement: string; status: string; created_at: string }>();

  let inserted = 0;
  let updated = 0;
  for (const r of results || []) {
    const out = await upsertSpamProspectRecord(c.env.DB, {
      sender_email: r.email,
      sender_name: r.name,
      subject: r.status === 'spam' ? 'Website Contact Form Pitch' : 'Website Inquiry Contact',
      body_text: r.requirement,
      source_channel: r.status === 'spam' ? 'wp_inquiry_spam' : 'wp_inquiry_all',
      received_at: r.created_at,
    });
    if (out === 'inserted') inserted++;
    else if (out === 'updated') updated++;
  }
  return c.json({ ok: true, scanned: (results || []).length, inserted, updated, includeAll });
});

app.patch('/api/spam-buyers/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json<Record<string, unknown>>();
  const allowedStatuses = ['captured', 'qualified_buyer', 'counter_offered', 'replied', 'customer', 'do_not_contact', 'ignored_scam'];
  const st = body.status ? String(body.status) : null;
  if (st && !allowedStatuses.includes(st)) return c.json({ error: 'Invalid status' }, 400);

  await c.env.DB.prepare(`
    UPDATE spam_prospects SET
      status = COALESCE(?, status),
      pitch_category = COALESCE(?, pitch_category),
      draft_subject = COALESCE(?, draft_subject),
      draft_body = COALESCE(?, draft_body),
      revenue_earned = COALESCE(?, revenue_earned),
      notes = COALESCE(?, notes),
      updated_at = datetime('now')
    WHERE id = ?
  `)
    .bind(
      st,
      body.pitch_category ? String(body.pitch_category) : null,
      body.draft_subject !== undefined ? String(body.draft_subject) : null,
      body.draft_body !== undefined ? String(body.draft_body) : null,
      body.revenue_earned !== undefined ? Number(body.revenue_earned || 0) : null,
      body.notes !== undefined ? String(body.notes) : null,
      id
    )
    .run();

  if (st === 'do_not_contact') {
    const row = await c.env.DB.prepare('SELECT sender_email, sender_domain FROM spam_prospects WHERE id = ?')
      .bind(id)
      .first<{ sender_email: string; sender_domain: string }>();
    if (row) {
      await recordLeadOptOut(c.env.DB, {
        email: row.sender_email,
        rootDomain: row.sender_domain,
        source: 'manual',
        reason: 'Spam buyer marked Do Not Contact',
      });
    }
  }
  _monetizeOverviewCache = null;
  return c.json({ ok: true, id });
});

async function countSpamOffersSentToday(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS cnt FROM spam_prospects WHERE pitched_at IS NOT NULL AND date(pitched_at) = date('now')")
    .first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

async function getSpamAutoSendReadyCount(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM spam_prospects
       WHERE status = 'qualified_buyer'
         AND pitched_at IS NULL
         AND unsubscribed_at IS NULL
         AND COALESCE(TRIM(sender_email), '') != ''
         AND COALESCE(TRIM(draft_body), '') != ''
         AND NOT EXISTS (
           SELECT 1 FROM lead_do_not_contact d
           WHERE (d.email != '' AND lower(d.email) = lower(spam_prospects.sender_email))
              OR (d.root_domain != '' AND lower(d.root_domain) = lower(spam_prospects.sender_domain))
         )`
    )
    .first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

async function sendSpamBuyerOfferEmail(
  env: AppEnv,
  reqUrl: string,
  row: Record<string, unknown>,
  opts: { toEmail?: string; subject?: string; message?: string; testMode: boolean }
): Promise<{ ok: boolean; status?: number; error?: string; sentTo?: string; testMode?: boolean; unsubscribeUrl?: string; messageId?: string; rateLimited?: boolean }> {
  const id = Number(row.id);
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return { ok: false, status: 400, error: 'BREVO_API_KEY is not configured.' };

  const testEmail = env.STAGING_TEST_EMAIL || 'info@bootstrapdigitalgroup.com';
  const targetEmail = String(opts.toEmail || row.sender_email || '').trim().toLowerCase();

  const dnc = await lookupDncGuardrail(env.DB, targetEmail, String(row.sender_domain || ''));
  if (!opts.testMode && (dnc.blocked || row.status === 'do_not_contact' || Boolean(row.unsubscribed_at))) {
    return { ok: false, status: 409, error: `GUARDRAIL BLOCKED: ${targetEmail} requested no contact.` };
  }

  let unsubTok = String(row.unsubscribe_token || '').trim();
  if (!unsubTok) {
    unsubTok = generateUrlSafeToken(20);
    await env.DB.prepare('UPDATE spam_prospects SET unsubscribe_token = ? WHERE id = ?').bind(unsubTok, id).run();
  }
  const baseUrl = getAppBaseUrl(env, reqUrl);
  const unsubUrl = `${baseUrl}/unsubscribe-buyer/${encodeURIComponent(unsubTok)}`;
  const cs = await getCompanySettings(env.DB, env);
  const fromEmail = env.OUTREACH_SENDER_EMAIL || env.SENDER_EMAIL || 'info@bootstrapdigitalgroup.com';
  const fromName = env.SENDER_NAME || cs.company_name;

  let subject = String(opts.subject || row.draft_subject || 'Overflow SMB Audit Leads — Bootstrap Digital Group').trim();
  if (opts.testMode && !subject.toUpperCase().includes('[TEST]')) subject = `[TEST] ${subject}`;
  const plainBody = String(opts.message || row.draft_body || '').trim();
  if (!plainBody) return { ok: false, status: 400, error: 'Message body cannot be empty.' };

  const formatted = formatOutreachEmailWithUnsubscribe({
    plainBody,
    unsubscribeUrl: unsubUrl,
    companyName: cs.company_name,
    isTestMode: opts.testMode,
    intendedEmail: targetEmail,
    rootDomain: String(row.sender_domain || ''),
  });

  const sendTo = opts.testMode ? testEmail : targetEmail;
  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      replyTo: { email: fromEmail, name: fromName },
      to: [{ email: sendTo }],
      subject,
      htmlContent: formatted.htmlContent,
      textContent: formatted.textContent,
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      tags: opts.testMode ? ['bdg-spam-monetize', 'staging-test'] : ['bdg-spam-monetize'],
    }),
  });
  const respData = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status === 429 ? 429 : 502,
      rateLimited: resp.status === 429,
      error: respData.message || `Brevo HTTP ${resp.status}`,
    };
  }

  if (!opts.testMode) {
    await env.DB.prepare(
      `UPDATE spam_prospects SET
        status = CASE WHEN status IN ('replied', 'customer') THEN status ELSE 'counter_offered' END,
        pitched_at = datetime('now'),
        brevo_message_id = ?,
        draft_subject = ?,
        draft_body = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(respData.messageId || '', subject, plainBody, id)
      .run();
  }
  return { ok: true, sentTo: sendTo, testMode: opts.testMode, unsubscribeUrl: unsubUrl, messageId: respData.messageId || '' };
}

async function checkEmailDomainHasMx(email: string): Promise<boolean> {
  const em = String(email || '').trim().toLowerCase();
  const at = em.lastIndexOf('@');
  if (at <= 0) return false;
  const dom = em.slice(at + 1);
  if (!dom || !dom.includes('.')) return false;
  try {
    const res = await fetch(`https://1.1.1.1/dns-query?name=${encodeURIComponent(dom)}&type=MX`, {
      headers: { Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return true; // fail open only on DoH HTTP error
    const data = (await res.json()) as { Status?: number; Answer?: Array<{ type?: number }> };
    return data.Status === 0 && Array.isArray(data.Answer) && data.Answer.some((a) => a.type === 15);
  } catch {
    return true; // fail open on transient network timeout
  }
}

async function runSpamBuyerAutoSendBatch(
  env: AppEnv,
  opts: { maxToSend?: number; reqUrl?: string; ignoreEnabledFlag?: boolean } = {}
): Promise<{
  skipped?: boolean;
  reason?: string;
  dailyCap: number;
  sentTodayBefore: number;
  sentNow: number;
  sentTodayAfter: number;
  sentBuyers: Array<{ id: number; email: string; messageId: string }>;
  errors: Array<{ id: number; email: string; error: string }>;
}> {
  const cs = await getCompanySettings(env.DB, env);
  const dailyCap = cs.spam_auto_send_daily_cap;

  if (env.STAGING_MODE === 'true') {
    return { skipped: true, reason: 'staging_mode', dailyCap, sentTodayBefore: 0, sentNow: 0, sentTodayAfter: 0, sentBuyers: [], errors: [] };
  }
  if (!env.BREVO_API_KEY?.trim()) {
    return { skipped: true, reason: 'missing_brevo_key', dailyCap, sentTodayBefore: 0, sentNow: 0, sentTodayAfter: 0, sentBuyers: [], errors: [] };
  }
  if (!opts.ignoreEnabledFlag && !cs.spam_auto_send_enabled) {
    const sentTodayBefore = await countSpamOffersSentToday(env.DB);
    return { skipped: true, reason: 'disabled', dailyCap, sentTodayBefore, sentNow: 0, sentTodayAfter: sentTodayBefore, sentBuyers: [], errors: [] };
  }

  const sentTodayBefore = await countSpamOffersSentToday(env.DB);
  const remaining = Math.max(0, dailyCap - sentTodayBefore);
  if (remaining <= 0) {
    return { skipped: true, reason: 'daily_cap_reached', dailyCap, sentTodayBefore, sentNow: 0, sentTodayAfter: sentTodayBefore, sentBuyers: [], errors: [] };
  }

  const limit = Math.max(1, Math.min(5, remaining, Math.round(Number(opts.maxToSend ?? 2))));
  const { results } = await env.DB.prepare(
    `SELECT * FROM spam_prospects
     WHERE status = 'qualified_buyer'
       AND pitched_at IS NULL
       AND replied_at IS NULL
       AND COALESCE(TRIM(reply_snippet), '') = ''
       AND unsubscribed_at IS NULL
       AND COALESCE(TRIM(sender_email), '') != ''
       AND COALESCE(TRIM(draft_body), '') != ''
       AND NOT EXISTS (
         SELECT 1 FROM lead_do_not_contact d
         WHERE (d.email != '' AND lower(d.email) = lower(spam_prospects.sender_email))
            OR (d.root_domain != '' AND lower(d.root_domain) = lower(spam_prospects.sender_domain))
       )
       AND NOT EXISTS (
         SELECT 1 FROM leads l
         WHERE lower(trim(l.contact_email)) = lower(trim(spam_prospects.sender_email))
           AND (l.replied_at IS NOT NULL OR l.status IN ('replied', 'won', 'do_not_contact'))
       )
     ORDER BY buyer_fit_score DESC, pitch_count DESC, id ASC
     LIMIT ?`
  )
    .bind(limit * 3)
    .all<Record<string, unknown>>();

  const sentBuyers: Array<{ id: number; email: string; messageId: string }> = [];
  const errors: Array<{ id: number; email: string; error: string }> = [];
  const reqUrl = opts.reqUrl || env.APP_BASE_URL || 'https://cakeboot.bootstrapdigitalgroup.com';

  for (let i = 0; i < (results || []).length; i++) {
    if (sentBuyers.length >= limit) break;
    const row = results![i];
    const em = String(row.sender_email || '').trim().toLowerCase();
    const hasMx = await checkEmailDomainHasMx(em);
    if (!hasMx) {
      await env.DB.prepare("UPDATE spam_prospects SET status = 'do_not_contact', updated_at = datetime('now') WHERE id = ?")
        .bind(Number(row.id))
        .run()
        .catch(() => {});
      continue;
    }
    if (sentBuyers.length > 0) await sleepMs(1500);
    const res = await sendSpamBuyerOfferEmail(env, reqUrl, row, { testMode: false });
    if (res.ok) {
      sentBuyers.push({ id: Number(row.id), email: String(row.sender_email || ''), messageId: res.messageId || '' });
    } else {
      errors.push({ id: Number(row.id), email: String(row.sender_email || ''), error: res.error || 'Unknown error' });
      if (res.rateLimited) break;
    }
  }

  return {
    dailyCap,
    sentTodayBefore,
    sentNow: sentBuyers.length,
    sentTodayAfter: sentTodayBefore + sentBuyers.length,
    sentBuyers,
    errors,
  };
}

app.get('/api/spam-buyers/auto-send', async (c) => {
  const cs = await getCompanySettings(c.env.DB, c.env);
  const [sentToday, readyCount] = await Promise.all([
    countSpamOffersSentToday(c.env.DB),
    getSpamAutoSendReadyCount(c.env.DB),
  ]);
  return c.json({
    enabled: cs.spam_auto_send_enabled,
    dailyCap: cs.spam_auto_send_daily_cap,
    sentToday,
    remainingToday: Math.max(0, cs.spam_auto_send_daily_cap - sentToday),
    readyCount,
    stagingMode: c.env.STAGING_MODE === 'true',
  });
});

app.patch('/api/spam-buyers/auto-send', async (c) => {
  const b = await c.req.json<{ enabled?: boolean; dailyCap?: number }>().catch(() => ({} as { enabled?: boolean; dailyCap?: number }));
  const enabledVal = b.enabled !== undefined ? (b.enabled ? 1 : 0) : null;
  const dailyCapVal = b.dailyCap !== undefined ? Math.max(1, Math.min(200, Math.round(Number(b.dailyCap)))) : null;
  await c.env.DB.prepare(
    `UPDATE company_settings SET
      spam_auto_send_enabled = COALESCE(?, spam_auto_send_enabled),
      spam_auto_send_daily_cap = COALESCE(?, spam_auto_send_daily_cap),
      updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(enabledVal, dailyCapVal)
    .run();
  _companySettingsCache = null;
  _campaignsCache = null;

  if (dailyCapVal !== null) {
    await c.env.DB.prepare(
      `UPDATE lead_campaigns SET daily_cap = ?, updated_at = datetime('now') WHERE slug = 'bdg-spam-buyers'`
    )
      .bind(dailyCapVal)
      .run();
  }

  const cs = await getCompanySettings(c.env.DB, c.env);
  const [sentToday, readyCount] = await Promise.all([
    countSpamOffersSentToday(c.env.DB),
    getSpamAutoSendReadyCount(c.env.DB),
  ]);
  return c.json({
    ok: true,
    enabled: cs.spam_auto_send_enabled,
    dailyCap: cs.spam_auto_send_daily_cap,
    sentToday,
    remainingToday: Math.max(0, cs.spam_auto_send_daily_cap - sentToday),
    readyCount,
  });
});

app.post('/api/spam-buyers/auto-send/run', async (c) => {
  const b = await c.req.json<{ maxToSend?: number }>().catch(() => ({} as { maxToSend?: number }));
  const result = await runSpamBuyerAutoSendBatch(c.env, {
    maxToSend: b.maxToSend ?? 1,
    reqUrl: c.req.url,
    ignoreEnabledFlag: true,
  });
  return c.json({ ok: result.errors.length === 0 || result.sentNow > 0, ...result });
});

app.post('/api/spam-buyers/:id/send-sample-5', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT * FROM spam_prospects WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Spam buyer not found' }, 404);
  const sampleRows = await pullRotatingSample5Pack(c.env.DB);
  if (!sampleRows.length) return c.json({ error: 'No eligible partner_pool leads available for a sample pack.' }, 400);
  const sampleLines = sampleRows
    .map((r, idx) => `${idx + 1}. ${r.company_name || r.root_domain} (${r.city || 'Bay Area'}) — ${r.category || 'SMB'} — ${r.contact_email}`)
    .join('\n');
  const subject = `Your Fresh 5-Lead Sample Pack — Bootstrap Digital Group`;
  const message =
    `Hi there,\n\nHere is a fresh rotated 5-lead sample pack from our pre-audited US/California SMB pool (verified website issues + MX-checked emails):\n\n` +
    `${sampleLines}\n\n` +
    `Pricing:\n• Intro Special — 50 pre-audited SMBs (verified website bugs + MX-checked emails): $50 one-time ($1/lead, normally $125)\n• Ongoing fresh monthly feed: $149/mo\n\n` +
    `Reply if you'd like to grab the $50 intro 50-pack!\n\nBest,\nChris Thompson\nBootstrap Digital Group | San Jose, CA`;
  const isStaging = c.env.STAGING_MODE === 'true';
  const res = await sendSpamBuyerOfferEmail(c.env, c.req.url, row, { subject, message, testMode: isStaging });
  if (!res.ok) return c.json({ error: res.error || 'Send failed' }, (res.status || 502) as 400 | 409 | 429 | 502);
  return c.json({ ...res, sampleCount: sampleRows.length, sampleDomains: sampleRows.map((r) => r.root_domain) });
});

app.post('/api/spam-buyers/:id/send-offer', async (c) => {
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare('SELECT * FROM spam_prospects WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Spam buyer not found' }, 404);
  const body = await c.req.json<{ to_email?: string; subject?: string; message?: string; test_mode?: boolean }>();
  const isStaging = c.env.STAGING_MODE === 'true';
  const isTestMode = isStaging ? true : Boolean(body.test_mode);
  const res = await sendSpamBuyerOfferEmail(c.env, c.req.url, row, {
    toEmail: body.to_email,
    subject: body.subject,
    message: body.message,
    testMode: isTestMode,
  });
  if (!res.ok) return c.json({ error: res.error || 'Send failed' }, (res.status || 502) as 400 | 409 | 429 | 502);
  return c.json(res);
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
  const rawManaged = Array.isArray(b.managed_client_ids) ? b.managed_client_ids : [];
  const cleanManaged = rawManaged.includes('all')
    ? ['all']
    : Array.from(new Set(rawManaged.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
  if (role !== 'candidate' && cleanManaged.length === 0) {
    return c.json({ error: 'Clients managed is required — select All Clients or at least one client.' }, 400);
  }
  const managedJson = JSON.stringify(cleanManaged);
  const res = await c.env.DB.prepare(
    `INSERT INTO team_members (role, name, email, mobile, city, state, profile_link, notes, status, managed_client_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  )
    .bind(role, name, email, String(b.mobile || ''), String(b.city || ''), String(b.state || ''), sanitizeHttpUrl(b.profile_link), String(b.notes || ''), managedJson)
    .run();
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'team.create', target: `${name} (${role})` });
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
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
  let nextManagedJson: string | null = null;
  if (b.managed_client_ids !== undefined) {
    const rawManaged = Array.isArray(b.managed_client_ids) ? b.managed_client_ids : [];
    const cleanManaged = rawManaged.includes('all')
      ? ['all']
      : Array.from(new Set(rawManaged.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
    nextManagedJson = JSON.stringify(cleanManaged);
  }
  await c.env.DB.prepare(
    `UPDATE team_members SET
      name = COALESCE(NULLIF(?, ''), name),
      role = COALESCE(?, role),
      email = COALESCE(?, email),
      mobile = COALESCE(?, mobile),
      city = COALESCE(?, city),
      state = COALESCE(?, state),
      status = COALESCE(?, status),
      managed_client_ids = COALESCE(?, managed_client_ids)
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
      nextManagedJson,
      id
    )
    .run();
  _companySettingsCache = null;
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
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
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
      hasBrevoKey: settings.has_brevo_api_key,
      hasBraveKey: settings.has_brave_api_key,
      hasApiToken: Boolean(c.env.API_TOKEN),
      hasAdminPassword: Boolean(c.env.ADMIN_PASSWORD),
      adminTotpEnabled: settings.admin_totp_enabled,
      sessionTtlDays: settings.session_ttl_days,
    },
  });
});

app.patch('/api/settings', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  const companyName = b.company_name !== undefined ? String(b.company_name).trim() : null;
  if (companyName !== null && !companyName) {
    return c.json({ error: 'Company name cannot be empty' }, 400);
  }
  const ttlDays = b.session_ttl_days !== undefined ? Math.max(1, Math.min(30, Math.round(Number(b.session_ttl_days)))) : null;
  const braveKeyRaw = b.brave_api_key !== undefined ? String(b.brave_api_key).trim() : '';
  const clearBraveKey = Boolean(b.clear_brave_api_key);
  const braveKeyEnc = clearBraveKey ? '' : braveKeyRaw ? await encryptVaultText(braveKeyRaw, c.env) : null;
  const braveKeyHint = clearBraveKey ? '' : braveKeyRaw ? maskApiKeyHint(braveKeyRaw) : null;
  const braveQuota = b.brave_monthly_quota !== undefined ? Math.max(0, Math.min(1000000, Math.round(Number(b.brave_monthly_quota)))) : null;

  const brevoKeyRaw = b.brevo_api_key !== undefined ? String(b.brevo_api_key).trim() : '';
  const clearBrevoKey = Boolean(b.clear_brevo_api_key);
  const brevoKeyEnc = clearBrevoKey ? '' : brevoKeyRaw ? await encryptVaultText(brevoKeyRaw, c.env) : null;
  const brevoKeyHint = clearBrevoKey ? '' : brevoKeyRaw ? maskApiKeyHint(brevoKeyRaw) : null;

  const brevoWebhookRaw = b.brevo_webhook_secret !== undefined ? String(b.brevo_webhook_secret).trim() : '';
  const clearBrevoWebhook = Boolean(b.clear_brevo_webhook_secret);
  const brevoWebhookEnc = clearBrevoWebhook ? '' : brevoWebhookRaw ? await encryptVaultText(brevoWebhookRaw, c.env) : null;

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
      outreach_auto_send_enabled = COALESCE(?, outreach_auto_send_enabled),
      outreach_auto_send_daily_cap = COALESCE(?, outreach_auto_send_daily_cap),
      outreach_auto_send_campaign = COALESCE(NULLIF(?, ''), outreach_auto_send_campaign),
      admin_display_name = COALESCE(NULLIF(?, ''), admin_display_name),
      admin_avatar_url = COALESCE(?, admin_avatar_url),
      session_ttl_days = COALESCE(?, session_ttl_days),
      brave_enabled = COALESCE(?, brave_enabled),
      brave_monthly_quota = COALESCE(?, brave_monthly_quota),
      brave_api_key_enc = COALESCE(?, brave_api_key_enc),
      brave_api_key_hint = COALESCE(?, brave_api_key_hint),
      brevo_enabled = COALESCE(?, brevo_enabled),
      brevo_sender_name = COALESCE(?, brevo_sender_name),
      brevo_sender_email = COALESCE(?, brevo_sender_email),
      brevo_api_key_enc = COALESCE(?, brevo_api_key_enc),
      brevo_api_key_hint = COALESCE(?, brevo_api_key_hint),
      brevo_webhook_secret_enc = COALESCE(?, brevo_webhook_secret_enc),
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
      b.outreach_daily_cap !== undefined ? Math.max(0, Math.min(500, Math.round(Number(b.outreach_daily_cap)))) : null,
      b.outreach_auto_send_enabled !== undefined ? (b.outreach_auto_send_enabled ? 1 : 0) : null,
      b.outreach_auto_send_daily_cap !== undefined ? Math.max(1, Math.min(300, Math.round(Number(b.outreach_auto_send_daily_cap)))) : null,
      b.outreach_auto_send_campaign !== undefined ? String(b.outreach_auto_send_campaign).trim() : null,
      b.admin_display_name !== undefined ? String(b.admin_display_name).trim() : null,
      b.admin_avatar_url !== undefined ? sanitizeHttpUrl(b.admin_avatar_url) : null,
      ttlDays,
      b.brave_enabled !== undefined ? (b.brave_enabled ? 1 : 0) : null,
      braveQuota,
      braveKeyEnc,
      braveKeyHint,
      b.brevo_enabled !== undefined ? (b.brevo_enabled ? 1 : 0) : null,
      b.brevo_sender_name !== undefined ? String(b.brevo_sender_name).trim() : null,
      b.brevo_sender_email !== undefined ? String(b.brevo_sender_email).trim() : null,
      brevoKeyEnc,
      brevoKeyHint,
      brevoWebhookEnc
    )
    .run();
  _companySettingsCache = null;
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

async function getManagedClientScope(
  db: D1Database,
  ctx: { username: string; effectiveRole: AppRole; authMethod: string }
): Promise<{ isAll: boolean; ids: Set<number> }> {
  if (ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director || ctx.authMethod === 'bearer') {
    return { isAll: true, ids: new Set<number>() };
  }
  const email = String(ctx.username || '').trim().toLowerCase();
  if (!email.includes('@')) return { isAll: false, ids: new Set<number>() };
  const row = await db
    .prepare("SELECT managed_client_ids FROM team_members WHERE LOWER(TRIM(email)) = ? AND status = 'active' LIMIT 1")
    .bind(email)
    .first<{ managed_client_ids?: string }>();
  if (!row?.managed_client_ids) return { isAll: false, ids: new Set<number>() };
  try {
    const arr = JSON.parse(row.managed_client_ids);
    if (!Array.isArray(arr)) return { isAll: false, ids: new Set<number>() };
    if (arr.includes('all')) return { isAll: true, ids: new Set<number>() };
    return { isAll: false, ids: new Set<number>(arr.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)) };
  } catch {
    return { isAll: false, ids: new Set<number>() };
  }
}

app.post('/api/vault/groups', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const scope = await getManagedClientScope(c.env.DB, ctx);
  if (ctx.effectiveRole === 'partner' && !scope.isAll) {
    return c.json({ error: 'Only Admin, Director, or all-client Partners can create Vault groups.' }, 403);
  }
  const b = await c.req.json<{ name?: string; inactive?: boolean }>().catch(() => ({} as { name?: string; inactive?: boolean }));
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) return c.json({ error: 'Group name is required' }, 400);
  const inactiveVal = b.inactive ? 1 : 0;
  await c.env.DB.prepare(
    'INSERT INTO vault_groups (name, is_inactive) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET is_inactive = excluded.is_inactive'
  )
    .bind(name, inactiveVal)
    .run();
  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'vault.group_create',
    target: name,
  });
  return c.json({ ok: true, name, inactive: Boolean(inactiveVal) }, 201);
});

app.delete('/api/vault/groups', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  if (ctx.effectiveRole !== 'admin') {
    return c.json({ error: 'Access denied: Admin role required to remove Vault groups.' }, 403);
  }
  const b = await c.req.json<{ groupKey?: string; mode?: string; deleteAccounts?: boolean }>().catch(() => ({} as { groupKey?: string; mode?: string; deleteAccounts?: boolean }));
  const groupKey = String(b.groupKey || '').trim();
  const mode = b.mode === 'domain' ? 'domain' : 'client';
  if (!groupKey) return c.json({ error: 'groupKey is required' }, 400);

  let countRow: { cnt: number } | null;
  if (mode === 'domain') {
    countRow = await c.env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM domain_secrets WHERE LOWER(TRIM(domain)) = LOWER(TRIM(?))'
    )
      .bind(groupKey)
      .first<{ cnt: number }>();
  } else {
    countRow = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM domain_secrets
       WHERE LOWER(TRIM(COALESCE(
         (SELECT cl.name FROM clients cl WHERE cl.id = domain_secrets.client_id),
         NULLIF(TRIM(domain_secrets.customer_group), ''),
         'BDG / Internal'
       ))) = LOWER(TRIM(?))`
    )
      .bind(groupKey)
      .first<{ cnt: number }>();
  }

  const accountCount = countRow?.cnt ?? 0;
  if (accountCount > 0 && !b.deleteAccounts) {
    return c.json(
      { error: `Group "${groupKey}" contains ${accountCount} account(s). Confirm deletion to remove them.`, accountCount, requiresConfirm: true },
      409
    );
  }

  let deletedAccounts = 0;
  if (accountCount > 0) {
    const delRes = mode === 'domain'
      ? await c.env.DB.prepare('DELETE FROM domain_secrets WHERE LOWER(TRIM(domain)) = LOWER(TRIM(?))').bind(groupKey).run()
      : await c.env.DB.prepare(
          `DELETE FROM domain_secrets
           WHERE LOWER(TRIM(COALESCE(
             (SELECT cl.name FROM clients cl WHERE cl.id = domain_secrets.client_id),
             NULLIF(TRIM(domain_secrets.customer_group), ''),
             'BDG / Internal'
           ))) = LOWER(TRIM(?))`
        ).bind(groupKey).run();
    deletedAccounts = delRes.meta.changes;
  }

  if (mode === 'client') {
    await c.env.DB.prepare('DELETE FROM vault_groups WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))').bind(groupKey).run();
  }

  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'vault.group_delete',
    target: `${mode}:${groupKey}`,
    details: `deletedAccounts=${deletedAccounts}`,
  });
  return c.json({ ok: true, groupKey, deletedAccounts });
});

app.post('/api/vault/group-status', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const b = await c.req.json<{ groupKey?: string; mode?: string; inactive?: boolean }>().catch(() => ({} as { groupKey?: string; mode?: string; inactive?: boolean }));
  const groupKey = String(b.groupKey || '').trim();
  const mode = b.mode === 'domain' ? 'domain' : 'client';
  const inactiveVal = b.inactive ? 1 : 0;
  if (!groupKey) return c.json({ error: 'groupKey is required' }, 400);

  const scope = await getManagedClientScope(c.env.DB, ctx);
  if (ctx.effectiveRole === 'partner' && !scope.isAll) {
    return c.json({ error: 'Only Admin, Director, or all-client Partners can change group active status.' }, 403);
  }

  let res;
  if (mode === 'domain') {
    res = await c.env.DB.prepare(
      "UPDATE domain_secrets SET is_inactive = ?, updated_at = datetime('now') WHERE LOWER(TRIM(domain)) = LOWER(TRIM(?))"
    )
      .bind(inactiveVal, groupKey)
      .run();
  } else {
    res = await c.env.DB.prepare(
      `UPDATE domain_secrets
       SET is_inactive = ?, updated_at = datetime('now')
       WHERE LOWER(TRIM(COALESCE(
         (SELECT cl.name FROM clients cl WHERE cl.id = domain_secrets.client_id),
         NULLIF(TRIM(domain_secrets.customer_group), ''),
         'BDG / Internal'
       ))) = LOWER(TRIM(?))`
    )
      .bind(inactiveVal, groupKey)
      .run();
  }

  if (mode === 'client') {
    await c.env.DB.prepare('UPDATE vault_groups SET is_inactive = ? WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))')
      .bind(inactiveVal, groupKey)
      .run();
  }

  await logAudit(c.env.DB, c.req.raw, c.env, {
    actor: ctx.username,
    role: ctx.actualRole,
    action: 'vault.group_status',
    target: `${mode}:${groupKey}`,
    details: `inactive=${inactiveVal},updated=${res.meta.changes}`,
  });
  return c.json({ ok: true, groupKey, mode, inactive: Boolean(inactiveVal), updated: res.meta.changes });
});

app.get('/api/vault', async (c) => {
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const isVaultAdmin = ROLE_RANK[ctx.effectiveRole] >= ROLE_RANK.director;
  const isPartnerOnly = ctx.effectiveRole === 'partner';
  const scope = await getManagedClientScope(c.env.DB, ctx);
  const domain = (c.req.query('domain') || '').trim().toLowerCase();
  const clientId = (c.req.query('client_id') || '').trim();
  const category = (c.req.query('category') || 'all').trim().toLowerCase();
  const billing = isVaultAdmin ? (c.req.query('billing') || 'all').trim().toLowerCase() : 'all';
  const q = (c.req.query('q') || '').trim().toLowerCase();

  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (!isVaultAdmin) {
    clauses.push("ds.category != 'registrar'");
  }
  // Partners ONLY see assigned customer vault items (never internal/unassigned)
  if (isPartnerOnly) {
    clauses.push('ds.client_id IS NOT NULL');
    if (!scope.isAll) {
      if (scope.ids.size === 0) {
        clauses.push('1=0');
      } else {
        const idList = [...scope.ids];
        clauses.push(`ds.client_id IN (${idList.map(() => '?').join(',')})`);
        binds.push(...idList);
      }
    }
  }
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
    if (isVaultAdmin) {
      clauses.push(
        '(LOWER(ds.domain) LIKE ? OR LOWER(ds.customer_group) LIKE ? OR LOWER(COALESCE(cl.name, "")) LIKE ? OR LOWER(ds.account_label) LIKE ? OR LOWER(ds.username) LIKE ? OR LOWER(ds.login_url) LIKE ? OR LOWER(ds.payment_cards_json) LIKE ?)'
      );
      const like = `%${q}%`;
      binds.push(like, like, like, like, like, like, like);
    } else {
      clauses.push(
        '(LOWER(ds.domain) LIKE ? OR LOWER(ds.customer_group) LIKE ? OR LOWER(COALESCE(cl.name, "")) LIKE ? OR LOWER(ds.account_label) LIKE ? OR LOWER(ds.username) LIKE ? OR LOWER(ds.login_url) LIKE ?)'
      );
      const like = `%${q}%`;
      binds.push(like, like, like, like, like, like);
    }
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const nonAdminScope = isVaultAdmin ? '' : "WHERE category != 'registrar'";
  const clientCountFilter = isVaultAdmin ? '' : "AND ds.category != 'registrar'";
  const [rowsRes, domRes, sitesRes, clientsRes, customGroupsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ds.id, ds.site_id, ds.client_id, cl.name AS client_name, cl.status AS client_status, ds.domain, ds.customer_group,
              ds.account_label, ds.category, ds.login_url, ds.username, ds.is_inactive,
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
       ${nonAdminScope}
       GROUP BY domain
       ORDER BY domain ASC`
    ).all(),
    c.env.DB.prepare('SELECT id, domain, client_id FROM sites ORDER BY domain ASC').all(),
    c.env.DB.prepare(
      `SELECT c.id, c.name, c.status,
              (SELECT COUNT(*) FROM domain_secrets ds WHERE ds.client_id = c.id ${clientCountFilter}) AS secret_count
       FROM clients c ORDER BY c.name ASC`
    ).all(),
    c.env.DB.prepare('SELECT id, name, is_inactive FROM vault_groups ORDER BY name ASC').all().catch(() => ({ results: [] })),
  ]);

  const enriched = (rowsRes.results || []).map((row) => {
    const rowClientId = Number(row.client_id || 0);
    const canReveal = isVaultAdmin || scope.isAll || (rowClientId > 0 && scope.ids.has(rowClientId));
    const accessReason = canReveal ? '' : 'Restricted: You are not assigned to this client. Ask Admin to add it under Clients Managed.';
    if (!isVaultAdmin) {
      return {
        ...row,
        can_reveal: canReveal,
        access_denied_reason: accessReason,
        billing_monitored: 0,
        payment_cards_json: '[]',
        payment_verified_at: '',
        payment_cards: [],
        payment_health: evaluateAccountPaymentHealth(false, [], 62),
      };
    }
    const monitored = Boolean(Number(row.billing_monitored || 0));
    const cards = parseStoredPaymentCards(row.payment_cards_json);
    const health = evaluateAccountPaymentHealth(monitored, cards, 62);
    return {
      ...row,
      can_reveal: true,
      access_denied_reason: '',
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
    scoped: !isVaultAdmin,
    secrets,
    domains: domRes.results || [],
    knownSites: sitesRes.results || [],
    clients: clientsRes.results || [],
    customGroups: isPartnerOnly ? [] : (customGroupsRes.results || []),
  });
});

async function computeVaultPaymentHealth(db: D1Database, warnDays = 62, evalMs = Date.now()) {
  const rowsRes = await db
    .prepare(
      `SELECT ds.id, ds.client_id, cl.name AS client_name, cl.status AS client_status,
              ds.domain, ds.customer_group, ds.account_label, ds.category, ds.login_url, ds.username,
              ds.billing_monitored, ds.payment_cards_json, ds.payment_verified_at, ds.updated_at
       FROM domain_secrets ds
       LEFT JOIN clients cl ON cl.id = ds.client_id
       WHERE ds.billing_monitored = 1
       ORDER BY COALESCE(cl.name, ds.customer_group, ds.domain) ASC, ds.account_label ASC`
    )
    .all<Record<string, unknown>>();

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

  return {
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
  };
}

app.get('/api/vault/payment-health', async (c) => {
  const rawWarn = Number(c.req.query('warn_days') || 62);
  const warnDays = Number.isFinite(rawWarn) ? Math.min(365, Math.max(7, Math.floor(rawWarn))) : 62;
  const asOfParam = (c.req.query('as_of') || '').trim();
  let evalMs = Date.now();
  if (/^\d{4}-\d{2}-\d{2}$/.test(asOfParam)) {
    const parsedMs = Date.parse(`${asOfParam}T12:00:00Z`);
    if (Number.isFinite(parsedMs)) evalMs = parsedMs;
  }
  const data = await computeVaultPaymentHealth(c.env.DB, warnDays, evalMs);
  return c.json(data, 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/vault', async (c) => {
  const b = await c.req.json<Record<string, unknown>>();
  let domain = normalizeVaultDomain(String(b.domain || ''));
  const accountLabel = String(b.account_label || '').trim();
  const explicitClientId = b.client_id ? Number(b.client_id) : null;
  const ctxCreate = await resolveRequestRole(c.req.raw, c.env);
  const scopeCreate = await getManagedClientScope(c.env.DB, ctxCreate);
  if (!scopeCreate.isAll && (!explicitClientId || !scopeCreate.ids.has(explicitClientId))) {
    return c.json({ error: 'Restricted: You can only add secrets for clients assigned to you.' }, 403);
  }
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
  _companySettingsCache = null;
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.create', target: `${domain} / ${accountLabel}` });
  const newClientId = Number(res.meta.last_row_id);
  const bEmail = String(body.billing_email || '').trim().toLowerCase();
  if (bEmail && bEmail.includes('@')) {
    await autoSubscribeNewsletter(c.env.DB, {
      email: bEmail,
      name,
      companyName: name,
      clientId: newClientId,
      source: 'auto_new_client',
    });
  }
  return c.json({ ok: true, id: newClientId }, 201);
});

app.patch('/api/vault/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<Record<string, unknown>>();
  const existing = await c.env.DB.prepare('SELECT * FROM domain_secrets WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Secret not found' }, 404);
  const ctxEdit = await resolveRequestRole(c.req.raw, c.env);
  const scopeEdit = await getManagedClientScope(c.env.DB, ctxEdit);
  if (!scopeEdit.isAll && (!existing.client_id || !scopeEdit.ids.has(Number(existing.client_id)))) {
    return c.json({ error: 'Restricted: You are not assigned to this client.' }, 403);
  }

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
  _companySettingsCache = null;
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.update', target: `${domain} / ${String(existing.account_label || '')}` });
  return c.json({ ok: true, id });
});

app.post('/api/vault/:id/totp', async (c) => {
  const id = Number(c.req.param('id'));
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const scope = await getManagedClientScope(c.env.DB, ctx);
  const row = await c.env.DB.prepare('SELECT id, client_id, domain, account_label, category, totp_secret_enc FROM domain_secrets WHERE id = ?')
    .bind(id)
    .first<{ id: number; client_id: number | null; domain: string; account_label: string; category: string; totp_secret_enc: string }>();
  if (!row || !row.totp_secret_enc) return c.json({ error: 'No 2FA seed configured for this account' }, 404);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director && row.category === 'registrar') {
    return c.json({ error: 'Access denied: Registrar secrets require Director or Admin role.' }, 403);
  }
  if (!scope.isAll && (!row.client_id || !scope.ids.has(Number(row.client_id)))) {
    await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.totp_denied', target: `${row.domain} / ${row.account_label}` });
    return c.json({ error: 'Restricted: You are not assigned to this client.' }, 403);
  }
  const seed = await decryptVaultText(row.totp_secret_enc, c.env);
  if (!seed) return c.json({ error: 'Unable to decrypt 2FA seed' }, 500);
  const totp = await generateTotpCode(seed);
  await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.totp', target: `${row.domain} / ${row.account_label}` });
  return c.json({ ok: true, id: row.id, ...totp }, 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/vault/:id/reveal', async (c) => {
  const id = Number(c.req.param('id'));
  const ctx = await resolveRequestRole(c.req.raw, c.env);
  const scope = await getManagedClientScope(c.env.DB, ctx);
  const row = await c.env.DB.prepare('SELECT id, client_id, domain, account_label, category, password_enc, notes_enc, backup_codes_enc, has_totp FROM domain_secrets WHERE id = ?')
    .bind(id)
    .first<{ id: number; client_id: number | null; domain: string; account_label: string; category: string; password_enc: string; notes_enc: string; backup_codes_enc: string; has_totp: number }>();
  if (!row) return c.json({ error: 'Secret not found' }, 404);
  if (ROLE_RANK[ctx.effectiveRole] < ROLE_RANK.director && row.category === 'registrar') {
    return c.json({ error: 'Access denied: Registrar secrets require Director or Admin role.' }, 403);
  }
  if (!scope.isAll && (!row.client_id || !scope.ids.has(Number(row.client_id)))) {
    await logAudit(c.env.DB, c.req.raw, c.env, { actor: ctx.username, role: ctx.actualRole, action: 'vault.reveal_denied', target: `${row.domain} / ${row.account_label}` });
    return c.json({ error: 'Restricted: You are not assigned to this client.' }, 403);
  }
  const [password, notes, backup_codes] = await Promise.all([
    decryptVaultText(row.password_enc, c.env),
    decryptVaultText(row.notes_enc, c.env),
    decryptVaultText(row.backup_codes_enc, c.env),
  ]);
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

async function processPendingIntakeAutoReplies(env: AppEnv): Promise<{ sent: number }> {
  if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) return { sent: 0 };
  const { results } = await env.DB.prepare(
    `SELECT * FROM client_intake_tokens
     WHERE submitted_at IS NOT NULL
       AND auto_reply_sent_at IS NULL
       AND COALESCE(auto_reply_canceled, 0) = 0
       AND COALESCE(auto_reply_confidence, 0) >= 85
       AND auto_reply_send_after IS NOT NULL
       AND auto_reply_send_after <= datetime('now')
       AND COALESCE(contact_email, '') != ''
     LIMIT 5`
  ).all<Record<string, unknown>>();

  let sent = 0;
  for (const r of results || []) {
    const toEmail = String(r.contact_email || '').trim().toLowerCase();
    const subject = String(r.auto_reply_subject || '').trim();
    const body = String(r.auto_reply_body || '').trim();
    if (!toEmail || !subject || !body) continue;
    const htmlContent = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14.5px;line-height:1.6;color:#0f172a;white-space:pre-wrap;">${escapeHtml(body)}</div>`;
    const ok = await sendAuthEmailViaBrevo(env, { toEmail, subject, htmlContent, textContent: body });
    if (ok) {
      sent++;
      await env.DB.prepare("UPDATE client_intake_tokens SET auto_reply_sent_at = datetime('now') WHERE id = ?")
        .bind(Number(r.id))
        .run();
      await env.DB.prepare(
        `INSERT INTO lead_outreach_attempts (lead_id, campaign, root_domain, to_email, from_email, subject, delivery_status, direction, body_text, sent_at)
         VALUES (?, 'intake-auto-reply', ?, ?, 'info@bootstrapdigitalgroup.com', ?, 'sent', 'outbound', ?, datetime('now'))`
      )
        .bind(r.lead_id ? Number(r.lead_id) : null, String(r.domain || ''), toEmail, subject, body)
        .run()
        .catch(() => {});
    }
  }
  return { sent };
}

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: AppEnv, ctx: ExecutionContext): Promise<void> {
    if (env.STAGING_MODE === 'true' || !env.BREVO_API_KEY?.trim()) return;
    const now = new Date();
    const min = now.getUTCMinutes();
    const isTopOrHalf = min < 15 || (min >= 30 && min < 45);
    const tasks: Promise<unknown>[] = [];

    // Check scheduled heavy slots first so cf-brevo-sync yields on :00 spikes (keeps every invocation well under CF's 50-subrequest free limit)
    const ptParts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(now);
    const ptWeekday = ptParts.find((p) => p.type === 'weekday')?.value || '';
    const isPtWeekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(ptWeekday);
    const ptHour = Number(ptParts.find((p) => p.type === 'hour')?.value || -1);
    const ptMin = Number(ptParts.find((p) => p.type === 'minute')?.value || -1);

    const runNightly = now.getUTCHours() === 9 && min < 15;
    const runSitesHealth = now.getUTCHours() % 6 === 0 && min < 15;
    const runGrowthAdvisor = ptHour === 7 && ptMin < 15;
    const runHotOpens = isPtWeekday && ptHour === 8 && ptMin < 15;
    const runMonthlyDigest = now.getUTCDate() === 1 && now.getUTCHours() === 16 && min < 15;
    const hasTopSlotJob = runNightly || runSitesHealth || runGrowthAdvisor || runHotOpens || runMonthlyDigest;

    if (isTopOrHalf) {
      if (!hasTopSlotJob) {
        tasks.push(executeCloudflareAutomation('cf-brevo-sync', env, 'cron'));
      }
    } else {
      const runDay5 = now.getUTCHours() === 18 && min >= 15 && min < 30;
      const runPaymentAudit = now.getUTCDay() === 1 && now.getUTCHours() === 14 && min >= 15 && min < 30;
      tasks.push(
        executeCloudflareAutomation('cf-outreach-send', env, 'cron'),
        executeCloudflareAutomation('cf-spam-send', env, 'cron'),
        runAiAutoReplyBatch(env, { maxToSend: 3 }),
        processPendingIntakeAutoReplies(env)
      );
      if (!runDay5 && !runPaymentAudit) {
        tasks.push(executeCloudflareAutomation('cf-watchdog', env, 'cron'));
      }
      if (runDay5) tasks.push(executeCloudflareAutomation('cf-day5-followup', env, 'cron'));
      if (runPaymentAudit) tasks.push(executeCloudflareAutomation('cf-payment-audit', env, 'cron'));
    }
    if (runNightly) {
      tasks.push(
        executeCloudflareAutomation('cf-passthrough-reconcile', env, 'cron'),
        executeCloudflareAutomation('cf-recurring-invoices', env, 'cron'),
        executeCloudflareAutomation('cf-retire-cold-leads', env, 'cron')
      );
    }
    if (runSitesHealth) {
      tasks.push(executeCloudflareAutomation('cf-sites-health', env, 'cron'));
    }
    if (runGrowthAdvisor) {
      tasks.push(executeCloudflareAutomation('cf-growth-advisor', env, 'cron'));
    }
    if (runHotOpens) {
      tasks.push(executeCloudflareAutomation('cf-hot-opens-followup', env, 'cron'));
    }
    if (runMonthlyDigest) {
      tasks.push(executeCloudflareAutomation('cf-monthly-digest', env, 'cron'));
    }
    ctx.waitUntil(Promise.all(tasks));
  },
};
