import type { SolveCircuitPayload, SolveCircuitResponse } from '../../core/kernel/EngineeringAPI';

export interface FaultChallengePreset {
  id: string;
  title: string;
  category: 'Ground' | 'Open' | 'Short' | 'Thermal' | 'Polarity' | 'Thevenin';
  symptom: string;
  hint: string;
  brokenPayload: SolveCircuitPayload;
  fixedPayload: SolveCircuitPayload;
  checkSolved: (res: SolveCircuitResponse) => { fixed: boolean; message: string };
}

export const FAULT_CHALLENGE_PRESETS: readonly FaultChallengePreset[] = [
  {
    id: 'missing_gnd',
    title: 'Missing Ground Reference',
    category: 'Ground',
    symptom: 'Solver fails with MISSING_GND.',
    hint: 'Add a ground reference node ("0") to the battery negative terminal.',
    brokenPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: 'N002', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: 'N002', value: 1000 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) =>
      res.valid && res.nodeVoltages?.['0'] === 0
        ? { fixed: true, message: 'Ground reference restored! Node 0 = 0 V and current flows cleanly.' }
        : { fixed: false, message: res.error || 'Still missing a valid ground reference.' },
  },
  {
    id: 'open_circuit',
    title: 'Open Circuit (Zero Current)',
    category: 'Open',
    symptom: 'Voltage is present (5 V), but branch current is 0 A.',
    hint: 'Close the return path from R1 back to node 0.',
    brokenPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'V1', name: 'V1', type: 'V', n1: 'N001', n2: '0', value: 5 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: 'N002', value: 1000 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'V1', name: 'V1', type: 'V', n1: 'N001', n2: '0', value: 5 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) => {
      const i = res.branchCurrents?.R1;
      const mag = typeof i === 'number' ? Math.abs(i) : i?.mag ?? 0;
      return res.valid && mag > 1e-6
        ? { fixed: true, message: `Loop closed! R1 now carries ${(mag * 1000).toFixed(3)} mA.` }
        : { fixed: false, message: 'Branch current in R1 is still 0 A — check for an open return path.' };
    },
  },
  {
    id: 'short_circuit',
    title: 'Short Circuit Across Supply',
    category: 'Short',
    symptom: 'Resistor is nearly shorted (0.01 Ω) causing dangerous current.',
    hint: 'Insert a proper 1 kΩ current-limiting resistor across the 9 V source.',
    brokenPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 0.01 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) => {
      const i = res.branchCurrents?.R1;
      const mag = typeof i === 'number' ? Math.abs(i) : i?.mag ?? 0;
      return res.valid && mag > 0 && mag < 0.1
        ? { fixed: true, message: `Short cleared! Safe current is ${(mag * 1000).toFixed(3)} mA.` }
        : { fixed: false, message: `Excessive current (${mag.toFixed(2)} A)! Increase load resistance.` };
    },
  },
  {
    id: 'overheated_resistor',
    title: 'Overheated 1/4W Resistor (> 0.25 W)',
    category: 'Thermal',
    symptom: 'R1 dissipates 0.81 W across 9 V (100 Ω) — exceeds 1/4W limit!',
    hint: 'Increase R1 from 100 Ω to 1 kΩ so power drops to 81 mW.',
    brokenPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 100 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) => {
      const p = Math.abs(res.powers?.R1 ?? 0);
      return res.valid && p > 0 && p <= 0.25
        ? { fixed: true, message: `Safe! R1 now dissipates ${(p * 1000).toFixed(1)} mW (≤ 250 mW limit).` }
        : { fixed: false, message: `Overheated! R1 dissipates ${(p * 1000).toFixed(0)} mW (> 250 mW 1/4W limit).` };
    },
  },
  {
    id: 'reversed_supply',
    title: 'Reversed Polarity Voltage',
    category: 'Polarity',
    symptom: 'Load node N001 is at −9 V instead of +9 V.',
    hint: 'Swap the positive/negative polarity so V1 drives +9 V at N001.',
    brokenPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: -9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'mna',
      freq_hz: 0,
      netlist: {
        components: [
          { id: 'B1', name: 'B1', type: 'V', n1: 'N001', n2: '0', value: 9 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) => {
      const v = res.nodeVoltages?.N001;
      const vn = typeof v === 'number' ? v : v?.mag ?? 0;
      return res.valid && vn > 0
        ? { fixed: true, message: `Polarity fixed! V(N001) = +${vn.toFixed(2)} V.` }
        : { fixed: false, message: `Reverse polarity detected: V(N001) = ${vn.toFixed(2)} V.` };
    },
  },
  {
    id: 'thevenin_source_short',
    title: 'Thevenin Port Across Ideal Source',
    category: 'Thevenin',
    symptom: 'Z_th = 0 Ω because port (N001, 0) sits directly across ideal V1.',
    hint: 'Move the measurement port to the divider output node (N002, 0).',
    brokenPayload: {
      analysis: 'thevenin',
      freq_hz: 0,
      port: ['N001', '0'],
      netlist: {
        components: [
          { id: 'V1', name: 'V1', type: 'V', n1: 'N001', n2: '0', value: 10 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: 'N002', value: 1000 },
          { id: 'R2', name: 'R2', type: 'R', n1: 'N002', n2: '0', value: 1000 },
        ],
      },
    },
    fixedPayload: {
      analysis: 'thevenin',
      freq_hz: 0,
      port: ['N002', '0'],
      netlist: {
        components: [
          { id: 'V1', name: 'V1', type: 'V', n1: 'N001', n2: '0', value: 10 },
          { id: 'R1', name: 'R1', type: 'R', n1: 'N001', n2: 'N002', value: 1000 },
          { id: 'R2', name: 'R2', type: 'R', n1: 'N002', n2: '0', value: 1000 },
        ],
      },
    },
    checkSolved: (res) => {
      const z = res.z_th;
      const zn = typeof z === 'number' ? z : z?.mag ?? 0;
      return res.valid && zn > 1
        ? { fixed: true, message: `Valid Thevenin port! Z_th = ${zn.toFixed(1)} Ω, P_max = ${((res.p_max_w ?? 0) * 1000).toFixed(2)} mW.` }
        : { fixed: false, message: 'Z_th is 0 Ω (port sits across ideal source). Move port to N002.' };
    },
  },
];
