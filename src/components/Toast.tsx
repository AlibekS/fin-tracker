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

/** Toasts shown at once: a new one does not wipe the previous one (and its "Отменить"). */
const MAX_TOASTS = 2;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback((t: ToastOptions) => {
    seq.current += 1;
    const item = { ...t, id: seq.current, duration: t.duration ?? 4000 };
    setToasts((list) => [...list, item].slice(-MAX_TOASTS));
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-40 z-[60] flex flex-col items-center gap-2 px-4 pb-safe">
          {toasts.map((t) => (
            <ToastView key={t.id} toast={t} onDone={() => dismiss(t.id)} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: ToastItem; onDone: () => void }) {
  useEffect(() => {
    const id = window.setTimeout(onDone, toast.duration);
    return () => window.clearTimeout(id);
  }, [toast.id]);

  return (
    <div
      role="status"
      className={`animate-sheet pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl ${
        toast.tone === 'error' ? 'border-rose-500/40 bg-rose-950' : 'border-slate-700 bg-slate-800'
      }`}
    >
      <div className="flex items-center gap-3 px-4 py-2.5">
        <p className="flex-1 text-sm">{toast.message}</p>
        {toast.actionLabel && (
          <button
            className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-emerald-300 hover:bg-slate-700"
            onClick={() => {
              toast.onAction?.();
              onDone();
            }}
          >
            {toast.actionLabel}
          </button>
        )}
      </div>
      <div className="h-0.5 origin-left bg-emerald-400/70" style={{ animation: `toast-progress ${toast.duration}ms linear forwards` }} />
    </div>
  );
}
