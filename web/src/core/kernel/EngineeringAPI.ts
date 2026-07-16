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
import { apiClient } from '../api/ApiClient';

// ── Diagnostic types (matches POST /api/v1/diagnostics response) ─────────────
export interface DiagnosticMarker {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  code: string;
}

export interface DiagnosticsResponse {
  diagnostics: DiagnosticMarker[];
  modules: string[];
  ports: string[];
  definitions: string[];
}

// ── Symbol navigation (GET /api/v1/project/:id/symbols) ──────────────────────
export interface SymbolEntry {
  name: string;
  kind: 'module' | 'port' | 'instance' | 'register' | 'wire';
  filePath: string;
  line: number;
  column: number;
}

// ── Digital Twin session (§3.7) ──────────────────────────────────────────────
export interface DigitalTwinSession {
  sessionId: string;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
}

export interface ToggleInputsResponse {
  sessionId: string;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
}

// ── File operation types (§3.3) ──────────────────────────────────────────────
export interface ProjectFile {
  path: string;
  content: string;
}

export interface FileTreeEntry {
  path: string;
  isDir: boolean;
  size?: number;
}

// ── Build & artifact types (§3.5) ────────────────────────────────────────────
export interface BuildInfo {
  id: string;
  projectId: string;
  pipelineId: string;
  status: string;
  createdAt: string;
  completedAt?: string;
}

export interface ArtifactInfo {
  id: string;
  buildId: string;
  tool: string;
  type: 'log' | 'vcd' | 'bitstream' | 'netlist';
  path: string;
}

// ── Tool availability (GET /api/v1/tools) ────────────────────────────────────
export interface ToolsAvailability {
  iverilog: boolean;
  vvp: boolean;
  yosys: boolean;
  nextpnr: boolean;
  openFPGALoader: boolean;
}

// ── System metrics (GET /api/v1/metrics) ─────────────────────────────────────
export interface KernelMetrics {
  schedulerDepth: number;
  activeWorkers: number;
  activeSessions: number;
  memoryAllocMB: number;
}

export class EngineeringAPI {
  private baseUrl: string = '';

