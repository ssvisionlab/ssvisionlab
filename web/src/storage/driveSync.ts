import { apiClient } from '../core/api/ApiClient';
import { getDriveAccessToken, notifyDriveAuthInvalidated } from '../core/cloud/firebaseAuth';
import {
  clearAllVaultData,
  computeContentHash,
  getAllVaultRecordsForBackup,
  getSyncMeta,
  hasDirtyVaultRecords,
  onVaultMutated,
  replaceStoreRecords,
  setSyncMeta,
  VAULT_STORE_PRIVATE_ICS,
  VAULT_STORE_PROJECTS,
  type VaultRecord,
} from './localVault';
import { notifyAuthChanged, subscribeSyncEvents } from './deviceSync';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_VAULT_FILENAME = 'ssvisionlab_vault_v1.json';
export const DRIVE_VAULT_SCHEMA_VERSION = 1;
export const DRIVE_SYNC_LOCK_NAME = 'ssv_drive_sync';
export const DRIVE_AUTO_SYNC_DEBOUNCE_MS = 3000;

const PKCE_VERIFIER_KEY = 'ssv_google_pkce_verifier';
const PKCE_STATE_KEY = 'ssv_google_pkce_state';
const PKCE_TOKEN_KEY = 'ssv_google_pkce_token';

export type DriveSyncStatusKind =
  | 'anonymous_local'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'reconnect';

export interface DriveSyncState {
  status: DriveSyncStatusKind;
  label: string;
  lastSyncedAt: string | null;
  error: string | null;
  dirtyCount: number;
}

export interface RemoteVaultPayload {
  schemaVersion: number;
  updatedAt: string;
  projects: VaultRecord[];
  private_ics: VaultRecord[];
}

export interface MergeVaultResult {
  merged: VaultRecord[];
  conflictCount: number;
  hasLocalChangesToPush: boolean;
}

export class DriveVaultAuthError extends Error {
  readonly status = 401;
  constructor(message = 'Google Drive session expired. Please reconnect Drive.') {
    super(message);
    this.name = 'DriveVaultAuthError';
  }
}

let currentSyncState: DriveSyncState = {
  status: 'anonymous_local',
  label: 'Anonymous · Local',
  lastSyncedAt: null,
  error: null,
  dirtyCount: 0,
};

const syncStateListeners = new Set<(state: DriveSyncState) => void>();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let initializedRuntime = false;
let inFlightSyncPromise: Promise<{
  ok: boolean;
  conflictCount: number;
  status: DriveSyncStatusKind;
}> | null = null;

function emitSyncState(next: Partial<DriveSyncState>): DriveSyncState {
  currentSyncState = { ...currentSyncState, ...next };
  for (const listener of Array.from(syncStateListeners)) {
    try {
      listener(currentSyncState);
    } catch {
      // Ignore subscriber errors
    }
  }
  return currentSyncState;
}

export function getDriveSyncLabel(status: DriveSyncStatusKind): string {
  switch (status) {
    case 'synced':
      return 'Synced to Drive';
    case 'syncing':
      return 'Syncing...';
    case 'offline':
      return 'Offline (Saved Locally)';
    case 'reconnect':
      return 'Reconnect Drive';
    case 'anonymous_local':
    default:
      return 'Anonymous · Local';
  }
}

export function getDriveSyncState(): DriveSyncState {
  return currentSyncState;
}

export function setDriveSyncStatus(
  status: DriveSyncStatusKind,
  error: string | null = null
): DriveSyncState {
  return emitSyncState({
    status,
    label: getDriveSyncLabel(status),
    error,
  });
}

export function subscribeDriveSyncState(listener: (state: DriveSyncState) => void): () => void {
  syncStateListeners.add(listener);
  listener(currentSyncState);
  return () => {
    syncStateListeners.delete(listener);
  };
}

function getPkceStoredAccessToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(PKCE_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: string; expiresAt?: number };
    if (parsed.accessToken && (!parsed.expiresAt || Date.now() < parsed.expiresAt - 30_000)) {
      return parsed.accessToken;
    }
    window.sessionStorage.removeItem(PKCE_TOKEN_KEY);
    return null;
  } catch {
    return null;
  }
}

export function savePkceAccessToken(accessToken: string, expiresInSec = 3600): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage && accessToken) {
      window.sessionStorage.setItem(
        PKCE_TOKEN_KEY,
        JSON.stringify({
          accessToken,
          expiresAt: Date.now() + expiresInSec * 1000,
        })
      );
    }
  } catch {
    // Ignore sessionStorage failures
  }
}

export function clearPkceAccessToken(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(PKCE_TOKEN_KEY);
      window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
      window.sessionStorage.removeItem(PKCE_STATE_KEY);
    }
  } catch {
    // Ignore sessionStorage failures
  }
}

export function getEffectiveDriveToken(): string | null {
  return getDriveAccessToken() || getPkceStoredAccessToken();
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(48);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

export function getGoogleOAuthClientId(): string {
  try {
    return ((import.meta as any)?.env?.VITE_GOOGLE_CLIENT_ID || '').trim();
  } catch {
    return '';
  }
}

/**
 * Starts OAuth 2.0 Authorization Code + PKCE login requesting drive.appdata scope.
 * Never embeds any client_secret in frontend code.
 */
export async function startDrivePkceLogin(options?: { redirectUri?: string }): Promise<boolean> {
  const clientId = getGoogleOAuthClientId();
  if (!clientId || typeof window === 'undefined') {
    return false;
  }

  const { verifier, challenge } = await createPkcePair();
  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  const state = toBase64Url(stateBytes);

  window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  window.sessionStorage.setItem(PKCE_STATE_KEY, state);

  const redirectUri = options?.redirectUri || `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DRIVE_APPDATA_SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  return true;
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<{ accessToken: string; expiresInSec: number }> {
  const res = await apiClient.post<{
    accessToken?: string;
    access_token?: string;
    expiresIn?: number;
    expires_in?: number;
  }>('/api/auth/google/exchange', params);

  const accessToken = res.accessToken || res.access_token || '';
  if (!accessToken) {
    throw new Error('Auth exchange did not return a Google Drive access token.');
  }
  const expiresInSec = Number(res.expiresIn ?? res.expires_in ?? 3600);
  savePkceAccessToken(accessToken, expiresInSec);
  notifyAuthChanged('signed_in');
  return { accessToken, expiresInSec };
}

export async function handleDrivePkceCallbackIfPresent(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const search = new URLSearchParams(window.location.search);
  const code = search.get('code');
  const state = search.get('state');
  if (!code) return null;

  const expectedState = window.sessionStorage.getItem(PKCE_STATE_KEY);
  const verifier = window.sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!verifier || (expectedState && state !== expectedState)) {
    return null;
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  try {
    const exchanged = await exchangeGoogleAuthCode({
      code,
      codeVerifier: verifier,
      redirectUri,
    });
    window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    window.sessionStorage.removeItem(PKCE_STATE_KEY);
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, '', cleanUrl);
    return exchanged.accessToken;
  } catch {
    return null;
  }
}

/**
 * Deterministically merges local IndexedDB records and remote appDataFolder records.
 * - Keeps distinct records from both sides.
 * - Deduplicates matching ID + contentHash cleanly.
 * - If same ID has different contentHash, retains the newer record under original ID
 *   and preserves the local copy as `<Name> (Local Conflict Copy)`.
 */
export function mergeVaultRecords(
  localRecords: readonly VaultRecord[],
  remoteRecords: readonly VaultRecord[]
): MergeVaultResult {
  const localMap = new Map(localRecords.map((r) => [r.id, r]));
  const remoteMap = new Map(remoteRecords.map((r) => [r.id, r]));
  const allIds = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()]));

  const merged: VaultRecord[] = [];
  let conflictCount = 0;
  let hasLocalChangesToPush = false;

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      merged.push({ ...local, syncStatus: 'dirty' });
      hasLocalChangesToPush = true;
      continue;
    }

    if (!local && remote) {
      merged.push({ ...remote, syncStatus: 'synced' });
      continue;
    }

    if (!local || !remote) continue;

    if (local.contentHash === remote.contentHash) {
      const latestTs =
        Date.parse(local.updatedAt) >= Date.parse(remote.updatedAt)
          ? local.updatedAt
          : remote.updatedAt;
      merged.push({
        ...(Date.parse(local.updatedAt) >= Date.parse(remote.updatedAt) ? local : remote),
        updatedAt: latestTs,
        syncStatus: 'synced',
      });
      continue;
    }

    // Conflict: same id, different contentHash.
    // Never lose either copy: keep newer as canonical ID, save conflict copy as `<Name> (Local Conflict Copy)`.
    conflictCount += 1;
    hasLocalChangesToPush = true;
    const localTs = Date.parse(local.updatedAt) || 0;
    const remoteTs = Date.parse(remote.updatedAt) || 0;

    if (localTs > remoteTs) {
      merged.push({ ...local, syncStatus: 'dirty' });
      if (!remote.deleted) {
        const baseName = remote.name || (remote.data as any)?.name || (remote.data as any)?.displayName || id;
        const copyId = `${id}__conflict_${Math.abs(Date.now()).toString(36)}_${conflictCount}`;
        const copyName = `${baseName} (Local Conflict Copy)`;
        const copyData =
          remote.data && typeof remote.data === 'object'
            ? { ...remote.data, id: copyId, name: copyName }
            : remote.data;
        merged.push({
          id: copyId,
          name: copyName,
          updatedAt: remote.updatedAt,
          contentHash: computeContentHash(copyData),
          syncStatus: 'dirty',
          data: copyData,
        });
      }
    } else {
      merged.push({ ...remote, syncStatus: 'synced' });
      if (!local.deleted) {
        const baseName = local.name || (local.data as any)?.name || (local.data as any)?.displayName || id;
        const copyId = `${id}__conflict_${Math.abs(Date.now()).toString(36)}_${conflictCount}`;
        const copyName = `${baseName} (Local Conflict Copy)`;
        const copyData =
          local.data && typeof local.data === 'object'
            ? { ...local.data, id: copyId, name: copyName }
            : local.data;
        merged.push({
          id: copyId,
          name: copyName,
          updatedAt: local.updatedAt,
          contentHash: computeContentHash(copyData),
          syncStatus: 'dirty',
          data: copyData,
        });
      }
    }
  }

  return {
    merged: merged.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    conflictCount,
    hasLocalChangesToPush,
  };
}

/**
 * Strips any accidental sensitive keys before serializing vault backup.
 * Explicitly ensures `ssv_user_api_key` never enters Drive backup.
 */
export function buildSanitizedVaultPayload(
  projects: VaultRecord[],
  privateIcs: VaultRecord[]
): RemoteVaultPayload {
  const sanitizeRecord = (rec: VaultRecord): VaultRecord => {
    const clonedData =
      rec.data && typeof rec.data === 'object' && !Array.isArray(rec.data)
        ? { ...(rec.data as Record<string, any>) }
        : rec.data;
    if (clonedData && typeof clonedData === 'object') {
      delete clonedData.ssv_user_api_key;
      delete clonedData.ssvisionlab_user_llm_key;
      delete clonedData.userApiKey;
    }
    return {
      ...rec,
      syncStatus: 'synced',
      data: clonedData,
    };
  };

  return {
    schemaVersion: DRIVE_VAULT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    projects: projects.map(sanitizeRecord),
    private_ics: privateIcs.map(sanitizeRecord),
  };
}

async function driveJsonFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (res.status === 401) {
    throw new DriveVaultAuthError();
  }
  return res;
}

async function findAppDataVaultFileId(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(`name='${DRIVE_VAULT_FILENAME}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)&pageSize=5`;
  const res = await driveJsonFetch(url, accessToken);
  if (!res.ok) {
    throw new Error(`Google Drive appDataFolder lookup failed (${res.status})`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

async function readAppDataVault(accessToken: string, fileId: string): Promise<RemoteVaultPayload | null> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveJsonFetch(url, accessToken);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Google Drive vault download failed (${res.status})`);
  }
  const parsed = (await res.json()) as Partial<RemoteVaultPayload>;
  return {
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : DRIVE_VAULT_SCHEMA_VERSION,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    private_ics: Array.isArray(parsed.private_ics) ? parsed.private_ics : [],
  };
}

async function writeAppDataVault(
  accessToken: string,
  payload: RemoteVaultPayload,
  existingFileId: string | null
): Promise<string> {
  const boundary = `ssv_appdata_${Date.now().toString(36)}`;
  const metadata = existingFileId
    ? { name: DRIVE_VAULT_FILENAME, mimeType: 'application/json' }
    : { name: DRIVE_VAULT_FILENAME, mimeType: 'application/json', parents: ['appDataFolder'] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;

  const res = await driveJsonFetch(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`Google Drive vault upload failed (${res.status})`);
  }
  const uploaded = (await res.json()) as { id?: string };
  return uploaded.id || existingFileId || '';
}

async function withSingleTabSyncLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as any).locks : undefined;
  if (locks && typeof locks.request === 'function') {
    return locks.request(DRIVE_SYNC_LOCK_NAME, { mode: 'exclusive' }, task);
  }
  return task();
}

export async function syncVaultWithDrive(explicitToken?: string | null): Promise<{
  ok: boolean;
  conflictCount: number;
  status: DriveSyncStatusKind;
}> {
  const token = explicitToken ?? getEffectiveDriveToken();
  if (!token) {
    emitSyncState({
      status: 'anonymous_local',
      label: getDriveSyncLabel('anonymous_local'),
      error: null,
    });
    return { ok: false, conflictCount: 0, status: 'anonymous_local' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    emitSyncState({
      status: 'offline',
      label: getDriveSyncLabel('offline'),
      error: null,
    });
    return { ok: false, conflictCount: 0, status: 'offline' };
  }

  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  emitSyncState({
    status: 'syncing',
    label: getDriveSyncLabel('syncing'),
    error: null,
  });

  inFlightSyncPromise = (async () => {
    try {
      return await withSingleTabSyncLock(async () => {
        const cachedFileId = await getSyncMeta<string>('drive_appdata_file_id');
        let fileId = cachedFileId;
        if (!fileId) {
          fileId = await findAppDataVaultFileId(token);
        }

        let remote: RemoteVaultPayload | null = null;
        if (fileId) {
          try {
            remote = await readAppDataVault(token, fileId);
            if (!remote) {
              fileId = await findAppDataVaultFileId(token);
              if (fileId) remote = await readAppDataVault(token, fileId);
            }
          } catch (err) {
            if (err instanceof DriveVaultAuthError) throw err;
            fileId = await findAppDataVaultFileId(token);
            if (fileId) remote = await readAppDataVault(token, fileId);
          }
        }

        const local = await getAllVaultRecordsForBackup();
        const projectMerge = mergeVaultRecords(local.projects, remote?.projects ?? []);
        const icMerge = mergeVaultRecords(local.private_ics, remote?.private_ics ?? []);
        const conflictCount = projectMerge.conflictCount + icMerge.conflictCount;

        const shouldPush =
          !fileId ||
          !remote ||
          projectMerge.hasLocalChangesToPush ||
          icMerge.hasLocalChangesToPush ||
          conflictCount > 0;

        if (shouldPush) {
          const sanitized = buildSanitizedVaultPayload(projectMerge.merged, icMerge.merged);
          const uploadedId = await writeAppDataVault(token, sanitized, fileId);
          if (uploadedId) {
            await setSyncMeta('drive_appdata_file_id', uploadedId);
          }
          await replaceStoreRecords(VAULT_STORE_PROJECTS, sanitized.projects);
          await replaceStoreRecords(VAULT_STORE_PRIVATE_ICS, sanitized.private_ics);
        } else {
          await replaceStoreRecords(VAULT_STORE_PROJECTS, projectMerge.merged);
          await replaceStoreRecords(VAULT_STORE_PRIVATE_ICS, icMerge.merged);
          if (fileId) {
            await setSyncMeta('drive_appdata_file_id', fileId);
          }
        }

        const nowIso = new Date().toISOString();
        await setSyncMeta('last_synced_at', nowIso);
        emitSyncState({
          status: 'synced',
          label: getDriveSyncLabel('synced'),
          lastSyncedAt: nowIso,
          dirtyCount: 0,
          error: null,
        });

        return { ok: true, conflictCount, status: 'synced' as const };
      });
    } catch (err: any) {
      if (err instanceof DriveVaultAuthError) {
        notifyDriveAuthInvalidated(false);
        emitSyncState({
          status: 'reconnect',
          label: getDriveSyncLabel('reconnect'),
          error: err.message,
        });
        return { ok: false, conflictCount: 0, status: 'reconnect' as const };
      }
      emitSyncState({
        status: 'offline',
        label: getDriveSyncLabel('offline'),
        error: err?.message || 'Drive sync offline',
      });
      return { ok: false, conflictCount: 0, status: 'offline' as const };
    } finally {
      inFlightSyncPromise = null;
    }
  })();

  return inFlightSyncPromise;
}

export function scheduleDriveAutoSync(delayMs = DRIVE_AUTO_SYNC_DEBOUNCE_MS): void {
  if (!getEffectiveDriveToken()) return;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void hasDirtyVaultRecords().then((dirty) => {
      if (dirty) {
        void syncVaultWithDrive();
      }
    });
  }, delayMs);
}

export async function signOutAndHandleVault(clearLocalData: boolean): Promise<void> {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  clearPkceAccessToken();
  if (clearLocalData) {
    await clearAllVaultData();
  }
  notifyAuthChanged('anonymous_local');
  emitSyncState({
    status: 'anonymous_local',
    label: getDriveSyncLabel('anonymous_local'),
    error: null,
  });
}

export function initDriveAutoSyncLifecycle(): () => void {
  if (initializedRuntime || typeof window === 'undefined') {
    return () => {};
  }
  initializedRuntime = true;

  const unsubMutate = onVaultMutated(() => {
    if (getEffectiveDriveToken()) {
      emitSyncState({ dirtyCount: currentSyncState.dirtyCount + 1 });
      scheduleDriveAutoSync(DRIVE_AUTO_SYNC_DEBOUNCE_MS);
    }
  });

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden' && getEffectiveDriveToken()) {
      void hasDirtyVaultRecords().then((dirty) => {
        if (dirty) {
          void syncVaultWithDrive();
        }
      });
    }
  };

  const onOnline = () => {
    if (getEffectiveDriveToken()) {
      void syncVaultWithDrive();
    }
  };

  const onOffline = () => {
    if (getEffectiveDriveToken()) {
      emitSyncState({
        status: 'offline',
        label: getDriveSyncLabel('offline'),
      });
    }
  };

  const unsubSync = subscribeSyncEvents((msg) => {
    if (msg.type === 'AUTH_CHANGED' && msg.payload?.status === 'anonymous_local') {
      emitSyncState({
        status: 'anonymous_local',
        label: getDriveSyncLabel('anonymous_local'),
        error: null,
      });
      return;
    }
    if (msg.type === 'AUTH_CHANGED' && msg.payload?.skipImmediateSync) {
      return;
    }
    if (msg.type === 'AUTH_CHANGED' && getEffectiveDriveToken()) {
      void syncVaultWithDrive();
    }
  });

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  return () => {
    initializedRuntime = false;
    unsubMutate();
    unsubSync();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}
