import { useEffect } from 'react';
import Sidebar from './components/layout/Sidebar';
import TopBar from './components/layout/TopBar';
import Viewer3DCard from './components/viewer3d/Viewer3DCard';
import DrillholePanel from './components/drillhole/DrillholePanel';
import BottomPanels from './components/bottom/BottomPanels';
import DataUploadView from './components/views/DataUploadView';
import LithologyAnalysisView from './components/views/LithologyAnalysisView';
import DrillholeAnalysisView from './components/views/DrillholeAnalysisView';
import { useAppStore } from './store/useAppStore';

export default function App() {
  const { activeView, isLoadingProject, projectError, initApp } = useAppStore();

  useEffect(() => {
    void initApp();
  }, [initApp]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-slate-100">
      <Sidebar />

      <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
        <TopBar />

        <main className="flex-1 overflow-y-auto p-3 md:p-4 lg:p-5 space-y-4 custom-scrollbar">
          {projectError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-700/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/70 dark:text-rose-100"
            >
              <span>No se pudo conectar con la API de Visualización 3D: {projectError}</span>
              <button
                type="button"
                onClick={() => void initApp()}
                className="rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 font-bold text-white shadow-sm"
              >
                Reintentar
              </button>
            </div>
          )}

          {isLoadingProject && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[#0B6BCB]/30 bg-[#E8F3FC] px-3.5 py-2 text-xs font-bold text-[#0F2942] dark:border-[#1E293B] dark:bg-[#090F1D] dark:text-[#E2E8F0]"
            >
              <span className="w-3.5 h-3.5 rounded-full border-2 border-[var(--accent)] dark:border-[#7DD3FC] border-t-transparent animate-spin shrink-0" />
              <span>Actualizando proyecto y datos desde el servidor...</span>
            </div>
          )}

          {/* Keep-Alive Inicio pane (nunca desmonta Three.js al cambiar de pestaña) */}
          <div className={activeView === 'inicio' ? 'view-dashboard space-y-4' : 'hidden'}>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              <div className="xl:col-span-7">
                <Viewer3DCard />
              </div>
              <div className="xl:col-span-5">
                <DrillholePanel />
              </div>
            </div>
            <BottomPanels />
          </div>

          {activeView === 'carga' && <DataUploadView />}
          {activeView === 'lito' && <LithologyAnalysisView />}
          {activeView === 'taladro' && <DrillholeAnalysisView />}
        </main>
      </div>
    </div>
  );
}
