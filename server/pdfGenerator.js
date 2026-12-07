import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

function formatMoney(amount, currency = 'USD') {
  const num = Number(amount || 0);
  const symbol = currency === 'EUR' ? 'EUR ' : currency === 'GBP' ? 'GBP ' : '$';
  return `${symbol}${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function generateInvoicePdf(invoice, outputPath) {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const navy = rgb(0.09, 0.145, 0.329);
  const ink = rgb(0.059, 0.09, 0.165);
  const muted = rgb(0.392, 0.455, 0.545);
  const border = rgb(0.886, 0.91, 0.941);
  const bgLight = rgb(0.973, 0.98, 0.988);

  const items = invoice.lineItems || [];
  const itemsPerPageFirst = invoice.forceMultiPage ? 4 : 8;
  const chunks = [];
  if (items.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(items.slice(0, itemsPerPageFirst));
    let idx = itemsPerPageFirst;
    while (idx < items.length) {
      chunks.push(items.slice(idx, idx + 10));
      idx += 10;
    }
  }

  for (let p = 0; p < chunks.length; p++) {
    const page = pdfDoc.addPage([612, 792]);
    const { width, height } = page.getSize();
    const margin = 48;
    const isFirstPage = p === 0;
    const isLastPage = p === chunks.length - 1;

    // Top accent bar
    page.drawRectangle({
      x: 0,
      y: height - 8,
      width,
      height: 8,
      color: navy,
    });

    let y = height - 48;

    if (isFirstPage) {
      // Vendor Header
      page.drawText(invoice.vendorName || 'Vendor Name Missing', {
        x: margin,
        y,
        size: 16,
        font: fontBold,
        color: navy,
      });

      page.drawText('TAX INVOICE', {
        x: width - margin - 120,
        y,
        size: 16,
        font: fontBold,
        color: ink,
      });

      y -= 18;
      page.drawText(invoice.vendorAddress || 'Address not specified', {
        x: margin,
        y,
        size: 9.5,
        font: fontRegular,
        color: muted,
      });
      page.drawText(`Invoice #: ${invoice.invoiceNumber || 'N/A'}`, {
        x: width - margin - 160,
        y,
        size: 9.5,
        font: fontMono,
        color: ink,
      });

      y -= 14;
      page.drawText(`Tax ID: ${invoice.vendorTaxId || 'MISSING'}`, {
        x: margin,
        y,
        size: 9.5,
        font: fontRegular,
        color: muted,
      });
      page.drawText(`Issue Date: ${invoice.invoiceDate || 'MISSING'}`, {
        x: width - margin - 160,
        y,
        size: 9.5,
        font: fontRegular,
        color: ink,
      });

      y -= 14;
      page.drawText(invoice.vendorEmail || '', {
        x: margin,
        y,
        size: 9.5,
        font: fontRegular,
        color: muted,
      });
      page.drawText(`Due Date: ${invoice.dueDate || 'MISSING'}`, {
        x: width - margin - 160,
        y,
        size: 9.5,
        font: fontRegular,
        color: ink,
      });

      y -= 24;
      // Bill To Box
      page.drawRectangle({
        x: margin,
        y: y - 56,
        width: width - margin * 2,
        height: 56,
        color: bgLight,
        borderColor: border,
        borderWidth: 1,
      });

      page.drawText('BILL TO', {
        x: margin + 12,
        y: y - 16,
        size: 8,
        font: fontBold,
        color: muted,
      });
      page.drawText('City of Oakridge — Finance & Accounts Payable Department', {
        x: margin + 12,
        y: y - 30,
        size: 10,
        font: fontBold,
        color: ink,
      });
      page.drawText(
        `Department: ${invoice.department || 'General'}   |   PO #: ${invoice.purchaseOrderNumber || 'NOT PROVIDED'}   |   Currency: ${invoice.currency || 'USD'}`,
        {
          x: margin + 12,
          y: y - 45,
          size: 9,
          font: fontRegular,
          color: muted,
        }
      );

      y -= 80;
    } else {
      page.drawText(`${invoice.vendorName} — Invoice ${invoice.invoiceNumber} (Continued)`, {
        x: margin,
        y,
        size: 11,
        font: fontBold,
        color: navy,
      });
      y -= 28;
    }

    // Table Header
    page.drawRectangle({
      x: margin,
      y: y - 24,
      width: width - margin * 2,
      height: 24,
      color: navy,
    });

    page.drawText('Description', { x: margin + 10, y: y - 16, size: 9, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Qty', { x: margin + 295, y: y - 16, size: 9, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Unit Price', { x: margin + 355, y: y - 16, size: 9, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Line Total', { x: margin + 445, y: y - 16, size: 9, font: fontBold, color: rgb(1, 1, 1) });

    y -= 24;

    const pageItems = chunks[p];
    pageItems.forEach((item, idx) => {
      const rowH = 26;
      if (idx % 2 === 1) {
        page.drawRectangle({
          x: margin,
          y: y - rowH,
          width: width - margin * 2,
          height: rowH,
          color: bgLight,
        });
      }
      page.drawLine({
        start: { x: margin, y: y - rowH },
        end: { x: width - margin, y: y - rowH },
        thickness: 0.5,
        color: border,
      });

      const desc = String(item.description || '').slice(0, 48);
      page.drawText(desc, { x: margin + 10, y: y - 17, size: 9, font: fontRegular, color: ink });
      page.drawText(String(item.quantity), { x: margin + 298, y: y - 17, size: 9, font: fontMono, color: ink });
      page.drawText(formatMoney(item.unitPrice, invoice.currency), {
        x: margin + 355,
        y: y - 17,
        size: 9,
        font: fontMono,
        color: ink,
      });
      page.drawText(formatMoney(item.total, invoice.currency), {
        x: margin + 445,
        y: y - 17,
        size: 9,
        font: fontMono,
        color: ink,
      });

      y -= rowH;
    });

    if (isLastPage) {
      y -= 22;
      const summaryX = width - margin - 210;
      const drawSummaryRow = (label, value, bold = false) => {
        page.drawText(label, {
          x: summaryX,
          y,
          size: bold ? 10.5 : 9.5,
          font: bold ? fontBold : fontRegular,
          color: bold ? navy : muted,
        });
        page.drawText(value, {
          x: summaryX + 115,
          y,
          size: bold ? 10.5 : 9.5,
          font: bold ? fontBold : fontMono,
          color: bold ? navy : ink,
        });
        y -= 18;
      };

      drawSummaryRow('Subtotal:', formatMoney(invoice.subtotal, invoice.currency));
      drawSummaryRow('Tax:', formatMoney(invoice.tax, invoice.currency));
      drawSummaryRow('Discount:', `-${formatMoney(invoice.discount, invoice.currency)}`);
      page.drawLine({
        start: { x: summaryX, y: y + 8 },
        end: { x: width - margin, y: y + 8 },
        thickness: 1,
        color: border,
      });
      y -= 4;
      drawSummaryRow('Grand Total:', formatMoney(invoice.grandTotal, invoice.currency), true);

      y -= 24;
      page.drawText('Remittance & Payment Terms', {
        x: margin,
        y,
        size: 9,
        font: fontBold,
        color: ink,
      });
      y -= 14;
      page.drawText(
        'Net 30 days from invoice receipt. Reference PO and Invoice Number on all council ACH disbursements.',
        {
          x: margin,
          y,
          size: 8.5,
          font: fontRegular,
          color: muted,
        }
      );
    }

    // Footer with page number
    page.drawText(`Page ${p + 1} of ${chunks.length}  ·  City of Oakridge Accounts Payable Copy`, {
      x: margin,
      y: 30,
      size: 8,
      font: fontRegular,
      color: muted,
    });
  }

  const bytes = await pdfDoc.save();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, bytes);
  return {
    pageCount: chunks.length,
    fileSize: bytes.length,
  };
}
