import type { FPGAProject } from '../../ui/panels/FPGAPlatform/types';
import type { FPGAProjectMeta } from '../../ui/workspaces/fpga/workbenchHelpers';
import {
  DRIVE_MANIFEST_FILENAME,
  DRIVE_ROOT_FOLDER_NAME,
  DriveProjectManifest,
  WorkspaceDrivePayload,
  escapeDriveQueryValue,
  manifestToFPGAProject,
  parseAndValidateDriveManifest,
  serializeDriveManifest,
  serializeWorkspaceDriveManifest,
} from './driveManifest';
import { notifyDriveAuthInvalidated } from './firebaseAuth';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

export class DriveAuthError extends Error {
  readonly needsConsent: boolean;
  constructor(
    message: string = 'Google Drive session expired. Click Reconnect to refresh access.',
    needsConsent: boolean = false
  ) {
    super(message);
    this.name = 'DriveAuthError';
    this.needsConsent = needsConsent;
  }
}

export interface DriveProjectSummary {
  driveFolderId: string;
  manifestFileId: string;
  name: string;
  updatedAt: string;
  manifest: DriveProjectManifest;
  project: FPGAProject;
  meta: FPGAProjectMeta;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401) {
    notifyDriveAuthInvalidated(false);
    throw new DriveAuthError();
  }

  if (!response.ok) {
    let detail = '';
    try {
      const text = await response.text();
      if (text) {
        try {
          const parsed = JSON.parse(text);
          detail = parsed?.error?.message || text;
        } catch {
          detail = text;
        }
      }
    } catch {
      // ignore body read error
    }
    if (response.status === 403) {
      if (/insufficient|scope|permission/i.test(detail)) {
        notifyDriveAuthInvalidated(true);
        throw new DriveAuthError(
          'Google Drive permission was not granted for this account. Please sign in again and allow Google Drive access.',
          true
        );
      }
      throw new Error(
        `Google Drive access denied (403)${detail ? `: ${detail}` : '. Check that Google Drive API is enabled for this project.'}`
      );
    }
    throw new Error(
      `Google Drive API error (${response.status})${detail ? `: ${detail}` : ''}`
    );
  }

  return response;
}

async function findFolderByName(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; name: string } | null> {
  const escaped = escapeDriveQueryValue(name);
  const parts = [
    `mimeType = '${FOLDER_MIME_TYPE}'`,
    `name = '${escaped}'`,
    'trashed = false',
  ];
  if (parentId) {
    parts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  }
  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id, name)',
    pageSize: '10',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0] ?? null;
}

async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; name: string }> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME_TYPE,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }
  const res = await driveFetch(`${DRIVE_API_BASE}/files?fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  return (await res.json()) as { id: string; name: string };
}

export async function findOrCreateRootFolder(accessToken: string): Promise<string> {
  const existing = await findFolderByName(accessToken, DRIVE_ROOT_FOLDER_NAME);
  if (existing) return existing.id;
  const created = await createFolder(accessToken, DRIVE_ROOT_FOLDER_NAME);
  return created.id;
}

async function findManifestFile(
  accessToken: string,
  folderId: string
): Promise<{ id: string; name: string; modifiedTime?: string } | null> {
  const params = new URLSearchParams({
    q: `'${escapeDriveQueryValue(folderId)}' in parents and name = '${DRIVE_MANIFEST_FILENAME}' and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '5',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };
  return data.files?.[0] ?? null;
}

async function uploadNewManifestFile(
  accessToken: string,
  folderId: string,
  manifest: DriveProjectManifest
): Promise<string> {
  const boundary = `-------ssvl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata = JSON.stringify({
    name: DRIVE_MANIFEST_FILENAME,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const content = JSON.stringify(manifest, null, 2);

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function updateExistingManifestFile(
  accessToken: string,
  manifestFileId: string,
  manifest: DriveProjectManifest
): Promise<void> {
  await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(manifestFileId)}?uploadType=media`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(manifest, null, 2),
    }
  );
}

export async function readDriveProjectManifest(
  accessToken: string,
  folderId: string
): Promise<{ manifestFileId: string; manifest: DriveProjectManifest; project: FPGAProject; meta: FPGAProjectMeta }> {
  const manifestFile = await findManifestFile(accessToken, folderId);
  if (!manifestFile) {
    throw new Error(`Project folder is missing ${DRIVE_MANIFEST_FILENAME}.`);
  }
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(manifestFile.id)}?alt=media`,
    accessToken
  );
  const raw = await res.text();
  const parsed = parseAndValidateDriveManifest(raw);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  const { project, meta } = manifestToFPGAProject(folderId, parsed.manifest);
  return {
    manifestFileId: manifestFile.id,
    manifest: parsed.manifest,
    project,
    meta,
  };
}

export async function listDriveProjects(accessToken: string): Promise<DriveProjectSummary[]> {
  const rootFolderId = await findOrCreateRootFolder(accessToken);
  const params = new URLSearchParams({
    q: `'${escapeDriveQueryValue(rootFolderId)}' in parents and mimeType = '${FOLDER_MIME_TYPE}' and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '100',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };
  const folders = data.files ?? [];
  if (folders.length === 0) {
    return [];
  }

  const summaries: DriveProjectSummary[] = [];
  for (const folder of folders) {
    try {
      const loaded = await readDriveProjectManifest(accessToken, folder.id);
      summaries.push({
        driveFolderId: folder.id,
        manifestFileId: loaded.manifestFileId,
        name: loaded.manifest.name || folder.name,
        updatedAt: loaded.manifest.updatedAt || folder.modifiedTime || new Date().toISOString(),
        manifest: loaded.manifest,
        project: loaded.project,
        meta: loaded.meta,
      });
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
      // Skip malformed/incomplete subfolders while keeping valid projects accessible.
      console.warn(`[GoogleDrive] Skipping folder "${folder.name}":`, err);
    }
  }

  return summaries;
}

