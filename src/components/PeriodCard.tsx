import { Check, ChevronLeft, ChevronRight, Pencil, RotateCcw } from 'lucide-react';
import { formatDate, formatIsoDate, formatMoney } from '../lib/format';
import type { Summary } from '../lib/periods';
import { Spinner } from './ui';

interface Props {
  title: string;
  dueDate: string;
  income: number;
  received: boolean;
  receivedAt: Date | null;
  isCurrent: boolean;
  /** The period document is still loading: its status and sums are not known yet. */
  loading: boolean;
  disabled: boolean;
  summary: Summary;
  onPrev: () => void;
  onNext: () => void;
  onGoCurrent: () => void;
  /** Absent when this period can't be made current (it is older than the latest due payout). */
  onMakeCurrent?: () => void;
  onReceive: () => void;
  onUnreceive: () => void;
  onEditIncome: () => void;
}

export function PeriodCard(p: Props) {
  const planned = p.summary.paid + p.summary.unpaid;
  const progress = planned > 0 ? Math.min(100, (p.summary.paid / planned) * 100) : 0;

  return (
    <section className="card overflow-hidden">
      <PeriodNav
        title={p.title}
        isCurrent={p.isCurrent}
        onPrev={p.onPrev}
        onNext={p.onNext}
        onGoCurrent={p.onGoCurrent}
        onMakeCurrent={p.onMakeCurrent}
      />

      <div className="p-4">
        {p.loading ? (
          <div className="flex h-[124px] items-center justify-center">
            <Spinner />
          </div>
        ) : p.received ? (
          <>
            <div className="text-xs font-medium uppercase tracking-wide text-emerald-400">
              Доход получен{p.receivedAt ? ` ${formatDate(p.receivedAt)}` : ''}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-3xl font-bold tabular-nums">{formatMoney(p.income)}</span>
              <button className="icon-btn" onClick={p.onEditIncome} disabled={p.disabled} aria-label="Изменить сумму дохода">
                <Pencil className="h-4 w-4" />
              </button>
            </div>
            <button
              className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300"
              onClick={p.onUnreceive}
              disabled={p.disabled}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Отменить получение
            </button>
          </>
        ) : (
          <>
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Ожидаемый доход</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-3xl font-bold tabular-nums">{formatMoney(p.income)}</span>
              <button className="icon-btn" onClick={p.onEditIncome} disabled={p.disabled} aria-label="Изменить ожидаемый доход">
                <Pencil className="h-4 w-4" />
              </button>
            </div>
            <div className="text-sm text-slate-400">до {formatIsoDate(p.dueDate)}</div>
            <button className="btn-primary mt-4 w-full py-3 text-base" onClick={p.onReceive} disabled={p.disabled}>
              <Check className="h-5 w-5" />
              Доход получен
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-px border-t border-slate-800 bg-slate-800">
        <Tile label="Доход" value={p.summary.income} loading={p.loading} className="text-slate-100" />
        <Tile label="Оплачено" value={p.summary.paid} loading={p.loading} className="text-emerald-400" />
        <Tile label="Осталось оплатить" value={p.summary.unpaid} loading={p.loading} className="text-amber-400" />
        <Tile
          label="Свободно"
          value={p.summary.free}
          loading={p.loading}
          className={p.summary.free < 0 ? 'text-rose-400' : 'text-sky-400'}
        />
      </div>
      <div className="h-1 bg-slate-800" aria-hidden>
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${p.loading ? 0 : progress}%` }} />
      </div>
    </section>
  );
}

function Tile({ label, value, loading, className }: { label: string; value: number; loading: boolean; className: string }) {
  return (
    <div className="bg-slate-900 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-0.5 text-lg font-semibold tabular-nums ${loading ? 'text-slate-600' : className}`}>{loading ? '…' : formatMoney(value)}</div>
    </div>
  );
}

export interface PeriodNavProps {
  title: string;
  isCurrent: boolean;
  onPrev: () => void;
  onNext: () => void;
  onGoCurrent: () => void;
  onMakeCurrent?: () => void;
  /** Arrow labels when they step by more than one payout. */
  prevLabel?: string;
  nextLabel?: string;
}

/** ‹ Period title › with "current" mark — shared by the payments card and the wallet. */
export function PeriodNav(n: PeriodNavProps) {
  return (
    <div className="flex items-center gap-1 border-b border-slate-800 px-2 py-2">
      <button className="icon-btn" onClick={n.onPrev} aria-label={n.prevLabel ?? 'Предыдущий период'} title={n.prevLabel}>
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1 text-center">
        <div className="truncate text-sm font-semibold">{n.title}</div>
        {n.isCurrent ? (
          <div className="text-[11px] font-medium uppercase tracking-wide text-emerald-400">Текущий период</div>
        ) : (
          <div className="flex justify-center gap-3 text-[11px] font-medium">
            <button className="text-sky-400 hover:underline" onClick={n.onGoCurrent}>
              К текущему
            </button>
            {n.onMakeCurrent && (
              <button className="text-slate-400 hover:underline" onClick={n.onMakeCurrent}>
                Сделать текущим
              </button>
            )}
          </div>
        )}
      </div>
      <button className="icon-btn" onClick={n.onNext} aria-label={n.nextLabel ?? 'Следующий период'} title={n.nextLabel}>
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
