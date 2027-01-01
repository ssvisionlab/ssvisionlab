import { buildIsolatedNets } from './RealWorldCircuitSolver';
import { getRealWorldSpec, getWireRealWorldSpec } from '../electrical/realWorldSpecs';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import type { Workspace } from '../../editor/workspace/Workspace';

export interface CanonicalNetlistComponent {
  id: string;
  name: string;
  type: 'R' | 'C' | 'L' | 'V' | 'I';
  n1: string;
  n2: string;
  value: number; // Strictly SI (Ohms, Farads, Henrys, Volts, Amps)
  phase_deg?: number;
  realWorld?: {
    r_int?: number;
    esr?: number;
    dcr?: number;
  };
}

export interface CanonicalNetlistWire {
  id: string;
  n1: string;
  n2: string;
  resistance_ohm: number;
  length_m: number;
}

export interface CanonicalNetlist {
  components: CanonicalNetlistComponent[];
  wires: CanonicalNetlistWire[];
  warnings: string[];
}

export function suggestTheveninPortNode(netlist: CanonicalNetlist): string | null {
  const sourceNodes = new Set(
    netlist.components
      .filter((component) => component.type === 'V' || component.type === 'I')
      .flatMap((component) => [component.n1, component.n2])
      .filter((node) => node !== '0')
  );
  const nodes = Array.from(new Set(netlist.components.flatMap((component) => [component.n1, component.n2])))
    .filter((node) => node !== '0');
  return nodes.find((node) => !sourceNodes.has(node)) || nodes[0] || null;
}

function normPin(raw: string | undefined): string {
  return String(raw || '').trim().toUpperCase();
}

function findPinKey(comp: any, candidates: string[], fallbackIndex: number): string {
  const pins: any[] = Array.isArray(comp?.pins) ? comp.pins : [];
  for (const cand of candidates) {
    const found = pins.find((p) => {
      const n = normPin(p?.name);
      const id = normPin(p?.id || p?.definition?.id);
      return n === cand || id === cand || id.endsWith(`_${cand}`);
    });
    if (found) {
      return `${comp.id}_${normPin(found.name || found.id)}`;
    }
  }
  if (pins[fallbackIndex]) {
    return `${comp.id}_${normPin(pins[fallbackIndex].name || pins[fallbackIndex].id)}`;
  }
  return `${comp.id}_${candidates[0]}`;
}

/**
 * Single source of truth for circuit connectivity & SI normalization.
 * Uses buildIsolatedNets() to resolve all wire_junction dots and wires into
 * canonical net IDs ("0" = ground, "N001", "N002", ...).
 */
