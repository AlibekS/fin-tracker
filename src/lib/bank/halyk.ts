import { cleanDetails, parseBankDate, parseTiyn, squeeze } from './text';
import type { Cell, ParsedOp, ParsedStatement, StatementCheck } from './types';

/** «Выписка по счету» of Народный Банк: every column is centred, so cells are placed by their middle. */
export const isHalyk = (text: string) => /Народный Банк Казахстана|halykbank/i.test(text) && /Выписка по счету/.test(text);

const DATE = /^\d{2}\.\d{2}\.\d{4}$/;
const middle = (c: Cell) => c.x + c.w / 2;

export function parseHalyk(cells: Cell[]): ParsedStatement {
  const all = squeeze(cells.map((c) => c.text).join(' '));
  const period = /Период выписки: с (\d{2}\.\d{2}\.\d{4}) по (\d{2}\.\d{2}\.\d{4})/.exec(all);
  const from = period && parseBankDate(period[1]);
  const to = period && parseBankDate(period[2]);
  const account = /счета KZT: KZ[0-9A-Z]{14}([0-9A-Z]{4})/.exec(all)?.[1];
  if (!from || !to || !account) throw new Error('В выписке Halyk не нашлись период или номер счёта в тенге.');

  const head = (text: string) => cells.find((c) => c.text === text);
  const descHead = head('Описание операции');
  const accHead = head('№ карточки/счета');
  if (!descHead || !accHead) throw new Error('В выписке Halyk не нашлась таблица операций.');
  const descMid = middle(descHead);
  const accMid = middle(accHead);

  interface Row { page: number; y: number; date: string; line: Cell[]; desc: string[]; acc: string[] }
  const rows: Row[] = [];
  let row: Row | null = null;
  let firstDateX: number | null = null;
  for (const c of cells) {
    if (row && c.page !== row.page) row = null;
    // Two dates open a row: the operation's own date is the left one.
    if (DATE.test(c.text) && c.x < descHead.x - 50) {
      firstDateX ??= c.x;
      if (Math.abs(c.x - firstDateX) < 5) {
        row = { page: c.page, y: c.y, date: parseBankDate(c.text)!, line: [], desc: [], acc: [] };
        rows.push(row);
      }
    } else if (row) {
      if (Math.abs(middle(c) - descMid) < 15) row.desc.push(c.text);
      else if (Math.abs(middle(c) - accMid) < 15) row.acc.push(c.text);
      else if (Math.abs(c.y - row.y) < 2) row.line.push(c);
    }
  }

  let skipped = 0;
  const ops: ParsedOp[] = [];
  for (const r of rows) {
    const cols = [...r.line].sort((a, b) => a.x - b.x).map((c) => c.text);
    // Сумма · Валюта · Приход · Расход · Комиссия
    const amounts = cols.map(parseTiyn);
    const [sum, , credit, debit] = amounts;
    if (cols.length < 5 || sum === null || credit === null || debit === null || !r.desc.length) {
      throw new Error(`Не удалось прочитать операцию Halyk за ${r.date}.`);
    }
    if (/\((?:USD|EUR|RUB)\)/.test(r.acc.join(' '))) {
      skipped += 1;
      continue;
    }
    const moved = credit + debit;
    if (moved === 0) continue;
    // The fee is not in its own column: the account is charged more than the operation's sum.
    const fee = moved < 0 && cols[1] === 'KZT' && sum < 0 && sum > moved ? sum - moved : 0;
    const raw = squeeze(r.desc.join(' '));
    ops.push({ bank: 'halyk', account, date: r.date, amount: moved + fee, fee, ...describe(raw), raw });
  }

  const checks: StatementCheck[] = [];
  const net = (o: ParsedOp) => o.amount - o.fee;
  const total = cells.find((c) => c.text === 'Всего:');
  const totalKzt = total && cells.find((c) => c.page === total.page && c.text === 'KZT' && c.y < total.y && c.y > total.y - 40 && c.x < descHead.x);
  if (totalKzt) {
    const [credit, debit] = cells
      .filter((c) => c.page === totalKzt.page && Math.abs(c.y - totalKzt.y) < 2 && c.x > totalKzt.x)
      .sort((a, b) => a.x - b.x)
      .map((c) => parseTiyn(c.text));
    const side = (f: (n: number) => boolean) => ops.map(net).filter(f).reduce((s, n) => s + n, 0);
    if (credit != null) checks.push({ label: 'Приход', expected: credit, actual: side((n) => n > 0) });
    if (debit != null) checks.push({ label: 'Расход', expected: debit, actual: side((n) => n < 0) });
  }
  const balance = (name: string) => {
    const m = new RegExp(`${name} остаток: (-?[\\d ]+,\\d{2}) KZT`).exec(all);
    return m ? parseTiyn(m[1]) : null;
  };
  const [open, close] = [balance('Входящий'), balance('Исходящий')];
  if (open !== null && close !== null) {
    checks.push({ label: 'Остаток на конец', expected: close, actual: open + ops.reduce((s, o) => s + net(o), 0) });
  }
  return { bank: 'halyk', account, from, to, ops, checks, skipped };
}

/** Halyk has no operation type column: the type is the beginning of the description. */
function describe(raw: string): Pick<ParsedOp, 'kind' | 'details'> {
  // Full text names the client, the contract and ИИН: none of that is needed.
  if (/^Оплата картотеки/.test(raw)) {
    return /займ|задолженност/i.test(raw)
      ? { kind: 'Оплата картотеки', details: 'Погашение задолженности по займу' }
      : { kind: 'Оплата картотеки', details: 'Комиссия банка' };
  }
  const shop = /^Операция оплаты у коммерсанта\s*(.*)$/.exec(raw);
  if (shop) return { kind: 'Покупка', details: cleanDetails(shop[1]) || 'Оплата у коммерсанта' };
  const income = /^Поступление на счет\s*(.*)$/.exec(raw);
  if (income) return { kind: 'Поступление на счет', details: cleanDetails(income[1]) || 'Поступление на счет' };
  const known = /^(Перевод на другую карту|Поступление перевода)/.exec(raw);
  return { kind: known ? known[1] : 'Операция', details: cleanDetails(raw) };
}
