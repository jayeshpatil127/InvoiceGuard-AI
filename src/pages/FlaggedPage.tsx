import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileWarning,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import type { Invoice } from '../types/invoice';
import { formatCurrency, formatDate } from '../utils/format';
import { InvoiceStatusBadge } from '../components/ui/StatusBadge';
import { SkeletonBox } from '../components/ui/Skeleton';

export function FlaggedPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFlagged = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInvoices({ status: 'flagged', pageSize: 50 });
      setInvoices(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load flagged invoices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFlagged();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Flagged Invoices</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Invoices halted for human attention due to total mismatches, missing metadata, or officer audit flags.
          </p>
        </div>
        <button
          type="button"
          onClick={loadFlagged}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading && invoices.length === 0 ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <SkeletonBox className="h-5 w-56" />
              <SkeletonBox className="h-16 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
          <p className="mt-2 text-sm font-semibold text-[#0F172A]">Unable to load flagged queue</p>
          <p className="mt-1 text-xs text-[#64748B]">{error}</p>
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center shadow-subtle">
          <CheckCircle2 className="mx-auto h-9 w-9 text-[#16A34A]" />
          <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">All flagged exceptions resolved</h3>
          <p className="mt-1 text-xs text-[#64748B]">
            There are currently no flagged invoices awaiting correction.
          </p>
          <Link
            to="/invoices"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            View All Invoices
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle hover:border-[#CBD5E1] transition-colors"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-3 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-semibold text-[#0F172A]">{inv.vendorName}</h3>
                    <span className="font-mono text-xs font-medium text-[#475569] rounded bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5">
                      {inv.invoiceNumber}
                    </span>
                    <InvoiceStatusBadge status={inv.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#64748B]">
                    <span>Department: <strong className="font-medium text-[#0F172A]">{inv.department}</strong></span>
                    <span>Invoice Date: <strong className="font-medium text-[#0F172A] tabular-nums">{formatDate(inv.invoiceDate)}</strong></span>
                    <span>Extracted Amount: <strong className="font-semibold text-[#0F172A] tabular-nums">{formatCurrency(inv.grandTotal, inv.currency)}</strong></span>
                  </div>

                  {/* Reasons for Flagging */}
                  {inv.flagReasons.length > 0 && (
                    <div className="rounded-lg border border-red-200 bg-red-50/50 p-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Reasons for Flagging
                      </div>
                      <ul className="mt-1.5 space-y-1 text-xs text-[#0F172A]">
                        {inv.flagReasons.map((reason, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1 w-1 rounded-full bg-[#DC2626] shrink-0" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Amount Mismatch & Missing Fields */}
                  <div className="flex flex-wrap gap-3">
                    {inv.amountMismatch && (
                      <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs">
                        <FileWarning className="h-4 w-4 text-[#D97706] shrink-0" />
                        <div className="tabular-nums">
                          <span className="font-semibold text-[#92400E]">Amount Mismatch:</span>{' '}
                          <span className="text-[#0F172A]">
                            Extracted {formatCurrency(inv.amountMismatch.extractedTotal, inv.currency)} vs
                            Expected {formatCurrency(inv.amountMismatch.expectedTotal, inv.currency)}
                          </span>{' '}
                          <span className="font-semibold text-[#DC2626]">
                            ({inv.amountMismatch.difference > 0 ? '+' : ''}
                            {formatCurrency(inv.amountMismatch.difference, inv.currency)})
                          </span>
                        </div>
                      </div>
                    )}

                    {inv.missingFields.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
                        <span className="font-medium text-[#475569] mr-1">Missing Fields:</span>
                        {inv.missingFields.map((field) => (
                          <span
                            key={field}
                            className="rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-medium text-[#475569]"
                          >
                            {field}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 lg:pt-1">
                  <Link
                    to={`/invoices/${inv.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-4 py-2 text-xs font-medium text-white shadow-subtle hover:bg-[#1E3A8A] transition-colors"
                  >
                    Review & Resolve
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
