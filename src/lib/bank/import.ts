import { cancelledKey, classify, isCancellation, isExternalTransfer } from './classify';
import type { CategorySeed } from './dictionary';
import { merchantKey } from './text';
import type { BankOp, BankRule, NewBankOp, ParsedOp, ParsedStatement } from './types';
import type { Category } from '../types';

/** cyrb53: a small, stable string hash. Not for security, only for ids. */
function hash53(s: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Statements carry no operation ids, so an id is made from what the bank printed. The same operation in two
 * overlapping statements gets the same id. Equal operations on one day (two bus tickets) are real, so they are
 * numbered: the second one gets its own id, and a later statement with three of them adds only the third.
 */
export function withIds(ops: ParsedOp[]): { id: string; op: ParsedOp }[] {
  const seen = new Map<string, number>();
  return ops.map((op) => {
    const base = JSON.stringify([op.bank, op.account, op.date, op.amount, op.fee, op.kind, op.raw]);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const text = `${base}#${n}`;
    return { id: `${op.bank}-${op.date}-${hash53(text, 0)}${hash53(text, 1)}`, op };
  });
}

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
export const shiftDate = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The other bank may book a transfer a little later. */
export const PAIR_DAYS = 3;
/** How long after a transfer its cancellation can come. */
const CANCEL_DAYS = 30;
/** Saved operations around the imported dates that pairing has to see. */
export const LOOKBACK_DAYS = CANCEL_DAYS;

type Pairable = Pick<BankOp, 'id' | 'bank' | 'account' | 'date' | 'amount' | 'kind' | 'details' | 'key' | 'flow' | 'pairId' | 'noPair'>;

/**
 * Find both sides of transfers between the user's own banks (same amount, close dates, different accounts) and
 * of cancelled transfers. Returns pairs of ids; each operation is used once.
 */
export function findPairs(ops: Pairable[]): { a: string; b: string; flow: 'own' | 'cancelled' }[] {
  const pairs: { a: string; b: string; flow: 'own' | 'cancelled' }[] = [];
  const used = new Set<string>();
  const free = ops.filter((o) => !o.pairId && !o.noPair);

  /** Nearest first; a payment the user has named (a loan) is taken only when nothing else fits. */
  const take = (left: Pairable[], right: Pairable[], maxDays: number, ok: (l: Pairable, r: Pairable) => boolean, flow: 'own' | 'cancelled') => {
    const options: { l: Pairable; r: Pairable; days: number; named: number }[] = [];
    for (const r of right) {
      for (const l of left) {
        const days = dayNumber(r.date) - dayNumber(l.date);
        if (l.amount === -r.amount && days >= 0 && days <= maxDays && ok(l, r)) {
          options.push({ l, r, days, named: l.flow === 'ask' || l.flow === 'own' ? 0 : 1 });
        }
      }
    }
    options.sort((x, y) => x.days - y.days || x.named - y.named || x.l.id.localeCompare(y.l.id) || x.r.id.localeCompare(y.r.id));
    for (const { l, r } of options) {
      if (used.has(l.id) || used.has(r.id)) continue;
      used.add(l.id);
      used.add(r.id);
      pairs.push({ a: l.id, b: r.id, flow });
    }
  };

  // Cancellations first: a cancelled transfer never arrived, so it cannot be one side of an own transfer.
  take(
    free.filter((o) => o.amount < 0 && o.kind === 'Перевод'),
    free.filter(isCancellation),
    CANCEL_DAYS,
    (l, r) => l.bank === r.bank && l.account === r.account && l.key === cancelledKey(r.details),
    'cancelled',
  );
  take(
    free.filter((o) => o.amount < 0 && isExternalTransfer(o)),
    free.filter((o) => o.amount > 0 && isExternalTransfer(o)),
    PAIR_DAYS,
    (l, r) => l.bank !== r.bank,
    'own',
  );
  return pairs;
}

export interface ImportPlan {
  /** New operations, ready to save. */
  add: NewBankOp[];
  /** Saved operations that turned out to be the other side of a new one. */
  update: { id: string; patch: Pick<BankOp, 'flow' | 'categoryId' | 'pairId'> }[];
  /** Already saved earlier. */
  known: number;
  /** Left out by the "load from" date. */
  before: number;
  /** Categories the dictionary needs and the user does not have yet. */
  createCategories: CategorySeed[];
}

/**
 * What saving these statements would do. Pure: the preview and the save use the same plan.
 * `saved` — operations already stored for the statements' dates, with LOOKBACK_DAYS on both sides.
 */
export function planImport(
  statements: ParsedStatement[],
  fromDate: string,
  saved: BankOp[],
  rules: BankRule[],
  categories: Pick<Category, 'id' | 'name' | 'type' | 'archived'>[],
): ImportPlan {
  const savedById = new Map(saved.map((o) => [o.id, o]));
  const add = new Map<string, NewBankOp>();
  const seeds = new Map<string, CategorySeed>();
  let before = 0;
  const known = new Set<string>();

  for (const st of statements) {
    // Numbering runs over the whole statement; two files with the same day give the same ids.
    for (const { id, op } of withIds(st.ops)) {
      if (op.date < fromDate) {
        before += 1;
        continue;
      }
      if (savedById.has(id)) {
        known.add(id);
        continue;
      }
      if (add.has(id)) continue;
      const key = merchantKey(op.details);
      const { create, ...cls } = classify(op, key, rules, categories);
      if (create) seeds.set(create.id, create);
      add.set(id, {
        id, bank: op.bank, account: op.account, date: op.date, amount: op.amount, fee: op.fee, kind: op.kind, details: op.details,
        key, ...cls, pairId: null, noPair: false, manual: false,
      });
    }
  }

  // A saved operation can point at one that was deleted and is now loaded again: it is free to pair.
  const pool: Pairable[] = [...saved.map((o) => (o.pairId && add.has(o.pairId) ? { ...o, pairId: null } : o)), ...add.values()];
  const update: ImportPlan['update'] = [];
  for (const { a, b, flow } of findPairs(pool)) {
    for (const [id, pairId] of [[a, b], [b, a]]) {
      const fresh = add.get(id);
      if (fresh) Object.assign(fresh, { flow, categoryId: null, pairId });
      else update.push({ id, patch: { flow, categoryId: null, pairId } });
    }
  }
  const usedCategories = new Set([...add.values()].map((o) => o.categoryId));
  return { add: [...add.values()], update, known: known.size, before, createCategories: [...seeds.values()].filter((c) => usedCategories.has(c.id)) };
}

/** Salary dates to offer as "load from", newest first. */
export function salaryDates(statements: ParsedStatement[]): string[] {
  const dates = statements.flatMap((s) => s.ops.filter((o) => classify(o, merchantKey(o.details), [], []).flow === 'salary').map((o) => o.date));
  return [...new Set(dates)].sort().reverse();
}
