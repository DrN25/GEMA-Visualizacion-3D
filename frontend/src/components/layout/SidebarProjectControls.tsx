import { useMemo, useState } from 'react';
import { Database, FileSpreadsheet, RefreshCw, Search } from 'lucide-react';
import { PROJECTS } from '../../config/constants';
import { useAppStore } from '../../store/useAppStore';
import type { ProjectName } from '../../types/geomechanics';

export default function SidebarProjectControls() {
  const {
    sourceMode,
    setSourceMode,
    reloadSql,
    project,
    setProject,
    selectedHole,
    selectHole,
    bootstrap,
    isLoadingProject,
  } = useAppStore();

  const [holeFilter, setHoleFilter] = useState('');

  const availHoles = bootstrap?.available_holes ?? [];
  const filteredHoles = useMemo(() => {
    const q = holeFilter.trim().toUpperCase();
    if (!q) return availHoles;
    return availHoles.filter((h) => h.toUpperCase().includes(q));
  }, [availHoles, holeFilter]);

  return (
    <div className="mt-auto mx-3 mb-3 p-3 rounded-xl bg-[#0A1E33] dark:bg-[#090F1D] border border-[#1E3E60] dark:border-[#1E293B] space-y-2.5 shrink-0">
      {/* Origen de Datos */}
      <div className="space-y-1.5">
        <span className="block text-[#CBD5E1] font-bold uppercase tracking-wider text-[10px]">
          Origen de Datos
        </span>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#061424] dark:bg-[#02040A] p-1 border border-[#1D3E5E] dark:border-[#1E293B]">
          <button
            type="button"
            disabled={isLoadingProject}
            onClick={() => void setSourceMode('sql')}
            className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-bold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
              sourceMode === 'sql'
                ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] shadow-sm'
                : 'border-transparent text-[#E2E8F0] hover:bg-[#143354] dark:hover:bg-[#0F172A]'
            }`}
          >
            <Database size={12} aria-hidden="true" />
            <span className="truncate">BD Sistema</span>
          </button>
          <button
            type="button"
            disabled={isLoadingProject}
            onClick={() => void setSourceMode('excel')}
            className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-bold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
              sourceMode === 'excel'
                ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] shadow-sm'
                : 'border-transparent text-[#E2E8F0] hover:bg-[#143354] dark:hover:bg-[#0F172A]'
            }`}
          >
            <FileSpreadsheet size={12} aria-hidden="true" />
            <span className="truncate">Excel</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-semibold text-[#E2E8F0] truncate tabular-nums">
            {bootstrap?.source_status_text || (isLoadingProject ? 'Conectando...' : 'Cargando...')}
          </span>
          {sourceMode === 'sql' && (
            <button
              type="button"
              disabled={isLoadingProject}
              onClick={() => void reloadSql()}
              title="Recargar datos del proyecto actual desde SQL Server"
              aria-label="Recargar datos desde SQL Server"
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-2.5 py-0.5 text-[10.5px] font-bold text-white shadow-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <RefreshCw size={11} className={isLoadingProject ? 'animate-spin' : ''} aria-hidden="true" />
              <span>BD</span>
            </button>
          )}
        </div>
      </div>

      {/* Proyecto único */}
      <div className="space-y-1">
        <label
          htmlFor="sidebar-project-select"
          className="block text-[#CBD5E1] font-bold uppercase tracking-wider text-[10px]"
        >
          Proyecto
        </label>
        <select
          id="sidebar-project-select"
          value={project}
          disabled={isLoadingProject}
          onChange={(e) => void setProject(e.target.value as ProjectName)}
          className="w-full rounded-lg border border-[#476B8E] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A] dark:bg-[#02040A] dark:text-[#F1F5F9] dark:border-[#1E293B] shadow-sm focus:border-[#38BDF8] focus:outline-none"
        >
          {PROJECTS.map((p) => (
            <option key={p} value={p} className="bg-white text-[#0F172A] dark:bg-[#090F1D] dark:text-[#F1F5F9]">
              {p}
            </option>
          ))}
        </select>
      </div>

      {/* Sondaje Activo */}
      <div className="space-y-1.5">
        <label
          htmlFor="sidebar-hole-select"
          className="flex items-center justify-between text-[#CBD5E1] font-bold uppercase tracking-wider text-[10px]"
        >
          <span>Sondaje Activo</span>
          <span className="font-mono text-[10px] text-[#7DD3FC] font-extrabold tabular-nums">
            {availHoles.length}
          </span>
        </label>
        <div className="relative">
          <Search
            size={12}
            className="pointer-events-none absolute left-2.5 top-2 text-[#475569] dark:text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={holeFilter}
            onChange={(e) => setHoleFilter(e.target.value)}
            placeholder="Filtrar taladro..."
            aria-label="Filtrar lista de sondajes"
            className="w-full rounded-md border border-[#476B8E] bg-white pl-7 pr-2 py-1 text-[11px] font-medium text-[#0F172A] placeholder:text-[#475569] dark:bg-[#02040A] dark:text-[#F1F5F9] dark:border-[#1E293B] dark:placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:outline-none"
          />
        </div>
        <select
          id="sidebar-hole-select"
          value={selectedHole}
          disabled={availHoles.length === 0}
          onChange={(e) => void selectHole(e.target.value)}
          className="w-full rounded-lg border border-[#476B8E] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A] dark:bg-[#02040A] dark:text-[#F1F5F9] dark:border-[#1E293B] shadow-sm focus:border-[#38BDF8] focus:outline-none tabular-nums"
        >
          {filteredHoles.length > 0 ? (
            filteredHoles.map((h) => (
              <option key={h} value={h} className="bg-white text-[#0F172A] dark:bg-[#090F1D] dark:text-[#F1F5F9]">
                {h}
              </option>
            ))
          ) : (
            <option value={selectedHole || ''} className="bg-white text-[#0F172A] dark:bg-[#090F1D] dark:text-[#F1F5F9]">
              {availHoles.length === 0 ? 'Sin sondajes disponibles' : 'Sin coincidencias'}
            </option>
          )}
        </select>
      </div>
    </div>
  );
}
