import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Upload, X } from 'lucide-react';
import { loadSavedOps, saveImport } from '../data/bankApi';
import { readPdf } from '../data/pdf';
import { planImport, salaryDates, shiftDate } from '../lib/bank/import';
import { parseStatement } from '../lib/bank/parse';
import { buildReport } from '../lib/bank/report';
import { BANK_LABEL, type BankOp, type BankRule, type ParsedStatement } from '../lib/bank/types';
import { formatDateRange, formatIsoDate, formatMoney, formatTiyn, opsCount } from '../lib/format';
import { errorText } from '../lib/labels';
import type { Category } from '../lib/types';
import { Sheet, Spinner } from './ui';

interface LoadedFile {
  name: string;
  statement?: ParsedStatement;
  error?: string;
}

/** Without earlier imports, start from the salary at most this many days before the end of the statement. */
const RECENT_DAYS = 20;

function defaultFrom(statements: ParsedStatement[], loadedFrom: string | null): string {
  const start = statements.map((s) => s.from).sort()[0];
  if (loadedFrom) return loadedFrom > start ? loadedFrom : start;
  const end = statements.map((s) => s.to).sort().reverse()[0];
  const recent = salaryDates(statements).filter((d) => d >= shiftDate(end, -RECENT_DAYS));
  return recent[recent.length - 1] ?? start;
}

function message(e: unknown): string {
  // Saving needs the rules for bank data, and those are published by hand, separately from the site.
  if ((e as { code?: string })?.code === 'permission-denied') return 'База не принимает данные банка: опубликуйте новые правила Firestore (файл firestore.rules, см. README).';
  return e instanceof Error && !('code' in e) ? e.message : errorText(e);
}

