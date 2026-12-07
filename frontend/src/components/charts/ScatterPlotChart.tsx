import { useMemo, useState } from 'react';

export interface ScatterTrace {
  name: string;
  color: string;
  points: { x: number; y: number; label?: string }[];
  connect?: boolean;
}

export interface EnvelopeLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

interface ScatterPlotChartProps {
  xLabel: string;
  yLabel: string;
  traces: ScatterTrace[];
  envelope?: EnvelopeLine | null;
  emptyText: string;
  reverseY?: boolean;
  height?: number;
  forceZeroOrigin?: boolean;
}

export default function ScatterPlotChart({
  xLabel,
  yLabel,
  traces,
  envelope = null,
  emptyText,
  reverseY = false,
  height = 290,
  forceZeroOrigin = false,
}: ScatterPlotChartProps) {
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);
  const isLarge = height >= 420;
  const W = isLarge ? 860 : 500;
  const H = height;
  const padL = isLarge ? 64 : 52;
  const padR = 20;
  const padT = 20;
  const padB = isLarge ? 48 : 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const bounds = useMemo(() => {
    const all = traces.flatMap((t) => t.points);
    if (envelope) {
      all.push({ x: envelope.x1, y: envelope.y1 }, { x: envelope.x2, y: envelope.y2 });
    }
    if (!all.length) return null;

    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const xRawMin = forceZeroOrigin ? Math.min(0, ...xs) : Math.min(...xs);
    const xRawMax = Math.max(...xs);
    const yRawMin = forceZeroOrigin ? Math.min(0, ...ys) : Math.min(...ys);
    const yRawMax = Math.max(...ys);

    const xPad = Math.max((xRawMax - xRawMin) * 0.08, 0.05);
    const yPad = Math.max((yRawMax - yRawMin) * 0.1, 0.25);

    return {
      xMin: forceZeroOrigin ? xRawMin : Math.max(0, xRawMin - xPad),
      xMax: xRawMax + xPad,
      yMin: forceZeroOrigin ? yRawMin : Math.max(0, yRawMin - yPad),
      yMax: yRawMax + yPad,
    };
  }, [traces, envelope, forceZeroOrigin]);

  if (!bounds) {
    return (
      <div className="grid place-items-center text-xs font-medium text-slate-400" style={{ height }}>
        {emptyText}
      </div>
    );
  }

  const toX = (x: number) =>
    padL + ((x - bounds.xMin) / Math.max(bounds.xMax - bounds.xMin, 1e-6)) * plotW;
  const toY = (y: number) =>
    reverseY
      ? padT + ((y - bounds.yMin) / Math.max(bounds.yMax - bounds.yMin, 1e-6)) * plotH
      : padT + ((bounds.yMax - y) / Math.max(bounds.yMax - bounds.yMin, 1e-6)) * plotH;

  return (
    <div className="w-full select-none">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }}>
        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const y = padT + f * plotH;
          const yVal = reverseY
            ? bounds.yMin + f * (bounds.yMax - bounds.yMin)
            : bounds.yMax - f * (bounds.yMax - bounds.yMin);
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
                x={padL - 7}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {yVal.toFixed(yVal < 10 ? 2 : 0)}
              </text>
            </g>
          );
        })}

        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
          const x = padL + f * plotW;
          const xVal = bounds.xMin + f * (bounds.xMax - bounds.xMin);
          return (
            <text
              key={i}
              x={x}
              y={H - padB + 16}
              textAnchor="middle"
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {xVal.toFixed(xVal < 10 ? 2 : 0)}
            </text>
          );
        })}

        <line x1={padL} x2={padL} y1={padT} y2={H - padB} stroke="currentColor" className="text-slate-600" />
        <line x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} stroke="currentColor" className="text-slate-600" />

        <text
          x={padL + plotW / 2}
          y={H - 6}
          textAnchor="middle"
          className="fill-slate-200 text-[11px] font-bold"
        >
          {xLabel}
        </text>
        <text
          x={14}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${padT + plotH / 2})`}
          className="fill-slate-200 text-[11px] font-bold"
        >
          {yLabel}
        </text>

        {envelope && (
          <line
            x1={toX(envelope.x1)}
            y1={toY(envelope.y1)}
            x2={toX(envelope.x2)}
            y2={toY(envelope.y2)}
            stroke="#64748B"
            strokeWidth={1.6}
            strokeDasharray="5 4"
          />
        )}

        {traces.map((tr, tIdx) => {
          const poly = tr.points.map((p) => `${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`).join(' ');
          return (
            <g key={tIdx}>
              {tr.connect !== false && tr.points.length > 1 && (
                <polyline fill="none" stroke={tr.color} strokeWidth={isLarge ? 2.4 : 1.9} points={poly} />
              )}
              {tr.points.map((p, pIdx) => (
                <circle
                  key={pIdx}
                  cx={toX(p.x)}
                  cy={toY(p.y)}
                  r={isLarge ? 5.5 : 4.2}
                  fill={tr.color}
                  stroke="#FFFFFF"
                  strokeWidth={1.2}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHoverInfo(
                      `${tr.name}${p.label ? ` · ${p.label}` : ''}: ${xLabel} = ${p.x.toFixed(2)}, ${yLabel} = ${p.y.toFixed(2)}`,
                    )
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                />
              ))}
            </g>
          );
        })}
      </svg>

      {traces.length > 1 && (
        <div className="mt-1.5 flex flex-wrap justify-center gap-x-3.5 gap-y-1 text-[11px] font-semibold text-slate-200">
          {traces.map((t, idx) => (
            <span key={idx} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
              <span>{t.name}</span>
            </span>
          ))}
        </div>
      )}

      {hoverInfo && (
        <div className="mt-2 rounded-lg border border-[#1D4ED8]/50 bg-navy-900 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-[#BFDBFE] text-center tabular-nums">
          {hoverInfo}
        </div>
      )}
    </div>
  );
}
