import { broadcastSyncEvent } from './deviceSync';

export const VAULT_DB_NAME = 'ssvisionlab_vault';
export const VAULT_DB_VERSION = 2;
export const VAULT_STORE_PROJECTS = 'projects';
export const VAULT_STORE_PRIVATE_ICS = 'private_ics';
export const VAULT_STORE_SYNC_META = 'sync_meta';
export const VAULT_STORE_CATALOG = 'catalog_shells';

export type VaultSyncStatus = 'local' | 'dirty' | 'synced';
export type VaultCollectionStore =
  | typeof VAULT_STORE_PROJECTS
  | typeof VAULT_STORE_PRIVATE_ICS;

export interface VaultRecord<T = any> {
  id: string;
  name?: string;
  updatedAt: string;
  contentHash: string;
  syncStatus: VaultSyncStatus;
  deleted?: boolean;
  data: T;
}

export interface SyncMetaRecord {
  key: string;
  value: any;
  updatedAt: string;
}

export interface VaultBackupSnapshot {
  projects: VaultRecord[];
  private_ics: VaultRecord[];
}

export interface CatalogShellPort {
  id: string;
  name: string;
  side: 'left' | 'right' | 'top' | 'bottom';
  direction?: string;
  type?: string;
  order?: number;
  clock?: boolean;
  inverted?: boolean;
}

export interface CatalogShellRecord {
  id: string;
  displayName: string;
  category: string;
  renderType: string;
  ports: CatalogShellPort[];
}

