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

/** Text typed by the user → whole tenge. "244 000" / "1 690,50" → 244000 / 1690. Empty → NaN. */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/[\s ₸]/g, '').replace(',', '.');
  if (!cleaned) return NaN;
  if (!/^\d+(\.\d*)?$/.test(cleaned)) return NaN;
  return Math.round(Number(cleaned));
}

/** For live formatting in inputs: keep digits only and group them. */
export function formatAmountInput(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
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
