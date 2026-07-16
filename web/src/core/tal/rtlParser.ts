import { Lexer, Parser } from '../compiler/CompilerFrontEnd';

export interface RTLPort {
  name: string;
  direction: 'input' | 'output' | 'inout';
  size: number;
  isReg?: boolean;
}

export interface RTLInstance {
  name: string;
  moduleType: string;
  connections: Record<string, string>; // port -> signal
}

export interface RTLGate {
  id: string;
  type: 'AND' | 'OR' | 'XOR' | 'NOT' | 'BUF' | 'MUX';
  inputs: string[];
  output: string;
}

export interface RTLModule {
  name: string;
  ports: RTLPort[];
  instances: RTLInstance[];
  gates: RTLGate[];
  wires: string[];
}

export class RTLParser {
  public static parse(verilogText: string): RTLModule[] {
    const modules: RTLModule[] = [];

    try {
      const lexer = new Lexer(verilogText, 'schematic_source.v');
      const tokens = lexer.tokenize();
      const parser = new Parser(tokens);
      const program = parser.parseProgram();

      let gateCounter = 0;

      for (const mod of program.modules) {
        const ports: RTLPort[] = mod.ports.map(p => ({
          name: p.name,
          direction: p.direction,
          size: p.width,
          isReg: p.dataType === 'reg' || p.dataType === 'logic'
        }));

        const wiresSet = new Set<string>();
        ports.forEach(p => wiresSet.add(p.name));

        // Declarations
        mod.declarations.forEach(decl => {
          wiresSet.add(decl.name);
        });

        const instances: RTLInstance[] = [];
        mod.instances.forEach(inst => {
          const connections: Record<string, string> = {};
          inst.connections.forEach(conn => {
            connections[conn.port] = conn.signal;
            wiresSet.add(conn.signal.split('[')[0].trim());
          });
          instances.push({
            name: inst.instanceName,
            moduleType: inst.moduleType,
            connections
          });
        });

        const gates: RTLGate[] = [];
        mod.assigns.forEach(assign => {
          const lhs = assign.lhs.trim();
          const rhs = assign.rhs.trim();

          let gateType: RTLGate['type'] = 'BUF';
          let inputs: string[] = [];

          if (rhs.includes('&')) {
            gateType = 'AND';
            inputs = rhs.split('&').map(s => s.trim());
          } else if (rhs.includes('|')) {
            gateType = 'OR';
            inputs = rhs.split('|').map(s => s.trim());
          } else if (rhs.includes('^')) {
            gateType = 'XOR';
            inputs = rhs.split('^').map(s => s.trim());
          } else if (rhs.startsWith('~')) {
            gateType = 'NOT';
            inputs = [rhs.replace('~', '').trim()];
          } else if (rhs.includes('?')) {
            gateType = 'MUX';
            const condParts = rhs.split('?');
            const muxChoices = condParts[1].split(':');
            inputs = [condParts[0].trim(), muxChoices[0].trim(), muxChoices[1].trim()];
          } else {
            gateType = 'BUF';
            inputs = [rhs];
          }

          const cleanPin = (p: string) => p.split('[')[0].trim().replace(/[()]/g, '');
          const cleanedLhs = cleanPin(lhs);
          const cleanedInputs = inputs.map(cleanPin).filter(Boolean);

          if (cleanedLhs) {
            gates.push({
              id: `gate_${gateCounter++}`,
              type: gateType,
              inputs: cleanedInputs,
              output: cleanedLhs
            });
            wiresSet.add(cleanedLhs);
            cleanedInputs.forEach(ip => wiresSet.add(ip));
          }
        });

        modules.push({
          name: mod.name,
          ports,
          instances,
          gates,
          wires: Array.from(wiresSet)
        });
      }
    } catch (e) {
      console.error('[RTLParser] Error parsing Verilog AST for schematic:', e);
    }

    return modules;
  }
}
