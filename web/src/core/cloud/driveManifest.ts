import type { FPGAProject, HDLFile } from '../../ui/panels/FPGAPlatform/types';
import type { WorkspaceFamily } from '../services/workspaceRouting';
import {
  DEFAULT_BASYS3_XDC,
  FPGAProjectMeta,
  makeDefaultProjectMeta,
} from '../../ui/workspaces/fpga/workbenchHelpers';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_ROOT_FOLDER_NAME = 'Engineering Karnal';
export const DRIVE_MANIFEST_FILENAME = 'project.json';
export const DRIVE_MANIFEST_VERSION = 2;

export interface DriveProjectFileEntry {
  path: string;
  content: string;
  language?: string;
  isTestbench?: boolean;
}

export interface DriveProjectManifest {
  schemaVersion: number;
  workspaceType?: WorkspaceFamily;
  name: string;
  boardId: string;
  componentId?: string;
  topModule?: string;
  settings: FPGAProject['settings'];
  meta: FPGAProjectMeta;
  files: DriveProjectFileEntry[];
  /** Serialized ProjectSerializer JSON for Circuit Simulation & Microcontroller board canvases */
  circuitData?: string;
  /** Serialized EmbeddedProject state for Microcontroller firmware workspace */
  embeddedProject?: Record<string, unknown>;
  updatedAt: string;
}

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function detectTopModuleFromFiles(files: DriveProjectFileEntry[], fallbackName: string): string {
  const hdlFiles = files.filter(
    (f) => !f.isTestbench && (f.path.endsWith('.v') || f.path.endsWith('.sv'))
  );
  for (const file of hdlFiles) {
    const match = file.content.match(/\bmodule\s+(\w+)/);
    if (match) return match[1];
  }
  const sanitized = (fallbackName || 'top').replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z_]/, '_');
  return sanitized || 'top';
}

export function projectToBackendFiles(project: FPGAProject): Array<{ path: string; content: string }> {
  return Object.values(project.files ?? {}).map((file) => ({
    path: file.path || file.name,
    content: file.content ?? '',
  }));
}

export function serializeDriveManifest(project: FPGAProject, meta: FPGAProjectMeta): DriveProjectManifest {
  const files: DriveProjectFileEntry[] = Object.values(project.files ?? {}).map((file) => ({
    path: file.path || file.name,
    content: file.content ?? '',
    language: file.language,
    isTestbench: file.isTestbench,
  }));

  const now = new Date().toISOString();
  return {
    schemaVersion: DRIVE_MANIFEST_VERSION,
    workspaceType: 'fpga',
    name: project.name.trim() || 'Untitled Project',
    boardId: project.boardId || 'basys3',
    componentId: project.componentId,
    topModule: detectTopModuleFromFiles(files, project.name),
    settings: {
      optimization: project.settings?.optimization ?? 'balanced',
      timescale: project.settings?.timescale ?? '1ns/1ps',
      maxDurationNs: project.settings?.maxDurationNs ?? 1000,
      frequencyHz: project.settings?.frequencyHz ?? 100_000_000,
    },
    meta: {
      ...makeDefaultProjectMeta(),
      ...meta,
      updatedAt: now,
    },
    files,
    updatedAt: now,
  };
}

export interface WorkspaceDrivePayload {
  workspaceType: WorkspaceFamily;
  name: string;
  boardId?: string;
  componentId?: string;
  circuitData?: string;
  embeddedProject?: Record<string, unknown>;
  files?: DriveProjectFileEntry[];
  meta?: Partial<FPGAProjectMeta>;
}

export function serializeWorkspaceDriveManifest(payload: WorkspaceDrivePayload): DriveProjectManifest {
  const now = new Date().toISOString();
  const baseMeta = makeDefaultProjectMeta();
  const files = payload.files ?? [];
  return {
    schemaVersion: DRIVE_MANIFEST_VERSION,
    workspaceType: payload.workspaceType,
    name: payload.name.trim() || 'Untitled Project',
    boardId: payload.boardId || payload.workspaceType,
    componentId: payload.componentId,
    topModule: payload.workspaceType === 'fpga' ? detectTopModuleFromFiles(files, payload.name) : undefined,
    settings: {
      optimization: 'balanced',
      timescale: '1ns/1ps',
      maxDurationNs: 1000,
      frequencyHz: 100_000_000,
    },
    meta: {
      ...baseMeta,
      ...payload.meta,
      platform: payload.meta?.platform || (
        payload.workspaceType === 'microcontroller'
          ? 'Microcontroller'
          : payload.workspaceType === 'circuit'
            ? 'Circuit Simulation'
            : baseMeta.platform
      ),
      updatedAt: now,
    },
    files,
    circuitData: payload.circuitData,
    embeddedProject: payload.embeddedProject,
    updatedAt: now,
  };
}