export function buildCanonicalNetlist(workspace: Workspace): CanonicalNetlist {
  const components = workspace.componentManager.getAllComponents();
  const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];

  const nets = buildIsolatedNets(components, wires);
  const labelMap = buildComponentLabelMap(components);

  const groundIds = new Set(
    components
      .filter((c) => (c?.definitionId || '').toLowerCase() === 'ground')
      .map((c) => c.id)
  );

  // Build ideal pin -> canonical net map ("0" for any net touching a ground component)
  const pinToNet = new Map<string, string>();
  let netCounter = 1;
  for (const net of nets) {
    const touchesGround = net.pins.some((p) => groundIds.has(p.componentId));
    const netName = touchesGround ? '0' : `N${String(netCounter++).padStart(3, '0')}`;
    for (const pin of net.pins) {
      pinToNet.set(`${pin.componentId}_${normPin(pin.pinName)}`, netName);
    }
  }

  const getNet = (pinKey: string): string => pinToNet.get(pinKey) ?? pinKey;

  const canonicalComponents: CanonicalNetlistComponent[] = [];
  const warnings: string[] = [];

  for (const comp of components) {
    const defId = (comp.definitionId || '').toLowerCase();
    if (defId === 'ground' || defId === 'wire_junction') {
      continue;
    }

    const spec = getRealWorldSpec(comp);
    const name = labelMap.get(comp.id)?.reference || comp.name || comp.id;

    if (spec.family === 'resistor') {
      const p1 = findPinKey(comp, ['1', 'P1', 'A'], 0);
      const p2 = findPinKey(comp, ['2', 'P2', 'B'], 1);
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'R',
        n1: getNet(p1),
        n2: getNet(p2),
        value: Math.max(1e-3, spec.resistanceOhm ?? 1000),
      });
    } else if (spec.family === 'capacitor') {
      const p1 = findPinKey(comp, ['1', 'P1', 'A', 'POS', '+'], 0);
      const p2 = findPinKey(comp, ['2', 'P2', 'B', 'NEG', '-'], 1);
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'C',
        n1: getNet(p1),
        n2: getNet(p2),
        value: Math.max(1e-15, spec.capacitanceF ?? 1e-6),
        realWorld: { esr: Math.max(0.01, spec.esrOhm ?? 0.2) },
      });
    } else if (spec.family === 'inductor') {
      const p1 = findPinKey(comp, ['1', 'P1', 'A'], 0);
      const p2 = findPinKey(comp, ['2', 'P2', 'B'], 1);
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'L',
        n1: getNet(p1),
        n2: getNet(p2),
        value: Math.max(1e-12, spec.inductanceH ?? 1e-3),
        realWorld: { dcr: Math.max(0.05, spec.dcResistanceOhm ?? 0.5) },
      });
    } else if (spec.family === 'source_dc') {
      const pPos = findPinKey(comp, ['POS', 'V+', '+', 'POSITIVE', 'OUT'], 0);
      const pNeg = findPinKey(comp, ['NEG', 'V-', '-', 'NEGATIVE', 'GND'], 1);
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'V',
        n1: getNet(pPos),
        n2: getNet(pNeg),
        value: spec.nominalVoltageV ?? 5,
        realWorld: { r_int: Math.max(0.01, spec.internalResistanceOhm ?? (defId === 'battery' ? 1.2 : 0.1)) },
      });
    } else if (spec.family === 'source_ac') {
      const isFunctionGenerator = defId === 'function_generator';
      const pPos = findPinKey(
        comp,
        isFunctionGenerator ? ['OUT', 'OUTPUT', 'POS', 'V+', '+'] : ['V+', 'POS', '+', 'OUT'],
        0
      );
      const pNeg = findPinKey(
        comp,
        isFunctionGenerator ? ['COM', 'GND', 'GROUND', 'NEG', 'V-', '-'] : ['V-', 'NEG', '-', 'GND'],
        1
      );
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'V',
        n1: getNet(pPos),
        n2: getNet(pNeg),
        value: spec.amplitudeV ?? spec.nominalVoltageV ?? 5,
        phase_deg: spec.phaseDeg ?? Number(comp.properties?.phaseDeg ?? comp.properties?.phase_deg ?? 0),
        realWorld: { r_int: Math.max(0.01, spec.internalResistanceOhm ?? 0.5) },
      });
    } else if (spec.family === 'source_current') {
      const pPos = findPinKey(comp, ['I+', 'POS', '+', '1'], 0);
      const pNeg = findPinKey(comp, ['I-', 'NEG', '-', '2'], 1);
      canonicalComponents.push({
        id: comp.id,
        name,
        type: 'I',
        n1: getNet(pPos),
        n2: getNet(pNeg),
        value: spec.currentA ?? 1e-3,
      });
    } else {
      warnings.push(`Skipped '${comp.definitionId}' (${name}) in canonical linear MNA netlist.`);
    }
  }

  const canonicalWires: CanonicalNetlistWire[] = wires.map((w: any) => {
    const wSpec = getWireRealWorldSpec(w);
    const n1 = getNet(`${w.from}_${normPin(w.fromPin)}`);
    const n2 = getNet(`${w.to}_${normPin(w.toPin)}`);
    return {
      id: w.id,
      n1,
      n2,
      resistance_ohm: wSpec.resistanceOhm,
      length_m: wSpec.lengthMeters,
    };
  });

  return {
    components: canonicalComponents,
    wires: canonicalWires,
    warnings,
  };
}
