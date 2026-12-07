import type { LggRow, LithoMeta, LogicalAssay } from '../types/geomechanics';

export interface ZoomProfileResult {
  zMin: number;
  zMax: number;
  spans: { fromM: number; toM: number; meta: LithoMeta }[];
  combos: LithoMeta[];
  sourceLabel: string;
}

export function computeZoomProfileData(
  selectedAssay: LogicalAssay,
  lggRows: LggRow[],
  eohVal: number,
): ZoomProfileResult {
  let aFrom = selectedAssay.from_m ?? 0;
  let aTo = selectedAssay.to_m ?? aFrom;
  if (aTo < aFrom) [aFrom, aTo] = [aTo, aFrom];

  const overlap = lggRows
    .filter((r) => r.FROM !== null && r.TO !== null && r.FROM <= aTo + 1e-3 && r.TO >= aFrom - 1e-3)
    .sort((a, b) => (a.FROM ?? 0) - (b.FROM ?? 0));

  const seen = new Set<string>();
  const combos: LithoMeta[] = [];

  if (overlap.length > 0) {
    const zMin = Math.min(...overlap.map((r) => r.FROM as number));
    const zMax = Math.max(...overlap.map((r) => r.TO as number));
    const spans = overlap.map((r) => {
      if (!seen.has(r.meta.combo_key)) {
        seen.add(r.meta.combo_key);
        combos.push(r.meta);
      }
      return { fromM: r.FROM as number, toM: r.TO as number, meta: r.meta };
    });
    return {
      zMin,
      zMax,
      spans,
      combos,
      sourceLabel: `Tramo LGG (${zMin.toFixed(2)} – ${zMax.toFixed(2)} m)`,
    };
  }

  const pad = Math.max(0.45, (aTo - aFrom) * 0.8);
  const zMin = Math.max(0, Number((aFrom - pad).toFixed(2)));
  let zMax = Math.min(Math.max(eohVal, aTo + pad), Number((aTo + pad).toFixed(2)));
  if (zMax - zMin < 0.8) zMax = zMin + 0.8;
  combos.push(selectedAssay.combo_meta);
  return {
    zMin,
    zMax,
    spans: [{ fromM: zMin, toM: zMax, meta: selectedAssay.combo_meta }],
    combos,
    sourceLabel: `Desde ensayo (${zMin.toFixed(2)} – ${zMax.toFixed(2)} m)`,
  };
}

export function computeAlphaHalfDz(alpha: number | null, spanZ: number): { dzHalf: number; hasAlpha: boolean } {
  if (alpha === null || !Number.isFinite(alpha)) {
    return { dzHalf: 0, hasAlpha: false };
  }
  const ang = Math.max(Math.min(alpha, 90), 0);
  if (ang >= 89) return { dzHalf: 0, hasAlpha: true };
  const cotA = 1 / Math.tan((Math.max(ang, 10) * Math.PI) / 180);
  return { dzHalf: Math.min(0.28 * spanZ, 0.13 * spanZ * cotA), hasAlpha: true };
}
