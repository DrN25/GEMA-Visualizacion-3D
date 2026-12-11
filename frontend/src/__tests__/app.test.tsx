// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { getStoredDarkMode, persistTheme } from '../utils/theme';
import { computeAlphaHalfDz, computeZoomProfileData } from '../utils/lithologyProfile';
import { getActiveHoleStructures, useAppStore } from '../store/useAppStore';
import BottomPanels from '../components/bottom/BottomPanels';
import DrillholePanel from '../components/drillhole/DrillholePanel';
import Sidebar from '../components/layout/Sidebar';
import TopBar from '../components/layout/TopBar';
import {
  buildTopographyElevationColors,
  getTopographyThemePalette,
} from '../components/viewer3d/ThreeSceneEngine';
import { parseDxfFile, prepareTopographyUploadFile } from '../utils/dxfParser';
import type { BootstrapPayload, LggRow, LogicalAssay } from '../types/geomechanics';

const sampleMeta = {
  combo_key: 'MZB_P',
  display_text: 'MZB_P',
  group: 'Monzonita Biotítica',
  bg: '#FFD8B5',
  border: '#C2410C',
  text: '#000000',
};

const sampleBootstrap: BootstrapPayload = {
  project: 'Ferrobamba',
  valid_projects: ['Ferrobamba', 'Chalcobamba', 'Charcas'],
  source_mode: 'sql',
  source_status_text: 'SQL · 234 taladros',
  sql_connected: true,
  sql_error: null,
  sql_server_label: 'sql8012.site4now.net / db_ad0a4f_gema',
  data_rev: 0,
  available_holes: ['FEGT25-001', 'FEGT25-002'],
  default_hole: 'FEGT25-001',
  metrics: { sondajes: 234, muestras: 4534, ensayos_especiales: 4534, litologias: 15 },
  ucs_stats: {
    rows: [
      {
        combo_key: 'MZB_P',
        familia: 'Monzonita Biotítica',
        n: 20,
        prom: 92.5,
        std: 18.2,
        min: 54.0,
        p10: 66.0,
        q1: 79.0,
        median: 91.0,
        q3: 105.0,
        p90: 118.0,
        max: 132.0,
        meta: sampleMeta,
      },
      {
        combo_key: 'LMT',
        familia: 'Caliza',
        n: 12,
        prom: 68.4,
        std: 12.1,
        min: 44.0,
        p10: 51.0,
        q1: 60.0,
        median: 67.5,
        q3: 78.0,
        p90: 85.0,
        max: 91.0,
        meta: {
          combo_key: 'LMT',
          display_text: 'LMT',
          group: 'Caliza',
          bg: '#4E708F',
          border: '#1E293B',
          text: '#FFFFFF',
        },
      },
    ],
    values_by_combo: {
      MZB_P: [60, 75, 80, 90, 95, 102, 110, 125],
      LMT: [45, 55, 65, 70, 75, 85],
    },
  },
  tables_summary: {
    rows: [],
    total_records: 0,
    active_lithos: [],
  },
  test_colors: { UCS: '#1D4ED8' },
};

