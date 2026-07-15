export interface ApiClientOptions {
  baseUrl?: string;
  headers?: Record<string, string>;
}

/**
 * Centralized API Client for all HTTP communication.
 * No components should call fetch() directly.
 */
class ApiClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = options.baseUrl || '';
    this.defaultHeaders = {
      'Content-Type': 'application/json',
      ...options.headers,
    };
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public async get<T>(endpoint: string, headers?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'GET', undefined, headers);
  }

  public async post<T>(endpoint: string, payload?: any, headers?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'POST', payload, headers);
  }

  public async put<T>(endpoint: string, payload?: any, headers?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'PUT', payload, headers);
  }

  public async delete<T>(endpoint: string, headers?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'DELETE', undefined, headers);
  }

  private async request<T>(
    endpoint: string,
    method: string,
    payload?: any,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const headers = { ...this.defaultHeaders, ...customHeaders };

    const options: RequestInit = {
      method,
      headers,
    };

    if (payload && method !== 'GET') {
      options.body = JSON.stringify(payload);
    }

    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `API Error: ${response.status} ${response.statusText}`);
      }
      
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        return (await response.json()) as T;
      }
      
      const text = await response.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as unknown as T;
      }
    } catch (err: any) {
      console.error(`[ApiClient] Failed to ${method} ${url}:`, err);
      throw err;
    }
  }
}

export const apiClient = new ApiClient();
