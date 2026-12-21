import { monthName } from './format';
import { periodTitle } from './labels';
import { dueDateIso, nextKey, periodId, type PeriodKey } from './periods';
import type { Category, Settings, Transaction, TxType } from './types';

/**
 * Category colours: 8 categorical hues stepped for the dark surface, in a fixed order that keeps
 * neighbours apart for colour-blind readers. Category docs store the slot index, not the hex.
 */
export const CATEGORY_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
/** Folded "other" slice and categories that no longer exist. */
export const NEUTRAL_COLOR = '#64748b';

export const categoryColor = (slot: number) => CATEGORY_COLORS[((slot % CATEGORY_COLORS.length) + CATEGORY_COLORS.length) % CATEGORY_COLORS.length];

export type DefaultCategory = Omit<Category, 'archived'>;

/** Created once for every user (fixed ids, so two devices seeding at once write the same docs). */
export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  ['groceries', 'Продукты', 'basket', 2],
  ['cafe', 'Кафе', 'utensils', 1],
  ['transport', 'Транспорт', 'bus', 0],
  ['taxi', 'Такси', 'taxi', 3],
  ['health', 'Здоровье', 'pill', 7],
  ['clothes', 'Одежда', 'shirt', 6],
  ['fun', 'Развлечения', 'gamepad', 4],
  ['home', 'Для дома', 'house', 5],
  ['gifts', 'Подарки', 'gift', 4],
  ['sport', 'Спорт', 'dumbbell', 0],
  ['pets', 'Питомцы', 'cat', 1],
  ['other', 'Другое', 'tag', 6],
]
  .map(([id, name, icon, color], i) => ({ id: `def-${id}`, name, icon, color, type: 'expense', order: i }) as DefaultCategory)
  .concat(
    [
      ['inc-gift', 'Подарок', 'gift', 4],
      ['inc-side', 'Подработка', 'briefcase', 0],
      ['inc-cashback', 'Кэшбэк', 'percent', 3],
      ['inc-other', 'Другое', 'coins', 2],
    ].map(([id, name, icon, color], i) => ({ id: `def-${id}`, name, icon, color, type: 'income', order: i }) as DefaultCategory),
  );

// ---------- ranges ----------

export type SpendRange = 'period' | 'month' | 'year';

export const RANGE_LABEL: Record<SpendRange, string> = { period: 'Период', month: 'Месяц', year: 'Год' };

/** Which transactions a range covers, as a filter on `periodId` (ids sort as YYYY-MM-kind). */
export type RangeFilter = { periodId: string } | { prefix: string };

export function rangeFilter(key: PeriodKey, range: SpendRange): RangeFilter {
  if (range === 'period') return { periodId: periodId(key) };
  if (range === 'month') return { prefix: `${key.year}-${String(key.month).padStart(2, '0')}-` };
  return { prefix: `${key.year}-` };
}

export const rangeFilterKey = (f: RangeFilter) => ('periodId' in f ? `=${f.periodId}` : `^${f.prefix}`);

export function rangeTitle(key: PeriodKey, range: SpendRange): string {
  if (range === 'period') return periodTitle(key);
  if (range === 'month') {
    const m = monthName(key.month);
    return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${key.year} · аванс + зарплата`;
  }
  return `${key.year} год`;
}

// ---------- sums ----------

export interface WalletSummary {
  /** Free remainder of the period (income minus all planned payments). */
  free: number;
  /** One-off income added in the wallet. */
  income: number;
  spent: number;
  /** What is left to spend. */
  balance: number;
}

export function summarizeWallet(free: number, txs: Pick<Transaction, 'type' | 'amount'>[]): WalletSummary {
  let income = 0;
  let spent = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount;
    else spent += t.amount;
  }
  return { free, income, spent, balance: free + income - spent };
}

export interface CategoryTotal {
  categoryId: string;
  total: number;
  count: number;
  /** 0–1 of the total of this type. */
  share: number;
}

/** Totals per category for one type, largest first. */
export function categoryTotals(txs: Pick<Transaction, 'type' | 'amount' | 'categoryId'>[], type: TxType): { total: number; items: CategoryTotal[] } {
  const map = new Map<string, { total: number; count: number }>();
  let total = 0;
  for (const t of txs) {
    if (t.type !== type) continue;
    total += t.amount;
    const cur = map.get(t.categoryId) ?? { total: 0, count: 0 };
    cur.total += t.amount;
    cur.count += 1;
    map.set(t.categoryId, cur);
  }
  const items = [...map.entries()]
    .map(([categoryId, v]) => ({ categoryId, ...v, share: total > 0 ? v.total / total : 0 }))
    .sort((a, b) => b.total - a.total || a.categoryId.localeCompare(b.categoryId));
  return { total, items };
}

export interface Slice {
  /** null for the folded "other" slice. */
  categoryId: string | null;
  total: number;
  count: number;
  share: number;
}

/** Donut slices: the largest `max - 1` categories, the rest folded into one "other" slice. */
export function foldSlices(items: CategoryTotal[], max = 8): Slice[] {
  if (items.length <= max) return items.map(({ categoryId, total, count, share }) => ({ categoryId, total, count, share }));
  const head = items.slice(0, max - 1).map(({ categoryId, total, count, share }) => ({ categoryId, total, count, share }));
  const tail = items.slice(max - 1);
  const sum = (f: (x: CategoryTotal) => number) => tail.reduce((s, x) => s + f(x), 0);
  return [...head, { categoryId: null, total: sum((x) => x.total), count: sum((x) => x.count), share: sum((x) => x.share) }];
}

export const OTHER_SLICE = '__other';
export const sliceId = (s: Slice) => s.categoryId ?? OTHER_SLICE;

/** Which slice to highlight for a selection: a category folded into "other" lights up the "other" slice. */
export function highlightedSlice(selected: string | null, slices: Slice[]): string | null {
  if (selected === null) return null;
  if (slices.some((s) => sliceId(s) === selected)) return selected;
  return slices.some((s) => s.categoryId === null) ? OTHER_SLICE : null;
}

/**
 * Date a new operation starts with: today in the current period; in another period, today if it falls inside
 * that period's time (from its payout to the next one), else the period's payout date.
 */
export function defaultTxDate(key: PeriodKey, isCurrent: boolean, todayIso: string, s: Pick<Settings, 'avans' | 'salary'>): string {
  if (isCurrent) return todayIso;
  const start = dueDateIso(key, s);
  return todayIso >= start && todayIso < dueDateIso(nextKey(key), s) ? todayIso : start;
}

/** Newest first: by date, then by creation time. */
export function sortTransactions<T extends Pick<Transaction, 'date' | 'createdAt' | 'id'>>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity) ||
      a.id.localeCompare(b.id),
  );
}

/** Group an already sorted list by date. */
export function groupByDate<T extends Pick<Transaction, 'date'>>(list: T[]): { date: string; items: T[] }[] {
  const groups: { date: string; items: T[] }[] = [];
  for (const t of list) {
    const last = groups[groups.length - 1];
    if (last?.date === t.date) last.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  }
  return groups;
}

const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** "2026-12-21" → "Сегодня" / "Вчера" / "21 декабря, понедельник" (year added when it differs). */
export function dayLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return 'Сегодня';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const yesterday = new Date(ty, tm - 1, td - 1);
  if (date.getTime() === yesterday.getTime()) return 'Вчера';
  return `${d} ${MONTHS_GEN[m - 1]}${y !== ty ? ` ${y}` : ''}, ${WEEKDAYS[date.getDay()]}`;
}
