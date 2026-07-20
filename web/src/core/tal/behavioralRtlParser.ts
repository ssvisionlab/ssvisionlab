export interface BehavioralBlockPort {
  name: string;
  signal: string;
  width: number;
}

export interface BehavioralBlock {
  id: string;
  name: string;
  type: 'Buffer' | 'Inverter' | 'Logic Unit' | 'Arithmetic Unit' | 'Register' | 'Counter' | 'FSM' | 'Decoder' | 'Module Instance';
  inputs: BehavioralBlockPort[];
  outputs: BehavioralBlockPort[];
  metadata?: Record<string, any>;
}

export interface BehavioralModule {
  name: string;
  ports: Array<{ name: string; direction: 'input' | 'output' | 'inout'; width: number }>;
  blocks: BehavioralBlock[];
}

export function parseSignalAndWidth(sig: string): { name: string; width: number } {
  if (!sig) return { name: '', width: 1 };
  const match = sig.match(/(\w+)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]/);
  if (match) {
    const width = Math.abs(parseInt(match[2]) - parseInt(match[3])) + 1;
    return { name: match[1], width };
  }
  return { name: sig, width: 1 };
}

export function normalizeBehavioralRTL(parsed: any): BehavioralModule[] {
  if (!parsed) return [];
  
  let rawModules: any[] = [];
  if (Array.isArray(parsed)) {
    rawModules = parsed;
  } else if (parsed && parsed.modules) {
    if (Array.isArray(parsed.modules)) {
      rawModules = parsed.modules;
    } else {
      rawModules = Object.entries(parsed.modules).map(([name, mod]: [string, any]) => ({
        name,
        ...mod
      }));
    }
  } else if (parsed) {
    rawModules = [parsed];
  }

  return rawModules.map((m: any) => {
    const name = m.name || m.moduleName || 'top';
    
    // Normalize top-level ports
    const ports = (m.ports || []).map((p: any) => {
      if (typeof p === 'string') {
        const { name: pName, width } = parseSignalAndWidth(p);
        return { name: pName, direction: 'input' as const, width };
      }
      const pName = p.name || p.port || '';
      const direction = p.direction || 'input';
      const width = p.width || p.size || parseSignalAndWidth(pName).width;
      return { name: pName, direction, width };
    });

    // Normalize blocks/cells/instances
    const rawBlocks = m.blocks || m.components || m.cells || m.gates || m.instances || [];
    let blocksArray: any[] = [];
    if (Array.isArray(rawBlocks)) {
      blocksArray = rawBlocks;
    } else if (rawBlocks && typeof rawBlocks === 'object') {
      blocksArray = Object.entries(rawBlocks).map(([name, b]: [string, any]) => ({
        name,
        ...b
      }));
    }
    const blocks: BehavioralBlock[] = blocksArray.map((b: any, index: number) => {
      const id = b.id || b.name || `block_${index}`;
      const blockName = b.name || b.label || id;
      
      // Categorize block type
      const rawType = (b.type || b.category || b.subType || b.moduleType || 'Module Instance').trim();
      let type: BehavioralBlock['type'] = 'Module Instance';
      
      const lowerType = rawType.toLowerCase().replace(/[\s_-]/g, '');
      if (lowerType === 'buffer' || lowerType === 'buf') {
        type = 'Buffer';
      } else if (lowerType === 'inverter' || lowerType === 'not' || lowerType === 'inv') {
        type = 'Inverter';
      } else if (lowerType === 'logicunit' || lowerType === 'and' || lowerType === 'or' || lowerType === 'xor' || lowerType === 'nand' || lowerType === 'nor' || lowerType === 'xnor' || lowerType === 'logic') {
        type = 'Logic Unit';
      } else if (lowerType === 'arithmeticunit' || lowerType === 'adder' || lowerType === 'alu' || lowerType === 'subtractor' || lowerType === 'multiplier' || lowerType === 'arithmetic') {
        type = 'Arithmetic Unit';
      } else if (lowerType === 'register' || lowerType === 'reg' || lowerType === 'dff') {
        type = 'Register';
      } else if (lowerType === 'counter' || lowerType === 'count') {
        type = 'Counter';
      } else if (lowerType === 'fsm' || lowerType === 'statemachine' || lowerType === 'finite_state_machine' || lowerType === 'state') {
        type = 'FSM';
      } else if (lowerType === 'decoder' || lowerType === 'dec' || lowerType === 'sevensegment' || lowerType === '7segment') {
        type = 'Decoder';
      } else {
        type = 'Module Instance';
      }

      // Normalize inputs and outputs
      const inputs = normalizeBlockPorts(b.inputs, 'input');
      const outputs = normalizeBlockPorts(b.outputs || b.output, 'output');
      
      // Properties or metadata
      const metadata = b.metadata || b.properties || {};

      return {
        id,
        name: blockName,
        type,
        inputs,
        outputs,
        metadata
      };
    });

    return {
      name,
      ports,
      blocks
    };
  });
}

function normalizeBlockPorts(portsData: any, defaultDirection: 'input' | 'output'): BehavioralBlockPort[] {
  if (!portsData) return [];
  
  if (typeof portsData === 'string') {
    const { name, width } = parseSignalAndWidth(portsData);
    return [{ name, signal: portsData, width }];
  }

  if (Array.isArray(portsData)) {
    return portsData.map((p: any) => {
      if (typeof p === 'string') {
        const { name, width } = parseSignalAndWidth(p);
        return { name, signal: p, width };
      }
      const name = p.name || p.port || p.formal || '';
      const signal = p.signal || p.net || p.actual || name;
      const width = p.width || p.size || parseSignalAndWidth(signal).width;
      return { name, signal, width };
    });
  }

  if (typeof portsData === 'object') {
    return Object.entries(portsData).map(([portName, sigVal]: [string, any]) => {
      const signal = typeof sigVal === 'string' ? sigVal : sigVal.signal || sigVal.net || portName;
      const width = typeof sigVal === 'object' ? sigVal.width || sigVal.size || 1 : parseSignalAndWidth(signal).width;
      return { name: portName, signal, width };
    });
  }

  return [];
}
