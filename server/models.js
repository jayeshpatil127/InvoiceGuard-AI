import mongoose from 'mongoose';

const LineItemSchema = new mongoose.Schema(
  {
    id: String,
    description: String,
    quantity: Number,
    unitPrice: Number,
    total: Number,
    status: String,
  },
  { _id: false }
);

const InvoiceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    vendorName: { type: String, default: '' },
    vendorNorm: { type: String, default: '', index: true },
    vendorTaxId: { type: String, default: '' },
    vendorEmail: { type: String, default: '' },
    vendorAddress: { type: String, default: '' },
    department: { type: String, default: 'General Finance' },
    purchaseOrderNumber: { type: String, default: '' },
    invoiceNumber: { type: String, default: '' },
    invoiceNumberNorm: { type: String, default: '', index: true },
    invoiceDate: { type: String, default: '' },
    dueDate: { type: String, default: '' },
    currency: { type: String, default: 'USD' },
    lineItems: { type: [LineItemSchema], default: [] },
    subtotal: { type: Number, default: null },
    tax: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: null },
    status: {
      type: String,
      enum: ['pending_review', 'verified', 'flagged', 'duplicate'],
      default: 'pending_review',
      index: true,
    },
    duplicateStatus: {
      type: String,
      enum: ['none', 'possible', 'confirmed'],
      default: 'none',
    },
    duplicateMatch: { type: mongoose.Schema.Types.Mixed, default: null },
    duplicateConfirmedManually: { type: Boolean, default: false },
    duplicateDismissed: { type: Boolean, default: false },
    fieldStatuses: { type: mongoose.Schema.Types.Mixed, default: {} },
    fieldExtraction: { type: mongoose.Schema.Types.Mixed, default: {} },
    invalidDateNotices: { type: [String], default: [] },
    validationIssues: { type: [mongoose.Schema.Types.Mixed], default: [] },
    flagReasons: { type: [String], default: [] },
    manualFlagReasons: { type: [String], default: [] },
    missingFields: { type: [String], default: [] },
    amountMismatch: { type: mongoose.Schema.Types.Mixed, default: null },
    storedFileName: String,
    fileName: String,
    fileMimeType: String,
    fileSize: Number,
    fileUrl: String,
    pageCount: Number,
    extractionSource: String,
    uploadedAt: String,
    updatedAt: String,
    uploadedBy: String,
    verifiedBy: { type: String, default: null },
    verifiedAt: { type: String, default: null },
    notes: { type: String, default: '' },
  },
  { minimize: false }
);

InvoiceSchema.index({ vendorNorm: 1, invoiceNumberNorm: 1 });

const ActivitySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  type: String,
  invoiceId: { type: String, default: null },
  invoiceNumber: { type: String, default: null },
  vendorName: String,
  actor: String,
  message: String,
  timestamp: String,
});

const NotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  title: String,
  description: String,
  invoiceId: { type: String, default: null },
  severity: String,
  read: Boolean,
  timestamp: String,
});

const SettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'council_settings' },
  councilName: String,
  departmentName: String,
  defaultCurrency: String,
  fiscalYearStart: String,
  amountTolerance: Number,
  requirePurchaseOrder: Boolean,
  strictDuplicateCheck: Boolean,
  autoFlagMismatches: Boolean,
  emailNotifications: Boolean,
  officerName: String,
  officerRole: String,
  officerEmail: String,
});

export const InvoiceModel = mongoose.models.Invoice || mongoose.model('Invoice', InvoiceSchema);
export const ActivityModel = mongoose.models.Activity || mongoose.model('Activity', ActivitySchema);
export const NotificationModel =
  mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
export const SettingsModel = mongoose.models.Settings || mongoose.model('Settings', SettingsSchema);
