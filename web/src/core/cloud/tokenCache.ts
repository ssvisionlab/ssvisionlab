export interface CachedDriveToken {
  accessToken: string;
  uid: string;
  expiresAt: number;
}

export const DRIVE_TOKEN_STORAGE_KEY = 'ssvisionlab_drive_oauth_token_v1';
/** Default Google OAuth access token lifetime (55 minutes, 5 min buffer before 1h expiry). */
export const DEFAULT_DRIVE_TOKEN_TTL_MS = 55 * 60 * 1000;
/** Minimum remaining validity before forcing a refresh. */
export const TOKEN_EXPIRY_BUFFER_MS = 2 * 60 * 1000;

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getBrowserStorages(): StorageLike[] {
  if (typeof window === 'undefined') return [];
  const list: StorageLike[] = [];
  try {
    if (window.sessionStorage) list.push(window.sessionStorage);
  } catch {
    // Ignore storage access errors
  }
  try {
    if (window.localStorage) list.push(window.localStorage);
  } catch {
    // Ignore storage access errors
  }
  return list;
}

export function isCachedTokenValid(
  entry: CachedDriveToken | null | undefined,
  expectedUid?: string | null,
  nowMs: number = Date.now()
): entry is CachedDriveToken {
  if (!entry) return false;
  if (typeof entry.accessToken !== 'string' || !entry.accessToken.trim()) return false;
  if (typeof entry.uid !== 'string' || !entry.uid.trim()) return false;
  if (typeof entry.expiresAt !== 'number' || !Number.isFinite(entry.expiresAt)) return false;
  if (expectedUid && entry.uid !== expectedUid) return false;
  return nowMs < entry.expiresAt - TOKEN_EXPIRY_BUFFER_MS;
}

export function saveDriveTokenToStorage(
  accessToken: string,
  uid: string,
  ttlMs: number = DEFAULT_DRIVE_TOKEN_TTL_MS,
  nowMs: number = Date.now(),
  storages: StorageLike[] = getBrowserStorages()
): CachedDriveToken {
  const entry: CachedDriveToken = {
    accessToken,
    uid,
    expiresAt: nowMs + Math.max(60_000, ttlMs),
  };
  const payload = JSON.stringify(entry);
  for (const store of storages) {
    try {
      store.setItem(DRIVE_TOKEN_STORAGE_KEY, payload);
    } catch {
      // Ignore quota / sandbox errors
    }
  }
  return entry;
}

