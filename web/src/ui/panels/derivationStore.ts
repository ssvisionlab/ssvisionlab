import type {
  SolveCircuitResponse,
  SolveMnaResult,
  SolveValue,
  StoryboardScene,
} from '../../core/kernel/EngineeringAPI';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import type { ExplainLevel } from './circuitExplainEngine';
import { computeCircuitDesignSignature } from '../../electronics/electrical/circuitVerification';

export interface DerivationSessionState {
  isOpen: boolean;
  workspace: any | null;
  result: SolveCircuitResponse | null;
  designSignature: string;
  scenes: StoryboardScene[];
  activeIndex: number;
  explainLevel: ExplainLevel;
  showRightPanel: boolean;
}

const listeners = new Set<() => void>();

let state: DerivationSessionState = {
  isOpen: false,
  workspace: null,
  result: null,
  designSignature: '',
  scenes: [],
  activeIndex: 0,
  explainLevel: 'student',
  showRightPanel: true,
};

function emitChange(): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeDerivationStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDerivationState(): DerivationSessionState {
  return state;
}

export function extractPrimaryMna(res: SolveCircuitResponse | null | undefined): SolveMnaResult | null {
  if (!res) return null;
  if (res.realWorld?.valid) return res.realWorld;
  if (res.ideal?.valid) return res.ideal;
  if (res.total?.valid) return res.total;
  if (res.nodeVoltages || res.branches) return res;
  return null;
}

export function formatSolveParameterValue(
  val: SolveValue | undefined,
  unit: 'V' | 'A' | 'W'
): string {
  if (val === undefined || val === null) return '—';
  const magnitude = typeof val === 'number' ? val : val.mag;
  if (!Number.isFinite(magnitude)) return '—';
  const abs = Math.abs(magnitude);
  const formatted = unit === 'A'
    ? abs >= 1
      ? `${magnitude.toFixed(4)} A`
      : abs >= 1e-3
        ? `${(magnitude * 1e3).toFixed(3)} mA`
        : `${(magnitude * 1e6).toFixed(2)} µA`
    : unit === 'W'
      ? abs >= 1
        ? `${magnitude.toFixed(4)} W`
        : abs >= 1e-3
          ? `${(magnitude * 1e3).toFixed(3)} mW`
          : `${(magnitude * 1e6).toFixed(2)} µW`
      : `${magnitude.toFixed(3)} V`;
  return typeof val === 'number' ? formatted : `${formatted} ∠${val.deg.toFixed(1)}°`;
}

export function resolveHighlightedComponentIdSet(
  workspace: any,
  rawTokens: readonly string[] | undefined | null
): Set<string> {
  const result = new Set<string>();
  if (!workspace || !Array.isArray(rawTokens) || rawTokens.length === 0) return result;
  const comps = workspace.componentManager?.getAllComponents?.() || [];
  const labelMap = buildComponentLabelMap(comps);
  const tokenSet = new Set(rawTokens.map((t) => String(t || '').trim().toUpperCase()).filter(Boolean));

  for (const comp of comps) {
    const idUpper = String(comp.id || '').trim().toUpperCase();
    const nameUpper = String(comp.name || '').trim().toUpperCase();
    const refUpper = String(labelMap.get(comp.id)?.reference || '').trim().toUpperCase();
    if (
      tokenSet.has(idUpper) ||
      (nameUpper && tokenSet.has(nameUpper)) ||
      (refUpper && tokenSet.has(refUpper))
    ) {
      result.add(comp.id);
    }
  }
  return result;
}

function formatValCompact(val: SolveValue | undefined, unit: string): string {
  if (val === undefined || val === null) return '—';
  if (typeof val !== 'number') {
    return `${val.mag.toFixed(2)}${unit}∠${val.deg.toFixed(0)}°`;
  }
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (unit === 'A') {
    if (abs >= 1) return `${val.toFixed(3)} A`;
    if (abs >= 1e-3) return `${(val * 1000).toFixed(2)} mA`;
    return `${(val * 1e6).toFixed(1)} µA`;
  }
  if (unit === 'W') {
    if (abs >= 1) return `${val.toFixed(3)} W`;
    if (abs >= 1e-3) return `${(val * 1000).toFixed(1)} mW`;
    return `${(val * 1e6).toFixed(0)} µW`;
  }
  return `${val.toFixed(2)} ${unit}`;
}

