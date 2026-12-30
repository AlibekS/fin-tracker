import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import { classify, findRule, suggestRule } from './classify';
import { lookupMerchant, resolveCategory } from './dictionary';
import { planImport, salaryDates, withIds } from './import';
import { parseStatement } from './parse';
import { UNSORTED, buildReport, monthRange, salaryRanges } from './report';
import { cleanDetails, merchantKey, parseBankDate, parseTiyn } from './text';
import type { BankOp, BankRule, Cell, NewBankOp, ParsedOp } from './types';

// ---------- synthetic statements: the layout is the banks', every name, number and amount is made up ----------

const cell = (page: number, x: number, y: number, text: string, w = text.length * 4): Cell => ({ page, x, y, w, text });

type KRow = [date: string, amount: string, kind: string | [string, string], details: string, extra?: [x: number, text: string]];

function kaspi(rows: KRow[], summary: [string, string][], open: string, close: string): Cell[] {
  const cells = [
    cell(1, 40, 800, 'АО «Kaspi Bank», БИК CASPKZKA, www.kaspi.kz'),
    cell(2, 40, 700, 'ВЫПИСКА'),
    cell(2, 40, 690, 'по Kaspi Gold за период с 01.12.26 по 30.12.26'),
    cell(2, 326, 680, 'Номер счета:'),
    cell(2, 403, 680, 'KZ00722C000000000001'),
    cell(2, 43, 670, 'Доступно на 01.12.26'), cell(2, 258, 670, open),
    ...summary.flatMap(([label, v], i) => [cell(2, 48, 650 - i * 10, label), cell(2, 230, 650 - i * 10, v)]),
    cell(2, 43, 500, 'Доступно на 30.12.26'), cell(2, 244, 500, close),
    cell(2, 59, 480, 'Дата'), cell(2, 133, 480, 'Сумма'), cell(2, 243, 480, 'Операция'), cell(2, 311.5, 480, 'Детали'),
    cell(2, 40, 27, 'АО «Kaspi Bank», БИК CASPKZKA, www.kaspi.kz'),
    cell(3, 40, 830, 'Приложение к Справке №1'),
    cell(3, 40, 27, 'АО «Kaspi Bank», БИК CASPKZKA, www.kaspi.kz'),
    cell(3, 48, 60, '- Сумма заблокирована. Банк ожидает подтверждения от платежной системы.'),
  ];
  rows.forEach(([date, amount, kind, details, extra], i) => {
    // The second half goes to the next page.
    const page = i < rows.length / 2 ? 2 : 3;
    const y = (page === 2 ? 460 : 800) - i * 32;
    const [k1, k2] = Array.isArray(kind) ? kind : [kind, null];
    cells.push(cell(page, 51, y, date), cell(page, 139, y, amount), cell(page, 257, y, k1), cell(page, 311, y, details));
    if (k2) cells.push(cell(page, 257, y - 16, k2));
    if (extra) cells.push(cell(page, extra[0], y - 16, extra[1]));
  });
  return cells;
}

const KASPI = kaspi(
  [
    ['20.12.26', '- 1 650,50 ₸', 'Покупка', 'ТОО "MAGNUM"'],
    ['20.12.26', '- 110,00 ₸', 'Покупка', 'Билет Avtobys. Оплата проезда'],
    ['20.12.26', '- 110,00 ₸', 'Покупка', 'Билет Avtobys. Оплата проезда'],
    ['19.12.26', '- 2 500,00 ₸', 'Покупка', 'NETFLIX.COM', [129, '(- 5,00 USD)']],
    ['19.12.26', '+ 10,50 ₸', 'Покупка', 'NETFLIX.COM', [311, 'Курсовая разница']],
    ['19.12.26', '+ 7 000,00 ₸', 'Пополнение', 'Анна Т.'],
    ['18.12.26', '- 5 000,00 ₸', ['Перевод на свой', 'счет'], 'На Kaspi Депозит'],
    ['18.12.26', '+ 100 000,00 ₸', 'Пополнение', 'С карты другого банка'],
    ['05.12.26', '+ 3 000,00 ₸', 'Перевод', 'Отмена Борис К.'],
    ['04.12.26', '- 3 000,00 ₸', 'Перевод', 'Борис К.'],
  ],
  [
    ['Пополнения', '+ 107 000,00 ₸'],
    ['Переводы', '+ 0,00 ₸'],
    ['Переводы на свои счета', '- 5 000,00 ₸'],
    ['Покупки', '- 4 360,00 ₸'],
  ],
  '+ 10,00 ₸',
  '+ 97 650,00 ₸',
);

