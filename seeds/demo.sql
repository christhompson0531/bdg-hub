-- Sanitized demo seed data for public GitHub repo (zero real client/financial info)
PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO clients (id, legacy_project_id, name, status, billing_email, payment_method, billing_cadence, recurring_amount, next_billing_date, platform, notes) VALUES
  (1, 101, 'Acme Builders LLC', 'active', 'ap@acmebuilders.example', 'ach', 'every_4_months', 650.00, '2027-01-01', 'WordPress + Ticket Portal', 'Billed Jan/May/Sep'),
  (2, 102, 'Northstar Repair Co', 'active', 'owner@northstar.example', 'ach', 'every_4_months', 1200.00, '2027-02-01', 'WordPress + Custom Order App', 'Retainer 3x/year'),
  (3, 103, 'Elena Vance Consulting', 'active', 'elena@vance.example', 'zelle', 'annual_dec', 250.00, '2026-12-15', 'WordPress', 'Prefers December billing');

INSERT OR IGNORE INTO invoices (id, client_id, invoice_no, invoice_date, billing_address, subtotal, tax_rate, tax_amount, payable_amount, status, remark) VALUES
  (1, 1, 'INV-2026-1001', '2026-09-01', 'Acme Builders LLC\n100 Market St, San Jose, CA', 650.00, 0, 0, 650.00, 'paid', 'Sep-Dec 2026 Hosting & Maintenance'),
  (2, 2, 'INV-2026-1002', '2026-11-15', 'Northstar Repair Co\n200 Oak Ave, San Jose, CA', 1200.00, 0, 0, 1200.00, 'unpaid', 'Q4 Retainer — ACH preferred');

INSERT OR IGNORE INTO invoice_items (invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total) VALUES
  (1, '2026-09-01', 'Managed Hosting & Maintenance (Sep-Dec 2026)', 1, 650.00, 0, 650.00),
  (2, '2026-11-15', 'Application Hosting, Monitoring & Support Retainer', 1, 1200.00, 0, 1200.00);

INSERT OR IGNORE INTO sites (domain, client_id, host_provider, registrar, cdn_provider, ssl_provider, uptime_status) VALUES
  ('acmebuilders.example', 1, 'dreamhost', 'godaddy', 'cloudflare', 'cloudflare', 'up'),
  ('northstar.example', 2, 'namecheap_cpanel', 'namecheap', 'cloudflare', 'letsencrypt_n8n', 'up'),
  ('vanceconsulting.example', 3, 'namecheap_cpanel', 'namecheap', 'namecheap_free', 'letsencrypt_n8n', 'up');

INSERT OR IGNORE INTO transactions (tx_date, type, category, description, amount, client_id, invoice_id, payment_source, is_billable, external_source_id) VALUES
  ('2026-09-12', 'revenue', 'client_payment', 'Acme Builders ACH Payment', 650.00, 1, 1, 'mercury', 0, 'demo-rev-1'),
  ('2026-10-05', 'expense', 'domain', 'Domain renewal acmebuilders.example', 18.68, 1, NULL, 'chase_visa', 1, 'demo-exp-1'),
  ('2026-11-01', 'expense', 'hosting', 'Shared Hosting Renewal', 128.88, NULL, NULL, 'chase_visa', 0, 'demo-exp-2');
