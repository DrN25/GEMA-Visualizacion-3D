import { useMemo, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { LogicalAssay } from '../../types/geomechanics';
import { TEST_BADGE_STYLES } from '../../config/constants';
import { firstRowVal, fmtNum } from '../../utils/format';
import ScatterPlotChart, { type EnvelopeLine } from '../charts/ScatterPlotChart';
import ChartModal from '../ui/ChartModal';

function KpiBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-navy-800 bg-navy-900 px-2.5 py-2">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-0.5 text-xs font-extrabold text-slate-100 tabular-nums truncate" title={value}>
        {value}
      </div>
    </div>
  );
}

export default function AssayDetailCard({ assay }: { assay: LogicalAssay }) {
  const tc = assay.test_code;
  const badgeStyle = TEST_BADGE_STYLES[tc] || { bg: '#006AE6', text: '#FFFFFF' };
  const rows = assay.rows || [];
  const [modalOpen, setModalOpen] = useState(false);

  const lab = String(firstRowVal(rows, 'LABORATORIO') || '—');
  const sector = String(firstRowVal(rows, 'SECTOR') || '—');
  const obs = String(firstRowVal(rows, 'OBSERVACION') || '');

  const cdData = useMemo(() => {
    if (tc !== 'CD') return null;
    const coh = firstRowVal<number>(rows, 'CD_COHESION');
    const fri = firstRowVal<number>(rows, 'CD_FRICCION');
    const area = firstRowVal<number>(rows, 'CD_AREA');
    const frac = String(firstRowVal(rows, 'CD_FRACTURA') || '—');

    const stages: { idx: number; sn: number | null; sh: number | null }[] = [];
    const pts: { x: number; y: number; label: string }[] = [];
    rows.forEach((r, i) => {
      let sn = r.NORMAL_STRESS ?? null;
      let sh = r.SHEAR_STRESS ?? null;
      if (
        (sn === null || !Number.isFinite(sn)) &&
        r.NORMAL_KPA !== null &&
        r.NORMAL_KPA !== undefined &&
        Number.isFinite(r.NORMAL_KPA)
      ) {
        sn = Number(r.NORMAL_KPA) / 1000;
      }
      if (
        (sh === null || !Number.isFinite(sh)) &&
        r.SHEAR_KPA !== null &&
        r.SHEAR_KPA !== undefined &&
        Number.isFinite(r.SHEAR_KPA)
      ) {
        sh = Number(r.SHEAR_KPA) / 1000;
      }
      if (sn !== null && sh !== null && Number.isFinite(sn) && Number.isFinite(sh)) {
        pts.push({ x: sn, y: sh, label: `Etapa ${i + 1}` });
      }
      stages.push({ idx: i + 1, sn, sh });
    });

    let envelope: EnvelopeLine | null = null;
    if (pts.length > 0 && coh !== null && fri !== null && Number.isFinite(coh) && Number.isFinite(fri)) {
      const maxX = Math.max(...pts.map((p) => p.x)) * 1.08;
      const tanPhi = Math.tan((fri * Math.PI) / 180);
      envelope = {
        x1: 0,
        y1: coh,
        x2: maxX,
        y2: coh + tanPhi * maxX,
        label: `Mohr-Coulomb (c=${coh.toFixed(3)} MPa, φ=${fri.toFixed(1)}°)`,
      };
    }

    return { coh, fri, area, frac, stages, pts, envelope };
  }, [tc, rows]);

  const txData = useMemo(() => {
    if (tc !== 'TX') return null;
    const sigCi = firstRowVal<number>(rows, 'TX_RESISTENCIA');
    const mi = firstRowVal<number>(rows, 'TX_MI');
    const coh = firstRowVal<number>(rows, 'TX_COHESION');
    const fri = firstRowVal<number>(rows, 'TX_FRICCION');

    const stages: { label: string; s3: number | null; s1: number | null; rot: string }[] = [];
    const pts: { x: number; y: number; label: string }[] = [];
    rows.forEach((r, i) => {
      const s3 = r.SIGMA_3 ?? null;
      const s1 = r.SIGMA_1 ?? null;
      const rot = String(r.TX_ROTURA || '—');
      const sid = String(r.SAMPLE_ID || i + 1);
      const label = sid.includes('-') ? sid.split('-').pop() || sid : sid;
      if (s3 !== null && s1 !== null && Number.isFinite(s3) && Number.isFinite(s1)) {
        pts.push({ x: s3, y: s1, label: `Etapa ${label}` });
      }
      stages.push({ label, s3, s1, rot });
    });
    return { sigCi, mi, coh, fri, stages, pts };
  }, [tc, rows]);

  return (
    <div className="mt-3 rounded-xl border border-navy-800 bg-navy-950 overflow-hidden shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-navy-800 bg-navy-900">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-black"
            style={{ backgroundColor: badgeStyle.bg, color: badgeStyle.text }}
          >
            {tc}
          </span>
          <span className="text-xs font-extrabold text-slate-100">{assay.assay_key}</span>
          <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
            {fmtNum(assay.from_m)} – {fmtNum(assay.to_m)} m
          </span>
          {(tc === 'CD' || tc === 'TX' || assay.n_stages > 1) && (
            <span className="rounded bg-[var(--accent-soft)] border border-[#1E4E79]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
              {assay.n_stages > 1 ? `${assay.n_stages} etapas` : '1 medición'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
          <span
            className="lito-chip rounded px-1.5 py-0.5 font-bold border"
            style={{
              backgroundColor: assay.combo_meta.bg,
              color: assay.combo_meta.text,
              borderColor: assay.combo_meta.border,
            }}
          >
            {assay.combo_meta.display_text}
          </span>
          <span>Lab: {lab}</span>
          <span>Sector: {sector}</span>
        </div>
      </div>

      <div className="p-3 space-y-2.5">
        {tc === 'CD' && cdData && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <KpiBox label="Cohesión c" value={fmtNum(cdData.coh, 3, ' MPa')} />
              <KpiBox label="Fricción φ" value={fmtNum(cdData.fri, 2, '°')} />
              <KpiBox label="Área" value={fmtNum(cdData.area, 2, ' cm²')} />
              <KpiBox label="Fractura" value={cdData.frac} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              <div className="overflow-x-auto rounded-lg border border-navy-800">
                <table className="w-full text-[11px] border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-navy-900 text-slate-300 border-b border-navy-800">
                      <th className="py-1.5 px-2 text-left font-bold">#</th>
                      <th className="py-1.5 px-2 text-right font-bold">σn (MPa)</th>
                      <th className="py-1.5 px-2 text-right font-bold">τ (MPa)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-800">
                    {cdData.stages.map((st) => (
                      <tr key={st.idx}>
                        <td className="py-1 px-2 text-slate-400">{st.idx}</td>
                        <td className="py-1 px-2 text-right font-semibold text-slate-100">{fmtNum(st.sn, 3)}</td>
                        <td className="py-1 px-2 text-right font-bold text-purple-800 dark:text-purple-300">
                          {fmtNum(st.sh, 3)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-navy-800 bg-navy-900/50 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold text-slate-300">
                    Curva Mohr-Coulomb (τ vs σn)
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    title="Ver curva Corte Directo en pantalla completa"
                    aria-label={`Ampliar curva Corte Directo ${assay.assay_key}`}
                    className="w-7 h-7 grid place-items-center rounded-lg border border-navy-800 bg-navy-950 text-slate-200 hover:bg-[var(--accent)] hover:text-white hover:border-[var(--accent)] shadow-sm transition-colors"
                  >
                    <Maximize2 size={13} aria-hidden="true" />
                  </button>
                </div>
                <ScatterPlotChart
                  xLabel="σn (MPa)"
                  yLabel="τ (MPa)"
                  traces={[{ name: assay.assay_key, color: '#9333EA', points: cdData.pts, connect: true }]}
                  envelope={cdData.envelope}
                  emptyText="Sin etapas válidas"
                  height={165}
                  forceZeroOrigin
                />
              </div>
            </div>

            <ChartModal
              open={modalOpen}
              onClose={() => setModalOpen(false)}
              title={`Corte Directo (CD) — ${assay.assay_key}`}
              subtitle={`Profundidad ${fmtNum(assay.from_m)} – ${fmtNum(assay.to_m)} m · Lab: ${lab} · Fractura: ${cdData.frac}`}
              badges={
                <span className="rounded-md border border-purple-700/30 bg-purple-100 px-2.5 py-1 text-[11px] font-bold text-purple-950 dark:border-purple-400/35 dark:bg-purple-950/75 dark:text-purple-100 tabular-nums">
                  c = {fmtNum(cdData.coh, 3, ' MPa')} · φ = {fmtNum(cdData.fri, 2, '°')}
                </span>
              }
            >
              <ScatterPlotChart
                xLabel="Esfuerzo Normal σn (MPa)"
                yLabel="Esfuerzo Cortante τ (MPa)"
                traces={[{ name: assay.assay_key, color: '#9333EA', points: cdData.pts, connect: true }]}
                envelope={cdData.envelope}
                emptyText="Sin etapas válidas de Corte Directo"
                height={430}
                forceZeroOrigin
              />
            </ChartModal>
          </>
        )}

        {tc === 'TX' && txData && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <KpiBox label="σci (HB)" value={fmtNum(txData.sigCi, 2, ' MPa')} />
              <KpiBox label="Parámetro mi" value={fmtNum(txData.mi, 2)} />
              <KpiBox label="Cohesión c" value={fmtNum(txData.coh, 2, ' MPa')} />
              <KpiBox label="Fricción φ" value={fmtNum(txData.fri, 2, '°')} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              <div className="overflow-x-auto rounded-lg border border-navy-800">
                <table className="w-full text-[11px] border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-navy-900 text-slate-300 border-b border-navy-800">
                      <th className="py-1.5 px-2 text-left font-bold">Etapa</th>
                      <th className="py-1.5 px-2 text-right font-bold">σ3 (MPa)</th>
                      <th className="py-1.5 px-2 text-right font-bold">σ1 (MPa)</th>
                      <th className="py-1.5 px-2 text-center font-bold">Rot.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-800">
                    {txData.stages.map((st, idx) => (
                      <tr key={idx}>
                        <td className="py-1 px-2 font-semibold text-slate-200">{st.label}</td>
                        <td className="py-1 px-2 text-right text-slate-100">{fmtNum(st.s3, 1)}</td>
                        <td className="py-1 px-2 text-right font-bold text-rose-800 dark:text-rose-300">
                          {fmtNum(st.s1, 1)}
                        </td>
                        <td className="py-1 px-2 text-center text-slate-400">{st.rot}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-navy-800 bg-navy-900/50 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold text-slate-300">
                    Curva Triaxial (σ1 vs σ3)
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    title="Ver curva Triaxial en pantalla completa"
                    aria-label={`Ampliar curva Triaxial ${assay.assay_key}`}
                    className="w-7 h-7 grid place-items-center rounded-lg border border-navy-800 bg-navy-950 text-slate-200 hover:bg-[var(--accent)] hover:text-white hover:border-[var(--accent)] shadow-sm transition-colors"
                  >
                    <Maximize2 size={13} aria-hidden="true" />
                  </button>
                </div>
                <ScatterPlotChart
                  xLabel="σ3 (MPa)"
                  yLabel="σ1 (MPa)"
                  traces={[{ name: assay.assay_key, color: '#DC2626', points: txData.pts, connect: true }]}
                  emptyText="Sin etapas válidas"
                  height={165}
                  forceZeroOrigin
                />
              </div>
            </div>

            <ChartModal
              open={modalOpen}
              onClose={() => setModalOpen(false)}
              title={`Compresión Triaxial (TX) — ${assay.assay_key}`}
              subtitle={`Profundidad ${fmtNum(assay.from_m)} – ${fmtNum(assay.to_m)} m · Lab: ${lab} · Sector: ${sector}`}
              badges={
                <span className="rounded-md border border-rose-700/30 bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-950 dark:border-rose-400/35 dark:bg-rose-950/75 dark:text-rose-100 tabular-nums">
                  σci = {fmtNum(txData.sigCi, 2, ' MPa')} · mi = {fmtNum(txData.mi, 2)} · c ={' '}
                  {fmtNum(txData.coh, 2, ' MPa')} · φ = {fmtNum(txData.fri, 2, '°')}
                </span>
              }
            >
              <ScatterPlotChart
                xLabel="Esfuerzo Confinante σ3 (MPa)"
                yLabel="Esfuerzo Principal Mayor σ1 (MPa)"
                traces={[{ name: assay.assay_key, color: '#DC2626', points: txData.pts, connect: true }]}
                emptyText="Sin etapas válidas de Triaxial"
                height={430}
                forceZeroOrigin
              />
            </ChartModal>
          </>
        )}

        {tc === 'UCS' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiBox label="Resistencia UCS" value={fmtNum(firstRowVal(rows, 'UCS_LAB'), 2, ' MPa')} />
            <KpiBox label="Diámetro" value={fmtNum(firstRowVal(rows, 'UCS_DIAMETRO'), 1, ' mm')} />
            <KpiBox label="Carga rotura" value={fmtNum(firstRowVal(rows, 'UCS_CARGA'), 2, ' kN')} />
            <KpiBox label="Tipo rotura" value={String(firstRowVal(rows, 'UCS_ROTURA') || '—')} />
          </div>
        )}

        {tc === 'CE' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiBox label="Módulo Young E" value={fmtNum(firstRowVal(rows, 'YOUNG_MODULUS'), 2, ' GPa')} />
            <KpiBox label="Relación Poisson ν" value={fmtNum(firstRowVal(rows, 'POISSON_RATIO'), 3)} />
            <KpiBox label="UCS asociada" value={fmtNum(firstRowVal(rows, 'UCS_LAB'), 2, ' MPa')} />
            <KpiBox label="Longitud muestra" value={fmtNum(firstRowVal(rows, 'LONGITUD'), 2, ' m')} />
          </div>
        )}

        {tc === 'TI' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiBox label="Tracción σt (MPa)" value={fmtNum(firstRowVal(rows, 'TI_MPA'), 2, ' MPa')} />
            <KpiBox label="Tracción (kg/cm²)" value={fmtNum(firstRowVal(rows, 'TI_KGCM2'), 1, ' kg/cm²')} />
            <KpiBox label="Carga promedio" value={fmtNum(firstRowVal(rows, 'TI_CARGA'), 2, ' kN')} />
            <KpiBox label="Obs. Tracción" value={String(firstRowVal(rows, 'TI_OBS') || '—')} />
          </div>
        )}

        {tc !== 'CD' && tc !== 'TX' && tc !== 'UCS' && tc !== 'CE' && tc !== 'TI' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <KpiBox label="Peso unitario γ" value={fmtNum(firstRowVal(rows, 'PESO_UNITARIO'), 3, ' g/cm³')} />
            <KpiBox label="Longitud muestra" value={fmtNum(firstRowVal(rows, 'LONGITUD'), 2, ' m')} />
            <KpiBox label="Tipo ensayo" value={String(firstRowVal(rows, 'TEST_TYPE') || tc)} />
            <KpiBox label="Registros" value={String(rows.length)} />
          </div>
        )}

        {obs && (
          <div className="rounded-lg border border-amber-700/35 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200">
            <span className="font-bold">Observación:</span> {obs}
          </div>
        )}
      </div>
    </div>
  );
}
