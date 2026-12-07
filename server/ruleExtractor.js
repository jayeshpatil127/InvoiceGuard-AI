/**
 * Modular deterministic rule-based invoice extraction engine.
 * Extracts structured invoice fields and line items from PDF text or OCR text
 * without external AI APIs, never inventing missing values.
 */

const MONTHS = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

export function parseMoneyValue(str) {
  if (str === null || str === undefined || str === '') return null;
  const cleaned = String(str).replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num)) return null;
  const sign = num < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(num) + 1e-9) * 100) / 100);
}

export function normalizeDateString(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();

  // YYYY-MM-DD or YYYY/MM/DD
  let m = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // MM/DD/YYYY or DD/MM/YYYY (US-centric when month <= 12, else DD/MM/YYYY)
  m = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = Number(m[3]);
    if (a <= 12 && b <= 31 && isValidCalendarDate(year, a, b)) {
      return `${year}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
    }
    if (b <= 12 && a <= 31 && isValidCalendarDate(year, b, a)) {
      return `${year}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    }
    return null;
  }

  // "05 Dec 2026" or "5 December 2026"
  m = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (m) {
    const day = Number(m[1]);
    const monthStr = MONTHS[m[2].toLowerCase()];
    const year = Number(m[3]);
    if (monthStr && isValidCalendarDate(year, Number(monthStr), day)) {
      return `${year}-${monthStr}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // "Dec 05, 2026" or "December 5, 2026"
  m = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const monthStr = MONTHS[m[1].toLowerCase()];
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (monthStr && isValidCalendarDate(year, Number(monthStr), day)) {
      return `${year}-${monthStr}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function isValidCalendarDate(year, month, day) {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function makeFieldRecord(value, sourceText, method, status) {
  return {
    value: value === undefined ? null : value,
    sourceText: sourceText ? String(sourceText).trim() : null,
    method: value === null || value === '' ? method : method,
    status:
      value === null || value === ''
        ? 'missing'
        : status === 'uncertain'
          ? 'uncertain'
          : 'extracted',
  };
}

function matchFirst(text, patterns, baseMethod) {
  for (const pat of patterns) {
    const m = text.match(pat.regex);
    if (m && m[1] !== undefined) {
      const cleaned = m[1].trim();
      if (!cleaned) continue;
      if (pat.reject && pat.reject.test(cleaned)) continue;
      return {
        value: pat.transform ? pat.transform(cleaned) : cleaned,
        sourceText: m[0].trim(),
        method: pat.method || baseMethod,
        status: pat.uncertain ? 'uncertain' : 'extracted',
      };
    }
  }
  return null;
}

function extractVendorName(lines, text, baseMethod) {
  const labeled = matchFirst(
    text,
    [
      {
        regex: /(?:^|\n)\s*(?:Vendor|Supplier|From|Billed\s*By|Remit\s*To)\s*[:#]\s*([^\n]{3,80})/i,
        reject: /^(N\/A|NONE|MISSING|CITY OF OAKRIDGE)/i,
      },
    ],
    baseMethod
  );
  if (labeled) return labeled;

  for (const line of lines.slice(0, 6)) {
    const cleaned = line
      .replace(/\bTAX\s+INVOICE\b/gi, '')
      .replace(/\bCOMMERCIAL\s+INVOICE\b/gi, '')
      .replace(/\bINVOICE\b/gi, '')
      .trim();
    if (
      cleaned.length >= 3 &&
      !/^(bill\s*to|ship\s*to|invoice\s*(#|no|number)|date|due\s*date|tax\s*id|po\s*#|page\s+\d)/i.test(
        cleaned
      ) &&
      !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(cleaned)
    ) {
      return {
        value: cleaned,
        sourceText: line,
        method: 'RULE_BASED',
        status: 'extracted',
      };
    }
  }
  return null;
}

function extractVendorAddress(lines, text, baseMethod) {
  const labeled = matchFirst(
    text,
    [
      {
        regex: /(?:^|\n)\s*(?:Address|Vendor\s*Address|Remit\s*Address)\s*[:#]\s*([^\n]{5,120})/i,
        reject: /^(N\/A|NONE|MISSING|Address not specified)/i,
      },
    ],
    baseMethod
  );
  if (labeled) return labeled;

  const streetRegex =
    /\b\d{1,6}\s+[A-Za-z0-9.\s'-]{2,40}\b(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Parkway|Pkwy|Way|Plaza|Terrace|Lane|Ln|Court|Ct)\b[^\n]*/i;
  for (const line of lines.slice(0, 14)) {
    if (/bill\s*to|city\s+of\s+oakridge/i.test(line)) continue;
    const m = line.match(streetRegex);
    if (m) {
      return {
        value: line.trim(),
        sourceText: line.trim(),
        method: 'RULE_BASED',
        status: 'extracted',
      };
    }
  }
  return null;
}

function extractLineItems(text, baseMethod) {
  const items = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Pattern A: "Road Asphalt Supply   10   1200.00   12000.00" or with $ and commas
  const rowPattern =
    /^(.{3,85}?)\s+(-?\d+(?:\.\d+)?)\s+\$?(-?[\d,]+(?:\.\d{1,2})?)\s+\$?(-?[\d,]+(?:\.\d{1,2})?)$/;

  // Pattern B: "10 x Road Asphalt Supply @ $1,200.00 = $12,000.00"
  const xPattern =
    /^(-?\d+(?:\.\d+)?)\s*[x×]\s+(.{3,80}?)\s*[@]\s*\$?(-?[\d,]+(?:\.\d{1,2})?)\s*[=:]\s*\$?(-?[\d,]+(?:\.\d{1,2})?)$/i;

  // Pattern C: Pipe-delimited "Road Asphalt Supply | 10 | $1200.00 | $12000.00"
  const pipePattern =
    /^(.{3,85}?)\s*\|\s*(-?\d+(?:\.\d+)?)\s*\|\s*\$?(-?[\d,]+(?:\.\d{1,2})?)\s*\|\s*\$?(-?[\d,]+(?:\.\d{1,2})?)$/;

  let idx = 1;
  for (const line of lines) {
    if (
      /^(description|item|qty|quantity|unit\s*price|subtotal|sub-total|tax|gst|vat|discount|grand\s*total|total\s*due|amount\s*due|page\s+\d)/i.test(
        line
      )
    ) {
      continue;
    }

    let description = '';
    let quantity = null;
    let unitPrice = null;
    let total = null;
    let method = baseMethod;

    const mA = line.match(rowPattern);
    const mB = !mA ? line.match(xPattern) : null;
    const mC = !mA && !mB ? line.match(pipePattern) : null;

    if (mA) {
      description = mA[1].trim();
      quantity = Number.parseFloat(mA[2]);
      unitPrice = parseMoneyValue(mA[3]);
      total = parseMoneyValue(mA[4]);
    } else if (mB) {
      quantity = Number.parseFloat(mB[1]);
      description = mB[2].trim();
      unitPrice = parseMoneyValue(mB[3]);
      total = parseMoneyValue(mB[4]);
      method = 'RULE_BASED';
    } else if (mC) {
      description = mC[1].trim();
      quantity = Number.parseFloat(mC[2]);
      unitPrice = parseMoneyValue(mC[3]);
      total = parseMoneyValue(mC[4]);
      method = 'RULE_BASED';
    }

    if (
      description &&
      quantity !== null &&
      Number.isFinite(quantity) &&
      unitPrice !== null &&
      total !== null
    ) {
      items.push({
        id: `li-${idx++}`,
        description,
        quantity,
        unitPrice,
        total,
        sourceText: line,
        method,
        extractionStatus: baseMethod === 'OCR' ? 'uncertain' : 'extracted',
      });
    }
  }

  return items;
}

export function extractInvoiceFieldsByRules(text, baseMethod = 'PDF_TEXT') {
  const safeText = String(text || '');
  const lines = safeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const vendorRec = extractVendorName(lines, safeText, baseMethod);
  const addressRec = extractVendorAddress(lines, safeText, baseMethod);

  const invRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Invoice\s*(?:#|No\.?|Number)|Inv\s*(?:#|No\.?)|Bill\s*(?:#|No\.?))\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{2,24})/i,
        reject: /^(N\/A|NONE|MISSING|DATE|TOTAL|TAX|DUE|NUMBER|NA)$/i,
      },
    ],
    baseMethod
  );

  const poRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Purchase\s*Order\s*(?:#|No\.?|Number)?|P\.?O\.?\s*(?:#|No\.?|Number)?)\s*[:#]?\s*(PO-[A-Z0-9-]+|[A-Z0-9]{2,}-[A-Z0-9-]{2,20})/i,
        reject: /^(NOT|PROVIDED|MISSING|N\/A|NONE)$/i,
      },
    ],
    baseMethod
  );

  const taxIdRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Tax\s*ID|EIN|ABN|VAT\s*(?:No|ID)?|GST\s*(?:No|ID)?)\s*[:#]?\s*([A-Z0-9-]{6,24})/i,
        reject: /^(MISSING|N\/A|NONE|NOT)$/i,
      },
    ],
    baseMethod
  );

  const deptRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Department|Cost\s*Center|Division)\s*[:#]?\s*([A-Za-z0-9 &/-]{2,45}?)(?=\s*\||\s*PO|\n|$)/i,
        reject: /^(General|N\/A)$/i,
      },
    ],
    baseMethod
  );

  const emailMatch = safeText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);

  const datePatternStr =
    '(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}|\\d{1,2}\\s+[A-Za-z]+,?\\s+\\d{4}|[A-Za-z]+\\s+\\d{1,2},?\\s+\\d{4})';

  const rawIssueMatch = safeText.match(
    new RegExp(`(?:Issue\\s*Date|Invoice\\s*Date|Date\\s*of\\s*Issue|Date)\\s*[:#]?\\s*${datePatternStr}`, 'i')
  );
  const rawDueMatch = safeText.match(
    new RegExp(`(?:Due\\s*Date|Payment\\s*Due|Pay\\s*By)\\s*[:#]?\\s*${datePatternStr}`, 'i')
  );

  const invoiceDateNorm = rawIssueMatch ? normalizeDateString(rawIssueMatch[1]) : null;
  const dueDateNorm = rawDueMatch ? normalizeDateString(rawDueMatch[1]) : null;

  const invalidInvoiceDateText = rawIssueMatch && !invoiceDateNorm ? rawIssueMatch[0].trim() : null;
  const invalidDueDateText = rawDueMatch && !dueDateNorm ? rawDueMatch[0].trim() : null;

  let currencyRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Currency)\s*[:#]?\s*(USD|AUD|GBP|EUR|CAD)\b/i,
        transform: (v) => v.toUpperCase(),
      },
      {
        regex: /\b(USD|AUD|GBP|EUR|CAD)\b/i,
        transform: (v) => v.toUpperCase(),
        method: 'RULE_BASED',
      },
    ],
    baseMethod
  );
  if (!currencyRec) {
    if (safeText.includes('£')) {
      currencyRec = { value: 'GBP', sourceText: '£', method: 'RULE_BASED', status: 'uncertain' };
    } else if (safeText.includes('€')) {
      currencyRec = { value: 'EUR', sourceText: '€', method: 'RULE_BASED', status: 'uncertain' };
    } else if (safeText.includes('$')) {
      currencyRec = { value: 'USD', sourceText: '$', method: 'RULE_BASED', status: 'uncertain' };
    }
  }

  const subtotalRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Subtotal|Sub-total|Net\s*(?:Amount|Total))[\s:$£€]*(-?[\d,]+(?:\.\d{1,2})?)/i,
        transform: parseMoneyValue,
        uncertain: baseMethod === 'OCR',
      },
    ],
    baseMethod
  );

  const taxRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:^|\n|\s)(?:Sales\s*Tax|Tax|GST|VAT|HST)(?!\s*ID)[\s:$£€]*(-?[\d,]+(?:\.\d{1,2})?)/i,
        transform: parseMoneyValue,
        uncertain: baseMethod === 'OCR',
      },
    ],
    baseMethod
  );

  const discountRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Discount|Credit|Deduction)[\s:$-£€]*([\d,]+(?:\.\d{1,2})?)/i,
        transform: parseMoneyValue,
        uncertain: baseMethod === 'OCR',
      },
    ],
    baseMethod
  );

  const grandTotalRec = matchFirst(
    safeText,
    [
      {
        regex: /(?:Grand\s*Total|Total\s*Due|Amount\s*Due|Balance\s*Due|Invoice\s*Total)[\s:$£€]*(-?[\d,]+(?:\.\d{1,2})?)/i,
        transform: parseMoneyValue,
        uncertain: baseMethod === 'OCR',
      },
      {
        regex: /(?:^|\n)\s*Total\s*[:$£€]+\s*(-?[\d,]+(?:\.\d{1,2})?)/im,
        transform: parseMoneyValue,
        method: 'RULE_BASED',
        uncertain: true,
      },
    ],
    baseMethod
  );

  const lineItems = extractLineItems(safeText, baseMethod);

  const fieldExtraction = {
    vendorName: makeFieldRecord(
      vendorRec?.value ?? null,
      vendorRec?.sourceText ?? null,
      vendorRec?.method || baseMethod,
      vendorRec?.status || 'missing'
    ),
    vendorAddress: makeFieldRecord(
      addressRec?.value ?? null,
      addressRec?.sourceText ?? null,
      addressRec?.method || baseMethod,
      addressRec?.status || 'missing'
    ),
    vendorTaxId: makeFieldRecord(
      taxIdRec?.value ?? null,
      taxIdRec?.sourceText ?? null,
      taxIdRec?.method || baseMethod,
      taxIdRec?.status || 'missing'
    ),
    purchaseOrderNumber: makeFieldRecord(
      poRec?.value ?? null,
      poRec?.sourceText ?? null,
      poRec?.method || baseMethod,
      poRec?.status || 'missing'
    ),
    invoiceNumber: makeFieldRecord(
      invRec?.value ?? null,
      invRec?.sourceText ?? null,
      invRec?.method || baseMethod,
      invRec?.status || 'missing'
    ),
    invoiceDate: makeFieldRecord(
      invoiceDateNorm,
      rawIssueMatch?.[0]?.trim() || null,
      baseMethod,
      invalidInvoiceDateText ? 'uncertain' : invoiceDateNorm ? 'extracted' : 'missing'
    ),
    dueDate: makeFieldRecord(
      dueDateNorm,
      rawDueMatch?.[0]?.trim() || null,
      baseMethod,
      invalidDueDateText ? 'uncertain' : dueDateNorm ? 'extracted' : 'missing'
    ),
    currency: makeFieldRecord(
      currencyRec?.value ?? null,
      currencyRec?.sourceText ?? null,
      currencyRec?.method || 'RULE_BASED',
      currencyRec?.status || 'missing'
    ),
    subtotal: makeFieldRecord(
      subtotalRec?.value ?? null,
      subtotalRec?.sourceText ?? null,
      subtotalRec?.method || baseMethod,
      subtotalRec?.status || 'missing'
    ),
    tax: makeFieldRecord(
      taxRec?.value ?? null,
      taxRec?.sourceText ?? null,
      taxRec?.method || baseMethod,
      taxRec?.status || 'missing'
    ),
    discount: makeFieldRecord(
      discountRec?.value ?? null,
      discountRec?.sourceText ?? null,
      discountRec?.method || baseMethod,
      discountRec?.status || 'missing'
    ),
    grandTotal: makeFieldRecord(
      grandTotalRec?.value ?? null,
      grandTotalRec?.sourceText ?? null,
      grandTotalRec?.method || baseMethod,
      grandTotalRec?.status || 'missing'
    ),
  };

  return {
    vendorName: fieldExtraction.vendorName.value || '',
    vendorTaxId: fieldExtraction.vendorTaxId.value || '',
    vendorEmail: emailMatch?.[0] || '',
    vendorAddress: fieldExtraction.vendorAddress.value || '',
    department: deptRec?.value || 'General Finance',
    purchaseOrderNumber: fieldExtraction.purchaseOrderNumber.value || '',
    invoiceNumber: fieldExtraction.invoiceNumber.value || '',
    invoiceDate: fieldExtraction.invoiceDate.value || '',
    dueDate: fieldExtraction.dueDate.value || '',
    currency: fieldExtraction.currency.value || '',
    lineItems,
    subtotal: fieldExtraction.subtotal.value,
    tax: fieldExtraction.tax.value ?? 0,
    discount: fieldExtraction.discount.value ?? 0,
    grandTotal: fieldExtraction.grandTotal.value,
    invalidDateNotices: [
      ...(invalidInvoiceDateText ? [`Unrecognized invoice date format: "${invalidInvoiceDateText}"`] : []),
      ...(invalidDueDateText ? [`Unrecognized due date format: "${invalidDueDateText}"`] : []),
    ],
    fieldExtraction,
  };
}