  constructor(baseUrl?: string) {
    if (baseUrl) {
      this.baseUrl = baseUrl;
    } else {
      if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        this.baseUrl = 'http://localhost:8080';
      } else {
        this.baseUrl = 'https://ssvisionlab.onrender.com';
      }
    }
    apiClient.setBaseUrl(this.baseUrl);
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url;
    apiClient.setBaseUrl(url);
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * Universal fetch helper – all HTTP networking goes through here.
   * Maps network failures to a clean offline error message.
   */
  public async request<Req = any, Res = any>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'POST',
    payload?: Req
  ): Promise<Res> {
    try {
      apiClient.setBaseUrl(this.baseUrl);
      switch (method) {
        case 'GET':    return await apiClient.get<Res>(endpoint);
        case 'POST':   return await apiClient.post<Res>(endpoint, payload);
        case 'PUT':    return await apiClient.put<Res>(endpoint, payload);
        case 'DELETE': return await apiClient.delete<Res>(endpoint);
        default: throw new Error(`Unsupported method ${method}`);
      }
    } catch (err: any) {
      console.warn(
        `[EngineeringAPI] Kernel offline / unreachable – ` +
        `${method} ${endpoint}: ${err?.message ?? err}`
      );
      throw new Error(`Engineering Kernel Offline (${err?.message ?? String(err)})`);
    }
  }

  // ── §3.1 Health & Environment ─────────────────────────────────────────────

  /** GET /api/v1/health */
  public async getHealth(): Promise<{ status: string }> {
    return this.request('/api/v1/health', 'GET');
  }

  /** GET /api/v1/tools */
  public async getTools(): Promise<ToolsAvailability> {
    return this.request('/api/v1/tools', 'GET');
  }

  // ── §3.2 Project Management ───────────────────────────────────────────────

  /** GET /api/v1/project/list */
  public async listProjects(): Promise<any[]> {
    try {
      return await this.request<void, any[]>('/api/v1/project/list', 'GET');
    } catch {
      const raw = localStorage.getItem('ssvisionlab_projects');
      if (raw) {
        try {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) return list;
        } catch { /* ignore */ }
      }
      return [];
    }
  }

  /** POST /api/v1/project/create  body: { name, example } */
  public async createProject(name: string, example?: string): Promise<any> {
    try {
      const proj = await this.request<{ name: string; example?: string }, any>(
        '/api/v1/project/create', 'POST', { name, example }
      );
      // Mirror into localStorage for offline fallback
      const raw = localStorage.getItem('ssvisionlab_projects');
      let list: any[] = [];
      try { list = raw ? JSON.parse(raw) : []; } catch { /* ignore */ }
      if (!Array.isArray(list)) list = [];
      list.push(proj);
      localStorage.setItem('ssvisionlab_projects', JSON.stringify(list));
      return proj;
    } catch {
      const id = 'local_' + Math.random().toString(36).substr(2, 9);
      const proj = { id, name };
      const raw = localStorage.getItem('ssvisionlab_projects');
      let list: any[] = [];
      try { list = raw ? JSON.parse(raw) : []; } catch { /* ignore */ }
      if (!Array.isArray(list)) list = [];
      list.push(proj);
      localStorage.setItem('ssvisionlab_projects', JSON.stringify(list));
      return proj;
    }
  }

  /** POST /api/v1/project/open  body: { projectId } */
  public async loadProject(req: LoadProjectRequest): Promise<any> {
    try {
      return await this.request<{ projectId: string }, any>(
        '/api/v1/project/open', 'POST', { projectId: req.projectId }
      );
    } catch (err) {
      const raw = localStorage.getItem(`ssvisionlab_project_${req.projectId}`);
      if (raw) {
        try { return JSON.parse(raw); } catch { /* ignore */ }
      }
      throw err;
    }
  }

  /** POST /api/v1/project/save  body: { projectId, files[] } */
  public async saveProject(req: SaveProjectRequest): Promise<{ success: boolean; projectId: string }> {
    try {
      const proj = req.project;
      const files: ProjectFile[] = proj?.files
        ? Object.values(proj.files).map((f: any) => ({ path: f.path ?? f.name, content: f.content }))
        : [];
      return await this.request<{ projectId: string; files: ProjectFile[] }, { success: boolean; projectId: string }>(
        '/api/v1/project/save', 'POST', { projectId: proj?.id, files }
      );
    } catch {
      const proj = req.project;
      if (proj?.id) {
        localStorage.setItem(`ssvisionlab_project_${proj.id}`, JSON.stringify(proj));
      }
      return { success: true, projectId: proj?.id ?? 'local' };
    }
  }

  /** POST /api/v1/project/:id/rename */
  public async renameProject(projectId: string, name: string): Promise<any> {
    return this.request<{ name: string }, any>(`/api/v1/project/${projectId}/rename`, 'POST', { name });
  }

  /** POST /api/v1/project/:id/clone */
  public async cloneProject(projectId: string, name: string): Promise<any> {
    return this.request<{ name: string }, any>(`/api/v1/project/${projectId}/clone`, 'POST', { name });
  }

  /** DELETE /api/v1/project/:id */
  public async deleteProject(projectId: string): Promise<any> {
    return this.request<void, any>(`/api/v1/project/${projectId}`, 'DELETE');
  }

  /** GET /api/v1/project/:id/builds */
  public async getProjectBuilds(projectId: string): Promise<BuildInfo[]> {
    return this.request<void, BuildInfo[]>(`/api/v1/project/${projectId}/builds`, 'GET');
  }

  // ── §3.3 Workspace File Management ───────────────────────────────────────

  /** GET /api/v1/project/:id/tree */
  public async getFileTree(projectId: string): Promise<FileTreeEntry[]> {
    return this.request<void, FileTreeEntry[]>(`/api/v1/project/${projectId}/tree`, 'GET');
  }

  /** GET /api/v1/project/:id/file?path=... */
  public async getFile(projectId: string, filePath: string): Promise<string> {
    return this.request<void, string>(
      `/api/v1/project/${projectId}/file?path=${encodeURIComponent(filePath)}`, 'GET'
    );
  }

  /** POST /api/v1/project/:id/file  body: { path, content } */
  public async createFile(projectId: string, path: string, content: string): Promise<any> {
    return this.request<ProjectFile, any>(
      `/api/v1/project/${projectId}/file`, 'POST', { path, content }
    );
  }

  /** PUT /api/v1/project/:id/file  body: { path, content } */
  public async updateFile(projectId: string, path: string, content: string): Promise<any> {
    return this.request<ProjectFile, any>(
      `/api/v1/project/${projectId}/file`, 'PUT', { path, content }
    );
  }

  /** DELETE /api/v1/project/:id/file?path=... */
  public async deleteFile(projectId: string, filePath: string): Promise<any> {
    return this.request<void, any>(
      `/api/v1/project/${projectId}/file?path=${encodeURIComponent(filePath)}`, 'DELETE'
    );
  }

  // ── §3.4 Diagnostics & Symbol Navigation ─────────────────────────────────

  /** POST /api/v1/diagnostics */
  public async getDiagnostics(
    projectId: string,
    filePath: string,
    content: string
  ): Promise<DiagnosticsResponse> {
    return this.request<{ projectId: string; filePath: string; content: string }, DiagnosticsResponse>(
      '/api/v1/diagnostics', 'POST', { projectId, filePath, content }
    );
  }

  /** GET /api/v1/project/:id/symbols */
  public async getSymbols(
    projectId: string,
    opts?: { filePath?: string; line?: number; column?: number; name?: string }
  ): Promise<SymbolEntry[]> {
    const params = new URLSearchParams();
    if (opts?.filePath) params.set('filePath', opts.filePath);
    if (opts?.line !== undefined) params.set('line', String(opts.line));
    if (opts?.column !== undefined) params.set('column', String(opts.column));
    if (opts?.name) params.set('name', opts.name);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<void, SymbolEntry[]>(`/api/v1/project/${projectId}/symbols${qs}`, 'GET');
  }

  // ── §3.5 Build & Artifact Management ─────────────────────────────────────

  /** GET /api/v1/build/:id */
  public async getBuild(buildId: string): Promise<BuildInfo> {
    return this.request<void, BuildInfo>(`/api/v1/build/${buildId}`, 'GET');
  }

  /** GET /api/v1/build/:id/artifacts */
  public async getBuildArtifacts(buildId: string): Promise<ArtifactInfo[]> {
    return this.request<void, ArtifactInfo[]>(`/api/v1/build/${buildId}/artifacts`, 'GET');
  }

  /** GET /api/v1/artifact/:id/download */
  public async downloadArtifact(artifactId: string): Promise<Blob> {
    // Raw fetch for binary download (not routed through apiClient json helper)
    const url = `${this.baseUrl}/api/v1/artifact/${artifactId}/download`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed: ${res.statusText}`);
    return res.blob();
  }

  /** GET /api/v1/waveform/:buildId  with optional signal/time filters */
  public async requestWaveform(req: RequestWaveformRequest): Promise<any> {
    return this.request<void, any>(`/api/v1/waveform/${req.jobId}`, 'GET');
  }

  // ── §3.6 Job Management ───────────────────────────────────────────────────

  /** GET /api/v1/job/:id */
  public async getJobStatus(jobId: string): Promise<EngineeringJobResponse> {
    const raw = await this.request<void, any>(`/api/v1/job/${jobId}`, 'GET');

    const statusMap: Record<string, string> = {
      queued: 'Queued', running: 'Running', completed: 'Completed',
      failed: 'Failed', cancelled: 'Cancelled'
    };

    // Extract logs – prefer explicit logs array, then decode base64 artifact logs
    let logsArray: any[] = raw.logs ?? [];
    if (logsArray.length === 0 && Array.isArray(raw.artifacts)) {
      for (const art of raw.artifacts) {
        if (art.type === 'log' && art.content) {
          try {
            const decoded = atob(art.content);
            logsArray = decoded.split('\n').filter(Boolean).map((line: string) => ({
              timestamp: new Date().toLocaleTimeString(),
              text: line,
              type: line.toLowerCase().includes('error') ? 'error'
                  : line.toLowerCase().includes('warning') ? 'warning' : 'info'
            }));
          } catch {
            logsArray = [{ timestamp: new Date().toLocaleTimeString(), text: art.content, type: 'info' }];
          }
          break;
        }
      }
    }

    return {
      jobId:    raw.id ?? raw.jobId ?? jobId,
      progress: raw.progress ?? 0,
      status:   (statusMap[(raw.status ?? '').toLowerCase()] ?? raw.status ?? 'Queued') as any,
      logs:     logsArray,
      result:   raw.result,
      error:    raw.error
    };
  }

  /** POST /api/v1/job/:id/cancel */
  public async cancelJob(jobId: string): Promise<any> {
    return this.request<void, any>(`/api/v1/job/${jobId}/cancel`, 'POST');
  }

  // ── §3.7 Digital Twin Session ─────────────────────────────────────────────

  /** POST /api/v1/session/create  body: { projectId } */
  public async createSession(projectId: string): Promise<DigitalTwinSession> {
    return this.request<{ projectId: string }, DigitalTwinSession>(
      '/api/v1/session/create', 'POST', { projectId }
    );
  }

  /** POST /api/v1/session/:id/toggle-inputs  body: { inputs } */
  public async toggleInputs(
    sessionId: string,
    inputs: Record<string, number>
  ): Promise<ToggleInputsResponse> {
    return this.request<{ inputs: Record<string, number> }, ToggleInputsResponse>(
      `/api/v1/session/${sessionId}/toggle-inputs`, 'POST', { inputs }
    );
  }

  /** POST /api/v1/session/:id/keep-alive */
  public async keepAlive(sessionId: string): Promise<void> {
    await this.request<void, void>(`/api/v1/session/${sessionId}/keep-alive`, 'POST');
  }

  /** DELETE /api/v1/session/:id */
  public async destroySession(sessionId: string): Promise<void> {
    await this.request<void, void>(`/api/v1/session/${sessionId}`, 'DELETE');
  }

  // ── §3.8 Engineering Actions (trigger pipelines) ──────────────────────────

  /** POST /api/v1/compile */
  public async compileRTL(req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> {
    const projectFiles = Object.values(req.project.files ?? {}).map((f: any) => ({
      path: f.path ?? f.name,
      content: f.content
    }));
    const topModule = req.project.topModule || (req.project.name?.replace(/[^a-zA-Z0-9_]/g, '_') ?? 'top');
    return this.request<any, EngineeringJobResponse<CompileRTLResult>>(
      '/api/v1/compile', 'POST',
      { projectId: req.project.id, files: projectFiles, topModule }
    );
  }

  /** POST /api/v1/simulate */
  public async simulateRTL(req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> {
    const projectFiles = Object.values(req.project.files ?? {}).map((f: any) => ({
      path: f.path ?? f.name,
      content: f.content
    }));
    const topModule = req.project.topModule || (req.project.name?.replace(/[^a-zA-Z0-9_]/g, '_') ?? 'top');
    return this.request<any, EngineeringJobResponse<SimulateRTLResult>>(
      '/api/v1/simulate', 'POST',
      { projectId: req.project.id, files: projectFiles, topModule }
    );
  }

  /** POST /api/v1/synthesize (delegates from fpgaService in kernel) */
  public async synthesize(payload: {
    projectId: string;
    files: ProjectFile[];
    topModule: string;
  }): Promise<any> {
    return this.request<typeof payload, any>('/api/v1/synthesize', 'POST', payload);
  }

  /** POST /api/v1/place-route */
  public async placeRoute(payload: { projectId: string; netlistPath: string }): Promise<any> {
    return this.request<typeof payload, any>('/api/v1/place-route', 'POST', payload);
  }

  /** POST /api/v1/program  body: { boardId, bitstreamId } */
  public async programBoard(
    req: ProgramBoardRequest
  ): Promise<EngineeringJobResponse<ProgrammingResult>> {
    const projectFiles = Object.values(req.project?.files ?? {}).map((f: any) => ({
      path: f.path ?? f.name,
      content: f.content
    }));
    return this.request<any, EngineeringJobResponse<ProgrammingResult>>(
      '/api/v1/program', 'POST',
      { projectId: req.project?.id, boardId: req.boardId, files: projectFiles }
    );
  }

  // ── Legacy run-logic (kept for embedded Logic Simulation workspace) ────────

  public async runLogic(req: RunLogicRequest): Promise<EngineeringJobResponse<any>> {
    return this.request<RunLogicRequest, EngineeringJobResponse<any>>(
      '/api/v1/compile', 'POST', req
    );
  }

  // ── Embedded firmware pipeline (non-v1, kept for EmbeddedPlatformIDE) ─────

  public async compileFirmware(req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> {
    return this.request<CompileFirmwareRequest, EngineeringJobResponse<EmbeddedBuildResult>>(
      '/api/compile-firmware', 'POST', req
    );
  }

  public async flashFirmware(req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> {
    return this.request<FlashFirmwareRequest, EngineeringJobResponse<EmbeddedFlashResult>>(
      '/api/flash-firmware', 'POST', req
    );
  }

  // ── §3.9 Metrics & Extensibility ─────────────────────────────────────────

  /** GET /api/v1/metrics */
  public async getMetrics(): Promise<KernelMetrics> {
    return this.request<void, KernelMetrics>('/api/v1/metrics', 'GET');
  }

  /** GET /api/v1/plugins/boards */
  public async getBoards(): Promise<any[]> {
    return this.request<void, any[]>('/api/v1/plugins/boards', 'GET');
  }

  /** GET /api/v1/plugins/toolchains */
  public async getToolchains(): Promise<any[]> {
    return this.request<void, any[]>('/api/v1/plugins/toolchains', 'GET');
  }
}
