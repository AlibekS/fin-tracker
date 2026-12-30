import type { Timestamp } from 'firebase/firestore';

/**
 * Bank statements. Independent of the wallet and the periods: these operations never change "Можно потратить".
 * Amounts are whole tiyn (1/100 ₸), signed from the account's point of view, so totals match the bank's to the tiyn.
 */
export type BankId = 'kaspi' | 'halyk';

export const BANK_LABEL: Record<BankId, string> = { kaspi: 'Kaspi', halyk: 'Halyk' };

/** A piece of text on a PDF page. `y` grows upwards, as in PDF. */
export interface Cell {
  page: number;
  x: number;
  y: number;
  w: number;
  text: string;
}

/** What the operation is, for the report. */
export type Flow =
  // money in
  | 'salary'
  | 'people_in'
  | 'loan_in'
  | 'other_in'
  // money out
  | 'spend'
  | 'people_out'
  | 'cash'
  | 'credit'
  | 'debt'
  | 'fee'
  | 'other_out'
  // counted nowhere
  | 'own'
  | 'cancelled'
  // the app cannot tell: the user has to say
  | 'ask';

/** One row of a statement, as the bank wrote it. */
export interface ParsedOp {
  bank: BankId;
  /** Last digits of the account the statement is for. */
  account: string;
  /** YYYY-MM-DD */
  date: string;
  /** Signed, without the fee, tiyn. */
  amount: number;
  /** Charged on top of `amount`, tiyn, ≥ 0. */
  fee: number;
  /** The bank's own operation type: "Покупка", "Перевод"… */
  kind: string;
  /** Description without personal numbers (ИИН, contracts): this is what gets stored. */
  details: string;
  /** Description exactly as printed. Only used to build the id, never stored. */
  raw: string;
}

export interface StatementCheck {
  label: string;
  expected: number;
  actual: number;
}

export interface ParsedStatement {
  bank: BankId;
  account: string;
  from: string;
  to: string;
  ops: ParsedOp[];
  /** The bank's own totals next to ours. */
  checks: StatementCheck[];
  /** Rows left out on purpose (foreign-currency accounts). */
  skipped: number;
}

/** users/{uid}/bankOps/{id} */
export interface BankOp {
  id: string;
  bank: BankId;
  account: string;
  date: string;
  amount: number;
  fee: number;
  kind: string;
  details: string;
  /** Normalised merchant / person: rules match on it. */
  key: string;
  flow: Flow;
  /** Only for `spend`; null → the user has not sorted this merchant yet. */
  categoryId: string | null;
  /** Name given by the user, e.g. the lender. Empty → show `details`. */
  label: string;
  /** The other side of an own transfer or of a cancellation. */
  pairId: string | null;
  /** The user said these two are not one transfer: do not pair again. */
  noPair: boolean;
  /** Changed by hand for this one operation: rules leave it alone. */
  manual: boolean;
  createdAt?: Timestamp;
}

export type NewBankOp = Omit<BankOp, 'createdAt'>;

export type Direction = 'in' | 'out';

/** users/{uid}/bankRules/{id}: "always treat this merchant / transfer like that". */
export interface BankRule {
  id: string;
  key: string;
  direction: Direction;
  /** Only operations of exactly this size (tiyn, positive). null → any amount. */
  amount: number | null;
  flow: Flow;
  categoryId: string | null;
  label: string;
}

export const directionOf = (amount: number): Direction => (amount < 0 ? 'out' : 'in');
