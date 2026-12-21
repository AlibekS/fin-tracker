import { useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { formatNumber, parseAmount } from '../lib/format';
import { periodTitle } from '../lib/labels';
import { nextKey, parsePeriodId, periodId, prevKey, type PeriodKey } from '../lib/periods';
import { CATEGORY_COLORS } from '../lib/spending';
import type { Category, Transaction, TxType } from '../lib/types';
import { CategoryForm, CategoryIcon, type CategoryFormValue } from './CategoryForms';
import { AmountInput, Sheet } from './ui';

export interface TransactionFormValue {
  amount: number;
  categoryId: string;
  note: string;
  date: string;
  periodId: string;
}

interface Props {
  type: TxType;
  initial?: Transaction;
  categories: Category[];
  /** Period a new operation goes to (an existing one keeps its own, both can be changed). */
  periodKey: PeriodKey;
  defaultDate: string;
  onSubmit: (v: TransactionFormValue) => void;
  onDelete?: () => void;
  /** Creates a category and returns its id, so it can be picked right away. */
  onCreateCategory: (type: TxType, v: CategoryFormValue) => string;
  onClose: () => void;
}

export function TransactionForm({ type, initial, categories, periodKey, defaultDate, onSubmit, onDelete, onCreateCategory, onClose }: Props) {
  const [amount, setAmount] = useState(initial ? formatNumber(initial.amount) : '');
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [text, setText] = useState(initial?.note ?? '');
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [period, setPeriod] = useState<PeriodKey>((initial && parsePeriodId(initial.periodId)) || periodKey);
  const [creating, setCreating] = useState(false);

  // Archived categories stay pickable only for the operation that already uses one.
  const options = categories.filter((c) => c.type === type && (!c.archived || c.id === initial?.categoryId));
  const parsed = parseAmount(amount);
  const valid = Number.isFinite(parsed) && parsed > 0 && options.some((c) => c.id === categoryId) && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const isExpense = type === 'expense';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) onSubmit({ amount: parsed, categoryId, note: text.trim(), date, periodId: periodId(period) });
  };

  const title = initial ? (isExpense ? 'Расход' : 'Доход') : isExpense ? 'Новый расход' : 'Новый доход';

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="tx-amount">
            Сумма
          </label>
          <AmountInput id="tx-amount" value={amount} onChange={setAmount} autoFocus={!initial} />
        </div>

        <div>
          <span className="label">Категория</span>
          <div className="grid grid-cols-4 gap-1.5">
            {options.map((c) => {
              const active = c.id === categoryId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(c.id)}
                  aria-pressed={active}
                  className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 transition active:scale-95 ${
                    active ? 'border-emerald-500 bg-emerald-500/10' : 'border-transparent hover:bg-slate-800'
                  }`}
                >
                  <CategoryIcon category={c} />
                  <span className={`w-full truncate text-center text-[11px] ${active ? 'text-white' : 'text-slate-400'}`}>{c.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-slate-700 px-1 py-2 text-slate-400 transition hover:border-slate-500 hover:text-slate-200"
            >
              <span className="flex h-10 w-10 items-center justify-center">
                <Plus className="h-5 w-5" />
              </span>
              <span className="text-[11px]">Новая</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div className="min-w-0">
            <label className="label" htmlFor="tx-note">
              Заметка
            </label>
            <input
              id="tx-note"
              className="input"
              value={text}
              maxLength={80}
              placeholder={isExpense ? 'Например, Magnum' : 'Например, от мамы'}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="tx-date">
              Дата
            </label>
            <input id="tx-date" type="date" className="input w-[9.5rem]" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div>
          <span className="label">Период</span>
          <div className="flex items-center rounded-xl border border-slate-700 bg-slate-950">
            <button type="button" className="icon-btn" onClick={() => setPeriod(prevKey(period))} aria-label="Предыдущий период">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <span className="min-w-0 flex-1 truncate text-center text-sm">{periodTitle(period)}</span>
            <button type="button" className="icon-btn" onClick={() => setPeriod(nextKey(period))} aria-label="Следующий период">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {isExpense ? 'Вычитается из остатка' : 'Добавляется к остатку'} этого периода.
          </p>
        </div>

        <div className="flex gap-2 pt-1">
          {onDelete && (
            <button type="button" className="btn-danger" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              Удалить
            </button>
          )}
          <button type="submit" className={`flex-1 ${isExpense ? 'btn-expense' : 'btn-primary'}`} disabled={!valid}>
            {initial ? 'Сохранить' : 'Добавить'}
          </button>
        </div>
      </form>

      {creating && (
        <CategoryForm
          title={isExpense ? 'Новая категория расходов' : 'Новая категория доходов'}
          initial={{ color: options.length % CATEGORY_COLORS.length }}
          onClose={() => setCreating(false)}
          onSubmit={(v) => {
            setCategoryId(onCreateCategory(type, v));
            setCreating(false);
          }}
        />
      )}
    </Sheet>
  );
}
