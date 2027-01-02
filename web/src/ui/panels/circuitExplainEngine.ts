import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { solveRealWorldCircuit } from '../../electronics/simulation/RealWorldCircuitSolver';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';
import type { SolveCircuitResponse } from '../../core/kernel/EngineeringAPI';

export type ExplainLevel = 'kids' | 'student' | 'pro';

export interface LiveComponentSummary {
  id: string;
  ref: string;
  definitionId: string;
  kind: 'source' | 'resistor' | 'ground' | 'load' | 'other';
  valueLabel: string;
  voltageV: number;
  currentMa: number;
  powerMw: number;
  overheated: boolean;
  numericResistanceOhm?: number;
  numericVoltageV?: number;
}

export interface LiveCircuitSnapshot {
  sourceVoltageV: number;
  totalCurrentMa: number;
  totalResistanceOhm: number;
  totalPowerMw: number;
  isAcPhasor: boolean;
  loopState: string;
  hasGround: boolean;
  hasOpenWire: boolean;
  hasHotPart: boolean;
  sources: LiveComponentSummary[];
  resistors: LiveComponentSummary[];
  grounds: LiveComponentSummary[];
  loads: LiveComponentSummary[];
  allComponents: LiveComponentSummary[];
}

export interface VisualStepCard {
  id: string;
  stepNumber: number;
  emoji: string;
  title: string;
  headline: string;
  detail: string;
  highlightIds: string[];
  flowRatio?: number; // 0..1 for animated flow bar on Card 3
}

export interface ExplainSummaryItem {
  emoji: string;
  label: string;
  text: string;
  color: string;
}

export function parseVoltsValue(raw: unknown, fallback = 5): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return fallback;
  const num = parseFloat(s);
  if (!Number.isFinite(num)) return fallback;
  if (s.includes('mv')) return num / 1000;
  if (s.includes('kv')) return num * 1000;
  return num;
}

export function parseOhmsValue(raw: unknown, fallback = 1000): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return fallback;
  const num = parseFloat(s);
  if (!Number.isFinite(num)) return fallback;
  if (s.includes('mω') || s.includes('meg')) return num * 1_000_000;
  if (s.includes('k')) return num * 1000;
  return num;
}

