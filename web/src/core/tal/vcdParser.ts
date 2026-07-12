import { WaveformSignal } from '../../ui/panels/FPGAPlatform/types';

export class VCDParser {
  public static parse(vcdText: string): { signals: WaveformSignal[]; durationNs: number } {
    const lines = vcdText.split('\n');
    
    // Maps VCD symbol/id -> list of variable definitions (aliases support)
    const varMap = new Map<string, Array<{ name: string; hierarchy: string; size: number }>>();
    
    // Maps VCD symbol/id -> time-value changes
    const valueMap = new Map<string, Array<{ time: number; val: string | number }>>();

    let scopeStack: string[] = [];
    let currentTimeNs = 0;
    let maxTimeNs = 1000;
    
    // Timescale conversion multiplier to normalize to ns
    let timeScaleMultiplier = 1.0; 

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      // 1. Declarations Parsing
      if (line.startsWith('$timescale')) {
        // e.g. $timescale 1ns $end or $timescale 10 ps $end
        const content = line.replace('$timescale', '').replace('$end', '').trim();
        const match = content.match(/^(\d+)\s*(s|ms|us|ns|ps|fs)$/i);
        if (match) {
          const val = parseInt(match[1], 10);
          const unit = match[2].toLowerCase();
          
          let unitMult = 1.0; // scale relative to ns
          if (unit === 's') unitMult = 1e9;
          else if (unit === 'ms') unitMult = 1e6;
          else if (unit === 'us') unitMult = 1e3;
          else if (unit === 'ns') unitMult = 1.0;
          else if (unit === 'ps') unitMult = 0.001;
          else if (unit === 'fs') unitMult = 0.000001;

          timeScaleMultiplier = val * unitMult;
        }
      } else if (line.startsWith('$scope')) {
        const parts = line.split(/\s+/);
        // $scope module <name> $end
        if (parts.length >= 3) {
          scopeStack.push(parts[2]);
        }
      } else if (line.startsWith('$upscope')) {
        scopeStack.pop();
      } else if (line.startsWith('$var')) {
        // $var wire 1 ! clk $end
        // $var wire 8 " data [7:0] $end
        const parts = line.split(/\s+/);
        if (parts.length >= 5) {
          const size = parseInt(parts[2], 10);
          const id = parts[3];
          let name = parts[4];
          
          // Reconstruct bus ranges if present (e.g. [7:0])
          if (parts[5] && parts[5] !== '$end') {
            name += ' ' + parts[5];
          }

          const hierarchy = scopeStack.join('.');
          
          if (!varMap.has(id)) {
            varMap.set(id, []);
          }
          varMap.get(id)!.push({ name, hierarchy, size });
          
          if (!valueMap.has(id)) {
            valueMap.set(id, []);
          }
        }
      }

      // 2. Value Change Parsing
      else if (line.startsWith('#')) {
        const rawTime = parseInt(line.substring(1), 10);
        if (!isNaN(rawTime)) {
          currentTimeNs = Math.round(rawTime * timeScaleMultiplier);
          if (currentTimeNs > maxTimeNs) {
            maxTimeNs = currentTimeNs;
          }
        }
      } else if (line.startsWith('b') || line.startsWith('B') || line.startsWith('r') || line.startsWith('R')) {
        // Bus or real value change
        // e.g. b0010 % or b00000001 "
        const parts = line.split(/\s+/);
        if (parts.length >= 2) {
          const valStr = parts[0];
          const id = parts[1];
          
          const vals = valueMap.get(id);
          if (vals) {
            vals.push({ time: currentTimeNs, val: valStr });
          }
        }
      } else {
        // Single bit change: e.g. 1! or 0"
        const valChar = line.charAt(0);
        const id = line.substring(1);
        
        const vals = valueMap.get(id);
        if (vals) {
          // Normalize 1 -> 1, 0 -> 0, z -> 'z', x -> 'x'
          let val: string | number = valChar;
          if (valChar === '1') val = 1;
          else if (valChar === '0') val = 0;

          vals.push({ time: currentTimeNs, val });
        }
      }
    }

    // 3. Assemble final WaveformSignals, mapping symbols/values to all aliases
    const signals: WaveformSignal[] = [];

    varMap.forEach((defs, id) => {
      const values = valueMap.get(id) || [];
      
      // Sort changes chronologically
      values.sort((a, b) => a.time - b.time);

      defs.forEach(def => {
        signals.push({
          name: def.name,
          hierarchy: def.hierarchy,
          values: JSON.parse(JSON.stringify(values)), // deep copy values for safety
          expanded: true  // visible by default — user can hide via checkbox
        });

      });
    });

    return {
      signals,
      durationNs: maxTimeNs
    };
  }
}
