import { collection, doc } from 'firebase/firestore';
import { getFirebase } from '../firebase';

const db = () => getFirebase().db;

// Everything a user owns lives under users/{uid} — see firestore.rules.
export const userRef = (uid: string) => doc(db(), 'users', uid);
export const settingsRef = (uid: string) => doc(db(), 'users', uid, 'settings', 'main');
export const templatesCol = (uid: string) => collection(db(), 'users', uid, 'templates');
export const templateRef = (uid: string, id: string) => doc(db(), 'users', uid, 'templates', id);
export const periodsCol = (uid: string) => collection(db(), 'users', uid, 'periods');
export const periodRef = (uid: string, pid: string) => doc(db(), 'users', uid, 'periods', pid);
export const expensesCol = (uid: string, pid: string) => collection(db(), 'users', uid, 'periods', pid, 'expenses');
export const expenseRef = (uid: string, pid: string, id: string) =>
  doc(db(), 'users', uid, 'periods', pid, 'expenses', id);
export const categoriesCol = (uid: string) => collection(db(), 'users', uid, 'categories');
export const categoryRef = (uid: string, id: string) => doc(db(), 'users', uid, 'categories', id);
export const transactionsCol = (uid: string) => collection(db(), 'users', uid, 'transactions');
export const bankOpsCol = (uid: string) => collection(db(), 'users', uid, 'bankOps');
export const bankOpRef = (uid: string, id: string) => doc(db(), 'users', uid, 'bankOps', id);
export const bankRulesCol = (uid: string) => collection(db(), 'users', uid, 'bankRules');
export const bankRuleRef = (uid: string, id: string) => doc(db(), 'users', uid, 'bankRules', id);
export const transactionRef = (uid: string, id: string) => doc(db(), 'users', uid, 'transactions', id);
