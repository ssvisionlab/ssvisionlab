import React, { useMemo, useState } from 'react';
import { Play, AlertCircle, CheckCircle2, Loader2, Sparkles, Wrench } from 'lucide-react';
import { ProjectSerializer } from '../../editor/workspace/ProjectSerializer';
import {
  buildCanonicalNetlist,
  suggestTheveninPortNode,
} from '../../electronics/simulation/canonicalNetlistBuilder';
import { buildCanvasLogicProblem } from '../../electronics/simulation/logicCircuit';
import { getRealWorldSpec } from '../../electronics/electrical/realWorldSpecs';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { StoryboardPlayer } from './StoryboardPlayer';
import { InteractiveCircuitLab } from './InteractiveCircuitLab';
import type { ExplainLevel } from './circuitExplainEngine';
import {
  getDerivationState,
  openDerivationSession,
  setDerivationExplainLevel,
  subscribeDerivationStore,
} from './derivationStore';
import { FAULT_CHALLENGE_PRESETS, type FaultChallengePreset } from './circuitChallenges';
import {
  EngineeringAPI,
  ExplainCircuitResponse,
  SolveCircuitAnalysis,
  SolveCircuitResponse,
  SolveMnaResult,
  SolveValue,
} from '../../core/kernel/EngineeringAPI';
import { getUserApiKey } from '../../storage/deviceSync';
import {
  updateRealWorldPhysicsSettings,
  useRealWorldPhysicsSettings,
} from '../../core/api/realWorldPhysicsSettings';

interface SolveAndLearnPanelProps {
  readonly workspace?: any;
}

const ANALYSIS_OPTIONS: Array<{
  id: SolveCircuitAnalysis;
  label: string;
}> = [
  { id: 'diff', label: 'Ideal vs real-world' },
  { id: 'mna', label: 'Voltages, currents & power' },
  { id: 'thevenin', label: 'Thevenin / Norton' },
  { id: 'superposition', label: 'Superposition' },
  { id: 'logic', label: 'Digital logic' },
];

const DEFAULT_GATES_JSON = JSON.stringify(
  [
    { id: 'G1', type: 'AND', in: ['A', 'B'] },
    { id: 'G2', type: 'NOT', in: ['C'] },
    { id: 'OUT', type: 'OR', in: ['G1', 'G2'] },
  ],
  null,
  2
);

const DEFAULT_INPUTS_JSON = JSON.stringify({ A: 1, B: 1, C: 0 });

function formatSolveValue(val: SolveValue | undefined, unit = ''): string {
  if (val === undefined || val === null) return '—';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '—';
    const abs = Math.abs(val);
    if (unit === 'A') {
      if (abs >= 1) return `${val.toFixed(4)} A`;
      if (abs >= 1e-3) return `${(val * 1000).toFixed(3)} mA`;
      return `${(val * 1e6).toFixed(2)} µA`;
    }
    if (unit === 'W') {
      if (abs >= 1) return `${val.toFixed(4)} W`;
      if (abs >= 1e-3) return `${(val * 1000).toFixed(3)} mW`;
      return `${(val * 1e6).toFixed(2)} µW`;
    }
    if (unit === 'V') return `${val.toFixed(4)} V`;
    if (unit === 'Ω') return `${val.toFixed(3)} Ω`;
    return `${val}`;
  }
  if (unit === 'A') {
    const magnitude = Math.abs(val.mag);
    const scaled = magnitude >= 1
      ? `${val.mag.toFixed(4)} A`
      : magnitude >= 1e-3
        ? `${(val.mag * 1000).toFixed(3)} mA`
        : `${(val.mag * 1e6).toFixed(2)} µA`;
    return `${scaled} ∠ ${val.deg.toFixed(2)}°`;
  }
  if (unit === 'W') {
    const magnitude = Math.abs(val.mag);
    const scaled = magnitude >= 1
      ? `${val.mag.toFixed(4)} W`
      : magnitude >= 1e-3
        ? `${(val.mag * 1000).toFixed(3)} mW`
        : `${(val.mag * 1e6).toFixed(2)} µW`;
    return `${scaled} ∠ ${val.deg.toFixed(2)}°`;
  }
  return `${val.mag.toFixed(4)}${unit ? ` ${unit}` : ''} ∠ ${val.deg.toFixed(2)}°`;
}

function numericMag(val: SolveValue | undefined): number | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'number') return val;
  return typeof val.mag === 'number' ? val.mag : null;
}

function describeSolveError(error: string): string {
  if (error.startsWith('MISSING_GND:')) {
    return 'No connected ground reference was found. Check that the GND pin is wired to the circuit return; a wire crossing without a junction is not an electrical connection.';
  }
  if (error.startsWith('SINGULAR_MATRIX:')) {
    return 'The circuit has a floating or conflicting connection. Check for unconnected nodes, wire endpoints, or ideal-source loops.';
  }
  return error;
}

