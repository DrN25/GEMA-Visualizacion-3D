import { useMemo } from 'react';
import { getActiveHoleDetail, useAppStore } from '../../store/useAppStore';
import { CHART_SERIES_PALETTE } from '../../config/constants';
import ScatterPlotChart, { type ScatterTrace } from '../charts/ScatterPlotChart';
import ExpandableChartCard from '../ui/ExpandableChartCard';

export default function DrillholeAnalysisView() {
  const { project, selectedHole } = useAppStore();
  const detail = useAppStore(getActiveHoleDetail);
  const activeHoleId = detail?.hole_id || selectedHole;

  const ucsTraces = useMemo<ScatterTrace[]>(() => {
    if (!detail?.ucs_depth_series?.length) return [];
    return [
      {
        name: 'UCS Lab',
        color: '#1D4ED8',
        connect: true,
        points: detail.ucs_depth_series.map((p) => ({
          x: p.ucs,
          y: p.depth,
          label: p.sample_id,
        })),
      },
    ];
  }, [detail]);

  const elasTraces = useMemo<ScatterTrace[]>(() => {
    if (!detail?.elastic_series?.length) return [];
    return [
      {
        name: 'Constantes Elásticas',
        color: '#16A34A',
        connect: false,
        points: detail.elastic_series.map((p) => ({
          x: p.poisson,
          y: p.young,
          label: p.sample_id,
        })),
      },
    ];
  }, [detail]);

  const cdTraces = useMemo<ScatterTrace[]>(() => {
    if (!detail?.logical_assays?.length) return [];
    return detail.logical_assays
      .filter((a) => a.test_code === 'CD')
      .map((a, idx) => {
        const pts = (a.rows || [])
          .filter(
            (r) =>
              r.NORMAL_STRESS !== null &&
              r.NORMAL_STRESS !== undefined &&
              r.SHEAR_STRESS !== null &&
              r.SHEAR_STRESS !== undefined,
          )
          .map((r) => ({ x: Number(r.NORMAL_STRESS), y: Number(r.SHEAR_STRESS), label: a.assay_key }))
          .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
          .sort((p1, p2) => p1.x - p2.x);
        return {
          name: a.assay_key,
          color: CHART_SERIES_PALETTE[idx % CHART_SERIES_PALETTE.length],
          points: pts,
          connect: true,
        };
      })
      .filter((t) => t.points.length > 0);
  }, [detail]);

  const txTraces = useMemo<ScatterTrace[]>(() => {
    if (!detail?.logical_assays?.length) return [];
    return detail.logical_assays
      .filter((a) => a.test_code === 'TX')
      .map((a, idx) => {
        const pts = (a.rows || [])
          .filter(
            (r) =>
              r.SIGMA_3 !== null &&
              r.SIGMA_3 !== undefined &&
              r.SIGMA_1 !== null &&
              r.SIGMA_1 !== undefined,
          )
          .map((r) => ({ x: Number(r.SIGMA_3), y: Number(r.SIGMA_1), label: a.assay_key }))
          .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
          .sort((p1, p2) => p1.x - p2.x);
        return {
          name: a.assay_key,
          color: CHART_SERIES_PALETTE[(idx + 1) % CHART_SERIES_PALETTE.length],
          points: pts,
          connect: true,
        };
      })
      .filter((t) => t.points.length > 0);
  }, [detail]);

  const subtitle = `Sondaje ${activeHoleId || '—'} · Proyecto ${project}`;

  return (
    <div className="space-y-4 view-dashboard text-left">
      <div>
        <h2 className="text-lg font-black tracking-wide text-slate-100">
          Análisis Geomecánico Integral – {activeHoleId || '—'} ({project})
        </h2>
        <p className="text-xs text-slate-400 tabular-nums">
          {detail?.logical_assays.length ?? 0} ensayos lógicos ({detail?.measurements_count ?? 0}{' '}
          mediciones) · {detail?.lgg_count ?? 0} tramos de logueo LGG en este sondaje.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ExpandableChartCard
          title="Perfil de Resistencia UCS (MPa) vs Profundidad"
          subtitle={subtitle}
          renderModalContent={() => (
            <ScatterPlotChart
              xLabel="Resistencia Uniaxial UCS (MPa)"
              yLabel="Profundidad (m)"
              traces={ucsTraces}
              reverseY
              emptyText={`Sin ensayos UCS registrados en ${activeHoleId}`}
              height={460}
            />
          )}
        >
          <ScatterPlotChart
            xLabel="UCS (MPa)"
            yLabel="Profundidad (m)"
            traces={ucsTraces}
            reverseY
            emptyText={`Sin ensayos UCS registrados en ${activeHoleId}`}
            height={285}
          />
        </ExpandableChartCard>

        <ExpandableChartCard
          title="Módulo de Young (GPa) vs Relación de Poisson (ν)"
          subtitle={subtitle}
          renderModalContent={() => (
            <ScatterPlotChart
              xLabel="Relación de Poisson (ν)"
              yLabel="Módulo de Young E (GPa)"
              traces={elasTraces}
              emptyText={`Sin constantes elásticas registradas en ${activeHoleId}`}
              height={460}
            />
          )}
        >
          <ScatterPlotChart
            xLabel="Relación de Poisson (ν)"
            yLabel="Módulo de Young E (GPa)"
            traces={elasTraces}
            emptyText={`Sin constantes elásticas registradas en ${activeHoleId}`}
            height={285}
          />
        </ExpandableChartCard>

        <ExpandableChartCard
          title="Corte Directo: Esfuerzo Cortante τ vs Normal σn"
          subtitle={subtitle}
          renderModalContent={() => (
            <ScatterPlotChart
              xLabel="Esfuerzo Normal σn (MPa)"
              yLabel="Esfuerzo Cortante τ (MPa)"
              traces={cdTraces}
              emptyText={`Sin ensayos de Corte Directo en ${activeHoleId}`}
              height={460}
              forceZeroOrigin
            />
          )}
        >
          <ScatterPlotChart
            xLabel="σn (MPa)"
            yLabel="τ (MPa)"
            traces={cdTraces}
            emptyText={`Sin ensayos de Corte Directo en ${activeHoleId}`}
            height={285}
            forceZeroOrigin
          />
        </ExpandableChartCard>

        <ExpandableChartCard
          title="Compresión Triaxial: Esfuerzo Máximo σ1 vs Confinamiento σ3"
          subtitle={subtitle}
          renderModalContent={() => (
            <ScatterPlotChart
              xLabel="Confinamiento σ3 (MPa)"
              yLabel="Esfuerzo Principal Mayor σ1 (MPa)"
              traces={txTraces}
              emptyText={`Sin ensayos Triaxiales en ${activeHoleId}`}
              height={460}
              forceZeroOrigin
            />
          )}
        >
          <ScatterPlotChart
            xLabel="σ3 (MPa)"
            yLabel="σ1 (MPa)"
            traces={txTraces}
            emptyText={`Sin ensayos Triaxiales en ${activeHoleId}`}
            height={285}
            forceZeroOrigin
          />
        </ExpandableChartCard>
      </div>
    </div>
  );
}
