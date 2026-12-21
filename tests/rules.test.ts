/**
 * Firestore security rules tests. Run with the emulator:
 *   npm run test:rules
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, collection, getDocs, deleteDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fin-tracker',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), { name: 'Alice' });
    await setDoc(doc(db, 'users/alice/templates/t1'), { name: 'Садик', amount: 40000 });
    await setDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1'), { name: 'Аиде', amount: 25000 });
    await setDoc(doc(db, 'users/alice/categories/c1'), { name: 'Продукты', type: 'expense' });
    await setDoc(doc(db, 'users/alice/transactions/x1'), { type: 'expense', amount: 1500, categoryId: 'c1', periodId: '2026-12-avans' });
  });
});

describe('without sign-in', () => {
  it('cannot read or write anything', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDocs(collection(db, 'users/alice/templates')));
    await assertFails(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertFails(setDoc(doc(db, 'users/alice/templates/x'), { name: 'x' }));
    await assertFails(getDocs(collection(db, 'users')));
  });
});

describe('owner', () => {
  it('reads and writes own data at any depth', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'users/alice')));
    await assertSucceeds(getDocs(collection(db, 'users/alice/templates')));
    await assertSucceeds(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertSucceeds(setDoc(doc(db, 'users/alice/settings/main'), { avans: { income: 244000, day: 25 } }));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/templates/t1')));
    await assertSucceeds(getDocs(collection(db, 'users/alice/transactions')));
    await assertSucceeds(setDoc(doc(db, 'users/alice/transactions/x2'), { type: 'income', amount: 5000 }));
    await assertSucceeds(setDoc(doc(db, 'users/alice/categories/c2'), { name: 'Кафе' }));
  });
});

describe('another signed-in user', () => {
  it("cannot read or write someone else's data", async () => {
    const db = env.authenticatedContext('bob').firestore();
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDocs(collection(db, 'users/alice/templates')));
    await assertFails(getDoc(doc(db, 'users/alice/periods/2026-12-avans/expenses/e1')));
    await assertFails(setDoc(doc(db, 'users/alice/templates/evil'), { name: 'x' }));
    await assertFails(deleteDoc(doc(db, 'users/alice/templates/t1')));
    await assertFails(getDocs(collection(db, 'users/alice/transactions')));
    await assertFails(getDocs(collection(db, 'users/alice/categories')));
    await assertFails(setDoc(doc(db, 'users/alice/transactions/evil'), { amount: 1 }));
    await assertFails(getDocs(collection(db, 'users')));
  });

  it('starts with an empty profile of their own', async () => {
    const db = env.authenticatedContext('bob').firestore();
    await assertSucceeds(setDoc(doc(db, 'users/bob'), { name: 'Bob' }));
    await assertSucceeds(getDocs(collection(db, 'users/bob/templates')));
  });
});

describe('everything outside users/{uid}', () => {
  it('is closed', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(getDoc(doc(db, 'public/x')));
    await assertFails(setDoc(doc(db, 'public/x'), { a: 1 }));
  });
});
