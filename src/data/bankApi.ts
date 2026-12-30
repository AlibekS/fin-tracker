import {
  doc, getDocs, getDocsFromServer, query, serverTimestamp, setDoc, where, writeBatch, deleteDoc, type WriteBatch,
} from 'firebase/firestore';
import { getFirebase } from '../firebase';
import { ruleMatches } from '../lib/bank/classify';
import type { CategorySeed } from '../lib/bank/dictionary';
import { LOOKBACK_DAYS, shiftDate, type ImportPlan } from '../lib/bank/import';
import type { BankOp, BankRule, Flow } from '../lib/bank/types';
import { toBankOp } from './convert';
import { bankOpRef, bankOpsCol, bankRuleRef, bankRulesCol, categoryRef } from './refs';

const db = () => getFirebase().db;

/** Firestore takes up to 500 writes in one batch. */
const BATCH = 200;

async function inBatches<T>(items: T[], write: (batch: WriteBatch, item: T) => void) {
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = writeBatch(db());
    for (const item of items.slice(i, i + BATCH)) write(batch, item);
    await batch.commit();
  }
}

/**
 * Saved operations around the dates of a statement, from the server. Not from the offline cache: an operation
 * missing there would look new, and saving it again would wipe the user's own changes to it.
 */
export async function loadSavedOps(uid: string, from: string, to: string): Promise<BankOp[]> {
  const snap = await getDocsFromServer(
    query(bankOpsCol(uid), where('date', '>=', shiftDate(from, -LOOKBACK_DAYS)), where('date', '<=', shiftDate(to, LOOKBACK_DAYS))),
  );
  return snap.docs.map(toBankOp);
}

/** Save an import. Stopping halfway is safe: loading the same file again adds only what is missing. */
export async function saveImport(uid: string, plan: ImportPlan, nextCategoryOrder: number) {
  // Categories first, so no saved operation points at a category that does not exist.
  await createCategories(uid, plan.createCategories, nextCategoryOrder);
  await inBatches(plan.add, (batch, { id, ...op }) => batch.set(bankOpRef(uid, id), { ...op, createdAt: serverTimestamp() }));
  await inBatches(plan.update, (batch, u) => batch.update(bankOpRef(uid, u.id), u.patch));
}

function createCategories(uid: string, seeds: CategorySeed[], order: number) {
  return inBatches(
    seeds.map((c, i) => ({ c, order: order + i })),
    (batch, { c: { id, ...rest }, order }) =>
      batch.set(categoryRef(uid, id), { ...rest, type: 'expense', order, archived: false, createdAt: serverTimestamp() }),
  );
}

export type OpUse = Pick<BankOp, 'flow' | 'categoryId' | 'label'>;

/**
 * Change one operation by hand. If it was one side of a transfer pair, the pair is taken apart for good and
 * the other side goes back to "Уточнить".
 */
export async function setOpUse(uid: string, op: BankOp, use: OpUse, manual = true) {
  const batch = writeBatch(db());
  const unpair = op.pairId !== null && use.flow !== op.flow;
  batch.update(bankOpRef(uid, op.id), { ...use, manual, ...(unpair ? { pairId: null, noPair: true } : {}) });
  if (unpair) batch.update(bankOpRef(uid, op.pairId!), { flow: 'ask' satisfies Flow, categoryId: null, pairId: null, noPair: true });
  await batch.commit();
}

export type RuleInput = Omit<BankRule, 'id'>;

/** One rule per merchant, direction and amount: saving it again replaces the old one. */
function ruleId(uid: string, input: RuleInput, rules: BankRule[]): string {
  const same = rules.find((r) => r.key === input.key && r.direction === input.direction && r.amount === input.amount);
  return same?.id ?? doc(bankRulesCol(uid)).id;
}

/**
 * Remember a rule and apply it to everything already loaded, except operations changed by hand, pairs, and
 * (for a general rule) operations that have a rule for their exact amount. `count` is how many it covers;
 * `done` settles when the server has it all: offline that is later, the changes are queued meanwhile.
 */
export async function saveRule(uid: string, input: RuleInput, rules: BankRule[]): Promise<{ count: number; done: Promise<unknown> }> {
  const saved = setDoc(bankRuleRef(uid, ruleId(uid, input, rules)), { ...input, createdAt: serverTimestamp() });
  const snap = await getDocs(query(bankOpsCol(uid), where('key', '==', input.key)));
  const exact = input.amount === null ? rules.filter((r) => r.amount !== null) : [];
  const targets = snap.docs
    .map(toBankOp)
    .filter((o) => ruleMatches(input, o) && !o.manual && !o.pairId && !exact.some((r) => ruleMatches(r, o)));
  const use: OpUse = { flow: input.flow, categoryId: input.categoryId, label: input.label };
  const applied = inBatches(targets, (batch, o) => batch.update(bankOpRef(uid, o.id), use));
  return { count: targets.length, done: Promise.all([saved, applied]) };
}

export const deleteRule = (uid: string, id: string) => deleteDoc(bankRuleRef(uid, id));

/** Remove loaded operations of a date range. Loading the statement again brings them back. */
export async function deleteOps(uid: string, from: string, to: string): Promise<number> {
  const snap = await getDocsFromServer(query(bankOpsCol(uid), where('date', '>=', from), where('date', '<=', to)));
  const ops = snap.docs.map(toBankOp);
  const gone = new Set(ops.map((o) => o.id));
  // The other side of a pair stays loaded: without its partner it has to be asked about again.
  const widowed = ops.flatMap((o) => (o.pairId && !gone.has(o.pairId) ? [o.pairId] : []));
  await inBatches(widowed, (batch, id) => batch.update(bankOpRef(uid, id), { flow: 'ask' satisfies Flow, categoryId: null, pairId: null }));
  await inBatches(ops, (batch, o) => batch.delete(bankOpRef(uid, o.id)));
  return ops.length;
}
