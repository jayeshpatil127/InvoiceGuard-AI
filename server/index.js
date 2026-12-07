import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateInvoice, canVerifyInvoice, roundCurrency } from './validation.js';
import { generateInvoicePdf } from './pdfGenerator.js';
import { seedInvoices, seedActivities, seedNotifications, defaultSettings } from './seedData.js';
import { validateAndExtractInvoiceFile } from './extractor.js';
import { StorageEngine, dbMutex } from './storage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storageEngine = new StorageEngine({ dbPath: DB_PATH });

let db = {
  invoices: [],
  activities: [],
  notifications: [],
  settings: { ...defaultSettings },
};

async function saveDb() {
  await storageEngine.saveState(db);
}

function reevaluateAll() {
  db.invoices = db.invoices.map((inv) =>
    evaluateInvoice(inv, db.invoices, db.settings, { preserveReviewedFields: true })
  );
}

async function initDb() {
  await storageEngine.connect();
  const loaded = await storageEngine.loadState();

  if (loaded && Array.isArray(loaded.invoices) && loaded.invoices.length > 0) {
    db = {
      invoices: loaded.invoices || [],
      activities: loaded.activities || [],
      notifications: loaded.notifications || [],
      settings: { ...defaultSettings, ...(loaded.settings || {}) },
    };
    for (const inv of db.invoices) {
      if (inv.storedFileName) {
        const fp = path.join(UPLOADS_DIR, inv.storedFileName);
        if (!fs.existsSync(fp) && inv.fileMimeType === 'application/pdf') {
          await generateInvoicePdf(inv, fp);
        }
      }
    }
    reevaluateAll();
    await saveDb();
    return;
  }

  const seededWithFiles = [];
  for (const raw of seedInvoices) {
    const storedFileName = `${raw.id}.pdf`;
    const filePath = path.join(UPLOADS_DIR, storedFileName);
    const pdfMeta = await generateInvoicePdf(raw, filePath);
    seededWithFiles.push({
      ...raw,
      storedFileName,
      fileName: `${raw.invoiceNumber || raw.id}.pdf`,
      fileMimeType: 'application/pdf',
      fileSize: pdfMeta.fileSize,
      fileUrl: `/api/invoices/${raw.id}/file`,
      pageCount: pdfMeta.pageCount,
      extractionSource: 'seeded_demo',
    });
  }

  db = {
    invoices: seededWithFiles,
    activities: [...seedActivities],
    notifications: [...seedNotifications],
    settings: { ...defaultSettings },
  };
  reevaluateAll();
  await saveDb();
}

function addActivity({ type, invoiceId, invoiceNumber, vendorName, actor, message }) {
  db.activities.unshift({
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    invoiceId,
    invoiceNumber,
    vendorName,
    actor: actor || db.settings.officerName || 'Elena Vance',
    message,
    timestamp: new Date().toISOString(),
  });
  db.activities = db.activities.slice(0, 40);
}