export function formatOhms(ohms: number): string {
  const abs = Math.abs(ohms);
  if (abs >= 1_000_000) return `${(ohms / 1_000_000).toFixed(2)}MΩ`;
  if (abs >= 1000) {
    const k = ohms / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}kΩ`;
  }
  return `${Math.round(ohms)}Ω`;
}

export function formatCurrent(ma: number): string {
  const abs = Math.abs(ma);
  if (abs < 0.005) return '0 mA';
  if (abs >= 1000) return `${(ma / 1000).toFixed(2)} A`;
  if (abs >= 1) return `${abs.toFixed(abs >= 10 ? 1 : 2)} mA`;
  return `${(abs * 1000).toFixed(0)} µA`;
}

export function formatVolts(v: number): string {
  const abs = Math.abs(v);
  if (abs < 0.005) return '0V';
  return `${abs.toFixed(abs >= 10 ? 1 : 2)}V`;
}

export function isSourceComponent(defId: string): boolean {
  const id = (defId || '').toLowerCase();
  return id.includes('battery') ||
    id.includes('dc_voltage') ||
    id.includes('ac_voltage') ||
    id.includes('voltage_source') ||
    id.includes('function_generator') ||
    id.includes('digital_clock') ||
    id.includes('sine_generator') ||
    id.includes('square_generator') ||
    id.includes('triangle_generator') ||
    id.includes('pulse_generator');
}

export function isResistorComponent(defId: string): boolean {
  const id = (defId || '').toLowerCase();
  return id.includes('resistor') || id.includes('potentiometer');
}

export function isGroundComponent(defId: string): boolean {
  const id = (defId || '').toLowerCase();
  return id === 'ground' || id === 'gnd';
}

/**
 * Computes a deterministic, zero-AI snapshot of the live workspace circuit using
 * the in-browser real-world solver (plus optional backend solver numbers when present).
 */
export function buildLiveCircuitSnapshot(
  workspace: any,
  backendResult?: SolveCircuitResponse | null
): LiveCircuitSnapshot | null {
  if (!workspace?.componentManager) return null;
  const comps: any[] = workspace.componentManager.getAllComponents() || [];
  if (comps.length === 0) return null;
  const wires: any[] = workspace.wireManager?.getWires?.() || [];
  const labelMap = buildComponentLabelMap(comps);

  const liveSolve = solveRealWorldCircuit(comps, wires, {
    mutateComponents: false,
    isRunning: true,
  });

  const activeBackendMna =
    backendResult?.realWorld?.valid
      ? backendResult.realWorld
      : backendResult?.ideal?.valid
        ? backendResult.ideal
        : backendResult?.valid
          ? backendResult
          : null;

  const backendBranches = activeBackendMna?.branches || {};

  const summaries: LiveComponentSummary[] = [];
  for (const comp of comps) {
    const defId = String(comp.definitionId || '').toLowerCase();
    if (defId === 'wire_junction') continue;
    const ref = labelMap.get(comp.id)?.reference || comp.name || comp.id;
    const metric = liveSolve.componentMetrics?.[comp.id];
    const br = backendBranches[ref] || backendBranches[comp.id];

    const vBackend =
      br && typeof br.v_drop === 'number'
        ? br.v_drop
        : br && typeof br.v_drop === 'object'
          ? br.v_drop.mag
          : undefined;
    const iBackendMa =
      br && typeof br.current_n1_to_n2 === 'number'
        ? br.current_n1_to_n2 * 1000
        : br && typeof br.current_n1_to_n2 === 'object'
          ? br.current_n1_to_n2.mag * 1000
          : undefined;
    const pBackendMw = br && typeof br.power_w === 'number' ? br.power_w * 1000 : undefined;

    const voltageV = Math.abs(vBackend ?? metric?.voltageAcrossV ?? 0);
    const currentMa = Math.abs(iBackendMa ?? metric?.currentMa ?? 0);
    const powerMw = Math.abs(pBackendMw ?? metric?.powerMw ?? 0);

    const isSrc = isSourceComponent(defId);
    const isRes = isResistorComponent(defId);
    const isGnd = isGroundComponent(defId);
    const kind: LiveComponentSummary['kind'] = isSrc
      ? 'source'
      : isRes
        ? 'resistor'
        : isGnd
          ? 'ground'
          : defId.includes('led') || defId.includes('diode') || defId.includes('lamp')
            ? 'load'
            : 'other';

    const numericVoltageV = isSrc
      ? defId === 'function_generator'
        ? (parseVoltsValue(comp.properties?.amplitudeVpp, 0) > 0
            ? parseVoltsValue(comp.properties?.amplitudeVpp, 5) / 2
            : parseVoltsValue(comp.properties?.amplitude ?? comp.properties?.voltage ?? comp.properties?.value, 5) / 2) +
          parseVoltsValue(comp.properties?.dcOffsetV, 0)
        : defId === 'digital_clock'
          ? parseVoltsValue(comp.properties?.logicHighV, 5) / 2
          : parseVoltsValue(comp.properties?.voltage ?? comp.properties?.value ?? comp.properties?.amplitude, 5)
      : undefined;
    const numericResistanceOhm = isRes
      ? parseOhmsValue(comp.properties?.resistance ?? comp.properties?.value, 1000)
      : undefined;

    const valueLabel = isSrc
      ? formatVolts(numericVoltageV ?? voltageV)
      : isRes
        ? formatOhms(numericResistanceOhm ?? 1000)
        : isGnd
          ? '0V'
          : labelMap.get(comp.id)?.value || '';

    const overheated =
      Boolean(metric?.overheated) ||
      (isRes && powerMw / 1000 > SCHEMATIC_THEME.thermal.resistorLimitW);

    summaries.push({
      id: comp.id,
      ref,
      definitionId: defId,
      kind,
      valueLabel,
      voltageV,
      currentMa,
      powerMw,
      overheated,
      numericResistanceOhm,
      numericVoltageV,
    });
  }

  const sources = summaries.filter((c) => c.kind === 'source');
  const resistors = summaries.filter((c) => c.kind === 'resistor');
  const grounds = summaries.filter((c) => c.kind === 'ground');
  const loads = summaries.filter((c) => c.kind === 'load');

  const maxBackendBranchCurrentMa = Math.max(
    0,
    ...sources.map((s) => s.currentMa),
    ...resistors.map((r) => r.currentMa),
    ...Object.values(backendBranches).map((br: any) => {
      if (!br) return 0;
      const cur = typeof br.current_n1_to_n2 === 'number'
        ? br.current_n1_to_n2
        : typeof br.current_n1_to_n2 === 'object' && br.current_n1_to_n2
          ? Number(br.current_n1_to_n2.mag)
          : 0;
      return Number.isFinite(cur) ? Math.abs(cur) * 1000 : 0;
    }),
  );

  const maxBackendNodeVoltageV = Math.max(
    0,
    ...Object.values(activeBackendMna?.nodeVoltages || {}).map((nv: any) => {
      if (typeof nv === 'number') return Number.isFinite(nv) ? Math.abs(nv) : 0;
      if (nv && typeof nv === 'object' && 'mag' in nv) {
        const mag = Number(nv.mag);
        return Number.isFinite(mag) ? Math.abs(mag) : 0;
      }
      return 0;
    }),
  );

  const configuredSourceV =
    sources.length > 0
      ? Math.max(...sources.map((s) => s.numericVoltageV ?? s.voltageV))
      : Math.abs(liveSolve.sourceVoltageV || 0);
  const sourceVoltageV = configuredSourceV > 0.005 ? configuredSourceV : maxBackendNodeVoltageV;

  const totalCurrentMa =
    sources.length > 0 && sources[0].currentMa > 0.005
      ? sources[0].currentMa
      : maxBackendBranchCurrentMa > 0.005
        ? maxBackendBranchCurrentMa
        : Math.abs(liveSolve.totalCurrentMa || 0);

  const totalResistanceOhm =
    totalCurrentMa > 0.005 && sourceVoltageV > 0.01
      ? sourceVoltageV / (totalCurrentMa / 1000)
      : resistors.reduce((acc, r) => acc + (r.numericResistanceOhm || 0), 0);

  const backendResistorPowerMw = resistors.reduce((sum, resistor) => sum + resistor.powerMw, 0);
  const totalPowerMw =
    activeBackendMna?.mode === 'AC'
      ? backendResistorPowerMw > 0.0001
        ? backendResistorPowerMw
        : 0.5 * sourceVoltageV * totalCurrentMa
      : sourceVoltageV * totalCurrentMa;

  return {
    sourceVoltageV,
    totalCurrentMa,
    totalResistanceOhm,
    totalPowerMw,
    isAcPhasor: activeBackendMna?.mode === 'AC',
    loopState: liveSolve.loopState || (totalCurrentMa > 0.01 ? 'closed' : 'open'),
    hasGround: grounds.length > 0,
    hasOpenWire: wires.some((w) => Boolean(w.broken)),
    hasHotPart: summaries.some((c) => c.overheated),
    sources,
    resistors,
    grounds,
    loads,
    allComponents: summaries,
  };
}

/**
 * Generates deterministic, zero-AI summary items for Kids, Student, and Pro modes.
 */
export function buildExplainSummary(
  snapshot: LiveCircuitSnapshot,
  level: ExplainLevel
): ExplainSummaryItem[] {
  const vStr = formatVolts(snapshot.sourceVoltageV);
  const iStr = formatCurrent(snapshot.totalCurrentMa);
  const rStr = snapshot.totalResistanceOhm > 0 ? formatOhms(snapshot.totalResistanceOhm) : 'N/A';
  const pStr =
    snapshot.totalPowerMw >= 1000
      ? `${(snapshot.totalPowerMw / 1000).toFixed(2)} W`
      : `${snapshot.totalPowerMw.toFixed(1)} mW`;

  if (level === 'kids') {
    return [
      {
        emoji: '💧',
        label: 'Water Pump Push (Voltage)',
        text: snapshot.sources.length > 0
          ? `The battery pushes water with ${vStr} strength!`
          : 'Add a battery to start pushing water!',
        color: '#EF4444',
      },
      {
        emoji: '🌊',
        label: 'Water Flow (Current)',
        text: snapshot.hasOpenWire || snapshot.totalCurrentMa < 0.005
          ? 'The pipe is blocked! 0 streams of water are flowing right now.'
          : `${iStr} of water is racing through the wires.`,
        color: '#10B981',
      },
      {
        emoji: '🪨',
        label: 'Speed Bump (Resistance)',
        text: snapshot.resistors.length > 0
          ? `The narrow pipe squeezes water down to ${rStr}, slowing the flow safely.`
          : 'No resistor branch is available to estimate flow with Ohm’s law.',
        color: '#F59E0B',
      },
      {
        emoji: '🏁',
        label: 'Drain / Pool (Ground)',
        text: snapshot.hasGround
          ? 'Water comes right back home to 0V safely!'
          : 'Add a Ground (drain) so water knows where 0V home is.',
        color: '#38BDF8',
      },
    ];
  }

  if (level === 'student') {
    return [
      {
        emoji: '⚡',
        label: 'Ohm’s Law',
        text: snapshot.totalResistanceOhm <= 0
          ? 'I = V / R is not applicable because this circuit has no measured resistive load.'
          : snapshot.isAcPhasor
            ? `|I| = |V| / |Z|  →  ${vStr} ÷ ${rStr} = ${iStr} peak`
            : `I = V / R  →  ${vStr} ÷ ${rStr} = ${iStr}`,
        color: '#38BDF8',
      },
      {
        emoji: '🔥',
        label: 'Circuit Power',
        text: snapshot.isAcPhasor
          ? `P_avg = Σ real branch power  →  ${pStr}${snapshot.hasHotPart ? '  (⚠ Above 0.25W limit!)' : ''}`
          : `P = V × I  →  ${vStr} × ${iStr} = ${pStr}${snapshot.hasHotPart ? '  (⚠ Above 0.25W limit!)' : ''}`,
        color: snapshot.hasHotPart ? '#F97316' : '#10B981',
      },
      {
        emoji: '🎨',
        label: 'Wire Colors',
        text: 'Blue = 0V (GND)  →  Green / Yellow = Mid Voltage  →  Red = Max V source.',
        color: '#FACC15',
      },
    ];
  }

  return [
    {
      emoji: '∑',
      label: 'Operating Point',
      text: `V_src = ${vStr} · I_total = ${iStr} · R_eq ≈ ${rStr} · P_total = ${pStr} · Loop: ${snapshot.loopState.toUpperCase()}`,
      color: '#38BDF8',
    },
    {
      emoji: '✓',
      label: 'Engineering Diagnostics',
      text: snapshot.hasHotPart
        ? 'Thermal alert: one or more resistors exceed the standard 1/4 W (250 mW) dissipation rating.'
        : 'All resistive branches operate within the standard 1/4 W (250 mW) thermal limit.',
      color: snapshot.hasHotPart ? '#F97316' : '#10B981',
    },
  ];
}

/**
 * Generates 4 interactive Visual Step-by-Step Cards synced to exact canvas component IDs.
 */
export function buildVisualStepCards(
  snapshot: LiveCircuitSnapshot,
  level: ExplainLevel
): VisualStepCard[] {
  const srcRefs = snapshot.sources.map((s) => s.ref).join(', ') || 'Source';
  const resRefs = snapshot.resistors.map((r) => r.ref).join(' + ') || 'Loads';
  const vStr = formatVolts(snapshot.sourceVoltageV);
  const rStr = snapshot.totalResistanceOhm > 0 ? formatOhms(snapshot.totalResistanceOhm) : 'N/A';
  const iStr = formatCurrent(snapshot.totalCurrentMa);

  // Normalize flow bar smoothly between 0 and 1 (logarithmic so 0.5mA and 200mA both feel lively)
  const flowRatio =
    snapshot.totalCurrentMa < 0.005
      ? 0
      : Math.max(0.08, Math.min(1, (Math.log10(snapshot.totalCurrentMa + 0.09) + 1) / 3.2));

  const stops = snapshot.allComponents
    .filter((c) => c.kind === 'resistor' || c.kind === 'load' || c.kind === 'ground')
    .slice(0, 4);
  const stopDetail =
    stops.length > 0
      ? stops.map((s) => `${s.ref}: ${s.kind === 'ground' ? '0V' : formatVolts(s.voltageV)}`).join(' · ')
      : 'Connect a load and GND to see voltage drops.';

  return [
    {
      id: 'step-push',
      stepNumber: 1,
      emoji: level === 'kids' ? '💪' : '🔋',
      title: 'Who is pushing?',
      headline: `${srcRefs} pushes with ${vStr}`,
      detail:
        level === 'kids'
          ? 'This is the water pump! Turning it up pushes harder through the loop.'
          : level === 'student'
            ? 'The voltage source creates the electrical pressure (potential difference).'
            : `Independent source excitation: V_s = ${vStr} referenced to node 0.`,
      highlightIds: snapshot.sources.map((s) => s.id),
    },
    {
      id: 'step-slow',
      stepNumber: 2,
      emoji: level === 'kids' ? '🪨' : '🧱',
      title: 'What slows it down?',
      headline: snapshot.resistors.length > 0 ? `${resRefs} (${rStr})` : 'No resistive branch to evaluate',
      detail:
        level === 'kids'
          ? 'Speed bumps squeeze the pipe so less water rushes through at once.'
          : level === 'student'
            ? 'Resistance limits current so parts do not overheat or burn out.'
            : `No resistor branch is available; equivalent resistance is ${rStr}.`,
      highlightIds: snapshot.resistors.map((r) => r.id),
    },
    {
      id: 'step-flow',
      stepNumber: 3,
      emoji: level === 'kids' ? '🌊' : '⚡',
      title: 'How fast does it flow?',
      headline:
        snapshot.totalResistanceOhm > 0
          ? `${vStr} ÷ ${rStr} = ${iStr}`
          : `Solver current: ${iStr}`,
      detail:
        level === 'kids'
          ? snapshot.totalCurrentMa < 0.005
            ? 'The dots stopped! Something opened the loop.'
            : 'Watch the glowing dots move faster when flow goes up!'
          : level === 'student'
            ? 'Current is directly proportional to V and inversely proportional to R.'
            : snapshot.totalResistanceOhm > 0
              ? `Branch loop current I = V / R_eq = ${iStr}.`
              : 'The active device and its load model determine current; no resistor value is available for an Ohm’s law calculation.',
      highlightIds: [...snapshot.sources, ...snapshot.resistors].map((c) => c.id),
      flowRatio,
    },
    {
      id: 'step-stops',
      stepNumber: 4,
      emoji: level === 'kids' ? '🏁' : '📍',
      title: 'What voltage stays at each stop?',
      headline: stopDetail,
      detail:
        level === 'kids'
          ? 'Each bump uses up some push until it reaches 0V at the drain!'
          : level === 'student'
            ? 'Voltage drops across each resistor add up to the battery voltage (KVL).'
            : 'KVL check: Σ V_drop across passive branches equals V_src.',
      highlightIds: stops.map((s) => s.id),
    },
  ];
}

/**
 * Generates a 1-line deterministic reaction after dragging a slider or triggering a What-If experiment.
 */
export function buildSliderReaction(
  prevMa: number,
  nextMa: number,
  partRef: string,
  prevVal: string,
  nextVal: string,
  kind: 'resistor' | 'source' | 'open' | 'short' | 'reset',
  level: ExplainLevel
): string {
  const fromI = formatCurrent(prevMa);
  const toI = formatCurrent(nextMa);

  if (kind === 'reset') {
    return 'Circuit restored to its original values.';
  }
  if (kind === 'open') {
    return level === 'kids'
      ? `✂️ You cut the wire! The water stopped — flow dropped from ${fromI} to 0 mA.`
      : `Open circuit: breaking the wire drops loop current from ${fromI} to 0 mA.`;
  }
  if (kind === 'short') {
    return level === 'kids'
      ? `⚠️ Shortcut! Water skipped the big speed bump and zoomed to ${toI} — watch parts get HOT!`
      : `Near short-circuit: lowering ${partRef} to ${nextVal} surges current from ${fromI} to ${toI}!`;
  }
  if (kind === 'resistor') {
    const bigger = nextMa < prevMa;
    if (level === 'kids') {
      return bigger
        ? `You made the bump bigger (${nextVal}), so the water flow slowed down from ${fromI} to ${toI}!`
        : `You made the bump smaller (${nextVal}), so the water flow sped up from ${fromI} to ${toI}!`;
    }
    return `Changed ${partRef} (${prevVal} → ${nextVal}): current moved from ${fromI} to ${toI} by I = V / R.`;
  }

  const higher = nextMa >= prevMa;
  if (level === 'kids') {
    return higher
      ? `You pumped harder (${nextVal}), so the water flow jumped from ${fromI} to ${toI}!`
      : `You pumped gentler (${nextVal}), so the water flow slowed from ${fromI} to ${toI}!`;
  }
  return `Changed ${partRef} (${prevVal} → ${nextVal}): current moved from ${fromI} to ${toI}.`;
}
