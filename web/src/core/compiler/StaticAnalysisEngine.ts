import { 
  EngineeringDatabase, 
  ModuleRecord, 
  PortNode, 
  ParameterNode, 
  DeclarationNode, 
  ContinuousAssignNode, 
  AlwaysBlockNode, 
  InstanceDeclarationNode, 
  SourceLocation 
} from './CompilerFrontEnd';
import { HDLDiagnostic } from '../tal/fpgaEngine';

export interface ResourceMetrics {
  luts: number;
  ffs: number;
  dsps: number;
  brams: number;
}

export interface ComplexityRecord {
  cyclomaticComplexity: number;
  fanIn: number;
  fanOut: number;
  nestingDepth: number;
}

export class StaticAnalysisEngine {
  private db: EngineeringDatabase;
  private diagnostics: HDLDiagnostic[] = [];

  constructor() {
    this.db = EngineeringDatabase.getInstance();
  }

  public static analyze(): HDLDiagnostic[] {
    const engine = new StaticAnalysisEngine();
    return engine.runAnalysis();
  }

  private runAnalysis(): HDLDiagnostic[] {
    this.diagnostics = [];
    this.db.modules.forEach((mod, name) => {
      this.analyzeModule(mod);
    });
    return this.diagnostics;
  }

  private addDiagnostic(
    mod: ModuleRecord,
    loc: SourceLocation,
    severity: 'error' | 'warning',
    code: string,
    message: string,
    symbol?: string,
    ruleName?: string,
    fixSuggestion?: string,
    relatedSymbols?: string[]
  ) {
    this.diagnostics.push({
      line: loc.line,
      column: loc.column,
      endLine: loc.line,
      endColumn: loc.column + (symbol ? symbol.length : 5),
      severity,
      message,
      code,
      file: loc.file,
      module: mod.name,
      symbol,
      // Custom extended fields for AI/Database integrations
      ...({
        rule: ruleName || code,
        fixSuggestion: fixSuggestion || "Consult design specification.",
        relatedSymbols: relatedSymbols || []
      } as any)
    });
  }

