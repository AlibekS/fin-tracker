import { useState, type ReactNode } from 'react';
import { ArrowLeftRight, ChevronRight, ListChecks, Sparkles, Trash2 } from 'lucide-react';
import type { OpUse, RuleInput } from '../data/bankApi';
import { FLOW_CHOICES, flowLabel, isExternalTransfer, suggestRule } from '../lib/bank/classify';
import { FLOW_STYLE, UNSORTED, groupOf } from '../lib/bank/report';
import { BANK_LABEL, directionOf, type BankOp, type BankRule, type Flow } from '../lib/bank/types';
import { formatDateRange, formatIsoDate, formatTiyn, opsCount } from '../lib/format';
import { CATEGORY_COLORS } from '../lib/spending';
import type { Category } from '../lib/types';
import { CategoryForm, CategoryGrid, CategoryIcon, type CategoryFormValue } from './CategoryForms';
import { EmptyState, Sheet } from './ui';

/** Name, icon and colour of a report group: a wallet category or one of the bank's own groups. */
export function groupView(id: string, categories: Map<string, Category>): { name: string; category: Pick<Category, 'icon' | 'color'> | null } {
  const style = FLOW_STYLE[id];
  if (style) return { name: style.name, category: style.color === null ? null : { icon: style.icon, color: style.color } };
  const c = categories.get(id);
  return { name: c?.name ?? 'Без категории', category: c ?? null };
}

export const opTitle = (op: Pick<BankOp, 'label' | 'details' | 'kind'>) => op.label || op.details || op.kind;

export function OpRow({ op, categories, onOpen, subtitle }: { op: BankOp; categories: Map<string, Category>; onOpen: () => void; subtitle?: string }) {
  const g = groupView(groupOf(op), categories);
  const neutral = op.flow === 'own' || op.flow === 'cancelled';
  return (
    <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-800/40" onClick={onOpen}>
      <CategoryIcon category={g.category} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{opTitle(op)}</span>
        <span className={`block truncate text-xs ${op.flow === 'ask' || groupOf(op) === UNSORTED ? 'text-amber-300/80' : 'text-slate-500'}`}>
          {subtitle ?? `${op.flow === 'spend' ? g.name : flowLabel(op.flow, directionOf(op.amount))} · ${BANK_LABEL[op.bank]}`}
        </span>
      </span>
      <span className={`shrink-0 text-sm font-semibold tabular-nums ${neutral ? 'text-slate-500' : op.amount > 0 ? 'text-emerald-400' : ''}`}>
        {op.amount > 0 ? '+' : ''}
        {formatTiyn(op.amount)}
      </span>
    </button>
  );
}

/** Flows where a name helps: which lender, whose debt. */
const NAMED: Flow[] = ['credit', 'debt', 'loan_in', 'people_in', 'people_out', 'other_in', 'other_out'];

