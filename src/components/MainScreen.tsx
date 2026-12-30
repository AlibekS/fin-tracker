import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Plus } from 'lucide-react';
import * as api from '../data/api';
import { useHistory, usePeriod, useSettings, useTemplates, useToday } from '../data/hooks';
import { getFirebase } from '../firebase';
import { formatMoney } from '../lib/format';
import { errorText, periodTitle } from '../lib/labels';
import {
  canBeCurrent, compareKeys, dueDateIso, nextKey, parsePeriodId, periodId, prevKey, resolveCurrentKey, summarize,
} from '../lib/periods';
import { templateExpenseId } from '../lib/sync';
import type { Expense, Template } from '../lib/types';
import { BankTab } from './BankTab';
import { BottomNav, type Tab } from './BottomNav';
import { ExpenseForm } from './ExpenseForm';
import { PaidList, UnpaidList } from './ExpenseLists';
import { Header } from './Header';
import { HistoryTab } from './HistoryTab';
import { IncomeForm } from './IncomeForm';
import { PeriodCard } from './PeriodCard';
import { TemplatesTab } from './TemplatesTab';
import { WalletTab } from './WalletTab';
import { useToast } from './Toast';
import { Spinner } from './ui';

type Dialog = { type: 'add' } | { type: 'edit'; e: Expense } | { type: 'income' } | null;

