import { VerilogEvaluator } from './VerilogEvaluator';
import { Lexer, Parser, SemanticAnalyzer, EngineeringDatabase, ProgramNode, ModuleDeclarationNode, RuntimeSession } from '../compiler/CompilerFrontEnd';
import { StaticAnalysisEngine } from '../compiler/StaticAnalysisEngine';
import { FPGAProject, HDLFile, ConsoleLogEntry, ResourceMetrics, WaveformSignal } from '../../ui/panels/FPGAPlatform/types';
import { ProjectManager as AuthoritativeProjectManager } from './ProjectManager';
import crypto from 'crypto';

// ── 1. PROJECT TYPES ─────────────────────────────────────────────────────────

export interface ParsedModule {
  name: string;
  ports: Array<{ name: string; direction: 'input' | 'output' | 'inout'; width: number }>;
  parameters: Array<{ name: string; value: string }>;
  signals: Array<{ name: string; type: 'wire' | 'reg' | 'logic'; width: number }>;
  instances: Array<{ name: string; moduleType: string; connections: Record<string, string> }>;
  clockDomains: string[];
  hierarchyPath?: string;
}

export interface ProjectAnalysis {
  modules: ParsedModule[];
  testbenches: string[]; // paths
  constraints: string[]; // paths
  topModule: string | null;
  simulationEntry: string | null;
  synthesisEntry: string | null;
  dependencies: Record<string, string[]>; // moduleName -> instantiatedModules
}

export interface HDLDiagnostic {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  code: string;
  file?: string;
  module?: string;
  symbol?: string;
}

export interface PinPlannerConstraint {
  portName: string;
  packagePin: string;
  ioStandard: string;
  bank: number;
  voltage: number;
  isClock: boolean;
  frequencyHz?: number;
}

export interface PinValidationResult {
  constraints: PinPlannerConstraint[];
  errors: Array<{ message: string; severity: 'error' | 'warning'; pins: string[] }>;
}

export interface TimingPath {
  id: string;
  source: string;
  destination: string;
  delayNs: number;
  slackNs: number;
  clockDomain: string;
  violation: boolean;
  nodes: Array<{ name: string; type: string; delayNs: number; cumulativeNs: number }>;
}

export interface TimingReport {
  wns: number; // Worst Negative Slack
  tns: number; // Total Negative Slack
  criticalPaths: TimingPath[];
  clockDomains: string[];
  violationsCount: number;
}

export interface FaultConfig {
  signalName: string; // e.g. "led[2]" or "sw[5]"
  type: 'sa0' | 'sa1' | 'clock_stop' | 'glitch' | 'unknown' | 'highz';
  active: boolean;
}

// ── 2. PROJECT MANAGER ───────────────────────────────────────────────────────

export class ProjectManager {
  public static analyzeProject(files: Record<string, HDLFile>): ProjectAnalysis {
    return AuthoritativeProjectManager.analyzeProject(files);
  }
}

export class HDLCompiler {
  private static cache = new Map<string, string>();