function addNotification({ title, description, invoiceId, severity }) {
  db.notifications.unshift({
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    description,
    invoiceId,
    severity,
    read: false,
    timestamp: new Date().toISOString(),
  });
  db.notifications = db.notifications.slice(0, 30);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase() || '.bin';
    cb(null, `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
    const allowedExt = /\.(pdf|png|jpe?g)$/i.test(file.originalname);
    if (allowedMimes.includes(file.mimetype) || allowedExt) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Only PDF, JPG, and PNG files are accepted.'));
    }
  },
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'InvoiceGuard AI API',
    storageEngine: storageEngine.mode,
    extractionMode: 'local_pdf_ocr_rules',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/dashboard', (_req, res) => {
  const invoices = db.invoices;
  const totalInvoices = invoices.length;
  const pendingReview = invoices.filter((i) => i.status === 'pending_review').length;
  const verifiedInvoices = invoices.filter((i) => i.status === 'verified').length;
  const flaggedInvoices = invoices.filter((i) => i.status === 'flagged').length;
  const duplicateInvoices = invoices.filter(
    (i) => i.status === 'duplicate' || i.duplicateStatus !== 'none'
  ).length;

  const totalValue = roundCurrency(
    invoices.reduce((sum, i) => sum + Number(i.grandTotal || 0), 0)
  );
  const verifiedValue = roundCurrency(
    invoices
      .filter((i) => i.status === 'verified')
      .reduce((sum, i) => sum + Number(i.grandTotal || 0), 0)
  );
  const atRiskValue = roundCurrency(
    invoices
      .filter((i) => i.status === 'flagged' || i.status === 'duplicate' || i.duplicateStatus !== 'none')
      .reduce((sum, i) => sum + Number(i.grandTotal || 0), 0)
  );

  const recentInvoices = [...invoices]
    .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))
    .slice(0, 6);

  const statusDistribution = [
    { key: 'verified', label: 'Verified', count: verifiedInvoices, amount: verifiedValue },
    {
      key: 'pending_review',
      label: 'Pending Review',
      count: pendingReview,
      amount: roundCurrency(
        invoices
          .filter((i) => i.status === 'pending_review')
          .reduce((s, i) => s + Number(i.grandTotal || 0), 0)
      ),
    },
    {
      key: 'flagged',
      label: 'Flagged',
      count: flaggedInvoices,
      amount: roundCurrency(
        invoices
          .filter((i) => i.status === 'flagged')
          .reduce((s, i) => s + Number(i.grandTotal || 0), 0)
      ),
    },
    {
      key: 'duplicate',
      label: 'Duplicates',
      count: duplicateInvoices,
      amount: roundCurrency(
        invoices
          .filter((i) => i.status === 'duplicate' || i.duplicateStatus !== 'none')
          .reduce((s, i) => s + Number(i.grandTotal || 0), 0)
      ),
    },
  ];

  res.json({
    stats: {
      totalInvoices,
      pendingReview,
      verifiedInvoices,
      flaggedInvoices,
      duplicateInvoices,
      totalValue,
      verifiedValue,
      atRiskValue,
    },
    recentInvoices,
    activities: db.activities.slice(0, 8),
    statusDistribution,
  });
});

app.get('/api/invoices', (req, res) => {
  const {
    search = '',
    status = 'all',
    dateFrom = '',
    dateTo = '',
    sortBy = 'uploadedAt',
    sortDir = 'desc',
    page = '1',
    pageSize = '10',
    duplicateOnly = 'false',
  } = req.query;

  let list = [...db.invoices];

  if (duplicateOnly === 'true') {
    list = list.filter((i) => i.status === 'duplicate' || i.duplicateStatus !== 'none');
  } else if (status && status !== 'all') {
    if (status === 'duplicate') {
      list = list.filter((i) => i.status === 'duplicate' || i.duplicateStatus !== 'none');
    } else {
      list = list.filter((i) => i.status === status);
    }
  }

  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    list = list.filter(
      (i) =>
        (i.vendorName || '').toLowerCase().includes(q) ||
        (i.invoiceNumber || '').toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        (i.department || '').toLowerCase().includes(q) ||
        (i.purchaseOrderNumber || '').toLowerCase().includes(q)
    );
  }

  if (dateFrom) {
    list = list.filter((i) => i.invoiceDate && i.invoiceDate >= String(dateFrom));
  }
  if (dateTo) {
    list = list.filter((i) => i.invoiceDate && i.invoiceDate <= String(dateTo));
  }

  const dir = sortDir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    let va = a[sortBy];
    let vb = b[sortBy];
    if (sortBy === 'grandTotal') {
      return (Number(va || 0) - Number(vb || 0)) * dir;
    }
    va = String(va || '').toLowerCase();
    vb = String(vb || '').toLowerCase();
    if (va < vb) return -1 * dir;
    if (va > vb) return 1 * dir;
    return 0;
  });

  const totalCount = list.length;
  const pageNum = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const sizeNum = Math.max(1, Math.min(100, Number.parseInt(String(pageSize), 10) || 10));
  const totalPages = Math.max(1, Math.ceil(totalCount / sizeNum));
  const safePage = Math.min(pageNum, totalPages);
  const start = (safePage - 1) * sizeNum;
  const items = list.slice(start, start + sizeNum);

  res.json({
    items,
    totalCount,
    page: safePage,
    pageSize: sizeNum,
    totalPages,
  });
});

app.get('/api/invoices/:id', (req, res) => {
  const inv = db.invoices.find((i) => i.id === req.params.id);
  if (!inv) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  return res.json(inv);
});

app.get('/api/invoices/:id/file', (req, res) => {
  const inv = db.invoices.find((i) => i.id === req.params.id);
  if (!inv || !inv.storedFileName) {
    return res.status(404).json({ error: 'Document file not found.' });
  }
  const filePath = path.join(UPLOADS_DIR, inv.storedFileName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Document file missing on disk.' });
  }
  const isDownload = req.query.download === '1';
  res.setHeader('Content-Type', inv.fileMimeType || 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${inv.fileName || inv.storedFileName}"`
  );
  return res.sendFile(filePath);
});

