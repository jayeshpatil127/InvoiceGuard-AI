# InvoiceGuard AI — The Invoice That Almost Got Paid

**Associate Developer – Early Careers Challenge**

An enterprise-style municipal accounts payable and invoice review application designed to help city council finance teams extract invoice information, detect duplicate invoices, validate financial details, and review invoices before payment approval.

**Built by:** Jayesh Patil

---

## 1. The Problem, in My Words

City council finance departments receive hundreds of supplier invoices every week, often in PDF documents or scanned images.

Manually entering invoice details into a payment system takes time and can lead to mistakes. Incorrect amounts, missed information, and duplicate invoices can result in payment errors.

I built InvoiceGuard AI to simplify this process.

The application allows finance clerks to:

- Upload supplier invoices.
- Extract important invoice information.
- Review extracted fields alongside the original document.
- Identify duplicate invoices.
- Validate financial calculations.
- Flag suspicious or incomplete invoices.
- Make the final verification decision manually.

The main goal is not to automate payment approval. It is to help finance teams identify problems before an invoice is approved.

## 2. Questions I Asked (and the Answers), and Questions I'd Still Ask

### Questions to Understand the Requirements

Before implementing a system for a real finance department, I would ask:

1. What invoice formats do suppliers usually submit: PDF, scanned PDF, JPG, or PNG?
2. Which invoice fields are mandatory before payment approval?
3. How should duplicate invoices be identified?
4. What rounding tolerance should be allowed for financial calculations?
5. Is purchase order verification required?
6. Who is authorized to verify or approve invoices?

### Questions I'd Still Ask

- Are there specific invoice templates used by the council?
- Are invoices received in languages other than English?
- Should the application integrate with an existing accounting or payment system?
- What audit and data-retention policies must be followed?
- Should duplicate detection consider invoice date and amount in addition to vendor and invoice number?

**Note:** These are proposed discovery questions. I did not conduct a real customer interview, so no customer answers are claimed.

## 3. Assumptions I Made

To proceed with the implementation, I made these assumptions:

- Invoices can be uploaded as PDF, JPG, or PNG files.
- English is the primary invoice language.
- The application should extract vendor details, invoice number, invoice dates, line items, subtotal, tax, discount, and grand total.
- Duplicate screening should use normalized vendor names and invoice numbers.
- Financial calculations should be validated before verification.
- Missing or uncertain information should be reviewed by a human.
- Critical financial mismatches and unresolved duplicates should block verification.
- Invoices should never be automatically approved based only on extracted information.
- The application should not require paid external AI APIs or API keys.

## 4. What I Built and How to Run It

### Application Features

#### A. Invoice Upload

- Drag-and-drop invoice upload.
- Supports PDF, JPG, and PNG formats.
- File validation and upload progress.
- Invoice processing feedback.

#### B. Local Invoice Extraction

The application uses local processing instead of a generative AI API.

**Digital PDF extraction**
- Uses `pdfjs-dist` to extract text from digital PDFs.
- Groups extracted text using Y-coordinate positioning.

**Image and scanned PDF OCR**
- Uses `Tesseract.js` for local English OCR.
- Processes JPG and PNG images.
- Supports scanned image-based PDFs through raster image extraction using `pdf-lib` and `@napi-rs/canvas`, for supported image stream formats.

**Rule-based extraction**

The extraction engine in `server/ruleExtractor.js` attempts to identify:

- Vendor name and address.
- Tax ID.
- Purchase order number.
- Invoice number.
- Invoice date and due date.
- Currency.
- Line-item descriptions.
- Quantity and unit price.
- Line totals.
- Subtotal, tax, discount, and grand total.

The extraction pipeline also records:

- Extraction source: `PDF_TEXT`, `OCR`, or `RULE_BASED`.
- Original matched source text.
- Field status: `extracted`, `uncertain`, or `missing`.

Missing values are not intentionally invented, and the application does not generate fake AI confidence scores.

