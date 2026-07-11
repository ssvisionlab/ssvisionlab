import { 
  CompileRTLRequest, 
  SimulateRTLRequest, 
  RunLogicRequest, 
  ProgramBoardRequest, 
  CompileFirmwareRequest, 
  FlashFirmwareRequest, 
  LoadProjectRequest, 
  SaveProjectRequest, 
  RequestWaveformRequest 
} from './RequestTypes';

export class EngineeringAPI {
  private baseUrl: string = '';

  constructor() {
    if (typeof window !== 'undefined') {
      // Use localhost:8080 during local development if window.location.origin is different,
      // or default to same-origin.
      this.baseUrl = window.location.origin;
    }
  }

  public async request<Req = any, Res = any>(endpoint: string, method: string = 'POST', payload?: Req): Promise<Res> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const response = await fetch(url, {
      method,
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
    });

    if (!response.ok) {
      const bodyText = await response.text();
      let errMsg = `HTTP Error ${response.status}: ${response.statusText}`;
      try {
        const parsed = JSON.parse(bodyText);
        if (parsed.error) errMsg = parsed.error;
      } catch (_) {}
      throw new Error(errMsg);
    }

    return response.json() as Promise<Res>;
  }

  public async getJobStatus(jobId: string): Promise<any> {
    const res = await this.request<never, any>(`/api/v1/job/${jobId}`, 'GET');
    
    if (res && res.status) {
      res.status = this.mapStatus(res.status);
    }

    // Split logs from backend into individual ConsoleLogEntries
    if (res && typeof res.logs === 'string') {
      const rawLogs = res.logs;
      const lines = rawLogs.split('\n');
      res.logs = lines.filter((l: string) => l.trim() !== '').map((line: string) => {
        let type: 'info' | 'warning' | 'error' | 'success' = 'info';
        if (line.toLowerCase().includes('error')) type = 'error';
        else if (line.toLowerCase().includes('warning')) type = 'warning';
        else if (line.toLowerCase().includes('success')) type = 'success';
        return {
          timestamp: new Date().toLocaleTimeString(),
          text: line,
          type
        };
      });
    } else {
      res.logs = res.logs || [];
    }

    // Adapt Yosys report to frontend ResourceMetrics
    if (res && res.result && res.type === 'yosys' && res.result.resourceReport) {
      const r = res.result.resourceReport;
      res.result.metrics = {
        lutsUsed: r.luts || 0,
        lutsTotal: 20800,
        ffsUsed: r.ffs || 0,
        ffsTotal: 41600,
        bramsUsed: r.bram || 0,
        bramsTotal: 50,
        dspsUsed: r.dsps || 0,
        dspsTotal: 90,
        ioUsed: r.ios || 0,
        ioTotal: 106
      };
      res.result.success = res.result.success ?? (res.result.exitCode === 0);
    }

    // Adapt PNR to success boolean
    if (res && res.result && res.type === 'nextpnr') {
      res.result.success = res.result.success ?? (res.result.exitCode === 0);
    }

    // Adapt openFPGALoader to success boolean
    if (res && res.result && res.type === 'openFPGALoader') {
      res.result.success = res.result.success ?? (res.result.exitCode === 0);
    }

    // Adapt iverilog compile success
    if (res && res.result && res.type === 'iverilog') {
      res.result.success = res.result.success ?? (res.result.exitCode === 0);
    }

    // If the job is completed and has a dump.vcd artifact, fetch the vcdContent
    if (res && res.status === 'Completed' && res.type === 'vvp') {
      res.result = res.result || {};
      res.result.success = res.result.success ?? (res.result.exitCode === 0);

      if (res.artifacts && Array.isArray(res.artifacts)) {
        const vcdArt = res.artifacts.find((a: any) => a.type === 'dump.vcd');
        if (vcdArt) {
          try {
            const artData = await this.request<never, any>(`/api/v1/artifacts/${vcdArt.id}`, 'GET');
            res.result.vcdContent = artData.content || '';
          } catch (e) {
            console.warn('Failed to fetch simulation VCD artifact:', e);
          }
        }
      }
    }
    
    return res;
  }

  public async compileRTL(req: CompileRTLRequest): Promise<any> {
    const projectFiles = Object.values(req.project.files).map(f => ({
      path: f.path || f.name,
      content: f.content
    }));
    const payload = {
      projectId: req.project.id,
      files: projectFiles
    };
    const res = await this.request<any, any>('/api/v1/compile', 'POST', payload);
    if (res && res.status) {
      res.status = this.mapStatus(res.status);
    }
    return res;
  }

  public async simulateRTL(req: SimulateRTLRequest): Promise<any> {
    const payload = {
      projectId: req.project.id,
      executablePath: 'output.vvp'
    };
    const res = await this.request<any, any>('/api/v1/simulate', 'POST', payload);
    if (res && res.status) {
      res.status = this.mapStatus(res.status);
    }
    return res;
  }

  public async runLogic(req: RunLogicRequest): Promise<any> {
    return this.request<any, any>('/api/v1/simulation/input', 'POST', req);
  }

  public async requestWaveform(req: RequestWaveformRequest): Promise<any> {
    return this.request<any, any>(`/api/v1/artifacts/${req.jobId}`, 'GET');
  }

  public async programBoard(req: ProgramBoardRequest): Promise<any> {
    const payload = {
      projectId: req.project.id,
      bitstreamPath: 'pnr.asc'
    };
    const res = await this.request<any, any>('/api/v1/program', 'POST', payload);
    if (res && res.status) {
      res.status = this.mapStatus(res.status);
    }
    return res;
  }

  public async compileFirmware(_req: CompileFirmwareRequest): Promise<any> {
    return { jobId: 'firmware-stub', status: 'Completed', result: { success: true } };
  }

  public async flashFirmware(_req: FlashFirmwareRequest): Promise<any> {
    return { jobId: 'flash-stub', status: 'Completed', result: { success: true } };
  }

  public async loadProject(req: LoadProjectRequest): Promise<any> {
    return this.request<any, any>('/api/v1/project/open', 'POST', req);
  }

  public async saveProject(req: SaveProjectRequest): Promise<any> {
    const projectFiles = Object.values(req.project.files).map((f: any) => ({
      path: f.path || f.name,
      content: f.content
    }));
    const payload = {
      projectId: req.project.id,
      files: projectFiles
    };
    return this.request<any, any>('/api/v1/project/save', 'POST', payload);
  }

  public async listProjects(): Promise<any> {
    return this.request<never, any>('/api/v1/project/list', 'GET');
  }

  public async createProject(name: string): Promise<any> {
    return this.request<any, any>('/api/v1/project/create', 'POST', { name });
  }

  private mapStatus(status: string): string {
    const map: Record<string, string> = {
      'queued': 'Queued',
      'running': 'Running',
      'completed': 'Completed',
      'failed': 'Failed',
      'cancelled': 'Cancelled'
    };
    return map[status.toLowerCase()] || status;
  }
}
