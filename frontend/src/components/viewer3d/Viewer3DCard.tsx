import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Maximize2, Minimize2, Search } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  ThreeSceneEngine,
  type CameraPreset,
  type LabelMode,
  type LegendFilter,
} from './ThreeSceneEngine';
import Viewer3DHolePicker from './Viewer3DHolePicker';
import Viewer3DLegend from './Viewer3DLegend';
import Viewer3DToolbar from './Viewer3DToolbar';

export default function Viewer3DCard() {
  const {
    sceneData,
    sceneRevision,
    selectedHole,
    selectedAssay,
    darkMode,
    activeView,
    isLoadingScene,
    selectHole,
  } = useAppStore();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const compassRef = useRef<SVGSVGElement | null>(null);
  const scaleFillRef = useRef<HTMLDivElement | null>(null);
  const scaleLabelRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<ThreeSceneEngine | null>(null);

  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isolateActive, setIsolateActive] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [legendCollapsed, setLegendCollapsed] = useState(false);
  const [legendFilter, setLegendFilter] = useState<LegendFilter>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [radiusScale, setRadiusScale] = useState(1.0);
  const [ringHeightScale, setRingHeightScale] = useState(0.7);
  const [exagY, setExagY] = useState(1.0);
  const [labelMode, setLabelMode] = useState<LabelMode>('auto');
  const [showRings, setShowRings] = useState(true);
  const [showTopo, setShowTopo] = useState(true);

  // Mount Three.js once (Keep-Alive)
  useEffect(() => {
    if (!stageRef.current || !hostRef.current || !labelsRef.current) return;
    const engine = new ThreeSceneEngine(
      {
        stage: stageRef.current,
        host: hostRef.current,
        labels: labelsRef.current,
        tooltip: tooltipRef.current,
        status: statusRef.current,
        compass: compassRef.current as unknown as HTMLElement | null,
        scaleFill: scaleFillRef.current,
        scaleLabel: scaleLabelRef.current,
      },
      useAppStore.getState().darkMode,
      {
        onSelectHole: (holeId) => {
          void useAppStore.getState().selectHole(holeId, { clearAssay: true });
        },
        onSelectRing: (holeId, testCode, assayKey) => {
          void useAppStore.getState().selectAssay(holeId, testCode, assayKey);
        },
        onPresetChange: (preset) => setActivePreset(preset),
      },
    );
    engineRef.current = engine;

    const cur = useAppStore.getState();
    if (cur.sceneData) {
      engine.setData(cur.sceneData, cur.selectedHole);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !sceneData) return;
    setLegendFilter(null);
    setMeasureMode(false);
    engine.setMeasureMode(false);
    engine.setData(sceneData, useAppStore.getState().selectedHole);
  }, [sceneRevision, sceneData]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (activeView === 'inicio') {
      engine.onVisible();
    } else {
      engine.onHidden();
      setLayersOpen(false);
      setPickerOpen(false);
      if (isFullscreen) setIsFullscreen(false);
    }
  }, [activeView, isFullscreen]);

  useEffect(() => {
    engineRef.current?.setTheme(darkMode);
  }, [darkMode]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !sceneData) return;
    if (selectedAssay) {
      engine.selectAssay(selectedAssay.hole_id, selectedAssay.assay_key, selectedAssay.test_code);
    } else if (selectedHole) {
      engine.selectAssay(selectedHole, null, '');
      engine.selectHole(selectedHole);
    }
  }, [selectedHole, selectedAssay, sceneData]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (activeView !== 'inicio') return;
      const tag = (ev.target as HTMLElement | null)?.tagName?.toUpperCase() || '';
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (ev.key === 'Escape') {
        if (pickerOpen) {
          setPickerOpen(false);
          return;
        }
        if (layersOpen) {
          setLayersOpen(false);
          return;
        }
        if (measureMode) {
          setMeasureMode(false);
          engineRef.current?.setMeasureMode(false);
          return;
        }
        if (isFullscreen) {
          setIsFullscreen(false);
          engineRef.current?.setFullscreen(false);
        }
        return;
      }

      if (inInput) return;
      const low = ev.key.toLowerCase();
      if (low === 'f' && selectedHole) {
        engineRef.current?.focusHole(selectedHole, true);
      } else if (low === 'r') {
        engineRef.current?.setCameraPreset('iso', true);
      } else if (low === 'i') {
        setIsolateActive((prev) => {
          const next = !prev;
          engineRef.current?.setIsolate(next);
          return next;
        });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeView, pickerOpen, layersOpen, measureMode, isFullscreen, selectedHole]);

  const handlePickHole = (holeId: string) => {
    setPickerOpen(false);
    engineRef.current?.selectHole(holeId, { focus: true });
    void selectHole(holeId, { clearAssay: true });
  };

  const toggleLegendItem = (type: 'litho' | 'test', idx: number, code: string) => {
    const next: LegendFilter =
      legendFilter && legendFilter.type === type && legendFilter.idx === idx
        ? null
        : { type, idx, code };
    setLegendFilter(next);
    engineRef.current?.setLegendFilter(next);
  };

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    setTimeout(() => engineRef.current?.setFullscreen(next), 30);
  };

  const handlePreset = (mode: CameraPreset) => {
    setActivePreset(mode);
    engineRef.current?.setCameraPreset(mode, true);
  };

  const cardShellClass = isFullscreen
    ? 'fixed inset-3 z-[60] bg-white dark:bg-[#090F1D] border-0 ring-1 ring-black/25 dark:ring-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden'
    : 'surface-card rounded-xl flex flex-col overflow-hidden';

  return (
    <>
      {isFullscreen && (
        <div
          onClick={toggleFullscreen}
          className="fixed inset-0 z-[55] bg-[#060D1A]/75 backdrop-blur-sm"
          aria-hidden="true"
        />
      )}

      <section aria-label="Visor 3D de Sondajes y Topografía" className={cardShellClass}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-navy-800 bg-navy-900/70">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-100">
              Modelo 3D – Topografía y Sondajes
            </h3>
            <button
              type="button"
              onClick={() => {
                setLayersOpen(false);
                setPickerOpen((o) => !o);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                pickerOpen
                  ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)]'
                  : 'border-navy-800 bg-navy-950 text-slate-100 hover:border-[var(--accent)]'
              }`}
              title="Buscar y enfocar sondaje por nombre"
            >
              <Search size={12} aria-hidden="true" />
              <span className="max-w-[140px] truncate">{selectedHole || 'Buscar taladro...'}</span>
              <ChevronDown size={12} className="opacity-75" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                ['top', 'Planta', 'Vista en planta (Superior)'],
                ['north', 'Norte', 'Vista mirando al Norte'],
                ['east', 'Este', 'Vista mirando al Este'],
                ['iso', '3D', 'Vista isométrica 3D (tecla R)'],
                ['center', 'Centrar', 'Enfocar taladro activo (tecla F)'],
              ] as [CameraPreset, string, string][]
            ).map(([mode, label, title]) => (
              <button
                key={mode}
                type="button"
                onClick={() => handlePreset(mode)}
                title={title}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors border focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                  activePreset === mode
                    ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)]'
                    : 'bg-navy-950 border-navy-800 text-slate-200 hover:border-[var(--accent)]'
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa del visor 3D' : 'Abrir visor 3D en pantalla completa'}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className={`ml-1 w-7 h-7 grid place-items-center rounded-lg border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                isFullscreen
                  ? 'bg-rose-700 border-rose-700 text-white hover:bg-rose-800'
                  : 'border-navy-800 bg-navy-950 text-slate-200 hover:bg-[var(--accent)] hover:text-white hover:border-[var(--accent)]'
              }`}
            >
              {isFullscreen ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* 3D Canvas Stage */}
        <div
          ref={stageRef}
          className={`relative w-full overflow-hidden select-none ${
            isFullscreen ? 'flex-1 min-h-[420px]' : 'h-[470px] sm:h-[515px]'
          }`}
        >
          <div ref={hostRef} className="absolute inset-0 w-full h-full" />
          <div ref={labelsRef} className="absolute inset-0 pointer-events-none overflow-hidden z-[5]" />

          {/* Tooltip updated directly by engine ref */}
          <div
            ref={tooltipRef}
            style={{ display: 'none' }}
            className="pointer-events-none absolute z-30 max-w-[260px] rounded-lg border border-navy-800 bg-navy-950/95 px-2.5 py-2 text-[11px] leading-snug text-slate-100 shadow-lg backdrop-blur"
          />

          <Viewer3DToolbar
            selectedHole={selectedHole}
            isolateActive={isolateActive}
            measureMode={measureMode}
            layersOpen={layersOpen}
            radiusScale={radiusScale}
            ringHeightScale={ringHeightScale}
            exagY={exagY}
            labelMode={labelMode}
            showRings={showRings}
            showTopo={showTopo}
            onResetCamera={() => handlePreset('iso')}
            onFocusHole={() => selectedHole && engineRef.current?.focusHole(selectedHole, true)}
            onToggleIsolate={() => {
              const next = !isolateActive;
              setIsolateActive(next);
              engineRef.current?.setIsolate(next);
            }}
            onToggleMeasure={() => {
              const next = !measureMode;
              setMeasureMode(next);
              engineRef.current?.setMeasureMode(next);
            }}
            onToggleLayers={() => {
              setPickerOpen(false);
              setLayersOpen((o) => !o);
            }}
            onRadiusChange={(v) => {
              setRadiusScale(v);
              engineRef.current?.setRadiusScale(v);
            }}
            onRingHeightChange={(v) => {
              setRingHeightScale(v);
              engineRef.current?.setRingHeightScale(v);
            }}
            onExagChange={(v) => {
              setExagY(v);
              engineRef.current?.setExagY(v);
            }}
            onLabelModeChange={(m) => {
              setLabelMode(m);
              engineRef.current?.setLabelMode(m);
            }}
            onShowRingsChange={(v) => {
              setShowRings(v);
              engineRef.current?.setShowRings(v);
            }}
            onShowTopoChange={(v) => {
              setShowTopo(v);
              engineRef.current?.setShowTopo(v);
            }}
          />

          <Viewer3DHolePicker
            open={pickerOpen}
            holes={sceneData?.holes || []}
            lithoPalette={sceneData?.litho_palette || []}
            selectedHole={selectedHole}
            onSelectHole={handlePickHole}
            onClose={() => setPickerOpen(false)}
          />

          <Viewer3DLegend
            sceneData={sceneData}
            legendFilter={legendFilter}
            collapsed={legendCollapsed}
            onToggleCollapsed={() => setLegendCollapsed((c) => !c)}
            onResetFilter={() => {
              setLegendFilter(null);
              engineRef.current?.setLegendFilter(null);
            }}
            onToggleItem={toggleLegendItem}
          />

          {/* Bottom-Left Status & Hints */}
          <div className="absolute left-2.5 bottom-2.5 z-20 flex flex-wrap items-center gap-1.5 pointer-events-none max-w-[58%]">
            <div
              ref={statusRef}
              className="rounded-lg border border-navy-800 bg-navy-950/95 px-2.5 py-1 text-[11px] font-bold text-slate-100 shadow backdrop-blur tabular-nums"
            >
              Inicializando escena 3D...
            </div>
            <div className="hidden 2xl:block rounded-lg border border-navy-800 bg-navy-950/90 px-2 py-1 text-[10px] font-medium text-slate-300 backdrop-blur">
              Scroll: zoom al cursor · Clic: enfocar · F: centrar · I: aislar · R: 3D
            </div>
          </div>

          {/* Bottom-Right Compass & Dynamic Scale Bar */}
          <div className="absolute right-2.5 bottom-2.5 z-20 flex items-center gap-2.5 rounded-xl border border-navy-800 bg-navy-950/95 px-2.5 py-1.5 shadow backdrop-blur pointer-events-none">
            <div className="flex items-center gap-1" title="Orientación Norte UTM">
              <svg
                ref={compassRef}
                width="22"
                height="22"
                viewBox="0 0 26 26"
                className="transition-transform duration-75"
              >
                <polygon points="13,2 17,13 13,11 9,13" fill="#006AE6" />
                <polygon points="13,24 17,13 13,15 9,13" fill="#64748B" />
                <circle cx="13" cy="13" r="1.6" fill="#FFFFFF" stroke="#0F2942" strokeWidth="1" />
              </svg>
              <span className="text-[10px] font-black text-[var(--accent-text)]">N</span>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-200 tabular-nums">
              <span>0</span>
              <div
                ref={scaleFillRef}
                style={{ width: '72px' }}
                className="h-1.5 border-b-2 border-l-2 border-r-2 border-[var(--accent)] dark:border-[#7DD3FC] transition-all"
              />
              <span ref={scaleLabelRef}>100 m</span>
            </div>
          </div>

          {isLoadingScene && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#02040A]/55 backdrop-blur-[2px]">
              <div className="flex items-center gap-3 rounded-xl border border-navy-800 bg-navy-950 px-4 py-3 text-xs font-bold text-slate-100 shadow-2xl">
                <span className="w-4 h-4 rounded-full border-2 border-[var(--accent)] dark:border-[#7DD3FC] border-t-transparent animate-spin" />
                <span>Cargando modelo 3D...</span>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
