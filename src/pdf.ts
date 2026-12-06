import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface PdfInvoiceRecord {
  invoice_no: string;
  invoice_date: string;
  client_name: string;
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

function wrapText(text: string, maxChars: number): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const w of words) {
      if ((current + ' ' + w).trim().length <= maxChars) {
        current = (current + ' ' + w).trim();
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function money(n: number): string {
  return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface PdfCompanyInfo {
  company_name?: string;
  location?: string;
  billing_email?: string;
  phone?: string;
  invoice_footer?: string;
}

export async function generateInvoicePdf(
  invoice: PdfInvoiceRecord,
  items: PdfInvoiceItem[],
  company?: PdfCompanyInfo
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([612, 792]); // US Letter
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const dark = rgb(0.08, 0.11, 0.16);
  const muted = rgb(0.38, 0.43, 0.5);
  const accent = rgb(0.11, 0.37, 0.85);
  const white = rgb(1, 1, 1);
  const lightBg = rgb(0.95, 0.96, 0.98);
  const border = rgb(0.85, 0.88, 0.92);

  let y = 742;

  // Header Banner (pulled dynamically from company_settings)
  const bizName = (company?.company_name || 'Bootstrap Digital Group').toUpperCase();
  const locLines = wrapText(company?.location || '1043 Garland Ave, Unit C #698, San Jose, CA 95126-3159', 38).slice(0, 2);
  const contactLine = [company?.billing_email || 'info@bootstrapdigitalgroup.com', company?.phone || ''].filter(Boolean).join(' | ');
  page.drawText('INVOICE', { x: 48, y, size: 24, font: bold, color: dark });
  page.drawText(bizName, { x: 340, y: y + 8, size: 11.5, font: bold, color: accent });
  let hdrY = y - 6;
  for (const ll of locLines) {
    page.drawText(ll, { x: 340, y: hdrY, size: 8.5, font, color: muted });
    hdrY -= 11;
  }
  if (contactLine) {
    page.drawText(contactLine, { x: 340, y: hdrY, size: 8.5, font, color: muted });
  }

  y -= 48;

  // Invoice Meta Bar
  page.drawRectangle({ x: 48, y: y - 6, width: 516, height: 26, color: dark });
  page.drawText(`Invoice #: ${invoice.invoice_no}`, { x: 58, y: y + 3, size: 10, font: bold, color: white });
  page.drawText(`Date: ${invoice.invoice_date}`, { x: 280, y: y + 3, size: 10, font: bold, color: white });
  page.drawText(`Status: ${invoice.status.toUpperCase()}`, { x: 458, y: y + 3, size: 10, font: bold, color: white });

  y -= 30;

  // Client & Billing Address
  page.drawText('BILL TO', { x: 48, y, size: 8, font: bold, color: muted });
  page.drawText('PROJECT / CLIENT', { x: 320, y, size: 8, font: bold, color: muted });
  y -= 14;
  page.drawText(invoice.client_name, { x: 320, y, size: 11, font: bold, color: dark });

  const addrLines = wrapText(invoice.billing_address || invoice.client_name, 42).slice(0, 5);
  let addrY = y;
  for (const line of addrLines) {
    page.drawText(line, { x: 48, y: addrY, size: 9.5, font, color: dark });
    addrY -= 13;
  }

  y = Math.min(addrY, y - 26) - 14;

  // Table Header
  const drawTableHeader = () => {
    page.drawRectangle({ x: 48, y: y - 5, width: 516, height: 22, color: dark });
    page.drawText('Date', { x: 54, y: y + 2, size: 9, font: bold, color: white });
    page.drawText('Description', { x: 122, y: y + 2, size: 9, font: bold, color: white });
    page.drawText('Qty', { x: 386, y: y + 2, size: 9, font: bold, color: white });
    page.drawText('Unit Cost', { x: 432, y: y + 2, size: 9, font: bold, color: white });
    page.drawText('Total', { x: 506, y: y + 2, size: 9, font: bold, color: white });
    y -= 24;
  };
  drawTableHeader();

  // Line Items
  items.forEach((item, idx) => {
    const descLines = wrapText(item.description || '', 46);
    const rowHeight = Math.max(20, descLines.length * 12 + 8);
    if (y - rowHeight < 110) {
      page = pdfDoc.addPage([612, 792]);
      y = 740;
      drawTableHeader();
    }
    if (idx % 2 === 0) {
      page.drawRectangle({ x: 48, y: y - rowHeight + 13, width: 516, height: rowHeight, color: lightBg });
    }
    page.drawText(String(item.entry_date || ''), { x: 54, y, size: 8.5, font, color: muted });
    descLines.forEach((dl, li) => {
      page.drawText(dl, { x: 122, y: y - li * 12, size: 8.5, font, color: dark });
    });
    page.drawText(String(item.qty), { x: 388, y, size: 8.5, font, color: dark });
    page.drawText(money(item.unit_price), { x: 432, y, size: 8.5, font, color: dark });
    page.drawText(money(item.line_total), { x: 506, y, size: 8.5, font: bold, color: dark });
    y -= rowHeight;
  });

  // Divider
  y -= 8;
  page.drawLine({ start: { x: 48, y }, end: { x: 564, y }, thickness: 1, color: border });
  y -= 22;

  // Notes & Totals
  const notesText = invoice.remark || company?.invoice_footer || '';
  if (notesText) {
    page.drawText('NOTES & PAYMENT INSTRUCTIONS', { x: 48, y, size: 8, font: bold, color: muted });
    const noteLines = wrapText(notesText, 50).slice(0, 8);
    noteLines.forEach((nl, ni) => {
      page.drawText(nl, { x: 48, y: y - 14 - ni * 12, size: 8.5, font, color: dark });
    });
  }

  page.drawText('Subtotal:', { x: 395, y, size: 9.5, font, color: muted });
  page.drawText(money(invoice.subtotal), { x: 492, y, size: 9.5, font, color: dark });
  y -= 16;

  page.drawText(`Tax (${Number(invoice.tax_rate || 0).toFixed(1)}%):`, { x: 395, y, size: 9.5, font, color: muted });
  page.drawText(money(invoice.tax_amount), { x: 492, y, size: 9.5, font, color: dark });
  y -= 20;

  page.drawRectangle({ x: 386, y: y - 6, width: 178, height: 24, color: accent });
  page.drawText('BALANCE DUE:', { x: 395, y: y + 2, size: 10, font: bold, color: white });
  page.drawText(money(invoice.payable_amount), { x: 486, y: y + 2, size: 10, font: bold, color: white });

  return pdfDoc.save();
}
