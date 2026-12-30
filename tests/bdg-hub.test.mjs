import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const indexSrc = fs.readFileSync(path.join(ROOT, 'src/index.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(ROOT, 'src/ui.ts'), 'utf8');

function extractRoutes(src) {
  const routes = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/app\.(get|post|put|patch|delete|all)\(\s*['"]([^'"]+)['"]/);
    if (m) routes.push({ line: i + 1, method: m[1].toUpperCase(), path: m[2] });
  }
  return routes;
}

test('No Hono route parameter shadows a later static route', () => {
  const routes = extractRoutes(indexSrc);
  assert.ok(routes.length > 50, `Expected >50 routes, found ${routes.length}`);
  const segs = (p) => p.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const conflicts = [];

  for (let i = 0; i < routes.length; i++) {
    const r1 = routes[i];
    const s1 = segs(r1.path);
    for (let j = i + 1; j < routes.length; j++) {
      const r2 = routes[j];
      if (r1.method !== r2.method && r1.method !== 'ALL') continue;
      const s2 = segs(r2.path);
      if (s1.length !== s2.length) continue;
      let shadowed = true;
      let hasWild = false;
      for (let k = 0; k < s1.length; k++) {
        const a = s1[k];
        const b = s2[k];
        if (a === b) continue;
        if (a.startsWith(':') && !a.includes('{') && !b.startsWith(':')) {
          hasWild = true;
          continue;
        }
        if (a.startsWith(':') && a.includes('{[0-9]+}') && /^\d+$/.test(b)) {
          hasWild = true;
          continue;
        }
        shadowed = false;
        break;
      }
      if (shadowed && hasWild) {
        conflicts.push(`${r1.method} line ${r1.line} (${r1.path}) shadows line ${r2.line} (${r2.path})`);
      }
    }
  }
  assert.deepEqual(conflicts, [], `Route shadowing conflicts detected:\n${conflicts.join('\n')}`);
});

test('All static /api/... fetch calls in src/ui.ts exist in src/index.ts', () => {
  const routes = extractRoutes(indexSrc);
  const routeRegexes = routes.map((r) => {
    const rx = r.path.replace(/:[a-zA-Z0-9_]+(?:\{[^}]+\})?/g, '[^/]+');
    return new RegExp(`^${rx}$`);
  });

  const uiPaths = new Set();
  for (const m of uiSrc.matchAll(/fetch\(\s*['"`](\/api\/[a-zA-Z0-9_/-]+)['"`]/g)) {
    const p = m[1];
    if (!p.endsWith('/')) uiPaths.add(p);
  }
  const missing = [...uiPaths].filter((p) => !routeRegexes.some((rx) => rx.test(p)));
  assert.deepEqual(missing, [], `UI calls missing API routes: ${missing.join(', ')}`);
});

test('No duplicate top-level function declarations in src/ui.ts', () => {
  const counts = new Map();
  for (const m of uiSrc.matchAll(/^(?:async\s+)?function\s+([a-zA-Z0-9_]+)\s*\(/gm)) {
    counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  }
  const dups = [...counts.entries()].filter(([, n]) => n > 1).map(([name]) => name);
  assert.deepEqual(dups, [], `Duplicate UI functions: ${dups.join(', ')}`);
});

test('detectAutoReply catches ticket auto-acks and OOO without blocking human replies', () => {
  const fnMatch = indexSrc.match(/function detectAutoReply\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'detectAutoReply function not found in src/index.ts');
  // Strip TypeScript parameter/return type annotations to evaluate directly in Node
  const jsFn = fnMatch[0]
    .replace(/^function detectAutoReply[^\n]*\{/, 'function detectAutoReply(subject, text) {');
  const detectAutoReply = new Function(`${jsFn}; return detectAutoReply;`)();

  assert.equal(
    detectAutoReply(
      'Re: Quick heads-up on worldmarket.com',
      'Hi Bootstrap Digital Group, Thank you for contacting World Market Customer Service. This email is to inform you that we’ve received your message and will respond as soon as possible. Please make a note of Case #01874408 for your records.'
    ).isAuto,
    true
  );
  assert.equal(
    detectAutoReply('Automatic reply: Holiday Closure', 'Our office is closed for the holidays until Jan 2.').isAuto,
    true
  );
  assert.equal(
    detectAutoReply('Re: Quick note on precisiontoolandmachine.com', 'PTM will be closed till the first of the year 2027. Merry Christmas & Happy New year to you and your family').isAuto,
    true
  );
  assert.equal(
    detectAutoReply(
      'Re: Quick note on rdcpa.com',
      'Hi Chris, thanks for flagging that SSL error! Can you send over a quick quote to fix it this week?'
    ).isAuto,
    false
  );
});

test('Email templates enforce Outlook MSO safety, Dark Mode meta, preheader, CAN-SPAM address, and SSL sanitization', () => {
  const emailSrc = fs.readFileSync(path.join(ROOT, 'src/emails.ts'), 'utf8');
  assert.ok(emailSrc.includes('6469 Almaden Expressway, Ste 80, Unit #802, San Jose, CA 95120'), 'Missing San Jose CAN-SPAM mailing address');
  assert.ok(emailSrc.includes('name="color-scheme" content="light dark"'), 'Missing Dark Mode color-scheme meta');
  assert.ok(emailSrc.includes('<!--[if mso]><table role="presentation"'), 'Missing Outlook MSO 600px wrapper');
  assert.ok(emailSrc.includes('mso-padding-alt:11px 20px'), 'Missing Outlook bulletproof button padding');
  assert.ok(emailSrc.includes('mso-hide:all'), 'Missing hidden inbox preheader');
  assert.ok(emailSrc.includes('sanitizeOutreachPlainBody'), 'Missing runtime SSL trace sanitizer');
  assert.ok(!emailSrc.includes('Santa Clara, CA'), 'Stale Santa Clara city reference found in src/emails.ts');
});

test('Lead Monetization rotating sample 5-pack enforces role_desk only guardrail', () => {
  const fnMatch = indexSrc.match(/async function pullRotatingSample5Pack[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'pullRotatingSample5Pack not found in src/index.ts');
  assert.ok(fnMatch[0].includes("email_kind = 'role_desk'"), 'pullRotatingSample5Pack must restrict to role_desk emails only');
});

test('unwrapSrsEmail decodes SRS0/SRS1 envelope senders to real prospect emails', () => {
  const fnMatch = indexSrc.match(/function unwrapSrsEmail\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'unwrapSrsEmail function not found in src/index.ts');
  const jsFn = fnMatch[0].replace(/^function unwrapSrsEmail[^\n]*\{/, 'function unwrapSrsEmail(raw) {');
  const unwrapSrsEmail = new Function(`${jsFn}; return unwrapSrsEmail;`)();

  assert.equal(unwrapSrsEmail('SRS0=395b=KQ=commercialref.com=jason@bootstrapdigitalgroup.com'), 'jason@commercialref.com');
  assert.equal(unwrapSrsEmail('owner@example.com'), 'owner@example.com');
});

test('Bounce circuit breaker applies >=3 floor only when <20 sends (prevents premature freeze)', () => {
  assert.ok(
    indexSrc.includes('(sent24h < 20 && hard24h >= 3) || (sent24h >= 20 && hard24h / sent24h > 0.05)'),
    'Expected scale-aware bounce circuit breaker condition in src/index.ts'
  );
  assert.ok(
    !indexSrc.includes('if (hard24h >= 3 || (sent24h >= 20 && hard24h / sent24h > 0.05))'),
    'Old bare hard24h >= 3 breaker must not return'
  );
});

test('Spam Counter-Offer enforces $10 End-of-2026 special, 87% off, Square checkout & free 5-pack CTA', () => {
  const monetizeSrc = fs.readFileSync(path.join(ROOT, 'src/monetize.ts'), 'utf8');
  assert.ok(monetizeSrc.includes('https://square.link/u/KWEjeCnv'), 'Missing $10 Square checkout link');
  assert.ok(monetizeSrc.includes('BootstrapDigital'), 'Missing Zelle tag');
  assert.ok(monetizeSrc.includes('87% OFF'), 'Missing 87% OFF urgency copy');
  assert.ok(/reply\s+"5"/i.test(monetizeSrc), 'Missing free 5-lead sample pack CTA');
});

test('Active site counters exclude inactive/archived/redirected domains', () => {
  assert.ok(
    indexSrc.includes("WHERE COALESCE(is_inactive, 0) = 0"),
    'Site summary queries must exclude inactive sites'
  );
  assert.ok(
    !indexSrc.includes("SELECT COUNT(*) as cnt FROM sites WHERE uptime_status='down'\")"),
    'Dashboard down-site counter must filter is_inactive = 0'
  );
});

test('filterHotOpens uses exact singular DOM filter IDs matching markup', () => {
  const fnMatch = uiSrc.match(/function filterHotOpens\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'filterHotOpens not found in src/ui.ts');
  assert.ok(fnMatch[0].includes("getElementById('lead-brevo-filter')"), 'filterHotOpens must target lead-brevo-filter');
  assert.ok(fnMatch[0].includes("getElementById('lead-status-filter')"), 'filterHotOpens must target lead-status-filter');
});