#### C. Duplicate Detection

- Normalizes vendor names and invoice numbers.
- Identifies confirmed and possible duplicates.
- Uses a concurrency mutex to serialize duplicate checks.

#### D. Financial and Date Validation

The validation engine checks:

- Subtotal + Tax - Discount = Grand Total.
- Line-item calculations (Quantity × Unit Price).
- Missing financial values.
- Negative amounts.
- Decimal rounding.
- Calendar validity and invoice date ordering.

#### E. Human-in-the-Loop Review

The review interface provides:

- Original invoice preview.
- Editable extracted fields.
- Field-level extraction indicators.
- Source text and extraction provenance.
- Financial validation summaries.
- Audit notes.
- Flagging and verification actions.

Critical mismatches and unresolved duplicates block verification with an HTTP 422 response.

Invoices are not automatically approved.

#### F. Dashboard and Invoice Management

The application includes:

- Overview dashboard.
- All Invoices.
- Pending Review.
- Verified Invoices.
- Flagged Invoices.
- Duplicate Invoices.
- Settings.
- Search, filtering, and invoice status tracking.

### Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS |
| Icons | Lucide React |
| Backend | Node.js, Express |
| PDF Text Extraction | pdfjs-dist |
| PDF Processing | pdf-lib |
| OCR | Tesseract.js |
| Image Processing | @napi-rs/canvas |
| Extraction | Custom rule-based parser |
| Validation | JavaScript |
| Persistence | JSON storage / optional MongoDB |

### Project Structure

Important backend modules:

```text
server/
├── extractor.js
├── ruleExtractor.js
├── validation.js
├── pdfGenerator.js
├── seedData.js
├── index.js
├── data/
└── uploads/
```

### Prerequisites

- Node.js v20 or later.
- npm.

### Installation

```bash
# Clone the repository
git clone YOUR_GITHUB_REPOSITORY_URL

# Open the project folder
cd YOUR_PROJECT_FOLDER

# Install dependencies
npm install

# Start frontend and backend
npm run dev
```

**Local URLs:**

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001

### Build and Test

```bash
# TypeScript check and production build
npm run build

# Automated extraction, OCR, duplicate,
# validation, and API tests
npm run test:audit
```

Start the backend before running the audit test command if required by the project setup.

### Environment Variables

No external AI API keys are required.

Optional environment variables:

| Variable | Description |
|---|---|
| `PORT` | Backend port. Default: `3001` |
| `MONGODB_URI` | Optional MongoDB connection string |

Without `MONGODB_URI`, the application uses mutex-serialized atomic JSON persistence at `server/data/db.json`.

See `.env.example` for configuration.

## 5. How I Checked It Works

I checked the application through production build validation, API testing, invoice upload validation, duplicate detection, financial verification, and manual invoice review.

### Verification Log

| Test | Scenario | Expected Result | Actual Result |
|---|---|---|---|
| 1 | Dashboard API | Return invoice summary | Returned 12 invoices and a total of $241,061 |
| 2 | Invalid PDF upload | Reject corrupted PDF | Rejected with HTTP 400 |
| 3 | Financial mismatch — INV-1009 | Block invoice verification | Blocked with HTTP 422 |
| 4 | Duplicate invoice — INV-1011 | Block unresolved duplicate verification | Blocked with HTTP 422 |
| 5 | Duplicate matching — Northstar Municipal IT / NS-90214 | Identify matching invoice | Duplicate match confirmed |
| 6 | Invoice search | Return matching invoices | Search was tested |
| 7 | PDF streaming | Serve invoice PDF | PDF streaming was tested |
| 8 | Oakridge invoice OCR | Extract financial fields correctly | Tax and discount extraction errors were observed |

### Manual Invoice Test — Oakridge City Council

I uploaded a sample invoice containing the following values:

