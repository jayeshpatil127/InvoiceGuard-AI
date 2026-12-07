import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api } from '../services/api';
import type { DashboardData } from '../types/invoice';
import { formatCurrency, formatDate, formatRelativeTime } from '../utils/format';
import { DuplicateIndicatorBadge, InvoiceStatusBadge } from '../components/ui/StatusBadge';
import { KpiRowSkeleton, SkeletonBox, TableSkeleton } from '../components/ui/Skeleton';

export function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SkeletonBox className="h-7 w-44" />
            <SkeletonBox className="mt-2 h-4 w-72" />
          </div>
          <SkeletonBox className="h-9 w-36" />
        </div>
        <KpiRowSkeleton />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-[#E2E8F0] bg-white">
            <TableSkeleton rows={5} cols={5} />
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <SkeletonBox className="h-5 w-40" />
            <SkeletonBox className="h-3 w-full" />
            <SkeletonBox className="h-24 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
        <h2 className="mt-3 text-base font-semibold text-[#0F172A]">Unable to load dashboard</h2>
        <p className="mt-1 text-sm text-[#64748B]">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#172554] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  const stats = data!.stats;
  const totalCount = Math.max(1, stats.totalInvoices);
  const nextPending = data!.recentInvoices.find((i) => i.status === 'pending_review');

  const kpiCards = [
    {
      label: 'Total Invoices',
      value: stats.totalInvoices,
      sublabel: `${formatCurrency(stats.totalValue)} ledger value`,
      icon: FileText,
      iconClass: 'text-[#172554] bg-slate-100',
      to: '/invoices',
    },
    {
      label: 'Pending Review',
      value: stats.pendingReview,
      sublabel: `${Math.round((stats.pendingReview / totalCount) * 100)}% awaiting officer sign-off`,
      icon: Clock,
      iconClass: 'text-[#2563EB] bg-blue-50',
      to: '/pending',
    },
    {
      label: 'Verified Invoices',
      value: stats.verifiedInvoices,
      sublabel: `${formatCurrency(stats.verifiedValue)} approved`,
      icon: CheckCircle2,
      iconClass: 'text-[#16A34A] bg-emerald-50',
      to: '/verified',
    },
    {
      label: 'Flagged Invoices',
      value: stats.flaggedInvoices,
      sublabel: 'Mismatches or missing data',
      icon: AlertTriangle,
      iconClass: 'text-[#DC2626] bg-red-50',
      to: '/flagged',
    },
    {
      label: 'Duplicate Invoices',
      value: stats.duplicateInvoices,
      sublabel: `${formatCurrency(stats.atRiskValue)} held from payout`,
      icon: Copy,
      iconClass: 'text-[#D97706] bg-amber-50',
      to: '/duplicates',
    },
  ];

  const distColors: Record<string, string> = {
    verified: 'bg-[#16A34A]',
    pending_review: 'bg-[#2563EB]',
    flagged: 'bg-[#DC2626]',
    duplicate: 'bg-[#D97706]',
  };

  return (
    <div className="space-y-6">
      {/* Top Welcome Section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Good morning</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Here&rsquo;s an overview of your invoice processing activity.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/pending"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] shadow-subtle hover:bg-[#F8FAFC] transition-colors"
          >
            Review Queue
            {stats.pendingReview > 0 && (
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-[#2563EB] tabular-nums">
                {stats.pendingReview}
              </span>
            )}
          </Link>
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-lg bg-[#172554] px-4 py-2 text-sm font-medium text-white shadow-subtle hover:bg-[#1E3A8A] transition-colors"
          >
            <Upload className="h-4 w-4" />
            Upload Invoice
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="group rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-subtle hover:border-[#CBD5E1] hover:shadow-card transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#64748B]">{card.label}</span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.iconClass}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2.5 text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-[#64748B] truncate">{card.sublabel}</div>
            </Link>
          );
        })}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Invoices Table */}
        <div className="lg:col-span-2 rounded-xl border border-[#E2E8F0] bg-white shadow-subtle overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">Recent Invoices</h3>
              <p className="text-xs text-[#64748B]">Latest municipal vendor submissions</p>
            </div>
            <Link
              to="/invoices"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
            >
              View all invoices
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {data!.recentInvoices.length === 0 ? (
            <div className="p-10 text-center">
              <FileText className="mx-auto h-8 w-8 text-[#94A3B8]" />
              <p className="mt-2 text-sm font-medium text-[#0F172A]">No invoices recorded yet</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Upload a PDF, JPG, or PNG invoice to start automated extraction and validation.
              </p>
              <Link
                to="/upload"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-2 text-xs font-medium text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Invoice
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-2.5 pl-5 pr-3">Vendor</th>
                    <th className="px-3 py-2.5">Invoice #</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {data!.recentInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => navigate(`/invoices/${inv.id}`)}
                      className="cursor-pointer hover:bg-[#F8FAFC] transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-[#0F172A] truncate max-w-[190px]">
                          {inv.vendorName}
                        </div>
                        <div className="text-xs text-[#64748B] truncate max-w-[190px]">
                          {inv.department}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#0F172A] whitespace-nowrap">
                        <div>{inv.invoiceNumber}</div>
                        {inv.duplicateStatus !== 'none' && (
                          <div className="mt-0.5">
                            <DuplicateIndicatorBadge duplicateStatus={inv.duplicateStatus} />
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                        {formatDate(inv.invoiceDate)}
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                        {formatCurrency(inv.grandTotal, inv.currency)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <InvoiceStatusBadge status={inv.status} />
                      </td>
                      <td
                        className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          to={`/invoices/${inv.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                        >
                          Review
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Distribution, Quick Actions, Activity */}
        <div className="space-y-6">
          {/* Status Distribution */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle">
            <h3 className="text-sm font-semibold text-[#0F172A]">Invoice Status Distribution</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">Real-time breakdown across {stats.totalInvoices} records</p>

            {/* Proportional Bar */}
            <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              {data!.statusDistribution.map((seg) => {
                const pct = stats.totalInvoices > 0 ? (seg.count / stats.totalInvoices) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={seg.key}
                    style={{ width: `${pct}%` }}
                    className={`${distColors[seg.key]} transition-all`}
                    title={`${seg.label}: ${seg.count}`}
                  />
                );
              })}
            </div>

            <div className="mt-4 space-y-2.5">
              {data!.statusDistribution.map((seg) => {
                const pct = stats.totalInvoices > 0 ? Math.round((seg.count / stats.totalInvoices) * 100) : 0;
                return (
                  <div key={seg.key} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${distColors[seg.key]}`} />
                      <span className="font-medium text-[#0F172A]">{seg.label}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-[#64748B]">{formatCurrency(seg.amount)}</span>
                      <span className="w-12 text-right font-semibold text-[#0F172A]">
                        {seg.count} ({pct}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle">
            <h3 className="text-sm font-semibold text-[#0F172A]">Quick Actions</h3>
            <div className="mt-3 grid grid-cols-1 gap-2">
              <Link
                to="/upload"
                className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#0F172A] hover:border-[#CBD5E1] hover:bg-white transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Upload className="h-3.5 w-3.5 text-[#172554]" />
                  Upload new vendor invoice
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
              </Link>

              <button
                type="button"
                onClick={() =>
                  navigate(nextPending ? `/invoices/${nextPending.id}` : '/pending')
                }
                className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#0F172A] hover:border-[#CBD5E1] hover:bg-white transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
                  {nextPending ? `Review next pending (${nextPending.invoiceNumber})` : 'Open pending review queue'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
              </button>

              <Link
                to="/flagged"
                className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#0F172A] hover:border-[#CBD5E1] hover:bg-white transition-colors"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
                  Resolve flagged exceptions ({stats.flaggedInvoices})
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
              </Link>

              <Link
                to="/duplicates"
                className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#0F172A] hover:border-[#CBD5E1] hover:bg-white transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Copy className="h-3.5 w-3.5 text-[#D97706]" />
                  Inspect duplicate alerts ({stats.duplicateInvoices})
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
              </Link>
            </div>
          </div>

          {/* Invoice Processing Activity */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle">
            <h3 className="text-sm font-semibold text-[#0F172A]">Processing Activity</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">Audit log of recent events</p>

            <div className="mt-4 space-y-3.5">
              {data!.activities.slice(0, 5).map((act) => (
                <div key={act.id} className="flex items-start gap-2.5 text-xs">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      act.type === 'verified'
                        ? 'bg-[#16A34A]'
                        : act.type === 'flagged'
                          ? 'bg-[#DC2626]'
                          : act.type === 'duplicate_detected'
                            ? 'bg-[#D97706]'
                            : 'bg-[#2563EB]'
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      {act.invoiceId ? (
                        <Link
                          to={`/invoices/${act.invoiceId}`}
                          className="font-medium text-[#0F172A] hover:text-[#2563EB] truncate"
                        >
                          {act.vendorName}
                        </Link>
                      ) : (
                        <span className="font-medium text-[#0F172A] truncate">{act.vendorName}</span>
                      )}
                      <span className="text-[11px] text-[#94A3B8] shrink-0">
                        {formatRelativeTime(act.timestamp)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#64748B] leading-snug">{act.message}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
