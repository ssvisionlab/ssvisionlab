const DRIVE_ID_PREFIX = 'gdrive:';

/**
 * Tracks the durable Google Drive folder ID to temporary backend session project ID
 * mapping for the current browser session.
 *
 * Invariant: A Google Drive folder ID must NEVER be sent as a backend project ID
 * or WebSocket ?projectId= parameter.
 */
export class SessionProjectIdMap {
  private readonly driveToBackend = new Map<string, string>();
  private readonly backendToDrive = new Map<string, string>();
  private readonly knownDriveFolderIds = new Set<string>();

  public registerDriveFolder(driveFolderId: string): void {
    const clean = driveFolderId.trim();
    if (!clean) return;
    this.knownDriveFolderIds.add(clean);
  }

  public isDriveFolderId(id?: string | null): boolean {
    if (!id) return false;
    const clean = id.trim();
    if (!clean) return false;
    return clean.startsWith(DRIVE_ID_PREFIX) || this.knownDriveFolderIds.has(clean);
  }

  public setMapping(driveFolderId: string, backendProjectId: string): void {
    const cleanDriveId = driveFolderId.trim();
    const cleanBackendId = backendProjectId.trim();
    if (!cleanDriveId) {
      throw new Error('Drive folder ID cannot be empty.');
    }
    if (!cleanBackendId) {
      throw new Error('Backend project ID cannot be empty.');
    }
    if (cleanBackendId === cleanDriveId || cleanBackendId.startsWith(DRIVE_ID_PREFIX) || this.knownDriveFolderIds.has(cleanBackendId)) {
      throw new Error('Cannot map a Google Drive folder ID to itself as a backend project ID.');
    }

    const previousBackend = this.driveToBackend.get(cleanDriveId);
    if (previousBackend && previousBackend !== cleanBackendId) {
      this.backendToDrive.delete(previousBackend);
    }

    this.knownDriveFolderIds.add(cleanDriveId);
    this.driveToBackend.set(cleanDriveId, cleanBackendId);
    this.backendToDrive.set(cleanBackendId, cleanDriveId);
  }

  public getBackendId(driveFolderId: string): string | null {
    return this.driveToBackend.get(driveFolderId.trim()) ?? null;
  }

  public getDriveIdByBackendId(backendProjectId: string): string | null {
    return this.backendToDrive.get(backendProjectId.trim()) ?? null;
  }

  public deleteDriveMapping(driveFolderId: string): void {
    const clean = driveFolderId.trim();
    const backendId = this.driveToBackend.get(clean);
    if (backendId) {
      this.backendToDrive.delete(backendId);
      this.driveToBackend.delete(clean);
    }
  }

  public resolveBackendProjectId(frontendProjectId: string): string {
    const clean = frontendProjectId.trim();
    if (!clean) {
      throw new Error('Project ID cannot be empty.');
    }
    if (this.isDriveFolderId(clean)) {
      const mapped = this.driveToBackend.get(clean);
      if (!mapped) {
        throw new Error(
          `Drive project "${clean}" does not have an active temporary backend session ID yet.`
        );
      }
      return mapped;
    }
    return clean;
  }

  public assertNotDriveProjectId(projectId?: string | null, context: string = 'backend request'): void {
    if (!projectId) return;
    if (this.isDriveFolderId(projectId)) {
      throw new Error(
        `Refusing to send Google Drive folder ID "${projectId}" as a backend project ID during ${context}.`
      );
    }
  }

  public clear(): void {
    this.driveToBackend.clear();
    this.backendToDrive.clear();
    this.knownDriveFolderIds.clear();
  }
}

export const sessionIdMap = new SessionProjectIdMap();
