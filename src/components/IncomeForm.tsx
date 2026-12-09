import { useState, type FormEvent } from 'react';
import { formatNumber, parseAmount } from '../lib/format';
import { AmountInput, Sheet } from './ui';

interface Props {
  title: string;
  amount: number;
  /** When set, the payout day is editable too. */
  day?: number;
  note?: string;
  resetLabel?: string;
  onReset?: () => void;
  onSubmit: (v: { amount: number; day?: number }) => void;
  onClose: () => void;
}

export function IncomeForm({ title, amount, day, note, resetLabel, onReset, onSubmit, onClose }: Props) {
  const [value, setValue] = useState(amount ? formatNumber(amount) : '');
  const [dayValue, setDayValue] = useState(day ? String(day) : '');
  const parsed = parseAmount(value);
  const parsedDay = Number(dayValue);
  const dayValid = day === undefined || (Number.isInteger(parsedDay) && parsedDay >= 1 && parsedDay <= 31);
  const valid = Number.isFinite(parsed) && parsed >= 0 && dayValid;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({ amount: parsed, ...(day !== undefined ? { day: parsedDay } : {}) });
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="income-amount">
            Сумма
          </label>
          <AmountInput id="income-amount" value={value} onChange={setValue} autoFocus />
        </div>
        {day !== undefined && (
          <div>
            <label className="label" htmlFor="income-day">
              Приходит до какого числа
            </label>
            <input
              id="income-day"
              className="input w-28"
              inputMode="numeric"
              value={dayValue}
              onChange={(e) => setDayValue(e.target.value.replace(/\D/g, '').slice(0, 2))}
            />
          </div>
        )}
        {note && <p className="text-xs text-slate-500">{note}</p>}
        <div className="flex gap-2">
          {onReset && (
            <button type="button" className="btn-secondary" onClick={onReset}>
              {resetLabel}
            </button>
          )}
          <button type="submit" className="btn-primary flex-1" disabled={!valid}>
            Сохранить
          </button>
        </div>
      </form>
    </Sheet>
  );
}