  private analyzeModule(mod: ModuleRecord) {
    const isTb = mod.sourceFile.includes('tb_') || mod.sourceFile.includes('_tb') || mod.sourceFile.includes('testbench') || mod.name.toLowerCase().includes('tb') || mod.name.toLowerCase().includes('testbench');
    if (isTb) return;

    const bodyTokens = mod.alwaysBlocks.map(b => b.body).join('\n') + '\n' + 
                      mod.assigns.map(a => a.lhs + ' = ' + a.rhs).join('\n');
    
    // Build symbol map and driver/receiver mappings
    const symbols = new Map<string, { type: string; width: number; loc: SourceLocation }>();
    const drivers = new Map<string, Array<{ type: string; loc: SourceLocation }>>();
    const receivers = new Map<string, Array<{ type: string; loc: SourceLocation }>>();

    mod.ports.forEach(p => {
      symbols.set(p.name, { type: 'port_' + p.direction, width: p.width, loc: p.loc });
      if (p.direction === 'input') {
        drivers.set(p.name, [{ type: 'input_port', loc: p.loc }]);
      } else {
        receivers.set(p.name, [{ type: 'output_port', loc: p.loc }]);
      }
    });

    mod.parameters.forEach(p => {
      symbols.set(p.name, { type: 'parameter', width: 32, loc: p.loc });
    });

    mod.signals.forEach(s => {
      symbols.set(s.name, { type: s.declType, width: s.width, loc: s.loc });
    });

    // Helper to extract identifiers from text using lexer-style boundaries without regex replacement
    const extractIds = (text: string): string[] => {
      const ids: string[] = [];
      const parts = text.split(/[^a-zA-Z0-9_]+/);
      const reserved = new Set([
        'begin', 'end', 'if', 'else', 'case', 'endcase', 'default', 'assign', 'always', 
        'always_ff', 'always_comb', 'always_latch', 'posedge', 'negedge', 'or', 'and'
      ]);
      parts.forEach(p => {
        const trimmed = p.trim();
        if (trimmed && !reserved.has(trimmed) && isNaN(Number(trimmed)) && !trimmed.startsWith("'")) {
          ids.push(trimmed);
        }
      });
      return ids;
    };

    // ── 1. UNUSED SIGNAL DETECTION ──
    const referencedCounts = new Map<string, number>();
    symbols.forEach((_, name) => referencedCounts.set(name, 0));

    // Scan body text of always blocks, assigns, and instance connections
    mod.assigns.forEach(a => {
      extractIds(a.rhs).forEach(id => {
        if (referencedCounts.has(id)) {
          referencedCounts.set(id, referencedCounts.get(id)! + 1);
          if (!receivers.has(id)) receivers.set(id, []);
          receivers.get(id)!.push({ type: 'assign_rhs', loc: a.loc });
        }
      });
      const lhsClean = a.lhs.split('[')[0].trim();
      if (referencedCounts.has(lhsClean)) {
        if (!drivers.has(lhsClean)) drivers.set(lhsClean, []);
        const hasSlice = a.lhs.includes('[');
        drivers.get(lhsClean)!.push({ type: hasSlice ? 'assign_lhs_sliced' : 'assign_lhs', loc: a.loc });
      }
    });

    mod.alwaysBlocks.forEach(b => {
      extractIds(b.body).forEach(id => {
        if (referencedCounts.has(id)) {
          referencedCounts.set(id, referencedCounts.get(id)! + 1);
          if (!receivers.has(id)) receivers.set(id, []);
          receivers.get(id)!.push({ type: 'always_read', loc: b.loc });
        }
      });
      // Parse procedural lhs assignments in body
      const bodyLines = b.body.split(';');
      const assignedInBlock = new Set<string>();
      bodyLines.forEach(line => {
        const assignParts = line.split(/<=|=/);
        if (assignParts.length > 1) {
          const lhsClean = assignParts[0].split('[')[0].trim();
          if (referencedCounts.has(lhsClean) && !assignedInBlock.has(lhsClean)) {
            assignedInBlock.add(lhsClean);
            if (!drivers.has(lhsClean)) drivers.set(lhsClean, []);
            drivers.get(lhsClean)!.push({ type: 'always_lhs', loc: b.loc });
          }
        }
      });
    });

    mod.instances.forEach(inst => {
      inst.connections.forEach(conn => {
        const sigClean = conn.signal.split('[')[0].trim();
        if (referencedCounts.has(sigClean)) {
          referencedCounts.set(sigClean, referencedCounts.get(sigClean)! + 1);
          const targetMod = this.db.modules.get(inst.moduleType);
          const targetPort = targetMod?.ports.find(p => p.name === conn.port);
          if (targetPort) {
            if (targetPort.direction === 'output') {
              if (!drivers.has(sigClean)) drivers.set(sigClean, []);
              drivers.get(sigClean)!.push({ type: 'instance_output', loc: conn.loc });
            } else {
              if (!receivers.has(sigClean)) receivers.set(sigClean, []);
              receivers.get(sigClean)!.push({ type: 'instance_input', loc: conn.loc });
            }
          }
        }
      });
    });

    symbols.forEach((sym, name) => {
      if (name === 'clk' || name === 'clock' || name === 'rst' || name === 'reset' || name === 'rst_n' || name === 'rstn') return;
      const isPort = mod.ports.some(p => p.name === name);
      if (isPort) return; // Ports are valid drivers/sinks, never "unused symbols"
      const count = referencedCounts.get(name) || 0;
      if (count === 0) {
        this.addDiagnostic(
          mod,
          sym.loc,
          'warning',
          'DRC_WRN_UNUSED',
          `Unused symbol detection: Net or symbol '${name}' of type '${sym.type}' is declared but never referenced.`,
          name,
          'Unused Signal Detection',
          `Suggest removal of unused signal '${name}' to clean up code and optimize hardware resources.`,
          []
        );
      }
    });

    // ── 2. UNDRIVEN NETS ──
    symbols.forEach((sym, name) => {
      const isInputPort = mod.ports.some(p => p.name === name && p.direction === 'input');
      if (isInputPort) return; // Input ports are valid drivers

      if (sym.type === 'wire') {
        const hasDriver = drivers.has(name) && drivers.get(name)!.length > 0;
        if (!hasDriver) {
          this.addDiagnostic(
            mod,
            sym.loc,
            'error',
            'DRC_ERR_UNDRIVEN',
            `Undriven net: Wire '${name}' has no drivers or output port connections. It will float or synthesis will optimize it away.`,
            name,
            'Undriven Nets Check',
            `Verify driver exists. Add continuous 'assign' or connect to an output port of a submodule instance.`,
            []
          );
        }
      }
    });

    // ── 3. UNCONNECTED OUTPUTS ──
    mod.instances.forEach(inst => {
      const targetMod = this.db.modules.get(inst.moduleType);
      if (targetMod) {
        targetMod.ports.forEach(port => {
          if (port.direction === 'output') {
            const connected = inst.connections.some(c => c.port === port.name && c.signal.trim() !== '');
            if (!connected) {
              this.addDiagnostic(
                mod,
                inst.loc,
                'warning',
                'DRC_WRN_UNCONNECTED_OUT',
                `Unconnected output port: Submodule output port '${port.name}' on instance '${inst.instanceName}' (of type '${inst.moduleType}') is never connected.`,
                inst.instanceName,
                'Unconnected Outputs Check',
                `Connect the output port '.${port.name}(<signal_name>)' to a declared wire/reg to capture results.`,
                [port.name]
              );
            }
          }
        });
      }
    });

    // ── 4. MULTIPLE DRIVERS ──
    drivers.forEach((drList, name) => {
      const continuousDrivers = drList.filter(d => d.type === 'assign_lhs' || d.type === 'instance_output');
      const slicedDrivers = drList.filter(d => d.type === 'assign_lhs_sliced');
      const proceduralDrivers = drList.filter(d => d.type === 'always_lhs');
      
      let hasConflict = false;
      let errorMsg = `Multiple drivers conflict on net '${name}': `;
      
      if (proceduralDrivers.length > 0 && (continuousDrivers.length > 0 || slicedDrivers.length > 0)) {
        hasConflict = true;
        errorMsg += `Mixed continuous assignments and procedural blocks assign to this net, which is illegal in synthesis.`;
      } else if (proceduralDrivers.length > 1) {
        hasConflict = true;
        errorMsg += `Net is procedurally driven in multiple separate always blocks. Always assign a register in exactly one procedural block.`;
      } else if (continuousDrivers.length > 1) {
        hasConflict = true;
        errorMsg += `Net is driven by ${continuousDrivers.length} continuous assignments simultaneously.`;
      } else if (continuousDrivers.length > 0 && slicedDrivers.length > 0) {
        hasConflict = true;
        errorMsg += `Net has mixed full-bus and bit-sliced continuous assignments, which creates a driver conflict.`;
      }

      if (hasConflict) {
        const symRecord = symbols.get(name);
        this.addDiagnostic(
          mod,
          symRecord?.loc || drList[0].loc,
          'error',
          'DRC_ERR_MULTI_DRIVER',
          errorMsg,
          name,
          'Multiple Drivers Detection',
          `Ensure '${name}' is assigned in exactly one always block or exactly one continuous assignment.`,
          drList.map(d => d.type)
        );
      }
    });

    // ── 5. WIDTH ANALYSIS ──
    mod.assigns.forEach(a => {
      const lhsClean = a.lhs.split('[')[0].trim();
      const lhsSym = symbols.get(lhsClean);
      if (lhsSym) {
        const lhsWidth = lhsSym.width;
        let rhsWidth = 0;
        
        // Extract width of simple RHS components or concatenations
        const rhsIds = extractIds(a.rhs);
        if (a.rhs.includes('{') && a.rhs.includes('}')) {
          // Inferred concatenation
          rhsIds.forEach(id => {
            const subSym = symbols.get(id);
            if (subSym) rhsWidth += subSym.width;
          });
        } else if (rhsIds.length === 1) {
          const subSym = symbols.get(rhsIds[0]);
          if (subSym) rhsWidth = subSym.width;
        }

        // Try parsing hex/bin literals in Verilog format (e.g. 16'hABCD)
        const sizeMatch = a.rhs.match(/(\d+)\s*'[hHbBdDoO]/);
        if (sizeMatch) {
          rhsWidth = parseInt(sizeMatch[1]);
        }

        if (rhsWidth > 0 && lhsWidth !== rhsWidth) {
          if (lhsWidth < rhsWidth) {
            this.addDiagnostic(
              mod,
              a.loc,
              'warning',
              'DRC_WRN_WIDTH_MISMATCH',
              `Width mismatch (truncation): continuous assignment to '${lhsClean}' has width ${lhsWidth} but RHS has width ${rhsWidth}. Values will be truncated.`,
              lhsClean,
              'Width Mismatch and Truncation',
              `Re-size '${lhsClean}' or RHS components to match exactly. Use slice notation or bit padding if intentional.`,
              [rhsIds.join(', ')]
            );
          } else {
            this.addDiagnostic(
              mod,
              a.loc,
              'warning',
              'DRC_WRN_WIDTH_MISMATCH',
              `Width mismatch (extension): continuous assignment to '${lhsClean}' has width ${lhsWidth} but RHS has width ${rhsWidth}. Values will be zero/sign extended.`,
              lhsClean,
              'Width Mismatch and Extension',
              `Check if zero or sign extension is intentional. Prefer explicit concatenation or size specifier to prevent compiler warnings.`,
              [rhsIds.join(', ')]
            );
          }
        }
      }
    });

    // Submodule port width mismatch
    mod.instances.forEach(inst => {
      const targetMod = this.db.modules.get(inst.moduleType);
      if (targetMod) {
        inst.connections.forEach(conn => {
          const targetPort = targetMod.ports.find(p => p.name === conn.port);
          const localSigClean = conn.signal.split('[')[0].trim();
          const localSigSym = symbols.get(localSigClean);
          
          if (targetPort && localSigSym) {
            if (targetPort.width !== localSigSym.width) {
              this.addDiagnostic(
                mod,
                conn.loc,
                'warning',
                'DRC_WRN_WIDTH_MISMATCH',
                `Port connection width mismatch: submodule port '${conn.port}' of module '${inst.moduleType}' has width ${targetPort.width}, but connected local signal '${localSigClean}' has width ${localSigSym.width}.`,
                conn.port,
                'Submodule Port Bus Mismatch',
                `Modify local wire or submodule port definition. Ensure matching bit widths for secure bus transmissions.`,
                [localSigClean]
              );
            }
          }
        });
      }
    });

    // ── 6. LATCH DETECTION ──
    mod.alwaysBlocks.forEach(b => {
      if (b.blockType === 'always_comb' || b.blockType === 'always_latch' || (b.blockType === 'always' && b.sensitivity.length === 0)) {
        // Combinational always block
        const bodyLines = b.body.split(';');
        const assignedVars = new Set<string>();
        bodyLines.forEach(l => {
          const assignParts = l.split(/<=|=/);
          if (assignParts.length > 1) {
            assignedVars.add(assignParts[0].split('[')[0].trim());
          }
        });

        // Scan if statements without else
        assignedVars.forEach(v => {
          if (b.body.includes('if') && !b.body.includes('else')) {
            this.addDiagnostic(
              mod,
              b.loc,
              'warning',
              'DRC_WRN_LATCH',
              `Inferred latch on signal '${v}' inside combinational block. Variable is assigned inside an conditional 'if' block but lacks an matching 'else' statement, causing compiler to infer a latch to hold previous state.`,
              v,
              'Combinational Latch Prevention',
              `Inferred latches limit clock speeds and complicate timing. Add an explicit 'else' block assigning a default fallback value to variable '${v}'.`,
              []
            );
          }
          if (b.body.includes('case') && !b.body.includes('default')) {
            this.addDiagnostic(
              mod,
              b.loc,
              'warning',
              'DRC_WRN_LATCH',
              `Inferred latch on signal '${v}' inside combinational 'case' statement. The case statement lacks a 'default' branch, making assignments incomplete.`,
              v,
              'Combinational Latch Prevention',
              `Add a 'default:' state to the case block to guarantee safe default behavior and clean gates synthesis.`,
              []
            );
          }
        });
      }
    });

    // ── 7. COMBINATIONAL LOOP DETECTION ──
    const combAdjList = new Map<string, string[]>();
    mod.assigns.forEach(a => {
      const lhsClean = a.lhs.split('[')[0].trim();
      if (!combAdjList.has(lhsClean)) combAdjList.set(lhsClean, []);
      extractIds(a.rhs).forEach(id => {
        if (symbols.has(id)) {
          combAdjList.get(lhsClean)!.push(id);
        }
      });
    });

    // Simple Cycle Detection in Combinational Assignments (DFS)
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const path: string[] = [];
    let loopDetected = false;

    const dfsCycle = (curr: string): boolean => {
      visited.add(curr);
      recStack.add(curr);
      path.push(curr);

      const neighbors = combAdjList.get(curr) || [];
      for (const n of neighbors) {
        if (!visited.has(n)) {
          if (dfsCycle(n)) return true;
        } else if (recStack.has(n)) {
          path.push(n);
          loopDetected = true;
          return true;
        }
      }

      path.pop();
      recStack.delete(curr);
      return false;
    };

    combAdjList.forEach((_, key) => {
      if (!visited.has(key) && !loopDetected) {
        dfsCycle(key);
      }
    });

    if (loopDetected && path.length > 0) {
      const loopPathStr = path.join(' -> ');
      const symRecord = symbols.get(path[0]);
      this.addDiagnostic(
        mod,
        symRecord?.loc || mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: mod.sourceFile },
        'error',
        'DRC_ERR_COMB_LOOP',
        `Critical combinational feedback loop detected: ${loopPathStr}. This feedback loop does not pass through any registers, leading to unstable oscillations, setup timing crashes, and physical hardware hazard conditions.`,
        path[0],
        'Combinational Loop Check',
        `Break the feedback loop path. Insert a sequential register clocked by a system flip-flop to synchronize states.`,
        path
      );
    }

    // ── 8. CLOCK ANALYSIS ──
    const clockSignals: string[] = [];
    mod.ports.forEach(p => {
      if (p.name.toLowerCase().includes('clk') || p.name.toLowerCase().includes('clock')) {
        clockSignals.push(p.name);
      }
    });

    // Detect clocked always blocks
    const triggers: string[] = [];
    mod.alwaysBlocks.forEach(b => {
      b.sensitivity.forEach(s => {
        if (s.type === 'posedge' || s.type === 'negedge') {
          triggers.push(s.signal);
          if (!clockSignals.includes(s.signal)) clockSignals.push(s.signal);
        }
      });
    });

    const multipleClocks = clockSignals.length > 1;
    if (multipleClocks) {
      this.addDiagnostic(
        mod,
        mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: mod.sourceFile },
        'warning',
        'DRC_INF_CLOCK',
        `Multiple clock domains detected inside module: [${clockSignals.join(', ')}]. Multi-clock layouts require Clock Domain Crossing (CDC) synchronizers to prevent signal skewing.`,
        clockSignals[0],
        'Clock Analysis & Tree',
        `Double-check clock assignments. Verify that asynchronous signals are not incorrectly used as clock edge triggers.`,
        clockSignals
      );
    }

