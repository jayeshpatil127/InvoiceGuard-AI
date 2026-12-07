# InvoiceGuard AI — Local Extraction & Validation Verification Log

**Verification Date:** 2026-12-07  
**Test Runner:** `node scripts/audit-tests.mjs` against `server/index.js` (`http://localhost:3001`)  
**Runtime Environment:** Node.js `v22.11.0`, Windows  
**Extraction Engine Mode:** `local_pdf_ocr_rules` (`pdfjs-dist` + `Tesseract.js` + `server/ruleExtractor.js`, zero external AI APIs or API keys)  
**Storage Mode During Run:** `json_serialized` (`AsyncMutex` + atomic write-temp-then-rename; `MONGODB_URI` optional)

---

## 1. Five+ Real Invoice End-to-End Test Cases

### Test Case 1 — Normal Digital PDF
- **Input Document:** Generated digital PDF (`oakridge_paving.pdf`, `application/pdf`) with multi-format date (`Dec 05, 2026`) and street address (`450 Industrial Avenue, Oakridge`).
- **Expected Values:**
  - Vendor: `Oakridge Paving Ltd`, Address: `450 Industrial Avenue, Oakridge`
  - Invoice Number: `OPL-2026-901`, Invoice Date normalized: `2026-12-05`
  - Subtotal: `12000`, Tax: `960`, Grand Total: `12960`
  - Provenance method: `PDF_TEXT` / `RULE_BASED`, status `extracted`, never auto-approved (`pending_review`)
- **Actual Observed Result (`INV-1013`):**
  - HTTP `201`
  - `extractionSource`: `"PDF_TEXT"`, `extractionMethod`: `"pdf_digital_text"`, `ocrUsed`: `false`, `ocrErrors`: `[]`
  - `vendorName`: `"Oakridge Paving Ltd"`, `vendorAddress`: `"450 Industrial Avenue, Oakridge"`
  - `invoiceNumber`: `"OPL-2026-901"` (`method: "PDF_TEXT"`, `sourceText: "Invoice #: OPL-2026-901"`, `status: "extracted"`)
  - `invoiceDate`: `"2026-12-05"`, `subtotal`: `12000`, `tax`: `960`, `grandTotal`: `12960`, `lineItemsCount`: `1`
  - `initialStatus`: `"pending_review"`
  - Manual clerk `POST /api/invoices/INV-1013/verify`: HTTP `200`
- **Result:** **PASS**

### Test Case 2 — Scanned Image-Based PDF (Zero Embedded Text)
- **Input Document:** Raster-only PDF (`scanned_invoice_batch.pdf`) containing a PNG image with zero PDF text operators.
- **Actual Observed Result (`INV-1014`):**
  - HTTP `201`
  - `extractionSource`: `"OCR"`, `extractionMethod`: `"pdf_scanned_ocr"`, `ocrUsed`: `true`, `ocrErrors`: `[]`
  - `vendorName`: `"Valley Roadworks Corp"`, `invoiceNumber`: `"VRC-2026-771"`
  - `subtotal`: `3500`, `tax`: `280`, `grandTotal`: `3780`
  - `initialStatus`: `"pending_review"`, `validationIssues`: `[]`
- **Result:** **PASS**

### Test Case 2b — PNG & JPG Invoices (Tesseract.js OCR) + Unsupported File Rejection
- **Actual Observed Results:**
  - PNG (`INV-1015`): HTTP `201`, `extractionSource: "OCR"`, `extractionMethod: "image_ocr"`, `vendorName: "Valley Roadworks Corp"`, `invoiceNumber: "VRC-2026-771"`, `grandTotal: 3780`
  - JPG (`INV-1016`): HTTP `201`, `extractionSource: "OCR"`, `extractionMethod: "image_ocr"`, `vendorName: "Valley Roadworks Corp"`, `invoiceNumber: "VRC-2026-771"`, `grandTotal: 3780`
  - Unsupported `.txt`: HTTP `400`, error `"Unsupported file format. Only PDF, JPG, and PNG files are accepted."`
- **Result:** **PASS**

### Test Case 3 — Missing Invoice Number
- **Input Document:** Digital PDF (`no_inv_num_doc.pdf`) for `Riverbend Water Systems` omitting an invoice number.
- **Actual Observed Result (`INV-1017`):**
  - HTTP `201`
  - `invoiceNumber`: `""` (not invented)
  - `missingFields`: `["Invoice Number"]`
  - `initialStatus`: `"flagged"`
  - `POST /api/invoices/INV-1017/verify`: HTTP `422` (verification blocked)
- **Result:** **PASS**

### Test Case 4 — Duplicate Invoice (Concurrent Upload Serialization)
- **Input:** Two simultaneous `Promise.all` uploads of `Concurrent Asphalt Co` (`CAC-2026-500`, `$2,160.00`).
- **Actual Observed Result (`INV-1018` & `INV-1019`):**
  - Both uploads returned HTTP `201`
  - `duplicateStatuses`: `["none", "confirmed"]` (first accepted as original, second caught as confirmed duplicate)
  - `POST /api/invoices/<dupId>/verify`: HTTP `422` (verification blocked)
- **Result:** **PASS**

### Test Case 5 — Incorrect Grand Total + Manual Correction + Audit Trail
- **Input Document:** Digital PDF (`mismatch_total.pdf`) for `Summit Electrical Services` (`SES-2026-331`) with `Subtotal $5,000.00`, `Tax $500.00`, and printed `Grand Total $5,900.00`.
- **Actual Observed Result (`INV-1020`):**
  - HTTP `201`
  - `initialStatus`: `"flagged"`, `detectedVariance`: `400`
  - `POST /api/invoices/INV-1020/verify` before fix: HTTP `422` (blocked)
  - `PATCH /api/invoices/INV-1020` fixing `grandTotal` to `5500`: mismatch cleared (`null`)
  - `POST /api/invoices/INV-1020/verify` after fix: HTTP `200` (verified)
  - `auditHistoryRecorded`: `true`
- **Result:** **PASS**

---

## 2. Duplicate Detection & Financial Validation Unit Checks
- Same vendor + same invoice number -> `confirmed`: **PASS**
- Different casing & extra spaces (`"  cIvIcGrId   INFRASTRUCTURE   pty "`, `" cg - 2026 - 4418 "`) -> `confirmed`: **PASS**
- Different vendor + same invoice number -> `none`: **PASS**
- Same vendor + identical amount + similar number -> `possible`: **PASS**
- Correct subtotal/tax & symmetric decimal rounding (`1.005 -> 1.01`): **PASS**
- Incorrect grand total / incorrect line sum / missing amounts / negative amounts / missing invoice number / invalid calendar date (`2026-02-31`): **PASS** (all flagged and blocked from verification).

---

## 3. API Health & Endpoint Verification
All verified returning HTTP `200`:
- `/api/health` (`{"ok":true,"service":"InvoiceGuard AI API","storageEngine":"json_serialized","extractionMode":"local_pdf_ocr_rules"}`)
- `/api/dashboard`, `/api/invoices`, `/api/invoices?status=flagged`, `/api/invoices?duplicateOnly=true`, `/api/invoices/INV-1007`, `/api/invoices/INV-1007/file`, `/api/notifications`, `/api/settings`
