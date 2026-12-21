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
