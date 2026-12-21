import type { User } from 'firebase/auth';
import {
  addDoc, arrayUnion, deleteDoc, doc, getDoc, getDocs, orderBy, query, runTransaction, serverTimestamp, setDoc,
  updateDoc, writeBatch, type Timestamp,
} from 'firebase/firestore';
import { getFirebase } from '../firebase';
import { dueDateIso, type PeriodKey, periodId, parsePeriodId } from '../lib/periods';
import { planTemplateSync, templateExpenseId } from '../lib/sync';
import { DEFAULT_CATEGORIES } from '../lib/spending';
import {
  type Category, type Expense, type PayKind, type PaySettings, type Settings, type Template, type Transaction,
} from '../lib/types';
import { toExpense, toPeriod } from './convert';
import {
  categoriesCol, categoryRef, expenseRef, expensesCol, periodRef, periodsCol, settingsRef, templateRef, templatesCol,
  transactionRef, transactionsCol, userRef,
} from './refs';

const db = () => getFirebase().db;

// ---------- profile ----------

/**
 * Creates users/{uid} on first sign-in, refreshes name/avatar afterwards.
 * Settings are not written here: a missing settings doc already reads as the defaults, and writing the
 * defaults would wipe real settings whenever the profile doc happens to be missing.
 */
export async function ensureProfile(user: User): Promise<void> {
  const ref = userRef(user.uid);
  const profile = {
    name: user.displayName ?? '',
    email: user.email ?? '',
    photoURL: user.photoURL ?? null,
    lastLoginAt: serverTimestamp(),
  };
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await setDoc(ref, profile, { merge: true });
    return;
  }
  await setDoc(ref, { ...profile, createdAt: serverTimestamp() }, { merge: true });
}

// ---------- settings ----------

export function savePaySettings(uid: string, kind: PayKind, value: PaySettings) {
  return setDoc(settingsRef(uid), { [kind]: value }, { merge: true });
}

export function setCurrentPeriod(uid: string, pid: string | null) {
  return setDoc(settingsRef(uid), { currentPeriodId: pid }, { merge: true });
}

// ---------- templates ----------

export type TemplateInput = Pick<Template, 'name' | 'amount' | 'icon' | 'kind'>;

/** Firestore ids are generated client-side, so the new template is known before the write is acknowledged. */
export const newTemplateId = (uid: string) => doc(templatesCol(uid)).id;

export async function addTemplate(uid: string, id: string, input: TemplateInput, order: number) {
  await setDoc(templateRef(uid, id), { ...input, order, createdAt: serverTimestamp() });
}

export async function updateTemplate(uid: string, id: string, patch: Partial<TemplateInput & { order: number }>) {
  await updateDoc(templateRef(uid, id), patch);
}

export async function deleteTemplate(uid: string, id: string) {
  await deleteDoc(templateRef(uid, id));
}

/** Persist a new order for the templates of one payout (index → order). */
export async function reorderTemplates(uid: string, ordered: Template[]) {
  const batch = writeBatch(db());
  ordered.forEach((t, i) => {
    if (t.order !== i) batch.update(templateRef(uid, t.id), { order: i });
  });
  await batch.commit();
}

// ---------- periods ----------

/**
 * Materialise a period (period doc + expenses copied from its payout's templates).
 * Called before the first write into a period the user has only been previewing.
 */
export function createPeriod(uid: string, key: PeriodKey, settings: Settings, templates: Template[]) {
  const pid = periodId(key);
  const batch = writeBatch(db());
  batch.set(
    periodRef(uid, pid),
    { kind: key.kind, year: key.year, month: key.month, dueDate: dueDateIso(key, settings), createdAt: serverTimestamp() },
    { merge: true },
  );
  for (const t of templates.filter((t) => t.kind === key.kind)) {
    batch.set(expenseRef(uid, pid, templateExpenseId(t.id)), templateToExpense(t));
  }
  return batch.commit();
}

