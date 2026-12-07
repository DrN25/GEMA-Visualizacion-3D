import { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import UcsBoxplotChart from '../charts/UcsBoxplotChart';
import ExpandableChartCard from '../ui/ExpandableChartCard';

type SortKey = 'combo_key' | 'familia' | 'n' | 'prom' | 'std' | 'min' | 'p10' | 'p90' | 'max';

export default function LithologyAnalysisView() {
  const { bootstrap, project } = useAppStore();
  const rows = bootstrap?.ucs_stats?.rows ?? [];

  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('n');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

  const filteredSorted = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = q
      ? rows.filter((r) => r.combo_key.toUpperCase().includes(q) || r.familia.toUpperCase().includes(q))
      : [...rows];

    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
    return list;
  }, [rows, query, sortKey, sortAsc]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(k);
      setSortAsc(k === 'combo_key' || k === 'familia');
    }
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / PAGE_SIZE));
  const paged = filteredSorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4 view-dashboard text-left">
      <div>
        <h2 className="text-lg font-black tracking-wide text-slate-100">
          Caracterización y Estadística por Combinación Litológica — {project}
        </h2>
        <p className="text-xs text-slate-400">
          Distribución estadística de resistencia uniaxial (UCS) agrupada por LITO1 | LITO2 | LITO3.
        </p>
      </div>

      {/* Top 14 Boxplot expandible */}
      <ExpandableChartCard
        title={`Distribución de UCS por Combinación Litológica LITO1|2|3 — ${project}`}
        modalTitle={`Distribución de UCS (Top 14 Combinaciones) — ${project}`}
        subtitle="Rango mín/máx, percentiles P10–P90, caja Q1–Q3, mediana y media aritmética"
        renderModalContent={() => (
          <UcsBoxplotChart
            rows={rows}
            maxCombos={14}
            height={500}
            emptyText={`No hay registros con UCS válido en el proyecto ${project}.`}
            xAxisTitle="Combinación Litológica (Top 14 por N° ensayos)"
          />
        )}
      >
        <UcsBoxplotChart
          rows={rows}
          maxCombos={14}
          height={370}
          emptyText={`No hay registros con UCS válido en el proyecto ${project}.`}
          xAxisTitle="Combinación Litológica (Top 14 por N° ensayos)"
        />
      </ExpandableChartCard>

      {/* Combo Swatches */}
      <div className="surface-card rounded-xl p-4">
        <div className="text-xs font-bold text-slate-100 mb-3">
          Combinaciones litológicas con ensayos UCS / CE ({rows.length})
        </div>
        {rows.length === 0 ? (
          <div className="text-xs text-slate-400">Sin datos UCS en este proyecto.</div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {rows.map((st) => (
              <div key={st.combo_key} className="flex items-center gap-2">
                <span
                  className="lito-chip rounded-md px-2.5 py-1 text-[11px] font-bold border"
                  style={{
                    backgroundColor: st.meta.bg,
                    color: st.meta.text,
                    borderColor: st.meta.border,
                  }}
                >
                  {st.combo_key}
                </span>
                <span className="text-[11.5px] font-medium text-slate-200 tabular-nums">
                  {st.familia} (N={st.n})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detailed Statistical Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-navy-800 bg-navy-900">
          <span className="text-xs font-black uppercase tracking-wider text-slate-100">
            Resumen Estadístico Detallado
          </span>
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar combinación o familia..."
              className="rounded-lg border border-navy-800 bg-navy-950 pl-8 pr-3 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className="bg-navy-900 text-slate-300 uppercase text-[10.5px] border-b border-navy-800">
                {(
                  [
                    ['combo_key', 'Combinación LITO1|2|3', 'left'],
                    ['familia', 'Familia', 'left'],
                    ['n', 'N° Ensayos', 'right'],
                    ['prom', 'UCS Prom. (MPa)', 'right'],
                    ['std', 'Desv. Est.', 'right'],
                    ['min', 'Mín. (MPa)', 'right'],
                    ['p10', 'P10 (MPa)', 'right'],
                    ['p90', 'P90 (MPa)', 'right'],
                    ['max', 'Máx. (MPa)', 'right'],
                  ] as [SortKey, string, 'left' | 'right'][]
                ).map(([k, lbl, align]) => (
                  <th key={k} className={`py-2.5 px-3 text-${align}`}>
                    <button
                      type="button"
                      onClick={() => toggleSort(k)}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-slate-100 font-bold"
                    >
                      <span>{lbl}</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800">
              {paged.map((r) => (
                <tr key={r.combo_key} className="hover:bg-navy-900/60">
                  <td className="py-2 px-3">
                    <span
                      className="lito-chip inline-block rounded px-2 py-0.5 text-[11px] font-bold border"
                      style={{
                        backgroundColor: r.meta.bg,
                        color: r.meta.text,
                        borderColor: r.meta.border,
                      }}
                    >
                      {r.combo_key}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-slate-200">{r.familia}</td>
                  <td className="py-2 px-3 text-right font-bold text-slate-100">{r.n}</td>
                  <td className="py-2 px-3 text-right font-bold text-[var(--accent-text)]">
                    {r.prom.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-300">{r.std.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{r.min.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{r.p10.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{r.p90.toFixed(2)}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{r.max.toFixed(2)}</td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Sin resultados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-navy-800 text-xs text-slate-400 tabular-nums">
            <span>
              Página {page} de {totalPages} ({filteredSorted.length} combinaciones)
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Página anterior"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="p-1.5 rounded-lg border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                aria-label="Página siguiente"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
