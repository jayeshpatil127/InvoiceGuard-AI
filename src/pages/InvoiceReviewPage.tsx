import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import type { FieldExtractionRecord, FieldStatus, Invoice, LineItem } from '../types/invoice';
import { formatCurrency, formatDate } from '../utils/format';
import { DocumentViewer } from '../components/invoice/DocumentViewer';
import {
  DuplicateIndicatorBadge,
  FieldStatusIndicator,
  InvoiceStatusBadge,
} from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import { SkeletonBox } from '../components/ui/Skeleton';

function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function FieldProvenance({ meta }: { meta?: FieldExtractionRecord }) {
  if (!meta) return null;
  return (
    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#64748B] truncate" title={meta.sourceText || undefined}>
      <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono font-medium text-[#475569] shrink-0">
        {meta.method}
      </span>
      <span className="truncate">
        {meta.sourceText ? `"${meta.sourceText}"` : `status: ${meta.status}`}
      </span>
    </div>
  );
}

function getFieldBorderClass(status: FieldStatus): string {
  switch (status) {
    case 'error':
      return 'border-[#DC2626]/60 bg-red-50/30 focus:border-[#DC2626] focus:ring-[#DC2626]/15';
    case 'needs_review':
      return 'border-[#D97706]/60 bg-amber-50/25 focus:border-[#D97706] focus:ring-[#D97706]/15';
    case 'missing':
      return 'border-[#94A3B8] bg-slate-50 focus:border-[#2563EB] focus:ring-[#2563EB]/15';
    case 'verified':
    default:
      return 'border-[#E2E8F0] bg-white focus:border-[#2563EB] focus:ring-[#2563EB]/15';
  }
}

export function InvoiceReviewPage({ onChanged }: { onChanged?: () => void }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [draft, setDraft] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [resolvingDup, setResolvingDup] = useState(false);

  const [verifyDialogOpen, setVerifyDialogOpen] = useState(false);
  const [flagDialogOpen, setFlagDialogOpen] = useState(false);
  const [flagReason, setFlagReason] = useState('');
  const [dismissDupDialogOpen, setDismissDupDialogOpen] = useState(false);

  const loadInvoice = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getInvoice(id);
      setInvoice(data);
      setDraft(structuredClone(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoice.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  const isDirty = useMemo(() => {
    if (!invoice || !draft) return false;
    return JSON.stringify(invoice) !== JSON.stringify(draft);
  }, [invoice, draft]);

  // Live client-side math & field-status preview based on current draft values
  const liveEval = useMemo(() => {
    if (!draft) return null;
    const lineSum = round2(
      draft.lineItems.reduce((acc, item) => acc + Number(item.total || 0), 0)
    );
    const expectedGrandTotal = round2(
      Number(draft.subtotal || 0) + Number(draft.tax || 0) - Number(draft.discount || 0)
    );
    const subtotalDiff = Math.abs(round2(Number(draft.subtotal || 0) - lineSum));
    const grandTotalDiff = Math.abs(round2(Number(draft.grandTotal || 0) - expectedGrandTotal));

    const lineErrors = draft.lineItems.filter(
      (item) =>
        Number(item.quantity) <= 0 ||
        Number(item.unitPrice) < 0 ||
        Number(item.total) < 0 ||
        Math.abs(round2(Number(item.total) - Number(item.quantity) * Number(item.unitPrice))) > 0.05
    ).length;

    const hasNegativeHeader =
      (draft.subtotal !== null && Number(draft.subtotal) < 0) ||
      Number(draft.tax) < 0 ||
      Number(draft.discount) < 0 ||
      (draft.grandTotal !== null && Number(draft.grandTotal) < 0);

    const missingEssential: string[] = [];
    if (!draft.vendorName.trim()) missingEssential.push('Vendor Name');
    if (!draft.invoiceNumber.trim()) missingEssential.push('Invoice Number');
    if (!draft.invoiceDate.trim()) missingEssential.push('Invoice Date');
    if (!draft.currency.trim()) missingEssential.push('Currency');
    if (draft.subtotal === null || (Number(draft.subtotal) === 0 && draft.lineItems.length === 0)) {
      missingEssential.push('Subtotal');
    }
    if (draft.grandTotal === null || Number(draft.grandTotal) === 0) {
      missingEssential.push('Grand Total');
    }

    const dateOrderError =
      Boolean(draft.invoiceDate && draft.dueDate) &&
      Date.parse(draft.dueDate) < Date.parse(draft.invoiceDate);

    const hasMathError =
      hasNegativeHeader ||
      (draft.lineItems.length > 0 && subtotalDiff > 0.05) ||
      (draft.grandTotal !== null && Number(draft.grandTotal) > 0 && grandTotalDiff > 0.05) ||
      lineErrors > 0;

    const hasActiveDuplicate = draft.duplicateStatus !== 'none';
    const canVerify =
      !isDirty &&
      !hasMathError &&
      !dateOrderError &&
      missingEssential.length === 0 &&
      !hasActiveDuplicate;

    const liveFieldStatus = (key: keyof Invoice['fieldStatuses']): FieldStatus => {
      if (key === 'grandTotal') {
        if (draft.grandTotal !== null && Number(draft.grandTotal) < 0) return 'error';
        if (draft.grandTotal === null || Number(draft.grandTotal) === 0) return 'missing';
        if (grandTotalDiff > 0.05) return 'error';
        return 'verified';
      }
      if (key === 'subtotal') {
        if (draft.subtotal !== null && Number(draft.subtotal) < 0) return 'error';
        if (draft.subtotal === null || (Number(draft.subtotal) === 0 && draft.lineItems.length === 0)) {
          return 'missing';
        }
        if (draft.lineItems.length > 0 && subtotalDiff > 0.05) return 'error';
        return 'verified';
      }
      if (key === 'tax') {
        return Number(draft.tax) < 0 ? 'error' : 'verified';
      }
      if (key === 'discount') {
        return Number(draft.discount) < 0 ? 'error' : 'verified';
      }
      if (key === 'dueDate') {
        if (!draft.dueDate.trim()) return 'missing';
        if (dateOrderError) return 'error';
        return 'verified';
      }
      const val = String((draft as unknown as Record<string, unknown>)[key] || '').trim();
      if (!val) return 'missing';
      if (invoice?.fieldStatuses[key] === 'needs_review' && val === String((invoice as unknown as Record<string, unknown>)[key] || '').trim()) {
        return 'needs_review';
      }
      return 'verified';
    };

    const statusValues = (Object.keys(draft.fieldStatuses) as Array<keyof Invoice['fieldStatuses']>).map(
      (k) => liveFieldStatus(k)
    );

    return {
      lineSum,
      expectedGrandTotal,
      subtotalDiff,
      grandTotalDiff,
      lineErrors,
      missingEssential,
      dateOrderError,
      hasMathError,
      hasActiveDuplicate,
      canVerify,
      liveFieldStatus,
      counts: {
        verified: statusValues.filter((s) => s === 'verified').length,
        needs_review: statusValues.filter((s) => s === 'needs_review').length,
        error: statusValues.filter((s) => s === 'error').length + lineErrors,
        missing: statusValues.filter((s) => s === 'missing').length,
      },
    };
  }, [draft, invoice, isDirty]);

  const updateField = <K extends keyof Invoice>(field: K, value: Invoice[K]) => {
    setDraft((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const updateLineItem = (idx: number, patch: Partial<LineItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = prev.lineItems.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (patch.quantity !== undefined || patch.unitPrice !== undefined) {
          merged.total = round2(Number(merged.quantity || 0) * Number(merged.unitPrice || 0));
        }
        return merged;
      });
      return { ...prev, lineItems: next };
    });
  };

  const addLineItem = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        lineItems: [
          ...prev.lineItems,
          {
            id: `li-${Date.now()}`,
            description: '',
            quantity: 1,
            unitPrice: 0,
            total: 0,
            status: 'missing',
          },
        ],
      };
    });
  };

  const removeLineItem = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        lineItems: prev.lineItems.filter((_, i) => i !== idx),
      };
    });
  };

  const syncTotalsFromLineItems = () => {
    if (!draft || !liveEval) return;
    const sub = liveEval.lineSum;
    const grand = round2(sub + Number(draft.tax || 0) - Number(draft.discount || 0));
    setDraft({
      ...draft,
      subtotal: sub,
      grandTotal: grand,
    });
    addToast({
      variant: 'info',
      title: 'Totals recalculated from line items',
      description: `Subtotal set to ${formatCurrency(sub, draft.currency)} and Grand Total to ${formatCurrency(grand, draft.currency)}. Click Save Changes to persist.`,
    });
  };

  const handleSave = async () => {
    if (!draft || !id) return;
    setSaving(true);
    try {
      const updated = await api.updateInvoice(id, {
        vendorName: draft.vendorName,
        vendorTaxId: draft.vendorTaxId,
        vendorEmail: draft.vendorEmail,
        vendorAddress: draft.vendorAddress,
        department: draft.department,
        purchaseOrderNumber: draft.purchaseOrderNumber,
        invoiceNumber: draft.invoiceNumber,
        invoiceDate: draft.invoiceDate,
        dueDate: draft.dueDate,
        currency: draft.currency,
        lineItems: draft.lineItems,
        subtotal: draft.subtotal === null ? null : Number(draft.subtotal),
        tax: Number(draft.tax),
        discount: Number(draft.discount),
        grandTotal: draft.grandTotal === null ? null : Number(draft.grandTotal),
        notes: draft.notes,
      });
      setInvoice(updated);
      setDraft(structuredClone(updated));
      onChanged?.();
      addToast({
        variant: 'success',
        title: 'Changes saved',
        description: `Updated ${updated.invoiceNumber} and re-ran validation checks.`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to save changes',
        description: err instanceof Error ? err.message : 'Server error.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyConfirm = async () => {
    if (!id) return;
    setVerifying(true);
    try {
      const updated = await api.verifyInvoice(id);
      setInvoice(updated);
      setDraft(structuredClone(updated));
      setVerifyDialogOpen(false);
      onChanged?.();
      addToast({
        variant: 'success',
        title: 'Invoice marked as verified',
        description: `${updated.invoiceNumber} (${formatCurrency(updated.grandTotal, updated.currency)}) is cleared for disbursement.`,
      });
    } catch (err) {
      const e = err as Error & { reasons?: string[] };
      addToast({
        variant: 'error',
        title: 'Verification blocked',
        description: e.reasons?.[0] || e.message,
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleFlagConfirm = async () => {
    if (!id || !flagReason.trim()) return;
    setFlagging(true);
    try {
      const updated = await api.flagInvoice(id, flagReason.trim());
      setInvoice(updated);
      setDraft(structuredClone(updated));
      setFlagDialogOpen(false);
      setFlagReason('');
      onChanged?.();
      addToast({
        variant: 'warning',
        title: 'Invoice flagged for review',
        description: `Recorded audit exception for ${updated.invoiceNumber}.`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to flag invoice',
        description: err instanceof Error ? err.message : 'Server error.',
      });
    } finally {
      setFlagging(false);
    }
  };

  const handleDuplicateResolution = async (action: 'confirm' | 'dismiss') => {
    if (!id) return;
    setResolvingDup(true);
    try {
      const updated = await api.resolveDuplicate(id, action);
      setInvoice(updated);
      setDraft(structuredClone(updated));
      setDismissDupDialogOpen(false);
      onChanged?.();
      addToast({
        variant: action === 'confirm' ? 'warning' : 'info',
        title: action === 'confirm' ? 'Duplicate confirmed' : 'Duplicate alert dismissed',
        description:
          action === 'confirm'
            ? `${updated.invoiceNumber} locked as confirmed duplicate.`
            : `${updated.invoiceNumber} moved to Pending Review.`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Duplicate resolution failed',
        description: err instanceof Error ? err.message : 'Server error.',
      });
    } finally {
      setResolvingDup(false);
    }
  };

  if (loading && !draft) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-xl border border-[#E2E8F0] bg-white p-6 h-[640px]">
          <SkeletonBox className="h-8 w-full mb-4" />
          <SkeletonBox className="h-[540px] w-full" />
        </div>
        <div className="lg:col-span-6 rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <SkeletonBox className="h-24 w-full" />
          <SkeletonBox className="h-44 w-full" />
          <SkeletonBox className="h-44 w-full" />
        </div>
      </div>
    );
  }

  if (error || !draft || !liveEval) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
        <h2 className="mt-3 text-base font-semibold text-[#0F172A]">Invoice Not Found</h2>
        <p className="mt-1 text-sm text-[#64748B]">{error || 'Unable to locate this invoice record.'}</p>
        <button
          type="button"
          onClick={() => navigate('/invoices')}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-4 py-2 text-xs font-medium text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Invoices
        </button>
      </div>
    );
  }

  const blockReasonSummary = isDirty
    ? 'Save your unsaved edits before marking as verified.'
    : liveEval.hasActiveDuplicate
      ? `Resolve ${draft.duplicateStatus} duplicate alert before verifying.`
      : liveEval.hasMathError
        ? 'Resolve subtotal, line item, or grand total mismatch before verifying.'
        : liveEval.dateOrderError
          ? 'Due Date cannot be earlier than Invoice Date.'
          : liveEval.missingEssential.length > 0
            ? `Populate missing required fields: ${liveEval.missingEssential.join(', ')}.`
            : null;

  return (
    <div className="space-y-4">
      {/* Top Context Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 shadow-subtle">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/invoices"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Invoices
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-[#0F172A]">
                {draft.invoiceNumber || draft.id}
              </span>
              <InvoiceStatusBadge status={draft.status} />
              {draft.duplicateStatus !== 'none' && (
                <DuplicateIndicatorBadge duplicateStatus={draft.duplicateStatus} />
              )}
              {isDirty && (
                <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-[#D97706] border border-amber-200">
                  Unsaved changes
                </span>
              )}
            </div>
            <p className="text-xs text-[#64748B] truncate">
              {draft.vendorName || 'Unidentified Vendor'} · Uploaded {formatDate(draft.uploadedAt)} by{' '}
              {draft.uploadedBy}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#64748B]">
          {draft.verifiedBy && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#16A34A] border border-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verified by {draft.verifiedBy}
            </span>
          )}
        </div>
      </div>

      {/* Split-Screen Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* LEFT PANEL: Document Preview */}
        <div className="lg:col-span-6 lg:sticky lg:top-20">
          <DocumentViewer
            fileUrl={draft.fileUrl}
            fileName={draft.fileName}
            mimeType={draft.fileMimeType}
            fileSize={draft.fileSize}
            initialPageCount={draft.pageCount}
          />
        </div>

        {/* RIGHT PANEL: Validation, Duplicate Warning & Editable Fields */}
        <div className="lg:col-span-6 space-y-5">
          {/* Prominent Duplicate Warning Banner */}
          {draft.duplicateStatus !== 'none' && draft.duplicateMatch && (
            <div
              className={`rounded-xl border p-4 shadow-subtle ${
                draft.duplicateStatus === 'confirmed'
                  ? 'border-red-300 bg-red-50/70'
                  : 'border-amber-300 bg-amber-50/80'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    draft.duplicateStatus === 'confirmed'
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#D97706] text-white'
                  }`}
                >
                  <Copy className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      className={`text-sm font-semibold ${
                        draft.duplicateStatus === 'confirmed' ? 'text-[#991B1B]' : 'text-[#92400E]'
                      }`}
                    >
                      {draft.duplicateStatus === 'confirmed'
                        ? 'Confirmed Duplicate Invoice — Payment Blocked'
                        : 'Possible Duplicate Invoice Detected'}
                    </h3>
                    <span className="rounded bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#0F172A] border border-black/10 tabular-nums">
                      {Math.round(draft.duplicateMatch.confidence * 100)}% match
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#0F172A]/85 leading-relaxed">
                    {draft.duplicateMatch.reason}
                  </p>

                  {/* Matched Record Mini Summary */}
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-black/10 bg-white/90 p-2.5 text-xs">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B]">
                        Recorded ID
                      </span>
                      <p className="font-mono font-medium text-[#0F172A]">
                        {draft.duplicateMatch.matchedInvoiceNumber}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B]">
                        Vendor
                      </span>
                      <p className="font-medium text-[#0F172A] truncate">
                        {draft.duplicateMatch.matchedVendorName}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B]">
                        Date
                      </span>
                      <p className="font-medium text-[#0F172A] tabular-nums">
                        {formatDate(draft.duplicateMatch.matchedInvoiceDate)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B]">
                        Amount
                      </span>
                      <p className="font-semibold text-[#0F172A] tabular-nums">
                        {formatCurrency(draft.duplicateMatch.matchedAmount, draft.currency)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Link
                      to={`/invoices/${draft.duplicateMatch.matchedInvoiceId}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      Inspect Original Invoice
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                    {draft.duplicateStatus === 'possible' && (
                      <button
                        type="button"
                        disabled={resolvingDup}
                        onClick={() => handleDuplicateResolution('confirm')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B91C1C] disabled:opacity-50"
                      >
                        Confirm Duplicate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={resolvingDup}
                      onClick={() => setDismissDupDialogOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
                    >
                      Dismiss as Not Duplicate
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Dedicated Validation Summary */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {liveEval.canVerify ? (
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                )}
                <h3 className="text-sm font-semibold text-[#0F172A]">Validation Summary</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[#16A34A]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                  {liveEval.counts.verified} Verified
                </span>
                {liveEval.counts.needs_review > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[#D97706]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                    {liveEval.counts.needs_review} Review
                  </span>
                )}
                {liveEval.counts.error > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 text-[#DC2626]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                    {liveEval.counts.error} Errors
                  </span>
                )}
                {liveEval.counts.missing > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[#64748B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#64748B]" />
                    {liveEval.counts.missing} Missing
                  </span>
                )}
              </div>
            </div>

            {/* Financial Math Reconciliation Strip */}
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <div>
                <span className="text-[#64748B]">Line Items Sum</span>
                <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                  {formatCurrency(liveEval.lineSum, draft.currency)}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Expected Total</span>
                <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                  {formatCurrency(liveEval.expectedGrandTotal, draft.currency)}
                </p>
              </div>
              <div>
                <span className="text-[#64748B]">Extracted Total</span>
                <p
                  className={`mt-0.5 font-semibold tabular-nums ${
                    liveEval.grandTotalDiff > 0.05 ? 'text-[#DC2626]' : 'text-[#16A34A]'
                  }`}
                >
                  {formatCurrency(draft.grandTotal, draft.currency)}
                </p>
              </div>
            </div>

            {(liveEval.hasMathError ||
              liveEval.missingEssential.length > 0 ||
              liveEval.dateOrderError ||
              draft.flagReasons.length > 0) && (
              <ul className="mt-3 space-y-1.5 text-xs">
                {draft.grandTotal !== null && Number(draft.grandTotal) > 0 && liveEval.grandTotalDiff > 0.05 && (
                  <li className="flex items-start gap-2 text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      Grand total mismatch: extracted{' '}
                      {formatCurrency(draft.grandTotal, draft.currency)} vs calculated{' '}
                      {formatCurrency(liveEval.expectedGrandTotal, draft.currency)}.
                    </span>
                  </li>
                )}
                {((draft.subtotal !== null && Number(draft.subtotal) < 0) ||
                  Number(draft.tax) < 0 ||
                  Number(draft.discount) < 0 ||
                  (draft.grandTotal !== null && Number(draft.grandTotal) < 0)) && (
                  <li className="flex items-start gap-2 text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>Negative monetary amounts are invalid and must be corrected.</span>
                  </li>
                )}
                {draft.lineItems.length > 0 && liveEval.subtotalDiff > 0.05 && (
                  <li className="flex items-start gap-2 text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      Subtotal ({formatCurrency(draft.subtotal, draft.currency)}) does not match sum of
                      line items ({formatCurrency(liveEval.lineSum, draft.currency)}).
                    </span>
                  </li>
                )}
                {liveEval.lineErrors > 0 && (
                  <li className="flex items-start gap-2 text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      {liveEval.lineErrors} line item(s) have quantity × unit price mismatches.
                    </span>
                  </li>
                )}
                {liveEval.dateOrderError && (
                  <li className="flex items-start gap-2 text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>Due date is earlier than the invoice issue date.</span>
                  </li>
                )}
                {liveEval.missingEssential.length > 0 && (
                  <li className="flex items-start gap-2 text-[#64748B]">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#D97706] shrink-0 mt-0.5" />
                    <span>Missing essential fields: {liveEval.missingEssential.join(', ')}.</span>
                  </li>
                )}
                {!liveEval.hasMathError &&
                  draft.flagReasons.map((reason, i) => (
                    <li key={i} className="flex items-start gap-2 text-[#D97706]">
                      <Flag className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          {/* Vendor Information */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle space-y-4">
            <h3 className="text-sm font-semibold text-[#0F172A]">Vendor & Department Details</h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Vendor Name</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('vendorName')} />
                </div>
                <input
                  type="text"
                  value={draft.vendorName}
                  onChange={(e) => updateField('vendorName', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('vendorName')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.vendorName} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Tax ID / EIN / ABN</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('vendorTaxId')} />
                </div>
                <input
                  type="text"
                  value={draft.vendorTaxId}
                  placeholder="Enter vendor Tax ID"
                  onChange={(e) => updateField('vendorTaxId', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('vendorTaxId')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.vendorTaxId} />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Vendor Address
                </label>
                <input
                  type="text"
                  value={draft.vendorAddress}
                  placeholder="Street address, city, postal code"
                  onChange={(e) => updateField('vendorAddress', e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                />
                <FieldProvenance meta={draft.fieldExtraction?.vendorAddress} />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Council Department
                </label>
                <input
                  type="text"
                  value={draft.department}
                  onChange={(e) => updateField('department', e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Purchase Order #</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('purchaseOrderNumber')} />
                </div>
                <input
                  type="text"
                  value={draft.purchaseOrderNumber}
                  placeholder="e.g. PO-2026-0890"
                  onChange={(e) => updateField('purchaseOrderNumber', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('purchaseOrderNumber')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.purchaseOrderNumber} />
              </div>
            </div>
          </div>

          {/* Invoice Metadata */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle space-y-4">
            <h3 className="text-sm font-semibold text-[#0F172A]">Invoice Metadata</h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Invoice Number</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('invoiceNumber')} />
                </div>
                <input
                  type="text"
                  value={draft.invoiceNumber}
                  onChange={(e) => updateField('invoiceNumber', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('invoiceNumber')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.invoiceNumber} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Currency</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('currency')} />
                </div>
                <select
                  value={draft.currency}
                  onChange={(e) => updateField('currency', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('currency')
                  )}`}
                >
                  <option value="">Select currency</option>
                  <option value="USD">USD — US Dollar</option>
                  <option value="AUD">AUD — Australian Dollar</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="CAD">CAD — Canadian Dollar</option>
                </select>
                <FieldProvenance meta={draft.fieldExtraction?.currency} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Invoice Date</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('invoiceDate')} />
                </div>
                <input
                  type="date"
                  value={draft.invoiceDate}
                  onChange={(e) => updateField('invoiceDate', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm text-[#0F172A] tabular-nums focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('invoiceDate')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.invoiceDate} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Due Date</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('dueDate')} />
                </div>
                <input
                  type="date"
                  value={draft.dueDate}
                  onChange={(e) => updateField('dueDate', e.target.value)}
                  className={`h-9 w-full rounded-lg border px-3 text-sm text-[#0F172A] tabular-nums focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('dueDate')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.dueDate} />
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white shadow-subtle overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Line Items</h3>
                <p className="text-xs text-[#64748B]">Edit quantities, unit pricing, or totals</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={syncTotalsFromLineItems}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                  title="Recalculate Subtotal and Grand Total from line items"
                >
                  <Calculator className="h-3.5 w-3.5 text-[#2563EB]" />
                  Recalculate Totals
                </button>
                <button
                  type="button"
                  onClick={addLineItem}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Row
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-2.5 pl-4 pr-2">Description</th>
                    <th className="px-2 py-2.5 w-20 text-right">Qty</th>
                    <th className="px-2 py-2.5 w-28 text-right">Unit Price</th>
                    <th className="px-2 py-2.5 w-28 text-right">Total</th>
                    <th className="py-2.5 pl-2 pr-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-xs">
                  {draft.lineItems.map((item, idx) => {
                    const rowMathMismatch =
                      Math.abs(
                        round2(Number(item.total) - Number(item.quantity) * Number(item.unitPrice))
                      ) > 0.05;

                    return (
                      <tr
                        key={item.id}
                        className={rowMathMismatch ? 'bg-red-50/40' : 'hover:bg-[#F8FAFC]/60'}
                      >
                        <td className="py-2.5 pl-4 pr-2">
                          <input
                            type="text"
                            value={item.description}
                            placeholder="Line item description"
                            onChange={(e) => updateLineItem(idx, { description: e.target.value })}
                            className="h-8 w-full rounded border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                          />
                          {rowMathMismatch && (
                            <p className="mt-1 text-[11px] text-[#DC2626]">
                              Expected{' '}
                              {formatCurrency(
                                round2(Number(item.quantity) * Number(item.unitPrice)),
                                draft.currency
                              )}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="number"
                            step="any"
                            value={item.quantity}
                            onChange={(e) =>
                              updateLineItem(idx, { quantity: Number(e.target.value) })
                            }
                            className="h-8 w-full rounded border border-[#E2E8F0] bg-white px-2 text-right font-mono text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="number"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateLineItem(idx, { unitPrice: Number(e.target.value) })
                            }
                            className="h-8 w-full rounded border border-[#E2E8F0] bg-white px-2 text-right font-mono text-xs text-[#0F172A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="number"
                            step="0.01"
                            value={item.total}
                            onChange={(e) => updateLineItem(idx, { total: Number(e.target.value) })}
                            className={`h-8 w-full rounded border px-2 text-right font-mono text-xs font-medium tabular-nums focus:outline-none ${
                              rowMathMismatch
                                ? 'border-[#DC2626] bg-white text-[#DC2626]'
                                : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 pl-1 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeLineItem(idx)}
                            disabled={draft.lineItems.length <= 1}
                            className="rounded p-1 text-[#94A3B8] hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-30"
                            title="Remove row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Totals & Notes */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle space-y-4">
            <h3 className="text-sm font-semibold text-[#0F172A]">Totals & Audit Notes</h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Subtotal</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('subtotal')} />
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={draft.subtotal ?? ''}
                  placeholder="Missing"
                  onChange={(e) =>
                    updateField('subtotal', e.target.value === '' ? null : Number(e.target.value))
                  }
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('subtotal')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.subtotal} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Tax</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('tax')} />
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={draft.tax}
                  onChange={(e) => updateField('tax', Number(e.target.value))}
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('tax')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.tax} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#475569]">Discount</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('discount')} />
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={draft.discount}
                  onChange={(e) => updateField('discount', Number(e.target.value))}
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('discount')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.discount} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#0F172A]">Grand Total</label>
                  <FieldStatusIndicator status={liveEval.liveFieldStatus('grandTotal')} />
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={draft.grandTotal ?? ''}
                  placeholder="Missing"
                  onChange={(e) =>
                    updateField('grandTotal', e.target.value === '' ? null : Number(e.target.value))
                  }
                  className={`h-9 w-full rounded-lg border px-3 text-sm font-mono font-semibold tabular-nums text-[#0F172A] focus:outline-none focus:ring-2 ${getFieldBorderClass(
                    liveEval.liveFieldStatus('grandTotal')
                  )}`}
                />
                <FieldProvenance meta={draft.fieldExtraction?.grandTotal} />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">
                Finance Officer Audit Notes
              </label>
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="Add council cost-center justification or vendor correspondence notes..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Sticky Action Bar */}
      <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-sm px-4 py-3 sm:px-6 lg:px-8 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
        <div className="max-w-[1480px] mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-[#64748B] flex items-center gap-2 min-w-0">
            {blockReasonSummary ? (
              <>
                <Lock className="h-3.5 w-3.5 text-[#D97706] shrink-0" />
                <span className="truncate font-medium text-[#92400E]">{blockReasonSummary}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
                <span>All required fields and totals reconciled. Ready for verification.</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!isDirty || saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-45 transition-colors"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Changes
            </button>

            <button
              type="button"
              disabled={flagging}
              onClick={() => setFlagDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 transition-colors"
            >
              <Flag className="h-3.5 w-3.5" />
              Flag for Review
            </button>

            <button
              type="button"
              disabled={!liveEval.canVerify || verifying || draft.status === 'verified'}
              onClick={() => setVerifyDialogOpen(true)}
              title={blockReasonSummary || 'Confirm and verify invoice'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-4 py-2 text-xs font-medium text-white shadow-subtle hover:bg-[#1E3A8A] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors"
            >
              {verifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {draft.status === 'verified' ? 'Verified' : 'Mark as Verified'}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={verifyDialogOpen}
        title="Confirm Invoice Verification"
        description="Please verify that the vendor details, PO reference, line items, and total match the original invoice document."
        confirmLabel="Confirm & Verify"
        variant="primary"
        loading={verifying}
        details={
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-[#64748B]">Vendor:</span>{' '}
              <span className="font-medium">{draft.vendorName}</span>
            </div>
            <div>
              <span className="text-[#64748B]">Invoice #:</span>{' '}
              <span className="font-mono font-medium">{draft.invoiceNumber}</span>
            </div>
            <div>
              <span className="text-[#64748B]">Department:</span>{' '}
              <span className="font-medium">{draft.department}</span>
            </div>
            <div>
              <span className="text-[#64748B]">Verified Amount:</span>{' '}
              <span className="font-semibold text-[#16A34A] tabular-nums">
                {formatCurrency(draft.grandTotal, draft.currency)}
              </span>
            </div>
          </div>
        }
        onConfirm={handleVerifyConfirm}
        onCancel={() => setVerifyDialogOpen(false)}
      />

      <ConfirmDialog
        open={flagDialogOpen}
        title="Flag Invoice for Review"
        description="Provide an audit reason explaining why this invoice requires further review or vendor clarification."
        confirmLabel="Flag Invoice"
        variant="danger"
        loading={flagging}
        requireReason
        reasonValue={flagReason}
        onReasonChange={setFlagReason}
        reasonPlaceholder="e.g., Discrepancy on unit quantity vs Public Works delivery manifest..."
        onConfirm={handleFlagConfirm}
        onCancel={() => setFlagDialogOpen(false)}
      />

      <ConfirmDialog
        open={dismissDupDialogOpen}
        title="Dismiss Duplicate Alert"
        description="Confirm that you have compared this document against the previously recorded invoice and verified it is a distinct billable charge."
        confirmLabel="Dismiss Alert"
        variant="warning"
        loading={resolvingDup}
        onConfirm={() => handleDuplicateResolution('dismiss')}
        onCancel={() => setDismissDupDialogOpen(false)}
      />
    </div>
  );
}
