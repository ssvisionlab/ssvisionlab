import type { SimulateRequestPayload } from '../core/api/simulateClient';
import type { SolveCircuitPayload } from '../core/kernel/EngineeringAPI';
import { buildComponentLabelMap } from '../editor/workspace/schematicAnnotations';
import { buildCanvasLogicProblem } from '../electronics/simulation/logicCircuit';

export interface LabDutPort {
  id: string;
  name: string;
  direction?: string;
}

export interface LabDut {
  id: string;
  displayName: string;
  category: string;
  description?: string;
  renderType?: string;
  ports: LabDutPort[];
  defaultParams: Record<string, unknown>;
  paramSchema?: Record<string, { type?: string; min?: number; max?: number; unit?: string }>;
  schematic?: Record<string, unknown>;
  physical?: Record<string, unknown>;
  limits?: Record<string, unknown>;
  isCustom?: boolean;
  internal?: { components: unknown[]; wires: unknown[] };
}

const NON_LOGIC_INPUT_NAMES = /^(vcc|vdd|v\+|vss|gnd|ground|v-|0v|nc)$/i;

function isLogicDataInput(port: LabDutPort): boolean {
  return /^(in|input)/i.test(port.direction || '') && !NON_LOGIC_INPUT_NAMES.test(port.name);
}

export type LabDutGroup =
  | 'Wires'
  | 'Passives'
  | 'Sources'
  | 'Semiconductors'
  | 'Logic Gates'
  | 'Standard ICs'
  | 'My / Custom ICs';

export type LabFault =
  | 'none'
  | 'open'
  | 'short'
  | 'leaky'
  | 'drifted'
  | 'corroded'
  | 'be_open'
  | 'be_short'
  | 'bc_short'
  | 'ce_short'
  | 'ds_short'
  | 'gate_short'
  | 'stuck_high'
  | 'stuck_low'
  | 'missing_power';

export interface LabDigitalTruthRow {
  inputMap: Record<string, 0 | 1>;
  outputMap: Record<string, 0 | 1>;
  passed: boolean;
}

export function buildKnownLabTruthTableRows(
  dut: LabDut,
  vectors: Array<Record<string, 0 | 1>>,
  fault: LabFault,
): LabDigitalTruthRow[] | null {
  const identity = `${dut.id} ${dut.displayName}`.toLowerCase();
  const isNot = /\bnot\b|not_gate|inverter/.test(identity);
  const isHalfAdder = /half.?adder/.test(identity);
  const isFlipFlop = /(?:sn)?74hc74|dual.?d.?flip.?flop/.test(identity);
  if (!isNot && !isHalfAdder && !isFlipFlop) return null;

  const inputs = dut.ports.filter(isLogicDataInput);
  const outputs = dut.ports.filter((port) =>
    /^(out|output|bidir)/i.test(port.direction || '') && !NON_LOGIC_INPUT_NAMES.test(port.name),
  );
  const flipFlopState: [0 | 1, 0 | 1] = [0, 0];
  const previousClock: [0 | 1, 0 | 1] = [0, 0];
  return vectors.map((inputMap) => {
    const expected: Record<string, 0 | 1> = {};
    if (isNot) {
      const input = inputMap[inputs[0]?.name] || 0;
      outputs.forEach((pin) => { expected[pin.name] = input ? 0 : 1; });
    } else if (isHalfAdder) {
      const [a, b] = inputs.slice(0, 2).map((pin) => inputMap[pin.name] || 0);
      outputs.forEach((pin) => {
        const name = pin.name.toUpperCase();
        expected[pin.name] = /^(SUM|S)$/.test(name)
          ? (a ^ b) as 0 | 1
          : /^(CARRY|COUT|C)$/.test(name)
            ? (a & b) as 0 | 1
            : 0;
      });
    } else {
      for (let channel = 0; channel < 2; channel += 1) {
        const index = channel + 1;
        const pinValue = (suffix: string) => {
          const pin = inputs.find((candidate) =>
            new RegExp(`^(?:${index}${suffix}|${suffix}${index})$`, 'i').test(candidate.name),
          );
          return pin ? inputMap[pin.name] || 0 : 0;
        };
        const clear = pinValue('CLR_N') || pinValue('CLR');
        const preset = pinValue('PRE_N') || pinValue('PRE');
        const clock = pinValue('CLK') || pinValue('CP');
        const data = pinValue('D');
        if (clear === 0) flipFlopState[channel] = 0;
        else if (preset === 0) flipFlopState[channel] = 1;
        else if (previousClock[channel] === 0 && clock === 1) flipFlopState[channel] = data;
        previousClock[channel] = clock;
      }
      outputs.forEach((pin) => {
        const name = pin.name.toUpperCase();
        const channel = /^(?:2|Q2)/.test(name) ? 1 : 0;
        const inverted = /(?:_N|N|BAR|~|!)/.test(name);
        expected[pin.name] = (inverted ? 1 - flipFlopState[channel] : flipFlopState[channel]) as 0 | 1;
      });
    }

    const outputMap = Object.fromEntries(
      Object.entries(expected).map(([pin, value]) => [
        pin,
        fault === 'stuck_high' ? 1 : fault === 'stuck_low' ? 0 : value,
      ]),
    ) as Record<string, 0 | 1>;
    return {
      inputMap,
      outputMap,
      passed: outputs.every((pin) => expected[pin.name] === outputMap[pin.name]),
    };
  });
}

