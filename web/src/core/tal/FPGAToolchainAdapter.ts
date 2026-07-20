import { FPGAProject, ConsoleLogEntry, WaveformSignal, ResourceMetrics, HDLFile } from '../../ui/panels/FPGAPlatform/types';
import { EngineeringKernel } from '../kernel/EngineeringKernel';
import { VCDParser } from './vcdParser';
import { ProjectManager } from './ProjectManager';
import { logAudit } from '../syncAudit';
import { apiClient } from '../api/ApiClient';


export interface CompilationResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  errors: ConsoleLogEntry[];
  diagnostics?: any[];
  behavioralRTL?: string;
  netlist?: string;
  rtlGraph?: string;
}

export interface SimulationResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  vcdContent: string;
  signals: WaveformSignal[];
  behavioralRTL?: string;
  netlist?: string;
  rtlGraph?: string;
}

export interface SynthesisResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  metrics: ResourceMetrics;
  behavioralRTL?: string;
  netlist?: string;
  rtlGraph?: string;
}

export interface PNRResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  metrics: ResourceMetrics;
}

export interface ProgrammingResult {
  success: boolean;
  logs: ConsoleLogEntry[];
}

/**
 * IFPGAToolchainAdapter specifies the unified compiler abstraction contract (Part 5 TAL).
 * It insulates the frontend views from compiler-specific CLIs (iverilog, yosys, nextpnr, etc.).
 */
export interface IFPGAToolchainAdapter {
  compile(project: FPGAProject): Promise<CompilationResult>;
  simulate(project: FPGAProject): Promise<SimulationResult>;
  synthesize(project: FPGAProject): Promise<SynthesisResult>;
  placeAndRoute(project: FPGAProject): Promise<PNRResult>;
  program(project: FPGAProject, progressCallback: (progress: number) => void): Promise<ProgrammingResult>;
}

// ── Internal types ─────────────────────────────────────────────────────────
interface VerilogParsed {
  moduleName: string;
  inputs: Array<{ name: string; width: number }>;
  outputs: Array<{ name: string; width: number; isReg: boolean }>;
  regs: Array<{ name: string; width: number }>;
  wires: Array<{ name: string; width: number }>;
  alwaysBlock: {
    trigger: string;
    resetVar: string;
    resetValAssignments: Array<{ lhs: string; rhs: string }>;
    elseAssignments: Array<{ lhs: string; rhs: string }>;
  } | null;
  assignStatements: Array<{ lhs: string; rhs: string }>;
  errors: string[];
  warnings: string[];
}

function makeLog(text: string, type: 'info' | 'warning' | 'error' | 'success' = 'info'): ConsoleLogEntry {
  return { timestamp: new Date().toLocaleTimeString(), text, type };
}

/**
 * Normalises the raw backend job envelope into a stable shape.
 * The backend returns { id, status, pipelineId, projectId, artifacts?, logs? }.
 * We surface id as jobId so pollers can use res.jobId consistently.
 */
function normaliseJobEnvelope(raw: any, fallbackId = ''): {
  jobId: string;
  status: 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';
  progress: number;
  logs: ConsoleLogEntry[];
  artifacts: any[];
  result?: any;
} {
  const statusMap: Record<string, string> = {
    queued: 'Queued', running: 'Running', completed: 'Completed',
    failed: 'Failed', cancelled: 'Cancelled',
  };

  const jobId: string = raw.id ?? raw.jobId ?? fallbackId;
  const status = (statusMap[(raw.status ?? '').toLowerCase()] ?? raw.status ?? 'Queued') as any;
  const artifacts: any[] = raw.artifacts ?? [];

  // Decode base64 log artifacts
  let logs: ConsoleLogEntry[] = raw.logs ?? [];
  if (logs.length === 0 && artifacts.length > 0) {
    for (const art of artifacts) {
      if (art.type === 'log' && art.content) {
        try {
          const decoded = atob(art.content);
          logs = decoded.split('\n')
            .filter(Boolean)
            .map(line => makeLog(line, line.toLowerCase().includes('error') ? 'error' : line.toLowerCase().includes('warning') ? 'warning' : 'info'));
        } catch {
          logs = [makeLog(art.content, 'info')];
        }
        break;
      }
    }
  }

  return { jobId, status, progress: raw.progress ?? 0, logs, artifacts, result: raw.result };
}