export function ImportSheet({
  uid,
  rules,
  categories,
  ready,
  loadedFrom,
  onSaved,
  onClose,
}: {
  uid: string;
  rules: BankRule[];
  categories: Category[];
  /** Rules and categories are loaded: without them everything would look unsorted. */
  ready: boolean;
  /** First date loaded earlier: the same start is offered again. */
  loadedFrom: string | null;
  onSaved: (added: number, matched: number) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [reading, setReading] = useState(false);
  const [chosenFrom, setChosenFrom] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ key: string; ops: BankOp[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const statements = useMemo(() => files.flatMap((f) => (f.statement ? [f.statement] : [])), [files]);
  const span = statements.length
    ? { from: statements.map((s) => s.from).sort()[0], to: statements.map((s) => s.to).sort().reverse()[0] }
    : null;
  const spanKey = span && `${span.from}|${span.to}`;
  const from = chosenFrom ?? (statements.length ? defaultFrom(statements, loadedFrom) : '');
  const validFrom = /^\d{4}-\d{2}-\d{2}$/.test(from);

  const add = async (list: File[]) => {
    if (!list.length) return;
    setReading(true);
    setError(null);
    const next: LoadedFile[] = [];
    for (const f of list) {
      try {
        next.push({ name: f.name, statement: parseStatement(await readPdf(f)) });
      } catch (e) {
        next.push({ name: f.name, error: message(e) });
      }
    }
    // Picking a file again replaces it.
    setFiles((prev) => [...prev.filter((p) => !next.some((n) => n.name === p.name)), ...next]);
    setReading(false);
  };

  // What is already saved around these dates, to tell new operations from known ones.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!span || !spanKey || saved?.key === spanKey) return;
    let stale = false;
    setError(null);
    loadSavedOps(uid, span.from, span.to).then(
      (ops) => !stale && setSaved({ key: spanKey, ops }),
      (e) => !stale && setError((e as { code?: string })?.code === 'unavailable' ? 'Нет сети: не могу проверить, что уже загружено.' : message(e)),
    );
    return () => {
      stale = true;
    };
  }, [uid, spanKey, attempt]);

  const savedOps = saved?.key === spanKey ? saved?.ops : undefined;
  const plan = useMemo(
    () => (savedOps && ready && validFrom && statements.length ? planImport(statements, from, savedOps, rules, categories) : null),
    [savedOps, ready, validFrom, statements, from, rules, categories],
  );
  const report = useMemo(() => plan && buildReport(plan.add), [plan]);
  const nothing = plan && !plan.add.length && !plan.update.length;

  const save = async () => {
    if (!plan || saving) return;
    setSaving(true);
    setError(null);
    try {
      const order = Math.max(-1, ...categories.filter((c) => c.type === 'expense').map((c) => c.order)) + 1;
      await saveImport(uid, plan, order);
      onSaved(plan.add.length, plan.update.length);
    } catch (e) {
      // Part of it may be saved: read what is there again, so the next try adds only the rest.
      setSaved(null);
      setAttempt((n) => n + 1);
      setSaving(false);
      setError(`Не всё сохранилось, попробуйте ещё раз. ${message(e)}`);
    }
  };

  const dates = salaryDates(statements).slice(0, 6);

  return (
    <Sheet title="Загрузить выписку" onClose={() => !saving && onClose()}>
      <div className="space-y-4">
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          data-testid="bank-file"
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = '';
            void add(list);
          }}
        />

        {files.length > 0 && (
          <ul className="space-y-2">
            {files.map((f) => (
              <FileRow key={f.name} file={f} onRemove={() => setFiles((l) => l.filter((x) => x !== f))} />
            ))}
          </ul>
        )}

        <button className={`${files.length ? 'btn-secondary' : 'btn-primary'} w-full`} onClick={() => input.current?.click()} disabled={reading || saving}>
          {reading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
          {reading ? 'Читаю…' : files.length ? 'Добавить ещё файл' : 'Выбрать PDF'}
        </button>
        {!files.length && (
          <p className="text-sm text-slate-500">
            Подходят выписки Kaspi Gold и Halyk на русском. Лучше загрузить обе сразу: тогда переводы между своими картами не посчитаются дважды.
            Файл читается прямо на устройстве и никуда не отправляется.
          </p>
        )}

        {statements.length > 0 && (
          <div>
            <label className="label" htmlFor="bank-from">
              Загрузить с даты
            </label>
            <input id="bank-from" type="date" className="input" value={from} min={span?.from} max={span?.to} onChange={(e) => setChosenFrom(e.target.value)} />
            {dates.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                Зарплата:
                {dates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setChosenFrom(d)}
                    aria-pressed={from === d}
                    className={`rounded-lg px-2 py-1 tabular-nums transition ${from === d ? 'bg-slate-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                  >
                    {formatIsoDate(d).slice(0, 5)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {statements.length > 0 && !plan && !error && validFrom && (
          <div className="flex justify-center py-4">
            <Spinner />
          </div>
        )}

        {plan && report && (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3 text-sm">
            {nothing ? (
              <p className="text-slate-400">{plan.known ? 'Всё из этой выписки уже загружено.' : 'С этой даты операций нет.'}</p>
            ) : (
              <dl className="space-y-1.5">
                <Line label="Новых операций" value={String(plan.add.length)} />
                {plan.known > 0 && <Line label="Уже загружены, пропущу" value={String(plan.known)} />}
                <Line label="Поступления" value={`+${formatMoney(report.income / 100)}`} className="text-emerald-400" />
                <Line label="Траты" value={formatMoney(-report.expense / 100)} className="text-rose-300" />
                {report.own.count > 0 && <Line label="Между своими, не считаю" value={formatMoney(report.own.total / 100)} />}
                {plan.update.length > 0 && <Line label="Нашлись пары к загруженным" value={String(plan.update.length)} />}
                {report.ask.count > 0 && <Line label="Нужно уточнить" value={String(report.ask.count)} className="text-amber-300" />}
                {report.unsorted > 0 && <Line label="Без категории" value={String(report.unsorted)} className="text-amber-300" />}
              </dl>
            )}
            {plan.createCategories.length > 0 && (
              <p className="mt-2 border-t border-slate-800 pt-2 text-xs text-slate-500">Появятся категории: {plan.createCategories.map((c) => c.name).join(', ')}.</p>
            )}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            <span className="flex-1">{error}</span>
            {!savedOps && !saving && (
              <button className="shrink-0 font-semibold text-rose-200" onClick={() => setAttempt((n) => n + 1)}>
                Повторить
              </button>
            )}
          </div>
        )}

        {plan && !nothing && (
          <button className="btn-primary w-full" onClick={save} disabled={saving || reading}>
            {saving && <Spinner className="h-4 w-4" />}
            {saving ? 'Сохраняю…' : plan.add.length ? `Сохранить: ${opsCount(plan.add.length)}` : 'Сохранить пары'}
          </button>
        )}
      </div>
    </Sheet>
  );
}

function Line({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className={`shrink-0 font-semibold tabular-nums ${className}`}>{value}</dd>
    </div>
  );
}

function FileRow({ file, onRemove }: { file: LoadedFile; onRemove: () => void }) {
  const st = file.statement;
  const wrong = st?.checks.filter((c) => c.expected !== c.actual) ?? [];
  return (
    <li className="rounded-2xl border border-slate-800 p-3">
      <div className="flex items-start gap-3">
        <FileText className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate font-medium">{st ? `${BANK_LABEL[st.bank]} ·${st.account}` : file.name}</p>
          {st && (
            <p className="text-xs text-slate-500">
              {formatDateRange(st.from, st.to)} · {opsCount(st.ops.length)}
            </p>
          )}
          {file.error && <p className="mt-0.5 text-xs text-rose-300">{file.error}</p>}
          {st && wrong.length === 0 && st.checks.length > 0 && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Суммы сошлись с итогами банка
            </p>
          )}
          {st && (wrong.length > 0 || st.checks.length === 0) && (
            <div className="mt-1 flex items-start gap-1.5 text-xs text-amber-300">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <div>
                {wrong.length ? 'Не сошлось с итогами банка, проверьте перед сохранением:' : 'В выписке нет итогов, сверить не с чем.'}
                {wrong.map((c) => (
                  <p key={c.label}>
                    {c.label}: в выписке {formatTiyn(c.expected)}, прочитано {formatTiyn(c.actual)}
                  </p>
                ))}
              </div>
            </div>
          )}
          {!!st?.skipped && <p className="mt-1 text-xs text-slate-500">Пропущены операции по валютным счетам: {st.skipped}</p>}
        </div>
        <button className="icon-btn -mr-1 -mt-1" onClick={onRemove} aria-label={`Убрать ${file.name}`}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