/** One operation: what it is, and whether to remember that for the next ones. */
export function OpSheet({
  op,
  similar,
  pair,
  rules,
  categories,
  onSave,
  onCreateCategory,
  onClose,
}: {
  op: BankOp;
  /** Opened from "Разобрать": the choice is for this many operations of the merchant. */
  similar?: { count: number; total: number };
  pair: BankOp | null;
  rules: BankRule[];
  categories: Category[];
  /** `rule` — also remember it and apply to the same operations already loaded. */
  onSave: (use: OpUse, rule: Pick<RuleInput, 'amount'> | null) => void;
  onCreateCategory: (v: CategoryFormValue) => string;
  onClose: () => void;
}) {
  const direction = directionOf(op.amount);
  const choices = FLOW_CHOICES[direction];
  const paired = op.pairId !== null;
  const external = isExternalTransfer(op);
  const suggestion = op.flow === 'ask' ? suggestRule(rules, op) : null;

  const [flow, setFlow] = useState<Flow | null>(op.flow === 'ask' ? null : op.flow);
  const [categoryId, setCategoryId] = useState<string | null>(op.categoryId);
  const [label, setLabel] = useState(op.label);
  // Shops keep their category, so remembering is on. A transfer may be about anything: the user decides.
  const [remember, setRemember] = useState(!op.manual && op.kind === 'Покупка');
  const [creating, setCreating] = useState(false);

  const options = categories.filter((c) => c.type === 'expense' && (!c.archived || c.id === op.categoryId));
  const isSpend = flow === 'spend';
  const valid = flow !== null && (!isSpend || options.some((c) => c.id === categoryId));
  const canRemember = !paired || flow !== op.flow;

  const submit = () => {
    if (!flow || !valid) return;
    onSave(
      { flow, categoryId: isSpend ? categoryId : null, label: NAMED.includes(flow) ? label.trim() : '' },
      // Transfers to other banks all look alike, so only the exact amount can tell one payment from another.
      remember && canRemember ? { amount: external ? Math.abs(op.amount) : null } : null,
    );
  };

  return (
    <Sheet title={similar ? 'Куда отнести?' : 'Операция'} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <p className="break-words font-medium">{op.details || op.kind}</p>
          <p className={`text-2xl font-bold tabular-nums ${op.amount > 0 ? 'text-emerald-400' : ''}`}>
            {similar ? formatTiyn(similar.total) : `${op.amount > 0 ? '+' : ''}${formatTiyn(op.amount)}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {similar ? opsCount(similar.count) : [formatIsoDate(op.date), BANK_LABEL[op.bank], op.kind !== op.details && op.kind].filter(Boolean).join(' · ')}
            {!similar && op.fee > 0 && ` · комиссия ${formatTiyn(op.fee)}`}
          </p>
        </div>

        {paired && (
          <p className="flex items-start gap-2 rounded-xl bg-slate-800/60 px-3 py-2 text-sm text-slate-300">
            <ArrowLeftRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              {op.flow === 'cancelled' ? 'Перевод и его отмена' : 'Перевод между своими картами'}
              {pair && `: вторая половина — ${BANK_LABEL[pair.bank]}, ${formatIsoDate(pair.date)}`}. Не считается ни доходом, ни тратой.
            </span>
          </p>
        )}

        {suggestion && (
          <button
            className="flex w-full items-center gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-left text-sm"
            onClick={() => onSave({ flow: suggestion.flow, categoryId: suggestion.categoryId, label: suggestion.label }, null)}
          >
            <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="flex-1">
              Похоже на «{suggestion.label || flowLabel(suggestion.flow, direction)}»: обычно {formatTiyn(suggestion.amount!)}
            </span>
            <span className="shrink-0 font-semibold text-amber-300">Да, это оно</span>
          </button>
        )}

        <div>
          <span className="label">Что это</span>
          <div className="flex flex-wrap gap-1.5">
            {choices.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFlow(f)}
                aria-pressed={flow === f}
                className={`rounded-xl border px-3 py-1.5 text-sm transition active:scale-95 ${
                  flow === f ? 'border-emerald-500 bg-emerald-500/10 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {flowLabel(f, direction)}
              </button>
            ))}
          </div>
        </div>

        {isSpend && (
          <div>
            <span className="label">Категория</span>
            <CategoryGrid options={options} value={categoryId} onChange={setCategoryId} onCreate={() => setCreating(true)} />
          </div>
        )}

        {flow && NAMED.includes(flow) && (
          <div>
            <label className="label" htmlFor="bank-label">
              Название (необязательно)
            </label>
            <input
              id="bank-label"
              className="input"
              value={label}
              maxLength={40}
              placeholder={flow === 'credit' ? 'Например, название банка' : 'Например, кому или за что'}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
        )}

        {canRemember && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-800/50 px-3 py-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-500" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>
              Запомнить правило
              <span className="block text-xs text-slate-500">
                {external
                  ? `Все такие переводы ровно на ${formatTiyn(Math.abs(op.amount))}, и в следующих выписках тоже`
                  : `Все операции «${op.details || op.kind}», и в следующих выписках тоже`}
              </span>
            </span>
          </label>
        )}

        <button className="btn-primary w-full" onClick={submit} disabled={!valid}>
          Сохранить
        </button>
      </div>

      {creating && (
        <CategoryForm
          title="Новая категория расходов"
          initial={{ color: options.length % CATEGORY_COLORS.length }}
          onClose={() => setCreating(false)}
          onSubmit={(v) => {
            setCategoryId(onCreateCategory(v));
            setCreating(false);
          }}
        />
      )}
    </Sheet>
  );
}

