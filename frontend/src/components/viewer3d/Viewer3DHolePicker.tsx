import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { SceneHoleMeta, SceneLithoPaletteItem } from '../../types/geomechanics';

interface Props {
  open: boolean;
  holes: SceneHoleMeta[];
  lithoPalette: SceneLithoPaletteItem[];
  selectedHole: string;
  onSelectHole: (holeId: string) => void;
  onClose: () => void;
}

function getContrastText(hexColor: string): string {
  const clean = hexColor.replace('#', '').trim();
  if (clean.length !== 6) return '#0F172A';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.52 ? '#0F172A' : '#FFFFFF';
}

export default function Viewer3DHolePicker({
  open,
  holes,
  lithoPalette,
  selectedHole,
  onSelectHole,
  onClose,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'tests' | 'litho'>('all');
  const [focusIdx, setFocusIdx] = useState(-1);

  const paletteMap = useMemo(() => {
    const m = new Map<string, SceneLithoPaletteItem>();
    for (const lp of lithoPalette) {
      if (lp.code) m.set(lp.code.trim().toUpperCase(), lp);
    }
    return m;
  }, [lithoPalette]);

  useEffect(() => {
    if (open) {
      setFocusIdx(-1);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toUpperCase();
    return holes.filter((h) => {
      if (filter === 'tests' && (!h.n_tests || h.n_tests <= 0)) return false;
      if (filter === 'litho' && h.lito_source === 'none') return false;
      if (!q) return true;
      return (
        h.id.toUpperCase().includes(q) ||
        (h.dominant_lito && h.dominant_lito.toUpperCase().includes(q))
      );
    });
  }, [holes, query, filter]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Selector de Sondajes"
      className="absolute left-3 top-3 z-30 w-72 sm:w-80 max-h-[82%] rounded-xl border border-navy-800 bg-navy-950/95 shadow-2xl backdrop-blur flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-navy-800">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-100">Selector de Sondajes</span>
          <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
            {matches.length} / {holes.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Cerrar selector"
          aria-label="Cerrar selector"
          className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-navy-900 transition-colors"
        >
          <X size={14} />
        </button>
      </div>

      <div className="p-2.5 border-b border-navy-800 space-y-2">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setFocusIdx(0);
          }}
          onKeyDown={(e) => {
            const maxIdx = Math.min(matches.length, 260) - 1;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (maxIdx >= 0) setFocusIdx((i) => Math.min(maxIdx, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (maxIdx >= 0) setFocusIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const chosen = matches[Math.max(0, focusIdx)] || matches[0];
              if (chosen) onSelectHole(chosen.id);
            }
          }}
          placeholder="Buscar taladro o litología (ej. FEGT, LMT)..."
          className="w-full rounded-lg border border-navy-800 bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-slate-100 placeholder:text-[#475569] dark:placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
        />
        <div className="flex items-center gap-1">
          {(
            [
              ['all', 'Todos'],
              ['tests', 'Con ensayos'],
              ['litho', 'Con litología'],
            ] as const
          ).map(([fk, lbl]) => (
            <button
              key={fk}
              type="button"
              onClick={() => {
                setFilter(fk);
                setFocusIdx(0);
              }}
              className={`rounded-md px-2 py-1 text-[10px] font-bold border transition-colors ${
                filter === fk
                  ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)]'
                  : 'border-transparent bg-navy-900 text-slate-300 hover:bg-navy-850'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1 max-h-64">
        {matches.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Sin coincidencias para &ldquo;{query}&rdquo;
          </div>
        ) : (
          matches.slice(0, 260).map((h, i) => {
            const isSel = h.id === selectedHole;
            const isKbd = i === focusIdx;
            const codeKey = (h.dominant_lito || '').trim().toUpperCase();
            const lp = codeKey ? paletteMap.get(codeKey) : undefined;
            const hasLito = Boolean(codeKey && codeKey !== 'SIN_LITO' && codeKey !== 'OTRO');
            const bg = lp?.bg || (hasLito ? h.dominant_color || '#E2E8F0' : '');
            const text = lp?.text || (bg ? getContrastText(bg) : '');
            const border = lp?.border || (hasLito ? 'rgba(15, 23, 42, 0.35)' : '');

            return (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelectHole(h.id)}
                className={`w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                  isSel
                    ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] font-bold'
                    : isKbd
                    ? 'border-transparent bg-navy-850 text-slate-100'
                    : 'border-transparent hover:bg-navy-900 text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="lito-chip w-2.5 h-2.5 rounded-full shrink-0 border border-black/25 dark:border-white/30"
                    style={{ backgroundColor: bg || h.dominant_color || '#94A3B8' }}
                  />
                  <span className="truncate font-semibold">{h.id}</span>
                </span>
                <span
                  className={`flex items-center gap-1.5 shrink-0 text-[10px] tabular-nums ${
                    isSel ? 'text-[var(--active-text)] font-bold' : 'text-slate-400'
                  }`}
                >
                  {bg ? (
                    <span
                      className="lito-chip rounded px-1.5 py-0.5 text-[9.5px] font-bold border max-w-[118px] truncate"
                      style={{ backgroundColor: bg, color: text, borderColor: border }}
                      title={h.dominant_lito}
                    >
                      {h.dominant_lito}
                    </span>
                  ) : (
                    <span className="rounded bg-navy-900 border border-navy-800 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-400">
                      {h.dominant_lito || 'SIN_LITO'}
                    </span>
                  )}
                  <span>
                    {Math.round(h.eoh || 0)}m · {h.n_tests || 0}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