type HRow = [date: string, desc: string[], sum: string, credit: string, debit: string];

function halyk(rows: HRow[], credit: string, debit: string, open: string, close: string): Cell[] {
  const mid = (page: number, m: number, y: number, text: string) => cell(page, m - (text.length * 4) / 2, y, text);
  const cells = [
    cell(1, 340, 830, 'АО "Народный Банк Казахстана"'),
    cell(1, 200, 760, 'Выписка по счету'),
    cell(1, 340, 700, 'Период выписки: с 01.12.2026 по 30.12.2026'),
    cell(1, 22, 640, 'Номер счета KZT: KZ000010000000000002'),
    cell(1, 340, 636, `Входящий остаток: ${open} KZT; 0,00 USD;`),
    cell(1, 340, 627, `Исходящий остаток: ${close} KZT; 0,00 USD;`),
    mid(1, 164, 483, 'Описание операции'),
    mid(1, 533, 483, '№ карточки/счета'),
    cell(1, 32, 461, 'Всего:'),
    cell(1, 36, 449, 'KZT'), cell(1, 320, 449, credit), cell(1, 385, 449, debit), cell(1, 457, 449, '0,00'),
    cell(1, 22, 37, 'Выписка по счету: договор №1'),
  ];
  let y = 436;
  for (const [date, desc, sum, cr, db] of rows) {
    cells.push(cell(1, 25, y, date), cell(1, 72, y, date));
    desc.forEach((d, i) => cells.push(mid(1, 164, y - i * 9, d)));
    cells.push(cell(1, 223, y, sum), cell(1, 279, y, 'KZT'), cell(1, 323, y, cr), cell(1, 390, y, db), cell(1, 458, y, '0,00'));
    cells.push(mid(1, 533, y, 'KZ000010000000000002'), mid(1, 533, y - 9, '(KZT)'));
    y -= desc.length * 9 + 12;
  }
  return cells;
}

const HALYK = halyk(
  [
    ['18.12.2026', ['Поступление на счет ТОО', '"РОМАШКА"'], '200 000,00', '200 000,00', '0,00'],
    ['18.12.2026', ['Перевод на другую карту'], '-100 000,00', '0,00', '-100 250,00'],
    ['18.12.2026', ['Перевод на другую карту'], '-40 000,00', '0,00', '-40 250,00'],
    ['18.12.2026', ['Оплата картотеки BS', 'ref=PTJ000,', 'Погашение задолженности', 'по Договору банковского', 'займа № EM1', 'ИИН 000000000000 в'], '-10 000,00', '0,00', '-10 000,00'],
    ['19.12.2026', ['Операция оплаты у', 'коммерсанта TELE2'], '-2 000,00', '0,00', '-2 000,00'],
  ],
  '200 000,00',
  '-152 500,00',
  '5,00',
  '47 505,00',
);

const CATS: Pick<Category, 'id' | 'name' | 'type' | 'archived'>[] = [
  { id: 'def-groceries', name: 'Продукты', type: 'expense', archived: false },
  { id: 'c1', name: 'подписки', type: 'expense', archived: false },
];

const saved = (list: NewBankOp[]) => list as BankOp[];
const badChecks = (cells: Cell[]) => parseStatement(cells).checks.filter((c) => c.expected !== c.actual);

describe('text', () => {
  it('amounts and dates', () => {
    expect(parseTiyn('+ 2 209 399,99 ₸')).toBe(220939999);
    expect(parseTiyn('- 1 650,00 ₸')).toBe(-165000);
    expect(parseTiyn('-54 055,04')).toBe(-5405504);
    expect(parseTiyn('KZT')).toBeNull();
    expect(parseTiyn('(- 5,00 USD)')).toBeNull();
    expect(parseBankDate('30.12.26')).toBe('2026-12-30');
    expect(parseBankDate('30.12.2026')).toBe('2026-12-30');
    expect(parseBankDate('30.13.26')).toBeNull();
  });

  it('merchant keys ignore legal form, quotes and mixed alphabets', () => {
    expect(merchantKey('ТОО "Coffee-Boom"')).toBe('COFFEE BOOM');
    expect(merchantKey('Coffee Boom')).toBe('COFFEE BOOM');
    expect(merchantKey('Дежурная АПТЕКA')).toBe(merchantKey('ДЕЖУРНАЯ АПТЕКА')); // the last A is Latin
    expect(merchantKey('ИП')).toBe('ИП');
    expect(merchantKey('***')).toBe('—');
  });

  it('personal numbers are not kept', () => {
    expect(cleanDetails('Оплата ИИН 000000000000 ref=ABC1, KZ000010000000000002 услуг')).toBe('Оплата услуг');
  });
});

