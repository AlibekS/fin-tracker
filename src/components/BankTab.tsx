import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, HelpCircle, Landmark, ListChecks, ReceiptText, Settings2, Tags, Upload } from 'lucide-react';
import * as api from '../data/api';
import * as bank from '../data/bankApi';
import { useBankBounds, useBankOps, useBankRules, useSalaries } from '../data/bankHooks';
import { useCategories, useSeedCategories } from '../data/hooks';
import { FLOW_LABEL } from '../lib/bank/classify';
import { breakdown, buildReport, flowGroup, groupOf, monthRange, salaryRanges, type DateRange } from '../lib/bank/report';
import type { BankOp } from '../lib/bank/types';
import { formatDateRange, formatMoney, formatNumber, formatTiyn, opsCount, percent, plural } from '../lib/format';
import { NEUTRAL_COLOR, OTHER_SLICE, categoryColor, dayLabel, foldSlices, groupByDate, highlightedSlice, sliceId } from '../lib/spending';
import type { Settings, TxType } from '../lib/types';
import { ImportSheet } from './BankImport';
import { AskSheet, OpRow, OpSheet, RulesSheet, SortSheet, groupMerchants, groupView, type MerchantGroup } from './BankSheets';
import { CategoryIcon, TypeSwitch } from './CategoryForms';
import { DonutChart, type DonutSlice } from './DonutChart';
import { useToast } from './Toast';
import { EmptyState, Spinner } from './ui';

type Mode = 'salary' | 'month' | 'dates';
const MODE_LABEL: Record<Mode, string> = { salary: 'От зарплаты', month: 'Месяц', dates: 'Даты' };

/** Rows of the operations list shown at once: half a year is many hundreds. */
const PAGE = 100;

