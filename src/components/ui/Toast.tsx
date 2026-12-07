import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}

const variantStyles: Record<ToastVariant, { icon: React.ReactNode; ring: string; bg: string }> = {
  success: {
    icon: <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />,
    ring: 'border-[#16A34A]/25',
    bg: 'bg-white',
  },
  error: {
    icon: <AlertCircle className="h-4 w-4 text-[#DC2626] shrink-0" />,
    ring: 'border-[#DC2626]/25',
    bg: 'bg-white',
  },
  warning: {
    icon: <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0" />,
    ring: 'border-[#D97706]/25',
    bg: 'bg-white',
  },
  info: {
    icon: <Info className="h-4 w-4 text-[#2563EB] shrink-0" />,
    ring: 'border-[#2563EB]/25',
    bg: 'bg-white',
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => removeToast(id), 4500);
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const style = variantStyles[toast.variant];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-lg border ${style.ring} ${style.bg} p-3.5 shadow-elevated transition-all duration-200`}
            >
              <div className="mt-0.5">{style.icon}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[#0F172A]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[#64748B] leading-relaxed">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="text-[#64748B] hover:text-[#0F172A] p-0.5 rounded transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