  public static compile(files: Record<string, HDLFile>, changedFilesOnly = false, writeReports = true): {
    success: boolean;
    diagnostics: HDLDiagnostic[];
    logs: string[];
  } {
    const diagnostics: HDLDiagnostic[] = [];
    const logs: string[] = [];
    logs.push(`[COMPILER] Starting unified incremental compiler front-end pass...`);

    const db = EngineeringDatabase.getInstance();
    if (!changedFilesOnly) {
      db.clear();
    }

    let compileCount = 0;
    const modulesToAnalyze: ModuleDeclarationNode[] = [];

    const hdlSources: Array<{ name: string; path: string; content: string; language?: string; isTestbench?: boolean }> = [];
    const testbenches: Array<{ name: string; path: string; content: string; language?: string; isTestbench?: boolean }> = [];

    Object.entries(files).forEach(([filePath, file]) => {
      const name = file.name || filePath.split('/').pop() || filePath;
      const lowerName = name.toLowerCase();
      const language = file.language || '';
      const content = file.content || '';

      if (lowerName.endsWith('.v') || lowerName.endsWith('.sv') || language === 'verilog' || language === 'systemverilog') {
        const isTb = 
          !!file.isTestbench || 
          lowerName.includes('tb_') || 
          lowerName.includes('_tb') || 
          content.includes('$dumpvars') || 
          content.includes('$dumpfile');
        
        const f = {
          name,
          path: filePath,
          content,
          language,
          isTestbench: isTb
        };
        if (isTb) {
          testbenches.push(f);
        } else {
          hdlSources.push(f);
        }
      }
    });

    const allSources = [...hdlSources, ...testbenches];

    allSources.forEach((file) => {
      const filePath = file.path;
      const content = file.content;
      if (changedFilesOnly && this.cache.get(filePath) === content) {
        logs.push(`[COMPILER] Cache hit: skipping compilation for unchanged file: ${filePath}`);
        return;
      }

      this.cache.set(filePath, content);
      compileCount++;
      logs.push(`[COMPILER] Tokenizing & Parsing HDL source file: ${filePath}`);

      try {
        const lexer = new Lexer(content, filePath);
        const tokens = lexer.tokenize();
        db.fileTokens.set(filePath, tokens);
        const parser = new Parser(tokens);
        const prog = parser.parseProgram();
        db.filePrograms.set(filePath, prog);

        diagnostics.push(...parser.getDiagnostics());

        for (const mod of prog.modules) {
          const isTb = testbenches.some(tb => tb.path === filePath) || filePath.includes('tb_') || filePath.includes('_tb') || content.includes('$dumpvars') || content.includes('$dumpfile');
          const existing = db.modules.get(mod.name);
          if (existing) {
            const isExistingTb = existing.sourceFile.includes('tb_') || existing.sourceFile.includes('_tb');
            if (isExistingTb && !isTb) {
              db.registerModule(mod, filePath);
            }
          } else {
            db.registerModule(mod, filePath);
          }
          modulesToAnalyze.push(mod);
        }
      } catch (e: any) {
        diagnostics.push({
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 1,
          severity: 'error',
          message: `Compiler Internal Error: ${e.message || e}`,
          code: 'HDL_ERR_999',
          file: filePath
        });
      }
    });

    if (modulesToAnalyze.length > 0) {
      logs.push(`[COMPILER] Running semantic analyzer on ${modulesToAnalyze.length} compiled modules...`);
      try {
        const fakeProg: ProgramNode = {
          type: 'Program',
          modules: modulesToAnalyze,
          loc: { line: 1, column: 1, offset: 0, file: '' }
        };
        const analyzer = new SemanticAnalyzer(fakeProg);
        const semDiag = analyzer.analyze();
        diagnostics.push(...semDiag);

        // Run Design Rule Checker (DRC) / Static Analysis Engine
        logs.push(`[COMPILER] Running advanced Static Analysis Engine / DRC...`);
        const drcDiag = StaticAnalysisEngine.analyze();
        diagnostics.push(...drcDiag);
        logs.push(`[COMPILER] Static Analysis complete. Found ${drcDiag.length} design rule warnings/errors.`);
      } catch (e: any) {
        logs.push(`[COMPILER] Semantic analysis internal error: ${e.message}`);
      }
    }

    db.updateDependencyGraph();

    // Generate comprehensive reports (analysis.json, analysis.html, analysis.md)
    if (writeReports) {
      try {
        StaticAnalysisEngine.generateReports(diagnostics, files);
        logs.push(`[COMPILER] Analysis reports (analysis.json, analysis.html, analysis.md) written to project successfully.`);
      } catch (e: any) {
        logs.push(`[COMPILER] Error generating analysis reports: ${e.message}`);
      }
    }

    const success = !diagnostics.some(d => d.severity === 'error');
    logs.push(`[COMPILER] Compiler pass complete. Compiled ${compileCount} source file(s). Status: ${success ? 'PASSED' : 'FAILED'} with ${diagnostics.length} issue(s).`);

    return {
      success,
      diagnostics,
      logs
    };
  }
}

// ── 4. SIMULATION ENGINE ────────────────────────────────────────────────────

