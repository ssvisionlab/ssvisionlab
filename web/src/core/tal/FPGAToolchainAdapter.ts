import { FPGAProject, ConsoleLogEntry, WaveformSignal, ResourceMetrics } from '../../ui/panels/FPGAPlatform/types';
import { EngineeringKernel } from '../kernel/EngineeringKernel';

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

// Internal structures for Verilog parsing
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

export class FPGAToolchainAdapter implements IFPGAToolchainAdapter {
  
  /**
   * Parses Verilog HDL code to construct declarations, assignments, and check syntax.
   */
  public parseVerilogCode(code: string): VerilogParsed {
    const result: VerilogParsed = {
      moduleName: '',
      inputs: [],
      outputs: [],
      regs: [],
      wires: [],
      alwaysBlock: null,
      assignStatements: [],
      errors: [],
      warnings: []
    };

    // Remove comments safely (preserving lines for accurate mapping)
    const cleanCode = code
      .replace(/\/\/.*/g, '') 
      .replace(/\/\*[\s\S]*?\*\//g, '');

    const lines = code.split('\n');
    let moduleCount = 0;
    let endmoduleCount = 0;
    let beginCount = 0;
    let endCount = 0;
    let parenCount = 0;
    let bracketCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('//') || !line) continue;

      // Unbalanced keyword checks
      const moduleMatches = line.match(/\bmodule\b/g);
      if (moduleMatches) moduleCount += moduleMatches.length;
      const endmoduleMatches = line.match(/\bendmodule\b/g);
      if (endmoduleMatches) endmoduleCount += endmoduleMatches.length;
      const beginMatches = line.match(/\bbegin\b/g);
      if (beginMatches) beginCount += beginMatches.length;
      const endMatches = line.match(/\bend\b/g);
      if (endMatches) endCount += endMatches.length;

      for (const char of line) {
        if (char === '(') parenCount++;
        if (char === ')') parenCount--;
        if (char === '[') bracketCount++;
        if (char === ']') bracketCount--;
      }

      // Check missing semicolons on regular statements
      if (line.length > 0 && 
          !line.startsWith('module') && 
          !line.startsWith('endmodule') && 
          !line.startsWith('always') && 
          !line.startsWith('begin') && 
          !line.startsWith('end') && 
          !line.startsWith('if') && 
          !line.startsWith('else') && 
          !line.endsWith(';') && 
          !line.endsWith('begin') && 
          !line.endsWith(',') && 
          !line.endsWith('(') && 
          !line.endsWith(')') && 
          !line.startsWith('`')) {
        const pureLine = line.split('//')[0].trim();
        if (pureLine.length > 0 && !pureLine.endsWith(';') && !pureLine.endsWith('begin') && !pureLine.endsWith(')')) {
          result.errors.push(`hdl/top.v:${i + 1}: syntax error, missing ';'`);
        }
      }
    }

    if (moduleCount !== endmoduleCount) {
      result.errors.push(`hdl/top.v: error: mismatched 'module' (${moduleCount}) and 'endmodule' (${endmoduleCount})`);
    }
    if (beginCount !== endCount) {
      result.errors.push(`hdl/top.v: error: mismatched 'begin' (${beginCount}) and 'end' (${endCount})`);
    }
    if (parenCount !== 0) {
      result.errors.push(`hdl/top.v: error: unbalanced parentheses '(' and ')'`);
    }
    if (bracketCount !== 0) {
      result.errors.push(`hdl/top.v: error: unbalanced square brackets '[' and ']'`);
    }

    // Module name
    const moduleMatch = cleanCode.match(/\bmodule\s+(\w+)/);
    if (moduleMatch) {
      result.moduleName = moduleMatch[1];
    } else {
      result.errors.push("hdl/top.v: error: no module declaration found");
    }