describe('Kaspi statement', () => {
  const st = parseStatement(KASPI);

  it('reads every row, across pages and with second lines', () => {
    expect(st).toMatchObject({ bank: 'kaspi', account: '0001', from: '2026-12-01', to: '2026-12-30' });
    expect(st.ops).toHaveLength(10);
    expect(st.ops[0]).toMatchObject({ date: '2026-12-20', amount: -165050, kind: 'Покупка', details: 'ТОО "MAGNUM"' });
    expect(st.ops[4]).toMatchObject({ amount: 1050, details: 'NETFLIX.COM', raw: 'NETFLIX.COM Курсовая разница' });
    expect(st.ops[6]).toMatchObject({ kind: 'Перевод на свой счет', details: 'На Kaspi Депозит' });
  });

  it("agrees with the bank's totals, and notices when it does not", () => {
    expect(st.checks.map((c) => c.label)).toContain('Остаток на конец');
    expect(badChecks(KASPI)).toEqual([]);
    expect(badChecks(KASPI.map((c) => (c.text === '- 1 650,50 ₸' ? { ...c, text: '- 1 651,50 ₸' } : c))).map((c) => c.label)).toEqual(['Покупки', 'Остаток на конец']);
  });
});

describe('Halyk statement', () => {
  const st = parseStatement(HALYK);

  it('separates the fee hidden in the debit column', () => {
    expect(st).toMatchObject({ bank: 'halyk', account: '0002', from: '2026-12-01' });
    expect(st.ops[1]).toMatchObject({ kind: 'Перевод на другую карту', amount: -10000000, fee: 25000 });
    expect(st.ops[0]).toMatchObject({ kind: 'Поступление на счет', details: 'ТОО "РОМАШКА"', amount: 20000000, fee: 0 });
    expect(badChecks(HALYK)).toEqual([]);
  });

  it('keeps no contract or ИИН in what is stored', () => {
    expect(st.ops[3].details).toBe('Погашение задолженности по займу');
    expect(st.ops[4]).toMatchObject({ kind: 'Покупка', details: 'TELE2' });
  });
});

describe('unknown files', () => {
  it('are refused with a clear message', () => {
    expect(() => parseStatement([])).toThrow(/скан/);
    expect(() => parseStatement([cell(1, 0, 0, 'Счёт за воду')])).toThrow(/Не узнал/);
  });
});

