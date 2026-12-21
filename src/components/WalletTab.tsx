import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Info, Minus, Plus, ReceiptText, Settings2 } from 'lucide-react';
import * as api from '../data/api';
import { useCategories, useTransactions } from '../data/hooks';
import { formatMoney } from '../lib/format';
import { parsePeriodId, periodId, shiftKey, type PeriodKey } from '../lib/periods';
import {
  NEUTRAL_COLOR, OTHER_SLICE, RANGE_LABEL, categoryColor, categoryTotals, dayLabel, defaultTxDate, foldSlices, groupByDate,
  highlightedSlice, rangeFilter, rangeTitle, sliceId, summarizeWallet, type SpendRange,
} from '../lib/spending';
import type { Settings, Transaction, TxType } from '../lib/types';
import { CategoriesSheet, CategoryIcon, TypeSwitch } from './CategoryForms';
import { DonutChart, type DonutSlice } from './DonutChart';
import { PeriodNav, type PeriodNavProps } from './PeriodCard';
import { TransactionForm } from './TransactionForm';
import { useToast } from './Toast';
import { EmptyState, Spinner } from './ui';

interface Props {
  uid: string;
  settings: Settings;
  periodKey: PeriodKey;
  isCurrent: boolean;
  nav: PeriodNavProps;
  /** Open another period (null → the current one). */
  onView: (pid: string | null) => void;
  /** An operation was saved into this period. */
  onPeriodUsed: (key: PeriodKey) => void;
  /** "Свободно" of the period: income minus all planned payments, recomputed live. */
  free: number;
  received: boolean;
  periodLoading: boolean;
  today: string;
  onError: (e: unknown) => void;
}

type Dialog = { type: 'add'; tx: TxType } | { type: 'edit'; t: Transaction } | { type: 'categories' } | null;

/** ‹ › step in payouts for each range: one payout, one month (two payouts), one year. */
const NAV_STEP: Record<SpendRange, number> = { period: 1, month: 2, year: 24 };
const MISSING = { name: 'Без категории' };

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
const opsCount = (n: number) => `${n} ${plural(n, 'операция', 'операции', 'операций')}`;
const percent = (share: number) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);

