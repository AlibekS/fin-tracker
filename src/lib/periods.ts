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

/** Payouts around today's month (enough to cover any combination of payout days). */
function keysAround(todayIso: string): PeriodKey[] {
  const [y, m] = todayIso.split('-').map(Number);
  const keys: PeriodKey[] = [];
  let k: PeriodKey = { ...addMonths(y, m, -3), kind: 'avans' };
  for (let i = 0; i < 10; i++, k = nextKey(k)) keys.push(k);
  return keys;
}

/**
 * Latest payout whose due date is today or earlier (the money we are living on now).
 * Picks by date, not by walking the chain, so it stays correct for any pair of payout days.
 */
export function latestDueKey(todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): PeriodKey {
  let best: PeriodKey | null = null;
  let bestDue = '';
  for (const k of keysAround(todayIso)) {
    const due = dueDateIso(k, s);
    if (due <= todayIso && (due > bestDue || (due === bestDue && best && compareKeys(k, best) > 0))) {
      best = k;
      bestDue = due;
    }
  }
  return best!;
}

/** First payout whose due date is today or later. */
export function upcomingKey(todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): PeriodKey {
  let best: PeriodKey | null = null;
  let bestDue = '';
  for (const k of keysAround(todayIso)) {
    const due = dueDateIso(k, s);
    if (due >= todayIso && (!best || due < bestDue || (due === bestDue && compareKeys(k, best) < 0))) {
      best = k;
      bestDue = due;
    }
  }
  return best!;
}

/**
 * Payout days must keep the timeline in order: salary for month M (paid in M+1) has to come before
 * the avans of M+1. Days above 28 would collapse in February, so they are not allowed.
 */
export function payDaysError(avansDay: number, salaryDay: number): string | null {
  const ok = (d: number) => Number.isInteger(d) && d >= 1 && d <= 28;
  if (!ok(avansDay) || !ok(salaryDay)) return 'Число должно быть от 1 до 28.';
  if (salaryDay >= avansDay) return 'Зарплата должна приходить раньше аванса: например, зарплата до 10-го, аванс до 25-го.';
  return null;
}

/** Shift by n payouts (negative → back). */
export function shiftKey(k: PeriodKey, n: number): PeriodKey {
  let cur = k;
  for (let i = 0; i < Math.abs(n); i++) cur = n > 0 ? nextKey(cur) : prevKey(cur);
  return cur;
}

/** Order of payouts by their actual due dates (same as key order for valid payout days). */
function compareByDue(a: PeriodKey, b: PeriodKey, s: Pick<Settings, 'avans' | 'salary'>): number {
  const da = dueDateIso(a, s);
  const db = dueDateIso(b, s);
  return da < db ? -1 : da > db ? 1 : compareKeys(a, b);
}

/** Can the user pick this period as current? Older periods than the latest due payout are overridden by date. */
export function canBeCurrent(k: PeriodKey, todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): boolean {
  return compareByDue(k, latestDueKey(todayIso, s), s) >= 0;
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
  return compareByDue(chosen, floor, s) < 0 ? floor : chosen;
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
