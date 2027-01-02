import { NetBuilder } from '../electrical/NetBuilder';
import { ElectricalNet } from '../electrical/ElectricalNet';
import { MnaMatrix, solveLinearSystem } from '../analog/AnalogSolver';
import {
  AMBIENT_TEMP_C,
  CircuitFaultRecord,
  CircuitLoopState,
  CircuitSimulationSummary,
  ComponentFaultCode,
  ComponentSimTelemetry,
  WireFlowTelemetry,
  WireRealWorldSpec,
  formatCurrent,
  formatResistance,
  getRealWorldSpec,
  getWireRealWorldSpec,
  isSwitchClosed,
  isSwitchDefinitionId,
  normalizeDutyCyclePercent,
} from '../electrical/realWorldSpecs';

import { isCustomIcComponent } from '../customIc/customIcSchema';
import { flattenSubcircuits } from '../customIc/subcircuitFlattener';

export interface RealWorldSolveOptions {
  dtSeconds?: number;
  timeSeconds?: number;
  isRunning?: boolean;
  mutateComponents?: boolean;
  forceCloseSwitches?: boolean;
  preserveHistory?: Map<string, number>;
  skipSubcircuitFlatten?: boolean;
}

interface ResolvedPin {
  pinKey: string;
  netId: string;
  nodeIdx: number;
}

const MAX_ITERATIONS = 24;
const CONVERGENCE_EPS = 1e-4;
const OPEN_CONDUCTANCE = 1e-10;
const BLEED_CONDUCTANCE = 1e-9;
const MIN_STAMP_WIRE_OHM = 0.005;

function normalizePinToken(raw: string | undefined): string {
  return (raw || '').trim().toUpperCase();
}

/**
 * Matches a logical pin role against a component's declared pins and returns its canonical NetBuilder pinKey.
 */
function findPinName(comp: any, role: string, fallbackIndex?: number): string | null {
  const pins: any[] = Array.isArray(comp?.pins) ? comp.pins : [];
  const roleMap: Record<string, string[]> = {
    positive: ['POS', 'POSITIVE', '+', 'V+', 'VCC', 'VDD', '5V', 'OUT'],
    negative: ['NEG', 'NEGATIVE', '-', 'V-', 'GND', 'GROUND', 'VSS'],
    anode: ['A', 'ANODE', 'POS', '+', '1', 'P1'],
    cathode: ['K', 'CATHODE', 'C', 'NEG', '-', '2', 'P2'],
    p1: ['P1', '1', 'A', 'IN', 'POS', 'COIL1', 'COIL+'],
    p2: ['P2', '2', 'B', 'OUT', 'NEG', 'COIL2', 'COIL-'],
    wiper: ['W', 'WIPER', '3', 'P3'],
    base: ['B', 'BASE', '1'],
    collector: ['C', 'COLLECTOR', '2'],
    emitter: ['E', 'EMITTER', '3'],
    gate: ['G', 'GATE', '1'],
    drain: ['D', 'DRAIN', '2'],
    source: ['S', 'SOURCE', '3'],
    vcc: ['VCC', 'VDD', 'V+', '5V', '3V3', 'PWR'],
    gnd: ['GND', 'GROUND', 'VSS', '0'],
    functionGeneratorOutput: ['OUT', 'OUTPUT', 'SIGNAL', 'POS', '+'],
    functionGeneratorCommon: ['COM', 'GND', 'GROUND', 'NEG', 'V-', '-'],
    nonInverting: ['IN+', 'IN1+', 'NONINVERTING', 'NON_INVERTING', 'PLUS', '3'],
    inverting: ['IN-', 'IN1-', 'INVERTING', 'MINUS', '2'],
    output: ['OUT', 'OUT1', 'OUTPUT', 'Y', '6'],
    positiveSupply: ['V+', 'VCC', 'VS+', 'VDD', 'VP', '7'],
    negativeSupply: ['V-', 'VEE', 'VS-', 'VSS', 'VN', '4'],
  };

  const candidates = roleMap[role] || [normalizePinToken(role)];

  for (const cand of candidates) {
    const found = pins.find((p) => {
      const n = normalizePinToken(p?.name);
      const id = normalizePinToken(p?.id || p?.definition?.id);
      return n === cand || id === cand || id.endsWith(`_${cand}`);
    });
    if (found) {
      return found.name || found.id;
    }
  }

  if (typeof fallbackIndex === 'number' && pins[fallbackIndex]) {
    return pins[fallbackIndex].name || pins[fallbackIndex].id;
  }

  return candidates[0] ? candidates[0] : null;
}

/**
 * Estimates schematic wire length in pixels from endpoint component positions & bend points.
 */
function estimateWirePixelLength(wire: any, compMap: Map<string, any>): number | undefined {
  const fromComp = compMap.get(wire.from);
  const toComp = compMap.get(wire.to);
  if (!fromComp && !toComp) return undefined;

  const getPinPos = (comp: any, pinName: string): { x: number; y: number } | null => {
    if (!comp) return null;
    const upper = normalizePinToken(pinName);
    const pin = Array.isArray(comp.pins)
      ? comp.pins.find((p: any) => normalizePinToken(p?.name) === upper || normalizePinToken(p?.id || p?.definition?.id) === upper)
      : null;
    if (pin?.definition?.position && typeof pin.definition.position.x === 'number') {
      return { x: pin.definition.position.x, y: pin.definition.position.y };
    }
    if (comp.transform?.position && typeof comp.transform.position.x === 'number') {
      return { x: comp.transform.position.x, y: comp.transform.position.y };
    }
    return null;
  };

  const pStart = getPinPos(fromComp, wire.fromPin);
  const pEnd = getPinPos(toComp, wire.toPin);
  if (!pStart || !pEnd) return undefined;

  const pts: Array<{ x: number; y: number }> = [pStart];
  if (Array.isArray(wire.bendPoints)) {
    for (const bp of wire.bendPoints) {
      if (bp && typeof bp.x === 'number' && typeof bp.y === 'number') {
        pts.push(bp);
      }
    }
  }
  pts.push(pEnd);

  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return total > 0 ? total : undefined;
}

/**
 * Builds electrical nets safely without mutating global NetManager singletons.
 * Merges pins sharing wire_junction nodes into a single net.
 */
export function buildIsolatedNets(components: readonly any[], wires: readonly any[]): ElectricalNet[] {
  const builder = new NetBuilder();
  const nets = builder.rebuild([...components], [...wires]);

  const junctionIds = new Set(
    components
      .filter((c) => (c?.definitionId || '').toLowerCase() === 'wire_junction')
      .map((c) => c.id)
  );

  if (junctionIds.size === 0) {
    return nets;
  }

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const p = parent.get(id) ?? id;
    if (p !== id) {
      const root = find(p);
      parent.set(id, root);
      return root;
    }
    return p;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const net of nets) {
    parent.set(net.id, net.id);
  }

  for (const jId of junctionIds) {
    const touchingNets: string[] = [];
    for (const net of nets) {
      for (const pin of net.pins) {
        if (pin.componentId === jId) {
          touchingNets.push(net.id);
          break;
        }
      }
    }
    for (let i = 1; i < touchingNets.length; i++) {
      union(touchingNets[0], touchingNets[i]);
    }
  }

  const merged = new Map<string, ElectricalNet>();
  for (const net of nets) {
    const rootId = find(net.id);
    let target = merged.get(rootId);
    if (!target) {
      target = new ElectricalNet(rootId);
      merged.set(rootId, target);
    }
    for (const pin of net.pins) target.addPin(pin);
    for (const wire of net.wires) target.addWire(wire);
  }

  return Array.from(merged.values());
}

function getSourceEmfAtTime(comp: any, spec: ReturnType<typeof getRealWorldSpec>, timeSeconds: number): number {
  const defId = (comp?.definitionId || '').toLowerCase();
  if (spec.family === 'source_dc') {
    return spec.nominalVoltageV ?? 5;
  }
  if (spec.family === 'source_ac') {
    const amp = spec.amplitudeV ?? 5;
    const freq = Math.max(0.01, spec.frequencyHz ?? 60);
    if (defId === 'function_generator') {
      const props = comp?.properties || {};
      let cycle = ((freq * timeSeconds) + ((spec.phaseDeg ?? 0) / 360)) % 1;
      if (cycle < 0) cycle += 1;
      const duty = Math.min(0.99, Math.max(0.01, normalizeDutyCyclePercent(spec.dutyCyclePct) / 100));
      let normalized = Math.sin(2 * Math.PI * cycle);
      if (spec.waveform === 'square' || spec.waveform === 'pulse') normalized = cycle < duty ? 1 : -1;
      else if (spec.waveform === 'triangle') normalized = cycle < 0.5 ? -1 + 4 * cycle : 3 - 4 * cycle;
      else if (spec.waveform === 'sawtooth') normalized = 2 * cycle - 1;
      return (spec.dcOffsetV ?? Number(props.dcOffsetV ?? 0)) + amp * normalized;
    }
    if (defId === 'square_generator') {
      return Math.sin(2 * Math.PI * freq * timeSeconds) >= 0 ? amp : -amp;
    }
    if (defId === 'triangle_generator') {
      const period = 1 / freq;
      const r = (timeSeconds % period) / period;
      return amp * (r < 0.25 ? r * 4 : r < 0.75 ? 2 - r * 4 : r * 4 - 4);
    }
    const phaseRad = timeSeconds === 0 ? Math.PI / 4 : 2 * Math.PI * freq * timeSeconds;
    return amp * Math.sin(phaseRad);
  }
  return spec.nominalVoltageV ?? 0;
}