    // Clock gating detection
    mod.assigns.forEach(a => {
      const isClockGated = clockSignals.some(clk => a.rhs.includes(clk)) && 
                          (a.rhs.includes('&') || a.rhs.includes('|'));
      if (isClockGated) {
        const lhsClean = a.lhs.split('[')[0].trim();
        this.addDiagnostic(
          mod,
          a.loc,
          'warning',
          'DRC_INF_CLOCK',
          `Clock gating circuit detected on '${lhsClean}': clock signal is combined with logic operators. This creates setup/hold timing skew.`,
          lhsClean,
          'Clock Gating Check',
          `Use clock enablement pins on standard flip-flops instead of logic gating the clock signal directly.`,
          []
        );
      }
    });

    // ── 9. RESET ANALYSIS ──
    const resetPorts = mod.ports.filter(p => p.name.toLowerCase().includes('rst') || p.name.toLowerCase().includes('reset'));
    const sequentialBlocks = mod.alwaysBlocks.filter(b => b.sensitivity.some(s => s.type === 'posedge' || s.type === 'negedge'));
    
    if (resetPorts.length === 0 && sequentialBlocks.length > 0) {
      this.addDiagnostic(
        mod,
        sequentialBlocks[0].loc,
        'warning',
        'DRC_WRN_RESET',
        `Missing global reset: Module contains sequential flip-flops but has no dedicated reset signal port. Register start values will be unpredictable.`,
        'clk',
        'Reset Signal Verification',
        `Add a 'rst' or 'rst_n' port to module, and initialize register values on active reset level.`,
        []
      );
    }

