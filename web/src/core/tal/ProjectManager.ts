import { Lexer, Parser, EngineeringDatabase } from '../compiler/CompilerFrontEnd';
import { FPGAProject, HDLFile } from '../../ui/panels/FPGAPlatform/types';
import { logAudit } from '../syncAudit';

export interface ProjectFile {
  path: string;
  content: string;
  name: string;
  language: string;
  isDirty?: boolean;
}

export interface GeneratedArtifact {
  id: string;
  name: string;
  path: string;
  type: string;
  source: string;
  createdAt: string;
  runtimeReference?: any;
}

export interface ModuleRecord {
  name: string;
  ports: Array<{ name: string; direction: 'input' | 'output' | 'inout'; width: number }>;
  parameters: Array<{ name: string; value: string }>;
  signals: Array<{ name: string; type: 'wire' | 'reg' | 'logic'; width: number }>;
  instances: Array<{ name: string; moduleType: string; connections: Record<string, string> }>;
  clockDomains: string[];
  hierarchyPath?: string;
}

export interface ProjectModel {
  id: string;
  name: string;
  root: string;

  hdlFiles: ProjectFile[];
  testbenches: ProjectFile[];
  constraints: ProjectFile[];

  reports: ProjectFile[];
  waveforms: ProjectFile[];
  logs: ProjectFile[];
  buildOutputs: ProjectFile[];

  artifacts: GeneratedArtifact[];

  topModule?: string;
  modules: ModuleRecord[];
  lastCompiled?: number;
  dirty: boolean;
}

export type ProjectChangeListener = (model: ProjectModel | null) => void;

export class ProjectManager {
  private static instance: ProjectManager | null = null;
  private currentProject: FPGAProject | null = null;
  private currentModel: ProjectModel | null = null;
  private listeners: Set<ProjectChangeListener> = new Set();
  private registeredArtifacts: Map<string, GeneratedArtifact> = new Map();

  private constructor() {}

  public static getInstance(): ProjectManager {
    if (!ProjectManager.instance) {
      ProjectManager.instance = new ProjectManager();
    }
    return ProjectManager.instance;
  }

  public getProjectModel(): ProjectModel | null {
    return this.currentModel;
  }

  public setProject(project: FPGAProject | null): void {
    if (project && this.currentProject && this.currentProject.id !== project.id) {
      // Clear all cached registered artifacts to prevent leakage across project switches
      this.registeredArtifacts.clear();
    }
    this.currentProject = project;
    if (!project) {
      this.currentModel = null;
    } else {
      Object.entries(project.files).forEach(([path, file]) => {
        logAudit('Stage 4: ProjectManager', path, file.content, `Project ID: ${project.id}`);
      });
      this.currentModel = this.classifyAndBuildModel(project);
    }
    this.emitChange();
  }

  public addGeneratedArtifact(artifact: GeneratedArtifact, content: string): void {
    this.registeredArtifacts.set(artifact.path, artifact);
    if (this.currentProject) {
      this.currentProject.files[artifact.path] = {
        name: artifact.name,
        path: artifact.path,
        content: content,
        language: artifact.type as any,
        isDirty: false
      };
      this.currentModel = this.classifyAndBuildModel(this.currentProject);
    }
    this.emitChange();
  }

  public removeGeneratedArtifact(path: string): void {
    this.registeredArtifacts.delete(path);
    if (this.currentProject && this.currentProject.files[path]) {
      delete this.currentProject.files[path];
      this.currentModel = this.classifyAndBuildModel(this.currentProject);
    }
    this.emitChange();
  }

  public onProjectChanged(listener: ProjectChangeListener): () => void {
    this.listeners.add(listener);
    // Fire immediately so they get the initial model
    listener(this.currentModel);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    Promise.resolve().then(() => {
      this.listeners.forEach(listener => {
        try {
          listener(this.currentModel);
        } catch (err) {
          console.error('[ProjectManager] Error in change listener:', err);
        }
      });
    });
  }

  public getHDLFiles(): ProjectFile[] {
    return this.currentModel?.hdlFiles || [];
  }

  public getTestbenches(): ProjectFile[] {
    return this.currentModel?.testbenches || [];
  }

  public getConstraints(): ProjectFile[] {
    return this.currentModel?.constraints || [];
  }

  public getReports(): ProjectFile[] {
    return this.currentModel?.reports || [];
  }

  public getWaveforms(): ProjectFile[] {
    return this.currentModel?.waveforms || [];
  }

  public getLogs(): ProjectFile[] {
    return this.currentModel?.logs || [];
  }

