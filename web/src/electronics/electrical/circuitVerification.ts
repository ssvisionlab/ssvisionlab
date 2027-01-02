import { ERCManager } from './ERCManager';
import type { ERCViolation } from './ERCViolation';
import {
  formatResistance,
  getRealWorldSpec,
  isSwitchClosed,
  isSwitchDefinitionId,
} from './realWorldSpecs';
import {
  buildIsolatedNets,
  solveRealWorldCircuit,
} from '../simulation/RealWorldCircuitSolver';

export type CircuitVerificationStatus = 'unverified' | 'verified' | 'failed';

export interface CircuitVerificationResult {
  passed: boolean;
  status: Exclude<CircuitVerificationStatus, 'unverified'>;
  reason: string;
  errorCount: number;
  warningCount: number;
  violations: ERCViolation[];
}

/**
 * Deterministic topology signature for the current schematic design.
 * Changing placement, orientation, component electrical properties, or wiring
 * changes this signature and invalidates prior verification.
 * Pure viewport pan/zoom, UI selection, or transient simulation fault state leave it unchanged.
 */
export function computeCircuitDesignSignature(components: readonly any[], wires: readonly any[]): string {
  const compSig = components
    .map((c) => {
      const pos = c.transform?.position || { x: 0, y: 0 };
      const rot = c.transform?.rotation || 0;
      const sx = c.transform?.scale?.x ?? 1;
      const sy = c.transform?.scale?.y ?? 1;
      const defId = String(c.definitionId || '').toLowerCase();
      const props = c.properties ? { ...c.properties } : {};
      delete props.on;
      delete props.brightness;
      delete props.broken;
      delete props.blown;
      delete props.overheated;
      delete props.shortCircuit;
      delete props.spark;
      delete props.faultCode;
      delete props.faultMessage;
      delete props._sim;
      delete props.outputEnabled;
      delete props.protectionTripped;
      if (
        isSwitchDefinitionId(defId) ||
        defId === 'logic_toggle' ||
        defId === 'spdt_switch' ||
        defId === 'logic_output'
      ) {
        delete props.closed;
        delete props.isClosed;
        delete props.state;
        delete props.logicState;
        delete props.activeThrow;
      } else if (defId.includes('potentiometer')) {
        delete props.wiperPosition;
      } else if (defId === 'function_generator') {
        delete props.waveform;
        delete props.frequency;
        delete props.frequencyUnit;
        delete props.amplitudeVpp;
        delete props.dcOffsetV;
        delete props.phaseDeg;
        delete props.dutyCyclePct;
      }
      const propKeys = Object.keys(props).sort();
      const serializedProps = propKeys.map((k) => `${k}:${JSON.stringify(props[k])}`).join(',');
      return `${c.id}@${c.definitionId}(${Math.round(pos.x)},${Math.round(pos.y)},${rot},${sx},${sy})[${serializedProps}]`;
    })
    .sort()
    .join(';');

  const wireSig = wires
    .map(
      (w) =>
        `${w.id}:${w.from}.${w.fromPin}->${w.to}.${w.toPin}` +
        `[awg:${w.awg ?? ''},mat:${w.material ?? ''},len:${w.lengthMeters ?? ''},v:${w.insulationV ?? ''},t:${w.maxTempC ?? ''}]`
    )
    .sort()
    .join(';');

  return `${compSig}||${wireSig}`;
}

export function computeCircuitSimulationSignature(components: readonly any[], wires: readonly any[]): string {
  const transientProperties = new Set([
    'on',
    'brightness',
    'broken',
    'blown',
    'overheated',
    'shortCircuit',
    'spark',
    'faultCode',
    'faultMessage',
    '_sim',
  ]);
  const simulationInputs = components
    .map((component) => {
      const properties = Object.fromEntries(
        Object.entries(component.properties || {})
          .filter(([key]) => !transientProperties.has(key))
          .sort(([left], [right]) => left.localeCompare(right))
      );
      return [component.id, properties];
    })
    .sort(([left], [right]) => String(left).localeCompare(String(right)));

  return JSON.stringify({
    design: computeCircuitDesignSignature(components, wires),
    simulationInputs,
  });
}

function getCompPinsConnectedSet(wires: readonly any[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const w of wires) {
    if (!map.has(w.from)) map.set(w.from, new Set());
    if (!map.has(w.to)) map.set(w.to, new Set());
    map.get(w.from)!.add((w.fromPin || '').toUpperCase());
    map.get(w.to)!.add((w.toPin || '').toUpperCase());
  }
  return map;
}