    // Polarity check
    resetPorts.forEach(rst => {
      const isActiveLow = rst.name.toLowerCase().includes('n') || rst.name.toLowerCase().includes('l');
      sequentialBlocks.forEach(b => {
        b.sensitivity.forEach(s => {
          if (s.signal === rst.name) {
            // Check polarity mismatch
            const triggerMismatch = (isActiveLow && s.type === 'posedge') || (!isActiveLow && s.type === 'negedge');
            if (triggerMismatch) {
              this.addDiagnostic(
                mod,
                b.loc,
                'warning',
                'DRC_WRN_RESET',
                `Reset polarity mismatch: reset port '${rst.name}' is trigger on '${s.type}' but its naming implies active-${isActiveLow ? 'low' : 'high'} reset.`,
                rst.name,
                'Reset Polarity Analysis',
                `Sync reset edge trigger with naming structure. Active-low reset must trigger on 'negedge', active-high on 'posedge'.`,
                []
              );
            }
          }
        });
      });
    });

    // ── 10. FSM ANALYSIS ──
    const stateParams = mod.parameters.filter(p => p.name.toLowerCase().includes('state') || p.name.toLowerCase().includes('idle') || p.name.toLowerCase().includes('state_'));
    const hasStateReg = Array.from(symbols.keys()).some(k => k.toLowerCase().includes('state') || k.toLowerCase().includes('curr') || k.toLowerCase().includes('next'));
    