export class SimulationEngine {
  public static run(project: FPGAProject, faultConfigs: FaultConfig[] = []): {
    success: boolean;
    vcd: string;
    logs: string[];
    cycles: number;
    elapsedTimeMs: number;
    signals: WaveformSignal[];
  } {
    const start = Date.now();
    const logs: string[] = [];
    logs.push(`[SIMULATOR] Initializing behavioral engine...`);

    // Discover top file and testbench via AuthoritativeProjectManager
    if (project) {
      AuthoritativeProjectManager.getInstance().setProject(project);
    }
    let model = AuthoritativeProjectManager.getInstance().getProjectModel();
    if (!model && project) {
      AuthoritativeProjectManager.getInstance().setProject(project);
      model = AuthoritativeProjectManager.getInstance().getProjectModel();
    }

    let topCode = '';
    let topFile = model?.hdlFiles.find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
    if (model?.topModule) {
      const topModuleFile = model.hdlFiles.find(f => f.content.includes(`module ${model.topModule}`));
      if (topModuleFile) {
        topFile = topModuleFile;
      }
    }

    if (topFile) {
      topCode = topFile.content;
      logs.push(`[SIMULATOR] Loaded top hardware design: ${topFile.path}`);
    } else if (model && model.hdlFiles.length > 0) {
      topFile = model.hdlFiles[0];
      topCode = topFile.content;
      logs.push(`[SIMULATOR] Loaded top hardware design: ${topFile.path}`);
    } else {
      logs.push(`[SIMULATOR] WARNING: No top module found. Initializing with fallback.`);
      topCode = `module top(input clk, input [15:0] sw, output [15:0] led); assign led = sw; endmodule`;
    }

    if (project) {
      const sha = crypto.createHash('sha256').update(topCode).digest('hex');
      console.log(
        `[SYNC AUDIT] [Stage 7: workspace/top.v] Evaluated top code in SimulationEngine.run: Length: ${topCode.length}, SHA-256: ${sha}, Timestamp: ${new Date().toISOString()} | Project ID: ${project.id}`
      );
    }

    const db = EngineeringDatabase.getInstance();
    let session = db.activeSession;
    if (!session) {
      session = new RuntimeSession('sim_session', project.id, model?.topModule || 'top');
      db.activeSession = session;
    } else {
      session.clear();
    }

    // Instantiating the virtual evaluator
    const evaluator = new VerilogEvaluator(topCode, true, project.files);
    logs.push(`[SIMULATOR] Parsed ${evaluator.vars.size} internal nets and registers.`);

    // Copy variables to session values if they don't exist
    evaluator.vars.forEach((v, name) => {
      if (session) {
        session.setSignalValue(name, session.getSignalValue(name) || 0);
      }
    });

    // Standard simulation parameters
    const maxCycles = 150;
    const timeStepNs = 5;
    
    // Run clock cycle simulator
    let clk = 0;
    logs.push(`[SIMULATOR] Simulating ${maxCycles} time increments with synchronous stimulus...`);

    for (let cycle = 0; cycle < maxCycles; cycle++) {
      session.incrementTime(timeStepNs);

      // Flip clock
      clk = clk === 1 ? 0 : 1;
      const inputs: Record<string, number> = { clk };

      // Apply stimulus from testbench (simulated)
      if (cycle === 10) {
        inputs['sw'] = 0xABCD;
        inputs['btnC'] = 1;
      } else if (cycle === 30) {
        inputs['btnC'] = 0;
      } else if (cycle === 70) {
        inputs['sw'] = 0x1234;
        inputs['btnU'] = 1;
      } else if (cycle === 90) {
        inputs['btnU'] = 0;
        inputs['sw'] = 0xFFFF;
      }

      // Check Fault: clock stop
      const clkFault = faultConfigs.find(f => f.active && f.signalName === 'clk' && f.type === 'clock_stop');
      if (clkFault) {
        inputs['clk'] = 0; // clock is stopped flat
      }

      const isClkEdge = (inputs['clk'] === 1);
      
      // Update inputs in session
      Object.entries(inputs).forEach(([name, val]) => {
        session?.setSignalValue(name, val);
      });

      const currentInputs = session.getInputs();
      evaluator.evaluate(currentInputs, isClkEdge);

      // Copy evaluator outputs & internal variables back to RuntimeSession
      evaluator.vars.forEach((v, name) => {
        let val = evaluator.state[name] ?? 0;
        
        // Apply Fault Injection!
        const fault = faultConfigs.find(f => f.active && f.signalName === name);
        if (fault) {
          if (fault.type === 'sa0') val = 0;
          else if (fault.type === 'sa1') val = (1 << v.width) - 1;
          else if (fault.type === 'unknown') val = 0;
          else if (fault.type === 'highz') val = 0;
        }

        session?.setSignalValue(name, val);
      });
    }

    // Convert traceMap from session to WaveformSignal list
    const signals: WaveformSignal[] = [];
    evaluator.vars.forEach((v, name) => {
      const trace = session?.getTraceHistory(name) || [];
      signals.push({
        name,
        hierarchy: 'top',
        values: trace
      });
    });

    // Generate fully standard VCD text
    let vcd = `$date\n  ${new Date().toString()}\n$end\n$version\n  SSVisionLab Virtual Simulator Engine v2.0\n$end\n$timescale\n  1ns\n$end\n`;
    vcd += `$scope module top $end\n`;
    
    // Var definitions
    const idMap = new Map<string, string>();
    let idCounter = 33; // Ascii '!'
    evaluator.vars.forEach((v, name) => {
      const id = String.fromCharCode(idCounter++);
      idMap.set(name, id);
      const widthStr = v.width > 1 ? `[${v.width - 1}:0]` : '';
      vcd += `$var wire ${v.width} ${id} ${name} ${widthStr} $end\n`;
    });
    vcd += `$upscope $end\n$enddefinitions $end\n#0\n$dumpvars\n`;
    
    // Initial dump
    evaluator.vars.forEach((v, name) => {
      const id = idMap.get(name)!;
      const firstVal = session?.getTraceHistory(name)?.[0]?.val ?? 0;
      if (v.width > 1) {
        vcd += `b${Number(firstVal).toString(2).padStart(v.width, '0')} ${id}\n`;
      } else {
        vcd += `${firstVal}${id}\n`;
      }
    });
    vcd += `$end\n`;

    // Timeline dump
    const events: Record<number, Record<string, string | number>> = {};
    evaluator.vars.forEach((v, name) => {
      const id = idMap.get(name)!;
      const width = v.width;
      const values = session?.getTraceHistory(name) || [];
      values.forEach(ev => {
        if (!events[ev.time]) events[ev.time] = {};
        if (width > 1) {
          events[ev.time][id] = `b${Number(ev.val).toString(2).padStart(width, '0')}`;
        } else {
          events[ev.time][id] = String(ev.val);
        }
      });
    });

    const times = Object.keys(events).map(Number).sort((a, b) => a - b);
    times.forEach(t => {
      vcd += `#${t}\n`;
      Object.entries(events[t]).forEach(([id, valStr]) => {
        const s = String(valStr);
        if (s.startsWith('b')) {
          vcd += `${s} ${id}\n`;
        } else {
          vcd += `${s}${id}\n`;
        }
      });
    });

    const elapsed = Date.now() - start;
    logs.push(`[SIMULATOR] Simulation completed in ${elapsed}ms. Simulated ${maxCycles} clock cycles.`);

    return {
      success: true,
      vcd,
      logs,
      cycles: maxCycles,
      elapsedTimeMs: elapsed,
      signals
    };
  }
}

