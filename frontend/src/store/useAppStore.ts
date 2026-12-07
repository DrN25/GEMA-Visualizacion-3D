import { create } from 'zustand';
import {
  fetchBootstrap,
  fetchHoleDetail,
  fetchHoleStructures,
  fetchScene3D,
  reloadProjectSql,
  runSessionActionApi,
  uploadTabularFilesApi,
  uploadTopographyFileApi,
} from '../services/api';
import type {
  ActiveView,
  BootstrapPayload,
  DrillholeSubtab,
  HoleDetailPayload,
  ProjectName,
  Scene3DPayload,
  SelectedAssayRef,
  SourceMode,
  StructureItem,
  UploadFeedback,
} from '../types/geomechanics';
import { getStoredDarkMode, persistTheme } from '../utils/theme';

let projectCtrl: AbortController | null = null;
let sceneCtrl: AbortController | null = null;
let holeCtrl: AbortController | null = null;
let structCtrl: AbortController | null = null;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function makeHoleCacheKey(project: ProjectName, source: SourceMode, rev: number, holeId: string): string {
  return `${rev}:${project}:${source}:${holeId.trim().toUpperCase()}`;
}

export interface AppState {
  project: ProjectName;
  sourceMode: SourceMode;
  activeView: ActiveView;
  darkMode: boolean;
  isSidebarCollapsed: boolean;

  bootstrap: BootstrapPayload | null;
  sceneData: Scene3DPayload | null;
  sceneRevision: number;

  selectedHole: string;
  selectedTestType: string;
  selectedAssay: SelectedAssayRef | null;
  selectedLito: string;
  activeSubtab: DrillholeSubtab;

  holeCache: Record<string, HoleDetailPayload>;
  structuresCache: Record<string, StructureItem[]>;

  isLoadingProject: boolean;
  isLoadingScene: boolean;
  isLoadingHole: boolean;
  isLoadingStructures: boolean;
  isUploading: boolean;
  projectError: string | null;
  uploadFeedback: UploadFeedback | null;

  setDarkMode: (dark: boolean) => void;
  toggleSidebar: () => void;
  setActiveView: (view: ActiveView) => void;
  setActiveSubtab: (subtab: DrillholeSubtab) => void;
  setSelectedTestType: (testType: string) => void;
  setSelectedLito: (comboKey: string) => void;

  initApp: () => Promise<void>;
  setProject: (project: ProjectName) => Promise<void>;
  setSourceMode: (source: SourceMode) => Promise<void>;
  reloadSql: () => Promise<void>;

  selectHole: (holeId: string, opts?: { clearAssay?: boolean }) => Promise<void>;
  selectAssay: (holeId: string, testCode: string, assayKey: string) => Promise<void>;
  clearSelectedAssay: () => void;

  uploadTabularFiles: (files: File[], targetKey?: string) => Promise<void>;
  uploadTopographyFile: (file: File) => Promise<void>;
  runSessionAction: (action: string) => Promise<void>;
}

