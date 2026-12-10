import { Menu, RefreshCw } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export default function TopBar() {
  const {
    isSidebarCollapsed,
    toggleSidebar,
    project,
    selectedHole,
    sourceMode,
    bootstrap,
    isLoadingProject,
    reloadSql,
  } = useAppStore();

  const isSqlConnected = sourceMode === 'sql' && (bootstrap?.sql_connected ?? true);
  const isFallback = Boolean(bootstrap?.sql_error);

  return (
    <header className="gema-topbar min-h-16 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 md:px-6 py-2 border-b backdrop-blur z-10 shrink-0 select-none text-left">
      {/* Left: Sidebar toggle + Branded Title */}
      <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
        <button
          type="button"
          onClick={toggleSidebar}
          className="p-2 rounded-lg bg-navy-900 hover:bg-navy-850 border border-navy-800 text-slate-200 transition-colors shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] shrink-0"
          title={isSidebarCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
          aria-label={isSidebarCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
        >
          <Menu size={16} />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#006AE6] dark:bg-[#38BDF8] shrink-0" />
            <h2 className="text-xs sm:text-sm md:text-base font-black text-slate-100 tracking-wide truncate uppercase">
              VISUALIZACIÓN 3D DE LOGUEO Y ENSAYOS ESPECIALES
            </h2>
          </div>
          <p className="hidden md:block text-[11px] font-semibold text-slate-400 pl-4 truncate">
            Análisis Geotécnico y Caracterización de Sondajes · {project}
            {selectedHole && selectedHole !== 'Sin sondaje' ? ` · ${selectedHole}` : ''}
          </p>
        </div>
      </div>

      {/* Right: Database Status Badge */}
      <div className="flex items-center gap-2 md:gap-3 flex-wrap justify-end min-w-0">
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isFallback
                ? 'bg-amber-500'
                : isSqlConnected
                ? 'bg-emerald-600 dark:bg-emerald-400'
                : 'bg-[var(--accent)] dark:bg-[#7DD3FC]'
            }`}
          />
          <span className="text-xs font-bold text-slate-200">
            {isSqlConnected ? 'SQL Server Conectado' : isFallback ? 'Respaldo Excel Local' : 'Modo Excel Local'}
          </span>
          {sourceMode === 'sql' && (
            <button
              type="button"
              disabled={isLoadingProject}
              onClick={() => void reloadSql()}
              title="Actualizar caché SQL"
              aria-label="Actualizar caché SQL"
              className="p-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <RefreshCw size={13} className={isLoadingProject ? 'animate-spin' : ''} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
