import type { Expense, PayKind, Settings } from './types';

/**
 * Payout timeline:
 *   avans(M)  — arrives by `avans.day` of month M
 *   salary(M) — the rest for month M, arrives by `salary.day` of month M+1
 * Order: … avans(M) < salary(M) < avans(M+1) < salary(M+1) …
 */
export interface PeriodKey {
  year: number;
  /** 1–12: the month the payout is for. */
  month: number;
  kind: PayKind;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function periodId(k: PeriodKey): string {
  return `${k.year}-${pad(k.month)}-${k.kind}`;
}

export function parsePeriodId(id: string): PeriodKey | null {
  const m = /^(\d{4})-(\d{2})-(avans|salary)$/.exec(id);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return { year: Number(m[1]), month, kind: m[3] as PayKind };
}

function addMonths(year: number, month: number, delta: number) {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

/** Due date as "YYYY-MM-DD". */
export function dueDateIso(k: PeriodKey, s: Pick<Settings, 'avans' | 'salary'>): string {
  const { year, month } = k.kind === 'avans' ? k : addMonths(k.year, k.month, 1);
  const day = Math.min(Math.max(1, s[k.kind].day), daysInMonth(year, month));
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function nextKey(k: PeriodKey): PeriodKey {
  if (k.kind === 'avans') return { year: k.year, month: k.month, kind: 'salary' };
  const n = addMonths(k.year, k.month, 1);
  return { ...n, kind: 'avans' };
}

export function prevKey(k: PeriodKey): PeriodKey {
  if (k.kind === 'salary') return { year: k.year, month: k.month, kind: 'avans' };
  const p = addMonths(k.year, k.month, -1);
  return { ...p, kind: 'salary' };
}

/** Negative if a is earlier than b. */
export function compareKeys(a: PeriodKey, b: PeriodKey): number {
  const ai = (a.year * 12 + a.month) * 2 + (a.kind === 'salary' ? 1 : 0);
  const bi = (b.year * 12 + b.month) * 2 + (b.kind === 'salary' ? 1 : 0);
  return ai - bi;
}

/** Latest payout whose due date is today or earlier (the money we are living on now). */
export function latestDueKey(todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): PeriodKey {
  const [y, m] = todayIso.split('-').map(Number);
  let k: PeriodKey = { ...addMonths(y, m, -2), kind: 'avans' };
  while (dueDateIso(nextKey(k), s) <= todayIso) k = nextKey(k);
  return k;
}

/** First payout whose due date is today or later. */
export function upcomingKey(todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): PeriodKey {
  const k = latestDueKey(todayIso, s);
  return dueDateIso(k, s) === todayIso ? k : nextKey(k);
}

/**
 * Which period is "current":
 *  - nothing chosen yet → the upcoming payout;
 *  - otherwise the chosen one, but never older than the latest payout that is already due
 *    (once the next payout date comes, the app moves on by itself).
 */
export function resolveCurrentKey(stored: string | null, todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): PeriodKey {
  const chosen = stored ? parsePeriodId(stored) : null;
  if (!chosen) return upcomingKey(todayIso, s);
  const floor = latestDueKey(todayIso, s);
  return compareKeys(chosen, floor) < 0 ? floor : chosen;
}

export interface Summary {
  income: number;
  paid: number;
  unpaid: number;
  /** Income minus all planned expenses of the period. */
  free: number;
}

export function summarize(income: number, expenses: Pick<Expense, 'amount' | 'paid'>[]): Summary {
  let paid = 0;
  let unpaid = 0;
  for (const e of expenses) {
    if (e.paid) paid += e.amount;
    else unpaid += e.amount;
  }
  return { income, paid, unpaid, free: income - paid - unpaid };
}

export function sortExpenses<T extends Pick<Expense, 'order' | 'name'>>(list: T[]): T[] {
  return [...list].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'));
}
