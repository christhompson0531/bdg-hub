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
  .badge { display: inline-block; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: capitalize; }
  .b-paid, .b-up, .b-active, .b-cloudflare { background: rgba(16,185,129,.15); color: #34d399; }
  .b-unpaid, .b-down, .b-expense { background: rgba(239,68,68,.15); color: #f87171; }
  .b-invoiced, .b-retiring, .b-billable, .b-sent { background: rgba(245,158,11,.15); color: #fbbf24; }
  .b-closed { background: rgba(59,130,246,.18); color: #60a5fa; }
  .b-archived, .b-inactive, .b-unknown, .b-none { background: rgba(148,163,184,.15); color: #cbd5e1; }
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
  .eco-proc:last-child { border-bottom: none; }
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
          ? `<a class="nav-btn" href="/ecosystem" data-tab="ecosystem" onclick="return navTo('ecosystem', this, event)">Ecosystem Map</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Ecosystem Map — Restricted, accessible to Admin and Director"><span>Ecosystem Map</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
      }
    </div>
  </div>
  <div class="nav-section" data-section="growth">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('growth')"><span>Growth &amp; Finance</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn" href="/leads" data-tab="leads" onclick="return navTo('leads', this, event)">Leads &amp; Outreach</a>
      ${
        canViewFinance
          ? `<a class="nav-btn" href="/invoices" data-tab="invoices" onclick="return navTo('invoices', this, event)">Invoices</a>
      <a class="nav-btn" href="/ledger" data-tab="ledger" onclick="return navTo('ledger', this, event)">Financial Ledger</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin, Director" aria-label="Invoices — Restricted, accessible to Admin and Director"><span>Invoices</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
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
      <a class="nav-btn" href="/team" data-tab="team" onclick="return navTo('team', this, event)">Partners &amp; Team</a>
      <a class="nav-btn" href="/services" data-tab="services" onclick="return navTo('services', this, event)">Services</a>
    </div>
  </div>
  <div class="nav-section" data-section="infra">
    <button type="button" class="nav-group" aria-expanded="true" onclick="toggleNavSection('infra')"><span>Infrastructure</span><span class="nav-chev" aria-hidden="true">▾</span></button>
    <div class="nav-items">
      <a class="nav-btn" href="/sites" data-tab="sites" onclick="return navTo('sites', this, event)">Sites &amp; SSL Registry</a>
      ${
        isAdmin
          ? `<a class="nav-btn" href="/vault" data-tab="vault" onclick="return navTo('vault', this, event)">Secret Vault</a>
      <a class="nav-btn" href="/settings" data-tab="settings" onclick="return navTo('settings', this, event)">Company Settings</a>`
          : `<span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin only" aria-label="Secret Vault — Restricted, accessible to Admin only"><span>Secret Vault</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
      <span class="nav-btn locked tip tip-l" role="link" aria-disabled="true" tabindex="0" data-tip="Restricted · Accessible to Admin only" aria-label="Company Settings — Restricted, accessible to Admin only"><span>Company Settings</span><svg class="nav-lock-ic" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>`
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
  <div id="toast"></div>

  <section id="tab-overview" class="tab active">
    <header>
      <h1 id="dash-heading">${canViewFinance ? `Executive Overview (${currentYear})` : 'Workspace Overview'}</h1>
      ${
        canViewFinance
          ? `<div class="toolbar" style="margin:0">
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

  <section id="tab-ecosystem" class="tab">
    <header>
      <div>
        <h1>Company Ecosystem Map <span style="font-size:13px;font-weight:500;color:var(--muted)">· Live Auto-Updating 1-Page Overview</span></h1>
      </div>
      <div class="toolbar no-print" style="margin:0">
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
        <strong style="font-size:14px;color:#93c5fd">End-to-End Business Data &amp; Money Flows (Live Telemetry)</strong>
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
        <button class="btn btn-ghost" onclick="exportTxCsv()">Export CSV</button>
        <button class="btn" onclick="openTxModal()">+ Add Entry</button>
      </div>
    </header>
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
        <button class="btn btn-ghost" onclick="navTo('team', null, null)">Full Roster Table</button>
        <button class="btn" onclick="openTeamModal()">+ Add Member</button>
      </div>
    </header>
    <div class="grid-4" id="emp-kpi-cards"></div>
    <div class="card" style="overflow-x:auto;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h3 style="font-size:15px">Team Directory <span style="font-size:12px;font-weight:500;color:var(--muted)">· Live from Partners &amp; Team</span></h3>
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
      <h1>Service Catalog</h1>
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
    <header>
      <h1>Leads &amp; Automated Outreach</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="leads-search" placeholder="Search business, domain, bug..." oninput="leadsPage=1;renderLeadsTable()" />
        <select id="lead-campaign-filter" onchange="loadLeads()">
          <option value="all">All Campaigns</option>
          <option value="bdg-local">BDG Local (San Jose / South Bay)</option>
          <option value="bdg-openclaw">BDG Recycled (OpenClaw)</option>
          <option value="scr-dealers">SCR Dealers (Next)</option>
        </select>
        <select id="lead-status-filter" onchange="loadLeads()">
          <option value="qualified">Qualified (Ready to Review)</option>
          <option value="all">All Statuses</option>
          <option value="new">New (No Email/Issues)</option>
          <option value="sent">Sent</option>
          <option value="replied">Replied</option>
          <option value="won">Won</option>
          <option value="dismissed">Dismissed</option>
          <option value="do_not_contact">Do Not Contact</option>
        </select>
        <select id="lead-contact-filter" onchange="loadLeads()">
          <option value="all">Email or Form</option>
          <option value="email">Has Email</option>
          <option value="form">Contact Form Only</option>
        </select>
        <button class="btn btn-ghost" onclick="exportLeadsCsv()">Export CSV</button>
      </div>
    </header>
    <div class="grid-4" id="lead-kpi-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Business &amp; Location</th><th>Score</th><th>Verified Website Bugs</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="leads-body"></tbody>
      </table>
      <div class="pager" id="leads-pager"></div>
    </div>
  </section>

  <section id="tab-sites" class="tab">
    <header>
      <h1>Sites, Domains &amp; SSL Registry</h1>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="sites-search" placeholder="Search domain, client, host..." oninput="filterTable('sites-body', 'sites-search')" />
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
        ${canViewFinance ? '<button class="btn" onclick="openSiteModal()">+ Add Site</button>' : ''}
        ${isAdmin ? '<button class="btn btn-ghost" onclick="navTo(\'vault\', null, null)">Open Secret Vault</button>' : ''}
      </div>
    </header>
    <div class="grid-4" id="sites-summary-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Domain</th><th>Client</th><th>Host</th><th>Registrar</th><th>CDN</th><th>SSL</th><th>Uptime</th><th>Secrets</th><th>Actions</th></tr></thead>
        <tbody id="sites-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-vault" class="tab">
    <header>
      <div>
        <h1>Secret Vault &amp; 2FA <span class="badge b-up" id="vault-enc-badge" style="vertical-align:middle;margin-left:6px">AES-256-GCM</span></h1>
      </div>
      <div class="toolbar" style="margin:0">
        <input type="search" autocomplete="off" class="search-box" id="vault-search" placeholder="Search domain, client, login..." oninput="renderVaultGroups()" style="width:240px" />
        <select id="vault-group-by" onchange="renderVaultGroups()">
          <option value="domain">Group by Domain</option>
          <option value="client">Group by Client / Project</option>
        </select>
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
          <option value="registrar">Registrar</option>
          <option value="plugin">Plugins / SaaS</option>
          <option value="other">Other</option>
        </select>
        <select id="vault-billing-filter" onchange="loadVault()">
          <option value="all">All Billing States</option>
          <option value="monitored">Monitored Billing Accounts</option>
          <option value="alerts">Payment Alerts (&le;2mo / No Card)</option>
        </select>
        <button class="btn" onclick="openVaultModal()">+ Add Secret</button>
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
          <div class="form-group"><label>Daily Outreach Cap</label><input type="number" min="1" max="300" id="set-outreach-cap" /></div>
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
                    <option value="director"${opts.isPreview && opts.role === 'director' ? ' selected' : ''}>Director — Finance Allowed</option>
                    <option value="partner"${opts.isPreview && opts.role === 'partner' ? ' selected' : ''}>Partner — No Invoices / Ledger</option>
                    <option value="associate"${opts.isPreview && opts.role === 'associate' ? ' selected' : ''}>Associate — No Invoices / Ledger</option>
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
</main>

<!-- Send Invoice via Brevo Modal -->
<div class="modal-bg" id="send-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:12px;" id="send-modal-title">Send Invoice PDF via Brevo</h2>
    <div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:${opts.stagingMode ? 'not-allowed' : 'pointer'};">
        <input type="checkbox" id="send-test-mode" ${opts.stagingMode ? 'checked disabled' : ''} />
        <span><strong>${opts.stagingMode ? 'Staging Mode (Locked):' : 'Test Mode:'}</strong> Override recipients and send ONLY to <code>${escHtml(opts.stagingTestEmail)}</code>${opts.stagingMode ? ' (cannot be disabled on staging)' : ''}</span>
      </label>
    </div>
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
  <div class="modal" style="max-width:660px">
    <h2 style="font-size:18px;margin-bottom:8px;" id="lead-modal-title">Review &amp; Send Outreach</h2>
    <div id="lead-modal-bugs" style="margin-bottom:12px;font-size:12px;color:var(--muted);"></div>
    <div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:${opts.stagingMode ? 'not-allowed' : 'pointer'};">
        <input type="checkbox" id="lead-test-mode" ${opts.stagingMode ? 'checked disabled' : ''} />
        <span><strong>${opts.stagingMode ? 'Staging Mode (Locked):' : 'Outreach Test Mode:'}</strong> Send ONLY to <code>${escHtml(opts.stagingTestEmail)}</code>${opts.stagingMode ? ' (cannot be disabled on staging).' : ' first to preview formatting. Uncheck to send live.'}</span>
      </label>
    </div>
    <input type="hidden" id="lead-id" />
    <div class="form-group"><label>Recipient Email</label><input id="lead-to" placeholder="owner@business.com (or use Contact Form button below)" /></div>
    <div class="form-group"><label>Subject</label><input id="lead-subject" /></div>
    <div class="form-group"><label>Personalized Pitch (Proof-Backed)</label><textarea id="lead-body" rows="8"></textarea></div>
    <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:center;">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a id="lead-form-link" class="btn btn-sm btn-ghost" href="#" target="_blank" rel="noopener noreferrer" style="display:none">Open Contact Form</a>
        <button class="btn btn-sm btn-ghost" onclick="copyLeadPitch()">Copy Pitch</button>
        <button id="lead-mark-sent-btn" class="btn btn-sm btn-ghost" onclick="markLeadSentManual()" title="Mark as Sent after submitting contact form">Mark Sent (Form)</button>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-ghost" onclick="closeModal('lead-modal')">Cancel</button>
        <button class="btn btn-green" onclick="submitSendLead()">Approve &amp; Send via Brevo</button>
      </div>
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
  <div class="modal" style="max-width:580px">
    <h2 id="det-title" style="font-size:18px;margin-bottom:6px;">Details</h2>
    <div id="det-meta" style="font-size:12px;color:var(--muted);margin-bottom:12px;"></div>
    <div id="det-body" style="white-space:pre-wrap;font-size:13.5px;line-height:1.6;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);max-height:360px;overflow-y:auto;"></div>
    <div style="display:flex;justify-content:flex-end;margin-top:14px;">
      <button class="btn btn-ghost" onclick="closeModal('detail-modal')">Close</button>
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
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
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

function toast(msg, ok = true) {
  const el = document.getElementById('toast');
  el.innerHTML = '<div class="alert ' + (ok ? 'alert-ok' : 'alert-warn') + '">' + esc(msg) + '</div>';
  setTimeout(() => { el.innerHTML = ''; }, 5000);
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
let DEFAULT_INVOICE_NOTE = ${JSON.stringify(opts.defaultInvoiceNote || '').replace(/</g, '\\u003c')};
const IS_ADMIN = ${isAdmin ? 'true' : 'false'};
const VALID_TABS = {
  overview: 'Overview',
  ...(CAN_VIEW_FINANCE ? { ecosystem: 'Ecosystem Map', invoices: 'Invoices', ledger: 'Financial Ledger' } : {}),
  leads: 'Leads & Outreach',
  clients: 'Projects & Clients',
  inquiries: 'Inquiries',
  applicants: 'Applicants',
  employees: 'Employee Dashboard',
  team: 'Partners & Team',
  services: 'Services',
  sites: 'Sites & SSL Registry',
  ...(IS_ADMIN ? { vault: 'Secret Vault', settings: 'Company Settings' } : {}),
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
  if (!IS_ADMIN && (name === 'vault' || name === 'settings')) {
    toast('Access restricted: Secret Vault & Company Settings require Admin role.', false);
    name = 'overview';
  }
  if (!CAN_VIEW_FINANCE && (name === 'ecosystem' || name === 'invoices' || name === 'ledger')) {
    toast('Access restricted: Ecosystem Map, Invoices & Financial Ledger require Director or Admin role.', false);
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
  if (name === 'invoices') loadInvoices();
  if (name === 'ledger') loadTransactions();
  if (name === 'clients') loadClients();
  if (name === 'inquiries') loadInquiries();
  if (name === 'applicants') loadApplicants();
  if (name === 'employees') loadEmployees();
  if (name === 'team') loadTeam();
  if (name === 'services') loadServices();
  if (name === 'leads') loadLeads();
  if (name === 'sites') loadSites();
  if (name === 'vault') loadVault();
  if (name === 'settings') loadSettings();
}

window.addEventListener('popstate', () => {
  showTab(getTabFromUrl(), null, false);
});

function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function openTxModal(txId) {
  const t = txId ? txRowsCache.find(x => x.id === txId) : null;
  document.getElementById('tx-modal-title').textContent = t ? 'Edit Ledger Transaction' : 'Log Ledger Transaction';
  document.getElementById('tx-id').value = t ? t.id : '';
  document.getElementById('tx-date').value = t ? (t.tx_date || '').slice(0, 10) : new Date().toISOString().slice(0, 10);
  document.getElementById('tx-type').value = t ? (t.type || 'expense') : 'expense';
  document.getElementById('tx-cat').value = t ? (t.category || 'other') : 'domain';
  document.getElementById('tx-amt').value = t ? t.amount : '';
  document.getElementById('tx-desc').value = t ? (t.description || '') : '';
  document.getElementById('tx-source').value = t ? (t.payment_source || '') : '';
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
  document.getElementById('kpi-cards').innerHTML = [
    { l: yrLabel + ' Revenue', v: fmt(k.revenue), s: k.revenueCount + ' deposits', c: 'green' },
    { l: yrLabel + ' Expenses', v: fmt(k.expenses), s: 'Contractors: ' + fmt(k.contractorTotal), c: 'amber' },
    { l: yrLabel + ' Net Profit', v: fmt(k.net), s: 'Margin: ' + k.marginPct + '%', c: 'blue' },
    { l: 'Unbilled Pass-Throughs', v: fmt(k.unbilledPassThroughTotal), s: k.unbilledPassThroughCount + ' item(s) to invoice', c: k.unbilledPassThroughCount ? 'red' : 'green' },
    { l: 'Open Invoices', v: fmt(k.unpaidTotal), s: k.unpaidCount + ' unpaid/closed/invoiced', c: 'amber' },
    { l: 'Tracked Sites', v: k.sitesTotal, s: k.sitesCloudflareCdn + ' on Cloudflare CDN', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  document.getElementById('upcoming-body').innerHTML = (d.upcomingBilling || []).map(u =>
    '<tr><td><strong>' + esc(u.name) + '</strong> <span class="badge b-' + esc(u.status) + '">' + esc(fmtLabel(u.status)) + '</span></td>' +
    '<td>' + esc(fmtLabel(u.billing_cadence)) + '</td><td>' + esc(u.next_billing_date) + '</td><td>' + fmt(u.recurring_amount) + '</td></tr>'
  ).join('');

  document.getElementById('cat-body').innerHTML = (d.expensesByCategory || []).map(c =>
    '<tr><td>' + esc(fmtLabel(c.category)) + '</td><td>' + c.cnt + '</td><td><strong>' + fmt(c.total) + '</strong></td></tr>'
  ).join('');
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
  document.getElementById('inv-summary-cards').innerHTML = [
    { l: 'Total Billed', v: fmt(s.totalBilled), s: s.count + ' matching invoice(s)', c: 'blue' },
    { l: 'Paid', v: fmt(s.paidTotal), s: s.paidCount + ' paid invoice(s)', c: 'green' },
    { l: 'Open / Outstanding', v: fmt(s.openTotal), s: s.openCount + ' unpaid/closed/invoiced', c: s.openCount ? 'amber' : 'green' },
    { l: 'Collection Rate', v: (s.totalBilled > 0 ? ((s.paidTotal / s.totalBilled) * 100).toFixed(1) : '0.0') + '%', s: 'For selected filters', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  const statuses = ['unpaid', 'closed', 'invoiced', 'paid'];
  document.getElementById('invoices-body').innerHTML = (d.invoices || []).map(inv => {
    const optsHtml = statuses.map(s =>
      '<option value="' + s + '"' + (inv.status === s ? ' selected' : '') + '>' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>'
    ).join('');
    const canSend = inv.status === 'closed';
    return '<tr><td style="white-space:nowrap">' + esc(inv.invoice_date) + '</td><td><code>' + esc(inv.invoice_no) + '</code></td><td><strong>' + esc(inv.client_name) + '</strong></td>' +
      '<td>' + fmt(inv.payable_amount) + '</td>' +
      '<td><select class="status-select b-' + esc(inv.status) + '" onchange="updateInvoiceStatus(' + inv.id + ', this.value)">' + optsHtml + '</select></td>' +
      '<td style="display:flex;gap:5px;flex-wrap:wrap">' +
      '<button class="btn btn-sm btn-ghost" onclick="openViewInvoiceModal(' + inv.id + ')">View</button>' +
      '<button class="btn btn-sm btn-ghost" onclick="openEditInvoiceModal(' + inv.id + ')">Edit</button>' +
      '<a class="btn btn-sm btn-ghost" href="/api/invoices/' + inv.id + '/pdf?download=1" title="Download PDF">Download</a>' +
      (canSend
        ? '<button class="btn btn-sm btn-green" onclick="openSendModal(' + inv.id + ')">Send</button>'
        : '<button type="button" class="btn btn-sm btn-ghost btn-locked tip tip-side" aria-disabled="true" data-tip="Only Closed invoices are qualified to send" onclick="toast(\\'Only Closed invoices are qualified to send. Change status to Closed first.\\', false)">Send</button>') +
      (inv.share_token ? '<button class="btn btn-sm btn-ghost" data-tok="' + esc(inv.share_token) + '" onclick="copyInvoiceShareLink(this.dataset.tok)" title="Copy Cloudflare invoice share link">Copy Link</button>' : '') +
      (inv.status !== 'paid' ? '<button class="btn btn-sm btn-ghost" onclick="markPaid(' + inv.id + ')">Mark Paid</button>' : '') +
      '<button class="btn btn-sm btn-ghost" style="color:var(--red)" data-no="' + esc(inv.invoice_no) + '" onclick="deleteInvoice(' + inv.id + ', this.dataset.no)">Delete</button>' +
      '</td></tr>';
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
    '<td>' + esc(fmtLabel(t.category)) + '</td><td>' + esc(t.description) + '</td><td>' + esc(fmtLabel(t.payment_source)) + '</td>' +
    '<td><strong>' + fmt(t.amount) + '</strong></td>' +
    '<td style="display:flex;gap:6px;white-space:nowrap">' +
    '<button class="btn btn-sm btn-ghost" onclick="openTxModal(' + t.id + ')">Edit</button>' +
    '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteTx(' + t.id + ')">Delete</button>' +
    '</td></tr>'
  ).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px;">No transactions match these filters.</td></tr>';
  renderPager('tx-pager', rows.length, txPage, txPerPage, 'setTxPage', 'setTxPerPage');
}

async function deleteTx(id) {
  if (!confirm('Permanently delete this ledger transaction?')) return;
  const res = await fetch('/api/transactions/' + id, { method: 'DELETE' });
  if (res.ok) { toast('Transaction deleted'); loadTransactions(); loadDashboard(); }
  else toast('Failed to delete transaction', false);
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

async function loadTransactions() {
  const year = document.getElementById('tx-year-filter').value || CURRENT_YEAR;
  const month = document.getElementById('tx-month-filter').value || 'all';
  const cat = document.getElementById('tx-cat-filter').value || 'all';
  const type = document.getElementById('tx-type-filter').value || 'all';
  const bill = document.getElementById('tx-billable-only').checked ? '&billable=1' : '';
  const url = '/api/transactions?year=' + encodeURIComponent(year) + '&month=' + encodeURIComponent(month) + '&category=' + encodeURIComponent(cat) + '&type=' + encodeURIComponent(type) + bill;
  const d = await fetch(url).then(r => r.json());
  if (d.availableYears) populateYearSelect('tx-year-filter', d.availableYears, year);
  const monthName = month === 'all' ? '' : (' · ' + document.getElementById('tx-month-filter').selectedOptions[0].textContent);
  document.getElementById('ledger-heading').textContent = 'Financial Ledger (' + (year === 'all' ? 'All Years' : year) + monthName + ')';

  const s = d.summary || { revenue: 0, expenses: 0, net: 0, count: 0 };
  const margin = s.revenue > 0 ? ((s.net / s.revenue) * 100).toFixed(1) : '0.0';
  document.getElementById('tx-summary-cards').innerHTML = [
    { l: 'Filtered Revenue', v: fmt(s.revenue), s: year === 'all' ? 'All selected years' : year + monthName, c: 'green' },
    { l: 'Filtered Expenses', v: fmt(s.expenses), s: cat === 'all' ? 'All categories' : 'Category: ' + cat, c: 'amber' },
    { l: 'Filtered Net', v: fmt(s.net), s: 'Margin: ' + margin + '%', c: s.net >= 0 ? 'blue' : 'red' },
    { l: 'Entries Shown', v: s.count, s: 'Use search or month/year to narrow', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  txRowsCache = d.transactions || [];
  txPage = 1;
  renderTransactionsTable();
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
  document.getElementById('clients-summary-cards').innerHTML = [
    { l: 'Clients Shown', v: rows.length, s: activeCnt + ' active in selection', c: 'blue' },
    { l: 'Open Balances', v: fmt(openSum), s: 'Across filtered clients', c: openSum > 0 ? 'amber' : 'green' },
    { l: 'Recurring Cycle Sum', v: fmt(recSum), s: 'Per billing cadence', c: 'green' },
    { l: 'Vault Accounts', v: rows.reduce((a, c) => a + Number(c.secret_count || 0), 0), s: 'Encrypted credentials linked', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  document.getElementById('clients-body').innerHTML = rows.map(c =>
    '<tr><td><strong>' + esc(c.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(c.platform || '') + '</div></td>' +
      '<td><span class="badge b-' + esc(c.status) + '">' + esc(fmtLabel(c.status)) + '</span></td>' +
      '<td>' + esc(c.billing_email || '—') + '</td><td>' + esc(fmtLabel(c.payment_method)) + '</td><td>' + esc(fmtLabel(c.billing_cadence)) + '</td>' +
      '<td>' + (CAN_VIEW_FINANCE && c.invoice_count ? ('<button class="btn btn-sm btn-ghost" onclick="viewClientInvoices(' + c.id + ')">' + c.invoice_count + ' inv</button>') : esc(String(c.invoice_count || 0))) + '</td>' +
      '<td>' + fmt(c.open_balance) + '</td>' +
      '<td>' + (IS_ADMIN ? ('<button class="btn btn-sm btn-ghost" onclick="openClientVault(' + c.id + ')">' + (c.secret_count ? (c.secret_count + ' account' + (c.secret_count === 1 ? '' : 's')) : '+ Add') + '</button>') : '<span style="color:var(--muted)">Restricted</span>') + '</td>' +
      '<td style="display:flex;gap:5px;flex-wrap:wrap">' +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="viewClientInvoices(' + c.id + ')" title="View all historical invoices for this project">Invoices</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-green" onclick="openNewInvoiceModal(' + c.id + ')" title="Create new invoice for this project">+ Invoice</button>' : '') +
      '<button class="btn btn-sm btn-ghost" onclick="openClientNotes(' + c.id + ')">Notes' + (c.note_count ? ' (' + c.note_count + ')' : '') + '</button>' +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="openClientModal(' + c.id + ')">Edit</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteClient(' + c.id + ')">Delete</button>' : '') +
      '</td></tr>'
  ).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:20px;">No clients match these filters.</td></tr>';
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
  const cliSel = document.getElementById('sites-client-filter');
  const curCli = cliSel?.value || 'all';
  const cliNames = [...new Set(sitesList.map(s => s.client_name || 'BDG / Misc'))].sort();
  if (cliSel) {
    cliSel.innerHTML = '<option value="all">All Clients</option>' +
      cliNames.map(n => '<option value="' + esc(n) + '"' + (curCli === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
  }
  renderSitesTable();
}

function renderSitesTable() {
  const up = document.getElementById('sites-uptime-filter')?.value || 'all';
  const cdn = document.getElementById('sites-cdn-filter')?.value || 'all';
  const cli = document.getElementById('sites-client-filter')?.value || 'all';
  const rows = sitesList.filter(s =>
    (up === 'all' || s.uptime_status === up) &&
    (cdn === 'all' || (s.cdn_provider || 'none') === cdn) &&
    (cli === 'all' || (s.client_name || 'BDG / Misc') === cli)
  );
  const upCnt = rows.filter(s => s.uptime_status === 'up').length;
  const downCnt = rows.filter(s => s.uptime_status === 'down').length;
  const cfCnt = rows.filter(s => s.cdn_provider === 'cloudflare').length;
  document.getElementById('sites-summary-cards').innerHTML = [
    { l: 'Sites Shown', v: rows.length, s: 'Filtered domains', c: 'blue' },
    { l: 'Online (Up)', v: upCnt, s: rows.length ? Math.round((upCnt / rows.length) * 100) + '% healthy' : '—', c: 'green' },
    { l: 'Down Alerts', v: downCnt, s: downCnt ? 'Needs inspection' : 'All clear', c: downCnt ? 'red' : 'green' },
    { l: 'Cloudflare CDN', v: cfCnt, s: 'Free edge SSL & caching', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  document.getElementById('sites-body').innerHTML = rows.map(s =>
    '<tr><td><a href="https://' + esc(s.domain) + '" target="_blank" rel="noopener noreferrer" style="color:var(--text);text-decoration:none;font-weight:700">' + esc(s.domain) + ' &#8599;</a></td><td>' + esc(s.client_name || 'BDG / Misc') + '</td>' +
    '<td>' + esc(s.host_provider) + '</td><td>' + esc(s.registrar) + '</td>' +
    '<td><span class="badge b-' + esc(s.cdn_provider) + '">' + esc(fmtLabel(s.cdn_provider)) + '</span></td>' +
    '<td>' + esc(fmtLabel(s.ssl_provider)) + '</td><td><span class="badge b-' + esc(s.uptime_status) + '">' + esc(fmtLabel(s.uptime_status)) + '</span></td>' +
    '<td>' + (IS_ADMIN ? ('<button class="btn btn-sm btn-ghost" data-domain="' + esc(s.domain) + '" onclick="openDomainVault(this.dataset.domain)">' + (s.secret_count ? (s.secret_count + ' account' + (s.secret_count === 1 ? '' : 's')) : '+ Add') + '</button>') : '<span style="color:var(--muted)">Restricted</span>') + '</td>' +
    '<td style="display:flex;gap:6px;white-space:nowrap">' +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" onclick="openSiteModal(' + s.id + ')">Edit</button><button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteSite(' + s.id + ', this.dataset.domain)" data-domain="' + esc(s.domain) + '">Delete</button>' : '<span style="color:var(--muted)">—</span>') +
    '</td></tr>'
  ).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:20px;">No sites match these filters.</td></tr>';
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
    if (!groups.has(key)) {
      groups.set(key, {
        title: key,
        sub: mode === 'client' ? (r.client_id ? 'Client / Project' : 'Internal / Unlinked') : (r.client_name || r.customer_group || ''),
        presetDomain: mode === 'domain' ? r.domain : '',
        presetClientId: mode === 'client' ? (r.client_id || '') : (r.client_id || ''),
        presetCustomer: r.client_name || r.customer_group || '',
        items: [],
      });
    }
    groups.get(key).items.push(r);
  }

  if (groups.size === 0) {
    document.getElementById('vault-groups').innerHTML =
      '<div class="card" style="text-align:center;color:var(--muted);padding:28px">No secrets saved for this filter yet. Click <strong>+ Add Secret</strong> to store credentials or 2FA seeds securely.</div>';
    return;
  }

  document.getElementById('vault-groups').innerHTML = [...groups.values()].map(g => {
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
      const pwCell = it.has_password
        ? '<span id="vpw-' + it.id + '" style="font-family:ui-monospace,monospace;letter-spacing:.1em;color:var(--muted)">••••••••</span> ' +
          '<button class="btn btn-sm btn-ghost" id="vrev-' + it.id + '" style="padding:2px 7px;font-size:11px" onclick="toggleReveal(' + it.id + ')">Reveal</button> ' +
          '<button class="btn btn-sm btn-ghost" style="padding:2px 7px;font-size:11px" onclick="copyVaultPassword(' + it.id + ')">Copy</button>'
        : '<span style="color:var(--muted)">—</span>';
      const secParts = [];
      if (it.has_totp) {
        secParts.push('<span id="vtotp-' + it.id + '" style="display:inline-flex;align-items:center;gap:4px"><button class="btn btn-sm btn-green" style="padding:2px 8px;font-size:11px" onclick="showTotpCode(' + it.id + ')">2FA Code</button></span>');
      }
      if (it.has_backup_codes) {
        secParts.push('<button class="btn btn-sm btn-ghost" style="padding:2px 7px;font-size:11px" onclick="revealVaultBackup(' + it.id + ')">Backup Codes</button>');
      }
      const payHtml = formatPaymentHealthHtml(it);
      if (payHtml) secParts.push(payHtml);
      if (it.twofa_hint) secParts.push('<span class="badge b-invoiced">' + esc(it.twofa_hint) + '</span>');
      if (it.has_notes) secParts.push('<button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-size:11px" onclick="revealVaultNotes(' + it.id + ')">Notes</button>');
      return '<tr>' +
        '<td><strong>' + esc(it.account_label) + '</strong>' + linkHtml + domTag + '</td>' +
        '<td><span class="badge b-closed">' + esc(VAULT_CAT_LABELS[it.category] || it.category) + '</span></td>' +
        '<td>' + userCell + '</td>' +
        '<td style="white-space:nowrap">' + pwCell + '</td>' +
        '<td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' + (secParts.join('') || '<span style="color:var(--muted)">—</span>') + '</div></td>' +
        '<td style="white-space:nowrap;display:flex;gap:6px">' +
          '<button class="btn btn-sm btn-ghost" onclick="openVaultModal(' + it.id + ')">Edit</button>' +
          '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteVaultSecret(' + it.id + ')">Delete</button>' +
        '</td></tr>';
    }).join('');
    return '<div class="card" style="overflow-x:auto">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap">' +
        '<div><strong style="font-size:15px">' + esc(g.title) + '</strong>' +
          (g.sub ? ' <span style="font-size:12px;color:var(--muted)">· ' + esc(g.sub) + '</span>' : '') +
          ' <span class="badge b-archived" style="margin-left:6px">' + g.items.length + ' account' + (g.items.length === 1 ? '' : 's') + '</span></div>' +
        '<button class="btn btn-sm btn-ghost" data-domain="' + esc(g.presetDomain) + '" data-customer="' + esc(g.presetCustomer) + '" data-client="' + esc(String(g.presetClientId || '')) + '" onclick="openVaultModal(null, this.dataset.domain, this.dataset.customer, this.dataset.client)">+ Add Account</button>' +
      '</div>' +
      '<table><thead><tr><th>Account</th><th>Type</th><th>Username</th><th>Password</th><th>2FA, Billing &amp; Notes</th><th>Actions</th></tr></thead><tbody>' + trs + '</tbody></table>' +
    '</div>';
  }).join('');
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

function setLeadsPage(p) { leadsPage = p; renderLeadsTable(); }
function setLeadsPerPage(sz) { leadsPerPage = sz; leadsPage = 1; renderLeadsTable(); }

function getFilteredLeadsRows() {
  const q = (document.getElementById('leads-search')?.value || '').trim().toLowerCase();
  const terms = q ? q.split(/\\s+/).filter(Boolean) : [];
  if (!terms.length) return leadsRowsCache;
  return leadsRowsCache.filter(l => {
    const hay = [l.company_name, l.root_domain, l.city, l.state, l.category, l.contact_email, l.issues_json, l.status].join(' ').toLowerCase();
    return terms.every(w => hay.includes(w));
  });
}

function renderLeadsTable() {
  const leads = getFilteredLeadsRows();
  if (leads.length === 0) {
    document.getElementById('leads-body').innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">No leads match this filter yet.</td></tr>';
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

    return '<tr>' +
      '<td>' + (siteHref ? '<a href="' + esc(siteHref) + '" target="_blank" rel="noopener noreferrer" style="color:var(--text);text-decoration:none;font-weight:600">' + esc(l.company_name || l.root_domain) + '</a>' : '<strong>' + esc(l.company_name || l.root_domain) + '</strong>') +
      '<div style="font-size:11px;color:var(--muted)">' + esc(l.root_domain) + (l.city ? ' · ' + esc(l.city) + (l.state ? ', ' + esc(l.state) : '') : '') + (l.category ? ' · ' + esc(l.category) : '') + '</div></td>' +
      '<td><strong>' + (l.revenue_score || 0) + '</strong>/100</td>' +
      '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' + (chips.join('') || '<span class="badge b-closed">Clean</span>') + '</div>' +
      (detailTxt ? '<div style="font-size:11px;color:var(--muted);margin-top:4px">' + detailTxt + '</div>' : '') + '</td>' +
      '<td>' + contactHtml + '</td>' +
      '<td><span class="badge b-' + (l.status === 'qualified' ? 'sent' : l.status === 'won' ? 'paid' : l.status === 'sent' ? 'closed' : 'unknown') + '">' + esc(fmtLabel(l.status)) + '</span></td>' +
      '<td style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button class="btn btn-sm btn-green" onclick="openLeadModal(' + l.id + ')">Review</button>' +
      (l.status !== 'dismissed' && l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'dismissed\\')">Skip</button>' : '') +
      (l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'do_not_contact\\')" title="Permanently blocklist domain">DNC</button>' : '') +
      (l.status === 'replied' || l.status === 'sent' ? '<button class="btn btn-sm" onclick="convertLead(' + l.id + ')">Won → Client</button>' : '') +
      (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteLead(' + l.id + ')">Delete</button>' : '') +
      '</td></tr>';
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
    ['Company', 'Domain', 'City', 'State', 'Category', 'Score', 'Contact Email', 'Contact Form', 'Status'],
    rows.map(l => [l.company_name, l.root_domain, l.city, l.state, l.category, l.revenue_score || 0, l.contact_email || '', l.contact_form_url || '', l.status])
  );
}

async function loadLeads() {
  const camp = document.getElementById('lead-campaign-filter').value;
  const st = document.getElementById('lead-status-filter').value;
  const ct = document.getElementById('lead-contact-filter').value;
  const [sumRes, listRes] = await Promise.all([
    fetch('/api/leads/summary?campaign=' + encodeURIComponent(camp)).then(r => r.json()),
    fetch('/api/leads?campaign=' + encodeURIComponent(camp) + '&status=' + encodeURIComponent(st) + '&contact=' + encodeURIComponent(ct)).then(r => r.json()),
  ]);
  const s = sumRes.summary || {};
  document.getElementById('lead-kpi-cards').innerHTML = [
    { l: 'Audited Domains', v: s.total || 0, s: 'Zero duplicates (UNIQUE domain)', c: 'blue' },
    { l: 'Qualified Leads', v: s.qualified || 0, s: (s.ready_email || 0) + ' MX-verified email · ' + (s.form_only || 0) + ' form-only', c: 'green' },
    { l: 'Outreach Sent', v: s.sent || 0, s: (s.replied || 0) + ' replied', c: 'amber' },
    { l: 'Won Customers', v: s.won || 0, s: 'Converted to BDG Clients', c: 'green' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  currentLeadsCache = {};
  leadsRowsCache = listRes.leads || [];
  leadsRowsCache.forEach(l => { currentLeadsCache[l.id] = l; });
  leadsPage = 1;
  renderLeadsTable();
}

function openLeadModal(id) {
  const l = currentLeadsCache[id];
  if (!l) return;
  let issues = [];
  try { issues = JSON.parse(l.issues_json || '[]'); } catch {}
  document.getElementById('lead-id').value = id;
  document.getElementById('lead-modal-title').textContent = (l.company_name || l.root_domain) + ' — ' + l.root_domain;
  document.getElementById('lead-modal-bugs').innerHTML = '<strong>Verified Findings:</strong> ' + (issues.map(x => esc(typeof x === 'string' ? x : (x.detail || x.code))).join(' | ') || 'None');
  document.getElementById('lead-to').value = l.contact_email || '';
  document.getElementById('lead-subject').value = l.draft_subject || '';
  document.getElementById('lead-body').value = l.draft_body || '';
  const fl = document.getElementById('lead-form-link');
  const safeFormUrl = safeUrl(l.contact_form_url);
  if (safeFormUrl) { fl.href = safeFormUrl; fl.style.display = 'inline-flex'; }
  else { fl.style.display = 'none'; }
  document.getElementById('lead-modal').classList.add('open');
}

function copyLeadPitch() {
  const txt = document.getElementById('lead-body').value;
  navigator.clipboard.writeText(txt).then(() => toast('Outreach pitch copied to clipboard!'));
}

async function submitSendLead() {
  const id = document.getElementById('lead-id').value;
  const res = await fetch('/api/leads/' + id + '/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to_email: document.getElementById('lead-to').value,
      subject: document.getElementById('lead-subject').value,
      message: document.getElementById('lead-body').value,
      test_mode: document.getElementById('lead-test-mode').checked,
    })
  });
  const d = await res.json();
  closeModal('lead-modal');
  if (res.ok) {
    if (d.testMode) {
      toast('TEST email sent to ' + d.sentTo + ' — lead stays in Qualified queue until sent live.');
    } else {
      toast('LIVE email sent (' + d.fromEmail + ' → ' + d.sentTo + ') — moved to SENT and removed from Qualified queue!');
    }
    loadLeads();
  }
  else toast('Send failed: ' + (d.error || 'Unknown error'), false);
}

async function markLeadSentManual() {
  const id = document.getElementById('lead-id').value;
  await fetch('/api/leads/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'sent',
      draft_subject: document.getElementById('lead-subject').value,
      draft_body: document.getElementById('lead-body').value,
    })
  });
  closeModal('lead-modal');
  toast('Lead marked Sent and moved out of Qualified queue!');
  loadLeads();
}

async function setLeadStatus(id, status) {
  await fetch('/api/leads/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  toast('Lead updated to ' + fmtLabel(status));
  loadLeads();
}

async function convertLead(id) {
  const d = await fetch('/api/leads/' + id + '/convert', { method: 'POST' }).then(r => r.json());
  if (d.ok) { toast('Lead converted to active Client #' + d.client_id + '!'); loadLeads(); }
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
  const box = (x, y, w, h, title, sub, stroke, badge) =>
    '<g>' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" fill="' + boxFill + '" stroke="' + stroke + '" stroke-width="1.6" />' +
    '<text x="' + (x + 12) + '" y="' + (y + 22) + '" fill="' + titleFill + '" font-size="12" font-weight="700" font-family="Inter,sans-serif">' + esc(title) + '</text>' +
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

  return '<svg viewBox="0 0 1180 510" style="width:100%;min-width:900px;height:auto;display:block">' + defs +
    // Track 1: Leads -> Clients -> Revenue (GREEN)
    '<text x="12" y="18" fill="#10b981" font-size="11" font-weight="700" letter-spacing="0.06em">1. SALES, LEADS &amp; REVENUE PIPELINE</text>' +
    box(12, 28, 195, 74, 'Lead Discovery ($0)', 'OSM Overpass · OpenClaw · Brave', '#10b981', 'Ring 1: San Jose -> Global') +
    arrow('M 207 65 L 245 65', '#10b981', '2 AM', 226, 58) +
    box(247, 28, 195, 74, '6-Pt Site Auditor', 'bootpie · SSL/Mobile/©/404/MX', '#10b981', (t.leadsAudited || 0) + ' unique · 0 dupes') +
    arrow('M 442 65 L 480 65', '#10b981', 'upsert', 461, 58) +
    box(482, 28, 195, 74, 'Leads Approval Queue', 'BDG Hub v2 · Brevo sales@', '#10b981', (t.leadsWaitingApproval || 0) + ' waiting · ' + (t.leadsSent || 0) + ' sent') +
    arrow('M 677 65 L 715 65', '#10b981', 'won', 696, 58) +
    box(717, 28, 200, 74, 'Clients & Edge Invoices', 'Unpaid→Closed→Invoiced→Paid', '#10b981', (t.activeClients || 0) + ' clients · ' + (t.invoicesTotal || 0) + ' inv') +
    arrow('M 917 65 L 955 65', '#10b981', 'pay', 936, 58) +
    box(957, 28, 210, 74, 'Bank & Revenue Ledger', 'Citi · Zelle · Mercury/Relay ACH', '#10b981', '2026 Rev: ' + fmt(t.revenue2026)) +

    // Track 2: Expenses & Pass-Through Loop (AMBER)
    '<text x="12" y="142" fill="#f59e0b" font-size="11" font-weight="700" letter-spacing="0.06em">2. EXPENSES, PASS-THROUGHS &amp; TAX LEDGER LOOP</text>' +
    box(12, 152, 210, 74, 'Expense Alerts & Bills', 'Chase Visa · Namecheap · Koushik', '#f59e0b', 'Auto-categorized') +
    arrow('M 222 189 L 270 189', '#f59e0b', 'parse', 246, 182) +
    box(272, 152, 210, 74, 'Finance Bridge (bootpie)', 'n8n 10:30 PM + $27.25/mo Home', '#f59e0b', 'Deduplicated API') +
    arrow('M 482 189 L 530 189', '#f59e0b', 'POST', 506, 182) +
    box(532, 152, 210, 74, 'BDG Hub D1 Ledger', 'Single Source of Truth', '#f59e0b', '2026 Exp: ' + fmt(t.expenses2026)) +
    arrow('M 742 189 L 790 189', '#f59e0b', 'flag', 766, 182) +
    box(792, 152, 180, 74, 'Billable Pass-Throughs', 'Client Domains & SSLs', '#f59e0b', (t.unbilledPassThroughs || 0) + ' queued to bill') +
    // Feedback arrow from Billable Pass-Throughs UP into Clients & Edge Invoices!
    arrow('M 845 152 L 845 106', '#f59e0b', 'auto-invoice', 882, 132) +
    arrow('M 972 189 L 1005 189', '#f59e0b', 'sync', 988, 182) +
    box(1007, 152, 160, 74, 'Sheet & CSV Backup', 'Google Sheet + AX86/Pi', '#f59e0b', 'Tax-ready') +

    // Track 3: Hosting, Uptime & SSL Operations (BLUE)
    '<text x="12" y="268" fill="#3b82f6" font-size="11" font-weight="700" letter-spacing="0.06em">3. SITES, HOSTING, SSL &amp; UPTIME AUTOPILOT</text>' +
    box(12, 278, 235, 74, '22 Maintained Domains', '17 Namecheap cPanel · 3 Core · 2 App', '#3b82f6', (t.sitesUp || 0) + ' up · ' + (t.sitesDown || 0) + ' legacy/down') +
    arrow('M 247 315 L 295 315', '#3b82f6', '5m / 6h', 271, 308) +
    box(297, 278, 235, 74, 'Uptime & SSL Auto-Renew', "bootpie n8n + Free Let's Encrypt", '#3b82f6', 'Saves ~$130/yr SSLs') +
    arrow('M 532 315 L 580 315', '#3b82f6', 'PATCH', 556, 308) +
    box(582, 278, 250, 74, 'BDG Hub Sites Registry', 'Live Status · TLS Expiry · CDN', '#3b82f6', 'Auto-updated 6h') +
    arrow('M 832 315 L 880 315', '#3b82f6', 'Phase 3', 856, 308) +
    box(882, 278, 285, 74, 'AI Incident & Koushik Handoff', 'Cloudflare CDN · Speed · Imunify360', '#3b82f6', 'Target: +$3k/yr profit') +

    // Track 4: Inbox Spam, Backups & AI Context Vault (PURPLE)
    '<text x="12" y="394" fill="#a855f7" font-size="11" font-weight="700" letter-spacing="0.06em">4. INBOX TRIAGE, SECURITY &amp; SELF-UPDATING AI BRAIN</text>' +
    box(12, 404, 235, 74, 'Inbound Mail & Forms', 'info@ · Gmail · WP Contact Form 7', '#a855f7', 'Every 3 min IMAP') +
    arrow('M 247 441 L 295 441', '#a855f7', 'Gemini', 271, 434) +
    box(297, 404, 235, 74, 'AI Spam Triage Agents', 'BDG Filter + Scotty Filter (Live)', '#a855f7', 'Zero cold pitch noise') +
    arrow('M 532 441 L 580 441', '#a855f7', 'sync', 556, 434) +
    box(582, 404, 250, 74, 'Security, Vault & Backups', 'AX86 Drive · GitHub Vault · Bitwarden', '#a855f7', 'Zero secrets in Git') +
    arrow('M 832 441 L 880 441', '#a855f7', '6h sync', 856, 434) +
    box(882, 404, 285, 74, 'Living Ecosystem Map', 'Auto-discovers bootpie n8n workflows', '#a855f7', 'Autonomy: ' + (a.score || 0) + '% -> 100%') +
    '</svg>';
}

async function loadEcosystem() {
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
      const badgeTxt = p.status === 'planned' ? 'Planned' : (p.autonomy === 'autopilot' ? 'Auto' : '1-Click');
      const badgeCls = p.status === 'planned' ? 'b-archived' : (p.autonomy === 'autopilot' ? 'b-up' : 'b-sent');
      return '<div class="eco-proc"><div style="display:flex;align-items:flex-start">' +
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
    { t: 'Unbilled Client Pass-Throughs', v: (t.unbilledPassThroughs || 0) + ' flagged', c: t.unbilledPassThroughs ? 'red' : 'green' },
    { t: 'Domains Flagged Down', v: (t.sitesDown || 0) + ' legacy/down', c: t.sitesDown ? 'amber' : 'green' },
    { t: 'Open Invoices (Awaiting Pay)', v: (t.openInvoices || 0) + ' open', c: 'blue' },
    { t: 'Money / Spend / DNS Guard', v: '1-Click Approval', c: 'amber' },
    { t: 'Live Client Emails', v: 'Preview + Approve', c: 'amber' },
  ];
  document.getElementById('eco-interrupts').innerHTML = interrupts.map(x =>
    '<div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:8px 10px">' +
    '<div style="color:var(--muted);font-size:11px">' + x.t + '</div>' +
    '<div class="' + x.c + '" style="font-weight:700;margin-top:2px">' + x.v + '</div></div>'
  ).join('');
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
      '<td style="display:flex;gap:6px">' +
      '<button class="btn btn-sm btn-ghost" onclick="openServiceModal(' + s.id + ')">Edit</button>' +
      '<button class="btn btn-sm btn-ghost" onclick="toggleService(' + s.id + ', \\'' + nextSt + '\\')">' + (s.status === 'active' ? 'Deactivate' : 'Activate') + '</button>' +
      '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteService(' + s.id + ')">Delete</button>' +
      '</td></tr>';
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
      '<td style="display:flex;gap:6px">' +
      (IS_ADMIN ? '<button class="btn btn-sm btn-ghost" onclick="openTeamModal(' + m.id + ')">Edit</button><button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteTeamMember(' + m.id + ')">Delete</button>' : '<span style="color:var(--muted)">—</span>') +
      '</td></tr>';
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

function openTeamModal(id) {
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
  document.getElementById('team-modal').classList.add('open');
}

async function submitTeam() {
  const id = document.getElementById('tm-id').value;
  const errEl = document.getElementById('tm-err');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
  const payload = {
    name: document.getElementById('tm-name').value.trim(),
    role: document.getElementById('tm-role').value,
    email: document.getElementById('tm-email').value.trim(),
    mobile: document.getElementById('tm-mobile').value.trim(),
    city: document.getElementById('tm-city').value.trim(),
    state: document.getElementById('tm-state').value.trim(),
    status: document.getElementById('tm-status').value,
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
  const k = d.kpis || {};
  const rc = k.roleCounts || {};
  const empCards = [
    { l: 'Active Team', v: k.activeTeam || 0, s: (rc.director || 0) + ' Director · ' + (rc.partner || 0) + ' Partners · ' + (rc.associate || 0) + ' Associates · ' + (k.inactiveTeam || 0) + ' Inactive', c: 'blue' },
    ...(d.canViewFinance ? [{ l: CURRENT_YEAR + ' Contractor Spend', v: fmt(k.contractorTotal), s: (k.contractorPayoutCount || 0) + ' payouts · ' + (k.contractorPctOfRev || 0) + '% of ' + CURRENT_YEAR + ' rev', c: 'amber' }] : []),
    { l: 'Hiring Pipeline', v: k.realApplicants || 0, s: (k.applicantsNew || 0) + ' new · ' + (k.applicantsReviewing || 0) + ' reviewing · ' + (k.applicantsHired || 0) + ' hired', c: 'green' },
    { l: 'Managed Workload', v: (k.activeClients || 0) + ' Clients', s: (k.sitesUp || 0) + '/' + (k.sitesTotal || 0) + ' sites up' + (k.sitesDown ? ' · ' + k.sitesDown + ' down' : ''), c: k.sitesDown ? 'amber' : 'green' },
  ];
  document.getElementById('emp-kpi-cards').innerHTML = empCards.map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  renderEmpRoster();

  const payoutsEl = document.getElementById('emp-payouts-body');
  if (payoutsEl) {
    payoutsEl.innerHTML = (d.contractorPayouts || []).map(p =>
      '<tr><td style="white-space:nowrap">' + esc(p.tx_date) + '</td><td>' + esc(p.description) + '</td><td>' + esc(fmtLabel(p.payment_source)) + '</td><td><strong>' + fmt(p.amount) + '</strong></td></tr>'
    ).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:16px">No contractor payouts logged for 2026.</td></tr>';
  }

  document.getElementById('emp-apps-body').innerHTML = (d.recentApplicants || []).map(a =>
    '<tr><td><strong>' + esc(a.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(a.email) + '</div></td>' +
    '<td style="font-size:12px">' + esc([a.city, a.state].filter(Boolean).join(', ') || '—') + '<div style="font-size:11px;color:var(--muted)">' + esc(a.schedule || '') + '</div></td>' +
    '<td><span class="badge b-' + (a.status === 'hired' ? 'up' : a.status === 'reviewing' ? 'closed' : 'invoiced') + '">' + esc(fmtLabel(a.status)) + '</span></td></tr>'
  ).join('') || '<tr><td colspan="3" style="text-align:center;color:var(--muted);padding:16px">No active applicants.</td></tr>';

  const clientsHtml = (d.activeClients || []).map(cl =>
    '<span class="chip"><strong>' + esc(cl.name) + '</strong>' + (cl.recurring_amount ? ' · ' + fmt(cl.recurring_amount) : '') + '</span>'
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
  document.getElementById('set-outreach-cap').value = s.outreach_daily_cap ?? 25;
  document.getElementById('set-inv-footer').value = s.invoice_footer || '';
  document.getElementById('set-admin-name').value = s.admin_display_name || 'admin';
  document.getElementById('set-admin-avatar').value = s.admin_avatar_url || '';
  const ttlEl = document.getElementById('set-session-ttl');
  if (ttlEl) ttlEl.value = String(s.session_ttl_days || 7);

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
    outreach_daily_cap: Number(document.getElementById('set-outreach-cap').value || 25),
    invoice_footer: document.getElementById('set-inv-footer').value.trim(),
    admin_display_name: document.getElementById('set-admin-name').value.trim(),
    admin_avatar_url: document.getElementById('set-admin-avatar').value.trim(),
    session_ttl_days: Number(document.getElementById('set-session-ttl')?.value || 7),
  };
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

function openDetailModal(title, meta, body) {
  document.getElementById('det-title').textContent = title || 'Details';
  document.getElementById('det-meta').textContent = meta || '';
  document.getElementById('det-body').textContent = body || '(No message)';
  document.getElementById('detail-modal').classList.add('open');
}

async function loadInquiries() {
  const st = document.getElementById('inq-filter').value;
  const year = document.getElementById('inq-year-filter')?.value || CURRENT_YEAR;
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
    '<td style="display:flex;gap:6px;flex-wrap:wrap">' +
    '<button class="btn btn-sm btn-ghost" onclick="viewInquiry(' + q.id + ')">View</button>' +
    (q.status !== 'reviewed' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'reviewed\\')">Reviewed</button>' : '') +
    (q.status !== 'spam' ? '<button class="btn btn-sm btn-ghost" onclick="setInqStatus(' + q.id + ', \\'spam\\')">Spam</button>' : '') +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteInquiry(' + q.id + ')">Delete</button>' : '') +
    '</td></tr>';
  }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px;">No inquiries match this filter.</td></tr>';
}

function viewInquiry(id) {
  const q = inquiriesCache[id];
  if (!q) return;
  openDetailModal(q.name, [q.email, q.phone, (q.created_at || '').slice(0, 10), 'Status: ' + fmtLabel(q.status)].filter(Boolean).join(' · '), q.requirement || '');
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
  const st = document.getElementById('app-filter').value;
  const year = document.getElementById('app-year-filter')?.value || CURRENT_YEAR;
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
    '<td style="display:flex;gap:6px;flex-wrap:wrap">' +
    '<button class="btn btn-sm btn-ghost" onclick="viewApplicant(' + a.id + ')">View</button>' +
    (a.status !== 'reviewing' && a.status !== 'hired' ? '<button class="btn btn-sm btn-ghost" onclick="setAppStatus(' + a.id + ', \\'reviewing\\')">Review</button>' : '') +
    (IS_ADMIN && a.status !== 'hired' && a.status !== 'spam' ? '<button class="btn btn-sm btn-green" onclick="hireApplicant(' + a.id + ')">Hire &rarr; Team</button>' : '') +
    (a.status !== 'spam' ? '<button class="btn btn-sm btn-ghost" onclick="setAppStatus(' + a.id + ', \\'spam\\')">Spam</button>' : '') +
    (CAN_VIEW_FINANCE ? '<button class="btn btn-sm btn-ghost" style="color:var(--red)" onclick="deleteApplicant(' + a.id + ')">Delete</button>' : '') +
    '</td></tr>';
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px;">No applicants match this filter.</td></tr>';
}

function viewApplicant(id) {
  const a = applicantsCache[id];
  if (!a) return;
  const meta = [a.email, a.mobile, [a.city, a.state].filter(Boolean).join(', '), a.schedule, 'Status: ' + fmtLabel(a.status)].filter(Boolean).join(' · ');
  openDetailModal(a.name, meta, (a.comment || '(No notes)') + (a.profile_link ? '\\n\\nProfile: ' + a.profile_link : ''));
}

async function hireApplicant(id) {
  const a = applicantsCache[id];
  if (!confirm('Hire "' + (a ? a.name : ('#' + id)) + '" and add them to Partners & Team as an Associate?')) return;
  const res = await fetch('/api/applicants/' + id + '/hire', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'associate' }),
  });
  const d = await res.json().catch(() => ({}));
  if (res.ok) { toast(d.note || 'Applicant hired and added to Partners & Team!'); loadApplicants(); }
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
initNavSectionsForViewport(_initTab);
const _denied = new URLSearchParams(window.location.search).get('denied');
if (_denied === 'finance') {
  toast('Access restricted: Invoices & Financial Ledger require Director or Admin role.', false);
} else if (_denied === 'admin') {
  toast('Access restricted: Secret Vault & Company Settings require Admin role.', false);
}
</script>
</body>
</html>`;
}
