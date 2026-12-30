import React, { useMemo, useState } from 'react';
import { Play, AlertCircle, CheckCircle2, Loader2, GitCompare, Zap, Waves, Layers, Binary, Sparkles } from 'lucide-react';
import { ProjectSerializer } from '../../editor/workspace/ProjectSerializer';
import { buildCanonicalNetlist } from '../../electronics/simulation/canonicalNetlistBuilder';
import {
  EngineeringAPI,
  ExplainCircuitResponse,
  SolveCircuitAnalysis,
  SolveCircuitResponse,
  SolveMnaResult,
  SolveValue,
} from '../../core/kernel/EngineeringAPI';

interface SolveAndLearnPanelProps {
  readonly workspace?: any;
}

const ANALYSIS_OPTIONS: Array<{
  id: SolveCircuitAnalysis;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'diff', label: 'Ideal vs Real-World Diff', shortLabel: 'Diff', icon: GitCompare },
  { id: 'mna', label: 'Circuit voltages, currents, and power', shortLabel: 'Voltages', icon: Waves },
  { id: 'thevenin', label: 'Thevenin / Norton / MPT', shortLabel: 'Thevenin', icon: Zap },
  { id: 'superposition', label: 'Superposition', shortLabel: 'Superposition', icon: Layers },
  { id: 'logic', label: 'Digital Logic', shortLabel: 'Logic', icon: Binary },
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
                    <td className="py-1 px-2 text-right text-cyan-200 tabular-nums">{formatSolveValue(b.v_drop, 'V')}</td>
                    <td className="py-1 px-2 text-right text-slate-200 tabular-nums">{formatSolveValue(b.current_n1_to_n2, 'A')}</td>
                    <td className="py-1 px-2.5 text-right text-amber-300 tabular-nums">{formatSolveValue(b.power_w, 'W')}</td>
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
  const [portA, setPortA] = useState<string>('N001');
  const [portB, setPortB] = useState<string>('0');
  const [includeRealWorld, setIncludeRealWorld] = useState<boolean>(false);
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

  const handleSolve = async () => {
    setError(null);
    setExplainError(null);
    setExplainResult(null);
    setLoading(true);
    try {
      if (analysis === 'logic') {
        const gates = JSON.parse(gatesJson);
        const inputs = JSON.parse(inputsJson);
        setLastProjectData(undefined);
        const res = await api.solveCircuit({ analysis: 'logic', gates, inputs });
        setResult(res);
      } else {
        if (!workspace) {
          throw new Error('No active circuit workspace available to serialize.');
        }
        const serialized = ProjectSerializer.serialize(workspace);
        const projectData = normalizeSolverProjectPins(JSON.parse(serialized));
        const canonicalNetlist = buildCanonicalNetlist(workspace);
        setLastProjectData(projectData);
        const parsedFreq = Math.max(0, Number.parseFloat(freqHz) || 0);
        const res = await api.solveCircuit({
          netlist: {
            components: canonicalNetlist.components,
            wires: canonicalNetlist.wires,
          },
          project: projectData,
          analysis,
          freq_hz: parsedFreq,
          port: [portA.trim() || 'N001', portB.trim() || '0'],
          include_real_world: includeRealWorld,
        });
        setResult(res);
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
      const userApiKey =
        typeof window !== 'undefined'
          ? (window.localStorage.getItem('ssvisionlab_user_llm_key') || '').trim()
          : '';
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
    <div className="w-full min-w-0 space-y-3 text-slate-200" data-testid="solve-and-learn-panel">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center gap-2 bg-[#0b101b] border border-[#1e293b] rounded-lg p-2">
        <div className="flex flex-wrap items-center gap-1">
          {ANALYSIS_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = analysis === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setAnalysis(opt.id);
                  setError(null);
                  setResult(null);
                  setExplainError(null);
                  setExplainResult(null);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#121a2a] border-[#1e293b] text-slate-400 hover:text-slate-200 hover:border-slate-600'
                }`}
                title={opt.label}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {analysis !== 'logic' && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Freq (Hz)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={freqHz}
                onChange={(e) => setFreqHz(e.target.value)}
                className="w-20 px-2 py-0.5 rounded bg-[#0f1319] border border-[#1e293b] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500/60"
                placeholder="0 = DC"
              />
            </label>
          )}

          {analysis === 'thevenin' && (
            <>
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <span>A</span>
                <input
                  type="text"
                  value={portA}
                  onChange={(e) => setPortA(e.target.value)}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#0f1319] border border-[#1e293b] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500/60"
                />
              </label>
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <span>B</span>
                <input
                  type="text"
                  value={portB}
                  onChange={(e) => setPortB(e.target.value)}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#0f1319] border border-[#1e293b] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500/60"
                />
              </label>
            </>
          )}

          {(analysis === 'mna' || analysis === 'thevenin' || analysis === 'superposition') && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeRealWorld}
                onChange={(e) => setIncludeRealWorld(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Real-World</span>
            </label>
          )}

          <button
            type="button"
            onClick={handleSolve}
            disabled={loading}
            data-testid="solve-circuit-run-btn"
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 text-white text-[11px] font-semibold transition-colors cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{loading ? 'Solving...' : 'Solve'}</span>
          </button>
        </div>
      </div>

      {/* Logic Inputs Editor */}
      {analysis === 'logic' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Gates (JSON)</div>
            <textarea
              value={gatesJson}
              onChange={(e) => setGatesJson(e.target.value)}
              rows={5}
              className="w-full p-2 rounded bg-[#0b101b] border border-[#1e293b] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500/60"
            />
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Inputs (JSON)</div>
            <textarea
              value={inputsJson}
              onChange={(e) => setInputsJson(e.target.value)}
              rows={5}
              className="w-full p-2 rounded bg-[#0b101b] border border-[#1e293b] text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500/60"
            />
          </div>
        </div>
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
          {analysis === 'mna'
            ? <>Click <span className="text-cyan-400 font-semibold not-italic">Solve</span> to calculate node voltages relative to GND, plus each component&apos;s voltage drop, current, and power.</>
            : <>Choose an analysis, then click <span className="text-cyan-400 font-semibold not-italic">Solve</span> to calculate the circuit.</>}
        </div>
      )}

      {/* Results: Ideal vs Real-World Diff */}
      {result && analysis === 'diff' && result.ideal && result.realWorld && (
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

      {/* Results: MNA */}
      {result && analysis === 'mna' && <MnaResultView result={result} />}

      {/* Results: Thevenin / Norton / MPT */}
      {result && analysis === 'thevenin' && (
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
                <div className="text-emerald-300 font-bold">{formatSolveValue(result.i_norton, 'A')}</div>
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

      {/* Results: Superposition */}
      {result && analysis === 'superposition' && (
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
          </div>
        ) : (
          <div className="rounded border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">{result.error}</div>
        )
      )}

      {/* Step-by-step derivation strings */}
      {result?.steps && result.steps.length > 0 && (
        <div className="rounded border border-[#1e293b] bg-[#0b101b] p-2.5 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Step-by-Step Derivation</div>
          <ol className="space-y-1 text-[11px] font-mono text-slate-300">
            {result.steps.map((step, i) => (
              <li key={i} className="leading-relaxed">{step}</li>
            ))}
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

      {/* AI Tutor: Explain This Circuit */}
      {result && (
        <div className="rounded-lg border border-cyan-500/30 bg-[#0b101b] p-2.5 space-y-2.5" data-testid="ai-tutor-section">
          <div className="flex flex-wrap items-center gap-2">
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
              className="flex-1 min-w-[200px] px-2.5 py-1 rounded bg-[#0f1319] border border-[#1e293b] text-slate-200 text-[11px] font-sans placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
            />
            <button
              type="button"
              onClick={handleExplain}
              disabled={explainLoading}
              data-testid="explain-circuit-btn"
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
            >
              {explainLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{explainLoading ? 'Explaining...' : 'Explain This Circuit'}</span>
            </button>
          </div>

          {explainError && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200 flex items-start gap-2 font-sans">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
              <span>{explainError}</span>
            </div>
          )}

          {explainResult && (
            <div className="space-y-2 border-t border-[#1e293b] pt-2.5 font-sans">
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
                <span className="font-bold text-indigo-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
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
              <p className="text-[12px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                {explainResult.explanation}
              </p>
              {explainResult.keyTakeaways && explainResult.keyTakeaways.length > 0 && (
                <div className="rounded bg-[#0f1623] border border-[#1e293b] p-2 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">Key Takeaways</div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-300">
                    {explainResult.keyTakeaways.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
