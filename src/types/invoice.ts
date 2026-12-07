export type InvoiceStatus = 'pending_review' | 'verified' | 'flagged' | 'duplicate';
export type FieldStatus = 'verified' | 'needs_review' | 'error' | 'missing';
export type DuplicateStatus = 'none' | 'possible' | 'confirmed';

export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  status: FieldStatus;
}

export interface ValidationIssue {
  id: string;
  field: string;
  severity: 'error' | 'warning' | 'missing';
  message: string;
}

export interface DuplicateMatch {
  matchedInvoiceId: string;
  matchedInvoiceNumber: string;
  matchedVendorName: string;
  matchedInvoiceDate: string;
  matchedAmount: number;
  matchedStatus: InvoiceStatus;
  confidence: number;
  reason: string;
}

export type ExtractionMethod = 'PDF_TEXT' | 'OCR' | 'RULE_BASED';
export type ExtractionReliabilityStatus = 'extracted' | 'uncertain' | 'missing';

export interface FieldExtractionRecord {
  value: string | number | null;
  sourceText: string | null;
  method: ExtractionMethod;
  status: ExtractionReliabilityStatus;
}

export interface InvoiceFieldStatuses {
  vendorName: FieldStatus;
  vendorTaxId: FieldStatus;
  invoiceNumber: FieldStatus;
  invoiceDate: FieldStatus;
  dueDate: FieldStatus;
  currency: FieldStatus;
  subtotal: FieldStatus;
  tax: FieldStatus;
  discount: FieldStatus;
  grandTotal: FieldStatus;
  purchaseOrderNumber: FieldStatus;
}

export interface AmountMismatch {
  expectedTotal: number;
  extractedTotal: number;
  difference: number;
}

export interface Invoice {
  id: string;
  vendorName: string;
  vendorTaxId: string;
  vendorEmail: string;
  vendorAddress: string;
  department: string;
  purchaseOrderNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  lineItems: LineItem[];
  subtotal: number | null;
  tax: number;
  discount: number;
  grandTotal: number | null;
  status: InvoiceStatus;
  duplicateStatus: DuplicateStatus;
  duplicateMatch: DuplicateMatch | null;
  fieldStatuses: InvoiceFieldStatuses;
  fieldExtraction?: Record<string, FieldExtractionRecord>;
  invalidDateNotices?: string[];
  extractionSource?: string;
  validationIssues: ValidationIssue[];
  flagReasons: string[];
  missingFields: string[];
  amountMismatch: AmountMismatch | null;
  fileName: string;
  fileMimeType: string;
  fileSize: number;
  fileUrl: string;
  pageCount: number;
  uploadedAt: string;
  updatedAt: string;
  uploadedBy: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  notes: string;
}

export interface ActivityItem {
  id: string;
  type: 'uploaded' | 'verified' | 'flagged' | 'duplicate_detected' | 'edited' | 'settings';
  invoiceId: string | null;
  invoiceNumber: string | null;
  vendorName: string;
  actor: string;
  message: string;
  timestamp: string;
}

export interface DashboardData {
  stats: {
    totalInvoices: number;
    pendingReview: number;
    verifiedInvoices: number;
    flaggedInvoices: number;
    duplicateInvoices: number;
    totalValue: number;
    verifiedValue: number;
    atRiskValue: number;
  };
  recentInvoices: Invoice[];
  activities: ActivityItem[];
  statusDistribution: Array<{
    key: InvoiceStatus;
    label: string;
    count: number;
    amount: number;
  }>;
}

export interface InvoiceListResponse {
  items: Invoice[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  invoiceId: string | null;
  severity: 'info' | 'warning' | 'danger';
  read: boolean;
  timestamp: string;
}

export interface CouncilSettings {
  councilName: string;
  departmentName: string;
  defaultCurrency: string;
  fiscalYearStart: string;
  amountTolerance: number;
  requirePurchaseOrder: boolean;
  strictDuplicateCheck: boolean;
  autoFlagMismatches: boolean;
  emailNotifications: boolean;
  officerName: string;
  officerRole: string;
  officerEmail: string;
}
