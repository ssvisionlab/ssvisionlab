import { isProtectedApiEndpoint, readEnvApiUrl, resolveApiBaseUrl } from './apiConfig';
import {
  formatCleanApiError,
  isHtmlOrCloudflareChallenge,
  KernelUnavailableError,
} from './apiError';
import { getFirebaseIdToken } from '../services/firebase';
import { getClientIdentityHeaders, updateQuotaFromHttpResponse } from '../../storage/deviceSync';

export interface ApiClientOptions {
  baseUrl?: string;
  headers?: Record<string, string>;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  silent?: boolean;
  signal?: AbortSignal;
}

const KERNEL_COOLDOWN_MS = 20_000;

/**
 * Centralized API Client for all HTTP communication.
 * No components should call fetch() directly.
 */
class ApiClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private kernelCooldownUntil = 0;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = resolveApiBaseUrl({
      explicitUrl: options.baseUrl,
      envUrl: readEnvApiUrl(),
      location: typeof window !== 'undefined' ? window.location : null,
    });
    this.defaultHeaders = {
      ...options.headers,
    };
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = resolveApiBaseUrl({
      explicitUrl: url,
      envUrl: readEnvApiUrl(),
      location: typeof window !== 'undefined' ? window.location : null,
    });
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public isKernelCoolingDown(): boolean {
    return Date.now() < this.kernelCooldownUntil;
  }

  public resetKernelCooldown(): void {
    this.kernelCooldownUntil = 0;
  }

  public async get<T>(
    endpoint: string,
    headers?: Record<string, string>,
    requestOptions?: { silent?: boolean; signal?: AbortSignal }
  ): Promise<T> {
    return this.request<T>(endpoint, 'GET', undefined, headers, requestOptions?.silent, requestOptions?.signal);
  }

  public async post<T>(
    endpoint: string,
    payload?: any,
    headers?: Record<string, string>,
    requestOptions?: { silent?: boolean; signal?: AbortSignal }
  ): Promise<T> {
    return this.request<T>(endpoint, 'POST', payload, headers, requestOptions?.silent, requestOptions?.signal);
  }

  public async put<T>(
    endpoint: string,
    payload?: any,
    headers?: Record<string, string>,
    requestOptions?: { silent?: boolean; signal?: AbortSignal }
  ): Promise<T> {
    return this.request<T>(endpoint, 'PUT', payload, headers, requestOptions?.silent, requestOptions?.signal);
  }

  public async delete<T>(
    endpoint: string,
    headers?: Record<string, string>,
    requestOptions?: { silent?: boolean; signal?: AbortSignal }
  ): Promise<T> {
    return this.request<T>(endpoint, 'DELETE', undefined, headers, requestOptions?.silent, requestOptions?.signal);
  }

  private async request<T>(
    endpoint: string,
    method: string,
    payload?: any,
    customHeaders?: Record<string, string>,
    silent?: boolean,
    signal?: AbortSignal
  ): Promise<T> {
    const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const url = `${this.baseUrl}${normalizedEndpoint}`;

    if (this.isKernelCoolingDown()) {
      throw new KernelUnavailableError(
        'Remote Engineering Kernel cooling down after rate limit or unavailability',
        { isOffline: true, isRateLimited: true }
      );
    }

    const hasBody = payload !== undefined && method !== 'GET' && method !== 'DELETE';
    const headers: Record<string, string> = {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...getClientIdentityHeaders(),
      ...this.defaultHeaders,
      ...customHeaders,
    };

    const hasAuthHeader = Object.keys(headers).some(
      (key) => key.toLowerCase() === 'authorization'
    );
    if (!hasAuthHeader && isProtectedApiEndpoint(normalizedEndpoint)) {
      const idToken = await getFirebaseIdToken();
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const options: RequestInit = {
      method,
      headers,
      ...(signal ? { signal } : {}),
    };

    if (hasBody) {
      options.body = JSON.stringify(payload);
    }

    try {
      const response = await fetch(url, options);
      const contentType = response.headers?.get?.('content-type') || null;
      const rawText = await response.text();

      if (!response.ok) {
        const formatted = formatCleanApiError(
          response.status,
          response.statusText,
          rawText,
          contentType
        );
        const shouldTripCooldown =
          response.status === 429 || response.status >= 500;
        if (shouldTripCooldown) {
          this.kernelCooldownUntil = Date.now() + KERNEL_COOLDOWN_MS;
          throw new KernelUnavailableError(formatted.message, {
            status: response.status,
            isRateLimited: formatted.isRateLimited,
            isChallenge: formatted.isChallenge,
            isOffline: true,
          });
        }
        const httpErr = new Error(formatted.message) as Error & { status?: number };
        httpErr.status = response.status;
        throw httpErr;
      }

      if (isHtmlOrCloudflareChallenge(rawText, contentType)) {
        this.kernelCooldownUntil = Date.now() + KERNEL_COOLDOWN_MS;
        throw new KernelUnavailableError(
          'Remote server blocked by Cloudflare protection',
          {
            status: response.status,
            isChallenge: true,
            isOffline: true,
          }
        );
      }

      if (!rawText.trim()) {
        updateQuotaFromHttpResponse(response.headers, null);
        return {} as T;
      }

      const parsed = JSON.parse(rawText) as T;
      updateQuotaFromHttpResponse(response.headers, parsed as any);
      return parsed;
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      const errStatus = Number(err?.status ?? 0);
      const isAbort = err?.name === 'AbortError' || signal?.aborted;
      const isClientHttpError =
        isAbort ||
        errStatus === 400 ||
        errStatus === 403 ||
        errStatus === 404 ||
        (errStatus >= 400 && errStatus < 500 && errStatus !== 429);
      const isNetworkOrUpstream =
        !isClientHttpError &&
        (err instanceof TypeError ||
          msg.includes('Failed to fetch') ||
          msg.includes('NetworkError') ||
          msg.includes('Upstream backend unavailable') ||
          errStatus >= 500);

      if (isNetworkOrUpstream && !(err instanceof KernelUnavailableError)) {
        this.kernelCooldownUntil = Date.now() + KERNEL_COOLDOWN_MS;
      }

      if (!silent && !isAbort) {
        if (isNetworkOrUpstream || err instanceof KernelUnavailableError) {
          console.warn(`[ApiClient] Backend unreachable (${method} ${url}):`, msg);
        } else {
          console.warn(`[ApiClient] Failed to ${method} ${url}:`, err);
        }
      }

      if (isNetworkOrUpstream && !(err instanceof KernelUnavailableError)) {
        throw new KernelUnavailableError(msg || 'Network error contacting Engineering Kernel', {
          isOffline: true,
        });
      }
      throw err;
    }
  }
}

export const apiClient = new ApiClient();
