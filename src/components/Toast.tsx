import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** ms */
  duration?: number;
  tone?: 'default' | 'error';
}

interface ToastItem extends ToastOptions {
  id: number;
  duration: number;
}

const ToastContext = createContext<(t: ToastOptions) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const seq = useRef(0);

  const show = useCallback((t: ToastOptions) => {
    seq.current += 1;
    setToast({ ...t, id: seq.current, duration: t.duration ?? 4000 });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), toast.duration);
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-40 z-[60] flex justify-center px-4 pb-safe">
          <div
            key={toast.id}
            role="status"
            className={`animate-sheet pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl ${
              toast.tone === 'error' ? 'border-rose-500/40 bg-rose-950' : 'border-slate-700 bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <p className="flex-1 text-sm">{toast.message}</p>
              {toast.actionLabel && (
                <button
                  className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-emerald-300 hover:bg-slate-700"
                  onClick={() => {
                    toast.onAction?.();
                    setToast(null);
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <div
              className="h-0.5 origin-left bg-emerald-400/70"
              style={{ animation: `toast-progress ${toast.duration}ms linear forwards` }}
            />
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}