export class FPGAToolchainAdapter implements IFPGAToolchainAdapter {

  // ── Phase 1a: Upload ALL files (compile/simulate need testbench too) ───────
  public async syncFilesToBackend(project: FPGAProject): Promise<void> {
    ProjectManager.getInstance().setProject(project);
    const model = ProjectManager.getInstance().getProjectModel();
    const files = model 
      ? [...model.hdlFiles, ...model.testbenches, ...model.constraints] as any[] as HDLFile[]
      : Object.values(project.files ?? {});
    await this._uploadFiles(project, files);
  }



  // ── Shared upload helper ────────────────────────────────────────────────────
  private async _uploadFiles(project: FPGAProject, files: HDLFile[]): Promise<void> {
    const kernel = EngineeringKernel.getInstance();
    for (const file of files) {
      const backendPath = file.path;
      logAudit('Stage 5: Backend File API', backendPath, file.content, `Project ID: ${project.id}`);
      try {
        await kernel.fileService.createFile(project.id, backendPath, file.content);
      } catch {
        try {
          await kernel.fileService.updateFile(project.id, backendPath, file.content);
        } catch (e) {
          console.warn(`[FPGAToolchain] Could not sync file ${backendPath}:`, e);
        }
      }
    }
  }

  // ── Phase 2: Ensure a server-side project exists (create if needed) ─────
  // Module-level cache: localId → serverId (persists across compile/simulate/synthesize calls)
  private static readonly _serverIdCache = new Map<string, string>();

  public async ensureProject(project: FPGAProject): Promise<string> {
    const kernel = EngineeringKernel.getInstance();
    const localId = project.id;

    // Return from cache if we already mapped this local ID to a server ID
    const cached = FPGAToolchainAdapter._serverIdCache.get(localId);
    if (cached) {
      try {
        await kernel.projectService.loadProject({ projectId: cached });
        return cached;
      } catch (e: any) {
        if (e && e.message && e.message.includes('project not found or inactive in session')) {
          console.warn('[FPGAToolchain] Cached server project was lost on server. Clearing cache mapping.', cached);
          FPGAToolchainAdapter._serverIdCache.delete(localId);
        } else {
          return cached;
        }
      }
    }

    // If the ID looks like a local placeholder, create a real project on the server
    if (localId && (localId.startsWith('fpga_') || localId.startsWith('local_') || localId === 'ssvisionlab_default')) {
      try {
        const serverProj = await kernel.projectService.createProject(project.name);
        const serverId = serverProj.id as string;
        // Cache the mapping so all subsequent pipeline steps use the same server project
        FPGAToolchainAdapter._serverIdCache.set(localId, serverId);
        apiClient.registerProjectId(localId, serverId);
        return serverId;
      } catch {
        // Offline fallback — use the local id and hope for the best
        return localId;
      }
    }
    return localId;
  }


