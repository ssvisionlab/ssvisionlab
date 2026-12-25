import { getGoogleDriveAccessToken } from './firebase';
import type { FPGAProject } from '../../ui/panels/FPGAPlatform/types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const ROOT_FOLDER_NAME = 'Engineering Karnal';
const PROJECT_MARKER = 'engineering-karnal-project';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const JSON_MIME = 'application/json';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export interface StoredDriveProject extends FPGAProject {
  driveFolderId: string;
  lastModified?: string;
}

class GoogleDriveProjects {
  private rootFolderId: string | null = null;
  private projectManifestFiles = new Map<string, string>();
  private projects = new Map<string, StoredDriveProject>();

  async list(): Promise<StoredDriveProject[]> {
    const rootId = await this.getRootFolderId();
    const folders = await this.listFiles(
      `'${rootId}' in parents and mimeType='${FOLDER_MIME}' and appProperties has { key='application' and value='${PROJECT_MARKER}' } and trashed=false`,
      'id,name,modifiedTime'
    );

    const projects = await Promise.all(folders.map(async folder => {
      const manifestFile = await this.findManifestFile(folder.id);
      if (!manifestFile) return null;
      const response = await this.request(`${DRIVE_API}/files/${manifestFile.id}?alt=media`);
      const project = await response.json() as FPGAProject;
      const stored: StoredDriveProject = {
        ...project,
        id: folder.id,
        driveFolderId: folder.id,
        name: folder.name,
        lastModified: folder.modifiedTime,
      };
      this.projectManifestFiles.set(folder.id, manifestFile.id);
      this.projects.set(folder.id, stored);
      return stored;
    }));

    return projects.filter((project): project is StoredDriveProject => project !== null);
  }

  async create(project: FPGAProject): Promise<StoredDriveProject> {
    const rootId = await this.getRootFolderId();
    const folder = await this.createDriveFile({
      name: project.name,
      mimeType: FOLDER_MIME,
      parents: [rootId],
      appProperties: { application: PROJECT_MARKER },
    });
    const stored: StoredDriveProject = { ...project, id: folder.id, driveFolderId: folder.id };
    const manifest = await this.createDriveFile({
      name: 'project.json',
      mimeType: JSON_MIME,
      parents: [folder.id],
    }, JSON.stringify({ ...project, id: folder.id }));
    this.projectManifestFiles.set(folder.id, manifest.id);
    this.projects.set(folder.id, stored);
    return stored;
  }

  async load(folderId: string): Promise<StoredDriveProject> {
    const manifest = await this.findManifestFile(folderId);
    if (!manifest) throw new Error('Project manifest not found in Google Drive.');
    const response = await this.request(`${DRIVE_API}/files/${manifest.id}?alt=media`);
    const project = await response.json() as FPGAProject;
    const folder = await this.getFile(folderId);
    const stored: StoredDriveProject = {
      ...project,
      id: folderId,
      driveFolderId: folderId,
      name: folder.name,
      lastModified: folder.modifiedTime,
    };
    this.projectManifestFiles.set(folderId, manifest.id);
    this.projects.set(folderId, stored);
    return stored;
  }

  async save(project: FPGAProject): Promise<void> {
    const manifestId = this.projectManifestFiles.get(project.id) ??
      (await this.findManifestFile(project.id))?.id;
    if (!manifestId) throw new Error('Project manifest not found; reload the Drive project before saving.');
    await this.request(`${DRIVE_UPLOAD_API}/files/${manifestId}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': JSON_MIME },
      body: JSON.stringify(project),
    });
    const stored = { ...project, driveFolderId: project.id };
    this.projectManifestFiles.set(project.id, manifestId);
    this.projects.set(project.id, stored);
  }

  async rename(folderId: string, name: string): Promise<void> {
    await this.request(`${DRIVE_API}/files/${folderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const project = this.projects.get(folderId);
    if (project) {
      project.name = name;
      await this.save(project);
    }
  }

  async delete(folderId: string): Promise<void> {
    await this.request(`${DRIVE_API}/files/${folderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    this.projects.delete(folderId);
    this.projectManifestFiles.delete(folderId);
  }

  isDriveProject(projectId: string): boolean {
    return this.projectManifestFiles.has(projectId) || this.projects.has(projectId);
  }

  private async getRootFolderId(): Promise<string> {
    if (this.rootFolderId) return this.rootFolderId;
    const roots = await this.listFiles(
      `name='${ROOT_FOLDER_NAME}' and mimeType='${FOLDER_MIME}' and 'root' in parents and trashed=false`,
      'id'
    );
    if (roots.length) {
      this.rootFolderId = roots[0].id;
      return this.rootFolderId;
    }
    const root = await this.createDriveFile({ name: ROOT_FOLDER_NAME, mimeType: FOLDER_MIME });
    this.rootFolderId = root.id;
    return root.id;
  }

  private async findManifestFile(folderId: string): Promise<DriveFile | null> {
    const files = await this.listFiles(
      `'${folderId}' in parents and name='project.json' and trashed=false`,
      'id,name,mimeType'
    );
    return files[0] ?? null;
  }

  private async listFiles(query: string, fields: string): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      q: query,
      fields: `files(${fields})`,
      pageSize: '1000',
      spaces: 'drive',
    });
    const response = await this.request(`${DRIVE_API}/files?${params}`);
    const result = await response.json() as { files?: DriveFile[] };
    return result.files ?? [];
  }

  private async getFile(id: string): Promise<DriveFile> {
    const params = new URLSearchParams({ fields: 'id,name,mimeType,modifiedTime' });
    const response = await this.request(`${DRIVE_API}/files/${id}?${params}`);
    return response.json() as Promise<DriveFile>;
  }

  private async createDriveFile(metadata: Record<string, unknown>, media?: string): Promise<DriveFile> {
    if (media === undefined) {
      const response = await this.request(`${DRIVE_API}/files?fields=id,name,mimeType,modifiedTime`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metadata),
      });
      return response.json() as Promise<DriveFile>;
    }
    const boundary = `ek-${crypto.randomUUID()}`;
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      `Content-Type: ${JSON_MIME}`,
      '',
      media,
      `--${boundary}--`,
      '',
    ].join('\r\n');
    const response = await this.request(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return response.json() as Promise<DriveFile>;
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const token = getGoogleDriveAccessToken();
    if (!token) throw new Error('Sign in with Google and connect Drive before accessing projects.');
    const response = await fetch(url, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`,
      },
    });
    if (response.status === 401) {
      throw new Error('Google Drive authorization expired. Sign in again to reconnect Drive.');
    }
    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Google Drive request failed (${response.status}): ${message}`);
    }
    return response;
  }
}

export const googleDriveProjects = new GoogleDriveProjects();
