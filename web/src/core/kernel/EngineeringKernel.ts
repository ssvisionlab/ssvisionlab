import { EngineeringAPI } from './EngineeringAPI';
import { googleDriveProjects } from '../services/GoogleDriveProjects';
import { EngineeringSocket } from './EngineeringSocket';
import { KernelEvents, KernelEventName, KernelEventListener } from './KernelEvents';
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
  SynthesisResult,
  PNRResult,
  ProgrammingResult,
  EmbeddedBuildResult,
  EmbeddedFlashResult
} from './ResponseTypes';
import {
  DiagnosticsResponse,
  SymbolEntry,
  DigitalTwinSession,
  ToggleInputsResponse,
  FileTreeEntry,
  ProjectFile,
  BuildInfo,
  ArtifactInfo,
  ToolsAvailability,
  KernelMetrics
} from './EngineeringAPI';

export class EngineeringKernel {
  private static instance: EngineeringKernel | null = null;

  public readonly api: EngineeringAPI;
  public readonly socket: EngineeringSocket;
  public readonly events: KernelEvents;

  // ── Simulation (iverilog / vvp) ──────────────────────────────────────────
  public readonly simulationService = {
    simulateRTL: async (req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> => {
      return this.api.simulateRTL(req);
    },
    runLogic: async (req: RunLogicRequest): Promise<any> => {
      return this.api.runLogic(req);
    },
    requestWaveform: async (req: RequestWaveformRequest): Promise<any> => {
      return this.api.requestWaveform(req);
    }
  };

  // ── Compile (iverilog lint) ───────────────────────────────────────────────
  public readonly compileService = {
    compileRTL: async (req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> => {
      return this.api.compileRTL(req);
    },
    compileFirmware: async (req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> => {
      return this.api.compileFirmware(req);
    }
  };

  // ── FPGA toolchain (synthesize, PnR, program) ────────────────────────────
  public readonly fpgaService = {
    compileRTL: async (req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> => {
      return this.api.compileRTL(req);
    },
    simulateRTL: async (req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> => {
      return this.api.simulateRTL(req);
    },
    synthesize: async (project: any): Promise<EngineeringJobResponse<SynthesisResult>> => {
      const files: ProjectFile[] = Object.values(project.files ?? {}).map((f: any) => ({
        path: f.path ?? f.name,
        content: f.content
      }));
      const res = await this.api.synthesize({
        projectId: project.id,
        files,
        topModule: project.topModule ?? 'top'
      });
      if (res?.status) {
        const map: Record<string, string> = {
          queued: 'Queued', running: 'Running', completed: 'Completed',
          failed: 'Failed', cancelled: 'Cancelled'
        };
        res.status = (map[res.status.toLowerCase()] ?? res.status) as any;
      }
      return res;
    },
    placeAndRoute: async (project: any): Promise<EngineeringJobResponse<PNRResult>> => {
      const res = await this.api.placeRoute({
        projectId: project.id,
        netlistPath: 'netlist.json'
      });
      if (res?.status) {
        const map: Record<string, string> = {
          queued: 'Queued', running: 'Running', completed: 'Completed',
          failed: 'Failed', cancelled: 'Cancelled'
        };
        res.status = (map[res.status.toLowerCase()] ?? res.status) as any;
      }
      return res;
    },
    programBoard: async (req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> => {
      return this.api.programBoard(req);
    }
  };

  // ── Embedded firmware pipeline ────────────────────────────────────────────
  public readonly embeddedService = {
    compileFirmware: async (req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> => {
      return this.api.compileFirmware(req);
    },
    flashFirmware: async (req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> => {
      return this.api.flashFirmware(req);
    },
    erase: async (project: any, device: any, programmer: any): Promise<EngineeringJobResponse<any>> => {
      return this.api.request<any, EngineeringJobResponse<any>>(
        '/api/embedded/erase', 'POST', { project, device, programmer }
      );
    },
    reset: async (project: any, device: any, programmer: any): Promise<EngineeringJobResponse<any>> => {
      return this.api.request<any, EngineeringJobResponse<any>>(
        '/api/embedded/reset', 'POST', { project, device, programmer }
      );
    }
  };

  // ── Waveform service ─────────────────────────────────────────────────────
  public readonly waveformService = {
    requestWaveform: async (req: RequestWaveformRequest): Promise<any> => {
      return this.api.requestWaveform(req);
    }
  };

  // ── Project & file management ─────────────────────────────────────────────
  public readonly projectService = {
    listProjects: async (): Promise<any[]> => {
      return this.api.listProjects();
    },
    createProject: async (name: string, example?: string): Promise<any> => {
      return this.api.createProject(name, example);
    },
    loadProject: async (req: LoadProjectRequest): Promise<any> => {
      return this.api.loadProject(req);
    },
    saveProject: async (req: SaveProjectRequest): Promise<{ success: boolean; projectId: string }> => {
      if (req.project && googleDriveProjects.isDriveProject(req.project.id)) {
        await googleDriveProjects.save(req.project);
      }
      return this.api.saveProject(req);
    },
    renameProject: async (projectId: string, name: string): Promise<any> => {
      return this.api.renameProject(projectId, name);
    },
    cloneProject: async (projectId: string, name: string): Promise<any> => {
      return this.api.cloneProject(projectId, name);
    },
    deleteProject: async (projectId: string): Promise<any> => {
      return this.api.deleteProject(projectId);
    },
    getProjectBuilds: async (projectId: string): Promise<BuildInfo[]> => {
      return this.api.getProjectBuilds(projectId);
    }
  };

  // ── Workspace file CRUD ───────────────────────────────────────────────────
  public readonly fileService = {
    getFileTree: async (projectId: string): Promise<FileTreeEntry[]> => {
      return this.api.getFileTree(projectId);
    },
    getFile: async (projectId: string, filePath: string): Promise<string> => {
      return this.api.getFile(projectId, filePath);
    },
    createFile: async (projectId: string, path: string, content: string): Promise<any> => {
      return this.api.createFile(projectId, path, content);
    },
    updateFile: async (projectId: string, path: string, content: string): Promise<any> => {
      return this.api.updateFile(projectId, path, content);
    },
    deleteFile: async (projectId: string, filePath: string): Promise<any> => {
      return this.api.deleteFile(projectId, filePath);
    }
  };

  // ── Diagnostics & LSP-style features ─────────────────────────────────────
  public readonly diagnosticsService = {
    getDiagnostics: async (
      projectId: string,
      filePath: string,
      content: string
    ): Promise<DiagnosticsResponse> => {
      return this.api.getDiagnostics(projectId, filePath, content);
    },
    getSymbols: async (
      projectId: string,
      opts?: { filePath?: string; line?: number; column?: number; name?: string }
    ): Promise<SymbolEntry[]> => {
      return this.api.getSymbols(projectId, opts);
    }
  };

  // ── Build & artifact queries ──────────────────────────────────────────────
  public readonly buildService = {
    getBuild: async (buildId: string): Promise<BuildInfo> => {
      return this.api.getBuild(buildId);
    },
    getBuildArtifacts: async (buildId: string): Promise<ArtifactInfo[]> => {
      return this.api.getBuildArtifacts(buildId);
    },
    downloadArtifact: async (artifactId: string): Promise<Blob> => {
      return this.api.downloadArtifact(artifactId);
    }
  };

  // ── Digital Twin interactive sessions ────────────────────────────────────
  public readonly digitalTwinService = {
    createSession: async (projectId: string): Promise<DigitalTwinSession> => {
      return this.api.createSession(projectId);
    },
    toggleInputs: async (
      sessionId: string,
      inputs: Record<string, number>
    ): Promise<ToggleInputsResponse> => {
      return this.api.toggleInputs(sessionId, inputs);
    },
    keepAlive: async (sessionId: string): Promise<void> => {
      return this.api.keepAlive(sessionId);
    },
    destroySession: async (sessionId: string): Promise<void> => {
      return this.api.destroySession(sessionId);
    }
  };

  // ── Board programmer ─────────────────────────────────────────────────────
  public readonly boardProgrammerService = {
    programBoard: async (req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> => {
      return this.api.programBoard(req);
    },
    flashFirmware: async (req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> => {
      return this.api.flashFirmware(req);
    }
  };

  // ── Health, tools, metrics ────────────────────────────────────────────────
  public readonly systemService = {
    getHealth: async (): Promise<{ status: string }> => {
      return this.api.getHealth();
    },
    getTools: async (): Promise<ToolsAvailability> => {
      return this.api.getTools();
    },
    getMetrics: async (): Promise<KernelMetrics> => {
      return this.api.getMetrics();
    },
    getBoards: async (): Promise<any[]> => {
      return this.api.getBoards();
    },
    cancelJob: async (jobId: string): Promise<any> => {
      return this.api.cancelJob(jobId);
    }
  };

  // ── Singleton wiring ─────────────────────────────────────────────────────
  private constructor() {
    this.events = new KernelEvents();
    this.api = new EngineeringAPI();
    this.socket = new EngineeringSocket(this.events);
  }

  public static getInstance(): EngineeringKernel {
    if (!EngineeringKernel.instance) {
      EngineeringKernel.instance = new EngineeringKernel();
    }
    return EngineeringKernel.instance;
  }

  public async connect(projectId?: string): Promise<void> {
    try {
      await this.socket.connect(projectId ? this.api.resolveProjectId(projectId) : undefined);
    } catch (err) {
      console.warn('[EngineeringKernel] WebSocket unavailable – falling back to REST polling.', err);
    }
  }

  public disconnect(): void {
    this.socket.disconnect();
  }

  public isConnected(): boolean {
    return this.socket.isConnected();
  }

  public send(event: string, data: any): void {
    this.socket.send(event, data);
  }

  public async request<Req = any, Res = any>(endpoint: string, payload?: Req): Promise<Res> {
    return this.api.request<Req, Res>(endpoint, 'POST', payload);
  }

  public subscribe<T = any>(event: KernelEventName, callback: KernelEventListener<T>): void {
    this.events.subscribe<T>(event, callback);
  }

  public unsubscribe<T = any>(event: KernelEventName, callback: KernelEventListener<T>): void {
    this.events.unsubscribe<T>(event, callback);
  }
}
