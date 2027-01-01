export interface WebSocketLocationLike {
  protocol: string;
  host: string;
}

export interface ResolveWebSocketUrlParams {
  explicitUrl?: string | null;
  envUrl?: string | null;
  storedUrl?: string | null;
  location?: WebSocketLocationLike | null;
}

export interface AutoConnectParams {
  explicitUrl?: string | null;
  envUrl?: string | null;
  storedUrl?: string | null;
}

const WS_URL_STORAGE_KEY = 'ss_ws_url';

function normalizeWebSocketUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Convert http(s) URLs to ws(s) URLs if users configure an HTTP base URL.
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    const wsProtocol = trimmed.startsWith('https://') ? 'wss://' : 'ws://';
    const withoutScheme = trimmed.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    return withoutScheme.includes('/')
      ? `${wsProtocol}${withoutScheme}`
      : `${wsProtocol}${withoutScheme}/ws`;
  }

  return trimmed;
}

export function readEnvWsUrl(): string | undefined {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const value = env?.VITE_WS_URL?.trim();
    return value ? value : undefined;
  } catch {
    return undefined;
  }
}

export function readSafeStoredWsUrl(): string | undefined {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return undefined;
    }
    const value = window.localStorage.getItem(WS_URL_STORAGE_KEY)?.trim();
    return value ? value : undefined;
  } catch {
    return undefined;
  }
}

const STATIC_WS_HOSTING_HOSTS = new Set([
  'ssvisionlab-46026.web.app',
  'ssvisionlab-46026.firebaseapp.com',
]);

function isStaticHostingWsCandidate(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return STATIC_WS_HOSTING_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function resolveWebSocketUrl({
  explicitUrl,
  envUrl,
  storedUrl,
  location,
}: ResolveWebSocketUrlParams): string {
  if (typeof explicitUrl === 'string' && explicitUrl.trim().length > 0) {
    return normalizeWebSocketUrl(explicitUrl);
  }

  const validEnvOrStored = [envUrl, storedUrl].find(
    (value): value is string =>
      typeof value === 'string' &&
      value.trim().length > 0 &&
      !isStaticHostingWsCandidate(value)
  );

  if (validEnvOrStored) {
    return normalizeWebSocketUrl(validEnvOrStored);
  }

  if (location && location.host) {
    return DEFAULT_WS_URL;
  }

  return '';
}

export const DEFAULT_WS_URL = 'wss://ssvisionlab.onrender.com/ws';

export function appendProjectIdToWsUrl(wsUrl: string, projectId?: string | null): string {
  const base = wsUrl.trim();
  if (!base) return '';
  const cleanProjectId = projectId?.trim();
  if (!cleanProjectId) return base;

  try {
    const parsed = new URL(base);
    parsed.searchParams.set('projectId', cleanProjectId);
    return parsed.toString();
  } catch {
    const [withoutHash, hash] = base.split('#');
    const sep = withoutHash.includes('?') ? '&' : '?';
    const next = `${withoutHash}${sep}projectId=${encodeURIComponent(cleanProjectId)}`;
    return hash ? `${next}#${hash}` : next;
  }
}

export function authenticatedWebSocketProtocols(idToken: string): string[] {
  const token = idToken.trim();
  if (!token) throw new Error('Firebase ID token is required for WebSocket authentication.');
  return ['ek-auth', token];
}

export interface ResolveBackendWsUrlParams {
  explicitUrl?: string | null;
  envUrl?: string | null;
  storedUrl?: string | null;
  projectId?: string | null;
}

export function resolveBackendWebSocketUrl({
  explicitUrl,
  envUrl,
  storedUrl,
  projectId,
}: ResolveBackendWsUrlParams = {}): string {
  let base = DEFAULT_WS_URL;
  if (typeof explicitUrl === 'string' && explicitUrl.trim().length > 0) {
    base = normalizeWebSocketUrl(explicitUrl);
  } else {
    const candidate = [envUrl, storedUrl].find(
      (value): value is string =>
        typeof value === 'string' &&
        value.trim().length > 0 &&
        !isStaticHostingWsCandidate(value)
    );
    if (candidate) {
      base = normalizeWebSocketUrl(candidate);
    }
  }
  return appendProjectIdToWsUrl(base, projectId);
}

export function shouldAutoConnectWebSocket({
  explicitUrl,
  envUrl,
  storedUrl,
}: AutoConnectParams): boolean {
  if (typeof explicitUrl === 'string' && explicitUrl.trim().length > 0) {
    return true;
  }
  return [envUrl, storedUrl].some(
    (value) =>
      typeof value === 'string' &&
      value.trim().length > 0 &&
      !isStaticHostingWsCandidate(value)
  );
}

export function getReconnectDelayMs(
  attempt: number,
  baseIntervalMs: number = 3000,
  maxDelayMs: number = 30000
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const safeBase = Math.max(100, baseIntervalMs);
  const safeMax = Math.max(safeBase, maxDelayMs);
  return Math.min(safeBase * Math.pow(2, safeAttempt - 1), safeMax);
}
