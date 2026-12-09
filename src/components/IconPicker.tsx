import { ICONS } from '../lib/icons';

export function IconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  return (
    <div className="grid max-h-44 grid-cols-7 gap-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-2">
      {Object.entries(ICONS).map(([key, Icon]) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-label={key}
            aria-pressed={active}
            className={`flex aspect-square items-center justify-center rounded-lg transition ${
              active ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Icon className="h-5 w-5" />
          </button>
        );
      })}
    </div>
  );
}
