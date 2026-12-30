import { useEffect, useRef, useState } from 'react';
import { onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { DEFAULT_SETTINGS, type Category, type Expense, type Period, type Settings, type Template, type Transaction } from '../lib/types';
import { rangeFilterKey, sortTransactions, type RangeFilter } from '../lib/spending';
import { sortExpenses } from '../lib/periods';
import { toCategory, toExpense, toPeriod, toSettings, toTemplate, toTransaction } from './convert';
import { categoriesCol, expensesCol, periodRef, settingsRef, templatesCol, transactionsCol } from './refs';
import { historyQuery, markCategoriesSeeded, seedCategories } from './api';

type OnError = (e: Error) => void;

export function useSettings(uid: string, onError: OnError) {
  const [state, setState] = useState<{ settings: Settings; loading: boolean }>({ settings: DEFAULT_SETTINGS, loading: true });
  useEffect(
    () =>
      onSnapshot(
        settingsRef(uid),
        (s) => setState({ settings: s.exists() ? toSettings(s) : DEFAULT_SETTINGS, loading: false }),
        (e) => {
          setState((p) => ({ ...p, loading: false }));
          onError(e);
        },
      ),
    [uid],
  );
  return state;
}

export function useTemplates(uid: string, onError: OnError) {
  const [state, setState] = useState<{ templates: Template[]; loading: boolean }>({ templates: [], loading: true });
  useEffect(
    () =>
      onSnapshot(
        query(templatesCol(uid), orderBy('order')),
        (s) => setState({ templates: s.docs.map(toTemplate), loading: false }),
        (e) => {
          setState((p) => ({ ...p, loading: false }));
          onError(e);
        },
      ),
    [uid],
  );
  return state;
}

export interface PeriodState {
  /** null while loading or if the period has not been created yet. */
  period: Period | null;
  exists: boolean;
  /**
   * "Does not exist" was confirmed by the server, not just read from the offline cache.
   * Creating a period from a stale "does not exist" would overwrite one made on another device.
   */
  absenceConfirmed: boolean;
  expenses: Expense[];
  loading: boolean;
}

export function usePeriod(uid: string, pid: string, onError: OnError): PeriodState {
  const [period, setPeriod] = useState<{ pid: string; period: Period | null; exists: boolean; fromCache: boolean } | null>(null);
  const [expenses, setExpenses] = useState<{ pid: string; list: Expense[] } | null>(null);

  useEffect(() => {
    const unsubPeriod = onSnapshot(
      periodRef(uid, pid),
      { includeMetadataChanges: true },
      (s) => setPeriod({ pid, period: s.exists() ? toPeriod(s) : null, exists: s.exists(), fromCache: s.metadata.fromCache }),
      onError,
    );
    const unsubExpenses = onSnapshot(
      expensesCol(uid, pid),
      (s) => setExpenses({ pid, list: sortExpenses(s.docs.map(toExpense)) }),
      onError,
    );
    return () => {
      unsubPeriod();
      unsubExpenses();
    };
  }, [uid, pid]);

  const fresh = period?.pid === pid && expenses?.pid === pid;
  return {
    period: fresh ? period.period : null,
    exists: fresh ? period.exists : false,
    absenceConfirmed: fresh ? !period.exists && !period.fromCache : false,
    expenses: fresh ? expenses.list : [],
    loading: !fresh,
  };
}

export function useHistory(uid: string, enabled: boolean, onError: OnError) {
  const [state, setState] = useState<{ periods: Period[]; loading: boolean }>({ periods: [], loading: true });
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      historyQuery(uid),
      (s) => setState({ periods: s.docs.map(toPeriod), loading: false }),
      (e) => {
        setState((p) => ({ ...p, loading: false }));
        onError(e);
      },
    );
  }, [uid, enabled]);
  return state;
}

export function useCategories(uid: string, onError: OnError) {
  const [state, setState] = useState<{ categories: Category[]; loading: boolean; synced: boolean }>({ categories: [], loading: true, synced: false });
  useEffect(
    () =>
      onSnapshot(
        categoriesCol(uid),
        { includeMetadataChanges: true },
        (s) =>
          setState({
            categories: s.docs.map(toCategory).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru')),
            loading: false,
            // Confirmed by the server, not just the offline cache.
            synced: !s.metadata.fromCache,
          }),
        (e) => {
          setState((p) => ({ ...p, loading: false }));
          onError(e);
        },
      ),
    [uid],
  );
  return state;
}

/**
 * Default categories, once per user, decided on server data only (a fresh device never seeds twice).
 * Seed when none of the defaults exist yet, even if the user already made own categories offline;
 * defaults have fixed ids, so seeding never touches the user's own ones. Retried after a failure.
 */
export function useSeedCategories(uid: string, seeded: boolean, { categories, synced }: { categories: Category[]; synced: boolean }, onError: OnError) {
  const seeding = useRef(false);
  useEffect(() => {
    if (seeded || !synced || seeding.current) return;
    seeding.current = true;
    const hasDefaults = categories.some((c) => c.id.startsWith('def-'));
    (hasDefaults ? markCategoriesSeeded(uid) : seedCategories(uid)).catch((e) => {
      seeding.current = false;
      onError(e);
    });
  }, [seeded, synced]);
}

/** Wallet operations of one period, or of every period whose id starts with a prefix (month / year). */
export function useTransactions(uid: string, filter: RangeFilter, onError: OnError) {
  const fkey = rangeFilterKey(filter);
  const [state, setState] = useState<{ fkey: string; list: Transaction[] } | null>(null);
  useEffect(() => {
    const q =
      'periodId' in filter
        ? query(transactionsCol(uid), where('periodId', '==', filter.periodId))
        : query(transactionsCol(uid), where('periodId', '>=', filter.prefix), where('periodId', '<=', `${filter.prefix}\uf8ff`));
    return onSnapshot(
      q,
      (s) => setState({ fkey, list: sortTransactions(s.docs.map(toTransaction)) }),
      (e) => {
        setState({ fkey, list: [] });
        onError(e);
      },
    );
  }, [uid, fkey]);
  const fresh = state?.fkey === fkey;
  return { transactions: fresh ? state.list : [], loading: !fresh };
}

/** Today's local date as YYYY-MM-DD; refreshes when the day changes or the app comes back to focus. */
export function useToday(): string {
  const get = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [today, setToday] = useState(get);
  useEffect(() => {
    const tick = () => setToday(get());
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return today;
}
