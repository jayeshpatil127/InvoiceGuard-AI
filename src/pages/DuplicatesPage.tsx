import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import type { Invoice } from '../types/invoice';
import { formatCurrency, formatDate } from '../utils/format';
import { DuplicateIndicatorBadge, InvoiceStatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import { SkeletonBox } from '../components/ui/Skeleton';

export function DuplicatesPage({ onChanged }: { onChanged?: () => void }) {
  const { addToast } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTier, setFilterTier] = useState<'all' | 'confirmed' | 'possible'>('all');

  const [dismissTarget, setDismissTarget] = useState<Invoice | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const loadDuplicates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInvoices({ duplicateOnly: true, pageSize: 50 });
      setInvoices(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load duplicate invoices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDuplicates();
  }, [loadDuplicates]);

  const handleAction = async (inv: Invoice, action: 'confirm' | 'dismiss') => {
    setResolvingId(inv.id);
    try {
      await api.resolveDuplicate(inv.id, action);
      setDismissTarget(null);
      await loadDuplicates();
      onChanged?.();
      addToast({
        variant: action === 'confirm' ? 'warning' : 'info',
        title: action === 'confirm' ? 'Duplicate confirmed' : 'Duplicate alert dismissed',
        description:
          action === 'confirm'
            ? `${inv.invoiceNumber} locked as confirmed duplicate.`
            : `${inv.invoiceNumber} moved to Pending Review.`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Resolution failed',
        description: err instanceof Error ? err.message : 'Server error.',
      });
    } finally {
      setResolvingId(null);
    }
  };

  const confirmedCount = invoices.filter((i) => i.duplicateStatus === 'confirmed').length;
  const possibleCount = invoices.filter((i) => i.duplicateStatus === 'possible').length;

  const visibleInvoices = invoices.filter((inv) => {
    if (filterTier === 'confirmed') return inv.duplicateStatus === 'confirmed';
    if (filterTier === 'possible') return inv.duplicateStatus === 'possible';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Duplicate Invoices</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Prevent double-disbursement by comparing incoming submissions against recorded council ledger entries.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDuplicates}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tier Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterTier('all')}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            filterTier === 'all'
              ? 'border-[#172554] bg-[#172554] text-white'
              : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
          }`}
        >
          All Alerts ({invoices.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTier('confirmed')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            filterTier === 'confirmed'
              ? 'border-[#DC2626] bg-[#DC2626] text-white'
              : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5" />
          Confirmed Duplicates ({confirmedCount})
        </button>
        <button
          type="button"
          onClick={() => setFilterTier('possible')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            filterTier === 'possible'
              ? 'border-[#D97706] bg-[#D97706] text-white'
              : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Possible Duplicates ({possibleCount})
        </button>
      </div>

      {loading && invoices.length === 0 ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <SkeletonBox className="h-5 w-60" />
              <SkeletonBox className="h-24 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
          <p className="mt-2 text-sm font-semibold text-[#0F172A]">Unable to load duplicate alerts</p>
          <p className="mt-1 text-xs text-[#64748B]">{error}</p>
        </div>
      ) : visibleInvoices.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center shadow-subtle">
          <ShieldCheck className="mx-auto h-9 w-9 text-[#16A34A]" />
          <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">No duplicate alerts in this view</h3>
          <p className="mt-1 text-xs text-[#64748B]">
            All incoming invoices appear unique against the council accounts payable ledger.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleInvoices.map((inv) => {
            const isConfirmed = inv.duplicateStatus === 'confirmed';
            const match = inv.duplicateMatch;

            return (
              <div
                key={inv.id}
                className={`rounded-xl border bg-white p-5 shadow-subtle ${
                  isConfirmed ? 'border-red-200' : 'border-amber-200'
                }`}
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        isConfirmed ? 'bg-red-50 text-[#DC2626]' : 'bg-amber-50 text-[#D97706]'
                      }`}
                    >
                      <Copy className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">{inv.vendorName}</span>
                        <DuplicateIndicatorBadge duplicateStatus={inv.duplicateStatus} />
                        {match && (
                          <span className="rounded bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 text-[11px] font-medium text-[#475569] tabular-nums">
                            {Math.round(match.confidence * 100)}% similarity
                          </span>
                        )}
                      </div>
                      {match && (
                        <p className="mt-0.5 text-xs text-[#64748B]">{match.reason}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isConfirmed && (
                      <button
                        type="button"
                        disabled={resolvingId === inv.id}
                        onClick={() => handleAction(inv, 'confirm')}
                        className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                      >
                        Confirm Duplicate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={resolvingId === inv.id}
                      onClick={() => setDismissTarget(inv)}
                      className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
                    >
                      Dismiss as Not Duplicate
                    </button>
                    <Link
                      to={`/invoices/${inv.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A]"
                    >
                      Compare & Review
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Side-by-Side Comparison */}
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* Incoming Submission */}
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Flagged Submission ({inv.id})
                      </span>
                      <InvoiceStatusBadge status={inv.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[#64748B]">Vendor</span>
                        <p className="font-medium text-[#0F172A]">{inv.vendorName}</p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Invoice Number</span>
                        <p className="font-mono font-semibold text-[#0F172A]">{inv.invoiceNumber}</p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Invoice Date</span>
                        <p className="font-medium text-[#0F172A] tabular-nums">{formatDate(inv.invoiceDate)}</p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Amount</span>
                        <p className="font-semibold text-[#0F172A] tabular-nums">
                          {formatCurrency(inv.grandTotal, inv.currency)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Previously Recorded Original */}
                  {match && (
                    <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#16A34A] flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Previously Recorded ({match.matchedInvoiceId})
                        </span>
                        <Link
                          to={`/invoices/${match.matchedInvoiceId}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                        >
                          Open Original
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-[#64748B]">Vendor</span>
                          <p className="font-medium text-[#0F172A]">{match.matchedVendorName}</p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">Invoice Number</span>
                          <p className="font-mono font-semibold text-[#0F172A]">
                            {match.matchedInvoiceNumber}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">Invoice Date</span>
                          <p className="font-medium text-[#0F172A] tabular-nums">
                            {formatDate(match.matchedInvoiceDate)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#64748B]">Recorded Amount</span>
                          <p className="font-semibold text-[#0F172A] tabular-nums">
                            {formatCurrency(match.matchedAmount, inv.currency)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(dismissTarget)}
        title="Dismiss Duplicate Alert"
        description={
          dismissTarget
            ? `Are you sure ${dismissTarget.invoiceNumber} (${dismissTarget.vendorName}) is a distinct invoice and not a duplicate of ${dismissTarget.duplicateMatch?.matchedInvoiceNumber}?`
            : ''
        }
        confirmLabel="Dismiss Alert"
        variant="warning"
        loading={Boolean(dismissTarget && resolvingId === dismissTarget.id)}
        onConfirm={() => dismissTarget && handleAction(dismissTarget, 'dismiss')}
        onCancel={() => setDismissTarget(null)}
      />
    </div>
  );
}
