import { FLOW_LABEL, isExpenseFlow, isIncomeFlow } from './classify';
import type { BankOp, Flow } from './types';
import type { CategoryTotal } from '../spending';

type Op = Pick<BankOp, 'date' | 'amount' | 'fee' | 'flow' | 'categoryId'>;

/** Groups in the report: a wallet category for purchases, or a flow. */
export const UNSORTED = 'flow:unsorted';
export const flowGroup = (f: Flow) => `flow:${f}`;
export const groupOf = (o: Pick<BankOp, 'flow' | 'categoryId'>) => (o.flow === 'spend' ? (o.categoryId ?? UNSORTED) : flowGroup(o.flow));

/** Icon and colour slot (CATEGORY_COLORS) of the groups that are not wallet categories. */
export const FLOW_STYLE: Record<string, { name: string; icon: string; color: number | null }> = {
  [UNSORTED]: { name: 'Не разобрано', icon: 'tag', color: null },
  ...Object.fromEntries(
    (
      [
        ['salary', 'briefcase', 5],
        ['people_in', 'users', 0],
        ['loan_in', 'hand-coins', 1],
        ['other_in', 'coins', 3],
        ['people_out', 'users', 0],
        ['cash', 'banknote', 5],
        ['credit', 'landmark', 7],
        ['debt', 'handshake', 6],
        ['fee', 'percent', 3],
        ['other_out', 'wallet', 4],
        ['own', 'credit-card', null],
        ['cancelled', 'receipt', null],
        ['ask', 'tag', null],
      ] as [Flow, string, number | null][]
    ).map(([f, icon, color]) => [flowGroup(f), { name: FLOW_LABEL[f], icon, color }]),
  ),
};

export interface Report {
  /** Tiyn, positive. Refunds make the expense smaller and are not income. */
  income: number;
  expense: number;
  incomeItems: CategoryTotal[];
  expenseItems: CategoryTotal[];
  /** Transfers between own accounts, one side only. Shown, never counted. */
  own: { count: number; total: number };
  /** Not counted until the user says what they are. */
  ask: { count: number; in: number; out: number };
  /** Merchants without a category (counted as "Не разобрано"). */
  unsorted: number;
}

export function buildReport(ops: Op[]): Report {
  const inMap = new Map<string, { total: number; count: number }>();
  const outMap = new Map<string, { total: number; count: number }>();
  const put = (map: typeof inMap, id: string, amount: number, count = 1) => {
    const cur = map.get(id) ?? { total: 0, count: 0 };
    map.set(id, { total: cur.total + amount, count: cur.count + count });
  };
  const own = { count: 0, total: 0 };
  const ask = { count: 0, in: 0, out: 0 };
  let ownIn = 0;
  let ownOut = 0;
  let unsorted = 0;

  for (const o of ops) {
    // The bank's fee is money spent whatever the transfer itself was.
    if (o.fee) put(outMap, flowGroup('fee'), o.fee);
    if (o.flow === 'ask') {
      ask.count += 1;
      if (o.amount > 0) ask.in += o.amount;
      else ask.out -= o.amount;
    } else if (o.flow === 'own') {
      own.count += 1;
      if (o.amount > 0) ownIn += o.amount;
      else ownOut -= o.amount;
    } else if (isIncomeFlow(o.flow)) {
      put(inMap, groupOf(o), o.amount);
    } else if (isExpenseFlow(o.flow)) {
      put(outMap, groupOf(o), -o.amount);
      if (groupOf(o) === UNSORTED) unsorted += 1;
    }
  }
  own.total = Math.max(ownIn, ownOut);

  const items = (map: typeof inMap) => {
    const total = [...map.values()].reduce((s, v) => s + v.total, 0);
    // Shares are of what was spent: a category that is all refunds has no share.
    const positive = [...map.values()].reduce((s, v) => s + Math.max(0, v.total), 0);
    const list: CategoryTotal[] = [...map.entries()]
      .map(([categoryId, v]) => ({ categoryId, ...v, share: positive > 0 ? Math.max(0, v.total) / positive : 0 }))
      .sort((a, b) => b.total - a.total || a.categoryId.localeCompare(b.categoryId));
    return { total, list };
  };
  const i = items(inMap);
  const e = items(outMap);
  return { income: i.total, expense: e.total, incomeItems: i.list, expenseItems: e.list, own, ask, unsorted };
}

/** The report in a few lines: what was earned, what went on living, what went to lenders. Zero lines are left out. */
export function breakdown(r: Report): { income: [string, number][]; expense: [string, number][] } {
  const sum = (items: CategoryTotal[], ...ids: string[]) => items.filter((i) => ids.includes(i.categoryId)).reduce((s, i) => s + i.total, 0);
  const f = flowGroup;
  const purchases = r.expenseItems.filter((i) => i.categoryId === UNSORTED || !i.categoryId.startsWith('flow:')).reduce((s, i) => s + i.total, 0);
  const lines = (list: [string, number][]) => list.filter(([, v]) => v !== 0);
  return {
    income: lines([
      ['Зарплата', sum(r.incomeItems, f('salary'))],
      ['От людей', sum(r.incomeItems, f('people_in'))],
      ['Займы', sum(r.incomeItems, f('loan_in'))],
      ['Прочее', sum(r.incomeItems, f('other_in'))],
    ]),
    expense: lines([
      ['Покупки', purchases],
      ['Людям, наличные', sum(r.expenseItems, f('people_out'), f('cash'))],
      ['Кредиты и долги', sum(r.expenseItems, f('credit'), f('debt'))],
      ['Комиссии, прочее', sum(r.expenseItems, f('fee'), f('other_out'))],
    ]),
  };
}

// ---------- dates ----------

export interface DateRange {
  from: string;
  to: string;
}

const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.toISOString().slice(0, 10);
};

/** Calendar month `offset` months away from the one `date` is in. */
export function monthRange(date: string, offset = 0): DateRange {
  const [y, m] = date.split('-').map(Number);
  return { from: iso(y, m + offset, 1), to: iso(y, m + offset + 1, 0) };
}

/** Money received by the salary that opens a period is at least this part of the largest one; smaller ones are bonuses. */
const MAIN_SALARY = 0.5;

/** From one salary to the day before the next, oldest first. The last one is open-ended up to `end`. */
export function salaryRanges(salaries: Pick<BankOp, 'date' | 'amount'>[], end: string): DateRange[] {
  const byDate = new Map<string, number>();
  for (const s of salaries) byDate.set(s.date, (byDate.get(s.date) ?? 0) + s.amount);
  const max = Math.max(0, ...byDate.values());
  const starts = [...byDate.entries()].filter(([, a]) => a >= max * MAIN_SALARY).map(([d]) => d).sort();
  return starts.map((from, i) => {
    const next = starts[i + 1];
    const to = next ? new Date(Date.parse(`${next}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : end;
    return { from, to: to < from ? from : to };
  });
}