/** Bank statements: what came in and went out by the bank's data. Independent of the wallet and the periods. */
export function BankTab({ uid, settings, today, onError }: { uid: string; settings: Settings; today: string; onError: (e: unknown) => void }) {
  const toast = useToast();
  const run = useCallback((p: Promise<unknown>) => void p.catch(onError), [onError]);

  const cats = useCategories(uid, onError);
  const { categories } = cats;
  useSeedCategories(uid, settings.categoriesSeeded, cats, onError);
  const { rules, loading: rulesLoading } = useBankRules(uid, onError);
  const { bounds, loading: boundsLoading } = useBankBounds(uid, onError);
  const { ops: salaries, loading: salariesLoading } = useSalaries(uid, onError);

  const [mode, setMode] = useState<Mode>('salary');
  /** Steps back from the latest salary period / month. */
  const [back, setBack] = useState(0);
  const [dates, setDates] = useState<DateRange | null>(null);
  const [chartType, setChartType] = useState<TxType>('expense');
  const [selected, setSelected] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [list, setList] = useState<'import' | 'ask' | 'sort' | 'rules' | null>(null);
  const [opened, setOpened] = useState<{ op: BankOp; group?: MerchantGroup } | null>(null);

  const periods = useMemo(() => (bounds ? salaryRanges(salaries, bounds.to) : []), [salaries, bounds?.to]);
  // Without a single salary in the data there is nothing to count periods from.
  const activeMode = mode === 'salary' && !periods.length ? 'month' : mode;
  const range = useMemo<DateRange | null>(() => {
    if (!bounds || salariesLoading) return null;
    if (activeMode === 'salary') return periods[Math.max(0, periods.length - 1 - back)];
    if (activeMode === 'month') return monthRange(bounds.to, -back);
    return dates ?? bounds;
  }, [bounds?.from, bounds?.to, salariesLoading, activeMode, periods, back, dates]);
  const validRange = range && range.from <= range.to ? range : null;
  const rangeKey = validRange && `${validRange.from}|${validRange.to}`;
  const canPrev = !!range && !!bounds && (activeMode === 'salary' ? back < periods.length - 1 : range.from > bounds.from);

  const { ops, loading: opsLoading } = useBankOps(uid, validRange, onError);

  useEffect(() => setSelected(null), [rangeKey, chartType]);
  useEffect(() => setShown(PAGE), [rangeKey]);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const report = useMemo(() => buildReport(ops), [ops]);
  const lines = useMemo(() => breakdown(report), [report]);
  const asks = useMemo(() => ops.filter((o) => o.flow === 'ask'), [ops]);
  const merchants = useMemo(() => groupMerchants(ops), [ops]);

  // ---------- actions ----------

  const createCategory = (v: { name: string; icon: string; color: number }) => {
    const id = api.newCategoryId(uid);
    const order = Math.max(-1, ...categories.filter((c) => c.type === 'expense').map((c) => c.order)) + 1;
    run(api.addCategory(uid, id, { ...v, type: 'expense' }, order));
    return id;
  };

  const saveUse = (op: BankOp, use: bank.OpUse, rule: { amount: number | null } | null) => {
    setOpened(null);
    // Not awaited: offline the write is queued, and the rule below already sees it.
    run(bank.setOpUse(uid, op, use, !rule));
    if (!rule) return;
    run(
      bank.saveRule(uid, { key: op.key, direction: op.amount < 0 ? 'out' : 'in', amount: rule.amount, ...use }, rules).then(({ count, done }) => {
        toast({ message: `Правило сохранено${count > 1 ? `, применено к ${count} ${plural(count, 'операции', 'операциям', 'операциям')}` : ''}` });
        return done;
      }),
    );
  };

  const deleteRange = () => {
    if (!validRange) return;
    if (!window.confirm(`Удалить загруженные операции за ${formatDateRange(validRange.from, validRange.to)}? Ваши правки в них пропадут, выписку можно загрузить заново.`)) return;
    setList(null);
    run(bank.deleteOps(uid, validRange.from, validRange.to).then((n) => toast({ message: `Удалено: ${opsCount(n)}` })));
  };

  // ---------- render ----------

  const sheets = (
    <>
      {list === 'import' && (
        <ImportSheet
          uid={uid}
          rules={rules}
          categories={categories}
          ready={!rulesLoading && cats.synced && settings.categoriesSeeded}
          loadedFrom={bounds?.from ?? null}
          onClose={() => setList(null)}
          onSaved={(added, matched) => {
            setList(null);
            setBack(0);
            setDates(null);
            toast({ message: added ? `Загружено: ${opsCount(added)}` : `Найдено пар: ${matched}` });
          }}
        />
      )}
      {list === 'ask' && <AskSheet ops={asks} rules={rules} categories={byId} onOpen={(op) => setOpened({ op })} onClose={() => setList(null)} />}
      {list === 'sort' && <SortSheet groups={merchants} onOpen={(group) => setOpened({ op: group.op, group })} onClose={() => setList(null)} />}
      {list === 'rules' && (
        <RulesSheet
          rules={rules}
          categories={byId}
          range={validRange}
          count={ops.length}
          onDeleteRule={(r) => run(bank.deleteRule(uid, r.id))}
          onDeleteOps={deleteRange}
          onClose={() => setList(null)}
        />
      )}
      {opened && (
        <OpSheet
          key={opened.op.id}
          op={opened.op}
          similar={opened.group && opened.group.count > 1 ? opened.group : undefined}
          pair={ops.find((o) => o.id === opened.op.pairId) ?? null}
          rules={rules}
          categories={categories}
          onCreateCategory={createCategory}
          onClose={() => setOpened(null)}
          onSave={(use, rule) => saveUse(opened.op, use, rule)}
        />
      )}
    </>
  );

  if (boundsLoading || cats.loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (!bounds) {
    return (
      <>
        <section className="card pb-5">
          <EmptyState
            icon={<Landmark className="h-6 w-6" />}
            title="Выписок пока нет"
            text="Загрузите PDF из Kaspi и Halyk — здесь появятся поступления и траты по данным банка. На «Можно потратить» они не влияют."
          />
          <div className="px-5">
            <button className="btn-primary w-full" onClick={() => setList('import')}>
              <Upload className="h-4 w-4" />
              Загрузить выписку
            </button>
          </div>
        </section>
        {sheets}
      </>
    );
  }

  const isExpense = chartType === 'expense';
  const items = isExpense ? report.expenseItems : report.incomeItems;
  const total = isExpense ? report.expense : report.income;
  const folded = foldSlices(items.filter((i) => i.total > 0), 8);
  const view = (id: string) => groupView(id, byId);
  const colorOf = (id: string) => {
    const c = view(id).category;
    return c ? categoryColor(c.color) : NEUTRAL_COLOR;
  };
  const slices: DonutSlice[] = folded.map((s) => ({
    id: sliceId(s),
    value: s.total,
    color: s.categoryId ? colorOf(s.categoryId) : NEUTRAL_COLOR,
    label: `${s.categoryId ? view(s.categoryId).name : 'Остальные'}: ${formatMoney(s.total / 100)} (${percent(s.share)})`,
  }));
  const picked =
    selected === OTHER_SLICE
      ? folded.find((s) => s.categoryId === null)
      : items.find((i) => i.categoryId === selected);
  const feeGroup = flowGroup('fee');
  /** Operations behind a report line. Fees are charged inside transfers, so those are listed too. */
  const opsOf = (id: string) => ops.filter((o) => groupOf(o) === id || (id === feeGroup && o.fee > 0));
  const diff = report.income - report.expense;
  const visible = ops.slice(0, shown);

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-2 py-2">
          <button className="icon-btn" onClick={() => setBack(back + 1)} disabled={activeMode === 'dates' || !canPrev} aria-label="Раньше">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 text-center">
            <div className="truncate font-semibold">{range ? formatDateRange(range.from, range.to) : '…'}</div>
            <div className="text-xs text-slate-500">по данным банка</div>
          </div>
          <button className="icon-btn" onClick={() => setBack(Math.max(0, back - 1))} disabled={activeMode === 'dates' || back === 0} aria-label="Позже">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {opsLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-px bg-slate-800">
              <Side title="Поступления" total={`+${formatMoney(report.income / 100)}`} className="text-emerald-400" lines={lines.income} />
              <Side title="Траты" total={formatMoney(-report.expense / 100)} className="text-rose-300" lines={lines.expense} />
            </div>
            <div className="space-y-1 border-t border-slate-800 px-4 py-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">Разница</span>
                <span className={`font-semibold tabular-nums ${diff < 0 ? 'text-rose-300' : ''}`}>
                  {diff > 0 ? '+' : ''}
                  {formatMoney(diff / 100)}
                </span>
              </div>
              {report.own.count > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    {FLOW_LABEL.own}, не считается
                  </span>
                  <span className="tabular-nums">{formatMoney(report.own.total / 100)}</span>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {!opsLoading && report.ask.count > 0 && (
        <Attention
          icon={<HelpCircle className="h-5 w-5" />}
          title={`Уточнить: ${opsCount(report.ask.count)}`}
          text={`${[report.ask.in ? `+${formatMoney(report.ask.in / 100)}` : '', report.ask.out ? formatMoney(-report.ask.out / 100) : ''].filter(Boolean).join(' и ')} пока не входят в итоги`}
          onClick={() => setList('ask')}
        />
      )}
      {!opsLoading && merchants.length > 0 && (
        <Attention
          icon={<Tags className="h-5 w-5" />}
          title={`Разобрать: ${merchants.length} ${plural(merchants.length, 'продавец', 'продавца', 'продавцов')}`}
          text="Выберите категорию один раз, дальше приложение запомнит"
          onClick={() => setList('sort')}
        />
      )}

      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900 p-1">
        {(['salary', 'month', 'dates'] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setBack(0);
            }}
            disabled={m === 'salary' && !periods.length}
            aria-pressed={activeMode === m}
            className={`rounded-xl py-2 text-sm font-semibold transition disabled:opacity-40 ${activeMode === m ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      {activeMode === 'dates' && range && (
        <div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" className="input" aria-label="С даты" value={range.from} onChange={(e) => e.target.value && setDates({ from: e.target.value, to: range.to })} />
            <input type="date" className="input" aria-label="По дату" value={range.to} onChange={(e) => e.target.value && setDates({ from: range.from, to: e.target.value })} />
          </div>
          {!validRange && <p className="mt-1.5 text-xs text-rose-300">Первая дата должна быть не позже второй.</p>}
        </div>
      )}

      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 font-semibold">Аналитика</h2>
          <TypeSwitch value={chartType} onChange={setChartType} className="w-48 shrink-0 bg-slate-950" />
        </div>
        {opsLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-6 w-6" />} title={isExpense ? 'Трат нет' : 'Поступлений нет'} text="За выбранные даты в выписках ничего не нашлось." />
        ) : (
          <>
            <DonutChart slices={slices} selectedId={highlightedSlice(selected, folded)} onSelect={setSelected}>
              <span className="max-w-full truncate text-xs text-slate-400">
                {picked ? (picked.categoryId ? view(picked.categoryId).name : 'Остальные') : isExpense ? 'Потрачено' : 'Поступило'}
              </span>
              <span className="text-xl font-bold tabular-nums">{formatMoney((picked?.total ?? total) / 100)}</span>
              {picked && (
                <span className="text-xs text-slate-400">
                  {percent(picked.share)} · {opsCount(picked.count)}
                </span>
              )}
            </DonutChart>
            <ul className="mt-4 space-y-1">
              {items.map((x) => {
                const g = view(x.categoryId);
                const open = selected === x.categoryId;
                return (
                  <li key={x.categoryId} className={`rounded-xl ${open ? 'bg-slate-800/50' : ''}`}>
                    <button
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-800/40"
                      onClick={() => setSelected(open ? null : x.categoryId)}
                      aria-expanded={open}
                    >
                      <CategoryIcon category={g.category} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {g.name}
                            <span className="ml-1.5 text-xs font-normal text-slate-500">{x.count}</span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(x.total / 100)}</span>
                          <span className="w-9 shrink-0 text-right text-xs tabular-nums text-slate-400">{percent(x.share)}</span>
                        </span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-800">
                          <span className="block h-full rounded-full" style={{ width: `${x.share * 100}%`, backgroundColor: colorOf(x.categoryId) }} />
                        </span>
                      </span>
                    </button>
                    {open && (
                      <ul className="divide-y divide-slate-800/70 pb-1">
                        {opsOf(x.categoryId).map((o) => (
                          <li key={o.id}>
                            <OpRow
                              op={o}
                              categories={byId}
                              onOpen={() => setOpened({ op: o })}
                              subtitle={`${dayLabel(o.date, today)}${x.categoryId === feeGroup && o.fee ? ` · комиссия ${formatTiyn(o.fee)}` : ''}`}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-slate-300">Операции{ops.length ? ` · ${ops.length}` : ''}</h2>
          <button className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200" onClick={() => setList('rules')}>
            <Settings2 className="h-3.5 w-3.5" />
            Мои правила
          </button>
        </div>
        {!opsLoading && (
          <div className="space-y-3">
            {ops.length === 0 && (
              <div className="card">
                <EmptyState icon={<ListChecks className="h-6 w-6" />} title="Операций нет" />
              </div>
            )}
            {groupByDate(visible).map((g) => (
              <div key={g.date} className="card overflow-hidden">
                <div className="border-b border-slate-800 px-3 py-2 text-xs font-medium text-slate-400">{dayLabel(g.date, today)}</div>
                <ul className="divide-y divide-slate-800">
                  {g.items.map((o) => (
                    <li key={o.id}>
                      <OpRow op={o} categories={byId} onOpen={() => setOpened({ op: o })} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {ops.length > shown && (
              <button className="btn-secondary w-full" onClick={() => setShown(shown + PAGE)}>
                Показать ещё {Math.min(PAGE, ops.length - shown)}
              </button>
            )}
          </div>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-20 z-30 mx-auto flex max-w-xl px-4" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
        <button
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-sky-400 bg-slate-950/90 font-semibold text-sky-300 shadow-lg backdrop-blur transition hover:bg-sky-400/10 active:scale-95"
          onClick={() => setList('import')}
        >
          <Upload className="h-5 w-5" />
          Загрузить выписку
        </button>
      </div>
      {sheets}
    </div>
  );
}

function Side({ title, total, className, lines }: { title: string; total: string; className: string; lines: [string, number][] }) {
  return (
    <div className="min-w-0 bg-slate-900 p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{title}</div>
      <div className={`mt-0.5 truncate text-lg font-bold tabular-nums ${className}`}>{total}</div>
      <dl className="mt-1.5 space-y-0.5 text-xs">
        {lines.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="min-w-0 text-slate-500">{label}</dt>
            <dd className="shrink-0 tabular-nums text-slate-300">{formatNumber(value / 100)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Attention({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button className="flex w-full items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-left transition hover:bg-amber-400/10" onClick={onClick}>
      <span className="text-amber-300">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-slate-400">{text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
    </button>
  );
}
