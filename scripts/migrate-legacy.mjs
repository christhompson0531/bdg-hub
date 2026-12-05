#!/usr/bin/env node
/**
 * Automated Legacy Migration Script for BDG Hub v2 (Cloudflare D1)
 *
 * Converts:
 *   1. Legacy Cakeboot MySQL dump (`projects`, `invoices`, `invoiceitems`)
 *   2. Google Finance Sheet CSV export (income & expense columns A:F)
 *   3. Optional Sites JSON inventory
 *
 * Usage:
 *   node scripts/migrate-legacy.mjs \
 *     --sql /path/to/database-original.sql \
 *     --csv /path/to/finance_2026.csv \
 *     --sites /path/to/sites.json \
 *     --out /path/to/private_migration.sql
 */

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

/** Parse all tuples from `INSERT INTO `table` ... VALUES (...), (...);` */
function parseMysqlInserts(sql, tableName) {
  const rows = [];
  const regex = new RegExp(
    `INSERT INTO \`${tableName}\`(?:\\s*\\([^)]*\\))?\\s*VALUES\\s*([\\s\\S]*?);\\r?\\n`,
    'g'
  );
  let match;
  while ((match = regex.exec(sql)) !== null) {
    const body = match[1];
    let i = 0;
    const len = body.length;
    while (i < len) {
      while (i < len && body[i] !== '(') i++;
      if (i >= len) break;
      i++; // skip '('
      const tuple = [];
      while (i < len) {
        while (i < len && /\s/.test(body[i])) i++;
        if (body[i] === "'") {
          i++; // skip opening quote
          let val = '';
          while (i < len) {
            if (body[i] === '\\' && i + 1 < len) {
              const nx = body[i + 1];
              if (nx === 'n') val += '\n';
              else if (nx === 'r') val += '\r';
              else if (nx === 't') val += '\t';
              else if (nx === '0') val += '\0';
              else val += nx;
              i += 2;
            } else if (body[i] === "'" && body[i + 1] === "'") {
              val += "'";
              i += 2;
            } else if (body[i] === "'") {
              i++;
              break;
            } else {
              val += body[i++];
            }
          }
          tuple.push(val);
        } else {
          let raw = '';
          while (i < len && body[i] !== ',' && body[i] !== ')') {
            raw += body[i++];
          }
          raw = raw.trim();
          if (raw.toUpperCase() === 'NULL') tuple.push(null);
          else if (/^-?\d+(\.\d+)?$/.test(raw)) tuple.push(Number(raw));
          else tuple.push(raw);
        }
        while (i < len && /\s/.test(body[i])) i++;
        if (body[i] === ',') {
          i++;
          continue;
        }
        if (body[i] === ')') {
          i++;
          break;
        }
      }
      rows.push(tuple);
    }
  }
  return rows;
}

/** RFC-4180 CSV parser */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        continue;
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function sqlVal(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  return `'${String(v).replace(/'/g, "''")}'`;
}

function scrubSensitive(str) {
  if (!str) return '';
  // Redact legacy SSN patterns (XXX-XX-XXXX) so personal tax IDs are not stored in cloud remarks
  return String(str).replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED-TAX-ID]');
}

