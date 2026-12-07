import { ExternalLink, FlaskConical, Home, Layers, Moon, Sun, UploadCloud, X } from 'lucide-react';
import { ENSAYOS_ESPECIALES_URL } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import type { ActiveView } from '../../types/geomechanics';
import BrandLogo from './BrandLogo';
import SidebarProjectControls from './SidebarProjectControls';

const NAV_GROUPS: { category: string; items: { id: ActiveView; label: string; icon: typeof Home }[] }[] = [
  {
    category: 'VISUALIZACIÓN',
    items: [{ id: 'inicio', label: 'Inicio', icon: Home }],
  },
  {
    category: 'DATOS Y ANÁLISIS',
    items: [
      { id: 'carga', label: 'Carga de Datos', icon: UploadCloud },
      { id: 'lito', label: 'Caracterización litológica', icon: Layers },
    ],
  },
];

export default function Sidebar() {
  const { activeView, setActiveView, darkMode, setDarkMode, isSidebarCollapsed, toggleSidebar } = useAppStore();

  const handleNav = (view: ActiveView) => {
    setActiveView(view);
    if (typeof window !== 'undefined' && window.innerWidth < 768 && !isSidebarCollapsed) {
      toggleSidebar();
    }
  };

  return (
    <>
      {!isSidebarCollapsed && (
        <div
          onClick={toggleSidebar}
          className="fixed inset-0 bg-[#02040A]/75 backdrop-blur-sm z-40 md:hidden transition-opacity duration-300"
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Barra lateral de navegación y controles"
        className={`gema-sidebar border-r flex flex-col h-screen select-none shadow-2xl relative z-50 md:z-20 transition-all duration-300 ease-in-out text-left ${
          isSidebarCollapsed
            ? 'w-0 opacity-0 border-r-0 pointer-events-none overflow-hidden'
            : 'w-64 opacity-100 fixed md:static inset-y-0 left-0'
        }`}
      >
        <div className="w-64 flex flex-col h-full shrink-0">
          {/* Header */}
          <div className="p-4 border-b border-[#1D3E5E] dark:border-[#1E293B] flex items-center justify-between gap-2 shrink-0">
            <BrandLogo onClick={() => handleNav('inicio')} />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                className="p-2 rounded-lg bg-[#163656] hover:bg-[#1E4770] text-white dark:bg-[#0F172A] dark:hover:bg-[#1E293B] border border-[#285178] dark:border-[#1E293B] transition-colors shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
                title={`Cambiar a modo ${darkMode ? 'claro' : 'oscuro'}`}
                aria-label={`Cambiar a modo ${darkMode ? 'claro' : 'oscuro'}`}
              >
                {darkMode ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              <button
                type="button"
                onClick={toggleSidebar}
                className="p-2 rounded-lg text-white hover:bg-[#163656] dark:hover:bg-[#0F172A] md:hidden transition-colors"
                title="Cerrar menú"
                aria-label="Cerrar menú"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Nav + Bottom-anchored Project Controls */}
          <div className="flex-1 overflow-y-auto flex flex-col">
            <nav aria-label="Módulos Visualización 3D" className="p-3 space-y-4">
              {NAV_GROUPS.map(({ category, items }) => (
                <div key={category} className="space-y-1">
                  <h3 className="text-[10px] font-black text-[#CBD5E1] uppercase tracking-widest px-3 mb-1 flex items-center gap-1.5">
                    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" />
                    {category}
                  </h3>

                  {items.map(({ id, label, icon: Icon }) => {
                    const active = activeView === id || (id === 'inicio' && activeView === 'taladro');
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleNav(id)}
                        aria-current={active ? 'page' : undefined}
                        className={`relative flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-xs border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
                          active
                            ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] font-bold shadow-sm'
                            : 'border-transparent text-[#E2E8F0] hover:bg-[#163656] dark:hover:bg-[#0F172A] hover:text-white font-semibold'
                        }`}
                      >
                        <Icon
                          size={16}
                          className={`shrink-0 ${active ? 'text-[var(--active-text)]' : 'text-[#38BDF8]'}`}
                          aria-hidden="true"
                        />
                        <span className="truncate leading-tight tracking-wide">{label}</span>
                        {active && (
                          <span aria-hidden="true" className="absolute bottom-1 right-0 top-1 w-1 rounded-l-md bg-[#7DD3FC] dark:bg-[#38BDF8]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}

              {/* Enlace externo: Registro de Ensayos Especiales (Sin Reportes) */}
              <div className="space-y-1">
                <h3 className="text-[10px] font-black text-[#CBD5E1] uppercase tracking-widest px-3 mb-1 flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" />
                  SISTEMAS GEMA
                </h3>
                <a
                  href={ENSAYOS_ESPECIALES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Ir a Registro de Ensayos Especiales (${ENSAYOS_ESPECIALES_URL})`}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#38BDF8]/30 bg-gradient-to-r from-[#0369A1] to-[#006AE6] hover:from-[#0284C7] hover:to-[#0A7CFF] px-2.5 py-2 text-[11px] font-bold text-white shadow-md shadow-[#006AE6]/25 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="p-1 rounded-md bg-white/15 text-white shrink-0">
                      <FlaskConical size={13} aria-hidden="true" />
                    </span>
                    <span className="leading-tight">Registro de Ensayos Especiales</span>
                  </span>
                  <ExternalLink size={12} className="shrink-0 text-white/90" aria-hidden="true" />
                </a>
              </div>
            </nav>

            {/* Sección anclada abajo: Origen de Datos, Proyecto, Sondaje Activo */}
            <SidebarProjectControls />
          </div>

          {/* Copyright Footer */}
          <div className="px-3 py-2.5 border-t border-[#1D3E5E] dark:border-[#1E293B] text-[10px] text-[#CBD5E1] text-center font-bold uppercase tracking-wider shrink-0">
            Ensayos · Visualización 3D &copy; 2026
          </div>
        </div>
      </aside>
    </>
  );
}
