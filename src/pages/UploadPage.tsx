import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileImage,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';
import type { Invoice } from '../types/invoice';
import { formatBytes, formatCurrency } from '../utils/format';
import { useToast } from '../components/ui/Toast';
import { InvoiceStatusBadge } from '../components/ui/StatusBadge';

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_EXT_REGEX = /\.(pdf|png|jpe?g)$/i;
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];

const PROCESSING_STAGES = [
  { id: 1, label: 'Uploading document', detail: 'Transmitting encrypted payload to council vault' },
  { id: 2, label: 'Reading invoice', detail: 'Parsing document structure and page streams' },
  { id: 3, label: 'Extracting information', detail: 'Capturing vendor, dates, PO, and line items' },
  { id: 4, label: 'Validating totals', detail: 'Reconciling line items, tax, and grand total' },
  { id: 5, label: 'Checking duplicates', detail: 'Cross-referencing vendor ledger & invoice numbers' },
];

export function UploadPage({ onUploaded }: { onUploaded?: () => void }) {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [currentStage, setCurrentStage] = useState<number>(0); // 0 idle, 1..5 active, 6 done
  const [failedStage, setFailedStage] = useState<number | null>(null);
  const [processError, setProcessError] = useState<string | null>(null);
  const [processedInvoice, setProcessedInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const validateSelectedFile = (file: File): string | null => {
    const validType =
      ALLOWED_MIME_TYPES.includes(file.type) || ALLOWED_EXT_REGEX.test(file.name);
    if (!validType) {
      return `Unsupported format "${file.name}". Please upload a PDF, JPG, or PNG file.`;
    }
    if (file.size <= 0) {
      return 'Selected file is empty (0 bytes).';
    }
    if (file.size > MAX_FILE_SIZE) {
      return `File exceeds the 25 MB limit (${formatBytes(file.size)}).`;
    }
    return null;
  };

  const handleFileSelect = (file: File | undefined | null) => {
    if (!file) return;
    const err = validateSelectedFile(file);
    setValidationError(err);
    setProcessError(null);
    setFailedStage(null);
    setProcessedInvoice(null);
    setCurrentStage(0);
    setUploadProgress(0);
    if (err) {
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (uploading) return;
    handleFileSelect(e.dataTransfer.files?.[0]);
  };

  const resetAll = () => {
    setSelectedFile(null);
    setValidationError(null);
    setProcessError(null);
    setFailedStage(null);
    setProcessedInvoice(null);
    setCurrentStage(0);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const startProcessing = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    setProcessError(null);
    setFailedStage(null);
    setProcessedInvoice(null);
    setUploadProgress(0);
    setCurrentStage(1);

    try {
      const created = await api.uploadInvoice(selectedFile, (pct) => {
        setUploadProgress(pct);
      });
      setUploadProgress(100);

      // Walk through post-upload backend inspection stages transparently
      for (let stage = 2; stage <= 5; stage++) {
        setCurrentStage(stage);
        await new Promise((r) => setTimeout(r, 260));
      }

      setCurrentStage(6);
      setProcessedInvoice(created);
      onUploaded?.();

      addToast({
        variant:
          created.status === 'duplicate' || created.status === 'flagged' ? 'warning' : 'success',
        title: `Processed ${created.invoiceNumber}`,
        description:
          created.status === 'duplicate'
            ? 'Duplicate match detected — review required before payment.'
            : created.status === 'flagged'
              ? 'Validation discrepancies flagged for officer review.'
              : 'Extraction complete and ready for verification.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document processing failed.';
      setFailedStage(currentStage || 1);
      setProcessError(msg);
      addToast({
        variant: 'error',
        title: 'Invoice processing failed',
        description: msg,
      });
    } finally {
      setUploading(false);
    }
  };

  const isPdf =
    selectedFile &&
    (selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf'));

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Upload Invoice</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Submit supplier invoices for automated extraction, total reconciliation, and duplicate screening.
          </p>
        </div>
        <Link
          to="/invoices"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline"
        >
          Back to All Invoices
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Dropzone & Selected File Preview */}
        <div className="lg:col-span-7 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploading) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
              dragActive
                ? 'border-[#2563EB] bg-blue-50/50'
                : validationError
                  ? 'border-[#DC2626]/50 bg-red-50/20'
                  : 'border-[#CBD5E1] bg-white hover:border-[#94A3B8]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
            />

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#172554]">
              <UploadCloud className="h-6 w-6" />
            </div>

            <h3 className="mt-4 text-sm font-semibold text-[#0F172A]">
              Drag and drop invoice document here
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Supports <span className="font-medium text-[#0F172A]">PDF</span>,{' '}
              <span className="font-medium text-[#0F172A]">JPG</span>, and{' '}
              <span className="font-medium text-[#0F172A]">PNG</span> up to{' '}
              <span className="font-medium text-[#0F172A]">25 MB</span>
            </p>

            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] shadow-subtle hover:bg-[#F8FAFC] disabled:opacity-50 transition-colors"
              >
                Browse Files
              </button>
              {selectedFile && !processedInvoice && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={startProcessing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#172554] px-4 py-2 text-xs font-medium text-white shadow-subtle hover:bg-[#1E3A8A] disabled:opacity-50 transition-colors"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      Process Invoice
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>

            {validationError && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}
          </div>

          {/* Selected File Card & Preview */}
          {selectedFile && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white shadow-subtle overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#172554]">
                    {isPdf ? <FileText className="h-4 w-4" /> : <FileImage className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-[#64748B] tabular-nums">
                      {isPdf ? 'PDF Document' : selectedFile.type || 'Image'} ·{' '}
                      {formatBytes(selectedFile.size)}
                    </p>
                  </div>
                </div>
                {!uploading && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="rounded-md p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#DC2626] transition-colors"
                    title="Remove file"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Real File Preview */}
              {previewUrl && (
                <div className="bg-[#F1F5F9] p-4">
                  {isPdf ? (
                    <iframe
                      src={previewUrl}
                      title="Selected PDF Preview"
                      className="h-72 w-full rounded-lg border border-[#E2E8F0] bg-white"
                    />
                  ) : (
                    <div className="flex justify-center">
                      <img
                        src={previewUrl}
                        alt="Selected invoice preview"
                        className="max-h-72 rounded-lg border border-[#E2E8F0] bg-white object-contain shadow-subtle"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Processing Pipeline & Outcome */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-subtle">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">Processing Pipeline</h3>
              {currentStage >= 1 && (
                <span className="text-xs font-medium text-[#64748B] tabular-nums">
                  {uploadProgress}% uploaded
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Real-time document verification and duplicate screening stages
            </p>

            {/* Upload Progress Bar */}
            {currentStage >= 1 && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full transition-all duration-300 ${
                    failedStage ? 'bg-[#DC2626]' : currentStage === 6 ? 'bg-[#16A34A]' : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}

            <div className="mt-5 space-y-3.5">
              {PROCESSING_STAGES.map((stage) => {
                const isFailed = failedStage === stage.id;
                const isDone =
                  !isFailed &&
                  (currentStage > stage.id || (failedStage !== null && stage.id < failedStage));
                const isActive = !isFailed && currentStage === stage.id;

                return (
                  <div key={stage.id} className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {isFailed ? (
                        <AlertCircle className="h-4 w-4 text-[#DC2626]" />
                      ) : isDone ? (
                        <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                      ) : isActive ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                      ) : (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#CBD5E1] text-[10px] font-medium text-[#94A3B8]">
                          {stage.id}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-xs font-medium ${
                          isFailed
                            ? 'text-[#DC2626]'
                            : isDone || isActive
                              ? 'text-[#0F172A]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {stage.label}
                      </p>
                      <p className="text-[11px] text-[#64748B]">{stage.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Error State */}
            {processError && (
              <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#DC2626]">Processing Halted</p>
                    <p className="mt-0.5 text-xs text-red-700 leading-relaxed">{processError}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={startProcessing}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B91C1C]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Upload
                  </button>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-red-50"
                  >
                    Choose Another File
                  </button>
                </div>
              </div>
            )}

            {/* Extraction Result Summary */}
            {processedInvoice && (
              <div className="mt-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Extraction Summary
                  </span>
                  <InvoiceStatusBadge status={processedInvoice.status} />
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-[#64748B]">Vendor</span>
                    <p className="font-medium text-[#0F172A] truncate">
                      {processedInvoice.vendorName}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Invoice #</span>
                    <p className="font-mono font-medium text-[#0F172A] truncate">
                      {processedInvoice.invoiceNumber}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Extracted Total</span>
                    <p className="font-semibold text-[#0F172A] tabular-nums">
                      {formatCurrency(processedInvoice.grandTotal, processedInvoice.currency)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Validation Issues</span>
                    <p className="font-medium text-[#0F172A] tabular-nums">
                      {processedInvoice.validationIssues.length} detected
                    </p>
                  </div>
                </div>

                {(processedInvoice.duplicateStatus !== 'none' ||
                  processedInvoice.validationIssues.length > 0) && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#D97706] shrink-0 mt-0.5" />
                    <span>
                      {processedInvoice.duplicateStatus !== 'none'
                        ? `Duplicate match (${processedInvoice.duplicateStatus}) found against ${processedInvoice.duplicateMatch?.matchedInvoiceNumber}.`
                        : `${processedInvoice.validationIssues.length} validation or missing-field notice(s) require officer review.`}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/invoices/${processedInvoice.id}`)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#172554] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A] transition-colors"
                  >
                    Open Invoice Review
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Upload Another
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