  // ── Get top module name from project files ──────────────────────────────
  private getTopModule(project: FPGAProject): string {
    ProjectManager.getInstance().setProject(project);
    const model = ProjectManager.getInstance().getProjectModel();
    if (model && model.topModule) {
      return model.topModule;
    }
    // Priority 1: find a non-testbench .v file and extract the first 'module <name>' from it
    const sources = model ? model.hdlFiles : Object.values(project.files ?? {}).filter(f => {
      const isVerilog = f.path.endsWith('.v') || f.path.endsWith('.sv') || f.language === 'verilog';
      if (!isVerilog) return false;
      const isTb = f.isTestbench || f.path.includes('tb_') || f.path.includes('_tb') || f.content.includes('$dumpvars') || f.content.includes('$dumpfile');
      return !isTb;
    });
    for (const file of sources) {
      const match = file.content.match(/\bmodule\s+(\w+)/);
      if (match) return match[1];
    }
    // Priority 2: project name sanitized
    const sanitized = (project.name || 'top').replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z_]/, '_');
    return sanitized || 'top';
  }

  // ── Polling helper (uses stable jobId, extracted from normalised envelope)
  private async pollJob(jobId: string, onProgress?: (p: number) => void): Promise<ReturnType<typeof normaliseJobEnvelope>> {
    const kernel = EngineeringKernel.getInstance();
    const startTime = Date.now();
    const timeout = 120_000; // 2 minutes

    while (Date.now() - startTime < timeout) {
      const raw = await kernel.api.getJobStatus(jobId);
      const norm = normaliseJobEnvelope(raw, jobId);
      if (onProgress) onProgress(norm.progress);
      if (norm.status === 'Completed' || norm.status === 'Failed' || norm.status === 'Cancelled') {
        return norm;
      }
      await new Promise(r => setTimeout(r, 800));
    }
    throw new Error('Job timed out waiting for backend');
  }

  // ── Verilog Parser (local offline checks) ──────────────────────────────
  public parseVerilogCode(code: string): VerilogParsed {
    const result: VerilogParsed = {
      moduleName: '', inputs: [], outputs: [], regs: [], wires: [],
      alwaysBlock: null, assignStatements: [], errors: [], warnings: []
    };

    const cleanCode = code.replace(/\/\/.*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const lines = code.split('\n');
    let moduleCount = 0, endmoduleCount = 0, parenCount = 0, bracketCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('//') || !line) continue;
      const mM = line.match(/\bmodule\b/g); if (mM) moduleCount += mM.length;
      const eM = line.match(/\bendmodule\b/g); if (eM) endmoduleCount += eM.length;
      for (const char of line) {
        if (char === '(') parenCount++;
        if (char === ')') parenCount--;
        if (char === '[') bracketCount++;
        if (char === ']') bracketCount--;
      }
    }

    if (moduleCount === 0) result.errors.push('hdl/top.v: error: no module declaration found.');
    if (moduleCount !== endmoduleCount) result.errors.push('hdl/top.v: error: unbalanced module/endmodule.');
    if (parenCount !== 0) result.errors.push('hdl/top.v: error: unbalanced parentheses.');
    if (bracketCount !== 0) result.errors.push('hdl/top.v: error: unbalanced brackets.');

    const parseWidth = (w: string | undefined): number => {
      if (!w) return 1;
      const m = w.match(/\[(\d+)\s*:\s*(\d+)\]/);
      return m ? Math.abs(parseInt(m[1]) - parseInt(m[2])) + 1 : 1;
    };

    const moduleMatch = cleanCode.match(/\bmodule\s+(\w+)/);
    if (moduleMatch) result.moduleName = moduleMatch[1];

    let match: RegExpExecArray | null;

    const inputRegex = /\binput\s+(?:wire\s+)?(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = inputRegex.exec(cleanCode)) !== null) {
      if (!result.inputs.some(i => i.name === match![2])) {
        result.inputs.push({ name: match[2], width: parseWidth(match[1]) });
      }
    }

    const outputRegex = /\boutput\s+(reg\s+)?(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = outputRegex.exec(cleanCode)) !== null) {
      if (!result.outputs.some(o => o.name === match![3])) {
        result.outputs.push({ name: match[3], width: parseWidth(match[2]), isReg: !!match[1] });
      }
    }

    const regRegex = /\breg\s+(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = regRegex.exec(cleanCode)) !== null) {
      if (!result.inputs.some(i => i.name === match![2]) && !result.regs.some(r => r.name === match![2])) {
        result.regs.push({ name: match[2], width: parseWidth(match[1]) });
      }
    }

    const wireRegex = /\bwire\s+(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = wireRegex.exec(cleanCode)) !== null) {
      if (!result.inputs.some(i => i.name === match![2]) && !result.outputs.some(o => o.name === match![2]) && !result.wires.some(w => w.name === match![2])) {
        result.wires.push({ name: match[2], width: parseWidth(match[1]) });
      }
    }

    const assignRegex = /\bassign\s+(\w+(?:\s*\[\s*\d+\s*\])?)\s*=\s*([^;]+);/g;
    while ((match = assignRegex.exec(cleanCode)) !== null) {
      result.assignStatements.push({ lhs: match[1].trim(), rhs: match[2].trim() });
    }

    return result;
  }

  
  private async fetchBuildLogs(projectId: string): Promise<{ logs: any[], artifacts: any[] }> {
    const kernel = EngineeringKernel.getInstance();
    let logsArray: any[] = [];
    let artifacts: any[] = [];
    try {
      const builds = await kernel.api.request<void, any[]>(`/api/v1/project/${projectId}/builds`, 'GET');
      if (builds && builds.length > 0) {
        builds.sort((a: any, b: any) => b.buildNumber - a.buildNumber);
        const latestBuild = builds[0];
        artifacts = await kernel.api.getBuildArtifacts(latestBuild.id);
        
        for (const art of artifacts) {
          if (art.type === 'log') {
            try {
              const blob = await kernel.api.downloadArtifact(art.id);
              const text = await blob.text();
              const lines = text.split('\n').filter(Boolean).map((line: string) => ({
                timestamp: new Date().toLocaleTimeString(),
                text: line,
                type: line.toLowerCase().includes('error') ? 'error'
                    : line.toLowerCase().includes('warning') ? 'warning' : 'info'
              }));
              logsArray.push(...lines);
            } catch (e) {
              console.warn(`[FPGAToolchain] Failed to download log artifact ${art.id}`, e);
            }
          }
        }
      }
    } catch (e) {
      console.warn('[FPGAToolchain] Failed to fetch build logs:', e);
    }
    return { logs: logsArray, artifacts };
  }

  // ── compile ─────────────────────────────────────────────────────────────
  public async compile(project: FPGAProject): Promise<CompilationResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      await this.syncFilesToBackend({ ...project, id: projectId });

      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/compile', 'POST', { projectId, topModule });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for compile');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      let behavioralRTL = '';
      let netlist = '';
      let rtlGraph = '';

      
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download compile artifacts:', e);
      }

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Compilation succeeded.' : 'Compilation failed.', success ? 'success' : 'error')],
        errors: success ? [] : res.logs.filter((l: any) => l.type === 'error'),
        diagnostics: [],
        behavioralRTL,
        netlist,
        rtlGraph
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [makeLog(`Compile Error: ${err.message}`, 'error')],
        errors: [makeLog(err.message, 'error')]
      };
    }
  }

  // ── simulate ─────────────────────────────────────────────────────────────
  public async simulate(project: FPGAProject): Promise<SimulationResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      await this.syncFilesToBackend({ ...project, id: projectId });

      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/simulate', 'POST', { projectId, topModule });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for simulate');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      // Extract VCD content and schematic artifacts from build artifacts of the latest project build
      let vcdContent = '';
      let behavioralRTL = '';
      let netlist = '';
      let rtlGraph = '';
      
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const vcdArtifact = artifacts.find(a => (a.type as string) === 'waveform' || (a.type as string) === 'vcd' || a.path.endsWith('.vcd'));
        if (vcdArtifact) {
          const blob = await kernel.api.downloadArtifact(vcdArtifact.id);
          vcdContent = await blob.text();
        }
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download simulate artifacts:', e);
      }

      if (!vcdContent && res.artifacts) {
        for (const art of res.artifacts) {
          if (art.type === 'vcd' && art.content) {
            try { vcdContent = atob(art.content); } catch { vcdContent = art.content; }
            break;
          }
        }
      }

      const signals = vcdContent ? this.parseVcd(vcdContent) : [];

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Simulation completed.' : 'Simulation failed.', success ? 'success' : 'error')],
        vcdContent,
        signals,
        behavioralRTL,
        netlist,
        rtlGraph
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [makeLog(`Simulation Error: ${err.message}`, 'error')],
        vcdContent: '',
        signals: []
      };
    }
  }

  // ── synthesize ─────────────────────────────────────────────────────────
  public async synthesize(project: FPGAProject): Promise<SynthesisResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      await this.syncFilesToBackend({ ...project, id: projectId });

      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/synthesize', 'POST', { projectId, topModule });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for synthesize');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      let behavioralRTL = '';
      let netlist = '';
      let rtlGraph = '';

      
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      try {
        const behArt = artifacts.find(a => a.path === 'BehavioralRTL.json');
        if (behArt) {
          const blob = await kernel.api.downloadArtifact(behArt.id);
          behavioralRTL = await blob.text();
        }
        const netArt = artifacts.find(a => a.path === 'netlist.json');
        if (netArt) {
          const blob = await kernel.api.downloadArtifact(netArt.id);
          netlist = await blob.text();
        }
        const graphArt = artifacts.find(a => a.path === 'rtl_graph.json');
        if (graphArt) {
          const blob = await kernel.api.downloadArtifact(graphArt.id);
          rtlGraph = await blob.text();
        }
      } catch (e) {
        console.warn('[FPGAToolchain] Failed to download synthesis artifacts:', e);
      }

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Synthesis completed.' : 'Synthesis failed.', success ? 'success' : 'error')],
        metrics: {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        },
        behavioralRTL,
        netlist,
        rtlGraph
      };
    } catch (err: any) {
      // Return failure result instead of re-throwing — keeps UI stable
      return {
        success: false,
        logs: [makeLog(`Synthesis Error: ${err.message}`, 'error')],
        metrics: { lutsUsed: 0, lutsTotal: 20800, ffsUsed: 0, ffsTotal: 41600, bramsUsed: 0, bramsTotal: 50, dspsUsed: 0, dspsTotal: 90, ioUsed: 0, ioTotal: 106 }
      };
    }
  }

  // ── placeAndRoute ────────────────────────────────────────────────────────
  public async placeAndRoute(project: FPGAProject): Promise<PNRResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      const raw = await kernel.api.request<any, any>('/api/v1/place-route', 'POST', {
        projectId,
        netlistPath: 'netlist.json'
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for place-route');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      
      const { logs, artifacts } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Place & Route completed.' : 'Place & Route failed.', success ? 'success' : 'error')],
        metrics: {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        }
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [makeLog(`Place & Route Error: ${err.message}`, 'error')],
        metrics: { lutsUsed: 0, lutsTotal: 20800, ffsUsed: 0, ffsTotal: 41600, bramsUsed: 0, bramsTotal: 50, dspsUsed: 0, dspsTotal: 90, ioUsed: 0, ioTotal: 106 }
      };
    }
  }

  // ── program ──────────────────────────────────────────────────────────────
  public async program(project: FPGAProject, progressCallback: (progress: number) => void): Promise<ProgrammingResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      progressCallback(10);
      const projectId = await this.ensureProject(project);
      
      const raw = await kernel.api.request<any, any>('/api/v1/program', 'POST', {
        projectId
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for program');

      progressCallback(30);
      const res = await this.pollJob(jobId);
      progressCallback(90);
      const success = res.status === 'Completed';
      
      const { logs } = await this.fetchBuildLogs(projectId);
      if (logs.length > 0) res.logs = logs;
      
      progressCallback(100);

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Programming completed.' : 'Programming failed.', success ? 'success' : 'error')]
      };
    } catch (err: any) {
      progressCallback(100);
      return {
        success: false,
        logs: [makeLog(`Programming Error: ${err.message}`, 'error')]
      };
    }
  }

  // ── VCD parser ───────────────────────────────────────────────────────────
  public parseVcd(vcdText: string): WaveformSignal[] {
    return VCDParser.parse(vcdText).signals;
  }
}
