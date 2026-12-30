import { isHalyk, parseHalyk } from './halyk';
import { isKaspi, parseKaspi } from './kaspi';
import { squeeze } from './text';
import type { Cell, ParsedStatement } from './types';

/** To support another bank: write its parser and add it here. The rest of the app only sees ParsedStatement. */
const PARSERS: { is: (text: string) => boolean; parse: (cells: Cell[]) => ParsedStatement }[] = [
  { is: isKaspi, parse: parseKaspi },
  { is: isHalyk, parse: parseHalyk },
];

/** Reading order: page by page, top to bottom, left to right. */
export function sortCells(cells: Cell[]): Cell[] {
  return [...cells].sort((a, b) => a.page - b.page || (Math.abs(a.y - b.y) < 1 ? a.x - b.x : b.y - a.y));
}

export function parseStatement(input: Cell[]): ParsedStatement {
  const cells = sortCells(input.map((c) => ({ ...c, text: squeeze(c.text) })).filter((c) => c.text));
  if (!cells.length) throw new Error('В PDF нет текста — похоже на скан. Нужна выписка, скачанная из приложения банка.');
  const text = cells.map((c) => c.text).join(' ');
  const parser = PARSERS.find((p) => p.is(text));
  if (!parser) throw new Error('Не узнал выписку. Пока поддерживаются Kaspi Gold и Halyk на русском языке.');
  const st = parser.parse(cells);
  if (!st.ops.length) throw new Error('В выписке нет операций.');
  return st;
}
