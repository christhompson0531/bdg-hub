#!/usr/bin/env node
/**
 * Live smoke test for Cakeboot v2.0 (staging or production).
 * Usage:
 *   npm run smoke
 *   BDG_HUB_API_TOKEN=... npm run smoke
 *   npm run smoke:staging
 */
const BASE = (process.env.BDG_HUB_URL || 'https://cakeboot.bootstrapdigitalgroup.com').replace(/\/+$/, '');
const TOKEN = (process.env.BDG_HUB_API_TOKEN || '').trim();

const publicChecks = [
  { method: 'GET', path: '/', expect: 200 },
  { method: 'GET', path: '/leads', expect: 200 },
  { method: 'GET', path: '/api/health', expect: 200, json: true },
];

const authChecks = [
  { method: 'GET', path: '/api/leads/auto-send', expect: 200, json: true },
  { method: 'GET', path: '/api/spam-buyers/auto-send', expect: 200, json: true },
  { method: 'GET', path: '/api/campaigns', expect: 200, json: true },
  { method: 'GET', path: '/api/leads/summary', expect: 200, json: true },
  { method: 'GET', path: '/api/leads/scout-state', expect: 200, json: true },
  { method: 'GET', path: '/api/leads?status=qualified&limit=5', expect: 200, json: true },
  { method: 'GET', path: '/api/clients', expect: 200, json: true },
  { method: 'GET', path: '/api/sites', expect: 200, json: true },
  { method: 'GET', path: '/api/invoices', expect: 200, json: true },
  // Safe no-op PATCH checks to ensure :id routes never shadow /auto-send
  { method: 'PATCH', path: '/api/leads/auto-send', body: {}, expect: 200, json: true },
  { method: 'PATCH', path: '/api/spam-buyers/auto-send', body: {}, expect: 200, json: true },
];

async function runCheck(chk, useAuth) {
  const headers = { 'User-Agent': 'BDG-Hub-Smoke/1.0' };
  if (useAuth && TOKEN) headers['Authorization'] = `Bearer ${TOKEN}`;
  if (chk.body !== undefined) headers['Content-Type'] = 'application/json';
  const t0 = Date.now();
  const res = await fetch(BASE + chk.path, {
    method: chk.method,
    headers,
    body: chk.body !== undefined ? JSON.stringify(chk.body) : undefined,
  });
  const ms = Date.now() - t0;
  const text = await res.text();
  let ok = res.status === chk.expect;
  if (ok && chk.json) {
    try {
      JSON.parse(text);
    } catch {
      ok = false;
    }
  }
  const tag = ok ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${chk.method.padEnd(5)} ${chk.path.padEnd(36)} -> HTTP ${res.status} (${ms}ms)`);
  if (!ok) console.log(`       Body: ${text.slice(0, 200)}`);
  return ok;
}

let allOk = true;
console.log(`Running Cakeboot v2.0 smoke tests against ${BASE} (auth=${TOKEN ? 'enabled' : 'public-only'})`);
for (const c of publicChecks) {
  if (!(await runCheck(c, false))) allOk = false;
}
if (TOKEN) {
  for (const c of authChecks) {
    if (!(await runCheck(c, true))) allOk = false;
  }
} else {
  console.log('[INFO] Set BDG_HUB_API_TOKEN to also run authenticated API + PATCH route checks.');
}
process.exit(allOk ? 0 : 1);
