/** "2 209 399,99" / "- 1 650,00 ₸" / "-54 055,04" → tiyn. null when it is not an amount. */
export function parseTiyn(text: string): number | null {
  const m = /^([+\-−–]?)\s*(\d[\d\s]*),(\d{2})(?:\s*₸)?$/.exec(text.trim());
  if (!m) return null;
  const value = Number(m[2].replace(/\s/g, '')) * 100 + Number(m[3]);
  return m[1] && m[1] !== '+' ? -value : value;
}

/** "30.12.26" / "30.12.2026" → "2026-12-30" */
export function parseBankDate(text: string): string | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [day, month] = [Number(m[1]), Number(m[2])];
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;
}

export const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Longest description stored. */
export const MAX_DETAILS = 120;

/** Drop personal numbers a bank may print in a description; they are of no use in the report. */
export function cleanDetails(raw: string): string {
  return squeeze(
    raw
      .replace(/ИИН\s*:?\s*\d{12}/gi, ' ')
      .replace(/\bKZ[0-9A-Z]{18}\b/g, ' ')
      .replace(/\bref\s*=\s*[^\s,]+,?/gi, ' ')
      .replace(/\d{12,}/g, ' '),
  ).slice(0, MAX_DETAILS).trim();
}

const LEGAL_FORM = /^(?:ТОО|TOO|АО|AO|ИП|IP|LLP|LLC|ЖШС|ЖК)$/;

/** Latin letters that look like Cyrillic ones: merchants mix them up inside one word ("АПТЕКA"). */
const LATIN = 'ABCEHKMOPTXY';
const CYRILLIC = 'АВСЕНКМОРТХУ';
const fixScript = (word: string) =>
  /\p{Script=Cyrillic}/u.test(word) ? word.replace(/[ABCEHKMOPTXY]/g, (c) => CYRILLIC[LATIN.indexOf(c)]) : word;

/**
 * Merchant / person as a key for rules: «ТОО "Coffee"» and «Coffee» are the same place.
 * Do not change lightly: keys are stored in rules and operations.
 */
export function merchantKey(details: string): string {
  const words = details
    .normalize('NFC')
    .toUpperCase()
    .replace(/Ё/g, 'Е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(fixScript);
  const named = words.filter((w) => !LEGAL_FORM.test(w));
  return (named.length ? named : words).join(' ').slice(0, 100).trim() || '—';
}
