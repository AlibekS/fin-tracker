import { useEffect, useState } from 'react';
import { limit, onSnapshot, orderBy, query, where, type Query } from 'firebase/firestore';
import type { BankOp, BankRule } from '../lib/bank/types';
import { toBankOp, toBankRule } from './convert';
import { bankOpsCol, bankRulesCol } from './refs';

type OnError = (e: Error) => void;

/** Operations of a query; `key` tells one query from another. null key → not subscribed. */
function useOps(key: string | null, build: () => Query, onError: OnError) {
  const [state, setState] = useState<{ key: string; list: BankOp[] } | null>(null);
  useEffect(() => {
    if (key === null) return;
    return onSnapshot(
      build(),
      (s) => setState({ key, list: s.docs.map(toBankOp) }),
      (e) => {
        setState({ key, list: [] });
        onError(e);
      },
    );
  }, [key]);
  const fresh = key !== null && state?.key === key;
  return { ops: fresh ? state.list : [], loading: !fresh };
}

/** Newest first. */
export function useBankOps(uid: string, range: { from: string; to: string } | null, onError: OnError) {
  return useOps(
    range && `${uid}|${range.from}|${range.to}`,
    () => query(bankOpsCol(uid), where('date', '>=', range!.from), where('date', '<=', range!.to), orderBy('date', 'desc')),
    onError,
  );
}

/** Every salary: they split the time into "from salary to salary". */
export function useSalaries(uid: string, onError: OnError) {
  return useOps(`${uid}|salary`, () => query(bankOpsCol(uid), where('flow', '==', 'salary')), onError);
}

/** First and last loaded dates; null when nothing is loaded. */
export function useBankBounds(uid: string, onError: OnError) {
  const first = useOps(`${uid}|first`, () => query(bankOpsCol(uid), orderBy('date', 'asc'), limit(1)), onError);
  const last = useOps(`${uid}|last`, () => query(bankOpsCol(uid), orderBy('date', 'desc'), limit(1)), onError);
  const loading = first.loading || last.loading;
  const [from, to] = [first.ops[0]?.date, last.ops[0]?.date];
  return { bounds: from && to ? { from, to } : null, loading };
}

export function useBankRules(uid: string, onError: OnError) {
  const [state, setState] = useState<{ rules: BankRule[]; loading: boolean }>({ rules: [], loading: true });
  useEffect(
    () =>
      onSnapshot(
        bankRulesCol(uid),
        (s) => setState({ rules: s.docs.map(toBankRule).sort((a, b) => a.key.localeCompare(b.key, 'ru')), loading: false }),
        (e) => {
          setState((p) => ({ ...p, loading: false }));
          onError(e);
        },
      ),
    [uid],
  );
  return state;
}