function canonicalSolverPinName(definitionId: string, pinName: string): string | null {
  const definition = definitionId.toLowerCase();
  const token = pinName.trim().toUpperCase().split('_').pop() || '';

  if (definition === 'dc_voltage' || definition === 'ac_voltage') {
    if (['POS', 'POSITIVE', 'V+', '+', '1'].includes(token)) return 'V+';
    if (['NEG', 'NEGATIVE', 'V-', '-', '2'].includes(token)) return 'V-';
  } else if (definition === 'battery') {
    if (['POS', 'POSITIVE', 'V+', '+', '1'].includes(token)) return 'POS';
    if (['NEG', 'NEGATIVE', 'V-', '-', '2'].includes(token)) return 'NEG';
  } else if (definition === 'dc_current' || definition === 'ac_current') {
    if (['POS', 'POSITIVE', 'I+', '+', '1'].includes(token)) return 'I+';
    if (['NEG', 'NEGATIVE', 'I-', '-', '2'].includes(token)) return 'I-';
  }
  return null;
}

function normalizeSolverProjectPins(project: Record<string, any>): Record<string, any> {
  const components = Array.isArray(project.components) ? project.components : [];
  const componentsById = new Map(components.map((component: any) => [component.id, component]));
  const normalizeEndpoint = (componentId: string, pinName: string) => {
    const component = componentsById.get(componentId);
    if (!component) return pinName;
    return canonicalSolverPinName(component.definitionId || '', pinName) || pinName;
  };

  return {
    ...project,
    components: components.map((component: any) => ({
      ...component,
      pins: Array.isArray(component.pins)
        ? component.pins.map((pin: any) => ({
            ...pin,
            name: canonicalSolverPinName(component.definitionId || '', pin.name || pin.id || '') || pin.name,
          }))
        : component.pins,
    })),
    wires: Array.isArray(project.wires)
      ? project.wires.map((wire: any) => ({
          ...wire,
          fromPin: normalizeEndpoint(wire.from, wire.fromPin),
          toPin: normalizeEndpoint(wire.to, wire.toPin),
        }))
      : project.wires,
  };
}

function categorizeRealWorldLoss(id: string): string | null {
  if (id.endsWith('_RINT')) return 'battery.internalResistance';
  if (id.endsWith('_ESR')) return 'capacitor.esr';
  if (id.endsWith('_DCR')) return 'inductor.dcResistance';
  if (id.startsWith('W_')) return 'AWG22 wire resistance';
  return null;
}