export function parseAndValidateDriveManifest(
  rawJson: string
): { ok: true; manifest: DriveProjectManifest } | { ok: false; error: string } {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid project.json manifest: could not parse JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Invalid project.json manifest: expected a JSON object.' };
  }

  if (typeof parsed.name !== 'string' || !parsed.name.trim()) {
    return { ok: false, error: 'Invalid project.json manifest: missing project name.' };
  }

  if (!Array.isArray(parsed.files)) {
    return { ok: false, error: 'Invalid project.json manifest: files must be an array.' };
  }

  const normalizedFiles: DriveProjectFileEntry[] = [];
  for (const item of parsed.files) {
    if (!item || typeof item !== 'object' || typeof item.path !== 'string' || !item.path.trim()) {
      return { ok: false, error: 'Invalid project.json manifest: each file entry must include a path.' };
    }
    normalizedFiles.push({
      path: item.path.trim(),
      content: typeof item.content === 'string' ? item.content : '',
      language: typeof item.language === 'string' ? item.language : undefined,
      isTestbench: Boolean(item.isTestbench),
    });
  }

  const workspaceType: WorkspaceFamily =
    parsed.workspaceType === 'circuit' || parsed.workspaceType === 'microcontroller' || parsed.workspaceType === 'fpga'
      ? parsed.workspaceType
      : 'fpga';

  const defaultMeta = makeDefaultProjectMeta();
  const manifest: DriveProjectManifest = {
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : DRIVE_MANIFEST_VERSION,
    workspaceType,
    name: parsed.name.trim(),
    boardId: typeof parsed.boardId === 'string' && parsed.boardId.trim() ? parsed.boardId.trim() : 'basys3',
    componentId: typeof parsed.componentId === 'string' ? parsed.componentId : undefined,
    topModule:
      typeof parsed.topModule === 'string' && parsed.topModule.trim()
        ? parsed.topModule.trim()
        : workspaceType === 'fpga'
          ? detectTopModuleFromFiles(normalizedFiles, parsed.name)
          : undefined,
    settings: {
      optimization: parsed.settings?.optimization ?? 'balanced',
      timescale: parsed.settings?.timescale ?? '1ns/1ps',
      maxDurationNs:
        typeof parsed.settings?.maxDurationNs === 'number' && Number.isFinite(parsed.settings.maxDurationNs)
          ? parsed.settings.maxDurationNs
          : 1000,
      frequencyHz:
        typeof parsed.settings?.frequencyHz === 'number' && Number.isFinite(parsed.settings.frequencyHz)
          ? parsed.settings.frequencyHz
          : 100_000_000,
    },
    meta: {
      ...defaultMeta,
      ...(parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}),
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : typeof parsed.meta?.updatedAt === 'string'
            ? parsed.meta.updatedAt
            : defaultMeta.updatedAt,
    },
    files: normalizedFiles,
    circuitData: typeof parsed.circuitData === 'string' ? parsed.circuitData : undefined,
    embeddedProject:
      parsed.embeddedProject && typeof parsed.embeddedProject === 'object' && !Array.isArray(parsed.embeddedProject)
        ? (parsed.embeddedProject as Record<string, unknown>)
        : undefined,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : defaultMeta.updatedAt,
  };

  return { ok: true, manifest };
}

function inferLanguage(path: string, explicit?: string): HDLFile['language'] {
  if (
    explicit === 'verilog' ||
    explicit === 'systemverilog' ||
    explicit === 'xdc' ||
    explicit === 'pcf' ||
    explicit === 'vcd' ||
    explicit === 'log' ||
    explicit === 'json'
  ) {
    return explicit;
  }
  const lower = path.toLowerCase();
  if (lower.endsWith('.sv')) return 'systemverilog';
  if (lower.endsWith('.xdc')) return 'xdc';
  if (lower.endsWith('.pcf')) return 'pcf';
  if (lower.endsWith('.vcd')) return 'vcd';
  if (lower.endsWith('.log')) return 'log';
  if (lower.endsWith('.json')) return 'json';
  return 'verilog';
}

export function manifestToFPGAProject(
  driveFolderId: string,
  manifest: DriveProjectManifest
): { project: FPGAProject; meta: FPGAProjectMeta } {
  const filesMap: Record<string, HDLFile> = {};
  for (const entry of manifest.files) {
    const fileName = entry.path.split('/').pop() || entry.path;
    filesMap[entry.path] = {
      name: fileName,
      path: entry.path,
      content: entry.content,
      language: inferLanguage(entry.path, entry.language),
      isTestbench: entry.isTestbench,
      isDirty: false,
    };
  }

  const hasConstraint = Object.keys(filesMap).some(
    (p) => p.toLowerCase().endsWith('.xdc') || p.toLowerCase().endsWith('.pcf')
  );
  if (!hasConstraint) {
    filesMap['constraints/basys3.xdc'] = {
      name: 'basys3.xdc',
      path: 'constraints/basys3.xdc',
      content: DEFAULT_BASYS3_XDC,
      language: 'xdc',
      isDirty: false,
    };
  }

  const filePaths = Object.keys(filesMap);
  const activeFilePath =
    filePaths.find((p) => p === 'hdl/top.v') ??
    filePaths.find((p) => p.endsWith('.v') || p.endsWith('.sv')) ??
    filePaths[0] ??
    null;

  const project: FPGAProject = {
    // Keep Drive folder ID as the durable frontend project identity.
    id: driveFolderId,
    name: manifest.name,
    boardId: manifest.boardId,
    componentId: manifest.componentId || 'virtual_basys3',
    files: filesMap,
    activeFilePath,
    openFilePaths: filePaths.slice(0, 2),
    settings: { ...manifest.settings },
  };

  return {
    project,
    meta: {
      ...makeDefaultProjectMeta(),
      ...manifest.meta,
      updatedAt: manifest.updatedAt,
    },
  };
}
