import { Archive, ChartPie, Landmark, CheckCheck, Layers, ListChecks } from 'lucide-react';

export type Tab = 'expenses' | 'paid' | 'wallet' | 'bank' | 'templates' | 'history';

const ITEMS: { id: Tab; label: string; Icon: typeof ListChecks }[] = [
  { id: 'expenses', label: 'Расходы', Icon: ListChecks },
  { id: 'paid', label: 'Оплачено', Icon: CheckCheck },
  { id: 'wallet', label: 'Кошелёк', Icon: ChartPie },
  { id: 'bank', label: 'Банк', Icon: Landmark },
  { id: 'templates', label: 'Шаблоны', Icon: Layers },
  { id: 'history', label: 'История', Icon: Archive },
];

export function BottomNav({ tab, onChange, badge }: { tab: Tab; onChange: (t: Tab) => void; badge?: number }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto grid max-w-xl grid-cols-6">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium min-[400px]:text-[11px] transition ${
                active ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <Icon className="h-5 w-5" />
              {label}
              {id === 'expenses' && !!badge && (
                <span className="absolute left-1/2 top-1.5 ml-2 min-w-[18px] rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-[18px] text-slate-950">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