describe('import', () => {
  const both = [parseStatement(KASPI), parseStatement(HALYK)];
  const START = '2026-12-01';

  it('a transfer between own banks is neither income nor expense', () => {
    const plan = planImport(both, START, [], [], CATS);
    const own = plan.add.filter((o) => o.flow === 'own' && o.pairId);
    expect(own.map((o) => o.amount).sort((a, b) => a - b)).toEqual([-10000000, 10000000]);
    expect(own[0].pairId).toBe(own[1].id);

    const r = buildReport(plan.add);
    expect(r.income).toBe(20000000 + 700000); // salary + a person; not the top-up
    // purchases 4 360 + 2 000, loan 10 000, two fees of 250; the refund-like +10,50 is inside the purchases
    expect(r.expense).toBe(436000 + 200000 + 1000000 + 50000);
    expect(r.ask).toEqual({ count: 1, in: 0, out: 4000000 });
    // Everything that moved is explained: income − expense − unclear − deposit = change of both balances.
    const moved = plan.add.reduce((s, o) => s + o.amount - o.fee, 0);
    expect(r.income - r.expense - r.ask.out - 500000).toBe(moved);
  });

  it('gives the same result when the banks are loaded one after the other, in any order', () => {
    const total = (ops: NewBankOp[]) => { const r = buildReport(ops); return [r.income, r.expense, r.ask, r.own]; };
    const together = total(planImport(both, START, [], [], CATS).add);
    for (const [a, b] of [[both[0], both[1]], [both[1], both[0]]]) {
      const first = planImport([a], START, [], [], CATS).add;
      const second = planImport([b], START, saved(first), [], CATS);
      expect(second.update).toHaveLength(1);
      const patched = first.map((o) => ({ ...o, ...second.update.find((u) => u.id === o.id)?.patch }));
      expect(total([...patched, ...second.add])).toEqual(together);
    }
  });

  it('a lone top-up is asked about, not counted as income', () => {
    const plan = planImport([both[0]], START, [], [], CATS);
    expect(buildReport(plan.add).ask).toEqual({ count: 1, in: 10000000, out: 0 });
  });

  it('loading the same or an overlapping statement adds nothing twice', () => {
    const first = planImport(both, START, [], [], CATS).add;
    expect(planImport(both, START, saved(first), [], CATS)).toMatchObject({ add: [], update: [], known: first.length });
    expect(planImport([both[0], both[0]], START, [], [], CATS).add).toHaveLength(10);
  });

  it('equal operations on one day are all kept', () => {
    const tickets = both[0].ops.filter((o) => o.details.startsWith('Билет'));
    expect(new Set(withIds(tickets).map((x) => x.id)).size).toBe(2);
    // A later statement with a third ticket adds only the third.
    const plan = planImport([{ ...both[0], ops: [...tickets, tickets[0]] }], START, saved(planImport([{ ...both[0], ops: tickets }], START, [], [], CATS).add), [], CATS);
    expect([plan.add.length, plan.known]).toEqual([1, 2]);
  });

  it('starts from the chosen date', () => {
    const plan = planImport(both, '2026-12-19', [], [], CATS);
    expect(plan.add.every((o) => o.date >= '2026-12-19')).toBe(true);
    expect(plan.add.length + plan.before).toBe(15);
    expect(salaryDates(both)).toEqual(['2026-12-18']);
  });

  it('a cancelled transfer and its cancellation are left out together', () => {
    const plan = planImport(both, START, [], [], CATS);
    expect(plan.add.filter((o) => o.flow === 'cancelled')).toHaveLength(2);
    // Only the cancellation is loaded: the money that came back reduces transfers to people.
    const late = planImport(both, '2026-12-05', [], [], CATS).add.find((o) => o.details.startsWith('Отмена'));
    expect(late?.flow).toBe('people_out');
  });

  it('a pair the user took apart is not put together again', () => {
    const first = planImport(both, START, [], [], CATS).add.map((o) => (o.pairId && o.flow === 'own' ? { ...o, pairId: null, noPair: true, flow: 'ask' as const } : o));
    expect(planImport(both, START, saved(first), [], CATS).update).toEqual([]);
  });

  it('a transfer the user has named (a loan) is paired only when nothing else fits', () => {
    const base = both[1].ops[1];
    const top = both[0].ops[7];
    const out = (raw: string): ParsedOp => ({ ...base, raw });
    const plan = planImport([{ ...both[1], ops: [out('a'), out('b')] }, { ...both[0], ops: [top] }], START, [], [], CATS);
    expect(plan.add.filter((o) => o.flow === 'own')).toHaveLength(2);
    expect(plan.add.filter((o) => o.flow === 'ask')).toHaveLength(1);
  });

  it('creates only categories that are used and missing', () => {
    const plan = planImport(both, START, [], [], CATS);
    expect(plan.createCategories.map((c) => c.name).sort()).toEqual(['Связь', 'Транспорт']);
    // "Подписки" already exists under another id and another case.
    expect(plan.add.find((o) => o.key === 'NETFLIX COM')?.categoryId).toBe('c1');
  });
});

