import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';

export interface PdfInvoiceRecord {
  invoice_no: string;
  invoice_date: string;
  due_date?: string | null;
  client_name: string;
  client_email?: string;
  billing_address: string;
  shipping_address: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  payable_amount: number;
  remark: string;
  status: string;
}

export interface PdfInvoiceItem {
  entry_date: string;
  description: string;
  qty: number;
  unit_price: number;
  is_taxable: number;
  line_total: number;
}

export interface PdfCompanyInfo {
  company_name?: string;
  location?: string;
  billing_email?: string;
  phone?: string;
  website?: string;
  payment_terms?: string;
  payment_methods?: string;
  invoice_footer?: string;
}

/** Sanitize Unicode punctuation to WinAnsi-safe ASCII so StandardFonts never throw. */
function safePdfText(input: unknown): string {
  return String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

/** Word-wrap text accurately using real glyph widths. */
function wrapByWidth(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safePdfText(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Break overly long single tokens (e.g. URLs) cleanly
        if (font.widthOfTextAtSize(w, size) > maxWidth) {
          let chunk = '';
          for (const ch of w) {
            if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) chunk += ch;
            else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = w;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function money(n: number): string {
  const num = Number(n || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function drawRight(page: PDFPage, text: string, rightX: number, y: number, size: number, font: PDFFont, color: RGB): void {
  const s = safePdfText(text);
  const w = font.widthOfTextAtSize(s, size);
  page.drawText(s, { x: rightX - w, y, size, font, color });
}

export async function generateInvoicePdf(
  invoice: PdfInvoiceRecord,
  items: PdfInvoiceItem[],
  company?: PdfCompanyInfo
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Palette (clean modern agency navy + cobalt)
  const ink = rgb(0.06, 0.09, 0.16);        // #0f172a
  const slate = rgb(0.28, 0.34, 0.42);      // #475569
  const muted = rgb(0.45, 0.51, 0.59);      // #738297
  const accent = rgb(0.145, 0.388, 0.922);  // #2563eb
  const white = rgb(1, 1, 1);
  const softBg = rgb(0.965, 0.975, 0.99);   // #f6f9fc
  const zebraBg = rgb(0.975, 0.98, 0.99);   // #f8fafc
  const border = rgb(0.86, 0.89, 0.93);     // #dbe3ed
  const green = rgb(0.02, 0.59, 0.41);      // #059669
  const greenBg = rgb(0.88, 0.97, 0.93);
  const amber = rgb(0.71, 0.33, 0.04);      // #b45309
  const amberBg = rgb(0.99, 0.95, 0.82);
  const blueBg = rgb(0.88, 0.93, 0.99);
  const red = rgb(0.73, 0.11, 0.11);        // #b91c1c
  const redBg = rgb(0.99, 0.9, 0.9);

  const PAGE_W = 612;
  const PAGE_H = 792;
  const ML = 46;
  const MR = PAGE_W - 46; // 566
  const CONTENT_W = MR - ML; // 520

  const pages: PDFPage[] = [];
  const addNewPage = (): PDFPage => {
    const p = pdfDoc.addPage([PAGE_W, PAGE_H]);
    pages.push(p);
    // Sleek top cobalt bar
    p.drawRectangle({ x: 0, y: PAGE_H - 7, width: PAGE_W, height: 7, color: accent });
    return p;
  };

  let page = addNewPage();
  let y = 746;

  // === 1. Header Masthead ===
  const st = String(invoice.status || 'unpaid').toLowerCase();
  const statusStyles: Record<string, { label: string; fg: RGB; bg: RGB }> = {
    paid: { label: 'PAID', fg: green, bg: greenBg },
    invoiced: { label: 'INVOICED', fg: accent, bg: blueBg },
    closed: { label: 'READY TO SEND', fg: amber, bg: amberBg },
    unpaid: { label: 'UNPAID', fg: red, bg: redBg },
  };
  const stMeta = statusStyles[st] || statusStyles.unpaid;

  page.drawText('INVOICE', { x: ML, y: y - 4, size: 26, font: bold, color: ink });

  // Colored Status Pill right below INVOICE title
  const pillW = bold.widthOfTextAtSize(stMeta.label, 8) + 18;
  page.drawRectangle({ x: ML, y: y - 28, width: pillW, height: 17, color: stMeta.bg, borderColor: stMeta.fg, borderWidth: 0.6 });
  page.drawText(stMeta.label, { x: ML + 9, y: y - 22.5, size: 8, font: bold, color: stMeta.fg });

  // Right-aligned Company Masthead (pulled dynamically from company_settings)
  const bizName = safePdfText(company?.company_name || 'Bootstrap Digital Group');
  const locLines = wrapByWidth(
    company?.location || '1043 Garland Ave, Unit C #698, San Jose, CA 95126-3159',
    font,
    8.5,
    240
  ).slice(0, 2);
  const siteClean = safePdfText(company?.website || 'https://bootstrapdigitalgroup.com').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const contactParts = [company?.billing_email || 'info@bootstrapdigitalgroup.com', company?.phone || ''].filter(Boolean);

  let hdrY = y + 8;
  drawRight(page, bizName.toUpperCase(), MR, hdrY, 12, bold, accent);
  hdrY -= 14;
  for (const ll of locLines) {
    drawRight(page, ll, MR, hdrY, 8.5, font, slate);
    hdrY -= 11.5;
  }
  if (contactParts.length) {
    drawRight(page, contactParts.join('  |  '), MR, hdrY, 8.5, font, muted);
    hdrY -= 11.5;
  }
  if (siteClean) {
    drawRight(page, siteClean, MR, hdrY, 8.5, font, muted);
  }

  y = Math.min(y - 44, hdrY - 14);

  // === 2. Invoice Metadata Card (4 aligned columns) ===
  const metaH = 44;
  page.drawRectangle({ x: ML, y: y - metaH, width: CONTENT_W, height: metaH, color: softBg, borderColor: border, borderWidth: 0.8 });
  const cols = [
    { label: 'INVOICE NUMBER', val: `#${safePdfText(invoice.invoice_no)}`, x: ML + 14 },
    { label: 'ISSUE DATE', val: safePdfText(invoice.invoice_date || '-'), x: ML + 148 },
    { label: 'TERMS / DUE', val: safePdfText(invoice.due_date || company?.payment_terms || 'Net 30'), x: ML + 276 },
  ];
  for (const col of cols) {
    page.drawText(col.label, { x: col.x, y: y - 15, size: 7.2, font: bold, color: muted });
    page.drawText(col.val, { x: col.x, y: y - 31, size: 10.5, font: bold, color: ink });
  }
  drawRight(page, st === 'paid' ? 'AMOUNT PAID' : 'BALANCE DUE', MR - 14, y - 15, 7.2, bold, muted);
  drawRight(page, money(invoice.payable_amount), MR - 14, y - 32, 13, bold, st === 'paid' ? green : accent);

  y -= metaH + 22;

  // === 3. Bill To & Payment Info (2-Column Grid) ===
  page.drawText('BILL TO', { x: ML, y, size: 7.5, font: bold, color: muted });
  page.drawText('PAYMENT METHODS', { x: ML + 300, y, size: 7.5, font: bold, color: muted });
  y -= 14;

  // Left: Client Name + Address + Email
  let leftY = y;
  page.drawText(safePdfText(invoice.client_name), { x: ML, y: leftY, size: 11, font: bold, color: ink });
  leftY -= 14;
  const addrRaw = safePdfText(invoice.billing_address || '').trim();
  if (addrRaw && addrRaw.toLowerCase() !== safePdfText(invoice.client_name).trim().toLowerCase()) {
    const addrLines = wrapByWidth(addrRaw, font, 9, 270).slice(0, 4);
    for (const al of addrLines) {
      page.drawText(al, { x: ML, y: leftY, size: 9, font, color: slate });
      leftY -= 12.5;
    }
  }
  if (invoice.client_email) {
    page.drawText(safePdfText(invoice.client_email), { x: ML, y: leftY, size: 8.5, font, color: muted });
    leftY -= 12;
  }

  // Right: Accepted payment methods + remit email
  let rightY = y;
  const pmLines = wrapByWidth(company?.payment_methods || 'ACH / Direct Deposit, Zelle, Check, Square', font, 9, 215).slice(0, 3);
  for (const pl of pmLines) {
    page.drawText(pl, { x: ML + 300, y: rightY, size: 9, font, color: slate });
    rightY -= 12.5;
  }
  const remitEmail = safePdfText(company?.billing_email || 'info@bootstrapdigitalgroup.com');
  page.drawText(`Billing inquiries: ${remitEmail}`, { x: ML + 300, y: rightY - 2, size: 8.5, font, color: muted });
  rightY -= 14;

  y = Math.min(leftY, rightY) - 16;

  // === 4. Line Items Table ===
  const COL_DATE = ML + 10;
  const COL_DESC = ML + 78;
  const DESC_MAX_W = 266;
  const COL_QTY_R = ML + 382;
  const COL_UNIT_R = ML + 448;
  const COL_AMT_R = MR - 10;

  const drawTableHeader = () => {
    page.drawRectangle({ x: ML, y: y - 18, width: CONTENT_W, height: 24, color: ink });
    page.drawText('DATE', { x: COL_DATE, y: y - 9.5, size: 7.8, font: bold, color: white });
    page.drawText('DESCRIPTION', { x: COL_DESC, y: y - 9.5, size: 7.8, font: bold, color: white });
    drawRight(page, 'QTY', COL_QTY_R, y - 9.5, 7.8, bold, white);
    drawRight(page, 'UNIT PRICE', COL_UNIT_R, y - 9.5, 7.8, bold, white);
    drawRight(page, 'AMOUNT', COL_AMT_R, y - 9.5, 7.8, bold, white);
    y -= 24;
  };
  drawTableHeader();

  const safeItems = items.length
    ? items
    : [{ entry_date: invoice.invoice_date, description: 'Professional Services', qty: 1, unit_price: invoice.subtotal, is_taxable: 0, line_total: invoice.subtotal }];

  safeItems.forEach((item, idx) => {
    const descLines = wrapByWidth(item.description || 'Service item', font, 9, DESC_MAX_W);
    const lineH = 12.5;
    const padV = 8;
    const rowH = Math.max(24, descLines.length * lineH + padV * 2 - 2);

    if (y - rowH < 92) {
      page = addNewPage();
      y = 746;
      drawTableHeader();
    }

    const rowBottom = y - rowH;
    if (idx % 2 === 1) {
      page.drawRectangle({ x: ML, y: rowBottom, width: CONTENT_W, height: rowH, color: zebraBg });
    }
    page.drawLine({ start: { x: ML, y: rowBottom }, end: { x: MR, y: rowBottom }, thickness: 0.5, color: border });

    const firstBaseline = y - padV - 7;
    page.drawText(safePdfText(item.entry_date || ''), { x: COL_DATE, y: firstBaseline, size: 8.2, font, color: muted });
    descLines.forEach((dl, li) => {
      page.drawText(dl, { x: COL_DESC, y: firstBaseline - li * lineH, size: 9, font, color: ink });
    });
    const qtyStr = Number.isInteger(Number(item.qty)) ? String(item.qty) : Number(item.qty || 0).toFixed(2);
    drawRight(page, qtyStr, COL_QTY_R, firstBaseline, 8.8, font, slate);
    drawRight(page, money(item.unit_price), COL_UNIT_R, firstBaseline, 8.8, font, slate);
    drawRight(page, money(item.line_total), COL_AMT_R, firstBaseline, 9, bold, ink);

    y = rowBottom;
  });

  // === 5. Notes & Totals Summary (with page-overflow protection) ===
  const notesPieces: string[] = [];
  if (invoice.remark && invoice.remark.trim()) notesPieces.push(invoice.remark.trim());
  if (company?.invoice_footer && company.invoice_footer.trim() && company.invoice_footer.trim() !== (invoice.remark || '').trim()) {
    notesPieces.push(company.invoice_footer.trim());
  }
  const combinedNotes = notesPieces.join('\n\n');
  const noteLines = combinedNotes ? wrapByWidth(combinedNotes, font, 8.5, 268).slice(0, 9) : [];
  const summaryNeeded = Math.max(106, noteLines.length * 12 + 44);

  if (y - summaryNeeded < 70) {
    page = addNewPage();
    y = 746;
  }

  y -= 20;
  const blockTop = y;

  // Left: Notes & Payment Instructions Box
  if (noteLines.length > 0) {
    const noteBoxH = Math.max(66, noteLines.length * 12 + 30);
    page.drawRectangle({ x: ML, y: blockTop - noteBoxH, width: 292, height: noteBoxH, color: softBg, borderColor: border, borderWidth: 0.7 });
    page.drawText('NOTES & PAYMENT INSTRUCTIONS', { x: ML + 12, y: blockTop - 15, size: 7.5, font: bold, color: muted });
    noteLines.forEach((nl, ni) => {
      page.drawText(nl, { x: ML + 12, y: blockTop - 30 - ni * 12, size: 8.5, font, color: slate });
    });
  }

  // Right: Totals Card
  const totX = ML + 314;
  const totW = MR - totX; // 206
  let ty = blockTop - 10;

  page.drawText('Subtotal', { x: totX + 8, y: ty, size: 9.2, font, color: slate });
  drawRight(page, money(invoice.subtotal), MR - 10, ty, 9.2, font, ink);
  ty -= 18;

  const taxPct = Number(invoice.tax_rate || 0).toFixed(1);
  page.drawText(`Tax (${taxPct}%)`, { x: totX + 8, y: ty, size: 9.2, font, color: slate });
  drawRight(page, money(invoice.tax_amount), MR - 10, ty, 9.2, font, ink);
  ty -= 12;

  page.drawLine({ start: { x: totX, y: ty }, end: { x: MR, y: ty }, thickness: 0.8, color: border });
  ty -= 28;

  const totalBarColor = st === 'paid' ? green : accent;
  page.drawRectangle({ x: totX, y: ty, width: totW, height: 28, color: totalBarColor });
  page.drawText(st === 'paid' ? 'PAID IN FULL' : 'BALANCE DUE', { x: totX + 10, y: ty + 9.5, size: 9.5, font: bold, color: white });
  drawRight(page, money(invoice.payable_amount), MR - 10, ty + 9, 11.5, bold, white);

  // === 6. Clean Footer on Every Page ===
  const totalPages = pages.length;
  const footerLeft = [bizName, siteClean, remitEmail].filter(Boolean).join('  |  ');
  pages.forEach((p, idx) => {
    p.drawLine({ start: { x: ML, y: 46 }, end: { x: MR, y: 46 }, thickness: 0.6, color: border });
    p.drawText(safePdfText(footerLeft), { x: ML, y: 32, size: 8, font, color: muted });
    drawRight(p, `Page ${idx + 1} of ${totalPages}`, MR, 32, 8, font, muted);
  });

  return pdfDoc.save();
}
