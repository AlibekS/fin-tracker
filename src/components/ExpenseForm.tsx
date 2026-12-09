import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { formatNumber, parseAmount } from '../lib/format';
import { DEFAULT_ICON } from '../lib/icons';
import { KIND_LABEL, type PayKind } from '../lib/types';
import { IconPicker } from './IconPicker';
import { AmountInput, Sheet } from './ui';

export interface ExpenseFormValue {
  name: string;
  amount: number;
  icon: string;
  kind?: PayKind;
}

interface Props {
  title: string;
  initial?: Partial<ExpenseFormValue>;
  /** Show the "Аванс / Зарплата" switch (templates). */
  withKind?: boolean;
  submitLabel?: string;
  deleteLabel?: string;
  note?: string;
  onSubmit: (v: ExpenseFormValue) => void;
  onDelete?: () => void;
  onClose: () => void;
}

export function ExpenseForm({ title, initial, withKind, submitLabel = 'Сохранить', deleteLabel = 'Удалить', note, onSubmit, onDelete, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial?.amount ? formatNumber(initial.amount) : '');
  const [icon, setIcon] = useState(initial?.icon ?? DEFAULT_ICON);
  const [kind, setKind] = useState<PayKind>(initial?.kind ?? 'avans');

  const parsed = parseAmount(amount);
  const valid = name.trim().length > 0 && Number.isFinite(parsed) && parsed > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({ name: name.trim(), amount: parsed, icon, ...(withKind ? { kind } : {}) });
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="exp-name">
            Название
          </label>
          <input
            id="exp-name"
            className="input"
            value={name}
            maxLength={60}
            autoFocus={!initial?.name}
            placeholder="Например, Мобильная связь"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="exp-amount">
            Сумма
          </label>
          <AmountInput id="exp-amount" value={amount} onChange={setAmount} />
        </div>
        {withKind && (
          <div>
            <span className="label">Из какой выплаты</span>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1">
              {(['avans', 'salary'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`rounded-lg py-2 text-sm font-medium transition ${
                    kind === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className="label">Иконка</span>
          <IconPicker value={icon} onChange={setIcon} />
        </div>
        {note && <p className="text-xs text-slate-500">{note}</p>}
        <div className="flex gap-2 pt-1">
          {onDelete && (
            <button type="button" className="btn-danger" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              {deleteLabel}
            </button>
          )}
          <button type="submit" className="btn-primary flex-1" disabled={!valid}>
            {submitLabel}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