    const parseWidth = (widthStr: string | undefined): number => {
      if (!widthStr) return 1;
      const m = widthStr.match(/\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
      if (m) {
        const msb = parseInt(m[1]);
        const lsb = parseInt(m[2]);
        return Math.abs(msb - lsb) + 1;
      }
      return 1;
    };

    // Extract inputs
    const inputRegex = /\binput\s+(?:wire\s+)?(?:(\[.*?\])\s+)?(\w+)/g;
    let match;
    while ((match = inputRegex.exec(cleanCode)) !== null) {
      result.inputs.push({
        name: match[2],
        width: parseWidth(match[1])
      });
    }

    // Extract outputs
    const outputRegex = /\boutput\s+(?:reg|wire)?\s*(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = outputRegex.exec(cleanCode)) !== null) {
      const isReg = cleanCode.includes(`reg` + ` ` + match[2]) || cleanCode.includes(`output reg` + ` ` + match[2]) || cleanCode.includes(`output reg` + ` ` + `[` + match[1] + `]` + match[2]);
      result.outputs.push({
        name: match[2],
        width: parseWidth(match[1]),
        isReg: isReg || cleanCode.includes(`output reg`)
      });
    }

    // Extract regs
    const regRegex = /\breg\s+(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = regRegex.exec(cleanCode)) !== null) {
      if (!result.outputs.some(o => o.name === match![2]) && !result.regs.some(r => r.name === match![2])) {
        result.regs.push({
          name: match[2],
          width: parseWidth(match[1])
        });
      }
    }

    // Extract wires
    const wireRegex = /\bwire\s+(?:(\[.*?\])\s+)?(\w+)/g;
    while ((match = wireRegex.exec(cleanCode)) !== null) {
      if (!result.inputs.some(i => i.name === match![2]) && !result.outputs.some(o => o.name === match![2]) && !result.wires.some(w => w.name === match![2])) {
        result.wires.push({
          name: match[2],
          width: parseWidth(match[1])
        });
      }
    }

    // Continuous assignments
    const assignRegex = /\bassign\s+(\w+(?:\s*\[\s*\d+\s*\])?)\s*=\s*([^;]+);/g;
    while ((match = assignRegex.exec(cleanCode)) !== null) {
      result.assignStatements.push({
        lhs: match[1].trim(),
        rhs: match[2].trim()
      });
    }

    // Extract always @(posedge clk or posedge rst) block
    const alwaysRegex = /\balways\s*@\s*\(\s*(.*?)\s*\)\s*begin([\s\S]*?)\bend\b/g;
    while ((match = alwaysRegex.exec(cleanCode)) !== null) {
      const trigger = match[1].trim();
      const body = match[2];

      // Find the if (rst) else structure
      const ifRstRegex = /\bif\s*\(\s*(\w+)\s*\)\s*begin([\s\S]*?)end\s*else\s*begin([\s\S]*?)end/d;
      const ifRstMatch = body.match(ifRstRegex);
      if (ifRstMatch) {
        const resetVar = ifRstMatch[1];
        const resetBody = ifRstMatch[2];
        const elseBody = ifRstMatch[3];

        const parseAssignments = (text: string) => {
          const list: Array<{ lhs: string; rhs: string }> = [];
          const assignLineRegex = /(\w+(?:\s*\[\s*\d+\s*\])?)\s*(?:<=|=)\s*([^;]+);/g;
          let lineMatch;
          while ((lineMatch = assignLineRegex.exec(text)) !== null) {
            list.push({
              lhs: lineMatch[1].trim(),
              rhs: lineMatch[2].trim()
            });
          }
          return list;
        };

        result.alwaysBlock = {
          trigger,
          resetVar,
          resetValAssignments: parseAssignments(resetBody),
          elseAssignments: parseAssignments(elseBody)
        };
      }
    }

    // F05: Warning analysis for unused inputs and unassigned outputs
    const allAssignedLhs = new Set<string>();
    result.assignStatements.forEach(stmt => {
      const cleanLhs = stmt.lhs.replace(/\[\s*\d+\s*\]/g, '').trim();
      allAssignedLhs.add(cleanLhs);
    });
    if (result.alwaysBlock) {
      result.alwaysBlock.resetValAssignments.forEach(stmt => {
        const cleanLhs = stmt.lhs.replace(/\[\s*\d+\s*\]/g, '').trim();
        allAssignedLhs.add(cleanLhs);
      });
      result.alwaysBlock.elseAssignments.forEach(stmt => {
        const cleanLhs = stmt.lhs.replace(/\[\s*\d+\s*\]/g, '').trim();
        allAssignedLhs.add(cleanLhs);
      });
    }

    result.outputs.forEach(out => {
      if (!allAssignedLhs.has(out.name)) {
        result.warnings.push(`hdl/top.v: warning: output port '${out.name}' is declared but never assigned. Defaulting to high-impedance (z).`);
      }
    });

    // Unused input analysis
    const rhsCombined = result.assignStatements.map(s => s.rhs).join(' ') + ' ' + 
                       (result.alwaysBlock ? result.alwaysBlock.resetValAssignments.map(s => s.rhs).join(' ') + ' ' + result.alwaysBlock.elseAssignments.map(s => s.rhs).join(' ') : '');
    
    result.inputs.forEach(inp => {
      // Ignore clk/rst for generic unused warning to prevent false positives
      if (inp.name !== 'clk' && inp.name !== 'rst') {
        const regex = new RegExp(`\\b${inp.name}\\b`);
        if (!regex.test(rhsCombined)) {
          result.warnings.push(`hdl/top.v: warning: input port '${inp.name}' is declared but never referenced.`);
        }
      }
    });

    return result;
  }

  private async pollJob(jobId: string, progressCallback?: (progress: number) => void): Promise<any> {
    const kernel = EngineeringKernel.getInstance();
    const startTime = Date.now();
    const timeout = 60000; // 60 seconds timeout
    
    while (Date.now() - startTime < timeout) {
      const res = await kernel.api.getJobStatus(jobId);
      if (progressCallback && typeof res.progress === 'number') {
        progressCallback(res.progress);
      }
      if (res.status === 'Completed' || res.status === 'Failed' || res.status === 'Cancelled') {
        return res;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Job execution timed out on server');
  }

  /**
   * Run standard linter & compiler checks (e.g. iverilog -o top_compiled)
   */
  public async compile(project: FPGAProject): Promise<CompilationResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      let res = await kernel.fpgaService.compileRTL({ project });
      if (res.status === 'Queued' || res.status === 'Running') {
        res = await this.pollJob(res.jobId);
      }

      const logs = (res.logs || []) as ConsoleLogEntry[];
      const success = res.status === 'Completed' && (res.result?.success ?? false);
      const errors = res.result?.errors || logs.filter(l => l.type === 'error');

      return {
        success,
        logs: logs.length > 0 ? logs : (res.result?.logs || []),
        errors,
        diagnostics: res.result?.diagnostics || []
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [{ timestamp: new Date().toLocaleTimeString(), text: `Compiler Error: ${err.message}`, type: 'error' }],
        errors: [{ timestamp: new Date().toLocaleTimeString(), text: err.message, type: 'error' }]
      };
    }
  }

  /**
   * Run simulation (vvp) and parse or generate VCD wave outputs
   */
  public async simulate(project: FPGAProject): Promise<SimulationResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      let res = await kernel.fpgaService.simulateRTL({ project });
      if (res.status === 'Queued' || res.status === 'Running') {
        res = await this.pollJob(res.jobId);
      }

      const success = res.status === 'Completed' && (res.result?.success ?? false);
      const logs = (res.logs || []) as ConsoleLogEntry[];

      return {
        success,
        logs: logs.length > 0 ? logs : (res.result?.logs || []),
        vcdContent: res.result?.vcdContent || '',
        signals: res.result?.signals || (res.result?.vcdContent ? this.parseVcd(res.result.vcdContent) : [])
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [{ timestamp: new Date().toLocaleTimeString(), text: `Simulation Error: ${err.message}`, type: 'error' }],
        vcdContent: '',
        signals: []
      };
    }
  }

  /**
   * Run Yosys technology synthesis
   */
  public async synthesize(project: FPGAProject): Promise<SynthesisResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      let res = await kernel.fpgaService.synthesize(project);
      if (res.status === 'Queued' || res.status === 'Running') {
        res = await this.pollJob(res.jobId);
      }

      const success = res.status === 'Completed' && (res.result?.success ?? false);
      const logs = (res.logs || []) as ConsoleLogEntry[];

      if (!success) {
        throw new Error('Synthesis failed on server');
      }

      return {
        success: true,
        logs: logs.length > 0 ? logs : (res.result?.logs || []),
        metrics: res.result?.metrics || {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        }
      };
    } catch (err: any) {
      throw new Error(`Synthesis Failed: ${err.message}`);
    }
  }

  /**
   * Run nextpnr placement and routing layout solver
   */
  public async placeAndRoute(project: FPGAProject): Promise<PNRResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      let res = await kernel.fpgaService.placeAndRoute(project);
      if (res.status === 'Queued' || res.status === 'Running') {
        res = await this.pollJob(res.jobId);
      }

      const success = res.status === 'Completed' && (res.result?.success ?? false);
      const logs = (res.logs || []) as ConsoleLogEntry[];

      if (!success) {
        throw new Error('Place & Route failed on server');
      }

      return {
        success: true,
        logs: logs.length > 0 ? logs : (res.result?.logs || []),
        metrics: res.result?.metrics || {
          lutsUsed: 0, lutsTotal: 20800,
          ffsUsed: 0, ffsTotal: 41600,
          bramsUsed: 0, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: 0, ioTotal: 106
        }
      };
    } catch (err: any) {
      throw new Error(`Place & Route Failed: ${err.message}`);
    }
  }

  /**
   * Run USB program flashing driver (openFPGALoader)
   */
  public async program(project: FPGAProject, progressCallback: (progress: number) => void): Promise<ProgrammingResult> {
    const kernel = EngineeringKernel.getInstance();
    try {
      const onProgress = (data: any) => {
        if (data && typeof data.progress === 'number') {
          progressCallback(data.progress);
        }
      };
      kernel.subscribe('progress', onProgress);
      let res = await kernel.fpgaService.programBoard({ project, boardId: project.boardId });
      if (res.status === 'Queued' || res.status === 'Running') {
        res = await this.pollJob(res.jobId, progressCallback);
      }
      kernel.unsubscribe('progress', onProgress);

      const success = res.status === 'Completed' && (res.result?.success ?? false);
      const logs = (res.logs || []) as ConsoleLogEntry[];

      return {
        success,
        logs: logs.length > 0 ? logs : (res.result?.logs || [])
      };
    } catch (err: any) {
      return {
        success: false,
        logs: [{ timestamp: new Date().toLocaleTimeString(), text: `Programming Error: ${err.message}`, type: 'error' }]
      };
    }
  }

  /**
   * Parses standard VCD string into structural WaveformSignal objects (Part 6 TAL).
   */
  public parseVcd(vcdText: string): WaveformSignal[] {
    const lines = vcdText.split('\n');
    const signalMap = new Map<string, { name: string; hierarchy: string; values: Array<{ time: number; val: string | number }> }>();
    let currentScope = 'top';
    let currentTime = 0;

    for (let line of lines) {
      line = line.trim();
      if (!line) continue;

      if (line.startsWith('$scope')) {
        const parts = line.split(/\s+/);
        if (parts.length >= 3) {
          currentScope = parts[2];
        }
      } else if (line.startsWith('$var')) {
        const parts = line.split(/\s+/);
        if (parts.length >= 5) {
          const id = parts[3];
          let name = parts[4];
          if (parts[5] && parts[5] !== '$end') {
            name += ' ' + parts[5];
          }
          signalMap.set(id, {
            name,
            hierarchy: currentScope,
            values: []
          });
        }
      } else if (line.startsWith('#')) {
        currentTime = parseInt(line.substring(1));
      } else {
        if (line.startsWith('b') || line.startsWith('B')) {
          const parts = line.split(/\s+/);
          if (parts.length >= 2) {
            const rawVal = parts[0].substring(1); 
            const id = parts[1];
            const sig = signalMap.get(id);
            if (sig) {
              const decimalVal = parseInt(rawVal, 2);
              const hexStr = decimalVal.toString(16);
              sig.values.push({
                time: currentTime,
                val: `4'h${hexStr}`
              });
            }
          }
        } else {
          const valChar = line.charAt(0);
          const id = line.substring(1);
          const sig = signalMap.get(id);
          if (sig) {
            sig.values.push({
              time: currentTime,
              val: valChar === '1' ? 1 : valChar === '0' ? 0 : valChar
            });
          }
        }
      }
    }

    return Array.from(signalMap.values());
  }


}