app.post('/api/invoices/upload', (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No invoice file provided.' });
    }

    const tempPath = req.file.path;
    try {
      // Heavy CPU/IO extraction runs before acquiring DB write lock
      const { pageCount, fileSize, extractionMeta, extracted } =
        await validateAndExtractInvoiceFile(tempPath, req.file.originalname, req.file.mimetype);

      // Serialize ID generation, duplicate detection, insertion, and persistence inside dbMutex
      const newInvoice = await dbMutex.runExclusive(async () => {
        const nextNum =
          db.invoices.reduce((max, i) => {
            const n = Number.parseInt(i.id.replace(/\D/g, ''), 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 1000) + 1;

        const id = `INV-${nextNum}`;
        const now = new Date().toISOString();

        let candidate = {
          id,
          ...extracted,
          status: 'pending_review',
          storedFileName: req.file.filename,
          fileName: req.file.originalname,
          fileMimeType:
            req.file.mimetype ||
            (req.file.originalname.toLowerCase().endsWith('.png')
              ? 'image/png'
              : req.file.originalname.toLowerCase().endsWith('.pdf')
                ? 'application/pdf'
                : 'image/jpeg'),
          fileSize,
          fileUrl: `/api/invoices/${id}/file`,
          pageCount,
          uploadedAt: now,
          updatedAt: now,
          uploadedBy: db.settings.officerName || 'Elena Vance',
          verifiedBy: null,
          verifiedAt: null,
        };

        candidate = evaluateInvoice(candidate, db.invoices, db.settings, {
          preserveReviewedFields: true,
        });

        const hasCriticalError = candidate.validationIssues.some((v) => v.severity === 'error');
        const missingEssential = candidate.missingFields.some((f) =>
          ['Vendor Name', 'Invoice Number', 'Invoice Date', 'Subtotal', 'Grand Total'].includes(f)
        );

        // AI NEVER auto-verifies. Route duplicates & critical anomalies cleanly.
        if (candidate.duplicateStatus !== 'none') {
          candidate.status = 'duplicate';
        } else if (
          db.settings.autoFlagMismatches &&
          (candidate.amountMismatch !== null || hasCriticalError || missingEssential)
        ) {
          candidate.status = 'flagged';
        }

        db.invoices.unshift(candidate);

        addActivity({
          type:
            candidate.status === 'duplicate'
              ? 'duplicate_detected'
              : candidate.status === 'flagged'
                ? 'flagged'
                : 'uploaded',
          invoiceId: candidate.id,
          invoiceNumber: candidate.invoiceNumber || '(Missing #)',
          vendorName: candidate.vendorName || '(Unknown Vendor)',
          actor: db.settings.officerName,
          message:
            candidate.status === 'duplicate'
              ? `Uploaded via ${extractionMeta.extractionMethod} and flagged as ${candidate.duplicateStatus} duplicate`
              : candidate.status === 'flagged'
                ? `Uploaded via ${extractionMeta.extractionMethod} and auto-flagged for validation/missing-field review`
                : `Uploaded via ${extractionMeta.extractionMethod} (${candidate.pageCount} page${candidate.pageCount > 1 ? 's' : ''})`,
        });

        if (candidate.status === 'duplicate' || candidate.status === 'flagged') {
          addNotification({
            title:
              candidate.status === 'duplicate'
                ? `${candidate.duplicateStatus === 'confirmed' ? 'Confirmed' : 'Possible'} duplicate uploaded`
                : 'Uploaded invoice flagged for review',
            description: `${candidate.vendorName || 'Unknown Vendor'} (${candidate.invoiceNumber || 'Missing #'}) requires officer review.`,
            invoiceId: candidate.id,
            severity:
              candidate.status === 'flagged' || candidate.duplicateStatus === 'confirmed'
                ? 'danger'
                : 'warning',
          });
        }

        await saveDb();
        return candidate;
      });

      return res.status(201).json({ ...newInvoice, extractionMeta });
    } catch (parseErr) {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
      return res.status(400).json({
        error: parseErr instanceof Error ? parseErr.message : 'Unable to process uploaded invoice.',
      });
    }
  });
});