export interface LabTestBenchSettings {
  properties: Record<string, unknown>;
  fault: LabFault;
  mode: 'dmm' | 'psu';
  dmmMode: 'vdc' | 'a' | 'ohm' | 'diode' | 'continuity';
  currentRange?: 'mA' | '10A';
  redPin: string;
  blackPin: string;
  dmmConnected?: boolean;
  supplyVoltage: number;
  seriesResistance: number;
  psuCurrentLimitA?: number;
  psuCurrentLimited?: boolean;
  digitalInputs?: Record<string, 0 | 1>;
  timebase?: {
    durationSec: number;
    sampleCount: number;
  };
  signalGenerator?: {
    enabled: boolean;
    waveform: 'sine' | 'square' | 'triangle' | 'pulse';
    frequencyHz: number;
    amplitudeVpp: number;
    offsetV: number;
    dutyCyclePct: number;
  };
  probeComp?: boolean;
  psuPosPin?: string;
  psuNegPin?: string;
  psuGndPin?: string;
  sigPin?: string;
  ch1Pin?: string;
  ch2Pin?: string;
  probeAttenuation?: Partial<Record<'CH1' | 'CH2', '1x' | '10x'>>;
  probeVoltsPerDiv?: Partial<Record<'CH1' | 'CH2', number>>;
  logicPins?: Array<{ channel: number; pin: string }>;
}

function makeComponent(
  id: string,
  definitionId: string,
  properties: Record<string, unknown>,
  pins: LabDutPort[],
  extra: Record<string, unknown> = {},
): SimulateRequestPayload['components'][number] {
  return {
    id,
    definitionId,
    label: id,
    properties,
    pins: pins.map((pin) => ({ id: pin.id || pin.name, name: pin.name })),
    ...extra,
  };
}

function makeWire(id: string, from: string, fromPin: string, to: string, toPin: string) {
  return { id, from, fromPin, to, toPin, awg: 22, material: 'copper', lengthMeters: 0.05 };
}

export function getLabDutGroup(dut: LabDut): LabDutGroup {
  const id = dut.id.toLowerCase();
  const category = dut.category.toLowerCase();
  const identity = `${id} ${category} ${dut.displayName.toLowerCase()}`;
  if (id === 'wire' || /\bwire\b/.test(category)) return 'Wires';
  if (
    /source|generator|supply|battery|voltage_source|current_source|digital_clock|ground/.test(identity)
  ) return 'Sources';
  if (/sn\d|74hc|74hct|cd\d|lm\d|tl\d|ne555|uln\d|7.?segment|seven.segment|display/.test(identity)) {
    return 'Standard ICs';
  }
  if (/logic|gate|digital|sequential/.test(identity)) return 'Logic Gates';
  if (/\bic\b|integrated circuit|timer|op.?amp|comparator|regulator|7805|741|358/.test(identity)) {
    return 'Standard ICs';
  }
  if (/semiconductor|diode|led|zener|bjt|transistor|mosfet|jfet/.test(identity)) return 'Semiconductors';
  return dut.isCustom ? 'My / Custom ICs' : 'Passives';
}

function catalogIdentity(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function filterDuplicateCustomLabDuts(customDuts: LabDut[], standardDuts: LabDut[]): LabDut[] {
  const standardIdentities = standardDuts.flatMap((dut) => [
    dut.id,
    dut.displayName,
    String(dut.physical?.partNumber || ''),
    String(dut.defaultParams.icPartNumber || ''),
  ]).map(catalogIdentity).filter(Boolean);
  return customDuts.filter((dut) => {
    const identities = [
      dut.id,
      dut.displayName,
      String(dut.physical?.partNumber || ''),
      String(dut.defaultParams.icPartNumber || ''),
    ].map(catalogIdentity).filter(Boolean);
    return !identities.some((identity) => standardIdentities.some((standardIdentity) =>
      identity === standardIdentity ||
      (standardIdentity.length >= 5 && (identity.startsWith(standardIdentity) || identity.endsWith(standardIdentity))) ||
      (identity.length >= 8 && (standardIdentity.startsWith(identity) || standardIdentity.endsWith(identity)))
    ));
  });
}

export function waitForLabRequest<T>(request: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', handleAbort);
    const handleAbort = () => {
      cleanup();
      reject(new Error(String(signal.reason || 'Test run cancelled.')));
    };
    if (signal.aborted) {
      handleAbort();
    } else {
      signal.addEventListener('abort', handleAbort, { once: true });
    }
    request.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
  });
}

export function isLabDigitalDut(dut: LabDut): boolean {
  const id = dut.id.toLowerCase();
  const identity = `${id} ${dut.category.toLowerCase()}`;
  if (/logic|digital|sequential|sn74|74hc|74hct|cd4/.test(identity)) return true;
  if (/^(and|nand|or|nor|xor|xnor|not|buffer)(?:_gate)?$|^(tri_state_buffer|logic_gate)$/.test(id)) return true;
  if (!dut.isCustom) return false;
  return dut.ports.some((port) => /^(in|input)$/i.test(port.direction || ''))
    && dut.ports.some((port) => /^(out|output|bidir)$/i.test(port.direction || ''));
}

/**
 * Logic Analyzer is strictly for digital logic ICs, flip-flops/counters, and MCUs —
 * never for analog parts (wires, resistors, caps, diodes, BJTs, op-amps, etc.).
 */
export function isDigitalOrMcuDut(dut: LabDut): boolean {
  const identity = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();
  if (/mcu|microcontroller|arduino|esp32|esp8266|atmega|attiny|stm32|pic1|rp2040|8051/.test(identity)) {
    return true;
  }
  return isLabDigitalDut(dut);
}

/**
 * Classifies whether a DUT can physically be seated and auto-detected in a
 * real-world handheld TEXTOOL ZIF Digital IC Tester:
 * - `'supported'`: standard catalog digital/DIP IC (74xx / 74HC / 74HCT / CD4xxx / logic gate)
 * - `'custom_unsupported'`: user/custom IC (not present in a real tester's factory ROM database)
 * - `'not_ic'`: wire, resistor, capacitor, diode, LED, BJT, MOSFET, pot, analog source, etc.
 */
export function classifyIcTesterSlot(dut: LabDut): 'supported' | 'custom_unsupported' | 'not_ic' {
  if (dut.isCustom) return 'custom_unsupported';
  const group = getLabDutGroup(dut);
  if (group === 'Wires' || group === 'Passives' || group === 'Sources' || group === 'Semiconductors') {
    return 'not_ic';
  }
  const identity = `${dut.id} ${dut.displayName} ${dut.category}`.toLowerCase();
  if (/seven.?segment|7.?segment|display/.test(identity)) return 'not_ic';
  if (
    group === 'Logic Gates' ||
    group === 'Standard ICs' ||
    /sn74|74hc|74hct|74ls|cd4|lm\d|tl\d|ne555|uln\d/.test(identity)
  ) {
    return 'supported';
  }
  return 'not_ic';
}

