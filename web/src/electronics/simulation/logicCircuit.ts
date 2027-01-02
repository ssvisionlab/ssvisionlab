import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import type { LogicGateInput } from '../../core/kernel/EngineeringAPI';

export interface CanvasLogicProblem {
  gates: LogicGateInput[];
  inputs: Record<string, number>;
}

const GATE_TYPES: Record<string, string> = {
  and: 'AND',
  and_gate: 'AND',
  nand: 'NAND',
  nand_gate: 'NAND',
  or: 'OR',
  or_gate: 'OR',
  nor: 'NOR',
  nor_gate: 'NOR',
  xor: 'XOR',
  xor_gate: 'XOR',
  xnor: 'XNOR',
  xnor_gate: 'XNOR',
  not: 'NOT',
  not_gate: 'NOT',
  inverter: 'NOT',
  cmos_not: 'NOT',
  buffer: 'BUFFER',
  buffer_gate: 'BUFFER',
};

const OUTPUT_PIN_NAMES = new Set(['Y', 'OUT', 'OUTPUT', 'Q']);
const NON_DATA_PIN_NAMES = new Set([
  'VCC', 'VDD', 'VSS', 'GND', 'GROUND', 'VEE', 'V+', 'V-', 'OE', 'EN', 'ENABLE', 'NC',
]);

function pinName(pin: any): string {
  return String(pin?.name || pin?.id || '').trim();
}

function componentGateType(comp: any): string | null {
  const definitionId = String(comp?.definitionId || '').toLowerCase();
  if (definitionId === 'logic_gate') {
    const configured = String(comp?.properties?.gate || '').toLowerCase();
    return GATE_TYPES[configured] || null;
  }
  return GATE_TYPES[definitionId] || null;
}

function componentOutputPin(comp: any): any | undefined {
  const pins: any[] = Array.isArray(comp?.pins) ? comp.pins : [];
  return pins.find((pin) => OUTPUT_PIN_NAMES.has(pinName(pin).toUpperCase()))
    || pins.find((pin) => String(pin?.type || pin?.electricalType || '').toLowerCase() === 'output');
}

function createUnionFind() {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    const current = parent.get(key);
    if (!current) {
      parent.set(key, key);
      return key;
    }
    if (current === key) return key;
    const root = find(current);
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };
  return { find, union };
}

