export interface RTLPort {
  name: string;
  direction: 'input' | 'output' | 'inout';
  size: number;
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
    
    // Clean comments
    const cleanCode = verilogText
      .replace(/\/\/.*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');

    // Split modules
    const moduleBlocks = cleanCode.split(/\bmodule\b/);
    
    // The first split item is header/comments before first module, ignore it
    for (let i = 1; i < moduleBlocks.length; i++) {
      const block = moduleBlocks[i];
      const endModuleIdx = block.indexOf('endmodule');
      if (endModuleIdx === -1) continue;
      
      const moduleContent = block.substring(0, endModuleIdx).trim();
      const parsed = this.parseModule(moduleContent);
      if (parsed) {
        modules.push(parsed);
      }
    }
    
    return modules;
  }

  private static parseModule(content: string): RTLModule | null {
    // 1. Get module name & ports list block
    const nameMatch = content.match(/^([a-zA-Z_][a-zA-Z0-9_]*)/);
    if (!nameMatch) return null;
    const name = nameMatch[1];

    const ports: RTLPort[] = [];
    const instances: RTLInstance[] = [];
    const gates: RTLGate[] = [];
    const wiresSet = new Set<string>();

    const lines = content.split('\n');
    let gateCounter = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      // 2. Parse input/output ports
      // e.g. input clk; or input wire [3:0] sw;
      const portMatch = line.match(/\b(input|output|inout)\b\s+(?:wire|reg|logic)?\s*(\[[0-9]+:[0-9]+\])?\s*([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (portMatch) {
        const direction = portMatch[1] as 'input' | 'output' | 'inout';
        const range = portMatch[2];
        const portName = portMatch[3];
        
        let size = 1;
        if (range) {
          const rangeMatch = range.match(/\[([0-9]+):([0-9]+)\]/);
          if (rangeMatch) {
            size = Math.abs(parseInt(rangeMatch[1]) - parseInt(rangeMatch[2])) + 1;
          }
        }
        
        ports.push({ name: portName, direction, size });
        wiresSet.add(portName);
        continue;
      }

      // 3. Parse internal wires/registers
      // e.g. wire [3:0] temp; or reg sum;
      const wireMatch = line.match(/\b(wire|reg|logic)\b\s*(\[[0-9]+:[0-9]+\])?\s*([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (wireMatch) {
        const wireName = wireMatch[3];
        wiresSet.add(wireName);
        continue;
      }

      // 4. Parse assign statements to Logic Primitive Gates
      // e.g. assign led = sw[0] & sw[1];
      if (line.startsWith('assign')) {
        const assignContent = line.replace('assign', '').replace(';', '').trim();
        const parts = assignContent.split('=');
        if (parts.length === 2) {
          const lhs = parts[0].trim();
          const rhs = parts[1].trim();

          // Simple gates logic extraction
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
            // e.g. assign a = cond ? b : c;
            gateType = 'MUX';
            const condParts = rhs.split('?');
            const muxChoices = condParts[1].split(':');
            inputs = [condParts[0].trim(), muxChoices[0].trim(), muxChoices[1].trim()];
          } else {
            // Buffer/direct wire assign
            gateType = 'BUF';
            inputs = [rhs];
          }

          // Clean array indices in inputs/lhs (e.g. sw[0] -> sw) for net simplification
          const cleanPin = (p: string) => p.split('[')[0].trim();
          
          gates.push({
            id: `gate_${gateCounter++}`,
            type: gateType,
            inputs: inputs.map(cleanPin),
            output: cleanPin(lhs)
          });
          
          wiresSet.add(cleanPin(lhs));
          inputs.forEach(ip => wiresSet.add(cleanPin(ip)));
        }
        continue;
      }

      // 5. Parse Submodule Instantiations
      // e.g. my_adder u1 (.a(x), .b(y), .sum(z));
      // Format match: <moduleName> <instanceName> (connections);
      const instMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
      if (instMatch && !['module', 'input', 'output', 'wire', 'reg', 'logic', 'assign', 'always', 'initial', 'generate'].includes(instMatch[1])) {
        const moduleType = instMatch[1];
        const instName = instMatch[2];

        // Parse connections within parenthesis
        const connStartIdx = line.indexOf('(');
        const connEndIdx = line.lastIndexOf(')');
        if (connStartIdx !== -1 && connEndIdx !== -1) {
          const connStr = line.substring(connStartIdx + 1, connEndIdx);
          const connections: Record<string, string> = {};
          
          // Match e.g. .a(clk)
          const connMatches = connStr.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)/g);
          for (const match of connMatches) {
            connections[match[1]] = match[2];
            wiresSet.add(match[2]);
          }
          
          instances.push({ name: instName, moduleType, connections });
        }
      }
    }

    return {
      name,
      ports,
      instances,
      gates,
      wires: Array.from(wiresSet)
    };
  }
}
