import { FPGAProject, WaveformSignal } from '../ui/panels/FPGAPlatform/types';
import { HardwareEvaluator } from '../core/tal/HardwareEvaluator';
import { BoardDefinition } from './types';
import { ProjectManager } from '../core/tal/ProjectManager';

export class SimulationBridge {
  /**
   * Connects the HDL Simulator with the Board Engine's Physical layout
   * by consuming the real simulation outputs (VCD waveforms) from the Engineering Kernel.
   */
  public static simulate(
    _board: BoardDefinition,
    project: FPGAProject,
    _physicalInputs: Record<string, boolean>,
    clockCount: number,
    vcdSignals?: WaveformSignal[]
  ): Record<string, boolean> {
    const outputs: Record<string, boolean> = {};

    if (!vcdSignals || vcdSignals.length === 0) {
      return outputs;
    }

    // 1. Locate and parse constraint file (.xdc) to map physical pins to logical ports
    const model = ProjectManager.getInstance().getProjectModel();
    const xdcFile = model ? model.constraints[0] : Object.values(project.files).find(f => f.path.endsWith('.xdc'));
    const pinToPort = xdcFile ? HardwareEvaluator.parseXDC(xdcFile.content) : {};

    // 2. Compute current simulation time (each clock cycle is 10ns)
    const maxDurationNs = project.settings.maxDurationNs || 1000;
    const time = (clockCount * 10) % maxDurationNs;

    // Helper to extract bit value from a parsed signal value
    const parseValToBit = (val: any, portName: string): boolean => {
      if (typeof val === 'number') {
        return val === 1;
      }
      if (typeof val === 'string') {
        const clean = val.trim();
        if (clean === '1') return true;
        if (clean === '0') return false;

        // Hex format: e.g. "4'h3"
        const hexMatch = clean.match(/'h([0-9a-fA-F]+)/);
        if (hexMatch) {
          const num = parseInt(hexMatch[1], 16);
          const bitMatch = portName.match(/\[\s*(\d+)\s*\]/);
          if (bitMatch) {
            const bitIdx = parseInt(bitMatch[1], 10);
            return ((num >> bitIdx) & 1) === 1;
          }
          return num !== 0;
        }

        // Binary format: e.g. "b1010"
        if (clean.startsWith('b')) {
          const binStr = clean.substring(1);
          const bitMatch = portName.match(/\[\s*(\d+)\s*\]/);
          if (bitMatch) {
            const bitIdx = parseInt(bitMatch[1], 10);
            const charIdx = binStr.length - 1 - bitIdx;
            if (charIdx >= 0 && charIdx < binStr.length) {
              return binStr.charAt(charIdx) === '1';
            }
            return false;
          }
          return parseInt(binStr, 2) !== 0;
        }
      }
      return false;
    };

    // 3. For each output pin in XDC, look up its simulated logical port state at the current time
    for (const [pin, portName] of Object.entries(pinToPort)) {
      const normalizedPort = portName.toLowerCase().replace(/\s+/g, '');
      const isOutput = normalizedPort.startsWith('led') || 
                       normalizedPort.startsWith('ca') || 
                       normalizedPort.startsWith('cb') || 
                       normalizedPort.startsWith('cc') || 
                       normalizedPort.startsWith('cd') || 
                       normalizedPort.startsWith('ce') || 
                       normalizedPort.startsWith('cf') || 
                       normalizedPort.startsWith('cg') || 
                       normalizedPort.startsWith('dp') || 
                       normalizedPort.startsWith('an');
      if (!isOutput) continue;

      // Find corresponding signal in VCD trace
      const sigName = portName.split('[')[0].trim().toLowerCase();
      const sig = vcdSignals.find(s => {
        const sName = s.name.replace(/\s+/g, '').toLowerCase();
        return sName === portName.toLowerCase() || sName === sigName;
      });

      if (!sig || sig.values.length === 0) {
        outputs[pin.toUpperCase()] = false;
        continue;
      }

      // Find last value change before or at current simulation time
      let lastVal: any = sig.values[0].val;
      for (const v of sig.values) {
        if (v.time <= time) {
          lastVal = v.val;
        } else {
          break;
        }
      }

      outputs[pin.toUpperCase()] = parseValToBit(lastVal, portName);
    }

    return outputs;
  }
}