    if (stateParams.length > 0 && hasStateReg) {
      // Look for duplicate state encodings
      const valuesSeen = new Map<string, string>();
      stateParams.forEach(p => {
        if (valuesSeen.has(p.value)) {
          this.addDiagnostic(
            mod,
            p.loc,
            'warning',
            'DRC_WRN_FSM',
            `FSM duplicate encoding: parameters '${p.name}' and '${valuesSeen.get(p.value)}' are both assigned value '${p.value}', creating overlapping state spaces.`,
            p.name,
            'Finite State Machine (FSM) Analysis',
            `Re-assign unique binary or one-hot encodings to each state identifier.`,
            [valuesSeen.get(p.value)!]
          );
        } else {
          valuesSeen.set(p.value, p.name);
        }
      });

      // Scan case statements for default branch
      mod.alwaysBlocks.forEach(b => {
        if (b.body.includes('case') && b.body.includes('state')) {
          if (!b.body.includes('default')) {
            this.addDiagnostic(
              mod,
              b.loc,
              'warning',
              'DRC_WRN_FSM',
              `FSM incomplete transition case: case block scanning state variable has no 'default' fallback transition. Unreachable or undefined state codes may lock up FSM.`,
              'case',
              'FSM Default Branch Check',
              `Add a 'default:' statement resetting the FSM state machine to IDLE / reset state.`,
              []
            );
          }
        }
      });
    }

