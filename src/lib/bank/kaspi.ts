import { cleanDetails, parseBankDate, parseTiyn, squeeze } from './text';
import type { Cell, ParsedOp, ParsedStatement, StatementCheck } from './types';

/** «Выписка по Kaspi Gold»: Дата · Сумма · Операция · Детали. */
export const isKaspi = (text: string) => /Kaspi Bank/i.test(text) && /ВЫПИСКА/.test(text);

const START = /^\d{2}\.\d{2}\.\d{2}$/;
/** Lines after the table; everything from there on is not an operation. */
const LEGEND = /^-\s*Сумма заблокирована|^Раздел «Краткое содержание/;

/** Which operations each line of «Краткое содержание операций» adds up. */
const SUMMARY: [label: string, kind: RegExp][] = [
  ['Пополнения', /^Пополнение/],
  ['Поступления со своих счетов', /^Поступление со своего/],
  ['Зачисления кредитов', /кредит/i],
  ['Переводы', /^Перевод$/],
  ['Переводы на свои счета', /^Перевод на свой/],
  ['Покупки', /^Покупка/],
  ['Снятия', /^Снятие/],
  ['Разное', /^Разное/],
];

export function parseKaspi(cells: Cell[]): ParsedStatement {
  const all = squeeze(cells.map((c) => c.text).join(' '));
  const period = /за период с (\d{2}\.\d{2}\.\d{2}) по (\d{2}\.\d{2}\.\d{2})/.exec(all);
  const from = period && parseBankDate(period[1]);
  const to = period && parseBankDate(period[2]);
  const account = /\bKZ[0-9A-Z]{14}([0-9A-Z]{4})\b/.exec(all)?.[1];
  if (!from || !to || !account) throw new Error('В выписке Kaspi не нашлись период или номер счёта.');

  // The table header gives the columns; it is printed once, the columns stay the same on every page.
  const kindHead = cells.find((c) => c.text === 'Операция');
  const detailsHead = cells.find((c) => c.text === 'Детали');
  if (!kindHead || !detailsHead) throw new Error('В выписке Kaspi не нашлась таблица операций.');
  const detailsX = detailsHead.x - 5;

  const rows: { page: number; date: string; amount: number | null; kind: string[]; details: string[]; extra: string[] }[] = [];
  let done = false;
  let row: (typeof rows)[number] | null = null;
  const headIndex = cells.indexOf(kindHead);
  for (const c of cells.slice(headIndex + 1)) {
    if (done) break;
    if (LEGEND.test(c.text)) {
      done = true;
    } else if (START.test(c.text) && c.x < kindHead.x - 100) {
      row = { page: c.page, date: parseBankDate(c.text)!, amount: null, kind: [], details: [], extra: [] };
      rows.push(row);
    } else if (!row || c.page !== row.page) {
      // Page header or footer.
      row = null;
    } else if (c.x >= detailsX) {
      row.details.push(c.text);
    } else {
      const amount = /₸/.test(c.text) ? parseTiyn(c.text) : null;
      if (amount !== null) row.amount = amount;
      else if (/^\(.*\)$/.test(c.text)) row.extra.push(c.text);
      // The page footer starts at the left edge, left of every column.
      else if (c.x > kindHead.x - 60) row.kind.push(c.text);
    }
  }

  const ops = rows.map((r): ParsedOp => {
    if (r.amount === null || !r.kind.length) throw new Error(`Не удалось прочитать операцию Kaspi за ${r.date}.`);
    const raw = squeeze([...r.details, ...r.extra].join(' '));
    return {
      bank: 'kaspi',
      account,
      date: r.date,
      amount: r.amount,
      fee: 0,
      kind: squeeze(r.kind.join(' ')),
      // "Курсовая разница" is a second line under the merchant: the merchant stays the first line.
      details: cleanDetails(r.details[0] ?? ''),
      raw,
    };
  }).filter((o) => o.amount !== 0);

  return { bank: 'kaspi', account, from, to, ops, checks: kaspiChecks(cells, ops), skipped: 0 };
}

function kaspiChecks(cells: Cell[], ops: ParsedOp[]): StatementCheck[] {
  const sum = (list: ParsedOp[]) => list.reduce((s, o) => s + o.amount, 0);
  /** Amount printed on the same line, right of a label. */
  const valueOf = (match: (text: string) => boolean): number | null => {
    for (const label of cells.filter((c) => match(c.text))) {
      const v = cells
        .filter((c) => c.page === label.page && Math.abs(c.y - label.y) < 2 && c.x > label.x)
        .sort((a, b) => a.x - b.x)
        .map((c) => parseTiyn(c.text))
        .find((x) => x !== null);
      if (v !== undefined && v !== null) return v;
    }
    return null;
  };
  const checks: StatementCheck[] = [];
  for (const [label, kind] of SUMMARY) {
    const expected = valueOf((t) => t === label);
    if (expected !== null) checks.push({ label, expected, actual: sum(ops.filter((o) => kind.test(o.kind))) });
  }
  const balances = cells.filter((c) => /^Доступно на \d{2}\.\d{2}\.\d{2}$/.test(c.text));
  const [open, close] = [balances[0], balances[balances.length - 1]].map((b) => b && valueOf((t) => t === b.text));
  if (balances.length >= 2 && open != null && close != null) {
    checks.push({ label: 'Остаток на конец', expected: close, actual: open + sum(ops) });
  }
  return checks;
}
