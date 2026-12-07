import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Copy, HelpCircle } from 'lucide-react';
import type { DuplicateStatus, FieldStatus, InvoiceStatus } from '../../types/invoice';

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  switch (status) {
    case 'verified':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-[#16A34A]">
          <CheckCircle2 className="h-3 w-3" />
          Verified
        </span>
      );
    case 'pending_review':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-[#2563EB]">
          <Clock className="h-3 w-3" />
          Pending Review
        </span>
      );
    case 'flagged':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-[#DC2626]">
          <AlertCircle className="h-3 w-3" />
          Flagged
        </span>
      );
    case 'duplicate':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-[#D97706]">
          <Copy className="h-3 w-3" />
          Duplicate
        </span>
      );
  }
}

export function DuplicateIndicatorBadge({ duplicateStatus }: { duplicateStatus: DuplicateStatus }) {
  if (duplicateStatus === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-[#DC2626]">
        <AlertCircle className="h-3 w-3" />
        Confirmed Duplicate
      </span>
    );
  }
  if (duplicateStatus === 'possible') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-[#D97706]">
        <AlertTriangle className="h-3 w-3" />
        Possible Duplicate
      </span>
    );
  }
  return <span className="text-xs text-[#64748B]">Unique</span>;
}

export function FieldStatusIndicator({ status }: { status: FieldStatus }) {
  switch (status) {
    case 'verified':
      return (
        <span
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#16A34A]"
          title="Verified / Validated"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
          Verified
        </span>
      );
    case 'needs_review':
      return (
        <span
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D97706]"
          title="Needs human review"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
          Needs review
        </span>
      );
    case 'error':
      return (
        <span
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#DC2626]"
          title="Error or mismatch"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
          Mismatch
        </span>
      );
    case 'missing':
      return (
        <span
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B]"
          title="Missing information"
        >
          <HelpCircle className="h-3 w-3 text-[#64748B]" />
          Missing
        </span>
      );
  }
}
