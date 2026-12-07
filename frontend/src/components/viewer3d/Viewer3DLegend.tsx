import type { Scene3DPayload } from '../../types/geomechanics';
import type { LegendFilter } from './ThreeSceneEngine';

interface Props {
  sceneData: Scene3DPayload | null;
  legendFilter: LegendFilter;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onResetFilter: () => void;
  onToggleItem: (type: 'litho' | 'test', idx: number, code: string) => void;
}

export default function Viewer3DLegend({
  sceneData,
  legendFilter,
  collapsed,
  onToggleCollapsed,
  onResetFilter,
  onToggleItem,
}: Props) {
  return (
    <div className="absolute right-2.5 top-2.5 z-20 w-44 sm:w-48 max-h-[72%] rounded-xl border border-navy-800 bg-navy-950/95 p-2.5 shadow-lg backdrop-blur flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-100">
          Leyenda 3D
        </span>
        <div className="flex items-center gap-1">
          {legendFilter && (
            <button
              type="button"
              onClick={onResetFilter}
              className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-[var(--accent-hover)]"
            >
              Todo
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expandir leyenda' : 'Contraer leyenda'}
            className="px-1.5 text-xs font-bold text-slate-300 hover:text-slate-100"
          >
            {collapsed ? '+' : '−'}
          </button>
        </div>
      </div>

      {!collapsed && sceneData && (
        <div className="mt-2 overflow-y-auto space-y-2.5 pr-0.5">
          {sceneData.test_palette.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Ensayos (Discos)
              </div>
              <div className="grid grid-cols-2 gap-1">
                {sceneData.test_palette.map((tp, idx) => {
                  const isAct = legendFilter?.type === 'test' && legendFilter.idx === idx;
                  const isDim = legendFilter !== null && !isAct;
                  return (
                    <button
                      key={tp.code}
                      type="button"
                      onClick={() => onToggleItem('test', idx, tp.code)}
                      title={`Clic para filtrar ${tp.code}`}
                      className={`flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[10px] border transition-all ${
                        isAct
                          ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] font-bold'
                          : 'border-transparent hover:bg-navy-900 text-slate-200'
                      } ${isDim ? 'opacity-40' : ''}`}
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: tp.color }}
                        />
                        <span className="truncate font-bold">{tp.code}</span>
                      </span>
                      <span className="font-mono text-[9.5px] tabular-nums">{tp.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sceneData.litho_palette.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Litología (Tubos)
              </div>
              <div className="space-y-0.5">
                {sceneData.litho_palette.map((lp, idx) => {
                  const isAct = legendFilter?.type === 'litho' && legendFilter.idx === idx;
                  const isDim = legendFilter !== null && !isAct;
                  return (
                    <button
                      key={lp.code}
                      type="button"
                      onClick={() => onToggleItem('litho', idx, lp.code)}
                      title={`${lp.code}${lp.name ? ` — ${lp.name}` : ''}`}
                      className={`w-full flex items-center justify-between gap-1.5 rounded px-1.5 py-0.5 text-[10px] border transition-all ${
                        isAct
                          ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] font-bold'
                          : 'border-transparent hover:bg-navy-900 text-slate-200'
                      } ${isDim ? 'opacity-40' : ''}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="lito-chip w-2.5 h-2.5 rounded-sm shrink-0 border"
                          style={{ backgroundColor: lp.bg, borderColor: lp.border }}
                        />
                        <span className="truncate font-semibold">{lp.code}</span>
                      </span>
                      {lp.meters ? (
                        <span className="font-mono text-[9.5px] opacity-80 shrink-0 tabular-nums">
                          {Math.round(lp.meters)}m
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