const LOGIC_GATE_IDS = new Set([
  'and',
  'and_gate',
  'nand',
  'nand_gate',
  'or',
  'or_gate',
  'nor',
  'nor_gate',
  'xor',
  'xor_gate',
  'xnor',
  'xnor_gate',
  'not',
  'not_gate',
  'inverter',
  'buffer',
  'buffer_gate',
  'logic_gate',
]);

const DIGITAL_ONLY_COMPONENT_IDS = new Set([
  'ground',
  'gnd',
  'wire_junction',
  'logic_toggle',
  'logic_output',
  'logic_probe',
  'logic_analyzer_probe',
  'digital_clock',
  ...LOGIC_GATE_IDS,
]);

function isLogicGate(comp: any): boolean {
  return LOGIC_GATE_IDS.has(String(comp?.definitionId || '').toLowerCase());
}

function isDigitalLogicOnlyCircuit(components: readonly any[]): boolean {
  return components.every((comp) => {
    const definitionId = String(comp?.definitionId || '').toLowerCase();
    return (
      DIGITAL_ONLY_COMPONENT_IDS.has(definitionId) ||
      ['source_dc', 'source_ac', 'source_current'].includes(getRealWorldSpec(comp).family)
    );
  });
}

function sourceDrivesLogicInput(source: any, components: readonly any[], nets: readonly any[]): boolean {
  const positivePins = new Set(['POS', 'POSITIVE', '+', 'V+', '1', 'OUT']);
  const netByPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins || []) {
      netByPin.set(`${pin.componentId}_${String(pin.pinName || '').toUpperCase()}`, net.id);
    }
  }

  const sourcePin = (source.pins || []).find((pin: any) =>
    positivePins.has(String(pin.name || pin.id || '').toUpperCase())
  );
  if (!sourcePin) return false;
  const sourceNet = netByPin.get(`${source.id}_${String(sourcePin.name || sourcePin.id).toUpperCase()}`);
  if (!sourceNet) return false;

  return components.some((target) => {
    if (!isLogicGate(target)) return false;
    return (target.pins || []).some((pin: any) => {
      const pinName = String(pin.name || pin.id || '').toUpperCase();
      const pinType = String(pin.electricalType || pin.type || '').toLowerCase();
      const isInput =
        ['input', 'clock', 'reset'].includes(pinType) ||
        (!['Y', 'OUT', 'OUTPUT', 'Q'].includes(pinName) && pin.direction !== 'out');
      return isInput && netByPin.get(`${target.id}_${pinName}`) === sourceNet;
    });
  });
}

function sourceDrivesOpAmpInput(source: any, components: readonly any[], nets: readonly any[]): boolean {
  const positivePins = new Set(['POS', 'POSITIVE', '+', 'V+', '1', 'OUT']);
  const netByPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins || []) {
      netByPin.set(`${pin.componentId}_${String(pin.pinName || '').toUpperCase()}`, net.id);
    }
  }

  const sourcePin = (source.pins || []).find((pin: any) =>
    positivePins.has(String(pin.name || pin.id || '').toUpperCase())
  );
  if (!sourcePin) return false;
  const sourceNet = netByPin.get(`${source.id}_${String(sourcePin.name || sourcePin.id).toUpperCase()}`);
  if (!sourceNet) return false;

  return components.some((target) => {
    if (getRealWorldSpec(target).family !== 'opamp') return false;
    return (target.pins || []).some((pin: any) => {
      const pinName = String(pin.name || pin.id || '').toUpperCase();
      const pinType = String(pin.electricalType || pin.type || '').toLowerCase();
      const isInput = pin.direction === 'in' || pinType === 'input' || /^IN\d*[+-]$/.test(pinName);
      return isInput && netByPin.get(`${target.id}_${pinName}`) === sourceNet;
    });
  });
}