| Field | Expected Value |
|---|---:|
| Subtotal | $460.00 |
| Sales Tax (8%) | $36.80 |
| Discount | $0.00 |
| Grand Total | $496.80 |

Expected calculation:

```text
460.00 + 36.80 - 0.00 = 496.80
```

**Observed extraction output:**

| Field | Extracted Value | Expected Value |
|---|---:|---:|
| Subtotal | $460.00 | $460.00 |
| Tax | $0.00 | $36.80 |
| Discount | $5.00 | $0.00 |
| Grand Total | $496.80 | $496.80 |

**Issues identified:**

- Tax label recognition failed for `Sales Tax (8%)`.
- Discount parsing captured an unrelated OCR character.
- Financial validation marked the subtotal and grand total as mismatches.

**Action taken:** I flagged the invoice for manual review instead of approving it.

This test exposed weaknesses in OCR amount parsing and label recognition. These issues require correction and regression testing.

### Build and API Verification

| Check | Observed Result |
|---|---|
| TypeScript check | Passed |
| Vite production build | Passed |
| Dashboard API | Tested |
| Invoice search | Tested |
| PDF streaming | Tested |
| Invalid PDF upload | Rejected with HTTP 400 |
| Financial verification guard | Blocked with HTTP 422 |
| Duplicate verification guard | Blocked with HTTP 422 |

**Verification limitations:**

- A complete browser-based QA pass was not completed.
- Extraction accuracy across different invoice layouts has not been fully established.
- The Oakridge test exposed OCR errors that require further improvement.
- The automated `npm run test:audit` result has not yet been independently confirmed in this verification record.
- The scenarios above do not establish that five separate invoice files have all passed testing.

I documented the observed failures instead of treating incorrect extraction as successful.

## 6. How I Used AI Tools

I used **Antigravity** as an AI-assisted development tool.

It helped me with:

- Application structure and component development.
- Frontend UI implementation and refinement.
- Backend development assistance.
- Debugging and improving extraction logic.
- Generating test scenarios.
- Documentation and README preparation.

I reviewed the generated implementation and checked application behaviour through build checks, API tests, and manual invoice uploads.

### Extraction Disclosure

This version does not use a generative AI API for invoice extraction.

Invoice processing uses:

- Local PDF text extraction.
- Local OCR using Tesseract.js.
- Deterministic rule-based parsing.
- Financial and duplicate validation.

This avoids external AI API costs and API key requirements. However, it is less flexible than a generative AI-based extraction system when handling unfamiliar layouts, complex tables, and noisy scans.

AI-assisted development and AI-powered invoice extraction are different things. In this project, Antigravity assisted with development, while invoice extraction itself runs locally.

## 7. What I'd Do Next With More Time

If I had more time, I would focus on the following improvements:

1. Improve OCR accuracy for low-quality and noisy scanned invoices.
2. Improve extraction for complex tables and multi-line descriptions.
3. Add more invoice layouts and automated regression tests.
4. Improve tax and discount label recognition.
5. Add stronger audit logging and role-based access control.
6. Improve database-backed production persistence.
7. Add purchase order verification.
8. Explore a self-hosted local LLM such as Ollama for more flexible invoice extraction.
9. Integrate with existing accounting and payment systems.

My priority would be to improve extraction accuracy without weakening financial validation or human approval controls.

## 8. Demo Video

**Demo Video (3–5 minutes):** [ADD YOUR VIDEO LINK]

**GitHub Repository:** [ADD YOUR PUBLIC GITHUB REPOSITORY LINK]

**Live Application:** [ADD YOUR DEPLOYED APPLICATION LINK, IF AVAILABLE]

---

## Final Note

InvoiceGuard AI is designed to reduce manual invoice data entry and help finance clerks identify potential payment risks.

The application combines local extraction, deterministic validation, duplicate screening, and human review.

The most important principle behind this project is:

**An extracted invoice value is not automatically a verified financial value. Human review and deterministic checks remain essential before payment approval.**