import { useEffect, useMemo, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { TEST_COLORS } from '../../config/constants';
import type { HoleDetailPayload, LithoMeta, LogicalAssay, StructureItem } from '../../types/geomechanics';
import { computeAlphaHalfDz, computeZoomProfileData } from '../../utils/lithologyProfile';
import ChartModal from '../ui/ChartModal';
import FloatingTooltip from '../ui/FloatingTooltip';

interface Props {
  detail: HoleDetailPayload;
  selectedAssay: LogicalAssay | null;
  structures: StructureItem[];
  isLoadingStructures: boolean;
  onSelectAssay?: (assay: LogicalAssay) => void;
}

function ProfileColumnSvg({
  detail,
  selectedAssay,
  structures,
  onSelectAssay,
  height = 248,
  onStatsComputed,
}: {
  detail: HoleDetailPayload;
  selectedAssay: LogicalAssay | null;
  structures: StructureItem[];
  onSelectAssay?: (assay: LogicalAssay) => void;
  height?: number;
  onStatsComputed?: (info: { nTramo: number; nMuestra: number }) => void;
}) {
  const [hoverInfo, setHoverInfo] = useState<{
    clientX: number;
    clientY: number;
    lines: string[];
    borderColor?: string;
  } | null>(null);
  const clearHover = () => setHoverInfo(null);

  useEffect(() => {
    setHoverInfo(null);
  }, [detail.hole_id, selectedAssay?.assay_key, height]);

  useEffect(() => {
    if (!hoverInfo) return;
    const hide = () => setHoverInfo(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [hoverInfo]);
  const eohVal = detail.meta.eoh || 100;
  const isLarge = height >= 420;
  const W = isLarge ? 640 : 310;
  const H = height;
  const padTop = 14;
  const padBot = 14;
  const padLeft = isLarge ? 84 : selectedAssay ? 66 : 52;
  const padRight = selectedAssay ? (isLarge ? 152 : 106) : isLarge ? 64 : 24;
  const plotH = H - padTop - padBot;

  const zoomData = useMemo(() => {
    if (!selectedAssay) return null;
    return computeZoomProfileData(selectedAssay, detail.lgg_rows, eohVal);
  }, [selectedAssay, detail.lgg_rows, eohVal]);

  const { yMin, yMax } = useMemo(() => {
    if (zoomData && selectedAssay) {
      const spanZ = Math.max(zoomData.zMax - zoomData.zMin, 0.25);
      const padY = Math.max(spanZ * 0.08, 0.08);
      return { yMin: Math.max(0, zoomData.zMin - padY), yMax: zoomData.zMax + padY };
    }
    return { yMin: 0, yMax: eohVal };
  }, [zoomData, selectedAssay, eohVal]);

  const toY = (depth: number) => {
    const denom = Math.max(yMax - yMin, 1e-4);
    return padTop + ((depth - yMin) / denom) * plotH;
  };

  const yTicks = useMemo(() => {
    const count = isLarge ? 8 : 5;
    return Array.from({ length: count + 1 }, (_, i) => yMin + ((yMax - yMin) * i) / count);
  }, [yMin, yMax, isLarge]);

  const cdStructures = useMemo(() => {
    if (!selectedAssay || selectedAssay.test_code !== 'CD' || !zoomData) {
      return { lines: [], nTramo: 0, nMuestra: 0 };
    }
    const aFrom = Math.min(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
    const aTo = Math.max(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
    const spanZ = Math.max(zoomData.zMax - zoomData.zMin, 0.25);

    const sub = structures.filter(
      (s) => s.depth_m >= zoomData.zMin - 1e-3 && s.depth_m <= zoomData.zMax + 1e-3,
    );
    let nMuestra = 0;
    const lines = sub.map((s) => {
      const inSample = s.depth_m >= aFrom - 0.03 && s.depth_m <= aTo + 0.03;
      if (inSample) nMuestra++;
      const { dzHalf, hasAlpha } = computeAlphaHalfDz(s.alpha, spanZ);
      const y0 = s.depth_m - dzHalf;
      const y1 = s.depth_m + dzHalf;

      const tooltipLines = [
        `Estructura ${s.tipo_estructura}${s.nombre_estructura ? ` (${s.nombre_estructura})` : ''}`,
        `Prof.: ${s.depth_m.toFixed(2)} m (${inSample ? 'Dentro de muestra CD' : 'En tramo LGG'})`,
        hasAlpha && s.alpha !== null ? `Alpha (α testigo): ${s.alpha.toFixed(1)}°` : 'Alpha: S/D',
      ];
      if (s.beta !== null) tooltipLines.push(`Beta: ${s.beta.toFixed(0)}°`);
      if (s.dip !== null) {
        tooltipLines.push(`Dip: ${s.dip.toFixed(1)}°${s.azimuth !== null ? ` / Az: ${s.azimuth.toFixed(0)}°` : ''}`);
      }
      const extras: string[] = [];
      if (s.jrc10 !== null) extras.push(`JRC10: ${s.jrc10.toFixed(0)}`);
      if (s.rugosidad) extras.push(`Rug.: ${s.rugosidad}`);
      if (s.tipo_relleno1) extras.push(`Relleno: ${s.tipo_relleno1}`);
      if (extras.length) tooltipLines.push(extras.join(' · '));

      return { s, inSample, hasAlpha, y0, y1, tooltipLines };
    });
    onStatsComputed?.({ nTramo: lines.length, nMuestra });
    return { lines, nTramo: lines.length, nMuestra };
  }, [selectedAssay, zoomData, structures, onStatsComputed]);

  const colX = padLeft + 18;
  const colW = W - padLeft - padRight - 28;

  const spansToRender = useMemo(() => {
    if (zoomData) {
      return zoomData.spans.map((sp, i) => ({
        key: `${i}-${sp.fromM}-${sp.toM}`,
        fromM: sp.fromM,
        toM: sp.toM,
        meta: sp.meta,
      }));
    }
    return detail.spans.map((sp, i) => ({
      key: `${i}-${sp.from_m}-${sp.to_m}`,
      fromM: sp.from_m,
      toM: sp.to_m,
      meta: sp.meta,
    }));
  }, [zoomData, detail.spans]);

  const sampleBand = useMemo(() => {
    if (!selectedAssay || !zoomData) return null;
    const aFrom = Math.min(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
    const aTo = Math.max(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
    const spanZ = Math.max(zoomData.zMax - zoomData.zMin, 0.25);
    let lo = Math.max(zoomData.zMin, aFrom);
    let hi = Math.min(zoomData.zMax, aTo);
    if (hi - lo < spanZ * 0.025) {
      const mid = 0.5 * (aFrom + aTo);
      lo = Math.max(zoomData.zMin, mid - spanZ * 0.02);
      hi = Math.min(zoomData.zMax, mid + spanZ * 0.02);
    }
    return {
      aFrom,
      aTo,
      lo,
      hi,
      color: TEST_COLORS[selectedAssay.test_code] || '#1E4E79',
    };
  }, [selectedAssay, zoomData]);

  return (
    <div
      className="lito-chart-surface relative rounded-lg border border-navy-800 bg-navy-900/50 p-1.5"
      onMouseLeave={clearHover}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full overflow-visible"
        style={{ height }}
        onMouseLeave={clearHover}
      >
        {yTicks.map((tv, idx) => {
          const y = toY(tv);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={W - padRight + 4}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-navy-800"
                strokeDasharray="2 3"
              />
              <text
                x={padLeft - 7}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[9.5px] font-mono tabular-nums"
              >
                {tv.toFixed(selectedAssay ? 2 : 0)}
              </text>
            </g>
          );
        })}

        <text
          x={10}
          y={H / 2}
          textAnchor="middle"
          transform={`rotate(-90 10 ${H / 2})`}
          className="fill-slate-200 text-[10px] font-bold"
        >
          Profundidad (m)
        </text>

        {spansToRender.map((sp) => {
          const y0 = toY(sp.fromM);
          const y1 = toY(sp.toM);
          const hRect = Math.max(y1 - y0, 1.5);
          return (
            <rect
              key={sp.key}
              x={colX}
              y={y0}
              width={colW}
              height={hRect}
              fill={sp.meta.bg}
              stroke={sp.meta.border}
              strokeWidth={1}
              rx={2}
              className="cursor-pointer hover:opacity-90"
              onMouseMove={(ev) => {
                setHoverInfo({
                  clientX: ev.clientX,
                  clientY: ev.clientY,
                  borderColor: sp.meta.border,
                  lines: [
                    sp.meta.display_text,
                    sp.meta.group,
                    `Tramo: ${sp.fromM.toFixed(2)} – ${sp.toM.toFixed(2)} m`,
                  ],
                });
              }}
              onMouseLeave={clearHover}
            />
          );
        })}

        {!selectedAssay &&
          detail.logical_assays.map((it) => {
            if (it.mid_m === null) return null;
            const cy = toY(it.mid_m);
            const mx = colX + colW + 9;
            const col = TEST_COLORS[it.test_code] || '#1E4E79';
            return (
              <polygon
                key={`${it.test_code}-${it.assay_key}`}
                points={`${mx - 4},${cy} ${mx + 3.5},${cy - 3.5} ${mx + 3.5},${cy + 3.5}`}
                fill={col}
                stroke="#FFFFFF"
                strokeWidth={0.8}
                className="cursor-pointer"
                onClick={() => onSelectAssay?.(it)}
                onMouseMove={(ev) => {
                  setHoverInfo({
                    clientX: ev.clientX,
                    clientY: ev.clientY,
                    borderColor: col,
                    lines: [
                      `${it.test_code} · ${it.assay_key}`,
                      `Prof.: ${it.from_m ?? '—'}–${it.to_m ?? '—'} m`,
                      it.summary_metric || '',
                    ].filter(Boolean),
                  });
                }}
                onMouseLeave={clearHover}
              />
            );
          })}

        {sampleBand && (
          <g>
            <rect
              x={colX - 6}
              y={toY(sampleBand.lo)}
              width={colW + 12}
              height={Math.max(toY(sampleBand.hi) - toY(sampleBand.lo), 4)}
              fill="rgba(29, 78, 216, 0.14)"
              stroke={sampleBand.color}
              strokeWidth={2.3}
              rx={2.5}
            />
            <g transform={`translate(${colX + colW + 8}, ${0.5 * (toY(sampleBand.lo) + toY(sampleBand.hi))})`}>
              <rect
                x={0}
                y={-15}
                width={isLarge ? 124 : 92}
                height={29}
                rx={4}
                fill="#FFFFFF"
                stroke={sampleBand.color}
                strokeWidth={1.3}
              />
              <text x={6} y={-4} fill="#0F172A" className="text-[9.5px] font-black">
                {selectedAssay?.test_code}
              </text>
              <text x={6} y={8} fill="#334155" className="text-[8px] font-mono font-bold tabular-nums">
                {sampleBand.aFrom.toFixed(1)}–{sampleBand.aTo.toFixed(1)}m
              </text>
            </g>
          </g>
        )}

        {cdStructures.lines.map((st, idx) => {
          const xLeft = colX + 4;
          const xMid = colX + colW * 0.5;
          const xRight = colX + colW - 4;
          const py0 = toY(st.y0);
          const pyMid = toY(st.s.depth_m);
          const py1 = toY(st.y1);
          const strokeCol = st.inSample ? '#7E22CE' : '#1E293B';
          return (
            <g
              key={`${st.s.depth_m}-${idx}`}
              className="cursor-pointer"
              onMouseMove={(ev) => {
                setHoverInfo({
                  clientX: ev.clientX,
                  clientY: ev.clientY,
                  borderColor: strokeCol,
                  lines: st.tooltipLines,
                });
              }}
              onMouseLeave={clearHover}
            >
              <line
                x1={xLeft}
                y1={py0}
                x2={xRight}
                y2={py1}
                stroke={strokeCol}
                strokeWidth={st.inSample ? 2.7 : 1.6}
                strokeDasharray={st.hasAlpha ? undefined : '3 3'}
              />
              <circle
                cx={xMid}
                cy={pyMid}
                r={st.inSample ? 3.8 : 2.6}
                fill={strokeCol}
                stroke="#FFFFFF"
                strokeWidth={1}
              />
            </g>
          );
        })}
      </svg>

      <FloatingTooltip
        visible={Boolean(hoverInfo)}
        clientX={hoverInfo?.clientX ?? 0}
        clientY={hoverInfo?.clientY ?? 0}
        borderColor={hoverInfo?.borderColor}
      >
        {hoverInfo?.lines.map((ln, idx) => (
          <div key={idx} className={idx === 0 ? 'font-extrabold text-[var(--accent-text)]' : ''}>
            {ln}
          </div>
        ))}
      </FloatingTooltip>
    </div>
  );
}

export default function LithologyProfileChart({
  detail,
  selectedAssay,
  structures,
  isLoadingStructures,
  onSelectAssay,
}: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const eohVal = detail.meta.eoh || 100;

  const { comboList, badgeLabel, badgeKind, nTramo, nMuestra } = useMemo(() => {
    if (selectedAssay) {
      const z = computeZoomProfileData(selectedAssay, detail.lgg_rows, eohVal);
      const aFrom = Math.min(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
      const aTo = Math.max(selectedAssay.from_m ?? 0, selectedAssay.to_m ?? 0);
      const sub =
        selectedAssay.test_code === 'CD'
          ? structures.filter((s) => s.depth_m >= z.zMin - 1e-3 && s.depth_m <= z.zMax + 1e-3)
          : [];
      const nM = sub.filter((s) => s.depth_m >= aFrom - 0.03 && s.depth_m <= aTo + 0.03).length;
      return {
        comboList: z.combos,
        badgeLabel: z.sourceLabel,
        badgeKind: z.sourceLabel.includes('LGG') ? 'logueo' : 'ensayos',
        nTramo: sub.length,
        nMuestra: nM,
      };
    }

    const seen = new Set<string>();
    const combos: LithoMeta[] = [];
    for (const sp of detail.spans) {
      if (sp.combo_key !== 'SIN_LITO' && !seen.has(sp.combo_key)) {
        seen.add(sp.combo_key);
        combos.push(sp.meta);
      }
    }
    const labelMap = { logueo: 'Logueo LGG', ensayos: 'Desde ensayos', none: 'Sin registro' };
    return {
      comboList: combos,
      badgeLabel: labelMap[detail.lito_source],
      badgeKind: detail.lito_source,
      nTramo: 0,
      nMuestra: 0,
    };
  }, [selectedAssay, detail, eohVal, structures]);

  const comboChipsNode =
    comboList.length > 0 ? (
      <div className="flex flex-wrap gap-1 mb-1.5">
        {comboList.slice(0, 8).map((m) => (
          <span
            key={m.combo_key}
            title={m.group}
            className="lito-chip inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold border"
            style={{ backgroundColor: m.bg, color: m.text, borderColor: m.border }}
          >
            {m.display_text}
          </span>
        ))}
        {comboList.length > 8 && (
          <span className="rounded bg-navy-900 border border-navy-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
            +{comboList.length - 8} más
          </span>
        )}
      </div>
    ) : null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-1.5 flex-wrap mb-1.5">
        <span className="text-[11px] font-bold text-slate-100">Perfil Litológico</span>
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
              badgeKind === 'logueo'
                ? 'bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#DCFCE7] border-[#86EFAC] dark:border-[#22C55E]/40'
                : badgeKind === 'ensayos'
                ? 'bg-[#FEF3C7] dark:bg-[#78350F] text-[#92400E] dark:text-[#FEF3C7] border-[#FCD34D] dark:border-[#F59E0B]/40'
                : 'bg-navy-900 text-slate-200 border-navy-800'
            }`}
          >
            {badgeLabel}
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            title="Ver perfil litológico en pantalla completa"
            aria-label="Ampliar perfil litológico"
            className="w-7 h-7 grid place-items-center rounded-lg border border-navy-800 bg-navy-950 text-slate-200 hover:bg-[var(--accent)] hover:text-white hover:border-[var(--accent)] shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {comboChipsNode}

      <ProfileColumnSvg
        detail={detail}
        selectedAssay={selectedAssay}
        structures={structures}
        onSelectAssay={onSelectAssay}
        height={248}
      />

      {selectedAssay?.test_code === 'CD' && (
        <div className="mt-1.5 rounded-md border border-[#A855F7]/50 bg-[#F3E8FF] dark:bg-[#3B0764]/60 px-2 py-1 text-[10.5px] font-semibold text-[#581C87] dark:text-[#E9D5FF]">
          {isLoadingStructures
            ? 'Cargando estructuras (LG EST.) desde SQL...'
            : nTramo > 0
            ? `${nTramo} estructuras en tramo LGG (${nMuestra} dentro de muestra CD · inclinación según α)`
            : 'Sin registros estructurales (LG EST.) dentro de este tramo LGG'}
        </div>
      )}

      <ChartModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Perfil Litológico — ${detail.hole_id}`}
        subtitle={
          selectedAssay
            ? `${selectedAssay.test_code} · ${selectedAssay.assay_key} · ${badgeLabel}`
            : `${badgeLabel} · Profundidad total ${eohVal.toFixed(1)} m`
        }
        badges={comboChipsNode}
      >
        <ProfileColumnSvg
          detail={detail}
          selectedAssay={selectedAssay}
          structures={structures}
          onSelectAssay={onSelectAssay}
          height={520}
        />
      </ChartModal>
    </div>
  );
}