function hasAcLoadPath(
  source: any,
  components: readonly any[],
  nets: readonly any[],
): boolean {
  const netByPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins || []) {
      netByPin.set(`${pin.componentId}_${String(pin.pinName || '').toUpperCase()}`, net.id);
    }
  }
  const sourcePinNet = (aliases: string[]) => {
    const pin = (source.pins || []).find((candidate: any) =>
      aliases.includes(String(candidate.name || candidate.id || '').toUpperCase())
    );
    return pin ? netByPin.get(`${source.id}_${String(pin.name || pin.id || '').toUpperCase()}`) : undefined;
  };
  const start = sourcePinNet(['POS', 'OUT', 'POSITIVE', '+', 'V+', '1']);
  const sourceReturn = sourcePinNet(['NEG', 'COM', 'GND', 'GROUND', 'NEGATIVE', '-', 'V-', '2']);
  if (!start) return false;
  const targets = new Set(sourceReturn ? [sourceReturn] : []);
  for (const comp of components) {
    if (comp.definitionId !== 'ground' && comp.definitionId !== 'gnd') continue;
    for (const pin of comp.pins || []) {
      const netId = netByPin.get(`${comp.id}_${String(pin.name || pin.id || '').toUpperCase()}`);
      if (netId) targets.add(netId);
    }
  }
  if (targets.size === 0) return false;

  const graph = new Map<string, Set<string>>();
  const connect = (a: string, b: string) => {
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  };
  for (const comp of components) {
    const family = getRealWorldSpec(comp).family;
    if (
      comp.id === source.id ||
      !['resistor', 'capacitor', 'inductor', 'fuse', 'diode', 'led', 'passive_other', 'switch'].includes(family) ||
      isSwitchDefinitionId(comp.definitionId) && !isSwitchClosed(comp)
    ) continue;
    const connectedNetIds = new Set<string>();
    for (const pin of comp.pins || []) {
      const netId = netByPin.get(`${comp.id}_${String(pin.name || pin.id || '').toUpperCase()}`);
      if (netId) connectedNetIds.add(netId);
    }
    const connectedNets = [...connectedNetIds];
    for (let i = 1; i < connectedNets.length; i += 1) {
      connect(connectedNets[0], connectedNets[i]);
    }
  }

  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (targets.has(current) && current !== start) return true;
    for (const next of graph.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
}

/**
 * Runs Design-phase Real-World Circuit Verification before allowing entry into Simulation.
 * Covers Open Circuit, Closed Circuit, Short Circuit, Output Contention, Floating Pins,
 * Overvoltage, Overcurrent, Reverse Polarity, Overpower, and Fuse Trip risks.
 */
