import fs from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { extractDocumentTextAndOcr } from './ocr.js';
import { extractInvoiceFieldsByRules } from './ruleExtractor.js';

export async function validateAndExtractInvoiceFile(filePath, originalName, mimeType) {
  const buffer = fs.readFileSync(filePath);
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty (0 bytes).');
  }

  const lower = originalName.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lower.endsWith('.pdf');
  const isPng = mimeType === 'image/png' || lower.endsWith('.png');
  const isJpg = mimeType === 'image/jpeg' || mimeType === 'image/jpg' || /\.(jpe?g)$/i.test(lower);

  if (isPdf) {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new Error('File is not a valid PDF document (missing %PDF signature).');
    }
    try {
      await PDFDocument.load(buffer, { ignoreEncryption: true });
    } catch {
      throw new Error('Unable to parse PDF structure. The file may be corrupted.');
    }
  } else if (isPng) {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (!buffer.subarray(0, 4).equals(pngSig)) {
      throw new Error('Invalid PNG image header.');
    }
  } else if (isJpg) {
    if (buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      throw new Error('Invalid JPEG image header.');
    }
  } else {
    throw new Error('Unsupported document type. Only PDF, JPG, and PNG invoices are supported.');
  }

  // Step 1: Extract text via pdfjs-dist (digital PDF) or Tesseract.js OCR (scanned PDF / JPG / PNG)
  const docResult = await extractDocumentTextAndOcr(buffer, mimeType, originalName);

  // Step 2: Deterministic multi-pattern rule-based parsing (no external AI API, no invented fields)
  const parsed = extractInvoiceFieldsByRules(docResult.text, docResult.baseMethod);

  // Map 'uncertain' provenance fields to 'needs_review' in UI fieldStatuses
  const fieldStatuses = {};
  for (const [key, meta] of Object.entries(parsed.fieldExtraction)) {
    if (meta.status === 'uncertain') {
      fieldStatuses[key] = 'needs_review';
    }
  }

  const noteParts = [
    `Extracted locally via ${docResult.baseMethod} (${docResult.extractionMethod}) + deterministic RULE_BASED parser.`,
  ];
  if (docResult.ocrErrors.length > 0) {
    noteParts.push(`OCR warnings: ${docResult.ocrErrors.join('; ')}`);
  }
  if (parsed.invalidDateNotices.length > 0) {
    noteParts.push(parsed.invalidDateNotices.join('; '));
  }

  return {
    pageCount: docResult.pageCount,
    fileSize: buffer.length,
    extractionMeta: {
      extractionSource: docResult.baseMethod,
      extractionMethod: docResult.extractionMethod,
      ocrUsed: docResult.ocrUsed,
      ocrErrors: docResult.ocrErrors,
    },
    extracted: {
      vendorName: parsed.vendorName,
      vendorTaxId: parsed.vendorTaxId,
      vendorEmail: parsed.vendorEmail,
      vendorAddress: parsed.vendorAddress,
      department: parsed.department,
      purchaseOrderNumber: parsed.purchaseOrderNumber,
      invoiceNumber: parsed.invoiceNumber,
      invoiceDate: parsed.invoiceDate,
      dueDate: parsed.dueDate,
      currency: parsed.currency,
      lineItems: parsed.lineItems,
      subtotal: parsed.subtotal,
      tax: parsed.tax,
      discount: parsed.discount,
      grandTotal: parsed.grandTotal,
      fieldStatuses,
      fieldExtraction: parsed.fieldExtraction,
      invalidDateNotices: parsed.invalidDateNotices,
      extractionSource: docResult.baseMethod,
      notes: noteParts.join(' '),
    },
  };
}