describe('rules and dictionary', () => {
  const rule = (patch: Partial<BankRule>): BankRule => ({ id: 'r', key: 'ПЕРЕВОД НА ДРУГУЮ КАРТУ', direction: 'out', amount: null, flow: 'debt', categoryId: null, label: '', ...patch });
  const loan = rule({ id: 'loan', amount: 2500000, flow: 'credit', label: 'Мой банк' });
  const transfer = (amount: number): ParsedOp => ({ bank: 'halyk', account: '0002', date: '2026-12-18', amount, fee: 0, kind: 'Перевод на другую карту', details: 'Перевод на другую карту', raw: '' });
  const KEY = 'ПЕРЕВОД НА ДРУГУЮ КАРТУ';

  it('an exact amount beats a general rule; direction matters', () => {
    const rules = [rule({ id: 'any' }), loan];
    expect(findRule(rules, { key: KEY, amount: -2500000 })?.id).toBe('loan');
    expect(findRule(rules, { key: KEY, amount: -100 })?.id).toBe('any');
    expect(findRule(rules, { key: KEY, amount: 2500000 })).toBeNull();
    expect(classify(transfer(-2500000), KEY, [loan], CATS)).toMatchObject({ flow: 'credit', label: 'Мой банк' });
  });

  it('a close amount is only suggested', () => {
    expect(suggestRule([loan], { key: KEY, amount: -2400000 })?.id).toBe('loan');
    expect(suggestRule([loan], { key: KEY, amount: -3000000 })).toBeNull();
    expect(classify(transfer(-2400000), KEY, [loan], CATS).flow).toBe('ask');
  });

  it("the user's rule beats the dictionary; a rule for a deleted category does not count", () => {
    const op: ParsedOp = { bank: 'kaspi', account: '1', date: '2026-12-18', amount: -100, fee: 0, kind: 'Покупка', details: 'Magnum', raw: '' };
    const r = rule({ key: 'MAGNUM', flow: 'spend', categoryId: 'c1' });
    expect(classify(op, 'MAGNUM', [], CATS).categoryId).toBe('def-groceries');
    expect(classify(op, 'MAGNUM', [r], CATS).categoryId).toBe('c1');
    expect(classify(op, 'MAGNUM', [{ ...r, categoryId: 'gone' }], CATS).categoryId).toBe('def-groceries');
  });

  it('dictionary', () => {
    const cat = (name: string) => lookupMerchant(merchantKey(name)).categoryId;
    expect(cat('YANDEX.GO')).toBe('def-taxi');
    expect(cat('АЗС Compass')).toBe('bank-fuel');
    expect(cat('Супермаркет GALMART')).toBe('def-groceries');
    expect(cat('Дежурная аптекa')).toBe('def-health');
    expect(cat('Barcelona')).toBeNull(); // not "BAR"
    expect(cat('ИП Иванов')).toBeNull();
    expect(lookupMerchant('ЛОМБАРД ТЕСТ').flow).toBe('credit');
  });

  it('a category the user deleted stays deleted', () => {
    expect(resolveCategory('def-cafe', [{ id: 'def-cafe', name: 'Кафе', type: 'expense', archived: true }])).toEqual({ id: null });
    expect(resolveCategory('def-cafe', []).create?.name).toBe('Кафе');
  });
});

describe('report', () => {
  const op = (amount: number, flow: BankOp['flow'], categoryId: string | null = null, fee = 0) => ({ date: '2026-12-18', amount, fee, flow, categoryId });

  it('refunds reduce their category and are not income', () => {
    const r = buildReport([op(-1000, 'spend', 'a'), op(400, 'spend', 'a'), op(500, 'spend', 'b'), op(-300, 'spend')]);
    expect(r.income).toBe(0);
    expect(r.expense).toBe(1000 - 400 - 500 + 300);
    expect(r.expenseItems.map((i) => [i.categoryId, i.total])).toEqual([['a', 600], [UNSORTED, 300], ['b', -500]]);
    expect(r.expenseItems[2].share).toBe(0);
    expect(r.unsorted).toBe(1);
  });

  it('the fee of an own transfer is still an expense', () => {
    const r = buildReport([op(-5000, 'own', null, 25), op(5000, 'own')]);
    expect([r.income, r.expense, r.own.total]).toEqual([0, 25, 5000]);
  });

  it('months and salary periods', () => {
    expect(monthRange('2026-12-18')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange('2026-12-31', 2)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    // The small payment on the 25th is a bonus, not a new period.
    const s = [{ date: '2026-12-04', amount: 100 }, { date: '2026-12-18', amount: 100 }, { date: '2026-12-25', amount: 30 }];
    expect(salaryRanges(s, '2026-12-30')).toEqual([{ from: '2026-12-04', to: '2026-12-17' }, { from: '2026-12-18', to: '2026-12-30' }]);
    expect(salaryRanges([], '2026-12-30')).toEqual([]);
  });
});