export function buildCanvasLogicProblem(
  components: readonly any[],
  wires: readonly any[]
): CanvasLogicProblem | null {
  const gates = components
    .map((comp) => ({ comp, type: componentGateType(comp), output: componentOutputPin(comp) }))
    .filter((entry) => Boolean(entry.type && entry.output));
  if (gates.length === 0) return null;

  const labels = buildComponentLabelMap(components);
  const pinKey = (componentId: string, name: string) => `${componentId}_${name.trim().toUpperCase()}`;
  const { find, union } = createUnionFind();

  for (const comp of components) {
    for (const pin of comp.pins || []) find(pinKey(comp.id, pinName(pin)));
  }
  for (const wire of wires) {
    const from = String(wire.from || wire.startComponentId || '');
    const to = String(wire.to || wire.endComponentId || '');
    const fromPin = String(wire.fromPin || wire.startPin || '');
    const toPin = String(wire.toPin || wire.endPin || '');
    if (from && fromPin && to && toPin) {
      union(pinKey(from, fromPin), pinKey(to, toPin));
    }
  }

  const outputDrivers = new Map<string, string>();
  const toggleInputs = new Map<string, { name: string; value: number }>();
  const primaryInputs: Record<string, number> = {};
  const inputNamesByNet = new Map<string, string>();
  const uniqueInputName = (preferred: string): string => {
    const base = preferred.trim().replace(/[^A-Za-z0-9_]/g, '') || 'IN';
    let name = base;
    let suffix = 2;
    while (Object.prototype.hasOwnProperty.call(primaryInputs, name)) name = `${base}_${suffix++}`;
    primaryInputs[name] = 0;
    return name;
  };

  for (const { comp, output } of gates) {
    const ref = labels.get(comp.id)?.reference || comp.name || comp.id;
    const key = find(pinKey(comp.id, pinName(output)));
    if (outputDrivers.has(key)) {
      throw new Error(`Multiple logic gates drive net ${key.replace('_', '.')}.`);
    }
    outputDrivers.set(key, ref);
  }

  const gateInputs: Array<{ comp: any; type: string; id: string; pins: any[] }> = [];
  for (const { comp, type, output } of gates) {
    const outputKey = pinKey(comp.id, pinName(output));
    const pins = (comp.pins || []).filter((pin: any) => {
      const name = pinName(pin).toUpperCase();
      if (pinKey(comp.id, pinName(pin)) === outputKey || NON_DATA_PIN_NAMES.has(name)) return false;
      if (['input', 'clock'].includes(String(pin?.type || pin?.electricalType || '').toLowerCase())) return true;
      return !OUTPUT_PIN_NAMES.has(name);
    });
    if (pins.length === 0) {
      throw new Error(`Logic gate ${labels.get(comp.id)?.reference || comp.name || comp.id} has no input pins.`);
    }
    gateInputs.push({
      comp,
      type: type!,
      id: labels.get(comp.id)?.reference || comp.name || comp.id,
      pins,
    });
  }

  for (const comp of components) {
    if (String(comp.definitionId || '').toLowerCase() !== 'logic_toggle') continue;
    const output = componentOutputPin(comp) || (comp.pins || [])[0];
    if (!output) continue;
    const key = find(pinKey(comp.id, pinName(output)));
    if (outputDrivers.has(key)) {
      throw new Error(`Logic toggle ${comp.name || comp.id} shares a net driven by a gate output.`);
    }
    toggleInputs.set(key, {
      name: labels.get(comp.id)?.reference || comp.name || comp.id,
      value: Number(comp.properties?.logicState ?? 0) ? 1 : 0,
    });
  }

  const logicGates: LogicGateInput[] = gateInputs.map(({ comp, type, id, pins }) => ({
    id,
    type,
    in: pins.map((pin: any) => {
      const net = find(pinKey(comp.id, pinName(pin)));
      const driver = outputDrivers.get(net);
      if (driver) return driver;
      let inputName = inputNamesByNet.get(net);
      if (!inputName) {
        const toggle = toggleInputs.get(net);
        inputName = uniqueInputName(toggle?.name || pinName(pin) || 'IN');
        inputNamesByNet.set(net, inputName);
        if (toggle) primaryInputs[inputName] = toggle.value;
      }
      return inputName;
    }),
  }));

  const outputGates: LogicGateInput[] = components
    .filter((comp) => String(comp.definitionId || '').toLowerCase() === 'logic_output')
    .map((comp) => {
      const outputPin = (comp.pins || []).find((pin: any) => pinName(pin).toUpperCase() === 'IN')
        || (comp.pins || [])[0];
      if (!outputPin) return null;

      const net = find(pinKey(comp.id, pinName(outputPin)));
      const driver = outputDrivers.get(net);
      if (driver) {
        return {
          id: labels.get(comp.id)?.reference || comp.name || comp.id,
          type: 'BUFFER',
          in: [driver],
        };
      }

      let inputName = inputNamesByNet.get(net);
      if (!inputName) {
        const toggle = toggleInputs.get(net);
        inputName = uniqueInputName(toggle?.name || pinName(outputPin) || 'IN');
        inputNamesByNet.set(net, inputName);
        if (toggle) primaryInputs[inputName] = toggle.value;
      }
      return {
        id: labels.get(comp.id)?.reference || comp.name || comp.id,
        type: 'BUFFER',
        in: [inputName],
      };
    })
    .filter((gate): gate is LogicGateInput => gate !== null);

  return { gates: [...logicGates, ...outputGates], inputs: primaryInputs };
}
