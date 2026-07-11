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
  private baseUrl: string = 'https://ssvisionlab.onrender.com';

  constructor(baseUrl?: string) {
    if (baseUrl) {
      this.baseUrl = baseUrl;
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
      console.error(`Engineering API Error on ${method} ${endpoint}:`, err);
      // Ensure we throw a clean error indicating kernel is offline if fetch fails
      throw new Error('Engineering Kernel Offline');
    }
  }

  // --- SERVICE ENDPOINTS ---

  public async compileRTL(req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> {
    return this.request<CompileRTLRequest, EngineeringJobResponse<CompileRTLResult>>('/api/compile-rtl', 'POST', req);
  }

  public async simulateRTL(req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> {
    return this.request<SimulateRTLRequest, EngineeringJobResponse<SimulateRTLResult>>('/api/simulate-rtl', 'POST', req);
  }

  public async runLogic(req: RunLogicRequest): Promise<EngineeringJobResponse<any>> {
    return this.request<RunLogicRequest, EngineeringJobResponse<any>>('/api/run-logic', 'POST', req);
  }

  public async programBoard(req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> {
    return this.request<ProgramBoardRequest, EngineeringJobResponse<ProgrammingResult>>('/api/program-board', 'POST', req);
  }

  public async compileFirmware(req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> {
    return this.request<CompileFirmwareRequest, EngineeringJobResponse<EmbeddedBuildResult>>('/api/compile-firmware', 'POST', req);
  }

  public async flashFirmware(req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> {
    return this.request<FlashFirmwareRequest, EngineeringJobResponse<EmbeddedFlashResult>>('/api/flash-firmware', 'POST', req);
  }

  public async saveProject(req: SaveProjectRequest): Promise<{ success: boolean; projectId: string }> {
    return this.request<SaveProjectRequest, { success: boolean; projectId: string }>('/api/projects/save', 'POST', req);
  }

  public async loadProject(req: LoadProjectRequest): Promise<any> {
    return this.request<void, any>(`/api/projects/load?projectId=${req.projectId}`, 'GET');
  }

  public async requestWaveform(req: RequestWaveformRequest): Promise<any> {
    return this.request<void, any>(`/api/waveforms?jobId=${req.jobId}`, 'GET');
  }

  public async getJobStatus(jobId: string): Promise<EngineeringJobResponse> {
    return this.request<void, EngineeringJobResponse>(`/api/jobs/${jobId}`, 'GET');
  }
}
