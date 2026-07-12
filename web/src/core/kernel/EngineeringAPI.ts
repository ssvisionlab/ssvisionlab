import { 
  CompileRTLRequest, 
  SimulateRTLRequest, 
  RunLogicRequest, 
  ProgramBoardRequest, 
  CompileFirmwareRequest, 
  FlashFirmwareRequest, 
  SaveProjectRequest, 
  LoadProjectRequest, 
  RequestWaveformRequest 
} from './RequestTypes';
import { 
  EngineeringJobResponse,
  CompileRTLResult,
  SimulateRTLResult,
  ProgrammingResult,
  EmbeddedBuildResult,
  EmbeddedFlashResult
} from './ResponseTypes';

export class EngineeringAPI {
  private baseUrl: string = '';

  constructor(baseUrl?: string) {
    if (baseUrl) {
      this.baseUrl = baseUrl;
    } else if (typeof window !== 'undefined') {
      this.baseUrl = window.location.origin;
    } else {
      this.baseUrl = 'https://ssvisionlab.onrender.com';
    }
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * Universal fetch helper to isolate all HTTP networking.
   * Gracefully maps network errors to a standard offline error message.
   */
  public async request<Req = any, Res = any>(
    endpoint: string, 
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'POST', 
    payload?: Req
  ): Promise<Res> {
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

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
        throw new Error(errText || `Server responded with status ${response.status}`);
      }
      return await response.json() as Res;
    } catch (err: any) {
      console.warn(`Engineering API Info: Remote kernel is offline or unreachable (Failed to fetch ${method} ${endpoint}: ${err?.message || err}). Running in high-fidelity local fallback mode.`);
      // Ensure we throw a clean error indicating kernel is offline if fetch fails, but include details
      const originalMsg = err?.message || String(err);
      throw new Error(`Engineering Kernel Offline (${originalMsg})`);
    }
  }

  // --- SERVICE ENDPOINTS ---

  public async compileRTL(req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> {
    return this.request<CompileRTLRequest, EngineeringJobResponse<CompileRTLResult>>('/api/compile', 'POST', req);
  }

  public async simulateRTL(req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> {
    return this.request<SimulateRTLRequest, EngineeringJobResponse<SimulateRTLResult>>('/api/simulate', 'POST', req);
  }

  public async runLogic(req: RunLogicRequest): Promise<EngineeringJobResponse<any>> {
    return this.request<RunLogicRequest, EngineeringJobResponse<any>>('/api/run-logic', 'POST', req);
  }

  public async programBoard(req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> {
    return this.request<ProgramBoardRequest, EngineeringJobResponse<ProgrammingResult>>('/api/program', 'POST', req);
  }

  public async compileFirmware(req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> {
    return this.request<CompileFirmwareRequest, EngineeringJobResponse<EmbeddedBuildResult>>('/api/compile-firmware', 'POST', req);
  }

  public async flashFirmware(req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> {
    return this.request<FlashFirmwareRequest, EngineeringJobResponse<EmbeddedFlashResult>>('/api/flash-firmware', 'POST', req);
  }

  public async listProjects(): Promise<any[]> {
    try {
      return await this.request<void, any[]>('/api/projects', 'GET');
    } catch {
      const localProjectsRaw = localStorage.getItem('ssvisionlab_projects');
      if (localProjectsRaw) {
        try {
          const list = JSON.parse(localProjectsRaw);
          if (Array.isArray(list)) return list;
        } catch {
          // empty
        }
      }
      return [];
    }
  }

  public async createProject(name: string): Promise<any> {
    try {
      return await this.request<{ name: string }, any>('/api/projects', 'POST', { name });
    } catch {
      const id = 'local_' + Math.random().toString(36).substr(2, 9);
      const newProj = { id, name };
      
      const localProjectsRaw = localStorage.getItem('ssvisionlab_projects');
      let list: any[] = [];
      if (localProjectsRaw) {
        try {
          list = JSON.parse(localProjectsRaw);
          if (!Array.isArray(list)) list = [];
        } catch {
          // empty
        }
      }
      list.push(newProj);
      localStorage.setItem('ssvisionlab_projects', JSON.stringify(list));
      return newProj;
    }
  }

  public async saveProject(req: SaveProjectRequest): Promise<{ success: boolean; projectId: string }> {
    try {
      return await this.request<SaveProjectRequest, { success: boolean; projectId: string }>('/api/projects/save', 'POST', req);
    } catch {
      const proj = req.project;
      if (proj && proj.id) {
        localStorage.setItem(`ssvisionlab_project_${proj.id}`, JSON.stringify(proj));
      }
      return { success: true, projectId: proj?.id || 'local' };
    }
  }

  public async loadProject(req: LoadProjectRequest): Promise<any> {
    try {
      return await this.request<void, any>(`/api/projects/load?projectId=${req.projectId}`, 'GET');
    } catch (err) {
      const localProjRaw = localStorage.getItem(`ssvisionlab_project_${req.projectId}`);
      if (localProjRaw) {
        try {
          return JSON.parse(localProjRaw);
        } catch {
          // empty
        }
      }
      throw err;
    }
  }

  public async requestWaveform(req: RequestWaveformRequest): Promise<any> {
    return this.request<void, any>(`/api/job/waveform?jobId=${req.jobId}`, 'GET');
  }

  public async getJobStatus(jobId: string): Promise<EngineeringJobResponse> {
    const res = await this.request<void, any>(`/api/job/${jobId}`, 'GET');
    
    const statusMap: Record<string, string> = {
      'queued': 'Queued',
      'running': 'Running',
      'completed': 'Completed',
      'failed': 'Failed',
      'cancelled': 'Cancelled'
    };

    let logsArray = res.logs || [];
    if ((!logsArray || logsArray.length === 0) && res.result) {
      if (res.result.console) {
        logsArray = res.result.console.split('\n').map((line: string) => ({
          timestamp: new Date().toLocaleTimeString(),
          text: line,
          type: line.toLowerCase().includes('error') ? 'error' : (line.toLowerCase().includes('warning') ? 'warning' : 'info')
        }));
      } else if (res.result.routingReport || res.result.timingReport) {
        const lines: string[] = [];
        if (res.result.routingReport) {
          lines.push("=== ROUTING REPORT ===", ...res.result.routingReport.split('\n'));
        }
        if (res.result.timingReport) {
          lines.push("=== TIMING REPORT ===", ...res.result.timingReport.split('\n'));
        }
        logsArray = lines.map((line: string) => ({
          timestamp: new Date().toLocaleTimeString(),
          text: line,
          type: line.toLowerCase().includes('error') ? 'error' : (line.toLowerCase().includes('warning') ? 'warning' : 'info')
        }));
      }
    }

    return {
      jobId: res.id || res.jobId || jobId,
      progress: res.progress ?? 0,
      status: (statusMap[res.status?.toLowerCase()] || res.status || 'Queued') as any,
      logs: logsArray,
      result: res.result,
      error: res.error
    };
  }
}