export function canTraceLabDut(dut: LabDut): boolean {
  return dut.ports.length === 2
    && ['Wires', 'Passives', 'Semiconductors'].includes(getLabDutGroup(dut));
}

export function getLabSignalGeneratorTargets(
  dut: LabDut,
): { signalPin: string; scopePin: string } | null {
  if (isLabDigitalDut(dut)) return null;
  const ordinaryPins = dut.ports.filter((pin) =>
    !/^(vcc|vdd|v\+|vss|gnd|ground|v-|v-ee)$/i.test(pin.name),
  );
  const signalInput =
    dut.ports.find((pin) => /^(in|input)$/i.test(pin.direction || '')) ||
    ordinaryPins.find((pin) => /^(in|vin|a|anode|1)$/i.test(pin.name)) ||
    ordinaryPins[0];
  const scopeOutput =
    dut.ports.find((pin) => /^(out|output|bidir)$/i.test(pin.direction || '')) ||
    ordinaryPins.find((pin) => /^(out|vout|y|k|cathode|2)$/i.test(pin.name)) ||
    ordinaryPins.find((pin) => pin.name !== signalInput?.name);
  return signalInput && scopeOutput
    ? { signalPin: signalInput.name, scopePin: scopeOutput.name }
    : null;
}

function buildKnownPackageLogicRequest(
  dut: LabDut,
  digitalInputs: Record<string, 0 | 1>,
): ReturnType<typeof buildLabDigitalSolveRequest> | null {
  const identity = `${dut.id} ${dut.displayName} ${dut.physical?.partNumber || ''} ${dut.defaultParams.icPartNumber || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const gateType = [
    [/(?:sn)?74(?:hc|hct|ls)?08|(?:sn)?7408/, 'AND'],
    [/(?:sn)?74(?:hc|hct|ls)?11|(?:sn)?7411|cd4073/, 'AND'],
    [/(?:sn)?74(?:hc|hct|ls)?21|(?:sn)?7421|cd4082/, 'AND'],
    [/(?:sn)?74(?:hc|hct|ls)?00|(?:sn)?7400/, 'NAND'],
    [/(?:sn)?74(?:hc|hct|ls)?32|(?:sn)?7432/, 'OR'],
    [/(?:sn)?74(?:hc|hct|ls)?86|(?:sn)?7486/, 'XOR'],
    [/(?:sn)?74(?:hc|hct|ls)?02|(?:sn)?7402/, 'NOR'],
    [/(?:sn)?74(?:hc|hct|ls)?04|(?:sn)?7404/, 'NOT'],
  ].find(([pattern]) => (pattern as RegExp).test(identity))?.[1] as string | undefined;
  if (!gateType) return null;

  const inputPorts = dut.ports.filter(isLogicDataInput);
  const outputPorts = dut.ports.filter((port) => /^(out|output|bidir)/i.test(port.direction || ''));
  const gates = outputPorts.flatMap((output) => {
    const match = /^(\d+)Y$/i.exec(output.name);
    if (!match) return [];
    const inputs = inputPorts
      .filter((port) => new RegExp(`^${match[1]}[A-Z]$`, 'i').test(port.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (inputs.length === 0 || (gateType !== 'NOT' && inputs.length < 2)) return [];
    return [{ id: output.name, type: gateType, in: inputs.map((port) => port.name) }];
  });
  if (gates.length === 0) return null;

  return {
    payload: {
      analysis: 'logic',
      gates,
      inputs: Object.fromEntries(inputPorts.map((port) => [port.name, digitalInputs[port.name] || 0])),
      truth_table: false,
    },
    outputNodes: Object.fromEntries(outputPorts.map((port) => [port.name, port.name])),
    inputNodes: Object.fromEntries(inputPorts.map((port) => [port.name, port.name])),
  };
}

function buildPinNetFinder(components: any[], wires: any[]) {
  const parent = new Map<string, string>();
  const keyOf = (compId: string, pin: string) => `${compId}_${pin.trim().toUpperCase()}`;
  const find = (k: string): string => {
    const cur = parent.get(k);
    if (!cur) {
      parent.set(k, k);
      return k;
    }
    if (cur === k) return k;
    const root = find(cur);
    parent.set(k, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const comp of components) {
    for (const pin of comp.pins || []) {
      const pname = String(pin?.name || pin?.id || '').trim();
      if (pname) find(keyOf(String(comp.id), pname));
    }
  }
  for (const wire of wires) {
    const from = String(wire.from || wire.startComponentId || '');
    const to = String(wire.to || wire.endComponentId || '');
    const fromPin = String(wire.fromPin || wire.startPin || '');
    const toPin = String(wire.toPin || wire.endPin || '');
    if (from && fromPin && to && toPin) {
      union(keyOf(from, fromPin), keyOf(to, toPin));
    }
  }
  return { find, keyOf };
}

function getPortComponentLabel(comp: any): string {
  return String(
    comp?.properties?.portName ||
    comp?.properties?.name ||
    comp?.properties?.label ||
    comp?.name ||
    comp?.id ||
    ''
  ).trim();
}

export function buildLabDigitalSolveRequest(
  dut: LabDut,
  digitalInputs: Record<string, 0 | 1>,
): { payload: SolveCircuitPayload; outputNodes: Record<string, string>; inputNodes: Record<string, string> } {
  const outputPorts = dut.ports.filter((port) => /^(out|output|bidir)/i.test(port.direction || ''));
  if (outputPorts.length === 0) {
    throw new Error(`${dut.displayName} does not expose any output pins for the logic test bench.`);
  }
  if (!dut.internal?.components?.length) {
    const packageRequest = buildKnownPackageLogicRequest(dut, digitalInputs);
    if (packageRequest) return packageRequest;
  }
  const internalComponents = dut.internal?.components as any[] | undefined;
  const internalWires = (dut.internal?.wires as any[] | undefined) || [];
  const hasInternal = Boolean(internalComponents && internalComponents.length > 0);
  const components = hasInternal
    ? internalComponents!
    : [{
        id: 'DUT',
        name: 'DUT',
        definitionId: dut.id.toLowerCase(),
        properties: { ...dut.defaultParams },
        pins: dut.ports.map((port) => ({
          id: port.id || port.name,
          name: port.name,
          electricalType: /^(in|input)/i.test(port.direction || '')
            ? 'input'
            : /^(out|output)/i.test(port.direction || '') ? 'output' : 'bidirectional',
        })),
      }];
  const problem = buildCanvasLogicProblem(components, internalWires);
  if (!problem || problem.gates.length === 0) {
    throw new Error(`${dut.displayName} does not expose logic gates supported by the logic evaluator.`);
  }

  const inputs: Record<string, number> = { ...problem.inputs };
  const inputAliases = new Map<string, string>();
  const { find, keyOf } = buildPinNetFinder(components, internalWires);

  if (hasInternal) {
    // Match exact gate IDs emitted by buildCanvasLogicProblem (uses buildComponentLabelMap).
    const labelMap = buildComponentLabelMap(components);
    const gateRefOf = (comp: any): string =>
      labelMap.get(comp.id)?.reference || String(comp?.name || comp?.id || '');
    const gateOutputNets = new Map<string, string>();
    const gatePinToNet = new Map<string, string>();
    for (const comp of components) {
      const pins: any[] = Array.isArray(comp?.pins) ? comp.pins : [];
      const outPin = pins.find((p) => /^(y|out|output|q)$/i.test(String(p?.name || p?.id || '').trim()))
        || pins.find((p) => /^(out|output)$/i.test(String(p?.type || p?.electricalType || '')));
      const ref = gateRefOf(comp);
      const matchedGate = problem.gates.find((g) => g.id === ref || g.id === comp.name || g.id === comp.id);
      if (outPin && matchedGate) {
        const pname = String(outPin.name || outPin.id || '').trim();
        if (pname) gateOutputNets.set(find(keyOf(String(comp.id), pname)), matchedGate.id);
      }
      for (const p of pins) {
        const pname = String(p?.name || p?.id || '').trim();
        if (pname) gatePinToNet.set(`${comp.id}:${pname.toUpperCase()}`, find(keyOf(String(comp.id), pname)));
      }
    }

    const inputPorts = dut.ports.filter(isLogicDataInput);
    const inputNetToGateInput = new Map<string, string>();
    for (const gate of problem.gates) {
      const comp = components.find((c) => gateRefOf(c) === gate.id || String(c.name || c.id) === gate.id || String(c.id) === gate.id);
      if (!comp) continue;
      const pins: any[] = Array.isArray(comp.pins) ? comp.pins : [];
      const dataPins = pins.filter((p) => {
        const n = String(p?.name || p?.id || '').trim().toUpperCase();
        return !/^(Y|OUT|OUTPUT|Q|VCC|VDD|VSS|GND|GROUND|VEE|V\+|V-|OE|EN|ENABLE|NC)$/.test(n)
          && !/^(output)$/i.test(String(p?.type || p?.electricalType || ''));
      });
      dataPins.forEach((p, idx) => {
        const token = gate.in[idx];
        if (token && Object.prototype.hasOwnProperty.call(inputs, token)) {
          const net = find(keyOf(String(comp.id), String(p.name || p.id || '')));
          inputNetToGateInput.set(net, token);
        }
      });
    }

    for (const port of inputPorts) {
      if (Object.prototype.hasOwnProperty.call(inputs, port.name)) {
        inputAliases.set(port.name, port.name);
        continue;
      }
      const normalizedPort = port.name.trim().toLowerCase();
      const portComp = components.find((c) => {
        const def = String(c.definitionId || '').toLowerCase();
        const label = getPortComponentLabel(c).toLowerCase();
        return (def === 'port' || def === 'logic_toggle' || def === 'input_port')
          && (label === normalizedPort || String(c.id).toLowerCase() === normalizedPort);
      });
      if (portComp && Array.isArray(portComp.pins) && portComp.pins.length > 0) {
        const pName = String(portComp.pins[0].name || portComp.pins[0].id || '').trim();
        const net = find(keyOf(String(portComp.id), pName));
        const mapped = inputNetToGateInput.get(net);
        if (mapped) {
          inputAliases.set(port.name, mapped);
          continue;
        }
      }
      // Fallback: case-insensitive match to an existing problem input key
      const ciMatch = Object.keys(inputs).find((k) => k.toLowerCase() === normalizedPort);
      if (ciMatch) inputAliases.set(port.name, ciMatch);
    }

    for (const [name, value] of Object.entries(digitalInputs)) {
      const targetKey = inputAliases.get(name) || name;
      if (!Object.prototype.hasOwnProperty.call(inputs, targetKey)) {
        // Ignore unmapped external input names silently when multiple internal aliases exist only if already matched
        if (Object.keys(inputs).length === 0) {
          throw new Error(`Input pin "${name}" is not connected to a logic input on ${dut.displayName}.`);
        }
        continue;
      }
      inputs[targetKey] = value;
    }

    // Map each external output port to its driving gate ID
    const outputNodes: Record<string, string> = {};
    for (const port of outputPorts) {
      const normalizedPort = port.name.trim().toLowerCase();
      const portComp = components.find((c) => {
        const def = String(c.definitionId || '').toLowerCase();
        const label = getPortComponentLabel(c).toLowerCase();
        return (def === 'port' || def === 'output_port' || def === 'logic_lamp' || def === 'led')
          && (label === normalizedPort || String(c.id).toLowerCase() === normalizedPort);
      });
      if (portComp && Array.isArray(portComp.pins) && portComp.pins.length > 0) {
        const pName = String(portComp.pins[0].name || portComp.pins[0].id || '').trim();
        const net = find(keyOf(String(portComp.id), pName));
        const driver = gateOutputNets.get(net);
        if (driver) {
          outputNodes[port.name] = driver;
          continue;
        }
      }
      // Fallback: single gate or matching gate name/id
      const directGate = problem.gates.find((g) => g.id.toLowerCase() === normalizedPort)
        || (problem.gates.length === 1 && outputPorts.length === 1 ? problem.gates[0] : undefined);
      if (directGate) {
        outputNodes[port.name] = directGate.id;
      }
    }

    if (Object.keys(outputNodes).length === 0) {
      // Final fallback: pair remaining gates with output ports in declaration order
      if (problem.gates.length >= outputPorts.length) {
        outputPorts.forEach((port, idx) => {
          outputNodes[port.name] = problem.gates[idx].id;
        });
      } else {
        throw new Error(`${dut.displayName} outputs could not be mapped to supported logic gates.`);
      }
    }

    return {
      payload: {
        analysis: 'logic',
        gates: problem.gates,
        inputs,
        truth_table: false,
      },
      outputNodes,
      inputNodes: Object.fromEntries(inputAliases.entries()),
    };
  }

  for (const [name, value] of Object.entries(digitalInputs)) {
    if (!Object.prototype.hasOwnProperty.call(inputs, name)) {
      throw new Error(`Input pin "${name}" is not connected to a logic input on ${dut.displayName}.`);
    }
    inputs[name] = value;
  }
  const outputNodes: Record<string, string> = {};
  if (outputPorts.length === 1 && problem.gates.length === 1) {
    outputNodes[outputPorts[0].name] = problem.gates[0].id;
  } else {
    outputPorts.forEach((port, idx) => {
      const gate = problem.gates[idx] || problem.gates[0];
      outputNodes[port.name] = gate.id;
    });
  }
  return {
    payload: {
      analysis: 'logic',
      gates: problem.gates,
      inputs,
      truth_table: false,
    },
    outputNodes,
    inputNodes: Object.fromEntries(Object.keys(inputs).map((k) => [k, k])),
  };
}

export function buildLabTruthTableVectors(
  dut: LabDut,
): Array<Record<string, 0 | 1>> {
  const inputs = dut.ports.filter(isLogicDataInput);
  if (/(?:sn)?74hc74|dual.?d.?flip.?flop/i.test(`${dut.id} ${dut.displayName}`)) {
    const vectors: Array<Record<string, 0 | 1>> = [];
    for (const [data, clock] of [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0, 1]]) {
      const states: Record<string, 0 | 1> = Object.fromEntries(inputs.map((port) => [port.name, 1 as 0 | 1]));
      for (const channel of ['1', '2']) {
        const dataPin = inputs.find((port) => new RegExp(`^(?:${channel}D|D${channel})$`, 'i').test(port.name));
        const clockPin = inputs.find((port) => new RegExp(`^(?:${channel}CLK|CLK${channel}|${channel}CP)$`, 'i').test(port.name));
        if (dataPin) states[dataPin.name] = data as 0 | 1;
        if (clockPin) states[clockPin.name] = clock as 0 | 1;
      }
      vectors.push(states);
    }
    return vectors;
  }
  if (inputs.length === 0) return [];
  if (inputs.length <= 6) {
    return Array.from({ length: 2 ** inputs.length }, (_, vector) =>
      Object.fromEntries(
        inputs.map((port, index) => [
          port.name,
          ((vector >> (inputs.length - index - 1)) & 1) as 0 | 1,
        ]),
      ),
    );
  }

  const groupedInputs = new Map<string, LabDutPort[]>();
  for (const port of inputs) {
    const match = /^(\d+)[A-Z]$/i.exec(port.name);
    if (!match) continue;
    const group = groupedInputs.get(match[1]) || [];
    group.push(port);
    groupedInputs.set(match[1], group);
  }
  const gateInputs = [...groupedInputs.values()].filter((group) => group.length > 0);
  if (gateInputs.length === 0) return [];

  return gateInputs.flatMap((group) =>
    Array.from({ length: 2 ** group.length }, (_, vector) => {
      const states: Record<string, 0 | 1> = Object.fromEntries(
        inputs.map((port) => [port.name, 0 as 0 | 1]),
      );
      group.forEach((port, index) => {
        states[port.name] = ((vector >> (group.length - index - 1)) & 1) as 0 | 1;
      });
      return states;
    }),
  );
}

export function buildLabTestBenchRequest(
  dut: LabDut,
  settings: LabTestBenchSettings,
): SimulateRequestPayload {
  if (!dut.ports || dut.ports.length < 2) {
    throw new Error(`${dut.displayName} needs at least two pins to run a bench test.`);
  }
  const ports = dut.ports;
  const redPin = settings.redPin === 'GND' || ports.some((pin) => pin.name === settings.redPin)
    ? settings.redPin
    : ports[0].name;
  const blackPin = settings.blackPin === 'GND' || ports.some((pin) => pin.name === settings.blackPin)
    ? settings.blackPin
    : ports[1].name;
  const group = getLabDutGroup(dut);
  const isDigital = isLabDigitalDut(dut);
  const components: SimulateRequestPayload['components'] = [
    makeComponent(
      'DUT',
      dut.isCustom ? 'custom_ic' : dut.id,
      { ...dut.defaultParams, ...settings.properties, fault: settings.fault },
      ports,
      dut.isCustom
        ? {
            type: 'custom_ic',
            icId: dut.id,
            internal: dut.internal,
            portBindings: Object.fromEntries(ports.map((pin) => [pin.name, `DUT.${pin.name}`])),
          }
        : {},
    ),
    makeComponent('GND', 'ground', {}, [{ id: 'GND', name: 'GND' }]),
  ];
  const wires = [];
  const isThreeTerminalRegulator = /(?:lm)?(?:7805|317)\b/i.test(`${dut.id} ${dut.displayName}`);
  const powerPin = ports.find((pin) =>
    isThreeTerminalRegulator
      ? /^(in|vin|vcc|vdd|v\+|vs\+)$/i.test(pin.name)
      : /^(vcc|vdd|v\+|vs\+)$/i.test(pin.name)
  );
  const groundPin = ports.find((pin) => /^(gnd|vss|0v|ground|v-|adj_gnd|gnd\/adj)$/i.test(pin.name));
  const explicitPsuMode = settings.psuPosPin !== undefined || settings.psuNegPin !== undefined;
  const psuPosTarget =
    explicitPsuMode
      ? (settings.psuPosPin && ports.some((p) => p.name === settings.psuPosPin) ? settings.psuPosPin : '')
      : (powerPin?.name || redPin);
  const psuNegTarget =
    explicitPsuMode
      ? (settings.psuNegPin === 'GND'
          ? 'GND'
          : settings.psuNegPin && ports.some((p) => p.name === settings.psuNegPin)
            ? settings.psuNegPin
            : '')
      : (groundPin?.name || (ports.length === 2 ? (blackPin === psuPosTarget ? ports.find((pin) => pin.name !== psuPosTarget)?.name || '' : blackPin) : ''));
  const needsBenchSupply = explicitPsuMode
    ? settings.mode === 'psu' && settings.supplyVoltage > 0 && Boolean(psuPosTarget && psuNegTarget && psuPosTarget !== psuNegTarget)
    : settings.mode === 'psu' && group !== 'Sources' && (!isDigital || !!powerPin || !!groundPin);

  const useProbeComp = Boolean(settings.probeComp);
  const explicitSigPin = settings.sigPin;
  const sigTargetPin =
    explicitSigPin === undefined
      ? powerPin?.name || redPin
      : explicitSigPin && explicitSigPin !== 'SIGGEN.OUT' && ports.some((p) => p.name === explicitSigPin)
        ? explicitSigPin
        : '';
  const hasDirectSigLoopback =
    settings.ch1Pin === 'SIGGEN.OUT' ||
    settings.ch2Pin === 'SIGGEN.OUT' ||
    Boolean(settings.logicPins?.some((lp) => lp.pin === 'SIGGEN.OUT'));
  const useSigGen = Boolean(
    !useProbeComp &&
    settings.signalGenerator?.enabled &&
    (
      explicitSigPin === undefined
        ? !isDigital && group !== 'Sources'
        : Boolean(sigTargetPin) || hasDirectSigLoopback
    ),
  );
  const connectSigToDut = Boolean(useSigGen && sigTargetPin && group !== 'Sources');

  if (useProbeComp) {
    components.push(
      makeComponent(
        'PROBE_COMP_CLK',
        'digital_clock',
        {
          frequency: 1,
          frequencyUnit: 'kHz',
          logicHighV: 5,
          logicLowV: 0,
          dutyCyclePct: 50,
          phaseDeg: 0,
        },
        [
          { id: 'OUT', name: 'OUT' },
          { id: 'GND', name: 'GND' },
        ],
      ),
    );
    wires.push(makeWire('LAB_W_CAL_GND', 'PROBE_COMP_CLK', 'GND', 'GND', 'GND'));
  }

  if (useSigGen && settings.signalGenerator) {
    const sg = settings.signalGenerator;
    const freqHz = Math.max(1, sg.frequencyHz);
    const useKhz = freqHz >= 1000;
    components.push(
      makeComponent(
        'SIGGEN',
        'function_generator',
        {
          waveform: sg.waveform,
          frequency: useKhz ? freqHz / 1000 : freqHz,
          frequencyUnit: useKhz ? 'kHz' : 'Hz',
          amplitudeVpp: sg.amplitudeVpp,
          dcOffsetV: sg.offsetV,
          dutyCyclePct: sg.dutyCyclePct,
          phaseDeg: 0,
        },
        [
          { id: 'POS', name: 'POS' },
          { id: 'NEG', name: 'NEG' },
        ],
      ),
    );
    wires.push(makeWire('LAB_W_SIG_GND', 'SIGGEN', 'NEG', 'GND', 'GND'));
    if (connectSigToDut) {
      if (settings.seriesResistance > 0) {
        components.push(
          makeComponent('R_SIG', 'resistor', { resistance: settings.seriesResistance }, [
            { id: '1', name: '1' },
            { id: '2', name: '2' },
          ]),
        );
        wires.push(makeWire('LAB_W_SIG_RSIG', 'SIGGEN', 'POS', 'R_SIG', '1'));
        wires.push(makeWire('LAB_W_RSIG_DUT', 'R_SIG', '2', 'DUT', sigTargetPin));
      } else {
        wires.push(makeWire('LAB_W_SIG_DUT', 'SIGGEN', 'POS', 'DUT', sigTargetPin));
      }
      if (groundPin && groundPin.name !== sigTargetPin) {
        wires.push(makeWire('LAB_W_SIG_DUT_RET', 'DUT', groundPin.name, 'GND', 'GND'));
      } else if (!groundPin && ports.length === 2) {
        const returnPin = blackPin === sigTargetPin
          ? ports.find((pin) => pin.name !== sigTargetPin)?.name
          : blackPin;
        if (returnPin && returnPin !== sigTargetPin) {
          // Real-world bench load / 1MΩ scope probe reference (prevents shorting DUT output pin to 0V GND)
          const isReactive = /capacitor|inductor/i.test(`${dut.id} ${dut.category} ${dut.displayName}`);
          const loadOhms = isReactive ? 1000 : 10000;
          components.push(
            makeComponent('R_SCOPE_LOAD', 'resistor', { resistance: loadOhms }, [
              { id: '1', name: '1' },
              { id: '2', name: '2' },
            ]),
          );
          wires.push(makeWire('LAB_W_SIG_DUT_LOAD', 'DUT', returnPin, 'R_SCOPE_LOAD', '1'));
          wires.push(makeWire('LAB_W_SIG_LOAD_GND', 'R_SCOPE_LOAD', '2', 'GND', 'GND'));
        }
      }
    } else if (!groundPin && ports.length >= 2) {
      wires.push(makeWire('LAB_W_DUT_GND', 'DUT', blackPin, 'GND', 'GND'));
    } else if (groundPin) {
      wires.push(makeWire('LAB_W_DUT_GND', 'DUT', groundPin.name, 'GND', 'GND'));
    }
  } else if (needsBenchSupply) {
    const powerTarget = psuPosTarget || powerPin?.name || redPin;
    components.push(
      makeComponent(
        'PSU',
        settings.psuCurrentLimited ? 'dc_current' : 'dc_voltage',
        settings.psuCurrentLimited
          ? { current: -(settings.psuCurrentLimitA || 0) }
          : { voltage: settings.supplyVoltage },
        [
          { id: 'POS', name: 'POS' },
          { id: 'NEG', name: 'NEG' },
        ],
      ),
    );
    if (settings.seriesResistance > 0) {
      components.push(
        makeComponent('R_LIMIT', 'resistor', { resistance: settings.seriesResistance }, [
          { id: '1', name: '1' },
          { id: '2', name: '2' },
        ]),
      );
      wires.push(makeWire('LAB_W_PSU_LIMIT', 'PSU', 'POS', 'R_LIMIT', '1'));
      wires.push(makeWire('LAB_W_LIMIT_DUT', 'R_LIMIT', '2', 'DUT', powerTarget));
    } else {
      wires.push(makeWire('LAB_W_PSU_DUT', 'PSU', 'POS', 'DUT', powerTarget));
    }
    if (explicitPsuMode && psuNegTarget && psuNegTarget !== 'GND') {
      wires.push(makeWire('LAB_W_DUT_GND', 'DUT', psuNegTarget, 'GND', 'GND'));
    } else if (groundPin) {
      wires.push(makeWire('LAB_W_DUT_GND', 'DUT', groundPin.name, 'GND', 'GND'));
    } else if (ports.length === 2) {
      const returnPin = blackPin === powerTarget ? ports.find((pin) => pin.name !== powerTarget)?.name : blackPin;
      if (returnPin) wires.push(makeWire('LAB_W_DUT_RETURN', 'DUT', returnPin, 'GND', 'GND'));
    }
    wires.push(makeWire('LAB_W_PSU_GND', 'PSU', 'NEG', 'GND', 'GND'));
  } else {
    wires.push(makeWire('LAB_W_DUT_GND', 'DUT', blackPin, 'GND', 'GND'));
  }

  const psuEarthPin = ports.find((pin) => pin.name === settings.psuGndPin)?.name;
  if (psuEarthPin) {
    const alreadyGrounded = wires.some((wire) =>
      (wire.from === 'DUT' && wire.fromPin === psuEarthPin && wire.to === 'GND') ||
      (wire.to === 'DUT' && wire.toPin === psuEarthPin && wire.from === 'GND'),
    );
    if (!alreadyGrounded) {
      wires.push(makeWire('LAB_W_PSU_EARTH_GND', 'DUT', psuEarthPin, 'GND', 'GND'));
    }
  }

  if (isDigital) {
    for (const pin of ports) {
      if (!/^(in|input)/i.test(pin.direction || '') || pin.name === powerPin?.name || pin.name === groundPin?.name) continue;
      if (connectSigToDut && pin.name === sigTargetPin) continue;
      const state = settings.digitalInputs?.[pin.name] ?? 0;
      const sourceId = `IN_${pin.name.replace(/[^A-Za-z0-9_]/g, '_')}`;
      components.push(makeComponent(sourceId, 'dc_voltage', { voltage: state ? settings.supplyVoltage : 0 }, [
        { id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' },
      ]));
      wires.push(makeWire(`LAB_W_${sourceId}_PIN`, sourceId, 'POS', 'DUT', pin.name));
      wires.push(makeWire(`LAB_W_${sourceId}_GND`, sourceId, 'NEG', 'GND', 'GND'));
    }
  }

  const resolvePinNode = (pin: string): string | null => {
    if (pin === 'GND') return 'GND.GND';
    return ports.some((port) => port.name === pin) ? `DUT.${pin}` : null;
  };
  const resolveScopeNode = (pin: string | undefined, legacyFallback: string): string | null => {
    if (pin === undefined) return legacyFallback;
    if (!pin) return null;
    if (pin === 'SIGGEN.OUT') return useSigGen ? 'SIGGEN.POS' : null;
    return resolvePinNode(pin);
  };

  const ch1Node = useProbeComp
    ? 'PROBE_COMP_CLK.OUT'
    : resolveScopeNode(
        settings.ch1Pin,
        useSigGen
          ? 'SIGGEN.POS'
          : `DUT.${redPin}`,
      );
  const ch2Node = useProbeComp
    ? resolveScopeNode(settings.ch2Pin, `DUT.${redPin}`)
    : resolveScopeNode(
        settings.ch2Pin,
        useSigGen ? `DUT.${redPin}` : `DUT.${blackPin}`,
      );

  const croChannels: SimulateRequestPayload['probes']['croChannels'] = [];
  if (ch1Node) {
    croChannels.push({
      channel: 'CH1',
      nodeKey: ch1Node,
      ...(settings.probeAttenuation?.CH1
        ? { probeAttenuation: settings.probeAttenuation.CH1 }
        : {}),
      ...(settings.probeVoltsPerDiv?.CH1
        ? { voltsPerDiv: settings.probeVoltsPerDiv.CH1 }
        : {}),
    });
  }
  if (ch2Node) {
    croChannels.push({
      channel: 'CH2',
      nodeKey: ch2Node,
      ...(settings.probeAttenuation?.CH2
        ? { probeAttenuation: settings.probeAttenuation.CH2 }
        : {}),
      ...(settings.probeVoltsPerDiv?.CH2
        ? { voltsPerDiv: settings.probeVoltsPerDiv.CH2 }
        : {}),
    });
  }

  const logicChannels: SimulateRequestPayload['probes']['logicChannels'] = (settings.logicPins || [])
    .map(({ channel, pin }) => {
      if (!pin) return null;
      if (pin === 'SIGGEN.OUT') {
        if (!useSigGen) return null;
        return { id: `la_ch${channel}`, label: `D${channel}·SIG`, nodeKey: 'SIGGEN.POS' };
      }
      const nodeKey = resolvePinNode(pin);
      if (!nodeKey) return null;
      return { id: `la_ch${channel}`, label: `D${channel}·${pin}`, nodeKey };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    components,
    wires,
    timebase: settings.timebase
      ? {
          durationSec: Math.max(1e-5, settings.timebase.durationSec),
          sampleCount: Math.max(64, Math.min(512, Math.round(settings.timebase.sampleCount))),
        }
      : { durationSec: 0.01, sampleCount: 101 },
    probes: {
      croChannels,
      logicChannels,
      dmm: {
        mode: settings.dmmMode,
        redNode: settings.dmmConnected === false ? undefined : resolvePinNode(redPin) || undefined,
        blackNode: settings.dmmConnected === false ? undefined : resolvePinNode(blackPin) || undefined,
        currentRange: settings.dmmConnected !== false && settings.dmmMode === 'a'
          ? settings.currentRange || 'mA'
          : undefined,
        wireId: settings.dmmConnected !== false && settings.dmmMode === 'a' && settings.mode === 'psu' && !connectSigToDut
          ? settings.seriesResistance > 0 ? 'LAB_W_LIMIT_DUT' : 'LAB_W_PSU_DUT'
          : undefined,
      },
    },
  };
}

export function buildLabQuickTestRequest(
  dut: LabDut,
  properties: Record<string, unknown> = dut.defaultParams,
  fault: LabFault = 'none',
): SimulateRequestPayload {
  if (isLabDigitalDut(dut)) {
    throw new Error(`${dut.displayName} requires a logic test, not an analog quick test.`);
  }
  if (dut.ports.length < 2) {
    throw new Error(`${dut.displayName} needs at least two pins for a quick test.`);
  }

  const group = getLabDutGroup(dut);
  const identity = `${dut.id} ${dut.displayName}`.toLowerCase();
  const isRegulator = /(?:lm)?(?:7805|317)\b/.test(identity);
  const isTwoTerminal = dut.ports.length === 2;
  if (group !== 'Sources' && !isRegulator && !isTwoTerminal) {
    throw new Error(`${dut.displayName} has no safe default analog test fixture.`);
  }

  const groundPin = dut.ports.find((pin) => /^(gnd|vss|0v|ground|v-|adj_gnd|gnd\/adj)$/i.test(pin.name));
  const positivePin = isRegulator
    ? dut.ports.find((pin) => /^(in|vin|vcc|vdd|v\+|vs\+)$/i.test(pin.name))
    : undefined;
  if (isRegulator && (!positivePin || !groundPin)) {
    throw new Error(`${dut.displayName} needs IN and GND pins for a safe regulator test.`);
  }
  const outputPin = isRegulator
    ? dut.ports.find((pin) => /^out$/i.test(pin.name))
    : dut.ports[0];
  const returnPin = groundPin?.name || dut.ports.find((pin) => pin.name !== outputPin?.name)?.name;
  if (!outputPin || !returnPin) {
    throw new Error(`${dut.displayName} does not expose a measurable output/return pin pair.`);
  }

  const isCurrentMeasurement = /wire|led|diode|zener/i.test(identity);
  return buildLabTestBenchRequest(dut, {
    properties,
    fault,
    mode: 'psu',
    dmmMode: isCurrentMeasurement ? 'a' : 'vdc',
    redPin: outputPin.name,
    blackPin: returnPin,
    supplyVoltage: isRegulator ? 7 : 5,
    seriesResistance: isTwoTerminal && group !== 'Sources' ? 100 : 0,
  });
}

export function getLabFaultOptions(dut: LabDut): Array<{ value: LabFault; label: string }> {
  const kind = `${dut.id} ${dut.category}`.toLowerCase();
  const options: Array<{ value: LabFault; label: string }> = [{ value: 'none', label: 'Healthy' }];
  if (/wire/.test(kind)) {
    options.push({ value: 'open', label: 'Open circuit' }, { value: 'corroded', label: 'Corroded / high resistance' });
  } else if (/bjt|transistor/.test(kind) && !/mosfet|fet/.test(kind)) {
    options.push(
      { value: 'open', label: 'Open circuit' },
      { value: 'be_open', label: 'B-E open' },
      { value: 'be_short', label: 'B-E short' },
      { value: 'bc_short', label: 'B-C short' },
      { value: 'ce_short', label: 'C-E short' },
    );
  } else if (/mosfet|fet/.test(kind)) {
    options.push(
      { value: 'open', label: 'Open circuit' },
      { value: 'short', label: 'Dead short' },
      { value: 'ds_short', label: 'D-S short' },
      { value: 'gate_short', label: 'Gate blown (G-S short)' },
    );
  } else if (/diode|led|zener/.test(kind)) {
    options.push(
      { value: 'open', label: 'Open circuit' },
      { value: 'short', label: 'Dead short' },
      { value: 'leaky', label: 'Leaky junction' },
    );
  } else if (/capacitor/.test(kind)) {
    options.push(
      { value: 'open', label: 'Open circuit' },
      { value: 'short', label: 'Dead short' },
      { value: 'leaky', label: 'Leaky capacitor' },
    );
  } else if (/resistor|inductor|fuse/.test(kind)) {
    options.push({ value: 'open', label: 'Open circuit' }, { value: 'short', label: 'Dead short' });
  }
  if (/resistor|fuse/.test(kind)) options.push({ value: 'drifted', label: 'Drifted +25%' });
  if (isLabDigitalDut(dut) || getLabDutGroup(dut) === 'Standard ICs') {
    if (!options.some((option) => option.value === 'open')) {
      options.push({ value: 'open', label: 'Output open / Hi-Z' });
    }
    options.push(
      { value: 'stuck_high', label: 'Output stuck high' },
      { value: 'stuck_low', label: 'Output stuck low' },
      { value: 'missing_power', label: 'Missing power' },
    );
  }
  return options;
}
