import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FilterX,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { api } from '../services/api';
import type { Invoice, InvoiceListResponse } from '../types/invoice';
import { formatCurrency, formatDate } from '../utils/format';
import { DuplicateIndicatorBadge, InvoiceStatusBadge } from '../components/ui/StatusBadge';
import { TableSkeleton } from '../components/ui/Skeleton';

interface InvoicesTablePageProps {
  mode?: 'all' | 'pending' | 'verified';
}

const modeConfig = {
  all: {
    title: 'All Invoices',
    subtitle: 'Complete council accounts payable ledger with search, filtering, and audit status.',
    fixedStatus: undefined,
  },
  pending: {
    title: 'Pending Review',
    subtitle: 'Invoices awaiting finance officer verification and cost-center sign-off.',
    fixedStatus: 'pending_review',
  },
  verified: {
    title: 'Verified Invoices',
    subtitle: 'Approved municipal invoices cleared for treasury disbursement.',
    fixedStatus: 'verified',
  },
};

export function InvoicesTablePage({ mode = 'all' }: InvoicesTablePageProps) {
  const navigate = useNavigate();
  const cfg = modeConfig[mode];

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(cfg.fixedStatus || 'all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('uploadedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [data, setData] = useState<InvoiceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatusFilter(cfg.fixedStatus || 'all');
    setPage(1);
  }, [cfg.fixedStatus]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInvoices({
        search: debouncedSearch,
        status: cfg.fixedStatus || statusFilter,
        dateFrom,
        dateTo,
        sortBy,
        sortDir,
        page,
        pageSize,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, cfg.fixedStatus, statusFilter, dateFrom, dateTo, sortBy, sortDir, page, pageSize]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir('asc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    if (!cfg.fixedStatus) setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('uploadedAt');
    setSortDir('desc');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(search) ||
    (!cfg.fixedStatus && statusFilter !== 'all') ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const renderSortIcon = (col: string) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#2563EB]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#2563EB]" />
    );
  };

  const items: Invoice[] = data?.items || [];
  const totalCount = data?.totalCount || 0;
  const startIdx = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(totalCount, page * pageSize);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">{cfg.title}</h2>
          <p className="mt-1 text-sm text-[#64748B]">{cfg.subtitle}</p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#172554] px-4 py-2 text-sm font-medium text-white shadow-subtle hover:bg-[#1E3A8A] transition-colors"
        >
          <Upload className="h-4 w-4" />
          Upload Invoice
        </Link>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-subtle">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {/* Search */}
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by vendor, invoice #, PO, department..."
                className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
              />
            </div>

            {/* Status Filter (only when viewing All Invoices) */}
            {!cfg.fixedStatus && (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="pending_review">Pending Review</option>
                <option value="verified">Verified</option>
                <option value="flagged">Flagged</option>
                <option value="duplicate">Duplicate</option>
              </select>
            )}

            {/* Date Filters */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#64748B]" />
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Invoice date from"
                  title="Invoice date from"
                  className="h-9 rounded-lg border border-[#E2E8F0] bg-white pl-8 pr-2.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <span className="text-xs text-[#64748B]">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                aria-label="Invoice date to"
                title="Invoice date to"
                className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <FilterX className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3 text-xs text-[#64748B]">
            <span className="tabular-nums">
              {totalCount} {totalCount === 1 ? 'invoice' : 'invoices'}
            </span>
            <button
              type="button"
              onClick={fetchList}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              title="Refresh list"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white shadow-subtle overflow-hidden">
        {loading && !data ? (
          <TableSkeleton rows={7} cols={8} />
        ) : error ? (
          <div className="p-10 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
            <p className="mt-2 text-sm font-semibold text-[#0F172A]">Unable to load invoices</p>
            <p className="mt-1 text-xs text-[#64748B]">{error}</p>
            <button
              type="button"
              onClick={fetchList}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-2 text-xs font-medium text-white"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <FileSpreadsheet className="mx-auto h-9 w-9 text-[#94A3B8]" />
            <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">No matching invoices found</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              {hasActiveFilters
                ? 'Try clearing your search term, status, or date range filters.'
                : 'No invoices currently exist in this category.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Clear Filters
                </button>
              )}
              <Link
                to="/upload"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Invoice
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => handleSort('vendorName')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Vendor {renderSortIcon('vendorName')}
                      </button>
                    </th>
                    <th className="px-3 py-3">Invoice Number</th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('invoiceDate')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Invoice Date {renderSortIcon('invoiceDate')}
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('dueDate')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Due Date {renderSortIcon('dueDate')}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('grandTotal')}
                        className="inline-flex items-center gap-1 ml-auto hover:text-[#0F172A]"
                      >
                        Amount {renderSortIcon('grandTotal')}
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                      >
                        Status {renderSortIcon('status')}
                      </button>
                    </th>
                    <th className="px-3 py-3">Duplicate Indicator</th>
                    <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {items.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => navigate(`/invoices/${inv.id}`)}
                      className="cursor-pointer hover:bg-[#F8FAFC] transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-medium text-[#0F172A]">{inv.vendorName}</div>
                        <div className="text-xs text-[#64748B]">
                          {inv.department} {inv.purchaseOrderNumber ? `· ${inv.purchaseOrderNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs font-medium text-[#0F172A] whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-[#475569] tabular-nums whitespace-nowrap">
                        {formatDate(inv.invoiceDate)}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-[#475569] tabular-nums whitespace-nowrap">
                        {inv.dueDate ? formatDate(inv.dueDate) : <span className="text-[#94A3B8]">Missing</span>}
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                        {formatCurrency(inv.grandTotal, inv.currency)}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <InvoiceStatusBadge status={inv.status} />
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <DuplicateIndicatorBadge duplicateStatus={inv.duplicateStatus} />
                      </td>
                      <td
                        className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/invoices/${inv.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                          >
                            <Eye className="h-3 w-3 text-[#64748B]" />
                            Review
                          </Link>
                          <a
                            href={`${inv.fileUrl}?download=1`}
                            className="inline-flex items-center justify-center rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                            title="Download original document"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-col gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC]/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 text-xs text-[#64748B]">
                <span className="tabular-nums">
                  Showing <span className="font-medium text-[#0F172A]">{startIdx}</span>–
                  <span className="font-medium text-[#0F172A]">{endIdx}</span> of{' '}
                  <span className="font-medium text-[#0F172A]">{totalCount}</span>
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="Rows per page"
                  className="h-7 rounded border border-[#E2E8F0] bg-white px-2 text-xs text-[#0F172A]"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="px-2 text-xs font-medium text-[#0F172A] tabular-nums">
                  Page {data?.page || 1} of {data?.totalPages || 1}
                </span>
                <button
                  type="button"
                  disabled={page >= (data?.totalPages || 1)}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