function parseUsDate(str) {
  if (!str) return null;
  const m = String(str).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [, mm, dd, yyyy] = m;
  return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

function parseMoney(str) {
  if (!str) return null;
  const clean = String(str).replace(/[$,\s]/g, '');
  if (clean === '' || !/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return Number(clean);
}

function classifyTransaction(type, desc) {
  const d = desc.toLowerCase();
  if (type === 'revenue') {
    if (d.includes('affiliate')) return 'affiliate';
    return 'client_payment';
  }
  if (d.includes('contractor') || d.includes('retainer') || d.includes('fiverr') || d.includes('upwork')) return 'contractor';
  if (d.includes('ssl') || d.includes('positivessl')) return 'ssl';
  if (d.includes('domain') || d.includes('namecheap') || d.includes('.com') || d.includes('.io')) return 'domain';
  if (d.includes('hosting') || d.includes('private ip') || d.includes('stellar')) return 'hosting';
  if (d.includes('chatgpt') || d.includes('openai') || d.includes('gemini') || d.includes('copilot') || d.includes('brave') || d.includes('vpn')) return 'ai_software';
  if (d.includes('internet - home') || d.includes('home tax deduction')) return 'home_office';
  if (d.includes('express copy') || d.includes('mailbox')) return 'mailbox';
  return 'other';
}

function detectPaymentSource(desc) {
  const d = desc.toLowerCase();
  if (d.includes('chase')) return 'chase_visa';
  if (d.includes('citi')) return 'citibank';
  if (d.includes('starone')) return 'starone';
  if (d.includes('home tax deduction')) return 'home_deduction';
  return 'other';
}

function matchClientName(desc, clients) {
  const d = desc.toLowerCase();
  for (const c of clients) {
    const names = [c.name, ...(c.aliases || [])].filter(Boolean);
    for (const n of names) {
      if (d.includes(String(n).toLowerCase())) return c.legacy_project_id;
    }
  }
  return null;
}

const args = parseArgs(process.argv);
if (!args.out) {
  console.error('Usage: node scripts/migrate-legacy.mjs --sql <dump.sql> [--csv <finance.csv>] [--sites <sites.json>] [--overrides <clients.json>] --out <output.sql>');
  process.exit(1);
}

const overrides = args.overrides ? JSON.parse(fs.readFileSync(args.overrides, 'utf8')) : {};
const outLines = [
  '-- Generated by scripts/migrate-legacy.mjs',
  `-- Timestamp: ${new Date().toISOString()}`,
  '-- Idempotent D1 migration (safe to re-run)',
  'PRAGMA foreign_keys = ON;',
  '',
];

const stats = {
  clients: 0,
  invoices: 0,
  invoiceItems: 0,
  redactedRemarks: 0,
  revenueRows: 0,
  revenueTotal: 0,
  expenseRows: 0,
  expenseTotal: 0,
  billableFlagged: 0,
  sites: 0,
  inquiries: 0,
  inquiriesSpam: 0,
  applicants: 0,
  teamMembers: 0,
  services: 0,
};

const parsedClients = [];

// 1. Migrate legacy Cakeboot SQL dump
if (args.sql) {
  const sqlText = fs.readFileSync(args.sql, 'utf8');
  const projects = parseMysqlInserts(sqlText, 'projects');
  const invoices = parseMysqlInserts(sqlText, 'invoices');
  const invoiceItems = parseMysqlInserts(sqlText, 'invoiceitems');

  outLines.push('-- === 1. Clients (migrated from legacy `projects`) ===');
  for (const p of projects) {
    // [id, contact_id, user_id, ticket, name, duration, price, platform, remark_dir, remark_assoc, status, created, modified]
    const [id, , , , name, , price, platform, remarkDir, remarkAssoc, legacyStatus, created, modified] = p;
    const ov = overrides[String(id)] || overrides[name] || {};
    const status = ov.status || (legacyStatus === 2 ? 'archived' : name.toLowerCase().includes('mbacswp') ? 'retiring' : 'active');
    const notes = [remarkDir, remarkAssoc, ov.notes].filter(Boolean).join('\n').trim();
    parsedClients.push({ legacy_project_id: id, name, aliases: ov.aliases || [] });

    outLines.push(
      `INSERT INTO clients (legacy_project_id, name, status, billing_email, billing_cc, payment_method, billing_cadence, recurring_amount, next_billing_date, platform, notes, created_at, updated_at) VALUES (` +
      `${sqlVal(id)}, ${sqlVal(name)}, ${sqlVal(status)}, ${sqlVal(ov.billing_email || '')}, ${sqlVal(ov.billing_cc || '')}, ` +
      `${sqlVal(ov.payment_method || 'direct')}, ${sqlVal(ov.billing_cadence || 'ad_hoc')}, ${sqlVal(ov.recurring_amount ?? price ?? 0)}, ` +
      `${sqlVal(ov.next_billing_date || null)}, ${sqlVal(platform || '')}, ${sqlVal(notes)}, ${sqlVal(created || new Date().toISOString())}, ${sqlVal(modified || new Date().toISOString())}` +
      `) ON CONFLICT(legacy_project_id) DO UPDATE SET name=excluded.name, status=excluded.status, billing_email=excluded.billing_email, billing_cc=excluded.billing_cc, payment_method=excluded.payment_method, billing_cadence=excluded.billing_cadence, recurring_amount=excluded.recurring_amount, next_billing_date=excluded.next_billing_date, platform=excluded.platform;`
    );
    stats.clients++;
  }

  outLines.push('', '-- === 2. Invoices (migrated from legacy `invoices`) ===');
  for (const inv of invoices) {
    // [id, project_id, user_id, invoice_no, billing_address, shipping_address, subtotal, tax, payable_amount, invoice_date, status, is_deleted, remark, created, modified]
    const [id, projectId, , invoiceNo, billAddr, shipAddr, subtotal, taxRate, payable, invDate, legacyStatus, isDeleted, remark, created, modified] = inv;
    const cleanRemark = scrubSensitive(remark || '');
    if (cleanRemark !== (remark || '')) stats.redactedRemarks++;
    const statusMap = { 0: 'unpaid', 1: 'paid', 2: 'closed' };
    const status = statusMap[legacyStatus] || 'unpaid';
    const taxAmt = Math.max(0, Number(((payable || 0) - (subtotal || 0)).toFixed(2)));
    const paidAt = status === 'paid' ? (modified || invDate) : null;

    outLines.push(
      `INSERT INTO invoices (legacy_invoice_id, client_id, invoice_no, invoice_date, billing_address, shipping_address, subtotal, tax_rate, tax_amount, payable_amount, status, paid_at, remark, is_deleted, created_at, updated_at) VALUES (` +
      `${sqlVal(id)}, (SELECT id FROM clients WHERE legacy_project_id = ${sqlVal(projectId)}), ${sqlVal(String(invoiceNo))}, ${sqlVal(invDate || '2021-01-01')}, ` +
      `${sqlVal(billAddr || '')}, ${sqlVal(shipAddr || '')}, ${sqlVal(subtotal || 0)}, ${sqlVal(taxRate || 0)}, ${sqlVal(taxAmt)}, ${sqlVal(payable || 0)}, ` +
      `${sqlVal(status)}, ${sqlVal(paidAt)}, ${sqlVal(cleanRemark)}, ${sqlVal(isDeleted || 0)}, ${sqlVal(created || new Date().toISOString())}, ${sqlVal(modified || new Date().toISOString())}` +
      `) ON CONFLICT(legacy_invoice_id) DO NOTHING;`
    );
    stats.invoices++;
  }

  outLines.push('', '-- === 3. Invoice Line Items (migrated from legacy `invoiceitems`) ===');
  outLines.push('DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE legacy_invoice_id IS NOT NULL);');
  for (const item of invoiceItems) {
    // [id, invoice_id, name, qty, unit_price, is_taxable, entry_date]
    const [, legacyInvId, desc, qty, unitPrice, isTaxable, entryDate] = item;
    const lineTotal = Number(((qty || 0) * (unitPrice || 0)).toFixed(2));
    outLines.push(
      `INSERT INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total) VALUES (` +
      `(SELECT id FROM invoices WHERE legacy_invoice_id = ${sqlVal(legacyInvId)}), ${sqlVal(entryDate || '2021-01-01')}, ` +
      `${sqlVal(desc || '')}, ${sqlVal(qty || 1)}, ${sqlVal(unitPrice || 0)}, ${sqlVal(isTaxable || 0)}, ${sqlVal(lineTotal)});`
    );
    stats.invoiceItems++;
  }

  // 3b. Migrate legacy CRM parity tables (categories, services, team_members, applicants, inquiries)
  const rolesRows = parseMysqlInserts(sqlText, 'roles');
  const roleMap = new Map(rolesRows.map((r) => [Number(r[0]), String(r[1] || 'associate').toLowerCase()]));
  const catRows = parseMysqlInserts(sqlText, 'categories');
  const catMap = new Map(catRows.map((c) => [Number(c[0]), String(c[1] || 'General')]));
  const svcRows = parseMysqlInserts(sqlText, 'services');
  const userRows = parseMysqlInserts(sqlText, 'users');
  const appRows = parseMysqlInserts(sqlText, 'applicants');
  const contactRows = parseMysqlInserts(sqlText, 'contacts');

  outLines.push('', '-- === 3b. Service Catalog (migrated from legacy `categories` & `services`) ===');
  for (const s of svcRows) {
    const [sid, cid, sname, sstatus] = s;
    const cname = catMap.get(Number(cid)) || 'General';
    outLines.push(
      `INSERT INTO service_catalog (legacy_service_id, category_name, name, status) VALUES (` +
      `${sqlVal(sid)}, ${sqlVal(cname)}, ${sqlVal(sname || '')}, ${Number(sstatus) === 1 ? "'active'" : "'inactive'"}) ON CONFLICT(legacy_service_id) DO NOTHING;`
    );
    stats.services++;
  }

  outLines.push('', '-- === 3c. Team Members (migrated from legacy `users`; passwords & hints intentionally omitted) ===');
  for (const u of userRows) {
    // [id, role_id, willing_role_id, assign_to, is_link_send, verify_link, username, password, name, mobile, email, city, state, address, profile_link, here_from, schedule, applicationids, query_from, comment, status, created, modified, hint]
    const [uid, roleId, , , , , , , name, mobile, email, city, state, , profileLink, , , , , comment, ustatus, created] = u;
    const roleName = roleMap.get(Number(roleId)) || 'associate';
    const validRole = ['admin', 'director', 'partner', 'associate', 'candidate'].includes(roleName) ? roleName : 'associate';
    outLines.push(
      `INSERT INTO team_members (legacy_user_id, role, name, email, mobile, city, state, profile_link, notes, status, created_at) VALUES (` +
      `${sqlVal(uid)}, ${sqlVal(validRole)}, ${sqlVal(name || '')}, ${sqlVal(email || '')}, ${sqlVal(mobile || '')}, ${sqlVal(city || '')}, ${sqlVal(state || '')}, ${sqlVal(profileLink || '')}, ${sqlVal(scrubSensitive(comment || ''))}, ${Number(ustatus) === 1 ? "'active'" : "'inactive'"}, ${sqlVal(created || new Date().toISOString())}) ON CONFLICT(legacy_user_id) DO NOTHING;`
    );
    stats.teamMembers++;
  }

  const spamRe = /guest\s*post|backlink|seo\s*service|first\s*page\s*of\s*google|domain\s*authority|link\s*building|sponsored\s*post|whatsapp|telegram|casino|crypto|web\s*traffic|digital\s*marketing\s*agency|outsourc/i;

  outLines.push('', '-- === 3d. Applicants (migrated from legacy `applicants`) ===');
  for (const a of appRows) {
    // [id, is_link_send, is_email_verified, hashcode, name, mobile, email, city, state, address, profile_link, here_from, schedule, applicationids, query_from, comment, is_account_created, is_viewed, status, created, modified]
    const [aid, , , , name, mobile, email, city, state, , profileLink, heardFrom, schedule, , , comment, , , astatus, created] = a;
    const isSpam = spamRe.test(`${name || ''} ${comment || ''} ${heardFrom || ''}`);
    const st = isSpam ? 'spam' : (Number(astatus) === 1 ? 'reviewing' : 'new');
    outLines.push(
      `INSERT INTO applicants (legacy_applicant_id, name, email, mobile, city, state, profile_link, heard_from, schedule, comment, status, created_at) VALUES (` +
      `${sqlVal(aid)}, ${sqlVal(name || '')}, ${sqlVal(email || '')}, ${sqlVal(mobile || '')}, ${sqlVal(city || '')}, ${sqlVal(state || '')}, ${sqlVal(profileLink || '')}, ${sqlVal(heardFrom || '')}, ${sqlVal(schedule || '')}, ${sqlVal(scrubSensitive(comment || ''))}, ${sqlVal(st)}, ${sqlVal(created || new Date().toISOString())}) ON CONFLICT(legacy_applicant_id) DO NOTHING;`
    );
    stats.applicants++;
  }

  outLines.push('', '-- === 3e. Inquiries (migrated from legacy `contacts`) ===');
  for (const c of contactRows) {
    // [id, name, email, day_phone, requirement, query_from, assign_director_id, assign_associate_id, is_viewed, status, created, modified]
    const [cid, name, email, phone, reqText, , , , isViewed, , created] = c;
    const isSpam = spamRe.test(`${name || ''} ${email || ''} ${reqText || ''}`);
    if (isSpam) stats.inquiriesSpam++;
    const st = isSpam ? 'spam' : (Number(isViewed) === 1 ? 'reviewed' : 'new');
    outLines.push(
      `INSERT INTO inquiries (legacy_contact_id, name, email, phone, requirement, status, is_viewed, created_at) VALUES (` +
      `${sqlVal(cid)}, ${sqlVal(name || '')}, ${sqlVal(email || '')}, ${sqlVal(phone || '')}, ${sqlVal(scrubSensitive(reqText || ''))}, ${sqlVal(st)}, ${Number(isViewed) ? 1 : 0}, ${sqlVal(created || new Date().toISOString())}) ON CONFLICT(legacy_contact_id) DO NOTHING;`
    );
    stats.inquiries++;
  }
}

// 2. Migrate Google Finance Sheet CSV (columns A:F starting at row 7)
if (args.csv) {
  const csvText = fs.readFileSync(args.csv, 'utf8');
  const rows = parseCsv(csvText);
  const yearMatch = path.basename(args.csv).match(/(20\d{2})/);
  const yearTag = yearMatch ? yearMatch[1] : 'sheet';

  outLines.push('', `-- === 4. Financial Ledger Transactions (migrated from ${path.basename(args.csv)}) ===`);
  for (let r = 6; r < rows.length; r++) {
    const row = rows[r];
    const txDate = parseUsDate(row[0]);
    if (!txDate) continue;

    const incDesc = (row[1] || '').trim();
    const incAmt = parseMoney(row[2]);
    if (incDesc && incAmt !== null && incAmt !== 0) {
      const cat = classifyTransaction('revenue', incDesc);
      const src = detectPaymentSource(incDesc);
      const clientLegacyId = matchClientName(incDesc, parsedClients);
      const clientExpr = clientLegacyId ? `(SELECT id FROM clients WHERE legacy_project_id = ${sqlVal(clientLegacyId)})` : 'NULL';
      const extId = `${yearTag}-row${r + 1}-rev`;
      outLines.push(
        `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, payment_source, is_billable, external_source_id, sheet_synced_at) VALUES (` +
        `${sqlVal(txDate)}, 'revenue', ${sqlVal(cat)}, ${sqlVal(incDesc)}, ${sqlVal(incAmt)}, ${clientExpr}, ${sqlVal(src)}, 0, ${sqlVal(extId)}, datetime('now')` +
        `) ON CONFLICT(external_source_id) DO NOTHING;`
      );
      stats.revenueRows++;
      stats.revenueTotal += incAmt;
    }

    const expDesc = (row[4] || '').trim();
    const expAmt = parseMoney(row[5]);
    if (expDesc && expAmt !== null && expAmt !== 0) {
      const cat = classifyTransaction('expense', expDesc);
      const src = detectPaymentSource(expDesc);
      const clientLegacyId = matchClientName(expDesc, parsedClients);
      const clientExpr = clientLegacyId ? `(SELECT id FROM clients WHERE legacy_project_id = ${sqlVal(clientLegacyId)})` : 'NULL';
      const isBillable = /need to add to invoice/i.test(expDesc) ? 1 : 0;
      if (isBillable) stats.billableFlagged++;
      const extId = `${yearTag}-row${r + 1}-exp`;
      outLines.push(
        `INSERT INTO transactions (tx_date, type, category, description, amount, client_id, payment_source, is_billable, external_source_id, sheet_synced_at) VALUES (` +
        `${sqlVal(txDate)}, 'expense', ${sqlVal(cat)}, ${sqlVal(expDesc)}, ${sqlVal(expAmt)}, ${clientExpr}, ${sqlVal(src)}, ${isBillable}, ${sqlVal(extId)}, datetime('now')` +
        `) ON CONFLICT(external_source_id) DO NOTHING;`
      );
      stats.expenseRows++;
      stats.expenseTotal += expAmt;
    }
  }
}

// 3. Optional Sites / Domains Asset Registry
if (args.sites) {
  const sitesList = JSON.parse(fs.readFileSync(args.sites, 'utf8'));
  outLines.push('', '-- === 5. Sites, Domains & SSL Registry ===');
  for (const s of sitesList) {
    const clientExpr = s.legacy_project_id
      ? `(SELECT id FROM clients WHERE legacy_project_id = ${sqlVal(s.legacy_project_id)})`
      : 'NULL';
    outLines.push(
      `INSERT INTO sites (domain, client_id, host_provider, registrar, cdn_provider, ssl_provider, uptime_status, admin_url, notes) VALUES (` +
      `${sqlVal(s.domain)}, ${clientExpr}, ${sqlVal(s.host_provider || 'namecheap_cpanel')}, ${sqlVal(s.registrar || 'namecheap')}, ` +
      `${sqlVal(s.cdn_provider || 'namecheap_free')}, ${sqlVal(s.ssl_provider || 'letsencrypt_n8n')}, ${sqlVal(s.uptime_status || 'unknown')}, ` +
      `${sqlVal(s.admin_url || '')}, ${sqlVal(s.notes || '')}` +
      `) ON CONFLICT(domain) DO UPDATE SET host_provider=excluded.host_provider, registrar=excluded.registrar, cdn_provider=excluded.cdn_provider, ssl_provider=excluded.ssl_provider, admin_url=excluded.admin_url, notes=excluded.notes;`
    );
    stats.sites++;
  }
}

fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
fs.writeFileSync(args.out, outLines.join('\n') + '\n', 'utf8');

console.log('Migration SQL generated successfully:', args.out);
console.log(JSON.stringify({
  ...stats,
  revenueTotal: Number(stats.revenueTotal.toFixed(2)),
  expenseTotal: Number(stats.expenseTotal.toFixed(2)),
  net2026: Number((stats.revenueTotal - stats.expenseTotal).toFixed(2)),
}, null, 2));