  public getBuildOutputs(): ProjectFile[] {
    return this.currentModel?.buildOutputs || [];
  }

  private classifyAndBuildModel(project: FPGAProject): ProjectModel {
    const files = project.files || {};
    
    const hdlFiles: ProjectFile[] = [];
    const testbenches: ProjectFile[] = [];
    const constraints: ProjectFile[] = [];
    const reports: ProjectFile[] = [];
    const waveforms: ProjectFile[] = [];
    const logs: ProjectFile[] = [];
    const buildOutputs: ProjectFile[] = [];
    const artifacts: GeneratedArtifact[] = [];

    // Helper to register or retrieve artifacts dynamically
    const registerOrGetArtifact = (filePath: string, name: string, type: string, source: string): GeneratedArtifact => {
      let existing = this.registeredArtifacts.get(filePath);
      if (!existing) {
        existing = {
          id: filePath.replace(/\//g, '_'),
          name,
          path: filePath,
          type,
          source,
          createdAt: new Date().toISOString()
        };
        this.registeredArtifacts.set(filePath, existing);
      }
      return existing;
    };

    // Temporary variables for module parsing/analysis
    const parsedModules: ModuleRecord[] = [];
    const db = EngineeringDatabase.getInstance();
    
    // We clear database temporarily if we want to build clean module mappings
    // but preserving database state for others might require care, or just rebuilding it
    const originalModules = new Map(db.modules);
    db.clear();

    // Classification Rules:
    // Reports: analysis.*, timing.*, drc.*
    // Waveforms: *.vcd
    // Logs: *.log, *.txt
    // Build Outputs: *.json, *.net, *.bit, *.bin
    // Constraints: *.xdc
    // HDL: *.v, *.sv (excluding testbenches)
    // Testbenches: *_tb.v, tb_*.v, or designated testbenches

    Object.entries(files).forEach(([filePath, file]) => {
      const name = file.name || filePath.split('/').pop() || filePath;
      const lowerName = name.toLowerCase();
      const content = file.content || '';
      const language = file.language || '';
      const isDirty = !!file.isDirty;

      const pFile: ProjectFile = {
        path: filePath,
        content,
        name,
        language,
        isDirty
      };

      // 1. Reports: analysis.*, timing.*, drc.*
      if (
        lowerName.startsWith('analysis.') || 
        lowerName.startsWith('timing.') || 
        lowerName.startsWith('drc.') ||
        lowerName.includes('utilization') ||
        lowerName.includes('synthesis') ||
        lowerName.endsWith('.rpt')
      ) {
        reports.push(pFile);
        artifacts.push(registerOrGetArtifact(filePath, name, 'rpt', 'Toolchain'));
      }
      // 2. Waveforms: *.vcd
      else if (lowerName.endsWith('.vcd')) {
        waveforms.push(pFile);
        artifacts.push(registerOrGetArtifact(filePath, name, 'vcd', 'SimulationEngine'));
      }
      // 3. Logs: *.log, *.txt
      else if (lowerName.endsWith('.log') || lowerName.endsWith('.txt')) {
        logs.push(pFile);
        artifacts.push(registerOrGetArtifact(filePath, name, 'log', 'Compiler'));
      }
      // 4. Build Outputs: *.json, *.net, *.bit, *.bin
      else if (
        lowerName.endsWith('.json') || 
        lowerName.endsWith('.net') || 
        lowerName.endsWith('.bit') || 
        lowerName.endsWith('.bin')
      ) {
        buildOutputs.push(pFile);
        artifacts.push(registerOrGetArtifact(filePath, name, lowerName.split('.').pop() || 'bin', 'SynthesisEngine'));
      }
      // 5. Constraints: *.xdc
      else if (lowerName.endsWith('.xdc') || language === 'xdc') {
        constraints.push(pFile);
      }
      // 6. HDL or Testbenches
      else if (lowerName.endsWith('.v') || lowerName.endsWith('.sv') || language === 'verilog' || language === 'systemverilog') {
        const isTb = 
          !!file.isTestbench || 
          lowerName.includes('tb_') || 
          lowerName.includes('_tb') || 
          content.includes('$dumpvars') || 
          content.includes('$dumpfile');
        
        if (isTb) {
          testbenches.push(pFile);
        } else {
          hdlFiles.push(pFile);
        }

        // Parse module declarations to build ModuleRecord list
        try {
          const lexer = new Lexer(content, filePath);
          const tokens = lexer.tokenize();
          const parser = new Parser(tokens);
          const prog = parser.parseProgram();

          for (const mod of prog.modules) {
            const existing = db.modules.get(mod.name);
            if (existing) {
              const isExistingTb = existing.sourceFile.includes('tb_') || existing.sourceFile.includes('_tb');
              if (isExistingTb && !isTb) {
                db.registerModule(mod, filePath);
              }
            } else {
              db.registerModule(mod, filePath);
            }
          }
        } catch (err) {
          // Silent parser recovery
        }
      }
    });

    // Rebuild dependency graph in EngineeringDatabase
    db.updateDependencyGraph();

    // Map modules from database to ModuleRecord list
    db.modules.forEach((modRec, name) => {
      const ports = modRec.ports.map(p => ({
        name: p.name,
        direction: p.direction,
        width: p.width
      }));

      const parameters = modRec.parameters.map(p => ({
        name: p.name,
        value: p.value
      }));

      const signals = modRec.signals.map(s => ({
        name: s.name,
        type: s.declType,
        width: s.width
      }));

      const instances = modRec.instances.map(inst => {
        const connections: Record<string, string> = {};
        inst.connections.forEach(conn => {
          connections[conn.port] = conn.signal;
        });
        return {
          name: inst.instanceName,
          moduleType: inst.moduleType,
          connections
        };
      });

      parsedModules.push({
        name,
        ports,
        parameters,
        signals,
        instances,
        clockDomains: modRec.clockDomains
      });
    });

    // Restore database if needed, but since we updated it, keeping it updated is actually what is expected
    // Let's determine Top Module
    let topModule: string | undefined = project.topModule;
    if (!topModule) {
      const definedModules = parsedModules.map(m => m.name);
      const instantiated = new Set<string>();
      db.modules.forEach(modRec => {
        modRec.dependencies.forEach(dep => instantiated.add(dep));
      });

    const candidates = definedModules.filter(mName => {
      const m = parsedModules.find(x => x.name === mName);
      if (!m) return false;
      const isTbModule = testbenches.some(tb => {
        return new RegExp('\\bmodule\\s+' + mName + '\\b').test(tb.content);
      }) || mName.toLowerCase().includes('tb') || mName.toLowerCase().includes('testbench') || m.ports.length === 0;
      return !isTbModule && !instantiated.has(mName);
    });

    if (candidates.length > 0) {
      const interactive = candidates.filter(mName => {
        const m = parsedModules.find(x => x.name === mName);
        return m?.ports.some(p => ['clk', 'sw', 'led', 'seg', 'an'].includes(p.name));
      });
      topModule = interactive[0] || candidates[0];
    } else if (definedModules.length > 0) {
      topModule = definedModules.find(mName => {
        const m = parsedModules.find(x => x.name === mName);
        if (!m) return false;
        const isTbModule = mName.toLowerCase().includes('tb') || mName.toLowerCase().includes('testbench') || m.ports.length === 0;
        return !isTbModule;
      }) || definedModules[0];
    }
  }

    const dirty = Object.values(files).some(f => !!f.isDirty);

    return {
      id: project.id,
      name: project.name,
      root: '',
      hdlFiles,
      testbenches,
      constraints,
      reports,
      waveforms,
      logs,
      buildOutputs,
      artifacts,
      topModule,
      modules: parsedModules,
      dirty
    };
  }

  // Adapter method for old-style analyzeProject to preserve full backward compatibility
  public static analyzeProject(files: Record<string, HDLFile>, project?: FPGAProject) {
    // Return precisely what the old fpgaEngine ProjectManager returned
    const pManager = ProjectManager.getInstance();
    const fakeProj: FPGAProject = {
      id: project?.id || 'temp',
      name: project?.name || 'Temp',
      boardId: project?.boardId || '',
      componentId: project?.componentId || '',
      files,
      topModule: project?.topModule || pManager.currentProject?.topModule,
      activeFilePath: null,
      openFilePaths: [],
      settings: project?.settings || {
        optimization: 'balanced',
        timescale: '1ns/1ps',
        maxDurationNs: 1000,
        frequencyHz: 100000000
      }
    };
    const model = pManager.classifyAndBuildModel(fakeProj);
    return {
      modules: model.modules,
      testbenches: model.testbenches.map(t => t.path),
      constraints: model.constraints.map(c => c.path),
      topModule: model.topModule || null,
      simulationEntry: model.testbenches[0]?.path || null,
      synthesisEntry: model.hdlFiles.find(h => h.name === 'top.v' || h.path.endsWith('top.v'))?.path || model.hdlFiles[0]?.path || null,
      dependencies: {} as Record<string, string[]> // dependencies are internal to database now, mock empty for backward compatibility
    };
  }
}
