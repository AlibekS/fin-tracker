import { Archive, ChevronRight } from 'lucide-react';
import { formatIsoDate, formatMoney } from '../lib/format';
import { periodTitle } from '../lib/labels';
import { parsePeriodId } from '../lib/periods';
import type { Period, Settings } from '../lib/types';
import { EmptyState, Spinner } from './ui';

interface Props {
  periods: Period[];
  loading: boolean;
  settings: Settings;
  currentId: string;
  onOpen: (pid: string) => void;
}

export function HistoryTab({ periods, loading, settings, currentId, onOpen }: Props) {
  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (!periods.length) {
    return (
      <div className="card">
        <EmptyState icon={<Archive className="h-6 w-6" />} title="История пуста" text="Периоды появятся здесь, как только вы начнёте отмечать доход и расходы." />
      </div>
    );
  }
  return (
    <ul className="card divide-y divide-slate-800">
      {periods.map((p) => {
        const key = parsePeriodId(p.id);
        if (!key) return null;
        const income = p.income ?? settings[p.kind].income;
        return (
          <li key={p.id}>
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-800/40" onClick={() => onOpen(p.id)}>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium">{periodTitle(key)}</span>
                  {p.id === currentId && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">текущий</span>
                  )}
                </span>
                <span className="block text-xs text-slate-500">
                  до {formatIsoDate(p.dueDate)} · {p.received ? 'получен' : 'ожидается'} · {formatMoney(income)}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
