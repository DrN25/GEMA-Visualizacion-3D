import type { DrillholeSubtab, ProjectName } from '../types/geomechanics';

export const PROJECTS: ProjectName[] = ['Ferrobamba', 'Chalcobamba', 'Charcas'];

export const SUBTABS: DrillholeSubtab[] = ['Resumen', 'Litología', 'Ensayos', 'Gráficos'];

export const TEST_ORDER = ['UCS', 'CE', 'TI', 'CD', 'TX', 'PF'] as const;

export const TEST_NAMES_FULL: Record<string, string> = {
  UCS: 'Compresión Uniaxial (UCS)',
  CE: 'Constantes Elásticas (CE)',
  TI: 'Tracción Indirecta (TI)',
  CD: 'Corte Directo (CD)',
  TX: 'Compresión Triaxial (TX)',
  PF: 'Propiedades Físicas (PF)',
};

export const TEST_COLORS: Record<string, string> = {
  UCS: '#1D4ED8',
  TI: '#F59E0B',
  CE: '#16A34A',
  CD: '#9333EA',
  TX: '#DC2626',
  PF: '#0891B2',
};

export const CHART_SERIES_PALETTE = [
  '#1D4ED8',
  '#9333EA',
  '#DC2626',
  '#16A34A',
  '#D97706',
  '#0891B2',
];
