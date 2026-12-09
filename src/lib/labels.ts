import type { PeriodKey } from './periods';
import { monthName } from './format';
import { KIND_LABEL } from './types';

/** "Аванс за декабрь 2026" */
export function periodTitle(k: PeriodKey): string {
  return `${KIND_LABEL[k.kind]} за ${monthName(k.month)} ${k.year}`;
}

export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return 'Нет доступа к данным. Проверьте правила Firestore.';
  if (code === 'unavailable') return 'Нет связи с сервером. Изменения сохранятся, когда появится сеть.';
  if (code === 'failed-precondition') return 'Нужен индекс Firestore или база ещё не создана.';
  const message = (e as { message?: string })?.message;
  return message ? `Ошибка: ${message}` : 'Что-то пошло не так';
}
