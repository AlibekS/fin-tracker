import { lookupMerchant, resolveCategory, type CategorySeed } from './dictionary';
import { merchantKey } from './text';
import { directionOf, type BankOp, type BankRule, type Direction, type Flow, type NewBankOp, type ParsedOp } from './types';
import type { Category } from '../types';

export const FLOW_LABEL: Record<Flow, string> = {
  salary: 'Зарплата',
  people_in: 'От людей',
  loan_in: 'Займы',
  other_in: 'Прочие поступления',
  spend: 'Покупки',
  people_out: 'Переводы людям',
  cash: 'Наличные',
  credit: 'Кредиты',
  debt: 'Возврат долгов',
  fee: 'Комиссии банка',
  other_out: 'Прочие переводы',
  own: 'Между своими счетами',
  cancelled: 'Отменено',
  ask: 'Уточнить',
};

/** What the user can choose from. */
export const FLOW_CHOICES: Record<Direction, Flow[]> = {
  in: ['salary', 'people_in', 'loan_in', 'other_in', 'spend', 'own'],
  out: ['spend', 'people_out', 'credit', 'debt', 'cash', 'fee', 'other_out', 'own'],
};

/** Money coming in under an expense flow is a refund: it makes the expense smaller. */
export const flowLabel = (flow: Flow, direction: Direction) => (flow === 'spend' && direction === 'in' ? 'Возврат покупки' : FLOW_LABEL[flow]);

const IN_FLOWS: Flow[] = ['salary', 'people_in', 'loan_in', 'other_in'];
const OUT_FLOWS: Flow[] = ['spend', 'people_out', 'cash', 'credit', 'debt', 'fee', 'other_out'];
export const isIncomeFlow = (f: Flow) => IN_FLOWS.includes(f);
export const isExpenseFlow = (f: Flow) => OUT_FLOWS.includes(f);

/** A transfer to or from a card in another bank: the statement does not say whose. Pairing looks at these only. */
export function isExternalTransfer(op: Pick<ParsedOp, 'bank' | 'kind' | 'details' | 'amount'>): boolean {
  if (op.bank === 'halyk') return op.amount < 0 ? op.kind === 'Перевод на другую карту' : op.kind === 'Поступление перевода';
  if (op.amount > 0) return op.kind === 'Пополнение' && /^С карты другого банка/i.test(op.details);
  return op.kind === 'Перевод' && /^На карту другого банка/i.test(op.details);
}

const CANCEL = /^Отмена\s+(?:перевода\s+)?/i;
export const isCancellation = (op: Pick<ParsedOp, 'kind' | 'details' | 'amount'>) => op.amount > 0 && op.kind === 'Перевод' && CANCEL.test(op.details);
/** "Отмена перевода на карту…" → "на карту…": what the original was called. */
export const cancelledKey = (details: string) => merchantKey(details.replace(CANCEL, ''));

const EMPLOYER = /(?:^|\s)(?:ТОО|TOO|АО|ИП|ГКП|РГП|КГП|РГУ|КГУ|ГУ|НАО|LLP|JSC)(?=\s|"|«|$)/;

/** Classification by the bank's own operation type, before the user's rules. */
export function builtinFlow(op: Pick<ParsedOp, 'bank' | 'kind' | 'details' | 'amount'>, key: string): { flow: Flow; categoryId: string | null } {
  const plain = (flow: Flow) => ({ flow, categoryId: null });
  if (op.kind === 'Покупка') return lookupMerchant(key);
  if (/кредит/i.test(op.kind)) return plain(op.amount > 0 ? 'loan_in' : 'credit');
  if (/^(?:Поступление со своего|Перевод на свой)/.test(op.kind)) return plain('own');
  if (/^Снятие/.test(op.kind)) return plain('cash');
  if (/^Разное/.test(op.kind)) return plain('fee');
  if (op.kind === 'Оплата картотеки') return plain(/займ/i.test(op.details) ? 'credit' : 'fee');
  if (op.kind === 'Поступление на счет') return plain(EMPLOYER.test(op.details) ? 'salary' : 'other_in');
  // Incoming Halyk transfers name nobody, but they are people's transfers unless a pair turns up.
  if (op.kind === 'Поступление перевода') return plain('people_in');
  // A cancellation whose transfer is not loaded: money sent to a person came back, so that expense gets smaller.
  if (isCancellation(op)) return plain(/другого банка/i.test(op.details) ? 'ask' : 'people_out');
  if (isExternalTransfer(op)) return plain('ask');
  if (op.kind === 'Перевод') return plain(op.amount > 0 ? 'people_in' : 'people_out');
  // "В Kaspi Терминале": cash put on the card, the statement does not say whose.
  if (op.kind === 'Пополнение') return plain(/Терминал|Банкомат/i.test(op.details) ? 'ask' : 'people_in');
  return plain('ask');
}

type RuleTarget = Pick<BankOp, 'key' | 'amount'>;

export const ruleMatches = (r: Pick<BankRule, 'key' | 'direction' | 'amount'>, op: RuleTarget) =>
  r.key === op.key && r.direction === directionOf(op.amount) && (r.amount === null || r.amount === Math.abs(op.amount));

/** The user's rule for an operation; one for the exact amount beats a general one. */
export function findRule(rules: BankRule[], op: RuleTarget): BankRule | null {
  const list = rules.filter((r) => ruleMatches(r, op));
  return list.find((r) => r.amount !== null) ?? list[0] ?? null;
}

/** How far from a rule's amount an operation may be to be offered (never applied) as the same payment. */
const NEAR = 0.05;

export function suggestRule(rules: BankRule[], op: RuleTarget): BankRule | null {
  const size = Math.abs(op.amount);
  const near = rules
    .filter((r) => r.amount !== null && r.key === op.key && r.direction === directionOf(op.amount) && Math.abs(size - r.amount) <= r.amount * NEAR)
    .sort((a, b) => Math.abs(size - a.amount!) - Math.abs(size - b.amount!));
  return near[0] ?? null;
}

type Cat = Pick<Category, 'id' | 'name' | 'type' | 'archived'>;

/** Rules first, then the bank's type and the dictionary. */
export function classify(op: ParsedOp, key: string, rules: BankRule[], categories: Cat[]): Pick<NewBankOp, 'flow' | 'categoryId' | 'label'> & { create?: CategorySeed } {
  const rule = findRule(rules, { key, amount: op.amount });
  if (rule) {
    const alive = rule.categoryId !== null && categories.some((c) => c.id === rule.categoryId && !c.archived);
    if (rule.flow !== 'spend' || alive) return { flow: rule.flow, categoryId: rule.flow === 'spend' ? rule.categoryId : null, label: rule.label };
  }
  const { flow, categoryId } = builtinFlow(op, key);
  if (!categoryId) return { flow, categoryId: null, label: '' };
  const { id, create } = resolveCategory(categoryId, categories);
  return { flow, categoryId: id, label: '', create };
}
