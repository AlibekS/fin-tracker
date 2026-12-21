import { ArrowRight, Check, CheckCheck, Info, ListChecks, PartyPopper, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatDate, formatMoney } from '../lib/format';
import { ExpenseIcon } from '../lib/icons';
import type { Expense } from '../lib/types';
import { EmptyState } from './ui';

function Row({ e, left, right, sub, paid, onOpen }: { e: Expense; left?: ReactNode; right?: ReactNode; sub?: ReactNode; paid?: boolean; onOpen: () => void }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      {left}
      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-300">
          <ExpenseIcon name={e.icon} className="h-5 w-5" />
          {paid && (
            <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-slate-950 ring-2 ring-slate-900">
              <Check className="h-3 w-3" strokeWidth={3.5} />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{e.name}</span>
          {sub && <span className="block truncate text-xs text-slate-500">{sub}</span>}
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{formatMoney(e.amount)}</span>
      </button>
      {right}
    </li>
  );
}

const oneOffBadge = (e: Expense) =>
  e.templateId ? null : <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-300">разовый</span>;

interface UnpaidProps {
  items: Expense[];
  received: boolean;
  allPaid: boolean;
  isCurrent: boolean;
  nextTitle: string;
  onPay: (e: Expense) => void;
  onOpen: (e: Expense) => void;
  onGoNext: () => void;
}

export function UnpaidList({ items, received, allPaid, isCurrent, nextTitle, onPay, onOpen, onGoNext }: UnpaidProps) {
  // Payments stay marked after "Отменить получение": say so instead of celebrating an unreceived period.
  if (allPaid && !received) {
    return (
      <div className="card">
        <EmptyState
          icon={<CheckCheck className="h-6 w-6" />}
          title="Все расходы отмечены оплаченными"
          text="Доход этого периода пока не отмечен полученным. Вернуть расход в список можно во вкладке «Оплачено»."
        />
      </div>
    );
  }

  if (allPaid) {
    return (
      <div className="card flex flex-col items-center px-6 py-8 text-center">
        <PartyPopper className="mb-3 h-8 w-8 text-emerald-400" />
        <p className="font-medium">Все обязательные расходы оплачены</p>
        {isCurrent && received && (
          <button className="btn-secondary mt-4" onClick={onGoNext}>
            Перейти к периоду «{nextTitle}»
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="card">
        <EmptyState
          icon={<ListChecks className="h-6 w-6" />}
          title="Расходов пока нет"
          text="Добавьте регулярные платежи во вкладке «Шаблоны» или разовый расход кнопкой «+»."
        />
      </div>
    );
  }

  return (
    <section>
      {!received && (
        <p className="mb-2 flex items-start gap-2 px-1 text-xs text-slate-500">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" />
          Запланированные расходы. Отмечать оплату можно после получения дохода.
        </p>
      )}
      <ul className="card divide-y divide-slate-800">
        {items.map((e) => (
          <Row
            key={e.id}
            e={e}
            onOpen={() => onOpen(e)}
            sub={oneOffBadge(e)}
            left={
              received ? (
                <button
                  onClick={() => onPay(e)}
                  aria-label={`Оплачено: ${e.name}`}
                  className="group flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-slate-600 transition hover:border-emerald-400 active:scale-90"
                >
                  <Check className="h-4 w-4 text-emerald-400 opacity-0 transition group-hover:opacity-60" />
                </button>
              ) : (
                <span className="h-7 w-7 shrink-0 rounded-full border-2 border-dashed border-slate-700" aria-hidden />
              )
            }
          />
        ))}
      </ul>
    </section>
  );
}

export function PaidList({ items, onUnpay, onOpen }: { items: Expense[]; onUnpay: (e: Expense) => void; onOpen: (e: Expense) => void }) {
  if (!items.length) {
    return (
      <div className="card">
        <EmptyState icon={<CheckCheck className="h-6 w-6" />} title="Пока ничего не оплачено" text="Отметьте расход галочкой — он появится здесь." />
      </div>
    );
  }
  const sorted = [...items].sort((a, b) => (b.paidAt?.toMillis() ?? 0) - (a.paidAt?.toMillis() ?? 0));
  return (
    <ul className="card divide-y divide-slate-800">
      {sorted.map((e) => (
        <Row
          key={e.id}
          e={e}
          paid
          onOpen={() => onOpen(e)}
          sub={
            <>
              {e.paidAt ? formatDate(e.paidAt.toDate()) : 'оплачено'}
              {!e.templateId && ' · разовый'}
            </>
          }
          right={
            <button className="icon-btn shrink-0" onClick={() => onUnpay(e)} aria-label={`Вернуть в расходы: ${e.name}`} title="Вернуть в расходы">
              <Undo2 className="h-[18px] w-[18px]" />
            </button>
          }
        />
      ))}
    </ul>
  );
}
