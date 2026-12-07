export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const sign = num < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(num) + 1e-9) * 100) / 100);
}

export function normalizeText(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseNumericId(id) {
  const num = Number.parseInt(String(id || '').replace(/\D/g, ''), 10);
  return Number.isFinite(num) ? num : 0;
}

function isValidIsoDate(str) {
  const m = String(str || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function isEarlierOriginal(other, current) {
  if (other.status === 'verified' && current.status !== 'verified') {
    return true;
  }
  const tOther = Date.parse(other.uploadedAt || 0);
  const tCurr = Date.parse(current.uploadedAt || 0);
  if (tOther !== tCurr) {
    return tOther < tCurr;
  }
  return parseNumericId(other.id) < parseNumericId(current.id);
}

/**
 * Evaluates field-level statuses, line item math, negative/missing amounts,
 * grand total reconciliation, and duplicate detection against existing invoices.
 */
export function evaluateInvoice(invoice, allInvoices, settings = {}, options = {}) {
  const tolerance = Number(settings.amountTolerance ?? 0.05);
  const requirePO = Boolean(settings.requirePurchaseOrder ?? true);
  const strictDuplicate = Boolean(settings.strictDuplicateCheck ?? true);
  const preserveReviewedFields = Boolean(options.preserveReviewedFields);

  const lineItems = (invoice.lineItems || []).map((item) => {
    const qty = Number(item.quantity ?? 0);
    const unit = Number(item.unitPrice ?? 0);
    const total = Number(item.total ?? 0);
    const expectedLineTotal = roundCurrency(qty * unit);
    const diff = Math.abs(roundCurrency(total - expectedLineTotal));

    let itemStatus = 'verified';
    if (!item.description || !item.description.trim()) {
      itemStatus = 'missing';
    } else if (qty <= 0 || unit < 0 || total < 0) {
      itemStatus = 'error';
    } else if (diff > tolerance) {
      itemStatus = 'error';
    }

    return {
      ...item,
      quantity: qty,
      unitPrice: unit,
      total,
      status: itemStatus,
    };
  });

  const computedLineSum = roundCurrency(
    lineItems.reduce((acc, item) => acc + Number(item.total || 0), 0)
  );

  const rawSubtotal = invoice.subtotal;
  const rawTax = invoice.tax;
  const rawDiscount = invoice.discount;
  const rawGrandTotal = invoice.grandTotal;

  const subtotalMissing = rawSubtotal === null || rawSubtotal === undefined || rawSubtotal === '';
  const grandTotalMissing =
    rawGrandTotal === null || rawGrandTotal === undefined || rawGrandTotal === '';

  const subtotal = subtotalMissing ? 0 : roundCurrency(rawSubtotal);
  const tax = rawTax === null || rawTax === undefined || rawTax === '' ? 0 : roundCurrency(rawTax);
  const discount =
    rawDiscount === null || rawDiscount === undefined || rawDiscount === ''
      ? 0
      : roundCurrency(rawDiscount);
  const grandTotal = grandTotalMissing ? 0 : roundCurrency(rawGrandTotal);

  const expectedGrandTotal = roundCurrency(subtotal + tax - discount);
  const subtotalDiff = Math.abs(roundCurrency(subtotal - computedLineSum));
  const grandTotalDiff = Math.abs(roundCurrency(grandTotal - expectedGrandTotal));

  const existingFieldStatuses = invoice.fieldStatuses || {};
  const fieldStatuses = {
    vendorName: invoice.vendorName?.trim()
      ? preserveReviewedFields && existingFieldStatuses.vendorName === 'needs_review'
        ? 'needs_review'
        : 'verified'
      : 'missing',
    vendorTaxId: invoice.vendorTaxId?.trim() ? 'verified' : 'missing',
    invoiceNumber: invoice.invoiceNumber?.trim()
      ? preserveReviewedFields && existingFieldStatuses.invoiceNumber === 'needs_review'
        ? 'needs_review'
        : 'verified'
      : 'missing',
    invoiceDate: !invoice.invoiceDate?.trim()
      ? invoice.invalidDateNotices?.some((n) => /invoice date/i.test(n))
        ? 'error'
        : 'missing'
      : isValidIsoDate(invoice.invoiceDate)
        ? 'verified'
        : 'error',
    dueDate: !invoice.dueDate?.trim()
      ? invoice.invalidDateNotices?.some((n) => /due date/i.test(n))
        ? 'error'
        : 'missing'
      : isValidIsoDate(invoice.dueDate)
        ? 'verified'
        : 'error',
    currency: invoice.currency?.trim()
      ? preserveReviewedFields && existingFieldStatuses.currency === 'needs_review'
        ? 'needs_review'
        : 'verified'
      : 'missing',
    purchaseOrderNumber: invoice.purchaseOrderNumber?.trim()
      ? preserveReviewedFields && existingFieldStatuses.purchaseOrderNumber === 'needs_review'
        ? 'needs_review'
        : 'verified'
      : requirePO
        ? 'missing'
        : 'needs_review',
    subtotal:
      subtotal < 0
        ? 'error'
        : subtotalMissing || (subtotal === 0 && lineItems.length === 0)
          ? 'missing'
          : lineItems.length > 0 && subtotalDiff > tolerance
            ? 'error'
            : 'verified',
    tax: tax < 0 ? 'error' : 'verified',
    discount: discount < 0 ? 'error' : 'verified',
    grandTotal:
      grandTotal < 0
        ? 'error'
        : grandTotalMissing || grandTotal === 0
          ? 'missing'
          : grandTotalDiff > tolerance
            ? 'error'
            : 'verified',
  };

  if (
    invoice.invoiceDate &&
    invoice.dueDate &&
    isValidIsoDate(invoice.invoiceDate) &&
    isValidIsoDate(invoice.dueDate)
  ) {
    const invTime = Date.parse(invoice.invoiceDate);
    const dueTime = Date.parse(invoice.dueDate);
    if (dueTime < invTime) {
      fieldStatuses.dueDate = 'error';
    }
  }

  const validationIssues = [];
  const missingFields = [];
  const flagReasons = [];

  const requiredLabels = {
    vendorName: 'Vendor Name',
    vendorTaxId: 'Vendor Tax ID / ABN',
    invoiceNumber: 'Invoice Number',
    invoiceDate: 'Invoice Date',
    dueDate: 'Due Date',
    currency: 'Currency',
    purchaseOrderNumber: 'Purchase Order #',
    subtotal: 'Subtotal',
    grandTotal: 'Grand Total',
  };

  for (const [key, label] of Object.entries(requiredLabels)) {
    if (fieldStatuses[key] === 'missing') {
      missingFields.push(label);
      validationIssues.push({
        id: `missing-${key}`,
        field: key,
        severity: 'missing',
        message: `${label} is missing and must be populated before approval.`,
      });
    }
  }

  if (fieldStatuses.invoiceDate === 'error') {
    const msg =
      invoice.invalidDateNotices?.find((n) => /invoice date/i.test(n)) ||
      `Invalid invoice date "${invoice.invoiceDate}".`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-invoice-date',
      field: 'invoiceDate',
      severity: 'error',
      message: msg,
    });
  }

  if (fieldStatuses.dueDate === 'error') {
    const msg =
      invoice.invalidDateNotices?.find((n) => /due date/i.test(n)) ||
      (isValidIsoDate(invoice.dueDate)
        ? 'Due date precedes the invoice issue date.'
        : `Invalid due date "${invoice.dueDate}".`);
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-due-date',
      field: 'dueDate',
      severity: 'error',
      message: msg,
    });
  }

  if (subtotal < 0) {
    const msg = `Subtotal cannot be negative (${subtotal.toFixed(2)}).`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-neg-subtotal',
      field: 'subtotal',
      severity: 'error',
      message: msg,
    });
  }

  if (tax < 0) {
    const msg = `Tax amount cannot be negative (${tax.toFixed(2)}).`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-neg-tax',
      field: 'tax',
      severity: 'error',
      message: msg,
    });
  }

  if (discount < 0) {
    const msg = `Discount amount cannot be negative (${discount.toFixed(2)}).`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-neg-discount',
      field: 'discount',
      severity: 'error',
      message: msg,
    });
  }

  if (grandTotal < 0) {
    const msg = `Grand total cannot be negative (${grandTotal.toFixed(2)}).`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-neg-grand-total',
      field: 'grandTotal',
      severity: 'error',
      message: msg,
    });
  }

  lineItems.forEach((item, idx) => {
    if (item.quantity <= 0 || item.unitPrice < 0 || item.total < 0) {
      const msg = `Line item #${idx + 1} (${item.description || 'Unnamed'}) contains invalid non-positive quantity or negative amount.`;
      flagReasons.push(msg);
      validationIssues.push({
        id: `err-line-neg-${item.id}`,
        field: `lineItems[${idx}]`,
        severity: 'error',
        message: msg,
      });
    } else if (item.status === 'error') {
      const expected = roundCurrency(item.quantity * item.unitPrice);
      const msg = `Line item #${idx + 1} (${item.description || 'Unnamed'}) total (${item.total.toFixed(2)}) does not match ${item.quantity} x ${item.unitPrice.toFixed(2)} (${expected.toFixed(2)}).`;
      flagReasons.push(msg);
      validationIssues.push({
        id: `err-line-${item.id}`,
        field: `lineItems[${idx}]`,
        severity: 'error',
        message: msg,
      });
    }
  });

  if (lineItems.length > 0 && subtotal >= 0 && subtotalDiff > tolerance) {
    const msg = `Subtotal mismatch: extracted ${subtotal.toFixed(2)} vs line items sum ${computedLineSum.toFixed(2)}.`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-subtotal',
      field: 'subtotal',
      severity: 'error',
      message: msg,
    });
  }

  let amountMismatch = null;
  if (!grandTotalMissing && grandTotal > 0 && grandTotalDiff > tolerance) {
    const difference = roundCurrency(grandTotal - expectedGrandTotal);
    amountMismatch = {
      expectedTotal: expectedGrandTotal,
      extractedTotal: grandTotal,
      difference,
    };
    const msg = `Grand total mismatch: extracted ${grandTotal.toFixed(2)} vs calculated ${expectedGrandTotal.toFixed(2)} (variance ${difference > 0 ? '+' : ''}${difference.toFixed(2)}).`;
    flagReasons.push(msg);
    validationIssues.push({
      id: 'err-grand-total',
      field: 'grandTotal',
      severity: 'error',
      message: msg,
    });
  }

  // Duplicate detection unless explicitly dismissed by user
  let duplicateStatus = 'none';
  let duplicateMatch = null;

  if (!invoice.duplicateDismissed) {
    const myVendor = normalizeText(invoice.vendorName);
    const myInvNum = normalizeText(invoice.invoiceNumber);
    const candidates = (allInvoices || []).filter((other) => other.id !== invoice.id);

    for (const other of candidates) {
      const otherVendor = normalizeText(other.vendorName);
      const otherInvNum = normalizeText(other.invoiceNumber);

      // Exact normalized vendor + invoice number -> Confirmed duplicate
      if (myVendor && myInvNum && myVendor === otherVendor && myInvNum === otherInvNum) {
        if (isEarlierOriginal(other, invoice)) {
          duplicateStatus = 'confirmed';
          duplicateMatch = {
            matchedInvoiceId: other.id,
            matchedInvoiceNumber: other.invoiceNumber,
            matchedVendorName: other.vendorName,
            matchedInvoiceDate: other.invoiceDate,
            matchedAmount: other.grandTotal,
            matchedStatus: other.status,
            confidence: 0.99,
            reason: `Exact match on Vendor ("${other.vendorName}") and Invoice Number ("${other.invoiceNumber}").`,
          };
          break;
        }
      }
    }

    // Possible duplicate: same vendor + identical grand total (when amount > 0)
    if (duplicateStatus === 'none' && myVendor && grandTotal > 0) {
      for (const other of candidates) {
        const otherVendor = normalizeText(other.vendorName);
        const otherInvNum = normalizeText(other.invoiceNumber);
        const amountClose = Math.abs(roundCurrency((other.grandTotal ?? 0) - grandTotal)) <= 0.01;
        const prefixSimilar =
          myInvNum &&
          otherInvNum &&
          (myInvNum.includes(otherInvNum) ||
            otherInvNum.includes(myInvNum) ||
            myInvNum.slice(0, 5) === otherInvNum.slice(0, 5));

        if (
          myVendor === otherVendor &&
          amountClose &&
          isEarlierOriginal(other, invoice) &&
          (prefixSimilar || strictDuplicate)
        ) {
          duplicateStatus = 'possible';
          duplicateMatch = {
            matchedInvoiceId: other.id,
            matchedInvoiceNumber: other.invoiceNumber,
            matchedVendorName: other.vendorName,
            matchedInvoiceDate: other.invoiceDate,
            matchedAmount: other.grandTotal,
            matchedStatus: other.status,
            confidence: prefixSimilar ? 0.86 : 0.74,
            reason: `Same vendor ("${other.vendorName}") and identical total (${grandTotal.toFixed(2)}) as invoice ${other.invoiceNumber || other.id}.`,
          };
          break;
        }
      }
    }
  }

  if (invoice.duplicateConfirmedManually && duplicateMatch) {
    duplicateStatus = 'confirmed';
  }

  if (duplicateStatus !== 'none' && duplicateMatch) {
    validationIssues.push({
      id: 'dup-match',
      field: 'invoiceNumber',
      severity: duplicateStatus === 'confirmed' ? 'error' : 'warning',
      message:
        duplicateStatus === 'confirmed'
          ? `Confirmed duplicate of ${duplicateMatch.matchedInvoiceNumber} (${duplicateMatch.matchedVendorName}).`
          : `Possible duplicate of ${duplicateMatch.matchedInvoiceNumber} (${duplicateMatch.matchedVendorName}).`,
    });
  }

  if (missingFields.length > 0 && flagReasons.length === 0) {
    flagReasons.push(`Missing required fields: ${missingFields.join(', ')}`);
  }

  return {
    ...invoice,
    subtotal: subtotalMissing ? null : subtotal,
    tax,
    discount,
    grandTotal: grandTotalMissing ? null : grandTotal,
    lineItems,
    fieldStatuses,
    validationIssues,
    missingFields,
    flagReasons: [...new Set([...(invoice.manualFlagReasons || []), ...flagReasons])],
    amountMismatch,
    duplicateStatus,
    duplicateMatch,
  };
}

