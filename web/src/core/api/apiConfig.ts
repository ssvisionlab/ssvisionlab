export const DEFAULT_API_BASE_URL = 'https://ssvisionlab.onrender.com';

const STATIC_HOSTING_HOSTS = new Set([
  'ssvisionlab-46026.web.app',
  'ssvisionlab-46026.firebaseapp.com',
]);

export interface ApiLocationLike {
  hostname: string;
}

export interface ResolveApiBaseUrlParams {
  explicitUrl?: string | null;
  envUrl?: string | null;
  location?: ApiLocationLike | null;
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function isStaticFrontendHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return STATIC_HOSTING_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isDevProxyHost(hostname?: string | null): boolean {
  if (!hostname) return false;
  const host = hostname.trim().toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.run.app')
  );
}

export function readEnvApiUrl(): string | undefined {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const value = env?.VITE_API_URL?.trim();
    return value ? value : undefined;
  } catch {
    return undefined;
  }
}

const PUBLIC_API_PATHS = new Set([
  '/api/v1/health',
  '/api/v1/tools',
]);

export function isProtectedApiEndpoint(endpoint: string): boolean {
  const withoutQuery = endpoint.trim().split('?')[0].split('#')[0];
  const normalized = (withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`).replace(/\/+$/, '');
  if (normalized === '/api/catalog' || normalized.startsWith('/api/catalog/')) {
    return false;
  }
  return !PUBLIC_API_PATHS.has(normalized);
}

export function resolveApiBaseUrl({
  explicitUrl,
  envUrl,
  location,
}: ResolveApiBaseUrlParams = {}): string {
  if (typeof explicitUrl === 'string' && explicitUrl.trim().length > 0) {
    return normalizeApiBaseUrl(explicitUrl);
  }
  if (typeof envUrl === 'string' && envUrl.trim().length > 0 && !isStaticFrontendHost(envUrl)) {
    const normalizedEnv = normalizeApiBaseUrl(envUrl);
    if (location && isDevProxyHost(location.hostname) && normalizedEnv === DEFAULT_API_BASE_URL) {
      return '';
    }
    return normalizedEnv;
  }
  // In local/preview dev environments, use same-origin /api so Vite proxies
  // server-side to https://ssvisionlab.onrender.com without CORS 403 blocks.
  if (location && isDevProxyHost(location.hostname)) {
    return '';
  }
  return DEFAULT_API_BASE_URL;
}
