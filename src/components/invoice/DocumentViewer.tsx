import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatBytes } from '../../utils/format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface DocumentViewerProps {
  fileUrl: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  initialPageCount?: number;
}

export function DocumentViewer({
  fileUrl,
  fileName,
  mimeType,
  fileSize,
  initialPageCount = 1,
}: DocumentViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(initialPageCount);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isPdf =
    mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

  useEffect(() => {
    setPageNumber(1);
    setZoom(1);
    setPdfDoc(null);
    setError(null);

    if (!isPdf) {
      setNumPages(1);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const loadingTask = pdfjsLib.getDocument(fileUrl);
    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to render PDF document preview.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      loadingTask.destroy().catch(() => {});
    };
  }, [fileUrl, isPdf]);

  useEffect(() => {
    if (!isPdf || !pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        // ignore
      }
    }

    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        const baseScale = 1.05 * zoom;
        const viewport = page.getViewport({ scale: baseScale });

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({
          canvasContext: ctx,
          viewport,
        });
        renderTaskRef.current = task;
        return task.promise;
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setError('Failed to render document page.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPdf, pdfDoc, pageNumber, zoom]);

  const zoomOut = () => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100));
  const zoomIn = () => setZoom((z) => Math.min(2.0, Math.round((z + 0.15) * 100) / 100));
  const resetZoom = () => setZoom(1);

  return (
    <div className="flex h-full flex-col rounded-xl border border-[#E2E8F0] bg-white shadow-subtle overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 text-[#172554] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0F172A] truncate max-w-[180px] sm:max-w-[220px]">
              {fileName}
            </p>
            {fileSize ? (
              <p className="text-[10px] text-[#64748B] tabular-nums">{formatBytes(fileSize)}</p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Page Navigation */}
          <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-white px-1 py-0.5">
            <button
              type="button"
              disabled={!isPdf || pageNumber <= 1}
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              className="rounded p-1 text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-35"
              title="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-[11px] font-medium text-[#0F172A] tabular-nums">
              {pageNumber} / {numPages}
            </span>
            <button
              type="button"
              disabled={!isPdf || pageNumber >= numPages}
              onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
              className="rounded p-1 text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-35"
              title="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-white px-1 py-0.5">
            <button
              type="button"
              disabled={zoom <= 0.5}
              onClick={zoomOut}
              className="rounded p-1 text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-35"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] font-medium text-[#0F172A] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={zoom >= 2.0}
              onClick={zoomIn}
              className="rounded p-1 text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-35"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              title="Reset zoom"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          {/* Download */}
          <a
            href={`${fileUrl}?download=1`}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
            title="Download original invoice file"
          >
            <Download className="h-3.5 w-3.5 text-[#475569]" />
            <span className="hidden sm:inline">Download</span>
          </a>
        </div>
      </div>

      {/* Document Viewport */}
      <div className="flex-1 overflow-auto bg-[#F1F5F9] p-4 sm:p-6 flex justify-center items-start min-h-[420px] lg:min-h-[680px]">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-xs text-[#64748B]">
            <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            <p className="mt-2">Loading invoice document...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center max-w-xs">
            <AlertCircle className="h-7 w-7 text-[#DC2626]" />
            <p className="mt-2 text-xs font-semibold text-[#0F172A]">Document Preview Unavailable</p>
            <p className="mt-1 text-xs text-[#64748B]">{error}</p>
            <a
              href={`${fileUrl}?download=1`}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
            >
              <Download className="h-3.5 w-3.5" />
              Download File
            </a>
          </div>
        ) : isPdf ? (
          <div className="rounded-md bg-white shadow-card border border-[#CBD5E1]/70 overflow-hidden">
            <canvas ref={canvasRef} className="block" />
          </div>
        ) : (
          <div className="rounded-md bg-white p-2 shadow-card border border-[#CBD5E1]/70">
            <img
              src={fileUrl}
              alt={fileName}
              style={{ width: `${Math.round(zoom * 540)}px` }}
              className="max-w-none h-auto block"
            />
          </div>
        )}
      </div>
    </div>
  );
}