app.patch('/api/invoices/:id', async (req, res) => {
  const result = await dbMutex.runExclusive(async () => {
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) return null;

    const existing = db.invoices[idx];
    const updates = req.body || {};

    const merged = {
      ...existing,
      vendorName: updates.vendorName !== undefined ? String(updates.vendorName) : existing.vendorName,
      vendorTaxId: updates.vendorTaxId !== undefined ? String(updates.vendorTaxId) : existing.vendorTaxId,
      vendorEmail: updates.vendorEmail !== undefined ? String(updates.vendorEmail) : existing.vendorEmail,
      vendorAddress: updates.vendorAddress !== undefined ? String(updates.vendorAddress) : existing.vendorAddress,
      department: updates.department !== undefined ? String(updates.department) : existing.department,
      purchaseOrderNumber:
        updates.purchaseOrderNumber !== undefined
          ? String(updates.purchaseOrderNumber)
          : existing.purchaseOrderNumber,
      invoiceNumber:
        updates.invoiceNumber !== undefined ? String(updates.invoiceNumber) : existing.invoiceNumber,
      invoiceDate: updates.invoiceDate !== undefined ? String(updates.invoiceDate) : existing.invoiceDate,
      dueDate: updates.dueDate !== undefined ? String(updates.dueDate) : existing.dueDate,
      currency: updates.currency !== undefined ? String(updates.currency) : existing.currency,
      lineItems: Array.isArray(updates.lineItems) ? updates.lineItems : existing.lineItems,
      subtotal:
        updates.subtotal !== undefined
          ? updates.subtotal === null || updates.subtotal === ''
            ? null
            : Number(updates.subtotal)
          : existing.subtotal,
      tax: updates.tax !== undefined ? Number(updates.tax) : existing.tax,
      discount: updates.discount !== undefined ? Number(updates.discount) : existing.discount,
      grandTotal:
        updates.grandTotal !== undefined
          ? updates.grandTotal === null || updates.grandTotal === ''
            ? null
            : Number(updates.grandTotal)
          : existing.grandTotal,
      invalidDateNotices:
        updates.invoiceDate !== undefined || updates.dueDate !== undefined
          ? []
          : existing.invalidDateNotices || [],
      notes: updates.notes !== undefined ? String(updates.notes) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    const evaluated = evaluateInvoice(merged, db.invoices, db.settings, {
      preserveReviewedFields: false,
    });

    if (evaluated.duplicateStatus !== 'none') {
      evaluated.status = 'duplicate';
    } else if (
      evaluated.status === 'verified' &&
      (evaluated.amountMismatch || evaluated.validationIssues.some((v) => v.severity === 'error'))
    ) {
      evaluated.status = 'flagged';
      evaluated.verifiedBy = null;
      evaluated.verifiedAt = null;
    }

    db.invoices[idx] = evaluated;
    reevaluateAll();

    addActivity({
      type: 'edited',
      invoiceId: evaluated.id,
      invoiceNumber: evaluated.invoiceNumber || '(Missing #)',
      vendorName: evaluated.vendorName || '(Unknown Vendor)',
      actor: db.settings.officerName,
      message: 'Updated extracted invoice fields and re-validated totals',
    });

    await saveDb();
    return db.invoices.find((i) => i.id === evaluated.id);
  });

  if (!result) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  return res.json(result);
});

app.post('/api/invoices/:id/verify', async (req, res) => {
  const outcome = await dbMutex.runExclusive(async () => {
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) return { status: 404, body: { error: 'Invoice not found.' } };

    const evaluated = evaluateInvoice(db.invoices[idx], db.invoices, db.settings, {
      preserveReviewedFields: false,
    });
    const check = canVerifyInvoice(evaluated);

    if (!check.allowed) {
      return {
        status: 422,
        body: {
          error:
            'Invoice cannot be verified while critical mismatches, missing required fields, or active duplicates remain.',
          reasons: check.reasons,
        },
      };
    }

    const now = new Date().toISOString();
    evaluated.status = 'verified';
    evaluated.manualFlagReasons = [];
    evaluated.flagReasons = [];
    evaluated.verifiedBy = db.settings.officerName || 'Elena Vance';
    evaluated.verifiedAt = now;
    evaluated.updatedAt = now;

    db.invoices[idx] = evaluated;
    reevaluateAll();

    addActivity({
      type: 'verified',
      invoiceId: evaluated.id,
      invoiceNumber: evaluated.invoiceNumber,
      vendorName: evaluated.vendorName,
      actor: db.settings.officerName,
      message: `Verified and approved (${evaluated.currency} ${Number(evaluated.grandTotal).toFixed(2)})`,
    });

    await saveDb();
    return { status: 200, body: db.invoices.find((i) => i.id === evaluated.id) };
  });

  return res.status(outcome.status).json(outcome.body);
});

