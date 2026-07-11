import { EngineeringAPI } from './EngineeringAPI';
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

export class EngineeringKernel {
  private static instance: EngineeringKernel | null = null;

  public readonly api: EngineeringAPI;
  public readonly socket: EngineeringSocket;
  public readonly events: KernelEvents;

  // --- SERVICE GROUPS ---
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

  public readonly compileService = {
    compileRTL: async (req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> => {
      return this.api.compileRTL(req);
    },
    compileFirmware: async (req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> => {
      return this.api.compileFirmware(req);
    }
  };

  public readonly fpgaService = {
    compileRTL: async (req: CompileRTLRequest): Promise<EngineeringJobResponse<CompileRTLResult>> => {
      return this.api.compileRTL(req);
    },
    simulateRTL: async (req: SimulateRTLRequest): Promise<EngineeringJobResponse<SimulateRTLResult>> => {
      return this.api.simulateRTL(req);
    },
    synthesize: async (project: any): Promise<EngineeringJobResponse<SynthesisResult>> => {
      const projectFiles = Object.values(project.files).map((f: any) => ({
        path: f.path || f.name,
        content: f.content
      }));
      const payload = {
        projectId: project.id,
        files: projectFiles,
        topModule: 'top'
      };
      const res = await this.api.request<any, any>('/api/v1/synthesize', 'POST', payload);
      // Map status
      if (res && res.status) {
        const map: Record<string, string> = {
          'queued': 'Queued',
          'running': 'Running',
          'completed': 'Completed',
          'failed': 'Failed',
          'cancelled': 'Cancelled'
        };
        res.status = map[res.status.toLowerCase()] || res.status;
      }
      return res;
    },
    placeAndRoute: async (project: any): Promise<EngineeringJobResponse<PNRResult>> => {
      const payload = {
        projectId: project.id,
        netlistPath: 'netlist.json'
      };
      const res = await this.api.request<any, any>('/api/v1/place-route', 'POST', payload);
      // Map status
      if (res && res.status) {
        const map: Record<string, string> = {
          'queued': 'Queued',
          'running': 'Running',
          'completed': 'Completed',
          'failed': 'Failed',
          'cancelled': 'Cancelled'
        };
        res.status = map[res.status.toLowerCase()] || res.status;
      }
      return res;
    },
    programBoard: async (req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> => {
      return this.api.programBoard(req);
    }
  };

  public readonly embeddedService = {
    compileFirmware: async (req: CompileFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedBuildResult>> => {
      return this.api.compileFirmware(req);
    },
    flashFirmware: async (req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> => {
      return this.api.flashFirmware(req);
    },
    erase: async (project: any, device: any, programmer: any): Promise<EngineeringJobResponse<any>> => {
      return this.api.request<any, EngineeringJobResponse<any>>('/api/embedded/erase', 'POST', { project, device, programmer });
    },
    reset: async (project: any, device: any, programmer: any): Promise<EngineeringJobResponse<any>> => {
      return this.api.request<any, EngineeringJobResponse<any>>('/api/embedded/reset', 'POST', { project, device, programmer });
    }
  };

  public readonly waveformService = {
    requestWaveform: async (req: RequestWaveformRequest): Promise<any> => {
      return this.api.requestWaveform(req);
    }
  };

  public readonly projectService = {
    loadProject: async (req: LoadProjectRequest): Promise<any> => {
      return this.api.loadProject(req);
    },
    saveProject: async (req: SaveProjectRequest): Promise<{ success: boolean; projectId: string }> => {
      return this.api.saveProject(req);
    }
  };

  public readonly boardProgrammerService = {
    programBoard: async (req: ProgramBoardRequest): Promise<EngineeringJobResponse<ProgrammingResult>> => {
      return this.api.programBoard(req);
    },
    flashFirmware: async (req: FlashFirmwareRequest): Promise<EngineeringJobResponse<EmbeddedFlashResult>> => {
      return this.api.flashFirmware(req);
    }
  };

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

  public async connect(): Promise<void> {
    try {
      await this.socket.connect();
    } catch (err) {
      console.warn('Could not establish initial WebSocket connection, falling back to REST APIs.', err);
      // Don't crash here; let HTTP fallbacks handle it or show toast later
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
