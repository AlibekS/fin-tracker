const NBSP = ' ';

/** 244000 → "244 000" (non-breaking spaces between groups). */
export function formatNumber(value: number): string {
  const n = Math.round(Math.abs(value));
  const s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return value < 0 && n !== 0 ? `−${s}` : s;
}

/** 244000 → "244 000 ₸" */
export function formatMoney(value: number): string {
  return `${formatNumber(value)}${NBSP}₸`;
}

/** Tiyn (1/100 ₸), as in bank statements: 184100 → "1 841 ₸", 184122 → "1 841,22 ₸". */
export function formatTiyn(tiyn: number): string {
  const abs = Math.abs(Math.round(tiyn));
  const rest = abs % 100;
  const text = `${formatNumber(Math.floor(abs / 100))}${rest ? `,${pad(rest)}` : ''}${NBSP}₸`;
  return tiyn < 0 && abs !== 0 ? `−${text}` : text;
}

/** Longest amount accepted (999 999 999 999 ₸): keeps every value an exact integer. */
export const MAX_AMOUNT_DIGITS = 12;

/** Text typed by the user → whole tenge, rounded. "244 000" / "1 690,50" → 244000 / 1691. Empty → NaN. */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/[\s ₸]/g, '').replace(',', '.');
  if (!cleaned) return NaN;
  if (!/^\d+(\.\d*)?$/.test(cleaned)) return NaN;
  return Math.round(Number(cleaned));
}

/**
 * For live formatting in inputs: keep digits only and group them.
 * A trailing ",50" / ".5" (1–2 digits) is a fraction, as in pasted bank statements: it is rounded,
 * not glued onto the whole part. Three digits after a dot ("1.690") are a thousands group.
 */
export function formatAmountInput(input: string): string {
  const compact = input.replace(/[\s₸]/g, '');
  const fraction = /^(.*\d)[.,](\d{1,2})$/.exec(compact);
  let digits = (fraction ? fraction[1] : compact).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (fraction && digits) digits = String(Math.round(Number(`${digits}.${fraction[2]}`)));
  digits = digits.slice(0, MAX_AMOUNT_DIGITS);
  return digits ? formatNumber(Number(digits)) : '';
}

const pad = (n: number) => String(n).padStart(2, '0');

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** "2026-12-18", "2026-12-30" → "18–30 декабря 2026"; the shared month and year are printed once. */
export function formatDateRange(from: string, to: string): string {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const end = `${d2} ${MONTHS_GEN[m2 - 1]} ${y2}`;
  if (from === to) return end;
  if (y1 !== y2) return `${d1} ${MONTHS_GEN[m1 - 1]} ${y1} – ${end}`;
  return m1 === m2 ? `${d1}–${end}` : `${d1} ${MONTHS_GEN[m1 - 1]} – ${end}`;
}

/** Date → "25.12.2026" */
export function formatDate(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** "2026-12-25" → "25.12.2026" */
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** Local date → "2026-12-25" */
export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const MONTHS_PREP = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

export function monthName(month: number): string {
  return MONTHS_PREP[month - 1] ?? '';
}

/** How many digits precede position `pos` in `text`. */
export function digitsBefore(text: string, pos: number): number {
  return text.slice(0, pos).replace(/\D/g, '').length;
}

/** Caret position in `formatted` right after its n-th digit (0 → start). */
export function caretAfterDigits(formatted: string, n: number): number {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i]) && ++seen === n) return i + 1;
  }
  return formatted.length;
}

/** Russian plural: 1 операция, 2 операции, 5 операций. */
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export const opsCount = (n: number) => `${n} ${plural(n, 'операция', 'операции', 'операций')}`;
/** Share 0–1 → "12%". */
export const percent = (share: number) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