export function canVerifyInvoice(evaluatedInvoice) {
  const hasCriticalErrors = evaluatedInvoice.validationIssues.some(
    (issue) => issue.severity === 'error'
  );
  const hasMissingRequired = evaluatedInvoice.missingFields.some((f) =>
    ['Vendor Name', 'Invoice Number', 'Invoice Date', 'Subtotal', 'Grand Total', 'Currency'].includes(
      f
    )
  );
  const hasActiveDuplicate = evaluatedInvoice.duplicateStatus !== 'none';

  return {
    allowed: !hasCriticalErrors && !hasMissingRequired && !hasActiveDuplicate,
    reasons: [
      ...(hasActiveDuplicate
        ? [
            `Unresolved ${evaluatedInvoice.duplicateStatus} duplicate against ${evaluatedInvoice.duplicateMatch?.matchedInvoiceNumber || 'existing invoice'}.`,
          ]
        : []),
      ...(hasCriticalErrors
        ? evaluatedInvoice.validationIssues
            .filter((i) => i.severity === 'error' && i.id !== 'dup-match')
            .map((i) => i.message)
        : []),
      ...(hasMissingRequired
        ? [`Missing essential fields: ${evaluatedInvoice.missingFields.join(', ')}.`]
        : []),
    ],
  };
}
