import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Layers,
  LayoutList,
  LineChart,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  getActiveHoleDetail,
  getActiveHoleStructures,
  useAppStore,
} from '../../store/useAppStore';
import {
  SUBTABS,
  TEST_BADGE_STYLES,
  TEST_COLORS,
  TEST_NAMES_FULL,
  TEST_ORDER,
} from '../../config/constants';
import { fmtCoord } from '../../utils/format';
import AssayDetailCard from './AssayDetailCard';
import LithologyProfileChart from './LithologyProfileChart';
import ExpandableChartCard from '../ui/ExpandableChartCard';
import ScatterPlotChart from '../charts/ScatterPlotChart';

const SUBTAB_ICONS: Record<string, typeof LayoutList> = {
  Resumen: LayoutList,
  'Litología': Layers,
  Ensayos: FlaskConical,
  'Gráficos': LineChart,
};

const PAGE_SIZE = 8;

export default function DrillholePanel() {
  const detail = useAppStore(getActiveHoleDetail);
  const structures = useAppStore(getActiveHoleStructures);
  const {
    selectedHole,
    activeSubtab,
    setActiveSubtab,
    selectedTestType,
    setSelectedTestType,
    selectedAssay,
    selectAssay,
    clearSelectedAssay,
    isLoadingHole,
    isLoadingStructures,
  } = useAppStore();

  const [litoSearch, setLitoSearch] = useState('');
  const [litoPage, setLitoPage] = useState(1);
  const [ensSearch, setEnsSearch] = useState('');
  const [ensPage, setEnsPage] = useState(1);

  const logicalAssays = detail?.logical_assays ?? [];
  const counts = detail?.assay_counts ?? { UCS: 0, CE: 0, TI: 0, CD: 0, TX: 0, PF: 0, total: 0 };

  const filteredAssays = useMemo(() => {
    if (selectedTestType === 'ALL') return logicalAssays;
    return logicalAssays.filter((a) => a.test_code === selectedTestType);
  }, [logicalAssays, selectedTestType]);

  const activeAssayObj = useMemo(() => {
    if (!selectedAssay) return null;
    return (
      filteredAssays.find(
        (a) => a.assay_key === selectedAssay.assay_key && a.test_code === selectedAssay.test_code,
      ) ||
      logicalAssays.find((a) => a.assay_key === selectedAssay.assay_key) ||
      null
    );
  }, [selectedAssay, filteredAssays, logicalAssays]);

  const filteredLgg = useMemo(() => {
    const rows = detail?.lgg_rows ?? [];
    const q = litoSearch.trim().toUpperCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.COMBINACION.toUpperCase().includes(q) ||
        r.FAMILIA.toUpperCase().includes(q) ||
        String(r.RESISTENCIA || '').toUpperCase().includes(q),
    );
  }, [detail, litoSearch]);

  const filteredEns = useMemo(() => {
    const rows = detail?.ensayos_rows ?? [];
    const q = ensSearch.trim().toUpperCase();
    if (!q) return rows;
    return rows.filter((r) =>
      Object.values(r).some((v) => v !== null && v !== undefined && String(v).toUpperCase().includes(q)),
    );
  }, [detail, ensSearch]);

  const ucsTraces = useMemo(() => {
    if (!detail?.ucs_depth_series?.length) return [];
    return [
      {
        name: detail.hole_id,
        color: '#1D4ED8',
        connect: true,
        points: detail.ucs_depth_series.map((p) => ({
          x: p.ucs,
          y: p.depth,
          label: `${p.sample_id} (${p.color ? 'UCS' : ''})`,
        })),
      },
    ];
  }, [detail]);

  const meta = detail?.meta;

  return (
    <section
      aria-label="Ficha interactiva del taladro activo"
      className="surface-card rounded-xl flex flex-col overflow-hidden"
    >
      {/* Cabecera azul marino corporativa */}
      <div className="bg-[#0F2942] dark:bg-[#0B1426] px-4 py-3 text-white space-y-1.5 border-b border-navy-800">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-black tracking-wide truncate text-white">
              Taladro: {detail?.hole_id || selectedHole || '—'}
            </h3>
            {isLoadingHole && (
              <span className="w-3.5 h-3.5 rounded-full border-2 border-[#7DD3FC] border-t-transparent animate-spin shrink-0" />
            )}
          </div>
          <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10.5px] font-extrabold text-white uppercase">
            {meta?.proyecto || 'Ferrobamba'}
          </span>
        </div>

        <div className="text-[11px] text-[#F1F5F9] space-y-0.5 tabular-nums">
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            <span>Campaña: {meta?.campania || '—'}</span>
            <span className="opacity-60">|</span>
            <span>Sector: {meta?.sector || '—'}</span>
            <span className="opacity-60">|</span>
            <span>Prof. total: {meta ? `${meta.eoh.toFixed(1)} m` : '—'}</span>
          </div>
          <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-sky-100">
            <span>E: {fmtCoord(meta?.east)}</span>
            <span className="opacity-60">|</span>
            <span>N: {fmtCoord(meta?.north)}</span>
            <span className="opacity-60">|</span>
            <span>Elev.: {fmtCoord(meta?.rl, 1, ' m')}</span>
            <span className="opacity-60">|</span>
            <span>Az: {fmtCoord(meta?.az, 1, '°')}</span>
            <span className="opacity-60">|</span>
            <span>Dip: {fmtCoord(meta?.dip, 1, '°')}</span>
          </div>
        </div>
      </div>

      {/* Subtabs Bar */}
      <div className="flex flex-wrap gap-1 px-3 py-2 border-b border-navy-800 bg-navy-900">
        {SUBTABS.map((tab) => {
          const active = activeSubtab === tab;
          const TabIcon = SUBTAB_ICONS[tab] || LayoutList;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveSubtab(tab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold border transition-colors ${
                active
                  ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] shadow-sm'
                  : 'border-transparent text-slate-300 hover:text-slate-100 hover:bg-navy-850'
              }`}
            >
              <TabIcon
                size={13}
                aria-hidden="true"
                className={active ? 'text-[var(--active-text)]' : 'text-[#006AE6] dark:text-[#38BDF8]'}
              />
              <span>{tab}</span>
            </button>
          );
        })}
      </div>

      {/* Subtab Content */}
      <div className="p-3.5 flex-1">
        {!detail ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Cargando información del sondaje...
          </div>
        ) : activeSubtab === 'Resumen' ? (
          <div className="space-y-3">
            {/* Assay type filter buttons */}
            <div>
              <div className="text-[10.5px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
                Ensayos en el taladro
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTestType('ALL')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    selectedTestType === 'ALL'
                      ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] shadow-sm'
                      : 'border-navy-800 bg-navy-900 text-slate-200 hover:border-[var(--accent)]'
                  }`}
                >
                  <span>Todos</span>
                  <span
                    className={`rounded px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                      selectedTestType === 'ALL'
                        ? 'bg-black/20 dark:bg-sky-400/20 text-[var(--active-text)]'
                        : 'bg-navy-850 text-slate-100'
                    }`}
                  >
                    {counts.total ?? logicalAssays.length}
                  </span>
                </button>

                {TEST_ORDER.map((code) => {
                  const cnt = counts[code] ?? 0;
                  const isAct = selectedTestType === code;
                  const dotCol = TEST_COLORS[code] || '#1D4ED8';
                  const disabled = cnt === 0 && !isAct;
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={disabled}
                      title={TEST_NAMES_FULL[code]}
                      onClick={() => setSelectedTestType(code)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                        isAct
                          ? 'bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)] shadow-sm'
                          : disabled
                          ? 'border-navy-800 bg-navy-900/50 text-slate-400 opacity-50 cursor-not-allowed'
                          : 'border-navy-800 bg-navy-900 text-slate-100 hover:border-[var(--accent)]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotCol }} />
                      <span>{code}</span>
                      <span
                        className={`rounded px-1 py-0.2 font-mono text-[10px] tabular-nums ${
                          isAct ? 'bg-black/20 dark:bg-sky-400/20 text-[var(--active-text)]' : 'bg-navy-850 text-slate-200'
                        }`}
                      >
                        {cnt}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split: Assays List + Litho Profile */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
              {/* List Col */}
              <div className="xl:col-span-5 flex flex-col gap-1.5 min-h-[296px]">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11px] font-bold text-slate-200 tabular-nums">
                    {selectedTestType === 'ALL'
                      ? `Muestras (${filteredAssays.length})`
                      : `${selectedTestType} (${filteredAssays.length})`}
                  </span>
                  <button
                    type="button"
                    disabled={!activeAssayObj}
                    onClick={clearSelectedAssay}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                      activeAssayObj
                        ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white border-[var(--accent)] shadow-sm'
                        : 'border-navy-800 bg-navy-900 text-slate-400 opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw size={11} />
                    <span>Taladro completo</span>
                  </button>
                </div>

                <div className="relative flex-1 min-h-[268px]">
                  <div className="xl:absolute xl:inset-0 max-h-[268px] xl:max-h-none overflow-y-auto space-y-1 pr-0.5 custom-scrollbar">
                  {filteredAssays.length === 0 ? (
                    <div className="rounded-lg border border-navy-800 bg-navy-900/50 p-4 text-center text-xs text-slate-400">
                      Sin ensayos para este filtro.
                    </div>
                  ) : (
                    filteredAssays.map((it) => {
                      const isSel =
                        activeAssayObj?.assay_key === it.assay_key &&
                        activeAssayObj?.test_code === it.test_code;
                      const badge = TEST_BADGE_STYLES[it.test_code] || { bg: '#006AE6', text: '#FFFFFF' };
                      const depthTxt =
                        it.from_m !== null && it.to_m !== null
                          ? `${it.from_m.toFixed(2)}–${it.to_m.toFixed(2)} m`
                          : '—';
                      return (
                        <button
                          key={`${it.test_code}--${it.assay_key}`}
                          type="button"
                          onClick={() => void selectAssay(detail.hole_id, it.test_code, it.assay_key)}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                            isSel
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                              : 'border-navy-800 bg-navy-900/60 hover:border-[var(--accent)]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="rounded px-1.5 py-0.2 text-[9.5px] font-black shrink-0"
                                style={{ backgroundColor: badge.bg, color: badge.text }}
                              >
                                {it.test_code}
                              </span>
                              <span className="truncate text-[11px] font-extrabold text-slate-100">
                                {it.assay_key}
                              </span>
                            </span>
                            {it.n_stages > 1 && (
                              <span className="rounded bg-amber-100 border border-amber-700/30 px-1.5 py-0.2 font-mono text-[9.5px] font-bold text-amber-950 dark:bg-amber-950 dark:border-amber-500/40 dark:text-amber-200 shrink-0">
                                ×{it.n_stages}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400 tabular-nums">
                            <span>{depthTxt}</span>
                            <span className="font-semibold text-[var(--accent-text)] truncate">
                              {it.summary_metric || '—'}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                  </div>
                </div>
              </div>

              {/* Litho Profile Col */}
              <div className="xl:col-span-7">
                <LithologyProfileChart
                  detail={detail}
                  selectedAssay={activeAssayObj}
                  structures={structures}
                  isLoadingStructures={isLoadingStructures}
                  onSelectAssay={(it) => void selectAssay(detail.hole_id, it.test_code, it.assay_key)}
                />
              </div>
            </div>

            {activeAssayObj ? (
              <AssayDetailCard assay={activeAssayObj} />
            ) : (
              <div className="rounded-xl border border-dashed border-navy-800 bg-navy-900/60 px-3 py-3 text-center text-[11px] text-slate-400">
                Haz clic en un ensayo de la lista o en un anillo del gráfico 3D para hacer zoom al tramo LGG, ver LITO 1|2|3, estructuras (CD) y curvas de laboratorio.
              </div>
            )}
          </div>
        ) : activeSubtab === 'Litología' ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold border ${
                  detail.lito_source === 'logueo'
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-700/35 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-500/40'
                    : 'bg-amber-50 text-amber-950 border-amber-700/35 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-500/40'
                }`}
              >
                {detail.lito_source === 'logueo'
                  ? 'Fuente: Logueo Geotécnico General (LGG)'
                  : detail.lito_source === 'ensayos'
                  ? 'Fuente: Litología inferida desde ensayos especiales (sin LGG)'
                  : 'Sin registros litológicos'}
              </span>
              <div className="relative">
                <Search size={12} className="pointer-events-none absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  value={litoSearch}
                  onChange={(e) => {
                    setLitoSearch(e.target.value);
                    setLitoPage(1);
                  }}
                  placeholder="Filtrar litología..."
                  className="rounded-lg border border-navy-800 bg-navy-950 pl-7 pr-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {filteredLgg.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No hay registros litológicos para mostrar.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-navy-800">
                  <table className="w-full text-[11px] border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-navy-900 text-slate-300 uppercase text-[10px] border-b border-navy-800">
                        <th className="py-2 px-2.5 text-left font-bold">FROM</th>
                        <th className="py-2 px-2.5 text-left font-bold">TO</th>
                        <th className="py-2 px-2.5 text-left font-bold">COMBINACIÓN</th>
                        <th className="py-2 px-2.5 text-left font-bold">FAMILIA</th>
                        <th className="py-2 px-2.5 text-left font-bold">RES.</th>
                        <th className="py-2 px-2.5 text-right font-bold">FRAC.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-800">
                      {filteredLgg.slice((litoPage - 1) * PAGE_SIZE, litoPage * PAGE_SIZE).map((r, i) => (
                        <tr key={i} className="hover:bg-navy-900/60">
                          <td className="py-1.5 px-2.5 text-slate-100">{r.FROM ?? '—'}</td>
                          <td className="py-1.5 px-2.5 text-slate-100">{r.TO ?? '—'}</td>
                          <td className="py-1.5 px-2.5">
                            <span
                              className="lito-chip inline-block rounded px-1.5 py-0.5 text-[10px] font-bold border"
                              style={{
                                backgroundColor: r.meta.bg,
                                color: r.meta.text,
                                borderColor: r.meta.border,
                              }}
                            >
                              {r.COMBINACION}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-200">{r.FAMILIA}</td>
                          <td className="py-1.5 px-2.5 text-slate-400">{r.RESISTENCIA || '—'}</td>
                          <td className="py-1.5 px-2.5 text-right text-slate-400">{r.FRAC_NAT ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredLgg.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="tabular-nums">
                      Página {litoPage} de {Math.ceil(filteredLgg.length / PAGE_SIZE)} ({filteredLgg.length} tramos)
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label="Página anterior de litología"
                        disabled={litoPage <= 1}
                        onClick={() => setLitoPage((p) => p - 1)}
                        className="p-1 rounded border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="Página siguiente de litología"
                        disabled={litoPage >= Math.ceil(filteredLgg.length / PAGE_SIZE)}
                        onClick={() => setLitoPage((p) => p + 1)}
                        className="p-1 rounded border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : activeSubtab === 'Ensayos' ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-200 tabular-nums">
                {detail.measurements_count} mediciones de laboratorio
              </span>
              <div className="relative">
                <Search size={12} className="pointer-events-none absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  value={ensSearch}
                  onChange={(e) => {
                    setEnsSearch(e.target.value);
                    setEnsPage(1);
                  }}
                  placeholder="Buscar muestra o tipo..."
                  className="rounded-lg border border-navy-800 bg-navy-950 pl-7 pr-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {filteredEns.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No existen ensayos especiales para este sondaje.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-navy-800">
                  <table className="w-full text-[11px] border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-navy-900 text-slate-300 uppercase text-[10px] border-b border-navy-800">
                        {Object.keys(filteredEns[0]).map((col) => (
                          <th key={col} className="py-2 px-2 text-left whitespace-nowrap font-bold">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-800">
                      {filteredEns.slice((ensPage - 1) * PAGE_SIZE, ensPage * PAGE_SIZE).map((r, i) => (
                        <tr key={i} className="hover:bg-navy-900/60">
                          {Object.keys(filteredEns[0]).map((col) => {
                            const val = r[col];
                            return (
                              <td key={col} className="py-1.5 px-2 text-slate-200 whitespace-nowrap">
                                {val === null || val === undefined || val === '' ? '—' : String(val)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredEns.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="tabular-nums">
                      Página {ensPage} de {Math.ceil(filteredEns.length / PAGE_SIZE)}
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label="Página anterior de ensayos"
                        disabled={ensPage <= 1}
                        onClick={() => setEnsPage((p) => p - 1)}
                        className="p-1 rounded border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="Página siguiente de ensayos"
                        disabled={ensPage >= Math.ceil(filteredEns.length / PAGE_SIZE)}
                        onClick={() => setEnsPage((p) => p + 1)}
                        className="p-1 rounded border border-navy-800 bg-navy-900 text-slate-100 hover:bg-navy-850 disabled:opacity-45"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <ExpandableChartCard
            title={`UCS vs Profundidad – ${detail.hole_id}`}
            modalTitle={`Perfil UCS vs Profundidad — ${detail.hole_id}`}
            subtitle={`${meta?.proyecto || 'Ferrobamba'} · Prof. total ${meta ? `${meta.eoh.toFixed(1)} m` : '—'}`}
            renderModalContent={() => (
              <ScatterPlotChart
                xLabel="Resistencia Uniaxial UCS (MPa)"
                yLabel="Profundidad (m)"
                traces={ucsTraces}
                reverseY
                emptyText={`Sin datos UCS válidos en ${detail.hole_id}`}
                height={430}
              />
            )}
          >
            <ScatterPlotChart
              xLabel="UCS (MPa)"
              yLabel="Profundidad (m)"
              traces={ucsTraces}
              reverseY
              emptyText={`Sin datos UCS válidos en ${detail.hole_id}`}
              height={270}
            />
          </ExpandableChartCard>
        )}
      </div>
    </section>
  );
}
