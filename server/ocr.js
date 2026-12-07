import zlib from 'node:zlib';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { createWorker } from 'tesseract.js';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

let ocrWorkerPromise = null;

async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('eng');
  }
  return ocrWorkerPromise;
}

/**
 * Groups pdfjs text items into readable lines using Y-coordinate proximity.
 */
function textItemsToLines(items) {
  const rows = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const text = item.str.trim();
    if (!text) continue;
    const y = Array.isArray(item.transform) ? Math.round(item.transform[5] / 4) * 4 : 0;
    const x = Array.isArray(item.transform) ? item.transform[4] : 0;
    let row = rows.find((r) => Math.abs(r.y - y) <= 4);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, text });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text)
        .join(' ')
    )
    .join('\n');
}

/**
 * Extracts raster page images embedded inside scanned PDFs
 * (DCTDecode JPEG & FlateDecode RGB/RGBA/Grayscale).
 */
async function extractImagesFromScannedPdf(buffer) {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const imageBuffers = [];
  const warnings = [];

  for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const subtype = obj.dict.get(PDFName.of('Subtype'));
    if (subtype !== PDFName.of('Image')) continue;

    const w = obj.dict.get(PDFName.of('Width'))?.asNumber?.() || 0;
    const h = obj.dict.get(PDFName.of('Height'))?.asNumber?.() || 0;
    const filter = obj.dict.get(PDFName.of('Filter'))?.toString?.() || '';

    // Skip tiny 1px masks/icons
    if (w < 80 || h < 80) continue;

    if (filter.includes('DCTDecode')) {
      imageBuffers.push(Buffer.from(obj.contents));
      continue;
    }

    if (filter.includes('FlateDecode')) {
      try {
        const raw = zlib.inflateSync(Buffer.from(obj.contents));
        const channels = Math.round(raw.length / (w * h));
        if (![1, 3, 4].includes(channels)) {
          warnings.push(`Skipped image stream with unsupported channel layout (${channels}).`);
          continue;
        }

        const canvas = createCanvas(w, h);
        const ctx = canvas.getContext('2d');
        const imgData = ctx.createImageData(w, h);
        for (let i = 0, j = 0; i < w * h; i++) {
          if (channels === 3) {
            imgData.data[j++] = raw[i * 3];
            imgData.data[j++] = raw[i * 3 + 1];
            imgData.data[j++] = raw[i * 3 + 2];
            imgData.data[j++] = 255;
          } else if (channels === 4) {
            imgData.data[j++] = raw[i * 4];
            imgData.data[j++] = raw[i * 4 + 1];
            imgData.data[j++] = raw[i * 4 + 2];
            imgData.data[j++] = raw[i * 4 + 3];
          } else {
            const g = raw[i];
            imgData.data[j++] = g;
            imgData.data[j++] = g;
            imgData.data[j++] = g;
            imgData.data[j++] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        imageBuffers.push(canvas.toBuffer('image/png'));
      } catch (err) {
        warnings.push(
          `Unable to decode FlateDecode image stream: ${err instanceof Error ? err.message : 'unknown error'}`
        );
      }
    } else if (filter) {
      warnings.push(`Unsupported embedded PDF image compression (${filter}).`);
    }
  }

  return { images: imageBuffers.slice(0, 6), warnings };
}

export async function runTesseractOnBuffer(imageBuffer) {
  try {
    const worker = await getOcrWorker();
    const result = await worker.recognize(imageBuffer);
    return {
      ok: true,
      text: (result?.data?.text || '').trim(),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      text: '',
      error: err instanceof Error ? err.message : 'Tesseract OCR failed on image buffer.',
    };
  }
}

/**
 * Extracts text from digital PDFs via pdfjs-dist, and automatically falls back
 * to extracting raster images + Tesseract.js OCR when a PDF is scanned/image-based.
 * For PNG/JPG images, runs Tesseract.js OCR directly.
 */
export async function extractDocumentTextAndOcr(buffer, mimeType, originalName) {
  const lower = originalName.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lower.endsWith('.pdf');

  if (!isPdf) {
    const ocr = await runTesseractOnBuffer(buffer);
    return {
      pageCount: 1,
      baseMethod: 'OCR',
      extractionMethod: 'image_ocr',
      ocrUsed: true,
      ocrErrors: ocr.ok ? [] : [ocr.error],
      text: ocr.text,
    };
  }

  let pdfDoc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    throw new Error(
      `Failed to read PDF via pdfjs-dist: ${err instanceof Error ? err.message : 'corrupted or encrypted PDF'}`
    );
  }

  const pageCount = Math.max(1, pdfDoc.numPages);
  const pageTexts = [];

  try {
    for (let p = 1; p <= pageCount; p++) {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      const pageText = textItemsToLines(textContent.items || []);
      if (pageText) pageTexts.push(pageText);
    }
  } finally {
    await pdfDoc.destroy();
  }

  const combinedDigitalText = pageTexts.join('\n').trim();
  const alphaNumCount = combinedDigitalText.replace(/[^a-zA-Z0-9]/g, '').length;

  // Digital PDF with embedded text
  if (alphaNumCount >= 25) {
    return {
      pageCount,
      baseMethod: 'PDF_TEXT',
      extractionMethod: 'pdf_digital_text',
      ocrUsed: false,
      ocrErrors: [],
      text: combinedDigitalText,
    };
  }

  // Scanned / image-based PDF: extract embedded raster page images and run Tesseract.js OCR
  const { images: scannedImages, warnings } = await extractImagesFromScannedPdf(buffer);
  const ocrTexts = [];
  const ocrErrors = [...warnings];

  if (scannedImages.length === 0) {
    ocrErrors.push('No extractable raster page images found in scanned PDF.');
  }

  for (let i = 0; i < scannedImages.length; i++) {
    const ocr = await runTesseractOnBuffer(scannedImages[i]);
    if (ocr.ok && ocr.text) {
      ocrTexts.push(ocr.text);
    } else if (!ocr.ok && ocr.error) {
      ocrErrors.push(`Page image ${i + 1}: ${ocr.error}`);
    }
  }

  return {
    pageCount,
    baseMethod: 'OCR',
    extractionMethod: 'pdf_scanned_ocr',
    ocrUsed: true,
    ocrErrors,
    text: ocrTexts.join('\n').trim(),
  };
}
