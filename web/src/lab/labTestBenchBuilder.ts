import type { SimulateRequestPayload } from '../core/api/simulateClient';
import type { SolveCircuitPayload } from '../core/kernel/EngineeringAPI';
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

export interface LabTestBenchSettings {
  properties: Record<string, unknown>;
  fault: LabFault;
  mode: 'dmm' | 'psu';
  dmmMode: 'vdc' | 'a' | 'ohm' | 'diode' | 'continuity';
  redPin: string;
  blackPin: string;
  supplyVoltage: number;
  seriesResistance: number;
  digitalInputs?: Record<string, 0 | 1>;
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
  const standardIds = standardDuts.map((dut) => catalogIdentity(dut.id)).filter(Boolean);
  const standardNames = standardDuts.map((dut) => catalogIdentity(dut.displayName)).filter(Boolean);
  return customDuts.filter((dut) => {
    const id = catalogIdentity(dut.id);
    const name = catalogIdentity(dut.displayName);
    return !standardIds.some((standardId) =>
      id === standardId || (standardId.length >= 5 && (id.startsWith(standardId) || id.endsWith(standardId)))
    ) && !standardNames.some((standardName) =>
      name === standardName || (standardName.length >= 8 && (name.startsWith(standardName) || name.endsWith(standardName)))
    );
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
  if (/^(and|nand|or|nor|xor|xnor|not|buffer|tri_state_buffer|logic_gate)$/.test(id)) return true;
  if (!dut.isCustom) return false;
  return dut.ports.some((port) => /^(in|input)$/i.test(port.direction || ''))
    && dut.ports.some((port) => /^(out|output|bidir)$/i.test(port.direction || ''));
}

export function canTraceLabDut(dut: LabDut): boolean {
  return dut.ports.length === 2
    && ['Wires', 'Passives', 'Semiconductors'].includes(getLabDutGroup(dut));
}

export function buildLabDigitalSolveRequest(
  dut: LabDut,
  digitalInputs: Record<string, 0 | 1>,
): { payload: SolveCircuitPayload; outputNodes: Record<string, string> } {
  const outputPorts = dut.ports.filter((port) => /^(out|output|bidir)/i.test(port.direction || ''));
  if (outputPorts.length !== 1) {
    throw new Error(`${dut.displayName} needs exactly one output pin for the current logic test bench.`);
  }
  const internalComponents = dut.internal?.components as any[] | undefined;
  const internalWires = dut.internal?.wires as any[] | undefined;
  const components = internalComponents?.length
    ? internalComponents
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
  const problem = buildCanvasLogicProblem(components, internalWires || []);
  if (!problem || problem.gates.length !== 1) {
    throw new Error(`${dut.displayName} does not expose a single logic gate supported by the logic evaluator.`);
  }
  const inputs = { ...problem.inputs };
  for (const [name, value] of Object.entries(digitalInputs)) {
    if (!Object.prototype.hasOwnProperty.call(inputs, name)) {
      throw new Error(`Input pin "${name}" is not connected to a logic input on ${dut.displayName}.`);
    }
    inputs[name] = value;
  }
  const outputPin = outputPorts[0].name;
  return {
    payload: {
      analysis: 'logic',
      gates: problem.gates,
      inputs,
      truth_table: false,
    },
    outputNodes: { [outputPin]: problem.gates[0].id },
  };
}

export function buildLabTestBenchRequest(
  dut: LabDut,
  settings: LabTestBenchSettings,
): SimulateRequestPayload {
  if (!dut.ports || dut.ports.length < 2) {
    throw new Error(`${dut.displayName} needs at least two pins to run a bench test.`);
  }
  const ports = dut.ports;
  const redPin = ports.some((pin) => pin.name === settings.redPin) ? settings.redPin : ports[0].name;
  const blackPin = ports.some((pin) => pin.name === settings.blackPin) ? settings.blackPin : ports[1].name;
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
  const powerPin = ports.find((pin) => /^(vcc|vdd|v\+|vs\+)$/i.test(pin.name));
  const groundPin = ports.find((pin) => /^(gnd|vss|0v|ground|v-)$/i.test(pin.name));
  const needsBenchSupply = settings.mode === 'psu'
    && group !== 'Sources'
    && (!isDigital || !!powerPin || !!groundPin);

  if (needsBenchSupply) {
    const powerTarget = powerPin?.name || redPin;
    components.push(
      makeComponent('PSU', 'dc_voltage', { voltage: settings.supplyVoltage }, [
        { id: 'POS', name: 'POS' },
        { id: 'NEG', name: 'NEG' },
      ]),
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
    if (groundPin) {
      wires.push(makeWire('LAB_W_DUT_GND', 'DUT', groundPin.name, 'GND', 'GND'));
    } else if (ports.length === 2) {
      const returnPin = blackPin === powerTarget ? ports.find((pin) => pin.name !== powerTarget)?.name : blackPin;
      if (returnPin) wires.push(makeWire('LAB_W_DUT_RETURN', 'DUT', returnPin, 'GND', 'GND'));
    }
    wires.push(makeWire('LAB_W_PSU_GND', 'PSU', 'NEG', 'GND', 'GND'));
  } else {
    wires.push(makeWire('LAB_W_DUT_GND', 'DUT', blackPin, 'GND', 'GND'));
  }

  if (isDigital) {
    for (const pin of ports) {
      if (!/^(in|input)/i.test(pin.direction || '') || pin.name === powerPin?.name || pin.name === groundPin?.name) continue;
      const state = settings.digitalInputs?.[pin.name] ?? 0;
      const sourceId = `IN_${pin.name.replace(/[^A-Za-z0-9_]/g, '_')}`;
      components.push(makeComponent(sourceId, 'dc_voltage', { voltage: state ? settings.supplyVoltage : 0 }, [
        { id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' },
      ]));
      wires.push(makeWire(`LAB_W_${sourceId}_PIN`, sourceId, 'POS', 'DUT', pin.name));
      wires.push(makeWire(`LAB_W_${sourceId}_GND`, sourceId, 'NEG', 'GND', 'GND'));
    }
  }

  return {
    components,
    wires,
    timebase: { durationSec: 0.01, sampleCount: 101 },
    probes: {
      croChannels: [
        { channel: 'CH1', nodeKey: `DUT.${redPin}` },
        { channel: 'CH2', nodeKey: `DUT.${blackPin}` },
      ],
      logicChannels: [],
      dmm: {
        mode: settings.dmmMode,
        redNode: `DUT.${redPin}`,
        blackNode: `DUT.${blackPin}`,
        wireId: settings.dmmMode === 'a' && settings.mode === 'psu'
          ? settings.seriesResistance > 0 ? 'LAB_W_LIMIT_DUT' : 'LAB_W_PSU_DUT'
          : undefined,
      },
    },
  };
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
