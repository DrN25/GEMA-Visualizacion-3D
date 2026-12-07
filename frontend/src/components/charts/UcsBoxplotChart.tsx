import { useEffect, useMemo, useState } from 'react';
import type { UcsComboStat } from '../../types/geomechanics';
import FloatingTooltip from '../ui/FloatingTooltip';

interface Props {
  rows: UcsComboStat[];
  maxCombos?: number;
  height?: number;
  emptyText: string;
  xAxisTitle: string;
  selectedCombo?: string;
  onSelectCombo?: (comboKey: string) => void;
}

export default function UcsBoxplotChart({
  rows,
  maxCombos = 8,
  height = 260,
  emptyText,
  xAxisTitle,
  selectedCombo,
  onSelectCombo,
}: Props) {
  const [hoverState, setHoverState] = useState<{ idx: number; clientX: number; clientY: number } | null>(null);
  const items = useMemo(() => rows.slice(0, maxCombos), [rows, maxCombos]);

  useEffect(() => {
    if (!hoverState) return;
    const hide = () => setHoverState(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [hoverState]);

  const isLarge = height >= 420;
  const W = isLarge ? 920 : maxCombos > 10 ? 780 : 440;
  const H = height;
  const padL = isLarge ? 58 : 46;
  const padR = 16;
  const padT = 18;
  const padB = isLarge ? 74 : 58;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMax = useMemo(() => {
    if (!items.length) return 200;
    const m = Math.max(...items.map((r) => r.max), 100);
    return Math.max(180, Math.ceil((m * 1.08) / 10) * 10);
  }, [items]);

  const toY = (v: number) => padT + ((yMax - v) / Math.max(yMax, 1)) * plotH;

  if (!items.length) {
    return (
      <div className="grid place-items-center text-xs font-medium text-slate-400" style={{ height }}>
        {emptyText}
      </div>
    );
  }

  const slotW = plotW / items.length;
  const boxW = Math.min(isLarge ? 48 : 36, Math.max(16, slotW * 0.56));
  const hovered = hoverState !== null ? items[hoverState.idx] : null;

  return (
    <div className="lito-chart-surface relative w-full select-none" onMouseLeave={() => setHoverState(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} onMouseLeave={() => setHoverState(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const val = yMax * (1 - f);
          const y = padT + f * plotH;
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-navy-800"
                strokeDasharray="2 3"
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[9.5px] font-mono tabular-nums"
              >
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        <text
          x={13}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 13 ${padT + plotH / 2})`}
          className="fill-slate-200 text-[10.5px] font-bold"
        >
          UCS (MPa)
        </text>
        <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" className="fill-slate-200 text-[10.5px] font-semibold">
          {xAxisTitle}
        </text>

        {items.map((st, idx) => {
          const cx = padL + slotW * (idx + 0.5);
          const yMin = toY(st.min);
          const yQ1 = toY(st.q1);
          const yMed = toY(st.median);
          const yQ3 = toY(st.q3);
          const yMaxV = toY(st.max);
          const isHov = hoverState?.idx === idx;
          const isSel = selectedCombo === st.combo_key;
          const shortLbl = isLarge || st.combo_key.length <= 13 ? st.combo_key : `${st.combo_key.slice(0, 12)}…`;

          return (
            <g
              key={st.combo_key}
              className="cursor-pointer"
              onMouseMove={(ev) => setHoverState({ idx, clientX: ev.clientX, clientY: ev.clientY })}
              onMouseLeave={() => setHoverState(null)}
              onClick={() => onSelectCombo?.(st.combo_key)}
            >
              <rect x={padL + slotW * idx} y={padT} width={slotW} height={plotH} fill="transparent" />

              {(isHov || isSel) && (
                <rect
                  x={padL + slotW * idx + 2}
                  y={padT}
                  width={slotW - 4}
                  height={plotH}
                  rx={4}
                  fill="rgba(30, 78, 121, 0.12)"
                />
              )}

              <line x1={cx} x2={cx} y1={yMaxV} y2={yMin} stroke={st.meta.border} strokeWidth={1.5} />
              <line x1={cx - boxW * 0.28} x2={cx + boxW * 0.28} y1={yMaxV} y2={yMaxV} stroke={st.meta.border} strokeWidth={1.5} />
              <line x1={cx - boxW * 0.28} x2={cx + boxW * 0.28} y1={yMin} y2={yMin} stroke={st.meta.border} strokeWidth={1.5} />

              <rect
                x={cx - boxW / 2}
                y={yQ3}
                width={boxW}
                height={Math.max(yQ1 - yQ3, 3)}
                fill={st.meta.bg}
                stroke={st.meta.border}
                strokeWidth={isHov || isSel ? 2.4 : 1.7}
                rx={2.5}
              />

              <line
                x1={cx - boxW / 2}
                x2={cx + boxW / 2}
                y1={yMed}
                y2={yMed}
                stroke={st.meta.border}
                strokeWidth={2.5}
              />

              <text
                x={cx}
                y={padT + plotH + 14}
                textAnchor="end"
                transform={`rotate(-22 ${cx} ${padT + plotH + 14})`}
                className="fill-slate-300 text-[9.5px] font-semibold"
              >
                {shortLbl}
              </text>
            </g>
          );
        })}
      </svg>

      <FloatingTooltip
        visible={Boolean(hovered && hoverState)}
        clientX={hoverState?.clientX ?? 0}
        clientY={hoverState?.clientY ?? 0}
        borderColor={hovered?.meta.border}
      >
        {hovered && (
          <div>
            <div className="font-black text-[#0F172A] dark:text-[#F1F5F9]">{hovered.combo_key}</div>
            <div className="text-[10px] text-[#475569] dark:text-[#94A3B8] mb-1">
              {hovered.familia} · N = {hovered.n}
            </div>
            <div className="tabular-nums">
              Prom.: <b>{hovered.prom.toFixed(1)} MPa</b> · Mediana: <b>{hovered.median.toFixed(1)} MPa</b>
            </div>
            <div className="tabular-nums">
              Q1 – Q3: {hovered.q1.toFixed(1)} – {hovered.q3.toFixed(1)} MPa
            </div>
            <div className="tabular-nums">
              P10 – P90: {hovered.p10.toFixed(1)} – {hovered.p90.toFixed(1)} MPa
            </div>
            <div className="tabular-nums text-[10px] text-[#475569] dark:text-[#94A3B8]">
              Rango: {hovered.min.toFixed(1)} – {hovered.max.toFixed(1)} MPa
            </div>
          </div>
        )}
      </FloatingTooltip>
    </div>
  );
}