async function hydrateAfterBootstrap(
  boot: BootstrapPayload,
  get: () => AppState,
  set: (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void,
  preferredHole?: string,
) {
  const holes = boot.available_holes || [];
  const nextHole =
    preferredHole && holes.includes(preferredHole)
      ? preferredHole
      : boot.default_hole || holes[0] || 'Sin sondaje';

  const statsRows = boot.ucs_stats?.rows || [];
  const prevLito = get().selectedLito;
  const nextLito =
    statsRows.some((r) => r.combo_key === prevLito)
      ? prevLito
      : statsRows[0]?.combo_key || 'MZB_P';

  set({
    bootstrap: boot,
    project: boot.project,
    sourceMode: boot.source_mode,
    selectedHole: nextHole,
    selectedTestType: 'ALL',
    selectedAssay: null,
    selectedLito: nextLito,
    projectError: null,
  });

  // Cargar detalle del taladro activo y escena 3D en paralelo
  if (sceneCtrl) sceneCtrl.abort();
  sceneCtrl = new AbortController();
  const sSignal = sceneCtrl.signal;

  set({ isLoadingScene: true });

  const holePromise = get().selectHole(nextHole, { clearAssay: true });
  const scenePromise = fetchScene3D(boot.project, boot.source_mode, nextHole, sSignal)
    .then((scene) => {
      if (!sSignal.aborted) {
        set((s) => ({
          sceneData: scene,
          sceneRevision: s.sceneRevision + 1,
          isLoadingScene: false,
        }));
      }
    })
    .catch((err) => {
      if (!isAbortError(err) && !sSignal.aborted) {
        console.error('[Scene3D]', err);
        set({ isLoadingScene: false });
      }
    });

  await Promise.all([holePromise, scenePromise]);
}

export const useAppStore = create<AppState>((set, get) => ({
  project: 'Ferrobamba',
  sourceMode: 'sql',
  activeView: 'inicio',
  darkMode: getStoredDarkMode(),
  isSidebarCollapsed: false,

  bootstrap: null,
  sceneData: null,
  sceneRevision: 0,

  selectedHole: '',
  selectedTestType: 'ALL',
  selectedAssay: null,
  selectedLito: 'MZB_P',
  activeSubtab: 'Resumen',

  holeCache: {},
  structuresCache: {},

  isLoadingProject: false,
  isLoadingScene: false,
  isLoadingHole: false,
  isLoadingStructures: false,
  isUploading: false,
  projectError: null,
  uploadFeedback: null,

  setDarkMode: (dark) => {
    persistTheme(dark);
    set({ darkMode: dark });
  },

  toggleSidebar: () => set((s) => ({ isSidebarCollapsed: !s.isSidebarCollapsed })),

  setActiveView: (view) => set({ activeView: view }),

  setActiveSubtab: (subtab) => set({ activeSubtab: subtab }),

  setSelectedTestType: (testType) => {
    const curAssay = get().selectedAssay;
    if (testType !== 'ALL' && curAssay && curAssay.test_code !== testType) {
      set({ selectedTestType: testType, selectedAssay: null });
    } else {
      set({ selectedTestType: testType });
    }
  },

  setSelectedLito: (comboKey) => set({ selectedLito: comboKey }),

  initApp: async () => {
    const { project, sourceMode } = get();
    if (projectCtrl) projectCtrl.abort();
    projectCtrl = new AbortController();
    const signal = projectCtrl.signal;
    set({ isLoadingProject: true, projectError: null });
    try {
      const boot = await fetchBootstrap(project, sourceMode, signal);
      if (signal.aborted) return;
      await hydrateAfterBootstrap(boot, get, set);
    } catch (err) {
      if (!isAbortError(err)) {
        set({ projectError: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      if (!signal.aborted) set({ isLoadingProject: false });
    }
  },

  setProject: async (nextProject) => {
    const { project, sourceMode, selectedHole } = get();
    if (nextProject === project && get().bootstrap) return;
    if (projectCtrl) projectCtrl.abort();
    projectCtrl = new AbortController();
    const signal = projectCtrl.signal;
    set({ isLoadingProject: true, projectError: null });
    try {
      const boot = await fetchBootstrap(nextProject, sourceMode, signal);
      if (signal.aborted) return;
      await hydrateAfterBootstrap(boot, get, set, selectedHole);
    } catch (err) {
      if (!isAbortError(err)) {
        set({ projectError: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      if (!signal.aborted) set({ isLoadingProject: false });
    }
  },

  setSourceMode: async (nextMode) => {
    const { project, sourceMode, selectedHole, bootstrap } = get();
    if (nextMode === sourceMode && bootstrap && (nextMode !== 'sql' || bootstrap.sql_connected)) {
      return;
    }
    if (projectCtrl) projectCtrl.abort();
    projectCtrl = new AbortController();
    const signal = projectCtrl.signal;
    set({ isLoadingProject: true, projectError: null });
    try {
      const boot = await fetchBootstrap(project, nextMode, signal);
      if (signal.aborted) return;
      await hydrateAfterBootstrap(boot, get, set, selectedHole);
    } catch (err) {
      if (!isAbortError(err)) {
        set({ projectError: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      if (!signal.aborted) set({ isLoadingProject: false });
    }
  },

  reloadSql: async () => {
    const { project, selectedHole } = get();
    set({ isLoadingProject: true, projectError: null });
    try {
      const boot = await reloadProjectSql(project);
      set({ holeCache: {}, structuresCache: {} });
      await hydrateAfterBootstrap(boot, get, set, selectedHole);
    } catch (err) {
      set({ projectError: err instanceof Error ? err.message : String(err) });
    } finally {
      set({ isLoadingProject: false });
    }
  },

  selectHole: async (holeId, opts = {}) => {
    const cleanHole = (holeId || '').trim();
    if (!cleanHole) return;

    const { project, sourceMode, bootstrap, holeCache } = get();
    const rev = bootstrap?.data_rev ?? 0;
    const cacheKey = makeHoleCacheKey(project, sourceMode, rev, cleanHole);

    const partial: Partial<AppState> = { selectedHole: cleanHole };
    if (opts.clearAssay !== false) {
      partial.selectedAssay = null;
      partial.selectedTestType = 'ALL';
    }
    set(partial);

    if (holeCache[cacheKey]) {
      return;
    }

    if (holeCtrl) holeCtrl.abort();
    holeCtrl = new AbortController();
    const signal = holeCtrl.signal;
    set({ isLoadingHole: true });
    try {
      const detail = await fetchHoleDetail(project, cleanHole, sourceMode, signal);
      if (signal.aborted) return;
      set((s) => ({
        holeCache: { ...s.holeCache, [cacheKey]: detail },
      }));
    } catch (err) {
      if (!isAbortError(err)) {
        console.error('[HoleDetail]', err);
      }
    } finally {
      if (!signal.aborted) set({ isLoadingHole: false });
    }
  },

  selectAssay: async (holeId, testCode, assayKey) => {
    const cleanHole = (holeId || get().selectedHole || '').trim();
    if (!cleanHole) return;

    const cur = get().selectedAssay;
    if (cur && cur.hole_id === cleanHole && cur.assay_key === assayKey && cur.test_code === testCode) {
      set({ selectedAssay: null });
      return;
    }

    set({
      activeSubtab: 'Resumen',
      selectedTestType: testCode || 'ALL',
      selectedAssay: { hole_id: cleanHole, test_code: testCode, assay_key: assayKey },
    });

    await get().selectHole(cleanHole, { clearAssay: false });

    if (testCode === 'CD') {
      const { project, sourceMode, bootstrap, structuresCache } = get();
      const rev = bootstrap?.data_rev ?? 0;
      const cacheKey = makeHoleCacheKey(project, sourceMode, rev, cleanHole);
      if (!structuresCache[cacheKey]) {
        if (structCtrl) structCtrl.abort();
        structCtrl = new AbortController();
        const signal = structCtrl.signal;
        set({ isLoadingStructures: true });
        try {
          const structs = await fetchHoleStructures(project, cleanHole, sourceMode, signal);
          if (signal.aborted) return;
          set((s) => ({
            structuresCache: { ...s.structuresCache, [cacheKey]: structs },
          }));
        } catch (err) {
          if (!isAbortError(err)) {
            console.error('[Structures]', err);
          }
        } finally {
          if (!signal.aborted) set({ isLoadingStructures: false });
        }
      }
    }
  },

  clearSelectedAssay: () => set({ selectedAssay: null }),

  uploadTabularFiles: async (files, targetKey) => {
    if (!files || files.length === 0) return;
    const { project, selectedHole } = get();
    set({ isUploading: true });
    try {
      const res = await uploadTabularFilesApi(files, project, targetKey);
      set({ uploadFeedback: res.feedback, holeCache: {}, structuresCache: {} });
      await hydrateAfterBootstrap(res.bootstrap, get, set, selectedHole);
    } catch (err) {
      set({
        uploadFeedback: {
          level: 'danger',
          message: err instanceof Error ? err.message : String(err),
        },
      });
    } finally {
      set({ isUploading: false });
    }
  },

  uploadTopographyFile: async (file) => {
    if (!file) return;
    const { project, sourceMode, selectedHole } = get();
    set({ isUploading: true });
    try {
      const res = await uploadTopographyFileApi(file, project, sourceMode);
      set({ uploadFeedback: res.feedback });
      await hydrateAfterBootstrap(res.bootstrap, get, set, selectedHole);
    } catch (err) {
      set({
        uploadFeedback: {
          level: 'danger',
          message: err instanceof Error ? err.message : String(err),
        },
      });
    } finally {
      set({ isUploading: false });
    }
  },

  runSessionAction: async (action) => {
    const { project, sourceMode, selectedHole } = get();
    set({ isUploading: true });
    try {
      const res = await runSessionActionApi(action, project, sourceMode);
      set({ uploadFeedback: res.feedback, holeCache: {}, structuresCache: {} });
      await hydrateAfterBootstrap(res.bootstrap, get, set, selectedHole);
    } catch (err) {
      set({
        uploadFeedback: {
          level: 'danger',
          message: err instanceof Error ? err.message : String(err),
        },
      });
    } finally {
      set({ isUploading: false });
    }
  },
}));

const EMPTY_STRUCTURES: StructureItem[] = [];

export function getActiveHoleDetail(state: AppState): HoleDetailPayload | null {
  const rev = state.bootstrap?.data_rev ?? 0;
  const key = makeHoleCacheKey(state.project, state.sourceMode, rev, state.selectedHole);
  return state.holeCache[key] ?? null;
}

export function getActiveHoleStructures(state: AppState): StructureItem[] {
  const rev = state.bootstrap?.data_rev ?? 0;
  const key = makeHoleCacheKey(state.project, state.sourceMode, rev, state.selectedHole);
  return state.structuresCache[key] ?? EMPTY_STRUCTURES;
}