describe('GEMA Visualización 3D Frontend', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      project: 'Ferrobamba',
      sourceMode: 'sql',
      activeView: 'inicio',
      darkMode: false,
      isSidebarCollapsed: false,
      bootstrap: sampleBootstrap,
      selectedHole: 'FEGT25-001',
      selectedLito: 'MZB_P',
      selectedAssay: null,
      isLoadingProject: false,
    });
  });

  it('defaults to light mode and persists theme using gema_vis3d_theme key', () => {
    expect(getStoredDarkMode()).toBe(false);
    persistTheme(true);
    expect(localStorage.getItem('gema_vis3d_theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(getStoredDarkMode()).toBe(true);
    persistTheme(false);
    expect(localStorage.getItem('gema_vis3d_theme')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(getStoredDarkMode()).toBe(false);
  });

  it('zooms LGG profile exclusively to parent interval and computes Alpha inclination', () => {
    const assay: LogicalAssay = {
      assay_key: 'CHGT25-002-CD-M01',
      test_code: 'CD',
      sample_ids: ['CHGT25-002-CD-M01'],
      from_m: 31.2,
      to_m: 31.5,
      mid_m: 31.35,
      l1: 'LMT',
      l2: '',
      l3: '',
      n_stages: 4,
      summary_metric: 'c 0.12 MPa · φ 31.5°',
      combo_meta: sampleMeta,
      rows: [],
    };
    const lggRows: LggRow[] = [
      { FROM: 20, TO: 30, LITO1: 'GD', LITO2: null, LITO3: null, COMBINACION: 'GD', FAMILIA: 'Granodiorita', RESISTENCIA: 'R3', FRAC_NAT: 5, meta: sampleMeta },
      { FROM: 30, TO: 35, LITO1: 'MZB_P', LITO2: null, LITO3: null, COMBINACION: 'MZB_P', FAMILIA: 'Monzonita', RESISTENCIA: 'R4', FRAC_NAT: 4, meta: sampleMeta },
    ];
    const zoom = computeZoomProfileData(assay, lggRows, 100);
    expect(zoom.zMin).toBe(30);
    expect(zoom.zMax).toBe(35);
    expect(zoom.sourceLabel).toContain('Tramo LGG');

    const steep = computeAlphaHalfDz(35, 5);
    expect(steep.hasAlpha).toBe(true);
    expect(steep.dzHalf).toBeGreaterThan(0.5);

    const perp = computeAlphaHalfDz(90, 5);
    expect(perp.hasAlpha).toBe(true);
    expect(perp.dzHalf).toBe(0);
  });

  it('updates histogram selection immediately when clicking row in BottomPanels without network calls', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<BottomPanels />);
    expect(screen.getByText(/Resumen – MZB_P/i)).toBeTruthy();

    fireEvent.click(screen.getAllByText('LMT').find((el) => el.closest('tr'))!);
    expect(useAppStore.getState().selectedLito).toBe('LMT');
    expect(screen.getByText(/Resumen – LMT/i)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('serves cached hole details synchronously without triggering blocking project loaders', async () => {
    useAppStore.setState({
      holeCache: {
        '0:Ferrobamba:sql:FEGT25-002': {
          hole_id: 'FEGT25-002',
          meta: { proyecto: 'Ferrobamba', campania: '2025', sector: 'Norte', eoh: 150, east: 1, north: 2, rl: 3, az: 0, dip: -60 },
          lito_source: 'logueo',
          spans: [],
          lgg_rows: [],
          logical_assays: [],
          assay_counts: { UCS: 1, CE: 0, TI: 0, CD: 0, TX: 0, PF: 0, total: 1 },
          ensayos_rows: [],
          ucs_depth_series: [],
          elastic_series: [],
          lgg_count: 0,
          measurements_count: 1,
        },
      },
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await useAppStore.getState().selectHole('FEGT25-002');
    expect(useAppStore.getState().selectedHole).toBe('FEGT25-002');
    expect(useAppStore.getState().isLoadingProject).toBe(false);
    expect(useAppStore.getState().isLoadingHole).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('renders Sidebar with Ensayos Especiales Visualización 3D brand (without 2.0), external link, and NO Reportes or Base de Datos card', () => {
    render(<Sidebar />);
    expect(screen.getByText('Ensayos Especiales')).toBeTruthy();
    expect(screen.getByText('Visualización 3D')).toBeTruthy();
    expect(screen.queryByText('2.0')).toBeNull();
    expect(screen.queryByText(/Reportes/i)).toBeNull();
    expect(screen.queryByText(/Base de Datos/i)).toBeNull();
    const ext = screen.getByRole('link', { name: /Registro de Ensayos Especiales/i });
    expect(ext.getAttribute('target')).toBe('_blank');

    const projectSelect = screen.getByLabelText(/Proyecto/i) as HTMLSelectElement;
    const optionValues = Array.from(projectSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(['Ferrobamba', 'Chalcobamba', 'Charcas']);
    expect(optionValues).not.toContain('Todos');
  });

  it('opens and closes fullscreen ChartModal with compact PNG, SVG and icon-only close buttons', () => {
    render(<BottomPanels />);
    const expandBtn = screen.getByRole('button', { name: /Ampliar Comportamiento UCS/i });
    fireEvent.click(expandBtn);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('button', { name: /Descargar gráfico PNG/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Descargar gráfico SVG/i })).toBeTruthy();
    expect(screen.queryByText('Descargar PNG')).toBeNull();
    expect(screen.queryByText('Cerrar (Esc)')).toBeNull();
    expect(screen.getByRole('button', { name: /Cerrar pantalla completa/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar pantalla completa/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps getActiveHoleStructures referentially stable and renders DrillholePanel without infinite loop', () => {
    const s1 = useAppStore.getState();
    expect(getActiveHoleStructures(s1)).toBe(getActiveHoleStructures(s1));
    render(<DrillholePanel />);
    expect(screen.getByText(/Taladro: FEGT25-001/i)).toBeTruthy();
  });

  it('renders TopBar without Visualización 3D or Análisis por Taladro tabs', () => {
    render(<TopBar />);
    expect(screen.getByText('SQL Server Conectado')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab', { name: /Visualización 3D/i })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Análisis por Taladro/i })).toBeNull();
  });

  it('builds warm earthy watercolor elevation vertex colors and theme palette for topography mesh', () => {
    const colors = buildTopographyElevationColors([0, 10, 0, 10, 20, 0, 20, 30, 0]);
    expect(colors.length).toBe(9);
    // Warm earth tones satisfy R > G > B and crest vertex is brighter than valley vertex
    expect(colors[0]).toBeGreaterThan(colors[1]);
    expect(colors[1]).toBeGreaterThan(colors[2]);
    expect(colors[6]).toBeGreaterThan(colors[0]);

    const light = getTopographyThemePalette(false);
    const dark = getTopographyThemePalette(true);
    expect(light.meshOpacity).toBeGreaterThan(0.35);
    expect(dark.meshOpacity).toBeGreaterThan(0.3);
    expect(light.lineColor).not.toBe(0x94a3b8);
  });

  it('parses DXF entities in chunks and packs compact GTOPO1 payload', async () => {
    const dxfText = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', '3DFACE', '8', 'SUPERFICIE',
      '10', '792000.5', '20', '8442000.25', '30', '4100.0',
      '11', '792100.5', '21', '8442000.25', '31', '4120.0',
      '12', '792000.5', '22', '8442100.25', '32', '4135.0',
      '0', 'LWPOLYLINE', '8', 'CURVAS', '38', '4150.0',
      '10', '792050.0', '20', '8442050.0',
      '10', '792060.0', '20', '8442060.0',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');
    const file = new File([dxfText], 'topo_mina.dxf', { type: 'application/octet-stream' });
    const parsed = await parseDxfFile(file);
    expect(parsed).not.toBeNull();
    expect(parsed!.sourcePointsCount).toBe(5);
    expect(parsed!.layers).toEqual(['CURVAS', 'SUPERFICIE']);
    expect(parsed!.x[0]).toBeCloseTo(792000.5);
    expect(parsed!.z[4]).toBeCloseTo(4150.0);

    const packed = await prepareTopographyUploadFile(file);
    expect(packed.name).toMatch(/^topo_mina\.dxf\.gtopo(\.gz)?$/);
    expect(packed.size).toBeGreaterThan(20);

    // Ensure CRLF split right across chunk boundaries does not shift code/value parity
    const crlfDxf = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'POINT', '8', 'P1', '10', '792000', '20', '8442000', '30', '4100',
      '0', 'POINT', '8', 'P2', '10', '793000', '20', '8443000', '30', '4200',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\r\n');
    const crlfFile = new File([crlfDxf], 'crlf_split.dxf', { type: 'application/octet-stream' });
    for (const chunkSize of [7, 11, 13, 17]) {
      const res = await parseDxfFile(crlfFile, chunkSize);
      expect(res).not.toBeNull();
      expect(res!.sourcePointsCount).toBe(2);
      expect(res!.x[1]).toBe(793000);
      expect(res!.z[1]).toBe(4200);
    }
  });
});