export async function createDriveProject(
  accessToken: string,
  project: FPGAProject,
  meta: FPGAProjectMeta
): Promise<DriveProjectSummary> {
  const rootFolderId = await findOrCreateRootFolder(accessToken);
  const folder = await createFolder(accessToken, project.name.trim() || 'Untitled Project', rootFolderId);
  const manifest = serializeDriveManifest(project, meta);
  const manifestFileId = await uploadNewManifestFile(accessToken, folder.id, manifest);
  const converted = manifestToFPGAProject(folder.id, manifest);

  return {
    driveFolderId: folder.id,
    manifestFileId,
    name: manifest.name,
    updatedAt: manifest.updatedAt,
    manifest,
    project: converted.project,
    meta: converted.meta,
  };
}

export async function saveDriveProjectManifest(
  accessToken: string,
  driveFolderId: string,
  project: FPGAProject,
  meta: FPGAProjectMeta
): Promise<{ manifestFileId: string; manifest: DriveProjectManifest }> {
  const manifest = serializeDriveManifest(project, meta);
  const existing = await findManifestFile(accessToken, driveFolderId);
  if (existing) {
    await updateExistingManifestFile(accessToken, existing.id, manifest);
    return { manifestFileId: existing.id, manifest };
  }
  const manifestFileId = await uploadNewManifestFile(accessToken, driveFolderId, manifest);
  return { manifestFileId, manifest };
}

export async function renameDriveProject(
  accessToken: string,
  driveFolderId: string,
  project: FPGAProject,
  meta: FPGAProjectMeta
): Promise<void> {
  const newName = project.name.trim() || 'Untitled Project';
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(driveFolderId)}`, accessToken, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName }),
  });
  await saveDriveProjectManifest(accessToken, driveFolderId, { ...project, name: newName }, meta);
}

export async function duplicateDriveProject(
  accessToken: string,
  sourceFolderId: string,
  newName: string
): Promise<DriveProjectSummary> {
  const source = await readDriveProjectManifest(accessToken, sourceFolderId);
  return createDriveProject(
    accessToken,
    { ...source.project, name: newName },
    { ...source.meta, updatedAt: new Date().toISOString() }
  );
}

export async function deleteDriveProject(
  accessToken: string,
  driveFolderId: string
): Promise<void> {
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(driveFolderId)}`, accessToken, {
    method: 'DELETE',
  });
}

export async function saveWorkspaceProjectToDrive(
  accessToken: string,
  payload: WorkspaceDrivePayload,
  existingFolderId?: string | null
): Promise<{ driveFolderId: string; manifestFileId: string; manifest: DriveProjectManifest }> {
  const manifest = serializeWorkspaceDriveManifest(payload);
  if (existingFolderId) {
    try {
      await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(existingFolderId)}`, accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: manifest.name }),
      });
    } catch {
      // Fall through to manifest lookup/upload if folder rename fails
    }
    const existing = await findManifestFile(accessToken, existingFolderId);
    if (existing) {
      await updateExistingManifestFile(accessToken, existing.id, manifest);
      return { driveFolderId: existingFolderId, manifestFileId: existing.id, manifest };
    }
    const manifestFileId = await uploadNewManifestFile(accessToken, existingFolderId, manifest);
    return { driveFolderId: existingFolderId, manifestFileId, manifest };
  }

  const rootFolderId = await findOrCreateRootFolder(accessToken);
  const existingFolder = await findFolderByName(accessToken, manifest.name, rootFolderId);
  if (existingFolder) {
    const existingManifest = await findManifestFile(accessToken, existingFolder.id);
    if (existingManifest) {
      await updateExistingManifestFile(accessToken, existingManifest.id, manifest);
      return { driveFolderId: existingFolder.id, manifestFileId: existingManifest.id, manifest };
    }
    const manifestFileId = await uploadNewManifestFile(accessToken, existingFolder.id, manifest);
    return { driveFolderId: existingFolder.id, manifestFileId, manifest };
  }

  const folder = await createFolder(accessToken, manifest.name, rootFolderId);
  const manifestFileId = await uploadNewManifestFile(accessToken, folder.id, manifest);
  return { driveFolderId: folder.id, manifestFileId, manifest };
}
