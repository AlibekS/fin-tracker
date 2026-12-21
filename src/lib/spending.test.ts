import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES, OTHER_SLICE, categoryColor, categoryTotals, dayLabel, defaultTxDate, foldSlices, groupByDate,
  highlightedSlice, rangeFilter, rangeTitle, sortTransactions, summarizeWallet,
} from './spending';
import { ICONS } from './icons';

const key = { year: 2026, month: 12, kind: 'avans' as const };

describe('ranges', () => {
  it('period → exact id, month → both payouts of the month, year → all of the year', () => {
    expect(rangeFilter(key, 'period')).toEqual({ periodId: '2026-12-avans' });
    expect(rangeFilter(key, 'month')).toEqual({ prefix: '2026-12-' });
    expect(rangeFilter({ ...key, month: 3 }, 'month')).toEqual({ prefix: '2026-03-' });
    expect(rangeFilter(key, 'year')).toEqual({ prefix: '2026-' });
  });

  it('month prefix matches avans and salary ids only of that month', () => {
    const { prefix } = rangeFilter(key, 'month') as { prefix: string };
    const ids = ['2026-11-salary', '2026-12-avans', '2026-12-salary', '2027-01-avans'];
    expect(ids.filter((id) => id >= prefix && id <= prefix + '\uf8ff')).toEqual(['2026-12-avans', '2026-12-salary']);
  });

  it('titles', () => {
    expect(rangeTitle(key, 'period')).toBe('Аванс за декабрь 2026');
    expect(rangeTitle(key, 'month')).toBe('Декабрь 2026 · аванс + зарплата');
    expect(rangeTitle(key, 'year')).toBe('2026 год');
  });
});

describe('summarizeWallet', () => {
  it('balance = free + one-off income − spending', () => {
    const s = summarizeWallet(18125, [
      { type: 'expense', amount: 3000 },
      { type: 'income', amount: 10000 },
      { type: 'expense', amount: 1500 },
    ]);
    expect(s).toEqual({ free: 18125, income: 10000, spent: 4500, balance: 23625 });
  });

  it('goes negative when overspent', () => {
    expect(summarizeWallet(1000, [{ type: 'expense', amount: 2500 }]).balance).toBe(-1500);
  });
});

describe('categoryTotals / foldSlices', () => {
  const txs = [
    { type: 'expense' as const, amount: 600, categoryId: 'food' },
    { type: 'expense' as const, amount: 400, categoryId: 'food' },
    { type: 'expense' as const, amount: 1000, categoryId: 'taxi' },
    { type: 'expense' as const, amount: 2000, categoryId: 'home' },
    { type: 'income' as const, amount: 5000, categoryId: 'gift' },
  ];

  it('sums one type per category, largest first, with shares', () => {
    const r = categoryTotals(txs, 'expense');
    expect(r.total).toBe(4000);
    expect(r.items).toEqual([
      { categoryId: 'home', total: 2000, count: 1, share: 0.5 },
      { categoryId: 'food', total: 1000, count: 2, share: 0.25 },
      { categoryId: 'taxi', total: 1000, count: 1, share: 0.25 },
    ]);
    expect(categoryTotals(txs, 'income').items).toEqual([{ categoryId: 'gift', total: 5000, count: 1, share: 1 }]);
  });

  it('folds the tail into one slice past the limit', () => {
    const items = categoryTotals(txs, 'expense').items;
    expect(foldSlices(items, 3)).toHaveLength(3);
    const folded = foldSlices(items, 2);
    expect(folded).toEqual([
      { categoryId: 'home', total: 2000, count: 1, share: 0.5 },
      { categoryId: null, total: 2000, count: 3, share: 0.5 },
    ]);
  });

  it('a folded category highlights the "other" slice; nothing selected → nothing highlighted', () => {
    const folded = foldSlices(categoryTotals(txs, 'expense').items, 2);
    expect(highlightedSlice('home', folded)).toBe('home');
    expect(highlightedSlice('taxi', folded)).toBe(OTHER_SLICE);
    expect(highlightedSlice(OTHER_SLICE, folded)).toBe(OTHER_SLICE);
    expect(highlightedSlice(null, folded)).toBeNull();
    expect(highlightedSlice('gone', foldSlices(categoryTotals(txs, 'expense').items))).toBeNull();
  });
});

describe('lists', () => {
  it('sorts newest first and groups by day', () => {
    const list = sortTransactions([
      { id: 'a', date: '2026-12-20' },
      { id: 'b', date: '2026-12-21' },
      { id: 'c', date: '2026-12-20' },
    ]);
    expect(list.map((t) => t.id)).toEqual(['b', 'a', 'c']);
    expect(groupByDate(list).map((g) => [g.date, g.items.length])).toEqual([
      ['2026-12-21', 1],
      ['2026-12-20', 2],
    ]);
  });

  it('day labels', () => {
    expect(dayLabel('2026-12-21', '2026-12-21')).toBe('Сегодня');
    expect(dayLabel('2026-12-20', '2026-12-21')).toBe('Вчера');
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Вчера');
    expect(dayLabel('2026-12-18', '2026-12-21')).toBe('18 декабря, пятница');
    expect(dayLabel('2025-12-18', '2026-12-21')).toBe('18 декабря 2025, четверг');
  });
});

describe('defaultTxDate', () => {
  const s = { avans: { income: 0, day: 25 }, salary: { income: 0, day: 10 } };
  it('current period → today, even before its payout arrives', () => {
    expect(defaultTxDate({ year: 2026, month: 12, kind: 'avans' }, true, '2026-12-21', s)).toBe('2026-12-21');
  });
  it('another period → today if inside its time, else its payout date', () => {
    // avans(Dec) lives 25.12 → 10.01
    expect(defaultTxDate({ year: 2026, month: 12, kind: 'avans' }, false, '2027-01-03', s)).toBe('2027-01-03');
    expect(defaultTxDate({ year: 2026, month: 12, kind: 'salary' }, false, '2026-12-21', s)).toBe('2027-01-10');
    expect(defaultTxDate({ year: 2026, month: 11, kind: 'avans' }, false, '2026-12-21', s)).toBe('2026-11-25');
  });
});

describe('default categories', () => {
  it('have unique ids, known icons and valid colours', () => {
    const ids = DEFAULT_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of DEFAULT_CATEGORIES) {
      expect(ICONS[c.icon], c.icon).toBeDefined();
      expect(categoryColor(c.color)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
