import { useEffect, useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { caretAfterDigits, digitsBefore, formatAmountInput } from '../lib/format';

/** Open sheets, topmost last: Escape closes only the top one when sheets are stacked. */
const openSheets: object[] = [];

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const self = useRef({});
  useEffect(() => {
    const me = self.current;
    openSheets.push(me);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      openSheets.splice(openSheets.indexOf(me), 1);
      document.body.style.overflow = prev;
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openSheets[openSheets.length - 1] === self.current && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Portal: a sheet opened from inside another sheet must not be positioned inside its scroll box.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="animate-sheet relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-800 bg-slate-900 p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="pb-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function AmountInput({
  value,
  onChange,
  autoFocus,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  id?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  /** Digits that should stay left of the caret after the next re-format. */
  const pendingCaret = useRef<number | null>(null);

  // Re-formatting inserts/removes spaces; put the caret back next to the same digit.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pendingCaret.current === null || document.activeElement !== el) return;
    const pos = caretAfterDigits(el.value, pendingCaret.current);
    pendingCaret.current = null;
    el.setSelectionRange(pos, pos);
  });

  const apply = (raw: string, caret: number) => {
    const digits = raw.replace(/\D/g, '');
    const strippedZeros = digits.length - digits.replace(/^0+(?=\d)/, '').length;
    const keep = Math.max(0, digitsBefore(raw, caret) - strippedZeros);
    const next = formatAmountInput(raw);
    if (next === value) {
      // Nothing changed (a letter, a space): there is no re-render, React just puts the old text back after
      // this handler and the caret would jump to the end. Put it back next to the same digit afterwards.
      pendingCaret.current = null;
      const el = ref.current;
      const pos = caretAfterDigits(next, keep);
      requestAnimationFrame(() => {
        if (el && document.activeElement === el) el.setSelectionRange(pos, pos);
      });
      return;
    }
    pendingCaret.current = keep;
    onChange(next);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const start = el.selectionStart ?? 0;
    if (start !== el.selectionEnd) return;
    const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);
    // Backspace right after a group space (or Delete right before one) removes the neighbouring digit.
    if (e.key === 'Backspace' && start > 1 && isSpace(value[start - 1])) {
      e.preventDefault();
      apply(value.slice(0, start - 2) + value.slice(start - 1), start - 2);
    } else if (e.key === 'Delete' && isSpace(value[start])) {
      e.preventDefault();
      apply(value.slice(0, start + 1) + value.slice(start + 2), start);
    }
  };

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        className="input pr-9 text-lg font-semibold tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={value}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        onChange={(e) => apply(e.target.value, e.target.selectionStart ?? e.target.value.length)}
      />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500">₸</span>
    </div>
  );
}

export function Spinner({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <div className={`${className} animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400`} role="status" aria-label="Загрузка" />
  );
}

export function Avatar({ name, photoURL, size = 32 }: { name: string; photoURL: string | null; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return photoURL ? (
    <img
      src={photoURL}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className="shrink-0 rounded-full bg-slate-800 object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white"
      style={{ width: size, height: size }}
    >
      {initials || '?'}
    </div>
  );
}

export function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-slate-400">{icon}</div>
      <p className="font-medium text-slate-200">{title}</p>
      {text && <p className="mt-1 text-sm text-slate-500">{text}</p>}
    </div>
  );
}
