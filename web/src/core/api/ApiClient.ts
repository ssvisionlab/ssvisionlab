import { getFirebaseIdToken } from '../services/firebase';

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
    this.baseUrl = options.baseUrl || import.meta.env.VITE_API_URL || 'https://ssvisionlab.onrender.com';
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

  private projectIdMap = new Map<string, string>();
  private getProjectDataCallback: (() => { name: string; files: Record<string, any>; topModule?: string } | null) | null = null;
  private onProjectIdChangeCallback: ((localId: string, serverId: string) => void) | null = null;

  public registerProjectId(localId: string, serverId: string): void {
    this.projectIdMap.set(localId, serverId);
    if (this.onProjectIdChangeCallback) {
      this.onProjectIdChangeCallback(localId, serverId);
    }
  }

  public getProjectId(localId: string): string {
    return this.projectIdMap.get(localId) || localId;
  }

  public registerProjectDataProvider(callback: () => { name: string; files: Record<string, any>; topModule?: string } | null): void {
    this.getProjectDataCallback = callback;
  }

  public onProjectIdChange(callback: (localId: string, serverId: string) => void): void {
    this.onProjectIdChangeCallback = callback;
  }

  private async request<T>(
    endpoint: string,
    method: string,
    payload?: any,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    let resolvedEndpoint = endpoint;
    let resolvedPayload = payload;
    let targetLocalId = '';

    // 1. Rewrite endpoint URLs (e.g., /api/v1/project/ssvisionlab_default/...)
    const projectMatch = endpoint.match(/\/api\/v1\/project\/([^\/]+)/);
    if (projectMatch) {
      targetLocalId = projectMatch[1];
      const serverId = this.getProjectId(targetLocalId);
      if (serverId !== targetLocalId) {
        resolvedEndpoint = endpoint.replace(`/api/v1/project/${targetLocalId}`, `/api/v1/project/${serverId}`);
      }
    }

    // 2. Rewrite payload bodies containing project IDs
    if (payload && typeof payload === 'object') {
      if (payload.projectId) {
        targetLocalId = payload.projectId;
        const serverId = this.getProjectId(targetLocalId);
        if (serverId !== targetLocalId) {
          resolvedPayload = { ...payload, projectId: serverId };
        }
      }
    }

    const url = `${this.baseUrl}${resolvedEndpoint.startsWith('/') ? resolvedEndpoint : '/' + resolvedEndpoint}`;
    const headers = {
      ...this.defaultHeaders,
      ...customHeaders,
      Authorization: `Bearer ${await getFirebaseIdToken()}`,
    };

    const options: RequestInit = {
      method,
      headers,
    };

    if (resolvedPayload && method !== 'GET') {
      options.body = JSON.stringify(resolvedPayload);
    }

    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        const errText = await response.text();
        
        // Transparent self-healing if project is lost on the server
        if (errText.includes('project not found or inactive in session') && targetLocalId && this.getProjectDataCallback) {
          const projectData = this.getProjectDataCallback();
          if (projectData) {
            console.warn('[ApiClient] Project session lost on server. Re-registering and retrying request...', targetLocalId);
            
            // 1. Create project on server
            const createRes = await fetch(`${this.baseUrl}/api/v1/project/create`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ name: projectData.name })
            });
            
            if (createRes.ok) {
              const serverProj = await createRes.json();
              const serverId = serverProj.id as string;
              
              // Register new mapping (notifies context)
              this.registerProjectId(targetLocalId, serverId);

              // 2. Upload files
              for (const file of Object.values(projectData.files)) {
                await fetch(`${this.baseUrl}/api/v1/project/${serverId}/file`, {
                  method: 'POST',
                  headers,
                  body: JSON.stringify({ path: file.path, content: file.content })
                });
              }

              // 3. Set top module if it exists
              if (projectData.topModule) {
                await fetch(`${this.baseUrl}/api/v1/project/${serverId}/top`, {
                  method: 'PUT',
                  headers,
                  body: JSON.stringify({ topModule: projectData.topModule })
                });
              }

              // 4. Rewrite the target URL and retry
              let retriedEndpoint = endpoint;
              let retriedPayload = payload;
              retriedEndpoint = endpoint.replace(`/api/v1/project/${targetLocalId}`, `/api/v1/project/${serverId}`);
              if (payload && typeof payload === 'object' && payload.projectId === targetLocalId) {
                retriedPayload = { ...payload, projectId: serverId };
              }

              const retryUrl = `${this.baseUrl}${retriedEndpoint.startsWith('/') ? retriedEndpoint : '/' + retriedEndpoint}`;
              const retryOptions: RequestInit = {
                method,
                headers,
                body: retriedPayload && method !== 'GET' ? JSON.stringify(retriedPayload) : undefined
              };

              const retryResponse = await fetch(retryUrl, retryOptions);
              if (retryResponse.ok) {
                const contentType = retryResponse.headers.get('content-type');
                if (contentType && contentType.includes('application/json')) {
                  return (await retryResponse.json()) as T;
                }
                const text = await retryResponse.text();
                try {
                  return JSON.parse(text) as T;
                } catch {
                  return text as unknown as T;
                }
              }
            }
          }
        }
        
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
