import type { DocumentData, DocumentSnapshot, QueryDocumentSnapshot } from 'firebase/firestore';
import { DEFAULT_SETTINGS, type Expense, type PayKind, type Period, type Settings, type Template } from '../lib/types';
import { DEFAULT_ICON } from '../lib/icons';

type Snap = QueryDocumentSnapshot<DocumentData> | DocumentSnapshot<DocumentData>;

const data = (s: Snap) => (s.data({ serverTimestamps: 'estimate' }) ?? {}) as DocumentData;
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const kind = (v: unknown): PayKind => (v === 'salary' ? 'salary' : 'avans');

export function toSettings(s: Snap): Settings {
  const d = data(s);
  return {
    avans: { income: num(d.avans?.income), day: num(d.avans?.day, DEFAULT_SETTINGS.avans.day) },
    salary: { income: num(d.salary?.income), day: num(d.salary?.day, DEFAULT_SETTINGS.salary.day) },
    currentPeriodId: typeof d.currentPeriodId === 'string' ? d.currentPeriodId : null,
  };
}

export function toTemplate(s: Snap): Template {
  const d = data(s);
  return { id: s.id, name: str(d.name), amount: num(d.amount), icon: str(d.icon, DEFAULT_ICON), kind: kind(d.kind), order: num(d.order) };
}

export function toPeriod(s: Snap): Period {
  const d = data(s);
  return {
    id: s.id,
    kind: kind(d.kind),
    year: num(d.year),
    month: num(d.month),
    dueDate: str(d.dueDate),
    income: typeof d.income === 'number' ? d.income : null,
    receivedIncome: typeof d.receivedIncome === 'number' ? d.receivedIncome : null,
    received: d.received === true,
    receivedAt: d.receivedAt ?? null,
    removedTemplateIds: Array.isArray(d.removedTemplateIds) ? d.removedTemplateIds : [],
    createdAt: d.createdAt,
  };
}

export function toExpense(s: Snap): Expense {
  const d = data(s);
  return {
    id: s.id,
    name: str(d.name),
    amount: num(d.amount),
    icon: str(d.icon, DEFAULT_ICON),
    templateId: typeof d.templateId === 'string' ? d.templateId : null,
    custom: d.custom === true,
    order: num(d.order),
    paid: d.paid === true,
    paidAt: d.paidAt ?? null,
    createdAt: d.createdAt,
  };
}