const memoryFallbackStores: Record<string, Map<string, any>> = {
  [VAULT_STORE_PROJECTS]: new Map(),
  [VAULT_STORE_PRIVATE_ICS]: new Map(),
  [VAULT_STORE_SYNC_META]: new Map(),
  [VAULT_STORE_CATALOG]: new Map(),
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function canonicalizeForHash(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map(canonicalizeForHash);
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] === undefined) continue;
      sorted[key] = canonicalizeForHash(record[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Deterministic cross-environment content hash for deduplication & conflict detection.
 */
export function computeContentHash(value: unknown): string {
  const canonical = JSON.stringify(canonicalizeForHash(value)) ?? '';
  let h1 = 0xdeadbeef ^ canonical.length;
  let h2 = 0x41c6ce57 ^ canonical.length;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p1 = (h2 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h1 >>> 0).toString(16).padStart(8, '0');
  return `fnv_${p1}${p2}_${canonical.length.toString(16)}`;
}

async function openVaultDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return null;
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(VAULT_STORE_PROJECTS)) {
            db.createObjectStore(VAULT_STORE_PROJECTS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(VAULT_STORE_PRIVATE_ICS)) {
            db.createObjectStore(VAULT_STORE_PRIVATE_ICS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(VAULT_STORE_SYNC_META)) {
            db.createObjectStore(VAULT_STORE_SYNC_META, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(VAULT_STORE_CATALOG)) {
            db.createObjectStore(VAULT_STORE_CATALOG, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openVaultDatabase();
  if (!db) {
    return Array.from(memoryFallbackStores[storeName].values()) as T[];
  }
  return new Promise<T[]>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbGetOne<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openVaultDatabase();
  if (!db) {
    return (memoryFallbackStores[storeName].get(key) as T | undefined) ?? null;
  }
  return new Promise<T | null>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openVaultDatabase();
  if (!db) {
    const keyField = storeName === VAULT_STORE_SYNC_META ? 'key' : 'id';
    memoryFallbackStores[storeName].set((value as any)[keyField], value);
    return;
  }
  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDatabase();
  if (!db) {
    memoryFallbackStores[storeName].delete(key);
    return;
  }
  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openVaultDatabase();
  if (!db) {
    memoryFallbackStores[storeName].clear();
    return;
  }
  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

const vaultMutationHooks = new Set<(store: VaultCollectionStore, id: string) => void>();

export function onVaultMutated(hook: (store: VaultCollectionStore, id: string) => void): () => void {
  vaultMutationHooks.add(hook);
  return () => vaultMutationHooks.delete(hook);
}

function notifyVaultMutation(store: VaultCollectionStore, id: string, silent?: boolean): void {
  if (silent) return;
  broadcastSyncEvent('DB_CHANGED', { store, id });
  for (const hook of Array.from(vaultMutationHooks)) {
    try {
      hook(store, id);
    } catch {
      // Ignore hook errors
    }
  }
}

export async function saveVaultRecord<T>(
  store: VaultCollectionStore,
  id: string,
  data: T,
  options?: {
    name?: string;
    syncStatus?: VaultSyncStatus;
    updatedAt?: string;
    deleted?: boolean;
    silent?: boolean;
  }
): Promise<VaultRecord<T>> {
  const existing = await idbGetOne<VaultRecord<T>>(store, id);
  const contentHash = options?.deleted ? `deleted:${id}` : computeContentHash(data);
  const isChanged =
    !existing ||
    existing.contentHash !== contentHash ||
    Boolean(existing.deleted) !== Boolean(options?.deleted);

  const record: VaultRecord<T> = {
    id,
    name: options?.name ?? (data as any)?.name ?? (data as any)?.displayName ?? existing?.name,
    updatedAt: options?.updatedAt ?? (isChanged ? new Date().toISOString() : existing.updatedAt),
    contentHash,
    syncStatus: options?.syncStatus ?? (existing?.syncStatus === 'synced' && !isChanged ? 'synced' : 'dirty'),
    deleted: options?.deleted ? true : undefined,
    data,
  };

  await idbPut(store, record);
  if (isChanged || options?.syncStatus === 'dirty') {
    notifyVaultMutation(store, id, options?.silent);
  }
  return record;
}

export async function getVaultRecord<T>(
  store: VaultCollectionStore,
  id: string
): Promise<VaultRecord<T> | null> {
  return idbGetOne<VaultRecord<T>>(store, id);
}

export async function listVaultRecords<T>(
  store: VaultCollectionStore,
  includeDeleted = false
): Promise<VaultRecord<T>[]> {
  const all = await idbGetAll<VaultRecord<T>>(store);
  const filtered = includeDeleted ? all : all.filter((r) => !r.deleted);
  return filtered.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export async function deleteVaultRecord(
  store: VaultCollectionStore,
  id: string,
  options?: { tombstone?: boolean; silent?: boolean }
): Promise<void> {
  const existing = await idbGetOne<VaultRecord<any>>(store, id);
  if (options?.tombstone && existing) {
    await saveVaultRecord(store, id, null, {
      name: existing.name,
      deleted: true,
      syncStatus: 'dirty',
      silent: options?.silent,
    });
    return;
  }
  await idbDelete(store, id);
  notifyVaultMutation(store, id, options?.silent);
}

export const saveProjectRecord = <T>(
  id: string,
  data: T,
  options?: Parameters<typeof saveVaultRecord<T>>[3]
) => saveVaultRecord<T>(VAULT_STORE_PROJECTS, id, data, options);

export const getProjectRecord = <T>(id: string) =>
  getVaultRecord<T>(VAULT_STORE_PROJECTS, id);

export const listProjectRecords = <T>(includeDeleted = false) =>
  listVaultRecords<T>(VAULT_STORE_PROJECTS, includeDeleted);

export const deleteProjectRecord = (id: string, options?: { tombstone?: boolean; silent?: boolean }) =>
  deleteVaultRecord(VAULT_STORE_PROJECTS, id, options);

export const savePrivateIcRecord = <T>(
  id: string,
  data: T,
  options?: Parameters<typeof saveVaultRecord<T>>[3]
) => saveVaultRecord<T>(VAULT_STORE_PRIVATE_ICS, id, data, options);

export const getPrivateIcRecord = <T>(id: string) =>
  getVaultRecord<T>(VAULT_STORE_PRIVATE_ICS, id);

export const listPrivateIcRecords = <T>(includeDeleted = false) =>
  listVaultRecords<T>(VAULT_STORE_PRIVATE_ICS, includeDeleted);

export const deletePrivateIcRecord = (id: string, options?: { tombstone?: boolean; silent?: boolean }) =>
  deleteVaultRecord(VAULT_STORE_PRIVATE_ICS, id, options);

export async function getSyncMeta<T = any>(key: string): Promise<T | null> {
  const rec = await idbGetOne<SyncMetaRecord>(VAULT_STORE_SYNC_META, key);
  return rec ? (rec.value as T) : null;
}

export async function setSyncMeta<T = any>(key: string, value: T): Promise<void> {
  await idbPut<SyncMetaRecord>(VAULT_STORE_SYNC_META, {
    key,
    value,
    updatedAt: new Date().toISOString(),
  });
}

export async function replaceStoreRecords(
  store: VaultCollectionStore,
  records: VaultRecord[]
): Promise<void> {
  await idbClear(store);
  for (const record of records) {
    await idbPut(store, record);
  }
  broadcastSyncEvent('DB_CHANGED', { store, bulk: true });
}

export async function getAllVaultRecordsForBackup(): Promise<VaultBackupSnapshot> {
  const [projects, private_ics] = await Promise.all([
    listVaultRecords(VAULT_STORE_PROJECTS, true),
    listVaultRecords(VAULT_STORE_PRIVATE_ICS, true),
  ]);
  return { projects, private_ics };
}

export async function hasDirtyVaultRecords(): Promise<boolean> {
  const [projects, privateIcs] = await Promise.all([
    listVaultRecords(VAULT_STORE_PROJECTS, true),
    listVaultRecords(VAULT_STORE_PRIVATE_ICS, true),
  ]);
  return [...projects, ...privateIcs].some((r) => r.syncStatus !== 'synced');
}

function normalizeCatalogShellPort(raw: any): CatalogShellPort {
  const sideRaw = String(raw?.side || 'left').trim().toLowerCase();
  const side: CatalogShellPort['side'] =
    sideRaw === 'right' || sideRaw === 'top' || sideRaw === 'bottom' ? sideRaw : 'left';
  const id = String(raw?.id ?? raw?.name ?? '').trim();
  const name = String(raw?.name ?? raw?.id ?? '').trim();
  const port: CatalogShellPort = { id: id || name, name: name || id, side };
  if (raw?.direction !== undefined && raw.direction !== null && String(raw.direction).trim() !== '') {
    port.direction = String(raw.direction).trim();
  }
  if (raw?.type !== undefined && raw.type !== null && String(raw.type).trim() !== '') {
    port.type = String(raw.type).trim();
  }
  if (typeof raw?.order === 'number' && Number.isFinite(raw.order)) {
    port.order = raw.order;
  }
  if (raw?.clock === true) {
    port.clock = true;
  }
  if (raw?.inverted === true) {
    port.inverted = true;
  }
  return port;
}

export function normalizeCatalogShellRecord(raw: any): CatalogShellRecord {
  const rawName = String(raw?.displayName || raw?.name || raw?.id || '').trim();
  const cleanName = rawName.replace(/^cmos\s+/i, '');
  return {
    id: String(raw?.id || '').trim(),
    displayName: cleanName,
    category: String(raw?.category || raw?.categoryId || 'Sequential').trim(),
    renderType: String(raw?.renderType || 'ic_box').trim() || 'ic_box',
    ports: Array.isArray(raw?.ports) ? raw.ports.map(normalizeCatalogShellPort) : [],
  };
}

export async function listCatalogShells(): Promise<CatalogShellRecord[]> {
  const all = await idbGetAll<CatalogShellRecord>(VAULT_STORE_CATALOG);
  return all.map(normalizeCatalogShellRecord);
}

export async function replaceCatalogShells(
  shells: readonly CatalogShellRecord[]
): Promise<CatalogShellRecord[]> {
  const normalized = shells.map(normalizeCatalogShellRecord);
  await idbClear(VAULT_STORE_CATALOG);
  for (const shell of normalized) {
    await idbPut(VAULT_STORE_CATALOG, shell);
  }
  return normalized;
}

export async function clearCatalogShells(): Promise<void> {
  await idbClear(VAULT_STORE_CATALOG);
}

export async function clearAllVaultData(): Promise<void> {
  await Promise.all([
    idbClear(VAULT_STORE_PROJECTS),
    idbClear(VAULT_STORE_PRIVATE_ICS),
    idbClear(VAULT_STORE_SYNC_META),
    idbClear(VAULT_STORE_CATALOG),
  ]);
  broadcastSyncEvent('DB_CHANGED', { cleared: true });
}
