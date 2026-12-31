export const DEVICE_ID_STORAGE_KEY = 'ssv_device_id';
export const LEGACY_DEVICE_ID_STORAGE_KEY = 'ssvisionlab_device_id';
export const USER_API_KEY_STORAGE_KEY = 'ssv_user_api_key';
export const LEGACY_USER_API_KEY_STORAGE_KEY = 'ssvisionlab_user_llm_key';
export const QUOTA_STORAGE_KEY = 'ssv_quota_state';
export const SYNC_CHANNEL_NAME = 'ssvisionlab_sync';

export type SyncBroadcastType =
  | 'QUOTA_UPDATED'
  | 'API_KEY_UPDATED'
  | 'DB_CHANGED'
  | 'AUTH_CHANGED';

export interface SyncBroadcastMessage<T = any> {
  type: SyncBroadcastType;
  timestamp: number;
  payload?: T;
}

export interface QuotaState {
  remainingDailyCalls: number | null;
  limitDailyCalls: number | null;
  resetAt?: string | null;
  updatedAt: number;
}

type SyncListener = (msg: SyncBroadcastMessage) => void;

const localListeners = new Set<SyncListener>();
let sharedChannel: BroadcastChannel | null = null;
let storageBridgeAttached = false;
let inMemoryDeviceId: string | null = null;
let inMemoryApiKey = '';
let inMemoryQuota: QuotaState = {
  remainingDailyCalls: null,
  limitDailyCalls: null,
  resetAt: null,
  updatedAt: 0,
};

function safeStorageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or SSR absence
  }
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

function ensureChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      sharedChannel.onmessage = (event: MessageEvent<SyncBroadcastMessage>) => {
        const msg = event?.data;
        if (!msg || !msg.type) return;
        dispatchToLocalListeners(msg);
      };
    } catch {
      sharedChannel = null;
    }
  }
  return sharedChannel;
}

function attachStorageEventBridge(): void {
  if (storageBridgeAttached || typeof window === 'undefined') return;
  storageBridgeAttached = true;

  window.addEventListener('storage', (event: StorageEvent) => {
    if (!event.key) return;
    if (event.key === USER_API_KEY_STORAGE_KEY || event.key === LEGACY_USER_API_KEY_STORAGE_KEY) {
      dispatchToLocalListeners({
        type: 'API_KEY_UPDATED',
        timestamp: Date.now(),
        payload: { hasKey: Boolean(event.newValue && event.newValue.trim()) },
      });
    } else if (event.key === QUOTA_STORAGE_KEY) {
      let parsed: QuotaState | undefined;
      try {
        parsed = event.newValue ? (JSON.parse(event.newValue) as QuotaState) : undefined;
      } catch {
        parsed = undefined;
      }
      dispatchToLocalListeners({
        type: 'QUOTA_UPDATED',
        timestamp: Date.now(),
        payload: parsed,
      });
    } else if (event.key === 'ssv_auth_marker') {
      dispatchToLocalListeners({
        type: 'AUTH_CHANGED',
        timestamp: Date.now(),
      });
    }
  });
}

function dispatchToLocalListeners(msg: SyncBroadcastMessage): void {
  for (const listener of Array.from(localListeners)) {
    try {
      listener(msg);
    } catch {
      // Isolate listener failures
    }
  }
}

export function broadcastSyncEvent<T = any>(type: SyncBroadcastType, payload?: T): void {
  const msg: SyncBroadcastMessage<T> = {
    type,
    timestamp: Date.now(),
    payload,
  };
  dispatchToLocalListeners(msg);
  const channel = ensureChannel();
  if (channel) {
    try {
      channel.postMessage(msg);
    } catch {
      // Ignore channel serialization/closed errors
    }
  }
}

export function subscribeSyncEvents(listener: SyncListener): () => void {
  ensureChannel();
  attachStorageEventBridge();
  localListeners.add(listener);
  return () => {
    localListeners.delete(listener);
  };
}

/**
 * Returns the persistent browser device UUID (`ssv_device_id`), migrating any legacy key.
 */
export function getOrCreateDeviceId(): string {
  const existing = safeStorageGet(DEVICE_ID_STORAGE_KEY)?.trim();
  if (existing) {
    inMemoryDeviceId = existing;
    return existing;
  }

  const legacy = safeStorageGet(LEGACY_DEVICE_ID_STORAGE_KEY)?.trim();
  if (legacy) {
    safeStorageSet(DEVICE_ID_STORAGE_KEY, legacy);
    inMemoryDeviceId = legacy;
    return legacy;
  }

  if (inMemoryDeviceId) return inMemoryDeviceId;

  const created = generateUuid();
  inMemoryDeviceId = created;
  safeStorageSet(DEVICE_ID_STORAGE_KEY, created);
  return created;
}

