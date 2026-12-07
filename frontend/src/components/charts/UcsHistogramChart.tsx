import { useMemo, useState } from 'react';
import type { UcsComboStat } from '../../types/geomechanics';

interface Props {
  stat: UcsComboStat | null;
  values: number[];
  projectName: string;
  height?: number;
}

export default function UcsHistogramChart({ stat, values, projectName, height = 260 }: Props) {
  const [hoverBin, setHoverBin] = useState<number | null>(null);

  const bins = useMemo(() => {
    if (!values.length) return [];
    const nBins = Math.min(14, Math.max(5, Math.floor(Math.sqrt(values.length)) + 2));
    const minV = Math.min(...values);
    const maxV = Math.max(...values);
    const span = Math.max(maxV - minV, 1);
    const step = span / nBins;
    const out = Array.from({ length: nBins }, (_, i) => ({
      lo: minV + i * step,
      hi: minV + (i + 1) * step,
      count: 0,
    }));
    for (const v of values) {
      const idx = Math.min(nBins - 1, Math.max(0, Math.floor((v - minV) / step)));
      out[idx].count++;
    }
    return out;
  }, [values]);

  if (!stat || !bins.length) {
    return (
      <div className="grid place-items-center text-xs font-medium text-slate-400" style={{ height }}>
        Sin datos UCS para graficar en {projectName}
      </div>
    );
  }

  const isLarge = height >= 420;
  const W = isLarge ? 860 : 420;
  const H = height;
  const padL = isLarge ? 52 : 40;
  const padR = 16;
  const padT = 26;
  const padB = isLarge ? 44 : 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxCount = Math.max(...bins.map((b) => b.count), 1);

  return (
    <div className="lito-chart-surface relative w-full select-none" onMouseLeave={() => setHoverBin(null)}>
      <div className="text-center text-xs font-bold text-slate-100 mb-0.5 truncate">
        Distribución Real UCS – {stat.combo_key}
      </div>

      <svg viewBox={`0 0 ${W} ${H - 18}`} className="w-full" style={{ height: height - 18 }} onMouseLeave={() => setHoverBin(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const y = padT + f * plotH;
          const cnt = Math.round(maxCount * (1 - f));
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
              <text x={padL - 6} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[9.5px] font-mono">
                {cnt}
              </text>
            </g>
          );
        })}

        <text
          x={13}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 13 ${padT + plotH / 2})`}
          className="fill-slate-200 text-[10px] font-bold"
        >
          Frecuencia
        </text>
        <text x={padL + plotW / 2} y={H - 22} textAnchor="middle" className="fill-slate-200 text-[10px] font-bold">
          UCS (MPa)
        </text>

        {bins.map((b, i) => {
          const bw = plotW / bins.length;
          const barH = (b.count / maxCount) * plotH;
          const x = padL + i * bw + 1.5;
          const y = padT + plotH - barH;
          return (
            <g key={i} className="cursor-pointer" onMouseEnter={() => setHoverBin(i)}>
              <rect
                x={x}
                y={y}
                width={Math.max(bw - 3, 2)}
                height={Math.max(barH, 1)}
                fill={stat.meta.bg}
                stroke={stat.meta.border}
                strokeWidth={hoverBin === i ? 2.2 : 1.3}
                rx={2}
              />
              {(isLarge || i % Math.max(1, Math.floor(bins.length / 4)) === 0) && (
                <text x={x + bw / 2} y={padT + plotH + 14} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                  {b.lo.toFixed(0)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div
        className="pointer-events-none absolute right-2 top-6 rounded-lg border bg-navy-950/95 px-2.5 py-1.5 text-[10.5px] leading-snug text-slate-100 shadow-md tabular-nums"
        style={{ borderColor: stat.meta.border }}
      >
        <div className="font-black">N = {stat.n}</div>
        <div>Prom.: {stat.prom.toFixed(1)} MPa</div>
        <div>
          P10 – P90: {stat.p10.toFixed(1)} – {stat.p90.toFixed(1)} MPa
        </div>
        {hoverBin !== null && bins[hoverBin] && (
          <div className="mt-1 pt-1 border-t border-navy-800 text-[var(--accent-text)] font-bold">
            [{bins[hoverBin].lo.toFixed(1)}–{bins[hoverBin].hi.toFixed(1)}] → {bins[hoverBin].count} ens.
          </div>
        )}
      </div>
    </div>
  );
}