const MnaResultView: React.FC<{ title?: string; result: SolveMnaResult }> = ({ title, result }) => {
  if (!result.valid) {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{result.error ? describeSolveError(result.error) : 'Solver returned invalid result'}</span>
      </div>
    );
  }

  const nodes = Object.entries(result.nodeVoltages || {});
  const branches = Object.entries(result.branches || {});

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          {title && <span className="font-bold text-slate-200 uppercase tracking-wider">{title}</span>}
          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono text-[10px]">
            {result.mode || 'DC'} {result.freq_hz ? `${result.freq_hz} Hz` : ''}
          </span>
        </div>
        <span className="font-mono text-[10px] text-emerald-300 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          KCL max residual: {(result.kcl_max_residual_a ?? 0).toExponential(2)} A
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        <div className="rounded border border-[#1e293b] bg-[#0b101b] overflow-hidden">
          <div className="px-2.5 py-1 bg-[#121a2a] border-b border-[#1e293b] text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Node Voltages ({nodes.length})
          </div>
          <div className="max-h-40 overflow-auto">
            <table className="w-full text-[11px] font-mono">
              <tbody className="divide-y divide-[#1e293b]/60">
                {nodes.map(([node, v]) => (
                  <tr key={node} className="hover:bg-white/[0.02]">
                    <td className="py-1 px-2.5 text-cyan-300">{node}</td>
                    <td className="py-1 px-2.5 text-right text-slate-200 tabular-nums">{formatSolveValue(v, 'V')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded border border-[#1e293b] bg-[#0b101b] overflow-hidden">
          <div className="px-2.5 py-1 bg-[#121a2a] border-b border-[#1e293b] text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Branch Voltages, Currents &amp; Powers ({branches.length})
          </div>
          <div className="max-h-40 overflow-auto">
            <table className="w-full text-[11px] font-mono">
              <thead className="text-[10px] text-slate-500 border-b border-[#1e293b]/80">
                <tr>
                  <th className="py-1 px-2.5 text-left font-medium">ID</th>
                  <th className="py-1 px-2 text-right font-medium">Voltage</th>
                  <th className="py-1 px-2 text-right font-medium">Current</th>
                  <th className="py-1 px-2.5 text-right font-medium">Power</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e293b]/60">
                {branches.map(([id, b]) => (
                  <tr key={id} className="hover:bg-white/[0.02]">
                    <td className="py-1 px-2.5 text-sky-300 truncate max-w-[120px]" title={id}>{id}</td>
                    <td className="py-1 px-2 text-right text-cyan-200 tabular-nums whitespace-nowrap">{formatSolveValue(b.v_drop, 'V')}</td>
                    <td className="py-1 px-2 text-right text-slate-200 tabular-nums whitespace-nowrap">{formatSolveValue(b.current_n1_to_n2, 'A')}</td>
                    <td className="py-1 px-2.5 text-right text-amber-300 tabular-nums whitespace-nowrap">{formatSolveValue(b.power_w, 'W')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="text-[10px] text-slate-500">
        Node voltages are relative to GND. Each branch shows its voltage drop, current, and power.
      </div>
    </div>
  );
};

export const SolveAndLearnPanel: React.FC<SolveAndLearnPanelProps> = ({ workspace }) => {
  const api = useMemo(() => new EngineeringAPI(), []);
  const [analysis, setAnalysis] = useState<SolveCircuitAnalysis>('mna');
  const [freqHz, setFreqHz] = useState<string>('0');
  const [portA, setPortA] = useState<string>('');
  const [portB, setPortB] = useState<string>('0');
  const physicsSettings = useRealWorldPhysicsSettings();
  const includeRealWorld = physicsSettings.includeRealWorld;
  const [gatesJson, setGatesJson] = useState<string>(DEFAULT_GATES_JSON);
  const [inputsJson, setInputsJson] = useState<string>(DEFAULT_INPUTS_JSON);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SolveCircuitResponse | null>(null);
  const [lastProjectData, setLastProjectData] = useState<Record<string, any> | undefined>(undefined);
  const [studentQuestion, setStudentQuestion] = useState<string>('');
  const [explainLoading, setExplainLoading] = useState<boolean>(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explainResult, setExplainResult] = useState<ExplainCircuitResponse | null>(null);
  const [showChallenges, setShowChallenges] = useState<boolean>(false);
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);
  const [challengeStatus, setChallengeStatus] = useState<{ fixed: boolean; message: string } | null>(null);
  const [explainLevel, setExplainLevel] = useState<ExplainLevel>(() => getDerivationState().explainLevel);

  React.useEffect(() => {
    return subscribeDerivationStore(() => {
      const storeLevel = getDerivationState().explainLevel;
      setExplainLevel((prev) => (prev !== storeLevel ? storeLevel : prev));
    });
  }, []);

  const handleExplainLevelChange = (lvl: ExplainLevel) => {
    setExplainLevel(lvl);
    setDerivationExplainLevel(lvl);
  };

  const runChallenge = async (preset: FaultChallengePreset, useFix: boolean) => {
    setError(null);
    setChallengeStatus(null);
    setExplainError(null);
    setExplainResult(null);
    setActiveChallengeId(preset.id);
    setLoading(true);
    try {
      const payload = useFix ? preset.fixedPayload : preset.brokenPayload;
      const res = await api.solveCircuit(payload);
      setResult(res);
      setChallengeStatus(preset.checkSolved(res));
      if (workspace && (res.valid || (res.storyboard && res.storyboard.length > 0) || (res.steps && res.steps.length > 0))) {
        openDerivationSession(workspace, res, explainLevel);
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSolve = async () => {
    setError(null);
    setExplainError(null);
    setExplainResult(null);
    setLoading(true);
    try {
      if (analysis === 'logic') {
        const canvasComponents = workspace?.componentManager?.getAllComponents?.() || [];
        const canvasWires = workspace?.wireManager?.getWires?.() || [];
        const canvasProblem = buildCanvasLogicProblem(canvasComponents, canvasWires);
        const gates = canvasProblem?.gates || JSON.parse(gatesJson);
        const inputs = canvasProblem?.inputs || JSON.parse(inputsJson);
        setLastProjectData(undefined);
        const res = await api.solveCircuit({ analysis: 'logic', gates, inputs, truth_table: true });
        if (workspace && res.valid && res.values) {
          const labels = buildComponentLabelMap(canvasComponents);
          let updatedOutput = false;
          for (const component of canvasComponents) {
            if (String(component.definitionId || '').toLowerCase() !== 'logic_output') continue;
            const outputName = labels.get(component.id)?.reference || component.name || component.id;
            const value = res.values[outputName];
            if (value !== 0 && value !== 1) continue;
            if (Number(component.properties?.logicState ?? 0) === value) continue;
            component.properties = { ...(component.properties || {}), logicState: value };
            updatedOutput = true;
          }
          if (updatedOutput) {
            workspace.emit('stateRestore', { reason: 'simulation' });
            workspace.updateRender?.();
          }
        }
        setResult(res);
        if (workspace && (res.valid || (res.storyboard && res.storyboard.length > 0) || (res.steps && res.steps.length > 0))) {
          openDerivationSession(workspace, res, explainLevel);
        }
      } else {
        if (!workspace) {
          throw new Error('No active circuit workspace available to serialize.');
        }
        const serialized = ProjectSerializer.serialize(workspace);
        const projectData = normalizeSolverProjectPins(JSON.parse(serialized));
        const canonicalNetlist = buildCanonicalNetlist(workspace);
        const defaultPortA = suggestTheveninPortNode(canonicalNetlist) || 'N001';
        setLastProjectData(projectData);
        const requestedFreq = Math.max(0, Number.parseFloat(freqHz) || 0);
        const functionGenerator = (workspace.componentManager?.getAllComponents?.() || [])
          .find((component: any) => getRealWorldSpec(component).family === 'source_ac');
        const generatorFreq = functionGenerator ? getRealWorldSpec(functionGenerator).frequencyHz || 0 : 0;
        const parsedFreq = requestedFreq > 0 ? requestedFreq : generatorFreq;
        const res = await api.solveCircuit({
          netlist: {
            components: canonicalNetlist.components,
            wires: canonicalNetlist.wires,
          },
          project: projectData,
          analysis,
          freq_hz: parsedFreq,
          port: [portA.trim() || defaultPortA, portB.trim() || '0'],
          include_real_world: includeRealWorld,
          real_world_config: includeRealWorld ? { ...physicsSettings.config } : undefined,
        });
        setResult(res);

        // Push exact solved telemetry back onto the schematic workspace so
        // Real Breadboard mode displays V / I / P / HOT badges directly on the canvas.
        if (workspace && res.valid) {
          const activeMna =
            (analysis === 'diff' || includeRealWorld) && res.realWorld?.valid
              ? res.realWorld
              : res.ideal?.valid
                ? res.ideal
                : res;
          const solvedBranches = activeMna.branches || {};
          const comps = workspace.componentManager.getAllComponents();
          const labelMap = buildComponentLabelMap(comps);
          const componentMetrics: Record<string, any> = {};

          for (const comp of comps) {
            const ref = labelMap.get(comp.id)?.reference || comp.name || comp.id;
            const br = solvedBranches[ref] || solvedBranches[comp.id];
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
              faultMessage: overheated ? `${ref} dissipates ${pMw.toFixed(0)} mW (> 250 mW 1/4W limit)` : undefined,
            };
            componentMetrics[comp.id] = metric;
            if (!comp.properties) comp.properties = {};
            comp.properties._sim = metric;
          }

          (workspace as any).simulationSummary = {
            ...(workspace as any).simulationSummary,
            componentMetrics,
            nodeVoltages: activeMna.nodeVoltages || {},
          };
          (workspace as any).showRealWorldOverlay = true;
          workspace.emit('stateChange' as any, { reason: 'solve' });
        }
        if (workspace && (res.valid || (res.storyboard && res.storyboard.length > 0) || (res.steps && res.steps.length > 0))) {
          openDerivationSession(workspace, res, explainLevel);
        }
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleExplain = async () => {
    if (!result) return;
    setExplainError(null);
    setExplainLoading(true);
    try {
      const userApiKey = getUserApiKey();
      const q = studentQuestion.trim() || undefined;
      const res = await api.explainCircuit({
        analysis,
        circuit: lastProjectData,
        project: lastProjectData,
        solverOutput: result,
        question: q,
        studentQuestion: q,
        userApiKey: userApiKey || undefined,
      });
      setExplainResult(res);
    } catch (err: any) {
      setExplainError(err?.message || String(err));
    } finally {
      setExplainLoading(false);
    }
  };

  const diffRows = useMemo(() => {
    if (!result?.ideal?.valid || !result?.realWorld?.valid) return [];
    const idealBranches = result.ideal.branches || {};
    const realBranches = result.realWorld.branches || {};
    const allIds = Array.from(new Set([...Object.keys(idealBranches), ...Object.keys(realBranches)]));
    return allIds.map((id) => {
      const ib = idealBranches[id];
      const rb = realBranches[id];
      const iIdeal = numericMag(ib?.current_n1_to_n2);
      const iReal = numericMag(rb?.current_n1_to_n2);
      const dCurrentMa = iIdeal !== null && iReal !== null ? (iReal - iIdeal) * 1000 : null;
      const pIdeal = ib?.power_w ?? null;
      const pReal = rb?.power_w ?? null;
      const dPowerMw = pIdeal !== null && pReal !== null ? (pReal - pIdeal) * 1000 : null;
      const lossSource = categorizeRealWorldLoss(id);
      return { id, ib, rb, dCurrentMa, dPowerMw, lossSource };
    });
  }, [result]);

  const visibleWarnings = (result?.warnings || []).filter(
    warning => !(warning.includes('wire_junction') && warning.includes('linear MNA pass'))
  );

  return (
    <div className="w-full min-w-0 space-y-2.5 text-slate-200" data-testid="solve-and-learn-panel">
      <div className="rounded-lg border border-[#1e293b] bg-[#0b101b] px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="solve-analysis" className="sr-only">Analysis</label>
          <select
            id="solve-analysis"
            value={analysis}
            onChange={(event) => {
              const nextAnalysis = event.target.value as SolveCircuitAnalysis;
              setShowChallenges(false);
              setChallengeStatus(null);
              setAnalysis(nextAnalysis);
              setError(null);
              setResult(null);
              setExplainError(null);
              setExplainResult(null);
            }}
            className="h-9 min-w-0 flex-1 rounded-md border border-[#26344d] bg-[#111a2b] px-2.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-cyan-400/70"
          >
            {ANALYSIS_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="challenges-tab-btn"
              aria-pressed={showChallenges}
              aria-label={showChallenges ? 'Close circuit challenges' : 'Open circuit challenges'}
              title="Circuit challenges"
              onClick={() => {
                setShowChallenges((active) => !active);
                setError(null);
                setResult(null);
                setChallengeStatus(null);
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                showChallenges
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : 'border-[#26344d] bg-[#111a2b] text-slate-300 hover:text-white'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Challenges</span>
            </button>
            {!showChallenges && (
              <button
                type="button"
                onClick={handleSolve}
                disabled={loading}
                data-testid="solve-circuit-run-btn"
                className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-cyan-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:bg-slate-700"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                <span>{loading ? 'Solving' : 'Solve'}</span>
              </button>
            )}
          </div>
        </div>

        {!showChallenges && analysis !== 'logic' && (
          <details className="group mt-2 border-t border-[#1e293b] pt-1.5">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-[11px] text-slate-400 hover:text-slate-200 [&::-webkit-details-marker]:hidden">
              <span className="text-cyan-400 transition-transform group-open:rotate-90">›</span>
              <span>Options</span>
              <span className="text-slate-600">Frequency{analysis === 'thevenin' ? ' · output nodes' : ''} · model</span>
            </summary>
            <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-[10px] text-slate-400">
                <span>Frequency (Hz)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={freqHz}
                  onChange={(e) => setFreqHz(e.target.value)}
                  className="h-8 w-full rounded border border-[#26344d] bg-[#0f1319] px-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500/60"
                  placeholder="0 = DC"
                />
              </label>

              {analysis === 'thevenin' && (
                <>
                  <label className="flex flex-col gap-1 text-[10px] text-slate-400">
                    <span>Output node A (leave blank to auto-select)</span>
                    <input
                      type="text"
                      value={portA}
                      onChange={(e) => setPortA(e.target.value)}
                      placeholder="Auto-select load node"
                      className="h-8 w-full rounded border border-[#26344d] bg-[#0f1319] px-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500/60"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] text-slate-400">
                    <span>Output node B</span>
                    <input
                      type="text"
                      value={portB}
                      onChange={(e) => setPortB(e.target.value)}
                      className="h-8 w-full rounded border border-[#26344d] bg-[#0f1319] px-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500/60"
                    />
                  </label>
                </>
              )}

              {(analysis === 'mna' || analysis === 'thevenin' || analysis === 'superposition') && (
                <label className="flex flex-col gap-1 text-[10px] text-slate-400">
                  <span>Circuit model</span>
                  <select
                    value={includeRealWorld ? 'real' : 'ideal'}
                    onChange={(event) =>
                      updateRealWorldPhysicsSettings({ includeRealWorld: event.target.value === 'real' })
                    }
                    className="h-8 w-full rounded border border-[#26344d] bg-[#0f1319] px-2 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-500/60"
                  >
                    <option value="ideal">Ideal textbook</option>
                    <option value="real">Real-world</option>
                  </select>
                </label>
              )}
            </div>
          </details>
        )}
      </div>

      {analysis === 'logic' && !showChallenges && (
        <details className="rounded-lg border border-[#1e293b] bg-[#0b101b] px-2.5 py-2">
          <summary className="cursor-pointer text-[11px] font-medium text-slate-300">Fallback logic sandbox (used when no supported gates are on the canvas)</summary>
          <div className="mt-2 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <label className="space-y-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span className="block">Gates (JSON)</span>
              <textarea
                value={gatesJson}
                onChange={(e) => setGatesJson(e.target.value)}
                rows={5}
                className="w-full rounded border border-[#1e293b] bg-[#0b101b] p-2 text-[11px] font-mono font-normal normal-case tracking-normal text-slate-200 focus:outline-none focus:border-cyan-500/60"
              />
            </label>
            <label className="space-y-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span className="block">Inputs (JSON)</span>
              <textarea
                value={inputsJson}
                onChange={(e) => setInputsJson(e.target.value)}
                rows={5}
                className="w-full rounded border border-[#1e293b] bg-[#0b101b] p-2 text-[11px] font-mono font-normal normal-case tracking-normal text-slate-200 focus:outline-none focus:border-cyan-500/60"
              />
            </label>
          </div>
        </details>
      )}

      {/* Progressive "Explain Level" Toggle (Zero AI Cost) */}
      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1e293b] bg-[#0b101b] px-2.5 py-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Explain Level
        </span>
        <div className="inline-flex items-center rounded-md bg-[#111a2b] border border-[#26344d] p-0.5" role="group" aria-label="Explain Level">
          {([
            { id: 'kids', label: 'Kids 5+' },
            { id: 'student', label: 'Student' },
            { id: 'pro', label: 'Pro' },
          ] as const).map((lvl) => (
            <button
              key={lvl.id}
              type="button"
              onClick={() => handleExplainLevelChange(lvl.id)}
              aria-pressed={explainLevel === lvl.id}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                explainLevel === lvl.id
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lvl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Zero-AI Interactive Learning Lab (Analogies, Sliders, What-If Bar & Visual Step Cards) */}
      {!showChallenges && workspace && (
        <InteractiveCircuitLab
          workspace={workspace}
          explainLevel={explainLevel}
          backendResult={result}
        />
      )}

      {/* Error banner */}
      {error && (
        <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty state */}
      {!result && !error && !loading && (
        <div className="text-[11px] text-slate-500 italic px-1">
          {explainLevel === 'pro'
            ? <>Click <span className="text-cyan-400 font-semibold not-italic">Solve</span> for full KVL/KCL matrices, Thevenin/Norton equivalents, and exact step derivations.</>
            : <>Drag sliders above to explore live, or click <span className="text-cyan-400 font-semibold not-italic">Solve</span> for deeper analysis.</>}
        </div>
      )}

      {/* Results: Ideal vs Real-World Diff (Pro Mode) */}
      {explainLevel === 'pro' && result && analysis === 'diff' && result.ideal && result.realWorld && (
        <div className="space-y-3">
          {/* Side-by-side Ideal vs Real-World Delta Table */}
          <div className="rounded border border-[#1e293b] bg-[#0b101b] overflow-hidden">
            <div className="px-2.5 py-1.5 bg-[#121a2a] border-b border-[#1e293b] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-300">
              <span>Ideal vs Real-World Delta</span>
              <span className="text-amber-300 normal-case font-normal">
                Losses: battery.internalResistance · capacitor.esr · inductor.dcResistance · AWG22 wire R
              </span>
            </div>
            <div className="overflow-auto max-h-56">
              <table className="w-full text-[11px] font-mono">
                <thead className="text-[10px] text-slate-400 border-b border-[#1e293b] bg-[#0f1623]">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left font-medium">Element</th>
                    <th className="py-1.5 px-2 text-right font-medium">Ideal I</th>
                    <th className="py-1.5 px-2 text-right font-medium">Real I</th>
                    <th className="py-1.5 px-2 text-right font-medium">ΔI</th>
                    <th className="py-1.5 px-2 text-right font-medium">Ideal P</th>
                    <th className="py-1.5 px-2 text-right font-medium">Real P</th>
                    <th className="py-1.5 px-2.5 text-left font-medium">Parasitic Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e293b]/60">
                  {diffRows.map((row) => (
                    <tr key={row.id} className={row.lossSource ? 'bg-amber-500/[0.04]' : 'hover:bg-white/[0.02]'}>
                      <td className="py-1 px-2.5 text-cyan-300">{row.id}</td>
                      <td className="py-1 px-2 text-right text-slate-300 tabular-nums">{formatSolveValue(row.ib?.current_n1_to_n2, 'A')}</td>
                      <td className="py-1 px-2 text-right text-slate-100 tabular-nums">{formatSolveValue(row.rb?.current_n1_to_n2, 'A')}</td>
                      <td className={`py-1 px-2 text-right tabular-nums ${row.dCurrentMa !== null && Math.abs(row.dCurrentMa) > 1e-4 ? 'text-amber-300' : 'text-slate-500'}`}>
                        {row.dCurrentMa !== null ? `${row.dCurrentMa >= 0 ? '+' : ''}${row.dCurrentMa.toFixed(4)} mA` : '—'}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-300 tabular-nums">{formatSolveValue(row.ib?.power_w, 'W')}</td>
                      <td className="py-1 px-2 text-right text-slate-100 tabular-nums">{formatSolveValue(row.rb?.power_w, 'W')}</td>
                      <td className="py-1 px-2.5 text-amber-300/90 text-[10px]">{row.lossSource || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <MnaResultView title="Ideal Model" result={result.ideal} />
            <MnaResultView title="Real-World Model" result={result.realWorld} />
          </div>
        </div>
      )}

      {/* Results: MNA (Student & Pro) */}
      {explainLevel !== 'kids' && result && analysis === 'mna' && <MnaResultView result={result} />}

      {/* Results: Thevenin / Norton / MPT (Pro Mode) */}
      {explainLevel === 'pro' && result && analysis === 'thevenin' && (
        result.valid ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-[#0b101b] border border-[#1e293b]">
                <div className="text-[10px] text-slate-400">Open-circuit V_th</div>
                <div className="text-cyan-300 font-bold">{formatSolveValue(result.v_th, 'V')}</div>
              </div>
              <div className="p-2 rounded bg-[#0b101b] border border-[#1e293b]">
                <div className="text-[10px] text-slate-400">Z_th</div>
                <div className="text-sky-300 font-bold">{formatSolveValue(result.z_th, 'Ω')}</div>
              </div>
              <div className="p-2 rounded bg-[#0b101b] border border-[#1e293b]">
                <div className="text-[10px] text-slate-400">I_Norton</div>
                <div className="text-emerald-300 font-bold">
                  {result.i_norton == null && numericMag(result.z_th) === 0
                    ? 'Undefined (ideal short)'
                    : formatSolveValue(result.i_norton ?? undefined, 'A')}
                </div>
              </div>
              <div className="p-2 rounded bg-[#0b101b] border border-[#1e293b]">
                <div className="text-[10px] text-slate-400">Z_load (MPT)</div>
                <div className="text-purple-300 font-bold">{formatSolveValue(result.z_load_mpt, 'Ω')}</div>
              </div>
              <div className="p-2 rounded bg-[#0b101b] border border-[#1e293b]">
                <div className="text-[10px] text-slate-400">P_max</div>
                <div className="text-amber-300 font-bold">
                  {result.p_max_w !== null && result.p_max_w !== undefined ? formatSolveValue(result.p_max_w, 'W') : 'N/A'}
                </div>
              </div>
            </div>
            <div className="text-[10px] text-slate-400">
              V_th is the open-circuit voltage between the selected nodes. Node voltages below are measured relative to GND.
            </div>
            <MnaResultView title="Circuit operating point" result={result} />
          </div>
        ) : (
          <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">{describeSolveError(result.error || 'Solver returned invalid result')}</div>
        )
      )}

      {/* Results: Superposition (Pro Mode) */}
      {explainLevel === 'pro' && result && analysis === 'superposition' && (
        <div className="space-y-2.5">
          {result.valid && result.contributions && result.contributions.length > 0 && (
            <div className="rounded border border-[#1e293b] bg-[#0b101b] overflow-hidden">
              <div className="px-2.5 py-1 bg-[#121a2a] border-b border-[#1e293b] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Source Contributions ({result.contributions.length})
              </div>
              <div className="divide-y divide-[#1e293b]/60 max-h-36 overflow-auto text-[11px] font-mono">
                {result.contributions.map((c) => (
                  <div key={c.active_source} className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-cyan-300 font-bold">{c.active_source}</span>
                    <span className="text-slate-300">
                      {Object.entries(c.nodeVoltages || {})
                        .filter(([n]) => n !== '0')
                        .map(([n, v]) => `${n}=${formatSolveValue(v, 'V')}`)
                        .join(' · ') || '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {result.total && <MnaResultView title="Superposed Total" result={result.total} />}
        </div>
      )}

      {/* Results: Digital Logic */}
      {result && analysis === 'logic' && (
        result.valid ? (
          <div className="rounded border border-[#1e293b] bg-[#0b101b] p-2.5 space-y-1.5 text-[11px] font-mono">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Evaluated Values</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(result.values || {}).map(([k, v]) => (
                <span key={k} className={`px-2 py-0.5 rounded border ${v ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
                  {k} = {v}
                </span>
              ))}
            </div>
            {result.truth_table && result.truth_table.length > 0 && (
              <div className="overflow-x-auto pt-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pb-1.5">Truth Table</div>
                <table className="min-w-full text-[10px] border-collapse">
                  <thead>
                    <tr className="text-slate-400 border-b border-[#26344d]">
                      {Object.keys(result.truth_table[0].inputs).map((name) => (
                        <th key={`input-${name}`} className="px-2 py-1 text-center font-semibold">{name}</th>
                      ))}
                      {Object.keys(result.truth_table[0].outputs).map((name) => (
                        <th key={`output-${name}`} className="px-2 py-1 text-center font-semibold text-cyan-300">{name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.truth_table.map((row, index) => (
                      <tr key={index} className="border-b border-[#1e293b]/60">
                        {Object.values(row.inputs).map((value, cell) => (
                          <td key={`input-${cell}`} className="px-2 py-1 text-center text-slate-200">{value}</td>
                        ))}
                        {Object.values(row.outputs).map((value, cell) => (
                          <td key={`output-${cell}`} className="px-2 py-1 text-center font-bold text-emerald-300">{value}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">{result.error}</div>
        )
      )}

      {/* Node Voltages overview (always visible for every analog analysis mode) */}
      {result && result.nodeVoltages && Object.keys(result.nodeVoltages).length > 0 && analysis === 'thevenin' && (
        <div className="rounded-lg border border-[#1e293b] bg-[#0b101b] p-3 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Circuit Nodes (Reference: 0 = GND)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(result.nodeVoltages).map(([node, v]) => (
              <span
                key={node}
                className={`px-2 py-1 rounded-md border font-mono text-[11px] tabular-nums ${
                  node === '0'
                    ? 'bg-slate-800/80 border-slate-700 text-slate-300'
                    : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
                }`}
              >
                <span className="font-bold">{node === '0' ? '0 (GND)' : node}</span>
                <span className="text-slate-400 mx-1">=</span>
                <span>{formatSolveValue(v, 'V')}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Deterministic "Fix the Circuit" Fault Challenges */}
      {showChallenges && (
        <div className="space-y-2.5" data-testid="fault-challenges-panel">
          {challengeStatus && (
            <div
              className={`rounded-md border px-3 py-2 text-[12px] flex items-center gap-2 font-sans ${
                challengeStatus.fixed
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/45 bg-rose-500/10 text-rose-200'
              }`}
            >
              {challengeStatus.fixed ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{challengeStatus.message}</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {FAULT_CHALLENGE_PRESETS.map((preset) => {
              const selected = activeChallengeId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`rounded-lg border p-2.5 space-y-2 ${
                    selected ? 'border-amber-400/60 bg-amber-500/[0.06]' : 'border-[#1e293b] bg-[#0b101b]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-white">{preset.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-mono uppercase text-amber-300">
                      {preset.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">{preset.symptom}</p>
                  <p className="text-[10.5px] text-cyan-300/90 leading-snug">Hint: {preset.hint}</p>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => runChallenge(preset, false)}
                      className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-[10.5px] font-semibold cursor-pointer"
                    >
                      Run Broken
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => runChallenge(preset, true)}
                      className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10.5px] font-semibold cursor-pointer"
                    >
                      Apply Fix &amp; Solve
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Deterministic Equation Storyboard Player (synced to Explain Level) */}
      {result?.storyboard && result.storyboard.length > 0 && (
        <StoryboardPlayer
          scenes={result.storyboard}
          solverResult={result}
          steps={result.steps}
          externalLevel={explainLevel}
          onLevelChange={handleExplainLevelChange}
        />
      )}

      {/* Step-by-step derivation cards (Pro Mode) */}
      {explainLevel === 'pro' && result?.steps && result.steps.length > 0 && (
        <div className="rounded-lg border border-[#1e293b] bg-[#0b101b] p-3 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Step-by-Step Derivation</div>
          <ol className="space-y-1.5">
            {result.steps.map((step, i) => {
              const cleaned = step.replace(/^\s*\d+\.\s*/, '');
              return (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-md bg-[#0f1623] border border-[#1e293b]/80 px-2.5 py-2 text-[11.5px] leading-relaxed text-slate-200"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 border border-cyan-400/40 font-mono text-[10px] font-bold text-cyan-300">
                    {i + 1}
                  </span>
                  <span className="font-mono text-[11px] whitespace-pre-wrap break-words min-w-0 flex-1">{cleaned}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Warnings */}
      {visibleWarnings.length > 0 && (
        <div className="rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200 space-y-0.5">
          {visibleWarnings.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {/* Optional AI Tutor (Collapsed by default so zero-AI learning stays primary) */}
      {result && (
        <details className="rounded-lg border border-indigo-500/30 bg-[#0b101b] px-3 py-2" data-testid="ai-tutor-section">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-semibold text-indigo-300 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Ask AI Tutor (Optional)
            </span>
            <span className="text-[10px] font-normal text-slate-500">Click to expand</span>
          </summary>
          <div className="pt-3 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={studentQuestion}
              onChange={(e) => setStudentQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !explainLoading) {
                  handleExplain();
                }
              }}
              placeholder="Ask a question about this result..."
              className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[#0f1319] border border-[#1e293b] text-slate-200 text-[12px] font-sans placeholder:text-slate-500 focus:outline-none focus:border-indigo-400/70"
            />
            <button
              type="button"
              onClick={handleExplain}
              disabled={explainLoading}
              data-testid="explain-circuit-btn"
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
            >
              {explainLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{explainLoading ? 'Explaining...' : 'Explain This Circuit'}</span>
            </button>
          </div>

          {explainError && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11.5px] text-amber-200 flex items-start gap-2 font-sans">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>{explainError}</span>
            </div>
          )}

          {explainResult && (
            <div className="space-y-2.5 border-t border-[#1e293b] pt-3 font-sans">
              {explainResult.notice && (
                <div className={`rounded border p-2 text-[11px] flex items-start gap-2 ${
                  explainResult.rateLimited
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
                }`}>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{explainResult.notice}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
                <span className="font-bold text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Tutor Explanation
                </span>
                <div className="flex items-center gap-1.5">
                  {explainResult.cached && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono">
                      cached
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-mono">
                    {explainResult.provider}
                  </span>
                  {typeof explainResult.remainingDailyCalls === 'number' && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono normal-case">
                      {explainResult.remainingDailyCalls} left/day
                    </span>
                  )}
                </div>
              </div>
              <p className="text-[13px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                {explainResult.explanation}
              </p>
              {explainResult.keyTakeaways && explainResult.keyTakeaways.length > 0 && (
                <div className="rounded-md bg-[#0f1623] border border-[#1e293b] p-3 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">Key Takeaways</div>
                  <ul className="list-disc list-inside space-y-1 text-[12px] text-slate-300">
                    {explainResult.keyTakeaways.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          </div>
        </details>
      )}
    </div>
  );
};
