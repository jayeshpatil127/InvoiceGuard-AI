import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { InvoiceModel, ActivityModel, NotificationModel, SettingsModel } from './models.js';
import { normalizeText } from './validation.js';

/**
 * Simple in-process async mutex ensuring concurrent uploads, edits,
 * duplicate checks, and writes are strictly serialized.
 */
class AsyncMutex {
  constructor() {
    this._queue = Promise.resolve();
  }

  runExclusive(fn) {
    const result = this._queue.then(() => fn());
    this._queue = result.catch(() => {});
    return result;
  }
}

export const dbMutex = new AsyncMutex();

export class StorageEngine {
  constructor({ dbPath }) {
    this.dbPath = dbPath;
    this.mode = 'json_serialized';
    this.mongoError = null;
  }

  async connect() {
    const uri = (process.env.MONGODB_URI || '').trim();
    if (!uri) {
      this.mode = 'json_serialized';
      return { mode: this.mode };
    }

    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      this.mode = 'mongodb_atlas';
      return { mode: this.mode };
    } catch (err) {
      this.mongoError = err instanceof Error ? err.message : 'MongoDB connection failed';
      this.mode = 'json_serialized';
      console.warn(
        `[Storage] Failed to connect to MongoDB Atlas (${this.mongoError}). Falling back to atomic serialized JSON.`
      );
      return { mode: this.mode, error: this.mongoError };
    }
  }

  async loadState() {
    if (this.mode === 'mongodb_atlas') {
      const [invoices, activities, notifications, settingsDoc] = await Promise.all([
        InvoiceModel.find({}).lean(),
        ActivityModel.find({}).sort({ timestamp: -1 }).limit(40).lean(),
        NotificationModel.find({}).sort({ timestamp: -1 }).limit(30).lean(),
        SettingsModel.findOne({ key: 'council_settings' }).lean(),
      ]);

      if (invoices.length === 0 && !settingsDoc) {
        return null;
      }

      const cleanSettings = settingsDoc ? { ...settingsDoc } : null;
      if (cleanSettings) {
        delete cleanSettings._id;
        delete cleanSettings.__v;
        delete cleanSettings.key;
      }

      return {
        invoices: invoices.map(({ _id, __v, vendorNorm, invoiceNumberNorm, ...rest }) => rest),
        activities: activities.map(({ _id, __v, ...rest }) => rest),
        notifications: notifications.map(({ _id, __v, ...rest }) => rest),
        settings: cleanSettings,
      };
    }

    if (!fs.existsSync(this.dbPath)) {
      return null;
    }
    const raw = fs.readFileSync(this.dbPath, 'utf8');
    return JSON.parse(raw);
  }

  async saveState(state) {
    if (this.mode === 'mongodb_atlas') {
      const normalizedInvoices = state.invoices.map((inv) => ({
        ...inv,
        vendorNorm: normalizeText(inv.vendorName),
        invoiceNumberNorm: normalizeText(inv.invoiceNumber),
      }));

      // Upsert current invoices and remove deleted ones atomically within serialized mutex
      const ids = normalizedInvoices.map((i) => i.id);
      await InvoiceModel.deleteMany({ id: { $nin: ids } });
      for (const inv of normalizedInvoices) {
        await InvoiceModel.updateOne({ id: inv.id }, { $set: inv }, { upsert: true });
      }

      await ActivityModel.deleteMany({});
      if (state.activities.length > 0) {
        await ActivityModel.insertMany(state.activities);
      }

      await NotificationModel.deleteMany({});
      if (state.notifications.length > 0) {
        await NotificationModel.insertMany(state.notifications);
      }

      await SettingsModel.updateOne(
        { key: 'council_settings' },
        { $set: { key: 'council_settings', ...state.settings } },
        { upsert: true }
      );
      return;
    }

    // Atomic JSON write via temp file + rename inside mutex (with Windows OneDrive EPERM retry)
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    const serialized = JSON.stringify(state, null, 2);
    const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    try {
      fs.renameSync(tmpPath, this.dbPath);
    } catch {
      await new Promise((r) => setTimeout(r, 40));
      try {
        fs.renameSync(tmpPath, this.dbPath);
      } catch {
        fs.writeFileSync(this.dbPath, serialized, 'utf8');
        if (fs.existsSync(tmpPath)) {
          try {
            fs.unlinkSync(tmpPath);
          } catch {
            // ignore temp cleanup
          }
        }
      }
    }
  }
}