export function WalletTab({ uid, settings, periodKey, isCurrent, nav, onView, onPeriodUsed, free, received, periodLoading, today, onError }: Props) {
  const toast = useToast();
  const run = useCallback((p: Promise<unknown>) => void p.catch(onError), [onError]);

  const { categories, synced, loading: catsLoading } = useCategories(uid, onError);
  const [range, setRange] = useState<SpendRange>('period');
  const [chartType, setChartType] = useState<TxType>('expense');
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const pid = periodId(periodKey);
  // Balance always comes from the viewed period's own listener, so switching the analytics range
  // never shows it without the spending (the range list reloads, the period list stays).
  const { transactions: periodTxs, loading: periodTxLoading } = useTransactions(uid, { periodId: pid }, onError);
  const { transactions, loading: txLoading } = useTransactions(uid, rangeFilter(periodKey, range), onError);

  // Default categories, once per user, decided on server data only (a fresh device never seeds twice).
  // Seed when none of the defaults exist yet, even if the user already made own categories offline;
  // defaults have fixed ids, so seeding never touches the user's own ones. Retried after a failure.
  const seeding = useRef(false);
  useEffect(() => {
    if (settings.categoriesSeeded || !synced || seeding.current) return;
    seeding.current = true;
    const hasDefaults = categories.some((c) => c.id.startsWith('def-'));
    (hasDefaults ? api.markCategoriesSeeded(uid) : api.seedCategories(uid)).catch((e) => {
      seeding.current = false;
      onError(e);
    });
  }, [settings.categoriesSeeded, synced]);

  useEffect(() => setSelected(null), [pid, range, chartType]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const cat = (id: string) => byId.get(id) ?? null;
  const catName = (id: string) => byId.get(id)?.name ?? MISSING.name;
  const colorOf = (id: string) => {
    const c = byId.get(id);
    return c ? categoryColor(c.color) : NEUTRAL_COLOR;
  };

  const balanceLoading = periodLoading || periodTxLoading;
  const wallet = summarizeWallet(free, periodTxs);
  const available = wallet.free + wallet.income;
  const spentShare = available > 0 ? Math.min(1, wallet.spent / available) : wallet.spent > 0 ? 1 : 0;

  const totals = categoryTotals(transactions, chartType);
  const typeCount = totals.items.reduce((s, x) => s + x.count, 0);
  const folded = foldSlices(totals.items, 8);
  const slices: DonutSlice[] = folded.map((s) => ({
    id: sliceId(s),
    value: s.total,
    color: s.categoryId ? colorOf(s.categoryId) : NEUTRAL_COLOR,
    label: `${s.categoryId ? catName(s.categoryId) : 'Остальные'}: ${formatMoney(s.total)} (${percent(s.share)})`,
  }));
  // The hole shows the selected category, or the folded "Остальные" slice as a whole.
  const otherSlice = folded.find((s) => s.categoryId === null);
  const selectedItem =
    selected === OTHER_SLICE && otherSlice
      ? { name: 'Остальные', total: otherSlice.total, share: otherSlice.share, count: otherSlice.count }
      : (() => {
          const x = totals.items.find((i) => i.categoryId === selected);
          return x ? { name: catName(x.categoryId), total: x.total, share: x.share, count: x.count } : null;
        })();
  const loading = catsLoading || txLoading;

  // ---------- actions ----------

  const usedPeriod = (id: string) => {
    const k = parsePeriodId(id);
    if (k) onPeriodUsed(k);
  };

  const addTx = (type: TxType, v: { amount: number; categoryId: string; note: string; date: string; periodId: string }) => {
    const id = api.newTransactionId(uid);
    run(api.saveTransaction(uid, id, { type, ...v }));
    usedPeriod(v.periodId);
    toast({
      message: `${type === 'expense' ? 'Расход' : 'Доход'}: ${catName(v.categoryId)} · ${formatMoney(v.amount)}`,
      actionLabel: 'Отменить',
      duration: 6000,
      onAction: () => run(api.deleteTransaction(uid, id)),
    });
  };

  const deleteTx = (t: Transaction) => {
    run(api.deleteTransaction(uid, t.id));
    toast({
      message: `Удалено: ${catName(t.categoryId)} · ${formatMoney(t.amount)}`,
      actionLabel: 'Отменить',
      duration: 8000,
      onAction: () =>
        run(
          api.saveTransaction(
            uid,
            t.id,
            { type: t.type, amount: t.amount, categoryId: t.categoryId, note: t.note, date: t.date, periodId: t.periodId },
            t.createdAt,
          ),
        ),
    });
  };

  const createCategory = (type: TxType, v: { name: string; icon: string; color: number }) => {
    const id = api.newCategoryId(uid);
    const order = Math.max(-1, ...categories.filter((c) => c.type === type).map((c) => c.order)) + 1;
    run(api.addCategory(uid, id, { ...v, type }, order));
    return id;
  };

  // ---------- render ----------

  const txRow = (t: Transaction, withCategory = true) => {
    const c = cat(t.categoryId);
    return (
      <li key={t.id}>
        <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-800/40" onClick={() => setDialog({ type: 'edit', t })}>
          <CategoryIcon category={c} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{withCategory ? (c?.name ?? MISSING.name) : t.note || (c?.name ?? MISSING.name)}</span>
            {withCategory && t.note && <span className="block truncate text-xs text-slate-500">{t.note}</span>}
            {!withCategory && <span className="block truncate text-xs text-slate-500">{dayLabel(t.date, today)}</span>}
          </span>
          <span className={`shrink-0 text-sm font-semibold tabular-nums ${t.type === 'income' ? 'text-emerald-400' : ''}`}>
            {t.type === 'income' ? '+' : '−'}
            {formatMoney(t.amount)}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      {/* Balance of the viewed period */}
      <section className="card overflow-hidden">
        <PeriodNav
          {...nav}
          // In month / year analytics the arrows step by a month / a year, not by one payout.
          onPrev={() => onView(periodId(shiftKey(periodKey, -NAV_STEP[range])))}
          onNext={() => onView(periodId(shiftKey(periodKey, NAV_STEP[range])))}
          prevLabel={range === 'year' ? 'Предыдущий год' : range === 'month' ? 'Предыдущий месяц' : undefined}
          nextLabel={range === 'year' ? 'Следующий год' : range === 'month' ? 'Следующий месяц' : undefined}
        />
        <div className="p-4">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Можно потратить</div>
          {balanceLoading ? (
            <div className="py-2">
              <Spinner className="h-6 w-6" />
            </div>
          ) : (
            <div className={`mt-1 text-3xl font-bold tabular-nums ${wallet.balance < 0 ? 'text-rose-400' : ''}`}>{formatMoney(wallet.balance)}</div>
          )}
          <div className="mt-1 text-xs text-slate-500">свободно после платежей + доходы − траты</div>
          {!received && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-300/80">
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              Доход периода ещё не получен — свободная сумма пока по плану.
            </p>
          )}
        </div>
        <div className="grid grid-cols-3 gap-px border-t border-slate-800 bg-slate-800">
          <Tile label="Свободно" value={balanceLoading ? '…' : formatMoney(wallet.free)} className={balanceLoading ? 'text-slate-600' : wallet.free < 0 ? 'text-rose-400' : 'text-sky-400'} />
          <Tile label="Доходы" value={balanceLoading ? '…' : `+${formatMoney(wallet.income)}`} className={balanceLoading ? 'text-slate-600' : 'text-emerald-400'} />
          <Tile label="Траты" value={balanceLoading ? '…' : `−${formatMoney(wallet.spent)}`} className={balanceLoading ? 'text-slate-600' : 'text-rose-300'} />
        </div>
        <div className="h-1 bg-slate-800" role="meter" aria-label="Потрачено от доступного" aria-valuenow={Math.round(spentShare * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-rose-400 transition-all" style={{ width: `${balanceLoading ? 0 : spentShare * 100}%` }} />
        </div>
      </section>

      {/* Range for analytics and the operations list */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900 p-1">
        {(['period', 'month', 'year'] as const).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            aria-pressed={range === r}
            className={`rounded-xl py-2 text-sm font-semibold transition ${range === r ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>

      {/* Analytics */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Аналитика</h2>
            <p className="truncate text-xs text-slate-500">{rangeTitle(periodKey, range)}</p>
          </div>
          <TypeSwitch value={chartType} onChange={setChartType} className="w-48 shrink-0 bg-slate-950" />
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : totals.items.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="h-6 w-6" />}
            title={chartType === 'expense' ? 'Трат пока нет' : 'Доходов пока нет'}
            text={chartType === 'expense' ? 'Добавьте расход кнопкой «Расход» внизу.' : 'Подарок, подработка, кэшбэк — кнопка «Доход» внизу.'}
          />
        ) : (
          <>
            <DonutChart slices={slices} selectedId={highlightedSlice(selected, folded)} onSelect={setSelected}>
              {selectedItem ? (
                <>
                  <span className="max-w-full truncate text-xs text-slate-400">{selectedItem.name}</span>
                  <span className="text-xl font-bold tabular-nums">{formatMoney(selectedItem.total)}</span>
                  <span className="text-xs text-slate-400">
                    {percent(selectedItem.share)} · {opsCount(selectedItem.count)}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xs text-slate-400">{chartType === 'expense' ? 'Потрачено' : 'Получено'}</span>
                  <span className="text-xl font-bold tabular-nums">{formatMoney(totals.total)}</span>
                  <span className="text-xs text-slate-400">{opsCount(typeCount)}</span>
                </>
              )}
            </DonutChart>

            <ul className="mt-4 space-y-1">
              {totals.items.map((x) => {
                const c = cat(x.categoryId);
                const open = selected === x.categoryId;
                return (
                  <li key={x.categoryId} className={`rounded-xl ${open ? 'bg-slate-800/50' : ''}`}>
                    <button
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-800/40"
                      onClick={() => setSelected(open ? null : x.categoryId)}
                      aria-expanded={open}
                    >
                      <CategoryIcon category={c} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {c?.name ?? MISSING.name}
                            <span className="ml-1.5 text-xs font-normal text-slate-500">{x.count}</span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(x.total)}</span>
                          <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-400">{percent(x.share)}</span>
                        </span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-800">
                          <span className="block h-full rounded-full" style={{ width: `${x.share * 100}%`, backgroundColor: colorOf(x.categoryId) }} />
                        </span>
                      </span>
                    </button>
                    {open && (
                      <ul className="divide-y divide-slate-800/70 pb-1 pl-9">
                        {transactions.filter((t) => t.type === chartType && t.categoryId === x.categoryId).map((t) => txRow(t, false))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* Operations */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-slate-300">Операции{transactions.length ? ` · ${transactions.length}` : ''}</h2>
          <button className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200" onClick={() => setDialog({ type: 'categories' })}>
            <Settings2 className="h-3.5 w-3.5" />
            Категории
          </button>
        </div>
        {loading ? null : transactions.length === 0 ? (
          <div className="card">
            <EmptyState icon={<ReceiptText className="h-6 w-6" />} title="Операций нет" text={`За «${rangeTitle(periodKey, range)}» ничего не записано.`} />
          </div>
        ) : (
          <div className="space-y-3">
            {groupByDate(transactions).map((g) => {
              const net = g.items.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
              return (
                <div key={g.date} className="card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
                    <span className="font-medium text-slate-400">{dayLabel(g.date, today)}</span>
                    <span className="tabular-nums text-slate-500">
                      {net > 0 ? '+' : ''}
                      {formatMoney(net)}
                    </span>
                  </div>
                  <ul className="divide-y divide-slate-800">{g.items.map((t) => txRow(t))}</ul>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {!catsLoading && (
        <div
          className="fixed inset-x-0 bottom-20 z-30 mx-auto flex max-w-xl justify-center gap-3 px-4"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <button
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-rose-400 bg-slate-950/90 font-semibold text-rose-300 shadow-lg backdrop-blur transition hover:bg-rose-400/10 active:scale-95"
            onClick={() => setDialog({ type: 'add', tx: 'expense' })}
          >
            <Minus className="h-5 w-5" />
            Расход
          </button>
          <button
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-400 bg-slate-950/90 font-semibold text-emerald-300 shadow-lg backdrop-blur transition hover:bg-emerald-400/10 active:scale-95"
            onClick={() => setDialog({ type: 'add', tx: 'income' })}
          >
            <Plus className="h-5 w-5" />
            Доход
          </button>
        </div>
      )}

      {dialog?.type === 'add' && (
        <TransactionForm
          type={dialog.tx}
          categories={categories}
          periodKey={periodKey}
          defaultDate={defaultTxDate(periodKey, isCurrent, today, settings)}
          onCreateCategory={createCategory}
          onClose={() => setDialog(null)}
          onSubmit={(v) => {
            addTx(dialog.tx, v);
            setDialog(null);
          }}
        />
      )}

      {dialog?.type === 'edit' && (
        <TransactionForm
          type={dialog.t.type}
          initial={dialog.t}
          categories={categories}
          periodKey={periodKey}
          defaultDate={today}
          onCreateCategory={createCategory}
          onClose={() => setDialog(null)}
          onDelete={() => {
            deleteTx(dialog.t);
            setDialog(null);
          }}
          onSubmit={(v) => {
            run(api.updateTransaction(uid, dialog.t.id, v));
            if (v.periodId !== dialog.t.periodId) usedPeriod(v.periodId);
            setDialog(null);
          }}
        />
      )}

      {dialog?.type === 'categories' && (
        <CategoriesSheet
          categories={categories}
          initialType={chartType}
          onClose={() => setDialog(null)}
          onAdd={(type, v) => createCategory(type, v)}
          onUpdate={(c, v) => run(api.updateCategory(uid, c.id, v))}
          onArchive={(c) => run(api.updateCategory(uid, c.id, { archived: true }))}
        />
      )}
    </div>
  );
}

function Tile({ label, value, className }: { label: string; value: string; className: string }) {
  return (
    <div className="min-w-0 bg-slate-900 px-3 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-0.5 truncate text-[15px] font-semibold tabular-nums ${className}`}>{value}</div>
    </div>
  );
}
