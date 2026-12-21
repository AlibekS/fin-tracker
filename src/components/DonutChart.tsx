import type { ReactNode } from 'react';

export interface DonutSlice {
  id: string;
  value: number;
  color: string;
  label: string;
}

interface Props {
  slices: DonutSlice[];
  /** Highlighted slice: the others fade. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Text in the hole. */
  children: ReactNode;
  size?: number;
}

const STROKE = 22;
/** Extra width of the selected slice; the radius leaves room for it so it is not clipped by the SVG box. */
const HIGHLIGHT = 6;
/** Surface gap between neighbouring slices, px along the ring. */
const GAP = 2;
/** A non-empty slice never shrinks below this (a tiny share must not vanish into the gap). */
const MIN_ARC = 2;

/** Ring of category shares. Tap a slice to select it (tap again to clear); hover previews on desktop. */
export function DonutChart({ slices, selectedId, onSelect, children, size = 208 }: Props) {
  const r = (size - STROKE - HIGHLIGHT) / 2;
  const c = 2 * Math.PI * r;
  const total = slices.reduce((s, x) => s + x.value, 0);
  const gap = slices.length > 1 ? GAP : 0;

  let offset = 0;
  const arcs = slices.map((s) => {
    const len = total > 0 ? (s.value / total) * c : 0;
    const arc = { ...s, start: offset, len };
    offset += len;
    return arc;
  });

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label="Доли категорий">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e293b" strokeWidth={STROKE} />
        {arcs.map((a) => {
          if (a.value <= 0) return null;
          const visible = Math.max(a.len - gap, MIN_ARC);
          const dim = selectedId !== null && selectedId !== a.id;
          return (
            <circle
              key={a.id}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={selectedId === a.id ? STROKE + HIGHLIGHT : STROKE}
              strokeDasharray={`${visible} ${c - visible}`}
              strokeDashoffset={-(a.start + gap / 2)}
              className="cursor-pointer transition-[stroke-width,opacity] duration-150"
              opacity={dim ? 0.3 : 1}
              onClick={() => onSelect(selectedId === a.id ? null : a.id)}
            >
              <title>{a.label}</title>
            </circle>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">{children}</div>
    </div>
  );
}
