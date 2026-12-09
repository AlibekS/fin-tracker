import { useEffect, useState } from 'react';
import { onSnapshot, orderBy, query } from 'firebase/firestore';
import { DEFAULT_SETTINGS, type Expense, type Period, type Settings, type Template } from '../lib/types';
import { sortExpenses } from '../lib/periods';
import { toExpense, toPeriod, toSettings, toTemplate } from './convert';
import { expensesCol, periodRef, settingsRef, templatesCol } from './refs';
import { historyQuery } from './api';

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
  expenses: Expense[];
  loading: boolean;
}

export function usePeriod(uid: string, pid: string, onError: OnError): PeriodState {
  const [period, setPeriod] = useState<{ pid: string; period: Period | null; exists: boolean } | null>(null);
  const [expenses, setExpenses] = useState<{ pid: string; list: Expense[] } | null>(null);

  useEffect(() => {
    const unsubPeriod = onSnapshot(
      periodRef(uid, pid),
      (s) => setPeriod({ pid, period: s.exists() ? toPeriod(s) : null, exists: s.exists() }),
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
