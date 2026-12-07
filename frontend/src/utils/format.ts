import type { AssayRowRecord } from '../types/geomechanics';

export function fmtNum(val: unknown, decimals = 2, suffix = ''): string {
  if (val === null || val === undefined) return '—';
  const fv = Number(val);
  if (!Number.isFinite(fv)) return '—';
  return `${fv.toFixed(decimals)}${suffix}`;
}

export function fmtCoord(v: number | null | undefined, dec = 1, suf = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toLocaleString('es-PE', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  })}${suf}`;
}

export function firstRowVal<T = unknown>(rows: AssayRowRecord[], key: string): T | null {
  for (const r of rows) {
    const v = r[key];
    if (v === null || v === undefined) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    const s = String(v).trim();
    if (s && !['NAN', 'NONE', 'NULL'].includes(s.toUpperCase())) {
      return v as T;
    }
  }
  return null;
}