/**
 * Reads the user's optional BYOK API key strictly from localStorage.
 * Never uploaded to Google Drive or remote databases.
 */
export function getUserApiKey(): string {
  const direct = safeStorageGet(USER_API_KEY_STORAGE_KEY);
  if (direct !== null) {
    const trimmed = direct.trim();
    inMemoryApiKey = trimmed;
    return trimmed;
  }

  const legacy = safeStorageGet(LEGACY_USER_API_KEY_STORAGE_KEY);
  if (legacy && legacy.trim()) {
    const trimmed = legacy.trim();
    safeStorageSet(USER_API_KEY_STORAGE_KEY, trimmed);
    inMemoryApiKey = trimmed;
    return trimmed;
  }

  return inMemoryApiKey;
}

export function setUserApiKey(rawKey: string): void {
  const trimmed = rawKey.trim();
  inMemoryApiKey = trimmed;
  if (trimmed) {
    safeStorageSet(USER_API_KEY_STORAGE_KEY, trimmed);
    safeStorageRemove(LEGACY_USER_API_KEY_STORAGE_KEY);
  } else {
    safeStorageRemove(USER_API_KEY_STORAGE_KEY);
    safeStorageRemove(LEGACY_USER_API_KEY_STORAGE_KEY);
  }
  broadcastSyncEvent('API_KEY_UPDATED', { hasKey: Boolean(trimmed) });
}

export function clearUserApiKey(): void {
  setUserApiKey('');
}

/**
 * Standard device + optional BYOK headers attached to every backend API request.
 */
export function getClientIdentityHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Device-Id': getOrCreateDeviceId(),
  };
  const apiKey = getUserApiKey();
  if (apiKey) {
    headers['X-User-Api-Key'] = apiKey;
  }
  return headers;
}

export function getQuotaState(): QuotaState {
  const raw = safeStorageGet(QUOTA_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as QuotaState;
      if (parsed && typeof parsed === 'object') {
        inMemoryQuota = parsed;
        return parsed;
      }
    } catch {
      // Ignore malformed storage
    }
  }
  return inMemoryQuota;
}

export function updateQuotaState(patch: Partial<QuotaState>): QuotaState {
  const next: QuotaState = {
    ...getQuotaState(),
    ...patch,
    updatedAt: Date.now(),
  };
  inMemoryQuota = next;
  safeStorageSet(QUOTA_STORAGE_KEY, JSON.stringify(next));
  broadcastSyncEvent('QUOTA_UPDATED', next);
  return next;
}

export function updateQuotaFromHttpResponse(
  headers?: Headers | null,
  body?: Record<string, any> | null
): void {
  const patch: Partial<QuotaState> = {};
  let changed = false;

  const headerRemaining =
    headers?.get?.('x-ratelimit-remaining') ?? headers?.get?.('x-quota-remaining');
  if (headerRemaining !== null && headerRemaining !== undefined) {
    const num = Number(headerRemaining);
    if (Number.isFinite(num)) {
      patch.remainingDailyCalls = num;
      changed = true;
    }
  }

  const headerLimit =
    headers?.get?.('x-ratelimit-limit') ?? headers?.get?.('x-quota-limit');
  if (headerLimit !== null && headerLimit !== undefined) {
    const num = Number(headerLimit);
    if (Number.isFinite(num)) {
      patch.limitDailyCalls = num;
      changed = true;
    }
  }

  if (body && typeof body === 'object') {
    if (typeof body.remainingDailyCalls === 'number' && Number.isFinite(body.remainingDailyCalls)) {
      patch.remainingDailyCalls = body.remainingDailyCalls;
      changed = true;
    }
    if (typeof body.limitDailyCalls === 'number' && Number.isFinite(body.limitDailyCalls)) {
      patch.limitDailyCalls = body.limitDailyCalls;
      changed = true;
    }
    if (typeof body.quotaResetAt === 'string') {
      patch.resetAt = body.quotaResetAt;
      changed = true;
    }
  }

  if (changed) {
    updateQuotaState(patch);
  }
}

export function notifyAuthChanged(
  status: string,
  options?: { skipImmediateSync?: boolean }
): void {
  safeStorageSet('ssv_auth_marker', `${status}:${Date.now()}`);
  broadcastSyncEvent('AUTH_CHANGED', {
    status,
    ...(options?.skipImmediateSync ? { skipImmediateSync: true } : {}),
  });
}
