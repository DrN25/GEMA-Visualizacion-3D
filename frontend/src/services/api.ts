import type {
  BootstrapPayload,
  HoleDetailPayload,
  ProjectName,
  Scene3DPayload,
  SourceMode,
  StructureItem,
  UploadFeedback,
} from '../types/geomechanics';
import { prepareTopographyUploadFile } from '../utils/dxfParser';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
export const ENSAYOS_ESPECIALES_URL =
  (import.meta.env.VITE_ENSAYOS_ESPECIALES_URL || 'http://127.0.0.1:5175').trim();

const SID_KEY = 'gema_vis3d_sid';
let memorySessionId: string | null = null;

export function getSessionId(): string {
  if (memorySessionId) return memorySessionId;
  try {
    const existing = sessionStorage.getItem(SID_KEY);
    if (existing) {
      memorySessionId = existing;
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SID_KEY, generated);
    memorySessionId = generated;
    return generated;
  } catch {
    memorySessionId = `sid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return memorySessionId;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Session-Id', getSessionId());
  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  if (!resp.ok) {
    let detail = `Error HTTP ${resp.status}`;
    try {
      const errBody = await resp.json();
      if (errBody?.detail) detail = String(errBody.detail);
    } catch {
      // ignore non-json error
    }
    throw new Error(detail);
  }
  return (await resp.json()) as T;
}

export async function fetchBootstrap(
  project: ProjectName,
  source: SourceMode,
  signal?: AbortSignal,
): Promise<BootstrapPayload> {
  const params = new URLSearchParams({ source });
  return requestJson<BootstrapPayload>(
    `/api/projects/${encodeURIComponent(project)}/bootstrap?${params.toString()}`,
    { signal, cache: 'no-store' },
  );
}

export async function fetchScene3D(
  project: ProjectName,
  source: SourceMode,
  selectedHole?: string | null,
  signal?: AbortSignal,
): Promise<Scene3DPayload> {
  const params = new URLSearchParams({ source });
  if (selectedHole) params.set('selected_hole', selectedHole);
  return requestJson<Scene3DPayload>(
    `/api/projects/${encodeURIComponent(project)}/scene-3d?${params.toString()}`,
    { signal },
  );
}

export async function fetchHoleDetail(
  project: ProjectName,
  holeId: string,
  source: SourceMode,
  signal?: AbortSignal,
): Promise<HoleDetailPayload> {
  const params = new URLSearchParams({ source });
  return requestJson<HoleDetailPayload>(
    `/api/projects/${encodeURIComponent(project)}/holes/${encodeURIComponent(holeId)}?${params.toString()}`,
    { signal },
  );
}

export async function fetchHoleStructures(
  project: ProjectName,
  holeId: string,
  source: SourceMode,
  signal?: AbortSignal,
): Promise<StructureItem[]> {
  const params = new URLSearchParams({ source });
  const data = await requestJson<{ hole_id: string; structures: StructureItem[] }>(
    `/api/projects/${encodeURIComponent(project)}/holes/${encodeURIComponent(holeId)}/structures?${params.toString()}`,
    { signal },
  );
  return data.structures || [];
}

export async function reloadProjectSql(project: ProjectName): Promise<BootstrapPayload> {
  return requestJson<BootstrapPayload>(
    `/api/projects/${encodeURIComponent(project)}/reload`,
    { method: 'POST' },
  );
}

export async function uploadTabularFilesApi(
  files: File[],
  project: ProjectName,
  targetKey?: string,
): Promise<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }> {
  const form = new FormData();
  for (const file of files) {
    const prepared = file.name.toLowerCase().endsWith('.dxf')
      ? await prepareTopographyUploadFile(file)
      : file;
    form.append('files', prepared);
  }
  form.append('target_key', targetKey || 'auto');
  form.append('project', project);
  return requestJson<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }>(
    '/api/upload/tabular',
    { method: 'POST', body: form },
  );
}

export async function uploadTopographyFileApi(
  file: File,
  project: ProjectName,
  source: SourceMode,
): Promise<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }> {
  const prepared = await prepareTopographyUploadFile(file);
  const form = new FormData();
  form.append('file', prepared);
  form.append('project', project);
  form.append('source', source);
  return requestJson<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }>(
    '/api/upload/topography',
    { method: 'POST', body: form },
  );
}

export async function runSessionActionApi(
  action: string,
  project: ProjectName,
  source: SourceMode,
): Promise<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }> {
  return requestJson<{ feedback: UploadFeedback; bootstrap: BootstrapPayload }>(
    '/api/session/action',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, project, source }),
    },
  );
}
