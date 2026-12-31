export function renderDashboardHtml(opts: {
  businessName: string;
  appName: string;
  username: string;
  role: 'admin' | 'director' | 'partner' | 'associate';
  actualRole?: 'admin' | 'director' | 'partner' | 'associate';
  isPreview?: boolean;
  avatarUrl?: string;
  stagingMode: boolean;
  stagingTestEmail: string;
  cspNonce?: string;
  canResetPasswordDirect?: boolean;
  authMethod?: 'password' | 'magic' | 'bearer';
  defaultInvoiceNote?: string;
}): string {
  const canViewFinance = opts.role === 'admin' || opts.role === 'director';
  const canViewVault = opts.role === 'admin' || opts.role === 'director' || opts.role === 'partner';
  const isAdmin = opts.role === 'admin';
  const isRealAdmin = (opts.actualRole || opts.role) === 'admin';
  const escHtml = (s: string) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const safeAvatar = opts.avatarUrl && /^https?:\/\//i.test(opts.avatarUrl.trim()) ? opts.avatarUrl.trim() : '';
  const biz = escHtml(opts.businessName || 'Bootstrap Digital Group');
  const user = escHtml(opts.username || 'admin');
  const initials = escHtml(
    (opts.username || 'AD')
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'AD'
  ).slice(0, 2);
  const roleMeta: Record<string, { label: string; tip: string; bg: string; fg: string; svg: string }> = {
    admin: {
      label: 'Admin',
      tip: 'Admin · Full System Access (Billing, CRM & Settings)',
      bg: 'linear-gradient(135deg, #f59e0b, #d97706)',
      fg: '#ffffff',
      svg: '<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/></svg>',
    },
    director: {
      label: 'Director',
      tip: 'Director · Operations & Client Management',
      bg: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
      fg: '#ffffff',
      svg: '<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M12 2l9 10-9 10L3 12 12 2z"/></svg>',
    },
    partner: {
      label: 'Partner',
      tip: 'Partner · Project & Client Collaborator',
      bg: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
      fg: '#ffffff',
      svg: '<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M12 2l8 4v6c0 5.2-3.4 9.7-8 11-4.6-1.3-8-5.8-8-11V6l8-4z"/></svg>',
    },
    associate: {
      label: 'Associate',
      tip: 'Associate · Standard Workspace Access',
      bg: 'linear-gradient(135deg, #10b981, #059669)',
      fg: '#ffffff',
      svg: '<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="6"/></svg>',
    },
  };
  const rm = roleMeta[opts.role] || roleMeta.admin;
  const avatarInner = safeAvatar
    ? `<img src="${escHtml(safeAvatar)}" alt="${user}" />`
    : `<span>${initials}</span>`;
  const nonceAttr = opts.cspNonce ? ` nonce="${escHtml(opts.cspNonce)}"` : '';
  const currentYear = String(new Date().getFullYear());
  const monthOptionsHtml = `<option value="all">All Months</option>
          <option value="01">January</option><option value="02">February</option><option value="03">March</option>
          <option value="04">April</option><option value="05">May</option><option value="06">June</option>
          <option value="07">July</option><option value="08">August</option><option value="09">September</option>
          <option value="10">October</option><option value="11">November</option><option value="12">December</option>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${biz} — ${escHtml(opts.appName)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root {
    --bg: #0b1120; --surface: #111827; --surface-2: #1e293b; --border: #263348;
    --text: #f1f5f9; --text-soft: #cbd5e1; --muted: #94a3b8; --accent: #3b82f6; --accent-hover: #2563eb;
    --green: #10b981; --amber: #f59e0b; --red: #ef4444; --purple: #8b5cf6;
    --row-hover: rgba(30,41,59,.45); --nav-active-bg: rgba(59,130,246,.16); --nav-active-fg: #93c5fd;
    --heading-accent: #93c5fd; --svg-box-bg: #0f172a; --svg-title: #f8fafc; --svg-sub: #94a3b8;
    --brain-bg: linear-gradient(135deg, #172554 0%, #1e1b4b 55%, #0f172a 100%);
    --brain-fg: #f8fafc; --brain-sub: #cbd5e1; --brain-eyebrow: #93c5fd;
    --term-bg: #030712; --term-border: #1e293b; --term-fg: #e2e8f0;
  }
  [data-theme="light"] {
    --bg: #f1f5f9; --surface: #ffffff; --surface-2: #e2e8f0; --border: #cbd5e1;
    --text: #0f172a; --text-soft: #334155; --muted: #475569; --accent: #2563eb; --accent-hover: #1d4ed8;
    --green: #059669; --amber: #d97706; --red: #dc2626; --purple: #7c3aed;
    --row-hover: rgba(226,232,240,.55); --nav-active-bg: rgba(37,99,235,.12); --nav-active-fg: #1d4ed8;
    --heading-accent: #1d4ed8; --svg-box-bg: #ffffff; --svg-title: #0f172a; --svg-sub: #475569;
    --brain-bg: linear-gradient(135deg, #eff6ff 0%, #eef2ff 60%, #f8fafc 100%);
    --brain-fg: #0f172a; --brain-sub: #334155; --brain-eyebrow: #1d4ed8;
    --term-bg: #0f172a; --term-border: #334155; --term-fg: #f1f5f9;
  }
  [data-theme="light"] .b-paid, [data-theme="light"] .b-up, [data-theme="light"] .b-active, [data-theme="light"] .b-cloudflare, [data-theme="light"] .b-revenue { background: rgba(5,150,105,.12); color: #047857; }
  [data-theme="light"] .b-unpaid, [data-theme="light"] .b-down, [data-theme="light"] .b-expense { background: rgba(220,38,38,.12); color: #b91c1c; }
  [data-theme="light"] .b-invoiced, [data-theme="light"] .b-retiring, [data-theme="light"] .b-billable, [data-theme="light"] .b-sent { background: rgba(217,119,6,.13); color: #b45309; }
  [data-theme="light"] .b-closed { background: rgba(37,99,235,.12); color: #1d4ed8; }
  [data-theme="light"] .b-archived, [data-theme="light"] .b-inactive, [data-theme="light"] .b-unknown, [data-theme="light"] .b-none { background: rgba(100,116,139,.14); color: #475569; }
  [data-theme="light"] .alert-warn { background: #fef3c7; border-color: #f59e0b; color: #92400e; }
  [data-theme="light"] .alert-ok { background: #d1fae5; border-color: #10b981; color: #065f46; }
  [data-theme="light"] .btn-ghost:hover { background: #cbd5e1; }
  .sidebar-foot { margin-top: auto; padding-top: 10px; border-top: 1px solid var(--border); flex-shrink: 0; }
  .user-card { display: flex; align-items: center; gap: 6px; padding: 6px 7px; border-radius: 10px; background: var(--bg); border: 1px solid var(--border); }
  .user-ident { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; position: relative; cursor: pointer; padding: 2px 4px 2px 2px; border-radius: 7px; transition: background .12s; }
  .user-ident:hover { background: var(--surface-2); }
  .avatar-wrap { position: relative; width: 34px; height: 34px; flex-shrink: 0; }
  .avatar-circle { width: 34px; height: 34px; border-radius: 50%; background: linear-gradient(135deg, #2563eb, #7c3aed); color: #fff; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; overflow: hidden; border: 1.5px solid var(--border); letter-spacing: .03em; }
  .avatar-circle img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .role-emblem { position: absolute; right: -3px; bottom: -2px; width: 17px; height: 17px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 2px solid var(--bg); box-shadow: 0 1px 4px rgba(0,0,0,.35); }
  .user-card .avatar-wrap, .user-card .avatar-circle { width: 28px; height: 28px; font-size: 10.5px; }
  .user-card .role-emblem { width: 14px; height: 14px; right: -3px; bottom: -2px; }
  .user-card .role-emblem svg { width: 8px; height: 8px; }
  .user-name { font-size: 12.5px; font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
  .foot-actions { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
  .foot-btn { width: 27px; height: 27px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--muted); display: inline-flex; align-items: center; justify-content: center; text-decoration: none; cursor: pointer; flex-shrink: 0; transition: all .15s; position: relative; }
  .foot-btn:hover { background: var(--surface-2); color: var(--text); border-color: var(--border); }
  .foot-btn.logout-btn:hover { background: rgba(239,68,68,.14); color: var(--red); border-color: rgba(239,68,68,.3); }
  .sidebar-meta-links { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 2px 0; font-size: 11px; color: var(--muted); }
  .sidebar-meta-link { display: inline-flex; align-items: center; gap: 4px; background: none; border: none; padding: 2px 4px; border-radius: 5px; font: inherit; font-size: 11px; color: var(--muted); text-decoration: none; cursor: pointer; transition: color .12s, background .12s; }
  .sidebar-meta-link:hover { color: var(--text); background: var(--surface-2); }
  .sidebar-meta-link svg { width: 11px; height: 11px; flex-shrink: 0; opacity: .85; }
  .sidebar-meta-dot { opacity: .45; user-select: none; }
  .tip { position: relative; }
  #app-tooltip { position: fixed; top: 0; left: 0; z-index: 9999; pointer-events: none; max-width: 250px; padding: 7px 11px; border-radius: 8px; background: #020617; color: #f8fafc; border: 1px solid #475569; font-size: 12px; font-weight: 500; line-height: 1.4; white-space: normal; box-shadow: 0 10px 28px rgba(0,0,0,.6); opacity: 0; visibility: hidden; transition: opacity .1s ease; }
  #app-tooltip.show { opacity: 1; visibility: visible; }
  [data-theme="light"] #app-tooltip { background: #0f172a; color: #ffffff; border-color: #1e293b; box-shadow: 0 8px 24px rgba(15,23,42,.3); }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; display: flex; }
  aside { width: 248px; background: var(--surface); border-right: 1px solid var(--border); padding: 18px 14px; display: flex; flex-direction: column; gap: 3px; flex-shrink: 0; position: sticky; top: 0; height: 100vh; overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; }
  .brand { padding: 4px 8px 14px; border-bottom: 1px solid var(--border); margin-bottom: 6px; }
  .brand-biz { font-weight: 700; font-size: 15px; line-height: 1.25; color: var(--text); letter-spacing: -.01em; }
  .brand-sub { display: block; color: var(--muted); font-weight: 500; font-size: 11px; margin-top: 3px; }
  .emp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(255px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .emp-card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
  .emp-head { display: flex; align-items: center; gap: 10px; }
  .emp-meta { font-size: 12px; color: var(--muted); line-height: 1.5; }
  .chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .chip { font-size: 11.5px; padding: 4px 9px; border-radius: 999px; background: var(--bg); border: 1px solid var(--border); color: var(--text-soft); }
  .nav-section { display: flex; flex-direction: column; gap: 3px; }
  .nav-group { display: flex; align-items: center; justify-content: space-between; width: 100%; background: none; border: none; border-top: 1px solid var(--border); font-family: inherit; font-size: 10.5px; text-transform: uppercase; letter-spacing: .11em; color: var(--heading-accent); font-weight: 800; padding: 12px 8px 5px; margin-top: 8px; cursor: pointer; text-align: left; user-select: none; transition: color .15s; }
  .nav-group:hover { color: var(--text); }
  .brand + .nav-section .nav-group { border-top: none; margin-top: 2px; padding-top: 4px; }
  .nav-chev { font-size: 11px; line-height: 1; opacity: .7; transition: transform .15s ease; }
  .nav-section.collapsed .nav-chev { transform: rotate(-90deg); }
  .nav-items { display: flex; flex-direction: column; gap: 3px; }
  .nav-section.collapsed .nav-items { display: none; }
  .nav-btn { display: block; text-decoration: none; background: transparent; border: none; border-left: 2px solid transparent; color: var(--text-soft); text-align: left; padding: 8px 12px 8px 14px; margin-left: 8px; border-radius: 0 8px 8px 0; cursor: pointer; font-size: 13.5px; font-weight: 500; transition: all .15s; }
  .nav-btn:hover { background: var(--surface-2); color: var(--text); border-left-color: var(--muted); }
  .nav-btn.active { background: var(--nav-active-bg); color: var(--nav-active-fg); border-left-color: var(--accent); font-weight: 600; }
  .nav-btn.locked { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: #526075; cursor: not-allowed; user-select: none; }
  .nav-btn.locked:hover { background: transparent; color: #64748b; border-left-color: transparent; }
  [data-theme="light"] .nav-btn.locked { color: #94a3b8; }
  [data-theme="light"] .nav-btn.locked:hover { color: #64748b; }
  .nav-lock-ic { flex-shrink: 0; }
  main { flex: 1; padding: 28px 32px; overflow-y: auto; max-width: 1400px; }
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; gap: 12px; flex-wrap: wrap; }
  h1 { font-size: 22px; font-weight: 700; }
  .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; margin-bottom: 22px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 18px; }
  .kpi-label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .kpi-val { font-size: 26px; font-weight: 700; margin-top: 6px; }
  .kpi-sub { font-size: 12px; color: var(--muted); margin-top: 4px; }
  .green { color: var(--green); } .amber { color: var(--amber); } .red { color: var(--red); } .blue { color: #60a5fa; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; padding: 10px 12px; color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; border-bottom: 1px solid var(--border); white-space: nowrap; }
  th.sortable { cursor: pointer; user-select: none; transition: color .12s; }
  th.sortable:hover { color: var(--text); }
  th.sortable::after { content: ' ⇅'; opacity: .28; font-size: 10px; margin-left: 2px; }
  th.sortable:hover::after { opacity: .65; }
  th.sort-asc { color: var(--heading-accent); }
  th.sort-asc::after { content: ' ▲'; opacity: 1; }
  th.sort-desc { color: var(--heading-accent); }
  th.sort-desc::after { content: ' ▼'; opacity: 1; }
  td { padding: 10px 12px; border-bottom: 1px solid rgba(38,51,72,.55); vertical-align: middle; }
  tr:hover td { background: var(--row-hover); }
  .camp-perf-table th, .camp-perf-table td { padding: 9px 7px; }
  .camp-perf-table th { white-space: normal; line-height: 1.25; font-size: 10.5px; }
  .camp-perf-table th:not(:first-child), .camp-perf-table td:not(:first-child) { text-align: center; }
  .camp-perf-table th:first-child, .camp-perf-table td:first-child { padding-left: 10px; white-space: nowrap; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: capitalize; }
  .b-paid, .b-up, .b-active, .b-cloudflare { background: rgba(16,185,129,.15); color: #34d399; }
  .b-unpaid, .b-down, .b-expense { background: rgba(239,68,68,.15); color: #f87171; }
  .b-invoiced, .b-retiring, .b-billable, .b-sent { background: rgba(245,158,11,.15); color: #fbbf24; }
  .b-closed { background: rgba(59,130,246,.18); color: #60a5fa; }
  .b-archived, .b-inactive, .b-unknown, .b-none { background: rgba(148,163,184,.15); color: #cbd5e1; }
  .vault-card-inactive { opacity: .62; background: rgba(148,163,184,.06); transition: opacity .15s ease; }
  .vault-card-inactive:hover { opacity: .92; }
  .row-inactive { opacity: .42; filter: grayscale(.85); background: rgba(148,163,184,.05); transition: opacity .15s ease, filter .15s ease, background .15s ease; }
  .row-inactive td:first-child { box-shadow: inset 3px 0 0 rgba(148,163,184,.45); }
  .row-inactive td:first-child strong { color: var(--muted) !important; text-decoration: line-through; text-decoration-color: rgba(148,163,184,.55); }
  .row-inactive:hover { opacity: .88; filter: grayscale(.15); background: rgba(148,163,184,.09); }
  [data-theme="light"] .row-inactive { background: rgba(100,116,139,.06); }
  [data-theme="light"] .row-inactive:hover { background: rgba(100,116,139,.11); }
  .row-section-divider td { padding: 8px 12px; font-size: 10.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); background: rgba(148,163,184,.07); border-top: 1px dashed var(--border); border-bottom: 1px dashed var(--border); cursor: default; }
  .row-section-divider:hover td { background: rgba(148,163,184,.07); }
  .status-select { padding: 4px 8px; font-size: 12px; font-weight: 600; border-radius: 999px; cursor: pointer; }
  .btn:disabled { opacity: 0.38; cursor: not-allowed; pointer-events: none; }
  .b-revenue { background: rgba(16,185,129,.15); color: #34d399; }
  .btn { background: var(--accent); color: white; border: none; padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
  .btn:hover { background: var(--accent-hover); }
  .btn-sm { padding: 5px 9px; font-size: 12px; border-radius: 6px; }
  .btn-ghost { background: var(--surface-2); color: var(--text); }
  .btn-ghost:hover { background: #334155; }
  .btn-green { background: #059669; } .btn-green:hover { background: #047857; }
  .btn.btn-locked { background: #162033; color: #5b6b82; border: 1px dashed #29384f; cursor: not-allowed; }
  .btn.btn-locked:hover { background: #1a263b; color: #788aa3; }
  [data-theme="light"] .btn.btn-locked { background: #e2e8f0; color: #94a3b8; border: 1px dashed #cbd5e1; }
  [data-theme="light"] .btn.btn-locked:hover { background: #dbe3ed; color: #64748b; }
  .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; flex-wrap: wrap; }
  input, select, textarea { background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit; }
  .search-box { width: 225px; padding-left: 30px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='8'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: 10px center; }
  .search-box:focus { outline: none; border-color: var(--accent); }
  .tab { display: none; } .tab.active { display: block; }
  .modal-bg { position: fixed; inset: 0; background: rgba(0,0,0,.68); display: none; align-items: center; justify-content: center; z-index: 50; padding: 16px; }
  .modal-bg.open { display: flex; }
  .modal { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; width: 100%; max-width: 580px; padding: 22px; max-height: 92vh; overflow-y: auto; }
  .form-group { margin-bottom: 12px; }
  .form-group label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; font-weight: 600; }
  .form-group input, .form-group select, .form-group textarea { width: 100%; }
  .alert { padding: 10px 14px; border-radius: 8px; font-size: 13px; margin-bottom: 14px; }
  .alert-warn { background: rgba(245,158,11,.13); border: 1px solid rgba(245,158,11,.4); color: #fde68a; }
  .alert-ok { background: rgba(16,185,129,.13); border: 1px solid rgba(16,185,129,.4); color: #6ee7b7; }
  .split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .eco-pillars { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
  .eco-brain { background: var(--brain-bg); color: var(--brain-fg); border: 1px solid var(--accent); border-radius: 14px; padding: 18px 22px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 18px; flex-wrap: wrap; }
  .eco-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 16px; }
  .eco-dept { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
  .eco-dept h3 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: var(--heading-accent); margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; }
  .eco-proc { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border); font-size: 12px; }
  .eco-proc:hover { background: rgba(148,163,184,.12); }
  .eco-proc:last-child { border-bottom: none; }
  .eco-svg-node { cursor: pointer; }
  .eco-svg-node rect.eco-card-bg { transition: stroke-width .12s, filter .12s; }
  .eco-svg-node:hover rect.eco-card-bg { stroke-width: 2.6; filter: brightness(1.14); }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; flex-shrink: 0; margin-top: 4px; }
  .dot-autopilot { background: #10b981; box-shadow: 0 0 6px #10b981; }
  .dot-approval { background: #f59e0b; box-shadow: 0 0 6px #f59e0b; }
  .dot-manual { background: #ef4444; }
  .dot-planned { background: #64748b; }
  .term-box { background: var(--term-bg); border: 1px solid var(--term-border); border-radius: 12px; padding: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.65; color: var(--term-fg); }
  .prog-bar { height: 8px; background: rgba(148,163,184,.2); border-radius: 999px; overflow: hidden; width: 220px; margin-top: 6px; }
  .prog-fill { height: 100%; background: linear-gradient(90deg, #3b82f6, #10b981); border-radius: 999px; transition: width .3s; }
  .pager { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding-top: 12px; margin-top: 10px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); }
  .pager-ctrl { display: inline-flex; align-items: center; gap: 6px; }
  .pager select { padding: 4px 8px; font-size: 12px; }
  .mob-toggle { display: none; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font-size: 12px; font-weight: 600; cursor: pointer; }
  .brand-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  @media (max-width: 1100px) { .eco-grid, .eco-pillars { grid-template-columns: 1fr 1fr; } }
  @media (max-width: 860px) {
    body { flex-direction: column; }
    aside { width: 100%; height: auto; position: sticky; top: 0; z-index: 30; flex-direction: column; border-right: none; border-bottom: 1px solid var(--border); padding: 12px 14px; overflow: visible; }
    .brand { padding: 0; border-bottom: none; margin-bottom: 0; }
    .mob-toggle { display: inline-flex; }
    aside:not(.mob-open) .nav-section, aside:not(.mob-open) .sidebar-foot { display: none; }
    aside.mob-open .brand { padding-bottom: 10px; border-bottom: 1px solid var(--border); margin-bottom: 4px; }
    main { padding: 18px 16px; }
    .split, .eco-grid, .eco-pillars { grid-template-columns: 1fr; }
    .search-box { width: 100%; }
  }
  @media print { aside, .no-print { display: none !important; } body { background: #fff; color: #111; } main { padding: 8px; max-width: 100%; } .card, .eco-dept { border-color: #cbd5e1; background: #fff; color: #111; } .eco-brain { background: #0f172a; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
<script${nonceAttr}>
(function(){
  const saved = localStorage.getItem('bdg_theme') || 'system';
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const eff = saved === 'system' ? (sysDark ? 'dark' : 'light') : saved;
  document.documentElement.setAttribute('data-theme', eff);
})();
</script>
</head>
<body>
<aside>
  <div class="brand">
    <div class="brand-row">
      <div>
        <div class="brand-biz" id="brand-biz-name">${biz}</div>
        <div class="brand-sub" id="brand-sub-text">${escHtml(opts.appName)}${opts.stagingMode ? ' <span class="badge b-invoiced" style="margin-left:4px;font-size:9.5px;padding:1px 6px;vertical-align:middle">STAGING</span>' : ''}</div>
      </div>
      <button type="button" class="mob-toggle" id="mob-nav-btn" aria-expanded="false" onclick="toggleMobileNav()">&#9776; Menu</button>
    </div>
  </div>
  <div class="nav-section" data-section="command">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('command')"><span>Command Center</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn active" href="/overview" data-tab="overview" onclick="return navTo('overview', this, event)">Overview</a>
      ${
        canViewFinance
          ? `<a class="nav-btn" href="/ecosystem" data-tab="ecosystem" onclick="return navTo('ecosystem', this, event)">Ecosystem Map</a>
      <a class="nav-btn" href="/automations" data-tab="automations" onclick="return navTo('automations', this, event)">Automation Health</a>
      <a class="nav-btn" href="/capacities" data-tab="capacities" onclick="return navTo('capacities', this, event)">Capacities &amp; Quotas</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Ecosystem Map — Restricted, accessible to Admin and Director"><span>Ecosystem Map</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
      <span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Automation Health — Restricted, accessible to Admin and Director"><span>Automation Health</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
      }
    </div>
  </div>
  <div class="nav-section" data-section="growth">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('growth')"><span>Growth &amp; Finance</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn" href="/leads" data-tab="leads" onclick="return navTo('leads', this, event)">Leads &amp; Outreach</a>
      ${
        canViewFinance
          ? `<a class="nav-btn" href="/monetize" data-tab="monetize" onclick="return navTo('monetize', this, event)">Lead Monetization</a>
      <a class="nav-btn" href="/invoices" data-tab="invoices" onclick="return navTo('invoices', this, event)">Invoices</a>
      <a class="nav-btn" href="/ledger" data-tab="ledger" onclick="return navTo('ledger', this, event)">Financial Ledger</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Lead Monetization — Restricted, accessible to Admin and Director"><span>Lead Monetization</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
      <span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Invoices — Restricted, accessible to Admin and Director"><span>Invoices</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
      <span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Financial Ledger — Restricted, accessible to Admin and Director"><span>Financial Ledger</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
      }
    </div>
  </div>
  <div class="nav-section" data-section="crm">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('crm')"><span>CRM &amp; Workspace</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn" href="/clients" data-tab="clients" onclick="return navTo('clients', this, event)">Projects &amp; Clients</a>
      <a class="nav-btn" href="/inquiries" data-tab="inquiries" onclick="return navTo('inquiries', this, event)">Inquiries</a>
      <a class="nav-btn" href="/applicants" data-tab="applicants" onclick="return navTo('applicants', this, event)">Applicants</a>
      <a class="nav-btn" href="/employees" data-tab="employees" onclick="return navTo('employees', this, event)">Employee Dashboard</a>
      <a class="nav-btn" href="/team" data-tab="team" onclick="return navTo('team', this, event)">Company Team</a>
      <a class="nav-btn" href="/services" data-tab="services" onclick="return navTo('services', this, event)">Company Services</a>
    </div>
  </div>
  <div class="nav-section" data-section="infra">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('infra')"><span>Infrastructure</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn" href="/sites" data-tab="sites" onclick="return navTo('sites', this, event)">Sites &amp; SSL Registry</a>
      ${
        canViewVault
          ? `<a class="nav-btn" href="/vault" data-tab="vault" onclick="return navTo('vault', this, event)">Secret Vault</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Partner, Director, Admin" aria-label="Secret Vault — Restricted, accessible to Partner, Director, and Admin"><span>Secret Vault</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
      }
      ${
        isAdmin
          ? `<a class="nav-btn" href="/settings" data-tab="settings" onclick="return navTo('settings', this, event)">Company Settings</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin only" aria-label="Company Settings — Restricted, accessible to Admin only"><span>Company Settings</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
      }
    </div>
  </div>
  <div class="sidebar-foot">
    <div class="user-card">
      <div class="user-ident tip tip-l" data-tip="${rm.tip} · Click to ${opts.canResetPasswordDirect ? 'set or reset' : 'change'} password" tabindex="0" role="button" onclick="openPasswordModal()" onkeydown="if(event.key==='Enter'||event.key===' ')openPasswordModal()">
        <div class="avatar-wrap">
          <div class="avatar-circle" id="sidebar-avatar">${avatarInner}</div>
          <span class="role-emblem" style="background:${rm.bg};color:${rm.fg}" aria-label="${rm.label}">${rm.svg}</span>
        </div>
        <div class="user-name" id="sidebar-user-name">${user}</div>
      </div>
      <div class="foot-actions">
        <button class="foot-btn tip tip-r" id="theme-cycle-btn" onclick="cycleTheme()" data-tip="Theme: Auto (OS) · Click for Light" aria-label="Switch color theme"></button>
        <form method="POST" action="/logout" style="display:inline;margin:0">
          <button type="submit" class="foot-btn logout-btn tip tip-r" data-tip="Sign out" aria-label="Sign out">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          </button>
        </form>
      </div>
    </div>
    <div class="sidebar-meta-links">
      <button type="button" id="bdg-cc-trigger" class="sidebar-meta-link" aria-label="Open cookie preferences">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/></svg>
        Cookie Preferences
      </button>
      <span class="sidebar-meta-dot" aria-hidden="true">·</span>
      <a class="sidebar-meta-link" href="https://bootstrapdigitalgroup.com/privacy-policy/" target="_blank" rel="noopener">Privacy</a>
    </div>
  </div>
</aside>

<main>
  ${
    opts.stagingMode
      ? `<div class="alert alert-warn no-print" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <span><strong>STAGING ENVIRONMENT</strong> — Isolated demo data only. All outbound emails (invoices &amp; outreach) are locked and redirected ONLY to <code>${escHtml(opts.stagingTestEmail)}</code> and will never be sent to real clients or leads.</span>
          <a class="btn btn-sm btn-ghost" href="https://cakeboot.bootstrapdigitalgroup.com" target="_blank" rel="noopener noreferrer">Open Production &#8599;</a>
        </div>`
      : ''
  }
  ${
    opts.isPreview
      ? `<div class="alert alert-warn no-print" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <span><strong>Role Preview Active:</strong> Viewing as <strong>${escHtml(rm.label)}</strong>${canViewFinance ? '' : ' (Ecosystem Map, Invoices &amp; Financial Ledger restricted)'}.</span>
          <button class="btn btn-sm" onclick="setPreviewRole('')">Return to Admin</button>
        </div>`
      : ''
  }
  <div id="auto-detail-modal" class="modal-bg" onclick="if(event.target===this)this.classList.remove('open')">
    <div class="modal" style="max-width:920px;width:95vw;max-height:90vh;overflow-y:auto">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px">
        <div>
          <h2 id="auto-mod-title" style="margin:0">Service Details</h2>
          <div id="auto-mod-sub" style="font-size:12px;color:var(--muted);margin-top:3px"></div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span id="auto-mod-badge" class="badge b-archived">--</span>
          <button type="button" class="btn btn-sm btn-ghost" onclick="document.getElementById('auto-detail-modal').classList.remove('open')">Close</button>
        </div>
      </div>
      <div id="auto-mod-live" style="margin-bottom:16px"></div>
      <div class="card" style="padding:14px;margin-bottom:16px;background:var(--bg)">
        <h3 style="font-size:13px;margin-bottom:10px;color:var(--heading-accent)">Service Monitoring Settings</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr auto auto;gap:10px;align-items:end">
          <div class="form-group" style="margin:0"><label for="auto-set-schedule">Schedule Label</label><input id="auto-set-schedule" /></div>
          <div class="form-group" style="margin:0"><label for="auto-set-interval">Overdue Alert Threshold (min)</label><input id="auto-set-interval" type="number" min="1" max="43200" /></div>
          <div class="form-group" style="margin:0"><label for="auto-set-enabled">Enabled</label><select id="auto-set-enabled"><option value="1">Yes</option><option value="0">No</option></select></div>
          <button type="button" class="btn btn-sm" onclick="saveAutomationServiceSettings()">Save</button>
        </div>
      </div>
      <div>
        <h3 style="font-size:13px;margin-bottom:8px;color:var(--heading-accent)">Recent Executions (Last 20)</h3>
        <div id="auto-mod-runs" style="max-height:240px;overflow-y:auto;font-size:12px"></div>
      </div>
    </div>
  </div>

  <div id="new-lead-modal" class="modal-bg" onclick="if(event.target===this)this.classList.remove('open')">
    <div class="modal" style="max-width:520px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <h2 style="margin:0">+ Add Lead</h2>
        <button type="button" class="btn btn-sm btn-ghost" onclick="document.getElementById('new-lead-modal').classList.remove('open')">Close</button>
      </div>
      <div class="form-group"><label for="nl-company">Company / Business Name *</label><input id="nl-company" placeholder="Acme Plumbing LLC" /></div>
      <div class="split">
        <div class="form-group"><label for="nl-email">Contact Email</label><input id="nl-email" type="email" placeholder="owner@acmeplumbing.com" /></div>
        <div class="form-group"><label for="nl-domain">Website / Domain</label><input id="nl-domain" placeholder="acmeplumbing.com" /></div>
      </div>
      <div class="split">
        <div class="form-group"><label for="nl-city">City</label><input id="nl-city" placeholder="San Jose" /></div>
        <div class="form-group"><label for="nl-campaign">Campaign</label><select id="nl-campaign"><option value="bdg-local">BDG Local</option><option value="cakeboot-saas-trial">Cakeboot SaaS Trials</option></select></div>
      </div>
      <div class="form-group"><label for="nl-notes">Notes / Initial Message</label><textarea id="nl-notes" rows="3" placeholder="How they reached out or what they need..."></textarea></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" class="btn btn-ghost" onclick="document.getElementById('new-lead-modal').classList.remove('open')">Cancel</button>
        <button type="button" class="btn" onclick="saveNewLead()">Add Lead</button>
      </div>
    </div>
  </div>

  <div id="eco-detail-modal" class="modal-bg" onclick="if(event.target===this)this.classList.remove('open')">
    <div class="modal" style="max-width:640px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px">
        <div>
          <h2 id="eco-mod-title" style="margin:0">Process Details</h2>
          <div id="eco-mod-dept" style="font-size:12px;color:var(--muted);margin-top:3px"></div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span id="eco-mod-badge" class="badge b-up">Live</span>
          <button type="button" class="btn btn-sm btn-ghost" onclick="document.getElementById('eco-detail-modal').classList.remove('open')">Close</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px;font-size:12.5px;margin-bottom:14px">
        <div><span style="color:var(--muted)">Autonomy Mode:</span><br><strong id="eco-mod-autonomy">—</strong></div>
        <div><span style="color:var(--muted)">Schedule / Cadence:</span><br><strong id="eco-mod-schedule">—</strong></div>
        <div style="grid-column:1 / -1"><span style="color:var(--muted)">Tool Stack &amp; Runtime:</span><br><strong id="eco-mod-stack">—</strong></div>
        <div><span style="color:var(--muted)">Process Key:</span><br><code id="eco-mod-key" style="font-size:11.5px">—</code></div>
        <div><span style="color:var(--muted)">Last Synced:</span><br><span id="eco-mod-synced" style="color:var(--text-soft)">—</span></div>
      </div>
      <div style="margin-bottom:16px">
        <div style="font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:700;margin-bottom:6px">Architecture &amp; Operational Notes</div>
        <div id="eco-mod-notes" style="font-size:13.5px;line-height:1.55;color:var(--text-soft);background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:12px"></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-ghost" id="eco-mod-jump-btn">Open Related Dashboard &rarr;</button>
        <button type="button" class="btn btn-sm" onclick="document.getElementById('eco-detail-modal').classList.remove('open')">Done</button>
      </div>
    </div>
  </div>

  <div id="toast"></div>

  <section id="tab-overview" class="tab active">
    <header>
      <h1 id="dash-heading">${canViewFinance ? `Executive Overview (${currentYear})` : 'Workspace Overview'}</h1>
      ${
        canViewFinance
          ? `<div class="toolbar" style="margin:0">
        <button type="button" class="btn btn-sm btn-ghost" id="dash-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <select id="dash-year-filter" onchange="loadDashboard()">
          <option value="${currentYear}">${currentYear}</option>
          <option value="all">All Years</option>
        </select>
        <button class="btn" onclick="openTxModal()">+ Log Expense / Revenue</button>
      </div>`
          : ''
      }
    </header>
    <div class="grid-4" id="kpi-cards"></div>
    ${
      canViewFinance
        ? `<div class="split">
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;">Upcoming Recurring Billing</h3>
        <table><thead><tr><th>Client</th><th>Cadence</th><th>Next Due</th><th>Est.</th></tr></thead><tbody id="upcoming-body"></tbody></table>
      </div>
      <div class="card">
        <h3 id="dash-cat-heading" style="margin-bottom:12px;font-size:15px;">2026 Expenses by Category</h3>
        <table><thead><tr><th>Category</th><th>Entries</th><th>Total</th></tr></thead><tbody id="cat-body"></tbody></table>
      </div>
    </div>`
        : `<div class="card" style="color:var(--muted);font-size:13px">Financial reporting, Invoices, and Financial Ledger are restricted to <strong>Director</strong> and <strong>Admin</strong> roles.</div>`
    }
  </section>

  <section id="tab-capacities" class="tab">
    <header>
      <div>
        <h1>Capacities &amp; Quotas <span style="font-size:13px;font-weight:500;color:var(--muted)">· Rate Limits, Free-Tier Ceilings &amp; Upgrade Watch</span></h1>
      </div>
      <div class="toolbar no-print" style="margin:0">
        <span id="cap-updated" style="font-size:12px;color:var(--muted);margin-right:8px"></span>
        <button type="button" class="btn btn-sm" onclick="loadCapacities()">Refresh</button>
      </div>
    </header>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:12px">
      <div class="card kpi"><div class="kpi-label">Healthy (&lt;75%)</div><div class="kpi-val green" id="cap-kpi-ok">—</div><div class="kpi-sub">Comfortably inside limits</div></div>
      <div class="card kpi"><div class="kpi-label">Watch / Amber</div><div class="kpi-val amber" id="cap-kpi-warn">—</div><div class="kpi-sub">Plan cleanup or upgrade soon</div></div>
      <div class="card kpi"><div class="kpi-label">Critical (≥85%)</div><div class="kpi-val red" id="cap-kpi-crit">—</div><div class="kpi-sub">Auto-alerts #bdg-private (24h dedup)</div></div>
    </div>
    <div class="card" style="padding:14px 16px;margin-bottom:16px;display:flex;gap:18px;align-items:center;flex-wrap:wrap">
      <div style="flex:0 0 auto;min-width:170px">
        <div class="kpi-label">Brevo Sent Today</div>
        <div class="kpi-val" id="cap-kpi-brevo" style="margin:4px 0 2px">—</div>
        <div class="kpi-sub">of 300/day free ceiling</div>
      </div>
      <div style="flex:1;min-width:300px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap">
          <span style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)">Next 7 Days Est. Sends (Touch 1 Tue–Thu Prime-Time · Resumes Jan 5)</span>
        </div>
        <div id="cap-brevo-7d" style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px"></div>
      </div>
    </div>
    <div id="cap-groups-container" style="display:flex;flex-direction:column;gap:16px"></div>
  </section>

  <section id="tab-ecosystem" class="tab">
    <header>
      <div>
        <h1>Company Ecosystem Map <span style="font-size:13px;font-weight:500;color:var(--muted)">· Live Auto-Updating 1-Page Overview</span></h1>
      </div>
      <div class="toolbar no-print" style="margin:0">
        <button type="button" class="btn btn-sm btn-ghost" id="eco-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <button class="btn btn-ghost" id="btn-eco-flow" onclick="setEcoView('flow')">Data Flow Diagram (Arrows)</button>
        <button class="btn btn-ghost" id="btn-eco-cards" onclick="setEcoView('cards')">Department Cards</button>
        <button class="btn btn-ghost" onclick="copyEcosystemBrief()">Copy AI Context Brief</button>
        <button class="btn" onclick="window.print()">Print / Save 1-Page PDF</button>
      </div>
    </header>

    <div class="eco-pillars">
      <div class="card" style="padding:14px">
        <div class="kpi-label">System of Record</div>
        <div style="font-size:13px;margin-top:6px;line-height:1.5">
          <strong>Cloudflare D1</strong> (Clients, Invoices, Ledger, Sites, Leads) · <strong>Google Finance Sheet</strong> · <strong>Legacy Cakeboot</strong> (BDG &amp; SCR)
        </div>
      </div>
      <div class="card" style="padding:14px">
        <div class="kpi-label">Rules Once · Operating Goal</div>
        <div style="font-size:13px;margin-top:6px;line-height:1.5">
          <strong>\$0/mo Edge-First</strong> · Safe Autopilot for monitoring/backups/audits · <strong>1-Click Approval</strong> for spend, DNS &amp; client emails · <em>Target: 0 Human Intervention</em>
        </div>
      </div>
      <div class="card" style="padding:14px">
        <div class="kpi-label">AI-Shareable Knowledge Vault</div>
        <div style="font-size:13px;margin-top:6px;line-height:1.5">
          <strong>GitHub Private</strong> (<code>AGENTS.md</code>, <code>ECOSYSTEM.md</code>, <code>TODO.md</code>, <code>PLAN.md</code>) · <strong>GitHub Public</strong> (<code>bdg-hub</code>) · Zero plaintext secrets
        </div>
      </div>
    </div>

    <div class="eco-brain">
      <div>
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--brain-eyebrow);font-weight:700">The Company Brain</div>
        <div style="font-size:20px;font-weight:700;margin-top:2px;color:var(--brain-fg)">Antigravity AI · Cloudflare Edge · Raspberry Pi n8n (bootpie)</div>
        <div style="font-size:12px;color:var(--brain-sub);margin-top:4px">Brevo Transactional API · OpenStreetMap Overpass · Brave Search · Gemini LLM · cPanel API · AX86 Router Storage</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--brain-eyebrow)">Zero-Human Autonomy Progress</div>
        <div style="font-size:24px;font-weight:800;color:var(--green)" id="eco-score">--%</div>
        <div class="prog-bar"><div class="prog-fill" id="eco-bar" style="width:0%"></div></div>
        <div style="font-size:11px;color:var(--brain-sub);margin-top:5px" id="eco-legend">Loading...</div>
      </div>
    </div>

    <div id="eco-flow-wrap" class="card" style="margin-bottom:16px;overflow-x:auto;padding:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <strong style="font-size:14px;color:#93c5fd">End-to-End Business Data &amp; Money Flows (Live Telemetry) <span style="font-size:11px;font-weight:400;color:var(--muted);margin-left:6px">Click any card for full details</span></strong>
        <div style="font-size:11px;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap">
          <span><span class="dot" style="background:#10b981"></span>Leads &rarr; Revenue</span>
          <span><span class="dot" style="background:#f59e0b"></span>Expenses &rarr; Pass-Throughs</span>
          <span><span class="dot" style="background:#3b82f6"></span>Sites, SSL &amp; Uptime</span>
          <span><span class="dot" style="background:#a855f7"></span>Inbox, Spam &amp; AI Vault</span>
        </div>
      </div>
      <div id="eco-svg-container"></div>
    </div>

    <div class="eco-grid" id="eco-dept-grid"></div>

    <div class="split">
      <div class="term-box" id="eco-terminal">$ bdg status --live\nLoading live telemetry...</div>
      <div class="card">
        <h3 style="font-size:14px;margin-bottom:10px;color:#fbbf24">What Interrupts the Loop (Human Handoff Only)</h3>
        <div id="eco-interrupts" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;"></div>
      </div>
    </div>
  </section>

  <section id="tab-automations" class="tab">
    <header>
      <div>
        <h1>Automation Health <span style="font-size:13px;font-weight:500;color:var(--muted)">· Cloudflare Workers &amp; bootpie Execution Telemetry</span></h1>
      </div>
      <div class="toolbar" style="margin:0">
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);cursor:pointer">
          <input type="checkbox" id="auto-live-toggle" onchange="toggleAutoRefreshAutomations(this.checked)" />
          Live (30s)
        </label>
        <button type="button" class="btn btn-sm btn-ghost" onclick="loadAutomations()">Refresh</button>
      </div>
    </header>

    <div class="grid-4" id="auto-kpis">
      <div class="card"><div class="kpi-label">Healthy Services</div><div class="kpi-val green" id="auto-kpi-healthy">--</div><div class="kpi-sub" id="auto-kpi-healthy-sub">Loading...</div></div>
      <div class="card"><div class="kpi-label">24h Executions</div><div class="kpi-val" id="auto-kpi-runs">--</div><div class="kpi-sub" id="auto-kpi-runs-sub">Across all runtimes</div></div>
      <div class="card"><div class="kpi-label">24h Failure Rate</div><div class="kpi-val" id="auto-kpi-fail">--</div><div class="kpi-sub" id="auto-kpi-fail-sub">0 errors</div></div>
      <div class="card"><div class="kpi-label">Attention Needed</div><div class="kpi-val" id="auto-kpi-attn">--</div><div class="kpi-sub" id="auto-kpi-attn-sub">Failing or overdue</div></div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px">
        <strong style="font-size:14px">Service Status &amp; Schedule Health</strong>
        <div style="font-size:11px;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap">
          <span><span class="dot" style="background:#10b981"></span>Healthy</span>
          <span><span class="dot" style="background:#f59e0b"></span>Stale / Overdue</span>
          <span><span class="dot" style="background:#ef4444"></span>Failing</span>
          <span><span class="dot" style="background:#94a3b8"></span>Awaiting First Run</span>
        </div>
      </div>
      <div id="auto-services-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px"></div>
    </div>

    <div class="card" id="auto-customer-section" style="margin-bottom:18px;display:none">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px">
        <strong style="font-size:14px">Customer Automations <span style="font-size:11.5px;font-weight:400;color:var(--muted)">· Dedicated client pipelines (SCR &amp; SaaS tenants)</span></strong>
        <span class="badge b-sent" id="auto-customer-count">0 services</span>
      </div>
      <div id="auto-customer-services-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px"></div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px">
        <strong style="font-size:14px">Execution History</strong>
        <div class="toolbar" style="margin:0">
          <select id="auto-filter-service" onchange="loadAutomations()">
            <option value="">All Services</option>
          </select>
          <select id="auto-filter-status" onchange="loadAutomations()">
            <option value="">All Statuses</option>
            <option value="success">Success</option>
            <option value="error">Error</option>
            <option value="skipped">Skipped</option>
          </select>
        </div>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Service</th>
              <th>Runtime</th>
              <th>Trigger</th>
              <th>Status</th>
              <th>Duration</th>
              <th>Summary / Error</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody id="auto-runs-body">
            <tr><td colspan="8" style="color:var(--muted)">Loading executions...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section id="tab-invoices" class="tab">
    <header>
      <h1 id="inv-heading">Invoices (${currentYear})</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="invoices-search" placeholder="Search invoices, clients..." oninput="filterTable('invoices-body', 'invoices-search')" />
        <select id="inv-year-filter" onchange="loadInvoices()">
          <option value="${currentYear}">${currentYear}</option>
          <option value="all">All Years</option>
        </select>
        <select id="inv-month-filter" onchange="loadInvoices()">
          ${monthOptionsHtml}
        </select>
        <select id="inv-client-filter" onchange="loadInvoices()">
          <option value="all">All Clients</option>
        </select>
        <select id="inv-status-filter" onchange="loadInvoices()">
          <option value="all">All Statuses</option>
          <option value="unpaid">Unpaid</option>
          <option value="closed">Closed</option>
          <option value="invoiced">Invoiced</option>
          <option value="paid">Paid</option>
        </select>
        <button class="btn btn-ghost" onclick="exportTableCsv('invoices-body', 'bdg-invoices.csv')">Export CSV</button>
        <button type="button" class="btn btn-sm btn-ghost" id="inv-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <button class="btn" onclick="openNewInvoiceModal()">+ New Invoice</button>
      </div>
    </header>
    <div class="grid-4" id="inv-summary-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Invoice #</th><th>Client</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="invoices-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-ledger" class="tab">
    <header>
      <h1 id="ledger-heading">Financial Ledger (${currentYear})</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="ledger-search" placeholder="Search description, category..." oninput="txPage=1;renderTransactionsTable()" />
        <select id="tx-year-filter" onchange="loadTransactions()">
          <option value="${currentYear}">${currentYear}</option>
          <option value="all">All Years</option>
        </select>
        <select id="tx-month-filter" onchange="loadTransactions()">
          <option value="all">All Months</option>
          <option value="01">January</option>
          <option value="02">February</option>
          <option value="03">March</option>
          <option value="04">April</option>
          <option value="05">May</option>
          <option value="06">June</option>
          <option value="07">July</option>
          <option value="08">August</option>
          <option value="09">September</option>
          <option value="10">October</option>
          <option value="11">November</option>
          <option value="12">December</option>
        </select>
        <select id="tx-cat-filter" onchange="loadTransactions()">
          <option value="all">All Categories</option>
          <option value="client_payment">Client Payment</option>
          <option value="contractor">Contractor</option>
          <option value="domain">Domain</option>
          <option value="ssl">SSL</option>
          <option value="hosting">Hosting</option>
          <option value="ai_software">AI / Software</option>
          <option value="home_office">Home Office</option>
          <option value="other">Other</option>
        </select>
        <select id="tx-type-filter" onchange="loadTransactions()">
          <option value="all">Revenue + Expenses</option>
          <option value="revenue">Revenue Only</option>
          <option value="expense">Expenses Only</option>
        </select>
        <label style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;">
          <input type="checkbox" id="tx-billable-only" onchange="loadTransactions()" /> Unbilled Only
        </label>
        <button class="btn btn-ghost" id="btn-reconcile-pt" onclick="reconcilePassThroughs()" title="Identify Namecheap/DreamHost/GoDaddy charges, tag pass-throughs, and add recent ones to open invoices">Reconcile Pass-Throughs</button>
        <button type="button" class="btn btn-sm btn-ghost" id="tx-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <button class="btn btn-ghost" onclick="exportTxCsv()">Export CSV</button>
        <button class="btn" onclick="openTxModal()">+ Add Entry</button>
      </div>
    </header>
    <div style="font-size:12px;color:var(--muted);background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span><strong>Tip:</strong> Use <strong>+ Add Entry</strong> to log items manually — or automate bank, credit card, receipt &amp; pass-through ingestion with <strong>Bootstrap Digital Group</strong> managed automation services.</span>
      <a href="https://bootstrapdigitalgroup.com" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;white-space:nowrap">Learn about Auto-Ingestion &rarr;</a>
    </div>
    <div class="grid-4" id="tx-summary-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th>Source</th><th>Amount</th><th>Actions</th></tr></thead>
        <tbody id="tx-body"></tbody>
      </table>
      <div class="pager" id="tx-pager"></div>
    </div>
  </section>

  <section id="tab-clients" class="tab">
    <header>
      <h1>Projects &amp; Clients</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="clients-search" placeholder="Search clients, email, stack..." oninput="filterTable('clients-body', 'clients-search')" />
        <select id="cl-status-filter" onchange="renderClientsTable()">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="retiring">Retiring</option>
          <option value="archived">Archived</option>
        </select>
        <select id="cl-pay-filter" onchange="renderClientsTable()">
          <option value="all">All Payments</option>
          <option value="ach">ACH</option>
          <option value="zelle">Zelle</option>
          <option value="check">Check</option>
          <option value="square">Square</option>
          <option value="direct">Direct</option>
        </select>
        <select id="cl-cad-filter" onchange="renderClientsTable()">
          <option value="all">All Cadences</option>
          <option value="monthly">Monthly</option>
          <option value="every_4_months">Every 4 Months</option>
          <option value="annual">Annual</option>
          <option value="annual_dec">Annual (Dec)</option>
          <option value="ad_hoc">Ad-Hoc</option>
          <option value="none">None</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" id="clients-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <button class="btn btn-ghost" onclick="openHubCsvImport('clients')">Import CSV</button>
        <button class="btn btn-ghost" onclick="exportTableCsv('clients-body', 'bdg-clients.csv')">Export CSV</button>
        <button class="btn" onclick="openClientModal()">+ Add Project / Client</button>
      </div>
    </header>
    <div class="grid-4" id="clients-summary-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Client / Project</th><th>Status</th><th>Billing Email</th><th>Payment</th><th>Cadence</th><th>Invoices</th><th>Open Balance</th><th>Secrets</th><th>Actions</th></tr></thead>
        <tbody id="clients-body"></tbody>
      </table>
    </div>
  </section>

  <!-- Project / Client Overview Page -->
  <section id="tab-client-detail" class="tab">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <button type="button" class="btn btn-sm btn-ghost" onclick="closeClientOverview()" style="margin-bottom:8px">&larr; Back to Projects &amp; Clients</button>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <h1 id="cd-title" style="margin:0">Client Overview</h1>
          <span id="cd-status-badge"></span>
          <span id="cd-platform-chip" class="badge b-closed" style="display:none"></span>
        </div>
        <div id="cd-subtitle" style="font-size:12.5px;color:var(--muted);margin-top:4px"></div>
      </div>
      <div class="toolbar" style="margin:0" id="cd-actions"></div>
    </div>

    <div class="grid-4" id="cd-kpi-cards" style="margin-bottom:16px"></div>

    <div class="split" style="align-items:start">
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">Hosted Sites &amp; SSL Health</h3>
            <button type="button" class="btn btn-sm btn-ghost" onclick="showTab('sites', null, true)">Sites Registry &rarr;</button>
          </div>
          <div style="overflow-x:auto">
            <table>
              <thead><tr><th>Domain</th><th>Status</th><th>SSL Exp</th><th>Domain Exp</th><th>Host / CDN</th></tr></thead>
              <tbody id="cd-sites-body"></tbody>
            </table>
          </div>
        </div>

        <div class="card" id="cd-invoices-card" style="display:none">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">Invoices &amp; Billing History</h3>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn btn-sm btn-ghost" id="cd-all-inv-btn">View All &rarr;</button>
              <button type="button" class="btn btn-sm btn-green" id="cd-new-inv-btn">+ New Invoice</button>
            </div>
          </div>
          <div style="overflow-x:auto">
            <table>
              <thead><tr><th>Invoice #</th><th>Date</th><th>Due</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody id="cd-invoices-body"></tbody>
            </table>
          </div>
        </div>

        <div class="card" id="cd-tx-card" style="display:none">
          <h3 style="font-size:15px;margin:0 0 10px;color:var(--heading-accent)">Recent Ledger Transactions</h3>
          <div style="overflow-x:auto">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th><th>Billable</th></tr></thead>
              <tbody id="cd-tx-body"></tbody>
            </table>
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card">
          <h3 style="font-size:15px;margin:0 0 10px;color:var(--heading-accent)">Client &amp; Billing Profile</h3>
          <div id="cd-profile-body" style="font-size:13px;line-height:1.8;color:var(--text-soft)"></div>
        </div>

        <div class="card" id="cd-vault-card" style="display:none">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">Linked Vault Accounts</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="cd-open-vault-btn">Open Vault &rarr;</button>
          </div>
          <div id="cd-vault-body" style="font-size:12.5px"></div>
        </div>

        <div class="card" id="cd-cards-card" style="display:none">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <div>
              <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">Client Payment Credit Cards</h3>
              <div style="font-size:11px;color:var(--muted)">Masked by default · Optional full card &amp; CVV encrypted with AES-256-GCM (audit-logged on reveal)</div>
            </div>
            <button type="button" class="btn btn-sm btn-green" onclick="openClientCardModal()">+ Add Card</button>
          </div>
          <div id="cd-cards-body" style="display:flex;flex-direction:column;gap:8px"></div>
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
            <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">Cakeboot Accounts With Access</h3>
            <button type="button" class="btn btn-sm btn-ghost" onclick="showTab('team', null, true)">Manage Team &rarr;</button>
          </div>
          <div id="cd-access-body" style="display:flex;flex-direction:column;gap:6px;font-size:12.5px"></div>
        </div>

        <div class="card">
          <h3 style="font-size:15px;margin:0 0 10px;color:var(--heading-accent)">Project Notes &amp; Activity</h3>
          <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
            <input id="cd-note-input" placeholder="Add a quick note or call summary..." style="flex:1;min-width:180px" onkeydown="if(event.key==='Enter')addClientOverviewNote()" />
            <button type="button" class="btn btn-sm" onclick="addClientOverviewNote()">Add</button>
          </div>
          <div id="cd-notes-body" style="display:flex;flex-direction:column;gap:8px;max-height:360px;overflow-y:auto"></div>
        </div>
      </div>
    </div>
  </section>

  <section id="tab-inquiries" class="tab">
    <header>
      <h1 id="inq-heading">Inquiries (${currentYear})</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="inquiries-search" placeholder="Search name, email, message..." oninput="filterTable('inquiries-body', 'inquiries-search')" />
        <select id="inq-year-filter" onchange="loadInquiries()">
          <option value="${currentYear}">${currentYear}</option>
          <option value="all">All Years</option>
        </select>
        <select id="inq-month-filter" onchange="loadInquiries()">
          ${monthOptionsHtml}
        </select>
        <select id="inq-filter" onchange="loadInquiries()">
          <option value="real">Real Inquiries (Hide Spam)</option>
          <option value="new">New Only</option>
          <option value="reviewed">Reviewed</option>
          <option value="spam">Flagged Spam</option>
          <option value="all">All Inquiries</option>
        </select>
        <button class="btn btn-ghost" onclick="exportTableCsv('inquiries-body', 'bdg-inquiries.csv')">Export CSV</button>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Name &amp; Contact</th><th>Requirement</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="inquiries-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-applicants" class="tab">
    <header>
      <h1 id="app-heading">Applicants (${currentYear})</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="applicants-search" placeholder="Search applicant, city, notes..." oninput="filterTable('applicants-body', 'applicants-search')" />
        <select id="app-year-filter" onchange="loadApplicants()">
          <option value="${currentYear}">${currentYear}</option>
          <option value="all">All Years</option>
        </select>
        <select id="app-month-filter" onchange="loadApplicants()">
          ${monthOptionsHtml}
        </select>
        <select id="app-filter" onchange="loadApplicants()">
          <option value="real">Real Applicants (Hide Spam)</option>
          <option value="new">New</option>
          <option value="reviewing">Reviewing</option>
          <option value="hired">Hired</option>
          <option value="archived">Archived</option>
          <option value="spam">Flagged Spam</option>
          <option value="all">All Applicants</option>
        </select>
        <button class="btn btn-ghost" onclick="exportTableCsv('applicants-body', 'bdg-applicants.csv')">Export CSV</button>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Applicant</th><th>Location &amp; Schedule</th><th>Notes / Profile</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="applicants-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-employees" class="tab">
    <header>
      <div>
        <h1>Employee &amp; Workforce Dashboard</h1>
      </div>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="emp-search" placeholder="Search team, email, city..." oninput="filterTable('emp-roster-body', 'emp-search')" />
        <select id="emp-role-filter" onchange="renderEmpRoster()">
          <option value="all">All Roles</option>
          <option value="admin">Admins</option>
          <option value="director">Directors</option>
          <option value="partner">Partners</option>
          <option value="associate">Associates</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" id="emp-privacy-btn" onclick="toggleDashPrivacy()" aria-pressed="false" title="Hide or show financial figures" style="display:inline-flex;align-items:center;gap:6px"></button>
        <button class="btn btn-ghost" onclick="navTo('team', null, null)">Full Roster Table</button>
        <button class="btn" onclick="openTeamModal()">+ Add Member</button>
      </div>
    </header>
    <div class="grid-4" id="emp-kpi-cards"></div>
    <div class="card" style="overflow-x:auto;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h3 style="font-size:15px">Team Directory <span style="font-size:12px;font-weight:500;color:var(--muted)">· Live from Company Team</span></h3>
      </div>
      <table>
        <thead><tr><th>Member</th><th>Role</th><th>Contact</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="emp-roster-body"></tbody>
      </table>
    </div>
    <div class="split">
      ${
        canViewFinance
          ? `<div class="card" style="overflow-x:auto">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3 style="font-size:15px">2026 Contractor &amp; Team Payouts</h3>
          <button class="btn btn-sm btn-ghost" onclick="openTxModal()">+ Log Payout</button>
        </div>
        <table>
          <thead><tr><th>Date</th><th>Description</th><th>Source</th><th>Amount</th></tr></thead>
          <tbody id="emp-payouts-body"></tbody>
        </table>
      </div>`
          : ''
      }
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card" style="overflow-x:auto">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <h3 style="font-size:15px">Hiring Pipeline (From Applicants)</h3>
            <button class="btn btn-sm btn-ghost" onclick="navTo('applicants', null, null)">Review All</button>
          </div>
          <table>
            <thead><tr><th>Candidate</th><th>Location / Schedule</th><th>Status</th></tr></thead>
            <tbody id="emp-apps-body"></tbody>
          </table>
        </div>
        <div class="card">
          <h3 style="font-size:15px;margin-bottom:8px">Active Client &amp; Service Coverage</h3>
          <div id="emp-workload-summary" style="font-size:13px;color:var(--text-soft);line-height:1.6"></div>
        </div>
      </div>
    </div>
  </section>

  <section id="tab-team" class="tab">
    <header>
      <h1>Partners, Directors &amp; Associates</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="team-search" placeholder="Search name, role, email..." oninput="filterTable('team-body', 'team-search')" />
        <select id="team-role-filter" onchange="loadTeam()">
          <option value="all">All Roles</option>
          <option value="director">Directors</option>
          <option value="partner">Partners</option>
          <option value="associate">Associates</option>
          <option value="admin">Admins</option>
        </select>
        <select id="team-status-filter" onchange="loadTeam()">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button class="btn" onclick="openTeamModal()">+ Add Member</button>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Phone</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="team-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-services" class="tab">
    <header>
      <h1>Company Services</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="services-search" placeholder="Search services, category..." oninput="filterTable('services-body', 'services-search')" />
        <select id="svc-cat-filter" onchange="renderServicesTable()">
          <option value="all">All Categories</option>
        </select>
        <select id="svc-status-filter" onchange="renderServicesTable()">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button class="btn" onclick="openServiceModal()">+ Add Service</button>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Category</th><th>Service Name</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="services-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-leads" class="tab">
    <header style="margin-bottom:12px;">
      <div>
        <h1>Leads &amp; Automated Outreach</h1>
        <div style="display:inline-flex;gap:6px;margin-top:10px;padding:4px;border-radius:10px;background:var(--surface);border:1px solid var(--border);flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" id="leads-subtab-queue-btn" onclick="switchLeadsSubtab('queue')">Prospect Queue &amp; Leads</button>
          <button type="button" class="btn btn-sm btn-ghost" id="leads-subtab-approval-btn" onclick="switchLeadsSubtab('approval')">Approval Queue <span class="badge b-sent" id="approval-queue-badge" style="margin-left:4px;font-size:10px;padding:1px 6px;">0</span></button>
          <button type="button" class="btn btn-sm btn-ghost" id="leads-subtab-summary-btn" onclick="switchLeadsSubtab('summary')">Campaign Summary</button>
          <button type="button" class="btn btn-sm btn-ghost" id="leads-subtab-campaigns-btn" onclick="switchLeadsSubtab('campaigns')">Campaigns</button>
        </div>
      </div>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="leads-search" placeholder="Search business, domain, bug..." oninput="leadsPage=1;renderLeadsTable()" />
        <select id="lead-campaign-filter" onchange="loadLeads()">
          <option value="all">All Campaigns</option>
          <option value="bdg-local">BDG Local (San Jose / South Bay)</option>
          <option value="bdg-usa-heartland">BDG USA Heartland (Low-Competition)</option>
          <option value="bdg-us-industrial">BDG US Industrial &amp; Manufacturing</option>
          <option value="bdg-medical-dental">BDG Medical &amp; Dental (CMS NPI)</option>
          <option value="bdg-hospitality-local">BDG Auto, Vet &amp; Hospitality (OSM)</option>
          <option value="bdg-intent-feeds">BDG High-Intent Feeds (HN / WWR / Remotive)</option>
          <option value="cakeboot-saas-trial">Cakeboot SaaS Trials</option>
          <option value="scr-dealers">SCR Dealers (Next)</option>
        </select>
        <select id="lead-status-filter" onchange="loadLeads()">
          <option value="qualified">Qualified (Ready to Review)</option>
          <option value="approved">Approved (Queued for Auto-Send)</option>
          <option value="all">All Statuses</option>
          <option value="new">New (No Email/Issues)</option>
          <option value="sent">Sent</option>
          <option value="followups">Day-5 Follow-Up Sent (2+ Touches)</option>
          <option value="contacted">All Messages Sent (Incl. Replied/Won)</option>
          <option value="replied">Replied / Responded</option>
          <option value="won">Won</option>
          <option value="dismissed">Dismissed</option>
          <option value="archived">Archived (Cold)</option>
          <option value="do_not_contact">Request No Contact (DNC)</option>
          <option value="dnc_won">No Contact / Won</option>
        </select>
        <select id="lead-contact-filter" onchange="loadLeads()">
          <option value="all">Email or Form</option>
          <option value="email">Has Email</option>
          <option value="form">Contact Form Only</option>
        </select>
        <select id="lead-brevo-filter" onchange="loadLeads()">
          <option value="all">All Campaign Signals</option>
          <option value="opened">Opened / Clicked</option>
          <option value="clicked">Clicked</option>
          <option value="hot_opens">Hot Opens (2+ Opens / Clicked, No Reply)</option>
          <option value="responded">Responded / Replied</option>
          <option value="followups">Day-5 Follow-Up Sent</option>
          <option value="delivered_unopened">Delivered (Unopened)</option>
          <option value="bounced">Bounced / Failed</option>
          <option value="hard_bounce">Hard Bounce Only</option>
          <option value="unsubscribed">Request No Contact / Unsubscribed</option>
        </select>
        <button class="btn btn-ghost" style="border-color:rgba(245,158,11,.5);color:#fbbf24" onclick="filterHotOpens()" title="Show prospects who opened your pitch 2+ times or clicked without replying yet">Hot Opens</button>
        <button class="btn btn-ghost" id="btn-sync-brevo" onclick="syncBrevoSignals()" title="Poll Brevo transactional events API now">Sync Brevo</button>
        <button class="btn btn-ghost" onclick="openHubCsvImport('leads')">Import CSV</button>
        <button class="btn btn-ghost" onclick="exportLeadsCsv()">Export CSV</button>
        <button class="btn" onclick="openNewLeadModal()">+ Add Lead</button>
      </div>
    </header>
    <div style="font-size:12px;color:var(--muted);background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span><strong>Tip:</strong> Use <strong>+ Add Lead</strong> manually, or wire Cakeboot directly to your website contact form to capture leads automatically — plus custom AI lead discovery &amp; management with <strong>Bootstrap Digital Group</strong> services.</span>
      <a href="https://bootstrapdigitalgroup.com/contact/" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600;text-decoration:none;white-space:nowrap">Setup Auto-Capture &rarr;</a>
    </div>

    <div id="leads-queue-view">
      <div class="card" id="auto-send-bar" style="margin-bottom:12px;padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <strong style="font-size:13px;">Outbound Auto-Send</strong>
          <span class="badge b-closed" id="auto-send-status-badge">Loading...</span>
          <span style="font-size:12px;color:var(--text-soft);" id="auto-send-meta"></span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <label style="font-size:12px;color:var(--text-soft);display:inline-flex;align-items:center;gap:6px;margin:0;">
            Max / day
            <input type="number" min="1" max="300" id="auto-send-daily-cap" value="10" style="width:72px;padding:5px 8px;" />
          </label>
          <button type="button" class="btn btn-sm btn-ghost" onclick="saveAutoSendConfig()">Save Cap</button>
          <button type="button" class="btn btn-sm" id="btn-auto-send-toggle" onclick="toggleAutoSend()">Pause</button>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-auto-send-run" onclick="runAutoSendNow()" title="Send the next qualified lead across active campaigns right now">Send 1 Now</button>
        </div>
      </div>
      <div class="card" id="ai-reply-bar" style="margin-bottom:12px;padding:10px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <strong style="font-size:13px;">AI Reply Drafts &amp; Auto-Send</strong>
          <span class="badge b-closed" id="ai-reply-status-badge">Loading...</span>
          <span style="font-size:12px;color:var(--text-soft);" id="ai-reply-meta"></span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <label style="font-size:12px;color:var(--text-soft);display:inline-flex;align-items:center;gap:5px;margin:0;">
            Min Conf %
            <input type="number" min="50" max="100" id="ai-reply-min-conf" value="85" style="width:62px;padding:4px 6px;" />
          </label>
          <label style="font-size:12px;color:var(--text-soft);display:inline-flex;align-items:center;gap:5px;margin:0;">
            Age (min)
            <input type="number" min="5" max="1440" id="ai-reply-delay-min" value="120" style="width:68px;padding:4px 6px;" />
          </label>
          <button type="button" class="btn btn-sm btn-ghost" onclick="saveAiReplyConfig()">Save</button>
          <button type="button" class="btn btn-sm" id="btn-ai-reply-toggle" onclick="toggleAiReplyAutoSend()">Enable Auto-Send</button>
        </div>
      </div>
      <div class="grid-4" id="lead-kpi-cards"></div>
      <div class="card" style="overflow-x:auto">
        <table>
          <thead><tr><th>Business &amp; Location</th><th>Score</th><th>Verified Website Bugs</th><th>Contact</th><th class="sortable" onclick="toggleLeadsSort('status')" title="Click to sort by Status &amp; Brevo">Status &amp; Brevo <span id="leads-sort-status"></span></th><th class="sortable" onclick="toggleLeadsSort('last_action')" title="Click to sort by Last Action Date">Last Action &amp; Date <span id="leads-sort-last_action"></span></th><th>Actions</th></tr></thead>
          <tbody id="leads-body"></tbody>
        </table>
        <div class="pager" id="leads-pager"></div>
      </div>
    </div>

    <div id="leads-approval-view" style="display:none;">
      <div class="card" style="margin-bottom:14px;padding:14px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <strong style="font-size:14px;">Human Approval Queue</strong>
            <span class="badge b-sent" id="approval-mode-badge">Auto-Approve Everything</span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px;" id="approval-mode-hint">Review upcoming drafts below. Click Approve individually, Approve All in one click, or toggle Auto-Approve mode.</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-soft);cursor:pointer;margin:0;padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--bg);">
            <input type="checkbox" id="approval-auto-approve-toggle" checked onchange="toggleAutoApproveMode()" />
            <span>Auto-Approve Everything</span>
          </label>
          <select id="approval-campaign-filter" onchange="loadApprovalQueue()" style="width:auto;min-width:170px;">
            <option value="all">All Campaigns</option>
            <option value="bdg-local">BDG Local (South Bay)</option>
            <option value="bdg-usa-heartland">BDG USA Heartland</option>
            <option value="bdg-us-industrial">BDG US Industrial &amp; Mfg</option>
            <option value="bdg-openclaw">BDG Recycled (OpenClaw)</option>
            <option value="cakeboot-saas-trial">Cakeboot SaaS Trials</option>
          </select>
          <button type="button" class="btn btn-sm btn-green" id="btn-approve-all-pending" onclick="approveAllPendingLeads()">Approve All Pending</button>
          <button type="button" class="btn btn-sm btn-ghost" onclick="loadApprovalQueue()">Refresh</button>
        </div>
      </div>
      <div id="approval-queue-list" style="display:grid;gap:12px;"></div>
    </div>

    <div id="leads-summary-view" style="display:none;">
      <div class="grid-4" id="lead-summary-kpis-1" style="margin-bottom:14px;"></div>
      <div class="grid-4" id="lead-summary-kpis-2" style="margin-bottom:16px;"></div>
      <div class="split" style="align-items:stretch;margin-bottom:16px;">
        <div class="card" id="lead-summary-funnel-card"></div>
        <div class="card" id="lead-summary-guardrail-card"></div>
      </div>
      <div class="card" style="overflow-x:auto;margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="font-size:15px;margin:0;">Campaign Performance Breakdown</h3>
          <span style="font-size:12px;color:var(--muted);">Click any metric card above to drill into matching prospects</span>
        </div>
        <table class="camp-perf-table">
          <thead><tr>
            <th>Campaign</th>
            <th>Audited</th>
            <th>Qualified</th>
            <th title="Prospects Contacted">Contacted</th>
            <th title="Messages Sent">Sent</th>
            <th>Delivered</th>
            <th>Opened</th>
            <th>Clicked</th>
            <th title="Responded">Replied</th>
            <th>Bounced</th>
            <th title="Request No Contact">Opt-Out</th>
            <th>Won</th>
          </tr></thead>
          <tbody id="lead-summary-campaigns-body"></tbody>
        </table>
      </div>
      <div class="card" style="overflow-x:auto;">
        <h3 style="font-size:15px;margin:0 0 10px;">Recent Outreach, Responses, Bounces &amp; Opt-Outs</h3>
        <table>
          <thead><tr><th>Last Activity (Local)</th><th>Prospect</th><th>Recipient</th><th>Attempts</th><th>Outcome / Signal</th><th>Details / Reply / Reason</th><th>Action</th></tr></thead>
          <tbody id="lead-summary-recent-body"></tbody>
        </table>
      </div>
    </div>

    <div id="leads-campaigns-view" style="display:none;">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h3 style="font-size:15px;margin:0;color:var(--heading-accent)">All Outreach &amp; Monetization Campaigns</h3>
            <div style="font-size:12px;color:var(--muted)">Manage outbound SMB lead campaigns alongside BDG's Spam-to-Buyer Email Packs campaign.</div>
          </div>
          ${canViewFinance ? '<button type="button" class="btn btn-sm btn-green" onclick="openCampaignModal()">+ New Campaign</button>' : ''}
        </div>
        <div style="overflow-x:auto">
          <table>
            <thead><tr><th>Campaign</th><th>Type</th><th>Target / Offer</th><th>Total</th><th>Qualified</th><th>Contacted</th><th>Replied</th><th>Won</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody id="campaigns-list-body"><tr><td colspan="10" style="text-align:center;color:var(--muted);padding:18px">Loading campaigns...</td></tr></tbody>
          </table>
        </div>
      </div>
    </div>
  </section>

  <section id="tab-sites" class="tab">
    <header>
      <h1>Sites, Domains &amp; SSL Registry</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="sites-search" placeholder="Search domain, client, host..." oninput="renderSitesTable()" />
        <select id="sites-uptime-filter" onchange="renderSitesTable()">
          <option value="all">All Uptime</option>
          <option value="up">Online (Up)</option>
          <option value="down">Down</option>
          <option value="unknown">Unknown</option>
        </select>
        <select id="sites-cdn-filter" onchange="renderSitesTable()">
          <option value="all">All CDNs</option>
          <option value="cloudflare">Cloudflare</option>
          <option value="namecheap">Namecheap</option>
          <option value="none">None</option>
        </select>
        <select id="sites-client-filter" onchange="renderSitesTable()">
          <option value="all">All Clients</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" onclick="toggleAllSiteGroups(true)">Expand All</button>
        <button type="button" class="btn btn-sm btn-ghost" onclick="toggleAllSiteGroups(false)">Collapse All</button>
        ${canViewFinance ? '<button type="button" class="btn btn-sm btn-ghost" onclick="createSiteGroupPrompt()">+ New Group</button>' : ''}
        ${canViewFinance ? '<button class="btn" onclick="openSiteModal()">+ Add Site</button>' : ''}
        ${canViewVault ? '<button class="btn btn-ghost" onclick="navTo(\'vault\', null, null)">Open Secret Vault</button>' : ''}
      </div>
    </header>
    <div class="grid-4" id="sites-summary-cards"></div>
    <div id="sites-groups" style="display:flex;flex-direction:column;gap:12px"></div>
  </section>

  <section id="tab-vault" class="tab">
    <header>
      <div>
        <h1>Secret Vault &amp; 2FA <span class="badge b-up" id="vault-enc-badge" style="vertical-align:middle;margin-left:6px">AES-256-GCM</span></h1>
      </div>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="vault-search" placeholder="Search domain, client, login..." oninput="renderVaultGroups()" style="width:240px" />
        <select id="vault-group-by" onchange="renderVaultGroups()">
          <option value="client" selected>Group by Client / Project</option>
          <option value="domain">Group by Domain</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" onclick="toggleAllVaultGroups(true)">Expand All</button>
        <button type="button" class="btn btn-sm btn-ghost" onclick="toggleAllVaultGroups(false)">Collapse All</button>
        <button type="button" class="btn btn-sm btn-ghost" onclick="createVaultGroupPrompt()">+ New Group</button>
        <select id="vault-client-filter" onchange="loadVault()">
          <option value="all">All Clients</option>
        </select>
        <select id="vault-domain-filter" onchange="loadVault()">
          <option value="all">All Domains</option>
        </select>
        <select id="vault-cat-filter" onchange="loadVault()">
          <option value="all">All Types</option>
          <option value="cms">CMS / Admin</option>
          <option value="hosting">Hosting / cPanel</option>
          <option value="email">Email / Webmail</option>
          <option value="cdn">DNS / CDN</option>
          <option value="ftp">FTP / SFTP</option>
          ${isAdmin ? '<option value="registrar">Registrar</option>' : ''}
          <option value="plugin">Plugins / SaaS</option>
          <option value="other">Other</option>
        </select>
        ${
          canViewVault
            ? `<select id="vault-billing-filter" onchange="loadVault()">
          <option value="all">All Billing States</option>
          <option value="monitored">Monitored Billing Accounts</option>
          <option value="alerts">Payment Alerts (&le;2mo / No Card)</option>
        </select>
        <button class="btn" onclick="openVaultModal()">+ Add Secret</button>`
            : ''
        }
      </div>
    </header>
    <div class="grid-4" id="vault-kpi-cards"></div>
    <div id="vault-groups" style="display:flex;flex-direction:column;gap:14px"></div>
  </section>

  <section id="tab-settings" class="tab">
    <header>
      <div>
        <h1>Company &amp; Account Settings</h1>
      </div>
      <button class="btn" onclick="saveSettings()">Save Settings</button>
    </header>
    <div class="split" style="margin-bottom:16px">
      <div class="card">
        <h3 style="font-size:15px;margin-bottom:14px;color:var(--heading-accent)">Company Identity &amp; Branding</h3>
        <div class="form-group">
          <label>Company Name (shown in upper-left sidebar &amp; login)</label>
          <input id="set-company-name" placeholder="Bootstrap Digital Group" />
        </div>
        <div class="form-group">
          <label>Legal / DBA Entity Name</label>
          <input id="set-legal-name" placeholder="Bootstrap Digital Group (DBA)" />
        </div>
        <div class="form-group">
          <label>App Subtitle / Tagline</label>
          <input id="set-tagline" placeholder="Cakeboot v2.0 by BDG" />
        </div>
        <div class="split">
          <div class="form-group"><label>Website</label><input id="set-website" placeholder="https://bootstrapdigitalgroup.com" /></div>
          <div class="form-group"><label>Location</label><input id="set-location" placeholder="Santa Clara, CA" /></div>
        </div>
        <div class="split">
          <div class="form-group">
            <label>Timezone</label>
            <select id="set-timezone">
              <option value="America/Los_Angeles">Pacific (America/Los_Angeles)</option>
              <option value="America/Denver">Mountain (America/Denver)</option>
              <option value="America/Chicago">Central (America/Chicago)</option>
              <option value="America/New_York">Eastern (America/New_York)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
          <div class="form-group">
            <label>Currency</label>
            <select id="set-currency">
              <option value="USD">USD ($)</option>
              <option value="CAD">CAD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 style="font-size:15px;margin-bottom:14px;color:var(--heading-accent)">Billing, Invoicing &amp; Outreach Defaults</h3>
        <div class="split">
          <div class="form-group"><label>Billing / Support Email</label><input type="email" id="set-billing-email" placeholder="info@bootstrapdigitalgroup.com" /></div>
          <div class="form-group"><label>Sales / Outreach Email</label><input type="email" id="set-outreach-email" placeholder="sales@bootstrapdigitalgroup.com" /></div>
        </div>
        <div class="split">
          <div class="form-group"><label>Business Phone</label><input id="set-phone" placeholder="(408) 555-0100" /></div>
          <div class="form-group"><label>Invoice Prefix</label><input id="set-inv-prefix" placeholder="BDG-" /></div>
        </div>
        <div class="split">
          <div class="form-group">
            <label>Default Payment Terms</label>
            <select id="set-pay-terms">
              <option value="Net 30">Net 30</option>
              <option value="Net 15">Net 15</option>
              <option value="Due on Receipt">Due on Receipt</option>
              <option value="Net 45">Net 45</option>
            </select>
          </div>
          <div class="form-group"><label>Default Tax Rate (%)</label><input type="number" step="0.01" min="0" id="set-tax-rate" /></div>
        </div>
        <div class="split">
          <div class="form-group"><label>Accepted Payment Methods</label><input id="set-pay-methods" placeholder="ACH, Zelle, Check, Square" /></div>
          <div class="form-group"><label>Manual Outreach Cap / Day (0 = unlimited)</label><input type="number" min="0" max="500" id="set-outreach-cap" /></div>
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label>Default Invoice Note (shown on PDFs unless overridden at the invoice level)</label>
          <textarea id="set-inv-footer" rows="2"></textarea>
        </div>
      </div>
    </div>

    <div class="split">
      <div class="card">
        <h3 style="font-size:15px;margin-bottom:14px;color:var(--heading-accent)">Admin Account &amp; Profile</h3>
        <div class="split">
          <div class="form-group">
            <label>Display Name (sidebar profile)</label>
            <input id="set-admin-name" placeholder="admin" />
          </div>
          <div class="form-group">
            <label>Profile Photo URL (optional)</label>
            <input id="set-admin-avatar" placeholder="https://.../avatar.jpg" />
          </div>
        </div>
        <div class="form-group">
          <label>Session Lifetime (auto-expire signed-in cookies)</label>
          <select id="set-session-ttl">
            <option value="1">1 day (Strictest)</option>
            <option value="7">7 days (Recommended)</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        </div>
        <div style="font-size:12px;color:var(--muted);display:flex;justify-content:space-between;align-items:center;padding-top:6px;gap:10px;flex-wrap:wrap">
          <span>Account Level: <strong style="color:var(--amber)">${escHtml(rm.label)}</strong> · ${canViewFinance ? 'Finance &amp; Operations Access' : 'Operations Only (No Finance)'}</span>
          <div style="display:flex;gap:10px;align-items:center">
            <button type="button" class="btn btn-sm btn-ghost" onclick="openPasswordModal()">Change Password</button>
            <form method="POST" action="/logout" style="display:inline;margin:0">
              <button type="submit" class="btn btn-sm btn-ghost" style="color:var(--red)">Sign Out Session</button>
            </form>
          </div>
        </div>
        <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <div>
              <div style="font-size:12px;font-weight:600;color:var(--text)">Admin Login Two-Factor Authentication (TOTP)</div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px" id="totp-status-line">Checking 2FA status...</div>
            </div>
            <div id="totp-action-btns"></div>
          </div>
          <div id="totp-setup-box" style="display:none;margin-top:12px;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);font-size:12px">
            <div style="font-weight:600;color:var(--text);margin-bottom:6px">1. Add this key to your Authenticator App (Google Authenticator / Authy / 1Password)</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
              <code id="totp-setup-secret" style="font-size:13px;padding:4px 8px;background:var(--surface);border-radius:6px;letter-spacing:.08em"></code>
              <button type="button" class="btn btn-sm btn-ghost" onclick="copyText(document.getElementById('totp-setup-secret').textContent, '2FA Setup Key')">Copy Key</button>
              <button type="button" class="btn btn-sm btn-ghost" onclick="copyText(pendingTotpUri, 'otpauth URI')">Copy URI</button>
            </div>
            <div style="font-weight:600;color:var(--text);margin-bottom:6px">2. Enter the 6-digit code shown in your app to activate</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input id="totp-verify-code" inputmode="numeric" maxlength="6" placeholder="000000" style="width:130px;letter-spacing:.15em;text-align:center" />
              <button type="button" class="btn btn-sm btn-green" onclick="confirmEnableTotp()">Verify &amp; Enable 2FA</button>
              <button type="button" class="btn btn-sm btn-ghost" onclick="cancelTotpSetup()">Cancel</button>
            </div>
          </div>
          <div id="totp-disable-box" style="display:none;margin-top:12px;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);font-size:12px">
            <div style="font-weight:600;color:var(--text);margin-bottom:6px">Confirm your Admin password to disable 2FA</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input id="totp-disable-pw" type="password" placeholder="Admin password" style="width:210px" />
              <button type="button" class="btn btn-sm" style="background:var(--red)" onclick="confirmDisableTotp()">Disable 2FA</button>
              <button type="button" class="btn btn-sm btn-ghost" onclick="document.getElementById('totp-disable-box').style.display='none'">Cancel</button>
            </div>
          </div>
        </div>
        ${
          isRealAdmin
            ? `<div class="form-group" style="margin-top:12px;margin-bottom:0;padding-top:12px;border-top:1px solid var(--border)">
                <label>Test Role Permissions (Admin Preview)</label>
                <div style="display:flex;gap:8px;align-items:center">
                  <select id="preview-role-select" onchange="setPreviewRole(this.value)">
                    <option value=""${!opts.isPreview ? ' selected' : ''}>Admin — Full Access (Default)</option>
                    <option value="director"${opts.isPreview && opts.role === 'director' ? ' selected' : ''}>Director — Finance + Scoped Vault</option>
                    <option value="partner"${opts.isPreview && opts.role === 'partner' ? ' selected' : ''}>Partner — Scoped Vault, No Finance</option>
                    <option value="associate"${opts.isPreview && opts.role === 'associate' ? ' selected' : ''}>Associate — No Finance / No Vault</option>
                  </select>
                </div>
              </div>`
            : ''
        }
      </div>

      <div class="card">
        <h3 style="font-size:15px;margin-bottom:14px;color:var(--heading-accent)">Edge Security &amp; Runtime Status</h3>
        <div id="set-runtime-status" style="font-size:13px;line-height:1.9;color:var(--text-soft)">Loading runtime diagnostics...</div>
      </div>
    </div>

    <div class="split" style="margin-top:16px">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
          <h3 style="font-size:15px;color:var(--heading-accent)">Brave Search Integration (Lead Discovery)</h3>
          <span id="set-brave-badge" class="badge b-archived">Checking...</span>
        </div>
        <div class="form-group">
          <label for="set-brave-enabled">Status</label>
          <select id="set-brave-enabled">
            <option value="1">Enabled</option>
            <option value="0">Disabled</option>
          </select>
        </div>
        <div class="form-group">
          <label for="set-brave-key">Brave Search API Key (leave blank to keep existing)</label>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="set-brave-key" type="password" autocomplete="new-password" placeholder="BSA..." />
            <button type="button" class="btn btn-sm btn-ghost" onclick="clearIntegrationKey('brave')">Clear</button>
          </div>
          <div id="set-brave-hint" style="font-size:11.5px;color:var(--muted);margin-top:4px"></div>
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label for="set-brave-quota">Monthly Search Quota Cap</label>
          <input id="set-brave-quota" type="number" min="0" max="1000000" placeholder="995" />
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
          <h3 style="font-size:15px;color:var(--heading-accent)">Brevo Integration (Transactional Email &amp; Events)</h3>
          <span id="set-brevo-badge" class="badge b-archived">Checking...</span>
        </div>
        <div class="form-group">
          <label for="set-brevo-enabled">Status</label>
          <select id="set-brevo-enabled">
            <option value="1">Enabled</option>
            <option value="0">Disabled</option>
          </select>
        </div>
        <div class="split">
          <div class="form-group">
            <label for="set-brevo-sender-name">Sender Display Name</label>
            <input id="set-brevo-sender-name" placeholder="Bootstrap Digital Group" />
          </div>
          <div class="form-group">
            <label for="set-brevo-sender-email">Sender Email Address</label>
            <input id="set-brevo-sender-email" type="email" placeholder="info@bootstrapdigitalgroup.com" />
          </div>
        </div>
        <div class="form-group">
          <label for="set-brevo-key">Brevo API Key (leave blank to keep existing)</label>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="set-brevo-key" type="password" autocomplete="new-password" placeholder="xkeysib-..." />
            <button type="button" class="btn btn-sm btn-ghost" onclick="clearIntegrationKey('brevo')">Clear</button>
          </div>
          <div id="set-brevo-hint" style="font-size:11.5px;color:var(--muted);margin-top:4px"></div>
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label for="set-brevo-webhook-secret">Brevo Webhook Secret (optional, leave blank to keep existing)</label>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="set-brevo-webhook-secret" type="password" autocomplete="new-password" placeholder="Webhook bearer/secret" />
            <button type="button" class="btn btn-sm btn-ghost" onclick="clearIntegrationKey('brevo_webhook')">Clear</button>
          </div>
          <div id="set-brevo-webhook-hint" style="font-size:11.5px;color:var(--muted);margin-top:4px"></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <h3 style="font-size:15px;color:var(--heading-accent)">Security Audit Log</h3>
          <div style="font-size:12px;color:var(--muted)">Recent sign-ins, Vault password/2FA reveals, role updates, and settings changes.</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <select id="audit-action-filter" onchange="loadAuditLogs()">
            <option value="">All Security Events</option>
            <option value="auth.">Auth &amp; Sign-Ins</option>
            <option value="vault.">Vault Access</option>
            <option value="team.">Team &amp; Roles</option>
            <option value="settings.">Settings Changes</option>
          </select>
          <button type="button" class="btn btn-sm btn-ghost" onclick="loadAuditLogs()">Refresh</button>
        </div>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead><tr><th>Timestamp (UTC)</th><th>Actor</th><th>Event</th><th>Target</th><th>Details</th><th>IP Hash</th></tr></thead>
          <tbody id="audit-logs-body"><tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px">Loading audit log...</td></tr></tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- TAB: LEAD MONETIZATION & SPAM-TO-BUYER EXCHANGE -->
  <section id="tab-monetize" class="tab">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:16px">
      <div>
        <h2 style="font-size:20px;margin-bottom:4px">Lead Monetization &amp; Spam-to-Buyer Exchange</h2>
        <div style="font-size:12.5px;color:var(--muted)">BDG keeps exclusive 21-day First-Look on web/SSL/speed bug leads; non-competing clean SMBs &amp; matured overflow package into CCPA-safe packs sold back to inbound SEO/marketing spammers.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button type="button" class="btn btn-sm btn-ghost" onclick="importInquirySpamBuyers()">Import Inquiries &rarr; Buyers</button>
        <button type="button" class="btn btn-sm btn-ghost" onclick="releaseMaturedFirstLook()">Release Matured (21d+) Leads</button>
        <button type="button" class="btn btn-sm" onclick="loadMonetize()">Refresh Exchange</button>
      </div>
    </div>

    <div class="card" id="spam-auto-send-bar" style="margin-bottom:12px;padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <strong style="font-size:13px;">BDG Spam-Agency Auto-Send</strong>
        <span class="badge b-closed" id="spam-auto-send-badge">Loading...</span>
        <span style="font-size:12px;color:var(--text-soft);" id="spam-auto-send-meta"></span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <label style="font-size:12px;color:var(--text-soft);display:inline-flex;align-items:center;gap:6px;margin:0;">
          Max / day
          <input type="number" min="1" max="200" id="spam-auto-send-daily-cap" value="3" style="width:72px;padding:5px 8px;" />
        </label>
        <button type="button" class="btn btn-sm btn-ghost" onclick="saveSpamAutoSendConfig()">Save Cap</button>
        <button type="button" class="btn btn-sm" id="btn-spam-auto-send-toggle" onclick="toggleSpamAutoSend()">Pause</button>
        <button type="button" class="btn btn-sm btn-ghost" id="btn-spam-auto-send-run" onclick="runSpamAutoSendNow()">Send 1 Now</button>
      </div>
    </div>

    <div class="grid-4" id="monetize-kpi-cards" style="margin-bottom:16px"></div>

    <div class="split" style="margin-bottom:16px">
      <div class="card">
        <h3 style="font-size:15px;margin-bottom:6px;color:var(--heading-accent)">1-Click Partner Pack &amp; Watermarked Sample Exporter</h3>
        <div style="font-size:12px;color:var(--muted);margin-bottom:12px;line-height:1.5">
          Automatically excludes <strong>BDG First-Look</strong>, <strong>BDG Protected</strong> (active/sent/won), and all <strong>Do-Not-Contact</strong> emails &amp; domains.
        </div>
        <div class="split">
          <div class="form-group">
            <label>Partner Pool Segment</label>
            <select id="mon-pool">
              <option value="all_partner">All Partner-Ready SMBs (Clean + Released Overflow)</option>
              <option value="clean">Clean-Site SMBs Only (Ideal for SEO / Ads / Lead-Gen Buyers)</option>
              <option value="bugs">Released Web-Bug Overflow Only (SSL / Speed / Mobile Issues)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Industry Vertical</label>
            <select id="mon-vertical">
              <option value="all">All SMB Verticals</option>
              <option value="home_services">Home Services &amp; Contractors (HVAC / Plumbing / Roofing)</option>
              <option value="medical_dental">Dental, Medical &amp; Wellness Clinics</option>
              <option value="pro_services">Legal, CPA &amp; Professional Services</option>
              <option value="auto_mfg">Auto, Manufacturing &amp; Local SMB</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Privacy &amp; Compliance Filter</label>
          <select id="mon-compliance">
            <option value="role_desk_only">Role-Desk Corporate Emails Only — info@, office@, contact@ (Recommended · CCPA/CPRA Safe)</option>
            <option value="corp_only">All Corporate Domain Emails (Role-Desk + Named Business Domain, Excludes Gmail/Yahoo)</option>
            <option value="all_mx">All MX-Verified Business Contacts</option>
          </select>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn btn-sm btn-ghost" onclick="previewSamplePack(true)">Preview &amp; Copy 5-Lead Watermarked Sample</button>
          <button type="button" class="btn btn-sm btn-green" onclick="exportPartnerPackCsv()">Download Full Pack CSV</button>
        </div>
        <div id="mon-sample-preview" style="display:none;margin-top:12px;padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);font-size:11.5px;overflow-x:auto"></div>
      </div>

      <div class="card">
        <h3 style="font-size:15px;margin-bottom:6px;color:var(--heading-accent)">Audited Inventory by Vertical</h3>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Live Cloudflare D1 inventory from 2x/day <code>bootpie</code> discovery runs (<code>$0/mo</code> marginal cost).</div>
        <div style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th>Vertical</th>
                <th>Audited</th>
                <th>MX Emails</th>
                <th>BDG 1st-Look</th>
                <th>Partner Ready</th>
                <th>Role-Desk</th>
              </tr>
            </thead>
            <tbody id="mon-vertical-body"><tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px">Loading inventory...</td></tr></tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div>
          <h3 style="font-size:15px;color:var(--heading-accent)">BDG First-Look Exclusive Queue (Protected Web Opportunities)</h3>
          <div style="font-size:12px;color:var(--muted)">BDG gets exclusive first crack at every discovered site with SSL, speed, mobile, or broken-link bugs for 21 days. Release early only if BDG skips a lead.</div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" onclick="showTab('leads', null, true)">Open Full Leads Queue &rarr;</button>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Company / Domain</th>
              <th>Location &amp; Niche</th>
              <th>MX Contact</th>
              <th>Bugs</th>
              <th>Score</th>
              <th>Exclusive Until</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="mon-firstlook-body"><tr><td colspan="7" style="text-align:center;color:var(--muted);padding:16px">Loading BDG First-Look queue...</td></tr></tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <h3 style="font-size:15px;color:var(--heading-accent)">Captured Spam-Agency Buyers (Inbound SEO, Web-Bug &amp; Lead-Gen Spammers)</h3>
          <div style="font-size:12px;color:var(--muted)">Auto-harvested every 15m from <code>info@.Junk</code>, <code>info@.spam</code>, <code>sales@</code>, and WP spam inquiries — pre-scored with tailored counter-offers.</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <input id="mon-buyers-search" class="search-box" placeholder="Search buyers, domains, tags..." oninput="filterTable('mon-buyers-body', 'mon-buyers-search')" style="width:210px" />
          <select id="mon-buyer-cat" onchange="loadSpamBuyers()">
            <option value="all">All Pitch Categories</option>
            <option value="seo_backlinks">SEO / Backlinks / Guest Posts</option>
            <option value="web_bugs_redesign">Website Bugs / Redesign Pitches</option>
            <option value="white_label_dev">White-Label Dev / Offshore</option>
            <option value="social_ppc_ads">Paid Ads / Social / Video</option>
            <option value="lead_gen_lists">B2B Lists / Lead-Gen Vendors</option>
            <option value="ai_saas_tools">AI / Automation / SaaS</option>
            <option value="other_b2b">Other B2B Pitches</option>
            <option value="scam_phishing">Filtered Scams / Phishing</option>
          </select>
          <select id="mon-buyer-status" onchange="loadSpamBuyers()">
            <option value="actionable">Actionable Buyers</option>
            <option value="qualified_buyer">Qualified Buyers (Score 65+)</option>
            <option value="captured">Captured (Lower Fit)</option>
            <option value="counter_offered">Counter-Offered</option>
            <option value="replied">Replied</option>
            <option value="customer">Paying Customers</option>
            <option value="ignored_scam">Ignored Scams</option>
            <option value="do_not_contact">Opted Out / Do Not Contact</option>
            <option value="all">All Records</option>
          </select>
        </div>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Agency / Spammer</th>
              <th>Category &amp; Tags</th>
              <th>Pitches</th>
              <th>What They Pitched BDG</th>
              <th>Recommended Offer</th>
              <th>Fit</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="mon-buyers-body"><tr><td colspan="8" style="text-align:center;color:var(--muted);padding:18px">Loading captured spam buyers...</td></tr></tbody>
        </table>
      </div>
    </div>
  </section>
</main>

<!-- Send Invoice via Brevo Modal -->
<div class="modal-bg" id="send-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:12px;" id="send-modal-title">Send Invoice PDF via Brevo</h2>
    ${
      opts.stagingMode
        ? `<div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:not-allowed;">
        <input type="checkbox" id="send-test-mode" checked disabled />
        <span><strong>Staging Mode (Locked):</strong> Override recipients and send ONLY to <code>${escHtml(opts.stagingTestEmail)}</code> (cannot be disabled on staging)</span>
      </label>
    </div>`
        : `<input type="checkbox" id="send-test-mode" style="display:none" />`
    }
    <input type="hidden" id="send-inv-id" />
    <div class="form-group"><label>To (comma-separated)</label><input id="send-to" /></div>
    <div class="form-group"><label>CC</label><input id="send-cc" /></div>
    <div class="form-group"><label>Subject</label><input id="send-subject" /></div>
    <div class="form-group"><label>Message</label><textarea id="send-body" rows="6"></textarea></div>
    <div style="font-size:12px;color:var(--muted);margin:-4px 0 12px;line-height:1.45;">
      Saves the PDF in Cloudflare, attaches it to this email, and includes a secure online View &amp; Download share link (copyable from Invoices afterward).
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('send-modal')">Cancel</button>
      <button class="btn btn-green" onclick="submitSendInvoice()">Send PDF via Brevo</button>
    </div>
  </div>
</div>

<!-- Review & Send Lead Outreach Modal -->
<div class="modal-bg" id="lead-modal">
  <div class="modal" style="max-width:780px">
    <h2 style="font-size:18px;margin-bottom:8px;" id="lead-modal-title">Review &amp; Send Outreach</h2>
    <div id="lead-modal-bugs" style="margin-bottom:10px;font-size:12px;color:var(--muted);"></div>
    <div id="lead-dnc-guardrail" style="display:none;margin-bottom:12px;padding:11px 14px;border-radius:10px;background:rgba(239,68,68,.15);border:1px solid rgba(239,68,68,.55);color:#fca5a5;font-size:12.5px;line-height:1.5;"></div>
    ${
      opts.stagingMode
        ? `<div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:not-allowed;">
        <input type="checkbox" id="lead-test-mode" checked disabled onchange="refreshLeadSendGuardrailState()" />
        <span><strong>Staging Mode (Locked):</strong> Send ONLY to <code>${escHtml(opts.stagingTestEmail)}</code> (cannot be disabled on staging).</span>
      </label>
    </div>`
        : `<input type="checkbox" id="lead-test-mode" style="display:none" />`
    }
    <input type="hidden" id="lead-id" />
    <div class="split">
      <div class="form-group"><label>Recipient Email</label><input id="lead-to" placeholder="owner@business.com (or use Contact Form button below)" oninput="scheduleLeadHistoryRefresh()" /></div>
      <div class="form-group"><label>Lead Workflow Status</label>
        <select id="lead-status-input">
          <option value="new">New</option>
          <option value="qualified">Qualified</option>
          <option value="approved">Approved</option>
          <option value="sent">Sent</option>
          <option value="replied">Replied</option>
          <option value="won">Won</option>
          <option value="dismissed">Dismissed</option>
          <option value="do_not_contact">Opted Out / Do Not Contact</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label>Monetization Pool Access (BDG First-Look Guarantee)</label>
      <select id="lead-pool-input">
        <option value="bdg_first_look">BDG First-Look (Reserved 21 Days Exclusively for BDG Web/SSL Pitch)</option>
        <option value="partner_pool">Partner Pool (Eligible for Non-Competing Agency Lead Packs)</option>
        <option value="bdg_protected">BDG Protected (Active Deal / Client / DNC — Never Exported)</option>
      </select>
    </div>

    <div class="form-group"><label>Subject</label><input id="lead-subject" /></div>
    <div class="form-group" style="margin-bottom:8px;"><label>Email Draft (Review Full Message &amp; Pricing Before Sending)</label><textarea id="lead-body" rows="14" style="min-height:260px;line-height:1.45;"></textarea></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <div style="font-size:11.5px;color:var(--muted);line-height:1.45;">
        Auto-appends 1-click unsubscribe link &amp; reply opt-out footer (<em>&ldquo;If you don&rsquo;t want to hear from us again on this, click here to unsubscribe or reply and just let us know.&rdquo;</em>).
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <a id="lead-form-link" class="btn btn-sm btn-ghost" href="#" target="_blank" rel="noopener noreferrer" style="display:none">Open Contact Form</a>
        <button type="button" class="btn btn-sm btn-ghost" onclick="copyLeadPitch()">Copy Pitch</button>
        <button type="button" id="lead-mark-sent-btn" class="btn btn-sm btn-ghost" onclick="markLeadSentManual()" title="Mark as Sent after submitting contact form">Mark Sent (Form)</button>
      </div>
    </div>

    <details id="lead-brevo-panel" style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 14px;margin-bottom:12px;">
      <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;list-style:none;">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--heading-accent);">Brevo Signals &amp; Diagnostics (Click to expand)</div>
        <div id="lead-brevo-badge-wrap" style="font-size:12px;"></div>
      </summary>
      <div id="lead-brevo-meta" style="font-size:11.5px;color:var(--muted);margin:8px 0 10px;"></div>
      <div class="split">
        <div class="form-group"><label>Brevo Delivery Signal</label>
          <select id="lead-brevo-status">
            <option value="">None / Not Sent</option>
            <option value="sent">Sent (Pending Delivery)</option>
            <option value="delivered">Delivered</option>
            <option value="proxy_opened">Opened (Mail Proxy)</option>
            <option value="opened">Opened</option>
            <option value="clicked">Clicked</option>
            <option value="hard_bounce">Hard Bounce</option>
            <option value="soft_bounce">Soft Bounce</option>
            <option value="invalid">Invalid Email</option>
            <option value="blocked">Blocked</option>
            <option value="deferred">Deferred</option>
            <option value="unsubscribed">Unsubscribed</option>
            <option value="spam">Spam Complaint</option>
            <option value="error">Send Error</option>
          </select>
        </div>
        <div class="form-group"><label>Opened Date (UTC) <span id="lead-open-stats-hint" style="font-weight:400;color:var(--muted);"></span></label><input id="lead-opened-at" placeholder="YYYY-MM-DD HH:MM:SS" /></div>
      </div>
      <div class="split">
        <div class="form-group"><label>Delivered Date (UTC)</label><input id="lead-delivered-at" placeholder="YYYY-MM-DD HH:MM:SS" /></div>
        <div class="form-group"><label>Clicked Date (UTC)</label><input id="lead-clicked-at" placeholder="YYYY-MM-DD HH:MM:SS" /></div>
      </div>
      <div class="split">
        <div class="form-group"><label>Bounce / Failure Type</label>
          <select id="lead-bounce-type">
            <option value="">None</option>
            <option value="hard">Hard Bounce</option>
            <option value="soft">Soft Bounce</option>
            <option value="invalid">Invalid Email</option>
            <option value="blocked">Blocked</option>
            <option value="deferred">Deferred</option>
            <option value="error">Error</option>
          </select>
        </div>
        <div class="form-group"><label>Bounced / Unsub Date (UTC)</label><input id="lead-bounced-at" placeholder="YYYY-MM-DD HH:MM:SS" /></div>
      </div>
      <div class="form-group" style="margin-bottom:6px;"><label>Bounce / Error Reason</label><input id="lead-bounce-reason" placeholder="SMTP diagnostic or bounce reason (auto-captured from Brevo)" /></div>
      <div id="lead-brevo-events-list" style="font-size:11.5px;color:var(--muted);margin-top:6px;"></div>
    </details>
    <div style="display:flex;gap:14px;justify-content:space-between;flex-wrap:wrap;align-items:flex-end;padding-top:12px;border-top:1px solid var(--border);">
      <div id="lead-attempts-box" style="flex:1 1 320px;min-width:260px;font-size:12px;line-height:1.45;background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:9px 12px;">
        <span style="color:var(--muted);">Checking previous outreach history...</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:flex-end;">
        <button type="button" class="btn btn-ghost" onclick="closeModal('lead-modal')">Cancel</button>
        <button type="button" class="btn btn-ghost" onclick="saveLeadDetails()">Save Details</button>
        <button type="button" class="btn btn-green" id="lead-send-btn" onclick="submitSendLead()">Approve &amp; Send via Brevo</button>
      </div>
    </div>
  </div>
</div>

<!-- Review & Send Spam-Buyer Counter-Offer Modal -->
<div class="modal-bg" id="spam-buyer-modal">
  <div class="modal" style="max-width:760px">
    <h2 style="font-size:18px;margin-bottom:6px;" id="sb-modal-title">Review Spam-Buyer Counter-Offer</h2>
    <div id="sb-modal-meta" style="font-size:12px;color:var(--muted);margin-bottom:10px;line-height:1.5"></div>
    <div id="sb-pitch-box" style="background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:10px 12px;font-size:12px;color:var(--text-soft);margin-bottom:12px;max-height:110px;overflow-y:auto;line-height:1.45"></div>
    ${
      opts.stagingMode
        ? `<div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:not-allowed;">
        <input type="checkbox" id="sb-test-mode" checked disabled />
        <span><strong>Staging Mode (Locked):</strong> Send ONLY to <code>${escHtml(opts.stagingTestEmail)}</code> (cannot be disabled on staging).</span>
      </label>
    </div>`
        : `<input type="checkbox" id="sb-test-mode" style="display:none" />`
    }
    <input type="hidden" id="sb-id" />
    <div class="split">
      <div class="form-group"><label>Recipient Email</label><input id="sb-to" /></div>
      <div class="form-group"><label>Buyer Pipeline Status</label>
        <select id="sb-status">
          <option value="qualified_buyer">Qualified Buyer</option>
          <option value="captured">Captured</option>
          <option value="counter_offered">Counter-Offered</option>
          <option value="replied">Replied</option>
          <option value="customer">Paying Customer</option>
          <option value="ignored_scam">Ignored Scam</option>
          <option value="do_not_contact">Opted Out / Do Not Contact</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Pitch Category</label>
        <select id="sb-category">
          <option value="seo_backlinks">SEO / Backlinks / Guest Posts</option>
          <option value="web_bugs_redesign">Website Bugs / Redesign</option>
          <option value="white_label_dev">White-Label Dev / Offshore</option>
          <option value="social_ppc_ads">Paid Ads / Social / Video</option>
          <option value="lead_gen_lists">B2B Lists / Lead-Gen Vendor</option>
          <option value="ai_saas_tools">AI / Automation / SaaS</option>
          <option value="other_b2b">Other B2B Pitch</option>
          <option value="scam_phishing">Scam / Phishing</option>
        </select>
      </div>
      <div class="form-group"><label>Revenue Earned ($ USD)</label><input type="number" step="0.01" min="0" id="sb-revenue" placeholder="0.00" /></div>
    </div>
    <div class="form-group"><label>Counter-Offer Subject</label><input id="sb-subject" /></div>
    <div class="form-group" style="margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
        <label style="margin:0">Counter-Offer Body</label>
        <button type="button" class="btn btn-sm btn-ghost" onclick="insertTeaserIntoBuyerOffer()">+ Insert 5-Lead Watermarked Teaser</button>
      </div>
      <textarea id="sb-body" rows="8"></textarea>
    </div>
    <div class="form-group"><label>Internal Notes</label><input id="sb-notes" placeholder="Optional deal / pack notes..." /></div>
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:12px;">
      Includes 1-click <code>/unsubscribe-buyer/&lt;token&gt;</code> link &amp; Do-Not-Contact guardrail protection.
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
      <button type="button" class="btn btn-ghost" onclick="closeModal('spam-buyer-modal')">Cancel</button>
      <button type="button" class="btn btn-ghost" onclick="saveSpamBuyerDetails()">Save Details</button>
      <button type="button" class="btn btn-green" id="sb-send-btn" onclick="submitSendSpamBuyerOffer()">Approve &amp; Send Counter-Offer via Brevo</button>
    </div>
  </div>
</div>

<!-- Add/Edit Client Payment Card Modal -->
<div class="modal-bg" id="client-card-modal">
  <div class="modal" style="max-width:540px">
    <h2 style="font-size:18px;margin-bottom:8px" id="cc-modal-title">Add Client Credit Card</h2>
    <div style="font-size:11.5px;color:var(--muted);margin-bottom:12px;padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--border)">
      <strong>Security Note:</strong> Recommended to store brand, last 4 digits, expiration &amp; cardholder name only. Full card number and CVV are optional, stored encrypted with <strong>AES-256-GCM</strong>, and audit-logged on every reveal.
    </div>
    <input type="hidden" id="cc-id" />
    <div class="split">
      <div class="form-group"><label>Card Label</label><input id="cc-label" placeholder="e.g. AutoPay Hosting MC" /></div>
      <div class="form-group"><label>Brand</label>
        <select id="cc-brand">
          <option value="Visa">Visa</option>
          <option value="Mastercard">Mastercard</option>
          <option value="Amex">Amex</option>
          <option value="Discover">Discover</option>
          <option value="Other">Other</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Cardholder Name</label><input id="cc-holder" placeholder="Name on card" /></div>
      <div class="form-group"><label>Last 4 Digits</label><input id="cc-last4" maxlength="4" inputmode="numeric" placeholder="5893" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Exp Month (1–12)</label><input id="cc-exp-m" type="number" min="1" max="12" placeholder="4" /></div>
      <div class="form-group"><label>Exp Year (YYYY)</label><input id="cc-exp-y" type="number" min="2000" max="2099" placeholder="2030" /></div>
      <div class="form-group"><label>Billing ZIP</label><input id="cc-zip" placeholder="95050" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Full Card # (Optional, encrypted)</label><input id="cc-pan" type="password" autocomplete="off" placeholder="Leave blank to store last 4 only" /></div>
      <div class="form-group"><label>CVV (Optional, encrypted)</label><input id="cc-cvv" type="password" maxlength="4" autocomplete="off" placeholder="Leave blank if not needed" /></div>
    </div>
    <div class="form-group"><label>Notes</label><input id="cc-notes" placeholder="e.g. Used for DreamHost / GoDaddy renewals" /></div>
    <div class="form-group">
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
        <input type="checkbox" id="cc-default" style="width:auto" />
        <span>Set as default payment card for this client</span>
      </label>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn btn-ghost" onclick="closeModal('client-card-modal')">Cancel</button>
      <button type="button" class="btn btn-green" onclick="saveClientCard()">Save Card</button>
    </div>
  </div>
</div>

<!-- Add/Edit Campaign Modal -->
<div class="modal-bg" id="campaign-modal">
  <div class="modal" style="max-width:560px">
    <h2 style="font-size:18px;margin-bottom:12px" id="camp-modal-title">New Campaign</h2>
    <input type="hidden" id="camp-id" />
    <div class="split">
      <div class="form-group"><label>Campaign Name</label><input id="camp-name" placeholder="e.g. Q1 Bay Area Dentists" /></div>
      <div class="form-group"><label>Slug (ID)</label><input id="camp-slug" placeholder="e.g. q1-bay-dentists" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Campaign Type</label>
        <select id="camp-type">
          <option value="outbound_leads">Outbound SMB Leads</option>
          <option value="spam_to_buyer">Spam-to-Buyer Email Packs</option>
        </select>
      </div>
      <div class="form-group"><label>Status</label>
        <select id="camp-status">
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      <div class="form-group"><label>Daily Cap</label><input id="camp-cap" type="number" min="1" max="200" value="25" /></div>
    </div>
    <div class="form-group"><label>Target Audience</label><input id="camp-target" placeholder="Who this campaign targets..." /></div>
    <div class="form-group"><label>Offer / Value Proposition</label><input id="camp-offer" placeholder="e.g. $50 intro / $125 std 50-SMB pack or $149/mo feed" /></div>
    <div class="form-group"><label>Notes</label><textarea id="camp-notes" rows="2" placeholder="Automation details or launch notes..."></textarea></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn btn-ghost" onclick="closeModal('campaign-modal')">Cancel</button>
      <button type="button" class="btn btn-green" onclick="saveCampaign()">Save Campaign</button>
    </div>
  </div>
</div>

<!-- Add/Edit Service Modal -->
<div class="modal-bg" id="svc-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:14px;" id="svc-modal-title">Add Service</h2>
    <input type="hidden" id="svc-id" />
    <div class="form-group"><label>Category</label>
      <input id="svc-cat" list="svc-cats" placeholder="e.g. Websites, Hosting, Software, Security" />
      <datalist id="svc-cats"><option value="Websites"><option value="Hosting"><option value="Software"><option value="Digital Marketing & Design"><option value="Security"></datalist>
    </div>
    <div class="form-group"><label>Service Name</label><input id="svc-name" placeholder="e.g. Managed Cloudflare CDN + SSL Care Plan" /></div>
    <div class="form-group"><label>Status</label><select id="svc-status"><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('svc-modal')">Cancel</button>
      <button class="btn" onclick="submitService()">Save Service</button>
    </div>
  </div>
</div>

<!-- Add/Edit Team Member Modal -->
<div class="modal-bg" id="team-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:14px;" id="team-modal-title">Add Team Member</h2>
    <div id="tm-err" class="alert alert-warn" style="display:none"></div>
    <input type="hidden" id="tm-id" />
    <div class="split">
      <div class="form-group"><label>Full Name</label><input id="tm-name" /></div>
      <div class="form-group"><label>Role</label><select id="tm-role"><option value="partner">Partner</option><option value="associate">Associate</option><option value="director">Director</option><option value="admin">Admin</option></select></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Email (must be unique)</label><input type="email" id="tm-email" /></div>
      <div class="form-group"><label>Phone</label><input id="tm-mobile" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>City</label><input id="tm-city" /></div>
      <div class="form-group"><label>State</label><input id="tm-state" /></div>
    </div>
    <div class="form-group"><label>Status</label><select id="tm-status"><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    <div class="form-group">
      <label>Clients Managed <span style="color:var(--red)">*</span></label>
      <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px;cursor:pointer;font-weight:600">
        <input type="checkbox" id="tm-clients-all" style="width:auto" onchange="toggleTmClientsAll(this.checked)" />
        <span>All Clients</span>
      </label>
      <div id="tm-clients-list" style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;max-height:150px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--bg);font-size:12px"></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('team-modal')">Cancel</button>
      <button class="btn" onclick="submitTeam()">Save Member</button>
    </div>
  </div>
</div>

<!-- Create / Edit Invoice Modal -->
<div class="modal-bg" id="new-invoice-modal">
  <div class="modal" style="max-width:700px">
    <h2 id="ni-modal-title" style="font-size:18px;margin-bottom:14px;">Create Invoice</h2>
    <input type="hidden" id="ni-edit-id" />
    <div class="split">
      <div class="form-group">
        <label>Client / Project</label>
        <select id="ni-client"></select>
      </div>
      <div class="form-group">
        <label>Status</label>
        <select id="ni-status">
          <option value="unpaid">Unpaid (Draft / Open)</option>
          <option value="closed">Closed (Ready to Send PDF)</option>
          <option value="invoiced">Invoiced</option>
          <option value="paid">Paid</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Invoice Date</label><input type="date" id="ni-date" /></div>
      <div class="form-group"><label>Due Date (optional)</label><input type="date" id="ni-due" /></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin:10px 0 8px;flex-wrap:wrap;gap:8px">
      <strong style="font-size:13px;">Line Items</strong>
      <div style="display:flex;gap:6px">
        <button type="button" class="btn btn-sm btn-ghost" onclick="importBillableToInvoice()">+ Pull Unbilled Pass-Throughs</button>
        <button type="button" class="btn btn-sm btn-ghost" onclick="addInvoiceLineRow()">+ Add Line Item</button>
      </div>
    </div>
    <div id="ni-lines" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px"></div>
    <div class="split" style="align-items:end">
      <div class="form-group" style="margin-bottom:0">
        <label>Tax Rate (%)</label>
        <input type="number" step="0.01" min="0" id="ni-tax" value="0" oninput="recalcNewInvoice()" />
      </div>
      <div style="text-align:right;font-size:13px;line-height:1.6">
        <div style="color:var(--muted)">Subtotal: <span id="ni-sub">$0.00</span> · Tax: <span id="ni-tax-amt">$0.00</span></div>
        <div style="font-size:17px;font-weight:700">Total: <span id="ni-total" class="green">$0.00</span></div>
      </div>
    </div>
    <div class="form-group" style="margin-top:12px">
      <label>Billing Address (optional, shown on PDF)</label>
      <textarea id="ni-billing-addr" rows="2" placeholder="Client name, street address, city/state/zip"></textarea>
    </div>
    <div class="form-group">
      <label>Notes / Remark (shown on invoice — leave blank to use Company Settings default)</label>
      <textarea id="ni-remark" rows="2" placeholder="Leave blank to use Company Settings default note..."></textarea>
      <div id="ni-remark-hint" style="font-size:11px;color:var(--muted);margin-top:4px;"></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;">
      <button class="btn btn-ghost" onclick="closeModal('new-invoice-modal')">Cancel</button>
      <button class="btn" id="ni-submit-btn" onclick="submitNewInvoice()">Create Invoice</button>
    </div>
  </div>
</div>

<!-- View Invoice Detail Modal -->
<div class="modal-bg" id="view-invoice-modal">
  <div class="modal" style="max-width:720px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <h2 id="vi-title" style="font-size:19px;margin-bottom:4px;">Invoice</h2>
        <div id="vi-meta" style="font-size:12px;color:var(--muted);"></div>
      </div>
      <div id="vi-status-badge"></div>
    </div>
    <div id="vi-billing" style="font-size:12.5px;color:var(--text-soft);padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);margin-bottom:14px"></div>
    <div style="overflow-x:auto;margin-bottom:14px">
      <table>
        <thead><tr><th>Date</th><th>Description</th><th>Qty</th><th>Unit Cost</th><th>Total</th></tr></thead>
        <tbody id="vi-items-body"></tbody>
      </table>
    </div>
    <div class="split" style="align-items:start;margin-bottom:14px">
      <div id="vi-remark" style="font-size:12.5px;color:var(--muted);line-height:1.5"></div>
      <div id="vi-totals" style="text-align:right;font-size:13px;line-height:1.8"></div>
    </div>
    <div id="vi-share-bar" style="display:none;margin-bottom:14px;padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);font-size:12px;"></div>
    <div id="vi-email-logs" style="display:none;margin-bottom:14px;font-size:12px;color:var(--muted);"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border)">
      <div style="display:flex;gap:8px;flex-wrap:wrap" id="vi-actions"></div>
      <button class="btn btn-ghost" onclick="closeModal('view-invoice-modal')">Close</button>
    </div>
  </div>
</div>

<!-- Project / Client Conversation & Notes Modal -->
<div class="modal-bg" id="client-notes-modal">
  <div class="modal" style="max-width:620px">
    <h2 id="cn-modal-title" style="font-size:18px;margin-bottom:4px;">Project Conversations &amp; Notes</h2>
    <p style="font-size:12px;color:var(--muted);margin-bottom:14px;">Shared team activity thread for this project/client.</p>
    <input type="hidden" id="cn-client-id" />
    <div class="form-group">
      <textarea id="cn-input" rows="3" placeholder="Post a project update, decision, or note for the team..."></textarea>
    </div>
    <div style="display:flex;justify-content:flex-end;margin-bottom:14px">
      <button type="button" class="btn btn-sm" onclick="submitClientNote()">Post Note</button>
    </div>
    <div id="cn-list" style="display:flex;flex-direction:column;gap:8px;max-height:340px;overflow-y:auto"></div>
    <div style="display:flex;justify-content:flex-end;margin-top:14px">
      <button class="btn btn-ghost" onclick="closeModal('client-notes-modal')">Close</button>
    </div>
  </div>
</div>

<!-- Add / Edit Site Modal -->
<div class="modal-bg" id="site-modal">
  <div class="modal">
    <h2 id="site-modal-title" style="font-size:18px;margin-bottom:14px;">Add Site / Domain</h2>
    <input type="hidden" id="st-id" />
    <div class="split">
      <div class="form-group"><label>Domain</label><input id="st-domain" placeholder="example.com" /></div>
      <div class="form-group"><label>Client / Project</label><select id="st-client"><option value="">BDG / Misc</option></select></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Host Provider</label><input id="st-host" placeholder="namecheap_cpanel, dreamhost, cloudflare" /></div>
      <div class="form-group"><label>Registrar</label><input id="st-reg" placeholder="namecheap, godaddy, cloudflare" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>CDN</label>
        <select id="st-cdn">
          <option value="cloudflare">Cloudflare</option>
          <option value="namecheap">Namecheap</option>
          <option value="none">None</option>
        </select>
      </div>
      <div class="form-group"><label>SSL Provider</label><input id="st-ssl" placeholder="cloudflare, letsencrypt, namecheap" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Uptime Status</label>
        <select id="st-uptime">
          <option value="up">Up</option>
          <option value="down">Down</option>
          <option value="unknown">Unknown</option>
        </select>
      </div>
      <div class="form-group"><label>Notes</label><input id="st-notes" placeholder="Optional stack/hosting notes" /></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('site-modal')">Cancel</button>
      <button class="btn" onclick="submitSite()">Save Site</button>
    </div>
  </div>
</div>

<!-- Full Message / Detail Viewer Modal (Inquiries & Applicants) -->
<div class="modal-bg" id="detail-modal">
  <div class="modal" style="max-width:740px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:6px">
      <h2 id="det-title" style="font-size:18px;margin:0;">Details</h2>
      <div id="det-actions" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    </div>
    <div id="det-meta" style="font-size:12px;color:var(--muted);margin-bottom:10px;"></div>
    <div id="det-lead-bar" style="display:none;margin-bottom:10px;padding:8px 10px;border-radius:8px;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.25);font-size:12px;"></div>
    <div id="det-body" style="white-space:pre-wrap;font-size:13px;line-height:1.55;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);max-height:180px;overflow-y:auto;"></div>
    <div id="det-thread-wrap" style="display:none;margin-top:12px;">
      <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-bottom:6px;">Correspondence History</div>
      <div id="det-thread-list" style="display:flex;flex-direction:column;gap:8px;max-height:260px;overflow-y:auto;padding-right:2px;"></div>
    </div>
    <div id="det-reply-wrap" style="display:none;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);">
      <input type="hidden" id="det-reply-inq-id" />
      <div class="form-group" style="margin-bottom:10px;">
        <label style="font-size:12px;">Reply Subject (via Brevo)</label>
        <input id="det-reply-subject" placeholder="Re: Your inquiry with Bootstrap Digital Group" />
      </div>
      <div class="form-group" style="margin-bottom:10px;">
        <label style="font-size:12px;">Message</label>
        <textarea id="det-reply-body" rows="4" placeholder="Write your reply..."></textarea>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;">
      <button class="btn btn-ghost" onclick="closeModal('detail-modal')">Close</button>
      <button class="btn" id="det-reply-btn" style="display:none;" onclick="sendInquiryReply()">Send Reply via Brevo</button>
    </div>
  </div>
</div>

<!-- Add / Edit Project & Client Modal -->
<div class="modal-bg" id="client-modal">
  <div class="modal">
    <h2 id="client-modal-title" style="font-size:18px;margin-bottom:14px;">Add Project / Client</h2>
    <input type="hidden" id="cl-id" />
    <div class="split">
      <div class="form-group"><label>Project / Client Name</label><input id="cl-name" placeholder="e.g. Acme Dental" /></div>
      <div class="form-group"><label>Status</label>
        <select id="cl-status">
          <option value="active">Active</option>
          <option value="retiring">Retiring</option>
          <option value="archived">Archived</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Billing Email</label><input type="email" id="cl-email" placeholder="billing@client.com" /></div>
      <div class="form-group"><label>Billing CC (optional)</label><input id="cl-cc" placeholder="owner@client.com" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Payment Method</label>
        <select id="cl-pay">
          <option value="ach">ACH / Direct Deposit</option>
          <option value="zelle">Zelle</option>
          <option value="check">Check</option>
          <option value="square">Square</option>
          <option value="direct">Direct</option>
        </select>
      </div>
      <div class="form-group"><label>Billing Cadence</label>
        <select id="cl-cadence">
          <option value="ad_hoc">Ad-Hoc / Project</option>
          <option value="monthly">Monthly</option>
          <option value="every_4_months">Every 4 Months</option>
          <option value="annual">Annual</option>
          <option value="annual_dec">Annual (Dec)</option>
          <option value="none">None</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Recurring Amount ($)</label><input type="number" step="0.01" id="cl-amt" placeholder="0.00" /></div>
      <div class="form-group"><label>Next Billing Date</label><input type="date" id="cl-next" /></div>
    </div>
    <div class="form-group"><label>Platform / Tech Stack</label><input id="cl-platform" placeholder="e.g. WordPress + Cloudflare, CakePHP, Custom" /></div>
    <div class="form-group"><label>Notes</label><textarea id="cl-notes" rows="2" placeholder="Scope, retainer details, or handoff notes..."></textarea></div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('client-modal')">Cancel</button>
      <button class="btn" onclick="submitClient()">Save Project / Client</button>
    </div>
  </div>
</div>

<!-- Add / Edit Domain Secret Modal -->
<div class="modal-bg" id="vault-modal">
  <div class="modal" style="max-width:640px">
    <h2 id="vault-modal-title" style="font-size:18px;margin-bottom:14px;">Add Secret / Account</h2>
    <input type="hidden" id="vl-id" />
    <div class="split">
      <div class="form-group">
        <label>Linked Client / Project (for managed &amp; unmanaged portals)</label>
        <select id="vl-client">
          <option value="">BDG / Internal / Unlinked</option>
        </select>
      </div>
      <div class="form-group">
        <label>Domain (or leave blank for client-wide)</label>
        <input id="vl-domain" list="vault-domain-list" placeholder="e.g. bootstrapdigitalgroup.com or client-wide" />
        <datalist id="vault-domain-list"></datalist>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Account / Service Label</label><input id="vl-label" placeholder="e.g. DreamHost Panel, WordPress Admin, GoDaddy" /></div>
      <div class="form-group">
        <label>Category</label>
        <select id="vl-cat">
          <option value="cms">CMS / Admin</option>
          <option value="hosting">Hosting / cPanel</option>
          <option value="email">Email / Webmail</option>
          <option value="cdn">DNS / CDN</option>
          <option value="ftp">FTP / SFTP</option>
          <option value="registrar">Registrar</option>
          <option value="plugin">Plugins / SaaS</option>
          <option value="other">Other</option>
        </select>
      </div>
    </div>
    <div class="split">
      <div class="form-group"><label>Login URL</label><input id="vl-url" placeholder="https://panel.dreamhost.com/" /></div>
      <div class="form-group"><label>Owner / Sub-Group Label (optional)</label><input id="vl-customer" placeholder="e.g. The Core Companies" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Username / Email</label><input id="vl-user" autocomplete="off" /></div>
      <div class="form-group">
        <label style="display:flex;justify-content:space-between;align-items:center">
          <span>Password (AES-256 encrypted)</span>
          <a href="#" onclick="genStrongPassword();return false" style="color:var(--accent);font-size:11px;text-decoration:none">Generate Strong</a>
        </label>
        <input id="vl-pass" type="text" autocomplete="off" placeholder="Enter password" />
      </div>
    </div>
    <div class="split">
      <div class="form-group">
        <label>2FA Authenticator Seed (Base32 or otpauth:// URI)</label>
        <input id="vl-totp" type="text" autocomplete="off" placeholder="Optional — enables live 6-digit 2FA codes" />
      </div>
      <div class="form-group"><label>2FA / Billing Badge (non-sensitive)</label><input id="vl-2fa" placeholder="e.g. 2FA Enabled, CC on file, Manual renewal" /></div>
    </div>
    <div class="form-group"><label>Encrypted 2FA Backup / Recovery Codes</label><textarea id="vl-backup" rows="2" placeholder="One-time recovery codes (AES-256 encrypted)..."></textarea></div>
    <div class="form-group"><label>Encrypted Private Notes</label><textarea id="vl-notes" rows="2" placeholder="Port numbers, DNS notes, recovery hints (AES-256 encrypted)..."></textarea></div>
    <div style="border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:14px;background:var(--bg)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;font-weight:600;color:var(--text)">
          <input type="checkbox" id="vl-billing-monitored" style="width:auto" />
          <span>Monitor Payment Availability (weekly n8n &le;2-month expiry check)</span>
        </label>
        <button type="button" class="btn btn-sm btn-ghost" onclick="addVaultCardRow()">+ Add Card / PayPal</button>
      </div>
      <div style="font-size:11px;color:var(--muted);margin-bottom:8px">Store non-sensitive metadata only (card brand, last 4 digits, expiration MM/YYYY) — never enter full card numbers or CVVs.</div>
      <div id="vl-cards-list" style="display:flex;flex-direction:column;gap:6px"></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('vault-modal')">Cancel</button>
      <button class="btn" onclick="submitVaultSecret()">Save Secret</button>
    </div>
  </div>
</div>

<!-- Change / Reset Password Modal -->
<div class="modal-bg" id="password-modal">
  <div class="modal" style="max-width:440px">
    <h2 style="font-size:18px;margin-bottom:6px;" id="pw-modal-title">Change Password</h2>
    <p style="font-size:12px;color:var(--muted);margin-bottom:14px;" id="pw-modal-sub">Stored securely with PBKDF2-SHA256 (100k rounds) for your account (${user}).</p>
    <div id="pw-magic-note" class="alert alert-ok" style="display:none;font-size:12px;margin-bottom:14px">Signed in via verified email link — set a new password below without needing your old password.</div>
    <div id="pw-err" class="alert alert-warn" style="display:none;font-size:12px;margin-bottom:12px"></div>
    <div class="form-group" id="pw-current-group">
      <label>Current Password</label>
      <input id="pw-current" type="password" autocomplete="current-password" placeholder="Enter current password" />
    </div>
    <div class="form-group">
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span>New Password (min 10 chars)</span>
        <span style="display:flex;gap:10px">
          <a href="#" onclick="togglePwVisibility();return false" id="pw-vis-link" style="color:var(--muted);font-size:11px;text-decoration:none">Show</a>
          <a href="#" onclick="genAdminPassword();return false" style="color:var(--accent);font-size:11px;text-decoration:none">Generate Strong</a>
        </span>
      </label>
      <input id="pw-new" type="password" autocomplete="new-password" placeholder="Enter new strong password" />
    </div>
    <div class="form-group">
      <label>Confirm New Password</label>
      <input id="pw-confirm" type="password" autocomplete="new-password" placeholder="Re-enter new password" />
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:14px;">
      <button class="btn btn-ghost" onclick="closeModal('password-modal')">Cancel</button>
      <button class="btn" onclick="submitPasswordChange()">Update Password</button>
    </div>
  </div>
</div>

<!-- Add / Edit Transaction Modal -->
<div class="modal-bg" id="tx-modal">
  <div class="modal">
    <h2 id="tx-modal-title" style="font-size:18px;margin-bottom:14px;">Log Ledger Transaction</h2>
    <input type="hidden" id="tx-id" />
    <div class="split">
      <div class="form-group"><label>Date</label><input type="date" id="tx-date" /></div>
      <div class="form-group"><label>Type</label><select id="tx-type"><option value="expense">Expense</option><option value="revenue">Revenue</option></select></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Category</label>
        <select id="tx-cat">
          <option value="domain">Domain</option><option value="ssl">SSL</option><option value="hosting">Hosting</option>
          <option value="contractor">Contractor</option><option value="ai_software">AI / Software</option>
          <option value="client_payment">Client Payment</option><option value="home_office">Home Office</option><option value="other">Other</option>
        </select>
      </div>
      <div class="form-group"><label>Amount ($)</label><input type="number" step="0.01" id="tx-amt" placeholder="18.68" /></div>
    </div>
    <div class="split">
      <div class="form-group"><label>Description</label><input id="tx-desc" placeholder="e.g. Namecheap domain renewal..." /></div>
      <div class="form-group"><label>Payment Source</label><input id="tx-source" placeholder="chase_visa, citibank, starone, zelle" /></div>
    </div>
    <div class="form-group">
      <label>Assigned To (Customer / BDG)</label>
      <select id="tx-client" onchange="onTxClientChange()">
        <option value="">BDG (Internal Expense — no customer)</option>
      </select>
    </div>
    <div class="form-group">
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer;">
        <input type="checkbox" id="tx-billable" style="width:auto" /> Billable pass-through (queue for next client invoice)
      </label>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-ghost" onclick="closeModal('tx-modal')">Cancel</button>
      <button class="btn" onclick="submitTx()">Save Transaction</button>
    </div>
  </div>
</div>

<div id="app-tooltip" role="tooltip"></div>
<script${nonceAttr}>
const fmt = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtVis = (n) => isDashHidden() ? '••••••' : fmt(n);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fmtLocalTs = (ts) => {
  if (!ts) return '—';
  const raw = String(ts).trim();
  const iso = /^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}/.test(raw) ? raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z') : raw;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
};
const LABEL_MAP = {
  ach: 'ACH', ssl: 'SSL', ai_software: 'AI / Software', client_payment: 'Client Payment',
  home_office: 'Home Office', ad_hoc: 'Ad-Hoc', every_4_months: 'Every 4 Months',
  annual_dec: 'Annual (Dec)', do_not_contact: 'Do Not Contact',
  letsencrypt: "Let's Encrypt", positivessl: 'PositiveSSL', cloudflare: 'Cloudflare',
  namecheap: 'Namecheap', starone: 'Star One', chase_visa: 'Chase Visa', citibank: 'Citibank',
  cpanel: 'cPanel', wp: 'WordPress', bdg: 'BDG', scr: 'SCR',
};
const fmtLabel = (v) => {
  const raw = String(v ?? '').trim();
  if (!raw) return '—';
  const key = raw.toLowerCase();
  if (LABEL_MAP[key]) return LABEL_MAP[key];
  return raw.replace(/[_-]+/g, ' ').replace(/\\b\\w/g, ch => ch.toUpperCase());
};
const safeUrl = (u) => {
  const s = String(u ?? '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {}
  return '';
};

(function initGlobalTooltips() {
  const tipEl = document.getElementById('app-tooltip');
  if (!tipEl) return;
  let activeEl = null;
  function positionTip(el) {
    const text = el.getAttribute('data-tip');
    if (!text) { hideTip(); return; }
    tipEl.textContent = text;
    tipEl.style.left = '-9999px';
    tipEl.style.top = '-9999px';
    tipEl.classList.add('show');
    const r = el.getBoundingClientRect();
    const tw = tipEl.offsetWidth;
    const th = tipEl.offsetHeight;
    let top = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;
    if (top + th > window.innerHeight - 8) top = Math.max(8, window.innerHeight - th - 8);
    let left = r.left + (r.width - tw) / 2;
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
    tipEl.style.top = Math.round(top) + 'px';
    tipEl.style.left = Math.round(left) + 'px';
  }
  function hideTip() {
    activeEl = null;
    tipEl.classList.remove('show');
  }
  document.addEventListener('mouseover', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!el) return;
    activeEl = el;
    positionTip(el);
  });
  document.addEventListener('mouseout', (e) => {
    if (!activeEl) return;
    const rel = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-tip]') : null;
    if (rel !== activeEl) hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!el) return;
    activeEl = el;
    positionTip(el);
  });
  document.addEventListener('focusout', () => hideTip());
  document.addEventListener('scroll', () => { if (activeEl) hideTip(); }, true);
  window.addEventListener('resize', () => { if (activeEl) hideTip(); });
  window._refreshActiveTip = () => { if (activeEl && document.contains(activeEl)) positionTip(activeEl); };
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
  }
});
document.addEventListener('click', (e) => {
  if (e.target && e.target.classList && e.target.classList.contains('modal-bg') && e.target.classList.contains('open')) {
    e.target.classList.remove('open');
  }
});

function toggleMobileNav() {
  const aside = document.querySelector('aside');
  const btn = document.getElementById('mob-nav-btn');
  if (!aside) return;
  const open = aside.classList.toggle('mob-open');
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

let _toastTimer = null;
let _toastUndoFn = null;
function triggerToastUndo() {
  const fn = _toastUndoFn;
  _toastUndoFn = null;
  if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
  const el = document.getElementById('toast');
  if (el) el.innerHTML = '';
  if (typeof fn === 'function') fn();
}
function toast(msg, ok = true, opts = null) {
  const el = document.getElementById('toast');
  if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
  const hasUndo = Boolean(opts && typeof opts.onUndo === 'function');
  _toastUndoFn = hasUndo ? opts.onUndo : null;
  const duration = Number((opts && opts.duration) || (hasUndo ? 8000 : 5000));
  if (hasUndo) {
    el.innerHTML =
      '<div class="alert ' + (ok ? 'alert-ok' : 'alert-warn') + '" style="display:flex;align-items:center;justify-content:space-between;gap:14px;">' +
        '<span>' + esc(msg) + '</span>' +
        '<button type="button" class="btn btn-sm btn-ghost" style="margin-left:auto;padding:2px 10px;border:1px solid currentColor;font-weight:700;cursor:pointer;" onclick="triggerToastUndo()">Undo</button>' +
      '</div>';
  } else {
    el.innerHTML = '<div class="alert ' + (ok ? 'alert-ok' : 'alert-warn') + '">' + esc(msg) + '</div>';
  }
  _toastTimer = setTimeout(() => { _toastUndoFn = null; el.innerHTML = ''; _toastTimer = null; }, duration);
}

const NON_SORTABLE_HEADERS = new Set(['actions', 'password', '2fa & notes']);

function markSortableHeaders(root) {
  (root || document).querySelectorAll('table thead th').forEach(th => {
    const label = (th.textContent || '').trim().toLowerCase();
    if (!NON_SORTABLE_HEADERS.has(label)) th.classList.add('sortable');
  });
}

function getCellSortValue(tr, idx) {
  const td = tr.children[idx];
  if (!td) return { type: 'str', v: '' };
  const sel = td.querySelector('select');
  const raw = (sel ? sel.value : (td.textContent || '')).trim();
  if (!raw || raw === '—') return { type: 'str', v: '' };
  if (/^\\d{4}-\\d{2}-\\d{2}/.test(raw)) return { type: 'str', v: raw.slice(0, 10) };
  const money = raw.replace(/[$,\\s]/g, '');
  if (/^-?\\d+(\\.\\d+)?$/.test(money)) return { type: 'num', v: Number(money) };
  const leadNum = raw.match(/^(\\d+)\\s+account/i);
  if (leadNum) return { type: 'num', v: Number(leadNum[1]) };
  if (/^\\+\\s*add$/i.test(raw)) return { type: 'num', v: 0 };
  return { type: 'str', v: raw.toLowerCase() };
}

document.addEventListener('click', (e) => {
  const th = e.target?.closest ? e.target.closest('table thead th.sortable') : null;
  if (!th) return;
  const table = th.closest('table');
  const tbody = table?.querySelector('tbody');
  if (!tbody) return;
  const ths = [...th.parentElement.children];
  const colIdx = ths.indexOf(th);
  if (colIdx < 0) return;

  const nextDir = th.classList.contains('sort-asc') ? 'desc' : 'asc';
  ths.forEach(h => h.classList.remove('sort-asc', 'sort-desc'));
  th.classList.add(nextDir === 'asc' ? 'sort-asc' : 'sort-desc');

  const allRows = [...tbody.querySelectorAll('tr')];
  const emptyRows = allRows.filter(r => r.classList.contains('search-empty-row') || r.children.length === 1);
  const dataRows = allRows.filter(r => !emptyRows.includes(r));
  const mult = nextDir === 'asc' ? 1 : -1;

  dataRows.sort((a, b) => {
    const va = getCellSortValue(a, colIdx);
    const vb = getCellSortValue(b, colIdx);
    if (va.type === 'num' && vb.type === 'num') return (va.v - vb.v) * mult;
    return String(va.v).localeCompare(String(vb.v), undefined, { numeric: true, sensitivity: 'base' }) * mult;
  });

  for (const r of dataRows) tbody.appendChild(r);
  for (const r of emptyRows) tbody.appendChild(r);
});

markSortableHeaders(document);
const _vg = document.getElementById('vault-groups');
if (_vg) new MutationObserver(() => markSortableHeaders(_vg)).observe(_vg, { childList: true });

function filterTable(tbodyId, inputId) {
  const tbody = document.getElementById(tbodyId);
  const inp = document.getElementById(inputId);
  if (!tbody || !inp) return;
  const terms = inp.value.trim().toLowerCase().split(/\\s+/).filter(Boolean);
  const prevEmpty = tbody.querySelector('tr.search-empty-row');
  if (prevEmpty) prevEmpty.remove();
  const rows = [...tbody.querySelectorAll('tr')];
  let shown = 0;
  for (const tr of rows) {
    if (!terms.length) { tr.style.display = ''; shown++; continue; }
    const hay = (tr.textContent || '').toLowerCase();
    const ok = terms.every(t => hay.includes(t));
    tr.style.display = ok ? '' : 'none';
    if (ok) shown++;
  }
  if (terms.length && rows.length > 0 && shown === 0) {
    const cols = tbody.closest('table')?.querySelectorAll('thead th').length || 6;
    const empty = document.createElement('tr');
    empty.className = 'search-empty-row';
    empty.innerHTML = '<td colspan="' + cols + '" style="text-align:center;color:var(--muted);padding:18px">No rows match "' + esc(inp.value.trim()) + '".</td>';
    tbody.appendChild(empty);
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const activeSearch = document.querySelector('.tab.active .search-box');
    if (activeSearch) { e.preventDefault(); activeSearch.focus(); activeSearch.select(); }
  }
});

const _origFetch = window.fetch.bind(window);
window.fetch = async function(...args) {
  const res = await _origFetch(...args);
  const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
  if (res.status === 401 && url.startsWith('/api/')) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.href = '/login?next=' + next;
  }
  return res;
};

function csvCell(val) {
  let s = String(val ?? '').replace(/\\r?\\n/g, ' ').trim();
  if (/^[=+\\-@\\t\\r]/.test(s)) s = "'" + s;
  if (/[",]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function downloadCsv(filename, headers, rows) {
  const lines = [headers.map(csvCell).join(','), ...rows.map(r => r.map(csvCell).join(','))];
  const blob = new Blob([lines.join('\\r\\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Exported ' + rows.length + ' row(s) to ' + filename);
}

function exportTableCsv(tbodyId, filename) {
  const tb = document.getElementById(tbodyId);
  const table = tb && tb.closest('table');
  if (!tb || !table) return;
  const ths = [...table.querySelectorAll('thead th')];
  const keepIdx = ths.map((th, i) => ({ i, label: (th.textContent || '').replace(/[⇅▲▼]/g, '').trim() }))
    .filter(x => x.label.toLowerCase() !== 'actions');
  const headers = keepIdx.map(x => x.label);
  const rows = [...tb.querySelectorAll('tr')]
    .filter(tr => tr.style.display !== 'none' && !tr.classList.contains('search-empty-row') && tr.children.length > 1)
    .map(tr => keepIdx.map(x => {
      const td = tr.children[x.i];
      if (!td) return '';
      const sel = td.querySelector('select');
      return sel ? sel.value : (td.textContent || '').replace(/\\s+/g, ' ').trim();
    }));
  if (!rows.length) { toast('No rows to export', false); return; }
  downloadCsv(filename, headers, rows);
}

function renderPager(elId, total, page, perPage, onPageFn, onSizeFn) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (total === 0) { el.innerHTML = ''; return; }
  const effPer = perPage === 'all' ? total : Number(perPage || 50);
  const totalPages = Math.max(1, Math.ceil(total / effPer));
  const cur = Math.min(Math.max(1, page), totalPages);
  const start = (cur - 1) * effPer + 1;
  const end = Math.min(total, cur * effPer);
  el.innerHTML =
    '<div>Showing <strong>' + start + '–' + end + '</strong> of <strong>' + total + '</strong></div>' +
    '<div class="pager-ctrl">' +
      '<label style="margin:0;font-size:12px">Rows:</label>' +
      '<select onchange="' + onSizeFn + '(this.value)">' +
        '<option value="50"' + (String(perPage) === '50' ? ' selected' : '') + '>50</option>' +
        '<option value="100"' + (String(perPage) === '100' ? ' selected' : '') + '>100</option>' +
        '<option value="all"' + (String(perPage) === 'all' ? ' selected' : '') + '>All</option>' +
      '</select>' +
      '<button type="button" class="btn btn-sm btn-ghost" ' + (cur <= 1 ? 'disabled' : 'onclick="' + onPageFn + '(' + (cur - 1) + ')"') + '>&larr; Prev</button>' +
      '<span style="font-size:12px">Page ' + cur + ' / ' + totalPages + '</span>' +
      '<button type="button" class="btn btn-sm btn-ghost" ' + (cur >= totalPages ? 'disabled' : 'onclick="' + onPageFn + '(' + (cur + 1) + ')"') + '>Next &rarr;</button>' +
    '</div>';
}

[
  ['invoices-body', 'invoices-search'],
  ['clients-body', 'clients-search'],
  ['sites-body', 'sites-search'],
  ['services-body', 'services-search'],
  ['team-body', 'team-search'],
  ['emp-roster-body', 'emp-search'],
  ['inquiries-body', 'inquiries-search'],
  ['applicants-body', 'applicants-search'],
  ['mon-buyers-body', 'mon-buyers-search'],
].forEach(([tbId, inpId]) => {
  const tb = document.getElementById(tbId);
  if (!tb) return;
  const obs = new MutationObserver((records) => {
    const onlyEmptyRow = records.every(r =>
      [...r.addedNodes, ...r.removedNodes].every(n => n.nodeType === 1 && n.classList && n.classList.contains('search-empty-row'))
    );
    if (onlyEmptyRow) return;
    const inp = document.getElementById(inpId);
    if (inp && inp.value.trim()) {
      obs.disconnect();
      try { filterTable(tbId, inpId); } finally { obs.observe(tb, { childList: true }); }
    }
  });
  obs.observe(tb, { childList: true });
});

let APP_BIZ_NAME = ${JSON.stringify(opts.businessName || 'Bootstrap Digital Group')};
const CAN_VIEW_FINANCE = ${canViewFinance ? 'true' : 'false'};
const CAN_VIEW_VAULT = ${canViewVault ? 'true' : 'false'};
let DEFAULT_INVOICE_NOTE = ${JSON.stringify(opts.defaultInvoiceNote || '').replace(/</g, '\\u003c')};
const IS_ADMIN = ${isAdmin ? 'true' : 'false'};
const VALID_TABS = {
  overview: 'Overview',
  ...(CAN_VIEW_FINANCE ? { ecosystem: 'Ecosystem Map', automations: 'Automation Health', capacities: 'Capacities & Quotas', monetize: 'Lead Monetization', invoices: 'Invoices', ledger: 'Financial Ledger' } : {}),
  leads: 'Leads & Outreach',
  clients: 'Projects & Clients',
  inquiries: 'Inquiries',
  applicants: 'Applicants',
  employees: 'Employee Dashboard',
  team: 'Company Team',
  services: 'Company Services',
  sites: 'Sites & SSL Registry',
  ...(CAN_VIEW_VAULT ? { vault: 'Secret Vault' } : {}),
  ...(IS_ADMIN ? { settings: 'Company Settings' } : {}),
};

async function setPreviewRole(role) {
  const res = await fetch('/api/auth/preview-role', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  if (res.ok) window.location.reload();
  else toast('Failed to switch role preview', false);
}

let CAN_RESET_PW_DIRECT = ${opts.canResetPasswordDirect ? 'true' : 'false'};

function openPasswordModal() {
  document.getElementById('pw-current').value = '';
  document.getElementById('pw-new').value = '';
  document.getElementById('pw-confirm').value = '';
  ['pw-new', 'pw-confirm'].forEach(id => { document.getElementById(id).type = 'password'; });
  const link = document.getElementById('pw-vis-link');
  if (link) link.textContent = 'Show';
  const errEl = document.getElementById('pw-err');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  const curGrp = document.getElementById('pw-current-group');
  const magicNote = document.getElementById('pw-magic-note');
  const titleEl = document.getElementById('pw-modal-title');
  if (CAN_RESET_PW_DIRECT) {
    if (curGrp) curGrp.style.display = 'none';
    if (magicNote) magicNote.style.display = 'block';
    if (titleEl) titleEl.textContent = 'Set / Reset Password';
  } else {
    if (curGrp) curGrp.style.display = 'block';
    if (magicNote) magicNote.style.display = 'none';
    if (titleEl) titleEl.textContent = 'Change Password';
  }
  document.getElementById('password-modal').classList.add('open');
  setTimeout(() => document.getElementById(CAN_RESET_PW_DIRECT ? 'pw-new' : 'pw-current').focus(), 40);
}

function togglePwVisibility() {
  const el = document.getElementById('pw-new');
  const next = el.type === 'password' ? 'text' : 'password';
  document.getElementById('pw-new').type = next;
  document.getElementById('pw-confirm').type = next;
  document.getElementById('pw-vis-link').textContent = next === 'text' ? 'Hide' : 'Show';
}

function genAdminPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const arr = new Uint8Array(20);
  crypto.getRandomValues(arr);
  const pw = [...arr].map(b => chars[b % chars.length]).join('');
  document.getElementById('pw-new').value = pw;
  document.getElementById('pw-confirm').value = pw;
  document.getElementById('pw-new').type = 'text';
  document.getElementById('pw-confirm').type = 'text';
  document.getElementById('pw-vis-link').textContent = 'Hide';
}

async function submitPasswordChange() {
  const errEl = document.getElementById('pw-err');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  const showPwErr = (m) => {
    if (errEl) { errEl.textContent = m; errEl.style.display = 'block'; }
    toast(m, false);
  };
  const current_password = document.getElementById('pw-current').value;
  const new_password = document.getElementById('pw-new').value;
  const confirm_password = document.getElementById('pw-confirm').value;
  if (!CAN_RESET_PW_DIRECT && !current_password) { showPwErr('Please enter your current password.'); return; }
  if (!new_password || new_password.length < 10) { showPwErr('New password must be at least 10 characters.'); return; }
  if (new_password !== confirm_password) { showPwErr('New passwords do not match.'); return; }
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password, new_password, confirm_password }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    CAN_RESET_PW_DIRECT = false;
    closeModal('password-modal');
    toast(d.rotatedAllSessions ? 'Password updated! All other sessions have been signed out.' : 'Password saved! You can now sign in with your email & password.');
  } else {
    showPwErr(d.error || 'Failed to update password');
  }
}

function isStandaloneOrigin() {
  const p = window.location.pathname;
  return p === '/' || Boolean(VALID_TABS[p.replace(/^\\/+|\\/+$/g, '')]);
}

function getTabFromUrl() {
  const seg = window.location.pathname.replace(/^\\/+|\\/+$/g, '');
  if (VALID_TABS[seg]) return seg;
  const qp = new URLSearchParams(window.location.search).get('tab');
  if (qp && VALID_TABS[qp]) return qp;
  return 'overview';
}

function navTo(name, el, ev) {
  if (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button === 1)) return true;
  if (ev) ev.preventDefault();
  showTab(name, el, true);
  return false;
}

function showTab(name, btn, pushUrl = false) {
  if (!CAN_VIEW_VAULT && name === 'vault') {
    toast('Access restricted: Secret Vault requires Partner, Director, or Admin role.', false);
    name = 'overview';
  }
  if (!IS_ADMIN && name === 'settings') {
    toast('Access restricted: Company Settings require Admin role.', false);
    name = 'overview';
  }
  if (!CAN_VIEW_FINANCE && (name === 'ecosystem' || name === 'automations' || name === 'capacities' || name === 'monetize' || name === 'invoices' || name === 'ledger')) {
    toast('Access restricted: Ecosystem Map, Automation Health, Lead Monetization, Invoices & Financial Ledger require Director or Admin role.', false);
    name = 'overview';
  }
  if (!VALID_TABS[name]) name = 'overview';
  const asideEl = document.querySelector('aside');
  if (asideEl && asideEl.classList.contains('mob-open')) {
    asideEl.classList.remove('mob-open');
    const mb = document.getElementById('mob-nav-btn');
    if (mb) mb.setAttribute('aria-expanded', 'false');
  }
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  const activeBtn = btn || document.querySelector('.nav-btn[data-tab="' + name + '"]');
  if (activeBtn) {
    activeBtn.classList.add('active');
    const activeSec = activeBtn.closest('.nav-section');
    if (activeSec && activeSec.classList.contains('collapsed')) setNavSectionCollapsed(activeSec, false);
  }
  document.title = VALID_TABS[name] + ' — ' + APP_BIZ_NAME;
  if (pushUrl) {
    if (isStandaloneOrigin()) {
      const target = '/' + name;
      if (window.location.pathname !== target) history.pushState({ tab: name }, '', target);
    } else {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', name);
      history.pushState({ tab: name }, '', u.toString());
    }
  }
  if (name === 'overview') loadDashboard();
  if (name === 'ecosystem') loadEcosystem();
  if (name === 'capacities') loadCapacities();
  if (name === 'automations') loadAutomations();
  if (name === 'invoices') loadInvoices();
  if (name === 'ledger') loadTransactions();
  if (name === 'clients') loadClients();
  if (name === 'inquiries') loadInquiries();
  if (name === 'applicants') loadApplicants();
  if (name === 'employees') loadEmployees();
  if (name === 'team') loadTeam();
  if (name === 'services') loadServices();
  if (name === 'leads') loadLeads();
  if (name === 'monetize') loadMonetize();
  if (name === 'sites') loadSites();
  if (name === 'vault') loadVault();
  if (name === 'settings') loadSettings();
}

window.addEventListener('popstate', () => {
  showTab(getTabFromUrl(), null, false);
});

function closeModal(id) { document.getElementById(id).classList.remove('open'); }
async function ensureTxClientsLoaded() {
  if (Array.isArray(clientsList) && clientsList.length) return clientsList;
  try {
    const d = await fetch('/api/clients').then(r => r.json());
    if (Array.isArray(d.clients)) clientsList = d.clients;
  } catch {}
  return clientsList || [];
}
function populateTxClientSelect(selectedId) {
  const sel = document.getElementById('tx-client');
  if (!sel) return;
  const rows = [...(clientsList || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  sel.innerHTML = '<option value="">BDG (Internal Expense — no customer)</option>' +
    rows.map(c => '<option value="' + c.id + '"' + (String(selectedId || '') === String(c.id) ? ' selected' : '') + '>' + esc(c.name) + (c.status && c.status !== 'active' ? ' (' + esc(fmtLabel(c.status)) + ')' : '') + '</option>').join('');
}
function onTxClientChange() {
  const cid = document.getElementById('tx-client')?.value || '';
  const type = document.getElementById('tx-type')?.value || 'expense';
  const billEl = document.getElementById('tx-billable');
  if (!billEl || type !== 'expense') return;
  billEl.checked = Boolean(cid);
}
async function openTxModal(txId) {
  const t = txId ? txRowsCache.find(x => x.id === txId) : null;
  document.getElementById('tx-modal-title').textContent = t ? 'Edit Ledger Transaction' : 'Log Ledger Transaction';
  document.getElementById('tx-id').value = t ? t.id : '';
  document.getElementById('tx-date').value = t ? (t.tx_date || '').slice(0, 10) : new Date().toISOString().slice(0, 10);
  document.getElementById('tx-type').value = t ? (t.type || 'expense') : 'expense';
  document.getElementById('tx-cat').value = t ? (t.category || 'other') : 'domain';
  document.getElementById('tx-amt').value = t ? t.amount : '';
  document.getElementById('tx-desc').value = t ? (t.description || '') : '';
  document.getElementById('tx-source').value = t ? (t.payment_source || '') : '';
  await ensureTxClientsLoaded();
  populateTxClientSelect(t && t.client_id ? t.client_id : '');
  document.getElementById('tx-billable').checked = Boolean(t && t.is_billable);
  document.getElementById('tx-modal').classList.add('open');
}

const CURRENT_YEAR = String(new Date().getFullYear());

function populateYearSelect(selId, years, current) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const merged = [...new Set([CURRENT_YEAR, ...(years || []).map(String)])].sort((a, b) => b.localeCompare(a));
  const opts = merged.map(y => '<option value="' + esc(y) + '"' + (current === y ? ' selected' : '') + '>' + esc(y) + '</option>').join('');
  const range = merged.length > 1 ? ' (' + esc(merged[merged.length - 1]) + '–' + esc(merged[0]) + ')' : '';
  sel.innerHTML = opts + '<option value="all"' + (current === 'all' ? ' selected' : '') + '>All Years' + range + '</option>';
}

async function loadDashboard() {
  const sel = document.getElementById('dash-year-filter');
  const year = sel ? (sel.value || CURRENT_YEAR) : CURRENT_YEAR;
  const d = await fetch('/api/dashboard?year=' + encodeURIComponent(year)).then(r => r.json());
  const k = d.kpis;
  if (!d.canViewFinance) {
    document.getElementById('kpi-cards').innerHTML = [
      { l: 'Tracked Sites', v: k.sitesTotal, s: k.sitesCloudflareCdn + ' on Cloudflare CDN', c: 'blue' },
      { l: 'Sites Down', v: k.sitesDown, s: k.sitesDown ? 'Needs attention' : 'All healthy', c: k.sitesDown ? 'red' : 'green' },
    ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');
    return;
  }
  if (d.availableYears) populateYearSelect('dash-year-filter', d.availableYears, year);
  const yrLabel = year === 'all' ? 'All-Time' : year;
  document.getElementById('dash-heading').textContent = 'Executive Overview (' + yrLabel + ')';
  document.getElementById('dash-cat-heading').textContent = yrLabel + ' Expenses by Category';
  lastDashKpis = [
    { l: yrLabel + ' Revenue', v: fmt(k.revenue), s: k.revenueCount + ' deposits', c: 'green', fin: true },
    { l: yrLabel + ' Expenses', v: fmt(k.expenses), s: 'Contractors: ' + fmt(k.contractorTotal), c: 'amber', fin: true },
    { l: yrLabel + ' Net Profit', v: fmt(k.net), s: 'Margin: ' + k.marginPct + '%', c: 'blue', fin: true },
    { l: 'Unbilled Pass-Throughs', v: fmt(k.unbilledPassThroughTotal), s: k.unbilledPassThroughCount + ' item(s) to invoice · click to verify', c: k.unbilledPassThroughCount ? 'red' : 'green', fin: true, click: "openUnbilledPassThroughs();" },
    { l: 'Open Invoices', v: fmt(k.unpaidTotal), s: k.unpaidCount + ' unpaid/closed/invoiced', c: 'amber', fin: true },
    { l: 'Tracked Sites', v: k.sitesTotal, s: k.sitesCloudflareCdn + ' on Cloudflare CDN', c: 'blue', fin: false },
    { l: 'Leads Found (24h)', v: (k.leadsFound24h || 0).toLocaleString(), s: (k.leadsQualified24h || 0) + ' qualified/approved', c: 'green', fin: false },
    { l: 'Emails Sent (24h)', v: (k.emailsSent24h || 0).toLocaleString(), s: (k.leadEmailsSent24h || 0) + ' outreach · ' + (k.spamEmailsSent24h || 0) + ' buyer offers', c: 'blue', fin: false },
    { l: 'Hot Opens (7d)', v: (k.hotOpens7d || 0).toLocaleString(), s: 'Human-delayed (>=2m) · click to view', c: (k.hotOpens7d || 0) > 0 ? 'amber' : 'blue', fin: false, click: "showTab('leads', null, true); filterHotOpens();" },
    { l: 'Engaged Prospects (7d)', v: (k.engagedProspects7d || 0).toLocaleString(), s: (k.engagedLeads7d || 0) + ' leads · ' + (k.engagedBuyers7d || 0) + ' buyer offers', c: (k.engagedProspects7d || 0) > 0 ? 'green' : 'blue', fin: false, click: ((k.engagedLeads7d || 0) === 0 && (k.engagedBuyers7d || 0) > 0) ? "showTab('monetize', null, true);" : "showTab('leads', null, true); drillLeadTile('replied');" },
  ];
  renderDashKpis();

  document.getElementById('upcoming-body').innerHTML = (d.upcomingBilling || []).map(u =>
    '<tr style="cursor:pointer" title="Open ' + esc(u.name) + ' in Projects &amp; Clients" onclick="goToClientFromOverview(' + Number(u.id || 0) + ', ' + JSON.stringify(String(u.name || '')).replace(/"/g, '&quot;') + ')">' +
    '<td><strong style="color:var(--accent)">' + esc(u.name) + '</strong> <span class="badge b-' + esc(u.status) + '">' + esc(fmtLabel(u.status)) + '</span></td>' +
    '<td>' + esc(fmtLabel(u.billing_cadence)) + '</td><td>' + esc(u.next_billing_date) + '</td><td>' + fmt(u.recurring_amount) + '</td></tr>'
  ).join('');

  document.getElementById('cat-body').innerHTML = (d.expensesByCategory || []).map(c =>
    '<tr><td>' + esc(fmtLabel(c.category)) + '</td><td>' + c.cnt + '</td><td><strong>' + fmt(c.total) + '</strong></td></tr>'
  ).join('');
}

let lastDashKpis = [];
function isDashHidden() {
  try { return localStorage.getItem('bdg_hide_kpis') === '1'; } catch { return false; }
}
function updateDashPrivacyBtn() {
  const hidden = isDashHidden();
  const html = hidden
    ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg><span>Show Figures</span>'
    : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg><span>Hide Figures</span>';
  ['dash-privacy-btn', 'clients-privacy-btn', 'eco-privacy-btn', 'inv-privacy-btn', 'tx-privacy-btn', 'emp-privacy-btn'].forEach(id => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    btn.setAttribute('title', hidden ? 'Show financial figures' : 'Hide financial figures');
    btn.innerHTML = html;
  });
}
function renderDashKpis() {
  updateDashPrivacyBtn();
  const el = document.getElementById('kpi-cards');
  if (!el || !lastDashKpis.length) return;
  const hidden = isDashHidden();
  el.innerHTML = lastDashKpis.map(c => {
    const val = (hidden && c.fin) ? '••••••' : c.v;
    const sub = (hidden && c.fin) ? 'Hidden' : c.s;
    const attrs = c.click ? ' style="cursor:pointer" onclick="' + c.click + '"' : '';
    return '<div class="card"' + attrs + '><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + val + '</div><div class="kpi-sub">' + sub + '</div></div>';
  }).join('');
}
function toggleDashPrivacy() {
  try { localStorage.setItem('bdg_hide_kpis', isDashHidden() ? '0' : '1'); } catch {}
  renderDashKpis();
  if (typeof renderClientsTable === 'function' && Array.isArray(clientsList) && clientsList.length) {
    renderClientsTable();
  }
  if (typeof lastEcoData !== 'undefined' && lastEcoData && document.getElementById('eco-svg-container')) {
    document.getElementById('eco-svg-container').innerHTML = renderFlowSvg(lastEcoData.liveTelemetry || {}, lastEcoData.autonomy || {});
  }
  if (typeof renderInvoicesView === 'function' && lastInvData) {
    renderInvoicesView();
  }
  if (typeof renderTxSummary === 'function' && lastTxSummary) {
    renderTxSummary();
    renderTransactionsTable();
  }
  if (typeof renderEmpView === 'function' && lastEmpData) {
    renderEmpView();
  }
}
async function goToClientFromOverview(id, name) {
  if (id) {
    await openClientOverview(id);
    return;
  }
  showTab('clients', null, true);
  await loadClients();
  const s = document.getElementById('clients-search');
  if (s && name) {
    s.value = name;
    filterTable('clients-body', 'clients-search');
  }
}

let activeClientOverviewId = null;

function closeClientOverview() {
  activeClientOverviewId = null;
  if (window.location.search.includes('client=')) {
    history.replaceState({ tab: 'clients' }, '', '/clients');
  }
  showTab('clients', null, true);
}

async function openClientOverview(id) {
  activeClientOverviewId = Number(id);
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const sec = document.getElementById('tab-client-detail');
  if (sec) sec.classList.add('active');
  const navBtn = document.querySelector('.nav-btn[data-tab="clients"]');
  if (navBtn) navBtn.classList.add('active');
  if (isStandaloneOrigin()) {
    history.pushState({ tab: 'clients', clientId: activeClientOverviewId }, '', '/clients?client=' + activeClientOverviewId);
  }
  document.getElementById('cd-title').textContent = 'Loading...';
  document.getElementById('cd-kpi-cards').innerHTML = '';
  const res = await fetch('/api/clients/' + activeClientOverviewId + '/overview');
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.client) {
    toast(d.error || 'Unable to load client overview', false);
    closeClientOverview();
    return;
  }
  const c = d.client;
  const k = d.kpis || {};
  clientsCache[c.id] = c;
  document.title = c.name + ' — Client Overview — ' + APP_BIZ_NAME;
  document.getElementById('cd-title').textContent = c.name;
  document.getElementById('cd-status-badge').innerHTML = '<span class="badge b-' + esc(c.status) + '">' + esc(fmtLabel(c.status)) + '</span>';
  const platChip = document.getElementById('cd-platform-chip');
  if (c.platform) { platChip.textContent = c.platform; platChip.style.display = 'inline-block'; }
  else platChip.style.display = 'none';
  document.getElementById('cd-subtitle').textContent = [c.billing_email, fmtLabel(c.billing_cadence), c.next_billing_date ? ('Next due: ' + c.next_billing_date) : ''].filter(Boolean).join(' · ') || 'No billing email on file';

  const acts = [];
  if (d.canViewFinance) {
    acts.push('<button type="button" class="btn btn-sm btn-green" onclick="openNewInvoiceModal(' + c.id + ')">+ New Invoice</button>');
    acts.push('<button type="button" class="btn btn-sm btn-ghost" onclick="openClientModal(' + c.id + ')">Edit Client</button>');
  }
  if (d.canViewVault) {
    acts.push('<button type="button" class="btn btn-sm btn-ghost" onclick="openClientVault(' + c.id + ')">Open Vault</button>');
  }
  document.getElementById('cd-actions').innerHTML = acts.join('');

  const kpis = [
    { l: 'Recurring Retainer', v: d.canViewFinance ? (c.recurring_amount ? fmt(c.recurring_amount) : 'Ad-Hoc') : 'Restricted', s: fmtLabel(c.billing_cadence) + (c.next_billing_date ? ' · Due ' + c.next_billing_date : ''), c: 'blue' },
    { l: 'Hosted Sites', v: (k.sitesUp || 0) + ' / ' + (k.sitesTotal || 0) + ' Up', s: (k.sitesCloudflare || 0) + ' on Cloudflare' + (k.sitesDown ? ' · ' + k.sitesDown + ' down' : ''), c: k.sitesDown ? 'red' : 'green' },
    d.canViewFinance
      ? { l: 'Total Collected', v: fmt(k.paidTotal || 0), s: (k.openCount || 0) + ' open (' + fmt(k.openTotal || 0) + ')', c: 'green' }
      : { l: 'Project Notes', v: k.noteCount || 0, s: 'Updates & conversations', c: 'blue' },
    d.canViewFinance
      ? { l: 'Unbilled Pass-Throughs', v: fmt(k.unbilledTotal || 0), s: (k.unbilledCount || 0) + ' item(s) · ' + (k.vaultCount || 0) + ' Vault accts', c: k.unbilledCount ? 'amber' : 'green' }
      : { l: 'Linked Vault Accounts', v: d.canViewVault ? (k.vaultCount || 0) : 'Restricted', s: 'Encrypted credentials', c: 'blue' },
  ];
  document.getElementById('cd-kpi-cards').innerHTML = kpis.map(x =>
    '<div class="card"><div class="kpi-label">' + esc(x.l) + '</div><div class="kpi-val ' + x.c + '">' + esc(String(x.v)) + '</div><div class="kpi-sub">' + esc(x.s) + '</div></div>'
  ).join('');

  document.getElementById('cd-sites-body').innerHTML = (d.sites || []).map(s =>
    '<tr>' +
    '<td><a href="https://' + esc(s.domain) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);font-weight:600;text-decoration:none">' + esc(s.domain) + '</a></td>' +
    '<td><span class="badge b-' + esc(s.uptime_status === 'up' ? 'up' : s.uptime_status === 'down' ? 'unpaid' : 'none') + '">' + esc(fmtLabel(s.uptime_status || 'unknown')) + '</span></td>' +
    '<td style="font-size:12px"><code>' + esc(s.ssl_expires_at || '—') + '</code></td>' +
    '<td style="font-size:12px"><code>' + esc(s.domain_expires_at || '—') + '</code></td>' +
    '<td style="font-size:12px;color:var(--muted)">' + esc(fmtLabel(s.host_provider || '')) + ' · ' + esc(fmtLabel(s.cdn_provider || '')) + '</td>' +
    '</tr>'
  ).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:16px">No sites linked to this client yet.</td></tr>';

  const invCard = document.getElementById('cd-invoices-card');
  if (d.canViewFinance) {
    invCard.style.display = 'block';
    document.getElementById('cd-all-inv-btn').onclick = () => viewClientInvoices(c.id);
    document.getElementById('cd-new-inv-btn').onclick = () => openNewInvoiceModal(c.id);
    document.getElementById('cd-invoices-body').innerHTML = (d.invoices || []).map(i =>
      '<tr>' +
      '<td><strong>' + esc(i.invoice_no) + '</strong></td>' +
      '<td style="font-size:12px">' + esc(i.invoice_date || '—') + '</td>' +
      '<td style="font-size:12px">' + esc(i.due_date || '—') + '</td>' +
      '<td><strong>' + fmt(i.payable_amount) + '</strong></td>' +
      '<td><span class="badge b-' + esc(i.status) + '">' + esc(fmtLabel(i.status)) + '</span></td>' +
      '</tr>'
    ).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:16px">No invoices yet.</td></tr>';
  } else {
    invCard.style.display = 'none';
  }

  const txCard = document.getElementById('cd-tx-card');
  if (d.canViewFinance) {
    txCard.style.display = 'block';
    document.getElementById('cd-tx-body').innerHTML = (d.transactions || []).map(t =>
      '<tr>' +
      '<td style="font-size:12px;white-space:nowrap">' + esc(t.tx_date) + '</td>' +
      '<td><span class="badge b-' + (t.type === 'revenue' ? 'paid' : 'closed') + '">' + esc(fmtLabel(t.type)) + '</span></td>' +
      '<td style="font-size:12px">' + esc(t.description) + '</td>' +
      '<td><strong>' + fmtVis(t.amount) + '</strong></td>' +
      '<td style="font-size:11.5px">' + (t.is_billable ? (t.billed_invoice_id ? '<span class="badge b-paid">Billed</span>' : '<span class="badge b-invoiced">Unbilled</span>') : '—') + '</td>' +
      '</tr>'
    ).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:16px">No linked ledger entries yet.</td></tr>';
  } else {
    txCard.style.display = 'none';
  }

  document.getElementById('cd-profile-body').innerHTML =
    '<div><strong>Billing Email:</strong> ' + esc(c.billing_email || '—') + '</div>' +
    '<div><strong>Payment Method:</strong> ' + esc(fmtLabel(c.payment_method || 'other')) + '</div>' +
    '<div><strong>Billing Cadence:</strong> ' + esc(fmtLabel(c.billing_cadence || 'ad_hoc')) + '</div>' +
    '<div><strong>Next Due Date:</strong> ' + esc(c.next_billing_date || '—') + '</div>' +
    '<div><strong>Platform / Stack:</strong> ' + esc(c.platform || '—') + '</div>' +
    (c.notes ? '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);white-space:pre-wrap;font-size:12px;color:var(--muted)">' + esc(c.notes) + '</div>' : '');

  const vaultCard = document.getElementById('cd-vault-card');
  if (d.canViewVault) {
    vaultCard.style.display = 'block';
    document.getElementById('cd-open-vault-btn').onclick = () => openClientVault(c.id);
    document.getElementById('cd-vault-body').innerHTML = (d.vault || []).map(v =>
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border);gap:8px;cursor:pointer" title="Open in Vault" onclick="openClientVault(' + Number(c.id) + ')">' +
      '<div><strong style="color:var(--accent)">' + esc(v.account_label) + '</strong><div style="font-size:11px;color:var(--muted)"><code>' + esc(v.username || v.domain) + '</code></div></div>' +
      '<div style="display:flex;gap:4px;align-items:center">' +
      '<span class="badge b-closed">' + esc(fmtLabel(v.category)) + '</span>' +
      (v.has_totp ? '<span class="badge b-up">2FA</span>' : '') +
      '</div></div>'
    ).join('') || '<div style="color:var(--muted);padding:6px 0">No Vault accounts linked to this client yet.</div>';
  } else {
    vaultCard.style.display = 'none';
  }

  renderClientOverviewNotes(d.notes || []);
  renderClientAccessAccounts(d.accountsWithAccess || []);
  renderClientPaymentCards(d.paymentCards || [], Boolean(d.canViewFinance));
}

let clientCardsCache = {};

function renderClientAccessAccounts(accounts) {
  const el = document.getElementById('cd-access-body');
  if (!el) return;
  el.innerHTML = accounts.map(a =>
    '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border);gap:8px;flex-wrap:wrap">' +
    '<div><strong>' + esc(a.name) + '</strong>' + (a.email ? '<div style="font-size:11px;color:var(--muted)"><code>' + esc(a.email) + '</code></div>' : '') + '</div>' +
    '<div style="text-align:right"><span class="badge b-' + (a.role === 'admin' ? 'invoiced' : a.role === 'director' ? 'paid' : a.role === 'partner' ? 'sent' : 'closed') + '">' + esc(fmtLabel(a.role)) + '</span>' +
    '<div style="font-size:10.5px;color:var(--muted);margin-top:2px">' + esc(a.access_scope || '') + '</div></div></div>'
  ).join('') || '<div style="color:var(--muted)">No active Cakeboot accounts found.</div>';
}

function cardExpiryBadge(m, y) {
  const now = new Date();
  const exp = new Date(Number(y), Number(m), 0);
  const days = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
  if (days < 0) return '<span class="badge b-unpaid">Expired</span>';
  if (days <= 62) return '<span class="badge b-invoiced">Expiring (' + days + 'd)</span>';
  return '<span class="badge b-up">Valid</span>';
}

function renderClientPaymentCards(cards, canViewFinance) {
  const wrap = document.getElementById('cd-cards-card');
  const el = document.getElementById('cd-cards-body');
  if (!wrap || !el) return;
  if (!canViewFinance) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  clientCardsCache = {};
  el.innerHTML = cards.map(c => {
    clientCardsCache[c.id] = c;
    const mm = String(c.exp_month).padStart(2, '0');
    const expStr = mm + '/' + c.exp_year;
    return '<div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<div><strong>' + esc(c.brand) + ' •••• ' + esc(c.last4) + '</strong> ' +
      (c.is_default ? '<span class="badge b-paid">Default</span> ' : '') +
      cardExpiryBadge(c.exp_month, c.exp_year) +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:2px">' +
      esc([c.card_label, c.cardholder_name, 'Exp ' + expStr, c.billing_zip ? ('ZIP ' + c.billing_zip) : ''].filter(Boolean).join(' · ')) +
      '</div></div>' +
      '<div style="display:flex;gap:5px;flex-wrap:wrap">' +
      ((c.has_full_number || c.has_cvv) ? '<button type="button" class="btn btn-sm btn-ghost" onclick="revealClientCard(' + c.id + ')">Reveal</button>' : '') +
      '<button type="button" class="btn btn-sm btn-ghost" onclick="openClientCardModal(' + c.id + ')">Edit</button>' +
      '<button type="button" class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteClientCard(' + c.id + ')">Delete</button>' +
      '</div></div>' +
      '<div id="cc-reveal-' + c.id + '" style="display:none;margin-top:8px;padding-top:6px;border-top:1px dashed var(--border);font-size:12px"></div>' +
      (c.notes ? '<div style="font-size:11px;color:var(--muted);margin-top:4px">' + esc(c.notes) + '</div>' : '') +
      '</div>';
  }).join('') || '<div style="color:var(--muted);font-size:12.5px;padding:4px 0">No client payment cards saved yet. Click <strong>+ Add Card</strong> to store one securely.</div>';
}

function openClientCardModal(cardId) {
  const c = cardId ? clientCardsCache[cardId] : null;
  document.getElementById('cc-modal-title').textContent = c ? 'Edit Client Credit Card' : 'Add Client Credit Card';
  document.getElementById('cc-id').value = c ? c.id : '';
  document.getElementById('cc-label').value = c ? (c.card_label || '') : '';
  document.getElementById('cc-brand').value = c ? (c.brand || 'Visa') : 'Visa';
  document.getElementById('cc-holder').value = c ? (c.cardholder_name || '') : '';
  document.getElementById('cc-last4').value = c ? (c.last4 || '') : '';
  document.getElementById('cc-exp-m').value = c ? (c.exp_month || '') : '';
  document.getElementById('cc-exp-y').value = c ? (c.exp_year || '') : '';
  document.getElementById('cc-zip').value = c ? (c.billing_zip || '') : '';
  document.getElementById('cc-pan').value = '';
  document.getElementById('cc-cvv').value = '';
  document.getElementById('cc-notes').value = c ? (c.notes || '') : '';
  document.getElementById('cc-default').checked = Boolean(c && c.is_default);
  document.getElementById('client-card-modal').classList.add('open');
}

async function saveClientCard() {
  if (!activeClientOverviewId) return;
  const cardId = document.getElementById('cc-id').value;
  const payload = {
    card_label: document.getElementById('cc-label').value.trim(),
    brand: document.getElementById('cc-brand').value,
    cardholder_name: document.getElementById('cc-holder').value.trim(),
    last4: document.getElementById('cc-last4').value.trim(),
    exp_month: Number(document.getElementById('cc-exp-m').value),
    exp_year: Number(document.getElementById('cc-exp-y').value),
    billing_zip: document.getElementById('cc-zip').value.trim(),
    card_number: document.getElementById('cc-pan').value.trim(),
    cvv: document.getElementById('cc-cvv').value.trim(),
    notes: document.getElementById('cc-notes').value.trim(),
    is_default: document.getElementById('cc-default').checked,
  };
  const url = '/api/clients/' + activeClientOverviewId + '/cards' + (cardId ? ('/' + cardId) : '');
  const res = await fetch(url, {
    method: cardId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    closeModal('client-card-modal');
    toast(cardId ? 'Client card updated!' : 'Client card saved securely!');
    openClientOverview(activeClientOverviewId);
  } else {
    toast(d.error || 'Failed to save card', false);
  }
}

async function revealClientCard(cardId) {
  if (!activeClientOverviewId) return;
  const box = document.getElementById('cc-reveal-' + cardId);
  if (!box) return;
  if (box.style.display === 'block') { box.style.display = 'none'; box.innerHTML = ''; return; }
  const res = await fetch('/api/clients/' + activeClientOverviewId + '/cards/' + cardId + '/reveal', { method: 'POST' });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    box.style.display = 'block';
    box.innerHTML = (d.card_number ? ('<strong>Card #:</strong> <code>' + esc(d.card_number) + '</code> &nbsp; ') : '') +
      (d.cvv ? ('<strong>CVV:</strong> <code>' + esc(d.cvv) + '</code>') : '') +
      '<div style="font-size:10.5px;color:var(--muted);margin-top:2px">Audit-logged · Click Reveal again to hide</div>';
  } else {
    toast(d.error || 'Unable to reveal card', false);
  }
}

async function deleteClientCard(cardId) {
  if (!activeClientOverviewId || !confirm('Remove this saved client payment card?')) return;
  const res = await fetch('/api/clients/' + activeClientOverviewId + '/cards/' + cardId, { method: 'DELETE' });
  if (res.ok) {
    toast('Client card removed');
    openClientOverview(activeClientOverviewId);
  } else {
    toast('Failed to delete card', false);
  }
}

function renderClientOverviewNotes(notes) {
  const el = document.getElementById('cd-notes-body');
  if (!el) return;
  el.innerHTML = notes.map(n =>
    '<div style="background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:9px 11px;font-size:12.5px">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px">' +
    '<span><span class="badge b-closed">' + esc(fmtLabel(n.author_role || 'note')) + '</span> <span style="font-size:11px;color:var(--muted);margin-left:4px">' + esc(String(n.created_at || '').slice(0, 16)) + (n.author ? ' · ' + esc(n.author) : '') + '</span></span>' +
    '<button type="button" class="btn btn-sm btn-ghost" style="color:var(--red);padding:2px 6px" onclick="deleteClientOverviewNote(' + Number(n.id) + ')">Delete</button>' +
    '</div>' +
    '<div style="white-space:pre-wrap;color:var(--text-soft)">' + esc(n.body || '') + '</div></div>'
  ).join('') || '<div style="color:var(--muted);font-size:12.5px;padding:6px 0">No notes logged yet. Add one above!</div>';
}

async function addClientOverviewNote() {
  if (!activeClientOverviewId) return;
  const inp = document.getElementById('cd-note-input');
  const body = (inp.value || '').trim();
  if (!body) return;
  const res = await fetch('/api/clients/' + activeClientOverviewId + '/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (res.ok) {
    inp.value = '';
    const d = await fetch('/api/clients/' + activeClientOverviewId + '/notes').then(r => r.json());
    renderClientOverviewNotes(d.notes || []);
    toast('Note saved!');
  } else {
    toast('Failed to save note', false);
  }
}

async function deleteClientOverviewNote(noteId) {
  if (!activeClientOverviewId || !confirm('Delete this note?')) return;
  const res = await fetch('/api/clients/' + activeClientOverviewId + '/notes/' + noteId, { method: 'DELETE' });
  if (res.ok) {
    const d = await fetch('/api/clients/' + activeClientOverviewId + '/notes').then(r => r.json());
    renderClientOverviewNotes(d.notes || []);
    toast('Note deleted');
  }
}

let pendingInvClientId = null;

async function loadInvoices() {
  const qs = new URLSearchParams(window.location.search);
  const yrEl = document.getElementById('inv-year-filter');
  let year = yrEl.value || CURRENT_YEAR;
  if (qs.get('year') && !yrEl.dataset.qsApplied) {
    year = qs.get('year');
    yrEl.dataset.qsApplied = '1';
  }
  const month = document.getElementById('inv-month-filter').value || 'all';
  let clientId = document.getElementById('inv-client-filter').value || 'all';
  if (pendingInvClientId) {
    clientId = String(pendingInvClientId);
    pendingInvClientId = null;
  } else if (qs.get('client_id') && !yrEl.dataset.cliQsApplied) {
    clientId = String(qs.get('client_id'));
    yrEl.dataset.cliQsApplied = '1';
  }
  const st = document.getElementById('inv-status-filter').value || 'all';
  if (isStandaloneOrigin() && window.location.pathname.startsWith('/invoices')) {
    const nextQs = new URLSearchParams();
    if (clientId && clientId !== 'all') nextQs.set('client_id', clientId);
    if (year && year !== CURRENT_YEAR) nextQs.set('year', year);
    const nextUrl = '/invoices' + (nextQs.toString() ? ('?' + nextQs.toString()) : '');
    if (window.location.pathname + window.location.search !== nextUrl) {
      history.replaceState({ tab: 'invoices' }, '', nextUrl);
    }
  }
  const url = '/api/invoices?year=' + encodeURIComponent(year) + '&month=' + encodeURIComponent(month) + '&client_id=' + encodeURIComponent(clientId) + '&status=' + encodeURIComponent(st);
  const d = await fetch(url).then(r => r.json());
  await ensureTxClientsLoaded();
  if (d.availableYears) populateYearSelect('inv-year-filter', d.availableYears, year);
  const cliSel = document.getElementById('inv-client-filter');
  let clientLabel = '';
  if (d.clients) {
    cliSel.innerHTML = '<option value="all">All Clients</option>' +
      d.clients.map(c => {
        if (clientId === String(c.id)) clientLabel = c.name;
        return '<option value="' + c.id + '"' + (clientId === String(c.id) ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('');
  }
  const monthName = month === 'all' ? '' : (' · ' + document.getElementById('inv-month-filter').selectedOptions[0].textContent);
  document.getElementById('inv-heading').textContent = 'Invoices' + (clientLabel ? ' — ' + clientLabel : '') + ' (' + (year === 'all' ? 'All Years' : year) + monthName + ')';

  const s = d.summary || { totalBilled: 0, paidTotal: 0, paidCount: 0, openTotal: 0, openCount: 0, count: 0 };
  lastInvData = { summary: s, invoices: d.invoices || [] };
  renderInvoicesView();
}

let lastInvData = null;
function renderInvoicesView() {
  if (!lastInvData) return;
  updateDashPrivacyBtn();
  const s = lastInvData.summary;
  const hidden = isDashHidden();
  document.getElementById('inv-summary-cards').innerHTML = [
    { l: 'Total Billed', v: fmtVis(s.totalBilled), s: s.count + ' matching invoice(s)', c: 'blue' },
    { l: 'Paid', v: fmtVis(s.paidTotal), s: s.paidCount + ' paid invoice(s)', c: 'green' },
    { l: 'Open / Outstanding', v: fmtVis(s.openTotal), s: s.openCount + ' unpaid/closed/invoiced', c: s.openCount ? 'amber' : 'green' },
    { l: 'Collection Rate', v: hidden ? '••••' : ((s.totalBilled > 0 ? ((s.paidTotal / s.totalBilled) * 100).toFixed(1) : '0.0') + '%'), s: hidden ? 'Hidden' : 'For selected filters', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  const statuses = ['unpaid', 'closed', 'invoiced', 'paid'];
  document.getElementById('invoices-body').innerHTML = (lastInvData.invoices || []).map(inv => {
    const optsHtml = statuses.map(stOpt =>
      '<option value="' + stOpt + '"' + (inv.status === stOpt ? ' selected' : '') + '>' + stOpt.charAt(0).toUpperCase() + stOpt.slice(1) + '</option>'
    ).join('');
    const canSend = inv.status === 'closed';
    return '<tr><td style="white-space:nowrap">' + esc(inv.invoice_date) + '</td><td><code>' + esc(inv.invoice_no) + '</code></td><td><strong>' + esc(inv.client_name) + '</strong></td>' +
      '<td>' + fmtVis(inv.payable_amount) + '</td>' +
      '<td><select class="status-select b-' + esc(inv.status) + '" onchange="updateInvoiceStatus(' + inv.id + ', this.value)">' + optsHtml + '</select></td>' +
      '<td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' +
      '<button class="btn btn-sm btn-ghost" onclick="openViewInvoiceModal(' + inv.id + ')">View</button>' +
      '<button class="btn btn-sm btn-ghost" onclick="openEditInvoiceModal(' + inv.id + ')">Edit</button>' +
      '<a class="btn btn-sm btn-ghost" href="/api/invoices/' + inv.id + '/pdf?download=1" title="Download PDF">Download</a>' +
      (canSend
        ? '<button class="btn btn-sm btn-green" onclick="openSendModal(' + inv.id + ')">Send</button>'
        : '<button type="button" class="btn btn-sm btn-ghost btn-locked tip tip-side" aria-disabled="true" data-tip="Only Closed invoices are qualified to send" onclick="toast(\\'Only Closed invoices are qualified to send. Change status to Closed first.\\', false)">Send</button>') +
      (inv.share_token ? '<button class="btn btn-sm btn-ghost" data-tok="' + esc(inv.share_token) + '" onclick="copyInvoiceShareLink(this.dataset.tok)" title="Copy Cloudflare invoice share link">Copy Link</button>' : '') +
      (inv.status !== 'paid' ? '<button class="btn btn-sm btn-ghost" onclick="markPaid(' + inv.id + ')">Mark Paid</button>' : '') +
      '<button class="btn btn-sm btn-ghost" style="color:var(--red)" data-no="' + esc(inv.invoice_no) + '" onclick="deleteInvoice(' + inv.id + ', this.dataset.no)">Delete</button>' +
      '</div></td></tr>';
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px;">No invoices match these filters.</td></tr>';
}

async function updateInvoiceStatus(id, status) {
  const res = await fetch('/api/invoices/' + id + '/status', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, log_revenue: status === 'paid' })
  });
  if (res.ok) {
    toast('Invoice status updated to ' + fmtLabel(status));
    loadInvoices();
    loadDashboard();
  } else {
    const d = await res.json().catch(() => ({}));
    toast('Status update failed: ' + (d.error || res.status), false);
    loadInvoices();
  }
}

async function openSendModal(id) {
  const d = await fetch('/api/invoices/' + id).then(r => r.json());
  const inv = d.invoice;
  document.getElementById('send-inv-id').value = id;
  document.getElementById('send-modal-title').textContent = 'Send Invoice #' + inv.invoice_no + ' (' + fmt(inv.payable_amount) + ')';
  document.getElementById('send-to').value = inv.billing_email || '';
  document.getElementById('send-cc').value = inv.billing_cc || '';
  document.getElementById('send-subject').value = 'Invoice #' + inv.invoice_no + ' — ' + inv.client_name;
  document.getElementById('send-body').value = 'Hi ' + inv.client_name + ' team,\\n\\nPlease find attached Invoice #' + inv.invoice_no + ' dated ' + inv.invoice_date + ' in the amount of ' + fmt(inv.payable_amount) + '.\\n\\nBest regards';
  document.getElementById('send-modal').classList.add('open');
}

async function submitSendInvoice() {
  const id = document.getElementById('send-inv-id').value;
  const res = await fetch('/api/invoices/' + id + '/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to_emails: document.getElementById('send-to').value,
      cc_emails: document.getElementById('send-cc').value,
      subject: document.getElementById('send-subject').value,
      message: document.getElementById('send-body').value,
      test_mode: document.getElementById('send-test-mode').checked,
    })
  });
  const d = await res.json();
  closeModal('send-modal');
  if (res.ok) { toast('Invoice PDF & share link sent via Brevo to ' + d.sentTo + ' (use Copy Link to share)'); loadInvoices(); }
  else toast('Send failed: ' + (d.error || 'Unknown error'), false);
}

async function copyInvoiceShareLink(token) {
  if (!token) { toast('No share link available yet — send this invoice first', false); return; }
  const url = window.location.origin + '/i/' + encodeURIComponent(token);
  try {
    await navigator.clipboard.writeText(url);
    toast('Invoice share link copied: ' + url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('Invoice share link copied: ' + url);
  }
}

async function markPaid(id) {
  await fetch('/api/invoices/' + id + '/status', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'paid', log_revenue: true })
  });
  toast('Invoice marked Paid & revenue logged');
  loadInvoices();
}

async function openViewInvoiceModal(id) {
  const d = await fetch('/api/invoices/' + id).then(r => r.json());
  const inv = d.invoice;
  if (!inv) { toast('Invoice not found', false); return; }
  const items = d.items || [];
  document.getElementById('vi-title').textContent = 'Invoice #' + inv.invoice_no + ' — ' + inv.client_name;
  document.getElementById('vi-meta').textContent = [
    'Issued: ' + (inv.invoice_date || '—'),
    inv.due_date ? ('Due: ' + inv.due_date) : '',
    inv.sent_at ? ('Sent: ' + inv.sent_at.slice(0, 16)) : '',
    inv.paid_at ? ('Paid: ' + inv.paid_at.slice(0, 10)) : '',
  ].filter(Boolean).join(' · ');
  document.getElementById('vi-status-badge').innerHTML = '<span class="badge b-' + esc(inv.status) + '">' + esc(fmtLabel(inv.status)) + '</span>';
  document.getElementById('vi-billing').innerHTML =
    '<strong>Bill To:</strong> ' + esc(inv.billing_address || inv.client_name) +
    (inv.billing_email ? ('<div style="color:var(--muted);margin-top:3px">Email: ' + esc(inv.billing_email) + '</div>') : '');
  document.getElementById('vi-items-body').innerHTML = items.map(it =>
    '<tr><td style="white-space:nowrap;color:var(--muted)">' + esc(it.entry_date || '') + '</td>' +
    '<td>' + esc(it.description) + '</td>' +
    '<td>' + esc(String(it.qty)) + '</td>' +
    '<td>' + fmt(it.unit_price) + '</td>' +
    '<td><strong>' + fmt(it.line_total) + '</strong></td></tr>'
  ).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:14px">No line items.</td></tr>';
  const effectiveNote = (inv.remark || '').trim() || (DEFAULT_INVOICE_NOTE || '').trim();
  const noteSource = (inv.remark || '').trim() ? 'Invoice Override' : (effectiveNote ? 'Company Settings Default' : '');
  document.getElementById('vi-remark').innerHTML = effectiveNote
    ? ('<strong style="color:var(--text)">Notes / Remark <span style="font-weight:500;font-size:11px;color:var(--muted)">(' + esc(noteSource) + ')</span>:</strong><div style="margin-top:4px;white-space:pre-wrap">' + esc(effectiveNote) + '</div>')
    : '<span style="color:var(--muted)">No invoice notes.</span>';
  document.getElementById('vi-totals').innerHTML =
    '<div>Subtotal: <strong>' + fmt(inv.subtotal) + '</strong></div>' +
    '<div>Tax (' + Number(inv.tax_rate || 0).toFixed(1) + '%): <strong>' + fmt(inv.tax_amount) + '</strong></div>' +
    '<div style="font-size:16px;margin-top:4px">Total: <strong class="' + (inv.status === 'paid' ? 'green' : 'blue') + '">' + fmt(inv.payable_amount) + '</strong></div>';
  const shareBar = document.getElementById('vi-share-bar');
  if (inv.share_token) {
    const shareUrl = window.location.origin + '/i/' + encodeURIComponent(inv.share_token);
    shareBar.style.display = 'flex';
    shareBar.style.alignItems = 'center';
    shareBar.style.justifyContent = 'space-between';
    shareBar.style.gap = '10px';
    shareBar.style.flexWrap = 'wrap';
    shareBar.innerHTML =
      '<div style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong style="color:var(--text)">Cloudflare Share Link:</strong> <a href="' + esc(shareUrl) + '" target="_blank" rel="noopener noreferrer" style="color:var(--heading-accent)">' + esc(shareUrl) + '</a></div>' +
      '<button type="button" class="btn btn-sm" data-tok="' + esc(inv.share_token) + '" onclick="copyInvoiceShareLink(this.dataset.tok)">Copy Share Link</button>';
  } else {
    shareBar.style.display = 'none';
    shareBar.innerHTML = '';
  }
  const logsEl = document.getElementById('vi-email-logs');
  const emailLogs = d.emailLogs || [];
  if (emailLogs.length) {
    logsEl.style.display = 'block';
    logsEl.innerHTML = '<strong style="color:var(--text)">Delivery History:</strong><div style="margin-top:4px;display:flex;flex-direction:column;gap:3px">' +
      emailLogs.slice(0, 5).map(l =>
        '<div>' + esc((l.created_at || '').slice(0, 16)) + ' · To: ' + esc(l.to_emails || '') + (l.is_test_mode ? ' <span class="badge b-invoiced" style="font-size:10px;padding:1px 6px">Test</span>' : '') + (l.http_status >= 200 && l.http_status < 300 ? ' <span class="green">Sent</span>' : ' <span class="red">Failed</span>') + '</div>'
      ).join('') + '</div>';
  } else {
    logsEl.style.display = 'none';
    logsEl.innerHTML = '';
  }
  document.getElementById('vi-actions').innerHTML =
    '<a class="btn btn-sm btn-ghost" href="/api/invoices/' + inv.id + '/pdf" target="_blank" rel="noopener noreferrer">Preview PDF</a>' +
    '<a class="btn btn-sm" href="/api/invoices/' + inv.id + '/pdf?download=1">Download PDF</a>' +
    (inv.share_token ? '<button type="button" class="btn btn-sm btn-ghost" data-tok="' + esc(inv.share_token) + '" onclick="copyInvoiceShareLink(this.dataset.tok)">Copy Link</button>' : '') +
    '<button type="button" class="btn btn-sm btn-ghost" onclick="closeModal(\\'view-invoice-modal\\');openEditInvoiceModal(' + inv.id + ')">Edit</button>' +
    (inv.status === 'closed'
      ? '<button type="button" class="btn btn-sm btn-green" onclick="closeModal(\\'view-invoice-modal\\');openSendModal(' + inv.id + ')">Send via Brevo</button>'
      : '<button type="button" class="btn btn-sm btn-ghost btn-locked tip tip-c" aria-disabled="true" data-tip="Only Closed invoices are qualified to send" onclick="toast(\\'Only Closed invoices are qualified to send. Change status to Closed first.\\', false)">Send via Brevo</button>');
  document.getElementById('view-invoice-modal').classList.add('open');
}

async function openNewInvoiceModal(preselectClientId) {
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  document.getElementById('ni-edit-id').value = '';
  document.getElementById('ni-modal-title').textContent = 'Create Invoice';
  document.getElementById('ni-submit-btn').textContent = 'Create Invoice';
  document.getElementById('ni-date').value = today;
  document.getElementById('ni-due').value = due;
  document.getElementById('ni-status').value = 'unpaid';
  document.getElementById('ni-tax').value = '0';
  document.getElementById('ni-billing-addr').value = '';
  const remEl = document.getElementById('ni-remark');
  remEl.value = '';
  remEl.placeholder = DEFAULT_INVOICE_NOTE || 'Thank you for your business!';
  const hintEl = document.getElementById('ni-remark-hint');
  if (hintEl) hintEl.textContent = DEFAULT_INVOICE_NOTE ? ('Company default: "' + DEFAULT_INVOICE_NOTE + '" — enter text above to override for this invoice.') : '';
  const d = await fetch('/api/clients').then(r => r.json());
  const sel = document.getElementById('ni-client');
  sel.disabled = false;
  sel.innerHTML = (d.clients || []).map(c =>
    '<option value="' + c.id + '">' + esc(c.name) + (c.status !== 'active' ? ' (' + esc(fmtLabel(c.status)) + ')' : '') + '</option>'
  ).join('');
  const activeFilterCli = document.getElementById('inv-client-filter')?.value;
  if (preselectClientId) sel.value = String(preselectClientId);
  else if (activeFilterCli && activeFilterCli !== 'all') sel.value = String(activeFilterCli);
  document.getElementById('ni-lines').innerHTML = '';
  addInvoiceLineRow();
  recalcNewInvoice();
  document.getElementById('new-invoice-modal').classList.add('open');
}

async function openEditInvoiceModal(id) {
  const [invRes, cliRes] = await Promise.all([
    fetch('/api/invoices/' + id).then(r => r.json()),
    fetch('/api/clients').then(r => r.json()),
  ]);
  const inv = invRes.invoice;
  if (!inv) { toast('Invoice not found', false); return; }
  document.getElementById('ni-edit-id').value = inv.id;
  document.getElementById('ni-modal-title').textContent = 'Edit Invoice #' + inv.invoice_no;
  document.getElementById('ni-submit-btn').textContent = 'Save Changes';
  const sel = document.getElementById('ni-client');
  sel.innerHTML = (cliRes.clients || []).map(c =>
    '<option value="' + c.id + '">' + esc(c.name) + (c.status !== 'active' ? ' (' + esc(fmtLabel(c.status)) + ')' : '') + '</option>'
  ).join('');
  sel.value = String(inv.client_id);
  sel.disabled = true;
  document.getElementById('ni-date').value = (inv.invoice_date || '').slice(0, 10);
  document.getElementById('ni-due').value = inv.due_date ? inv.due_date.slice(0, 10) : '';
  document.getElementById('ni-status').value = inv.status || 'unpaid';
  document.getElementById('ni-tax').value = String(inv.tax_rate ?? 0);
  document.getElementById('ni-billing-addr').value = inv.billing_address || '';
  const remEl = document.getElementById('ni-remark');
  remEl.value = inv.remark || '';
  remEl.placeholder = DEFAULT_INVOICE_NOTE || 'Thank you for your business!';
  const hintEl = document.getElementById('ni-remark-hint');
  if (hintEl) hintEl.textContent = DEFAULT_INVOICE_NOTE ? ('Leave blank to use company default ("' + DEFAULT_INVOICE_NOTE + '"), or enter text above to override.') : '';
  document.getElementById('ni-lines').innerHTML = '';
  const items = invRes.items || [];
  if (items.length) {
    items.forEach(it => addInvoiceLineRow(it.description, it.qty, it.unit_price, null, Boolean(it.is_taxable)));
  } else {
    addInvoiceLineRow();
  }
  recalcNewInvoice();
  document.getElementById('new-invoice-modal').classList.add('open');
}

async function deleteInvoice(id, invNo) {
  if (!confirm('Delete Invoice #' + invNo + '? Any linked billable pass-through expenses will be returned to Unbilled.')) return;
  const res = await fetch('/api/invoices/' + id, { method: 'DELETE' });
  if (res.ok) {
    toast('Invoice #' + invNo + ' deleted');
    loadInvoices();
    loadDashboard();
  } else {
    const d = await res.json().catch(() => ({}));
    toast(d.error || 'Failed to delete invoice', false);
  }
}

function addInvoiceLineRow(desc, qty, price, sourceTxId, isTaxable) {
  const wrap = document.getElementById('ni-lines');
  const row = document.createElement('div');
  row.className = 'ni-row';
  row.dataset.txId = sourceTxId ? String(sourceTxId) : '';
  row.style.cssText = 'display:grid;grid-template-columns:1fr 72px 104px 58px 30px;gap:6px;align-items:center;';
  row.innerHTML =
    '<input class="ni-desc" placeholder="Description (e.g. Web updates, domain renewal)" value="' + esc(desc || '') + '" />' +
    '<input class="ni-qty" type="number" step="0.25" min="0" value="' + (qty != null ? qty : 1) + '" placeholder="Qty" oninput="recalcNewInvoice()" />' +
    '<input class="ni-price" type="number" step="0.01" min="0" value="' + (price != null ? price : '') + '" placeholder="Price $" oninput="recalcNewInvoice()" />' +
    '<label style="font-size:11px;color:var(--muted);display:flex;align-items:center;gap:4px;cursor:pointer"><input class="ni-taxable" type="checkbox" style="width:auto"' + (isTaxable ? ' checked' : '') + ' onchange="recalcNewInvoice()" />Tax</label>' +
    '<button type="button" class="btn btn-sm btn-ghost" style="padding:4px 8px" onclick="this.parentElement.remove();recalcNewInvoice()" title="Remove">&times;</button>';
  wrap.appendChild(row);
  recalcNewInvoice();
}

async function importBillableToInvoice() {
  const d = await fetch('/api/transactions?billable=1').then(r => r.json());
  const txs = d.transactions || [];
  if (!txs.length) { toast('No unbilled pass-through expenses found', false); return; }
  const existingIds = new Set([...document.querySelectorAll('#ni-lines .ni-row')].map(r => r.dataset.txId).filter(Boolean));
  let added = 0;
  for (const t of txs) {
    if (existingIds.has(String(t.id))) continue;
    addInvoiceLineRow((t.description || t.category) + ' (' + t.tx_date + ')', 1, t.amount, t.id);
    added++;
  }
  toast(added ? ('Added ' + added + ' unbilled pass-through item(s)') : 'All unbilled pass-throughs are already listed');
}

function recalcNewInvoice() {
  const taxRate = Number(document.getElementById('ni-tax').value || 0);
  let sub = 0, tax = 0;
  document.querySelectorAll('#ni-lines .ni-row').forEach(r => {
    const q = Number(r.querySelector('.ni-qty').value || 0);
    const p = Number(r.querySelector('.ni-price').value || 0);
    const lt = q * p;
    sub += lt;
    if (r.querySelector('.ni-taxable').checked) tax += (lt * taxRate) / 100;
  });
  document.getElementById('ni-sub').textContent = fmt(sub);
  document.getElementById('ni-tax-amt').textContent = fmt(tax);
  document.getElementById('ni-total').textContent = fmt(sub + tax);
}

async function submitNewInvoice() {
  const editId = document.getElementById('ni-edit-id').value;
  const clientId = Number(document.getElementById('ni-client').value);
  const items = [];
  document.querySelectorAll('#ni-lines .ni-row').forEach(r => {
    const desc = r.querySelector('.ni-desc').value.trim();
    const qty = Number(r.querySelector('.ni-qty').value || 0);
    const unit_price = Number(r.querySelector('.ni-price').value || 0);
    const is_taxable = r.querySelector('.ni-taxable').checked ? 1 : 0;
    const txId = r.dataset.txId ? Number(r.dataset.txId) : undefined;
    if (desc && qty > 0) items.push({ description: desc, qty, unit_price, is_taxable, source_transaction_id: txId });
  });
  if ((!editId && !clientId) || !items.length) { toast('Select a client and enter at least one line item with a description', false); return; }
  const res = await fetch(editId ? ('/api/invoices/' + editId) : '/api/invoices', {
    method: editId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      invoice_date: document.getElementById('ni-date').value,
      due_date: document.getElementById('ni-due').value || null,
      status: document.getElementById('ni-status').value,
      tax_rate: Number(document.getElementById('ni-tax').value || 0),
      billing_address: document.getElementById('ni-billing-addr').value.trim(),
      remark: document.getElementById('ni-remark').value.trim(),
      items,
    }),
  });
  const data = await res.json();
  closeModal('new-invoice-modal');
  if (res.ok) {
    toast(editId ? ('Updated invoice (' + fmt(data.payable_amount) + ')') : ('Created invoice ' + data.invoice_no + ' (' + fmt(data.payable_amount) + ')'));
    if (document.getElementById('tab-invoices').classList.contains('active')) loadInvoices();
    if (document.getElementById('tab-clients').classList.contains('active')) loadClients();
    loadDashboard();
  } else {
    toast(data.error || 'Failed to save invoice', false);
  }
}

let txRowsCache = [];
let txPage = 1;
let txPerPage = '50';

function setTxPage(p) { txPage = p; renderTransactionsTable(); }
function setTxPerPage(sz) { txPerPage = sz; txPage = 1; renderTransactionsTable(); }

function getFilteredTxRows() {
  const q = (document.getElementById('ledger-search')?.value || '').trim().toLowerCase();
  const terms = q ? q.split(/\\s+/).filter(Boolean) : [];
  if (!terms.length) return txRowsCache;
  return txRowsCache.filter(t => {
    const hay = [t.tx_date, t.type, t.category, t.description, t.payment_source, String(t.amount)].join(' ').toLowerCase();
    return terms.every(w => hay.includes(w));
  });
}

function renderTransactionsTable() {
  const rows = getFilteredTxRows();
  const effPer = txPerPage === 'all' ? Math.max(1, rows.length) : Number(txPerPage || 50);
  const totalPages = Math.max(1, Math.ceil(rows.length / effPer));
  if (txPage > totalPages) txPage = totalPages;
  const slice = rows.slice((txPage - 1) * effPer, txPage * effPer);
  document.getElementById('tx-body').innerHTML = slice.map(t =>
    '<tr><td style="white-space:nowrap">' + esc(t.tx_date) + '</td><td><span class="badge b-' + esc(t.type) + '">' + esc(fmtLabel(t.type)) + '</span>' +
    (t.is_billable && !t.billed_invoice_id ? ' <span class="badge b-billable">Billable</span>' : '') + '</td>' +
    '<td>' + esc(fmtLabel(t.category)) + '</td><td>' + esc(t.description) +
    (t.type === 'expense'
      ? (() => {
          const custName = t.client_id ? (t.client_name || ((clientsList || []).find(c => Number(c.id) === Number(t.client_id))?.name) || ('Client #' + t.client_id)) : 'BDG';
          const needsVerify = Boolean(t.is_billable && !t.billed_invoice_id && !Number(t.pass_through_verified || 0));
          if (needsVerify) {
            return '<div style="font-size:11px;color:var(--muted);margin-top:2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
              '<span>Assigned: <strong style="color:#f59e0b">' + esc(custName) + '?</strong></span>' +
              '<button type="button" class="btn btn-sm btn-ghost" style="padding:1px 7px;font-size:11px;color:#34d399;border-color:rgba(52,211,153,.45)" title="Confirm customer assignment" onclick="confirmPassThrough(' + t.id + ')">✓ Confirm</button>' +
              '</div>';
          }
          return '<div style="font-size:11px;color:var(--muted);margin-top:2px;">Assigned: ' + (t.client_id ? ('<strong style="color:var(--accent)">' + esc(custName) + '</strong>') : 'BDG') + '</div>';
        })()
      : '') +
    '</td><td>' + esc(fmtLabel(t.payment_source)) + '</td>' +
    '<td><strong>' + fmtVis(t.amount) + '</strong></td>' +
    '<td><div style="display:flex;gap:6px;white-space:nowrap;align-items:center">' +
    '<button class="btn btn-sm btn-ghost" onclick="openTxModal(' + t.id + ')">Edit</button>' +
    '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteTx(' + t.id + ')">Delete</button>' +
    '</div></td></tr>'
  ).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px;">No transactions match these filters.</td></tr>';
  renderPager('tx-pager', rows.length, txPage, txPerPage, 'setTxPage', 'setTxPerPage');
}

async function confirmPassThrough(id) {
  const res = await fetch('/api/transactions/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pass_through_verified: true }),
  });
  if (res.ok) {
    const d = await res.json().catch(() => ({}));
    const act = d.invoiced && d.invoiced.actions && d.invoiced.actions[0];
    toast(act && act.invoiceNo ? ('Confirmed & added to invoice #' + act.invoiceNo) : 'Customer assignment confirmed');
    await loadTransactions();
    loadDashboard();
  } else {
    toast('Failed to confirm assignment', false);
  }
}

async function deleteTx(id) {
  if (!confirm('Permanently delete this ledger transaction?')) return;
  const res = await fetch('/api/transactions/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Transaction deleted'); loadTransactions(); loadDashboard(); }
  else toast('Failed to delete transaction', false);
}

async function reconcilePassThroughs() {
  const btn = document.getElementById('btn-reconcile-pt');
  if (btn) { btn.disabled = true; btn.textContent = 'Reconciling...'; }
  try {
    const res = await fetch('/api/transactions/reconcile-passthrough', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoInvoice: true, minDate: '2026-09-01' }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Reconcile failed', false);
    toast('Scanned ' + (d.scanned || 0) + ' registrar charges: ' + (d.tagged || 0) + ' tagged, ' + (d.invoicedItems || 0) + ' added to invoices (' + (d.createdInvoices || 0) + ' new)');
    await loadTransactions();
  } catch (err) {
    toast('Reconcile error: ' + err, false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Reconcile Pass-Throughs'; }
  }
}

function exportTxCsv() {
  const rows = getFilteredTxRows();
  if (!rows.length) { toast('No transactions to export', false); return; }
  const yr = document.getElementById('tx-year-filter')?.value || CURRENT_YEAR;
  downloadCsv(
    'bdg-ledger-' + yr + '.csv',
    ['Date', 'Type', 'Category', 'Description', 'Payment Source', 'Amount', 'Billable'],
    rows.map(t => [t.tx_date, t.type, t.category, t.description, t.payment_source, Number(t.amount || 0).toFixed(2), t.is_billable ? 'Yes' : 'No'])
  );
}

function openUnbilledPassThroughs() {
  const s = document.getElementById('ledger-search'); if (s) s.value = '';
  const yr = document.getElementById('tx-year-filter'); if (yr) yr.value = 'all';
  const mo = document.getElementById('tx-month-filter'); if (mo) mo.value = 'all';
  const cat = document.getElementById('tx-cat-filter'); if (cat) cat.value = 'all';
  const tp = document.getElementById('tx-type-filter'); if (tp) tp.value = 'all';
  const b = document.getElementById('tx-billable-only'); if (b) b.checked = true;
  showTab('ledger', null, true);
}

async function loadTransactions() {
  const year = document.getElementById('tx-year-filter').value || CURRENT_YEAR;
  const month = document.getElementById('tx-month-filter').value || 'all';
  const cat = document.getElementById('tx-cat-filter').value || 'all';
  const type = document.getElementById('tx-type-filter').value || 'all';
  const bill = document.getElementById('tx-billable-only').checked ? '&billable=1' : '';
  const url = '/api/transactions?year=' + encodeURIComponent(year) + '&month=' + encodeURIComponent(month) + '&category=' + encodeURIComponent(cat) + '&type=' + encodeURIComponent(type) + bill;
  const d = await fetch(url).then(r => r.json());
  await ensureTxClientsLoaded();
  if (d.availableYears) populateYearSelect('tx-year-filter', d.availableYears, year);
  const monthName = month === 'all' ? '' : (' · ' + document.getElementById('tx-month-filter').selectedOptions[0].textContent);
  document.getElementById('ledger-heading').textContent = 'Financial Ledger (' + (year === 'all' ? 'All Years' : year) + monthName + ')';

  const s = d.summary || { revenue: 0, expenses: 0, net: 0, count: 0 };
  const margin = s.revenue > 0 ? ((s.net / s.revenue) * 100).toFixed(1) : '0.0';
  lastTxSummary = { s, margin, year, monthName, cat };
  renderTxSummary();

  txRowsCache = d.transactions || [];
  txPage = 1;
  renderTransactionsTable();
}

let lastTxSummary = null;
function renderTxSummary() {
  if (!lastTxSummary) return;
  updateDashPrivacyBtn();
  const { s, margin, year, monthName, cat } = lastTxSummary;
  const hidden = isDashHidden();
  document.getElementById('tx-summary-cards').innerHTML = [
    { l: 'Filtered Revenue', v: fmtVis(s.revenue), s: hidden ? 'Hidden' : (year === 'all' ? 'All selected years' : year + monthName), c: 'green' },
    { l: 'Filtered Expenses', v: fmtVis(s.expenses), s: hidden ? 'Hidden' : (cat === 'all' ? 'All categories' : 'Category: ' + cat), c: 'amber' },
    { l: 'Filtered Net', v: fmtVis(s.net), s: hidden ? 'Hidden' : ('Margin: ' + margin + '%'), c: s.net >= 0 ? 'blue' : 'red' },
    { l: 'Entries Shown', v: s.count, s: 'Use search or month/year to narrow', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');
}

async function submitTx() {
  const id = document.getElementById('tx-id').value;
  const res = await fetch(id ? ('/api/transactions/' + id) : '/api/transactions', {
    method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_date: document.getElementById('tx-date').value,
      type: document.getElementById('tx-type').value,
      category: document.getElementById('tx-cat').value,
      amount: Number(document.getElementById('tx-amt').value),
      description: document.getElementById('tx-desc').value,
      payment_source: document.getElementById('tx-source').value.trim() || 'other',
      client_id: document.getElementById('tx-client')?.value ? Number(document.getElementById('tx-client').value) : null,
      is_billable: document.getElementById('tx-billable').checked,
    })
  });
  closeModal('tx-modal');
  if (res.ok) { toast(id ? 'Transaction updated' : 'Transaction saved'); loadTransactions(); loadDashboard(); }
  else toast('Failed to save transaction', false);
}

let clientsCache = {};
let clientsList = [];

async function loadClients() {
  const d = await fetch('/api/clients').then(r => r.json());
  clientsList = d.clients || [];
  clientsCache = {};
  for (const c of clientsList) clientsCache[c.id] = c;
  renderClientsTable();
}

function renderClientsTable() {
  const st = document.getElementById('cl-status-filter')?.value || 'all';
  const pay = document.getElementById('cl-pay-filter')?.value || 'all';
  const cad = document.getElementById('cl-cad-filter')?.value || 'all';
  const rows = clientsList.filter(c =>
    (st === 'all' || c.status === st) &&
    (pay === 'all' || c.payment_method === pay) &&
    (cad === 'all' || c.billing_cadence === cad)
  );
  const activeCnt = rows.filter(c => c.status === 'active').length;
  const openSum = rows.reduce((a, c) => a + Number(c.open_balance || 0), 0);
  const recSum = rows.reduce((a, c) => a + Number(c.recurring_amount || 0), 0);
  updateDashPrivacyBtn();
  const hiddenFigs = isDashHidden();
  document.getElementById('clients-summary-cards').innerHTML = [
    { l: 'Clients Shown', v: rows.length, s: activeCnt + ' active in selection', c: 'blue' },
    { l: 'Open Balances', v: hiddenFigs ? '••••••' : fmt(openSum), s: hiddenFigs ? 'Hidden' : 'Across filtered clients', c: openSum > 0 ? 'amber' : 'green' },
    { l: 'Recurring Cycle Sum', v: hiddenFigs ? '••••••' : fmt(recSum), s: hiddenFigs ? 'Hidden' : 'Per billing cadence', c: 'green' },
    { l: 'Vault Accounts', v: rows.reduce((a, c) => a + Number(c.secret_count || 0), 0), s: 'Encrypted credentials linked', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  const sortedRows = [...rows].sort((a, b) => {
    const ai = (a.status === 'archived' || a.status === 'inactive') ? 1 : 0;
    const bi = (b.status === 'archived' || b.status === 'inactive') ? 1 : 0;
    return ai - bi;
  });

  const activeRows = sortedRows.filter(c => !(c.status === 'archived' || c.status === 'inactive'));
  const inactiveRows = sortedRows.filter(c => (c.status === 'archived' || c.status === 'inactive'));
  const renderClientRow = (c) => {
    const isInact = c.status === 'archived' || c.status === 'inactive';
    return '<tr class="' + (isInact ? 'row-inactive' : '') + '" style="cursor:pointer" title="Open ' + esc(c.name) + ' overview" onclick="openClientOverview(' + c.id + ')">' +
      '<td><strong style="color:var(--accent)">' + esc(c.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(c.platform || '') + '</div></td>' +
      '<td><span class="badge b-' + esc(c.status) + '">' + esc(fmtLabel(c.status)) + '</span></td>' +
      '<td>' + esc(c.billing_email || '—') + '</td><td>' + esc(fmtLabel(c.payment_method)) + '</td><td>' + esc(fmtLabel(c.billing_cadence)) + '</td>' +
      '<td>' + (CAN_VIEW_FINANCE && c.invoice_count ? ('<button class="btn btn-sm btn-ghost" onclick="event.stopPropagation();viewClientInvoices(' + c.id + ')">' + c.invoice_count + ' inv</button>') : esc(String(c.invoice_count || 0))) + '</td>' +
      '<td>' + (hiddenFigs ? '••••••' : fmt(c.open_balance)) + '</td>' +
      '<td>' + (CAN_VIEW_VAULT ? (c.secret_count ? ('<button class="btn btn-sm btn-ghost" onclick="event.stopPropagation();openClientVault(' + c.id + ')">' + c.secret_count + ' account' + (c.secret_count === 1 ? '' : 's') + '</button>') : (IS_ADMIN ? '<button class="btn btn-sm btn-ghost" onclick="event.stopPropagation();openClientVault(' + c.id + ')">+ Add</button>' : '<span style="color:var(--muted)">—</span>')) : '<span style="color:var(--muted)">Restricted</span>') + '</td>' +
      '<td onclick="event.stopPropagation()"><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' +
      '<button class="btn btn-sm" onclick="openClientOverview(' + c.id + ')" title="Open full Project / Client Overview page">Overview</button>' +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="viewClientInvoices(' + c.id + ')" title="View all historical invoices for this project">Invoices</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm ' + (isInact ? 'btn-ghost' : 'btn-green') + '" onclick="openNewInvoiceModal(' + c.id + ')" title="Create new invoice for this project">+ Invoice</button>' : '') +
      '<button class="btn btn-sm btn-ghost" onclick="openClientNotes(' + c.id + ')">Notes' + (c.note_count ? ' (' + c.note_count + ')' : '') + '</button>' +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="openClientModal(' + c.id + ')">Edit</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteClient(' + c.id + ')">Delete</button>' : '') +
      '</div></td></tr>';
  };
  const dividerHtml = (activeRows.length > 0 && inactiveRows.length > 0)
    ? '<tr class="row-section-divider"><td colspan="9">Archived / Inactive (' + inactiveRows.length + ')</td></tr>'
    : '';
  document.getElementById('clients-body').innerHTML = (activeRows.map(renderClientRow).join('') + dividerHtml + inactiveRows.map(renderClientRow).join('')) || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:20px;">No clients match these filters.</td></tr>';
}

function viewClientInvoices(clientId) {
  pendingInvClientId = clientId;
  const yrSel = document.getElementById('inv-year-filter');
  if (yrSel) {
    yrSel.value = 'all';
    yrSel.dataset.qsApplied = '1';
    yrSel.dataset.cliQsApplied = '1';
  }
  const mSel = document.getElementById('inv-month-filter');
  if (mSel) mSel.value = 'all';
  const sSel = document.getElementById('inv-status-filter');
  if (sSel) sSel.value = 'all';
  if (isStandaloneOrigin()) {
    history.pushState({ tab: 'invoices' }, '', '/invoices?client_id=' + encodeURIComponent(clientId) + '&year=all');
  }
  showTab('invoices', null, false);
}

async function deleteClient(id) {
  const c = clientsCache[id];
  if (!confirm('Delete project "' + (c ? c.name : ('#' + id)) + '"? Projects with existing invoices cannot be deleted (archive them instead).')) return;
  const res = await fetch('/api/clients/' + id, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (res.ok) { toast('Project deleted'); loadClients(); loadDashboard(); }
  else toast(d.error || 'Could not delete project', false);
}

async function openClientNotes(clientId) {
  const c = clientsCache[clientId];
  document.getElementById('cn-client-id').value = clientId;
  document.getElementById('cn-modal-title').textContent = (c ? c.name : 'Project') + ' — Conversations & Notes';
  document.getElementById('cn-input').value = '';
  document.getElementById('cn-list').innerHTML = '<div style="color:var(--muted);font-size:12px">Loading notes...</div>';
  document.getElementById('client-notes-modal').classList.add('open');
  await refreshClientNotes(clientId);
}

async function refreshClientNotes(clientId) {
  const d = await fetch('/api/clients/' + clientId + '/notes').then(r => r.json());
  const notes = d.notes || [];
  document.getElementById('cn-list').innerHTML = notes.map(n =>
    '<div style="padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;font-size:11.5px;color:var(--muted)">' +
        '<span><strong style="color:var(--text)">' + esc(n.author) + '</strong> (' + esc(n.author_role) + ') · ' + esc(n.created_at) + ' UTC</span>' +
        (CAN_VIEW_FINANCE ? '<button type="button" class="btn btn-sm btn-ghost" style="padding:2px 6px;font-size:11px;color:var(--red)" onclick="deleteClientNote(' + clientId + ',' + n.id + ')">Delete</button>' : '') +
      '</div>' +
      '<div style="font-size:13px;white-space:pre-wrap;line-height:1.45">' + esc(n.body) + '</div>' +
    '</div>'
  ).join('') || '<div style="color:var(--muted);font-size:12.5px;padding:12px;text-align:center">No project notes yet. Post the first update above!</div>';
}

async function submitClientNote() {
  const clientId = document.getElementById('cn-client-id').value;
  const body = document.getElementById('cn-input').value.trim();
  if (!body) { toast('Enter a message first', false); return; }
  const res = await fetch('/api/clients/' + clientId + '/notes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (res.ok) {
    document.getElementById('cn-input').value = '';
    toast('Note posted');
    await refreshClientNotes(clientId);
    loadClients();
  } else {
    toast('Failed to post note', false);
  }
}

async function deleteClientNote(clientId, noteId) {
  if (!confirm('Delete this note?')) return;
  await fetch('/api/clients/' + clientId + '/notes/' + noteId, { method: 'DELETE' });
  await refreshClientNotes(clientId);
  loadClients();
}

function openClientModal(id) {
  const c = id ? clientsCache[id] : null;
  document.getElementById('client-modal-title').textContent = c ? 'Edit Project / Client' : 'Add Project / Client';
  document.getElementById('cl-id').value = c ? c.id : '';
  document.getElementById('cl-name').value = c ? c.name : '';
  document.getElementById('cl-status').value = c ? (c.status || 'active') : 'active';
  document.getElementById('cl-email').value = c ? (c.billing_email || '') : '';
  document.getElementById('cl-cc').value = c ? (c.billing_cc || '') : '';
  document.getElementById('cl-pay').value = c ? (c.payment_method || 'ach') : 'ach';
  document.getElementById('cl-cadence').value = c ? (c.billing_cadence || 'ad_hoc') : 'ad_hoc';
  document.getElementById('cl-amt').value = c ? (c.recurring_amount || 0) : '';
  document.getElementById('cl-next').value = c && c.next_billing_date ? c.next_billing_date.slice(0, 10) : '';
  document.getElementById('cl-platform').value = c ? (c.platform || '') : '';
  document.getElementById('cl-notes').value = c ? (c.notes || '') : '';
  document.getElementById('client-modal').classList.add('open');
}

async function submitClient() {
  const id = document.getElementById('cl-id').value;
  const name = document.getElementById('cl-name').value.trim();
  if (!name) { toast('Project / Client name is required', false); return; }
  const payload = {
    name,
    status: document.getElementById('cl-status').value,
    billing_email: document.getElementById('cl-email').value.trim(),
    billing_cc: document.getElementById('cl-cc').value.trim(),
    payment_method: document.getElementById('cl-pay').value,
    billing_cadence: document.getElementById('cl-cadence').value,
    recurring_amount: Number(document.getElementById('cl-amt').value || 0),
    next_billing_date: document.getElementById('cl-next').value || null,
    platform: document.getElementById('cl-platform').value.trim(),
    notes: document.getElementById('cl-notes').value.trim(),
  };
  const res = await fetch(id ? ('/api/clients/' + id) : '/api/clients', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  closeModal('client-modal');
  if (res.ok) { toast(id ? 'Project / Client updated!' : 'Project / Client added!'); loadClients(); loadDashboard(); }
  else toast('Failed to save project / client', false);
}

let sitesList = [];

async function loadSites() {
  const d = await fetch('/api/sites').then(r => r.json());
  sitesList = d.sites || [];
  siteCustomGroups = d.customGroups || [];
  const cliSel = document.getElementById('sites-client-filter');
  const curCli = cliSel?.value || 'all';
  const cliNames = [...new Set(sitesList.map(s => s.client_name || 'BDG / Misc'))].sort();
  if (cliSel) {
    cliSel.innerHTML = '<option value="all">All Clients</option>' +
      cliNames.map(n => '<option value="' + esc(n) + '"' + (curCli === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  }
  renderSitesTable();
}

let siteCustomGroups = [];
let siteExpandedGroups = new Set();

function isSiteRowInactive(s) {
  const cs = String(s.client_status || '').toLowerCase();
  return Boolean(Number(s.is_inactive || 0)) || cs === 'archived' || cs === 'inactive';
}

function toggleSiteGroup(key) {
  if (siteExpandedGroups.has(key)) siteExpandedGroups.delete(key);
  else siteExpandedGroups.add(key);
  renderSitesTable();
}

function toggleAllSiteGroups(expand) {
  if (!expand) siteExpandedGroups.clear();
  else {
    sitesList.forEach(s => siteExpandedGroups.add(s.client_name || s.group_name || 'BDG / Misc'));
    siteCustomGroups.forEach(cg => { if (cg.name) siteExpandedGroups.add(cg.name); });
  }
  renderSitesTable();
}

async function createSiteGroupPrompt() {
  const name = prompt('Enter new Sites & SSL group name:');
  if (!name || !name.trim()) return;
  const res = await fetch('/api/sites/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim(), inactive: false }),
  });
  const d = await res.json();
  if (!res.ok) return toast(d.error || 'Could not create group', false);
  siteExpandedGroups.add(d.name);
  toast('Created Sites group: ' + d.name);
  await loadSites();
}

async function toggleSiteGroupStatus(groupKey, nextInactive) {
  const res = await fetch('/api/sites/group-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groupKey, inactive: Boolean(nextInactive) }),
  });
  const d = await res.json();
  if (!res.ok) return toast(d.error || 'Could not update group status', false);
  toast(groupKey + ' marked ' + (d.inactive ? 'Inactive' : 'Active'));
  await loadSites();
}

async function removeSiteGroup(groupKey, count) {
  const cnt = Number(count || 0);
  const msg = cnt > 0
    ? 'Remove group "' + groupKey + '" AND delete its ' + cnt + ' site(s) from the registry?'
    : 'Remove empty group "' + groupKey + '"?';
  if (!confirm(msg)) return;
  const res = await fetch('/api/sites/groups', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groupKey, deleteSites: cnt > 0 }),
  });
  const d = await res.json();
  if (!res.ok) return toast(d.error || 'Could not remove group', false);
  siteExpandedGroups.delete(groupKey);
  toast('Removed group "' + groupKey + '"');
  await loadSites();
}

function renderSiteGroupCard(g, autoExpand) {
  const isOpen = autoExpand || siteExpandedGroups.has(g.title);
  const trs = g.items.map(s =>
    '<tr><td><a href="https://' + esc(s.domain) + '" target="_blank" rel="noopener noreferrer" style="color:var(--text);text-decoration:none;font-weight:700">' + esc(s.domain) + ' &#8599;</a></td>' +
    '<td>' + esc(s.host_provider) + '</td><td>' + esc(s.registrar) + '</td>' +
    '<td><span class="badge b-' + esc(s.cdn_provider) + '">' + esc(fmtLabel(s.cdn_provider)) + '</span></td>' +
    '<td>' + esc(fmtLabel(s.ssl_provider)) + '</td><td><span class="badge b-' + esc(s.uptime_status) + '">' + esc(fmtLabel(s.uptime_status)) + '</span></td>' +
    '<td>' + (CAN_VIEW_VAULT ? (s.secret_count ? ('<button class="btn btn-sm btn-ghost" data-domain="' + esc(s.domain) + '" onclick="openDomainVault(this.dataset.domain)">' + s.secret_count + ' account' + (s.secret_count === 1 ? '' : 's') + '</button>') : (IS_ADMIN ? '<button class="btn btn-sm btn-ghost" data-domain="' + esc(s.domain) + '" onclick="openDomainVault(this.dataset.domain)">+ Add</button>' : '<span style="color:var(--muted)">—</span>')) : '<span style="color:var(--muted)">Restricted</span>') + '</td>' +
    '<td><div style="display:flex;gap:6px;white-space:nowrap;align-items:center">' +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="openSiteModal(' + s.id + ')">Edit</button><button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteSite(' + s.id + ', this.dataset.domain)" data-domain="' + esc(s.domain) + '">Delete</button>' : '<span style="color:var(--muted)">—</span>') +
    '</div></td></tr>'
  ).join('');
  return '<div class="card' + (g.inactive ? ' vault-card-inactive' : '') + '" style="overflow-x:auto;padding:12px 16px">' +
    '<div data-skey="' + esc(g.title) + '" onclick="toggleSiteGroup(this.dataset.skey)" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;user-select:none;' + (isOpen ? 'margin-bottom:10px' : '') + '">' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<span style="font-size:12px;color:var(--muted);width:14px;display:inline-block">' + (isOpen ? '&#9662;' : '&#9656;') + '</span>' +
        '<strong style="font-size:15px">' + esc(g.title) + '</strong>' +
        '<span class="badge b-archived">' + g.items.length + ' site' + (g.items.length === 1 ? '' : 's') + '</span>' +
        (g.inactive ? '<span class="badge b-inactive">Inactive</span>' : '') +
      '</div>' +
      (CAN_VIEW_FINANCE ? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
        '<button class="btn btn-sm btn-ghost" data-skey="' + esc(g.title) + '" data-next="' + (g.inactive ? '0' : '1') + '" onclick="event.stopPropagation();toggleSiteGroupStatus(this.dataset.skey, this.dataset.next === &apos;1&apos;)">' + (g.inactive ? 'Mark Active' : 'Mark Inactive') + '</button>' +
        '<button class="btn btn-sm btn-ghost" onclick="event.stopPropagation();openSiteModal()">+ Add Site</button>' +
        '<button class="btn btn-sm btn-ghost" style="color:var(--red)" data-skey="' + esc(g.title) + '" data-cnt="' + g.items.length + '" onclick="event.stopPropagation();removeSiteGroup(this.dataset.skey, this.dataset.cnt)">Remove</button>' +
      '</div>' : '') +
    '</div>' +
    (isOpen ? (g.items.length ? '<table><thead><tr><th>Domain</th><th>Host</th><th>Registrar</th><th>CDN</th><th>SSL</th><th>Uptime</th><th>Secrets</th><th>Actions</th></tr></thead><tbody>' + trs + '</tbody></table>' : '<div style="font-size:12.5px;color:var(--muted);padding:6px 2px">No sites in this group yet. Click <strong>+ Add Site</strong> to add one.</div>') : '') +
  '</div>';
}

function renderSitesTable() {
  const up = document.getElementById('sites-uptime-filter')?.value || 'all';
  const cdn = document.getElementById('sites-cdn-filter')?.value || 'all';
  const cli = document.getElementById('sites-client-filter')?.value || 'all';
  const terms = (document.getElementById('sites-search')?.value || '').trim().toLowerCase().split(/\\s+/).filter(Boolean);
  const rows = sitesList.filter(s => {
    const gname = s.client_name || s.group_name || 'BDG / Misc';
    const okF = (up === 'all' || s.uptime_status === up) && (cdn === 'all' || (s.cdn_provider || 'none') === cdn) && (cli === 'all' || gname === cli);
    if (!okF) return false;
    if (!terms.length) return true;
    const hay = [s.domain, gname, s.host_provider, s.registrar, s.cdn_provider, s.ssl_provider, s.uptime_status].join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  });
  const upCnt = rows.filter(s => s.uptime_status === 'up').length;
  const downCnt = rows.filter(s => s.uptime_status === 'down').length;
  const cfCnt = rows.filter(s => s.cdn_provider === 'cloudflare').length;
  document.getElementById('sites-summary-cards').innerHTML = [
    { l: 'Sites Shown', v: rows.length, s: 'Filtered domains', c: 'blue' },
    { l: 'Online (Up)', v: upCnt, s: rows.length ? Math.round((upCnt / rows.length) * 100) + '% healthy' : '—', c: 'green' },
    { l: 'Down Alerts', v: downCnt, s: downCnt ? 'Needs inspection' : 'All clear', c: downCnt ? 'red' : 'green' },
    { l: 'Cloudflare CDN', v: cfCnt, s: 'Free edge SSL & caching', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  const groups = new Map();
  for (const s of rows) {
    const key = s.client_name || s.group_name || 'BDG / Misc';
    const inact = isSiteRowInactive(s);
    if (!groups.has(key)) groups.set(key, { title: key, inactive: inact, items: [] });
    else if (inact) groups.get(key).inactive = true;
    groups.get(key).items.push(s);
  }
  for (const cg of siteCustomGroups) {
    const cname = String(cg.name || '').trim();
    if (!cname || groups.has(cname)) continue;
    if (cli !== 'all' && cli !== cname) continue;
    if (terms.length && !terms.every(t => cname.toLowerCase().includes(t))) continue;
    groups.set(cname, { title: cname, inactive: Boolean(Number(cg.is_inactive || 0)), items: [] });
  }

  const wrap = document.getElementById('sites-groups');
  if (!wrap) return;
  if (groups.size === 0) {
    wrap.innerHTML = '<div class="card" style="text-align:center;color:var(--muted);padding:24px">No sites match these filters.</div>';
    return;
  }
  const autoExpand = terms.length > 0;
  const activeG = [];
  const inactiveG = [];
  for (const g of groups.values()) {
    if (g.inactive) inactiveG.push(g);
    else activeG.push(g);
  }
  let html = activeG.map(g => renderSiteGroupCard(g, autoExpand)).join('');
  if (inactiveG.length) {
    html += '<div style="margin-top:12px;padding-top:12px;border-top:1px dashed var(--border);display:flex;flex-direction:column;gap:10px">' +
      '<div style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)">Inactive Clients &amp; Groups (' + inactiveG.length + ')</div>' +
      inactiveG.map(g => renderSiteGroupCard(g, autoExpand)).join('') +
    '</div>';
  }
  wrap.innerHTML = html;
}

async function openSiteModal(id) {
  const s = id ? sitesList.find(x => x.id === id) : null;
  const cliRes = await fetch('/api/clients').then(r => r.json());
  const sel = document.getElementById('st-client');
  sel.innerHTML = '<option value="">BDG / Misc</option>' +
    (cliRes.clients || []).map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  document.getElementById('site-modal-title').textContent = s ? 'Edit Site / Domain' : 'Add Site / Domain';
  document.getElementById('st-id').value = s ? s.id : '';
  document.getElementById('st-domain').value = s ? (s.domain || '') : '';
  sel.value = s && s.client_id ? String(s.client_id) : '';
  document.getElementById('st-host').value = s ? (s.host_provider || 'namecheap_cpanel') : 'namecheap_cpanel';
  document.getElementById('st-reg').value = s ? (s.registrar || 'namecheap') : 'namecheap';
  document.getElementById('st-cdn').value = s ? (s.cdn_provider || 'none') : 'cloudflare';
  document.getElementById('st-ssl').value = s ? (s.ssl_provider || 'cloudflare') : 'cloudflare';
  document.getElementById('st-uptime').value = s ? (s.uptime_status || 'up') : 'up';
  document.getElementById('st-notes').value = s ? (s.notes || '') : '';
  document.getElementById('site-modal').classList.add('open');
}

async function submitSite() {
  const id = document.getElementById('st-id').value;
  const domain = document.getElementById('st-domain').value.trim();
  if (!domain) { toast('Domain is required', false); return; }
  const res = await fetch(id ? ('/api/sites/' + id) : '/api/sites', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      domain,
      client_id: document.getElementById('st-client').value ? Number(document.getElementById('st-client').value) : null,
      host_provider: document.getElementById('st-host').value.trim(),
      registrar: document.getElementById('st-reg').value.trim(),
      cdn_provider: document.getElementById('st-cdn').value,
      ssl_provider: document.getElementById('st-ssl').value.trim(),
      uptime_status: document.getElementById('st-uptime').value,
      notes: document.getElementById('st-notes').value.trim(),
    }),
  });
  closeModal('site-modal');
  if (res.ok) { toast(id ? 'Site updated!' : 'Site added!'); loadSites(); loadDashboard(); }
  else toast('Failed to save site', false);
}

async function deleteSite(id, domain) {
  if (!confirm('Remove "' + domain + '" from Sites Registry?')) return;
  const res = await fetch('/api/sites/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Site removed'); loadSites(); loadDashboard(); }
  else toast('Failed to remove site', false);
}

let vaultCache = {};
let vaultRows = [];
let vaultClients = [];
let vaultTimer = null;
let pendingVaultDomain = null;
let pendingVaultClient = null;
const vaultRevealTimers = {};
const vaultTotpTimers = {};

function openDomainVault(domain) {
  pendingVaultDomain = domain;
  pendingVaultClient = null;
  document.getElementById('vault-group-by').value = 'domain';
  showTab('vault', null, true);
}

function openClientVault(clientId) {
  pendingVaultClient = String(clientId);
  pendingVaultDomain = null;
  const vs = document.getElementById('vault-search'); if (vs) vs.value = '';
  const vc = document.getElementById('vault-cat-filter'); if (vc) vc.value = 'all';
  const vb = document.getElementById('vault-billing-filter'); if (vb) vb.value = 'all';
  const vd = document.getElementById('vault-domain-filter'); if (vd) vd.value = 'all';
  document.getElementById('vault-group-by').value = 'client';
  showTab('vault', null, true);
}

function debounceVault() {
  clearTimeout(vaultTimer);
  vaultTimer = setTimeout(loadVault, 220);
}

const VAULT_CAT_LABELS = {
  cms: 'CMS / Admin', hosting: 'Hosting', email: 'Email', cdn: 'DNS / CDN',
  ftp: 'FTP', registrar: 'Registrar', plugin: 'Plugin / SaaS', other: 'Other',
};

async function loadVault() {
  const domSel = document.getElementById('vault-domain-filter');
  const cliSel = document.getElementById('vault-client-filter');
  if (pendingVaultDomain) {
    if (![...domSel.options].some(o => o.value === pendingVaultDomain)) {
      const opt = document.createElement('option');
      opt.value = pendingVaultDomain;
      opt.textContent = pendingVaultDomain;
      domSel.appendChild(opt);
    }
    domSel.value = pendingVaultDomain;
    cliSel.value = 'all';
    pendingVaultDomain = null;
  }
  if (pendingVaultClient) {
    if (![...cliSel.options].some(o => o.value === pendingVaultClient)) {
      const opt = document.createElement('option');
      opt.value = pendingVaultClient;
      opt.textContent = 'Client #' + pendingVaultClient;
      cliSel.appendChild(opt);
    }
    cliSel.value = pendingVaultClient;
    domSel.value = 'all';
    pendingVaultClient = null;
  }
  const domain = domSel.value || 'all';
  const clientId = cliSel.value || 'all';
  const cat = document.getElementById('vault-cat-filter').value || 'all';
  const billing = document.getElementById('vault-billing-filter')?.value || 'all';
  const url = '/api/vault?domain=' + encodeURIComponent(domain) + '&client_id=' + encodeURIComponent(clientId) + '&category=' + encodeURIComponent(cat) + '&billing=' + encodeURIComponent(billing);
  const d = await fetch(url).then(r => r.json());
  await ensureTxClientsLoaded();

  const curDom = domSel.value || 'all';
  const allDoms = d.domains || [];
  domSel.innerHTML = '<option value="all">All Domains (' + allDoms.length + ')</option>' +
    allDoms.map(x => '<option value="' + esc(x.domain) + '"' + (curDom === x.domain ? ' selected' : '') + '>' + esc(x.domain) + ' (' + x.cnt + ')</option>').join('');
  if (curDom !== 'all' && ![...domSel.options].some(o => o.value === curDom)) {
    const opt = document.createElement('option');
    opt.value = curDom; opt.textContent = curDom; opt.selected = true;
    domSel.appendChild(opt);
  }

  vaultClients = d.clients || [];
  const curCli = cliSel.value || 'all';
  cliSel.innerHTML = '<option value="all">All Clients</option><option value="unassigned"' + (curCli === 'unassigned' ? ' selected' : '') + '>BDG / Internal</option>' +
    vaultClients.map(cl => '<option value="' + cl.id + '"' + (curCli === String(cl.id) ? ' selected' : '') + '>' + esc(cl.name) + ' (' + (cl.secret_count || 0) + ')</option>').join('');

  const modalCli = document.getElementById('vl-client');
  modalCli.innerHTML = '<option value="">BDG / Internal / Unlinked</option>' +
    vaultClients.map(cl => '<option value="' + cl.id + '">' + esc(cl.name) + '</option>').join('');

  const dl = document.getElementById('vault-domain-list');
  const uniqSites = [...new Set(['client-wide', ...(d.knownSites || []).map(s => s.domain), ...allDoms.map(x => x.domain)])].sort();
  dl.innerHTML = uniqSites.map(dm => '<option value="' + esc(dm) + '"></option>').join('');

  vaultRows = d.secrets || [];
  vaultCustomGroups = d.customGroups || [];
  vaultCache = {};
  let withPw = 0, withTotp = 0, withBackup = 0, monitoredCnt = 0, healthyBilling = 0, warnBilling = 0, critBilling = 0;
  for (const r of vaultRows) {
    vaultCache[r.id] = r;
    if (r.has_password) withPw++;
    if (r.has_totp) withTotp++;
    if (r.has_backup_codes) withBackup++;
    if (r.billing_monitored) {
      monitoredCnt++;
      const st = r.payment_health?.status;
      if (st === 'ok') healthyBilling++;
      else if (st === 'expiring_soon') warnBilling++;
      else critBilling++;
    }
  }

  const billColor = critBilling > 0 ? 'red' : (warnBilling > 0 ? 'amber' : 'green');
  const billVal = monitoredCnt > 0 ? (healthyBilling + '/' + monitoredCnt + ' OK') : (d.encrypted ? 'AES-256' : 'Unset');
  const billSub = monitoredCnt > 0
    ? ((critBilling + warnBilling) > 0
        ? (critBilling + ' missing/expired · ' + warnBilling + ' ≤2mo')
        : 'All monitored accounts >2mo valid')
    : 'AES-GCM · 15s auto-hide';

  document.getElementById('vault-kpi-cards').innerHTML = [
    { l: 'Protected Domains', v: allDoms.length, s: vaultClients.length + ' linked clients', c: 'blue' },
    { l: 'Saved Accounts', v: vaultRows.length, s: withPw + ' encrypted passwords', c: 'green' },
    { l: 'Live 2FA Seeds', v: withTotp, s: withBackup + ' with backup codes · RFC 6238', c: 'amber' },
    { l: monitoredCnt > 0 ? 'Billing Cards Health' : 'Encryption at Rest', v: billVal, s: billSub, c: monitoredCnt > 0 ? billColor : (d.encrypted ? 'green' : 'red') },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  renderVaultGroups();
}

function formatPaymentHealthHtml(it) {
  const ph = it.payment_health;
  if (!ph || (!it.billing_monitored && (!ph.cards || ph.cards.length === 0))) return '';
  if (ph.status === 'unverified') {
    return '<span class="badge b-unpaid" title="Monitored registrar/hosting account needs payment card verification">Card Verify Needed</span>';
  }
  if (ph.status === 'expired') {
    return '<span class="badge b-unpaid" title="All saved cards on this monitored account are expired">All Cards Expired (' + ph.total_cards + ')</span>';
  }
  const valid = (ph.cards || []).filter(c => c.status !== 'expired');
  const lead = valid.find(c => c.is_primary) || valid[0];
  if (!lead) return '';
  const cardTxt = esc(lead.brand) + (lead.last4 ? ' ••' + esc(lead.last4) : '') + (lead.expires_on ? ' (' + esc(lead.expires_on) + ')' : '');
  const extra = valid.length > 1 ? ' +' + (valid.length - 1) : '';
  if (ph.status === 'expiring_soon') {
    return '<span class="badge b-sent" title="All valid forms of payment expire within 2 months (' + (ph.max_days_remaining ?? '?') + 'd left)">Exp &le;2mo: ' + cardTxt + extra + '</span>';
  }
  return '<span class="badge b-up" title="' + valid.length + ' valid payment method(s)' + (ph.expired_card_count > 0 ? ', ' + ph.expired_card_count + ' old expired on file' : '') + (it.payment_verified_at ? ' · verified ' + esc(it.payment_verified_at) : '') + '">' + cardTxt + extra + '</span>';
}

let vaultCustomGroups = [];
let vaultExpandedGroups = new Set();

function isVaultRowInactive(r) {
  const cs = String(r.client_status || '').toLowerCase();
  return Boolean(Number(r.is_inactive || 0)) || cs === 'archived' || cs === 'inactive';
}

async function createVaultGroupPrompt() {
  const name = prompt('Enter new Secret Vault group name:');
  if (!name || !name.trim()) return;
  try {
    const res = await fetch('/api/vault/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), inactive: false }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not create group', false);
    vaultExpandedGroups.add(d.name);
    toast('Created Vault group: ' + d.name);
    await loadVault();
  } catch (err) {
    toast('Error creating group: ' + err, false);
  }
}

async function removeVaultGroup(groupKey, mode, count) {
  const cnt = Number(count || 0);
  const msg = cnt > 0
    ? 'Remove group "' + groupKey + '" AND permanently delete its ' + cnt + ' saved account(s)? This cannot be undone.'
    : 'Remove empty group "' + groupKey + '"?';
  if (!confirm(msg)) return;
  try {
    const res = await fetch('/api/vault/groups', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupKey, mode, deleteAccounts: cnt > 0 }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not remove group', false);
    vaultExpandedGroups.delete(groupKey);
    toast('Removed group "' + groupKey + '"' + (d.deletedAccounts ? ' (' + d.deletedAccounts + ' account(s) deleted)' : ''));
    await loadVault();
  } catch (err) {
    toast('Error removing group: ' + err, false);
  }
}

async function toggleVaultGroupStatus(groupKey, mode, nextInactive) {
  try {
    const res = await fetch('/api/vault/group-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupKey, mode, inactive: Boolean(nextInactive) }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not update group status', false);
    toast(groupKey + ' marked ' + (d.inactive ? 'Inactive' : 'Active') + ' (' + (d.updated || 0) + ' account(s))');
    await loadVault();
  } catch (err) {
    toast('Error updating group status: ' + err, false);
  }
}

function toggleVaultGroup(key) {
  if (vaultExpandedGroups.has(key)) vaultExpandedGroups.delete(key);
  else vaultExpandedGroups.add(key);
  renderVaultGroups();
}

function toggleAllVaultGroups(expand) {
  if (!expand) {
    vaultExpandedGroups.clear();
  } else {
    const mode = document.getElementById('vault-group-by').value || 'domain';
    vaultRows.forEach(r => {
      const key = mode === 'client' ? (r.client_name || r.customer_group || 'BDG / Internal') : r.domain;
      vaultExpandedGroups.add(key);
    });
  }
  renderVaultGroups();
}

function renderVaultGroupCard(g, mode, autoExpand) {
  const isOpen = autoExpand || vaultExpandedGroups.has(g.title);
  const trs = g.items.map(it => {
    const linkHref = safeUrl(it.login_url);
    const linkHtml = linkHref
      ? ' <a href="' + esc(linkHref) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:none;font-size:11px">&#8599;</a>'
      : (it.login_url ? '<div style="font-size:11px;color:var(--muted)">' + esc(it.login_url) + '</div>' : '');
    const domTag = mode === 'client'
      ? '<div style="font-size:11px;color:var(--muted)">' + esc(it.domain === 'client-wide' ? 'Client-wide / Unmanaged portal' : it.domain) + '</div>'
      : '';
    const userCell = it.username
      ? '<code style="font-size:12px">' + esc(it.username) + '</code> <button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-size:11px" data-val="' + esc(it.username) + '" onclick="copyText(this.dataset.val, \\'Username\\')">Copy</button>'
      : '<span style="color:var(--muted)">—</span>';
    const canRev = it.can_reveal !== false;
    const lockTip = esc(it.access_denied_reason || 'Restricted: You are not assigned to this client. Ask Admin to add it under Clients Managed.');
    const pwCell = it.has_password
      ? (canRev
          ? '<span id="vpw-' + it.id + '" style="font-family:ui-monospace,monospace;letter-spacing:.1em;color:var(--muted)">••••••••</span> ' +
            '<button class="btn btn-sm btn-ghost" id="vrev-' + it.id + '" style="padding:2px 7px;font-size:11px" onclick="toggleReveal(' + it.id + ')">Reveal</button> ' +
            '<button class="btn btn-sm btn-ghost" style="padding:2px 7px;font-size:11px" onclick="copyVaultPassword(' + it.id + ')">Copy</button>'
          : '<span class="badge b-unpaid tip tip-c" data-tip="' + lockTip + '" title="' + lockTip + '" style="cursor:not-allowed">Locked (Not Assigned)</span>')
      : '<span style="color:var(--muted)">—</span>';
    const secParts = [];
    if (it.has_totp) {
      secParts.push(canRev
        ? '<span id="vtotp-' + it.id + '" style="display:inline-flex;align-items:center;gap:4px"><button class="btn btn-sm btn-green" style="padding:2px 8px;font-size:11px" onclick="showTotpCode(' + it.id + ')">2FA Code</button></span>'
        : '<span class="badge b-archived" title="' + lockTip + '" style="cursor:not-allowed">2FA Locked</span>');
    }
    if (it.has_backup_codes) {
      secParts.push(canRev
        ? '<button class="btn btn-sm btn-ghost" style="padding:2px 7px;font-size:11px" onclick="revealVaultBackup(' + it.id + ')">Backup Codes</button>'
        : '<span class="badge b-archived" title="' + lockTip + '" style="cursor:not-allowed">Codes Locked</span>');
    }
    const payHtml = formatPaymentHealthHtml(it);
    if (payHtml) secParts.push(payHtml);
    if (it.twofa_hint) secParts.push('<span class="badge b-invoiced">' + esc(it.twofa_hint) + '</span>');
    if (it.has_notes) secParts.push(canRev
      ? '<button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-size:11px" onclick="revealVaultNotes(' + it.id + ')">Notes</button>'
      : '<span class="badge b-archived" title="' + lockTip + '" style="cursor:not-allowed">Notes Locked</span>');
    return '<tr>' +
      '<td><strong>' + esc(it.account_label) + '</strong>' + linkHtml + domTag + '</td>' +
      '<td><span class="badge b-closed">' + esc(VAULT_CAT_LABELS[it.category] || it.category) + '</span></td>' +
      '<td>' + userCell + '</td>' +
      '<td style="white-space:nowrap">' + pwCell + '</td>' +
      '<td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' + (secParts.join('') || '<span style="color:var(--muted)">—</span>') + '</div></td>' +
      (CAN_VIEW_VAULT ? '<td style="white-space:nowrap"><div style="display:flex;gap:6px;align-items:center">' +
        (canRev ? '<button class="btn btn-sm btn-ghost" onclick="openVaultModal(' + it.id + ')">Edit</button>' : '<button class="btn btn-sm btn-ghost" disabled title="' + lockTip + '" style="opacity:.45;cursor:not-allowed">Edit</button>') +
        (IS_ADMIN ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteVaultSecret(' + it.id + ')">Delete</button>' : '') +
      '</div></td>' : '') + '</tr>';
  }).join('');

  return '<div class="card' + (g.inactive ? ' vault-card-inactive' : '') + '" style="overflow-x:auto;padding:12px 16px">' +
    '<div data-vkey="' + esc(g.title) + '" onclick="toggleVaultGroup(this.dataset.vkey)" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;user-select:none;' + (isOpen ? 'margin-bottom:10px' : '') + '">' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<span style="font-size:12px;color:var(--muted);width:14px;display:inline-block">' + (isOpen ? '&#9662;' : '&#9656;') + '</span>' +
        '<strong style="font-size:15px">' + esc(g.title) + '</strong>' +
        (g.sub ? ' <span style="font-size:12px;color:var(--muted)">· ' + esc(g.sub) + '</span>' : '') +
        ' <span class="badge b-archived">' + g.items.length + ' account' + (g.items.length === 1 ? '' : 's') + '</span>' +
        (g.inactive ? ' <span class="badge b-inactive">Inactive</span>' : '') +
      '</div>' +
      (CAN_VIEW_VAULT ? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
        '<button class="btn btn-sm btn-ghost" data-vkey="' + esc(g.title) + '" data-mode="' + esc(mode) + '" data-next="' + (g.inactive ? '0' : '1') + '" onclick="event.stopPropagation();toggleVaultGroupStatus(this.dataset.vkey, this.dataset.mode, this.dataset.next === \\'1\\')">' + (g.inactive ? 'Mark Active' : 'Mark Inactive') + '</button>' +
        '<button class="btn btn-sm btn-ghost" data-domain="' + esc(g.presetDomain) + '" data-customer="' + esc(g.presetCustomer) + '" data-client="' + esc(String(g.presetClientId || '')) + '" onclick="event.stopPropagation();openVaultModal(null, this.dataset.domain, this.dataset.customer, this.dataset.client)">+ Add Account</button>' +
        (IS_ADMIN ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" data-vkey="' + esc(g.title) + '" data-mode="' + esc(mode) + '" data-cnt="' + g.items.length + '" onclick="event.stopPropagation();removeVaultGroup(this.dataset.vkey, this.dataset.mode, this.dataset.cnt)">Remove</button>' : '') +
      '</div>' : '') +
    '</div>' +
    (isOpen ? (g.items.length ? '<table><thead><tr><th>Account</th><th>Type</th><th>Username</th><th>Password</th><th>2FA &amp; Notes</th>' + (CAN_VIEW_VAULT ? '<th>Actions</th>' : '') + '</tr></thead><tbody>' + trs + '</tbody></table>' : '<div style="font-size:12.5px;color:var(--muted);padding:6px 2px">No accounts in this group yet. Click <strong>+ Add Account</strong> to add one.</div>') : '') +
  '</div>';
}

function renderVaultGroups() {
  const mode = document.getElementById('vault-group-by').value || 'domain';
  const terms = (document.getElementById('vault-search')?.value || '').trim().toLowerCase().split(/\\s+/).filter(Boolean);
  const filteredRows = terms.length
    ? vaultRows.filter(r => {
        const cardHay = (r.payment_cards || []).map(c => [c.brand, c.last4, c.label, c.exp_month && c.exp_year ? (String(c.exp_month).padStart(2, '0') + '/' + c.exp_year) : ''].join(' ')).join(' ');
        const hay = [r.domain, r.client_name, r.customer_group, r.account_label, r.category, VAULT_CAT_LABELS[r.category], r.username, r.login_url, r.twofa_hint, r.has_totp ? '2fa totp authenticator' : '', r.has_backup_codes ? 'backup recovery' : '', r.billing_monitored ? 'billing monitored payment' : '', r.payment_health?.status || '', cardHay].join(' ').toLowerCase();
        return terms.every(t => hay.includes(t));
      })
    : vaultRows;
  const groups = new Map();
  for (const r of filteredRows) {
    const key = mode === 'client' ? (r.client_name || r.customer_group || 'BDG / Internal') : r.domain;
    const isInactive = isVaultRowInactive(r);
    if (!groups.has(key)) {
      groups.set(key, {
        title: key,
        sub: mode === 'client' ? (r.client_id ? 'Client / Project' : 'Internal / Unlinked') : (r.client_name || r.customer_group || ''),
        presetDomain: mode === 'domain' ? r.domain : '',
        presetClientId: mode === 'client' ? (r.client_id || '') : (r.client_id || ''),
        presetCustomer: r.client_name || r.customer_group || '',
        inactive: isInactive,
        items: [],
      });
    } else if (isInactive) {
      groups.get(key).inactive = true;
    }
    groups.get(key).items.push(r);
  }

  // Include persistent empty custom groups in client mode
  if (mode === 'client' && vaultCustomGroups.length) {
    for (const cg of vaultCustomGroups) {
      const cname = String(cg.name || '').trim();
      if (!cname || groups.has(cname)) continue;
      if (terms.length && !terms.every(t => cname.toLowerCase().includes(t))) continue;
      groups.set(cname, {
        title: cname,
        sub: 'Custom Group',
        presetDomain: '',
        presetClientId: '',
        presetCustomer: cname,
        inactive: Boolean(Number(cg.is_inactive || 0)),
        items: [],
      });
    }
  }

  if (groups.size === 0) {
    document.getElementById('vault-groups').innerHTML =
      '<div class="card" style="text-align:center;color:var(--muted);padding:28px">No secrets saved for this filter yet. Click <strong>+ Add Secret</strong> to store credentials or 2FA seeds securely.</div>';
    return;
  }

  const autoExpand = terms.length > 0;
  const activeGroups = [];
  const inactiveGroups = [];
  for (const g of groups.values()) {
    if (g.inactive) inactiveGroups.push(g);
    else activeGroups.push(g);
  }

  let html = activeGroups.map(g => renderVaultGroupCard(g, mode, autoExpand)).join('');
  if (inactiveGroups.length) {
    html += '<div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--border);display:flex;flex-direction:column;gap:10px">' +
      '<div style="font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)">Inactive Clients &amp; Groups (' + inactiveGroups.length + ')</div>' +
      inactiveGroups.map(g => renderVaultGroupCard(g, mode, autoExpand)).join('') +
    '</div>';
  }
  document.getElementById('vault-groups').innerHTML = html;
}

async function copyText(val, label) {
  await navigator.clipboard.writeText(val);
  toast((label || 'Value') + ' copied to clipboard');
}

async function showTotpCode(id) {
  const wrap = document.getElementById('vtotp-' + id);
  if (!wrap) return;
  clearInterval(vaultTotpTimers[id]);
  const res = await fetch('/api/vault/' + id + '/totp', { method: 'POST' });
  const d = await res.json();
  if (!res.ok) { toast(d.error || 'Failed to generate 2FA code', false); return; }
  const code = String(d.code || '');
  const formatted = code.slice(0, 3) + ' ' + code.slice(3);
  let rem = Number(d.remaining || 30);
  const render = () => {
    const col = rem <= 5 ? 'var(--red)' : 'var(--green)';
    wrap.innerHTML =
      '<code style="font-weight:700;font-size:13px;letter-spacing:.08em;color:' + col + '">' + esc(formatted) + '</code>' +
      '<span style="font-size:11px;color:var(--muted);min-width:22px">' + rem + 's</span>' +
      '<button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-size:11px" data-val="' + esc(code) + '" onclick="copyText(this.dataset.val, \\'2FA Code\\')">Copy</button>';
  };
  render();
  vaultTotpTimers[id] = setInterval(() => {
    rem--;
    if (rem <= 0) {
      clearInterval(vaultTotpTimers[id]);
      showTotpCode(id);
      return;
    }
    render();
  }, 1000);
}

async function toggleReveal(id) {
  const el = document.getElementById('vpw-' + id);
  const btn = document.getElementById('vrev-' + id);
  if (!el || !btn) return;
  if (el.dataset.shown === '1') {
    el.textContent = '••••••••';
    el.style.letterSpacing = '.1em';
    el.style.color = 'var(--muted)';
    el.dataset.shown = '0';
    btn.textContent = 'Reveal';
    clearTimeout(vaultRevealTimers[id]);
    return;
  }
  const res = await fetch('/api/vault/' + id + '/reveal', { method: 'POST' });
  const d = await res.json();
  if (!res.ok) { toast('Failed to decrypt secret', false); return; }
  el.textContent = d.password || '(empty)';
  el.style.letterSpacing = '0';
  el.style.color = 'var(--text)';
  el.dataset.shown = '1';
  btn.textContent = 'Hide';
  clearTimeout(vaultRevealTimers[id]);
  vaultRevealTimers[id] = setTimeout(() => {
    if (el.dataset.shown === '1') toggleReveal(id);
  }, 15000);
}

async function copyVaultPassword(id) {
  const res = await fetch('/api/vault/' + id + '/reveal', { method: 'POST' });
  const d = await res.json();
  if (!res.ok || !d.password) { toast('No password to copy', false); return; }
  await navigator.clipboard.writeText(d.password);
  toast('Password decrypted & copied to clipboard');
}

async function revealVaultNotes(id) {
  const res = await fetch('/api/vault/' + id + '/reveal', { method: 'POST' });
  const d = await res.json();
  if (!res.ok) { toast('Failed to decrypt notes', false); return; }
  alert('Encrypted Notes:\\n\\n' + (d.notes || '(none)'));
}

async function revealVaultBackup(id) {
  const res = await fetch('/api/vault/' + id + '/reveal', { method: 'POST' });
  const d = await res.json();
  if (!res.ok) { toast('Failed to decrypt backup codes', false); return; }
  alert('2FA Backup / Recovery Codes (single-use):\\n\\n' + (d.backup_codes || '(none)'));
}

function genStrongPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const arr = new Uint8Array(20);
  crypto.getRandomValues(arr);
  document.getElementById('vl-pass').value = [...arr].map(b => chars[b % chars.length]).join('');
}

async function openVaultModal(id, presetDomain, presetCustomer, presetClientId) {
  const it = id ? vaultCache[id] : null;
  const activeDom = document.getElementById('vault-domain-filter').value;
  const activeCli = document.getElementById('vault-client-filter').value;
  document.getElementById('vault-modal-title').textContent = it ? 'Edit Secret / Account' : 'Add Secret / Account';
  document.getElementById('vl-id').value = it ? it.id : '';
  document.getElementById('vl-client').value = it ? (it.client_id || '') : (presetClientId || (activeCli !== 'all' && activeCli !== 'unassigned' ? activeCli : ''));
  document.getElementById('vl-domain').value = it ? it.domain : (presetDomain || (activeDom !== 'all' ? activeDom : ''));
  document.getElementById('vl-customer').value = it ? (it.customer_group || '') : (presetCustomer || '');
  document.getElementById('vl-label').value = it ? it.account_label : '';
  document.getElementById('vl-cat').value = it ? (it.category || 'cms') : 'cms';
  document.getElementById('vl-url').value = it ? (it.login_url || '') : '';
  document.getElementById('vl-user').value = it ? (it.username || '') : '';
  document.getElementById('vl-pass').value = '';
  document.getElementById('vl-pass').placeholder = it && it.has_password ? 'Leave blank to keep existing encrypted password' : 'Enter password';
  document.getElementById('vl-totp').value = '';
  document.getElementById('vl-totp').placeholder = it && it.has_totp ? '2FA seed configured — leave blank to keep' : 'Optional Base32 seed or otpauth:// URI';
  document.getElementById('vl-2fa').value = it ? (it.twofa_hint || '') : '';
  document.getElementById('vl-backup').value = '';
  document.getElementById('vl-notes').value = '';
  document.getElementById('vl-billing-monitored').checked = Boolean(it && it.billing_monitored);
  const cardsBox = document.getElementById('vl-cards-list');
  cardsBox.innerHTML = '';
  for (const card of (it && Array.isArray(it.payment_cards) ? it.payment_cards : [])) {
    addVaultCardRow(card);
  }
  if (it && (it.has_notes || it.has_backup_codes)) {
    const rev = await fetch('/api/vault/' + it.id + '/reveal', { method: 'POST' }).then(r => r.json());
    document.getElementById('vl-notes').value = rev.notes || '';
    document.getElementById('vl-backup').value = rev.backup_codes || '';
  }
  document.getElementById('vault-modal').classList.add('open');
}

function addVaultCardRow(card) {
  const c = card || { brand: 'Visa', last4: '', exp_month: '', exp_year: '', is_primary: false, label: '' };
  const row = document.createElement('div');
  row.className = 'vl-card-row';
  row.style.cssText = 'display:grid;grid-template-columns:115px 72px 62px 76px 74px 1fr 28px;gap:6px;align-items:center';
  const brands = ['Visa', 'MasterCard', 'Amex', 'Discover', 'PayPal', 'ACH', 'Other'];
  const brandOpts = brands.map(b => '<option value="' + b + '"' + (String(c.brand || '').toLowerCase() === b.toLowerCase() ? ' selected' : '') + '>' + b + '</option>').join('');
  const noExp = Boolean(c.no_expiry) || /^(paypal|ach)$/i.test(String(c.brand || ''));
  row.innerHTML =
    '<select class="vlc-brand" onchange="toggleVaultCardExpiry(this)" style="padding:5px 6px;font-size:12px">' + brandOpts + '</select>' +
    '<input class="vlc-last4" maxlength="4" placeholder="Last 4" value="' + esc(c.last4 || '') + '" style="padding:5px 6px;font-size:12px" />' +
    '<input class="vlc-month" type="number" min="1" max="12" placeholder="MM" value="' + (noExp ? '' : esc(c.exp_month ? String(c.exp_month) : '')) + '"' + (noExp ? ' disabled' : '') + ' style="padding:5px 6px;font-size:12px" />' +
    '<input class="vlc-year" type="number" min="2000" max="2100" placeholder="YYYY" value="' + (noExp ? '' : esc(c.exp_year ? String(c.exp_year) : '')) + '"' + (noExp ? ' disabled' : '') + ' style="padding:5px 6px;font-size:12px" />' +
    '<label style="display:flex;align-items:center;gap:4px;margin:0;font-size:11px;cursor:pointer"><input type="checkbox" class="vlc-primary" style="width:auto"' + (c.is_primary ? ' checked' : '') + ' />Default</label>' +
    '<input class="vlc-label" maxlength="48" placeholder="Label (e.g. Primary Card)" value="' + esc(c.label || '') + '" style="padding:5px 6px;font-size:12px" />' +
    '<button type="button" class="btn btn-sm btn-ghost" style="padding:4px;color:var(--red)" onclick="this.parentElement.remove()" title="Remove">&times;</button>';
  document.getElementById('vl-cards-list').appendChild(row);
  if (!card) document.getElementById('vl-billing-monitored').checked = true;
}

function toggleVaultCardExpiry(sel) {
  const row = sel.closest('.vl-card-row');
  if (!row) return;
  const noExp = /^(paypal|ach)$/i.test(sel.value);
  const m = row.querySelector('.vlc-month');
  const y = row.querySelector('.vlc-year');
  m.disabled = noExp;
  y.disabled = noExp;
  if (noExp) { m.value = ''; y.value = ''; }
}

function collectVaultCardRows() {
  const rows = [...document.querySelectorAll('#vl-cards-list .vl-card-row')];
  const out = [];
  for (const r of rows) {
    const brand = r.querySelector('.vlc-brand').value;
    const last4 = r.querySelector('.vlc-last4').value.trim();
    const noExp = /^(paypal|ach)$/i.test(brand);
    const mStr = r.querySelector('.vlc-month').value.trim();
    const yStr = r.querySelector('.vlc-year').value.trim();
    if (!noExp && !last4 && !mStr && !yStr) continue;
    if (last4.replace(/\\D+/g, '').length > 4) {
      throw new Error('Enter only the last 4 digits — never enter a full card number');
    }
    if (!noExp) {
      const m = Number(mStr);
      let y = Number(yStr);
      if (y >= 0 && y < 100) y += 2000;
      if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y < 2000 || y > 2100) {
        throw new Error('Enter a valid MM (1-12) and YYYY expiration for ' + brand + (last4 ? ' ••' + last4 : ''));
      }
      out.push({
        brand,
        last4,
        exp_month: m,
        exp_year: y,
        is_primary: r.querySelector('.vlc-primary').checked,
        label: r.querySelector('.vlc-label').value.trim(),
      });
    } else {
      out.push({
        brand,
        last4,
        exp_month: null,
        exp_year: null,
        no_expiry: true,
        is_primary: r.querySelector('.vlc-primary').checked,
        label: r.querySelector('.vlc-label').value.trim(),
      });
    }
  }
  return out;
}

async function submitVaultSecret() {
  const id = document.getElementById('vl-id').value;
  const clientIdVal = document.getElementById('vl-client').value;
  const domain = document.getElementById('vl-domain').value.trim();
  const label = document.getElementById('vl-label').value.trim();
  if ((!domain && !clientIdVal) || !label) { toast('Domain (or Client) and Account Label are required', false); return; }
  let paymentCards = [];
  try {
    paymentCards = collectVaultCardRows();
  } catch (err) {
    toast(err.message || 'Invalid payment card details', false);
    return;
  }
  const payload = {
    client_id: clientIdVal ? Number(clientIdVal) : null,
    domain: domain || 'client-wide',
    customer_group: document.getElementById('vl-customer').value.trim(),
    account_label: label,
    category: document.getElementById('vl-cat').value,
    login_url: document.getElementById('vl-url').value.trim(),
    username: document.getElementById('vl-user').value.trim(),
    twofa_hint: document.getElementById('vl-2fa').value.trim(),
    backup_codes: document.getElementById('vl-backup').value.trim(),
    notes: document.getElementById('vl-notes').value.trim(),
    billing_monitored: document.getElementById('vl-billing-monitored').checked,
    payment_cards: paymentCards,
  };
  const pw = document.getElementById('vl-pass').value;
  if (pw) payload.password = pw;
  const totp = document.getElementById('vl-totp').value.trim();
  if (totp) payload.totp_secret = totp;
  const res = await fetch(id ? ('/api/vault/' + id) : '/api/vault', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) { closeModal('vault-modal'); toast(id ? 'Secret updated & encrypted!' : 'Secret saved & encrypted!'); loadVault(); }
  else {
    const err = await res.json().catch(() => ({}));
    toast(err.error || 'Failed to save secret', false);
  }
}

async function deleteVaultSecret(id) {
  if (!confirm('Permanently delete this secret from the vault?')) return;
  await fetch('/api/vault/' + id, { method: 'DELETE' });
  toast('Secret deleted');
  loadVault();
}

let currentLeadsCache = {};
let leadsRowsCache = [];
let leadsPage = 1;
let leadsPerPage = '50';
let leadsSortCol = '';
let leadsSortDir = 'desc';

function setLeadsPage(p) { leadsPage = p; renderLeadsTable(); }
function setLeadsPerPage(sz) { leadsPerPage = sz; leadsPage = 1; renderLeadsTable(); }
function toggleLeadsSort(col) {
  if (leadsSortCol === col) {
    leadsSortDir = leadsSortDir === 'asc' ? 'desc' : 'asc';
  } else {
    leadsSortCol = col;
    leadsSortDir = col === 'last_action' ? 'desc' : 'asc';
  }
  leadsPage = 1;
  renderLeadsTable();
}
function getLeadLastAction(l) {
  const candidates = [
    { label: 'Replied', ts: l.replied_at },
    { label: l.brevo_status === 'spam' ? 'Spam Complaint' : 'Unsubscribed', ts: l.unsubscribed_at },
    { label: l.brevo_status ? fmtLabel(l.brevo_status) : 'Bounced', ts: l.bounced_at },
    { label: 'Clicked', ts: l.clicked_at },
    { label: l.brevo_status === 'proxy_opened' ? 'Opened (Proxy)' : 'Opened', ts: l.opened_at },
    { label: 'Delivered', ts: l.delivered_at },
    { label: 'Sent', ts: l.sent_at },
    { label: 'Audited', ts: l.audited_at },
  ].filter(c => c.ts);
  if (!candidates.length) return { label: '—', ts: '', ms: 0 };
  const toMs = (raw) => {
    const s = String(raw || '').trim();
    const iso = /^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}/.test(s) ? s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z') : s;
    const t = Date.parse(iso);
    return Number.isNaN(t) ? 0 : t;
  };
  candidates.forEach(c => { c.ms = toMs(c.ts); });
  candidates.sort((a, b) => b.ms - a.ms);
  return candidates[0];
}

function getFilteredLeadsRows() {
  const q = (document.getElementById('leads-search')?.value || '').trim().toLowerCase();
  const terms = q ? q.split(/\\s+/).filter(Boolean) : [];
  let rows = !terms.length ? leadsRowsCache : leadsRowsCache.filter(l => {
    const hay = [l.company_name, l.root_domain, l.city, l.state, l.category, l.contact_email, l.issues_json, l.status, l.brevo_status, l.bounce_reason, l.brevo_message_id].join(' ').toLowerCase();
    return terms.every(w => hay.includes(w));
  });
  if (leadsSortCol) {
    const dir = leadsSortDir === 'asc' ? 1 : -1;
    rows = [...rows].sort((a, b) => {
      if (leadsSortCol === 'last_action') {
        return (getLeadLastAction(a).ms - getLeadLastAction(b).ms) * dir;
      }
      const sa = String(a.status || '') + '|' + String(a.brevo_status || '');
      const sb = String(b.status || '') + '|' + String(b.brevo_status || '');
      return sa.localeCompare(sb) * dir;
    });
  }
  return rows;
}

function renderBrevoSignalHtml(l, compact) {
  const st = String(l.brevo_status || '');
  if (!st && !l.sent_at) return '';
  const shortTs = (ts) => ts ? String(ts).slice(0, 16) : '';
  let cls = 'b-unknown';
  let label = st ? fmtLabel(st) : 'Sent';
  let ts = shortTs(l.brevo_last_event_at || l.sent_at);

  if (st === 'clicked') {
    cls = 'b-paid';
    label = 'Clicked' + (l.click_count > 1 ? ' ×' + l.click_count : '');
    ts = shortTs(l.clicked_at || l.opened_at);
  } else if (st === 'opened') {
    cls = 'b-paid';
    label = 'Opened' + (l.open_count > 1 ? ' ×' + l.open_count : '');
    ts = shortTs(l.opened_at);
  } else if (st === 'proxy_opened') {
    cls = 'b-closed';
    label = 'Opened (Proxy)' + (l.open_count > 1 ? ' ×' + l.open_count : '');
    ts = shortTs(l.opened_at);
  } else if (st === 'delivered') {
    cls = 'b-closed';
    label = 'Delivered';
    ts = shortTs(l.delivered_at);
  } else if (st === 'hard_bounce') {
    cls = 'b-unpaid';
    label = 'Hard Bounce';
    ts = shortTs(l.bounced_at);
  } else if (st === 'soft_bounce') {
    cls = 'b-sent';
    label = 'Soft Bounce';
    ts = shortTs(l.bounced_at);
  } else if (st === 'invalid' || st === 'blocked' || st === 'error') {
    cls = 'b-unpaid';
    label = fmtLabel(st);
    ts = shortTs(l.bounced_at);
  } else if (st === 'spam' || st === 'unsubscribed') {
    cls = 'b-unpaid';
    label = st === 'spam' ? 'Spam Complaint' : 'Unsubscribed';
    ts = shortTs(l.unsubscribed_at);
  } else if (st === 'deferred') {
    cls = 'b-sent';
    label = 'Deferred';
    ts = shortTs(l.bounced_at);
  }

  let html = '<span class="badge ' + cls + '">' + esc(label) + '</span>';
  if (compact) {
    if (ts) html += '<div style="font-size:10.5px;color:var(--muted);margin-top:3px">' + esc(ts) + '</div>';
    if (l.bounce_reason && (st === 'hard_bounce' || st === 'soft_bounce' || st === 'invalid' || st === 'blocked' || st === 'error')) {
      html += '<div style="font-size:10.5px;color:var(--red);margin-top:2px;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(l.bounce_reason) + '">' + esc(l.bounce_reason) + '</div>';
    }
  }
  return html;
}

function renderLeadsTable() {
  ['status', 'last_action'].forEach(col => {
    const el = document.getElementById('leads-sort-' + col);
    if (el) el.textContent = leadsSortCol === col ? (leadsSortDir === 'asc' ? '▲' : '▼') : '';
  });
  const leads = getFilteredLeadsRows();
  if (leads.length === 0) {
    document.getElementById('leads-body').innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px;">No leads match this filter yet.</td></tr>';
    renderPager('leads-pager', 0, 1, leadsPerPage, 'setLeadsPage', 'setLeadsPerPage');
    return;
  }
  const effPer = leadsPerPage === 'all' ? Math.max(1, leads.length) : Number(leadsPerPage || 50);
  const totalPages = Math.max(1, Math.ceil(leads.length / effPer));
  if (leadsPage > totalPages) leadsPage = totalPages;
  const slice = leads.slice((leadsPage - 1) * effPer, leadsPage * effPer);
  document.getElementById('leads-body').innerHTML = slice.map(l => {
    let issues = [];
    try { issues = JSON.parse(l.issues_json || '[]'); } catch {}
    const chips = [];
    if (l.has_ssl_issue) chips.push('<span class="badge b-unpaid">SSL Issue</span>');
    if (l.has_mobile_issue) chips.push('<span class="badge b-sent">Not Mobile</span>');
    if (l.stale_copyright_year) chips.push('<span class="badge b-sent">&copy; ' + esc(l.stale_copyright_year) + '</span>');
    if (l.broken_links_count > 0) chips.push('<span class="badge b-unpaid">' + l.broken_links_count + ' Broken Link(s)</span>');
    if (l.ttfb_ms && l.ttfb_ms > 2500) chips.push('<span class="badge b-closed">Slow ' + (l.ttfb_ms / 1000).toFixed(1) + 's</span>');
    const detailTxt = issues.slice(0, 2).map(x => esc(typeof x === 'string' ? x : (x.detail || x.code || ''))).join(' · ');
    const formHref = safeUrl(l.contact_form_url);
    const siteHref = safeUrl(l.website_url);
    const contactHtml = l.contact_email
      ? '<div><code>' + esc(l.contact_email) + '</code> ' + (l.mx_valid ? '<span class="badge b-up">MX</span>' : '') + '</div>'
      : (formHref ? '<a href="' + esc(formHref) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">Contact Form &#8599;</a>' : '<span style="color:var(--muted)">None</span>');

    const lastAct = getLeadLastAction(l);
    return '<tr>' +
      '<td>' + (siteHref ? '<a href="' + esc(siteHref) + '" target="_blank" rel="noopener noreferrer" style="color:var(--text);text-decoration:none;font-weight:600">' + esc(l.company_name || l.root_domain) + '</a>' : '<strong>' + esc(l.company_name || l.root_domain) + '</strong>') +
      '<div style="font-size:11px;color:var(--muted)">' + esc(l.root_domain) + (l.city ? ' · ' + esc(l.city) + (l.state ? ', ' + esc(l.state) : '') : '') + (l.category ? ' · ' + esc(l.category) : '') + '</div></td>' +
      '<td><strong>' + (l.revenue_score || 0) + '</strong>/100</td>' +
      '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' + (chips.join('') || '<span class="badge b-closed">Clean</span>') + '</div>' +
      (detailTxt ? '<div style="font-size:11px;color:var(--muted);margin-top:4px">' + detailTxt + '</div>' : '') + '</td>' +
      '<td>' + contactHtml + (Number(l.outreach_count || 0) > 0 ? '<div style="font-size:11px;color:var(--muted);margin-top:3px;">' + Number(l.outreach_count) + ' attempt' + (Number(l.outreach_count) === 1 ? '' : 's') + ' sent' + (Number(l.outreach_count) >= 2 ? ' <span class="badge b-sent" style="margin-left:4px">Day-5 Follow-Up</span>' : '') + '</div>' : '') + '</td>' +
      '<td><div><span class="badge b-' + (l.status === 'qualified' ? 'sent' : l.status === 'won' || l.status === 'replied' ? 'paid' : l.status === 'do_not_contact' ? 'unpaid' : l.status === 'sent' ? 'closed' : 'unknown') + '">' + esc(fmtLabel(l.status)) + '</span></div>' +
      (l.brevo_status || l.sent_at ? '<div style="margin-top:5px">' + renderBrevoSignalHtml(l, false) + '</div>' : '') +
      (l.bounce_reason && (l.brevo_status === 'hard_bounce' || l.brevo_status === 'soft_bounce' || l.brevo_status === 'invalid' || l.brevo_status === 'blocked' || l.brevo_status === 'error') ? '<div style="font-size:10.5px;color:var(--red);margin-top:2px;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(l.bounce_reason) + '">' + esc(l.bounce_reason) + '</div>' : '') +
      (l.reply_snippet ? '<div style="font-size:11px;color:var(--green);margin-top:4px;max-width:280px;white-space:normal;line-height:1.35;" title="' + esc(l.reply_snippet) + '"><strong>Reply:</strong> ' + esc(l.reply_snippet) + '</div>' : '') +
      (l.unsubscribe_reason && l.status === 'do_not_contact' ? '<div style="font-size:10.5px;color:var(--red);margin-top:3px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + esc(l.unsubscribe_reason) + '">Opt-out (' + esc(l.unsubscribe_source || 'DNC') + '): ' + esc(l.unsubscribe_reason) + '</div>' : '') +
      '</td>' +
      '<td style="white-space:nowrap;font-size:12px;">' + (lastAct.ts ? ('<div style="font-weight:600;color:var(--text)">' + esc(lastAct.label) + '</div><div style="font-size:11px;color:var(--muted);margin-top:2px;" title="' + esc(String(lastAct.ts) + ' UTC') + '">' + esc(fmtLocalTs(lastAct.ts)) + '</div>') : '<span style="color:var(--muted)">—</span>') + '</td>' +
      '<td><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
      '<button class="btn btn-sm btn-green" onclick="openLeadModal(' + l.id + ')">Review</button>' +
      (l.status === 'sent' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'replied\\')" title="Mark prospect responded">Responded</button>' : '') +
      (l.status !== 'dismissed' && l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'dismissed\\')">Skip</button>' : '') +
      (l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'do_not_contact\\')" title="Add email &amp; domain to Do-Not-Contact guardrails">DNC</button>' : '') +
      (l.status === 'replied' || l.status === 'sent' ? '<button class="btn btn-sm" onclick="convertLead(' + l.id + ')">Won → Client</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteLead(' + l.id + ')">Delete</button>' : '') +
      '</div></td></tr>';
  }).join('');
  renderPager('leads-pager', leads.length, leadsPage, leadsPerPage, 'setLeadsPage', 'setLeadsPerPage');
}

async function deleteLead(id) {
  if (!confirm('Permanently delete this lead?')) return;
  const res = await fetch('/api/leads/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Lead deleted'); loadLeads(); }
  else toast('Failed to delete lead', false);
}

function exportLeadsCsv() {
  const rows = getFilteredLeadsRows();
  if (!rows.length) { toast('No leads to export', false); return; }
  downloadCsv(
    'bdg-leads.csv',
    ['Company', 'Domain', 'City', 'State', 'Category', 'Score', 'Contact Email', 'Contact Form', 'Status', 'Sent At', 'Brevo Signal', 'Delivered At', 'Opened At', 'Open Count', 'Clicked At', 'Click Count', 'Bounce Type', 'Bounced At', 'Bounce Reason'],
    rows.map(l => [
      l.company_name,
      l.root_domain,
      l.city,
      l.state,
      l.category,
      l.revenue_score || 0,
      l.contact_email || '',
      l.contact_form_url || '',
      l.status,
      l.sent_at || '',
      l.brevo_status || '',
      l.delivered_at || '',
      l.opened_at || '',
      l.open_count || 0,
      l.clicked_at || '',
      l.click_count || 0,
      l.bounce_type || '',
      l.bounced_at || '',
      l.bounce_reason || '',
    ])
  );
}

async function syncBrevoSignals() {
  const btn = document.getElementById('btn-sync-brevo');
  if (btn) { btn.disabled = true; btn.textContent = 'Syncing...'; }
  try {
    const res = await fetch('/api/leads/sync-brevo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days: 14, max_events: 200 }),
    });
    const d = await res.json();
    if (res.ok) {
      let msg = 'Synced ' + (d.fetched || 0) + ' Brevo events (' + (d.leadsUpdated || 0) + ' lead(s) updated)';
      if (d.rateLimited) msg += ' — paused early due to Brevo rate limit; wait ~' + (d.retryAfterSeconds || 30) + 's before re-syncing';
      toast(msg, !d.rateLimited);
      await loadLeads();
    } else {
      toast('Brevo sync failed: ' + (d.error || 'Unknown error'), false);
    }
  } catch (err) {
    toast('Brevo sync error: ' + err, false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Sync Brevo'; }
  }
}

let leadsSubtab = 'queue';
let currentLeadDncState = { blocked: false, source: '', reason: '', optedOutAt: '' };
let leadHistoryTimer = null;

function switchLeadsSubtab(mode) {
  leadsSubtab = (mode === 'summary' || mode === 'campaigns' || mode === 'approval') ? mode : 'queue';
  const qv = document.getElementById('leads-queue-view');
  const av = document.getElementById('leads-approval-view');
  const sv = document.getElementById('leads-summary-view');
  const cv = document.getElementById('leads-campaigns-view');
  const qb = document.getElementById('leads-subtab-queue-btn');
  const ab = document.getElementById('leads-subtab-approval-btn');
  const sb = document.getElementById('leads-subtab-summary-btn');
  const cb = document.getElementById('leads-subtab-campaigns-btn');
  if (qv) qv.style.display = leadsSubtab === 'queue' ? 'block' : 'none';
  if (av) av.style.display = leadsSubtab === 'approval' ? 'block' : 'none';
  if (sv) sv.style.display = leadsSubtab === 'summary' ? 'block' : 'none';
  if (cv) cv.style.display = leadsSubtab === 'campaigns' ? 'block' : 'none';
  if (qb) qb.className = leadsSubtab === 'queue' ? 'btn btn-sm' : 'btn btn-sm btn-ghost';
  if (ab) ab.className = leadsSubtab === 'approval' ? 'btn btn-sm' : 'btn btn-sm btn-ghost';
  if (sb) sb.className = leadsSubtab === 'summary' ? 'btn btn-sm' : 'btn btn-sm btn-ghost';
  if (cb) cb.className = leadsSubtab === 'campaigns' ? 'btn btn-sm' : 'btn btn-sm btn-ghost';
  if (leadsSubtab === 'campaigns') loadCampaigns();
  if (leadsSubtab === 'approval') loadApprovalQueue();
}

function updateApprovalModeUi(requireApproval, pendingCount) {
  const badge = document.getElementById('approval-queue-badge');
  if (badge && pendingCount !== undefined) badge.textContent = String(pendingCount);
  const modeBadge = document.getElementById('approval-mode-badge');
  const modeHint = document.getElementById('approval-mode-hint');
  const tog = document.getElementById('approval-auto-approve-toggle');
  if (tog) tog.checked = !requireApproval;
  if (modeBadge) {
    modeBadge.className = requireApproval ? 'badge b-sent' : 'badge b-paid';
    modeBadge.textContent = requireApproval ? 'Manual Approval Required' : 'Auto-Approve Everything';
  }
  if (modeHint) {
    modeHint.textContent = requireApproval
      ? 'Strict gate ON: Auto-send ONLY emails leads you click Approve (or Approve All) on.'
      : 'Auto-Approve ON: Auto-send drips qualified leads automatically at your daily cap (you can still Approve, Edit, or Dismiss any draft below).';
  }
}

async function toggleAutoApproveMode() {
  const tog = document.getElementById('approval-auto-approve-toggle');
  const requireApproval = !(tog && tog.checked);
  try {
    const res = await fetch('/api/leads/auto-send', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requireApproval }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not update approval mode', false);
    updateApprovalModeUi(Boolean(d.requireApproval), d.pendingApprovalCount);
    loadAutoSendStatus();
    toast(d.requireApproval ? 'Manual approval gate enabled for auto-send' : 'Auto-Approve Everything enabled');
  } catch (err) {
    toast('Failed to update approval mode', false);
  }
}

async function loadApprovalQueue() {
  const wrap = document.getElementById('approval-queue-list');
  const camp = document.getElementById('approval-campaign-filter')?.value || 'all';
  if (wrap) wrap.innerHTML = '<div class="card" style="padding:20px;color:var(--muted);">Loading pending drafts...</div>';
  try {
    const [asData, leadsData] = await Promise.all([
      fetch('/api/leads/auto-send').then(r => r.json()).catch(() => ({})),
      fetch('/api/leads?status=qualified&contact=email&campaign=' + encodeURIComponent(camp) + '&limit=100').then(r => r.json()).catch(() => ({ leads: [] })),
    ]);
    const list = (leadsData.leads || []).filter(l => l.contact_email && String(l.draft_body || '').trim());
    updateApprovalModeUi(Boolean(asData.requireApproval), asData.pendingApprovalCount ?? list.length);
    const btnAll = document.getElementById('btn-approve-all-pending');
    if (btnAll) btnAll.textContent = 'Approve All Pending (' + list.length + ')';
    if (!wrap) return;
    if (!list.length) {
      wrap.innerHTML = '<div class="card" style="padding:24px;text-align:center;color:var(--muted);">No qualified email drafts waiting for review in this campaign.</div>';
      return;
    }
    wrap.innerHTML = list.map(l => {
      let bugs = [];
      try { bugs = JSON.parse(l.issues_json || '[]'); } catch (_) {}
      const bugHtml = bugs.length
        ? bugs.map(b => '<span class="badge b-unpaid" style="font-size:10.5px;margin-right:4px;margin-bottom:4px;">' + esc(b.detail || b.code || b) + '</span>').join('')
        : '<span style="font-size:11.5px;color:var(--muted);">No issues listed</span>';
      return '<div class="card" id="approval-card-' + l.id + '" style="padding:14px 16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:8px;">' +
          '<div>' +
            '<strong style="font-size:14.5px;">' + esc(l.company_name || l.root_domain) + '</strong> ' +
            '<span class="badge b-sent" style="font-size:10.5px;">Score ' + esc(l.revenue_score || 0) + '</span> ' +
            '<span class="badge b-closed" style="font-size:10.5px;">' + esc(l.campaign || 'bdg-local') + '</span>' +
            '<div style="font-size:12px;color:var(--muted);margin-top:3px;">' +
              '<a href="' + esc(l.website_url || ('https://' + l.root_domain)) + '" target="_blank" rel="noopener" style="color:var(--accent);">' + esc(l.root_domain) + '</a>' +
              (l.city ? ' · ' + esc(l.city) + (l.state ? ', ' + esc(l.state) : '') : '') +
              ' · To: <code>' + esc(l.contact_email) + '</code>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-sm btn-green" onclick="approveOneLead(' + l.id + ')">Approve</button>' +
            '<button type="button" class="btn btn-sm btn-ghost" onclick="openLeadModal(' + l.id + ')">Edit / Send Now</button>' +
            '<button type="button" class="btn btn-sm btn-ghost" style="color:#f87171;" onclick="dismissOneLead(' + l.id + ')">Dismiss</button>' +
          '</div>' +
        '</div>' +
        '<div style="margin-bottom:8px;">' + bugHtml + '</div>' +
        '<div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:12.5px;">' +
          '<div style="font-weight:600;margin-bottom:6px;color:var(--text);">Subject: ' + esc(l.draft_subject || '(no subject)') + '</div>' +
          '<pre style="margin:0;white-space:pre-wrap;font-family:inherit;color:var(--text-soft);line-height:1.45;">' + esc(l.draft_body || '') + '</pre>' +
        '</div>' +
      '</div>';
    }).join('');
  } catch (err) {
    if (wrap) wrap.innerHTML = '<div class="card" style="padding:20px;color:#f87171;">Failed to load approval queue.</div>';
  }
}

async function approveOneLead(id) {
  const res = await fetch('/api/leads/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved' }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return toast('Failed to approve lead', false);
  const el = document.getElementById('approval-card-' + id);
  if (el) el.remove();
  const prevStatus = d.previous_status || 'qualified';
  const prevPool = d.previous_pool_status || '';
  toast('Lead approved for outreach', true, {
    duration: 8000,
    onUndo: async () => {
      const payload = { status: prevStatus };
      if (prevPool) payload.pool_status = prevPool;
      const uRes = await fetch('/api/leads/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (uRes.ok) {
        toast('Undone — lead restored to ' + fmtLabel(prevStatus));
        loadAutoSendStatus();
        loadLeads();
      } else {
        toast('Undo failed', false);
      }
    }
  });
  loadAutoSendStatus();
}

async function dismissOneLead(id) {
  const res = await fetch('/api/leads/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'dismissed' }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return toast('Failed to dismiss lead', false);
  const el = document.getElementById('approval-card-' + id);
  if (el) el.remove();
  const prevStatus = d.previous_status || 'qualified';
  const prevPool = d.previous_pool_status || '';
  toast('Lead dismissed', true, {
    duration: 8000,
    onUndo: async () => {
      const payload = { status: prevStatus };
      if (prevPool) payload.pool_status = prevPool;
      const uRes = await fetch('/api/leads/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (uRes.ok) {
        toast('Undone — lead restored to ' + fmtLabel(prevStatus));
        loadAutoSendStatus();
        loadLeads();
      } else {
        toast('Undo failed', false);
      }
    }
  });
  loadAutoSendStatus();
}

async function approveAllPendingLeads() {
  const camp = document.getElementById('approval-campaign-filter')?.value || 'all';
  if (!confirm('Approve all pending qualified email drafts' + (camp !== 'all' ? ' in ' + camp : '') + ' for auto-send?')) return;
  const res = await fetch('/api/leads/bulk-approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approveAll: true, campaign: camp }),
  });
  const d = await res.json();
  if (!res.ok) return toast(d.error || 'Bulk approve failed', false);
  toast('Approved ' + (d.approvedCount || 0) + ' lead(s) for outreach');
  loadApprovalQueue();
  loadAutoSendStatus();
  loadLeads();
}

let campaignsCache = {};
let campaignsLoaded = false;
async function loadCampaigns() {
  const d = await fetch('/api/campaigns').then(r => r.json()).catch(() => ({ campaigns: [] }));
  const list = d.campaigns || [];
  if (list.length) campaignsLoaded = true;
  campaignsCache = {};
  const tb = document.getElementById('campaigns-list-body');
  if (tb) {
    tb.innerHTML = list.map(cm => {
      campaignsCache[cm.id] = cm;
      const st = cm.stats || {};
      const isSpam = cm.campaign_type === 'spam_to_buyer';
      const openBtn = isSpam
        ? (CAN_VIEW_FINANCE ? '<button type="button" class="btn btn-sm" onclick="showTab(&apos;monetize&apos;, null, true)">Open Exchange &rarr;</button>' : '')
        : '<button type="button" class="btn btn-sm" onclick="filterLeadsByCampaign(&apos;' + esc(cm.slug) + '&apos;)">Open Queue &rarr;</button>';
      return '<tr>' +
        '<td><strong>' + esc(cm.name) + '</strong><div style="font-size:11px;color:var(--muted)"><code>' + esc(cm.slug) + '</code> · Cap ' + (cm.daily_cap || 25) + '/day</div></td>' +
        '<td><span class="badge b-' + (isSpam ? 'invoiced' : 'closed') + '">' + (isSpam ? 'Spam → Buyer Packs' : 'Outbound Leads') + '</span></td>' +
        '<td style="font-size:11.5px;max-width:250px;color:var(--text-soft)">' + esc(cm.target_audience || '—') + (cm.offer_summary ? '<div style="font-size:11px;color:var(--muted);margin-top:2px">Offer: ' + esc(cm.offer_summary) + '</div>' : '') + '</td>' +
        '<td>' + (st.total || 0) + '</td>' +
        '<td><strong>' + (st.qualified || 0) + '</strong></td>' +
        '<td>' + (st.contacted || 0) + '</td>' +
        '<td>' + (st.replied || 0) + '</td>' +
        '<td><strong>' + (st.won || 0) + '</strong>' + (Number(st.revenue_earned || 0) > 0 ? '<div style="font-size:10.5px;color:var(--green)">' + fmt(st.revenue_earned) + '</div>' : '') + '</td>' +
        '<td><span class="badge b-' + (cm.status === 'active' ? 'up' : cm.status === 'paused' ? 'invoiced' : 'none') + '">' + esc(fmtLabel(cm.status)) + '</span></td>' +
        '<td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' + openBtn + (CAN_VIEW_FINANCE ? '<button type="button" class="btn btn-sm btn-ghost" onclick="openCampaignModal(' + cm.id + ')">Edit</button>' : '') + '</div></td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:18px">No campaigns created yet.</td></tr>';
  }
  const sel = document.getElementById('lead-campaign-filter');
  if (sel && list.length) {
    const prev = sel.value || 'all';
    const outList = list.filter(x => x.campaign_type === 'outbound_leads');
    sel.innerHTML = '<option value="all">All Campaigns</option>' +
      outList.map(x => '<option value="' + esc(x.slug) + '">' + esc(x.name) + '</option>').join('');
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  }
}

function filterLeadsByCampaign(slug) {
  const sel = document.getElementById('lead-campaign-filter');
  if (sel) sel.value = slug;
  switchLeadsSubtab('queue');
  loadLeads();
}

function openCampaignModal(id) {
  const cm = id ? campaignsCache[id] : null;
  document.getElementById('camp-modal-title').textContent = cm ? 'Edit Campaign' : 'New Campaign';
  document.getElementById('camp-id').value = cm ? cm.id : '';
  document.getElementById('camp-name').value = cm ? (cm.name || '') : '';
  const slugEl = document.getElementById('camp-slug');
  slugEl.value = cm ? (cm.slug || '') : '';
  slugEl.disabled = Boolean(cm);
  document.getElementById('camp-type').value = cm ? (cm.campaign_type || 'outbound_leads') : 'outbound_leads';
  document.getElementById('camp-status').value = cm ? (cm.status || 'active') : 'active';
  document.getElementById('camp-cap').value = cm ? (cm.daily_cap || 25) : 25;
  document.getElementById('camp-target').value = cm ? (cm.target_audience || '') : '';
  document.getElementById('camp-offer').value = cm ? (cm.offer_summary || '') : '';
  document.getElementById('camp-notes').value = cm ? (cm.notes || '') : '';
  document.getElementById('campaign-modal').classList.add('open');
}

async function saveCampaign() {
  const id = document.getElementById('camp-id').value;
  const payload = {
    name: document.getElementById('camp-name').value.trim(),
    slug: document.getElementById('camp-slug').value.trim(),
    campaign_type: document.getElementById('camp-type').value,
    status: document.getElementById('camp-status').value,
    daily_cap: Number(document.getElementById('camp-cap').value || 25),
    target_audience: document.getElementById('camp-target').value.trim(),
    offer_summary: document.getElementById('camp-offer').value.trim(),
    notes: document.getElementById('camp-notes').value.trim(),
  };
  const res = await fetch('/api/campaigns' + (id ? ('/' + id) : ''), {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    closeModal('campaign-modal');
    toast(id ? 'Campaign updated!' : 'Campaign created!');
    loadCampaigns();
  } else {
    toast(d.error || 'Failed to save campaign', false);
  }
}

function drillIntoLeads(statusVal, brevoVal) {
  const stEl = document.getElementById('lead-status-filter');
  const brEl = document.getElementById('lead-brevo-filter');
  if (stEl) stEl.value = statusVal || 'all';
  if (brEl) brEl.value = brevoVal || 'all';
  switchLeadsSubtab('queue');
  loadLeads();
}

function pctStr(num, den) {
  const n = Number(num || 0);
  const d = Number(den || 0);
  if (!d || d <= 0) return '0.0%';
  return ((n / d) * 100).toFixed(1) + '%';
}

function renderLeadsSummarySubtab(sumRes) {
  const s = (sumRes && sumRes.summary) || {};
  const byCamp = (sumRes && sumRes.byCampaign) || [];
  const recent = (sumRes && sumRes.recentActivity) || [];
  const contacted = Number(s.prospects_contacted || s.sent || 0);
  const msgsSent = Number(s.total_messages_sent || contacted);
  const delivered = Number(s.delivered || 0);
  const opened = Number(s.opened || 0);
  const clicked = Number(s.clicked || 0);
  const responded = Number(s.responded || s.replied || 0);
  const bounced = Number(s.bounced_total || (Number(s.hard_bounced || 0) + Number(s.soft_bounced || 0)));
  const dnc = Number(s.dnc_total || 0);

  const row1 = [
    {
      l: 'Messages Sent',
      v: msgsSent,
      s: contacted + ' unique prospects · ' + (s.followups_sent || 0) + ' follow-ups · Today: ' + (s.sent_today || 0) + '/' + (s.daily_cap || 25),
      c: 'blue',
      st: 'sent',
      br: 'all',
    },
    {
      l: 'Delivered',
      v: delivered,
      s: pctStr(delivered, contacted) + ' delivery rate (' + delivered + '/' + contacted + ')',
      c: 'green',
      st: 'all',
      br: 'delivered_unopened',
    },
    {
      l: 'Opened & Engaged',
      v: opened,
      s: pctStr(opened, delivered || contacted) + ' open rate · ' + (s.direct_opened || 0) + ' direct · ' + (s.total_open_events || 0) + ' total opens',
      c: 'amber',
      st: 'all',
      br: 'opened',
    },
    {
      l: 'Link Clicks',
      v: clicked,
      s: pctStr(clicked, delivered || contacted) + ' CTR · ' + (s.total_click_events || 0) + ' total click events',
      c: 'blue',
      st: 'all',
      br: 'clicked',
    },
  ];

  const row2 = [
    {
      l: 'Responded',
      v: responded,
      s: pctStr(responded, contacted) + ' response rate · ' + (s.replied || 0) + ' active replies · ' + (s.won || 0) + ' won',
      c: 'green',
      st: 'all',
      br: 'responded',
    },
    {
      l: 'Bounced / Failed',
      v: bounced,
      s: pctStr(bounced, contacted) + ' bounce rate · ' + (s.hard_bounced || 0) + ' hard · ' + (s.soft_bounced || 0) + ' soft/deferred',
      c: bounced > 0 ? 'red' : 'green',
      st: 'all',
      br: 'bounced',
    },
    {
      l: 'Request No Contact',
      v: dnc,
      s: (s.unsub_via_link || 0) + ' unsub link · ' + (s.unsub_via_reply || 0) + ' reply opt-out · ' + (s.unsub_via_brevo || 0) + ' Brevo · ' + (s.unsub_manual || 0) + ' manual',
      c: dnc > 0 ? 'amber' : 'green',
      st: 'do_not_contact',
      br: 'all',
    },
    {
      l: 'Qualified Queue & Won',
      v: s.qualified || 0,
      s: (s.ready_email || 0) + ' email-ready · ' + (s.form_only || 0) + ' form-only · ' + (s.won || 0) + ' Won Clients',
      c: 'green',
      st: 'qualified',
      br: 'all',
    },
  ];

  const renderCard = (c) =>
    '<div class="card" style="cursor:pointer;" onclick="drillIntoLeads(\\'' + c.st + '\\', \\'' + c.br + '\\')" title="Click to view matching leads">' +
    '<div class="kpi-label">' + esc(c.l) + '</div>' +
    '<div class="kpi-val ' + c.c + '">' + esc(String(c.v)) + '</div>' +
    '<div class="kpi-sub">' + esc(c.s) + '</div></div>';

  const k1 = document.getElementById('lead-summary-kpis-1');
  const k2 = document.getElementById('lead-summary-kpis-2');
  if (k1) k1.innerHTML = row1.map(renderCard).join('');
  if (k2) k2.innerHTML = row2.map(renderCard).join('');

  const bars = [
    { label: 'Delivery Rate', num: delivered, den: contacted, color: '#10b981' },
    { label: 'Open Rate (of Delivered)', num: opened, den: delivered || contacted, color: '#3b82f6' },
    { label: 'Click Rate (of Delivered)', num: clicked, den: delivered || contacted, color: '#8b5cf6' },
    { label: 'Response Rate (of Contacted)', num: responded, den: contacted, color: '#10b981' },
    { label: 'Bounce Rate (Target < 5%)', num: bounced, den: contacted, color: '#ef4444' },
    { label: 'No-Contact / Unsub Rate', num: dnc, den: Math.max(contacted, dnc), color: '#f59e0b' },
  ];
  const fc = document.getElementById('lead-summary-funnel-card');
  if (fc) {
    fc.innerHTML = '<h3 style="font-size:15px;margin:0 0 12px;">Email Campaign Health &amp; Conversion Rates</h3>' +
      bars.map(b => {
        const pct = b.den > 0 ? Math.min(100, Math.round((b.num / b.den) * 1000) / 10) : 0;
        return '<div style="margin-bottom:10px;">' +
          '<div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;"><span>' + esc(b.label) + '</span><strong>' + pct.toFixed(1) + '% <span style="color:var(--muted);font-weight:400;">(' + b.num + '/' + (b.den || 0) + ')</span></strong></div>' +
          '<div style="height:7px;border-radius:999px;background:var(--bg);border:1px solid var(--border);overflow:hidden;">' +
          '<div style="height:100%;width:' + pct + '%;background:' + b.color + ';border-radius:999px;"></div></div></div>';
      }).join('');
  }

  const gc = document.getElementById('lead-summary-guardrail-card');
  if (gc) {
    gc.innerHTML =
      '<h3 style="font-size:15px;margin:0 0 10px;">Unsubscribe &amp; Do-Not-Contact Guardrails</h3>' +
      '<div style="font-size:13px;color:var(--text-soft);line-height:1.6;margin-bottom:12px;">' +
      'Every outreach email automatically includes a 1-click <code>/unsubscribe/&lt;token&gt;</code> link, RFC 8058 <code>List-Unsubscribe</code> header, and reply opt-out handling. Opted-out emails &amp; domains are permanently blocked across all campaigns.</div>' +
      '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;">' +
      '<div style="padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);"><div style="font-size:11px;color:var(--muted);text-transform:uppercase;">Protected DNC Entries</div><div style="font-size:20px;font-weight:700;margin-top:2px;">' + (s.dnc_registry_count || dnc) + '</div></div>' +
      '<div style="padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);"><div style="font-size:11px;color:var(--muted);text-transform:uppercase;">Repeat Attempts Blocked</div><div style="font-size:20px;font-weight:700;color:' + ((s.guardrail_blocks || 0) > 0 ? 'var(--amber)' : 'var(--green)') + ';margin-top:2px;">' + (s.guardrail_blocks || 0) + '</div></div>' +
      '<div style="padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);"><div style="font-size:11px;color:var(--muted);text-transform:uppercase;">Via Unsubscribe Link</div><div style="font-size:18px;font-weight:700;margin-top:2px;">' + (s.unsub_via_link || 0) + '</div></div>' +
      '<div style="padding:10px 12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);"><div style="font-size:11px;color:var(--muted);text-transform:uppercase;">Via Email Reply Opt-Out</div><div style="font-size:18px;font-weight:700;margin-top:2px;">' + (s.unsub_via_reply || 0) + '</div></div>' +
      '</div>';
  }

  const cbBody = document.getElementById('lead-summary-campaigns-body');
  if (cbBody) {
    cbBody.innerHTML = byCamp.map(r =>
      '<tr>' +
      '<td><strong>' + esc(r.campaign) + '</strong></td>' +
      '<td>' + (r.total || 0) + '</td>' +
      '<td>' + (r.qualified || 0) + '</td>' +
      '<td>' + (r.contacted || 0) + '</td>' +
      '<td><strong>' + (r.messages_sent || 0) + '</strong></td>' +
      '<td>' + (r.delivered || 0) + '</td>' +
      '<td>' + (r.opened || 0) + '</td>' +
      '<td>' + (r.clicked || 0) + '</td>' +
      '<td><span class="badge b-paid">' + (r.responded || 0) + '</span></td>' +
      '<td><span class="badge b-' + ((r.bounced || 0) > 0 ? 'unpaid' : 'none') + '">' + (r.bounced || 0) + '</span></td>' +
      '<td><span class="badge b-' + ((r.dnc || 0) > 0 ? 'sent' : 'none') + '">' + (r.dnc || 0) + '</span></td>' +
      '<td><strong>' + (r.won || 0) + '</strong></td>' +
      '</tr>'
    ).join('') || '<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:18px;">No campaign data yet.</td></tr>';
  }

  const recBody = document.getElementById('lead-summary-recent-body');
  if (recBody) {
    recBody.innerHTML = recent.map(l => {
      currentLeadsCache[l.id] = Object.assign({}, currentLeadsCache[l.id] || {}, l);
      const lastTs = l.replied_at || l.unsubscribed_at || l.bounced_at || l.clicked_at || l.opened_at || l.delivered_at || l.sent_at || l.updated_at || '';
      const detail = l.reply_snippet
        ? ('Reply: ' + l.reply_snippet)
        : (l.unsubscribe_reason ? ('Opt-out (' + (l.unsubscribe_source || 'DNC') + '): ' + l.unsubscribe_reason) : (l.bounce_reason || '—'));
      return '<tr>' +
        '<td style="white-space:nowrap;font-size:12px;"><code title="' + esc(lastTs ? String(lastTs) + ' UTC' : '') + '">' + esc(fmtLocalTs(lastTs)) + '</code></td>' +
        '<td><strong>' + esc(l.company_name || l.root_domain) + '</strong><div style="font-size:11px;color:var(--muted);">' + esc(l.root_domain) + ' · ' + esc(l.campaign) + '</div></td>' +
        '<td style="font-size:12px;"><code>' + esc(l.contact_email || '—') + '</code></td>' +
        '<td>' + (Number(l.outreach_count || (l.sent_at ? 1 : 0))) + '</td>' +
        '<td><span class="badge b-' + (l.status === 'do_not_contact' ? 'unpaid' : l.status === 'replied' || l.status === 'won' ? 'paid' : 'closed') + '">' + esc(fmtLabel(l.status)) + '</span> ' + (l.brevo_status ? renderBrevoSignalHtml(l, false) : '') + '</td>' +
        '<td style="font-size:12px;color:var(--text-soft);max-width:280px;">' + esc(String(detail).slice(0, 140)) + '</td>' +
        '<td><button class="btn btn-sm btn-ghost" onclick="openLeadModal(' + l.id + ')">Inspect</button></td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No outreach activity recorded yet.</td></tr>';
  }
}

let autoSendState = { enabled: true, dailyCap: 10, campaign: 'bdg-local', sentToday: 0, remainingToday: 10, readyCount: 0, stagingMode: false };

let aiReplyState = { enabled: false, minConfidence: 85, delayMin: 120, readyCount: 0 };
async function loadAiReplyConfig() {
  const badge = document.getElementById('ai-reply-status-badge');
  const meta = document.getElementById('ai-reply-meta');
  const confEl = document.getElementById('ai-reply-min-conf');
  const delEl = document.getElementById('ai-reply-delay-min');
  const togBtn = document.getElementById('btn-ai-reply-toggle');
  if (!badge) return;
  try {
    const d = await fetch('/api/leads/ai-reply-config').then(r => r.json());
    aiReplyState = d;
    badge.className = d.enabled ? 'badge b-paid' : 'badge b-closed';
    badge.textContent = d.enabled ? 'AUTO-REPLY ON' : 'REVIEW FIRST';
    if (meta) {
      meta.textContent = (d.readyCount || 0) + ' AI draft(s) ready · ' + (d.enabled ? ('auto-sends >= ' + (d.minConfidence || 85) + '% after ' + (d.delayMin || 120) + 'm') : 'drafts pre-loaded in Send modal');
    }
    if (confEl && document.activeElement !== confEl) confEl.value = String(d.minConfidence || 85);
    if (delEl && document.activeElement !== delEl) delEl.value = String(d.delayMin || 120);
    if (togBtn) {
      togBtn.textContent = d.enabled ? 'Pause Auto-Reply' : 'Enable Auto-Send';
      togBtn.className = d.enabled ? 'btn btn-sm btn-ghost' : 'btn btn-sm';
    }
  } catch {}
}
async function saveAiReplyConfig() {
  const minConfidence = Math.max(50, Math.min(100, Math.round(Number(document.getElementById('ai-reply-min-conf')?.value || 85))));
  const delayMin = Math.max(5, Math.min(1440, Math.round(Number(document.getElementById('ai-reply-delay-min')?.value || 120))));
  const res = await fetch('/api/leads/ai-reply-config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minConfidence, delayMin }),
  });
  if (res.ok) { toast('AI auto-reply thresholds saved (' + minConfidence + '% / ' + delayMin + 'm)'); loadAiReplyConfig(); }
  else toast('Failed to save AI reply config', false);
}
async function toggleAiReplyAutoSend() {
  const next = !aiReplyState.enabled;
  const res = await fetch('/api/leads/ai-reply-config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: next }),
  });
  if (res.ok) { toast(next ? 'AI Auto-Reply enabled' : 'AI Auto-Reply set to Review First'); loadAiReplyConfig(); }
  else toast('Failed to toggle AI Auto-Reply', false);
}

async function loadAutoSendStatus() {
  const badge = document.getElementById('auto-send-status-badge');
  const meta = document.getElementById('auto-send-meta');
  const capEl = document.getElementById('auto-send-daily-cap');
  const togBtn = document.getElementById('btn-auto-send-toggle');
  if (!badge) return;
  try {
    const d = await fetch('/api/leads/auto-send').then(r => r.json());
    autoSendState = d;
    if (d.stagingMode) {
      badge.className = 'badge b-closed';
      badge.textContent = 'STAGING (Off)';
    } else if (d.enabled) {
      badge.className = 'badge b-paid';
      badge.textContent = 'AUTO-SEND ON';
    } else {
      badge.className = 'badge b-unpaid';
      badge.textContent = 'PAUSED';
    }
    if (meta) {
      const fuPart = (d.followUpsToday || 0) > 0
        ? ' · ' + d.followUpsToday + ' follow-up' + (d.followUpsToday === 1 ? '' : 's') + ' · ' + (d.totalSentToday || d.sentToday || 0) + ' total'
        : '';
      const modePart = d.requireApproval ? ' · Manual Approval Gate' : ' · Auto-Approve On';
      const shortNames = { 'bdg-usa-heartland': 'Heartland', 'bdg-us-industrial': 'Industrial', 'bdg-local': 'Local', 'bdg-intent-feeds': 'Intent', 'bdg-medical-dental': 'Med/Dental', 'bdg-hospitality-local': 'Hospitality' };
      const campPart = Array.isArray(d.activeCampaigns) && d.activeCampaigns.length
        ? d.activeCampaigns.map(c => (shortNames[c.slug] || c.slug) + ' ' + (c.sentToday || 0) + '/' + (c.dailyCap || 0)).join(', ')
        : (d.campaign || 'bdg-local');
      meta.textContent = (d.sentToday || 0) + ' / ' + (d.dailyCap || 235) + ' new today' + fuPart + ' · ' + (d.readyCount || 0) + ' ready (' + campPart + ')' + modePart + ' · paced every 15 min';
    }
    updateApprovalModeUi(Boolean(d.requireApproval), d.pendingApprovalCount);
    if (capEl && document.activeElement !== capEl) capEl.value = String(d.dailyCap || 235);
    if (togBtn) {
      togBtn.textContent = d.enabled ? 'Pause' : 'Resume';
      togBtn.className = d.enabled ? 'btn btn-sm btn-ghost' : 'btn btn-sm';
    }
  } catch (err) {
    if (meta) meta.textContent = 'Unable to load auto-send status';
  }
}

async function saveAutoSendConfig() {
  const capEl = document.getElementById('auto-send-daily-cap');
  const dailyCap = Math.max(1, Math.min(300, Math.round(Number(capEl?.value || 10))));
  try {
    const res = await fetch('/api/leads/auto-send', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dailyCap }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not update auto-send cap', false);
    toast('Auto-send max updated to ' + d.dailyCap + '/day');
    await loadAutoSendStatus();
  } catch (err) {
    toast('Error updating auto-send cap: ' + err, false);
  }
}

async function toggleAutoSend() {
  const next = !autoSendState.enabled;
  try {
    const res = await fetch('/api/leads/auto-send', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not toggle auto-send', false);
    toast('Auto-send ' + (d.enabled ? 'enabled (' + d.dailyCap + '/day)' : 'paused'));
    await loadAutoSendStatus();
  } catch (err) {
    toast('Error toggling auto-send: ' + err, false);
  }
}

async function runAutoSendNow() {
  const btn = document.getElementById('btn-auto-send-run');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    const res = await fetch('/api/leads/auto-send/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxToSend: 1 }),
    });
    const d = await res.json();
    if (d.skipped) {
      toast('Skipped: ' + d.reason + ' (' + (d.sentTodayBefore || 0) + '/' + (d.dailyCap || 10) + ' today)', false);
    } else if (d.sentNow > 0) {
      const lead = d.sentLeads && d.sentLeads[0];
      toast('Auto-sent to ' + (lead ? lead.email + ' (' + lead.root_domain + ')' : d.sentNow + ' lead(s)'));
      await loadLeads();
    } else {
      const errMsg = d.errors && d.errors[0] ? d.errors[0].error : 'No eligible leads ready';
      toast('Auto-send did not send: ' + errMsg, false);
    }
    await loadAutoSendStatus();
  } catch (err) {
    toast('Auto-send error: ' + err, false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Send 1 Now'; }
  }
}

function drillLeadTile(statusVal) {
  switchLeadsSubtab('queue');
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('leads-search', '');
  setVal('lead-campaign-filter', 'all');
  setVal('lead-contact-filter', 'all');
  setVal('lead-brevo-filter', 'all');
  setVal('lead-status-filter', statusVal);
  if (statusVal === 'contacted') {
    leadsSortCol = 'last_action';
    leadsSortDir = 'desc';
  }
  loadLeads();
}

async function loadLeads() {
  if (!campaignsLoaded) loadCampaigns();
  loadAutoSendStatus();
  loadAiReplyConfig();
  const camp = document.getElementById('lead-campaign-filter').value;
  const st = document.getElementById('lead-status-filter').value;
  const ct = document.getElementById('lead-contact-filter').value;
  const brEl = document.getElementById('lead-brevo-filter');
  const br = brEl ? brEl.value : 'all';
  const [sumRes, listRes] = await Promise.all([
    fetch('/api/leads/summary?campaign=' + encodeURIComponent(camp)).then(r => r.json()),
    fetch('/api/leads?campaign=' + encodeURIComponent(camp) + '&status=' + encodeURIComponent(st) + '&contact=' + encodeURIComponent(ct) + '&brevo=' + encodeURIComponent(br)).then(r => r.json()),
  ]);
  const s = sumRes.summary || {};
  document.getElementById('lead-kpi-cards').innerHTML = [
    { l: 'Audited Domains', v: s.total || 0, s: 'Zero duplicates (UNIQUE domain)', c: 'blue', act: '' },
    { l: 'Qualified Leads', v: s.qualified || 0, s: (s.ready_email || 0) + ' MX-verified email · ' + (s.form_only || 0) + ' form-only · Click to review', c: 'green', act: "drillLeadTile('qualified')" },
    { l: 'Messages Sent', v: s.total_messages_sent || s.sent || 0, s: (s.delivered || 0) + ' delivered · ' + (s.opened || 0) + ' opened · ' + (s.bounced_total || s.hard_bounced || 0) + ' bounced · ' + (s.responded || s.replied || 0) + ' responded', c: 'amber', act: "drillLeadTile('contacted')" },
    { l: 'No Contact / Won', v: (s.won || 0) + ' Won', s: (s.dnc_total || 0) + ' request no contact · Click to view list', c: 'green', act: "drillLeadTile('dnc_won')" },
  ].map(c => c.act
    ? '<div class="card" role="button" tabindex="0" style="cursor:pointer;transition:border-color .15s,transform .12s;" onclick="' + c.act + '" onkeydown="if(event.key===\\'Enter\\'||event.key===\\' \\'){event.preventDefault();' + c.act + '}" title="Click to filter matching leads"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>'
    : '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>'
  ).join('');

  currentLeadsCache = {};
  leadsRowsCache = listRes.leads || [];
  leadsRowsCache.forEach(l => { currentLeadsCache[l.id] = l; });
  renderLeadsSummarySubtab(sumRes);
  leadsPage = 1;
  renderLeadsTable();
}

function formatAttemptBadge(status) {
  const st = String(status || 'sent').toLowerCase();
  if (st === 'replied' || st === 'won') return '<span class="badge b-paid">' + esc(fmtLabel(st)) + '</span>';
  if (st === 'opened' || st === 'clicked') return '<span class="badge b-paid">' + esc(fmtLabel(st)) + '</span>';
  if (st === 'delivered' || st === 'proxy_opened') return '<span class="badge b-up">' + esc(st === 'proxy_opened' ? 'Opened (Proxy)' : 'Delivered') + '</span>';
  if (st === 'hard_bounce' || st === 'invalid' || st === 'blocked' || st === 'unsubscribed' || st === 'spam') {
    return '<span class="badge b-unpaid">' + esc(fmtLabel(st)) + '</span>';
  }
  if (st === 'soft_bounce' || st === 'deferred' || st === 'error') return '<span class="badge b-sent">' + esc(fmtLabel(st)) + '</span>';
  return '<span class="badge b-closed">' + esc(fmtLabel(st)) + '</span>';
}

function refreshLeadSendGuardrailState() {
  const btn = document.getElementById('lead-send-btn');
  const testChk = document.getElementById('lead-test-mode');
  const banner = document.getElementById('lead-dnc-guardrail');
  if (!btn || !banner) return;
  if (currentLeadDncState && currentLeadDncState.blocked) {
    const srcMap = { link: 'Unsubscribe Link Click', reply: 'Email Reply Opt-Out', brevo: 'Brevo Unsubscribe/Spam', manual: 'Manual Do-Not-Contact' };
    const srcLabel = srcMap[currentLeadDncState.source] || fmtLabel(currentLeadDncState.source || 'do_not_contact');
    banner.style.display = 'block';
    banner.innerHTML =
      '<strong>&#9940; DO NOT CONTACT GUARDRAIL ACTIVE:</strong> This prospect requested no further contact via <strong>' + esc(srcLabel) + '</strong>' +
      (currentLeadDncState.optedOutAt ? ' on <code>' + esc(String(currentLeadDncState.optedOutAt).slice(0, 16)) + ' UTC</code>' : '') +
      (currentLeadDncState.reason ? ' (<em>&ldquo;' + esc(currentLeadDncState.reason) + '&rdquo;</em>)' : '') +
      '. Live outreach is blocked to honor their opt-out.';
    const isTest = Boolean(testChk && testChk.checked);
    btn.disabled = !isTest;
    btn.title = isTest ? 'Test Mode only (sends to your staging test inbox)' : 'Blocked by Do-Not-Contact Guardrail';
  } else {
    banner.style.display = 'none';
    banner.innerHTML = '';
    btn.disabled = false;
    btn.title = '';
  }
}

function scheduleLeadHistoryRefresh() {
  if (leadHistoryTimer) clearTimeout(leadHistoryTimer);
  leadHistoryTimer = setTimeout(() => {
    const id = Number(document.getElementById('lead-id').value || 0);
    const email = document.getElementById('lead-to').value.trim();
    if (id > 0) loadLeadOutreachHistory(id, email);
  }, 280);
}

async function loadLeadOutreachHistory(id, emailOverride) {
  const box = document.getElementById('lead-attempts-box');
  if (!box) return;
  const targetEmail = (emailOverride !== undefined ? emailOverride : document.getElementById('lead-to').value).trim();
  box.innerHTML = '<span style="color:var(--muted);">Loading outreach history...</span>';
  try {
    const res = await fetch('/api/leads/' + encodeURIComponent(id) + '/outreach-history?email=' + encodeURIComponent(targetEmail));
    const d = await res.json();
    if (document.getElementById('lead-id').value !== String(id)) return;

    currentLeadDncState = d.dncGuardrail || { blocked: false };
    refreshLeadSendGuardrailState();

    const cnt = Number(d.totalAttempts || 0);
    const list = d.recentAttempts || [];
    const emailLabel = targetEmail ? (' to <code>' + esc(targetEmail) + '</code>') : '';
    if (cnt === 0) {
      box.innerHTML =
        '<div style="display:flex;align-items:center;gap:8px;">' +
        '<span class="badge b-up">0 Previous Attempts</span>' +
        '<span style="color:var(--muted);">First outreach' + emailLabel + '</span>' +
        '</div>';
      return;
    }

    const headerNote = cnt > 15 ? ' (showing last 15)' : '';
    const chrono = list.slice().reverse();
    const rowsHtml = chrono.map((a, idx) => {
      const isInbound = a.direction === 'inbound' || a.delivery_status === 'replied';
      const dirBadge = isInbound
        ? '<span class="badge b-paid">Prospect Reply</span>'
        : formatAttemptBadge(a.delivery_status);
      const bodyStr = String(a.body_text || '').trim();
      return (
        '<div style="padding:7px 9px;margin-top:' + (idx > 0 ? '6px' : '0') + ';border-radius:8px;background:' + (isInbound ? 'rgba(59,130,246,.12)' : 'rgba(148,163,184,.07)') + ';border:1px solid ' + (isInbound ? 'rgba(59,130,246,.35)' : 'var(--border)') + ';">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
        dirBadge +
        '<strong style="font-size:11.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:250px;" title="' + esc(a.subject || '') + '">' + esc(a.subject || a.campaign || 'Outreach') + '</strong>' +
        '</div>' +
        '<code style="font-size:10.5px;color:var(--muted);white-space:nowrap;">' + esc(String(a.sent_at || '').slice(0, 16)) + ' UTC</code>' +
        '</div>' +
        (bodyStr
          ? '<details style="margin-top:4px;"><summary style="cursor:pointer;font-size:11px;color:var(--accent);">Read full message</summary><div style="margin-top:5px;font-size:11.5px;color:var(--text-soft);white-space:pre-wrap;line-height:1.45;max-height:180px;overflow:auto;">' + esc(bodyStr) + '</div></details>'
          : '') +
        '</div>'
      );
    }).join('');

    box.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
      '<div><span class="badge b-sent">' + cnt + ' Previous Attempt' + (cnt === 1 ? '' : 's') + '</span><span style="color:var(--muted);margin-left:6px;">' + emailLabel + esc(headerNote) + '</span></div>' +
      '</div>' +
      '<div>' + rowsHtml + '</div>';
  } catch {
    box.innerHTML = '<span style="color:var(--muted);">Unable to load previous attempt history.</span>';
  }
}

async function openLeadModal(id) {
  const l = currentLeadsCache[id];
  if (!l) return;
  let issues = [];
  try { issues = JSON.parse(l.issues_json || '[]'); } catch {}
  document.getElementById('lead-id').value = id;
  document.getElementById('lead-modal-title').textContent = (l.company_name || l.root_domain) + ' — ' + l.root_domain;
  document.getElementById('lead-modal-bugs').innerHTML =
    (l.reply_snippet
      ? '<div style="margin-bottom:8px;padding:10px 12px;border-radius:8px;background:rgba(59,130,246,.12);border:1px solid rgba(59,130,246,.38);font-size:12.5px;color:#e2e8f0;line-height:1.45;"><strong style="color:#60a5fa;">Prospect&#39;s Inbound Reply' + (l.replied_at ? ' (' + esc(String(l.replied_at).slice(0, 16)) + ' UTC)' : '') + ':</strong><div style="margin-top:4px;white-space:pre-wrap;">' + esc(l.reply_snippet) + '</div></div>'
      : '') +
    (l.ai_reply_status === 'ready' && l.ai_reply_draft
      ? '<div style="margin-bottom:8px;padding:8px 10px;border-radius:8px;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);font-size:12px;color:#34d399;"><strong>AI Reply Draft Ready</strong> (' + Number(l.ai_reply_confidence || 0) + '% confidence · ' + esc(l.ai_reply_sentiment || 'positive') + ') — review, edit if needed, and click Send.</div>'
      : '') +
    '<strong>Verified Findings:</strong> ' + (issues.map(x => esc(typeof x === 'string' ? x : (x.detail || x.code))).join(' | ') || 'None');
  document.getElementById('lead-to').value = l.contact_email || '';
  document.getElementById('lead-status-input').value = l.status || 'qualified';
  const poolEl = document.getElementById('lead-pool-input');
  if (poolEl) poolEl.value = l.pool_status || ((l.status === 'sent' || l.status === 'replied' || l.status === 'won' || l.status === 'do_not_contact') ? 'bdg_protected' : (Number(l.issue_count || 0) > 0 ? 'bdg_first_look' : 'partner_pool'));
  document.getElementById('lead-subject').value = l.draft_subject || '';
  document.getElementById('lead-body').value = l.draft_body || '';

  document.getElementById('lead-brevo-status').value = l.brevo_status || '';
  document.getElementById('lead-delivered-at').value = l.delivered_at || '';
  document.getElementById('lead-opened-at').value = l.opened_at || '';
  document.getElementById('lead-clicked-at').value = l.clicked_at || '';
  document.getElementById('lead-bounce-type').value = l.bounce_type || '';
  document.getElementById('lead-bounced-at').value = l.bounced_at || l.unsubscribed_at || '';
  document.getElementById('lead-bounce-reason').value = l.bounce_reason || '';

  const statsParts = [];
  if (l.open_count) statsParts.push(l.open_count + ' open(s)');
  if (l.click_count) statsParts.push(l.click_count + ' click(s)');
  document.getElementById('lead-open-stats-hint').textContent = statsParts.length ? '(' + statsParts.join(', ') + ')' : '';

  document.getElementById('lead-brevo-badge-wrap').innerHTML = renderBrevoSignalHtml(l, false) || '<span class="badge b-none">Not Sent Yet</span>';
  const metaParts = [];
  if (l.sent_at) metaParts.push('Sent: <strong>' + esc(l.sent_at) + '</strong>' + (l.sent_from ? ' from <code>' + esc(l.sent_from) + '</code>' : ''));
  if (l.brevo_message_id) metaParts.push('Msg ID: <code>' + esc(l.brevo_message_id) + '</code>');
  if (l.brevo_synced_at) metaParts.push('Synced: ' + esc(l.brevo_synced_at));
  document.getElementById('lead-brevo-meta').innerHTML = metaParts.length ? metaParts.join(' &middot; ') : 'No live Brevo email sent for this lead yet.';

  const evListEl = document.getElementById('lead-brevo-events-list');
  evListEl.innerHTML = l.brevo_message_id || l.brevo_status ? 'Loading Brevo event history...' : '';

  const fl = document.getElementById('lead-form-link');
  const safeFormUrl = safeUrl(l.contact_form_url);
  if (safeFormUrl) { fl.href = safeFormUrl; fl.style.display = 'inline-flex'; }
  else { fl.style.display = 'none'; }
  currentLeadDncState = {
    blocked: l.status === 'do_not_contact' || Boolean(l.unsubscribed_at),
    source: l.unsubscribe_source || 'manual',
    reason: l.unsubscribe_reason || '',
    optedOutAt: l.unsubscribed_at || '',
  };
  refreshLeadSendGuardrailState();
  document.getElementById('lead-modal').classList.add('open');
  loadLeadOutreachHistory(id, l.contact_email || '');

  if (l.brevo_message_id || l.brevo_status || l.sent_at) {
    try {
      const evRes = await fetch('/api/leads/' + id + '/events').then(r => r.json());
      const evs = evRes.events || [];
      if (document.getElementById('lead-id').value === String(id)) {
        if (evs.length) {
          evListEl.innerHTML = '<div style="border-top:1px solid var(--border);padding-top:6px;margin-top:4px;"><strong>Brevo Event Log (' + evs.length + '):</strong> ' +
            evs.map(e => '<span style="display:inline-block;margin-right:10px;"><code>' + esc(String(e.event_at || '').slice(0, 16)) + '</code> <strong>' + esc(fmtLabel(e.event_type)) + '</strong>' +
              (e.reason ? ' (' + esc(e.reason) + ')' : '') + '</span>').join('') + '</div>';
        } else {
          evListEl.innerHTML = '';
        }
      }
    } catch {
      evListEl.innerHTML = '';
    }
  }
}

async function saveLeadDetails() {
  const id = document.getElementById('lead-id').value;
  const prevLead = (typeof currentLeadsCache === 'object' && currentLeadsCache && currentLeadsCache[id]) ? { ...currentLeadsCache[id] } : null;
  const bounceType = document.getElementById('lead-bounce-type').value;
  const brevoStatus = document.getElementById('lead-brevo-status').value;
  const bouncedOrUnsubAt = document.getElementById('lead-bounced-at').value.trim();
  const isUnsub = brevoStatus === 'spam' || brevoStatus === 'unsubscribed';
  const isBounce = Boolean(bounceType) || ['soft_bounce', 'hard_bounce', 'blocked', 'invalid', 'deferred', 'error'].includes(brevoStatus);
  const res = await fetch('/api/leads/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: document.getElementById('lead-status-input').value,
      pool_status: document.getElementById('lead-pool-input') ? document.getElementById('lead-pool-input').value : undefined,
      contact_email: document.getElementById('lead-to').value.trim(),
      draft_subject: document.getElementById('lead-subject').value,
      draft_body: document.getElementById('lead-body').value,
      brevo_status: brevoStatus,
      delivered_at: document.getElementById('lead-delivered-at').value.trim(),
      opened_at: document.getElementById('lead-opened-at').value.trim(),
      clicked_at: document.getElementById('lead-clicked-at').value.trim(),
      bounce_type: bounceType,
      bounced_at: isBounce ? bouncedOrUnsubAt : '',
      unsubscribed_at: isUnsub ? bouncedOrUnsubAt : '',
      bounce_reason: document.getElementById('lead-bounce-reason').value.trim(),
    }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    closeModal('lead-modal');
    toast(
      'Lead details & Brevo signals saved!',
      true,
      prevLead
        ? {
            duration: 8000,
            onUndo: async () => {
              const uRes = await fetch('/api/leads/' + id, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  status: prevLead.status,
                  pool_status: prevLead.pool_status,
                  contact_email: prevLead.contact_email || '',
                  draft_subject: prevLead.draft_subject || '',
                  draft_body: prevLead.draft_body || '',
                  brevo_status: prevLead.brevo_status || '',
                  delivered_at: prevLead.delivered_at || '',
                  opened_at: prevLead.opened_at || '',
                  clicked_at: prevLead.clicked_at || '',
                  bounce_type: prevLead.bounce_type || '',
                  bounced_at: prevLead.bounced_at || '',
                  unsubscribed_at: prevLead.unsubscribed_at || '',
                  bounce_reason: prevLead.bounce_reason || '',
                }),
              });
              if (uRes.ok) {
                toast('Undone — previous lead details restored');
                loadLeads();
              } else {
                toast('Undo failed', false);
              }
            }
          }
        : null
    );
    loadLeads();
  } else {
    toast('Save failed: ' + (d.error || 'Unknown error'), false);
  }
}

function copyLeadPitch() {
  const txt = document.getElementById('lead-body').value;
  navigator.clipboard.writeText(txt).then(() => toast('Outreach pitch copied to clipboard!'));
}

let _pendingSendTimer = null;
async function submitSendLead() {
  const id = document.getElementById('lead-id').value;
  const isTest = document.getElementById('lead-test-mode').checked;
  const toEmail = document.getElementById('lead-to').value;
  const subject = document.getElementById('lead-subject').value;
  const message = document.getElementById('lead-body').value;
  if (currentLeadDncState && currentLeadDncState.blocked && !isTest) {
    toast('BLOCKED BY GUARDRAIL: This prospect requested no contact. Live outreach cannot be sent.', false);
    return;
  }
  if (_pendingSendTimer) { clearTimeout(_pendingSendTimer); _pendingSendTimer = null; }
  closeModal('lead-modal');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  let cancelled = false;
  toast(
    (isTest ? 'Sending TEST email to ' : 'Sending LIVE email to ') + toEmail + ' in 8s…',
    true,
    {
      duration: 8500,
      onUndo: () => {
        cancelled = true;
        if (_pendingSendTimer) { clearTimeout(_pendingSendTimer); _pendingSendTimer = null; }
        toast('Send cancelled — no email was sent to ' + toEmail);
      }
    }
  );
  _pendingSendTimer = setTimeout(async () => {
    _pendingSendTimer = null;
    if (cancelled) return;
    const res = await fetch('/api/leads/' + id + '/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to_email: toEmail, subject, message, test_mode: isTest })
    });
    const d = await res.json().catch(() => ({}));
    if (res.status === 409 || d.guardrailBlocked) {
      currentLeadDncState = d.dnc || { blocked: true, source: 'guardrail', reason: d.error };
      refreshLeadSendGuardrailState();
      toast(d.error || 'Guardrail blocked live send to unsubscribed contact!', false);
      return;
    }
    if (res.ok) {
      if (d.testMode) {
        toast('TEST email sent to ' + d.sentTo + ' (includes unsubscribe link: ' + (d.unsubscribeUrl || 'yes') + ')');
      } else {
        toast('LIVE email sent (' + d.fromEmail + ' → ' + d.sentTo + ') — attempt logged & moved to SENT!');
      }
      loadLeads();
    } else {
      toast('Send failed: ' + (d.error || 'Unknown error'), false);
    }
  }, 8000);
}

async function markLeadSentManual() {
  const id = document.getElementById('lead-id').value;
  const res = await fetch('/api/leads/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'sent',
      draft_subject: document.getElementById('lead-subject').value,
      draft_body: document.getElementById('lead-body').value,
    })
  });
  const d = await res.json().catch(() => ({}));
  closeModal('lead-modal');
  const prevStatus = d.previous_status || 'qualified';
  const prevPool = d.previous_pool_status || '';
  toast('Lead marked Sent and moved out of Qualified queue!', true, {
    duration: 8000,
    onUndo: async () => {
      const payload = { status: prevStatus };
      if (prevPool) payload.pool_status = prevPool;
      const uRes = await fetch('/api/leads/' + id, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (uRes.ok) {
        toast('Undone — lead restored to ' + fmtLabel(prevStatus));
        loadLeads();
      } else {
        toast('Undo failed', false);
      }
    }
  });
  loadLeads();
}

async function setLeadStatus(id, status) {
  const res = await fetch('/api/leads/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(d.error || 'Failed to update lead', false);
    return;
  }
  const prevStatus = d.previous_status || '';
  const prevPool = d.previous_pool_status || '';
  const canUndo = prevStatus && prevStatus !== status;
  toast(
    'Lead updated to ' + fmtLabel(status),
    true,
    canUndo
      ? {
          duration: 8000,
          onUndo: async () => {
            const payload = { status: prevStatus };
            if (prevPool) payload.pool_status = prevPool;
            if (status === 'do_not_contact') payload.undo_dnc = true;
            const uRes = await fetch('/api/leads/' + id, {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            if (uRes.ok) {
              toast('Undone — lead restored to ' + fmtLabel(prevStatus));
              loadLeads();
            } else {
              toast('Undo failed', false);
            }
          }
        }
      : null
  );
  loadLeads();
}

async function convertLead(id) {
  const d = await fetch('/api/leads/' + id + '/convert', { method: 'POST' }).then(r => r.json());
  if (d.ok) { toast('Lead converted to active Client #' + d.client_id + '!'); loadLeads(); }
}

let spamBuyersCache = {};
let lastMonetizeTeaserText = '';

function fmtPitchCatBadge(cat) {
  const map = {
    seo_backlinks: { label: 'SEO / Backlinks', cls: 'b-sent' },
    web_bugs_redesign: { label: 'Website Bugs / Redesign', cls: 'b-invoiced' },
    white_label_dev: { label: 'White-Label Dev', cls: 'b-closed' },
    social_ppc_ads: { label: 'Paid Ads / Social', cls: 'b-sent' },
    lead_gen_lists: { label: 'Lead-Gen Vendor', cls: 'b-up' },
    ai_saas_tools: { label: 'AI / SaaS', cls: 'b-closed' },
    scam_phishing: { label: 'Scam / Phishing', cls: 'b-unpaid' },
    other_b2b: { label: 'Other B2B', cls: 'b-none' },
  };
  const m = map[cat] || map.other_b2b;
  return '<span class="badge ' + m.cls + '">' + esc(m.label) + '</span>';
}

function fmtBuyerStatusBadge(st) {
  const map = {
    qualified_buyer: 'b-up',
    captured: 'b-closed',
    counter_offered: 'b-sent',
    replied: 'b-paid',
    customer: 'b-paid',
    ignored_scam: 'b-unpaid',
    do_not_contact: 'b-unpaid',
  };
  return '<span class="badge ' + (map[st] || 'b-none') + '">' + esc(fmtLabel(st || 'captured')) + '</span>';
}

let spamAutoSendState = { enabled: true, dailyCap: 3, sentToday: 0, remainingToday: 3, readyCount: 0, stagingMode: false };

async function loadSpamAutoSendStatus() {
  const badge = document.getElementById('spam-auto-send-badge');
  const meta = document.getElementById('spam-auto-send-meta');
  const capEl = document.getElementById('spam-auto-send-daily-cap');
  const togBtn = document.getElementById('btn-spam-auto-send-toggle');
  if (!badge) return;
  try {
    const d = await fetch('/api/spam-buyers/auto-send').then(r => r.json());
    spamAutoSendState = d;
    if (d.stagingMode) {
      badge.className = 'badge b-closed';
      badge.textContent = 'STAGING (Off)';
    } else if (d.enabled) {
      badge.className = 'badge b-paid';
      badge.textContent = 'AUTO-SEND ON';
    } else {
      badge.className = 'badge b-unpaid';
      badge.textContent = 'PAUSED';
    }
    if (meta) {
      meta.textContent = (d.sentToday || 0) + ' / ' + (d.dailyCap || 3) + ' sent today · ' + (d.readyCount || 0) + ' ready · paced every 15 min';
    }
    if (capEl && document.activeElement !== capEl) capEl.value = String(d.dailyCap || 3);
    if (togBtn) {
      togBtn.textContent = d.enabled ? 'Pause' : 'Resume';
      togBtn.className = d.enabled ? 'btn btn-sm btn-ghost' : 'btn btn-sm';
    }
  } catch (err) {
    if (meta) meta.textContent = 'Unable to load spam buyer auto-send status';
  }
}

async function saveSpamAutoSendConfig() {
  const capEl = document.getElementById('spam-auto-send-daily-cap');
  const dailyCap = Math.max(1, Math.min(200, Math.round(Number(capEl?.value || 3))));
  try {
    const res = await fetch('/api/spam-buyers/auto-send', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dailyCap }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not update cap', false);
    toast('Spam-Agency auto-send max updated to ' + d.dailyCap + '/day');
    await loadSpamAutoSendStatus();
  } catch (err) {
    toast('Error updating cap: ' + err, false);
  }
}

async function toggleSpamAutoSend() {
  const next = !spamAutoSendState.enabled;
  try {
    const res = await fetch('/api/spam-buyers/auto-send', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    const d = await res.json();
    if (!res.ok) return toast(d.error || 'Could not toggle auto-send', false);
    toast('Spam-Agency auto-send ' + (d.enabled ? 'enabled (' + d.dailyCap + '/day)' : 'paused'));
    await loadSpamAutoSendStatus();
  } catch (err) {
    toast('Error toggling auto-send: ' + err, false);
  }
}

async function runSpamAutoSendNow() {
  const btn = document.getElementById('btn-spam-auto-send-run');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    const res = await fetch('/api/spam-buyers/auto-send/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxToSend: 1 }),
    });
    const d = await res.json();
    if (d.skipped) {
      toast('Skipped: ' + d.reason + ' (' + (d.sentTodayBefore || 0) + '/' + (d.dailyCap || 3) + ' today)', false);
    } else if (d.sentNow > 0) {
      const b = d.sentBuyers && d.sentBuyers[0];
      toast('Auto-sent buyer offer to ' + (b ? b.email : d.sentNow + ' buyer(s)'));
      await loadMonetize();
    } else {
      const errMsg = d.errors && d.errors[0] ? d.errors[0].error : 'No eligible buyers ready';
      toast('Auto-send did not send: ' + errMsg, false);
    }
    await loadSpamAutoSendStatus();
  } catch (err) {
    toast('Auto-send error: ' + err, false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Send 1 Now'; }
  }
}

async function loadMonetize() {
  if (!CAN_VIEW_FINANCE) return;
  loadSpamAutoSendStatus();
  const [ov, _] = await Promise.all([
    fetch('/api/monetize/overview').then(r => r.json()),
    loadSpamBuyers(),
  ]);
  const inv = ov.inventory || {};
  const val = ov.valuation || {};
  const sb = ov.spamBuyers || {};

  const kpis = [
    {
      l: 'BDG Exclusive First-Look',
      v: (inv.bdg_first_look_mx || 0) + ' MX Leads',
      s: (inv.bdg_first_look_total || 0) + ' total bug sites reserved 21d for BDG · ' + (inv.bdg_protected_total || 0) + ' permanently protected',
      c: 'green',
    },
    {
      l: 'Partner-Ready SMB Pool',
      v: (val.totalPartnerReady || 0) + ' MX Contacts',
      s: (inv.partner_clean_mx || 0) + ' clean non-competing SMBs · ' + (inv.role_desk_emails || 0) + ' CCPA-safe role-desk emails',
      c: 'blue',
    },
    {
      l: 'Inventory Pack Valuation',
      v: fmt(val.fiveBuyerNonExclusiveValue || 0),
      s: '5-buyer non-excl. (' + fmt(val.singlePackValue || 0) + ' 1x pack vs ' + fmt(val.rawBulkBenchmark || 0) + ' bulk) · ' + fmt(val.projectedMonthlyMrr10Buyers || 1490) + '/mo @ 10 subs',
      c: 'amber',
    },
    {
      l: 'Tagged Spam-Agency Buyers',
      v: (sb.qualified_buyers || 0) + ' Qualified',
      s: 'SEO: ' + (sb.cat_seo || 0) + ' · Web-Bug: ' + (sb.cat_web_bugs || 0) + ' · White-Label: ' + (sb.cat_white_label || 0) + ' · Repeat: ' + (sb.repeat_spammers || 0) + (Number(sb.revenue_earned || 0) > 0 ? ' · Earned: ' + fmt(sb.revenue_earned) : ''),
      c: 'green',
    },
  ];
  const kpiEl = document.getElementById('monetize-kpi-cards');
  if (kpiEl) {
    kpiEl.innerHTML = kpis.map(c =>
      '<div class="card"><div class="kpi-label">' + esc(c.l) + '</div><div class="kpi-val ' + c.c + '">' + esc(String(c.v)) + '</div><div class="kpi-sub">' + esc(c.s) + '</div></div>'
    ).join('');
  }

  const vb = document.getElementById('mon-vertical-body');
  if (vb) {
    vb.innerHTML = (ov.byVertical || []).map(r =>
      '<tr>' +
      '<td><strong>' + esc(r.vertical_group) + '</strong></td>' +
      '<td>' + (r.total_domains || 0) + '</td>' +
      '<td>' + (r.mx_emails || 0) + '</td>' +
      '<td><span class="badge b-up">' + (r.bdg_first_look_mx || 0) + '</span></td>' +
      '<td><strong>' + (r.partner_ready_mx || 0) + '</strong></td>' +
      '<td>' + (r.partner_role_desk_mx || 0) + '</td>' +
      '</tr>'
    ).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px">No audited verticals yet.</td></tr>';
  }

  const flb = document.getElementById('mon-firstlook-body');
  if (flb) {
    flb.innerHTML = (ov.bdgFirstLookTop || []).map(l => {
      currentLeadsCache[l.id] = Object.assign({}, currentLeadsCache[l.id] || {}, l);
      return '<tr>' +
        '<td><strong>' + esc(l.company_name || l.root_domain) + '</strong><div style="font-size:11px;color:var(--muted)"><code>' + esc(l.root_domain) + '</code></div></td>' +
        '<td style="font-size:12px">' + esc([l.city, l.state].filter(Boolean).join(', ') || '—') + '<div style="font-size:11px;color:var(--muted)">' + esc(fmtLabel(l.category || 'smb')) + '</div></td>' +
        '<td style="font-size:12px"><code>' + esc(l.contact_email) + '</code><div style="font-size:10.5px;color:var(--muted)">' + esc(fmtLabel(l.email_kind || 'corp')) + '</div></td>' +
        '<td><span class="badge b-invoiced">' + (l.issue_count || 0) + ' bug(s)</span></td>' +
        '<td><strong>' + (l.revenue_score || 0) + '</strong></td>' +
        '<td style="font-size:12px;white-space:nowrap"><code>' + esc(String(l.bdg_first_look_until || '').slice(0, 10) || '+21d') + '</code></td>' +
        '<td><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<button type="button" class="btn btn-sm" onclick="inspectFirstLookLead(' + l.id + ')">Pitch as BDG</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" onclick="releaseFirstLookLead(' + l.id + ')">Release to Pool</button>' +
        '</div></td></tr>';
    }).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:16px">No BDG First-Look leads pending right now.</td></tr>';
  }
}

async function inspectFirstLookLead(id) {
  if (!currentLeadsCache[id] || !currentLeadsCache[id].draft_body) {
    const d = await fetch('/api/leads?status=qualified').then(r => r.json()).catch(() => ({ leads: [] }));
    (d.leads || []).forEach(l => { currentLeadsCache[l.id] = l; });
  }
  openLeadModal(id);
}

async function releaseFirstLookLead(id) {
  if (!confirm('Release this lead early from BDG First-Look into the Partner Pool? (Active/Sent BDG leads remain protected.)')) return;
  const res = await fetch('/api/monetize/release-matured', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'lead_ids', lead_ids: [id] }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    toast('Released ' + (d.released || 0) + ' lead(s) to Partner Pool');
    loadMonetize();
  } else {
    toast(d.error || 'Release failed', false);
  }
}

async function releaseMaturedFirstLook() {
  const res = await fetch('/api/monetize/release-matured', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'matured_only' }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    toast(d.released ? ('Released ' + d.released + ' matured (21d+) lead(s) into Partner Pool!') : '0 leads past 21-day BDG First-Look window yet.');
    loadMonetize();
  } else {
    toast(d.error || 'Failed to check matured leads', false);
  }
}

async function loadSpamBuyers() {
  const cat = document.getElementById('mon-buyer-cat')?.value || 'all';
  const st = document.getElementById('mon-buyer-status')?.value || 'actionable';
  const d = await fetch('/api/spam-buyers?category=' + encodeURIComponent(cat) + '&status=' + encodeURIComponent(st)).then(r => r.json());
  spamBuyersCache = {};
  const tb = document.getElementById('mon-buyers-body');
  if (!tb) return;
  tb.innerHTML = (d.buyers || []).map(b => {
    spamBuyersCache[b.id] = b;
    let tags = [];
    try { tags = JSON.parse(b.tags_json || '[]'); } catch {}
    const tagChips = tags.slice(0, 4).map(t => '<span style="display:inline-block;font-size:10px;padding:1px 6px;border-radius:6px;background:var(--bg);border:1px solid var(--border);margin:2px 3px 0 0;color:var(--muted)">#' + esc(t) + '</span>').join('');
    return '<tr>' +
      '<td><strong>' + esc(b.company_name || b.sender_name || b.sender_domain) + '</strong>' +
      '<div style="font-size:11px;color:var(--muted)"><code>' + esc(b.sender_email) + '</code></div>' +
      '<div style="font-size:10.5px;color:var(--muted)">via ' + esc(b.source_channel || 'imap') + ' · ' + esc(String(b.last_seen_at || '').slice(0, 10)) + '</div></td>' +
      '<td>' + fmtPitchCatBadge(b.pitch_category) + '<div>' + tagChips + '</div></td>' +
      '<td><strong>' + (b.pitch_count || 1) + 'x</strong></td>' +
      '<td style="max-width:270px;font-size:11.5px;color:var(--text-soft)">' + esc(String(b.pitch_snippet || b.last_subject || '—').slice(0, 150)) + (String(b.pitch_snippet || '').length > 150 ? '…' : '') + '</td>' +
      '<td style="font-size:11.5px;max-width:210px">' + esc(b.recommended_offer || '—') + (Number(b.revenue_earned || 0) > 0 ? '<div style="color:var(--green);font-weight:700;margin-top:2px">Earned: ' + fmt(b.revenue_earned) + '</div>' : '') + '</td>' +
      '<td><strong>' + (b.buyer_fit_score || 0) + '</strong></td>' +
      '<td>' + fmtBuyerStatusBadge(b.status) + '</td>' +
      '<td><button type="button" class="btn btn-sm" onclick="openSpamBuyerModal(' + b.id + ')">Counter-Offer</button></td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:18px">No spam buyers match these filters yet. Click "Import WP Spam Inquiries" or run bootpie harvester.</td></tr>';
}

async function importInquirySpamBuyers() {
  const res = await fetch('/api/spam-buyers/import-inquiries', { method: 'POST' });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    toast('Scanned ' + (d.scanned || 0) + ' spam inquiries: ' + (d.inserted || 0) + ' new buyer(s), ' + (d.updated || 0) + ' updated!');
    loadMonetize();
  } else {
    toast(d.error || 'Import failed', false);
  }
}

async function previewSamplePack(copyToClipboard) {
  const pool = document.getElementById('mon-pool').value;
  const vertical = document.getElementById('mon-vertical').value;
  const compliance = document.getElementById('mon-compliance').value;
  const d = await fetch('/api/monetize/export-pack?mode=sample5&pool=' + encodeURIComponent(pool) + '&vertical=' + encodeURIComponent(vertical) + '&compliance=' + encodeURIComponent(compliance)).then(r => r.json());
  const rows = d.records || [];
  const box = document.getElementById('mon-sample-preview');
  if (!rows.length) {
    box.style.display = 'block';
    box.innerHTML = '<span style="color:var(--muted)">No matching Partner Pool leads for this filter combination.</span>';
    return '';
  }
  const lines = rows.map((r, i) =>
    (i + 1) + '. ' + r.company_name + ' (' + r.domain + ') | ' + [r.city, r.state].filter(Boolean).join(', ') + ' | ' + r.vertical + ' | Email: ' + r.business_email + ' [MX Verified] | Audit: ' + r.technical_signals
  );
  lastMonetizeTeaserText = 'Watermarked 5-Lead Live Sample (MX-Verified SMB Telemetry):\\n' + lines.join('\\n');
  box.style.display = 'block';
  box.innerHTML =
    '<div style="font-weight:700;margin-bottom:6px;color:var(--heading-accent)">Watermarked 5-Lead Sample Preview (' + rows.length + ' rows — safe to paste in counter-offers):</div>' +
    '<pre style="white-space:pre-wrap;margin:0;font-size:11px;color:var(--text-soft)">' + esc(lines.join('\\n')) + '</pre>';
  if (copyToClipboard && navigator.clipboard) {
    navigator.clipboard.writeText(lastMonetizeTeaserText).then(() => toast('Copied 5-lead watermarked teaser to clipboard!'));
  }
  return lastMonetizeTeaserText;
}

async function exportPartnerPackCsv() {
  const pool = document.getElementById('mon-pool').value;
  const vertical = document.getElementById('mon-vertical').value;
  const compliance = document.getElementById('mon-compliance').value;
  const d = await fetch('/api/monetize/export-pack?mode=full&pool=' + encodeURIComponent(pool) + '&vertical=' + encodeURIComponent(vertical) + '&compliance=' + encodeURIComponent(compliance)).then(r => r.json());
  const rows = d.records || [];
  if (!rows.length) {
    toast('No partner-pool records match this filter', false);
    return;
  }
  const fname = 'bdg-partner-pack-' + vertical + '-' + compliance + '-' + new Date().toISOString().slice(0, 10) + '.csv';
  downloadCsv(
    fname,
    ['Company Name', 'Domain', 'Business Email', 'Email Type', 'MX Verified', 'City', 'State', 'Vertical', 'TTFB (ms)', 'Issue Count', 'Technical Audit Signals', 'Audited Date'],
    rows.map(r => [
      r.company_name,
      r.domain,
      r.business_email,
      r.email_type,
      r.mx_verified,
      r.city,
      r.state,
      r.vertical,
      r.ttfb_ms,
      r.issue_count,
      r.technical_signals,
      r.audited_at,
    ])
  );
}

function openSpamBuyerModal(id) {
  const b = spamBuyersCache[id];
  if (!b) return;
  let tags = [];
  try { tags = JSON.parse(b.tags_json || '[]'); } catch {}
  document.getElementById('sb-id').value = b.id;
  document.getElementById('sb-modal-title').textContent = (b.company_name || b.sender_name || b.sender_domain) + ' — Counter-Offer';
  document.getElementById('sb-modal-meta').innerHTML =
    'From: <code>' + esc(b.sender_email) + '</code> · Pitched BDG <strong>' + (b.pitch_count || 1) + 'x</strong> · Fit Score: <strong>' + (b.buyer_fit_score || 0) + '/99</strong> · Tags: ' +
    (tags.map(t => '<code>#' + esc(t) + '</code>').join(' ') || 'none') +
    (b.offer_sent_at ? ' · Last Offer Sent: <code>' + esc(b.offer_sent_at) + ' UTC</code>' : '');
  document.getElementById('sb-pitch-box').innerHTML =
    '<strong>What they pitched BDG (' + esc(b.source_channel || 'inbox') + '):</strong><br />' + esc(b.pitch_snippet || b.last_subject || '(No snippet)');
  document.getElementById('sb-to').value = b.sender_email || '';
  document.getElementById('sb-status').value = b.status || 'qualified_buyer';
  document.getElementById('sb-category').value = b.pitch_category || 'other_b2b';
  document.getElementById('sb-revenue').value = Number(b.revenue_earned || 0) || '';
  document.getElementById('sb-subject').value = b.draft_subject || '';
  document.getElementById('sb-body').value = b.draft_body || '';
  document.getElementById('sb-notes').value = b.notes || '';
  document.getElementById('spam-buyer-modal').classList.add('open');
}

async function insertTeaserIntoBuyerOffer() {
  const teaser = lastMonetizeTeaserText || await previewSamplePack(false);
  if (!teaser) {
    toast('No partner pool leads matched current exporter filters', false);
    return;
  }
  const ta = document.getElementById('sb-body');
  ta.value = ta.value.trim() + '\\n\\n' + teaser;
  toast('Inserted 5-lead watermarked teaser into counter-offer!');
}

async function saveSpamBuyerDetails() {
  const id = document.getElementById('sb-id').value;
  const res = await fetch('/api/spam-buyers/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: document.getElementById('sb-status').value,
      pitch_category: document.getElementById('sb-category').value,
      revenue_earned: Number(document.getElementById('sb-revenue').value || 0),
      draft_subject: document.getElementById('sb-subject').value,
      draft_body: document.getElementById('sb-body').value,
      notes: document.getElementById('sb-notes').value,
    }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    closeModal('spam-buyer-modal');
    toast('Spam buyer record saved!');
    loadMonetize();
  } else {
    toast(d.error || 'Save failed', false);
  }
}

async function submitSendSpamBuyerOffer() {
  const id = document.getElementById('sb-id').value;
  const isTest = document.getElementById('sb-test-mode').checked;
  const btn = document.getElementById('sb-send-btn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/spam-buyers/' + id + '/send-offer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to_email: document.getElementById('sb-to').value.trim(),
        subject: document.getElementById('sb-subject').value.trim(),
        message: document.getElementById('sb-body').value.trim(),
        test_mode: isTest,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.ok) {
      closeModal('spam-buyer-modal');
      toast(d.testMode ? ('TEST counter-offer sent to ' + d.sentTo) : ('LIVE counter-offer sent to ' + d.sentTo + '!'));
      loadMonetize();
    } else {
      toast(d.error || 'Failed to send counter-offer', false);
    }
  } finally {
    btn.disabled = false;
  }
}

function openNewLeadModal() {
  ['nl-company', 'nl-email', 'nl-domain', 'nl-city', 'nl-notes'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('new-lead-modal').classList.add('open');
  setTimeout(() => document.getElementById('nl-company')?.focus(), 40);
}

function filterHotOpens() {
  const sel = document.getElementById('lead-brevo-filter');
  const stSel = document.getElementById('lead-status-filter');
  if (stSel) stSel.value = 'all';
  if (sel) sel.value = sel.value === 'hot_opens' ? 'all' : 'hot_opens';
  loadLeads();
}

function openHubCsvImport(target) {
  let modal = document.getElementById('hub-csv-import-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'hub-csv-import-modal';
    modal.className = 'modal-bg';
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
    modal.innerHTML =
      '<div class="modal" style="max-width:560px">' +
        '<h2 id="hcsv-title" style="margin-bottom:8px">Import CSV</h2>' +
        '<input type="hidden" id="hcsv-target" value="leads" />' +
        '<div id="hcsv-hint" style="font-size:12px;color:var(--muted);margin-bottom:10px"></div>' +
        '<div class="fg"><label>Choose .csv File</label><input id="hcsv-file" type="file" accept=".csv,text/csv" onchange="loadHubCsvFile(this)" /></div>' +
        '<div class="fg"><label>Or Paste CSV Rows (first row = headers)</label><textarea id="hcsv-text" rows="6"></textarea></div>' +
        '<div style="display:flex;justify-content:flex-end;gap:8px">' +
          '<button type="button" class="btn btn-ghost" onclick="closeHubCsvImport()">Cancel</button>' +
          '<button type="button" class="btn" onclick="submitHubCsvImport()">Import Rows</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
  }
  document.getElementById('hcsv-target').value = target;
  document.getElementById('hcsv-title').textContent = target === 'clients' ? 'Import Clients from CSV' : 'Import Leads from CSV';
  document.getElementById('hcsv-hint').textContent = target === 'clients'
    ? 'Supported headers: Client Name, Billing Email, Payment Method, Cadence, Recurring Amount, Platform, Notes'
    : 'Supported headers: Company Name, Email, Domain/Website, City, Phone, Notes (auto-deduplicated by root domain)';
  document.getElementById('hcsv-text').value = '';
  document.getElementById('hcsv-file').value = '';
  modal.classList.add('open');
}

function closeHubCsvImport() {
  const m = document.getElementById('hub-csv-import-modal');
  if (m) m.classList.remove('open');
}

function loadHubCsvFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { document.getElementById('hcsv-text').value = String(r.result || ''); };
  r.readAsText(f);
}

async function submitHubCsvImport() {
  const target = document.getElementById('hcsv-target').value;
  const csv = document.getElementById('hcsv-text').value.trim();
  if (!csv) { toast('Select a CSV file or paste CSV rows first', false); return; }
  const ep = target === 'clients' ? '/api/clients/import-csv' : '/api/leads/import-csv';
  const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }) });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    document.getElementById('hub-csv-import-modal').classList.remove('open');
    toast('Imported ' + (d.imported || 0) + ' ' + target + (d.skipped ? (' (' + d.skipped + ' skipped/duplicates)') : ''));
    if (target === 'clients') loadClients(); else loadLeads();
  } else {
    toast(d.error || 'CSV import failed', false);
  }
}

async function saveNewLead() {
  const company_name = document.getElementById('nl-company').value.trim();
  const contact_email = document.getElementById('nl-email').value.trim();
  const root_domain = document.getElementById('nl-domain').value.trim();
  const city = document.getElementById('nl-city').value.trim();
  const campaign = document.getElementById('nl-campaign').value;
  const notes = document.getElementById('nl-notes').value.trim();
  if (!company_name && !contact_email && !root_domain) { toast('Enter a company name, email, or domain', false); return; }
  const res = await fetch('/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ company_name, contact_email, root_domain, city, campaign, notes }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    document.getElementById('new-lead-modal').classList.remove('open');
    toast('Lead added!');
    loadLeads();
  } else {
    toast(d.error || 'Failed to add lead', false);
  }
}

let activeAutoDetailKey = '';

async function openAutomationDetail(key) {
  activeAutoDetailKey = key;
  document.getElementById('auto-mod-title').textContent = 'Loading ' + key + '...';
  document.getElementById('auto-mod-sub').textContent = '';
  document.getElementById('auto-mod-live').innerHTML = '<div style="color:var(--muted);font-size:12px">Loading live telemetry...</div>';
  document.getElementById('auto-mod-runs').innerHTML = '';
  document.getElementById('auto-detail-modal').classList.add('open');

  const d = await fetch('/api/automations/' + encodeURIComponent(key) + '/details').then(r => r.json());
  if (!d.ok) { toast(d.error || 'Failed to load details', false); return; }
  const s = d.service || {};
  const live = d.liveDetails || {};
  const runs = d.runs || [];

  document.getElementById('auto-mod-title').textContent = s.name || key;
  document.getElementById('auto-mod-sub').textContent = (s.runtime || '') + ' · key: ' + key + ' · total runs: ' + (s.total_runs || 0) + ' (' + (s.total_failures || 0) + ' failed)';
  const b = document.getElementById('auto-mod-badge');
  b.textContent = s.status || 'unknown';
  b.className = 'badge ' + (s.status === 'healthy' ? 'b-up' : s.status === 'failing' ? 'b-down' : 'b-archived');

  document.getElementById('auto-set-schedule').value = s.schedule || '';
  document.getElementById('auto-set-interval').value = s.expected_interval_min || 60;
  document.getElementById('auto-set-enabled').value = String(s.enabled ?? 1);

  let liveHtml = '';
  if (live.kind === 'sites') {
    const rows = (live.sites || []).map(x => {
      const stCls = x.uptime_status === 'up' ? 'b-up' : (x.uptime_status === 'down' ? 'b-down' : 'b-archived');
      return '<tr><td><strong>' + esc(x.domain) + '</strong>' + (x.is_inactive ? ' <span class="badge b-archived">inactive</span>' : '') + '</td>' +
        '<td><span class="badge ' + stCls + '">' + esc(x.uptime_status || 'unknown') + '</span></td>' +
        '<td>' + esc(x.ssl_provider || '—') + '</td>' +
        '<td>' + esc(x.ssl_expires_at || '—') + '</td>' +
        '<td style="color:var(--muted)">' + esc(autoFmtRelTime(x.last_checked_at)) + '</td></tr>';
    }).join('');
    liveHtml = '<div style="font-size:12px;margin-bottom:8px"><strong>Monitored Domains (' + live.up + '/' + live.total + ' up, ' + live.down + ' down)</strong></div>' +
      '<div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:8px"><table><thead><tr><th>Domain</th><th>Status</th><th>SSL</th><th>SSL Expires</th><th>Checked</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  } else if (live.kind === 'payment_accounts') {
    const rows = (live.accounts || []).map(a => {
      const stCls = a.status === 'ok' ? 'b-up' : (a.status === 'expiring_soon' ? 'b-sent' : 'b-down');
      return '<tr><td><strong>' + esc(a.client_name) + '</strong></td><td>' + esc(a.account_label) + '</td><td><code>' + esc(a.username) + '</code></td>' +
        '<td><span class="badge ' + stCls + '">' + esc(a.status) + '</span></td><td>' + esc(a.furthest_expiry || '—') + '</td></tr>';
    }).join('');
    liveHtml = '<div style="font-size:12px;margin-bottom:8px"><strong>Monitored Registrar &amp; Hosting Accounts (' + live.healthy + ' healthy, ' + live.warning + ' warning, ' + live.critical + ' critical)</strong></div>' +
      '<div style="max-height:240px;overflow-y:auto;border:1px solid var(--border);border-radius:8px"><table><thead><tr><th>Client</th><th>Account</th><th>Username</th><th>Status</th><th>Furthest Expiry</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  } else if (live.kind === 'leads_pipeline') {
    const c = live.counts || {};
    const st = live.settings || {};
    liveHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px">' +
      '<div class="card" style="padding:10px"><div class="kpi-label">Qualified</div><div style="font-size:18px;font-weight:700">' + (c.qualified || 0) + '</div></div>' +
      '<div class="card" style="padding:10px"><div class="kpi-label">Sent (1+)</div><div style="font-size:18px;font-weight:700">' + (c.sent || 0) + '</div></div>' +
      '<div class="card" style="padding:10px"><div class="kpi-label">Day-5 Follow-Up</div><div style="font-size:18px;font-weight:700">' + (c.followups || 0) + '</div></div>' +
      '<div class="card" style="padding:10px"><div class="kpi-label">Replied</div><div style="font-size:18px;font-weight:700;color:var(--green)">' + (c.replied || 0) + '</div></div>' +
      '<div class="card" style="padding:10px"><div class="kpi-label">Hard Bounced</div><div style="font-size:18px;font-weight:700;color:var(--red)">' + (c.hard_bounced || 0) + '</div></div>' +
      '<div class="card" style="padding:10px"><div class="kpi-label">DNC Registry</div><div style="font-size:18px;font-weight:700">' + (c.dnc_registry || 0) + '</div></div>' +
      '</div><div style="font-size:11.5px;color:var(--muted);margin-top:8px">Auto-Send: ' + (st.auto_send_enabled ? 'Enabled' : 'Disabled') + ' · Daily Cap: ' + (st.daily_cap || 0) + ' · Campaign: ' + esc(st.campaign || '') + '</div>';
  } else if (live.kind === 'spam_pipeline') {
    const c = live.counts || {};
    liveHtml = '<div style="font-size:12.5px;color:var(--text-soft)">Spam Prospects: <strong>' + (c.total || 0) + '</strong> total · ' + (c.new_cnt || 0) + ' new · ' + (c.sent_cnt || 0) + ' pitched · ' + (c.replied_cnt || 0) + ' replied · ' + (c.dnc_cnt || 0) + ' DNC</div>';
  } else if (live.kind === 'billing_summary') {
    liveHtml = '<div style="font-size:12.5px;color:var(--text-soft)">Unbilled Pass-Throughs: <strong>' + (live.unbilled_passthroughs || 0) + '</strong> · Open Invoices: <strong>' + (live.open_invoices || 0) + '</strong></div>';
  } else {
    liveHtml = '<div style="font-size:12px;color:var(--muted)">Last summary: ' + esc(s.last_summary || 'None recorded yet') + '</div>';
  }
  document.getElementById('auto-mod-live').innerHTML = liveHtml;

  document.getElementById('auto-mod-runs').innerHTML = runs.length ? '<table><thead><tr><th>When</th><th>Status</th><th>Duration</th><th>Summary / Error</th></tr></thead><tbody>' +
    runs.map(r => {
      const bCls = r.status === 'success' ? 'b-up' : (r.status === 'error' ? 'b-down' : 'b-archived');
      return '<tr><td style="white-space:nowrap">' + esc(autoFmtRelTime(r.created_at)) + '</td><td><span class="badge ' + bCls + '">' + esc(r.status) + '</span></td><td>' + esc(autoFmtDur(r.duration_ms)) + '</td><td>' + esc(r.error_message || r.summary || '—') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<div style="color:var(--muted)">No runs recorded yet.</div>';
}

async function saveAutomationServiceSettings() {
  if (!activeAutoDetailKey) return;
  const payload = {
    schedule: document.getElementById('auto-set-schedule').value.trim(),
    expected_interval_min: Number(document.getElementById('auto-set-interval').value || 60),
    enabled: document.getElementById('auto-set-enabled').value === '1',
  };
  const res = await fetch('/api/automations/' + encodeURIComponent(activeAutoDetailKey), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) { toast('Service settings saved!'); loadAutomations(); }
  else toast('Failed to save service settings', false);
}

let autoRefreshTimer = null;
let autoRunsCache = [];

function toggleAutoRefreshAutomations(on) {
  if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
  if (on) {
    autoRefreshTimer = setInterval(() => {
      if (document.getElementById('tab-automations').classList.contains('active')) loadAutomations();
    }, 30000);
  }
}

function autoFmtRelTime(isoStr) {
  if (!isoStr) return 'Never';
  const ts = Date.parse(isoStr.replace(' ', 'T') + (isoStr.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(ts)) return isoStr;
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return sec + 's ago';
  if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
  if (sec < 86400) return Math.floor(sec / 3600) + 'h ago';
  return Math.floor(sec / 86400) + 'd ago';
}

function autoFmtLocalTs(isoStr) {
  if (!isoStr) return '—';
  const ts = Date.parse(isoStr.replace(' ', 'T') + (isoStr.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(ts)) return isoStr;
  return new Date(ts).toLocaleString();
}

function autoFmtDur(ms) {
  const n = Number(ms || 0);
  if (!n) return '—';
  return n < 1000 ? (n + ' ms') : ((n / 1000).toFixed(2) + ' s');
}

async function runAutomationNow(key, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Running...'; }
  try {
    const res = await fetch('/api/automations/' + encodeURIComponent(key) + '/run', { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.ok) toast('Completed: ' + (d.summary || key));
    else toast('Run failed: ' + (d.error || 'Unknown error'), false);
    await loadAutomations();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Run Now'; }
  }
}

function filterRunsByService(key) {
  const sel = document.getElementById('auto-filter-service');
  if (sel) { sel.value = key; loadAutomations(); }
}

function showAutomationRunDetail(idx) {
  const r = autoRunsCache[idx];
  if (!r) return;
  let pretty = r.details_json || '{}';
  try { pretty = JSON.stringify(JSON.parse(pretty), null, 2); } catch {}
  alert(
    'Service: ' + (r.service_name || r.service_key) + '\\n' +
    'Status: ' + r.status + ' (' + autoFmtDur(r.duration_ms) + ')\\n' +
    'Time: ' + autoFmtLocalTs(r.created_at) + '\\n' +
    (r.summary ? 'Summary: ' + r.summary + '\\n' : '') +
    (r.error_message ? 'Error: ' + r.error_message + '\\n' : '') +
    '\\nDetails:\\n' + pretty
  );
}

async function loadAutomations() {
  const svcSel = document.getElementById('auto-filter-service');
  const stSel = document.getElementById('auto-filter-status');
  const svcKey = svcSel ? svcSel.value : '';
  const status = stSel ? stSel.value : '';
  const qs = '?limit=100' + (svcKey ? '&service_key=' + encodeURIComponent(svcKey) : '') + (status ? '&status=' + encodeURIComponent(status) : '');
  const d = await fetch('/api/automations' + qs).then(r => r.json());
  const k = d.kpis || {};
  const svcs = d.services || [];
  autoRunsCache = d.runs || [];

  document.getElementById('auto-kpi-healthy').textContent = (k.healthyCount || 0) + ' / ' + (k.totalServices || 0);
  document.getElementById('auto-kpi-healthy-sub').textContent = (k.staleCount || 0) + ' stale · ' + (k.failingCount || 0) + ' failing';
  document.getElementById('auto-kpi-runs').textContent = k.runs24h || 0;
  document.getElementById('auto-kpi-runs-sub').textContent = (k.errors24h || 0) + ' errors in last 24h';
  const failEl = document.getElementById('auto-kpi-fail');
  failEl.textContent = (k.failureRate24h || 0) + '%';
  failEl.className = 'kpi-val ' + ((k.failureRate24h || 0) > 10 ? 'red' : (k.failureRate24h || 0) > 0 ? 'amber' : 'green');
  document.getElementById('auto-kpi-fail-sub').textContent = (k.errors24h || 0) + ' / ' + (k.runs24h || 0) + ' failed';
  const attn = (k.failingCount || 0) + (k.staleCount || 0);
  const attnEl = document.getElementById('auto-kpi-attn');
  attnEl.textContent = attn;
  attnEl.className = 'kpi-val ' + (attn > 0 ? 'red' : 'green');
  document.getElementById('auto-kpi-attn-sub').textContent = attn > 0 ? 'Check failing or overdue services' : 'All active services nominal';

  if (svcSel && svcSel.options.length <= 1) {
    svcs.forEach(s => {
      const o = document.createElement('option');
      o.value = s.service_key;
      o.textContent = s.name;
      svcSel.appendChild(o);
    });
    if (svcKey) svcSel.value = svcKey;
  }

  const campStats = d.campaign_stats || {};
  const SVC_CAMPAIGN_MAP = {
    'pi-brave-industrial': 'bdg-us-industrial',
    'pi-brave-heartland': 'bdg-usa-heartland',
    'pi-npi-medical-scout': 'bdg-medical-dental',
    'pi-osm-nightly': 'bdg-local',
    'pi-opendata-scout': 'bdg-local',
    'pi-intent-feed-monitor': 'bdg-intent-feeds',
    'cf-spam-send': 'bdg-spam-buyers',
    'pi-source-expander': '__all__',
    'pi-growth-optimizer': '__all__',
    'pi-deep-crawl-enricher': '__all__',
    'pi-idle-value-worker': '__all__',
    'pi-brave-eom-sweeper': '__all__',
    'pi-upwork-monitor': '__all__',
  };
  const SCOUT_CAMPAIGN_KEYS = new Set([
    'pi-npi-medical-scout', 'pi-source-expander', 'pi-growth-optimizer',
    'pi-brave-industrial', 'pi-brave-heartland', 'pi-osm-nightly',
    'pi-opendata-scout', 'pi-brave-eom-sweeper', 'pi-idle-value-worker',
    'pi-deep-crawl-enricher', 'pi-intent-feed-monitor', 'pi-upwork-monitor',
  ]);

  const renderAutoCard = (s) => {
    const hs = s.health_state || 'unknown';
    const dotColor = hs === 'healthy' ? '#10b981' : hs === 'stale' ? '#f59e0b' : hs === 'failing' ? '#ef4444' : '#94a3b8';
    const badgeCls = hs === 'healthy' ? 'b-up' : hs === 'stale' ? 'b-sent' : hs === 'failing' ? 'b-down' : 'b-archived';
    const rtLabel = s.runtime === 'cloudflare_worker' ? 'Cloudflare Worker' : (s.runtime === 'bootpie_cron' ? 'bootpie Cron' : 'bootpie n8n');
    const isCf = s.runtime === 'cloudflare_worker' && s.category !== 'customer';
    const campSlug = SVC_CAMPAIGN_MAP[s.service_key];
    const cs = campSlug ? campStats[campSlug] : null;
    const campBarHtml = cs
      ? '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11.5px;background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.25);padding:6px 9px;border-radius:7px">' +
          '<span style="color:var(--muted)">' + esc(campSlug === '__all__' ? 'All Campaigns' : campSlug) + '</span>' +
          '<span><strong>' + (cs.sent_today || 0) + '</strong> sent today · Budget: <strong>' + (cs.daily_cap || 0) + '/day</strong></span>' +
        '</div>'
      : '';
    return '<div class="card" data-svc="' + esc(s.service_key) + '" onclick="openAutomationDetail(this.dataset.svc)" title="Click to inspect monitored targets, telemetry &amp; settings" style="cursor:pointer;padding:14px;border-left:3px solid ' + dotColor + ';display:flex;flex-direction:column;gap:8px;transition:transform .12s,border-color .12s">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">' +
        '<div><div style="font-weight:700;font-size:14px">' + esc(s.name) + '</div>' +
        '<div style="font-size:11px;color:var(--muted);margin-top:2px">' + esc(rtLabel) + ' · ' + esc(s.schedule || '') + '</div></div>' +
        '<span class="badge ' + badgeCls + '">' + esc(hs) + '</span>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:12px;background:var(--bg);padding:8px 10px;border-radius:8px;border:1px solid var(--border)">' +
        '<div><span style="color:var(--muted)">Last Ran:</span> <strong title="' + esc(autoFmtLocalTs(s.last_run_at)) + '">' + esc(autoFmtRelTime(s.last_run_at)) + '</strong></div>' +
        '<div><span style="color:var(--muted)">Duration:</span> <strong>' + esc(autoFmtDur(s.last_duration_ms)) + '</strong></div>' +
        '<div><span style="color:var(--muted)">24h Fail:</span> <strong class="' + (s.failure_rate_24h > 0 ? 'red' : 'green') + '">' + s.failure_rate_24h + '%</strong> (' + s.errors_24h + '/' + s.runs_24h + ')</div>' +
        '<div><span style="color:var(--muted)">7d Fail:</span> <strong>' + s.failure_rate_7d + '%</strong> (' + s.errors_7d + '/' + s.runs_7d + ')</div>' +
      '</div>' +
      campBarHtml +
      (s.last_error ? '<div style="font-size:11.5px;color:#f87171;background:rgba(239,68,68,.1);padding:6px 8px;border-radius:6px;word-break:break-word">Error (' + (s.consecutive_failures || 1) + 'x): ' + esc(s.last_error) + '</div>' : '') +
      (s.last_summary ? '<div style="font-size:12px;color:var(--text-soft);line-height:1.4">' + esc(s.last_summary) + '</div>' : '<div style="font-size:11.5px;color:var(--muted)">No run summary recorded yet.</div>') +
      '<div style="display:flex;gap:8px;margin-top:auto;padding-top:4px">' +
        '<button type="button" class="btn btn-sm btn-ghost" data-svc="' + esc(s.service_key) + '" onclick="event.stopPropagation();openAutomationDetail(this.dataset.svc)">Details</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-svc="' + esc(s.service_key) + '" onclick="event.stopPropagation();filterRunsByService(this.dataset.svc)">Filter Runs</button>' +
        (isCf ? '<button type="button" class="btn btn-sm" data-svc="' + esc(s.service_key) + '" onclick="event.stopPropagation();runAutomationNow(this.dataset.svc, this)">Run Now</button>' : '') +
      '</div>' +
    '</div>';
  };
  const byFrequency = (a, b) => {
    const ai = Number(a.expected_interval_min || 0) > 0 ? Number(a.expected_interval_min) : 999999;
    const bi = Number(b.expected_interval_min || 0) > 0 ? Number(b.expected_interval_min) : 999999;
    if (ai !== bi) return ai - bi;
    return String(a.name || '').localeCompare(String(b.name || ''));
  };
  const bdgSvcs = svcs.filter(s => s.category !== 'customer');
  const custSvcs = svcs.filter(s => s.category === 'customer').sort(byFrequency);
  const groups = [
    { key: 'infra', title: 'Infrastructure & Uptime', desc: 'Sites, self-healing, watchdog, analytics & push email', match: s => ['uptime', 'operations', 'inbox'].includes(s.category || 'operations') && !SCOUT_CAMPAIGN_KEYS.has(s.service_key) },
    { key: 'finance', title: 'Finance, Billing & Growth', desc: 'Invoices, ACH reconciliation, pass-throughs, card audits & daily advisor', match: s => ['billing', 'finance'].includes(s.category || '') },
    { key: 'leads', title: 'Leads & Outreach', desc: 'Auto-send, Day-5 follow-ups, Brevo signals & spam buyers', match: s => (s.category === 'leads') && !SCOUT_CAMPAIGN_KEYS.has(s.service_key) },
    { key: 'campaigns', title: 'Campaigns & Lead Scouts', desc: 'Active lead discovery bots, growth optimizer, daily email budgets & sent counts', match: s => SCOUT_CAMPAIGN_KEYS.has(s.service_key) || s.category === 'growth' },
    { key: 'marketing', title: 'Marketing & Client Reports', desc: 'Weekly SEO blog, monthly newsletter & GA4 client scorecards', match: s => s.category === 'marketing' },
    { key: 'security', title: 'Security & Backups', desc: 'SSL auto-renewal, security audits & encrypted off-site backups', match: s => ['security', 'backups'].includes(s.category || '') },
  ];
  const gridEl = document.getElementById('auto-services-grid');
  if (gridEl) {
    gridEl.style.display = 'flex';
    gridEl.style.flexDirection = 'column';
    gridEl.style.gap = '18px';
    const renderedKeys = new Set();
    const sections = groups.map(g => {
      const items = bdgSvcs.filter(s => !renderedKeys.has(s.service_key) && g.match(s)).sort(byFrequency);
      items.forEach(s => renderedKeys.add(s.service_key));
      if (!items.length) return '';
      const okCnt = items.filter(s => s.health_state === 'healthy').length;
      const attnCnt = items.filter(s => s.health_state === 'failing' || s.health_state === 'stale').length;
      const pillCls = attnCnt > 0 ? 'b-sent' : (okCnt === items.length ? 'b-up' : 'b-archived');
      const pillTxt = attnCnt > 0 ? (attnCnt + ' attention · ' + okCnt + '/' + items.length + ' ok') : (okCnt + '/' + items.length + ' healthy');
      return '<div style="border-top:1px solid var(--border);padding-top:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">' +
          '<div><strong style="font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--heading-accent)">' + esc(g.title) + '</strong>' +
          '<span style="font-size:11.5px;color:var(--muted);margin-left:8px">' + esc(g.desc) + '</span></div>' +
          '<span class="badge ' + pillCls + '">' + esc(pillTxt) + '</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px">' + items.map(renderAutoCard).join('') + '</div>' +
      '</div>';
    }).filter(Boolean);
    const other = bdgSvcs.filter(s => !renderedKeys.has(s.service_key)).sort(byFrequency);
    if (other.length) {
      sections.push('<div style="border-top:1px solid var(--border);padding-top:12px"><div style="margin-bottom:10px"><strong style="font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--heading-accent)">Other Services</strong></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px">' + other.map(renderAutoCard).join('') + '</div></div>');
    }
    gridEl.innerHTML = sections.join('');
  }
  const custSec = document.getElementById('auto-customer-section');
  const custGrid = document.getElementById('auto-customer-services-grid');
  const custCnt = document.getElementById('auto-customer-count');
  if (custSec && custGrid) {
    custSec.style.display = custSvcs.length ? 'block' : 'none';
    if (custCnt) custCnt.textContent = custSvcs.length + (custSvcs.length === 1 ? ' service' : ' services');
    custGrid.innerHTML = custSvcs.map(renderAutoCard).join('');
  }

  document.getElementById('auto-runs-body').innerHTML = autoRunsCache.length ? autoRunsCache.map((r, idx) => {
    const bCls = r.status === 'success' ? 'b-up' : (r.status === 'error' ? 'b-down' : 'b-archived');
    const msg = r.error_message ? ('<span class="red">' + esc(r.error_message) + '</span>') : esc(r.summary || '—');
    return '<tr>' +
      '<td style="white-space:nowrap" title="' + esc(autoFmtLocalTs(r.created_at)) + '">' + esc(autoFmtRelTime(r.created_at)) + '</td>' +
      '<td><strong>' + esc(r.service_name || r.service_key) + '</strong></td>' +
      '<td style="font-size:11.5px;color:var(--muted)">' + esc(r.runtime || '') + '</td>' +
      '<td><span class="badge b-closed">' + esc(r.trigger_type || 'cron') + '</span></td>' +
      '<td><span class="badge ' + bCls + '">' + esc(r.status) + '</span></td>' +
      '<td style="white-space:nowrap">' + esc(autoFmtDur(r.duration_ms)) + '</td>' +
      '<td style="max-width:380px;word-break:break-word">' + msg + '</td>' +
      '<td><button type="button" class="btn btn-sm btn-ghost" onclick="showAutomationRunDetail(' + idx + ')">Inspect</button></td>' +
    '</tr>';
  }).join('') : '<tr><td colspan="8" style="color:var(--muted)">No executions recorded yet. Trigger a Cloudflare task or wait for the next cron cycle.</td></tr>';
}

let lastEcoData = null;
let ecoViewMode = 'flow';

function setEcoView(mode) {
  ecoViewMode = mode;
  document.getElementById('eco-flow-wrap').style.display = mode === 'flow' ? 'block' : 'none';
  document.getElementById('eco-dept-grid').style.display = mode === 'cards' ? 'grid' : 'none';
  document.getElementById('btn-eco-flow').className = mode === 'flow' ? 'btn' : 'btn btn-ghost';
  document.getElementById('btn-eco-cards').className = mode === 'cards' ? 'btn' : 'btn btn-ghost';
}

function renderFlowSvg(t, a) {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const boxFill = isLight ? '#ffffff' : '#0f172a';
  const titleFill = isLight ? '#0f172a' : '#f8fafc';
  const subFill = isLight ? '#475569' : '#94a3b8';
  const box = (x, y, w, h, title, sub, stroke, badge, pkey) =>
    '<g class="eco-svg-node" data-pkey="' + esc(pkey || '') + '" onclick="openEcoProcessDetail(this.dataset.pkey)" role="button" tabindex="0">' +
    '<title>Click for full architecture details &amp; schedule</title>' +
    '<rect class="eco-card-bg" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" fill="' + boxFill + '" stroke="' + stroke + '" stroke-width="1.6" />' +
    '<text x="' + (x + 12) + '" y="' + (y + 22) + '" fill="' + titleFill + '" font-size="12" font-weight="700" font-family="Inter,sans-serif">' + esc(title) + '</text>' +
    '<text x="' + (x + w - 16) + '" y="' + (y + 18) + '" fill="' + stroke + '" font-size="11" font-weight="700" font-family="Inter,sans-serif" opacity="0.8">&#8599;</text>' +
    '<text x="' + (x + 12) + '" y="' + (y + 39) + '" fill="' + subFill + '" font-size="10.5" font-family="Inter,sans-serif">' + esc(sub) + '</text>' +
    (badge ? '<rect x="' + (x + 12) + '" y="' + (y + 47) + '" width="' + Math.min(w - 24, badge.length * 6.4 + 14) + '" height="17" rx="8" fill="' + stroke + '" fill-opacity="0.16" />' +
      '<text x="' + (x + 19) + '" y="' + (y + 59) + '" fill="' + stroke + '" font-size="10" font-weight="700" font-family="Inter,sans-serif">' + esc(badge) + '</text>' : '') +
    '</g>';
  const arrow = (d, color, label, lx, ly) =>
    '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2" marker-end="url(#arr-' + color.slice(1) + ')" />' +
    (label ? '<text x="' + lx + '" y="' + ly + '" fill="' + color + '" font-size="9.5" font-weight="600" font-family="Inter,sans-serif" text-anchor="middle">' + esc(label) + '</text>' : '');

  const colors = ['#10b981', '#f59e0b', '#3b82f6', '#a855f7'];
  const defs = '<defs>' + colors.map(c =>
    '<marker id="arr-' + c.slice(1) + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
    '<path d="M 0 1 L 10 5 L 0 9 z" fill="' + c + '" /></marker>'
  ).join('') + '</defs>';

  return '<svg viewBox="0 0 1180 636" style="width:100%;min-width:900px;height:auto;display:block">' + defs +
    // Track 1: Leads -> Clients -> Revenue (GREEN)
    '<text x="12" y="18" fill="#10b981" font-size="11" font-weight="700" letter-spacing="0.06em">1. SALES, LEADS &amp; REVENUE PIPELINE</text>' +
    box(12, 28, 195, 74, 'Lead Scout & Auditor', 'OSM · NPI · Expander · Dynamic Brave', '#10b981', (t.leadsAudited || 0) + ' audited · 0 dupes', 'sales_lead_scout') +
    arrow('M 207 65 L 245 65', '#10b981', 'upsert', 226, 58) +
    box(247, 28, 195, 74, 'Cakeboot SaaS Trials', 'try.cakeboot.com · *.cakeboot', '#10b981', '30d Sandbox · Auto-Lead', 'sales_cakeboot_saas_trials') +
    arrow('M 442 65 L 480 65', '#10b981', 'tag', 461, 58) +
    box(482, 28, 195, 74, 'Brevo Outreach & DNC', '297/300 Cap · Hot Opens · 5% Guard', '#10b981', (t.leadsWaitingApproval || 0) + ' queue · ' + (t.leadsSent || 0) + ' sent', 'sales_outreach_brevo') +
    arrow('M 677 65 L 715 65', '#10b981', 'won', 696, 58) +
    box(717, 28, 200, 74, 'Clients & Edge Invoices', 'Unpaid→Closed→Invoiced→Paid', '#10b981', (t.activeClients || 0) + ' clients · ' + (t.invoicesTotal || 0) + ' inv', 'fin_edge_invoicing') +
    arrow('M 917 65 L 955 65', '#10b981', 'pay', 936, 58) +
    box(957, 28, 210, 74, 'Revenue & Exec Digest', 'Citi · Zelle · #bdg-private 1st', '#10b981', '2026 Rev: ' + (isDashHidden() ? '••••••' : fmt(t.revenue2026)), 'fin_monthly_digest') +

    // Track 2: Expenses & Pass-Through Loop (AMBER)
    '<text x="12" y="142" fill="#f59e0b" font-size="11" font-weight="700" letter-spacing="0.06em">2. EXPENSES, PASS-THROUGHS &amp; TAX LEDGER LOOP</text>' +
    box(12, 152, 210, 74, 'Card Audit & Bills', 'CF Mon Audit · Chase · Namecheap', '#f59e0b', '62d Card Expiry Guard', 'fin_payment_audit') +
    arrow('M 222 189 L 270 189', '#f59e0b', 'parse', 246, 182) +
    box(272, 152, 210, 74, 'Finance Bridge (bootpie)', 'Chase · SBIC · Square · $27.25 Home', '#f59e0b', 'Deduplicated API', 'fin_bridge_backup') +
    arrow('M 482 189 L 530 189', '#f59e0b', 'POST', 506, 182) +
    box(532, 152, 210, 74, 'BDG Hub D1 Ledger', 'Single Source of Truth (Edge)', '#f59e0b', '2026 Exp: ' + (isDashHidden() ? '••••••' : fmt(t.expenses2026)), 'del_bdg_hub_edge') +
    arrow('M 742 189 L 790 189', '#f59e0b', 'flag', 766, 182) +
    box(792, 152, 180, 74, 'Billable Pass-Throughs', 'Client Domains & SSLs (1 AM)', '#f59e0b', (t.unbilledPassThroughs || 0) + ' queued to bill', 'fin_passthrough_reconcile') +
    // Feedback arrow from Billable Pass-Throughs UP into Clients & Edge Invoices!
    arrow('M 845 152 L 845 106', '#f59e0b', 'auto-invoice', 882, 132) +
    arrow('M 972 189 L 1005 189', '#f59e0b', 'sync', 988, 182) +
    box(1007, 152, 160, 74, 'Off-Site Backups', 'AES-256 KV + AX86 + CSV', '#f59e0b', '8-Wk Retention', 'sec_bootpie_backup') +

    // Track 3: Hosting, Uptime, SSL & AI Self-Healing (BLUE)
    '<text x="12" y="268" fill="#3b82f6" font-size="11" font-weight="700" letter-spacing="0.06em">3. SITES, HOSTING, SSL &amp; AI SELF-HEALING AUTOPILOT</text>' +
    box(12, 278, 235, 74, '20 Managed Domains', '14 CF Zones · 15-Yr Origin CA', '#3b82f6', (t.sitesUp || 0) + ' up · ' + (t.sitesDown || 0) + ' down', 'del_client_sites_scr') +
    arrow('M 247 315 L 295 315', '#3b82f6', '5,700+/d', 271, 308) +
    box(297, 278, 235, 74, '2-Min Uptime & SSL', 'bootpie Python + Free LE Renew', '#3b82f6', '~6s Check · Live D1 Sync', 'ops_uptime_monitor') +
    arrow('M 532 315 L 580 315', '#3b82f6', '2 fails', 556, 308) +
    box(582, 278, 250, 74, 'AI Site Self-Healer', 'cPanel UAPI · Safe Rollback', '#3b82f6', 'Auto-Fix + Slack Alert', 'ops_site_healer') +
    arrow('M 832 315 L 880 315', '#3b82f6', 'hourly', 856, 308) +
    box(882, 278, 285, 74, 'Automation Watchdog', '30+ CF & Pi Services · 1st-Pass Fix', '#3b82f6', 'Hourly CF + /automations', 'ops_automation_watchdog') +

    // Track 4: Push Inbox, Spam Monetization & AI Context Vault (PURPLE)
    '<text x="12" y="394" fill="#a855f7" font-size="11" font-weight="700" letter-spacing="0.06em">4. PUSH INBOX, SPAM MONETIZATION, VAULT &amp; SAAS</text>' +
    box(12, 404, 235, 74, 'CF Push Email Router', 'inbound.bdg + 5m n8n Filter + Dedup', '#a855f7', 'OAuth/OOO & Settled Guard', 'inbox_cf_email_push') +
    arrow('M 247 441 L 295 441', '#a855f7', 'triage', 271, 434) +
    box(297, 404, 235, 74, 'AI Triage & Spam Buyers', 'Gemini Filter + 50/d $10 EOY Offer', '#a855f7', '463+ Agency Buyers · 87% OFF', 'sales_spam_monetization') +
    arrow('M 532 441 L 580 441', '#a855f7', 'vault', 556, 434) +
    box(582, 404, 250, 74, 'AES-256 Vault & Security', '121+ Entries · Turnstile · Intake', '#a855f7', 'Zero Secrets in Git', 'sec_bitwarden_2fa') +
    arrow('M 832 441 L 880 441', '#a855f7', 'edge', 856, 434) +
    box(882, 404, 285, 74, 'Cakeboot SaaS & Live Map', '*.cakeboot.com · Auto-Synced', '#a855f7', 'Autonomy: ' + (a.score || 0) + '% -> 100%', 'del_cakeboot_saas_platform') +

    // Track 5: Growth Engine, 1-Click Checkout, Marketing & QA (EMERALD/AMBER/BLUE/PURPLE)
    '<text x="12" y="520" fill="#10b981" font-size="11" font-weight="700" letter-spacing="0.06em">5. GROWTH OPTIMIZER, 1-CLICK CHECKOUT, MARKETING &amp; DAILY QA</text>' +
    box(12, 530, 255, 74, 'Growth & Source Expander', '7:30 AM Rebalance · 1x/hr Discovery', '#10b981', 'Dynamic Brave · Pi 5 Bank', 'sales_source_expander') +
    arrow('M 267 567 L 305 567', '#10b981', 'convert', 286, 560) +
    box(307, 530, 255, 74, 'Square 1-Click & Intake', '$10/$95/$195 · Closed-Loop CSV', '#f59e0b', '/secure-intake · PayPal Ready', 'fin_closed_loop_lead_packs') +
    arrow('M 562 567 L 600 567', '#f59e0b', 'nurture', 581, 560) +
    box(602, 530, 265, 74, 'Marketing & Client Reports', 'Weekly Blog · Monthly Newsletter', '#3b82f6', 'GA4 + Uptime + Speed Scorecards', 'mkt_monthly_client_reports') +
    arrow('M 867 567 L 905 567', '#3b82f6', 'verify', 886, 560) +
    box(907, 530, 260, 74, 'Daily QA, ACH & CDN Audit', '9/9 QA · 11/11 Tests · AI Calls', '#a855f7', 'ACH Reconcile · Speed Checks', 'ops_automation_watchdog') +
    '</svg>';
}

async function loadCapacities() {
  const container = document.getElementById('cap-groups-container');
  if (!container) return;
  const d = await fetch('/api/capacities').then(r => r.json()).catch(() => ({}));
  if (!d.ok) { container.innerHTML = '<div class="card" style="color:var(--muted)">Failed to load capacities.</div>'; return; }
  const s = d.summary || {};
  document.getElementById('cap-kpi-ok').textContent = s.healthyCount ?? 0;
  document.getElementById('cap-kpi-warn').textContent = s.warnCount ?? 0;
  document.getElementById('cap-kpi-crit').textContent = s.critCount ?? 0;
  document.getElementById('cap-kpi-brevo').textContent = (s.brevoToday ?? 0) + ' / 300';
  document.getElementById('cap-updated').textContent = 'Updated ' + new Date().toLocaleTimeString();

  const f7El = document.getElementById('cap-brevo-7d');
  if (f7El) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    const cells = [];
    for (let i = 1; i <= 7; i++) {
      const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const iso = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
      const wd = dt.getDay(); // 0=Sun..6=Sat
      const isWeekday = wd >= 1 && wd <= 5;
      const isPrimeT1 = wd >= 2 && wd <= 4; // Tue-Thu
      const afterHold = iso >= '2027-01-05';
      const t1 = (afterHold && isPrimeT1) ? 232 : 0;
      const fu = isWeekday ? 35 : 10;
      const sp = isWeekday ? 18 : 8;
      const est = Math.min(300, t1 + fu + sp);
      const tag = !afterHold ? 'Hold + FU' : (isPrimeT1 ? 'T1 + FU' : (isWeekday ? 'FU only' : 'Wknd FU'));
      const col = t1 > 0 ? 'var(--accent)' : (isWeekday ? 'var(--amber)' : 'var(--muted)');
      cells.push(
        '<div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:7px 8px;text-align:center">' +
        '<div style="font-size:11px;color:var(--muted);font-weight:600">' + days[wd] + ' ' + (dt.getMonth() + 1) + '/' + dt.getDate() + '</div>' +
        '<div style="font-size:16px;font-weight:800;margin:2px 0;color:' + col + '">~' + est + '</div>' +
        '<div style="font-size:10px;color:var(--muted)">' + tag + '</div>' +
        '</div>'
      );
    }
    f7El.innerHTML = cells.join('');
  }

  const metrics = d.metrics || [];
  const capSev = (m) => {
    const p = Number(m.pct || 0);
    const w = Number(m.warn_pct || 75);
    const c = Number(m.crit_pct || 85);
    return p >= c ? 2 : p >= w ? 1 : 0;
  };
  const byProv = new Map();
  metrics.forEach(m => {
    const p = m.provider || 'Other';
    if (!byProv.has(p)) byProv.set(p, []);
    byProv.get(p).push(m);
  });

  // Sort items inside each group: CRITICAL -> WATCH -> OK, then highest %
  // Sort groups: any group with CRITICAL/WATCH first, then Cloudflare pinned up top, then highest %
  const sortedGroups = Array.from(byProv.entries()).map(([prov, items]) => {
    const sortedItems = items.slice().sort((a, b) => (capSev(b) - capSev(a)) || (Number(b.pct || 0) - Number(a.pct || 0)));
    const maxSev = sortedItems.reduce((mx, x) => Math.max(mx, capSev(x)), 0);
    const maxPct = sortedItems.reduce((mx, x) => Math.max(mx, Number(x.pct || 0)), 0);
    return [prov, sortedItems, maxSev, maxPct];
  }).sort((a, b) => {
    if (b[2] !== a[2]) return b[2] - a[2];
    const aCf = /^cloudflare$/i.test(a[0]) ? 1 : 0;
    const bCf = /^cloudflare$/i.test(b[0]) ? 1 : 0;
    if (bCf !== aCf) return bCf - aCf;
    return b[3] - a[3];
  });

  const html = [];
  for (const [prov, items] of sortedGroups) {
    const cards = items.map(m => {
      const pct = Math.max(0, Math.min(100, Number(m.pct || 0)));
      const warn = Number(m.warn_pct || 75);
      const crit = Number(m.crit_pct || 85);
      const color = pct >= crit ? '#ef4444' : pct >= warn ? '#f59e0b' : '#10b981';
      const badgeCls = pct >= crit ? 'b-down' : pct >= warn ? 'b-sent' : 'b-up';
      const badgeTxt = pct >= crit ? 'CRITICAL' : pct >= warn ? 'WATCH' : 'OK';
      const usedTxt = m.limit_value > 0 ? (Number(m.used_value).toLocaleString() + ' / ' + Number(m.limit_value).toLocaleString() + ' ' + (m.unit || '')) : (Number(m.used_value).toLocaleString() + ' ' + (m.unit || ''));
      return '<div class="card" style="padding:14px;border-left:3px solid ' + color + ';display:flex;flex-direction:column;gap:8px">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">' +
          '<div style="font-weight:700;font-size:13.5px">' + esc(m.label) + '</div>' +
          '<span class="badge ' + badgeCls + '">' + badgeTxt + ' · ' + pct.toFixed(1) + '%</span>' +
        '</div>' +
        '<div style="height:8px;background:var(--bg);border:1px solid var(--border);border-radius:999px;overflow:hidden">' +
          '<div style="height:100%;width:' + pct + '%;background:' + color + ';border-radius:999px"></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-soft)">' +
          '<strong>' + esc(usedTxt) + '</strong>' +
          '<span style="color:var(--muted)">' + esc(m.reset_note || '') + '</span>' +
        '</div>' +
        (m.upgrade_hint ? '<div style="font-size:11.5px;color:var(--muted);border-top:1px solid var(--border);padding-top:6px">' + esc(m.upgrade_hint) + '</div>' : '') +
      '</div>';
    }).join('');
    html.push(
      '<div style="border-top:1px solid var(--border);padding-top:12px">' +
        '<div style="margin-bottom:10px"><strong style="font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--heading-accent)">' + esc(prov) + '</strong></div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px">' + cards + '</div>' +
      '</div>'
    );
  }
  container.innerHTML = html.length ? html.join('') : '<div class="card" style="color:var(--muted)">No capacity metrics reported yet. Bootpie sync_capacities.py populates this hourly.</div>';
}

async function loadEcosystem() {
  updateDashPrivacyBtn();
  const d = await fetch('/api/ecosystem').then(r => r.json());
  lastEcoData = d;
  const a = d.autonomy || {};
  const t = d.liveTelemetry || {};
  document.getElementById('eco-score').textContent = (a.score || 0) + '%';
  document.getElementById('eco-bar').style.width = (a.score || 0) + '%';
  document.getElementById('eco-legend').innerHTML =
    '<span class="dot dot-autopilot"></span>' + (a.autopilot || 0) + ' Autopilot &nbsp;' +
    '<span class="dot dot-approval"></span>' + (a.approval || 0) + ' 1-Click &nbsp;' +
    '<span class="dot dot-planned"></span>' + (a.planned || 0) + ' Planned';

  document.getElementById('eco-svg-container').innerHTML = renderFlowSvg(t, a);
  setEcoView(ecoViewMode);

  const depts = [
    { key: 'sales', title: 'Sales & Lead Gen' },
    { key: 'finance', title: 'Finance & Billing' },
    { key: 'operations', title: 'Operations & Hosting' },
    { key: 'inbox', title: 'Inbox, Spam & Privacy' },
    { key: 'security', title: 'Security, Vault & Backups' },
    { key: 'delivery', title: 'Client Delivery & Apps' },
  ];

  const grouped = {};
  (d.processes || []).forEach(p => {
    if (!grouped[p.department]) grouped[p.department] = [];
    grouped[p.department].push(p);
  });

  document.getElementById('eco-dept-grid').innerHTML = depts.map(dep => {
    const items = grouped[dep.key] || [];
    const liveCnt = items.filter(x => x.status === 'live').length;
    const rowsHtml = items.map(p => {
      const dotCls = p.status === 'planned' ? 'dot-planned' : ('dot-' + p.autonomy);
      const badgeTxt = p.status === 'planned' ? 'Planned' : (p.status === 'paused' ? 'Paused' : (p.autonomy === 'autopilot' ? 'Auto' : '1-Click'));
      const badgeCls = p.status === 'planned' || p.status === 'paused' ? 'b-archived' : (p.autonomy === 'autopilot' ? 'b-up' : 'b-sent');
      return '<div class="eco-proc" data-pkey="' + esc(p.process_key) + '" onclick="openEcoProcessDetail(this.dataset.pkey)" title="Click for architecture notes, schedule &amp; quick links" style="cursor:pointer;border-radius:8px;padding:8px;margin:-4px -6px;transition:background .12s"><div style="display:flex;align-items:flex-start">' +
        '<span class="dot ' + dotCls + '"></span>' +
        '<div><div style="font-weight:600;color:var(--text)">' + esc(p.name) + '</div>' +
        '<div style="font-size:11px;color:var(--muted)">' + esc(p.tool_stack) + (p.schedule ? ' · ' + esc(p.schedule) : '') + '</div></div></div>' +
        '<span class="badge ' + badgeCls + '" style="flex-shrink:0">' + badgeTxt + '</span></div>';
    }).join('') || '<div style="font-size:12px;color:var(--muted)">No processes synced yet.</div>';
    return '<div class="eco-dept"><h3>' + dep.title + '<span style="font-size:11px;color:var(--muted)">' + liveCnt + '/' + items.length + ' live</span></h3>' + rowsHtml + '</div>';
  }).join('');

  document.getElementById('eco-terminal').innerHTML =
    '<div style="color:#60a5fa">$ bdg status --live</div>' +
    '<div>active_clients        <strong style="color:#34d399">' + (t.activeClients || 0) + '</strong></div>' +
    '<div>sites_monitored       <strong style="color:#34d399">' + (t.sitesUp || 0) + ' up</strong> / <span style="color:#f87171">' + (t.sitesDown || 0) + ' down</span> (' + (t.sitesTotal || 0) + ' total)</div>' +
    '<div>invoices_managed      <strong>' + (t.invoicesTotal || 0) + '</strong> (' + (t.openInvoices || 0) + ' open)</div>' +
    '<div>leads_audited         <strong style="color:#60a5fa">' + (t.leadsAudited || 0) + '</strong> (' + (t.leadsSent || 0) + ' sent)</div>' +
    '<div>waiting_on_you        <strong style="color:#fbbf24">' + ((t.leadsWaitingApproval || 0) + (t.unbilledPassThroughs || 0)) + '</strong> (' + (t.leadsWaitingApproval || 0) + ' leads, ' + (t.unbilledPassThroughs || 0) + ' pass-throughs)</div>' +
    '<div>autonomy_score        <strong style="color:#34d399">' + (a.score || 0) + '%</strong> (' + (a.autopilot || 0) + ' autopilot / ' + (a.total || 0) + ' total)</div>';

  const interrupts = [
    { t: 'Qualified Leads to Approve', v: (t.leadsWaitingApproval || 0) + ' ready', c: t.leadsWaitingApproval ? 'amber' : 'green' },
    { t: 'Unbilled Client Pass-Throughs', v: (t.unbilledPassThroughs || 0) + ' flagged', c: t.unbilledPassThroughs ? 'red' : 'green', click: 'openUnbilledPassThroughs();' },
    { t: 'Domains Flagged Down', v: (t.sitesDown || 0) + ' legacy/down', c: t.sitesDown ? 'amber' : 'green' },
    { t: 'Open Invoices (Awaiting Pay)', v: (t.openInvoices || 0) + ' open', c: 'blue' },
    { t: 'Money / Spend / DNS Guard', v: '1-Click Approval', c: 'amber' },
    { t: 'Live Client Emails', v: 'Preview + Approve', c: 'amber' },
  ];
  document.getElementById('eco-interrupts').innerHTML = interrupts.map(x =>
    '<div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:8px 10px' + (x.click ? ';cursor:pointer' : '') + '"' + (x.click ? ' onclick="' + x.click + '"' : '') + '>' +
    '<div style="color:var(--muted);font-size:11px">' + x.t + '</div>' +
    '<div class="' + x.c + '" style="font-weight:700;margin-top:2px">' + x.v + '</div></div>'
  ).join('');
}

function openEcoProcessDetail(pkey) {
  const list = (lastEcoData && lastEcoData.processes) || [];
  const p = list.find(x => x.process_key === pkey);
  if (!p) return;
  document.getElementById('eco-mod-title').textContent = p.name || pkey;
  document.getElementById('eco-mod-dept').textContent = 'Department: ' + String(p.department || 'operations').toUpperCase() + (p.n8n_workflow_id ? (' · n8n ID: ' + p.n8n_workflow_id) : '');
  const b = document.getElementById('eco-mod-badge');
  b.textContent = p.status || 'live';
  b.className = 'badge ' + (p.status === 'live' ? 'b-up' : (p.status === 'planned' ? 'b-sent' : 'b-archived'));
  document.getElementById('eco-mod-autonomy').textContent = p.autonomy === 'autopilot' ? 'Autopilot (Hands-Off)' : (p.autonomy === 'approval' ? '1-Click Human Approval' : String(p.autonomy || 'Manual'));
  document.getElementById('eco-mod-schedule').textContent = p.schedule || 'On-Demand / Continuous';
  document.getElementById('eco-mod-stack').textContent = p.tool_stack || '—';
  document.getElementById('eco-mod-key').textContent = p.process_key || '';
  document.getElementById('eco-mod-synced').textContent = p.last_synced_at ? autoFmtRelTime(p.last_synced_at) : '—';
  document.getElementById('eco-mod-notes').textContent = p.notes || 'No additional notes recorded.';

  const tabMap = { sales: 'leads', finance: 'ledger', operations: 'automations', inbox: 'automations', security: 'vault', delivery: 'sites' };
  const labelMap = { leads: 'Open Leads & Outreach →', ledger: 'Open Financial Ledger →', automations: 'Open Automation Health →', vault: 'Open Secret Vault →', sites: 'Open Sites & SSL Registry →' };
  const targetTab = (pkey === 'sales_spam_monetization') ? 'monetize' : (tabMap[p.department] || 'automations');
  const jBtn = document.getElementById('eco-mod-jump-btn');
  jBtn.textContent = targetTab === 'monetize' ? 'Open Lead Monetization →' : (labelMap[targetTab] || 'Open Dashboard →');
  jBtn.onclick = () => {
    document.getElementById('eco-detail-modal').classList.remove('open');
    showTab(targetTab, null, true);
  };
  document.getElementById('eco-detail-modal').classList.add('open');
}

function copyEcosystemBrief() {
  if (!lastEcoData) return;
  const a = lastEcoData.autonomy || {};
  const t = lastEcoData.liveTelemetry || {};
  const lines = [
    '# BDG Live Ecosystem Snapshot (' + new Date().toISOString().slice(0, 10) + ')',
    'Autonomy Score: ' + a.score + '% (' + a.autopilot + ' Autopilot, ' + a.approval + ' 1-Click, ' + a.planned + ' Planned)',
    'Live Metrics: ' + t.activeClients + ' active clients | ' + t.sitesUp + '/' + t.sitesTotal + ' sites up | ' + t.invoicesTotal + ' invoices | ' + t.leadsAudited + ' leads audited (' + t.leadsWaitingApproval + ' waiting review)',
    '',
    '## Active & Planned Processes',
    ...(lastEcoData.processes || []).map(p => '- [' + p.department.toUpperCase() + '] ' + p.name + ' (' + p.status + ' / ' + p.autonomy + ') — ' + p.tool_stack + (p.schedule ? ' [' + p.schedule + ']' : ''))
  ];
  navigator.clipboard.writeText(lines.join('\\n')).then(() => toast('Live AI Ecosystem Brief copied to clipboard!'));
}

let svcCache = {};
let svcList = [];
let teamCache = {};

async function loadServices() {
  const d = await fetch('/api/services').then(r => r.json());
  svcList = d.services || [];
  svcCache = {};
  for (const s of svcList) svcCache[s.id] = s;
  const catSel = document.getElementById('svc-cat-filter');
  const curCat = catSel?.value || 'all';
  const cats = [...new Set(svcList.map(s => s.category_name))].sort();
  if (catSel) {
    catSel.innerHTML = '<option value="all">All Categories</option>' +
      cats.map(c => '<option value="' + esc(c) + '"' + (curCat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
  }
  renderServicesTable();
}

function renderServicesTable() {
  const cat = document.getElementById('svc-cat-filter')?.value || 'all';
  const st = document.getElementById('svc-status-filter')?.value || 'all';
  const rows = svcList.filter(s => (cat === 'all' || s.category_name === cat) && (st === 'all' || s.status === st));
  document.getElementById('services-body').innerHTML = rows.map(s => {
    const nextSt = s.status === 'active' ? 'inactive' : 'active';
    return '<tr><td><strong>' + esc(s.category_name) + '</strong></td><td>' + esc(s.name) + '</td>' +
      '<td><span class="badge b-' + esc(s.status) + '">' + esc(fmtLabel(s.status)) + '</span></td>' +
      '<td><div style="display:flex;gap:6px;align-items:center">' +
      '<button class="btn btn-sm btn-ghost" onclick="openServiceModal(' + s.id + ')">Edit</button>' +
      '<button class="btn btn-sm btn-ghost" onclick="toggleService(' + s.id + ', \\'' + nextSt + '\\')">' + (s.status === 'active' ? 'Deactivate' : 'Activate') + '</button>' +
      '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteService(' + s.id + ')">Delete</button>' +
      '</div></td></tr>';
  }).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px;">No services match these filters.</td></tr>';
}

function openServiceModal(id) {
  const s = id ? svcCache[id] : null;
  document.getElementById('svc-modal-title').textContent = s ? 'Edit Service' : 'Add Service';
  document.getElementById('svc-id').value = s ? s.id : '';
  document.getElementById('svc-cat').value = s ? s.category_name : 'Websites';
  document.getElementById('svc-name').value = s ? s.name : '';
  document.getElementById('svc-status').value = s ? s.status : 'active';
  document.getElementById('svc-modal').classList.add('open');
}

async function submitService() {
  const id = document.getElementById('svc-id').value;
  const payload = {
    category_name: document.getElementById('svc-cat').value,
    name: document.getElementById('svc-name').value,
    status: document.getElementById('svc-status').value,
  };
  const res = await fetch(id ? ('/api/services/' + id) : '/api/services', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  closeModal('svc-modal');
  if (res.ok) { toast(id ? 'Service updated!' : 'Service added!'); loadServices(); }
  else toast('Failed to save service', false);
}

async function toggleService(id, status) {
  await fetch('/api/services/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
  toast('Service marked ' + fmtLabel(status));
  loadServices();
}

async function deleteService(id) {
  if (!confirm('Delete this service from the catalog?')) return;
  await fetch('/api/services/' + id, { method: 'DELETE' });
  toast('Service deleted');
  loadServices();
}

async function loadTeam() {
  const role = document.getElementById('team-role-filter').value;
  const st = document.getElementById('team-status-filter')?.value || 'all';
  const d = await fetch('/api/team?role=' + encodeURIComponent(role) + '&status=' + encodeURIComponent(st)).then(r => r.json());
  teamCache = {};
  document.getElementById('team-body').innerHTML = (d.team || []).map(m => {
    teamCache[m.id] = m;
    return '<tr><td><strong>' + esc(m.name) + '</strong></td><td><span class="badge b-closed">' + esc(fmtLabel(m.role)) + '</span></td>' +
      '<td>' + esc(m.email || '—') + '</td><td>' + esc(m.mobile || '—') + '</td>' +
      '<td>' + esc([m.city, m.state].filter(Boolean).join(', ') || '—') + '</td>' +
      '<td><span class="badge b-' + esc(m.status) + '">' + esc(fmtLabel(m.status)) + '</span></td>' +
      '<td><div style="display:flex;gap:6px;align-items:center">' +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="openTeamModal(' + m.id + ')">Edit</button><button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteTeamMember(' + m.id + ')">Delete</button>' : '<span style="color:var(--muted)">—</span>') +
      '</div></td></tr>';
  }).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px;">No team members match these filters.</td></tr>';
}

async function deleteTeamMember(id) {
  const m = teamCache[id];
  if (!confirm('Permanently delete team member "' + (m ? m.name : ('#' + id)) + '"?')) return;
  const res = await fetch('/api/team/' + id, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    toast('Team member deleted');
    loadTeam();
    if (document.getElementById('tab-employees').classList.contains('active')) loadEmployees();
  } else {
    toast(d.error || 'Failed to delete member', false);
  }
}

function toggleTmClientsAll(checked) {
  document.querySelectorAll('.tm-client-cb').forEach(cb => { cb.disabled = checked; if (checked) cb.checked = false; });
}

async function openTeamModal(id) {
  const m = id ? teamCache[id] : null;
  const errEl = document.getElementById('tm-err');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  document.getElementById('team-modal-title').textContent = m ? 'Edit Team Member' : 'Add Team Member';
  document.getElementById('tm-id').value = m ? m.id : '';
  document.getElementById('tm-name').value = m ? m.name : '';
  document.getElementById('tm-role').value = m ? m.role : 'partner';
  document.getElementById('tm-email').value = m ? (m.email || '') : '';
  document.getElementById('tm-mobile').value = m ? (m.mobile || '') : '';
  document.getElementById('tm-city').value = m ? (m.city || '') : '';
  document.getElementById('tm-state').value = m ? (m.state || '') : '';
  document.getElementById('tm-status').value = m ? (m.status || 'active') : 'active';
  if (!clientsList || !clientsList.length) {
    const cd = await fetch('/api/clients').then(r => r.json()).catch(() => ({ clients: [] }));
    clientsList = cd.clients || [];
  }
  let assigned = [];
  if (m && m.managed_client_ids) {
    try { assigned = JSON.parse(m.managed_client_ids); } catch { assigned = []; }
  }
  const hasAll = Array.isArray(assigned) && assigned.includes('all');
  const allCb = document.getElementById('tm-clients-all');
  if (allCb) allCb.checked = hasAll;
  const listEl = document.getElementById('tm-clients-list');
  if (listEl) {
    listEl.innerHTML = (clientsList || []).map(c => {
      const checked = !hasAll && (assigned.includes(c.id) || assigned.includes(String(c.id)));
      return '<label style="display:flex;gap:6px;align-items:center;cursor:pointer;margin:0">' +
        '<input type="checkbox" class="tm-client-cb" value="' + c.id + '" style="width:auto"' + (checked ? ' checked' : '') + (hasAll ? ' disabled' : '') + ' />' +
        '<span>' + esc(c.name) + '</span></label>';
    }).join('') || '<span style="color:var(--muted)">No clients found.</span>';
  }
  document.getElementById('team-modal').classList.add('open');
}

async function submitTeam() {
  const id = document.getElementById('tm-id').value;
  const errEl = document.getElementById('tm-err');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  const allChecked = Boolean(document.getElementById('tm-clients-all')?.checked);
  const selectedIds = [...document.querySelectorAll('.tm-client-cb:checked')].map(cb => Number(cb.value)).filter(Boolean);
  const managed_client_ids = allChecked ? ['all'] : selectedIds;
  const roleVal = document.getElementById('tm-role').value;
  if (roleVal !== 'candidate' && managed_client_ids.length === 0) {
    const msg = 'Clients managed is required — select All Clients or at least one client.';
    if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
    toast(msg, false);
    return;
  }
  const payload = {
    name: document.getElementById('tm-name').value.trim(),
    role: roleVal,
    email: document.getElementById('tm-email').value.trim(),
    mobile: document.getElementById('tm-mobile').value.trim(),
    city: document.getElementById('tm-city').value.trim(),
    state: document.getElementById('tm-state').value.trim(),
    status: document.getElementById('tm-status').value,
    managed_client_ids,
  };
  const res = await fetch(id ? ('/api/team/' + id) : '/api/team', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) {
    closeModal('team-modal');
    toast(id ? 'Member updated!' : 'Member added!');
    loadTeam();
    if (document.getElementById('tab-employees').classList.contains('active')) loadEmployees();
  } else {
    const msg = d.error || 'Failed to save member';
    if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
    toast(msg, false);
    if (res.status === 409) document.getElementById('tm-email').focus();
  }
}

let lastEmpData = null;

function roleBadgeStyle(role) {
  const map = {
    admin: { bg: 'linear-gradient(135deg,#f59e0b,#d97706)', label: 'Admin', tip: 'Admin · Full System Access', icon: '&#9819;' },
    director: { bg: 'linear-gradient(135deg,#8b5cf6,#6d28d9)', label: 'Director', tip: 'Director · Operations Lead', icon: '&#9670;' },
    partner: { bg: 'linear-gradient(135deg,#3b82f6,#1d4ed8)', label: 'Partner', tip: 'Partner · Collaborator', icon: '&#9733;' },
    associate: { bg: 'linear-gradient(135deg,#10b981,#059669)', label: 'Associate', tip: 'Associate · Team Member', icon: '&#9679;' },
  };
  return map[role] || map.associate;
}

function initialsOf(name) {
  return String(name || '?').split(/[\\s._-]+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('') || '?';
}

function renderEmpRoster() {
  if (!lastEmpData) return;
  const role = document.getElementById('emp-role-filter').value;
  const list = (lastEmpData.team || []).filter(m => role === 'all' || m.role === role);
  document.getElementById('emp-roster-body').innerHTML = list.map(m => {
    teamCache[m.id] = m;
    const rb = roleBadgeStyle(m.role);
    const loc = [m.city, m.state].filter(Boolean).join(', ') || '—';
    const contact = [m.email, m.mobile].filter(Boolean).join(' · ') || '—';
    return '<tr>' +
      '<td><div style="display:flex;align-items:center;gap:10px">' +
        '<div class="avatar-circle" style="width:28px;height:28px;font-size:11px;flex-shrink:0">' + esc(initialsOf(m.name)) + '</div>' +
        '<strong>' + esc(m.name) + '</strong>' +
      '</div></td>' +
      '<td><span class="badge tip tip-c" style="background:' + rb.bg + ';color:#fff;display:inline-flex;align-items:center;gap:4px" data-tip="' + esc(rb.tip) + '">' + rb.icon + ' ' + esc(rb.label) + '</span></td>' +
      '<td style="font-size:12px;color:var(--text-soft)">' + esc(contact) + '</td>' +
      '<td style="font-size:12px;color:var(--muted)">' + esc(loc) + '</td>' +
      '<td><span class="badge b-' + esc(m.status) + '">' + esc(fmtLabel(m.status)) + '</span></td>' +
      '<td><button class="btn btn-sm btn-ghost" onclick="openTeamModal(' + m.id + ')">Edit</button></td>' +
    '</tr>';
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px">No team members match this role filter.</td></tr>';
}

async function loadEmployees() {
  const d = await fetch('/api/employee-dashboard?year=' + encodeURIComponent(CURRENT_YEAR)).then(r => r.json());
  lastEmpData = d;
  renderEmpView();
}

function renderEmpView() {
  if (!lastEmpData) return;
  updateDashPrivacyBtn();
  const d = lastEmpData;
  const k = d.kpis || {};
  const rc = k.roleCounts || {};
  const hidden = isDashHidden();
  const empCards = [
    { l: 'Active Team', v: k.activeTeam || 0, s: (rc.director || 0) + ' Director · ' + (rc.partner || 0) + ' Partners · ' + (rc.associate || 0) + ' Associates · ' + (k.inactiveTeam || 0) + ' Inactive', c: 'blue' },
    ...(d.canViewFinance ? [{ l: CURRENT_YEAR + ' Contractor Spend', v: fmtVis(k.contractorTotal), s: hidden ? 'Hidden' : ((k.contractorPayoutCount || 0) + ' payouts · ' + (k.contractorPctOfRev || 0) + '% of ' + CURRENT_YEAR + ' rev'), c: 'amber' }] : []),
    { l: 'Hiring Pipeline', v: k.realApplicants || 0, s: (k.applicantsNew || 0) + ' new · ' + (k.applicantsReviewing || 0) + ' reviewing · ' + (k.applicantsHired || 0) + ' hired', c: 'green' },
    { l: 'Managed Workload', v: (k.activeClients || 0) + ' Clients', s: (k.sitesUp || 0) + '/' + (k.sitesTotal || 0) + ' sites up' + (k.sitesDown ? ' · ' + k.sitesDown + ' down' : ''), c: k.sitesDown ? 'amber' : 'green' },
  ];
  document.getElementById('emp-kpi-cards').innerHTML = empCards.map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  renderEmpRoster();

  const payoutsEl = document.getElementById('emp-payouts-body');
  if (payoutsEl) {
    payoutsEl.innerHTML = (d.contractorPayouts || []).map(p =>
      '<tr><td style="white-space:nowrap">' + esc(p.tx_date) + '</td><td>' + esc(p.description) + '</td><td>' + esc(fmtLabel(p.payment_source)) + '</td><td><strong>' + fmtVis(p.amount) + '</strong></td></tr>'
    ).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:16px">No contractor payouts logged for 2026.</td></tr>';
  }

  document.getElementById('emp-apps-body').innerHTML = (d.recentApplicants || []).map(a =>
    '<tr><td><strong>' + esc(a.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(a.email) + '</div></td>' +
    '<td style="font-size:12px">' + esc([a.city, a.state].filter(Boolean).join(', ') || '—') + '<div style="font-size:11px;color:var(--muted)">' + esc(a.schedule || '') + '</div></td>' +
    '<td><span class="badge b-' + (a.status === 'hired' ? 'up' : a.status === 'reviewing' ? 'closed' : 'invoiced') + '">' + esc(fmtLabel(a.status)) + '</span></td></tr>'
  ).join('') || '<tr><td colspan="3" style="text-align:center;color:var(--muted);padding:16px">No active applicants.</td></tr>';

  const clientsHtml = (d.activeClients || []).map(cl =>
    '<span class="chip"><strong>' + esc(cl.name) + '</strong>' + (cl.recurring_amount ? ' · ' + fmtVis(cl.recurring_amount) : '') + '</span>'
  ).join('');
  const svcHtml = (d.serviceCoverage || []).map(s =>
    '<span class="chip">' + esc(s.category_name) + ' (' + s.cnt + ')</span>'
  ).join('');
  document.getElementById('emp-workload-summary').innerHTML =
    '<div style="font-size:11px;text-transform:uppercase;color:var(--muted);font-weight:700">Active &amp; Retiring Clients</div><div class="chip-row">' + (clientsHtml || '<span class="chip">None</span>') + '</div>' +
    '<div style="font-size:11px;text-transform:uppercase;color:var(--muted);font-weight:700;margin-top:12px">Active Service Lines</div><div class="chip-row">' + (svcHtml || '<span class="chip">None</span>') + '</div>';
}

async function loadSettings() {
  const d = await fetch('/api/settings').then(r => r.json());
  const s = d.settings || {};
  const rt = d.runtime || {};
  document.getElementById('set-company-name').value = s.company_name || '';
  document.getElementById('set-legal-name').value = s.legal_name || '';
  document.getElementById('set-tagline').value = s.tagline || '';
  document.getElementById('set-website').value = s.website || '';
  document.getElementById('set-location').value = s.location || '';
  document.getElementById('set-timezone').value = s.timezone || 'America/Los_Angeles';
  document.getElementById('set-currency').value = s.currency || 'USD';
  document.getElementById('set-billing-email').value = s.billing_email || '';
  document.getElementById('set-outreach-email').value = s.outreach_email || '';
  document.getElementById('set-phone').value = s.phone || '';
  document.getElementById('set-inv-prefix').value = s.invoice_prefix || 'BDG-';
  document.getElementById('set-pay-terms').value = s.payment_terms || 'Net 30';
  document.getElementById('set-tax-rate').value = s.default_tax_rate ?? 0;
  document.getElementById('set-pay-methods').value = s.payment_methods || '';
  document.getElementById('set-outreach-cap').value = s.outreach_daily_cap ?? 0;
  document.getElementById('set-inv-footer').value = s.invoice_footer || '';
  document.getElementById('set-admin-name').value = s.admin_display_name || 'admin';
  document.getElementById('set-admin-avatar').value = s.admin_avatar_url || '';
  const ttlEl = document.getElementById('set-session-ttl');
  if (ttlEl) ttlEl.value = String(s.session_ttl_days || 7);

  const bEn = document.getElementById('set-brave-enabled');
  if (bEn) bEn.value = s.brave_enabled === false ? '0' : '1';
  const bQ = document.getElementById('set-brave-quota');
  if (bQ) bQ.value = String(s.brave_monthly_quota ?? 995);
  const bKey = document.getElementById('set-brave-key');
  if (bKey) bKey.value = '';
  const bBadge = document.getElementById('set-brave-badge');
  if (bBadge) {
    bBadge.className = 'badge ' + (s.has_brave_api_key ? 'b-up' : 'b-invoiced');
    bBadge.textContent = s.has_brave_api_key ? 'Key Configured' : 'Not Configured';
  }
  const bHint = document.getElementById('set-brave-hint');
  if (bHint) bHint.textContent = s.has_brave_api_key ? ('Stored encrypted (' + (s.brave_api_key_hint || 'configured') + ')') : 'No Brave API key saved yet.';

  const brEn = document.getElementById('set-brevo-enabled');
  if (brEn) brEn.value = s.brevo_enabled === false ? '0' : '1';
  const brName = document.getElementById('set-brevo-sender-name');
  if (brName) brName.value = s.brevo_sender_name || '';
  const brMail = document.getElementById('set-brevo-sender-email');
  if (brMail) brMail.value = s.brevo_sender_email || '';
  const brKey = document.getElementById('set-brevo-key');
  if (brKey) brKey.value = '';
  const brWh = document.getElementById('set-brevo-webhook-secret');
  if (brWh) brWh.value = '';
  const brBadge = document.getElementById('set-brevo-badge');
  if (brBadge) {
    brBadge.className = 'badge ' + (s.has_brevo_api_key ? 'b-up' : 'b-unpaid');
    brBadge.textContent = s.has_brevo_api_key ? 'Connected' : 'Missing Key';
  }
  const brHint = document.getElementById('set-brevo-hint');
  if (brHint) brHint.textContent = s.has_brevo_api_key ? ('Active (' + (s.brevo_api_key_hint || 'configured') + ')') : 'No Brevo API key configured.';
  const brWhHint = document.getElementById('set-brevo-webhook-hint');
  if (brWhHint) brWhHint.textContent = s.has_brevo_webhook_secret ? 'Webhook secret configured.' : 'No custom webhook secret saved in settings.';

  renderTotpSettingsState(Boolean(rt.adminTotpEnabled));

  document.getElementById('set-runtime-status').innerHTML =
    '<div>Email Send Guard: <span class="badge ' + (rt.stagingMode ? 'b-invoiced' : 'b-up') + '">' + (rt.stagingMode ? 'Staging Test Mode' : 'Live Production') + '</span></div>' +
    '<div>Brevo Transactional API: <span class="badge ' + (rt.hasBrevoKey ? 'b-up' : 'b-unpaid') + '">' + (rt.hasBrevoKey ? 'Connected' : 'Missing Key') + '</span></div>' +
    '<div>Automation Bearer Token (bootpie): <span class="badge ' + (rt.hasApiToken ? 'b-up' : 'b-unpaid') + '">' + (rt.hasApiToken ? 'Active' : 'Unset') + '</span></div>' +
    '<div>Admin Login 2FA (TOTP): <span class="badge ' + (rt.adminTotpEnabled ? 'b-up' : 'b-invoiced') + '">' + (rt.adminTotpEnabled ? 'Enabled' : 'Not Configured') + '</span></div>' +
    '<div>Brute-Force Protection: <span class="badge b-up">Enabled</span> <span style="font-size:11px;color:var(--muted)">(Challenge @ 2 fails · Lockout 30s–30m)</span></div>' +
    '<div>Security Headers &amp; CSP Nonces: <span class="badge b-up">Enforced</span> <span style="font-size:11px;color:var(--muted)">(HSTS · XFO · POST Logout · ' + esc(String(s.session_ttl_days || 7)) + 'd TTL)</span></div>' +
    (s.updated_at ? '<div style="font-size:11px;color:var(--muted);margin-top:6px">Last saved: ' + esc(s.updated_at) + ' UTC</div>' : '');

  loadAuditLogs();
}

let pendingTotpSetupToken = '';
let pendingTotpUri = '';

function renderTotpSettingsState(enabled) {
  const line = document.getElementById('totp-status-line');
  const btns = document.getElementById('totp-action-btns');
  if (!line || !btns) return;
  if (enabled) {
    line.innerHTML = '<span class="badge b-up">Active</span> Admin password sign-ins require a 6-digit authenticator code.';
    btns.innerHTML = '<button type="button" class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="openDisableTotp()">Disable 2FA</button>';
  } else {
    line.innerHTML = '<span class="badge b-invoiced">Optional</span> Add a 6-digit authenticator step to Admin password sign-ins.';
    btns.innerHTML = '<button type="button" class="btn btn-sm" onclick="startTotpSetup()">Set Up 2FA</button>';
  }
}

async function startTotpSetup() {
  const res = await fetch('/api/auth/totp/setup', { method: 'POST' });
  const d = await res.json();
  if (!res.ok) { toast(d.error || 'Failed to start 2FA setup', false); return; }
  pendingTotpSetupToken = d.setupToken;
  pendingTotpUri = d.otpauthUri;
  document.getElementById('totp-setup-secret').textContent = d.secret;
  document.getElementById('totp-verify-code').value = '';
  document.getElementById('totp-disable-box').style.display = 'none';
  document.getElementById('totp-setup-box').style.display = 'block';
  document.getElementById('totp-verify-code').focus();
}

function cancelTotpSetup() {
  pendingTotpSetupToken = '';
  pendingTotpUri = '';
  document.getElementById('totp-setup-box').style.display = 'none';
}

async function confirmEnableTotp() {
  const code = document.getElementById('totp-verify-code').value.trim();
  if (!code) { toast('Enter the 6-digit code from your authenticator app', false); return; }
  const res = await fetch('/api/auth/totp/enable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ setupToken: pendingTotpSetupToken, code }),
  });
  const d = await res.json();
  if (res.ok) {
    cancelTotpSetup();
    toast('Admin 2FA enabled! Your next password login will ask for a 6-digit code.');
    loadSettings();
  } else {
    toast(d.error || 'Failed to enable 2FA', false);
  }
}

function openDisableTotp() {
  document.getElementById('totp-setup-box').style.display = 'none';
  document.getElementById('totp-disable-pw').value = '';
  document.getElementById('totp-disable-box').style.display = 'block';
  document.getElementById('totp-disable-pw').focus();
}

async function confirmDisableTotp() {
  const password = document.getElementById('totp-disable-pw').value;
  if (!password) { toast('Enter your admin password', false); return; }
  const res = await fetch('/api/auth/totp/disable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const d = await res.json();
  if (res.ok) {
    document.getElementById('totp-disable-box').style.display = 'none';
    toast('Admin 2FA disabled.');
    loadSettings();
  } else {
    toast(d.error || 'Failed to disable 2FA', false);
  }
}

async function loadAuditLogs() {
  const tb = document.getElementById('audit-logs-body');
  if (!tb) return;
  const act = document.getElementById('audit-action-filter')?.value || '';
  const d = await fetch('/api/audit-logs?limit=80&action=' + encodeURIComponent(act)).then(r => r.json());
  const logs = d.logs || [];
  tb.innerHTML = logs.map(l => {
    const cls = l.action.includes('fail') || l.action.includes('delete') || l.action.includes('disable')
      ? 'b-unpaid'
      : l.action.startsWith('vault.')
        ? 'b-invoiced'
        : l.action.includes('success') || l.action.includes('enable')
          ? 'b-up'
          : 'b-closed';
    return '<tr>' +
      '<td style="white-space:nowrap;font-size:12px;color:var(--muted)">' + esc(l.created_at) + '</td>' +
      '<td><strong>' + esc(l.actor) + '</strong> <span style="font-size:11px;color:var(--muted)">(' + esc(l.role) + ')</span></td>' +
      '<td><span class="badge ' + cls + '">' + esc(l.action) + '</span></td>' +
      '<td style="font-size:12px">' + esc(l.target || '—') + '</td>' +
      '<td style="font-size:12px;color:var(--muted)">' + esc(l.details || '—') + '</td>' +
      '<td><code style="font-size:11px">' + esc(l.ip_hash || '—') + '</code></td>' +
      '</tr>';
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px">No audit events recorded yet.</td></tr>';
}

async function clearIntegrationKey(kind) {
  if (!confirm('Clear the stored ' + kind + ' key from Company Settings?')) return;
  const payload = kind === 'brave'
    ? { clear_brave_api_key: true }
    : kind === 'brevo'
      ? { clear_brevo_api_key: true }
      : { clear_brevo_webhook_secret: true };
  const res = await fetch('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) { toast('Cleared stored key.'); loadSettings(); }
  else toast('Failed to clear key', false);
}

async function saveSettings() {
  const payload = {
    company_name: document.getElementById('set-company-name').value.trim(),
    legal_name: document.getElementById('set-legal-name').value.trim(),
    tagline: document.getElementById('set-tagline').value.trim(),
    website: document.getElementById('set-website').value.trim(),
    location: document.getElementById('set-location').value.trim(),
    timezone: document.getElementById('set-timezone').value,
    currency: document.getElementById('set-currency').value,
    billing_email: document.getElementById('set-billing-email').value.trim(),
    outreach_email: document.getElementById('set-outreach-email').value.trim(),
    phone: document.getElementById('set-phone').value.trim(),
    invoice_prefix: document.getElementById('set-inv-prefix').value.trim(),
    payment_terms: document.getElementById('set-pay-terms').value,
    default_tax_rate: Number(document.getElementById('set-tax-rate').value || 0),
    payment_methods: document.getElementById('set-pay-methods').value.trim(),
    outreach_daily_cap: Number(document.getElementById('set-outreach-cap').value || 0),
    invoice_footer: document.getElementById('set-inv-footer').value.trim(),
    admin_display_name: document.getElementById('set-admin-name').value.trim(),
    admin_avatar_url: document.getElementById('set-admin-avatar').value.trim(),
    session_ttl_days: Number(document.getElementById('set-session-ttl')?.value || 7),
    brave_enabled: document.getElementById('set-brave-enabled')?.value !== '0',
    brave_monthly_quota: Number(document.getElementById('set-brave-quota')?.value || 995),
    brevo_enabled: document.getElementById('set-brevo-enabled')?.value !== '0',
    brevo_sender_name: document.getElementById('set-brevo-sender-name')?.value.trim() || '',
    brevo_sender_email: document.getElementById('set-brevo-sender-email')?.value.trim() || '',
  };
  const braveKeyVal = document.getElementById('set-brave-key')?.value.trim();
  if (braveKeyVal) payload.brave_api_key = braveKeyVal;
  const brevoKeyVal = document.getElementById('set-brevo-key')?.value.trim();
  if (brevoKeyVal) payload.brevo_api_key = brevoKeyVal;
  const brevoWhVal = document.getElementById('set-brevo-webhook-secret')?.value.trim();
  if (brevoWhVal) payload.brevo_webhook_secret = brevoWhVal;
  if (!payload.company_name) { toast('Company name is required', false); return; }
  const res = await fetch('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const d = await res.json();
  if (res.ok && d.settings) {
    const s = d.settings;
    APP_BIZ_NAME = s.company_name;
    DEFAULT_INVOICE_NOTE = s.invoice_footer || '';
    document.getElementById('brand-biz-name').textContent = s.company_name;
    document.getElementById('brand-sub-text').textContent = s.tagline || 'Cakeboot v2.0 by BDG';
    document.getElementById('sidebar-user-name').textContent = s.admin_display_name || 'admin';
    const av = document.getElementById('sidebar-avatar');
    const avUrl = safeUrl(s.admin_avatar_url);
    if (avUrl) {
      av.innerHTML = '<img src="' + esc(avUrl) + '" alt="' + esc(s.admin_display_name || 'admin') + '" />';
    } else {
      av.innerHTML = '<span>' + esc(initialsOf(s.admin_display_name || 'AD')) + '</span>';
    }
    document.title = 'Company Settings — ' + APP_BIZ_NAME;
    toast('Company settings saved!');
    loadSettings();
  } else {
    toast(d.error || 'Failed to save settings', false);
  }
}

let inquiriesCache = {};
let applicantsCache = {};
let deepLinkHandled = false;

function openDetailModal(title, meta, body, inquiryForReply) {
  document.getElementById('det-title').textContent = title || 'Details';
  document.getElementById('det-meta').textContent = meta || '';
  document.getElementById('det-body').textContent = body || '(No message)';
  const actEl = document.getElementById('det-actions');
  if (actEl) actEl.innerHTML = '';
  const leadBar = document.getElementById('det-lead-bar');
  if (leadBar) { leadBar.style.display = 'none'; leadBar.innerHTML = ''; }
  const thWrap = document.getElementById('det-thread-wrap');
  const thList = document.getElementById('det-thread-list');
  if (thWrap) thWrap.style.display = 'none';
  if (thList) thList.innerHTML = '';
  const rw = document.getElementById('det-reply-wrap');
  const rb = document.getElementById('det-reply-btn');
  if (rw && rb) {
    if (inquiryForReply && CAN_VIEW_FINANCE && inquiryForReply.email) {
      document.getElementById('det-reply-inq-id').value = inquiryForReply.id;
      document.getElementById('det-reply-subject').value = 'Re: Your inquiry with ' + APP_BIZ_NAME;
      document.getElementById('det-reply-body').value = 'Hi ' + (inquiryForReply.name || 'there') + ',\\n\\nThank you for reaching out to ' + APP_BIZ_NAME + '!\\n\\n';
      rw.style.display = 'block';
      rb.style.display = 'inline-flex';
    } else {
      rw.style.display = 'none';
      rb.style.display = 'none';
    }
  }
  document.getElementById('detail-modal').classList.add('open');
}

async function sendInquiryReply() {
  const id = document.getElementById('det-reply-inq-id').value;
  const subject = document.getElementById('det-reply-subject').value.trim();
  const message = document.getElementById('det-reply-body').value.trim();
  if (!id || !message) { toast('Please write a reply message first', false); return; }
  const btn = document.getElementById('det-reply-btn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/inquiries/' + encodeURIComponent(id) + '/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, message }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.ok) {
      toast(d.isStaging ? ('Staging reply sent to ' + d.sentTo) : ('Reply sent to ' + d.sentTo));
      closeModal('detail-modal');
      loadInquiries();
    } else {
      toast(d.error || 'Failed to send reply', false);
    }
  } finally {
    btn.disabled = false;
  }
}

async function loadInquiries() {
  const deepId = !deepLinkHandled ? Number(new URLSearchParams(window.location.search).get('id') || 0) : 0;
  if (deepId > 0) {
    const yf = document.getElementById('inq-year-filter');
    if (yf) yf.value = 'all';
    const sf = document.getElementById('inq-filter');
    if (sf) sf.value = 'all';
  }
  const st = document.getElementById('inq-filter').value;
  const year = deepId > 0 ? 'all' : (document.getElementById('inq-year-filter')?.value || CURRENT_YEAR);
  const month = document.getElementById('inq-month-filter')?.value || 'all';
  const d = await fetch('/api/inquiries?status=' + encodeURIComponent(st) + '&year=' + encodeURIComponent(year) + '&month=' + encodeURIComponent(month)).then(r => r.json());
  if (d.availableYears) populateYearSelect('inq-year-filter', d.availableYears, year);
  const monthName = month === 'all' ? '' : (' · ' + document.getElementById('inq-month-filter').selectedOptions[0].textContent);
  const inqH = document.getElementById('inq-heading');
  if (inqH) inqH.textContent = 'Inquiries (' + (year === 'all' ? 'All Years' : year) + monthName + ')';
  inquiriesCache = {};
  document.getElementById('inquiries-body').innerHTML = (d.inquiries || []).map(q => {
    inquiriesCache[q.id] = q;
    return '<tr><td style="white-space:nowrap">' + esc((q.created_at || '').slice(0, 10)) + '</td>' +
    '<td><strong>' + esc(q.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(q.email) + (q.phone ? ' · ' + esc(q.phone) : '') + '</div></td>' +
    '<td style="max-width:420px;font-size:12px;color:var(--text-soft)">' + esc((q.requirement || '').slice(0, 180)) + ((q.requirement || '').length > 180 ? '…' : '') + '</td>' +
    '<td><span class="badge b-' + (q.status === 'spam' ? 'unpaid' : q.status === 'reviewed' ? 'up' : 'sent') + '">' + esc(fmtLabel(q.status)) + '</span></td>' +
    '<td><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
    '<button class="btn btn-sm btn-ghost" onclick="viewInquiry(' + q.id + ')">View</button>' +
    (q.status !== 'reviewed' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'reviewed\\')">Reviewed</button>' : '') +
    (q.status !== 'spam' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'spam\\')">Spam</button>' : '') +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteInquiry(' + q.id + ')">Delete</button>' : '') +
    '</div></td></tr>';
  }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px;">No inquiries match this filter.</td></tr>';
  if (deepId > 0 && inquiriesCache[deepId]) {
    deepLinkHandled = true;
    viewInquiry(deepId);
  }
}

async function viewInquiry(id) {
  const q = inquiriesCache[id];
  if (!q) return;
  openDetailModal(q.name, [q.email, q.phone, (q.created_at || '').slice(0, 10), 'Status: ' + fmtLabel(q.status)].filter(Boolean).join(' · '), q.requirement || '', q);
  const actEl = document.getElementById('det-actions');
  if (actEl) {
    actEl.innerHTML =
      (q.status !== 'new' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'new\\');closeModal(\\'detail-modal\\')">Mark New</button>' : '') +
      (q.status !== 'reviewed' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'reviewed\\');closeModal(\\'detail-modal\\')">Mark Reviewed</button>' : '') +
      (q.status !== 'spam' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'spam\\');closeModal(\\'detail-modal\\')">Spam</button>' : '');
  }
  const thWrap = document.getElementById('det-thread-wrap');
  const thList = document.getElementById('det-thread-list');
  if (thWrap && thList) {
    thWrap.style.display = 'block';
    thList.innerHTML = '<div style="font-size:12px;color:var(--muted)">Loading correspondence...</div>';
    try {
      const d = await fetch('/api/inquiries/' + encodeURIComponent(id) + '/history').then(r => r.json());
      const leadBar = document.getElementById('det-lead-bar');
      if (leadBar && d.lead) {
        leadBar.style.display = 'flex';
        leadBar.style.justifyContent = 'space-between';
        leadBar.style.alignItems = 'center';
        leadBar.style.gap = '8px';
        leadBar.style.flexWrap = 'wrap';
        leadBar.innerHTML =
          '<span>Linked Lead <strong>#' + esc(d.lead.id) + '</strong> · ' + esc(d.lead.root_domain || '') + ' · ' + esc(d.lead.campaign || '') + ' · Score <strong>' + esc(d.lead.revenue_score || 0) + '</strong> (' + esc(fmtLabel(d.lead.status)) + ')</span>' +
          '<button type="button" class="btn btn-sm btn-ghost" onclick="closeModal(\\'detail-modal\\');showTab(\\'leads\\',null,true);openLeadDetail(' + Number(d.lead.id) + ')">Open Lead Detail &#8599;</button>';
      }
      const msgs = d.messages || [];
      if (!msgs.length) {
        thList.innerHTML = '<div style="font-size:12px;color:var(--muted)">No email thread logged yet for ' + esc(q.email || 'this inquiry') + '.</div>';
      } else {
        thList.innerHTML = msgs.map(m => {
          const isIn = String(m.direction || '').toLowerCase() === 'inbound';
          const bg = isIn ? 'rgba(16,185,129,.09)' : 'rgba(59,130,246,.07)';
          const br = isIn ? 'rgba(16,185,129,.35)' : 'rgba(59,130,246,.25)';
          const badge = isIn
            ? '<span class="badge b-up" style="font-size:10px">Inbound Reply</span>'
            : '<span class="badge b-sent" style="font-size:10px">Outbound' + (m.delivery_status ? ' · ' + esc(m.delivery_status) : '') + '</span>';
          return '<div style="background:' + bg + ';border:1px solid ' + br + ';border-radius:8px;padding:9px 11px;font-size:12.5px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">' +
              '<div>' + badge + ' <strong style="margin-left:4px">' + esc(m.subject || '(No subject)') + '</strong></div>' +
              '<span style="font-size:11px;color:var(--muted)">' + esc((m.sent_at || '').replace('T', ' ').slice(0, 16)) + '</span>' +
            '</div>' +
            '<div style="font-size:11px;color:var(--muted);margin-bottom:5px">' + esc(m.from_email || '') + ' &rarr; ' + esc(m.to_email || '') + '</div>' +
            '<div style="white-space:pre-wrap;line-height:1.5;color:var(--text-soft)">' + esc(m.body_text || '(Body not archived)') + '</div>' +
          '</div>';
        }).join('');
        // Pre-fill reply subject to thread nicely with the latest message
        const lastSubj = String(msgs[msgs.length - 1].subject || '').trim();
        const subjEl = document.getElementById('det-reply-subject');
        if (subjEl && lastSubj) subjEl.value = /^re:/i.test(lastSubj) ? lastSubj : ('Re: ' + lastSubj);
      }
    } catch {
      thList.innerHTML = '<div style="font-size:12px;color:var(--muted)">Could not load correspondence history.</div>';
    }
  }
}

async function deleteInquiry(id) {
  if (!confirm('Permanently delete this inquiry?')) return;
  const res = await fetch('/api/inquiries/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Inquiry deleted'); loadInquiries(); }
  else toast('Failed to delete inquiry', false);
}

async function setInqStatus(id, status) {
  await fetch('/api/inquiries/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
  toast('Inquiry marked ' + fmtLabel(status));
  loadInquiries();
}

async function loadApplicants() {
  const deepId = !deepLinkHandled ? Number(new URLSearchParams(window.location.search).get('id') || 0) : 0;
  if (deepId > 0) {
    const yf = document.getElementById('app-year-filter');
    if (yf) yf.value = 'all';
    const sf = document.getElementById('app-filter');
    if (sf) sf.value = 'all';
  }
  const st = document.getElementById('app-filter').value;
  const year = deepId > 0 ? 'all' : (document.getElementById('app-year-filter')?.value || CURRENT_YEAR);
  const month = document.getElementById('app-month-filter')?.value || 'all';
  const d = await fetch('/api/applicants?status=' + encodeURIComponent(st) + '&year=' + encodeURIComponent(year) + '&month=' + encodeURIComponent(month)).then(r => r.json());
  if (d.availableYears) populateYearSelect('app-year-filter', d.availableYears, year);
  const monthName = month === 'all' ? '' : (' · ' + document.getElementById('app-month-filter').selectedOptions[0].textContent);
  const appH = document.getElementById('app-heading');
  if (appH) appH.textContent = 'Applicants (' + (year === 'all' ? 'All Years' : year) + monthName + ')';
  applicantsCache = {};
  document.getElementById('applicants-body').innerHTML = (d.applicants || []).map(a => {
    applicantsCache[a.id] = a;
    return '<tr><td style="white-space:nowrap">' + esc((a.created_at || '').slice(0, 10)) + '</td>' +
    '<td><strong>' + esc(a.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(a.email) + (a.mobile ? ' · ' + esc(a.mobile) : '') + '</div></td>' +
    '<td style="font-size:12px">' + esc([a.city, a.state].filter(Boolean).join(', ') || '—') + '<div style="font-size:11px;color:var(--muted)">' + esc(a.schedule || '') + '</div></td>' +
    '<td style="max-width:340px;font-size:12px;color:var(--text-soft)">' + esc((a.comment || '').slice(0, 140)) + (safeUrl(a.profile_link) ? '<div><a href="' + esc(safeUrl(a.profile_link)) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">Profile &#8599;</a></div>' : '') + '</td>' +
    '<td><span class="badge b-' + (a.status === 'spam' ? 'unpaid' : a.status === 'hired' ? 'up' : 'sent') + '">' + esc(fmtLabel(a.status)) + '</span></td>' +
    '<td><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
    '<button class="btn btn-sm btn-ghost" onclick="viewApplicant(' + a.id + ')">View</button>' +
    '<button class="btn btn-sm btn-ghost" onclick="openApplicantEditModal(' + a.id + ')">Edit</button>' +
    (a.status !== 'reviewing' && a.status !== 'hired' ? '<button class="btn btn-sm btn-ghost" onclick="setAppStatus(' + a.id + ', \\'reviewing\\')">Review</button>' : '') +
    (IS_ADMIN && a.status !== 'hired' && a.status !== 'spam' ? '<button class="btn btn-sm btn-green" onclick="hireApplicant(' + a.id + ')">Hire &rarr; Team</button>' : '') +
    (a.status !== 'spam' ? '<button class="btn btn-sm btn-ghost" onclick="setAppStatus(' + a.id + ', \\'spam\\')">Spam</button>' : '') +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteApplicant(' + a.id + ')">Delete</button>' : '') +
    '</div></td></tr>';
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px;">No applicants match this filter.</td></tr>';
  if (deepId > 0 && applicantsCache[deepId]) {
    deepLinkHandled = true;
    viewApplicant(deepId);
  }
}

function openApplicantEditModal(id) {
  const a = applicantsCache[id];
  if (!a) return;
  let modal = document.getElementById('app-edit-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'app-edit-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML =
      '<div class="modal" style="max-width:560px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
      '<h2 style="margin:0;font-size:17px">Edit Applicant</h2>' +
      '<button type="button" class="btn btn-sm btn-ghost" onclick="closeApplicantEditModal()">✕</button>' +
      '</div>' +
      '<input type="hidden" id="ae-id" />' +
      '<div class="split">' +
      '<div class="form-group"><label>Name</label><input id="ae-name" /></div>' +
      '<div class="form-group"><label>Status</label><select id="ae-status"><option value="new">New</option><option value="reviewing">Reviewing</option><option value="hired">Hired</option><option value="archived">Archived</option><option value="spam">Spam</option></select></div>' +
      '</div>' +
      '<div class="split">' +
      '<div class="form-group"><label>Email</label><input id="ae-email" /></div>' +
      '<div class="form-group"><label>Mobile</label><input id="ae-mobile" /></div>' +
      '</div>' +
      '<div class="split">' +
      '<div class="form-group"><label>City</label><input id="ae-city" /></div>' +
      '<div class="form-group"><label>State</label><input id="ae-state" /></div>' +
      '</div>' +
      '<div class="split">' +
      '<div class="form-group"><label>Profile / LinkedIn URL</label><input id="ae-profile" placeholder="https://linkedin.com/in/..." /></div>' +
      '<div class="form-group"><label>Schedule</label><input id="ae-schedule" /></div>' +
      '</div>' +
      '<div class="form-group"><label>Comment / Notes</label><textarea id="ae-comment" rows="4"></textarea></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">' +
      '<button type="button" class="btn btn-ghost" onclick="closeApplicantEditModal()">Cancel</button>' +
      '<button type="button" class="btn" onclick="saveApplicantEdit()">Save Changes</button>' +
      '</div></div>';
    document.body.appendChild(modal);
  }
  document.getElementById('ae-id').value = a.id;
  document.getElementById('ae-name').value = a.name || '';
  document.getElementById('ae-status').value = a.status || 'new';
  document.getElementById('ae-email').value = a.email || '';
  document.getElementById('ae-mobile').value = a.mobile || '';
  document.getElementById('ae-city').value = a.city || '';
  document.getElementById('ae-state').value = a.state || '';
  document.getElementById('ae-profile').value = a.profile_link || '';
  document.getElementById('ae-schedule').value = a.schedule || '';
  document.getElementById('ae-comment').value = a.comment || '';
  modal.classList.add('open');
}

function closeApplicantEditModal() {
  const m = document.getElementById('app-edit-modal');
  if (m) m.classList.remove('open');
}

async function saveApplicantEdit() {
  const id = Number(document.getElementById('ae-id').value);
  const body = {
    name: document.getElementById('ae-name').value,
    status: document.getElementById('ae-status').value,
    email: document.getElementById('ae-email').value,
    mobile: document.getElementById('ae-mobile').value,
    city: document.getElementById('ae-city').value,
    state: document.getElementById('ae-state').value,
    profile_link: document.getElementById('ae-profile').value,
    schedule: document.getElementById('ae-schedule').value,
    comment: document.getElementById('ae-comment').value,
  };
  const res = await fetch('/api/applicants/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    closeApplicantEditModal();
    toast('Applicant updated');
    loadApplicants();
  } else {
    toast('Failed to update applicant', false);
  }
}

function viewApplicant(id) {
  const a = applicantsCache[id];
  if (!a) return;
  const meta = [a.email, a.mobile, [a.city, a.state].filter(Boolean).join(', '), a.schedule, 'Status: ' + fmtLabel(a.status)].filter(Boolean).join(' · ');
  openDetailModal(a.name, meta, (a.comment || '(No notes)') + (a.profile_link ? '\\n\\nProfile: ' + a.profile_link : ''));
}

async function hireApplicant(id) {
  const a = applicantsCache[id];
  if (!confirm('Hire "' + (a ? a.name : ('#' + id)) + '" and add them to Company Team as an Associate?')) return;
  const res = await fetch('/api/applicants/' + id + '/hire', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'associate' }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) { toast(d.note || 'Applicant hired and added to Company Team!'); loadApplicants(); }
  else toast(d.error || 'Failed to hire applicant', false);
}

async function deleteApplicant(id) {
  if (!confirm('Permanently delete this applicant?')) return;
  const res = await fetch('/api/applicants/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Applicant deleted'); loadApplicants(); }
  else toast('Failed to delete applicant', false);
}

async function setAppStatus(id, status) {
  await fetch('/api/applicants/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
  toast('Applicant marked ' + fmtLabel(status));
  loadApplicants();
}

const THEME_ICONS = {
  system: {
    tip: 'Theme: Auto (OS) · Click for Light',
    svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  },
  light: {
    tip: 'Theme: Light · Click for Dark',
    svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  },
  dark: {
    tip: 'Theme: Dark · Click for Auto (OS)',
    svg: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  },
};

function applyTheme(mode) {
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const eff = mode === 'system' ? (sysDark ? 'dark' : 'light') : mode;
  document.documentElement.setAttribute('data-theme', eff);
  const btn = document.getElementById('theme-cycle-btn');
  const meta = THEME_ICONS[mode] || THEME_ICONS.system;
  if (btn) {
    btn.innerHTML = meta.svg;
    btn.setAttribute('data-tip', meta.tip);
    btn.setAttribute('aria-label', meta.tip);
    if (window._refreshActiveTip) window._refreshActiveTip();
  }
  if (lastEcoData) {
    document.getElementById('eco-svg-container').innerHTML = renderFlowSvg(lastEcoData.liveTelemetry || {}, lastEcoData.autonomy || {});
  }
}

function setTheme(mode) {
  localStorage.setItem('bdg_theme', mode);
  applyTheme(mode);
}

function cycleTheme() {
  const cur = localStorage.getItem('bdg_theme') || 'system';
  const next = cur === 'system' ? 'light' : cur === 'light' ? 'dark' : 'system';
  setTheme(next);
}

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem('bdg_theme') || 'system') === 'system') applyTheme('system');
  });
}

function setNavSectionCollapsed(secEl, collapsed) {
  if (!secEl) return;
  secEl.classList.toggle('collapsed', collapsed);
  const hdr = secEl.querySelector('.nav-group');
  if (hdr) hdr.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

function saveNavCollapsedPrefs() {
  try {
    const map = {};
    document.querySelectorAll('.nav-section').forEach(s => {
      map[s.dataset.section] = s.classList.contains('collapsed');
    });
    localStorage.setItem('bdg_nav_collapsed', JSON.stringify(map));
  } catch {}
}

function toggleNavSection(name) {
  const sec = document.querySelector('.nav-section[data-section="' + name + '"]');
  if (!sec) return;
  setNavSectionCollapsed(sec, !sec.classList.contains('collapsed'));
  saveNavCollapsedPrefs();
}

function initNavSectionsForViewport(activeTab) {
  const aside = document.querySelector('aside');
  const sections = [...document.querySelectorAll('.nav-section')];
  if (!aside || !sections.length) return;
  sections.forEach(s => setNavSectionCollapsed(s, false));
  if (aside.scrollHeight <= aside.clientHeight + 2) return;
  const activeSec = document.querySelector('.nav-btn[data-tab="' + activeTab + '"]')?.closest('.nav-section');
  try {
    const saved = JSON.parse(localStorage.getItem('bdg_nav_collapsed') || '{}');
    sections.forEach(s => {
      if (saved[s.dataset.section] && s !== activeSec) setNavSectionCollapsed(s, true);
    });
  } catch {}
  for (let i = sections.length - 1; i >= 0 && aside.scrollHeight > aside.clientHeight + 2; i--) {
    const s = sections[i];
    if (s === activeSec || s.classList.contains('collapsed')) continue;
    setNavSectionCollapsed(s, true);
  }
}

applyTheme(localStorage.getItem('bdg_theme') || 'system');
const _initTab = getTabFromUrl();
if (isStandaloneOrigin() && window.location.pathname === '/') {
  history.replaceState({ tab: _initTab }, '', '/' + _initTab);
}
showTab(_initTab, null, false);
const _initClientParam = Number(new URLSearchParams(window.location.search).get('client') || 0);
if (_initTab === 'clients' && _initClientParam > 0) {
  openClientOverview(_initClientParam);
}
initNavSectionsForViewport(_initTab);
const _denied = new URLSearchParams(window.location.search).get('denied');
if (_denied === 'finance') {
  toast('Access restricted: Invoices & Financial Ledger require Director or Admin role.', false);
} else if (_denied === 'admin') {
  toast('Access restricted: Secret Vault & Company Settings require Admin role.', false);
}
</script>
<style>
#bdg-cc-banner{position:fixed;left:16px;right:16px;bottom:16px;max-width:960px;margin:0 auto;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:14px;padding:14px 18px;box-shadow:0 18px 45px rgba(2,6,23,.4);z-index:9990;display:none;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;font-size:13px;line-height:1.45;}
#bdg-cc-banner a{color:var(--accent);text-decoration:underline;}
#bdg-cc-banner .bdg-cc-btns{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.bdg-cc-btn{border:1px solid var(--border);background:var(--surface-2);color:var(--text);border-radius:8px;padding:7px 12px;font-size:12.5px;font-weight:600;cursor:pointer;transition:filter .12s,background .12s;}
.bdg-cc-btn:hover{filter:brightness(1.08);}
.bdg-cc-btn-primary{background:#2563eb;border-color:#2563eb;color:#fff;}
.bdg-cc-btn-primary:hover{background:#1d4ed8;filter:none;}
#bdg-cc-modal-bg{position:fixed;inset:0;background:rgba(2,6,23,.65);z-index:9999;display:none;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(2px);}
#bdg-cc-modal{background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:14px;max-width:520px;width:100%;padding:20px;box-shadow:0 24px 60px rgba(2,6,23,.55);}
#bdg-cc-modal h3{margin:0 0 6px;font-size:17px;color:var(--text);}
#bdg-cc-modal p{margin:0 0 12px;font-size:12.5px;color:var(--muted);line-height:1.45;}
.bdg-cc-row{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px solid var(--border);}
.bdg-cc-row strong{display:block;font-size:13px;color:var(--text);margin-bottom:2px;}
.bdg-cc-row span{display:block;font-size:12px;color:var(--muted);line-height:1.4;}
#bdg-cc-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);}
</style>
<div id="bdg-cc-banner" role="dialog" aria-label="Cookie preferences">
  <div style="flex:1 1 320px;">
    <strong style="display:block;margin-bottom:2px;font-size:13.5px;color:var(--text);">Your Cookie Preferences</strong>
    Cakeboot uses strictly necessary cookies for authentication and security, plus optional cookies for UI preferences and analytics. See our <a href="https://bootstrapdigitalgroup.com/privacy-policy/" target="_blank" rel="noopener">Privacy Policy</a>.
  </div>
  <div class="bdg-cc-btns">
    <button type="button" class="bdg-cc-btn" id="bdg-cc-manage">Manage Preferences</button>
    <button type="button" class="bdg-cc-btn" id="bdg-cc-essential">Essential Only</button>
    <button type="button" class="bdg-cc-btn bdg-cc-btn-primary" id="bdg-cc-accept">Accept All</button>
  </div>
</div>
<div id="bdg-cc-modal-bg" role="dialog" aria-modal="true" aria-label="Manage cookie preferences">
  <div id="bdg-cc-modal">
    <h3>Cookie Preferences</h3>
    <p>Choose which cookie categories you allow in Cakeboot. You can update these anytime from <strong>Cookie Preferences</strong> in the sidebar footer.</p>
    <div class="bdg-cc-row">
      <div><strong>Strictly Necessary</strong><span>Required for sign-in, session security, CSRF protection, and saving your cookie choice. Always active.</span></div>
      <input type="checkbox" checked disabled style="margin-top:4px;width:18px;height:18px;" />
    </div>
    <div class="bdg-cc-row">
      <div><strong>Preferences &amp; Functional</strong><span>Remembers theme mode, sidebar layout, and KPI privacy toggle.</span></div>
      <input type="checkbox" id="bdg-cc-pref" style="margin-top:4px;width:18px;height:18px;" />
    </div>
    <div class="bdg-cc-row">
      <div><strong>Analytics &amp; Performance</strong><span>Helps measure portal performance and improve workflows.</span></div>
      <input type="checkbox" id="bdg-cc-ana" style="margin-top:4px;width:18px;height:18px;" />
    </div>
    <div class="bdg-cc-row">
      <div><strong>Marketing &amp; Attribution</strong><span>Tracks optional campaign attribution where enabled.</span></div>
      <input type="checkbox" id="bdg-cc-mkt" style="margin-top:4px;width:18px;height:18px;" />
    </div>
    <div id="bdg-cc-actions">
      <button type="button" class="bdg-cc-btn" id="bdg-cc-modal-close">Cancel</button>
      <button type="button" class="bdg-cc-btn" id="bdg-cc-save">Save Preferences</button>
      <button type="button" class="bdg-cc-btn bdg-cc-btn-primary" id="bdg-cc-modal-accept">Accept All</button>
    </div>
  </div>
</div>
<script${nonceAttr}>
(function(){
  var COOKIE = 'bdg_cookie_prefs';
  var modalBg = document.getElementById('bdg-cc-modal-bg');
  function readPrefs(){
    try {
      var m = document.cookie.match(/(?:^|;\s*)bdg_cookie_prefs=([^;]+)/);
      if (m) return JSON.parse(decodeURIComponent(m[1]));
      var ls = localStorage.getItem(COOKIE);
      if (ls) return JSON.parse(ls);
    } catch (e) {}
    return null;
  }
  function savePrefs(p){
    p.necessary = true;
    p.ts = new Date().toISOString();
    var v = encodeURIComponent(JSON.stringify(p));
    var sec = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = COOKIE + '=' + v + '; Path=/; Max-Age=15552000; SameSite=Lax' + sec;
    try { localStorage.setItem(COOKIE, JSON.stringify(p)); } catch (e) {}
    document.getElementById('bdg-cc-banner').style.display = 'none';
    modalBg.style.display = 'none';
  }
  function openModal(){
    var p = readPrefs() || { preferences: true, analytics: true, marketing: false };
    document.getElementById('bdg-cc-pref').checked = !!p.preferences;
    document.getElementById('bdg-cc-ana').checked = !!p.analytics;
    document.getElementById('bdg-cc-mkt').checked = !!p.marketing;
    modalBg.style.display = 'flex';
  }
  function closeModal(){ modalBg.style.display = 'none'; }
  var existing = readPrefs();
  if (!existing) document.getElementById('bdg-cc-banner').style.display = 'flex';
  document.getElementById('bdg-cc-accept').onclick = function(){ savePrefs({ preferences: true, analytics: true, marketing: true }); };
  document.getElementById('bdg-cc-essential').onclick = function(){ savePrefs({ preferences: false, analytics: false, marketing: false }); };
  document.getElementById('bdg-cc-manage').onclick = openModal;
  var trigger = document.getElementById('bdg-cc-trigger');
  if (trigger) trigger.onclick = openModal;
  document.getElementById('bdg-cc-modal-close').onclick = closeModal;
  modalBg.addEventListener('click', function(e){ if (e.target === modalBg) closeModal(); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && modalBg.style.display === 'flex') closeModal(); });
  document.getElementById('bdg-cc-modal-accept').onclick = function(){ savePrefs({ preferences: true, analytics: true, marketing: true }); };
  document.getElementById('bdg-cc-save').onclick = function(){
    savePrefs({
      preferences: document.getElementById('bdg-cc-pref').checked,
      analytics: document.getElementById('bdg-cc-ana').checked,
      marketing: document.getElementById('bdg-cc-mkt').checked
    });
  };
})();
</script>
</body>
</html>`;
}
