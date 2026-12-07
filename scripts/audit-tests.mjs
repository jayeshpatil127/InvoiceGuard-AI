import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { evaluateInvoice, canVerifyInvoice, roundCurrency } from '../server/validation.js';
import { seedInvoices, defaultSettings } from '../server/seedData.js';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3001';

async function createDigitalInvoicePdf({
  vendorName,
  vendorAddress = '',
  taxId = 'US-EIN-55-1234567',
  invoiceNumber = '',
  poNumber = 'PO-2026-0911',
  invoiceDate = '2026-12-05',
  dueDate = '2027-01-04',
  currencyLine = '',
  lines = [],
  subtotal = '12,000.00',
  tax = '960.00',
  grandTotal = '12,960.00',
}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 740;
  page.drawText(vendorName, { x: 48, y, size: 15, font: bold, color: rgb(0.09, 0.145, 0.33) });
  page.drawText('TAX INVOICE', { x: 430, y, size: 15, font: bold });
  y -= 20;
  if (vendorAddress) {
    page.drawText(vendorAddress, { x: 48, y, size: 9.5, font });
    y -= 16;
  }
  if (invoiceNumber) {
    page.drawText(`Invoice #: ${invoiceNumber}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  if (taxId) {
    page.drawText(`Tax ID: ${taxId}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  if (poNumber) {
    page.drawText(`PO #: ${poNumber}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  if (invoiceDate) {
    page.drawText(`Invoice Date: ${invoiceDate}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  if (dueDate) {
    page.drawText(`Due Date: ${dueDate}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  if (currencyLine) {
    page.drawText(`Currency: ${currencyLine}`, { x: 48, y, size: 10, font });
    y -= 16;
  }
  y -= 8;
  for (const row of lines) {
    page.drawText(row, { x: 48, y, size: 10, font });
    y -= 18;
  }
  y -= 16;
  page.drawText(`Subtotal: $${subtotal}`, { x: 48, y, size: 11, font: bold });
  y -= 18;
  page.drawText(`Tax: $${tax}`, { x: 48, y, size: 11, font });
  y -= 18;
  page.drawText(`Grand Total: $${grandTotal}`, { x: 48, y, size: 12, font: bold });

  return Buffer.from(await doc.save());
}

function createScannedInvoiceImageBuffer(format = 'png') {
  const canvas = createCanvas(1100, 850);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 1100, 850);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('Valley Roadworks Corp', 60, 85);
  ctx.fillText('TAX INVOICE', 780, 85);

  ctx.font = '22px monospace';
  ctx.fillText('Invoice #: VRC-2026-771', 60, 145);
  ctx.fillText('Tax ID: US-EIN-77-9910022', 60, 185);
  ctx.fillText('PO #: PO-2026-0922', 60, 225);
  ctx.fillText('Invoice Date: 2026-12-05', 60, 265);
  ctx.fillText('Due Date: 2027-01-04', 60, 305);

  ctx.font = '22px sans-serif';
  ctx.fillText('Asphalt Patching Zone B   10   300.00   3000.00', 60, 390);
  ctx.fillText('Line Striping Crew        1    500.00    500.00', 60, 435);

  ctx.font = 'bold 24px monospace';
  ctx.fillText('Subtotal: $3,500.00', 60, 530);
  ctx.fillText('Tax: $280.00', 60, 570);
  ctx.fillText('Grand Total: $3,780.00', 60, 615);

  return format === 'jpeg' ? canvas.toBuffer('image/jpeg', 92) : canvas.toBuffer('image/png');
}

async function createScannedPdfFromImage(pngBuffer) {
  const doc = await PDFDocument.create();
  const pngImage = await doc.embedPng(pngBuffer);
  const page = doc.addPage([612, 792]);
  page.drawImage(pngImage, { x: 20, y: 200, width: 572, height: 442 });
  return Buffer.from(await doc.save());
}

async function uploadBuffer(buffer, filename, mimeType) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  const res = await fetch(`${BASE_URL}/api/invoices/upload`, { method: 'POST', body: form });
  const body = await res.json();
  return { status: res.status, body };
}

async function run() {
  const report = {
    unitDuplicate: [],
    unitValidation: [],
    e2eCases: [],
  };

  // --- PART A: DUPLICATE DETECTION UNIT TESTS ---
  const baseVendor = seedInvoices[0]; // CivicGrid Infrastructure Pty / CG-2026-4418 / 48620
  const sameExact = evaluateInvoice(
    {
      id: 'INV-9001',
      vendorName: 'CivicGrid Infrastructure Pty',
      invoiceNumber: 'CG-2026-4418',
      invoiceDate: '2026-12-05',
      dueDate: '2027-01-04',
      currency: 'USD',
      subtotal: 44220,
      tax: 4400,
      discount: 0,
      grandTotal: 48620,
      uploadedAt: '2026-12-06T12:00:00Z',
    },
    seedInvoices,
    defaultSettings
  );
  assert.equal(sameExact.duplicateStatus, 'confirmed');
  report.unitDuplicate.push('Same vendor + same invoice number -> confirmed PASS');

  const diffCasingSpaces = evaluateInvoice(
    {
      id: 'INV-9002',
      vendorName: '  cIvIcGrId   INFRASTRUCTURE   pty ',
      invoiceNumber: ' cg - 2026 - 4418 ',
      invoiceDate: '2026-12-05',
      dueDate: '2027-01-04',
      currency: 'USD',
      subtotal: 44220,
      tax: 4400,
      discount: 0,
      grandTotal: 48620,
      uploadedAt: '2026-12-06T12:00:00Z',
    },
    seedInvoices,
    defaultSettings
  );
  assert.equal(diffCasingSpaces.duplicateStatus, 'confirmed');
  report.unitDuplicate.push('Different casing & extra spaces -> confirmed PASS');

  const diffVendorSameNum = evaluateInvoice(
    {
      id: 'INV-9003',
      vendorName: 'BlueRiver Paving Contractors',
      invoiceNumber: 'CG-2026-4418',
      invoiceDate: '2026-12-05',
      dueDate: '2027-01-04',
      currency: 'USD',
      subtotal: 1000,
      tax: 80,
      discount: 0,
      grandTotal: 1080,
      uploadedAt: '2026-12-06T12:00:00Z',
    },
    seedInvoices,
    defaultSettings
  );
  assert.equal(diffVendorSameNum.duplicateStatus, 'none');
  report.unitDuplicate.push('Different vendor + same invoice number -> none (not duplicate) PASS');

  const possibleDup = evaluateInvoice(
    {
      id: 'INV-9004',
      vendorName: 'Metro Fleet Services',
      invoiceNumber: 'MFS-8891-B',
      invoiceDate: '2026-12-05',
      dueDate: '2027-01-04',
      currency: 'USD',
      subtotal: 8065,
      tax: 680.5,
      discount: 0,
      grandTotal: 8745.5,
      uploadedAt: '2026-12-06T12:00:00Z',
    },
    seedInvoices,
    defaultSettings
  );
  assert.equal(possibleDup.duplicateStatus, 'possible');
  report.unitDuplicate.push('Same vendor + identical amount + similar number -> possible PASS');

  // --- PART B: FINANCIAL VALIDATION UNIT TESTS ---
  const validInv = evaluateInvoice(
    {
      id: 'INV-9010',
      vendorName: 'Test Vendor',
      vendorTaxId: 'EIN-11',
      purchaseOrderNumber: 'PO-1',
      invoiceNumber: 'TV-1',
      invoiceDate: '2026-12-01',
      dueDate: '2026-12-31',
      currency: 'USD',
      lineItems: [{ id: '1', description: 'Work', quantity: 3, unitPrice: 33.33, total: 99.99 }],
      subtotal: 99.99,
      tax: 8.0,
      discount: 0,
      grandTotal: 107.99,
      uploadedAt: '2026-12-06T12:00:00Z',
    },
    [],
    defaultSettings
  );
  assert.equal(canVerifyInvoice(validInv).allowed, true);
  assert.equal(roundCurrency(1.005), 1.01);
  assert.equal(roundCurrency(-1.005), -1.01);
  report.unitValidation.push('Correct subtotal/tax & decimal rounding (1.005 -> 1.01) PASS');

  const badGrandTotal = evaluateInvoice(
    { ...validInv, grandTotal: 115.0 },
    [],
    defaultSettings
  );
  assert.ok(badGrandTotal.amountMismatch);
  assert.equal(canVerifyInvoice(badGrandTotal).allowed, false);
  report.unitValidation.push('Incorrect grand total blocks verification PASS');

  const badLineSum = evaluateInvoice(
    { ...validInv, subtotal: 120.0, grandTotal: 128.0 },
    [],
    defaultSettings
  );
  assert.equal(badLineSum.fieldStatuses.subtotal, 'error');
  assert.equal(canVerifyInvoice(badLineSum).allowed, false);
  report.unitValidation.push('Incorrect line item sum blocks verification PASS');

  const missingAmounts = evaluateInvoice(
    { ...validInv, lineItems: [], subtotal: null, grandTotal: null },
    [],
    defaultSettings
  );
  assert.ok(missingAmounts.missingFields.includes('Subtotal'));
  assert.ok(missingAmounts.missingFields.includes('Grand Total'));
  assert.equal(canVerifyInvoice(missingAmounts).allowed, false);
  report.unitValidation.push('Missing amounts detected and blocked PASS');

  const negativeAmounts = evaluateInvoice(
    { ...validInv, tax: -10, grandTotal: 89.99 },
    [],
    defaultSettings
  );
  assert.equal(negativeAmounts.fieldStatuses.tax, 'error');
  assert.equal(canVerifyInvoice(negativeAmounts).allowed, false);
  report.unitValidation.push('Negative amounts flagged as error and blocked PASS');

  const missingInvNum = evaluateInvoice(
    { ...validInv, invoiceNumber: '' },
    [],
    defaultSettings
  );
  assert.ok(missingInvNum.missingFields.includes('Invoice Number'));
  assert.equal(canVerifyInvoice(missingInvNum).allowed, false);
  report.unitValidation.push('Missing invoice number flagged and blocked PASS');

  const invalidDates = evaluateInvoice(
    { ...validInv, invoiceDate: '2026-02-31', dueDate: '2026-01-01' },
    [],
    defaultSettings
  );
  assert.equal(invalidDates.fieldStatuses.invoiceDate, 'error');
  assert.equal(canVerifyInvoice(invalidDates).allowed, false);
  report.unitValidation.push('Invalid calendar date (2026-02-31) flagged and blocked PASS');

  // --- PART C: REAL E2E HTTP/API & OCR TESTS ---
  const health = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.equal(health.extractionMode, 'local_pdf_ocr_rules');
  assert.equal(health.geminiConfigured, undefined);
  report.health = health;

  // Case 1: Normal Digital PDF (with address + written month date)
  const pdf1 = await createDigitalInvoicePdf({
    vendorName: 'Oakridge Paving Ltd',
    vendorAddress: '450 Industrial Avenue, Oakridge',
    invoiceNumber: 'OPL-2026-901',
    invoiceDate: 'Dec 05, 2026',
    dueDate: 'Jan 04, 2027',
    currencyLine: 'USD',
    lines: ['Road Asphalt Supply 10 1200.00 12000.00'],
    subtotal: '12,000.00',
    tax: '960.00',
    grandTotal: '12,960.00',
  });
  const res1 = await uploadBuffer(pdf1, 'oakridge_paving.pdf', 'application/pdf');
  assert.equal(res1.status, 201);
  assert.equal(res1.body.status, 'pending_review');
  assert.equal(res1.body.invoiceNumber, 'OPL-2026-901');
  assert.equal(res1.body.invoiceDate, '2026-12-05');
  assert.equal(res1.body.vendorAddress, '450 Industrial Avenue, Oakridge');
  assert.equal(res1.body.grandTotal, 12960);
  assert.equal(res1.body.fieldExtraction.invoiceNumber.method, 'PDF_TEXT');
  assert.equal(res1.body.fieldExtraction.invoiceNumber.status, 'extracted');
  // Verify human can approve valid pending invoice
  const verify1 = await fetch(`${BASE_URL}/api/invoices/${res1.body.id}/verify`, {
    method: 'POST',
  });
  assert.equal(verify1.status, 200);
  report.e2eCases.push({
    name: 'Test Case 1: Normal Digital PDF',
    id: res1.body.id,
    extractionMeta: res1.body.extractionMeta,
    extracted: {
      vendorName: res1.body.vendorName,
      vendorAddress: res1.body.vendorAddress,
      invoiceNumber: res1.body.invoiceNumber,
      invoiceDate: res1.body.invoiceDate,
      subtotal: res1.body.subtotal,
      tax: res1.body.tax,
      grandTotal: res1.body.grandTotal,
      lineItemsCount: res1.body.lineItems.length,
    },
    provenanceSample: {
      invoiceNumber: res1.body.fieldExtraction.invoiceNumber,
      vendorAddress: res1.body.fieldExtraction.vendorAddress,
    },
    initialStatus: res1.body.status,
    postHumanVerifyStatus: 200,
  });

  // Case 2: Scanned PDF (Image-based PDF with zero text operators)
  const scanPng = createScannedInvoiceImageBuffer('png');
  const scannedPdf = await createScannedPdfFromImage(scanPng);
  const res2 = await uploadBuffer(scannedPdf, 'scanned_invoice_batch.pdf', 'application/pdf');
  assert.equal(res2.status, 201);
  assert.equal(res2.body.extractionMeta.extractionMethod, 'pdf_scanned_ocr');
  assert.equal(res2.body.extractionMeta.ocrUsed, true);
  assert.notEqual(res2.body.status, 'verified');
  report.e2eCases.push({
    name: 'Test Case 2: Scanned Image-Based PDF (Tesseract OCR)',
    id: res2.body.id,
    extractionMeta: res2.body.extractionMeta,
    extracted: {
      vendorName: res2.body.vendorName,
      invoiceNumber: res2.body.invoiceNumber,
      subtotal: res2.body.subtotal,
      tax: res2.body.tax,
      grandTotal: res2.body.grandTotal,
    },
    initialStatus: res2.body.status,
    validationIssues: res2.body.validationIssues.map((v) => v.message),
  });

  // Case 2b: Direct PNG & JPG OCR + Unsupported file rejection
  const scanPngDirect = createScannedInvoiceImageBuffer('png');
  const resPng = await uploadBuffer(scanPngDirect, 'scanned_receipt.png', 'image/png');
  assert.equal(resPng.status, 201);
  assert.equal(resPng.body.extractionMeta.extractionMethod, 'image_ocr');

  const scanJpg = createScannedInvoiceImageBuffer('jpeg');
  const resJpg = await uploadBuffer(scanJpg, 'mobile_photo_receipt.jpg', 'image/jpeg');
  assert.equal(resJpg.status, 201);
  assert.equal(resJpg.body.extractionMeta.extractionMethod, 'image_ocr');
  const resBad = await uploadBuffer(Buffer.from('plain text not pdf'), 'notes.txt', 'text/plain');
  assert.equal(resBad.status, 400);
  report.e2eCases.push({
    name: 'Test Case 2b: PNG & JPG OCR + Unsupported File Rejection',
    pngId: resPng.body.id,
    pngMeta: resPng.body.extractionMeta,
    pngExtracted: {
      vendorName: resPng.body.vendorName,
      invoiceNumber: resPng.body.invoiceNumber,
      grandTotal: resPng.body.grandTotal,
    },
    jpgId: resJpg.body.id,
    jpgMeta: resJpg.body.extractionMeta,
    jpgExtracted: {
      vendorName: resJpg.body.vendorName,
      invoiceNumber: resJpg.body.invoiceNumber,
      grandTotal: resJpg.body.grandTotal,
    },
    unsupportedFileStatus: resBad.status,
    unsupportedFileError: resBad.body.error,
  });

  // Case 3: Missing Invoice Number
  const pdfMissingNum = await createDigitalInvoicePdf({
    vendorName: 'Riverbend Water Systems',
    invoiceNumber: '',
    lines: ['Pump Seal Kit 2 450.00 900.00'],
    subtotal: '900.00',
    tax: '72.00',
    grandTotal: '972.00',
  });
  const res3 = await uploadBuffer(pdfMissingNum, 'no_inv_num_doc.pdf', 'application/pdf');
  assert.equal(res3.status, 201);
  assert.equal(res3.body.invoiceNumber, '');
  assert.ok(res3.body.missingFields.includes('Invoice Number'));
  assert.equal(res3.body.status, 'flagged');
  const verify3 = await fetch(`${BASE_URL}/api/invoices/${res3.body.id}/verify`, {
    method: 'POST',
  });
  assert.equal(verify3.status, 422);
  report.e2eCases.push({
    name: 'Test Case 3: Missing Invoice Number',
    id: res3.body.id,
    extractedInvoiceNumber: res3.body.invoiceNumber,
    missingFields: res3.body.missingFields,
    initialStatus: res3.body.status,
    verifyBlockedStatus: verify3.status,
  });

  // Case 4: Duplicate Invoice (Concurrent Upload Race Test!)
  const pdfConcurrent = await createDigitalInvoicePdf({
    vendorName: 'Concurrent Asphalt Co',
    invoiceNumber: 'CAC-2026-500',
    lines: ['Granite Curb 5 400.00 2000.00'],
    subtotal: '2,000.00',
    tax: '160.00',
    grandTotal: '2,160.00',
  });
  const [c1, c2] = await Promise.all([
    uploadBuffer(pdfConcurrent, 'concurrent_1.pdf', 'application/pdf'),
    uploadBuffer(pdfConcurrent, 'concurrent_2.pdf', 'application/pdf'),
  ]);
  assert.equal(c1.status, 201);
  assert.equal(c2.status, 201);
  const statuses = [c1.body.duplicateStatus, c2.body.duplicateStatus].sort();
  assert.deepEqual(statuses, ['confirmed', 'none']);
  const dupItem = c1.body.duplicateStatus === 'confirmed' ? c1.body : c2.body;
  const verify4 = await fetch(`${BASE_URL}/api/invoices/${dupItem.id}/verify`, { method: 'POST' });
  assert.equal(verify4.status, 422);
  report.e2eCases.push({
    name: 'Test Case 4: Duplicate Invoice (Concurrent Upload)',
    firstId: c1.body.id,
    secondId: c2.body.id,
    duplicateStatuses: [c1.body.duplicateStatus, c2.body.duplicateStatus],
    dupVerifyBlockedStatus: verify4.status,
  });

  // Case 5: Incorrect Grand Total + Manual Edit + Audit History
  const pdfMismatch = await createDigitalInvoicePdf({
    vendorName: 'Summit Electrical Services',
    invoiceNumber: 'SES-2026-331',
    lines: ['Transformer Inspection 1 5000.00 5000.00'],
    subtotal: '5,000.00',
    tax: '500.00',
    grandTotal: '5,900.00',
  });
  const res5 = await uploadBuffer(pdfMismatch, 'mismatch_total.pdf', 'application/pdf');
  assert.equal(res5.status, 201);
  assert.equal(res5.body.status, 'flagged');
  assert.equal(res5.body.amountMismatch.difference, 400);
  const verify5Blocked = await fetch(`${BASE_URL}/api/invoices/${res5.body.id}/verify`, {
    method: 'POST',
  });
  assert.equal(verify5Blocked.status, 422);

  // Manual correction + save + verify
  const patch5 = await fetch(`${BASE_URL}/api/invoices/${res5.body.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grandTotal: 5500 }),
  }).then((r) => r.json());
  assert.equal(patch5.amountMismatch, null);

  const verify5Pass = await fetch(`${BASE_URL}/api/invoices/${res5.body.id}/verify`, {
    method: 'POST',
  });
  assert.equal(verify5Pass.status, 200);
  const dashAfter = await fetch(`${BASE_URL}/api/dashboard`).then((r) => r.json());
  const auditRecorded = dashAfter.activities.some(
    (a) => a.invoiceId === res5.body.id && a.type === 'verified'
  );
  assert.equal(auditRecorded, true);

  report.e2eCases.push({
    name: 'Test Case 5: Incorrect Grand Total + Manual Edit + Audit History',
    id: res5.body.id,
    initialStatus: res5.body.status,
    detectedVariance: res5.body.amountMismatch.difference,
    verifyBeforeFixStatus: verify5Blocked.status,
    verifyAfterFixStatus: verify5Pass.status,
    auditHistoryRecorded: auditRecorded,
  });

  // Also test all GET API endpoints
  const endpoints = [
    '/api/health',
    '/api/dashboard',
    '/api/invoices',
    '/api/invoices?status=flagged',
    '/api/invoices?duplicateOnly=true',
    '/api/invoices/INV-1007',
    '/api/invoices/INV-1007/file',
    '/api/notifications',
    '/api/settings',
  ];
  const endpointStatuses = {};
  for (const ep of endpoints) {
    const r = await fetch(`${BASE_URL}${ep}`);
    endpointStatuses[ep] = r.status;
    assert.equal(r.status, 200, `Endpoint ${ep} failed`);
  }
  report.endpointStatuses = endpointStatuses;

  console.log(JSON.stringify(report, null, 2));
}

run().catch((err) => {
  console.error('AUDIT TEST FAILURE:', err);
  process.exit(1);
});
