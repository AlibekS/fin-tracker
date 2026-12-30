/**
 * Firestore security rules tests. Run with the emulator:
 *   npm run test:rules
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fin-tracker',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

// Shapes exactly as the app writes them (src/data/api.ts).
const template = { name: 'Садик', amount: 40000, icon: 'baby', kind: 'avans', order: 0 };
const expense = { name: 'Аиде', amount: 25000, icon: 'gift', templateId: null, custom: false, order: 0, paid: false, paidAt: null };
const category = { name: 'Продукты', icon: 'basket', color: 2, type: 'expense', order: 0, archived: false };
const operation = { type: 'expense', amount: 1500, categoryId: 'def-groceries', note: 'Magnum', date: '2026-12-21', periodId: '2026-12-avans' };

const bankOp = {
  bank: 'kaspi', account: '0001', date: '2026-12-18', amount: -150050, fee: 0, kind: 'Покупка', details: 'MAGNUM', key: 'MAGNUM',
  flow: 'spend', categoryId: 'def-groceries', label: '', pairId: null, noPair: false, manual: false,
};
const bankRule = { key: 'MAGNUM', direction: 'out', amount: null, flow: 'spend', categoryId: 'def-groceries', label: '' };

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'users/alice'), { name: 'Alice' });
    await setDoc(doc(db, 'users/alice/settings/main'), { avans: { income: 244000, day: 25 }, salary: { income: 260000, day: 10 } });
    await setDoc(doc(db, 'users/alice/templates/t1'), template);
    await setDoc(doc(db, 'users/alice/periods/2026-12-avans'), { kind: 'avans', year: 2026, month: 12, dueDate: '2026-12-25' });
    await setDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1'), expense);
    await setDoc(doc(db, 'users/alice/categories/c1'), category);
    await setDoc(doc(db, 'users/alice/transactions/x1'), { ...operation, createdAt: Timestamp.now() });
    await setDoc(doc(db, 'users/alice/bankOps/b1'), { ...bankOp, createdAt: Timestamp.now() });
    await setDoc(doc(db, 'users/alice/bankRules/r1'), { ...bankRule, createdAt: Timestamp.now() });
  });
});

const alice = () => env.authenticatedContext('alice').firestore() as unknown as Firestore;
const at = (db: Firestore, path: string) => doc(db, path);

describe('without sign-in', () => {
  it('cannot read or write anything', async () => {
    const db = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDocs(collection(db, 'users/alice/templates')));
    await assertFails(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertFails(setDoc(doc(db, 'users/alice/templates/x'), template));
    await assertFails(getDocs(collection(db, 'users')));
  });
});

describe('owner', () => {
  it('reads own data at any depth and deletes it', async () => {
    const db = alice();
    await assertSucceeds(getDoc(doc(db, 'users/alice')));
    await assertSucceeds(getDocs(collection(db, 'users/alice/templates')));
    await assertSucceeds(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertSucceeds(getDocs(collection(db, 'users/alice/transactions')));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/templates/t1')));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/transactions/x1')));
  });
});

describe('another signed-in user', () => {
  it("cannot read or write someone else's data", async () => {
    const db = env.authenticatedContext('bob').firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDocs(collection(db, 'users/alice/templates')));
    await assertFails(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertFails(setDoc(doc(db, 'users/alice/templates/evil'), template));
    await assertFails(deleteDoc(doc(db, 'users/alice/templates/t1')));
    await assertFails(getDocs(collection(db, 'users/alice/transactions')));
    await assertFails(getDocs(collection(db, 'users/alice/categories')));
    await assertFails(getDocs(collection(db, 'users/alice/bankOps')));
    await assertFails(getDocs(collection(db, 'users/alice/bankRules')));
    await assertFails(setDoc(doc(db, 'users/alice/bankOps/evil'), { ...bankOp, createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(db, 'users/alice/bankOps/b1')));
    await assertFails(setDoc(doc(db, 'users/alice/transactions/evil'), { ...operation, createdAt: serverTimestamp() }));
    await assertFails(getDocs(collection(db, 'users')));
  });

  it('starts with an empty profile of their own', async () => {
    const db = env.authenticatedContext('bob').firestore() as unknown as Firestore;
    await assertSucceeds(setDoc(doc(db, 'users/bob'), { name: 'Bob', email: 'bob@example.com', photoURL: null, lastLoginAt: serverTimestamp(), createdAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(db, 'users/bob/templates')));
  });
});

describe('everything outside users/{uid}', () => {
  it('is closed', async () => {
    const db = alice();
    await assertFails(getDoc(doc(db, 'public/x')));
    await assertFails(setDoc(doc(db, 'public/x'), { a: 1 }));
  });
});

// ---------- data validation ----------

describe('every write the app makes is accepted', () => {
  it('profile', async () => {
    const db = alice();
    await assertSucceeds(setDoc(at(db, 'users/alice'), { name: 'Alice', email: 'a@x.kz', photoURL: 'https://x/a.png', lastLoginAt: serverTimestamp() }, { merge: true }));
  });

  it('settings', async () => {
    const db = alice();
    await assertSucceeds(setDoc(at(db, 'users/alice/settings/main'), { avans: { income: 250000, day: 24 } }, { merge: true }));
    await assertSucceeds(setDoc(at(db, 'users/alice/settings/main'), { salary: { income: 0, day: 5 } }, { merge: true }));
    await assertSucceeds(setDoc(at(db, 'users/alice/settings/main'), { currentPeriodId: '2026-12-salary' }, { merge: true }));
    await assertSucceeds(setDoc(at(db, 'users/alice/settings/main'), { currentPeriodId: null }, { merge: true }));
    await assertSucceeds(setDoc(at(db, 'users/alice/settings/main'), { categoriesSeeded: true }, { merge: true }));
  });

  it('settings of a new user (no settings doc yet)', async () => {
    const db = env.authenticatedContext('carol').firestore() as unknown as Firestore;
    await assertSucceeds(setDoc(at(db, 'users/carol/settings/main'), { salary: { income: 260000, day: 10 } }, { merge: true }));
  });

  it('templates: add, edit, reorder', async () => {
    const db = alice();
    await assertSucceeds(setDoc(at(db, 'users/alice/templates/t2'), { ...template, name: 'Кредит', order: 1, createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db, 'users/alice/templates/t1'), { name: 'Садик', amount: 42000, icon: 'baby', kind: 'salary', order: 3 }));
    await assertSucceeds(updateDoc(at(db, 'users/alice/templates/t1'), { order: 0 }));
  });

  it('periods: create, receive, unreceive, edit income, remove a template', async () => {
    const db = alice();
    await assertSucceeds(setDoc(at(db, 'users/alice/periods/2026-12-salary'), { kind: 'salary', year: 2026, month: 12, dueDate: '2027-01-10', createdAt: serverTimestamp() }, { merge: true }));
    const p = 'users/alice/periods/2026-12-avans';
    await assertSucceeds(setDoc(at(db, p), { received: true, receivedAt: serverTimestamp(), receivedIncome: 244000, dueDate: '2026-12-25' }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { receivedIncome: 240000 }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { received: false, receivedAt: null, receivedIncome: null }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { income: 250000 }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { income: null }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { removedTemplateIds: arrayUnion('t1') }, { merge: true }));
    await assertSucceeds(setDoc(at(db, p), { removedTemplateIds: [] }, { merge: true }));
  });

  it('period expenses: add one-off, add from template, edit, pay, unpay', async () => {
    const db = alice();
    const col = 'users/alice/periods/2026-12-avans/expenses';
    await assertSucceeds(setDoc(at(db, `${col}/one`), { ...expense, order: Date.now(), createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(at(db, `${col}/tpl_t1`), { ...expense, templateId: 't1', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db, `${col}/e1`), { name: 'Аиде (декабрь)', amount: 30000, icon: 'gift', custom: true }));
    await assertSucceeds(updateDoc(at(db, `${col}/e1`), { paid: true, paidAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db, `${col}/e1`), { paid: false, paidAt: null }));
  });

  it('wallet: seed / add / edit / archive categories', async () => {
    const db = alice();
    await assertSucceeds(setDoc(at(db, 'users/alice/categories/def-cafe'), { ...category, name: 'Кафе', icon: 'utensils', color: 1, order: 1 }, { merge: true }));
    await assertSucceeds(setDoc(at(db, 'users/alice/categories/c2'), { ...category, name: 'Кофе', color: 7, type: 'income', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db, 'users/alice/categories/c1'), { name: 'Еда', icon: 'pizza', color: 0 }));
    await assertSucceeds(updateDoc(at(db, 'users/alice/categories/c1'), { archived: true }));
  });

  it('wallet: add, edit, delete and restore an operation with its original time', async () => {
    const db = alice();
    const x = 'users/alice/transactions/x2';
    await assertSucceeds(setDoc(at(db, x), { ...operation, note: '', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db, x), { amount: 2000, categoryId: 'c1', note: 'обед', date: '2026-12-20', periodId: '2026-11-salary' }));
    await assertSucceeds(deleteDoc(at(db, x)));
    await assertSucceeds(setDoc(at(db, x), { ...operation, createdAt: Timestamp.fromDate(new Date('2026-12-01')) }));
  });
});

describe('bank', () => {
  it('saves a full batch of operations, edits their use, deletes', async () => {
    const db = alice();
    const batch = writeBatch(db);
    for (let i = 0; i < 200; i++) batch.set(at(db, `users/alice/bankOps/n${i}`), { ...bankOp, createdAt: serverTimestamp() });
    await assertSucceeds(batch.commit());
    const b = at(db, 'users/alice/bankOps/b1');
    await assertSucceeds(updateDoc(b, { flow: 'credit', categoryId: null, label: 'Банк', manual: true }));
    await assertSucceeds(updateDoc(b, { flow: 'own', categoryId: null, pairId: 'halyk-1' }));
    await assertSucceeds(updateDoc(b, { flow: 'ask', categoryId: null, pairId: null, noPair: true }));
    await assertSucceeds(deleteDoc(b));
  });

  it('what the bank printed cannot be changed afterwards', async () => {
    const b = at(alice(), 'users/alice/bankOps/b1');
    await assertFails(updateDoc(b, { amount: -1 }));
    await assertFails(updateDoc(b, { date: '2026-12-19' }));
    await assertFails(updateDoc(b, { details: 'другое' }));
  });

  it('rejects bad operations', async () => {
    const db = alice();
    const bad = async (patch: Record<string, unknown>) =>
      assertFails(setDoc(at(db, 'users/alice/bankOps/bad'), { ...bankOp, createdAt: serverTimestamp(), ...patch }));
    for (const patch of [
      { amount: 0 }, { amount: 10.5 }, { amount: '100' }, { fee: -1 }, { bank: 'other' }, { date: '18.12.2026' }, { flow: 'gift' },
      { categoryId: '' }, { details: 'x'.repeat(121) }, { key: '' }, { label: 'x'.repeat(41) }, { manual: 'yes' }, { iin: '000000000000' },
    ]) await bad(patch);
    const { flow: _flow, ...noFlow } = bankOp;
    await assertFails(setDoc(at(db, 'users/alice/bankOps/bad'), { ...noFlow, createdAt: serverTimestamp() }));
    await assertFails(updateDoc(at(db, 'users/alice/bankOps/b1'), { flow: 'gift' }));
  });

  it('rules: create, replace, delete; bad ones are rejected', async () => {
    const db = alice();
    const r = at(db, 'users/alice/bankRules/r2');
    await assertSucceeds(setDoc(r, { ...bankRule, createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(r, { ...bankRule, amount: 2500000, flow: 'credit', categoryId: null, label: 'Банк', createdAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(r));
    for (const patch of [{ amount: -5 }, { amount: 0 }, { direction: 'both' }, { flow: 'x' }, { key: ' ' }, { extra: 1 }]) {
      await assertFails(setDoc(r, { ...bankRule, createdAt: serverTimestamp(), ...patch }));
    }
  });
});

describe('bad data is rejected', () => {
  const x = (db: Firestore) => at(db, 'users/alice/transactions/bad');
  const op = (patch: Record<string, unknown>) => ({ ...operation, createdAt: serverTimestamp(), ...patch });

  it('amounts: zero, negative, fractional, text, over 12 digits', async () => {
    const db = alice();
    for (const amount of [0, -100, 10.5, '1500', 1e12, Number.NaN]) await assertFails(setDoc(x(db), op({ amount })));
    await assertFails(updateDoc(at(db, 'users/alice/templates/t1'), { amount: -1 }));
    await assertFails(updateDoc(at(db, 'users/alice/periods/2026-12-avans/expenses/e1'), { amount: 0 }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-avans'), { receivedIncome: -5 }, { merge: true }));
    await assertFails(setDoc(at(db, 'users/alice/settings/main'), { avans: { income: 2.5, day: 25 } }, { merge: true }));
  });

  it('operations: unknown type, bad date or period, long note, missing fields, extra fields', async () => {
    const db = alice();
    await assertFails(setDoc(x(db), op({ type: 'transfer' })));
    await assertFails(setDoc(x(db), op({ date: '21.12.2026' })));
    await assertFails(setDoc(x(db), op({ date: '2026-13-01' })));
    await assertFails(setDoc(x(db), op({ periodId: '2026-12-bonus' })));
    await assertFails(setDoc(x(db), op({ note: 'x'.repeat(81) })));
    await assertFails(setDoc(x(db), op({ categoryId: '' })));
    await assertFails(setDoc(x(db), { type: 'income', amount: 5000 }));
    await assertFails(setDoc(x(db), op({ isAdmin: true })));
    await assertFails(updateDoc(at(db, 'users/alice/transactions/x1'), { amount: 'много' }));
  });

  it('names: empty, blank, too long', async () => {
    const db = alice();
    await assertFails(updateDoc(at(db, 'users/alice/templates/t1'), { name: '' }));
    await assertFails(updateDoc(at(db, 'users/alice/templates/t1'), { name: '   ' }));
    await assertFails(updateDoc(at(db, 'users/alice/templates/t1'), { name: 'x'.repeat(61) }));
    await assertFails(updateDoc(at(db, 'users/alice/categories/c1'), { name: 'x'.repeat(31) }));
  });

  it('templates, categories, expenses: wrong enums and types', async () => {
    const db = alice();
    await assertFails(updateDoc(at(db, 'users/alice/templates/t1'), { kind: 'bonus' }));
    await assertFails(updateDoc(at(db, 'users/alice/categories/c1'), { color: 8 }));
    await assertFails(updateDoc(at(db, 'users/alice/categories/c1'), { type: 'transfer' }));
    await assertFails(updateDoc(at(db, 'users/alice/periods/2026-12-avans/expenses/e1'), { paid: 'yes' }));
    await assertFails(setDoc(at(db, 'users/alice/templates/t9'), { name: 'Без суммы', icon: 'x', kind: 'avans', order: 0 }));
  });

  it('payout days: 1–28, salary before avans', async () => {
    const db = alice();
    const s = at(db, 'users/alice/settings/main');
    await assertFails(setDoc(s, { avans: { income: 244000, day: 29 } }, { merge: true }));
    await assertFails(setDoc(s, { avans: { income: 244000, day: 0 } }, { merge: true }));
    await assertFails(setDoc(s, { salary: { income: 260000, day: 25 } }, { merge: true })); // = avans day
    await assertFails(setDoc(s, { avans: { income: 244000, day: 8 } }, { merge: true })); // before salary day 10
    await assertFails(updateDoc(s, { avans: { income: 244000 } })); // replaces the map: no day
    await assertFails(setDoc(s, { avans: { income: 244000, day: 25, bonus: 1 } }, { merge: true }));
    await assertFails(setDoc(s, { currentPeriodId: 'декабрь' }, { merge: true }));
    await assertFails(setDoc(s, { theme: 'dark' }, { merge: true }));
  });

  it('periods: id must be a payout, fields must match it', async () => {
    const db = alice();
    await assertFails(setDoc(at(db, 'users/alice/periods/whatever'), { received: true }, { merge: true }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-salary'), { kind: 'avans' }, { merge: true }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-salary'), { month: 11 }, { merge: true }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-avans'), { dueDate: 'скоро' }, { merge: true }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-avans/expenses/e9'), { ...expense, name: '' }));
  });

  it('documents the app does not have cannot be written', async () => {
    const db = alice();
    await assertFails(setDoc(at(db, 'users/alice/settings/other'), { avans: { income: 1, day: 25 } }));
    await assertFails(setDoc(at(db, 'users/alice/notes/n1'), { text: 'hi' }));
    await assertFails(setDoc(at(db, 'users/alice/periods/2026-12-avans/comments/c1'), { text: 'hi' }));
    await assertFails(setDoc(at(db, 'users/alice'), { role: 'admin' }, { merge: true }));
  });
});

describe('data from earlier app versions can still be updated', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      // First version allowed days up to 31 in any order, and kept the received amount in `income`.
      await setDoc(doc(db, 'users/alice/settings/main'), { avans: { income: 244000, day: 30 }, salary: { income: 260000, day: 31 }, currentPeriodId: null });
      await setDoc(doc(db, 'users/alice/templates/old'), { name: 'Старый', amount: 0, icon: 'x', kind: 'avans', order: 5, legacy: true });
      await setDoc(doc(db, 'users/alice/periods/2025-01-avans'), { kind: 'avans', year: 2025, month: 1, income: 200000, received: true, receivedAt: null, note: 'legacy' });
    });
  });

  it('old payout days stay while other fields change; a new day must be valid', async () => {
    const db = alice();
    const s = at(db, 'users/alice/settings/main');
    await assertSucceeds(setDoc(s, { currentPeriodId: '2026-12-avans' }, { merge: true }));
    await assertSucceeds(setDoc(s, { avans: { income: 250000, day: 30 } }, { merge: true }));
    await assertFails(setDoc(s, { avans: { income: 250000, day: 29 } }, { merge: true }));
    // Fixing the days: salary first (10 < avans 30), then avans (25 > salary 10).
    await assertSucceeds(setDoc(s, { salary: { income: 260000, day: 10 } }, { merge: true }));
    await assertSucceeds(setDoc(s, { avans: { income: 250000, day: 25 } }, { merge: true }));
  });

  it('old template and period can be reordered / unreceived', async () => {
    const db = alice();
    await assertSucceeds(updateDoc(at(db, 'users/alice/templates/old'), { order: 0 }));
    await assertSucceeds(setDoc(at(db, 'users/alice/periods/2025-01-avans'), { received: false, receivedAt: null, receivedIncome: null }, { merge: true }));
  });
});
