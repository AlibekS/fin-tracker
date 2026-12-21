import type { Timestamp } from 'firebase/firestore';

/** Which payout a period / template belongs to. */
export type PayKind = 'avans' | 'salary';

export interface PaySettings {
  /** Expected income for this payout, ₸. */
  income: number;
  /** Day of month the payout arrives by. */
  day: number;
}

export interface Settings {
  avans: PaySettings;
  salary: PaySettings;
  /** Period the user has chosen as current (null → pick by date). */
  currentPeriodId: string | null;
  /** Default wallet categories were created once (so deleted defaults don't come back). */
  categoriesSeeded: boolean;
}

export interface Profile {
  name: string;
  email: string;
  photoURL: string | null;
  createdAt?: Timestamp;
}

export interface Template {
  id: string;
  name: string;
  amount: number;
  icon: string;
  kind: PayKind;
  order: number;
}

export interface Period {
  id: string;
  kind: PayKind;
  year: number;
  month: number;
  /** YYYY-MM-DD */
  dueDate: string;
  /** Expected income overridden for this period. null → use the expected income from settings. */
  income: number | null;
  /** Income actually received (frozen when the user marks it). null while not received. */
  receivedIncome: number | null;
  received: boolean;
  receivedAt: Timestamp | null;
  /** Templates the user removed from this particular period. */
  removedTemplateIds: string[];
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  icon: string;
  /** Set when the expense was created from a template. */
  templateId: string | null;
  /** User edited this template-based expense: template sync must not overwrite it. */
  custom: boolean;
  order: number;
  paid: boolean;
  paidAt: Timestamp | null;
  createdAt?: Timestamp;
}

export const KIND_LABEL: Record<PayKind, string> = {
  avans: 'Аванс',
  salary: 'Зарплата',
};

export const DEFAULT_SETTINGS: Settings = {
  avans: { income: 0, day: 25 },
  salary: { income: 0, day: 10 },
  currentPeriodId: null,
  categoriesSeeded: false,
};

// ---------- wallet (day-to-day spending from the free remainder) ----------

export type TxType = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  icon: string;
  /** Slot in CATEGORY_COLORS. */
  color: number;
  type: TxType;
  order: number;
  /** Deleted by the user: hidden from pickers, kept so old operations still show their name. */
  archived: boolean;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  categoryId: string;
  note: string;
  /** YYYY-MM-DD */
  date: string;
  /** Period whose free remainder this operation belongs to. */
  periodId: string;
  createdAt?: Timestamp;
}
