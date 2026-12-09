import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Pencil, Plus, RefreshCw } from 'lucide-react';
import { formatMoney } from '../lib/format';
import { payDaysError } from '../lib/periods';
import { ExpenseIcon } from '../lib/icons';
import { KIND_LABEL, type PayKind, type Settings, type Template } from '../lib/types';
import { ExpenseForm, type ExpenseFormValue } from './ExpenseForm';
import { IncomeForm } from './IncomeForm';
import { EmptyState } from './ui';

interface Props {
  templates: Template[];
  settings: Settings;
  onAdd: (v: Required<ExpenseFormValue>) => void;
  onUpdate: (t: Template, v: Required<ExpenseFormValue>) => void;
  onDelete: (t: Template) => void;
  onMove: (t: Template, dir: -1 | 1) => void;
  onSaveIncome: (kind: PayKind, income: number, day: number) => void;
  /** Offered when the viewed period already has its income received (so it no longer follows templates). */
  syncTarget: { title: string; onSync: () => void } | null;
}

type Editing = { mode: 'new' } | { mode: 'edit'; t: Template } | { mode: 'income' } | null;

export function TemplatesTab({ templates, settings, onAdd, onUpdate, onDelete, onMove, onSaveIncome, syncTarget }: Props) {
  const [kind, setKind] = useState<PayKind>('avans');
  const [editing, setEditing] = useState<Editing>(null);

  const list = templates.filter((t) => t.kind === kind);
  const total = list.reduce((s, t) => s + t.amount, 0);
  const pay = settings[kind];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-900 p-1">
        {(['avans', 'salary'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`rounded-xl py-2.5 text-sm font-semibold transition ${
              kind === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <button className="card flex w-full items-center gap-3 p-4 text-left transition hover:border-slate-700" onClick={() => setEditing({ mode: 'income' })}>
        <div className="flex-1">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Ожидаемый доход</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">{formatMoney(pay.income)}</div>
          <div className="text-sm text-slate-500">приходит до {pay.day}-го числа{kind === 'salary' ? ' следующего месяца' : ''}</div>
        </div>
        <Pencil className="h-4 w-4 text-slate-500" />
      </button>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="card px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Платежи</div>
          <div className="font-semibold tabular-nums text-amber-400">{formatMoney(total)}</div>
        </div>
        <div className="card px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Остаётся</div>
          <div className={`font-semibold tabular-nums ${pay.income - total < 0 ? 'text-rose-400' : 'text-sky-400'}`}>
            {formatMoney(pay.income - total)}
          </div>
        </div>
      </div>

      {list.length ? (
        <ul className="card divide-y divide-slate-800">
          {list.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 py-2 pl-3 pr-1.5">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditing({ mode: 'edit', t })}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-300">
                  <ExpenseIcon name={t.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatMoney(t.amount)}</span>
              </button>
              <div className="flex shrink-0 flex-col">
                <button className="icon-btn h-6 w-8" onClick={() => onMove(t, -1)} disabled={i === 0} aria-label={`Выше: ${t.name}`}>
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button className="icon-btn h-6 w-8" onClick={() => onMove(t, 1)} disabled={i === list.length - 1} aria-label={`Ниже: ${t.name}`}>
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card">
          <EmptyState icon={<Layers className="h-6 w-6" />} title="Нет регулярных платежей" text={`Добавьте платежи, которые оплачиваются из выплаты «${KIND_LABEL[kind]}».`} />
        </div>
      )}

      <button className="btn-secondary w-full py-3" onClick={() => setEditing({ mode: 'new' })}>
        <Plus className="h-4 w-4" />
        Добавить платёж
      </button>

      <p className="px-1 text-xs leading-relaxed text-slate-500">
        Новые периоды создаются из шаблонов автоматически. Пока доход периода не получен, изменения шаблонов сразу
        попадают в его список расходов.
      </p>
      {syncTarget && (
        <button className="btn-ghost w-full text-xs" onClick={syncTarget.onSync}>
          <RefreshCw className="h-3.5 w-3.5" />
          Применить шаблоны к периоду «{syncTarget.title}»
        </button>
      )}

      {editing?.mode === 'new' && (
        <ExpenseForm
          title="Новый платёж"
          withKind
          initial={{ kind }}
          submitLabel="Добавить"
          onClose={() => setEditing(null)}
          onSubmit={(v) => {
            onAdd({ ...v, kind: v.kind ?? kind });
            if (v.kind) setKind(v.kind);
            setEditing(null);
          }}
        />
      )}
      {editing?.mode === 'edit' && (
        <ExpenseForm
          title="Платёж"
          withKind
          initial={editing.t}
          onClose={() => setEditing(null)}
          onDelete={() => {
            if (window.confirm(`Удалить шаблон «${editing.t.name}»?`)) {
              onDelete(editing.t);
              setEditing(null);
            }
          }}
          onSubmit={(v) => {
            onUpdate(editing.t, { ...v, kind: v.kind ?? editing.t.kind });
            setEditing(null);
          }}
        />
      )}
      {editing?.mode === 'income' && (
        <IncomeForm
          title={`Доход: ${KIND_LABEL[kind]}`}
          amount={pay.income}
          day={pay.day}
          validateDay={(d) =>
            kind === 'avans' ? payDaysError(d, settings.salary.day) : payDaysError(settings.avans.day, d)
          }
          note="Используется как ожидаемый доход для новых периодов."
          onClose={() => setEditing(null)}
          onSubmit={({ amount, day }) => {
            onSaveIncome(kind, amount, day ?? pay.day);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