    // ── 11. CDC ANALYSIS ──
    if (multipleClocks && sequentialBlocks.length > 1) {
      // Check if a signal clocked in clkA domain is read in clkB domain
      const writeDomains = new Map<string, string>(); // signal -> clock
      const readDomains = new Map<string, string[]>(); // signal -> clocks[]

      sequentialBlocks.forEach(b => {
        const clkEvent = b.sensitivity.find(s => s.type === 'posedge' || s.type === 'negedge');
        if (clkEvent) {
          const clk = clkEvent.signal;
          // Determine assigned signals in block
          b.body.split(';').forEach(l => {
            const assignParts = l.split(/<=|=/);
            if (assignParts.length > 1) {
              const lhs = assignParts[0].split('[')[0].trim();
              if (symbols.has(lhs)) writeDomains.set(lhs, clk);
            }
          });

          // Determine read signals in block
          extractIds(b.body).forEach(id => {
            if (symbols.has(id)) {
              if (!readDomains.has(id)) readDomains.set(id, []);
              if (!readDomains.get(id)!.includes(clk)) {
                readDomains.get(id)!.push(clk);
              }
            }
          });
        }
      });

      // Identify unsafe crossings
      writeDomains.forEach((writeClk, signal) => {
        const readers = readDomains.get(signal) || [];
        readers.forEach(readClk => {
          if (readClk !== writeClk) {
            // Check if there is a synchronizer declared for this crossing
            // A simple heuristic: check if there's a shift register chain matching 'sync' or 'cdc'
            const hasSyncInModule = Array.from(symbols.keys()).some(k => k.toLowerCase().includes(signal.toLowerCase() + '_sync') || k.toLowerCase().includes(signal.toLowerCase() + '_r'));
            if (!hasSyncInModule) {
              const sigSym = symbols.get(signal);
              this.addDiagnostic(
                mod,
                sigSym?.loc || sequentialBlocks[0].loc,
                'warning',
                'DRC_WRN_CDC',
                `Unsafe Clock Domain Crossing (CDC): signal '${signal}' is driven in clock domain '${writeClk}' but read directly in clock domain '${readClk}' without a double-flop synchronizer register. Metastability is extremely likely.`,
                signal,
                'Clock Domain Crossing (CDC) Check',
                `Introduce a standard dual flip-flop synchronizer clocked by '${readClk}' to resolve metastability and settle output signals securely.`,
                [writeClk, readClk]
              );
            }
          }
        });
      });
    }

    // ── 12. TRI-STATE ANALYSIS ──
    const tristateSignals: string[] = [];
    mod.assigns.forEach(a => {
      if (a.rhs.includes('bz') || a.rhs.includes('z') || a.rhs.includes('Z')) {
        const lhsClean = a.lhs.split('[')[0].trim();
        tristateSignals.push(lhsClean);
      }
    });

    tristateSignals.forEach(ts => {
      const symRecord = symbols.get(ts);
      if (symRecord && symRecord.type !== 'inout' && symRecord.type !== 'port_inout' && symRecord.type !== 'wire') {
        this.addDiagnostic(
          mod,
          symRecord.loc,
          'error',
          'DRC_ERR_TRISTATE',
          `Illegal tri-state driver: Tri-state High-Z 'bz assigned to '${ts}', but it is declared as '${symRecord.type}' instead of 'wire' or 'inout'. Tri-states require bus wires.`,
          ts,
          'Tri-State Bus Analysis',
          `Re-declare signal '${ts}' as wire or change module port to inout bidirection.`,
          []
        );
      }
    });

    // ── 13. CONSTANT PROPAGATION ──
    mod.assigns.forEach(a => {
      const isConstTied = a.rhs.trim() === "1'b0" || a.rhs.trim() === "0" || 
                          a.rhs.trim() === "1'b1" || a.rhs.trim() === "1";
      if (isConstTied) {
        const lhsClean = a.lhs.split('[')[0].trim();
        this.addDiagnostic(
          mod,
          a.loc,
          'warning',
          'DRC_WRN_CONSTANT',
          `Constant propagation: signal '${lhsClean}' is permanently tied to a constant value '${a.rhs.trim()}'. Unused logic or dead branches may be optimized away during gate synthesis.`,
          lhsClean,
          'Constant Propagation Analysis',
          `If this net serves as a configuration flag, keep as is. Otherwise, review logic to ensure dynamic assignment values.`,
          []
        );
      }
    });

    // Dead branches checker (if(0))
    mod.alwaysBlocks.forEach(b => {
      if (b.body.includes('if (0') || b.body.includes("if (1'b0")) {
        this.addDiagnostic(
          mod,
          b.loc,
          'warning',
          'DRC_WRN_CONSTANT',
          `Constant dead branch detected inside procedural block: condition 'if(0)' evaluates to constant false. Code inside will never execute.`,
          'if',
          'Dead Code & Constant Conditions',
          `Remove dead code or correct the conditional expression to restore program flow.`,
          []
        );
      }
    });

