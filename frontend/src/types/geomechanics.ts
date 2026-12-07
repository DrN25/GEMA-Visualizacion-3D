export type ProjectName = 'Ferrobamba' | 'Chalcobamba' | 'Charcas';
export type SourceMode = 'sql' | 'excel';
export type ActiveView = 'inicio' | 'carga' | 'lito' | 'taladro';
export type DrillholeSubtab = 'Resumen' | 'Litología' | 'Ensayos' | 'Gráficos';
export type TestCode = 'UCS' | 'CE' | 'TI' | 'CD' | 'TX' | 'PF' | 'OTRO';

export interface LithoMeta {
  combo_key: string;
  display_text: string;
  group: string;
  bg: string;
  border: string;
  text: string;
}

export interface UcsComboStat {
  combo_key: string;
  familia: string;
  n: number;
  prom: number;
  std: number;
  min: number;
  p10: number;
  q1: number;
  median: number;
  q3: number;
  p90: number;
  max: number;
  meta: LithoMeta;
}

export interface TableSummaryRow {
  key: 'collar' | 'survey' | 'ensayos' | 'litologia' | 'topografia';
  title: string;
  recognized_files: string;
  synonyms_hint: string;
  filename: string;
  status: 'empty' | 'memory' | 'sql' | 'base';
  status_label: string;
  rows_count: number;
  sub_count_label: string;
  columns_preview: string;
  tooltip: string;
}

export interface BootstrapPayload {
  project: ProjectName;
  valid_projects: ProjectName[];
  source_mode: SourceMode;
  source_status_text: string;
  sql_connected: boolean;
  sql_error: string | null;
  sql_server_label: string;
  data_rev: number;
  available_holes: string[];
  default_hole: string;
  metrics: {
    sondajes?: number;
    muestras?: number;
    ensayos_especiales?: number;
    litologias?: number;
  };
  ucs_stats: {
    rows: UcsComboStat[];
    values_by_combo: Record<string, number[]>;
  };
  tables_summary: {
    rows: TableSummaryRow[];
    total_records: number;
    active_lithos: LithoMeta[];
  };
  test_colors: Record<string, string>;
}

export interface SceneHoleMeta {
  id: string;
  collar: [number, number, number];
  eoh: number;
  dominant_lito: string;
  dominant_color: string;
  n_tests: number;
  lito_source: 'logueo' | 'ensayos' | 'none';
}

export interface SceneLithoPaletteItem {
  code: string;
  name: string;
  bg: string;
  border: string;
  text: string;
  meters?: number;
}

export interface SceneTestPaletteItem {
  code: string;
  color: string;
  count: number;
}

export interface SceneTopography {
  overlap: boolean;
  nx?: number;
  ny?: number;
  xs?: number[];
  zs?: number[];
  ys?: (number | null)[];
  filename?: string;
  points_count?: number;
  message?: string;
}

// tube: [x0, y0, z0, x1, y1, z1, holeIdx, litoIdx, fromM, toM]
export type SceneTubeTuple = [number, number, number, number, number, number, number, number, number, number];
// ring: [cx, cy, cz, dx, dy, dz, holeIdx, testIdx, fromM, toM, assayKey, metric, nStages]
export type SceneRingTuple = [number, number, number, number, number, number, number, number, number, number, string, string, number];

export interface Scene3DPayload {
  origin: [number, number, number];
  bounds: [number, number, number, number, number, number];
  span: number;
  default_radius: number;
  selected_hole: string | null;
  holes: SceneHoleMeta[];
  litho_palette: SceneLithoPaletteItem[];
  test_palette: SceneTestPaletteItem[];
  tubes: SceneTubeTuple[];
  rings: SceneRingTuple[];
  topography: SceneTopography | null;
}

export interface AssayRowRecord {
  SAMPLE_ID?: string | null;
  LABORATORIO?: string | null;
  SECTOR?: string | null;
  OBSERVACION?: string | null;
  UCS_LAB?: number | null;
  UCS_DIAMETRO?: number | null;
  UCS_CARGA?: number | null;
  UCS_ROTURA?: string | null;
  YOUNG_MODULUS?: number | null;
  POISSON_RATIO?: number | null;
  LONGITUD?: number | null;
  TI_MPA?: number | null;
  TI_KGCM2?: number | null;
  TI_CARGA?: number | null;
  TI_OBS?: string | null;
  CD_COHESION?: number | null;
  CD_FRICCION?: number | null;
  CD_AREA?: number | null;
  CD_FRACTURA?: string | null;
  NORMAL_STRESS?: number | null;
  SHEAR_STRESS?: number | null;
  NORMAL_KPA?: number | null;
  SHEAR_KPA?: number | null;
  SIGMA_3?: number | null;
  SIGMA_1?: number | null;
  TX_RESISTENCIA?: number | null;
  TX_MI?: number | null;
  TX_COHESION?: number | null;
  TX_FRICCION?: number | null;
  TX_ROTURA?: string | null;
  PESO_UNITARIO?: number | null;
  TEST_TYPE?: string | null;
  [key: string]: unknown;
}

export interface LogicalAssay {
  assay_key: string;
  test_code: TestCode;
  sample_ids: string[];
  from_m: number | null;
  to_m: number | null;
  mid_m: number | null;
  l1: string;
  l2: string;
  l3: string;
  n_stages: number;
  summary_metric: string;
  combo_meta: LithoMeta;
  rows: AssayRowRecord[];
}

export interface HoleSpan {
  from_m: number;
  to_m: number;
  combo_key: string;
  meta: LithoMeta;
}

export interface LggRow {
  FROM: number | null;
  TO: number | null;
  LITO1: string | null;
  LITO2: string | null;
  LITO3: string | null;
  COMBINACION: string;
  FAMILIA: string;
  RESISTENCIA: string | null;
  FRAC_NAT: string | number | null;
  meta: LithoMeta;
}

export interface HoleDetailPayload {
  hole_id: string;
  meta: {
    proyecto: string;
    campania: string;
    sector: string;
    eoh: number;
    east: number | null;
    north: number | null;
    rl: number | null;
    az: number | null;
    dip: number | null;
  };
  lito_source: 'logueo' | 'ensayos' | 'none';
  spans: HoleSpan[];
  lgg_rows: LggRow[];
  logical_assays: LogicalAssay[];
  assay_counts: Record<string, number>;
  ensayos_rows: Record<string, unknown>[];
  ucs_depth_series: {
    sample_id: string;
    test_code: string;
    color: string;
    ucs: number;
    depth: number;
  }[];
  elastic_series: {
    sample_id: string;
    young: number;
    poisson: number;
  }[];
  lgg_count: number;
  measurements_count: number;
}

export interface StructureItem {
  from_m: number | null;
  to_m: number | null;
  depth_m: number;
  alpha: number | null;
  beta: number | null;
  dip: number | null;
  azimuth: number | null;
  tipo_estructura: string;
  nombre_estructura: string;
  jrc10: number | null;
  rugosidad: string;
  tipo_relleno1: string;
}

export interface UploadFeedback {
  level: 'success' | 'warning' | 'danger' | 'info';
  message: string;
}

export interface SelectedAssayRef {
  hole_id: string;
  test_code: string;
  assay_key: string;
}