export function verifyCircuitDesign(components: readonly any[], wires: readonly any[]): CircuitVerificationResult {
  if (!components || components.length === 0) {
    return {
      passed: false,
      status: 'failed',
      reason: 'Add parts to verify',
      errorCount: 1,
      warningCount: 0,
      violations: [],
    };
  }

  if (!wires || wires.length === 0) {
    return {
      passed: false,
      status: 'failed',
      reason: 'Connect wires to verify',
      errorCount: 1,
      warningCount: 0,
      violations: [],
    };
  }

  const violations: ERCViolation[] = [...ERCManager.getInstance().runChecks([...components], [...wires])];
  let ruleCounter = 1000;
  const componentDisplayName = (comp: any): string => {
    const name = String(comp?.name || '').trim();
    if (name && name.toLowerCase() !== 'unknown') return name;
    return String(comp?.definition?.displayName || comp?.definitionId || 'Part');
  };

  const pushViolation = (
    ruleId: string,
    ruleName: string,
    severity: 'ERROR' | 'WARNING',
    description: string,
    componentId = '',
    pinName?: string
  ) => {
    violations.push({
      id: `rw_${ruleCounter++}`,
      ruleId,
      ruleName,
      severity,
      description,
      componentId,
      pinName,
    });
  };

  const connectedPinsByComp = getCompPinsConnectedSet(wires);
  const nets = buildIsolatedNets(components, wires);

  // Check completely disconnected non-junction components on canvas
  for (const comp of components) {
    const defId = (comp?.definitionId || '').toLowerCase();
    if (defId === 'wire_junction') continue;
    const wiredPins = connectedPinsByComp.get(comp.id);
    if (!wiredPins || wiredPins.size === 0) {
      pushViolation(
        'open_circuit_unwired_part',
        'Open Circuit Check',
        'WARNING',
        `Unwired Component: "${componentDisplayName(comp)}" is not connected to any wire.`,
        comp.id
      );
    }
  }

  // Real-world Loop & Safety Audit when analog/DC sources exist
  const sourceComps = components.filter((c) => {
    const fam = getRealWorldSpec(c).family;
    return fam === 'source_dc' || fam === 'source_ac' || fam === 'source_current';
  });

  if (sourceComps.length > 0) {
    // Verify loop closure & negative/ground return topology
    const hasConnectedGround = components.some((c) => {
      if ((c.definitionId || '').toLowerCase() !== 'ground') return false;
      return (connectedPinsByComp.get(c.id)?.size || 0) > 0;
    });

    for (const src of sourceComps) {
      const wired = connectedPinsByComp.get(src.id) || new Set<string>();
      if (wired.size === 0) {
        pushViolation(
          'open_circuit_source',
          'Open Circuit Check',
          'ERROR',
          `Open Circuit: Power source "${componentDisplayName(src)}" has no wired connections.`,
          src.id
        );
        continue;
      }

      const hasPosWired = Array.from(wired).some((p) => ['POS', 'POSITIVE', '+', 'V+', '1', 'OUT'].includes(p));
      const hasNegWired = Array.from(wired).some((p) => ['NEG', 'NEGATIVE', '-', 'V-', '2', 'GND'].includes(p));

      if (!hasPosWired) {
        pushViolation(
          'open_circuit_positive',
          'Open Circuit Check',
          'ERROR',
          `Open Circuit: Positive terminal on "${componentDisplayName(src)}" is disconnected.`,
          src.id,
          'POS'
        );
      }
      if (!hasNegWired) {
        if (hasConnectedGround) {
          pushViolation(
            'missing_negative_return',
            'Open Circuit Check',
            'WARNING',
            `Return Reference: Negative terminal on "${componentDisplayName(src)}" is disconnected; wire (-) to GND to close physical return loop.`,
            src.id,
            'NEG'
          );
        } else {
          pushViolation(
            'open_circuit_return',
            'Open Circuit Check',
            'ERROR',
            `Open Circuit: Negative return terminal on "${componentDisplayName(src)}" is open with no Ground return path.`,
            src.id,
            'NEG'
          );
        }
      }
    }

    // Dry-run nominal MNA solve (current switch state + forced-closed switches)
    const dryNominal = solveRealWorldCircuit(components, wires, {
      mutateComponents: false,
      isRunning: true,
      forceCloseSwitches: false,
    });

    const hasOpenSwitch = components.some(
      (c) => isSwitchDefinitionId(c.definitionId) && !isSwitchClosed(c) && (connectedPinsByComp.get(c.id)?.size || 0) >= 2
    );

    const dryClosed = hasOpenSwitch
      ? solveRealWorldCircuit(components, wires, {
          mutateComponents: false,
          isRunning: true,
          forceCloseSwitches: true,
        })
      : dryNominal;

    // If even with all switches closed the circuit carries essentially 0 current while no errors caught it, check why
    const noStructuralErrorsSoFar = violations.filter((v) => v.severity === 'ERROR').length === 0;
    const hasAcReturnPath = sourceComps.some((src) => {
      const spec = getRealWorldSpec(src);
      return spec.family === 'source_ac' && (spec.frequencyHz || 0) > 0 && hasAcLoadPath(src, components, nets);
    });
    const isDigitalLogicCircuit =
      isDigitalLogicOnlyCircuit(components) &&
      components.some(isLogicGate) &&
      sourceComps.length > 0 &&
      sourceComps.some((source) => sourceDrivesLogicInput(source, components, nets));
    const sourceDrivesOpAmp = sourceComps.some((source) =>
      sourceDrivesOpAmpInput(source, components, nets)
    );
    if (
      noStructuralErrorsSoFar &&
      dryClosed.loopState === 'OPEN' &&
      !hasAcReturnPath &&
      !isDigitalLogicCircuit &&
      !sourceDrivesOpAmp
    ) {
      // Check if an LED is simply under-voltage (e.g. 1.5V battery < 2.0V Vf) or reverse-biased below Vr_max
      const hasUndervoltageOrReverseLed = components.some((c) => {
        if (getRealWorldSpec(c).family !== 'led') return false;
        const m = dryClosed.componentMetrics[c.id];
        return m && Math.abs(m.voltageAcrossV) > 0.1;
      });
      if (!hasUndervoltageOrReverseLed && nets.some((n) => n.pins.length >= 2)) {
        // Check whether negative return is implicitly grounded (already warned) vs truly broken return loop
        const anySrcMissingNegWithGnd = violations.some((v) => v.ruleId === 'missing_negative_return');
        if (!anySrcMissingNegWithGnd) {
          pushViolation(
            'open_circuit_loop',
            'Open Circuit Check',
            'ERROR',
            'Open Circuit: No closed current path found from power source through load back to source return or ground.',
            sourceComps[0].id
          );
        }
      }
    }

    if (hasOpenSwitch && dryNominal.loopState === 'OPEN' && dryClosed.loopState !== 'OPEN') {
      pushViolation(
        'open_switch_initial',
        'Switch State Notice',
        'WARNING',
        'Circuit is currently OPEN at switch — toggle switch closed in Simulation to energize.',
        components.find((c) => isSwitchDefinitionId(c.definitionId) && !isSwitchClosed(c))?.id || ''
      );
    }

    // Predictable short circuits are blocking ERC errors; lesser damage risks remain warnings.
    const seenFaultKeys = new Set<string>();
    for (const fault of dryClosed.activeFaults) {
      const fKey = `${fault.componentId}:${fault.code}`;
      if (seenFaultKeys.has(fKey)) continue;
      seenFaultKeys.add(fKey);

      const ruleName =
        fault.code === 'OC'
          ? 'Overcurrent Risk'
          : fault.code === 'OV'
            ? 'Overvoltage Risk'
            : fault.code === 'REV'
              ? 'Reverse Polarity Risk'
              : fault.code === 'BLOWN'
                ? 'Fuse Trip Risk'
                : fault.code === 'SHORT'
                  ? 'Short Circuit Overload'
                  : 'Thermal Overload Risk';

      pushViolation(
        `sim_predict_${fault.code.toLowerCase()}`,
        ruleName,
        fault.code === 'SHORT' ? 'ERROR' : 'WARNING',
        `${fault.code === 'SHORT' ? 'Pre-Sim Error' : 'Pre-Sim Warning'}: ${fault.message}`,
        fault.targetType === 'wire' ? '' : fault.componentId,
        fault.targetType === 'wire' ? fault.componentId : undefined
      );
    }

    // Check excessive wire voltage drop (thin/long/high-resistivity wire degrading load voltage)
    for (const wf of Object.values(dryClosed.wireFlows)) {
      if (wf.faultCode === 'UV' && !wf.broken && dryClosed.sourceVoltageV >= 1) {
        pushViolation(
          'wire_voltage_drop',
          'Wire Voltage Drop',
          'WARNING',
          `Thin/Long Wire Drop (${wf.wireId}): -${(wf.voltageDropV ?? 0).toFixed(2)}V loss across ${wf.awg ?? 22} AWG ${wf.material ?? 'copper'} (${formatResistance(wf.resistanceOhm ?? 0)}).`,
          '',
          wf.wireId
        );
      }
    }

    // Check LED undervoltage or reverse polarity (below damage threshold)
    for (const comp of components) {
      const spec = getRealWorldSpec(comp);
      if (spec.family !== 'led') continue;
      const metric = dryClosed.componentMetrics[comp.id];
      if (!metric) continue;
      const vf = spec.forwardVoltageV ?? 2.0;
      if (metric.voltageAcrossV > 0.1 && metric.voltageAcrossV < vf * 0.9 && !metric.broken) {
        pushViolation(
          'led_undervoltage',
          'Undervoltage Warning',
          'WARNING',
          `LED Undervoltage (${comp.id}): Applied ${metric.voltageAcrossV.toFixed(2)}V is below forward threshold ${vf.toFixed(1)}V.`,
          comp.id
        );
      } else if (metric.voltageAcrossV < -0.5 && metric.voltageAcrossV >= -(spec.maxReverseVoltageV ?? 5) && !metric.broken) {
        pushViolation(
          'led_reverse_bias',
          'Reverse Polarity Warning',
          'WARNING',
          `LED Reverse Biased (${comp.id}): Reverse voltage ${Math.abs(metric.voltageAcrossV).toFixed(1)}V will prevent illumination.`,
          comp.id
        );
      }
    }
  }

  const errorCount = violations.filter((v) => v.severity === 'ERROR').length;
  const warningCount = violations.filter((v) => v.severity === 'WARNING').length;

  if (errorCount > 0) {
    return {
      passed: false,
      status: 'failed',
      reason: `${errorCount} ERC ${errorCount === 1 ? 'error' : 'errors'}`,
      errorCount,
      warningCount,
      violations,
    };
  }

  return {
    passed: true,
    status: 'verified',
    reason: warningCount > 0 ? `Verified (${warningCount} warn)` : 'Verified',
    errorCount: 0,
    warningCount,
    violations,
  };
}