/**
 * Create the period only if the server confirms it does not exist yet (a transaction: needs the network,
 * never overwrites a period made on another device). Used where creating it is a nicety, not a must.
 */
export function createPeriodIfMissing(uid: string, key: PeriodKey, settings: Settings, templates: Template[]) {
  const pid = periodId(key);
  return runTransaction(db(), async (tx) => {
    if ((await tx.get(periodRef(uid, pid))).exists()) return;
    tx.set(periodRef(uid, pid), { kind: key.kind, year: key.year, month: key.month, dueDate: dueDateIso(key, settings), createdAt: serverTimestamp() });
    for (const t of templates.filter((t) => t.kind === key.kind)) tx.set(expenseRef(uid, pid, templateExpenseId(t.id)), templateToExpense(t));
  });
}

function templateToExpense(t: Template) {
  return {
    name: t.name,
    amount: t.amount,
    icon: t.icon,
    templateId: t.id,
    custom: false,
    order: t.order,
    paid: false,
    paidAt: null,
    createdAt: serverTimestamp(),
  };
}

/**
 * Mark income as received (freezing the amount and the payout date) or back to "expected".
 * The expected-income override (`income`) is never touched here, so un-receiving restores the plan as it was.
 */
export function setReceived(uid: string, key: PeriodKey, settings: Settings, received: boolean, receivedIncome: number | null) {
  return setDoc(
    periodRef(uid, periodId(key)),
    {
      received,
      receivedAt: received ? serverTimestamp() : null,
      receivedIncome: received ? receivedIncome : null,
      ...(received ? { dueDate: dueDateIso(key, settings) } : {}),
    },
    { merge: true },
  );
}

/** Expected income for a period that has not been received yet (null → as in settings). */
export function setPeriodIncome(uid: string, pid: string, income: number | null) {
  return setDoc(periodRef(uid, pid), { income }, { merge: true });
}

/** Correct the amount of income that was actually received. */
export function setReceivedIncome(uid: string, pid: string, amount: number) {
  return setDoc(periodRef(uid, pid), { receivedIncome: amount }, { merge: true });
}

// ---------- expenses ----------

export type ExpenseInput = Pick<Expense, 'name' | 'amount' | 'icon'>;

export function addOneOffExpense(uid: string, pid: string, input: ExpenseInput) {
  return addDoc(expensesCol(uid, pid), {
    ...input,
    templateId: null,
    custom: false,
    order: Date.now(),
    paid: false,
    paidAt: null,
    createdAt: serverTimestamp(),
  });
}

export function updateExpense(uid: string, pid: string, e: Expense, patch: Partial<ExpenseInput>) {
  return updateDoc(expenseRef(uid, pid, e.id), { ...patch, ...(e.templateId ? { custom: true } : {}) });
}

export function setExpensePaid(uid: string, pid: string, id: string, paid: boolean) {
  return updateDoc(expenseRef(uid, pid, id), { paid, paidAt: paid ? serverTimestamp() : null });
}

/** Remove an expense from this period only (templates stay untouched). */
export function removeExpense(uid: string, pid: string, e: Expense) {
  const batch = writeBatch(db());
  batch.delete(expenseRef(uid, pid, e.id));
  if (e.templateId) batch.set(periodRef(uid, pid), { removedTemplateIds: arrayUnion(e.templateId) }, { merge: true });
  return batch.commit();
}

// ---------- template → period sync ----------

