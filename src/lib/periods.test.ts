import { describe, expect, it } from 'vitest';
import {
  canBeCurrent, compareKeys, dueDateIso, latestDueKey, nextKey, payDaysError, parsePeriodId, periodId, prevKey,
  resolveCurrentKey, summarize, upcomingKey,
} from './periods';
import { DEFAULT_SETTINGS } from './types';
import { caretAfterDigits, digitsBefore, formatMoney, formatAmountInput, parseAmount } from './format';

const s = DEFAULT_SETTINGS;

describe('period keys', () => {
  it('round-trips ids', () => {
    const k = { year: 2026, month: 12, kind: 'avans' as const };
    expect(periodId(k)).toBe('2026-12-avans');
    expect(parsePeriodId('2026-12-avans')).toEqual(k);
    expect(parsePeriodId('2026-13-avans')).toBeNull();
    expect(parsePeriodId('junk')).toBeNull();
  });

  it('computes due dates: avans on the 25th, salary on the 10th of next month', () => {
    expect(dueDateIso({ year: 2026, month: 12, kind: 'avans' }, s)).toBe('2026-12-25');
    expect(dueDateIso({ year: 2026, month: 12, kind: 'salary' }, s)).toBe('2027-01-10');
  });

  it('clamps the day to the month length', () => {
    const s31 = { avans: { income: 0, day: 31 }, salary: { income: 0, day: 31 } };
    expect(dueDateIso({ year: 2027, month: 2, kind: 'avans' }, s31)).toBe('2027-02-28');
    expect(dueDateIso({ year: 2027, month: 1, kind: 'salary' }, s31)).toBe('2027-02-28');
  });

  it('walks the timeline across years', () => {
    const k = { year: 2026, month: 12, kind: 'salary' as const };
    expect(nextKey(k)).toEqual({ year: 2027, month: 1, kind: 'avans' });
    expect(prevKey(nextKey(k))).toEqual(k);
    expect(compareKeys(k, nextKey(k))).toBeLessThan(0);
  });
});

describe('current period', () => {
  it('finds the latest due and upcoming payouts', () => {
    expect(periodId(latestDueKey('2026-12-09', s))).toBe('2026-11-avans');
    expect(periodId(upcomingKey('2026-12-09', s))).toBe('2026-11-salary');
    expect(periodId(latestDueKey('2026-12-10', s))).toBe('2026-11-salary');
    expect(periodId(upcomingKey('2026-12-10', s))).toBe('2026-11-salary');
    expect(periodId(upcomingKey('2026-12-11', s))).toBe('2026-12-avans');
    expect(periodId(upcomingKey('2026-12-26', s))).toBe('2026-12-salary');
  });

  it('defaults to the upcoming payout', () => {
    expect(periodId(resolveCurrentKey(null, '2026-12-09', s))).toBe('2026-11-salary');
  });

  it('keeps the chosen period while it is still relevant', () => {
    expect(periodId(resolveCurrentKey('2026-11-salary', '2026-12-20', s))).toBe('2026-11-salary');
    expect(periodId(resolveCurrentKey('2026-12-avans', '2026-12-09', s))).toBe('2026-12-avans');
  });

  it('moves on once the next payout date arrives', () => {
    expect(periodId(resolveCurrentKey('2026-11-salary', '2026-12-25', s))).toBe('2026-12-avans');
  });
});

describe('unusual payout days', () => {
  // Legacy settings that break the avans < salary < next avans order must still resolve by date.
  const odd = { avans: { income: 0, day: 10 }, salary: { income: 0, day: 25 } };
  it('picks payouts by date', () => {
    // avans(Dec) due 10.12, salary(Nov) due 25.12
    expect(periodId(latestDueKey('2026-12-15', odd))).toBe('2026-12-avans');
    expect(periodId(upcomingKey('2026-12-15', odd))).toBe('2026-11-salary');
    expect(periodId(latestDueKey('2026-12-25', odd))).toBe('2026-11-salary');
  });

  it('validates payout days', () => {
    expect(payDaysError(25, 10)).toBeNull();
    expect(payDaysError(10, 25)).not.toBeNull();
    expect(payDaysError(15, 15)).not.toBeNull();
    expect(payDaysError(30, 10)).not.toBeNull();
  });

  it('only allows periods from the latest due payout onward to be made current', () => {
    expect(canBeCurrent({ year: 2026, month: 11, kind: 'avans' }, '2026-12-09', s)).toBe(true);
    expect(canBeCurrent({ year: 2026, month: 10, kind: 'salary' }, '2026-12-09', s)).toBe(false);
  });
});

describe('summary', () => {
  it('splits paid / unpaid / free', () => {
    const r = summarize(244000, [
      { amount: 32000, paid: true },
      { amount: 8000, paid: false },
      { amount: 110000, paid: false },
    ]);
    expect(r).toEqual({ income: 244000, paid: 32000, unpaid: 118000, free: 94000 });
  });
});

describe('format', () => {
  it('formats tenge with spaces', () => {
    expect(formatMoney(244000)).toBe('244 000 ₸');
    expect(formatMoney(500)).toBe('500 ₸');
    expect(formatMoney(-1690)).toBe('−1 690 ₸');
  });

  it('parses user input', () => {
    expect(parseAmount('244 000')).toBe(244000);
    expect(parseAmount('1 690 ₸')).toBe(1690);
    expect(parseAmount('')).toBeNaN();
    expect(parseAmount('abc')).toBeNaN();
    expect(formatAmountInput('0012000')).toBe('12 000');
  });
});

describe('amount caret helpers', () => {
  it('maps the caret through re-formatting', () => {
    // "244 000" with caret after "244 " → 3 digits on the left
    expect(digitsBefore('244\u00A0000', 4)).toBe(3);
    // typing a digit turns "24 400" into "244 000"-like groupings; caret stays after the same digit
    expect(caretAfterDigits('1\u00A0244\u00A0000', 4)).toBe(5);
    expect(caretAfterDigits('500', 0)).toBe(0);
    expect(caretAfterDigits('500', 9)).toBe(3);
  });
});

