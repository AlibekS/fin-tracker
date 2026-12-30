import { DEFAULT_CATEGORIES } from '../spending';
import type { Category } from '../types';
import type { Flow } from './types';

export type CategorySeed = Pick<Category, 'id' | 'name' | 'icon' | 'color'>;

/** Categories the dictionary may need besides the wallet's defaults. Fixed ids: two devices create the same docs. */
const EXTRA: CategorySeed[] = [
  { id: 'bank-fuel', name: 'АЗС', icon: 'fuel', color: 7 },
  { id: 'bank-subs', name: 'Подписки', icon: 'cloud', color: 0 },
  { id: 'bank-telecom', name: 'Связь', icon: 'signal', color: 2 },
  { id: 'bank-market', name: 'Маркетплейсы', icon: 'package', color: 3 },
  { id: 'bank-beauty', name: 'Красота', icon: 'scissors', color: 4 },
  { id: 'bank-smoke', name: 'Табак', icon: 'cigarette', color: 1 },
  { id: 'bank-travel', name: 'Поездки', icon: 'plane', color: 5 },
  { id: 'bank-gov', name: 'Госуслуги', icon: 'landmark', color: 6 },
];

const SEEDS = new Map<string, CategorySeed>(
  [...DEFAULT_CATEGORIES.filter((c) => c.type === 'expense').map(({ id, name, icon, color }) => ({ id, name, icon, color })), ...EXTRA].map((c) => [c.id, c]),
);

export const categorySeed = (id: string): CategorySeed | undefined => SEEDS.get(id);

/**
 * Built-in dictionary: what the merchant key contains → category. First match wins, so narrow entries go first.
 * Keys are upper case with punctuation replaced by spaces (see merchantKey). `\b` does not see Cyrillic letters,
 * hence the explicit word borders in `word`.
 */
const word = (...alternatives: string[]) => new RegExp(`(?:^| )(?:${alternatives.join('|')})(?= |$)`);