/** Apply template changes to one period. */
export async function syncPeriodWithTemplates(
  uid: string,
  pid: string,
  templates: Template[],
  expenses: Expense[],
  removedTemplateIds: string[],
  { restoreRemoved = false }: { restoreRemoved?: boolean } = {},
) {
  const key = parsePeriodId(pid);
  if (!key) return;
  const plan = planTemplateSync(
    templates.filter((t) => t.kind === key.kind),
    expenses,
    restoreRemoved ? [] : removedTemplateIds,
  );
  const clearRemoved = restoreRemoved && removedTemplateIds.length > 0;
  if (!plan.create.length && !plan.update.length && !plan.remove.length && !clearRemoved) return;
  const batch = writeBatch(db());
  if (clearRemoved) batch.set(periodRef(uid, pid), { removedTemplateIds: [] }, { merge: true });
  for (const t of plan.create) batch.set(expenseRef(uid, pid, templateExpenseId(t.id)), templateToExpense(t));
  for (const u of plan.update) batch.update(expenseRef(uid, pid, u.id), u.patch);
  for (const id of plan.remove) batch.delete(expenseRef(uid, pid, id));
  await batch.commit();
}

/**
 * "Apply templates to the period" button: reads the period as it is now (not as it was when the button was
 * rendered — queued template syncs may have changed it) and brings back templates removed from it.
 */
export async function applyTemplatesToPeriod(uid: string, pid: string, templates: Template[]) {
  const [period, exps] = await Promise.all([getDoc(periodRef(uid, pid)), getDocs(expensesCol(uid, pid))]);
  if (!period.exists()) return;
  await syncPeriodWithTemplates(uid, pid, templates, exps.docs.map(toExpense), toPeriod(period).removedTemplateIds, { restoreRemoved: true });
}

/**
 * After templates change, update every recent period whose income has not been received yet,
 * so planned lists follow the templates until the money actually arrives.
 */
export async function syncOpenPeriods(uid: string, templates: Template[]) {
  const snap = await getDocs(periodsCol(uid));
  const open = snap.docs.map(toPeriod).filter((p) => !p.received);
  await Promise.all(
    open.map(async (p) => {
      const exps = await getDocs(expensesCol(uid, p.id));
      await syncPeriodWithTemplates(uid, p.id, templates, exps.docs.map(toExpense), p.removedTemplateIds);
    }),
  );
}

export const historyQuery = (uid: string) => query(periodsCol(uid), orderBy('dueDate', 'desc'));

// ---------- wallet: categories ----------

/** Create the default categories once. Fixed ids make a double run (two devices) harmless. */
export function seedCategories(uid: string) {
  const batch = writeBatch(db());
  for (const c of DEFAULT_CATEGORIES) {
    const { id, ...rest } = c;
    batch.set(categoryRef(uid, id), { ...rest, archived: false }, { merge: true });
  }
  batch.set(settingsRef(uid), { categoriesSeeded: true }, { merge: true });
  return batch.commit();
}

export function markCategoriesSeeded(uid: string) {
  return setDoc(settingsRef(uid), { categoriesSeeded: true }, { merge: true });
}

export type CategoryInput = Pick<Category, 'name' | 'icon' | 'color' | 'type'>;

export const newCategoryId = (uid: string) => doc(categoriesCol(uid)).id;

export function addCategory(uid: string, id: string, input: CategoryInput, order: number) {
  return setDoc(categoryRef(uid, id), { ...input, order, archived: false, createdAt: serverTimestamp() });
}

export function updateCategory(uid: string, id: string, patch: Partial<CategoryInput & { archived: boolean }>) {
  return updateDoc(categoryRef(uid, id), patch);
}

// ---------- wallet: operations ----------

export type TransactionInput = Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'note' | 'date' | 'periodId'>;

export const newTransactionId = (uid: string) => doc(transactionsCol(uid)).id;

/** Also used to restore a deleted operation: same id and original createdAt, so it returns to its place. */
export function saveTransaction(uid: string, id: string, input: TransactionInput, createdAt?: Timestamp) {
  return setDoc(transactionRef(uid, id), { ...input, createdAt: createdAt ?? serverTimestamp() });
}

export function updateTransaction(uid: string, id: string, patch: Partial<TransactionInput>) {
  return updateDoc(transactionRef(uid, id), patch);
}

export function deleteTransaction(uid: string, id: string) {
  return deleteDoc(transactionRef(uid, id));
}
