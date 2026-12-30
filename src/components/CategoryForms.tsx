import { useState, type FormEvent } from 'react';
import { Check, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_COLORS, NEUTRAL_COLOR, categoryColor } from '../lib/spending';
import { DEFAULT_ICON, ExpenseIcon } from '../lib/icons';
import type { Category, TxType } from '../lib/types';
import { IconPicker } from './IconPicker';
import { EmptyState, Sheet } from './ui';

export const TYPE_LABEL: Record<TxType, string> = { expense: 'Расходы', income: 'Доходы' };

/** Coloured icon tile: the category's colour carries identity, its name is always printed next to it. */
export function CategoryIcon({ category, size = 'md' }: { category: Pick<Category, 'icon' | 'color'> | null; size?: 'sm' | 'md' | 'lg' }) {
  const color = category ? categoryColor(category.color) : NEUTRAL_COLOR;
  const box = size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const icon = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return (
    <span className={`flex shrink-0 items-center justify-center ${box}`} style={{ backgroundColor: `${color}29`, color }}>
      <ExpenseIcon name={category?.icon ?? 'tag'} className={icon} />
    </span>
  );
}

export function TypeSwitch({ value, onChange, className = '' }: { value: TxType; onChange: (t: TxType) => void; className?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 ${className}`}>
      {(['expense', 'income'] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(t)}
          aria-pressed={value === t}
          className={`rounded-lg py-1.5 text-sm font-medium transition ${
            value === t ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {TYPE_LABEL[t]}
        </button>
      ))}
    </div>
  );
}

/** Pick a category, or create a new one. */
export function CategoryGrid({
  options,
  value,
  onChange,
  onCreate,
}: {
  options: Category[];
  value: string | null;
  onChange: (id: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {options.map((c) => {
        const active = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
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
        onClick={onCreate}
        className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-slate-700 px-1 py-2 text-slate-400 transition hover:border-slate-500 hover:text-slate-200"
      >
        <span className="flex h-10 w-10 items-center justify-center">
          <Plus className="h-5 w-5" />
        </span>
        <span className="text-[11px]">Новая</span>
      </button>
    </div>
  );
}

export interface CategoryFormValue {
  name: string;
  icon: string;
  color: number;
}

export function CategoryForm({
  title,
  initial,
  onSubmit,
  onDelete,
  onClose,
}: {
  title: string;
  initial?: Partial<CategoryFormValue>;
  onSubmit: (v: CategoryFormValue) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? DEFAULT_ICON);
  const [color, setColor] = useState(initial?.color ?? 0);
  const valid = name.trim().length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) onSubmit({ name: name.trim(), icon, color });
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3">
          <CategoryIcon category={{ icon, color }} size="lg" />
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="cat-name">
              Название
            </label>
            <input
              id="cat-name"
              className="input"
              value={name}
              maxLength={30}
              autoFocus={!initial?.name}
              placeholder="Например, Кофе"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>
        <div>
          <span className="label">Цвет</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_COLORS.map((hex, i) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(i)}
                aria-label={`Цвет ${i + 1}`}
                aria-pressed={color === i}
                className="flex h-9 w-9 items-center justify-center rounded-full ring-offset-2 ring-offset-slate-900 transition active:scale-90"
                style={{ backgroundColor: hex, boxShadow: color === i ? `0 0 0 2px #0f172a, 0 0 0 4px ${hex}` : undefined }}
              >
                {color === i && <Check className="h-4 w-4 text-white" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="label">Иконка</span>
          <IconPicker value={icon} onChange={setIcon} />
        </div>
        <div className="flex gap-2 pt-1">
          {onDelete && (
            <button type="button" className="btn-danger" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              Удалить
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

/** List of categories of both types with add / edit / delete. */
export function CategoriesSheet({
  categories,
  initialType,
  onAdd,
  onUpdate,
  onArchive,
  onClose,
}: {
  categories: Category[];
  initialType: TxType;
  onAdd: (type: TxType, v: CategoryFormValue) => void;
  onUpdate: (c: Category, v: CategoryFormValue) => void;
  onArchive: (c: Category) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<TxType>(initialType);
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const list = categories.filter((c) => c.type === type && !c.archived);

  return (
    <Sheet title="Категории" onClose={onClose}>
      <div className="space-y-3">
        <TypeSwitch value={type} onChange={setType} />
        {list.length ? (
          <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
            {list.map((c) => (
              <li key={c.id}>
                <button className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-800/40" onClick={() => setEditing(c)}>
                  <CategoryIcon category={c} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <ChevronRight className="h-4 w-4 text-slate-600" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Plus className="h-6 w-6" />} title="Категорий пока нет" />
        )}
        <button className="btn-secondary w-full" onClick={() => setEditing('new')}>
          <Plus className="h-4 w-4" />
          Добавить категорию
        </button>
      </div>

      {editing === 'new' && (
        <CategoryForm
          title={type === 'expense' ? 'Новая категория расходов' : 'Новая категория доходов'}
          initial={{ color: list.length % CATEGORY_COLORS.length }}
          onClose={() => setEditing(null)}
          onSubmit={(v) => {
            onAdd(type, v);
            setEditing(null);
          }}
        />
      )}
      {editing && editing !== 'new' && (
        <CategoryForm
          title="Категория"
          initial={editing}
          onClose={() => setEditing(null)}
          onDelete={() => {
            if (!window.confirm(`Удалить категорию «${editing.name}»? Уже записанные операции останутся в аналитике.`)) return;
            onArchive(editing);
            setEditing(null);
          }}
          onSubmit={(v) => {
            onUpdate(editing, v);
            setEditing(null);
          }}
        />
      )}
    </Sheet>
  );
}
