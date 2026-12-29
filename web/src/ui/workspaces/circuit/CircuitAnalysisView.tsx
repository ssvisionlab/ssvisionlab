import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  FileCode2,
  GitBranch,
  LineChart,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import type { Workspace } from '../../../editor/workspace/Workspace';
import { BottomConsole } from '../../panels/BottomConsole';
import type { ProjectOperationState } from '../../components/OperationProgressBar';
import type { TopBarActivity } from '../fpga/topBarProgress';
import { downloadProjectBlob, sanitizeProjectFilename } from '../../../core/utils/projectFileTransfer';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import {
  buildAnalysisCsv,
  buildChartSvg,
  computeDcOperatingPoint,
  generateSpiceNetlist,
  runAcFrequencySweep,
  runDcSupplySweep,
  runTransientSweep,
  type AcFrequencySweepResult,
  type DcSweepPoint,
  type TransientPoint,
  type TransientWaveformMode,
} from '../../../electronics/simulation/circuitAnalysisEngine';
import {
  formatDrcReportText,
  runFullDrcAudit,
  type DrcReport,
} from '../../../electronics/electrical/drcEngine';

interface CircuitAnalysisViewProps {
  workspace: Workspace;
  projectName: string;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  updateTrigger: number;
  onActivityChange?: (activity: TopBarActivity | null) => void;
}

type AnalysisTab = 'graphs' | 'drc' | 'netlist';
type GraphMode = 'dc_sweep' | 'transient' | 'ac_bode';

interface BackendToolStatus {
  state: 'idle' | 'checking' | 'online' | 'offline';
  tools: Record<string, boolean>;
  checkedAt?: string;
  note?: string;
}

