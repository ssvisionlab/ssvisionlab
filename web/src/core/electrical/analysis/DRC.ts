import { NetBuilder } from '../graph/NetBuilder';

export interface DRCViolation {
  id: string;
  type: 'short_circuit' | 'contention' | 'floating_input' | 'redundant_wire';
  severity: 'error' | 'warning' | 'info';
  message: string;
  netId: string;
  pins: string[];
}

export class DRC {
  constructor(private readonly netBuilder: NetBuilder) {}

  /**
   * Performs Design Rule Checks across all discovered electrical networks.
   */
  public runChecks(): DRCViolation[] {
    const violations: DRCViolation[] = [];
    const nets = this.netBuilder.getAllNets();
    let violationCounter = 0;

    for (const net of nets) {
      const pins = net.pins;
      if (pins.length === 0) continue;

      const outputPins = pins.filter(p => p.pinType === 'output' || p.pinType === 'clock');
      const inputPins = pins.filter(p => p.pinType === 'input' || p.pinType === 'reset');
      const powerPins = pins.filter(p => p.pinType === 'power');

      // 1. Output contention: multiple outputs connected together
      if (outputPins.length > 1) {
        violations.push({
          id: `drc_${violationCounter++}`,
          type: 'contention',
          severity: 'error',
          message: `Logic Contention: Multiple driving outputs (${outputPins.map(p => `${p.componentId}:${p.pinName}`).join(', ')}) are shorted together on Net ${net.id}. This can cause logic state undefined and physical damage.`,
          netId: net.id,
          pins: outputPins.map(p => p.pinKey)
        });
      }

      // 2. Power short circuits (VCC vs GND / VSS)
      if (powerPins.length > 1) {
        const hasVCC = powerPins.some(p => {
          const name = p.pinName.toUpperCase();
          return name.includes('VCC') || name.includes('VDD') || name.includes('5V') || name.includes('3V') || name.includes('ANODE') || name.includes('POW');
        });
        const hasGND = powerPins.some(p => {
          const name = p.pinName.toUpperCase();
          return name.includes('GND') || name.includes('VSS') || name.includes('CATHODE') || name.includes('COM') || name.includes('NEG');
        });

        if (hasVCC && hasGND) {
          violations.push({
            id: `drc_${violationCounter++}`,
            type: 'short_circuit',
            severity: 'error',
            message: `Power Short Circuit: Direct connection between Power (VCC/5V/Anode) and Ground (GND/Cathode) detected on Net ${net.id}! This will short out the power supply.`,
            netId: net.id,
            pins: powerPins.map(p => p.pinKey)
          });
        }
      }

      // 3. Floating input pins: has inputs, but no driving outputs or power
      if (inputPins.length > 0 && outputPins.length === 0 && powerPins.length === 0) {
        // If there's an 'io' pin, it might act as a driver, so only warn if no 'io' pin is present either
        const ioPins = pins.filter(p => p.pinType === 'io');
        if (ioPins.length === 0) {
          violations.push({
            id: `drc_${violationCounter++}`,
            type: 'floating_input',
            severity: 'warning',
            message: `Floating Inputs: Net ${net.id} has input pins (${inputPins.map(p => `${p.componentId}:${p.pinName}`).join(', ')}) but lacks any active driving source (Outputs, Clocks, or Power Rails).`,
            netId: net.id,
            pins: inputPins.map(p => p.pinKey)
          });
        }
      }

      // 4. Redundant / parallel wires
      const wirePairs = new Set<string>();
      for (const wire of net.wires) {
        const pinA = `${wire.from}_${wire.fromPin.toUpperCase()}`;
        const pinB = `${wire.to}_${wire.toPin.toUpperCase()}`;
        const pairKey = [pinA, pinB].sort().join('<->');

        if (wirePairs.has(pairKey)) {
          violations.push({
            id: `drc_${violationCounter++}`,
            type: 'redundant_wire',
            severity: 'info',
            message: `Parallel wires connecting the exact same pins (${pinA} and ${pinB}) detected on Net ${net.id}. This is redundant.`,
            netId: net.id,
            pins: [pinA, pinB]
          });
        } else {
          wirePairs.add(pairKey);
        }
      }
    }

    return violations;
  }
}