export function readDriveTokenFromStorage(
  expectedUid?: string | null,
  nowMs: number = Date.now(),
  storages: StorageLike[] = getBrowserStorages()
): CachedDriveToken | null {
  for (const store of storages) {
    try {
      const raw = store.getItem(DRIVE_TOKEN_STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CachedDriveToken;
      if (isCachedTokenValid(parsed, expectedUid, nowMs)) {
        return parsed;
      }
      store.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      try {
        store.removeItem(DRIVE_TOKEN_STORAGE_KEY);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  return null;
}

export function clearDriveTokenFromStorage(
  storages: StorageLike[] = getBrowserStorages()
): void {
  for (const store of storages) {
    try {
      store.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
  }
}

export const ANON_TAB_MARKER_KEY = 'ssvisionlab_anon_tab_active';
export const ANON_EXPLICIT_KEY = 'ssvisionlab_anon_explicit';
export const GOOGLE_TAB_MARKER_KEY = 'ssvisionlab_google_tab_active';
export const GOOGLE_AUTO_LOGIN_KEY = 'ssvisionlab_google_auto_login_v1';

export interface GoogleAutoLoginRecord {
  uid: string;
  lastActiveAt: number;
  lastClosedAt: number | null;
}

function getSessionStorageSafe(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function getLocalStorageSafe(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function clearSessionDriveToken(
  sessionStore: StorageLike | null = getSessionStorageSafe()
): void {
  if (!sessionStore) return;
  try {
    sessionStore.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

export function markAnonymousTabActive(
  uid: string,
  explicit: boolean = false,
  sessionStore: StorageLike | null = getSessionStorageSafe()
): void {
  if (!sessionStore || !uid) return;
  try {
    sessionStore.setItem(ANON_TAB_MARKER_KEY, uid);
    if (explicit) {
      sessionStore.setItem(ANON_EXPLICIT_KEY, uid);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isAnonymousTabActive(
  uid: string,
  sessionStore: StorageLike | null = getSessionStorageSafe()
): boolean {
  if (!sessionStore) return true;
  try {
    return sessionStore.getItem(ANON_TAB_MARKER_KEY) === uid;
  } catch {
    return true;
  }
}

export function isExplicitAnonymousSession(
  uid: string,
  sessionStore: StorageLike | null = getSessionStorageSafe()
): boolean {
  if (!sessionStore) return false;
  try {
    return sessionStore.getItem(ANON_EXPLICIT_KEY) === uid;
  } catch {
    return false;
  }
}

export function shouldTreatAnonymousSessionAsExplicit(
  uid: string,
  explicitSignInPending: boolean,
  sessionStore: StorageLike | null = getSessionStorageSafe()
): boolean {
  return explicitSignInPending || isExplicitAnonymousSession(uid, sessionStore);
}

export function clearAnonymousTabMarkers(
  sessionStore: StorageLike | null = getSessionStorageSafe()
): void {
  if (!sessionStore) return;
  try {
    sessionStore.removeItem(ANON_TAB_MARKER_KEY);
    sessionStore.removeItem(ANON_EXPLICIT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function markGoogleTabActive(
  uid: string,
  nowMs: number = Date.now(),
  sessionStore: StorageLike | null = getSessionStorageSafe(),
  localStore: StorageLike | null = getLocalStorageSafe()
): void {
  if (!uid) return;
  if (sessionStore) {
    try {
      sessionStore.setItem(GOOGLE_TAB_MARKER_KEY, uid);
    } catch {
      // Ignore storage errors
    }
  }
  if (localStore) {
    try {
      const record: GoogleAutoLoginRecord = {
        uid,
        lastActiveAt: nowMs,
        lastClosedAt: null,
      };
      localStore.setItem(GOOGLE_AUTO_LOGIN_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors
    }
  }
}

export function markGoogleTabClosed(
  uid: string,
  nowMs: number = Date.now(),
  sessionStore: StorageLike | null = getSessionStorageSafe(),
  localStore: StorageLike | null = getLocalStorageSafe()
): void {
  if (sessionStore) {
    try {
      sessionStore.removeItem(GOOGLE_TAB_MARKER_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  clearSessionDriveToken(sessionStore);
  if (localStore && uid) {
    try {
      const existing = readGoogleAutoLoginState(localStore);
      const record: GoogleAutoLoginRecord = {
        uid,
        lastActiveAt: existing?.uid === uid ? existing.lastActiveAt : nowMs,
        lastClosedAt: nowMs,
      };
      localStore.setItem(GOOGLE_AUTO_LOGIN_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors
    }
  }
}

export function readGoogleAutoLoginState(
  localStore: StorageLike | null = getLocalStorageSafe()
): GoogleAutoLoginRecord | null {
  if (!localStore) return null;
  try {
    const raw = localStore.getItem(GOOGLE_AUTO_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleAutoLoginRecord;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    return {
      uid: parsed.uid,
      lastActiveAt: Number.isFinite(parsed.lastActiveAt) ? parsed.lastActiveAt : 0,
      lastClosedAt:
        typeof parsed.lastClosedAt === 'number' && Number.isFinite(parsed.lastClosedAt)
          ? parsed.lastClosedAt
          : null,
    };
  } catch {
    return null;
  }
}

export function clearGoogleSessionState(
  sessionStore: StorageLike | null = getSessionStorageSafe(),
  localStore: StorageLike | null = getLocalStorageSafe()
): void {
  if (sessionStore) {
    try {
      sessionStore.removeItem(GOOGLE_TAB_MARKER_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (localStore) {
    try {
      localStore.removeItem(GOOGLE_AUTO_LOGIN_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function shouldFallbackToPkce(err: unknown): boolean {
  const code = String((err as { code?: string })?.code ?? '');
  const message = String((err as { message?: string })?.message ?? '');
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    /window closed before completing|popup-closed-by-user|cancelled-popup-request/i.test(message)
  ) {
    return false;
  }
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    /auth\/popup-blocked|blocked the google sign-in pop-up|operation-not-supported-in-this-environment/i.test(
      message
    )
  );
}