/**
 * Solves any analog / passive / semiconductor / mixed circuit using iterative piecewise-linear MNA
 * with real-world wire resistance (AWG/material/length voltage drop & thermal burnout),
 * source internal resistance, thermal power limits, LED forward drop + burnout/sparks,
 * reverse polarity breakdown, fuse tripping, capacitor breakdown, transistor & relay faults.
 */
export function solveRealWorldCircuit(
  components: readonly any[],
  wires: readonly any[],
  options: RealWorldSolveOptions = {}
): CircuitSimulationSummary {
  const dt = Math.max(1e-6, options.dtSeconds ?? 1e-3);
  const timeSeconds = options.timeSeconds ?? 0;
  const isRunning = options.isRunning ?? true;
  const mutateComponents = options.mutateComponents ?? true;
  const forceCloseSwitches = options.forceCloseSwitches ?? false;
  const history = options.preserveHistory ?? new Map<string, number>();

  // Recursively flatten any custom_ic subcircuits before stamping MNA equations
  if (!options.skipSubcircuitFlatten && Array.isArray(components) && components.some((c) => isCustomIcComponent(c))) {
    const flattened = flattenSubcircuits(components, wires || []);
    if (flattened.errors.length === 0 && flattened.components.length > 0) {
      const subSummary = solveRealWorldCircuit(flattened.components, flattened.wires, {
        ...options,
        mutateComponents: false,
        skipSubcircuitFlatten: true,
      });
      // Surface internal component metrics (e.g., `${icInstanceId}__${internalCompId}`) for X-Ray Peek Inside
      return subSummary;
    }
  }

  const compMap = new Map<string, any>();
  for (const c of components || []) compMap.set(c.id, c);

  const wireFlows: Record<string, WireFlowTelemetry> = {};
  const wireSpecMap = new Map<string, WireRealWorldSpec>();
  for (const w of wires || []) {
    const pxLen = estimateWirePixelLength(w, compMap);
    const wSpec = getWireRealWorldSpec(w, pxLen);
    wireSpecMap.set(w.id, wSpec);
    wireFlows[w.id] = {
      wireId: w.id,
      voltageV: 0,
      currentMa: 0,
      state: w.broken ? 'fault' : isRunning ? 'open' : 'idle',
      awg: wSpec.awg,
      material: wSpec.material,
      lengthMeters: wSpec.lengthMeters,
      resistanceOhm: wSpec.resistanceOhm,
      voltageDropV: 0,
      powerLossW: 0,
      ampacityA: wSpec.ampacityA,
      meltCurrentA: wSpec.meltCurrentA,
      loadRatio: 0,
      temperatureC: AMBIENT_TEMP_C,
      broken: !!w.broken,
      overheated: !!w.overheated,
      spark: !!w.spark,
      faultCode: w.faultCode as ComponentFaultCode | undefined,
      faultMessage: w.faultMessage,
    };
  }

  const componentMetrics: Record<string, ComponentSimTelemetry> = {};

  if (!components || components.length === 0) {
    return {
      loopState: isRunning ? 'OPEN' : 'IDLE',
      sourceVoltageV: 0,
      totalCurrentMa: 0,
      totalPowerMw: 0,
      activeLedsCount: 0,
      faultCount: 0,
      hasSpark: false,
      statusLabel: isRunning ? 'OPEN' : 'IDLE',
      activeFaults: [],
      wireFlows,
      componentMetrics,
    };
  }

  if (!isRunning) {
    for (const comp of components) {
      if (mutateComponents && comp.properties) {
        if ((comp.definitionId || '').toLowerCase() === 'led') {
          comp.properties.on = false;
          comp.properties.brightness = 0;
        }
      }
      componentMetrics[comp.id] = {
        componentId: comp.id,
        definitionId: comp.definitionId,
        voltageAcrossV: 0,
        nodeAVoltageV: 0,
        nodeBVoltageV: 0,
        currentMa: 0,
        powerMw: 0,
        conducting: false,
        on: false,
        broken: !!comp.properties?.broken,
        blown: !!comp.properties?.blown,
        overheated: !!comp.properties?.overheated,
        shortCircuit: !!comp.properties?.shortCircuit,
        spark: !!comp.properties?.spark,
        faultCode: comp.properties?.faultCode,
        faultMessage: comp.properties?.faultMessage,
      };
    }
    const compFaults = Object.values(componentMetrics).filter((m) => m.faultCode).length;
    const wireFaults = Object.values(wireFlows).filter((w) => w.faultCode).length;
    return {
      loopState: 'IDLE',
      sourceVoltageV: 0,
      totalCurrentMa: 0,
      totalPowerMw: 0,
      activeLedsCount: 0,
      faultCount: compFaults + wireFaults,
      hasSpark:
        Object.values(componentMetrics).some((m) => m.spark) ||
        Object.values(wireFlows).some((w) => w.spark),
      statusLabel: 'IDLE',
      activeFaults: [],
      wireFlows,
      componentMetrics,
    };
  }

  // 1. Build topological nets (for netId labeling) AND individual pin-endpoint MNA nodes
  // so every wire carries finite real-world resistance R = ρ·L/A!
  const nets = buildIsolatedNets(components, wires);
  const wireToNetId = new Map<string, string>();
  for (const net of nets) {
    for (const w of net.wires) {
      wireToNetId.set(w.id, net.id);
      if (wireFlows[w.id]) {
        wireFlows[w.id].netId = net.id;
      }
    }
  }

  const canonicalPinKey = (compId: string, rawPin: string | undefined): string => {
    const comp = compMap.get(compId);
    if (comp && (comp.definitionId || '').toLowerCase() === 'wire_junction') {
      return `JUNC_${compId}`;
    }
    const upper = normalizePinToken(rawPin);
    if (comp && Array.isArray(comp.pins)) {
      const matched = comp.pins.find((p: any) => {
        const n = normalizePinToken(p?.name);
        const id = normalizePinToken(p?.id || p?.definition?.id);
        return n === upper || id === upper || id.endsWith(`_${upper}`);
      });
      if (matched) {
        return `${compId}_${normalizePinToken(matched.name || matched.id)}`;
      }
    }
    return `${compId}_${upper}`;
  };

  // Determine ground endpoint keys (all mapped to MNA node 0)
  const groundKeys = new Set<string>();
  const hasExplicitGround = components.some((c) => (c?.definitionId || '').toLowerCase() === 'ground');

  if (hasExplicitGround) {
    for (const comp of components) {
      if ((comp?.definitionId || '').toLowerCase() === 'ground') {
        const gPin = findPinName(comp, 'gnd', 0);
        if (gPin) {
          groundKeys.add(canonicalPinKey(comp.id, gPin));
        }
      }
    }
  } else {
    const firstSource = components.find((c) => {
      const spec = getRealWorldSpec(c);
      return spec.family === 'source_dc' || spec.family === 'source_ac';
    });
    if (firstSource) {
      const negPin = findPinName(firstSource, 'negative', 1);
      if (negPin) {
        groundKeys.add(canonicalPinKey(firstSource.id, negPin));
      }
    }
  }

  const pinKeyToNode = new Map<string, number>();
  let numNodes = 1; // 0 = Reference GND
  const getOrCreatePinNode = (pinKey: string): number => {
    if (groundKeys.has(pinKey)) return 0;
    const existing = pinKeyToNode.get(pinKey);
    if (existing !== undefined) return existing;
    const idx = numNodes++;
    pinKeyToNode.set(pinKey, idx);
    return idx;
  };

  // Allocate wire endpoint nodes first
  const wireNodes = new Map<string, { keyA: string; keyB: string; nodeA: number; nodeB: number; spec: WireRealWorldSpec }>();
  for (const w of wires) {
    const keyA = canonicalPinKey(w.from, w.fromPin);
    const keyB = canonicalPinKey(w.to, w.toPin);
    const nodeA = getOrCreatePinNode(keyA);
    const nodeB = getOrCreatePinNode(keyB);
    const spec = wireSpecMap.get(w.id)!;
    wireNodes.set(w.id, { keyA, keyB, nodeA, nodeB, spec });
  }

  const resolvePin = (comp: any, role: string, fallbackIndex?: number): ResolvedPin => {
    const pinName = findPinName(comp, role, fallbackIndex) || role;
    const key = canonicalPinKey(comp.id, pinName);
    const netId = wireToNetId.get(`${comp.id}_${pinName}`) || key;
    return {
      pinKey: key,
      netId,
      nodeIdx: getOrCreatePinNode(key),
    };
  };

  // Pre-create internal Thevenin nodes & branch indices for DC/AC voltage sources
  interface SourceMeta {
    comp: any;
    spec: ReturnType<typeof getRealWorldSpec>;
    emf: number;
    rInt: number;
    posPin: ResolvedPin;
    negPin: ResolvedPin;
    internalNode: number;
    branchIdx: number;
  }

  const sources: SourceMeta[] = [];
  const opAmps: Array<{
    comp: any;
    pins: Record<string, ResolvedPin>;
    branchIdx: number;
    driverNode: number;
    positiveSupplyConnected: boolean;
    negativeSupplyConnected: boolean;
  }> = [];
  let maxSourceVoltage = 0;
  let maxAcFreqHz = 0;

  for (const comp of components) {
    const spec = getRealWorldSpec(comp);
    if (spec.family === 'source_dc' || spec.family === 'source_ac') {
      if (spec.family === 'source_ac') {
        maxAcFreqHz = Math.max(maxAcFreqHz, Math.max(0.01, spec.frequencyHz ?? 60));
      }
      const emf = getSourceEmfAtTime(comp, spec, timeSeconds);
      maxSourceVoltage = Math.max(maxSourceVoltage, Math.abs(emf));
      const isFunctionGenerator = (comp?.definitionId || '').toLowerCase() === 'function_generator';
      const posPin = resolvePin(comp, isFunctionGenerator ? 'functionGeneratorOutput' : 'positive', 0);
      const negPin = resolvePin(comp, isFunctionGenerator ? 'functionGeneratorCommon' : 'negative', 1);
      const internalNode = numNodes++;
      const branchIdx = sources.length;
      sources.push({
        comp,
        spec,
        emf,
        rInt: Math.max(0.02, spec.internalResistanceOhm ?? 0.5),
        posPin,
        negPin,
        internalNode,
        branchIdx,
      });
    }
  }

  // Allocate pins for all components up-front so numNodes is constant across nonlinear iterations
  const compPinCache = new Map<string, Record<string, ResolvedPin>>();
  for (const comp of components) {
    const spec = getRealWorldSpec(comp);
    const cache: Record<string, ResolvedPin> = {};
    if (spec.family === 'led' || spec.family === 'diode' || spec.family === 'zener') {
      cache.anode = resolvePin(comp, 'anode', 0);
      cache.cathode = resolvePin(comp, 'cathode', 1);
    } else if (spec.family === 'potentiometer') {
      cache.p1 = resolvePin(comp, 'p1', 0);
      cache.wiper = resolvePin(comp, 'wiper', 1);
      cache.p2 = resolvePin(comp, 'p2', 2);
    } else if (spec.family === 'source_dc' || spec.family === 'source_ac' || spec.family === 'source_current') {
      const isFunctionGenerator = (comp?.definitionId || '').toLowerCase() === 'function_generator';
      cache.positive = resolvePin(comp, isFunctionGenerator ? 'functionGeneratorOutput' : 'positive', 0);
      cache.negative = resolvePin(comp, isFunctionGenerator ? 'functionGeneratorCommon' : 'negative', 1);
    } else if (spec.family === 'transistor_bjt') {
      cache.base = resolvePin(comp, 'base', 0);
      cache.collector = resolvePin(comp, 'collector', 1);
      cache.emitter = resolvePin(comp, 'emitter', 2);
    } else if (spec.family === 'transistor_fet') {
      cache.gate = resolvePin(comp, 'gate', 0);
      cache.drain = resolvePin(comp, 'drain', 1);
      cache.source = resolvePin(comp, 'source', 2);
    } else if (spec.family === 'opamp') {
      cache.inPos = resolvePin(comp, 'nonInverting', 0);
      cache.inNeg = resolvePin(comp, 'inverting', 1);
      cache.output = resolvePin(comp, 'output', 2);
      const positiveSupplyName = findPinName(comp, 'positiveSupply');
      const negativeSupplyName = findPinName(comp, 'negativeSupply');
      if (positiveSupplyName) cache.vcc = resolvePin(comp, 'positiveSupply');
      if (negativeSupplyName) cache.vee = resolvePin(comp, 'negativeSupply');

      const isPinConnected = (pinName: string | null): boolean =>
        !!pinName &&
        (comp.pins?.some((pin: any) =>
          normalizePinToken(pin.name || pin.id) === normalizePinToken(pinName) && pin.isConnected
        ) ||
          wires.some((wire) =>
            (wire.from === comp.id && normalizePinToken(wire.fromPin) === normalizePinToken(pinName)) ||
            (wire.to === comp.id && normalizePinToken(wire.toPin) === normalizePinToken(pinName))
          ));

      if (cache.vcc && cache.vee) {
        opAmps.push({
          comp,
          pins: cache,
          branchIdx: sources.length + opAmps.length,
          driverNode: numNodes++,
          positiveSupplyConnected: isPinConnected(positiveSupplyName),
          negativeSupplyConnected: isPinConnected(negativeSupplyName),
        });
      }
    } else if (spec.family === 'digital') {
      const hasVcc = Array.isArray(comp?.pins) && comp.pins.some((p: any) => ['VCC', 'VDD', '5V', '3V3', 'PWR'].includes(normalizePinToken(p?.name)));
      const hasGnd = Array.isArray(comp?.pins) && comp.pins.some((p: any) => ['GND', 'GROUND', 'VSS'].includes(normalizePinToken(p?.name)));
      if (hasVcc && hasGnd) {
        cache.vcc = resolvePin(comp, 'vcc');
        cache.gnd = resolvePin(comp, 'gnd');
      } else if (Array.isArray(comp?.pins) && comp.pins.length >= 2) {
        cache.p1 = resolvePin(comp, 'p1', 0);
        cache.p2 = resolvePin(comp, 'p2', 1);
      }
    } else if (Array.isArray(comp?.pins) && comp.pins.length >= 2) {
      cache.p1 = resolvePin(comp, 'p1', 0);
      cache.p2 = resolvePin(comp, 'p2', 1);
    }
    compPinCache.set(comp.id, cache);
  }

  // Iterative piecewise-linear MNA solver
  let nodeVoltages = Array.from({ length: numNodes }, () => 0);
  const diodeConduction = new Map<string, 'off' | 'forward' | 'zener'>();
  const transistorOn = new Map<string, boolean>();

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    const matrix = new MnaMatrix(numNodes, sources.length + opAmps.length);

    // Bleed conductance to ground for floating islands so matrix is strictly well-conditioned
    for (let n = 1; n < numNodes; n++) {
      matrix.stampConductance(n, 0, BLEED_CONDUCTANCE);
    }

    // Stamp real-world finite-resistance wires!
    for (const w of wires) {
      const wn = wireNodes.get(w.id);
      if (!wn || wn.nodeA === wn.nodeB) continue;
      if (w.broken) {
        matrix.stampConductance(wn.nodeA, wn.nodeB, OPEN_CONDUCTANCE);
      } else {
        const rStamp = Math.max(MIN_STAMP_WIRE_OHM, wn.spec.resistanceOhm);
        matrix.stampConductance(wn.nodeA, wn.nodeB, 1 / rStamp);
      }
    }

    // Stamp voltage sources (Thevenin EMF + internal series resistance)
    for (const s of sources) {
      matrix.stampVoltageSource(s.internalNode, s.negPin.nodeIdx, s.emf, s.branchIdx);
      matrix.stampConductance(s.internalNode, s.posPin.nodeIdx, 1 / s.rInt);
    }

    for (const amp of opAmps) {
      const { inPos, inNeg, output, vcc, vee } = amp.pins;
      if (
        !inPos || !inNeg || !output || !vcc || !vee ||
        !amp.positiveSupplyConnected || !amp.negativeSupplyConnected ||
        iter === 0
      ) {
        continue;
      }

      const props = amp.comp.properties || {};
      const finiteProperty = (value: unknown, fallback: number): number => {
        const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
        return Number.isFinite(parsed) ? parsed : fallback;
      };
      const rawGain = Number(props.openLoopGain ?? props.aol);
      const gain = Number.isFinite(rawGain) && rawGain > 0
        ? Math.min(rawGain, 1e7)
        : 100000;
      const continuedGain = Math.min(gain, 2 ** Math.max(0, iter - 1));
      const vccVoltage = nodeVoltages[vcc.nodeIdx] || 0;
      const veeVoltage = nodeVoltages[vee.nodeIdx] || 0;
      const headroom = Math.max(0, finiteProperty(props.outputHeadroom ?? props.headroom, 1.5));
      const lowerRail = veeVoltage + headroom;
      const upperRail = vccVoltage - headroom;
      if (lowerRail > upperRail) continue;

      const inputVoltage =
        (nodeVoltages[inPos.nodeIdx] || 0) -
        (nodeVoltages[inNeg.nodeIdx] || 0) +
        finiteProperty(props.inputOffsetVoltage ?? props.input_offset_voltage, 0);
      const centerVoltage = (upperRail + lowerRail) / 2;
      const outputSwing = (upperRail - lowerRail) / 2;
      if (outputSwing <= 0) continue;
      const normalizedInput = (continuedGain * inputVoltage) / outputSwing;
      const tanhInput = Math.tanh(normalizedInput);
      const modelOutput = centerVoltage + outputSwing * tanhInput;
      const incrementalGain = Math.max(1e-9, continuedGain * (1 - tanhInput * tanhInput));
      const linearizationOffset =
        modelOutput -
        incrementalGain *
          (inputVoltage - finiteProperty(props.inputOffsetVoltage ?? props.input_offset_voltage, 0));
      const inputResistance = Math.max(1, finiteProperty(props.inputResistance, 2e6));
      const outputResistance = Math.max(
        0.01,
        finiteProperty(props.outputResistance ?? props.outputImpedance, 75)
      );

      matrix.stampVCVS(
        amp.driverNode,
        0,
        inPos.nodeIdx,
        inNeg.nodeIdx,
        incrementalGain,
        amp.branchIdx,
        linearizationOffset
      );
      matrix.stampConductance(output.nodeIdx, amp.driverNode, 1 / outputResistance);
      matrix.stampConductance(inPos.nodeIdx, inNeg.nodeIdx, 1 / inputResistance);
    }

    // Stamp passive & nonlinear components
    for (const comp of components) {
      const spec = getRealWorldSpec(comp);
      const pins = compPinCache.get(comp.id) || {};
      const props = comp.properties || {};

      if (spec.family === 'source_current') {
        matrix.stampCurrentSource(pins.positive.nodeIdx, pins.negative.nodeIdx, spec.currentA ?? 0.01);
        continue;
      }

      if (spec.family === 'resistor') {
        const g = props.broken ? OPEN_CONDUCTANCE : 1 / Math.max(1e-3, spec.resistanceOhm ?? 1000);
        matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, g);
        continue;
      }

      if (spec.family === 'potentiometer') {
        if (props.broken) {
          matrix.stampConductance(pins.p1.nodeIdx, pins.wiper.nodeIdx, OPEN_CONDUCTANCE);
          matrix.stampConductance(pins.wiper.nodeIdx, pins.p2.nodeIdx, OPEN_CONDUCTANCE);
        } else {
          const rTotal = Math.max(1, spec.resistanceOhm ?? 10000);
          const k = Math.min(0.999, Math.max(0.001, spec.wiperPosition ?? 0.5));
          matrix.stampConductance(pins.p1.nodeIdx, pins.wiper.nodeIdx, 1 / (rTotal * k));
          matrix.stampConductance(pins.wiper.nodeIdx, pins.p2.nodeIdx, 1 / (rTotal * (1 - k)));
        }
        continue;
      }

      if (spec.family === 'fuse') {
        const g = props.blown ? OPEN_CONDUCTANCE : 1 / 0.05;
        matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, g);
        continue;
      }

      if (spec.family === 'switch' || isSwitchDefinitionId(comp.definitionId)) {
        const closed = forceCloseSwitches ? true : isSwitchClosed(comp);
        const g = !props.broken && closed ? 1 / (spec.contactResistanceOhm ?? 0.02) : OPEN_CONDUCTANCE;
        matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, g);
        continue;
      }

      if (spec.family === 'capacitor') {
        if (props.broken) {
          matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, OPEN_CONDUCTANCE);
        } else {
          const capF = Math.max(1e-15, spec.capacitanceF ?? 100e-9);
          const esr = Math.max(0.01, spec.esrOhm ?? 0.2);
          const vPrev = history.get(`${comp.id}_vprev`) ?? 0;
          const geq = 1 / (esr + dt / capF);
          const ieq = geq * vPrev;
          matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, geq);
          matrix.stampCurrentSource(pins.p2.nodeIdx, pins.p1.nodeIdx, ieq);
        }
        continue;
      }

      if (spec.family === 'inductor') {
        if (props.broken) {
          matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, OPEN_CONDUCTANCE);
        } else {
          const lH = Math.max(1e-12, spec.inductanceH ?? 1e-3);
          const rDc = Math.max(0.05, spec.dcResistanceOhm ?? 0.5);
          const iprev = history.get(`${comp.id}_iprev`) ?? 0;
          const gInd = 1 / (rDc + lH / dt);
          matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, gInd);
          matrix.stampCurrentSource(pins.p1.nodeIdx, pins.p2.nodeIdx, iprev);
        }
        continue;
      }

      if (spec.family === 'led' || spec.family === 'diode' || spec.family === 'zener') {
        if (props.broken) {
          matrix.stampConductance(pins.anode.nodeIdx, pins.cathode.nodeIdx, OPEN_CONDUCTANCE);
          continue;
        }

        const va = nodeVoltages[pins.anode.nodeIdx] || 0;
        const vk = nodeVoltages[pins.cathode.nodeIdx] || 0;
        const vd = va - vk;

        const vf = spec.forwardVoltageV ?? (spec.family === 'led' ? 2.0 : 0.7);
        const rd = Math.max(0.2, spec.dynamicResistanceOhm ?? (spec.family === 'led' ? 15 : 0.6));
        const gf = 1 / rd;

        const prevMode = diodeConduction.get(comp.id);
        let nextMode: 'off' | 'forward' | 'zener' = 'off';

        if (iter === 0) {
          nextMode = 'off';
        } else if (spec.family === 'zener') {
          const vz = spec.zenerVoltageV ?? 5.1;
          if (vd >= vf * 0.98) nextMode = 'forward';
          else if (vd <= -vz * 0.98) nextMode = 'zener';
          else nextMode = 'off';
        } else {
          const thresh = prevMode === 'forward' ? vf * 0.92 : vf * 0.99;
          nextMode = vd >= thresh ? 'forward' : 'off';
        }

        diodeConduction.set(comp.id, nextMode);

        if (nextMode === 'forward') {
          matrix.stampConductance(pins.anode.nodeIdx, pins.cathode.nodeIdx, gf);
          matrix.stampCurrentSource(pins.anode.nodeIdx, pins.cathode.nodeIdx, -vf * gf);
        } else if (nextMode === 'zener') {
          const vz = spec.zenerVoltageV ?? 5.1;
          matrix.stampConductance(pins.anode.nodeIdx, pins.cathode.nodeIdx, gf);
          matrix.stampCurrentSource(pins.anode.nodeIdx, pins.cathode.nodeIdx, vz * gf);
        } else {
          matrix.stampConductance(pins.anode.nodeIdx, pins.cathode.nodeIdx, 1e-8);
        }
        continue;
      }

      if (spec.family === 'transistor_bjt' && pins.base && pins.collector && pins.emitter) {
        if (props.broken) {
          matrix.stampConductance(pins.base.nodeIdx, pins.emitter.nodeIdx, OPEN_CONDUCTANCE);
          matrix.stampConductance(pins.collector.nodeIdx, pins.emitter.nodeIdx, OPEN_CONDUCTANCE);
          continue;
        }
        const isPnp = (comp.definitionId || '').toLowerCase().includes('pnp');
        const vbe = isPnp
          ? (nodeVoltages[pins.emitter.nodeIdx] || 0) - (nodeVoltages[pins.base.nodeIdx] || 0)
          : (nodeVoltages[pins.base.nodeIdx] || 0) - (nodeVoltages[pins.emitter.nodeIdx] || 0);
        const vbeOn = spec.vbeOnV ?? 0.65;
        const on = iter > 0 && vbe >= vbeOn;
        transistorOn.set(comp.id, on);
        if (on) {
          const gBe = 1 / 120;
          matrix.stampConductance(pins.base.nodeIdx, pins.emitter.nodeIdx, gBe);
          matrix.stampCurrentSource(
            isPnp ? pins.emitter.nodeIdx : pins.base.nodeIdx,
            isPnp ? pins.base.nodeIdx : pins.emitter.nodeIdx,
            -vbeOn * gBe
          );
          matrix.stampConductance(pins.collector.nodeIdx, pins.emitter.nodeIdx, 1 / 10);
        } else {
          matrix.stampConductance(pins.base.nodeIdx, pins.emitter.nodeIdx, 1e-7);
          matrix.stampConductance(pins.collector.nodeIdx, pins.emitter.nodeIdx, 1e-8);
        }
        continue;
      }

      if (spec.family === 'transistor_fet' && pins.gate && pins.drain && pins.source) {
        if (props.broken) {
          matrix.stampConductance(pins.drain.nodeIdx, pins.source.nodeIdx, OPEN_CONDUCTANCE);
          continue;
        }
        const isPmos = (comp.definitionId || '').toLowerCase().includes('p_mosfet') || (comp.definitionId || '').toLowerCase().includes('pmos');
        const vgs = isPmos
          ? (nodeVoltages[pins.source.nodeIdx] || 0) - (nodeVoltages[pins.gate.nodeIdx] || 0)
          : (nodeVoltages[pins.gate.nodeIdx] || 0) - (nodeVoltages[pins.source.nodeIdx] || 0);
        const vth = spec.thresholdV ?? 2.0;
        const on = iter > 0 && vgs >= vth;
        transistorOn.set(comp.id, on);
        matrix.stampConductance(pins.gate.nodeIdx, pins.source.nodeIdx, 1e-9);
        if (on) {
          const rdsOn = Math.max(0.05, spec.rdsOnOhm ?? 0.25);
          matrix.stampConductance(pins.drain.nodeIdx, pins.source.nodeIdx, 1 / rdsOn);
        } else {
          matrix.stampConductance(pins.drain.nodeIdx, pins.source.nodeIdx, 1e-8);
        }
        continue;
      }

      if (spec.family === 'relay') {
        const g = props.broken ? OPEN_CONDUCTANCE : 1 / Math.max(1, spec.resistanceOhm ?? 70);
        if (pins.p1 && pins.p2) {
          matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, g);
        }
        continue;
      }

      if (spec.family === 'digital' && pins.vcc && pins.gnd) {
        // Typical digital IC quiescent load (~10kΩ) so supply faults can be detected realistically
        matrix.stampConductance(pins.vcc.nodeIdx, pins.gnd.nodeIdx, props.broken ? OPEN_CONDUCTANCE : 1 / 10000);
        continue;
      }

      if (pins.p1 && pins.p2 && comp.definitionId !== 'wire_junction') {
        matrix.stampConductance(pins.p1.nodeIdx, pins.p2.nodeIdx, 1e-8);
      }
    }

    const sol = solveLinearSystem(matrix.A, matrix.B);
    const nextVoltages = Array.from({ length: numNodes }, () => 0);
    for (let n = 1; n < numNodes; n++) {
      nextVoltages[n] = Number.isFinite(sol[n - 1]) ? sol[n - 1] : 0;
    }

    let maxDelta = 0;
    for (let n = 1; n < numNodes; n++) {
      maxDelta = Math.max(maxDelta, Math.abs(nextVoltages[n] - nodeVoltages[n]));
    }
    nodeVoltages = nextVoltages;

    if (iter >= 2 && maxDelta < CONVERGENCE_EPS) {
      break;
    }
  }

  // Snapshot previous capacitor voltages for accurate post-solve ESR current calculation
  const capVPrevSnapshot = new Map<string, number>();
  for (const comp of components) {
    const spec = getRealWorldSpec(comp);
    if (spec.family === 'capacitor') {
      capVPrevSnapshot.set(comp.id, history.get(`${comp.id}_vprev`) ?? 0);
    }
  }

  // Update transient capacitor/inductor history when mutating
  if (mutateComponents) {
    for (const comp of components) {
      const spec = getRealWorldSpec(comp);
      const pins = compPinCache.get(comp.id) || {};
      if (spec.family === 'capacitor' && pins.p1 && pins.p2 && !comp.properties?.broken) {
        const capF = Math.max(1e-15, spec.capacitanceF ?? 100e-9);
        const esr = Math.max(0.01, spec.esrOhm ?? 0.2);
        const vPrev = capVPrevSnapshot.get(comp.id) ?? 0;
        const v = (nodeVoltages[pins.p1.nodeIdx] || 0) - (nodeVoltages[pins.p2.nodeIdx] || 0);
        const iCap = (v - vPrev) / (esr + dt / capF);
        history.set(`${comp.id}_vprev`, vPrev + (dt / capF) * iCap);
      } else if (spec.family === 'inductor' && pins.p1 && pins.p2 && !comp.properties?.broken) {
        const lH = Math.max(1e-12, spec.inductanceH ?? 1e-3);
        const v = (nodeVoltages[pins.p1.nodeIdx] || 0) - (nodeVoltages[pins.p2.nodeIdx] || 0);
        const prevI = history.get(`${comp.id}_iprev`) ?? 0;
        history.set(`${comp.id}_iprev`, prevI + (dt / lH) * v);
      }
    }
  }

  // 3. Evaluate component currents, powers, physical operating states & real-world faults
  const activeFaults: CircuitFaultRecord[] = [];
  let totalSourceCurrentA = 0;
  let totalPowerW = 0;
  let activeLedsCount = 0;
  let anyShortCircuit = false;
  let anySpark = false;

  const sourceMap = new Map(sources.map((s) => [s.comp.id, s]));

  for (const comp of components) {
    const spec = getRealWorldSpec(comp);
    const pins = compPinCache.get(comp.id) || {};
    const props = comp.properties || {};

    let vA = 0;
    let vB = 0;
    let vDiff = 0;
    let currentA = 0;
    let powerW = 0;
    let conducting = false;
    let faultCode: ComponentFaultCode | undefined;
    let faultMessage: string | undefined;
    let broken = !!props.broken;
    let blown = !!props.blown;
    let overheated = !!props.overheated;
    let shortCircuit = false;
    let spark = !!props.spark;
    let ledOn = false;
    let ledBrightness = 0;

    if (spec.family === 'source_dc' || spec.family === 'source_ac') {
      const s = sourceMap.get(comp.id)!;
      vA = nodeVoltages[s.posPin.nodeIdx] || 0;
      vB = nodeVoltages[s.negPin.nodeIdx] || 0;
      vDiff = vA - vB;
      const vInternal = nodeVoltages[s.internalNode] || 0;
      currentA = (vInternal - vA) / s.rInt;
      powerW = Math.abs(vDiff * currentA);
      conducting = Math.abs(currentA) >= 5e-5;
      totalSourceCurrentA += Math.max(0, Math.abs(currentA));

      const maxSafe = spec.maxSafeCurrentA ?? 2.0;
      if (Math.abs(currentA) > maxSafe) {
        shortCircuit = true;
        anyShortCircuit = true;
        spark = true;
        anySpark = true;
        overheated = true;
        faultCode = 'SHORT';
        faultMessage = `Short circuit: ${formatCurrent(Math.abs(currentA))} exceeds ${maxSafe}A safe limit`;
        activeFaults.push({
          componentId: comp.id,
          definitionId: comp.definitionId,
          code: 'SHORT',
          severity: 'critical',
          message: faultMessage,
          targetType: 'component',
        });
      }
    } else if (spec.family === 'resistor') {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      const g = broken ? OPEN_CONDUCTANCE : 1 / Math.max(1e-3, spec.resistanceOhm ?? 1000);
      currentA = vDiff * g;
      powerW = Math.abs(vDiff * currentA);
      conducting = !broken && Math.abs(currentA) >= 5e-5;
      totalPowerW += powerW;

      const pMax = spec.powerRatingW ?? 0.25;
      const vMax = spec.maxVoltageV ?? 250;
      if (!broken && (Math.abs(vDiff) > vMax || powerW > pMax * 2.5)) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = Math.abs(vDiff) > vMax ? 'OV' : 'OP';
        faultMessage =
          faultCode === 'OV'
            ? `Resistor overvoltage (${Math.abs(vDiff).toFixed(1)}V > ${vMax}V max) — burned open`
            : `Resistor burned out (${(powerW * 1000).toFixed(0)} mW > ${(pMax * 1000).toFixed(0)} mW max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: faultCode, severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && powerW > pMax) {
        overheated = true;
        faultCode = 'HEAT';
        faultMessage = `Resistor overheating (${(powerW * 1000).toFixed(0)} mW > ${(pMax * 1000).toFixed(0)} mW rated)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'HEAT', severity: 'warning', message: faultMessage, targetType: 'component' });
      } else if (broken && props.faultMessage) {
        const fc: ComponentFaultCode = props.faultCode || 'OP';
        const fm: string = String(props.faultMessage);
        faultCode = fc;
        faultMessage = fm;
        anySpark = anySpark || spark;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: fc, severity: 'critical', message: fm, targetType: 'component' });
      }
    } else if (spec.family === 'potentiometer') {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      const vW = nodeVoltages[pins.wiper.nodeIdx] || 0;
      const rTotal = Math.max(1, spec.resistanceOhm ?? 10000);
      const k = Math.min(0.999, Math.max(0.001, spec.wiperPosition ?? 0.5));
      const i1 = broken ? 0 : (vA - vW) / (rTotal * k);
      const i2 = broken ? 0 : (vW - vB) / (rTotal * (1 - k));
      vDiff = vA - vB;
      currentA = Math.abs(i1) >= Math.abs(i2) ? i1 : i2;
      powerW = Math.abs((vA - vW) * i1) + Math.abs((vW - vB) * i2);
      conducting = !broken && (Math.abs(i1) >= 5e-5 || Math.abs(i2) >= 5e-5);
      totalPowerW += powerW;

      const pMax = spec.powerRatingW ?? 0.25;
      if (!broken && powerW > pMax * 2.5) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = 'OP';
        faultMessage = `Potentiometer burned out (${(powerW * 1000).toFixed(0)} mW > ${(pMax * 1000).toFixed(0)} mW max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OP', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && powerW > pMax) {
        overheated = true;
        faultCode = 'HEAT';
        faultMessage = `Potentiometer overheating (${(powerW * 1000).toFixed(0)} mW > ${(pMax * 1000).toFixed(0)} mW rated)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'HEAT', severity: 'warning', message: faultMessage, targetType: 'component' });
      }
    } else if (spec.family === 'fuse') {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      const g = blown ? OPEN_CONDUCTANCE : 1 / 0.05;
      currentA = vDiff * g;
      powerW = Math.abs(vDiff * currentA);
      conducting = !blown && Math.abs(currentA) >= 5e-5;

      const ratingA = spec.currentRatingA ?? 1.0;
      if (!blown && Math.abs(currentA) > ratingA) {
        blown = true;
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'BLOWN';
        faultMessage = `Fuse blown (${formatCurrent(Math.abs(currentA))} > ${formatCurrent(ratingA)} rating)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'BLOWN', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (blown) {
        broken = true;
        const fm: string = String(props.faultMessage || `Fuse blown (> ${formatCurrent(ratingA)} rating)`);
        faultCode = 'BLOWN';
        faultMessage = fm;
        anySpark = anySpark || spark;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'BLOWN', severity: 'critical', message: fm, targetType: 'component' });
      }
    } else if (spec.family === 'switch' || isSwitchDefinitionId(comp.definitionId)) {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      const closed = forceCloseSwitches ? true : isSwitchClosed(comp);
      const g = !broken && closed ? 1 / (spec.contactResistanceOhm ?? 0.02) : OPEN_CONDUCTANCE;
      currentA = vDiff * g;
      powerW = Math.abs(vDiff * currentA);
      conducting = !broken && closed && Math.abs(currentA) >= 5e-5;

      const maxI = spec.maxCurrentA ?? 5.0;
      if (!broken && Math.abs(currentA) > maxI) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OC';
        faultMessage = `Switch contacts arced (${Math.abs(currentA).toFixed(2)}A > ${maxI}A max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OC', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (broken && props.faultMessage) {
        const fc: ComponentFaultCode = props.faultCode || 'OC';
        const fm: string = String(props.faultMessage);
        faultCode = fc;
        faultMessage = fm;
        anySpark = anySpark || spark;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: fc, severity: 'critical', message: fm, targetType: 'component' });
      }
    } else if (spec.family === 'capacitor') {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      if (!broken) {
        const capF = Math.max(1e-15, spec.capacitanceF ?? 100e-9);
        const esr = Math.max(0.01, spec.esrOhm ?? 0.2);
        const vPrev = capVPrevSnapshot.get(comp.id) ?? 0;
        const geq = 1 / (esr + dt / capF);
        currentA = geq * (vDiff - vPrev);
        powerW = Math.abs(vDiff * currentA);
        conducting = Math.abs(currentA) >= 5e-5;
      }

      const vMax = spec.voltageRatingV ?? 50;
      if (!broken && Math.abs(vDiff) > vMax) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `Capacitor overvoltage (${Math.abs(vDiff).toFixed(1)}V > ${vMax}V rating) — ruptured`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (broken && props.faultMessage) {
        const fc: ComponentFaultCode = props.faultCode || 'OV';
        const fm: string = String(props.faultMessage);
        faultCode = fc;
        faultMessage = fm;
        anySpark = anySpark || spark;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: fc, severity: 'critical', message: fm, targetType: 'component' });
      }
    } else if (spec.family === 'inductor') {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      const g = broken ? OPEN_CONDUCTANCE : 1 / (Math.max(0.05, spec.dcResistanceOhm ?? 0.5) + (spec.inductanceH ?? 1e-3) / dt);
      currentA = vDiff * g;
      powerW = Math.abs(vDiff * currentA);
      conducting = !broken && Math.abs(currentA) >= 5e-5;
      totalPowerW += powerW;

      const iMax = spec.maxCurrentA ?? 1.0;
      if (!broken && Math.abs(currentA) > iMax * 2.0) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = 'OC';
        faultMessage = `Inductor winding burned (${formatCurrent(Math.abs(currentA))} > ${formatCurrent(iMax)} rated)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OC', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && Math.abs(currentA) > iMax) {
        overheated = true;
        faultCode = 'HEAT';
        faultMessage = `Inductor overheating (${formatCurrent(Math.abs(currentA))} > ${formatCurrent(iMax)} rated)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'HEAT', severity: 'warning', message: faultMessage, targetType: 'component' });
      } else if (broken && props.faultMessage) {
        const fc: ComponentFaultCode = props.faultCode || 'OC';
        const fm: string = String(props.faultMessage);
        faultCode = fc;
        faultMessage = fm;
        anySpark = anySpark || spark;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: fc, severity: 'critical', message: fm, targetType: 'component' });
      }
    } else if (spec.family === 'led' || spec.family === 'diode' || spec.family === 'zener') {
      vA = nodeVoltages[pins.anode.nodeIdx] || 0;
      vB = nodeVoltages[pins.cathode.nodeIdx] || 0;
      vDiff = vA - vB;

      const vf = spec.forwardVoltageV ?? (spec.family === 'led' ? 2.0 : 0.7);
      const rd = Math.max(0.2, spec.dynamicResistanceOhm ?? (spec.family === 'led' ? 15 : 0.6));
      const mode = diodeConduction.get(comp.id) ?? 'off';

      if (!broken) {
        if (mode === 'forward') {
          currentA = Math.max(0, (vDiff - vf) / rd);
        } else if (mode === 'zener') {
          const vz = spec.zenerVoltageV ?? 5.1;
          currentA = Math.min(0, (vDiff + vz) / rd);
        } else {
          currentA = vDiff * 1e-8;
        }
      }

      powerW = Math.abs(vDiff * currentA);
      totalPowerW += powerW;

      if (spec.family === 'led') {
        const iMax = spec.maxCurrentA ?? 0.03;
        const vrMax = spec.maxReverseVoltageV ?? 5.0;

        if (!broken && currentA > iMax) {
          broken = true;
          ledOn = false;
          ledBrightness = 0;
          spark = true;
          anySpark = true;
          faultCode = vDiff > vf + 1.2 ? 'OV' : 'OC';
          faultMessage = `LED burned out (${formatCurrent(currentA)} > ${formatCurrent(iMax)} max)`;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: faultCode, severity: 'critical', message: faultMessage, targetType: 'component' });
        } else if (!broken && -vDiff > vrMax) {
          broken = true;
          ledOn = false;
          ledBrightness = 0;
          spark = true;
          anySpark = true;
          faultCode = 'REV';
          faultMessage = `LED damaged by reverse voltage (${Math.abs(vDiff).toFixed(1)}V > ${vrMax}V max)`;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'REV', severity: 'critical', message: faultMessage, targetType: 'component' });
        } else if (!broken && mode === 'forward' && currentA >= 2e-4) {
          conducting = true;
          ledOn = true;
          ledBrightness = Math.min(1, Math.max(0.15, currentA / 0.02));
          activeLedsCount++;
          if (currentA > iMax * 0.85) {
            overheated = true;
            faultCode = 'HEAT';
            faultMessage = `LED near max current (${formatCurrent(currentA)} / ${formatCurrent(iMax)})`;
            activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'HEAT', severity: 'warning', message: faultMessage, targetType: 'component' });
          }
        } else if (broken) {
          ledOn = false;
          ledBrightness = 0;
          const fc: ComponentFaultCode = props.faultCode || 'OC';
          const fm: string = String(props.faultMessage || 'LED burned out (open circuit)');
          faultCode = fc;
          faultMessage = fm;
          anySpark = anySpark || spark;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: fc, severity: 'critical', message: fm, targetType: 'component' });
        } else if (!broken && vDiff > 0.1 && vDiff < vf * 0.95) {
          faultCode = 'UV';
          faultMessage = `LED undervoltage (${vDiff.toFixed(2)}V < ${vf.toFixed(2)}V Vf)`;
        }
      } else if (spec.family === 'diode') {
        const iMax = spec.maxCurrentA ?? 1.0;
        const vrMax = spec.maxReverseVoltageV ?? 50;
        if (!broken && currentA > iMax) {
          broken = true;
          spark = true;
          anySpark = true;
          faultCode = 'OC';
          faultMessage = `Diode overcurrent (${currentA.toFixed(2)}A > ${iMax}A max)`;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OC', severity: 'critical', message: faultMessage, targetType: 'component' });
        } else if (!broken && -vDiff > vrMax) {
          broken = true;
          spark = true;
          anySpark = true;
          faultCode = 'REV';
          faultMessage = `Diode reverse breakdown (${Math.abs(vDiff).toFixed(1)}V > ${vrMax}V PIV)`;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'REV', severity: 'critical', message: faultMessage, targetType: 'component' });
        } else if (!broken && mode === 'forward' && currentA >= 5e-5) {
          conducting = true;
        }
      } else if (spec.family === 'zener') {
        const pMax = spec.powerDissipationW ?? 0.5;
        if (!broken && powerW > pMax * 1.5) {
          broken = true;
          overheated = true;
          spark = true;
          anySpark = true;
          faultCode = 'OP';
          faultMessage = `Zener diode thermal burnout (${powerW.toFixed(2)}W > ${pMax}W max)`;
          activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OP', severity: 'critical', message: faultMessage, targetType: 'component' });
        } else if (!broken && (mode === 'forward' || mode === 'zener') && Math.abs(currentA) >= 5e-5) {
          conducting = true;
        }
      }
    } else if (spec.family === 'transistor_bjt' && pins.base && pins.collector && pins.emitter) {
      const vC = nodeVoltages[pins.collector.nodeIdx] || 0;
      const vE = nodeVoltages[pins.emitter.nodeIdx] || 0;
      const vBase = nodeVoltages[pins.base.nodeIdx] || 0;
      vA = vC;
      vB = vE;
      vDiff = vC - vE;
      const on = !!transistorOn.get(comp.id) && !broken;
      currentA = on ? vDiff / 10 : 0;
      powerW = Math.abs(vDiff * currentA);
      conducting = on && Math.abs(currentA) >= 5e-5;
      totalPowerW += powerW;

      const vceMax = spec.vceMaxV ?? 40;
      const icMax = spec.maxCurrentA ?? 0.5;
      if (!broken && Math.abs(vDiff) > vceMax) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `BJT Vce breakdown (${Math.abs(vDiff).toFixed(1)}V > ${vceMax}V max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && Math.abs(currentA) > icMax) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = 'OC';
        faultMessage = `BJT collector overcurrent (${formatCurrent(Math.abs(currentA))} > ${formatCurrent(icMax)} max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OC', severity: 'critical', message: faultMessage, targetType: 'component' });
      }
      void vBase;
    } else if (spec.family === 'transistor_fet' && pins.gate && pins.drain && pins.source) {
      const vG = nodeVoltages[pins.gate.nodeIdx] || 0;
      const vD = nodeVoltages[pins.drain.nodeIdx] || 0;
      const vS = nodeVoltages[pins.source.nodeIdx] || 0;
      vA = vD;
      vB = vS;
      vDiff = vD - vS;
      const vgs = vG - vS;
      const rdsOn = Math.max(0.05, spec.rdsOnOhm ?? 0.25);
      const on = !!transistorOn.get(comp.id) && !broken;
      currentA = on ? vDiff / rdsOn : 0;
      powerW = Math.abs(vDiff * currentA);
      conducting = on && Math.abs(currentA) >= 5e-5;
      totalPowerW += powerW;

      const vdsMax = spec.vdsMaxV ?? 50;
      const vgsMax = spec.vgsMaxV ?? 20;
      const idMax = spec.maxCurrentA ?? 2.0;
      if (!broken && Math.abs(vgs) > vgsMax) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `MOSFET gate oxide ruptured (|Vgs|=${Math.abs(vgs).toFixed(1)}V > ${vgsMax}V max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && Math.abs(vDiff) > vdsMax) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `MOSFET Vds breakdown (${Math.abs(vDiff).toFixed(1)}V > ${vdsMax}V max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && Math.abs(currentA) > idMax) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = 'OC';
        faultMessage = `MOSFET drain overcurrent (${formatCurrent(Math.abs(currentA))} > ${formatCurrent(idMax)} max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OC', severity: 'critical', message: faultMessage, targetType: 'component' });
      }
    } else if (spec.family === 'relay' && pins.p1 && pins.p2) {
      vA = nodeVoltages[pins.p1.nodeIdx] || 0;
      vB = nodeVoltages[pins.p2.nodeIdx] || 0;
      vDiff = vA - vB;
      const rCoil = Math.max(1, spec.resistanceOhm ?? 70);
      currentA = broken ? 0 : vDiff / rCoil;
      powerW = Math.abs(vDiff * currentA);
      const vCoil = spec.nominalVoltageV ?? 5;
      conducting = !broken && Math.abs(vDiff) >= vCoil * 0.65;
      totalPowerW += powerW;

      if (!broken && Math.abs(vDiff) > vCoil * 1.45) {
        broken = true;
        overheated = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `Relay coil burned out (${Math.abs(vDiff).toFixed(1)}V > ${vCoil}V rated)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      }
    } else if (spec.family === 'digital' && pins.vcc && pins.gnd) {
      vA = nodeVoltages[pins.vcc.nodeIdx] || 0;
      vB = nodeVoltages[pins.gnd.nodeIdx] || 0;
      vDiff = vA - vB;
      const vMax = spec.vccMaxV ?? 5.5;
      const vMin = spec.vccMinV ?? 2.0;
      currentA = broken ? 0 : vDiff / 10000;
      powerW = Math.abs(vDiff * currentA);
      conducting = !broken && vDiff >= vMin;
      if (!broken && vDiff > vMax) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'OV';
        faultMessage = `IC supply overvoltage (${vDiff.toFixed(1)}V > ${vMax}V max)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'OV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && vDiff < -0.5) {
        broken = true;
        spark = true;
        anySpark = true;
        faultCode = 'REV';
        faultMessage = `IC reverse polarity (${vDiff.toFixed(1)}V across VCC/GND)`;
        activeFaults.push({ componentId: comp.id, definitionId: comp.definitionId, code: 'REV', severity: 'critical', message: faultMessage, targetType: 'component' });
      } else if (!broken && vDiff > 0.2 && vDiff < vMin) {
        faultCode = 'UV';
        faultMessage = `IC supply undervoltage (${vDiff.toFixed(2)}V < ${vMin}V min)`;
      }
    } else if (spec.family === 'opamp' && pins.output) {
      vA = nodeVoltages[pins.output.nodeIdx] || 0;
      vB = 0;
      vDiff = vA;
    }

    const cleanCurrentA = Math.abs(currentA) < 5e-7 ? 0 : currentA;
    const cleanPowerW = cleanCurrentA === 0 && Math.abs(powerW) < 1e-6 ? 0 : powerW;

    const telemetry: ComponentSimTelemetry = {
      componentId: comp.id,
      definitionId: comp.definitionId,
      voltageAcrossV: vDiff,
      nodeAVoltageV: vA,
      nodeBVoltageV: vB,
      currentMa: cleanCurrentA * 1000,
      powerMw: cleanPowerW * 1000,
      conducting,
      on: spec.family === 'led' ? ledOn : undefined,
      brightness: spec.family === 'led' ? ledBrightness : undefined,
      overheated,
      broken,
      blown: spec.family === 'fuse' ? blown : undefined,
      shortCircuit,
      spark,
      faultCode,
      faultMessage,
    };

    componentMetrics[comp.id] = telemetry;

    if (mutateComponents && comp.properties) {
      if (spec.family === 'led') {
        comp.properties.on = ledOn;
        comp.properties.brightness = ledBrightness;
      }
      if (spec.family === 'fuse') {
        comp.properties.blown = blown;
      }
      comp.properties.broken = broken;
      comp.properties.overheated = overheated;
      comp.properties.shortCircuit = shortCircuit;
      comp.properties.spark = spark;
      comp.properties.faultCode = faultCode;
      comp.properties.faultMessage = faultMessage;
      comp.properties._sim = telemetry;
    }
  }

  // 4. Exact Ohm's-law current, voltage drop, power loss, thermal rise & faults for every wire
  for (const w of wires) {
    const wn = wireNodes.get(w.id);
    const wSpec = wireSpecMap.get(w.id)!;
    const netId = wireToNetId.get(w.id);

    const vStart = wn ? (nodeVoltages[wn.nodeA] || 0) : 0;
    const vEnd = wn ? (nodeVoltages[wn.nodeB] || 0) : 0;
    const vAvg = (vStart + vEnd) * 0.5;
    const rStamp = Math.max(MIN_STAMP_WIRE_OHM, wSpec.resistanceOhm);

    let broken = !!w.broken;
    let overheated = !!w.overheated;
    let spark = !!w.spark;
    let faultCode = w.faultCode as ComponentFaultCode | undefined;
    let faultMessage = w.faultMessage;

    const rawSignedCurrentA = broken || !wn || wn.nodeA === wn.nodeB ? 0 : (vStart - vEnd) / rStamp;
    const signedCurrentA = Math.abs(rawSignedCurrentA) < 5e-7 ? 0 : rawSignedCurrentA;
    const currentA = Math.abs(signedCurrentA);
    const actualDropV = currentA * wSpec.resistanceOhm;
    const powerLossW = currentA * currentA * wSpec.resistanceOhm;
    const loadRatio = wSpec.ampacityA > 0 ? currentA / wSpec.ampacityA : 0;
    const tempRiseC = Math.min(450, (wSpec.maxTempC - AMBIENT_TEMP_C) * (loadRatio * loadRatio));
    const temperatureC = AMBIENT_TEMP_C + tempRiseC;

    // Insulation overvoltage breakdown check
    if (!broken && Math.max(Math.abs(vStart), Math.abs(vEnd)) > wSpec.insulationV) {
      broken = true;
      spark = true;
      anySpark = true;
      overheated = true;
      faultCode = 'OV';
      faultMessage = `Wire insulation breakdown (${Math.max(Math.abs(vStart), Math.abs(vEnd)).toFixed(0)}V > ${wSpec.insulationV}V rating)`;
      activeFaults.push({
        componentId: w.id,
        definitionId: 'wire',
        code: 'OV',
        severity: 'critical',
        message: faultMessage,
        targetType: 'wire',
      });
    } else if (!broken && currentA > wSpec.meltCurrentA) {
      broken = true;
      spark = true;
      anySpark = true;
      overheated = true;
      faultCode = 'OC';
      faultMessage = `${wSpec.awg} AWG wire melted open (${formatCurrent(currentA)} > ${formatCurrent(wSpec.meltCurrentA)} melt limit)`;
      activeFaults.push({
        componentId: w.id,
        definitionId: 'wire',
        code: 'OC',
        severity: 'critical',
        message: faultMessage,
        targetType: 'wire',
      });
    } else if (!broken && currentA > wSpec.ampacityA) {
      overheated = true;
      faultCode = 'HEAT';
      faultMessage = `${wSpec.awg} AWG wire overheating (${formatCurrent(currentA)} > ${formatCurrent(wSpec.ampacityA)} rated, ${temperatureC.toFixed(0)}°C)`;
      activeFaults.push({
        componentId: w.id,
        definitionId: 'wire',
        code: 'HEAT',
        severity: 'warning',
        message: faultMessage,
        targetType: 'wire',
      });
    } else if (broken && faultMessage) {
      anySpark = anySpark || spark;
      activeFaults.push({
        componentId: w.id,
        definitionId: 'wire',
        code: faultCode || 'OC',
        severity: 'critical',
        message: faultMessage,
        targetType: 'wire',
      });
    } else {
      // Healthy wire — clear transient warning flags when load drops
      if (!broken) {
        overheated = false;
        spark = false;
        faultCode = undefined;
        faultMessage = undefined;
      }
    }

    // Warn on severe voltage drop along thin/long wire (>12% of source voltage)
    if (!broken && !faultCode && maxSourceVoltage >= 1 && actualDropV > maxSourceVoltage * 0.12 && currentA >= 1e-4) {
      faultCode = 'UV';
      faultMessage = `High wire voltage drop: -${actualDropV.toFixed(2)}V along ${wSpec.awg} AWG ${wSpec.materialLabel} (${formatResistance(wSpec.resistanceOhm)})`;
    }

    const iMa = currentA * 1000;
    const wireHasShort = anyShortCircuit && (currentA > Math.max(0.5, wSpec.ampacityA * 0.8));
    let state: WireFlowTelemetry['state'] = 'open';
    if (wireHasShort) state = 'short';
    else if (broken || spark || faultCode === 'OV' || faultCode === 'OC') state = 'fault';
    else if (overheated) state = 'fault';
    else if (iMa >= 0.05) state = 'active';

    const fromComp = components.find((c) => c.id === (w.from || w.startComponentId));
    const toComp = components.find((c) => c.id === (w.to || w.endComponentId));
    const isDigitalEndpoint = (c: any): boolean => {
      if (!c) return false;
      const spec = getRealWorldSpec(c);
      if (spec.family === 'digital') return true;
      const cat = String(c.definition?.categoryId || '').toLowerCase();
      return ['logic', 'sequential', 'arithmetic', 'memory', 'mcu', 'fpga', 'custom'].includes(cat);
    };
    let digitalState: WireFlowTelemetry['digitalState'] | undefined;
    if (isDigitalEndpoint(fromComp) || isDigitalEndpoint(toComp)) {
      if (wireHasShort) {
        digitalState = 'CONTENTION';
      } else if (broken || !wn) {
        digitalState = 'Z';
      } else {
        const hiThreshold = Math.max(2.0, (maxSourceVoltage || 5) * 0.55);
        const loThreshold = Math.max(0.8, (maxSourceVoltage || 5) * 0.25);
        if (vAvg >= hiThreshold) digitalState = 'HIGH';
        else if (vAvg <= loThreshold) digitalState = 'LOW';
        else digitalState = 'Z';
      }
    }

    wireFlows[w.id] = {
      wireId: w.id,
      netId,
      voltageV: vAvg,
      currentMa: iMa,
      signedCurrentA,
      freqHz: maxAcFreqHz > 0 ? maxAcFreqHz : undefined,
      digitalState,
      state,
      awg: wSpec.awg,
      material: wSpec.material,
      lengthMeters: wSpec.lengthMeters,
      resistanceOhm: wSpec.resistanceOhm,
      voltageDropV: actualDropV,
      powerLossW,
      ampacityA: wSpec.ampacityA,
      meltCurrentA: wSpec.meltCurrentA,
      loadRatio,
      temperatureC,
      overheated,
      broken,
      spark,
      faultCode,
      faultMessage,
    };

    if (mutateComponents) {
      w.broken = broken;
      w.overheated = overheated;
      w.spark = spark;
      w.faultCode = faultCode;
      w.faultMessage = faultMessage;
    }
  }

  // 5. Compute overall Circuit Loop State
  const totalCurrentMa = totalSourceCurrentA * 1000;
  const faultCount = activeFaults.length;
  let loopState: CircuitLoopState = 'OPEN';
  let statusLabel = 'OPEN · 0.0 mA';

  if (anyShortCircuit) {
    loopState = 'SHORT';
    statusLabel = `SHORT · ${totalCurrentMa >= 1000 ? `${(totalCurrentMa / 1000).toFixed(2)} A` : `${totalCurrentMa.toFixed(1)} mA`}`;
  } else if (activeFaults.some((f) => f.severity === 'critical')) {
    loopState = 'FAULT';
    const first = activeFaults.find((f) => f.severity === 'critical')!;
    statusLabel = `FAULT · ${first.code}`;
  } else if (totalCurrentMa >= 0.05 || activeLedsCount > 0) {
    loopState = 'CLOSED';
    statusLabel = `CLOSED · ${totalCurrentMa >= 1000 ? `${(totalCurrentMa / 1000).toFixed(2)} A` : `${totalCurrentMa.toFixed(1)} mA`}`;
  }

  return {
    loopState,
    sourceVoltageV: maxSourceVoltage,
    freqHz: maxAcFreqHz > 0 ? maxAcFreqHz : undefined,
    totalCurrentMa,
    totalPowerMw: totalPowerW * 1000,
    activeLedsCount,
    faultCount,
    hasSpark: anySpark,
    statusLabel,
    activeFaults,
    wireFlows,
    componentMetrics,
  };
}