export const CircuitAnalysisView: React.FC<CircuitAnalysisViewProps> = ({
  workspace,
  projectName,
  isSimulating,
  onToggleSimulation: _onToggleSimulation,
  updateTrigger,
  onActivityChange,
}) => {
  const [activeTab, setActiveTab] = useState<AnalysisTab>('graphs');
  const [graphMode, setGraphMode] = useState<GraphMode>('dc_sweep');
  const [showConsole, setShowConsole] = useState(false);

  // Sweep controls
  const [dcStartV, setDcStartV] = useState<number>(0);
  const [dcEndV, setDcEndV] = useState<number>(12);
  const [dcSteps, setDcSteps] = useState<number>(25);

  const [tranDurationMs, setTranDurationMs] = useState<number>(50);
  const [tranWaveform, setTranWaveform] = useState<TransientWaveformMode>('step');

  const [acStartHz, setAcStartHz] = useState<number>(1);
  const [acEndHz, setAcEndHz] = useState<number>(100000);

  const [forceCloseSwitches, setForceCloseSwitches] = useState<boolean>(true);
  const [showPowerTrace, setShowPowerTrace] = useState<boolean>(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // DRC filtering & progress
  const [drcFilter, setDrcFilter] = useState<'all' | 'ERROR' | 'WARNING' | 'passed'>('all');
  const [progress, setProgress] = useState<ProjectOperationState | null>(null);
  const [copiedSpice, setCopiedSpice] = useState(false);
  const analysisTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (analysisTimerRef.current !== null) {
        window.clearTimeout(analysisTimerRef.current);
      }
    };
  }, []);

  const [backendStatus, setBackendStatus] = useState<BackendToolStatus>({
    state: 'idle',
    tools: {},
  });

  const { components, wires } = useMemo(() => {
    const comps = workspace.componentManager.getAllComponents();
    const wList = workspace.wireManager ? workspace.wireManager.getWires() : [];
    return { components: comps, wires: wList };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, updateTrigger]);

  // Synchronous computed baselines (update cleanly as schematic edits occur)
  const opPoint = useMemo(
    () => computeDcOperatingPoint(components, wires, forceCloseSwitches),
    [components, wires, forceCloseSwitches]
  );

  const [dcSweepData, setDcSweepData] = useState<DcSweepPoint[]>(() =>
    runDcSupplySweep(components, wires, dcStartV, dcEndV, dcSteps, forceCloseSwitches)
  );
  const [tranData, setTranData] = useState<TransientPoint[]>(() =>
    runTransientSweep(components, wires, tranDurationMs, 64, tranWaveform, forceCloseSwitches)
  );
  const [acResult, setAcResult] = useState<AcFrequencySweepResult>(() =>
    runAcFrequencySweep(components, wires, acStartHz, acEndHz, 10)
  );
  const [drcReport, setDrcReport] = useState<DrcReport>(() =>
    runFullDrcAudit(components, wires)
  );

  const spiceNetlist = useMemo(
    () => generateSpiceNetlist(components, wires, projectName),
    [components, wires, projectName]
  );

  // Keep results synced whenever schematic or sweep parameters change
  useEffect(() => {
    setDcSweepData(runDcSupplySweep(components, wires, dcStartV, dcEndV, dcSteps, forceCloseSwitches));
    setTranData(runTransientSweep(components, wires, tranDurationMs, 64, tranWaveform, forceCloseSwitches));
    setAcResult(runAcFrequencySweep(components, wires, acStartHz, acEndHz, 10));
    setDrcReport(runFullDrcAudit(components, wires));
    setHoverIdx(null);
  }, [
    components,
    wires,
    dcStartV,
    dcEndV,
    dcSteps,
    tranDurationMs,
    tranWaveform,
    acStartHz,
    acEndHz,
    forceCloseSwitches,
  ]);

  const probeBackendTools = useCallback(async (withProgress = false) => {
    setBackendStatus((prev) => ({ ...prev, state: 'checking', note: 'Probing backend toolchain...' }));
    if (withProgress) {
      setProgress({
        status: 'running',
        label: 'Checking Backend Toolchain',
        detail: 'Querying /api/v1/tools on engineering backend...',
        progress: 45,
      });
    }
    try {
      const kernel = EngineeringKernel.getInstance();
      const tools = await kernel.systemService.getTools();
      const normalizedTools: Record<string, boolean> = {};
      if (tools && typeof tools === 'object') {
        for (const [k, v] of Object.entries(tools)) {
          normalizedTools[k] = Boolean(v);
        }
      }
      setBackendStatus({
        state: 'online',
        tools: normalizedTools,
        checkedAt: new Date().toLocaleTimeString(),
        note: 'Backend reachable (Verilog/HDL synthesis + PnR active; Analog MNA/SPICE runs locally).',
      });
      if (withProgress) {
        setProgress({
          status: 'success',
          label: 'Backend Connected',
          detail: 'Live toolchain status refreshed.',
          progress: 100,
        });
      }
    } catch {
      setBackendStatus({
        state: 'offline',
        tools: {},
        checkedAt: new Date().toLocaleTimeString(),
        note: 'Backend unreachable or sleeping — local browser MNA solver, graphs & DRC continue at full capability.',
      });
      if (withProgress) {
        setProgress({
          status: 'success',
          label: 'Using Local Solver',
          detail: 'Backend unavailable; local MNA analysis & DRC are ready.',
          progress: 100,
        });
      }
    }
  }, []);

  useEffect(() => {
    void probeBackendTools(false);
  }, [probeBackendTools]);

  useEffect(() => {
    if (!onActivityChange) return;
    if (!progress || progress.status === 'idle') {
      onActivityChange(null);
      return;
    }
    onActivityChange({
      status: progress.status,
      label: progress.label,
      detail: progress.detail,
      progress: progress.progress,
      indeterminate: progress.status === 'running' && progress.progress <= 0,
      source: 'circuit',
    });
  }, [progress, onActivityChange]);

  useEffect(() => {
    return () => {
      onActivityChange?.(null);
    };
  }, [onActivityChange]);

  useEffect(() => {
    if (!progress || progress.status !== 'success') return;
    const t = window.setTimeout(() => setProgress(null), 2600);
    return () => window.clearTimeout(t);
  }, [progress]);

  const handleRunActiveTask = useCallback(() => {
    if (analysisTimerRef.current !== null || progress?.status === 'running') return;
    setProgress({
      status: 'running',
      label: activeTab === 'drc' ? 'Running DRC & ERC Audit' : 'Computing Circuit Analysis',
      detail: 'Evaluating circuit matrix, thermal margins & waveforms...',
      progress: 40,
    });

    analysisTimerRef.current = window.setTimeout(() => {
      analysisTimerRef.current = null;
      try {
        if (activeTab === 'graphs') {
          setDcSweepData(runDcSupplySweep(components, wires, dcStartV, dcEndV, dcSteps, forceCloseSwitches));
          setTranData(runTransientSweep(components, wires, tranDurationMs, 64, tranWaveform, forceCloseSwitches));
          setAcResult(runAcFrequencySweep(components, wires, acStartHz, acEndHz, 10));
          setHoverIdx(null);
        } else if (activeTab === 'drc') {
          setDrcReport(runFullDrcAudit(components, wires));
        }
        setProgress({
          status: 'success',
          label: activeTab === 'drc' ? 'DRC Audit Complete' : 'Analysis Updated',
          detail:
            activeTab === 'drc'
              ? drcReport.summaryText
              : `Solved ${components.length} components & ${wires.length} wires.`,
          progress: 100,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setProgress({
          status: 'error',
          label: 'Analysis Failed',
          detail: message,
          progress: 100,
        });
      }
    }, 120);
  }, [
    progress?.status,
    activeTab,
    components,
    wires,
    dcStartV,
    dcEndV,
    dcSteps,
    tranDurationMs,
    tranWaveform,
    acStartHz,
    acEndHz,
    forceCloseSwitches,
    drcReport.summaryText,
  ]);

  // Build normalized chart data for current GraphMode
  const chartSpec = useMemo(() => {
    if (graphMode === 'dc_sweep') {
      const pts = dcSweepData.map((p) => ({
        x: p.voltageV,
        y1: p.currentMa,
        y2: p.powerMw,
        raw: p,
      }));
      return {
        title: `DC Supply Sweep (${dcStartV}V – ${dcEndV}V)`,
        xLabel: 'Supply Voltage (V)',
        y1Label: 'Current (mA)',
        y2Label: 'Power (mW)',
        y1Color: '#22d3ee',
        y2Color: '#f59e0b',
        isLogX: false,
        pts,
      };
    }
    if (graphMode === 'transient') {
      const pts = tranData.map((p) => ({
        x: p.timeMs,
        y1: p.sourceV,
        y2: p.responseV,
        raw: p,
      }));
      return {
        title: `Transient Response (${tranWaveform.toUpperCase()}, 0–${tranDurationMs} ms)`,
        xLabel: 'Time (ms)',
        y1Label: 'Source (V)',
        y2Label: 'Node Response (V)',
        y1Color: '#38bdf8',
        y2Color: '#34d399',
        isLogX: false,
        pts,
      };
    }
    const pts = acResult.points.map((p) => ({
      x: Math.log10(Math.max(0.1, p.frequencyHz)),
      y1: p.magnitudeDb,
      y2: p.phaseDeg,
      raw: p,
    }));
    return {
      title: `AC Bode Response (${acResult.topologyLabel})`,
      xLabel: 'Frequency (Hz, log10)',
      y1Label: 'Magnitude (dB)',
      y2Label: 'Phase (deg)',
      y1Color: '#818cf8',
      y2Color: '#fb7185',
      isLogX: true,
      pts,
    };
  }, [graphMode, dcSweepData, dcStartV, dcEndV, tranData, tranWaveform, tranDurationMs, acResult]);

  // SVG plot geometry
  const svgW = 760;
  const svgH = 300;
  const padL = 56;
  const padR = 56;
  const padT = 22;
  const padB = 36;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const plotMetrics = useMemo(() => {
    const pts = chartSpec.pts;
    if (pts.length === 0) {
      return {
        minX: 0,
        maxX: 1,
        minY1: 0,
        maxY1: 1,
        minY2: 0,
        maxY2: 1,
        coords1: '',
        coords2: '',
      };
    }
    const xs = pts.map((p) => p.x);
    const y1s = pts.map((p) => p.y1);
    const y2s = pts.map((p) => p.y2);

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const spanX = Math.max(1e-9, maxX - minX);

    let minY1 = Math.min(...y1s);
    let maxY1 = Math.max(...y1s);
    if (Math.abs(maxY1 - minY1) < 1e-6) {
      minY1 -= 1;
      maxY1 += 1;
    }

    let minY2 = Math.min(...y2s);
    let maxY2 = Math.max(...y2s);
    if (graphMode === 'transient') {
      minY1 = Math.min(minY1, minY2);
      maxY1 = Math.max(maxY1, maxY2);
      minY2 = minY1;
      maxY2 = maxY1;
    } else if (Math.abs(maxY2 - minY2) < 1e-6) {
      minY2 -= 1;
      maxY2 += 1;
    }

    const spanY1 = Math.max(1e-9, maxY1 - minY1);
    const spanY2 = Math.max(1e-9, maxY2 - minY2);

    const mapX = (x: number) => padL + ((x - minX) / spanX) * plotW;
    const mapY1 = (y: number) => padT + plotH - ((y - minY1) / spanY1) * plotH;
    const mapY2 = (y: number) => padT + plotH - ((y - minY2) / spanY2) * plotH;

    const coords1 = pts.map((p) => `${mapX(p.x).toFixed(1)},${mapY1(p.y1).toFixed(1)}`).join(' ');
    const coords2 = pts.map((p) => `${mapX(p.x).toFixed(1)},${mapY2(p.y2).toFixed(1)}`).join(' ');

    return { minX, maxX, minY1, maxY1, minY2, maxY2, coords1, coords2 };
  }, [chartSpec.pts, graphMode, plotW, plotH]);

  const handleDownloadCsv = async () => {
    const safeName = sanitizeProjectFilename(projectName, 'csv').replace(/\.csv$/, '');
    let csv = '';
    const suffix = graphMode;
    if (graphMode === 'dc_sweep') {
      csv = buildAnalysisCsv(
        ['Supply_V', 'Current_mA', 'Power_mW', 'LoopState', 'Faults'],
        dcSweepData.map((p) => [p.voltageV, p.currentMa, p.powerMw, p.loopState, p.activeFaults])
      );
    } else if (graphMode === 'transient') {
      csv = buildAnalysisCsv(
        ['Time_ms', 'Source_V', 'Response_V', 'LoadCurrent_mA', 'Power_mW'],
        tranData.map((p) => [p.timeMs, p.sourceV, p.responseV, p.loadCurrentMa, p.powerMw])
      );
    } else {
      csv = buildAnalysisCsv(
        ['Frequency_Hz', 'Magnitude_dB', 'Gain_Linear', 'Phase_deg', 'Impedance_Ohm'],
        acResult.points.map((p) => [p.frequencyHz, p.magnitudeDb, p.gainLinear, p.phaseDeg, p.impedanceOhm])
      );
    }
    const file = `${safeName}_${suffix}.csv`;
    try {
      await downloadProjectBlob(file, csv, 'text/csv;charset=utf-8');
      setProgress({
        status: 'success',
        action: 'export',
        label: 'CSV Exported',
        detail: `${file} downloaded.`,
        progress: 100,
      });
    } catch {
      setProgress({
        status: 'error',
        action: 'export',
        label: 'Export Failed',
        detail: 'Browser blocked CSV download.',
        progress: 100,
      });
    }
  };

  const handleDownloadSvg = async () => {
    const safeName = sanitizeProjectFilename(projectName, 'svg').replace(/\.svg$/, '');
    const svg = buildChartSvg({
      title: `${projectName} — ${chartSpec.title}`,
      xLabel: chartSpec.xLabel,
      yLabel: chartSpec.y1Label,
      series: [
        {
          name: chartSpec.y1Label,
          color: chartSpec.y1Color,
          points: chartSpec.pts.map((p) => ({ x: p.x, y: p.y1 })),
        },
        ...(showPowerTrace
          ? [
              {
                name: chartSpec.y2Label,
                color: chartSpec.y2Color,
                points: chartSpec.pts.map((p) => ({ x: p.x, y: p.y2 })),
              },
            ]
          : []),
      ],
    });
    const file = `${safeName}_${graphMode}.svg`;
    try {
      await downloadProjectBlob(file, svg, 'image/svg+xml;charset=utf-8');
      setProgress({
        status: 'success',
        action: 'export',
        label: 'SVG Graph Downloaded',
        detail: `${file} saved.`,
        progress: 100,
      });
    } catch {
      setProgress({
        status: 'error',
        action: 'export',
        label: 'Download Failed',
        detail: 'Browser blocked SVG download.',
        progress: 100,
      });
    }
  };

  const handleDownloadSpice = async () => {
    const file = sanitizeProjectFilename(projectName, 'cir');
    try {
      await downloadProjectBlob(file, spiceNetlist, 'text/plain;charset=utf-8');
      setProgress({
        status: 'success',
        action: 'export',
        label: 'SPICE Netlist Downloaded',
        detail: `${file} ready for ngspice / KiCad / LTspice.`,
        progress: 100,
      });
    } catch {
      setProgress({
        status: 'error',
        action: 'export',
        label: 'Download Failed',
        detail: 'Could not save .cir netlist.',
        progress: 100,
      });
    }
  };

  const handleCopySpice = async () => {
    try {
      await navigator.clipboard.writeText(spiceNetlist);
      setCopiedSpice(true);
      window.setTimeout(() => setCopiedSpice(false), 1800);
    } catch {
      // fallback ignore
    }
  };

  const handleDownloadDrc = async (format: 'txt' | 'json') => {
    const safeName = sanitizeProjectFilename(projectName, format).replace(new RegExp(`\\.${format}$`), '');
    const content =
      format === 'txt'
        ? formatDrcReportText(drcReport, projectName)
        : JSON.stringify(drcReport, null, 2);
    const mime = format === 'txt' ? 'text/plain;charset=utf-8' : 'application/json';
    const file = `${safeName}_drc.${format}`;
    try {
      await downloadProjectBlob(file, content, mime);
      setProgress({
        status: 'success',
        action: 'export',
        label: `DRC Report (.${format}) Saved`,
        detail: `${file} downloaded.`,
        progress: 100,
      });
    } catch {
      setProgress({
        status: 'error',
        action: 'export',
        label: 'Download Failed',
        detail: 'Browser blocked DRC download.',
        progress: 100,
      });
    }
  };

  const activeHoverPoint =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < chartSpec.pts.length
      ? chartSpec.pts[hoverIdx]
      : null;

  const filteredDrcViolations = useMemo(() => {
    if (drcFilter === 'all') return drcReport.violations;
    if (drcFilter === 'passed') return [];
    return drcReport.violations.filter((v) => v.severity === drcFilter);
  }, [drcFilter, drcReport.violations]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#060a13] text-slate-200 min-h-0">
      <div className="p-4 sm:p-6 flex flex-col gap-4 overflow-y-auto flex-1">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Activity size={17} className="text-cyan-400" />
              <h2 className="text-[16px] font-bold text-white tracking-tight">
                Circuit Analysis, Graphs &amp; DRC Studio
              </h2>
            </div>
            <p className="text-[12px] text-slate-400">
              Sweep waveforms, Bode plots, open-source SPICE3 netlist, and design-rule checks for{' '}
              <span className="text-slate-200 font-semibold">{projectName}</span>.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void probeBackendTools(true)}
              className="min-h-[38px] px-3 rounded-lg bg-[#0b111f] border border-[#1d2942] hover:border-cyan-500/50 text-[12px] text-slate-200 flex items-center gap-2 transition-colors"
              title={backendStatus.note || 'Check backend EDA toolchain'}
            >
              <Server
                size={14}
                className={
                  backendStatus.state === 'online'
                    ? 'text-emerald-400'
                    : backendStatus.state === 'checking'
                    ? 'text-cyan-400 animate-pulse'
                    : 'text-amber-400'
                }
              />
              <span>
                {backendStatus.state === 'online'
                  ? 'Backend Online'
                  : backendStatus.state === 'checking'
                  ? 'Checking...'
                  : 'Local Solver'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleRunActiveTask}
              disabled={progress?.status === 'running'}
              className="min-h-[38px] px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#04101d] font-bold text-[12px] flex items-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play size={14} />
              <span>{activeTab === 'drc' ? 'Run DRC Audit' : 'Run Analysis'}</span>
            </button>
          </div>
        </div>

        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0d2838] border border-[#184862] flex items-center justify-center shrink-0">
              <Cpu size={16} className="text-cyan-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Components / Nets
              </div>
              <div className="text-[16px] font-mono font-bold text-white tabular-nums">
                {components.length} <span className="text-slate-500 text-[12px]">/ {wires.length}W</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#14203b] border border-[#243763] flex items-center justify-center shrink-0">
              <GitBranch size={16} className="text-sky-300" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                DC Operating Point
              </div>
              <div className="text-[15px] font-mono font-bold text-white tabular-nums">
                {opPoint.totalCurrentMa >= 1000
                  ? `${(opPoint.totalCurrentMa / 1000).toFixed(2)} A`
                  : `${opPoint.totalCurrentMa.toFixed(2)} mA`}
                <span className="text-[11px] text-slate-400 ml-1.5">
                  ({opPoint.sourceVoltageV.toFixed(1)}V)
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0d2c28] border border-[#185249] flex items-center justify-center shrink-0">
              {drcReport.passed ? (
                <ShieldCheck size={16} className="text-emerald-400" />
              ) : (
                <ShieldAlert size={16} className="text-amber-400" />
              )}
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                DRC &amp; ERC Status
              </div>
              <div
                className={`text-[14px] font-mono font-bold tabular-nums ${
                  drcReport.errorCount > 0
                    ? 'text-rose-400'
                    : drcReport.warningCount > 0
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                {drcReport.errorCount}E · {drcReport.warningCount}W
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#1d1b38] border border-[#343063] flex items-center justify-center shrink-0">
              <LineChart size={16} className="text-indigo-300" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Loop / Cutoff
              </div>
              <div className="text-[13px] font-mono font-bold text-slate-100 tabular-nums">
                {opPoint.loopState}
                {acResult.cutoffHz !== null && (
                  <span className="text-[11px] text-indigo-300 ml-1.5">
                    · {acResult.cutoffHz >= 1000 ? `${(acResult.cutoffHz / 1000).toFixed(2)} kHz` : `${acResult.cutoffHz.toFixed(1)} Hz`}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Sub-Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-[#182235] pb-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'graphs', label: 'Graphs & Sweeps', icon: LineChart },
                {
                  id: 'drc',
                  label: `DRC & ERC (${drcReport.errorCount + drcReport.warningCount})`,
                  icon: ShieldCheck,
                },
                { id: 'netlist', label: 'SPICE & Netlist', icon: FileCode2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-2 transition-colors border ${
                    active
                      ? 'bg-[#122038] text-cyan-300 border-cyan-500/40'
                      : 'bg-transparent text-slate-400 border-transparent hover:bg-[#0b111f] hover:text-slate-200'
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-2 text-[12px] text-slate-300 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={forceCloseSwitches}
              onChange={(e) => setForceCloseSwitches(e.target.checked)}
              className="accent-cyan-400 w-4 h-4 rounded"
            />
            <span>Auto-close switches in sweeps</span>
          </label>
        </div>

        {/* TAB 1: GRAPHS & SWEEPS */}
        {activeTab === 'graphs' && (
          <div className="flex flex-col gap-4">
            {/* Sweep Controls */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'dc_sweep', label: 'DC Supply Sweep' },
                    { id: 'transient', label: 'Transient Waveform' },
                    { id: 'ac_bode', label: 'AC Bode Plot' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setGraphMode(mode.id);
                      setHoverIdx(null);
                    }}
                    className={`min-h-[36px] px-3 rounded-lg text-[12px] font-semibold border transition-colors ${
                      graphMode === mode.id
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                        : 'bg-[#080d18] border-[#1b2740] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap text-[12px]">
                {graphMode === 'dc_sweep' && (
                  <>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>Start V</span>
                      <input
                        type="number"
                        value={dcStartV}
                        onChange={(e) => setDcStartV(Number(e.target.value) || 0)}
                        className="w-16 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>End V</span>
                      <input
                        type="number"
                        value={dcEndV}
                        onChange={(e) => setDcEndV(Number(e.target.value) || 12)}
                        className="w-16 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>Points</span>
                      <input
                        type="number"
                        min={5}
                        max={101}
                        value={dcSteps}
                        onChange={(e) => setDcSteps(Math.max(5, Math.min(101, Number(e.target.value) || 25)))}
                        className="w-16 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                  </>
                )}

                {graphMode === 'transient' && (
                  <>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>Duration (ms)</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={tranDurationMs}
                        onChange={(e) => setTranDurationMs(Math.max(1, Number(e.target.value) || 50))}
                        className="w-20 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                    <select
                      value={tranWaveform}
                      onChange={(e) => setTranWaveform(e.target.value as TransientWaveformMode)}
                      className="px-2.5 py-1.5 rounded bg-[#060a13] border border-[#24324d] text-slate-100 text-[12px]"
                    >
                      <option value="step">Step Excitation</option>
                      <option value="sine">Sine Wave</option>
                      <option value="pulse">Square Pulse</option>
                    </select>
                  </>
                )}

                {graphMode === 'ac_bode' && (
                  <>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>Start Hz</span>
                      <input
                        type="number"
                        min={0.1}
                        value={acStartHz}
                        onChange={(e) => setAcStartHz(Math.max(0.1, Number(e.target.value) || 1))}
                        className="w-20 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      <span>End Hz</span>
                      <input
                        type="number"
                        min={10}
                        value={acEndHz}
                        onChange={(e) => setAcEndHz(Math.max(10, Number(e.target.value) || 100000))}
                        className="w-24 px-2 py-1 rounded bg-[#060a13] border border-[#24324d] text-slate-100 font-mono text-[12px]"
                      />
                    </label>
                  </>
                )}

                <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer ml-1">
                  <input
                    type="checkbox"
                    checked={showPowerTrace}
                    onChange={(e) => setShowPowerTrace(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Secondary Trace</span>
                </label>
              </div>
            </div>

            {/* Interactive SVG Plot */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#182235] flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-[12px] font-bold text-white">{chartSpec.title}</span>
                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <span
                        className="w-3 h-0.5 inline-block"
                        style={{ backgroundColor: chartSpec.y1Color }}
                      />
                      {chartSpec.y1Label}
                    </span>
                    {showPowerTrace && (
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span
                          className="w-3 h-0.5 inline-block"
                          style={{ backgroundColor: chartSpec.y2Color }}
                        />
                        {chartSpec.y2Label}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#080d18] border border-[#22304a] hover:border-cyan-500/50 text-[11.5px] text-slate-200 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#080d18] border border-[#22304a] hover:border-cyan-500/50 text-[11.5px] text-slate-200 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>SVG Graph</span>
                  </button>
                </div>
              </div>

              {components.length === 0 ? (
                <div className="p-10 text-center text-[12.5px] text-slate-400">
                  Place components and wire a circuit on the schematic canvas to generate live graphs.
                </div>
              ) : (
                <div className="p-3 sm:p-4">
                  {/* Live Cursor Readout */}
                  <div className="mb-2 min-h-[24px] flex items-center justify-between text-[11.5px] font-mono tabular-nums text-slate-300 px-1">
                    {activeHoverPoint ? (
                      <div className="flex items-center gap-4 flex-wrap">
                        <span className="text-slate-400">
                          {chartSpec.xLabel}:{' '}
                          <strong className="text-white">
                            {chartSpec.isLogX
                              ? `${Math.pow(10, activeHoverPoint.x).toFixed(1)} Hz`
                              : activeHoverPoint.x.toFixed(2)}
                          </strong>
                        </span>
                        <span style={{ color: chartSpec.y1Color }}>
                          {chartSpec.y1Label}: <strong>{activeHoverPoint.y1.toFixed(2)}</strong>
                        </span>
                        {showPowerTrace && (
                          <span style={{ color: chartSpec.y2Color }}>
                            {chartSpec.y2Label}: <strong>{activeHoverPoint.y2.toFixed(2)}</strong>
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-500">
                        Hover or tap across the plot to inspect exact sweep values.
                      </span>
                    )}
                    <span className="text-slate-500">{chartSpec.pts.length} samples</span>
                  </div>

                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-auto max-h-[340px] bg-[#060a13] rounded-lg border border-[#172136] select-none touch-pan-y"
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * svgW;
                      const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
                      const idx = Math.round(frac * (chartSpec.pts.length - 1));
                      setHoverIdx(idx);
                    }}
                    onPointerLeave={() => setHoverIdx(null)}
                  >
                    {/* Gridlines & Y1/X labels */}
                    {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
                      const gy = padT + plotH * t;
                      const gx = padL + plotW * t;
                      const y1Val = plotMetrics.maxY1 - (plotMetrics.maxY1 - plotMetrics.minY1) * t;
                      const y2Val = plotMetrics.maxY2 - (plotMetrics.maxY2 - plotMetrics.minY2) * t;
                      const xVal = plotMetrics.minX + (plotMetrics.maxX - plotMetrics.minX) * t;
                      const xText = chartSpec.isLogX
                        ? Math.pow(10, xVal) >= 1000
                          ? `${(Math.pow(10, xVal) / 1000).toFixed(0)}k`
                          : `${Math.pow(10, xVal).toFixed(0)}`
                        : xVal.toFixed(1);

                      return (
                        <g key={idx}>
                          <line
                            x1={padL}
                            y1={gy}
                            x2={padL + plotW}
                            y2={gy}
                            stroke="#162138"
                            strokeDasharray="4 4"
                          />
                          <line
                            x1={gx}
                            y1={padT}
                            x2={gx}
                            y2={padT + plotH}
                            stroke="#111a2d"
                            strokeDasharray="4 4"
                          />
                          <text
                            x={padL - 8}
                            y={gy + 4}
                            fill={chartSpec.y1Color}
                            fontSize="10"
                            fontFamily="monospace"
                            textAnchor="end"
                          >
                            {y1Val.toFixed(1)}
                          </text>
                          {showPowerTrace && (
                            <text
                              x={padL + plotW + 8}
                              y={gy + 4}
                              fill={chartSpec.y2Color}
                              fontSize="10"
                              fontFamily="monospace"
                              textAnchor="start"
                            >
                              {y2Val.toFixed(1)}
                            </text>
                          )}
                          <text
                            x={gx}
                            y={padT + plotH + 18}
                            fill="#94a3b8"
                            fontSize="10"
                            fontFamily="monospace"
                            textAnchor="middle"
                          >
                            {xText}
                          </text>
                        </g>
                      );
                    })}

                    <rect
                      x={padL}
                      y={padT}
                      width={plotW}
                      height={plotH}
                      fill="none"
                      stroke="#2a3a58"
                      strokeWidth="1"
                    />

                    {/* Primary trace */}
                    {plotMetrics.coords1 && (
                      <polyline
                        fill="none"
                        stroke={chartSpec.y1Color}
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                        points={plotMetrics.coords1}
                      />
                    )}

                    {/* Secondary trace */}
                    {showPowerTrace && plotMetrics.coords2 && (
                      <polyline
                        fill="none"
                        stroke={chartSpec.y2Color}
                        strokeWidth="2"
                        strokeDasharray={graphMode === 'transient' ? undefined : '5 3'}
                        strokeLinejoin="round"
                        points={plotMetrics.coords2}
                      />
                    )}

                    {/* Hover crosshair */}
                    {activeHoverPoint && hoverIdx !== null && (
                      <g>
                        {(() => {
                          const spanX = Math.max(1e-9, plotMetrics.maxX - plotMetrics.minX);
                          const cx = padL + ((activeHoverPoint.x - plotMetrics.minX) / spanX) * plotW;
                          const spanY1 = Math.max(1e-9, plotMetrics.maxY1 - plotMetrics.minY1);
                          const cy1 =
                            padT + plotH - ((activeHoverPoint.y1 - plotMetrics.minY1) / spanY1) * plotH;
                          return (
                            <>
                              <line
                                x1={cx}
                                y1={padT}
                                x2={cx}
                                y2={padT + plotH}
                                stroke="#64748b"
                                strokeWidth="1"
                                strokeDasharray="3 3"
                              />
                              <circle
                                cx={cx}
                                cy={cy1}
                                r={4.5}
                                fill={chartSpec.y1Color}
                                stroke="#060a13"
                                strokeWidth="1.5"
                              />
                            </>
                          );
                        })()}
                      </g>
                    )}
                  </svg>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DRC & ERC AUDIT */}
        {activeTab === 'drc' && (
          <div className="flex flex-col gap-4">
            {/* Toolbar + Export */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-3.5 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: `All (${drcReport.violations.length})` },
                    { id: 'ERROR', label: `Errors (${drcReport.errorCount})` },
                    { id: 'WARNING', label: `Warnings (${drcReport.warningCount})` },
                    { id: 'passed', label: `Passed (${drcReport.passedChecks.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDrcFilter(f.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-[12px] font-semibold border transition-colors ${
                      drcFilter === f.id
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                        : 'bg-[#080d18] border-[#1b2740] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadDrc('txt')}
                  className="min-h-[36px] px-3 rounded-lg bg-[#080d18] border border-[#22304a] hover:border-cyan-500/50 text-[12px] text-slate-200 flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Report (.txt)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadDrc('json')}
                  className="min-h-[36px] px-3 rounded-lg bg-[#080d18] border border-[#22304a] hover:border-cyan-500/50 text-[12px] text-slate-200 flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            {/* Results List */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#182235] flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-300">
                  {drcFilter === 'passed' ? 'Passed Design Rules' : 'DRC & ERC Rule Findings'}
                </span>
                <span className="text-[11px] font-mono text-slate-400">{drcReport.summaryText}</span>
              </div>

              {drcFilter === 'passed' ? (
                <div className="divide-y divide-[#151e30]">
                  {drcReport.passedChecks.length === 0 ? (
                    <div className="p-6 text-center text-[12px] text-slate-400">
                      No rules have passed yet — connect a valid circuit and run DRC.
                    </div>
                  ) : (
                    drcReport.passedChecks.map((rule) => (
                      <div key={rule} className="px-4 py-3 flex items-center gap-3 text-[12.5px]">
                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                        <span className="text-slate-100 font-medium">{rule}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : filteredDrcViolations.length === 0 ? (
                <div className="p-6 text-center text-[12.5px] text-emerald-300 flex flex-col items-center gap-2">
                  <ShieldCheck size={24} className="text-emerald-400" />
                  <span>{drcReport.summaryText}</span>
                </div>
              ) : (
                <div className="divide-y divide-[#151e30]">
                  {filteredDrcViolations.map((v) => (
                    <div key={v.id} className="px-4 py-3 flex items-start gap-3 hover:bg-[#0f172a]">
                      {v.severity === 'ERROR' ? (
                        <XCircle size={16} className="text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[12.5px] font-semibold text-white">{v.ruleName}</span>
                          <span className="text-[10.5px] font-mono text-slate-400">
                            {v.category} · {v.ruleId}
                          </span>
                        </div>
                        <p className="text-[12px] text-slate-300 mt-0.5">{v.description}</p>
                        {v.recommendation && (
                          <p className="text-[11px] text-cyan-300/90 mt-1">Fix: {v.recommendation}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Backend & Free Open-Source Tools Status */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Server size={15} className="text-cyan-400" />
                  <span className="text-[12.5px] font-bold text-white">
                    Engineering Toolchain &amp; Open-Source Compatibility
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void probeBackendTools(true)}
                  className="text-[11.5px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                >
                  <RefreshCw size={12} />
                  <span>Refresh Status</span>
                </button>
              </div>
              <p className="text-[12px] text-slate-400">
                {backendStatus.note || 'Checking cloud EDA tools...'} Circuit sweeps, Bode plots, DRC/ERC, and SPICE3 netlist generation run deterministically in-browser; exported{' '}
                <code className="text-slate-200">.cir</code> netlists work directly in free tools such as{' '}
                <strong className="text-slate-200">ngspice</strong>, <strong className="text-slate-200">KiCad</strong>, and{' '}
                <strong className="text-slate-200">LTspice</strong>.
              </p>
              {Object.keys(backendStatus.tools).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                  {Object.entries(backendStatus.tools).map(([tool, available]) => (
                    <div
                      key={tool}
                      className="rounded-lg bg-[#080d18] border border-[#1b2740] px-2.5 py-2 flex items-center justify-between text-[11.5px] font-mono"
                    >
                      <span className="text-slate-200 truncate">{tool}</span>
                      <span className={available ? 'text-emerald-400' : 'text-slate-500'}>
                        {available ? 'ON' : 'OFF'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SPICE & NETLIST */}
        {activeTab === 'netlist' && (
          <div className="flex flex-col gap-4">
            {/* SPICE3 Netlist Viewer */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#182235] flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-300">
                  Open-Source SPICE3 / ngspice Netlist (.cir)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySpice()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#080d18] border border-[#22304a] hover:border-cyan-500/50 text-[11.5px] text-slate-200 flex items-center gap-1.5"
                  >
                    <Copy size={13} />
                    <span>{copiedSpice ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSpice}
                    className="min-h-[34px] px-3 rounded-lg bg-cyan-500/15 border border-cyan-500/40 hover:bg-cyan-500/25 text-[11.5px] font-semibold text-cyan-300 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Download .cir</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 text-[12px] font-mono text-emerald-300 bg-[#060a13] overflow-x-auto max-h-[260px] leading-relaxed">
                {spiceNetlist}
              </pre>
            </div>

            {/* DC Operating Point Table */}
            <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#182235] flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-300">
                  DC Operating Point &amp; Component Telemetry
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {opPoint.components.length} items · {isSimulating ? 'Live' : 'Static OP'}
                </span>
              </div>
              {opPoint.components.length === 0 ? (
                <div className="p-6 text-center text-[12px] text-slate-400">
                  No components placed yet. Switch to the Schematic Canvas tab to build a circuit.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#090e19] text-[10px] uppercase tracking-[0.07em] text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Ref</th>
                        <th className="px-4 py-2 font-semibold">Component</th>
                        <th className="px-4 py-2 font-semibold">ΔV (V)</th>
                        <th className="px-4 py-2 font-semibold">Current (mA)</th>
                        <th className="px-4 py-2 font-semibold">Power (mW)</th>
                        <th className="px-4 py-2 font-semibold">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#151e30] font-mono tabular-nums">
                      {opPoint.components.map((row) => (
                        <tr key={row.componentId} className="hover:bg-[#0f172a]">
                          <td className="px-4 py-2 text-sky-300 font-semibold">{row.ref}</td>
                          <td className="px-4 py-2 text-slate-200 font-sans">{row.name}</td>
                          <td className="px-4 py-2 text-slate-200">{row.voltageAcrossV.toFixed(2)}</td>
                          <td className="px-4 py-2 text-cyan-300">{row.currentMa.toFixed(2)}</td>
                          <td className="px-4 py-2 text-amber-300">{row.powerMw.toFixed(2)}</td>
                          <td className="px-4 py-2">
                            {row.faultCode ? (
                              <span className="text-rose-400 font-bold">{row.faultCode}</span>
                            ) : row.conducting ? (
                              <span className="text-emerald-400">ACTIVE</span>
                            ) : (
                              <span className="text-slate-500">IDLE</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Live Bottom Console */}
      <div className="border-t border-[#182235] bg-[#080d18]">
        <button
          type="button"
          onClick={() => setShowConsole((v) => !v)}
          className="w-full px-4 py-2 flex items-center justify-between text-[11.5px] font-semibold text-slate-300 hover:bg-[#0b111f] transition-colors"
        >
          <span className="flex items-center gap-2">
            <Terminal size={13} className="text-cyan-400" />
            <span>Electrical Console &amp; Real-Time Debugger</span>
          </span>
          {showConsole ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
        {showConsole && (
          <BottomConsole
            height={210}
            onResize={() => {}}
            onClose={() => setShowConsole(false)}
            workspace={workspace}
          />
        )}
      </div>
    </div>
  );
};