    // ── 15. COMPLEXITY METRICS ──
    const metrics = this.calculateComplexity(mod);
    const firstPortLoc = mod.ports[0]?.loc || { line: 1, column: 1, offset: 0, file: mod.sourceFile };
    this.addDiagnostic(
      mod,
      firstPortLoc,
      'warning',
      'DRC_INF_COMPLEXITY',
      `Complexity metrics for module '${mod.name}': [Cyclomatic Complexity: ${metrics.cyclomaticComplexity}, Fan-In: ${metrics.fanIn}, Fan-Out: ${metrics.fanOut}, Max Nesting Depth: ${metrics.nestingDepth}].`,
      mod.name,
      'Engineering Complexity Metrics',
      `High cyclomatic complexity (> 10) increases regression risks. Segment logic into smaller submodules.`,
      []
    );
  }

  private calculateComplexity(mod: ModuleRecord): ComplexityRecord {
    let cyclomaticComplexity = 1;
    let fanIn = 0;
    let fanOut = 0;
    let nestingDepth = 1;

    mod.ports.forEach(p => {
      if (p.direction === 'input') fanIn++;
      else if (p.direction === 'output') fanOut++;
      else {
        fanIn++;
        fanOut++;
      }
    });

    // Cyclomatic complexity: +1 for each conditional branch
    const body = mod.alwaysBlocks.map(b => b.body).join('\n') + '\n' + 
                 mod.assigns.map(a => a.lhs + ' = ' + a.rhs).join('\n');
    
    // Scan if, case items, ternaries
    const ifMatches = body.match(/\bif\b/g);
    if (ifMatches) cyclomaticComplexity += ifMatches.length;

    const caseItemMatches = body.match(/:/g); // Heuristic for case items
    if (caseItemMatches) cyclomaticComplexity += Math.min(20, caseItemMatches.length);

    const ternaryMatches = body.match(/\?/g);
    if (ternaryMatches) cyclomaticComplexity += ternaryMatches.length;

    // Nesting depth
    let maxNesting = 1;
    mod.alwaysBlocks.forEach(b => {
      let currentDepth = 1;
      const lines = b.body.split('\n');
      lines.forEach(l => {
        if (l.includes('if') || l.includes('case')) {
          currentDepth++;
        }
        if (l.includes('end') && currentDepth > 1) {
          // decrement nested level heuristic
        }
        if (currentDepth > maxNesting) maxNesting = currentDepth;
      });
    });
    nestingDepth = maxNesting;

    return { cyclomaticComplexity, fanIn, fanOut, nestingDepth };
  }

  public static generateReports(diagnostics: HDLDiagnostic[], files: Record<string, any>) {
    const errorCount = diagnostics.filter(d => d.severity === 'error').length;
    const infoCount = diagnostics.filter(d => d.code.startsWith('DRC_INF_')).length;
    const warningCount = diagnostics.length - errorCount - infoCount;

    // ── 1. JSON Report ──
    const jsonReport = {
      summary: {
        totalIssues: diagnostics.length,
        errors: errorCount,
        warnings: warningCount,
        info: infoCount,
        timestamp: new Date().toISOString()
      },
      diagnostics: diagnostics.map(d => ({
        code: d.code,
        severity: d.severity,
        message: d.message,
        file: d.file,
        line: d.line,
        column: d.column,
        module: d.module,
        symbol: d.symbol,
        rule: (d as any).rule || d.code,
        fixSuggestion: (d as any).fixSuggestion || "Verify design logic.",
        relatedSymbols: (d as any).relatedSymbols || []
      }))
    };
    const jsonStr = JSON.stringify(jsonReport, null, 2);

    // ── 2. Markdown Report ──
    let mdStr = `# 🛡️ SSVisionLab Design Rule Checker (DRC) Report\n\n`;
    mdStr += `**Timestamp:** \`${new Date().toLocaleString()}\`  \n`;
    mdStr += `**Analysis Status:** ${errorCount === 0 ? '🟢 PASSED' : '🔴 FAILED'}  \n\n`;
    
    mdStr += `## 📊 Summary Metrics\n\n`;
    mdStr += `| Severity | Count | Status |\n`;
    mdStr += `| :--- | :---: | :--- |\n`;
    mdStr += `| 🛑 **Errors** | ${errorCount} | ${errorCount === 0 ? 'Passed' : 'Action Required'} |\n`;
    mdStr += `| ⚠️ **Warnings** | ${warningCount} | ${warningCount < 3 ? 'Acceptable' : 'Refactoring Suggested'} |\n`;
    mdStr += `| ℹ️ **Metrics & Info** | ${infoCount} | Information Only |\n\n`;

    mdStr += `## 🔍 Detailed Diagnostics\n\n`;
    if (diagnostics.length === 0) {
      mdStr += `✨ *No issues detected! Clean design.*  \n`;
    } else {
      diagnostics.forEach((d, idx) => {
        const sevEmoji = d.severity === 'error' ? '🛑' : (d.code.startsWith('DRC_INF_') ? 'ℹ️' : '⚠️');
        mdStr += `### ${idx + 1}. [${d.code}] ${d.message}\n`;
        mdStr += `- **File:** \`${d.file || 'unknown'}\` (Line ${d.line}, Col ${d.column})\n`;
        mdStr += `- **Module:** \`${d.module || 'N/A'}\` | **Symbol:** \`${d.symbol || 'N/A'}\`\n`;
        mdStr += `- **Rule category:** \`${(d as any).rule || 'DRC'}\`\n`;
        mdStr += `- **💡 Fix Suggestion:** *${(d as any).fixSuggestion || 'Check documentation.'}*\n\n`;
      });
    }

    // ── 3. HTML Report ──
    let htmlStr = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>DRC Static Analysis Report</title>
  <style>
    body {
      background-color: #0c0f17;
      color: #cccccc;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      margin: 0;
      padding: 40px 20px;
    }
    .container {
      max-width: 1100px;
      margin: 0 auto;
    }
    .header {
      border-bottom: 1px solid #1e293b;
      padding-bottom: 24px;
      margin-bottom: 32px;
    }
    h1 {
      color: #ffffff;
      font-size: 28px;
      margin: 0 0 8px 0;
      background: linear-gradient(90deg, #38bdf8, #67e8f9);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .meta {
      font-size: 13px;
      color: #64748b;
      display: flex;
      gap: 16px;
    }
    .badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .badge-passed { background: #065f46; color: #34d399; }
    .badge-failed { background: #7f1d1d; color: #fca5a5; }
    
    .grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      margin-bottom: 40px;
    }
    .card {
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 8px;
      padding: 20px;
      text-align: center;
    }
    .card-title {
      font-size: 12px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 8px;
    }
    .card-value {
      font-size: 32px;
      font-weight: bold;
      color: #ffffff;
    }
    .value-errors { color: #f87171; }
    .value-warnings { color: #fbbf24; }
    .value-info { color: #38bdf8; }

    table {
      width: 100%;
      border-collapse: collapse;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 40px;
    }
    th, td {
      padding: 12px 16px;
      text-align: left;
      font-size: 13px;
    }
    th {
      background: #1f2937;
      color: #9ca3af;
      text-transform: uppercase;
      font-size: 11px;
      letter-spacing: 0.5px;
    }
    tr {
      border-bottom: 1px solid #1f2937;
    }
    tr:last-child {
      border-bottom: none;
    }
    .row-error { border-left: 4px solid #ef4444; }
    .row-warning { border-left: 4px solid #f59e0b; }
    .row-info { border-left: 4px solid #06b6d4; }

    .code-badge {
      font-family: monospace;
      background: #1e293b;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 12px;
      color: #e2e8f0;
    }
    .fix-box {
      background: #0f172a;
      border: 1px dashed #334155;
      padding: 10px;
      border-radius: 6px;
      margin-top: 6px;
      font-size: 12px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>DRC Static Analysis & Verification Report</h1>
      <div class="meta">
        <span>Generated: ${new Date().toLocaleString()}</span>
        <span>Status: <span class="badge ${errorCount === 0 ? 'badge-passed' : 'badge-failed'}">${errorCount === 0 ? 'PASSED' : 'ACTION REQUIRED'}</span></span>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="card-title">Errors</div>
        <div class="card-value value-errors">${errorCount}</div>
      </div>
      <div class="card">
        <div class="card-title">Warnings</div>
        <div class="card-value value-warnings">${warningCount}</div>
      </div>
      <div class="card">
        <div class="card-title">Metrics & Info</div>
        <div class="card-value value-info">${infoCount}</div>
      </div>
    </div>

    <h2>🔍 Issue Logs</h2>
    <table>
      <thead>
        <tr>
          <th>Severity</th>
          <th>Code</th>
          <th>Location</th>
          <th>Details</th>
        </tr>
      </thead>
      <tbody>`;

    if (diagnostics.length === 0) {
      htmlStr += `<tr><td colspan="4" style="text-align: center; color: #64748b; padding: 40px 0;">✨ Clean design. No issues found.</td></tr>`;
    } else {
      diagnostics.forEach(d => {
        const isErr = d.severity === 'error';
        const isInfo = d.code.startsWith('DRC_INF_');
        const rowClass = isErr ? 'row-error' : (isInfo ? 'row-info' : 'row-warning');
        const badgeStyle = isErr ? 'background:#ef4444;color:#ffffff' : (isInfo ? 'background:#06b6d4;color:#ffffff' : 'background:#f59e0b;color:#ffffff');
        const sevLabel = isErr ? 'Error' : (isInfo ? 'Info' : 'Warning');

        htmlStr += `
        <tr class="${rowClass}">
          <td><span class="badge" style="${badgeStyle}">${sevLabel}</span></td>
          <td><span class="code-badge">${d.code}</span></td>
          <td><span style="font-size:12px;color:#94a3b8">${d.file || 'top.v'}:${d.line}</span></td>
          <td>
            <div style="font-weight:bold;color:#f1f5f9;margin-bottom:4px;">${d.message}</div>
            <div style="font-size:12px;color:#94a3b8;">Module: <code>${d.module || 'N/A'}</code> | Target: <code>${d.symbol || 'N/A'}</code></div>
            <div class="fix-box">💡 <strong>Fix Suggestion:</strong> ${(d as any).fixSuggestion || 'Check logic design.'}</div>
          </td>
        </tr>`;
      });
    }

    htmlStr += `
      </tbody>
    </table>
  </div>
</body>
</html>`;

    // ── 4. Write to Files Object ──
    files['reports/analysis.json'] = {
      name: 'analysis.json',
      path: 'reports/analysis.json',
      content: jsonStr,
      language: 'json',
      isDirty: false
    };

    files['reports/analysis.md'] = {
      name: 'analysis.md',
      path: 'reports/analysis.md',
      content: mdStr,
      language: 'markdown',
      isDirty: false
    };

    files['reports/analysis.html'] = {
      name: 'analysis.html',
      path: 'reports/analysis.html',
      content: htmlStr,
      language: 'html',
      isDirty: false
    };
  }
}

