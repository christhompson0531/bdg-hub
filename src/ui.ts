export function renderDashboardHtml(opts: {
  appName: string;
  stagingMode: boolean;
  stagingTestEmail: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${opts.appName}</title>
<style>
  :root {
    --bg: #0b1120; --surface: #111827; --surface-2: #1e293b; --border: #263348;
    --text: #f1f5f9; --muted: #94a3b8; --accent: #3b82f6; --accent-hover: #2563eb;
    --green: #10b981; --amber: #f59e0b; --red: #ef4444; --purple: #8b5cf6;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; display: flex; }
  aside { width: 235px; background: var(--surface); border-right: 1px solid var(--border); padding: 20px 14px; display: flex; flex-direction: column; gap: 6px; flex-shrink: 0; }
  .brand { font-weight: 700; font-size: 16px; padding: 8px 10px 18px; border-bottom: 1px solid var(--border); margin-bottom: 10px; }
  .brand small { display: block; color: var(--muted); font-weight: 400; font-size: 11px; margin-top: 3px; }
  .nav-btn { background: transparent; border: none; color: var(--muted); text-align: left; padding: 10px 12px; border-radius: 8px; cursor: pointer; font-size: 14px; font-weight: 500; transition: all .15s; }
  .nav-btn:hover { background: var(--surface-2); color: var(--text); }
  .nav-btn.active { background: rgba(59,130,246,.16); color: #93c5fd; }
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
  th { text-align: left; padding: 10px 12px; color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; border-bottom: 1px solid var(--border); }
  td { padding: 10px 12px; border-bottom: 1px solid rgba(38,51,72,.55); vertical-align: middle; }
  tr:hover td { background: rgba(30,41,59,.45); }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: capitalize; }
  .b-paid, .b-up, .b-active, .b-cloudflare { background: rgba(16,185,129,.15); color: #34d399; }
  .b-unpaid, .b-down, .b-expense { background: rgba(239,68,68,.15); color: #f87171; }
  .b-invoiced, .b-retiring, .b-billable { background: rgba(245,158,11,.15); color: #fbbf24; }
  .b-closed { background: rgba(59,130,246,.18); color: #60a5fa; }
  .b-archived, .b-unknown, .b-none { background: rgba(148,163,184,.15); color: #cbd5e1; }
  .status-select { padding: 4px 8px; font-size: 12px; font-weight: 600; border-radius: 999px; cursor: pointer; }
  .btn:disabled { opacity: 0.38; cursor: not-allowed; pointer-events: none; }
  .b-revenue { background: rgba(16,185,129,.15); color: #34d399; }
  .btn { background: var(--accent); color: white; border: none; padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
  .btn:hover { background: var(--accent-hover); }
  .btn-sm { padding: 5px 9px; font-size: 12px; border-radius: 6px; }
  .btn-ghost { background: var(--surface-2); color: var(--text); }
  .btn-ghost:hover { background: #334155; }
  .btn-green { background: #059669; } .btn-green:hover { background: #047857; }
  .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; flex-wrap: wrap; }
  input, select, textarea { background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit; }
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
  @media (max-width: 860px) { body { flex-direction: column; } aside { width: 100%; flex-direction: row; overflow-x: auto; } .split { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<aside>
  <div class="brand">BDG Hub v2 <small>Cloudflare Edge · D1 + R2</small></div>
  <button class="nav-btn active" onclick="showTab('overview', this)">Overview</button>
  <button class="nav-btn" onclick="showTab('invoices', this)">Invoices</button>
  <button class="nav-btn" onclick="showTab('ledger', this)">Financial Ledger</button>
  <button class="nav-btn" onclick="showTab('clients', this)">Clients &amp; Billing</button>
  <button class="nav-btn" onclick="showTab('leads', this)">Leads &amp; Outreach</button>
  <button class="nav-btn" onclick="showTab('sites', this)">Sites &amp; SSL Registry</button>
</aside>

<main>
  <div id="toast"></div>

  <section id="tab-overview" class="tab active">
    <header>
      <h1>Executive Overview (2026)</h1>
      <button class="btn" onclick="openTxModal()">+ Log Expense / Revenue</button>
    </header>
    <div class="grid-4" id="kpi-cards"></div>
    <div class="split">
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;">Upcoming Recurring Billing</h3>
        <table><thead><tr><th>Client</th><th>Cadence</th><th>Next Due</th><th>Est.</th></tr></thead><tbody id="upcoming-body"></tbody></table>
      </div>
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;">2026 Expenses by Category</h3>
        <table><thead><tr><th>Category</th><th>Entries</th><th>Total</th></tr></thead><tbody id="cat-body"></tbody></table>
      </div>
    </div>
  </section>

  <section id="tab-invoices" class="tab">
    <header>
      <h1>Invoices</h1>
      <div class="toolbar" style="margin:0">
        <select id="inv-status-filter" onchange="loadInvoices()">
          <option value="all">All Statuses</option>
          <option value="unpaid">Unpaid</option>
          <option value="closed">Closed</option>
          <option value="invoiced">Invoiced</option>
          <option value="paid">Paid</option>
        </select>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Invoice #</th><th>Client</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="invoices-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-ledger" class="tab">
    <header>
      <h1>2026 Financial Ledger</h1>
      <div class="toolbar" style="margin:0">
        <select id="tx-type-filter" onchange="loadTransactions()">
          <option value="all">Revenue + Expenses</option>
          <option value="revenue">Revenue Only</option>
          <option value="expense">Expenses Only</option>
        </select>
        <label style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;">
          <input type="checkbox" id="tx-billable-only" onchange="loadTransactions()" /> Unbilled Pass-Throughs Only
        </label>
        <button class="btn" onclick="openTxModal()">+ Add Entry</button>
      </div>
    </header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th>Source</th><th>Amount</th></tr></thead>
        <tbody id="tx-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-clients" class="tab">
    <header><h1>Clients &amp; Recurring Billing</h1></header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Client</th><th>Status</th><th>Billing Email</th><th>Payment</th><th>Cadence</th><th>Invoices</th><th>Open Balance</th></tr></thead>
        <tbody id="clients-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-leads" class="tab">
    <header>
      <h1>Leads &amp; Automated Outreach</h1>
      <div class="toolbar" style="margin:0">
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
      </div>
    </header>
    <div class="grid-4" id="lead-kpi-cards"></div>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Business &amp; Location</th><th>Score</th><th>Verified Website Bugs</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="leads-body"></tbody>
      </table>
    </div>
  </section>

  <section id="tab-sites" class="tab">
    <header><h1>Sites, Domains &amp; SSL Registry</h1></header>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Domain</th><th>Client</th><th>Host</th><th>Registrar</th><th>CDN</th><th>SSL</th><th>Uptime</th></tr></thead>
        <tbody id="sites-body"></tbody>
      </table>
    </div>
  </section>
</main>

<!-- Send Invoice via Brevo Modal -->
<div class="modal-bg" id="send-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:12px;" id="send-modal-title">Send Invoice PDF via Brevo</h2>
    <div class="alert alert-warn">
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer;">
        <input type="checkbox" id="send-test-mode" ${opts.stagingMode ? 'checked' : ''} />
        <span><strong>Staging Test Mode:</strong> Override recipients and send ONLY to <code>${opts.stagingTestEmail}</code></span>
      </label>
    </div>
    <input type="hidden" id="send-inv-id" />
    <div class="form-group"><label>To (comma-separated)</label><input id="send-to" /></div>
    <div class="form-group"><label>CC</label><input id="send-cc" /></div>
    <div class="form-group"><label>Subject</label><input id="send-subject" /></div>
    <div class="form-group"><label>Message</label><textarea id="send-body" rows="6"></textarea></div>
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
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer;">
        <input type="checkbox" id="lead-test-mode" ${opts.stagingMode ? 'checked' : ''} />
        <span><strong>Outreach Test Mode:</strong> Send ONLY to <code>${opts.stagingTestEmail}</code> first to preview formatting. Uncheck to send live.</span>
      </label>
    </div>
    <input type="hidden" id="lead-id" />
    <div class="form-group"><label>Recipient Email</label><input id="lead-to" placeholder="owner@business.com (or use Contact Form button below)" /></div>
    <div class="form-group"><label>Subject</label><input id="lead-subject" /></div>
    <div class="form-group"><label>Personalized Pitch (Proof-Backed)</label><textarea id="lead-body" rows="8"></textarea></div>
    <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:center;">
      <div style="display:flex;gap:8px;">
        <a id="lead-form-link" class="btn btn-sm btn-ghost" href="#" target="_blank" style="display:none">Open Contact Form</a>
        <button class="btn btn-sm btn-ghost" onclick="copyLeadPitch()">Copy Pitch</button>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-ghost" onclick="closeModal('lead-modal')">Cancel</button>
        <button class="btn btn-green" onclick="submitSendLead()">Approve &amp; Send via Brevo</button>
      </div>
    </div>
  </div>
</div>

<!-- Add Transaction Modal -->
<div class="modal-bg" id="tx-modal">
  <div class="modal">
    <h2 style="font-size:18px;margin-bottom:14px;">Log Ledger Transaction</h2>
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
    <div class="form-group"><label>Description</label><input id="tx-desc" placeholder="e.g. Namecheap domain renewal..." /></div>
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

<script>
const fmt = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

function toast(msg, ok = true) {
  const el = document.getElementById('toast');
  el.innerHTML = '<div class="alert ' + (ok ? 'alert-ok' : 'alert-warn') + '">' + esc(msg) + '</div>';
  setTimeout(() => { el.innerHTML = ''; }, 5000);
}

function showTab(name, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  if (btn) btn.classList.add('active');
  if (name === 'overview') loadDashboard();
  if (name === 'invoices') loadInvoices();
  if (name === 'ledger') loadTransactions();
  if (name === 'clients') loadClients();
  if (name === 'leads') loadLeads();
  if (name === 'sites') loadSites();
}

function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function openTxModal() {
  document.getElementById('tx-date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('tx-modal').classList.add('open');
}

async function loadDashboard() {
  const d = await fetch('/api/dashboard?year=2026').then(r => r.json());
  const k = d.kpis;
  document.getElementById('kpi-cards').innerHTML = [
    { l: '2026 Revenue', v: fmt(k.revenue), s: k.revenueCount + ' deposits', c: 'green' },
    { l: '2026 Expenses', v: fmt(k.expenses), s: 'Contractors: ' + fmt(k.contractorTotal), c: 'amber' },
    { l: '2026 Net Profit', v: fmt(k.net), s: 'Margin: ' + k.marginPct + '%', c: 'blue' },
    { l: 'Unbilled Pass-Throughs', v: fmt(k.unbilledPassThroughTotal), s: k.unbilledPassThroughCount + ' item(s) to invoice', c: k.unbilledPassThroughCount ? 'red' : 'green' },
    { l: 'Open Invoices', v: fmt(k.unpaidTotal), s: k.unpaidCount + ' unpaid/closed/invoiced', c: 'amber' },
    { l: 'Tracked Sites', v: k.sitesTotal, s: k.sitesCloudflareCdn + ' on Cloudflare CDN', c: 'blue' },
  ].map(c => '<div class="card"><div class="kpi-label">' + c.l + '</div><div class="kpi-val ' + c.c + '">' + c.v + '</div><div class="kpi-sub">' + c.s + '</div></div>').join('');

  document.getElementById('upcoming-body').innerHTML = (d.upcomingBilling || []).map(u =>
    '<tr><td><strong>' + esc(u.name) + '</strong> <span class="badge b-' + esc(u.status) + '">' + esc(u.status) + '</span></td>' +
    '<td>' + esc(u.billing_cadence) + '</td><td>' + esc(u.next_billing_date) + '</td><td>' + fmt(u.recurring_amount) + '</td></tr>'
  ).join('');

  document.getElementById('cat-body').innerHTML = (d.expensesByCategory || []).map(c =>
    '<tr><td>' + esc(c.category) + '</td><td>' + c.cnt + '</td><td><strong>' + fmt(c.total) + '</strong></td></tr>'
  ).join('');
}

async function loadInvoices() {
  const st = document.getElementById('inv-status-filter').value;
  const d = await fetch('/api/invoices?status=' + encodeURIComponent(st)).then(r => r.json());
  const statuses = ['unpaid', 'closed', 'invoiced', 'paid'];
  document.getElementById('invoices-body').innerHTML = (d.invoices || []).map(inv => {
    const optsHtml = statuses.map(s =>
      '<option value="' + s + '"' + (inv.status === s ? ' selected' : '') + '>' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>'
    ).join('');
    const canSend = inv.status === 'closed';
    return '<tr><td>' + esc(inv.invoice_date) + '</td><td><code>' + esc(inv.invoice_no) + '</code></td><td><strong>' + esc(inv.client_name) + '</strong></td>' +
      '<td>' + fmt(inv.payable_amount) + '</td>' +
      '<td><select class="status-select b-' + esc(inv.status) + '" onchange="updateInvoiceStatus(' + inv.id + ', this.value)">' + optsHtml + '</select></td>' +
      '<td style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<a class="btn btn-sm btn-ghost" href="/api/invoices/' + inv.id + '/pdf" target="_blank">PDF</a>' +
      (canSend
        ? '<button class="btn btn-sm btn-green" onclick="openSendModal(' + inv.id + ')">Send</button>'
        : '<button class="btn btn-sm btn-ghost" disabled title="Set status to Closed before sending via Brevo">Send</button>') +
      (inv.status !== 'paid' ? '<button class="btn btn-sm btn-ghost" onclick="markPaid(' + inv.id + ')">Mark Paid</button>' : '') +
      '</td></tr>';
  }).join('');
}

async function updateInvoiceStatus(id, status) {
  const res = await fetch('/api/invoices/' + id + '/status', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, log_revenue: status === 'paid' })
  });
  if (res.ok) {
    toast('Invoice status updated to ' + status.toUpperCase());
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
  if (res.ok) { toast('Invoice PDF sent via Brevo to ' + d.sentTo + ' (ID: ' + d.messageId + ')'); loadInvoices(); }
  else toast('Send failed: ' + (d.error || 'Unknown error'), false);
}

async function markPaid(id) {
  await fetch('/api/invoices/' + id + '/status', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'paid', log_revenue: true })
  });
  toast('Invoice marked Paid & revenue logged');
  loadInvoices();
}

async function loadTransactions() {
  const type = document.getElementById('tx-type-filter').value;
  const bill = document.getElementById('tx-billable-only').checked ? '&billable=1' : '';
  const d = await fetch('/api/transactions?year=2026&type=' + type + bill).then(r => r.json());
  document.getElementById('tx-body').innerHTML = (d.transactions || []).map(t =>
    '<tr><td>' + esc(t.tx_date) + '</td><td><span class="badge b-' + esc(t.type) + '">' + esc(t.type) + '</span>' +
    (t.is_billable && !t.billed_invoice_id ? ' <span class="badge b-billable">Billable</span>' : '') + '</td>' +
    '<td>' + esc(t.category) + '</td><td>' + esc(t.description) + '</td><td>' + esc(t.payment_source) + '</td>' +
    '<td><strong>' + fmt(t.amount) + '</strong></td></tr>'
  ).join('');
}

async function submitTx() {
  const res = await fetch('/api/transactions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_date: document.getElementById('tx-date').value,
      type: document.getElementById('tx-type').value,
      category: document.getElementById('tx-cat').value,
      amount: Number(document.getElementById('tx-amt').value),
      description: document.getElementById('tx-desc').value,
      is_billable: document.getElementById('tx-billable').checked,
    })
  });
  closeModal('tx-modal');
  if (res.ok) { toast('Transaction saved'); loadTransactions(); loadDashboard(); }
  else toast('Failed to save transaction', false);
}

async function loadClients() {
  const d = await fetch('/api/clients').then(r => r.json());
  document.getElementById('clients-body').innerHTML = (d.clients || []).map(c =>
    '<tr><td><strong>' + esc(c.name) + '</strong><div style="font-size:11px;color:var(--muted)">' + esc(c.platform) + '</div></td>' +
    '<td><span class="badge b-' + esc(c.status) + '">' + esc(c.status) + '</span></td>' +
    '<td>' + esc(c.billing_email || '—') + '</td><td>' + esc(c.payment_method) + '</td><td>' + esc(c.billing_cadence) + '</td>' +
    '<td>' + c.invoice_count + '</td><td>' + fmt(c.open_balance) + '</td></tr>'
  ).join('');
}

async function loadSites() {
  const d = await fetch('/api/sites').then(r => r.json());
  document.getElementById('sites-body').innerHTML = (d.sites || []).map(s =>
    '<tr><td><strong>' + esc(s.domain) + '</strong></td><td>' + esc(s.client_name || 'BDG / Misc') + '</td>' +
    '<td>' + esc(s.host_provider) + '</td><td>' + esc(s.registrar) + '</td>' +
    '<td><span class="badge b-' + esc(s.cdn_provider) + '">' + esc(s.cdn_provider) + '</span></td>' +
    '<td>' + esc(s.ssl_provider) + '</td><td><span class="badge b-' + esc(s.uptime_status) + '">' + esc(s.uptime_status) + '</span></td></tr>'
  ).join('');
}

let currentLeadsCache = {};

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
  const leads = listRes.leads || [];
  if (leads.length === 0) {
    document.getElementById('leads-body').innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">No leads match this filter yet.</td></tr>';
    return;
  }
  document.getElementById('leads-body').innerHTML = leads.map(l => {
    currentLeadsCache[l.id] = l;
    let issues = [];
    try { issues = JSON.parse(l.issues_json || '[]'); } catch {}
    const chips = [];
    if (l.has_ssl_issue) chips.push('<span class="badge b-unpaid">SSL Issue</span>');
    if (l.has_mobile_issue) chips.push('<span class="badge b-sent">Not Mobile</span>');
    if (l.stale_copyright_year) chips.push('<span class="badge b-sent">&copy; ' + esc(l.stale_copyright_year) + '</span>');
    if (l.broken_links_count > 0) chips.push('<span class="badge b-unpaid">' + l.broken_links_count + ' Broken Link(s)</span>');
    if (l.ttfb_ms && l.ttfb_ms > 2500) chips.push('<span class="badge b-closed">Slow ' + (l.ttfb_ms / 1000).toFixed(1) + 's</span>');
    const detailTxt = issues.slice(0, 2).map(x => esc(typeof x === 'string' ? x : (x.detail || x.code || ''))).join(' · ');
    const contactHtml = l.contact_email
      ? '<div><code>' + esc(l.contact_email) + '</code> ' + (l.mx_valid ? '<span class="badge b-up">MX</span>' : '') + '</div>'
      : (l.contact_form_url ? '<a href="' + esc(l.contact_form_url) + '" target="_blank" style="color:#60a5fa">Contact Form &#8599;</a>' : '<span style="color:var(--muted)">None</span>');

    return '<tr>' +
      '<td><a href="' + esc(l.website_url) + '" target="_blank" style="color:var(--text);text-decoration:none;font-weight:600">' + esc(l.company_name || l.root_domain) + '</a>' +
      '<div style="font-size:11px;color:var(--muted)">' + esc(l.root_domain) + (l.city ? ' · ' + esc(l.city) + (l.state ? ', ' + esc(l.state) : '') : '') + (l.category ? ' · ' + esc(l.category) : '') + '</div></td>' +
      '<td><strong>' + (l.revenue_score || 0) + '</strong>/100</td>' +
      '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' + (chips.join('') || '<span class="badge b-closed">Clean</span>') + '</div>' +
      (detailTxt ? '<div style="font-size:11px;color:var(--muted);margin-top:4px">' + detailTxt + '</div>' : '') + '</td>' +
      '<td>' + contactHtml + '</td>' +
      '<td><span class="badge b-' + (l.status === 'qualified' ? 'sent' : l.status === 'won' ? 'paid' : l.status === 'sent' ? 'closed' : 'unknown') + '">' + esc(l.status) + '</span></td>' +
      '<td style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button class="btn btn-sm btn-green" onclick="openLeadModal(' + l.id + ')">Review</button>' +
      (l.status !== 'dismissed' && l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'dismissed\\')">Skip</button>' : '') +
      (l.status !== 'do_not_contact' ? '<button class="btn btn-sm btn-ghost" onclick="setLeadStatus(' + l.id + ', \\'do_not_contact\\')" title="Permanently blocklist domain">DNC</button>' : '') +
      (l.status === 'replied' || l.status === 'sent' ? '<button class="btn btn-sm" onclick="convertLead(' + l.id + ')">Won → Client</button>' : '') +
      '</td></tr>';
  }).join('');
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
  if (l.contact_form_url) { fl.href = l.contact_form_url; fl.style.display = 'inline-flex'; }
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
  if (res.ok) { toast('Lead email sent via Brevo (' + d.fromEmail + ' → ' + d.sentTo + ')'); loadLeads(); }
  else toast('Send failed: ' + (d.error || 'Unknown error'), false);
}

async function setLeadStatus(id, status) {
  await fetch('/api/leads/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  toast('Lead updated to ' + status);
  loadLeads();
}

async function convertLead(id) {
  const d = await fetch('/api/leads/' + id + '/convert', { method: 'POST' }).then(r => r.json());
  if (d.ok) { toast('Lead converted to active Client #' + d.client_id + '!'); loadLeads(); }
}

loadDashboard();
</script>
</body>
</html>`;
}
