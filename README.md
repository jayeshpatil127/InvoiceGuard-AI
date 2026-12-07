# InvoiceGuard AI

Enterprise municipal accounts payable and invoice review application built for a city council finance department.

> **Extraction Disclosure:**  
> This version uses local PDF text extraction, OCR, and deterministic parsing rules. It does not use a generative AI API. This reduces operating costs but limits extraction flexibility for complex and unfamiliar invoice layouts.

---

## Key Capabilities

- **Zero External AI APIs / Zero API Keys:** Runs locally without Gemini, OpenAI, Claude, or any paid external AI service.
- **Digital PDF Extraction (`pdfjs-dist`):** Extracts structured text and groups content using Y-coordinate positioning.
- **Local OCR (`Tesseract.js`):** Processes JPG and PNG invoice images, as well as scanned image-only PDFs by extracting raster page images using `pdf-lib` and `@napi-rs/canvas`, then running English OCR.
- **Rule-Based Extraction Engine (`server/ruleExtractor.js`):**
  - Extracts vendor name, vendor address, tax ID, purchase order number, invoice number, invoice date, due date, currency, subtotal, tax, discount, grand total, and line items (description, quantity, unit price, and line total).
  - Does not invent missing values. Missing fields remain `null` or empty.
  - Records per-field provenance (`PDF_TEXT`, `OCR`, or `RULE_BASED`), original matched `sourceText`, and transparent extraction status (`extracted`, `uncertain`, or `missing`).
  - Does not generate misleading AI confidence scores.
- **Duplicate Detection (`server/validation.js`):** Uses normalized vendor names and invoice numbers to identify confirmed and possible duplicates. Duplicate checks are serialized using a concurrency mutex.
- **Financial and Date Validation:**
  - Reconciles `Subtotal + Tax - Discount = Grand Total`.
  - Checks line-item calculations (`Quantity × Unit Price`).
  - Handles negative amounts, missing values, decimal rounding, and invalid calendar dates or date sequences.
- **Human-in-the-Loop Review:** Provides a split-screen interface where clerks can inspect the original invoice alongside editable extracted fields, provenance details, validation summaries, and confirmation dialogs.
  - Invoices are never automatically approved.
  - Critical financial mismatches and unresolved duplicates block verification with `HTTP 422`.

---

## Limitations and Future Extensibility

### Current Limitations

- **Complex or Unfamiliar Layouts:** Multi-column tables, wrapped descriptions, handwritten notes, and non-standard field labels may result in uncertain or missing fields that require manual review.
- **Scanned PDF Image Streams:** Embedded raster streams support `DCTDecode` (JPEG) and `FlateDecode` (RGB/RGBA/Grayscale). Fax-compressed formats such as CCITT and JBIG2 require conversion or an external PDF rasterizer.
- **Language Support:** OCR is currently configured for English (`eng`) invoice text.
- **Storage:** Uses an `AsyncMutex`-serialized atomic JSON store (`server/data/db.json`) by default, with optional MongoDB persistence through `MONGODB_URI`.

### Future Local LLM / AI Provider Extensibility

The extraction pipeline is modularized behind `server/extractor.js`:

`extractDocumentTextAndOcr` → `extractInvoiceFieldsByRules`

A self-hosted local LLM, such as Ollama running a Qwen or Llama model, or an optional cloud AI provider could be added as another extraction strategy. The deterministic financial validation and duplicate checks in `server/validation.js` would remain independent safeguards.

---

## Running the Application

### Prerequisites

- Node.js v20 or later (verified with v22.11.0).

### Installation and Commands

```bash
# 1. Install dependencies
npm install

# 2. Start the frontend and backend
npm run dev

# Frontend: http://localhost:5173
# Backend API: http://localhost:3001

# 3. Run TypeScript checks and production build
npm run build

# 4. Run automated extraction, OCR, duplicate,
# validation, and API tests
# Start the backend before running this command.
npm run test:audit
```

### Optional Environment Variables

No external AI API keys are required.

See [`.env.example`](.env.example) for configuration:

- `PORT` — Backend port (default: `3001`).
- `MONGODB_URI` — Optional MongoDB connection string. If omitted, the application uses mutex-serialized atomic JSON persistence.