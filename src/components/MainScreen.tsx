import { useCallback, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Plus } from 'lucide-react';
import * as api from '../data/api';
import { useHistory, usePeriod, useSettings, useTemplates, useToday } from '../data/hooks';
import { formatMoney } from '../lib/format';
import { errorText, periodTitle } from '../lib/labels';
import {
  compareKeys, dueDateIso, nextKey, parsePeriodId, periodId, prevKey, resolveCurrentKey, summarize,
} from '../lib/periods';
import { templateExpenseId } from '../lib/sync';
import type { Expense, Template } from '../lib/types';
import { BottomNav, type Tab } from './BottomNav';
import { ExpenseForm } from './ExpenseForm';
import { PaidList, UnpaidList } from './ExpenseLists';
import { Header } from './Header';
import { HistoryTab } from './HistoryTab';
import { IncomeForm } from './IncomeForm';
import { PeriodCard } from './PeriodCard';
import { TemplatesTab } from './TemplatesTab';
import { useToast } from './Toast';
import { Spinner } from './ui';

type Dialog = { type: 'add' } | { type: 'edit'; e: Expense } | { type: 'income' } | null;

export function MainScreen({ user, onLogout }: { user: User; onLogout: () => void }) {
  const uid = user.uid;
  const toast = useToast();
  const onError = useCallback((e: unknown) => toast({ message: errorText(e), tone: 'error', duration: 6000 }), [toast]);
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
  const income = ps.period?.income ?? settings[key.kind].income;
  const dueDate = ps.period?.dueDate || dueDateIso(key, settings);
  const summary = summarize(income, expenses);
  const unpaid = expenses.filter((e) => !e.paid);
  const paid = expenses.filter((e) => e.paid);
  const busy = settingsLoading || templatesLoading || ps.loading;

  /** Make sure the viewed period exists in Firestore before writing into it. */
  const ensure = () => {
    if (!ps.exists) run(api.createPeriod(uid, key, settings, templates));
  };

  const view = (id: string | null) => {
    setViewedId(id === currentId ? null : id);
    window.scrollTo({ top: 0 });
  };

  // ---------- period actions ----------

  const receive = () => {
    ensure();
    const prevIncome = ps.period?.income ?? null;
    const prevCurrent = settings.currentPeriodId;
    const becomesCurrent = compareKeys(key, currentKey) > 0;
    run(api.setReceived(uid, pid, true, income));
    if (becomesCurrent) {
      run(api.setCurrentPeriod(uid, pid));
      setViewedId(null);
    }
    toast({
      message: `Доход получен: ${formatMoney(income)}`,
      actionLabel: 'Отменить',
      duration: 10_000,
      onAction: () => {
        run(api.setReceived(uid, pid, false, prevIncome));
        if (becomesCurrent) run(api.setCurrentPeriod(uid, prevCurrent));
      },
    });
  };

  const unreceive = () => {
    const keepIncome = ps.period?.income ?? null;
    run(api.setReceived(uid, pid, false, keepIncome));
    toast({
      message: 'Доход снова в статусе «ожидается»',
      actionLabel: 'Отменить',
      duration: 10_000,
      onAction: () => run(api.setReceived(uid, pid, true, keepIncome ?? income)),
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

  const syncOpen = (next: Template[]) => run(api.syncOpenPeriods(uid, next));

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

  const syncTarget =
    ps.exists && received
      ? {
          title: periodTitle(key),
          onSync: () => {
            run(api.syncPeriodWithTemplates(uid, pid, templates, ps.expenses, ps.period?.removedTemplateIds ?? []));
            toast({ message: 'Период обновлён из шаблонов' });
          },
        }
      : null;

  // ---------- render ----------

  const showPeriod = tab === 'expenses' || tab === 'paid';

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
                title={periodTitle(key)}
                dueDate={dueDate}
                income={income}
                received={received}
                receivedAt={ps.period?.receivedAt?.toDate() ?? null}
                isCurrent={isCurrent}
                disabled={busy}
                summary={summary}
                onPrev={() => view(periodId(prevKey(key)))}
                onNext={() => view(periodId(nextKey(key)))}
                onGoCurrent={() => view(null)}
                onMakeCurrent={() => {
                  run(api.setCurrentPeriod(uid, pid));
                  setViewedId(null);
                }}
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
                  allPaid={received && expenses.length > 0 && unpaid.length === 0}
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
            ensure();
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
            ensure();
            run(api.removeExpense(uid, pid, dialog.e));
            setDialog(null);
          }}
          onSubmit={(v) => {
            ensure();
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
            ensure();
            run(api.setPeriodIncome(uid, pid, amount));
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
