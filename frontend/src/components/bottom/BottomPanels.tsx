import { useAppStore } from '../../store/useAppStore';
import UcsBoxplotChart from '../charts/UcsBoxplotChart';
import UcsHistogramChart from '../charts/UcsHistogramChart';
import ExpandableChartCard from '../ui/ExpandableChartCard';

export default function BottomPanels() {
  const { bootstrap, project, selectedLito, setSelectedLito } = useAppStore();
  const rows = bootstrap?.ucs_stats?.rows ?? [];
  const valuesMap = bootstrap?.ucs_stats?.values_by_combo ?? {};

  const activeStat = rows.find((r) => r.combo_key === selectedLito) ?? rows[0] ?? null;
  const activeVals = activeStat ? valuesMap[activeStat.combo_key] ?? [] : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
      {/* 1. Boxplot Top 8 + Modal */}
      <ExpandableChartCard
        title={`Comportamiento UCS (${project})`}
        modalTitle={`Comportamiento UCS por Combinación — ${project} (Top 8)`}
        subtitle="Distribución de cuartiles Q1–Q3, mediana, rango min–máx y percentiles P10–P90"
        renderModalContent={() => (
          <UcsBoxplotChart
            rows={rows}
            maxCombos={8}
            height={500}
            emptyText={`Sin ensayos UCS/CE registrados en ${project}`}
            xAxisTitle="Combinación LITO1 | 2 | 3 (Top 8)"
            selectedCombo={activeStat?.combo_key}
            onSelectCombo={setSelectedLito}
          />
        )}
      >
        <UcsBoxplotChart
          rows={rows}
          maxCombos={8}
          height={260}
          emptyText={`Sin ensayos UCS/CE registrados en ${project}`}
          xAxisTitle="Combinación LITO1 | 2 | 3 (Top 8)"
          selectedCombo={activeStat?.combo_key}
          onSelectCombo={setSelectedLito}
        />
      </ExpandableChartCard>

      {/* 2. Histograma Dinámico + Modal */}
      <ExpandableChartCard
        title={`Resumen – ${activeStat?.combo_key || 'Sin datos'}`}
        modalTitle={`Histograma Real UCS – ${activeStat?.combo_key || project}`}
        subtitle={
          activeStat
            ? `${activeStat.familia} · N = ${activeStat.n} · Promedio = ${activeStat.prom.toFixed(1)} MPa · P10–P90 = ${activeStat.p10.toFixed(1)}–${activeStat.p90.toFixed(1)} MPa`
            : `Proyecto ${project}`
        }
        renderModalContent={() => (
          <UcsHistogramChart stat={activeStat} values={activeVals} projectName={project} height={490} />
        )}
      >
        <UcsHistogramChart stat={activeStat} values={activeVals} projectName={project} height={260} />
      </ExpandableChartCard>

      {/* 3. Tabla Resumen Interactiva */}
      <section className="surface-card rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-2.5 border-b border-navy-800 bg-navy-900 flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-100">
          <span>Combinaciones UCS ({rows.length})</span>
          <span className="text-[10px] font-bold text-[var(--accent-text)] normal-case">
            Clic para graficar
          </span>
        </div>
        <div className="flex-1 max-h-[280px] overflow-y-auto">
          <table className="w-full text-[11px] border-collapse tabular-nums">
            <thead className="sticky top-0 z-10 bg-navy-900 text-slate-300 border-b border-navy-800">
              <tr>
                <th className="py-2 px-2.5 text-left">Litología</th>
                <th className="py-2 px-2 text-right">N°</th>
                <th className="py-2 px-2 text-right">UCS Prom.</th>
                <th className="py-2 px-2.5 text-right">P10 - P90</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800/70">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    Sin registros UCS
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isAct = activeStat?.combo_key === r.combo_key;
                  return (
                    <tr
                      key={r.combo_key}
                      onClick={() => setSelectedLito(r.combo_key)}
                      className={`cursor-pointer transition-colors ${
                        isAct
                          ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent)] text-[#0F172A] dark:text-white font-bold'
                          : 'hover:bg-navy-900/70 text-slate-200'
                      }`}
                    >
                      <td className="py-1.5 px-2.5 flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0 border"
                          style={{ backgroundColor: r.meta.bg, borderColor: r.meta.border }}
                        />
                        <span className="truncate">{r.combo_key}</span>
                      </td>
                      <td className="py-1.5 px-2 text-right">{r.n}</td>
                      <td className="py-1.5 px-2 text-right">{r.prom.toFixed(1)}</td>
                      <td className="py-1.5 px-2.5 text-right">
                        {r.p10.toFixed(1)} – {r.p90.toFixed(1)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