export function MainScreen({ user, onLogout }: { user: User; onLogout: () => void }) {
  const uid = user.uid;
  const toast = useToast();
  const onError = useCallback(
    (e: unknown) => {
      // Listeners still running while signing out get permission-denied: not worth an error toast.
      if (!getFirebase().auth.currentUser) return;
      toast({ message: errorText(e), tone: 'error', duration: 6000 });
    },
    [toast],
  );
  const run = useCallback((p: Promise<unknown>) => void p.catch(onError), [onError]);

  const { settings, loading: settingsLoading } = useSettings(uid, onError);
  const { templates, loading: templatesLoading } = useTemplates(uid, onError);
  const today = useToday();

  const [tab, setTab] = useState<Tab>('expenses');
  const [viewedId, setViewedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const currentKey = resolveCurrentKey(settings.currentPeriodId, today, settings);
  const currentId = periodId(currentKey);
  const key = (viewedId && parsePeriodId(viewedId)) || currentKey;
  const pid = periodId(key);
  const isCurrent = pid === currentId;

  const ps = usePeriod(uid, pid, onError);
  const history = useHistory(uid, tab === 'history', onError);

  // A period that has never been written to is shown as a live preview of the templates.
  const preview = useMemo<Expense[]>(
    () =>
      templates
        .filter((t) => t.kind === key.kind)
        .map((t) => ({
          id: templateExpenseId(t.id),
          name: t.name,
          amount: t.amount,
          icon: t.icon,
          templateId: t.id,
          custom: false,
          order: t.order,
          paid: false,
          paidAt: null,
        })),
    [templates, key.kind],
  );

  const expenses = ps.exists ? ps.expenses : preview;
  const received = ps.period?.received ?? false;
  const expectedIncome = ps.period?.income ?? settings[key.kind].income;
  // Older periods stored the received amount in `income`, hence the fallback chain.
  const income = received ? ps.period?.receivedIncome ?? expectedIncome : expectedIncome;
  // Until the money arrives the date follows the payout day from settings; on receipt it is frozen.
  const dueDate = received && ps.period?.dueDate ? ps.period.dueDate : dueDateIso(key, settings);
  const summary = summarize(income, expenses);
  const unpaid = expenses.filter((e) => !e.paid);
  const paid = expenses.filter((e) => e.paid);
  const busy = settingsLoading || templatesLoading || ps.loading;

  /**
   * Make sure the viewed period exists in Firestore before writing into it.
   * Returns false while the period is still loading, and when "does not exist" comes only from the offline
   * cache: the period may have been created on another device, and creating it again here would overwrite
   * its payments once the phone is back online.
   */
  const ensure = (): boolean => {
    if (busy) return false;
    if (ps.exists) return true;
    if (!ps.absenceConfirmed) {
      toast({ message: 'Нет связи с сервером: этот период ещё не загружен. Повторите, когда появится сеть.', tone: 'error', duration: 6000 });
      return false;
    }
    run(api.createPeriod(uid, key, settings, templates));
    return true;
  };

  // A dialog belongs to the period it was opened for: if the period changes under it
  // (another device, midnight), close it instead of saving into a different period.
  useEffect(() => setDialog(null), [pid]);

  const view = (id: string | null) => {
    setViewedId(id === currentId ? null : id);
    window.scrollTo({ top: 0 });
  };

  // ---------- period actions ----------

  const receive = () => {
    if (!ensure()) return;
    const prevCurrent = settings.currentPeriodId;
    const becomesCurrent = compareKeys(key, currentKey) > 0;
    run(api.setReceived(uid, key, settings, true, income));
    if (becomesCurrent) {
      run(api.setCurrentPeriod(uid, pid));
      setViewedId(null);
    }
    toast({
      message: `Доход получен: ${formatMoney(income)}`,
      actionLabel: 'Отменить',
      duration: 10_000,
      onAction: () => {
        run(api.setReceived(uid, key, settings, false, null));
        if (becomesCurrent) {
          run(api.setCurrentPeriod(uid, prevCurrent));
          setViewedId(pid); // stay on the period the user was looking at
        }
      },
    });
  };

  const unreceive = () => {
    if (busy) return;
    const wasIncome = income;
    run(api.setReceived(uid, key, settings, false, null));
    toast({
      message: 'Доход снова в статусе «ожидается»',
      actionLabel: 'Отменить',
      duration: 10_000,
      onAction: () => run(api.setReceived(uid, key, settings, true, wasIncome)),
    });
  };

  const setPaid = (e: Expense, value: boolean) => {
    run(api.setExpensePaid(uid, pid, e.id, value));
    toast({
      message: value ? `Оплачено: ${e.name}` : `Возвращено в расходы: ${e.name}`,
      actionLabel: 'Отменить',
      duration: 5000,
      onAction: () => run(api.setExpensePaid(uid, pid, e.id, !value)),
    });
  };

  const goNext = () => {
    run(api.setCurrentPeriod(uid, periodId(nextKey(currentKey))));
    setViewedId(null);
  };

  // ---------- template actions ----------

  // Template syncs run one after another, so quick ▲/▼ clicks can't finish out of order.
  const syncQueue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = (job: () => Promise<unknown>) => {
    const next = syncQueue.current.then(job);
    syncQueue.current = next.catch(() => {});
    return next;
  };
  const syncOpen = (next: Template[]) => run(enqueue(() => api.syncOpenPeriods(uid, next)));

  const templateActions = {
    onAdd: (v: Required<Pick<Template, 'name' | 'amount' | 'icon' | 'kind'>>) => {
      const id = api.newTemplateId(uid);
      const order = Math.max(-1, ...templates.filter((t) => t.kind === v.kind).map((t) => t.order)) + 1;
      run(api.addTemplate(uid, id, v, order));
      syncOpen([...templates, { id, order, ...v }]);
    },
    onUpdate: (t: Template, v: Required<Pick<Template, 'name' | 'amount' | 'icon' | 'kind'>>) => {
      let order = t.order;
      if (v.kind !== t.kind) order = Math.max(-1, ...templates.filter((x) => x.kind === v.kind).map((x) => x.order)) + 1;
      run(api.updateTemplate(uid, t.id, { ...v, ...(order !== t.order ? { order } : {}) }));
      syncOpen(templates.map((x) => (x.id === t.id ? { ...x, ...v, order } : x)));
    },
    onDelete: (t: Template) => {
      run(api.deleteTemplate(uid, t.id));
      syncOpen(templates.filter((x) => x.id !== t.id));
    },
    onMove: (t: Template, dir: -1 | 1) => {
      const list = templates.filter((x) => x.kind === t.kind);
      const i = list.findIndex((x) => x.id === t.id);
      const j = i + dir;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      run(api.reorderTemplates(uid, list));
      const orders = new Map(list.map((x, idx) => [x.id, idx]));
      syncOpen(templates.map((x) => (orders.has(x.id) ? { ...x, order: orders.get(x.id)! } : x)));
    },
    onSaveIncome: (kind: Template['kind'], amount: number, day: number) => run(api.savePaySettings(uid, kind, { income: amount, day })),
  };

  // Only for a received period: until then its list follows the templates by itself.
  const syncTarget =
    ps.exists && received && !busy
      ? {
          title: periodTitle(key),
          onSync: () => {
            enqueue(() => api.applyTemplatesToPeriod(uid, pid, templates)).then(
              () => toast({ message: 'Период обновлён из шаблонов' }),
              onError,
            );
          },
        }
      : null;

  // ---------- render ----------

  const showPeriod = tab === 'expenses' || tab === 'paid';
  const nav = {
    title: periodTitle(key),
    isCurrent,
    onPrev: () => view(periodId(prevKey(key))),
    onNext: () => view(periodId(nextKey(key))),
    onGoCurrent: () => view(null),
    onMakeCurrent: canBeCurrent(key, today, settings)
      ? () => {
          run(api.setCurrentPeriod(uid, pid));
          setViewedId(null);
        }
      : undefined,
  };

  return (
    <div className="min-h-screen">
      <Header user={user} onLogout={onLogout} />

      <main className="mx-auto w-full max-w-xl space-y-4 px-4 pb-40 pt-4">
        {settingsLoading || templatesLoading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <>
            {showPeriod && (
              <PeriodCard
                {...nav}
                loading={ps.loading}
                dueDate={dueDate}
                income={income}
                received={received}
                receivedAt={ps.period?.receivedAt?.toDate() ?? null}
                disabled={busy}
                summary={summary}
                onReceive={receive}
                onUnreceive={unreceive}
                onEditIncome={() => setDialog({ type: 'income' })}
              />
            )}

            {tab === 'expenses' &&
              (ps.loading ? (
                <div className="flex justify-center py-10">
                  <Spinner />
                </div>
              ) : (
                <UnpaidList
                  items={unpaid}
                  received={received}
                  allPaid={expenses.length > 0 && unpaid.length === 0}
                  isCurrent={isCurrent}
                  nextTitle={periodTitle(nextKey(key))}
                  onPay={(e) => setPaid(e, true)}
                  onOpen={(e) => setDialog({ type: 'edit', e })}
                  onGoNext={goNext}
                />
              ))}

            {tab === 'paid' && !ps.loading && (
              <PaidList items={paid} onUnpay={(e) => setPaid(e, false)} onOpen={(e) => setDialog({ type: 'edit', e })} />
            )}

            {tab === 'wallet' && (
              <WalletTab
                uid={uid}
                settings={settings}
                periodKey={key}
                isCurrent={isCurrent}
                nav={nav}
                onView={view}
                onPeriodUsed={(k) => {
                  // So the period shows up in History. Needs the network; offline it is simply skipped.
                  if (periodId(k) === pid && ps.exists) return;
                  api.createPeriodIfMissing(uid, k, settings, templates).catch(() => {});
                }}
                free={summary.free}
                received={received}
                periodLoading={ps.loading}
                today={today}
                onError={onError}
              />
            )}

            {tab === 'bank' && <BankTab uid={uid} settings={settings} today={today} onError={onError} />}

            {tab === 'templates' && <TemplatesTab templates={templates} settings={settings} syncTarget={syncTarget} {...templateActions} />}

            {tab === 'history' && (
              <HistoryTab
                periods={history.periods}
                loading={history.loading}
                settings={settings}
                currentId={currentId}
                onOpen={(id) => {
                  view(id);
                  setTab('expenses');
                }}
              />
            )}
          </>
        )}
      </main>

      {tab === 'expenses' && !busy && (
        <button
          className="fixed bottom-24 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-95 sm:right-[max(1rem,calc(50%-22.5rem))]"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
          onClick={() => setDialog({ type: 'add' })}
          aria-label="Добавить разовый расход"
          title="Добавить разовый расход"
        >
          <Plus className="h-7 w-7" />
        </button>
      )}

      <BottomNav tab={tab} onChange={setTab} badge={received ? unpaid.length : undefined} />

      {dialog?.type === 'add' && (
        <ExpenseForm
          title="Разовый расход"
          submitLabel="Добавить"
          note={`Добавится только в период «${periodTitle(key)}».`}
          onClose={() => setDialog(null)}
          onSubmit={(v) => {
            if (!ensure()) return;
            run(api.addOneOffExpense(uid, pid, { name: v.name, amount: v.amount, icon: v.icon }));
            setDialog(null);
          }}
        />
      )}

      {dialog?.type === 'edit' && (
        <ExpenseForm
          title={dialog.e.templateId ? 'Расход периода' : 'Разовый расход'}
          initial={dialog.e}
          deleteLabel="Убрать"
          note={dialog.e.templateId ? 'Изменения касаются только этого периода. Шаблон не меняется.' : undefined}
          onClose={() => setDialog(null)}
          onDelete={() => {
            if (!window.confirm(`Убрать «${dialog.e.name}» из этого периода?`)) return;
            if (!ensure()) return;
            run(api.removeExpense(uid, pid, dialog.e));
            setDialog(null);
          }}
          onSubmit={(v) => {
            if (!ensure()) return;
            run(api.updateExpense(uid, pid, dialog.e, { name: v.name, amount: v.amount, icon: v.icon }));
            setDialog(null);
          }}
        />
      )}

      {dialog?.type === 'income' && (
        <IncomeForm
          title={received ? 'Полученный доход' : 'Ожидаемый доход периода'}
          amount={income}
          note={`Только для периода «${periodTitle(key)}». Сумма по умолчанию меняется во вкладке «Шаблоны».`}
          resetLabel="Как в шаблоне"
          onReset={
            ps.period?.income != null && !received
              ? () => {
                  run(api.setPeriodIncome(uid, pid, null));
                  setDialog(null);
                }
              : undefined
          }
          onClose={() => setDialog(null)}
          onSubmit={({ amount }) => {
            if (!ensure()) return;
            run(received ? api.setReceivedIncome(uid, pid, amount) : api.setPeriodIncome(uid, pid, amount));
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
