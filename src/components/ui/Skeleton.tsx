export function SkeletonBox({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-slate-200/75 ${className}`} />;
}

export function TableSkeleton({ rows = 6, cols = 7 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="grid gap-4 px-5 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, cIdx) => (
            <SkeletonBox key={cIdx} className="h-4 w-full max-w-[140px]" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function KpiRowSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-subtle">
          <SkeletonBox className="h-3.5 w-24" />
          <SkeletonBox className="mt-3 h-7 w-16" />
          <SkeletonBox className="mt-2 h-3 w-28" />
        </div>
      ))}
    </div>
  );
}