const MERCHANTS: [RegExp, string][] = [
  [word('QAZAVTOJOL', 'KAZAVTOZHOL'), 'def-transport'],
  [word('YANDEX (?:GO|TAXI)', 'ЯНДЕКС (?:GO|ГО|ТАКСИ)', 'INDRIVE', 'INDRIVER', 'UBER', 'BOLT', 'ТАКСИ', 'TAXI', 'MAXIM'), 'def-taxi'],
  [word('WOLT', 'WOLT COM', 'GLOVO', 'CHOCOFOOD', 'YANDEX EDA', 'ЯНДЕКС ЕДА'), 'def-cafe'],
  [word('AVTOBYS', 'ONAY', 'ОНАЙ', 'TULPAR CARD', 'TARLAN ASTANA', 'CTS', 'ОПЛАТА ПРОЕЗДА', 'МЕТРО'), 'def-transport'],
  [
    word('АЗС', 'QAZAQ OIL', 'КАЗМУНАЙГАЗ', 'КМГ', 'SINOOIL', 'HELIOS', 'ГЕЛИОС', 'GAS ENERGY', 'ROYAL PETROL', 'ГАЗПРОМНЕФТЬ', '\\S* ?МУНАЙ', '\\S* ?МҰНАЙ', 'PETROL'),
    'bank-fuel',
  ],
  [
    word('NETFLIX', 'SPOTIFY', 'YOUTUBE', 'GOOGLE ONE', 'APPLE COM BILL', 'ICLOUD', 'ANTHROPIC', 'CLAUDE', 'OPENAI', 'CHATGPT', 'PATREON', 'TELEGRAM', 'IVI', 'KINOPOISK', 'КИНОПОИСК', 'YANDEX PLUS', 'ЯНДЕКС ПЛЮС', 'NOTION', 'GITHUB', 'MICROSOFT', 'ADOBE'),
    'bank-subs',
  ],
  [word('ALTEL', 'TELE2', 'TELE 2', 'BEELINE', 'KCELL', 'ACTIV', 'KAZAKHTELECOM', 'КАЗАХТЕЛЕКОМ', 'УСЛУГ СВЯЗИ', 'IZI'), 'bank-telecom'],
  [word('STEAM', 'STEAMGAMES', 'PLAYSTATION', 'XBOX', 'NINTENDO', 'EPIC GAMES', 'RIOT', 'SENET', 'CYBER', 'KINOPARK', 'CHAPLIN', 'КИНОТЕАТР', 'BOWLING', 'БОУЛИНГ', 'KARAOKE', 'КАРАОКЕ'), 'def-fun'],
  [word('PINDUODUO', 'TAOBAO', '1688', 'ALIEXPRESS', 'TEMU', 'WILDBERRIES', 'OZON', 'ОЗОН', 'KASPI MAGAZIN', 'В МАГАЗИНЕ НА KASPI KZ', 'AMAZON', 'EBAY'), 'bank-market'],
  [
    word('АПТЕКА', 'APTEKA', 'PHARM', '\\S+PHARM', 'ФАРМ', 'ЕВРОФАРМА', 'EUROPHARMA', 'БИОСФЕРА', 'ГИППОКРАТ', 'КЛИНИКА', 'CLINIC', 'СТОМАТОЛОГИЯ', 'DENTAL', 'INVIVO', 'ИНВИВО', 'OLYMP', 'KDL', 'МЕДИЦИНСКИЙ'),
    'def-health',
  ],
  [word('IQOS', 'IQOS KZ', 'GLO', 'VAPE', 'ТАБАК', 'TOBACCO'), 'bank-smoke'],
  [word('BARBERSHOP', 'BARBER', 'БАРБЕРШОП', 'САЛОН КРАСОТЫ', 'BEAUTY', 'ПАРИКМАХЕРСКАЯ', 'GOLD APPLE', 'ЗОЛОТОЕ ЯБЛОКО'), 'bank-beauty'],
  [word('ГОСПОШЛИН\\S*', 'EGOV', 'ШТРАФ\\S*', 'НАЛОГ\\S*'), 'bank-gov'],
  [word('HOTEL', 'ОТЕЛЬ', 'ГОСТИНИЦА', 'HOSTEL', 'ХОСТЕЛ', 'BOOKING', 'AIRBNB', 'AIR ASTANA', 'FLYARYSTAN', 'AVIATA', 'ҚТЖ', 'КТЖ', 'АВИАБИЛЕТЫ'), 'bank-travel'],
  [word('ZARA', 'LC WAIKIKI', 'H M', 'DEFACTO', 'ADIDAS', 'NIKE', 'UNIQLO', 'КОТОН', 'KOTON'), 'def-clothes'],
  [word('FITNESS', 'ФИТНЕС', 'GYM', 'SPORTMASTER', 'СПОРТМАСТЕР', 'INVICTUS'), 'def-sport'],
  [word('IKEA', 'LEROY MERLIN', 'ЛЕРУА', 'FIX PRICE', 'ZETA', 'JYSK'), 'def-home'],
  [word('ZOO\\S*', 'ЗОО\\S*', 'ВЕТ\\S*КЛИНИКА'), 'def-pets'],
  [
    word('STARBUCKS', '\\S*COFFEE\\S*', '\\S*ESPRESSO\\S*', 'КОФЕ', 'КОФЕЙНЯ', 'CAFE', 'КАФЕ', 'RESTAURANT', 'РЕСТОРАН', 'BURGER', 'KFC', 'MCDONALDS', 'I M', 'HARDEES', 'PIZZA', 'ПИЦЦА', 'DODO', 'ДОДО', 'ДОНЕР', 'DONER', 'СТОЛОВАЯ', 'СУШИ', 'SUSHI', 'BAR', 'БАР', 'ПАБ', 'PUB', 'BAKERY', 'ПЕКАРНЯ'),
    'def-cafe',
  ],
  [
    word('MAGNUM\\S*', 'МАГНУМ', 'SMALL', 'GALMART', 'ГАЛМАРТ', 'METRO', 'RAMSTORE', 'РАМСТОР', 'ANVAR', 'АНВАР', 'NOWMART', 'ARBUZ', 'ARBUZ KZ', 'СУПЕРМАРКЕТ', 'SUPERMARKET', 'MINIMARKET', 'МИНИМАРКЕТ', 'ГАСТРОНОМ', 'ПРОДУКТЫ', 'ВКУСМАРТ', 'TOIMART', 'ТОЙМАРТ', '\\S*MARKET', 'МАРКЕТ', 'AIRBA FRESH'),
    'def-groceries',
  ],
];

/** Pawnshops: extending a pledge is a payment on a loan, not shopping. */
const CREDIT_KEY = word('ЛОМБАРД\\S*', 'LOMBARD\\S*', 'МИКРОКРЕДИТ\\S*');

export function lookupMerchant(key: string): { flow: Extract<Flow, 'spend' | 'credit'>; categoryId: string | null } {
  if (CREDIT_KEY.test(key)) return { flow: 'credit', categoryId: null };
  return { flow: 'spend', categoryId: MERCHANTS.find(([re]) => re.test(key))?.[1] ?? null };
}

/**
 * Turn a dictionary category into one the user has: the same id, or one with the same name. A category that
 * does not exist yet is reported as `create`. One the user has deleted stays deleted (null → they sort it).
 */
export function resolveCategory(id: string, categories: Pick<Category, 'id' | 'name' | 'type' | 'archived'>[]): { id: string | null; create?: CategorySeed } {
  const own = categories.find((c) => c.id === id);
  if (own && !own.archived && own.type === 'expense') return { id };
  const seed = categorySeed(id);
  const same = seed && categories.find((c) => !c.archived && c.type === 'expense' && c.name.trim().toLowerCase() === seed.name.toLowerCase());
  if (same) return { id: same.id };
  return own || !seed ? { id: null } : { id, create: seed };
}