app.post('/api/invoices/:id/flag', async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    return res.status(400).json({ error: 'Please provide a reason for flagging this invoice.' });
  }

  const updated = await dbMutex.runExclusive(async () => {
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) return null;

    const inv = db.invoices[idx];
    const now = new Date().toISOString();
    const manualReasons = [...new Set([...(inv.manualFlagReasons || []), reason])];

    db.invoices[idx] = {
      ...inv,
      status: 'flagged',
      manualFlagReasons: manualReasons,
      verifiedBy: null,
      verifiedAt: null,
      updatedAt: now,
    };
    reevaluateAll();

    const item = db.invoices.find((i) => i.id === inv.id);
    addActivity({
      type: 'flagged',
      invoiceId: item.id,
      invoiceNumber: item.invoiceNumber || '(Missing #)',
      vendorName: item.vendorName || '(Unknown Vendor)',
      actor: db.settings.officerName,
      message: `Flagged for review: ${reason}`,
    });

    addNotification({
      title: 'Invoice flagged for review',
      description: `${item.vendorName || 'Unknown Vendor'} (${item.invoiceNumber || 'Missing #'}): ${reason}`,
      invoiceId: item.id,
      severity: 'danger',
    });

    await saveDb();
    return item;
  });

  if (!updated) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  return res.json(updated);
});

app.post('/api/invoices/:id/duplicate-resolution', async (req, res) => {
  const { action } = req.body || {};
  if (action !== 'confirm' && action !== 'dismiss') {
    return res.status(400).json({ error: 'Invalid duplicate resolution action.' });
  }

  const updated = await dbMutex.runExclusive(async () => {
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) return null;

    const inv = db.invoices[idx];
    const now = new Date().toISOString();

    if (action === 'confirm') {
      db.invoices[idx] = {
        ...inv,
        status: 'duplicate',
        duplicateConfirmedManually: true,
        duplicateDismissed: false,
        updatedAt: now,
      };
      reevaluateAll();
      const item = db.invoices.find((i) => i.id === inv.id);
      addActivity({
        type: 'duplicate_detected',
        invoiceId: item.id,
        invoiceNumber: item.invoiceNumber,
        vendorName: item.vendorName,
        actor: db.settings.officerName,
        message: 'Confirmed as duplicate invoice and blocked from payment',
      });
      await saveDb();
      return item;
    }

    db.invoices[idx] = {
      ...inv,
      status: 'pending_review',
      duplicateConfirmedManually: false,
      duplicateDismissed: true,
      updatedAt: now,
    };
    reevaluateAll();
    const item = db.invoices.find((i) => i.id === inv.id);
    addActivity({
      type: 'edited',
      invoiceId: item.id,
      invoiceNumber: item.invoiceNumber,
      vendorName: item.vendorName,
      actor: db.settings.officerName,
      message: 'Dismissed duplicate warning and moved invoice to Pending Review',
    });
    await saveDb();
    return item;
  });

  if (!updated) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  return res.json(updated);
});

app.get('/api/notifications', (_req, res) => {
  res.json(db.notifications);
});

app.post('/api/notifications/read-all', async (_req, res) => {
  await dbMutex.runExclusive(async () => {
    db.notifications = db.notifications.map((n) => ({ ...n, read: true }));
    await saveDb();
  });
  res.json(db.notifications);
});

app.patch('/api/notifications/:id/read', async (req, res) => {
  await dbMutex.runExclusive(async () => {
    db.notifications = db.notifications.map((n) =>
      n.id === req.params.id ? { ...n, read: true } : n
    );
    await saveDb();
  });
  res.json(db.notifications);
});

app.get('/api/settings', (_req, res) => {
  res.json(db.settings);
});

app.put('/api/settings', async (req, res) => {
  const payload = req.body || {};
  await dbMutex.runExclusive(async () => {
    db.settings = {
      ...db.settings,
      ...payload,
      amountTolerance: Math.max(0, Number(payload.amountTolerance ?? db.settings.amountTolerance)),
    };
    reevaluateAll();
    addActivity({
      type: 'settings',
      invoiceId: null,
      invoiceNumber: null,
      vendorName: 'System Configuration',
      actor: db.settings.officerName,
      message: 'Updated validation tolerances and council finance preferences',
    });
    await saveDb();
  });
  res.json(db.settings);
});

const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 3001);

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(
      `InvoiceGuard AI API listening on http://localhost:${PORT} [storage=${storageEngine.mode}, extraction=local_pdf_ocr_rules]`
    );
  });
});