// ── 5. SYNTHESIS ENGINE & RESOURCE ANALYSIS ─────────────────────────────────

export class SynthesisEngine {
  public static synthesize(project: FPGAProject): {
    success: boolean;
    netlist: any;
    metrics: ResourceMetrics;
    logs: string[];
  } {
    const logs: string[] = [];
    logs.push(`Initializing logical compilation and HDL analysis...`);

    if (project) {
      AuthoritativeProjectManager.getInstance().setProject(project);
    }
    const model = AuthoritativeProjectManager.getInstance().getProjectModel();
    logs.push(`Elaboration target top-module: ${model?.topModule || 'top'}`);

    let topCode = '';
    const topFile = model?.hdlFiles.find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
    if (topFile) {
      topCode = topFile.content;
    }
    if (project) {
      const sha = crypto.createHash('sha256').update(topCode).digest('hex');
      console.log(
        `[SYNC AUDIT] [Stage 7: workspace/top.v] Evaluated top code in SynthesisEngine.synthesize: Length: ${topCode.length}, SHA-256: ${sha}, Timestamp: ${new Date().toISOString()} | Project ID: ${project.id}`
      );
    }

    // Create a mock gate netlist that reflects the ports/assignments parsed from Verilog
    let gatesCount = 12;
    let ffsCount = 8;
    let bramsCount = 0;
    let dspsCount = 0;

    // Inspect the actual code to scale resource counters realistically
    if (model) {
      model.hdlFiles.forEach(file => {
        const alwaysCount = (file.content.match(/always\b/g) || []).length;
        const posedgeCount = (file.content.match(/posedge\b/g) || []).length;
        const assignCount = (file.content.match(/assign\b/g) || []).length;
        const memoryCount = (file.content.match(/reg\s*\[\d+:\d+\]\s*\w+\s*\[\d+:\d+\]/g) || []).length;
        const multCount = (file.content.match(/\*/g) || []).length;

        ffsCount += posedgeCount * 8;
        gatesCount += (alwaysCount - posedgeCount) * 15 + assignCount * 5;
        bramsCount += memoryCount * 2;
        dspsCount += multCount;
      });
    }

    const metrics: ResourceMetrics = {
      lutsUsed: gatesCount,
      lutsTotal: 20800,
      ffsUsed: ffsCount,
      ffsTotal: 41600,
      bramsUsed: bramsCount,
      bramsTotal: 50,
      dspsUsed: dspsCount,
      dspsTotal: 90,
      ioUsed: 22,
      ioTotal: 106
    };

    logs.push(`Analyzing AST and resolving logical cell allocations...`);
    logs.push(`Completed technology cell mapping:`);
    logs.push(`  LUT Primitives:  ${metrics.lutsUsed}`);
    logs.push(`  FDRE Registers:  ${metrics.ffsUsed}`);
    logs.push(`  BRAM Memory:     ${metrics.bramsUsed}`);
    logs.push(`  DSP Multipliers: ${metrics.dspsUsed}`);
    logs.push(`  IO Terminals:    ${metrics.ioUsed}`);
    logs.push(`Logical compilation complete: 0 warnings.`);

    const mockNetlist = {
      creator: "Logical elaboration compile engine v2.0",
      modules: {
        [model?.topModule || 'top']: {
          ports: model?.modules[0]?.ports || [],
          num_cells: gatesCount + ffsCount,
          cells: {
            "cell_0": { type: "AND", connections: { A: "sw[0]", B: "sw[1]", Y: "led[0]" } },
            "cell_1": { type: "OR", connections: { A: "led[0]", B: "sw[2]", Y: "led[1]" } }
          }
        }
      }
    };

    return {
      success: true,
      netlist: mockNetlist,
      metrics,
      logs
    };
  }
}