function humanizeEquationText(value: string, workspace?: any): string {
  const comps = workspace?.componentManager?.getAllComponents?.() || [];
  const labelMap = buildComponentLabelMap(comps);
  return [...comps]
    .sort((a: any, b: any) => String(b.id).length - String(a.id).length)
    .reduce((text: string, comp: any) => {
      const reference = labelMap.get(comp.id)?.reference;
      if (!reference || reference === comp.id) return text;
      return text.replace(new RegExp(String(comp.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), reference);
    }, value);
}

export function formatSceneEquation(scene: StoryboardScene, workspace?: any): string {
  const tokens = Array.isArray(scene.equation_tokens) ? scene.equation_tokens : [];
  if (tokens.length > 0) {
    return tokens
      .map((t) => {
        const symbol = humanizeEquationText(String(t.symbol || t.label), workspace);
        const value = humanizeEquationText(String(t.value), workspace);
        const result = t.result ? humanizeEquationText(String(t.result), workspace) : '';
        const base = `${symbol} = ${value}`;
        return result && result.trim() !== value.trim() ? `${base} (${result})` : base;
      })
      .join(' · ');
  }
  return humanizeEquationText(scene.title || scene.student_caption || 'Circuit State', workspace);
}

function getWorkspaceDesignSignature(workspace: any): string {
  if (!workspace) return '';
  return computeCircuitDesignSignature(
    workspace.componentManager?.getAllComponents?.() || [],
    workspace.wireManager?.getWires?.() || []
  );
}

export function buildFallbackStoryboard(
  res: SolveCircuitResponse,
  workspace?: any
): StoryboardScene[] {
  if (Array.isArray(res.storyboard) && res.storyboard.length > 0) {
    return res.storyboard;
  }

  const mna = extractPrimaryMna(res);
  const comps = workspace?.componentManager?.getAllComponents?.() || [];
  const labelMap = buildComponentLabelMap(comps);
  const refList = comps.map((c: any) => labelMap.get(c.id)?.reference || c.name || c.id);

  const steps = Array.isArray(res.steps) ? res.steps : [];
  if (steps.length > 0) {
    return steps.map((rawStep, idx) => {
      const cleaned = rawStep.replace(/^\s*\d+\.\s*/, '').trim();
      const mentioned = refList.filter((ref: string) =>
        new RegExp(`\\b${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleaned)
      );
      const highlightIds = mentioned.length > 0 ? mentioned : refList.slice(0, 2);
      const eqMatch = cleaned.match(/([A-Za-z0-9_()./+*·−-]+)\s*=\s*([^.;]+)/);
      return {
        id: `step-${idx + 1}`,
        title: `Step ${idx + 1}`,
        highlight_ids: highlightIds,
        equation_tokens: eqMatch
          ? [{ label: `Step ${idx + 1}`, symbol: eqMatch[1].trim(), value: eqMatch[2].trim() }]
          : [{ label: `Step ${idx + 1}`, symbol: 'Rule', value: cleaned.slice(0, 84) }],
        kids_caption: `Step ${idx + 1}: Look at how ${highlightIds.join(', ') || 'this part'} shares voltage and current.`,
        student_caption: cleaned,
        pro_caption: cleaned,
        duration_ms: 2800,
      };
    });
  }

  if (!mna) return [];

  const scenes: StoryboardScene[] = [];
  const branchEntries = Object.entries(mna.branches || {});
  const nodeEntries = Object.entries(mna.nodeVoltages || {});

  if (nodeEntries.length > 0) {
    const nodeText = nodeEntries
      .slice(0, 4)
      .map(([n, v]) => `V(${n}) = ${formatValCompact(v, 'V')}`)
      .join(' · ');
    scenes.push({
      id: 'nodal-kcl',
      title: 'KCL Nodal Matrix',
      highlight_ids: refList.slice(0, 2),
      equation_tokens: nodeEntries.slice(0, 4).map(([n, v]) => ({
        label: `Node ${n}`,
        symbol: `V(${n})`,
        value: formatValCompact(v, 'V'),
      })),
      kids_caption: 'First, measure the electrical push (voltage) at each junction relative to ground.',
      student_caption: `Nodal voltages solved via KCL matrix: ${nodeText}.`,
      pro_caption: `Modified Nodal Analysis (G·v = i): ${nodeText}.`,
      duration_ms: 2800,
    });
  }

  branchEntries.slice(0, 5).forEach(([branchId, b]) => {
    const stepNum = scenes.length + 1;
    const vText = formatValCompact(b.v_drop, 'V');
    const iText = formatValCompact(b.current_n1_to_n2, 'A');
    const pText = formatValCompact(b.power_w, 'W');
    scenes.push({
      id: `branch-${branchId}-${stepNum}`,
      title: `Branch ${branchId}`,
      highlight_ids: [branchId],
      equation_tokens: [
        { label: 'Voltage Drop', symbol: `V(${branchId})`, value: vText, target_id: branchId },
        { label: 'Current', symbol: `I(${branchId})`, value: iText, target_id: branchId },
        { label: 'Power', symbol: `P(${branchId})`, value: pText, target_id: branchId },
      ],
      kids_caption: `${branchId} carries ${iText} with ${vText} across it.`,
      student_caption: `Branch ${branchId}: voltage drop ${vText}, current ${iText}, power ${pText}.`,
      pro_caption: `Constitutive law on ${branchId} (${b.type || 'element'}): ΔV = ${vText}, I = ${iText}, P = ${pText}.`,
      duration_ms: 2600,
    });
  });

  return scenes;
}

export function syncWorkspaceDerivationFocus(
  workspace: any,
  scene: StoryboardScene | null,
  result: SolveCircuitResponse | null
): void {
  if (!workspace) return;

  if (!scene || !result) {
    (workspace as any).highlightedComponentIds = [];
    (workspace as any).highlightedStepEquation = '';
    workspace.emit?.('stateChange', { reason: 'derivation_clear' });
    return;
  }

  const resolvedSet = resolveHighlightedComponentIdSet(workspace, scene.highlight_ids);
  const rawTokens = Array.isArray(scene.highlight_ids) ? scene.highlight_ids : [];
  const mergedHighlights = Array.from(new Set([...Array.from(resolvedSet), ...rawTokens]));

  (workspace as any).highlightedComponentIds = mergedHighlights;
  (workspace as any).highlightedStepEquation = formatSceneEquation(scene, workspace);
  (workspace as any).showRealWorldOverlay = true;

  const mna = extractPrimaryMna(result);
  if (mna) {
    const comps = workspace.componentManager?.getAllComponents?.() || [];
    const labelMap = buildComponentLabelMap(comps);
    const componentMetrics: Record<string, any> = {
      ...(workspace as any).simulationSummary?.componentMetrics,
    };

    for (const comp of comps) {
      const ref = labelMap.get(comp.id)?.reference || comp.name || comp.id;
      const br = mna.branches?.[ref] || mna.branches?.[comp.id];
      if (!br) continue;
      const vNum = typeof br.v_drop === 'number' ? br.v_drop : br.v_drop?.mag ?? 0;
      const iNum = typeof br.current_n1_to_n2 === 'number' ? br.current_n1_to_n2 : br.current_n1_to_n2?.mag ?? 0;
      const pMw = (br.power_w ?? 0) * 1000;
      const overheated = br.type === 'R' && Math.abs(br.power_w ?? 0) > 0.25;
      const metric = {
        componentId: comp.id,
        definitionId: comp.definitionId,
        voltageAcrossV: vNum,
        nodeAVoltageV: vNum,
        nodeBVoltageV: 0,
        currentMa: iNum * 1000,
        powerMw: pMw,
        conducting: Math.abs(iNum) > 1e-6,
        overheated,
        faultCode: overheated ? 'OP' : undefined,
        faultMessage: overheated ? `${ref} dissipates ${pMw.toFixed(0)} mW (> 250 mW limit)` : undefined,
      };
      componentMetrics[comp.id] = metric;
      if (!comp.properties) comp.properties = {};
      comp.properties._sim = metric;
    }

    (workspace as any).simulationSummary = {
      ...(workspace as any).simulationSummary,
      componentMetrics,
      nodeVoltages: mna.nodeVoltages || {},
    };
  }

  workspace.emit?.('stateChange', { reason: 'derivation_step', stepId: scene.id });
}

export function openDerivationSession(
  workspace: any,
  result: SolveCircuitResponse,
  explainLevel: ExplainLevel = state.explainLevel
): void {
  const scenes = buildFallbackStoryboard(result, workspace);
  if (scenes.length === 0) return;

  state = {
    isOpen: true,
    workspace,
    result,
    designSignature: getWorkspaceDesignSignature(workspace),
    scenes,
    activeIndex: 0,
    explainLevel,
    showRightPanel: true,
  };
  syncWorkspaceDerivationFocus(workspace, scenes[0], result);
  emitChange();
}

export function setDerivationStepIndex(index: number): void {
  if (!state.scenes.length) return;
  const clamped = Math.max(0, Math.min(state.scenes.length - 1, index));
  state = { ...state, activeIndex: clamped };
  syncWorkspaceDerivationFocus(state.workspace, state.scenes[clamped], state.result);
  emitChange();
}

export function setDerivationExplainLevel(explainLevel: ExplainLevel): void {
  state = { ...state, explainLevel };
  emitChange();
}

export function toggleDerivationRightPanel(open?: boolean): void {
  state = {
    ...state,
    showRightPanel: typeof open === 'boolean' ? open : !state.showRightPanel,
  };
  emitChange();
}

export function closeDerivationSession(): void {
  const ws = state.workspace;
  state = {
    ...state,
    isOpen: false,
    designSignature: '',
  };
  syncWorkspaceDerivationFocus(ws, null, null);
  emitChange();
}
