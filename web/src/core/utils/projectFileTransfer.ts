import type { WorkspaceFamily } from '../services/workspaceRouting';
import type { ProjectData } from '../../editor/workspace/ProjectSerializer';

export const WORKSPACE_BUNDLE_KIND = 'ssvisionlab-workspace' as const;
export const WORKSPACE_BUNDLE_VERSION = 1;

export interface WorkspaceLocalBundle {
  kind: typeof WORKSPACE_BUNDLE_KIND;
  schemaVersion: number;
  workspaceType: Exclude<WorkspaceFamily, 'fpga'>;
  name: string;
  description?: string;
  exportedAt: string;
  circuit: ProjectData;
  embeddedProject?: Record<string, unknown> | null;
}

export interface ParsedWorkspaceBundle {
  ok: true;
  workspaceType: WorkspaceFamily;
  name: string;
  circuitJson: string;
  circuit: ProjectData;
  embeddedProject: Record<string, unknown> | null;
  firmwareFileCount: number;
}

export type ParseWorkspaceBundleResult =
  | ParsedWorkspaceBundle
  | { ok: false; error: string };

export function sanitizeProjectFilename(
  name: string,
  extension: string = 'ssvision.json'
): string {
  const cleanExt = extension.replace(/^\.+/, '') || 'json';
  const slug = (name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'project'}.${cleanExt}`;
}

export function normalizeProjectName(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isDuplicateProjectName(
  candidateName: string,
  existingNames: Iterable<string>,
  excludeName?: string
): boolean {
  const target = normalizeProjectName(candidateName);
  if (!target) return false;
  const excluded = excludeName !== undefined ? normalizeProjectName(excludeName) : null;
  for (const existing of existingNames) {
    const normalized = normalizeProjectName(existing);
    if (!normalized) continue;
    if (excluded !== null && normalized === excluded) continue;
    if (normalized === target) return true;
  }
  return false;
}

export function makeUniqueProjectName(
  baseName: string,
  existingNames: Iterable<string>
): string {
  const cleanBase = (baseName || '').trim() || 'Untitled Project';
  const taken = new Set<string>();
  for (const name of existingNames) {
    const normalized = normalizeProjectName(name);
    if (normalized) taken.add(normalized);
  }
  if (!taken.has(normalizeProjectName(cleanBase))) {
    return cleanBase;
  }
  let counter = 2;
  while (taken.has(normalizeProjectName(`${cleanBase} (${counter})`))) {
    counter += 1;
  }
  return `${cleanBase} (${counter})`;
}

/**
 * Triggers a browser file download reliably across desktop, mobile Safari, and sandboxed iframes.
 * Defers revoking the object URL so the browser finishes reading the blob before cleanup.
 */
export async function downloadProjectBlob(
  filename: string,
  content: string,
  mimeType: string = 'application/json;charset=utf-8'
): Promise<void> {
  const blob = new Blob([content], { type: mimeType });
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
  if (nav && typeof nav.msSaveOrOpenBlob === 'function') {
    nav.msSaveOrOpenBlob(blob, filename);
    return;
  }

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    link.style.position = 'fixed';
    link.style.left = '-9999px';
    link.style.opacity = '0';
    document.body.appendChild(link);
    link.click();
    await new Promise<void>((resolve) => {
      window.setTimeout(() => {
        if (link.parentNode) {
          link.parentNode.removeChild(link);
        }
        resolve();
      }, 120);
    });
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  }
}

export function serializeWorkspaceLocalBundle(params: {
  workspaceType: Exclude<WorkspaceFamily, 'fpga'>;
  name: string;
  description?: string;
  circuitJson: string;
  embeddedProject?: Record<string, unknown> | null;
}): string {
  const parsedCircuit = JSON.parse(params.circuitJson) as ProjectData;
  const cleanName = params.name.trim() || parsedCircuit?.metadata?.name || 'Untitled Project';
  const bundle: WorkspaceLocalBundle = {
    kind: WORKSPACE_BUNDLE_KIND,
    schemaVersion: WORKSPACE_BUNDLE_VERSION,
    workspaceType: params.workspaceType,
    name: cleanName,
    description: params.description,
    exportedAt: new Date().toISOString(),
    circuit: {
      ...parsedCircuit,
      metadata: {
        ...parsedCircuit.metadata,
        name: cleanName,
        description: params.description || parsedCircuit.metadata?.description || '',
      },
    },
    embeddedProject:
      params.workspaceType === 'microcontroller' && params.embeddedProject
        ? params.embeddedProject
        : undefined,
  };
  return JSON.stringify(bundle, null, 2);
}

function isValidProjectData(candidate: unknown): candidate is ProjectData {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  if (typeof obj.version !== 'string') return false;
  if (!obj.camera || typeof obj.camera !== 'object' || Array.isArray(obj.camera)) return false;
  const cam = obj.camera as Record<string, unknown>;
  if (typeof cam.zoom !== 'number' || !cam.offset || typeof cam.offset !== 'object') return false;
  if (!Array.isArray(obj.components)) return false;
  return true;
}

function countEmbeddedFiles(embedded: Record<string, unknown> | null): number {
  if (!embedded || !embedded.files || typeof embedded.files !== 'object' || Array.isArray(embedded.files)) {
    return 0;
  }
  return Object.keys(embedded.files as Record<string, unknown>).length;
}

export function parseWorkspaceLocalBundle(rawJson: string): ParseWorkspaceBundleResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Project file must contain a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;

  // Detect FPGA project bundle so user gets a clear explanation
  if (
    (obj.project && typeof obj.project === 'object' && !Array.isArray(obj.project) && (obj.project as any).files) ||
    (obj.workspaceType === 'fpga') ||
    (!obj.circuit && !obj.circuitData && !obj.components && obj.files && !Array.isArray(obj.files))
  ) {
    return {
      ok: false,
      error: 'This file is an FPGA Workbench project. Open a Basys 3 / FPGA project to import it.',
    };
  }

  // 1. Wrapped SSVisionLab Workspace Bundle
  if (obj.kind === WORKSPACE_BUNDLE_KIND || (obj.circuit && typeof obj.circuit === 'object')) {
    if (!isValidProjectData(obj.circuit)) {
      return { ok: false, error: 'Workspace bundle is missing valid circuit canvas data.' };
    }
    const wsType: WorkspaceFamily =
      obj.workspaceType === 'microcontroller' ? 'microcontroller' : 'circuit';
    const embedded =
      obj.embeddedProject && typeof obj.embeddedProject === 'object' && !Array.isArray(obj.embeddedProject)
        ? (obj.embeddedProject as Record<string, unknown>)
        : null;
    const name =
      (typeof obj.name === 'string' && obj.name.trim()) ||
      obj.circuit.metadata?.name ||
      'Imported Project';
    return {
      ok: true,
      workspaceType: wsType,
      name,
      circuit: obj.circuit,
      circuitJson: JSON.stringify(obj.circuit),
      embeddedProject: embedded,
      firmwareFileCount: countEmbeddedFiles(embedded),
    };
  }

  // 2. Drive manifest format exported/copied as JSON (contains circuitData string)
  if (typeof obj.circuitData === 'string') {
    try {
      const innerCircuit = JSON.parse(obj.circuitData);
      if (!isValidProjectData(innerCircuit)) {
        return { ok: false, error: 'Project manifest contains invalid circuit data.' };
      }
      const wsType: WorkspaceFamily =
        obj.workspaceType === 'microcontroller' ? 'microcontroller' : 'circuit';
      const embedded =
        obj.embeddedProject && typeof obj.embeddedProject === 'object' && !Array.isArray(obj.embeddedProject)
          ? (obj.embeddedProject as Record<string, unknown>)
          : null;
      const name =
        (typeof obj.name === 'string' && obj.name.trim()) ||
        innerCircuit.metadata?.name ||
        'Imported Project';
      return {
        ok: true,
        workspaceType: wsType,
        name,
        circuit: innerCircuit,
        circuitJson: obj.circuitData,
        embeddedProject: embedded,
        firmwareFileCount: countEmbeddedFiles(embedded),
      };
    } catch {
      return { ok: false, error: 'Project manifest contains unreadable circuit JSON.' };
    }
  }

  // 3. Legacy bare ProjectData JSON from ProjectSerializer.serialize()
  if (isValidProjectData(obj)) {
    const name = obj.metadata?.name?.trim() || 'Imported Project';
    return {
      ok: true,
      workspaceType: 'circuit',
      name,
      circuit: obj,
      circuitJson: JSON.stringify(obj),
      embeddedProject: null,
      firmwareFileCount: 0,
    };
  }

  return {
    ok: false,
    error: 'Unrecognized project format. Missing standard SSVisionLab circuit or bundle fields.',
  };
}

export interface LocalSavedProjectRecord {
  id: string;
  name: string;
  workspaceType: Exclude<WorkspaceFamily, 'fpga'>;
  savedAt: string;
  componentCount: number;
  wireCount: number;
  firmwareFileCount: number;
  bundleJson: string;
}

const LOCAL_SAVED_PROJECTS_KEY = 'ssvisionlab_saved_workspace_projects_v1';

export function countPlacedCircuitParts(components: readonly unknown[]): number {
  return components.filter((component) => {
    if (!component || typeof component !== 'object' || !('definitionId' in component)) return true;
    return String(component.definitionId || '').toLowerCase() !== 'wire_junction';
  }).length;
}

export function listLocalSavedProjects(
  workspaceType?: Exclude<WorkspaceFamily, 'fpga'>
): LocalSavedProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SAVED_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list = parsed.filter(
      (item): item is LocalSavedProjectRecord =>
        Boolean(item && typeof item.id === 'string' && typeof item.bundleJson === 'string')
    );
    const filtered = workspaceType ? list.filter((item) => item.workspaceType === workspaceType) : list;
    return filtered
      .map((item) => {
        const bundle = parseWorkspaceLocalBundle(item.bundleJson);
        return bundle.ok
          ? { ...item, componentCount: countPlacedCircuitParts(bundle.circuit.components) }
          : item;
      })
      .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } catch {
    return [];
  }
}

export function upsertLocalSavedProject(
  record: Omit<LocalSavedProjectRecord, 'savedAt'> & { savedAt?: string }
): LocalSavedProjectRecord {
  const savedAt = record.savedAt || new Date().toISOString();
  const nextRecord: LocalSavedProjectRecord = { ...record, savedAt };
  const all = listLocalSavedProjects();
  const idx = all.findIndex((item) => item.id === nextRecord.id);
  if (idx >= 0) {
    all[idx] = nextRecord;
  } else {
    all.unshift(nextRecord);
  }
  window.localStorage.setItem(LOCAL_SAVED_PROJECTS_KEY, JSON.stringify(all.slice(0, 40)));
  return nextRecord;
}

export function deleteLocalSavedProject(id: string): void {
  const all = listLocalSavedProjects();
  const next = all.filter((item) => item.id !== id);
  window.localStorage.setItem(LOCAL_SAVED_PROJECTS_KEY, JSON.stringify(next));
}