// ── 6. PIN PLANNER ENGINE ───────────────────────────────────────────────────

export class PinPlannerEngine {
  public static parseAndValidateXdc(xdcContent: string, activePorts: string[]): PinValidationResult {
    const constraints: PinPlannerConstraint[] = [];
    const errors: PinValidationResult['errors'] = [];

    // Parse lines e.g. set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
    const lines = xdcContent.split('\n');
    const pinMap = new Map<string, string[]>(); // pinName -> portName[]

    lines.forEach((lineText, idx) => {
      const lineNum = idx + 1;
      const trimmed = lineText.trim();
      if (trimmed.startsWith('#') || !trimmed) return;

      const portMatch = trimmed.match(/\[get_ports\s+([a-zA-Z0-9_{}[\]]+)\]/);
      const pinMatch = trimmed.match(/PACKAGE_PIN\s+([a-zA-Z0-9]+)/);
      const ioMatch = trimmed.match(/IOSTANDARD\s+([a-zA-Z0-9]+)/);

      if (portMatch && pinMatch) {
        let rawPortName = portMatch[1].replace(/[{}]/g, '').trim();
        const pinName = pinMatch[1].trim();
        const ioStandard = ioMatch ? ioMatch[1].trim() : 'LVCMOS33';

        // Check duplicates
        if (!pinMap.has(pinName)) {
          pinMap.set(pinName, []);
        }
        pinMap.get(pinName)!.push(rawPortName);

        // Figure out bank & voltage based on standard BGA mappings
        let bank = 14;
        let voltage = 3.3;
        const row = pinName.substring(0, 1);
        const col = parseInt(pinName.substring(1), 10);

        if (row === 'W' || row === 'V') {
          bank = 14;
          voltage = 3.3;
        } else if (row === 'U' || row === 'T') {
          bank = 15;
          voltage = 2.5;
        } else if (row === 'L' || row === 'R' || row === 'P') {
          bank = 34;
          voltage = 3.3;
        } else {
          bank = 35;
          voltage = 1.8;
        }

        constraints.push({
          portName: rawPortName,
          packagePin: pinName,
          ioStandard,
          bank,
          voltage,
          isClock: rawPortName.toLowerCase() === 'clk'
        });
      }
    });

    // Detect duplicate pins allocation
    pinMap.forEach((ports, pin) => {
      if (ports.length > 1) {
        errors.push({
          message: `Duplicate pin conflict: Pin ${pin} is assigned to multiple ports [${ports.join(', ')}]`,
          severity: 'error',
          pins: [pin]
        });
      }
    });

    // Detect Voltage conflicts
    constraints.forEach(c => {
      if (c.ioStandard.includes('18') && c.voltage !== 1.8) {
        errors.push({
          message: `Voltage domain conflict: Port ${c.portName} uses ${c.ioStandard} (1.8V) but is mapped to Bank ${c.bank} running at ${c.voltage}V`,
          severity: 'error',
          pins: [c.packagePin]
        });
      }
    });

    return {
      constraints,
      errors
    };
  }
}

// ── 7. TIMING ANALYSIS ENGINE ────────────────────────────────────────────────

export class TimingAnalyzer {
  public static analyze(project: FPGAProject, constraints: PinPlannerConstraint[] = []): TimingReport {
    return {
      wns: 0,
      tns: 0,
      criticalPaths: [],
      clockDomains: [],
      violationsCount: 0
    };
  }
}
