import { Crosshair, Eye, Home, Layers, Ruler, X } from 'lucide-react';
import type { LabelMode } from './ThreeSceneEngine';

interface Props {
  selectedHole: string;
  isolateActive: boolean;
  measureMode: boolean;
  layersOpen: boolean;
  radiusScale: number;
  ringHeightScale: number;
  exagY: number;
  labelMode: LabelMode;
  showRings: boolean;
  showTopo: boolean;
  onResetCamera: () => void;
  onFocusHole: () => void;
  onToggleIsolate: () => void;
  onToggleMeasure: () => void;
  onToggleLayers: () => void;
  onRadiusChange: (v: number) => void;
  onRingHeightChange: (v: number) => void;
  onExagChange: (v: number) => void;
  onLabelModeChange: (m: LabelMode) => void;
  onShowRingsChange: (v: boolean) => void;
  onShowTopoChange: (v: boolean) => void;
}

export default function Viewer3DToolbar({
  selectedHole,
  isolateActive,
  measureMode,
  layersOpen,
  radiusScale,
  ringHeightScale,
  exagY,
  labelMode,
  showRings,
  showTopo,
  onResetCamera,
  onFocusHole,
  onToggleIsolate,
  onToggleMeasure,
  onToggleLayers,
  onRadiusChange,
  onRingHeightChange,
  onExagChange,
  onLabelModeChange,
  onShowRingsChange,
  onShowTopoChange,
}: Props) {
  const baseBtnCls =
    'w-8 h-8 rounded-lg border border-navy-800 bg-navy-950/95 text-slate-200 hover:border-[var(--accent)] hover:text-[var(--accent-text)] flex items-center justify-center shadow-md backdrop-blur transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]';
  const activeBtnCls =
    'w-8 h-8 rounded-lg border border-[var(--active-border)] bg-[var(--active-bg)] text-[var(--active-text)] flex items-center justify-center shadow-md backdrop-blur transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]';

  return (
    <>
      <div className="absolute left-2.5 top-2.5 z-20 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={onResetCamera}
          title="Restablecer vista 3D (tecla R)"
          aria-label="Restablecer vista 3D"
          className={baseBtnCls}
        >
          <Home size={15} />
        </button>
        <button
          type="button"
          onClick={onFocusHole}
          disabled={!selectedHole}
          title="Enfocar taladro activo (tecla F)"
          aria-label="Enfocar taladro activo"
          className={baseBtnCls}
        >
          <Crosshair size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleIsolate}
          title="Aislar / resaltar taladro activo (tecla I)"
          aria-label="Aislar taladro activo"
          aria-pressed={isolateActive}
          className={isolateActive ? activeBtnCls : baseBtnCls}
        >
          <Eye size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleMeasure}
          title="Medir distancia 3D punto a punto"
          aria-label="Medir distancia 3D"
          aria-pressed={measureMode}
          className={measureMode ? activeBtnCls : baseBtnCls}
        >
          <Ruler size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleLayers}
          title="Capas, escala y etiquetas 3D"
          aria-label="Capas y escala 3D"
          aria-expanded={layersOpen}
          className={layersOpen ? activeBtnCls : baseBtnCls}
        >
          <Layers size={15} />
        </button>
      </div>

      {layersOpen && (
        <div className="absolute left-12 top-2.5 z-30 w-64 rounded-xl border border-navy-800 bg-navy-950/95 p-3 shadow-2xl backdrop-blur space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-navy-800 pb-1.5">
            <span className="font-bold text-slate-100">Capas y Escala 3D</span>
            <button
              type="button"
              onClick={onToggleLayers}
              aria-label="Cerrar capas"
              className="p-0.5 rounded text-slate-400 hover:text-slate-100"
            >
              <X size={14} />
            </button>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-semibold text-slate-300 mb-1">
              <span>Grosor de sondajes</span>
              <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                {radiusScale.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.8}
              step={0.1}
              value={radiusScale}
              onChange={(e) => onRadiusChange(parseFloat(e.target.value) || 1.0)}
              className="w-full accent-[#006AE6]"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-semibold text-slate-300 mb-1">
              <span>Altura de discos (ensayos)</span>
              <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                {ringHeightScale.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.4}
              step={0.1}
              value={ringHeightScale}
              onChange={(e) => onRingHeightChange(parseFloat(e.target.value) || 0.7)}
              className="w-full accent-[#006AE6]"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-semibold text-slate-300 mb-1">
              <span>Exageración vertical (Z)</span>
              <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                {exagY.toFixed(2).replace(/\.00$/, '.0')}x
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={4.0}
              step={0.25}
              value={exagY}
              onChange={(e) => onExagChange(parseFloat(e.target.value) || 1.0)}
              className="w-full accent-[#006AE6]"
            />
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-slate-300 mb-1">Etiquetas de sondajes</span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-navy-900 p-0.5 border border-navy-800">
              {(
                [
                  ['auto', 'Auto'],
                  ['active', 'Activo'],
                  ['off', 'Ocultar'],
                ] as [LabelMode, string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onLabelModeChange(m)}
                  className={`rounded-md border py-1 text-[11px] font-bold transition-colors ${
                    labelMode === m
                      ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)]'
                      : 'border-transparent text-slate-300 hover:bg-navy-850'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-navy-800">
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={showRings}
                onChange={(e) => onShowRingsChange(e.target.checked)}
                className="rounded accent-[#006AE6]"
              />
              <span>Discos de ensayos especiales</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={showTopo}
                onChange={(e) => onShowTopoChange(e.target.checked)}
                className="rounded accent-[#006AE6]"
              />
              <span>Superficie topográfica</span>
            </label>
          </div>
        </div>
      )}
    </>
  );
}
