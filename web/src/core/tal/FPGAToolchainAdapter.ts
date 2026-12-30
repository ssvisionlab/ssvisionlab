import { FPGAProject, ConsoleLogEntry, WaveformSignal, ResourceMetrics, HDLFile } from '../../ui/panels/FPGAPlatform/types';
import { EngineeringKernel } from '../kernel/EngineeringKernel';
import { apiClient } from '../api/ApiClient';
import { isKernelUnavailableError } from '../api/apiError';
import { VCDParser } from './vcdParser';
import { sessionIdMap } from '../cloud/sessionIdMap';
import { projectToBackendFiles } from '../cloud/driveManifest';
import {
  compileVerilogLocally,
  placeAndRouteLocally,
  simulateVerilogLocally,
  synthesizeVerilogLocally,
} from './localVerilogToolchain';


export interface CompilationResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  errors: ConsoleLogEntry[];
  diagnostics?: any[];
}

export interface SimulationResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  vcdContent: string;
  signals: WaveformSignal[];
}

export interface SynthesisResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  metrics: ResourceMetrics;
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

  // ── Phase 1a: Upload ALL files via batched POST /api/v1/project/save ──────
  public async syncFilesToBackend(project: FPGAProject): Promise<void> {
    const backendProjectId = sessionIdMap.isDriveFolderId(project.id)
      ? sessionIdMap.resolveBackendProjectId(project.id)
      : project.id;
    sessionIdMap.assertNotDriveProjectId(backendProjectId, 'syncFilesToBackend');
    if (backendProjectId.startsWith('local_')) return;
    const kernel = EngineeringKernel.getInstance();
    const files = projectToBackendFiles(project);
    await kernel.api.saveProjectFiles(backendProjectId, files);
  }

  // ── Phase 1b: Upload only design files — no testbench (for synthesize/PnR) ─
  // Yosys cannot handle $dumpfile/$dumpvars system tasks in testbenches
  private async syncDesignFilesOnly(project: FPGAProject): Promise<void> {
    const backendProjectId = sessionIdMap.isDriveFolderId(project.id)
      ? sessionIdMap.resolveBackendProjectId(project.id)
      : project.id;
    sessionIdMap.assertNotDriveProjectId(backendProjectId, 'syncDesignFilesOnly');
    const designFiles = Object.values(project.files ?? {})
      .filter((f) => !f.isTestbench)
      .map((f: HDLFile) => ({ path: f.path || f.name, content: f.content ?? '' }));
    const kernel = EngineeringKernel.getInstance();
    await kernel.api.saveProjectFiles(backendProjectId, designFiles);
  }

  // ── Phase 2: Ensure a server-side project exists (create if needed) ─────
  // Module-level cache: localId → serverId (persists across compile/simulate/synthesize calls)
  private static readonly _serverIdCache = new Map<string, string>();

  public async ensureProject(project: FPGAProject): Promise<string> {
    const kernel = EngineeringKernel.getInstance();
    const frontendId = project.id;

    if (apiClient.isKernelCoolingDown()) {
      return sessionIdMap.isDriveFolderId(frontendId)
        ? (sessionIdMap.getBackendId(frontendId) ?? `local_${frontendId}`)
        : frontendId.startsWith('local_')
          ? frontendId
          : `local_${frontendId}`;
    }

    // Google Drive durable projects ALWAYS map to a temporary backend project ID.
    if (sessionIdMap.isDriveFolderId(frontendId)) {
      const existingBackendId = sessionIdMap.getBackendId(frontendId);
      if (existingBackendId) {
        return existingBackendId;
      }
      const serverProj = await kernel.projectService.createProject(project.name);
      const serverId = String(serverProj.id ?? serverProj.projectId ?? '');
      if (!serverId) {
        throw new Error('Backend did not return a temporary project ID for Drive session.');
      }
      sessionIdMap.setMapping(frontendId, serverId);
      await kernel.api.saveProjectFiles(serverId, projectToBackendFiles(project));
      kernel.socket.setProjectId(serverId);
      return serverId;
    }

    // Return from cache if we already mapped this guest/local ID to a server ID
    const cached = FPGAToolchainAdapter._serverIdCache.get(frontendId);
    if (cached) return cached;

    // If the ID looks like a local placeholder, create a real project on the server
    if (frontendId.startsWith('fpga_') || frontendId.startsWith('local_')) {
      try {
        const serverProj = await kernel.projectService.createProject(project.name);
        const serverId = String(serverProj.id ?? serverProj.projectId ?? frontendId);
        // Cache the mapping so all subsequent pipeline steps use the same server project
        if (serverId !== frontendId) {
          FPGAToolchainAdapter._serverIdCache.set(frontendId, serverId);
        }
        return serverId;
      } catch {
        // Offline fallback — use a local_ prefixed id
        return frontendId.startsWith('local_') ? frontendId : `local_${frontendId}`;
      }
    }
    return frontendId;
  }


  // ── Get top module name from project files ──────────────────────────────
  private getTopModule(project: FPGAProject): string {
    // Priority 1: find a non-testbench .v file and extract the first 'module <name>' from it
    const sources = Object.values(project.files ?? {}).filter(f => !f.isTestbench && (f.path.endsWith('.v') || f.path.endsWith('.sv')));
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

  private isProjectNotFoundError(err: any): boolean {
    const status = err?.status;
    const msg = String(err?.message ?? err ?? '').toLowerCase();
    return status === 404 || msg.includes('project not found');
  }

  public invalidateProjectMapping(frontendId: string): void {
    FPGAToolchainAdapter._serverIdCache.delete(frontendId);
    if (sessionIdMap.isDriveFolderId(frontendId)) {
      sessionIdMap.deleteDriveMapping(frontendId);
    }
  }

  private async recreateBackendProject(project: FPGAProject): Promise<string> {
    const kernel = EngineeringKernel.getInstance();
    this.invalidateProjectMapping(project.id);
    const serverProj = await kernel.projectService.createProject(project.name);
    const serverId = String(serverProj.id ?? serverProj.projectId ?? '');
    if (!serverId || serverId.startsWith('local_')) {
      throw new Error('Backend did not return a valid project ID during session recovery.');
    }
    if (sessionIdMap.isDriveFolderId(project.id)) {
      sessionIdMap.setMapping(project.id, serverId);
    } else {
      FPGAToolchainAdapter._serverIdCache.set(project.id, serverId);
    }
    kernel.socket.setProjectId(serverId);
    return serverId;
  }

  // ── compile ─────────────────────────────────────────────────────────────
  public async compile(project: FPGAProject): Promise<CompilationResult> {
    if (apiClient.isKernelCoolingDown()) {
      return compileVerilogLocally(project, 'remote kernel cooling down after rate limit');
    }

    const kernel = EngineeringKernel.getInstance();
    const runCompileRemote = async (projectId: string): Promise<CompilationResult> => {
      sessionIdMap.assertNotDriveProjectId(projectId, 'compile');
      const files = projectToBackendFiles(project);
      await kernel.api.saveProjectFiles(projectId, files);

      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/compile', 'POST', {
        projectId,
        files,
        topModule,
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for compile');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      return {
        success,
        logs: res.logs.length > 0 ? res.logs : [makeLog(success ? 'Compilation succeeded.' : 'Compilation failed.', success ? 'success' : 'error')],
        errors: success ? [] : res.logs.filter(l => l.type === 'error'),
        diagnostics: []
      };
    };

    try {
      let projectId = await this.ensureProject(project);
      if (projectId.startsWith('local_') || apiClient.isKernelCoolingDown()) {
        return compileVerilogLocally(project, 'remote kernel offline');
      }
      try {
        return await runCompileRemote(projectId);
      } catch (firstErr: any) {
        if (!this.isProjectNotFoundError(firstErr)) throw firstErr;
        // Backend restarted or wiped ephemeral project: recreate and retry directly on backend
        projectId = await this.recreateBackendProject(project);
        return await runCompileRemote(projectId);
      }
    } catch (err: any) {
      if (isKernelUnavailableError(err) && !this.isProjectNotFoundError(err)) {
        return compileVerilogLocally(project, err?.message);
      }
      return {
        success: false,
        logs: [makeLog(`Compile Error: ${err.message}`, 'error')],
        errors: [makeLog(err.message, 'error')]
      };
    }
  }

  // ── simulate ─────────────────────────────────────────────────────────────
  public async simulate(project: FPGAProject): Promise<SimulationResult> {
    if (apiClient.isKernelCoolingDown()) {
      return simulateVerilogLocally(project, 'remote kernel cooling down after rate limit');
    }

    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      if (projectId.startsWith('local_') || apiClient.isKernelCoolingDown()) {
        return simulateVerilogLocally(project, 'remote kernel offline');
      }
      sessionIdMap.assertNotDriveProjectId(projectId, 'simulate');
      const files = projectToBackendFiles(project);
      await kernel.api.saveProjectFiles(projectId, files);

      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/simulate', 'POST', {
        projectId,
        files,
        topModule,
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for simulate');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      // Extract VCD content from build artifacts of the latest project build
      let vcdContent = '';
      if (success) {
        try {
          const builds = await kernel.api.request<void, any[]>(`/api/v1/project/${projectId}/builds`, 'GET');
          if (builds && builds.length > 0) {
            builds.sort((a, b) => b.buildNumber - a.buildNumber);
            const latestBuild = builds[0];
            const buildId = latestBuild.id;

            const artifacts = await kernel.api.getBuildArtifacts(buildId);
            const vcdArtifact = artifacts.find(a => (a.type as string) === 'waveform' || (a.type as string) === 'vcd' || a.path.endsWith('.vcd'));
            if (vcdArtifact) {
              const blob = await kernel.api.downloadArtifact(vcdArtifact.id);
              vcdContent = await blob.text();
            }
          }
        } catch (e) {
          console.warn('[FPGAToolchain] Failed to fetch simulation VCD from builds:', e);
        }
      }

      // If builds VCD download failed or empty, fallback to raw response artifacts search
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
        signals
      };
    } catch (err: any) {
      if (isKernelUnavailableError(err)) {
        return simulateVerilogLocally(project, err?.message);
      }
      return {
        success: false,
        logs: [makeLog(`Simulation Error: ${err.message}`, 'error')],
        vcdContent: '',
        signals: []
      };
    }
  }

  private extractMetricsFromLogsOrLocal(
    project: FPGAProject,
    logs: ConsoleLogEntry[]
  ): ResourceMetrics {
    const localBaseline = synthesizeVerilogLocally(project).metrics;
    const joined = logs.map((l) => l.text).join('\n');

    const matchInt = (patterns: RegExp[]): number | null => {
      for (const re of patterns) {
        const m = joined.match(re);
        if (m && m[1]) {
          const val = parseInt(m[1], 10);
          if (Number.isFinite(val)) return val;
        }
      }
      return null;
    };

    const luts = matchInt([
      /(?:\$lut|SB_LUT4|LUT[1-6]?)\s+(\d+)/i,
      /(?:LUT|LUT4)\s*Count:\s*(\d+)/i,
      /(\d+)\s+LUTs?/i,
    ]);
    const ffs = matchInt([
      /(?:\$_DFF_\w+|SB_DFF\w*|FDRE|FDCE)\s+(\d+)/i,
      /(?:DFF|Flip-flop|FF)\s*Count:\s*(\d+)/i,
      /(\d+)\s+FFs?/i,
    ]);
    const brams = matchInt([
      /(?:SB_RAM40_4K|RAMB\w+)\s+(\d+)/i,
      /(?:BRAM|RAMB18|RAMB36)\s*Count:\s*(\d+)/i,
    ]);
    const dsps = matchInt([
      /(?:SB_MAC16|DSP48\w*)\s+(\d+)/i,
      /(?:DSP|DSP48)\s*Count:\s*(\d+)/i,
    ]);
    const ios = matchInt([
      /(?:SB_IO|IBUF|OBUF)\s+(\d+)/i,
      /(\d+)\s+IOs?/i,
    ]);

    return {
      lutsUsed: luts !== null && luts > 0 ? luts : localBaseline.lutsUsed,
      lutsTotal: localBaseline.lutsTotal,
      ffsUsed: ffs !== null && ffs > 0 ? ffs : localBaseline.ffsUsed,
      ffsTotal: localBaseline.ffsTotal,
      bramsUsed: brams !== null ? brams : localBaseline.bramsUsed,
      bramsTotal: localBaseline.bramsTotal,
      dspsUsed: dsps !== null ? dsps : localBaseline.dspsUsed,
      dspsTotal: localBaseline.dspsTotal,
      ioUsed: ios !== null && ios > 0 ? ios : localBaseline.ioUsed,
      ioTotal: localBaseline.ioTotal,
    };
  }

  private shouldFallbackFromRemotePnr(logs: ConsoleLogEntry[]): boolean {
    const text = logs.map((l) => l.text).join('\n').toLowerCase();
    return (
      text.includes('$_dff_') ||
      text.includes('is unsupported') ||
      text.includes('nextpnr') ||
      text.includes('netlist.json') ||
      text.includes('no such file')
    );
  }

  // ── synthesize ─────────────────────────────────────────────────────────
  public async synthesize(project: FPGAProject): Promise<SynthesisResult> {
    if (apiClient.isKernelCoolingDown()) {
      return synthesizeVerilogLocally(project, 'remote kernel cooling down after rate limit');
    }

    const kernel = EngineeringKernel.getInstance();
    const runSynthRemote = async (projectId: string): Promise<SynthesisResult> => {
      sessionIdMap.assertNotDriveProjectId(projectId, 'synthesize');
      await this.syncDesignFilesOnly({ ...project, id: projectId });

      const designFiles = Object.values(project.files ?? {})
        .filter((f) => !f.isTestbench)
        .map((f) => ({ path: f.path || f.name, content: f.content ?? '' }));
      const topModule = this.getTopModule(project);
      const raw = await kernel.api.request<any, any>('/api/v1/synthesize', 'POST', {
        projectId,
        files: designFiles,
        topModule,
      });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for synthesize');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';
      const logs =
        res.logs.length > 0
          ? res.logs
          : [makeLog(success ? 'Synthesis completed.' : 'Synthesis failed.', success ? 'success' : 'error')];
      const metrics = success
        ? this.extractMetricsFromLogsOrLocal(project, logs)
        : {
            ...synthesizeVerilogLocally(project).metrics,
            lutsUsed: 0,
            ffsUsed: 0,
            bramsUsed: 0,
            dspsUsed: 0,
            ioUsed: 0,
          };

      return {
        success,
        logs,
        metrics,
      };
    };

    try {
      let projectId = await this.ensureProject(project);
      if (projectId.startsWith('local_') || apiClient.isKernelCoolingDown()) {
        return synthesizeVerilogLocally(project, 'remote kernel offline');
      }
      try {
        return await runSynthRemote(projectId);
      } catch (firstErr: any) {
        if (!this.isProjectNotFoundError(firstErr)) throw firstErr;
        // Backend restarted or wiped ephemeral project: recreate and retry directly on backend
        projectId = await this.recreateBackendProject(project);
        return await runSynthRemote(projectId);
      }
    } catch (err: any) {
      if (isKernelUnavailableError(err) && !this.isProjectNotFoundError(err)) {
        return synthesizeVerilogLocally(project, err?.message);
      }
      const emptyMetrics = synthesizeVerilogLocally(project).metrics;
      return {
        success: false,
        logs: [makeLog(`Synthesis Error: ${err.message}`, 'error')],
        metrics: { ...emptyMetrics, lutsUsed: 0, ffsUsed: 0, bramsUsed: 0, dspsUsed: 0, ioUsed: 0 }
      };
    }
  }

  // ── placeAndRoute ────────────────────────────────────────────────────────
  public async placeAndRoute(project: FPGAProject): Promise<PNRResult> {
    if (apiClient.isKernelCoolingDown()) {
      return placeAndRouteLocally(project, 'remote kernel cooling down after rate limit');
    }

    const kernel = EngineeringKernel.getInstance();
    try {
      const projectId = await this.ensureProject(project);
      if (projectId.startsWith('local_') || apiClient.isKernelCoolingDown()) {
        return placeAndRouteLocally(project, 'remote kernel offline');
      }
      const raw = await kernel.api.request<any, any>('/api/v1/place-route', 'POST', {
        projectId,
        netlistPath: 'netlist.json'
      }, { silent: true });
      const jobId: string = raw.id ?? raw.jobId;
      if (!jobId) throw new Error('Backend did not return a job ID for place-route');

      const res = await this.pollJob(jobId);
      const success = res.status === 'Completed';

      if (!success && this.shouldFallbackFromRemotePnr(res.logs)) {
        const localPnr = placeAndRouteLocally(
          project,
          'remote nextpnr failed on generic unmapped cells; completed via local browser PnR engine'
        );
        return {
          ...localPnr,
          logs: [
            makeLog(
              'Remote nextpnr rejected unmapped synthesis primitives — switching to local browser PnR & timing analyzer.',
              'warning'
            ),
            ...localPnr.logs,
          ],
        };
      }

      const logs =
        res.logs.length > 0
          ? res.logs
          : [makeLog(success ? 'Place & Route completed.' : 'Place & Route failed.', success ? 'success' : 'error')];
      const metrics = success
        ? this.extractMetricsFromLogsOrLocal(project, logs)
        : {
            ...synthesizeVerilogLocally(project).metrics,
            lutsUsed: 0,
            ffsUsed: 0,
            bramsUsed: 0,
            dspsUsed: 0,
            ioUsed: 0,
          };

      return {
        success,
        logs,
        metrics,
      };
    } catch (err: any) {
      if (isKernelUnavailableError(err)) {
        return placeAndRouteLocally(project, err?.message);
      }
      const emptyMetrics = synthesizeVerilogLocally(project).metrics;
      return {
        success: false,
        logs: [makeLog(`Place & Route Error: ${err.message}`, 'error')],
        metrics: { ...emptyMetrics, lutsUsed: 0, ffsUsed: 0, bramsUsed: 0, dspsUsed: 0, ioUsed: 0 }
      };
    }
  }

  // ── program ──────────────────────────────────────────────────────────────
  public async program(project: FPGAProject, progressCallback: (progress: number) => void): Promise<ProgrammingResult> {
    try {
      const logs = [
        makeLog('JTAG: Initializing JTAG programming interface (Simulational)...', 'info'),
        makeLog('JTAG: Detecting boundary chain target device...', 'info'),
        makeLog(`JTAG: Discovered 1 target: ${project.boardId === 'basys3' ? 'xc7a35t_0 (Artix-7 FPGA)' : 'ice40_up5k_0 (iCE40 FPGA)'} IDCODE: 0x0362D093`, 'success'),
        makeLog('JTAG: Erasing FPGA configuration flash memory sectors...', 'info'),
      ];

      // Step 1: Init / Erase
      progressCallback(15);
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // Step 2: Programming
      progressCallback(50);
      logs.push(
        makeLog('SPI Flash: Writing configuration bitstream blocks...', 'info'),
        makeLog('SPI Flash: Programming page address cells...', 'info')
      );
      await new Promise(resolve => setTimeout(resolve, 400));
      
      // Step 3: Verification
      progressCallback(85);
      logs.push(
        makeLog('JTAG: Programming completed. Starting hardware CRC checksum verification...', 'info')
      );
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // Step 4: Complete
      progressCallback(100);
      logs.push(
        makeLog('JTAG: CRC checksum verify matched. Successful.', 'success'),
        makeLog('Programming complete. FPGA configured successfully (Simulational).', 'success')
      );

      return {
        success: true,
        logs
      };
    } catch (err: any) {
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