/** Transfers the app could not explain. */
export function AskSheet({ ops, rules, categories, onOpen, onClose }: { ops: BankOp[]; rules: BankRule[]; categories: Map<string, Category>; onOpen: (op: BankOp) => void; onClose: () => void }) {
  return (
    <Sheet title="Уточнить" onClose={onClose}>
      {ops.length === 0 ? (
        <AllDone />
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-500">
            Банк не пишет, кому или от кого эти деньги. Пока не выберете, они не входят в итоги. Не помните — выберите «Прочие».
          </p>
          <List>
            {ops.map((op) => {
              const s = suggestRule(rules, op);
              return (
                <li key={op.id}>
                  <OpRow
                    op={op}
                    categories={categories}
                    onOpen={() => onOpen(op)}
                    subtitle={`${formatIsoDate(op.date)} · ${BANK_LABEL[op.bank]}${s ? ` · похоже на «${s.label || flowLabel(s.flow, directionOf(op.amount))}»` : ''}`}
                  />
                </li>
              );
            })}
          </List>
        </>
      )}
    </Sheet>
  );
}

export interface MerchantGroup {
  key: string;
  /** The newest operation stands for the merchant. */
  op: BankOp;
  count: number;
  /** Signed, tiyn. */
  total: number;
}

/** Merchants without a category, the largest first. */
export function groupMerchants(ops: BankOp[]): MerchantGroup[] {
  const map = new Map<string, MerchantGroup>();
  for (const op of ops) {
    if (groupOf(op) !== UNSORTED) continue;
    // Purchases and refunds of one shop are different directions, and rules look at the direction.
    const key = `${directionOf(op.amount)}|${op.key}`;
    const g = map.get(key);
    if (g) {
      g.count += 1;
      g.total += op.amount;
      if (op.date > g.op.date) g.op = op;
    } else map.set(key, { key, op, count: 1, total: op.amount });
  }
  return [...map.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

export function SortSheet({ groups, onOpen, onClose }: { groups: MerchantGroup[]; onOpen: (g: MerchantGroup) => void; onClose: () => void }) {
  return (
    <Sheet title="Разобрать" onClose={onClose}>
      {groups.length === 0 ? (
        <AllDone />
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-500">Этих продавцов нет в словаре. Выберите категорию один раз — дальше приложение запомнит.</p>
          <List>
            {groups.map((g) => (
              <li key={g.key}>
                <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-800/40" onClick={() => onOpen(g)}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{g.op.details || g.op.kind}</span>
                    <span className="block text-xs text-slate-500">
                      {opsCount(g.count)}
                      {g.op.amount > 0 ? ' · возврат' : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatTiyn(g.total)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" />
                </button>
              </li>
            ))}
          </List>
        </>
      )}
    </Sheet>
  );
}

/** Remembered rules, and removing loaded operations. */
export function RulesSheet({
  rules,
  categories,
  range,
  count,
  onDeleteRule,
  onDeleteOps,
  onClose,
}: {
  rules: BankRule[];
  categories: Map<string, Category>;
  range: { from: string; to: string } | null;
  count: number;
  onDeleteRule: (r: BankRule) => void;
  onDeleteOps: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Мои правила" onClose={onClose}>
      <div className="space-y-4">
        {rules.length === 0 ? (
          <EmptyState icon={<ListChecks className="h-6 w-6" />} title="Правил пока нет" text="Они появятся, когда вы выберете категорию и оставите «Запомнить правило»." />
        ) : (
          <List>
            {rules.map((r) => {
              const g = groupView(r.flow === 'spend' ? (r.categoryId ?? UNSORTED) : `flow:${r.flow}`, categories);
              return (
                <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                  <CategoryIcon category={g.category} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {r.key}
                      {r.amount !== null && ` · ${formatTiyn(r.amount)}`}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      → {r.flow === 'spend' ? g.name : flowLabel(r.flow, r.direction)}
                      {r.label && ` · ${r.label}`}
                      {r.direction === 'in' && r.flow === 'spend' && ' (возврат)'}
                    </span>
                  </span>
                  <button className="icon-btn" onClick={() => onDeleteRule(r)} aria-label={`Удалить правило ${r.key}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </List>
        )}
        {rules.length > 0 && <p className="text-xs text-slate-500">Удалённое правило перестаёт действовать на новые выписки. Уже разобранные операции не меняются.</p>}

        {range && count > 0 && (
          <div className="border-t border-slate-800 pt-4">
            <button className="btn-danger w-full" onClick={onDeleteOps}>
              <Trash2 className="h-4 w-4" />
              Удалить операции за период
            </button>
            <p className="mt-1.5 text-xs text-slate-500">
              {formatDateRange(range.from, range.to)}: {opsCount(count)}. Правила останутся, выписку можно загрузить заново.
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

const List = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">{children}</ul>;
const AllDone = () => <EmptyState icon={<ListChecks className="h-6 w-6" />} title="Всё разобрано" />;
