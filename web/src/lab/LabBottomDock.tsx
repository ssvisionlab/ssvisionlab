import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CroChannelId,
  CroChannelTrace,
  CroRunMode,
  LogicTrackSeries,
  SimulateResponsePayload,
  TriggerEdge,
} from '../core/api/simulateClient';
import { canTraceLabDut, isDigitalOrMcuDut, type LabDut, type LabFault } from './labTestBenchBuilder';
import {
  solveLabWaveformsLocally,
  type CroSettings,
  type SignalGenSettings,
} from './labWorkbenchModel';
import {
  OWON_TRACE_COLORS,
  OwonSmartDsCro,
  type OwonChannelConfig,
} from '../ui/panels/OwonSmartDsCro';
import { SiglentSdg2042xGenerator } from '../ui/panels/SiglentSdg2042xGenerator';
import {
  LogicAnalyzerFaceplate,
  SALEAE_CHANNEL_COLORS,
} from '../ui/panels/LogicAnalyzerFaceplate';

export interface LabTruthTableRow {
  inputs: string;
  outputs: string;
  inputMap: Record<string, 0 | 1>;
  outputMap: Record<string, 0 | 1>;
  passed?: boolean;
}

export interface LabTestVector {
  inputs: Record<string, 0 | 1>;
  expected: Record<string, 0 | 1>;
  actual?: Record<string, 0 | 1>;
}

export type DockInstrumentTab = 'scope' | 'siggen' | 'logic' | 'ic_checker' | 'iv';

interface LabBottomDockProps {
  dockMode: 'scope' | 'logic' | 'iv' | 'none';
  heightPx: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  requestedTab?: DockInstrumentTab | null;
  dut: LabDut;
  properties: Record<string, unknown>;
  fault: LabFault;
  result: SimulateResponsePayload | null;
  busy: boolean;
  // I-V Curve
  curve: Array<{ volts: number; amps: number }>;
  onRunCurveTrace: () => void;
  // CRO + Signal Gen
  sigGen: SignalGenSettings;
  onChangeSigGen: (next: SignalGenSettings) => void;
  sigPin?: string;
  ch1Pin?: string;
  ch2Pin?: string;
  onClickSigOutputBnc?: (ch: 'CH1' | 'CH2') => void;
  activePickSigOutput?: 'CH1' | 'CH2' | null;
  sigCh1TargetLabel?: string;
  cro: CroSettings;
  onChangeCro: (next: CroSettings) => void;
  probeCompEnabled?: boolean;
  onToggleProbeComp?: () => void;
  onRunCro?: () => void;
  onForceTriggerCro?: () => void;
  onClickCroBnc?: (ch: 'CH1' | 'CH2' | 'EXT') => void;
  activePickBnc?: 'CH1' | 'CH2' | null;
  ch1Label?: string;
  ch2Label?: string;
  // IC Checker + Logic Analyzer
  inputPins: Array<{ name: string }>;
  outputPins: Array<{ name: string }>;
  digitalInputs: Record<string, 0 | 1>;
  onToggleDigitalInput: (pinName: string) => void;
  latestOutputs: Record<string, 0 | 1 | 'Z'>;
  timingHistory: Array<Record<string, 0 | 1>>;
  truthTable: LabTruthTableRow[];
  onRunTruthTable: () => void;
  testVectors: LabTestVector[];
  onAddTestVector: () => void;
  onUpdateTestVector: (index: number, next: LabTestVector) => void;
  onRunTestSuite: () => void;
  suiteStamp: 'PASS' | 'FAIL' | null;
  // Click-to-assign Logic Analyzer channel mapping
  laPins?: Record<number, string>;
  activePickLaChannel?: number | null;
  onClickLaChannel?: (channelIndex: number) => void;
}

const SIDE_BY_SIDE_MIN_WIDTH = 1050;

export function LabBottomDock(props: LabBottomDockProps) {
  const { dockMode, heightPx, collapsed, onToggleCollapsed, requestedTab } = props;
  const dockRef = useRef<HTMLElement | null>(null);
  const [dockWidth, setDockWidth] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<DockInstrumentTab>(() =>
    dockMode === 'logic' ? 'logic' : 'scope',
  );
  const [sideBySide, setSideBySide] = useState<boolean>(false);
  const [logicSubTab, setLogicSubTab] = useState<'analyzer' | 'truth' | 'verify'>('analyzer');
  const [croRunMode, setCroRunMode] = useState<CroRunMode>('run');
  const [croTriggerSource, setCroTriggerSource] = useState<CroChannelId>('CH1');
  const [croTriggerEdge, setCroTriggerEdge] = useState<TriggerEdge>('rising');
  const [croXyMode, setCroXyMode] = useState(false);
  const [croChannels, setCroChannels] = useState<Record<CroChannelId, OwonChannelConfig>>({
    CH1: { enabled: true, voltsPerDiv: props.cro.voltsPerDiv || 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: props.cro.probeAttenuation.CH1 },
    CH2: { enabled: true, voltsPerDiv: props.cro.voltsPerDiv || 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: props.cro.probeAttenuation.CH2 },
    CH3: { enabled: false, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
    CH4: { enabled: false, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
  });

  // Track center dock width so Side-by-Side only enables at >= 1050px
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setDockWidth(w);
      if (w > 0 && w < SIDE_BY_SIDE_MIN_WIDTH) {
        setSideBySide(false);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const showLogicAnalyzer = isDigitalOrMcuDut(props.dut);

  // Follow requestedTab when user requests a specific horizontal instrument
  useEffect(() => {
    if (requestedTab === 'scope' || requestedTab === 'siggen') {
      setActiveTab(requestedTab);
    } else if (requestedTab === 'logic' && showLogicAnalyzer) {
      setActiveTab('logic');
    }
  }, [requestedTab, showLogicAnalyzer]);

  // Keep active tab sensible when switching DUT dockMode — never show Logic Analyzer on analog parts
  useEffect(() => {
    if (!showLogicAnalyzer) {
      setActiveTab((cur) => (cur === 'logic' ? 'scope' : cur));
      return;
    }
    if (dockMode === 'logic') {
      setActiveTab('logic');
    } else if (dockMode === 'iv') {
      setActiveTab('iv');
    } else if (dockMode === 'scope') {
      setActiveTab((cur) => (cur === 'scope' || cur === 'siggen' ? cur : 'scope'));
    }
  }, [dockMode, props.dut.id, showLogicAnalyzer]);

  const canSideBySide = dockWidth >= SIDE_BY_SIDE_MIN_WIDTH;
  const effectiveSideBySide = canSideBySide && sideBySide;

  const effSigPin = props.sigPin ?? '';
  const effCh1Pin = props.ch1Pin ?? '';
  const effCh2Pin = props.ch2Pin ?? '';

  const localScopeData = useMemo(
    () =>
      solveLabWaveformsLocally({
        sigGen: props.sigGen,
        cro: props.cro,
        dut: props.dut,
        properties: props.properties,
        fault: props.fault,
        sigPin: effSigPin,
        ch1Pin: effCh1Pin,
        ch2Pin: effCh2Pin,
        probeCompEnabled: Boolean(props.probeCompEnabled),
        digitalInputs: props.digitalInputs,
        latestOutputs: props.latestOutputs,
        sampleCount: 240,
        seriesResistanceOhm: 50,
      }),
    [
      props.sigGen,
      props.cro,
      props.dut,
      props.properties,
      props.fault,
      effSigPin,
      effCh1Pin,
      effCh2Pin,
      props.probeCompEnabled,
      props.digitalInputs,
      props.latestOutputs,
    ],
  );

  const hasBackendTraces = Boolean(
    props.result?.source === 'backend' &&
    Array.isArray(props.result.croTraces) &&
    props.result.croTraces.some((t) => Array.isArray(t.samples) && t.samples.length >= 8),
  );

  const formatNodeShort = (pin: string) =>
    !pin ? 'OPEN' : pin === 'SIGGEN.OUT' ? 'SIG OUT' : pin;

  const scopeTraces: CroChannelTrace[] = useMemo(() => {
    const ch1Wired = Boolean(props.probeCompEnabled || effCh1Pin);
    const ch2Wired = Boolean(effCh2Pin);

    if (hasBackendTraces && props.result) {
      const beCh1 = props.result.croTraces.find((t) => t.channel === 'CH1');
      const beCh2 = props.result.croTraces.find((t) => t.channel === 'CH2');
      const out: CroChannelTrace[] = [];
      if (ch1Wired && beCh1) {
        out.push({
          ...beCh1,
          label: props.probeCompEnabled ? 'CAL 1kHz' : formatNodeShort(effCh1Pin),
          color: OWON_TRACE_COLORS.CH1,
        });
      } else if (ch1Wired) {
        out.push({
          channel: 'CH1',
          label: props.probeCompEnabled ? 'CAL 1kHz' : formatNodeShort(effCh1Pin),
          color: OWON_TRACE_COLORS.CH1,
          nodeId: effCh1Pin || 'CAL',
          samples: localScopeData.ch1,
        });
      } else {
        out.push({
          channel: 'CH1',
          label: 'OPEN',
          color: OWON_TRACE_COLORS.CH1,
          nodeId: 'OPEN',
          samples: Array.from({ length: localScopeData.ch1.length }, () => 0),
        });
      }

      if (ch2Wired && beCh2) {
        out.push({
          ...beCh2,
          label: formatNodeShort(effCh2Pin),
          color: OWON_TRACE_COLORS.CH2,
        });
      } else if (ch2Wired) {
        out.push({
          channel: 'CH2',
          label: formatNodeShort(effCh2Pin),
          color: OWON_TRACE_COLORS.CH2,
          nodeId: effCh2Pin,
          samples: localScopeData.ch2,
        });
      } else {
        out.push({
          channel: 'CH2',
          label: 'OPEN',
          color: OWON_TRACE_COLORS.CH2,
          nodeId: 'OPEN',
          samples: Array.from({ length: localScopeData.ch2.length }, () => 0),
        });
      }
      return out;
    }

    return [
      {
        channel: 'CH1',
        label: props.probeCompEnabled ? 'CAL 1kHz' : formatNodeShort(effCh1Pin),
        color: OWON_TRACE_COLORS.CH1,
        nodeId: props.probeCompEnabled ? 'PROBE_COMP_CLK.OUT' : effCh1Pin || 'OPEN',
        samples: localScopeData.ch1,
      },
      {
        channel: 'CH2',
        label: formatNodeShort(effCh2Pin),
        color: OWON_TRACE_COLORS.CH2,
        nodeId: effCh2Pin || 'OPEN',
        samples: localScopeData.ch2,
      },
    ];
  }, [hasBackendTraces, props.result, props.probeCompEnabled, effCh1Pin, effCh2Pin, localScopeData]);

  const effectiveDtSec =
    hasBackendTraces && props.result && props.result.dtSec > 0
      ? props.result.dtSec
      : localScopeData.dtSec;
  const effectiveSampleCount =
    hasBackendTraces && props.result
      ? props.result.sampleCount
      : scopeTraces[0]?.samples.length || 240;
  const scopeSourceTag: 'KERNEL' | 'LOCAL' | 'CAL 1kHz' | 'IDLE' = props.probeCompEnabled
    ? hasBackendTraces
      ? 'KERNEL'
      : 'CAL 1kHz'
    : !effCh1Pin && !effCh2Pin
      ? 'IDLE'
      : hasBackendTraces
        ? 'KERNEL'
        : 'LOCAL';

  const inKeys = props.inputPins.map((p) => p.name);
  const outKeys = props.outputPins.map((p) => p.name);
  const allChannels = [...inKeys, ...outKeys];
  const truthCapture = props.truthTable.map((row) => ({
    ...row.inputMap,
    ...row.outputMap,
  }));
  const history = truthCapture.length > 1
    ? truthCapture
    : props.timingHistory.length > 0 ? props.timingHistory : [];
  const backendLogicTracks =
    props.result?.source === 'backend' && Array.isArray(props.result.logicTracks) && props.result.logicTracks.length > 0
      ? props.result.logicTracks
      : null;
  const assignedLaEntries = Object.entries(props.laPins || {})
    .map(([k, pin]) => [Number(k), pin] as const)
    .filter(([, pin]) => Boolean(pin))
    .sort((a, b) => a[0] - b[0]);
  const displayTracks: LogicTrackSeries[] =
    assignedLaEntries.length > 0
      ? assignedLaEntries.map(([chIdx, pin]) => {
          const matchingBackend = backendLogicTracks?.find(
            (t) =>
              t.id === `la_ch${chIdx}` ||
              t.label.toLowerCase() === `d${chIdx}·${pin}`.toLowerCase() ||
              t.label.toLowerCase() === pin.toLowerCase(),
          );
          const localNodeSamples = localScopeData.samplesByNode[pin];
          const statesFromLocal =
            localNodeSamples && (props.sigGen.enabled && (pin === 'SIGGEN.OUT' || effSigPin))
              ? localNodeSamples.slice(0, 64).map((v) => (v >= 2.0 ? '1' : '0') as '0' | '1')
              : history.slice(-32).map((row) => (row[pin] ? '1' : '0') as '0' | '1');
          return {
            id: `la-${chIdx}-${pin}`,
            label: `D${chIdx}·${pin === 'SIGGEN.OUT' ? 'SIG' : pin}`,
            color: SALEAE_CHANNEL_COLORS[chIdx % SALEAE_CHANNEL_COLORS.length],
            states: matchingBackend ? matchingBackend.states : statesFromLocal,
          };
        })
      : backendLogicTracks ||
        allChannels.map((ch, idx) => ({
          id: `dut-${ch}`,
          label: ch,
          color: SALEAE_CHANNEL_COLORS[(idx + 2) % SALEAE_CHANNEL_COLORS.length],
          states: history.slice(-32).map((row) => (row[ch] ? '1' : '0')),
        }));
  const logicSourceTag: 'KERNEL' | 'LOCAL' | 'IDLE' = backendLogicTracks
    ? 'KERNEL'
    : assignedLaEntries.length > 0 || history.length > 0
      ? 'LOCAL'
      : 'IDLE';

  const dockTabs: ReadonlyArray<{ id: DockInstrumentTab; label: string }> = [
    { id: 'scope', label: 'OWON Oscilloscope' },
    { id: 'siggen', label: 'Signal Generator' },
    ...(showLogicAnalyzer ? [{ id: 'logic' as const, label: 'Logic Analyzer' }] : []),
    ...(canTraceLabDut(props.dut) ? [{ id: 'iv' as const, label: 'I-V Trace' }] : []),
  ];

  const renderScope = (compact = false) => (
    <div className="h-full min-h-[220px] min-w-0 flex overflow-hidden">
      <OwonSmartDsCro
        compact={compact}
        traces={scopeTraces}
        dtSec={effectiveDtSec}
        sampleCount={effectiveSampleCount}
        timePerDivSec={props.cro.timePerDivMs / 1000}
        onChangeTimePerDivSec={(sec) =>
          props.onChangeCro({ ...props.cro, timePerDivMs: Number((sec * 1000).toFixed(3)) })
        }
        channels={croChannels}
        onChangeChannel={(ch, patch) => {
          setCroChannels((prev) => ({
            ...prev,
            [ch]: { ...prev[ch], ...patch },
          }));
          if (ch === 'CH1' && patch.voltsPerDiv !== undefined) {
            props.onChangeCro({ ...props.cro, voltsPerDiv: patch.voltsPerDiv });
          }
          if ((ch === 'CH1' || ch === 'CH2') && patch.probeAttenuation) {
            props.onChangeCro({
              ...props.cro,
              probeAttenuation: {
                ...props.cro.probeAttenuation,
                [ch]: patch.probeAttenuation,
              },
            });
          }
        }}
        averageCount={props.cro.averageCount}
        onChangeAverageCount={(averageCount) => props.onChangeCro({ ...props.cro, averageCount })}
        triggerSource={croTriggerSource}
        onChangeTriggerSource={setCroTriggerSource}
        triggerLevelV={props.cro.triggerLevelV}
        onChangeTriggerLevelV={(v) => props.onChangeCro({ ...props.cro, triggerLevelV: v })}
        triggerEdge={croTriggerEdge}
        onChangeTriggerEdge={setCroTriggerEdge}
        runMode={croRunMode}
        onRun={() => {
          setCroRunMode('run');
          props.onRunCro?.();
        }}
        onSingle={() => {
          setCroRunMode('single');
          props.onForceTriggerCro?.();
        }}
        onStop={() => setCroRunMode('stop')}
        onForceTrigger={() => props.onForceTriggerCro?.()}
        xyMode={croXyMode}
        onToggleXyMode={() => setCroXyMode((v) => !v)}
        sourceTag={scopeSourceTag}
        isBusy={props.busy}
        probeCompEnabled={props.probeCompEnabled}
        onToggleProbeComp={props.onToggleProbeComp}
        onClickBnc={props.onClickCroBnc}
        activePickBnc={props.activePickBnc}
        ch1Label={props.probeCompEnabled ? 'CAL' : props.ch1Label || 'IN'}
        ch2Label={props.ch2Label || 'DUT'}
        className="flex-1 min-h-0"
      />
    </div>
  );

  const renderSigGen = (compact = false) => (
    <div className="h-full min-h-[210px] min-w-0 flex overflow-hidden">
      <SiglentSdg2042xGenerator
        compact={compact}
        sigGen={props.sigGen}
        onChangeSigGen={props.onChangeSigGen}
        targetLabel={props.sigCh1TargetLabel || formatNodeShort(effSigPin)}
        onClickOutputBnc={props.onClickSigOutputBnc}
        activePickOutput={props.activePickSigOutput ?? null}
        ch1TargetLabel={props.sigCh1TargetLabel || formatNodeShort(effSigPin)}
        ch2TargetLabel="AUX"
        className="flex-1 min-h-0"
      />
    </div>
  );

  const renderIvTrace = () => {
    const maxV = Math.max(1, ...props.curve.map((point) => point.volts));
    const maxA = Math.max(1e-6, ...props.curve.map((point) => Math.abs(point.amps)));
    const points = props.curve
      .map((point) => {
        const x = 20 + (point.volts / maxV) * 560;
        const y = 170 - (Math.abs(point.amps) / maxA) * 145;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return (
      <div className="h-full min-h-[220px] min-w-0 flex flex-col gap-2 rounded-md border border-[#1d2942] bg-[#090e18] p-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-200">DUT I-V Characteristic</div>
            <div className="text-[9px] font-mono text-slate-500">
              {props.curve.length ? `${props.curve.length} measured points · voltage vs current` : 'Run a 13-point supply sweep'}
            </div>
          </div>
          <button
            type="button"
            disabled={props.busy}
            onClick={props.onRunCurveTrace}
            className="h-7 shrink-0 rounded border border-cyan-500/40 bg-cyan-950/40 px-2.5 text-[9px] font-mono font-bold text-cyan-200 hover:bg-cyan-900/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {props.busy ? 'Solving…' : 'Trace I-V (13 points)'}
          </button>
        </div>
        {props.curve.length > 1 ? (
          <svg
            viewBox="0 0 600 190"
            role="img"
            aria-label="Measured current-voltage curve"
            className="min-h-0 flex-1 w-full rounded border border-slate-800 bg-[#060a11]"
          >
            <line x1="20" y1="170" x2="580" y2="170" stroke="#64748b" strokeWidth="1" />
            <line x1="20" y1="15" x2="20" y2="170" stroke="#64748b" strokeWidth="1" />
            <polyline points={points} fill="none" stroke="#38bdf8" strokeWidth="2.5" />
            {props.curve.map((point, index) => (
              <circle
                key={`${point.volts}-${index}`}
                cx={(20 + (point.volts / maxV) * 560).toFixed(1)}
                cy={(170 - (Math.abs(point.amps) / maxA) * 145).toFixed(1)}
                r="3"
                fill="#fbbf24"
              />
            ))}
            <text x="570" y="185" textAnchor="end" fill="#94a3b8" fontSize="10">V</text>
            <text x="8" y="18" fill="#94a3b8" fontSize="10">A</text>
          </svg>
        ) : (
          <div className="flex-1 flex items-center justify-center text-[10px] font-mono text-slate-500">
            No sweep data yet.
          </div>
        )}
      </div>
    );
  };

  const renderLogic = () => (
    <div className="h-full min-h-0 flex flex-col gap-1.5 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 px-0.5">
        <div className="flex rounded-[4px] border border-[#243044] bg-[#070b12] p-0.5 text-[9.5px] font-mono">
          {(['analyzer', 'truth', 'verify'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setLogicSubTab(tab)}
              className={`px-2 py-0.5 rounded-[3px] border-none cursor-pointer ${
                logicSubTab === tab ? 'bg-cyan-500/20 text-cyan-200 font-bold' : 'bg-transparent text-slate-500 hover:text-slate-200'
              }`}
            >
              {tab === 'analyzer' ? 'Timing' : tab === 'truth' ? `Truth (${props.truthTable.length})` : 'Vectors'}
            </button>
          ))}
        </div>
        {props.suiteStamp && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border text-[9.5px] font-mono font-black ${
              props.suiteStamp === 'PASS'
                ? 'border-emerald-400/60 bg-emerald-950/70 text-emerald-300'
                : 'border-rose-400/60 bg-rose-950/70 text-rose-300'
            }`}
          >
            {props.suiteStamp === 'PASS' ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
            {props.suiteStamp}
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {logicSubTab === 'analyzer' && (
          <LogicAnalyzerFaceplate
            compact
            tracks={displayTracks}
            dtSec={backendLogicTracks && props.result ? props.result.dtSec : 0.001}
            timePerDivSec={props.cro.timePerDivMs / 1000}
            sourceTag={logicSourceTag}
            onCapture={props.onRunCro}
            activePickChannel={props.activePickLaChannel ?? null}
            onPickChannel={props.onClickLaChannel}
            className="flex-1 min-h-0"
          />
        )}

        {logicSubTab === 'truth' && (
          <div className="flex-1 min-h-0 overflow-y-auto rounded-[6px] border border-[#223044] bg-[#0b1019] p-2 custom-scrollbar">
            {props.truthTable.length === 0 ? (
              <p className="m-0 py-4 text-center text-[10.5px] font-mono text-slate-500">
                Open <strong>IC Checker</strong> and press <strong>Enter</strong> to test the IC and capture truth-table vectors.
              </p>
            ) : (
              <table className="w-full border-collapse text-left font-mono text-[10.5px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[9.5px] uppercase text-slate-400">
                    {inKeys.map((k) => <th key={`in-${k}`} className="px-2 py-1">{k}</th>)}
                    {Array.from(new Set(props.truthTable.flatMap((r) => Object.keys(r.outputMap)))).map((k) => (
                      <th key={`out-${k}`} className="px-2 py-1 text-cyan-300 border-l border-slate-800">{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {                  props.truthTable.map((row, idx) => (
                    <tr
                      key={idx}
                      className={`border-b border-slate-800/50 last:border-b-0 ${
                        row.passed === false ? 'bg-rose-950/30' : ''
                      }`}
                    >
                      {inKeys.map((k) => (
                        <td key={`in-${k}`} className="px-2 py-0.5 text-slate-200 tabular-nums">{row.inputMap[k] ?? 0}</td>
                      ))}
                      {Array.from(new Set(props.truthTable.flatMap((r) => Object.keys(r.outputMap)))).map((k) => (
                        <td
                          key={`out-${k}`}
                          className={`px-2 py-0.5 border-l border-slate-800/50 tabular-nums ${
                            row.passed === false ? 'text-rose-300' : 'text-cyan-200'
                          }`}
                        >
                          {row.outputMap[k] ?? 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {props.truthTable.some((row) => row.passed === false) && (
              <div className="mt-2 text-[10px] font-mono font-bold text-rose-300">
                FAIL · mismatched outputs are highlighted
              </div>
            )}
          </div>
        )}

        {logicSubTab === 'verify' && (
          <div className="flex-1 min-h-0 overflow-y-auto rounded-[6px] border border-[#223044] bg-[#0b1019] p-2 space-y-1.5 custom-scrollbar">
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] font-mono text-slate-400">Expected Output Checks</span>
              <button
                type="button"
                onClick={props.onAddTestVector}
                className="h-5 px-2 rounded-[3px] border border-slate-700 bg-slate-900 text-[9.5px] font-mono text-slate-200 cursor-pointer"
              >
                + Vector
              </button>
            </div>
            {props.testVectors.map((vec, rIdx) => {
              const passed = vec.actual
                ? outKeys.every((k) => vec.expected[k] === vec.actual?.[k])
                : null;
              return (
                <div key={rIdx} className="flex flex-wrap items-center gap-1.5 rounded-[4px] border border-slate-800 bg-[#080c14] px-2 py-1 text-[10px] font-mono">
                  {inKeys.map((k) => (
                    <button
                      key={`vi-${k}`}
                      type="button"
                      onClick={() =>
                        props.onUpdateTestVector(rIdx, {
                          ...vec,
                          actual: undefined,
                          inputs: { ...vec.inputs, [k]: vec.inputs[k] ? 0 : 1 },
                        })
                      }
                      className="px-1.5 py-0.5 rounded-[3px] border border-slate-700 bg-slate-900 text-emerald-200 cursor-pointer"
                    >
                      {k}={vec.inputs[k] || 0}
                    </button>
                  ))}
                  <span className="text-slate-600">→</span>
                  {outKeys.map((k) => (
                    <button
                      key={`vo-${k}`}
                      type="button"
                      onClick={() =>
                        props.onUpdateTestVector(rIdx, {
                          ...vec,
                          actual: undefined,
                          expected: { ...vec.expected, [k]: vec.expected[k] ? 0 : 1 },
                        })
                      }
                      className="px-1.5 py-0.5 rounded-[3px] border border-cyan-800/70 bg-cyan-950/40 text-cyan-200 cursor-pointer"
                    >
                      {k}:{vec.expected[k] || 0}
                    </button>
                  ))}
                  {passed !== null && (
                    <span className={`ml-auto font-black ${passed ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {passed ? 'PASS' : 'FAIL'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section
      ref={dockRef}
      aria-label="Bottom Instrument Dock"
      style={collapsed ? undefined : { height: `${heightPx}px` }}
      className={`shrink-0 flex flex-col rounded-lg border border-[#1d2738] bg-[#080d17] overflow-hidden ${
        collapsed ? 'h-9' : ''
      }`}
    >
      {/* Clean Tabbed Bottom Dock Header */}
      <div className="shrink-0 h-9 px-2 border-b border-[#182235] bg-[#0a101d] flex items-center justify-between gap-2 overflow-hidden">
        <div
          role="tablist"
          aria-label="Bottom dock instruments"
          className="flex items-center gap-1 overflow-x-auto min-w-0 no-scrollbar"
        >
          {dockTabs.map((tab) => {
            const selected = !collapsed && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (collapsed) onToggleCollapsed();
                }}
                className={`h-6 px-2.5 rounded-[4px] border text-[10px] font-mono font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                  selected
                    ? 'border-[#38BDF8]/55 bg-[#162038] text-cyan-200'
                    : 'border-transparent bg-transparent text-slate-400 hover:text-slate-100 hover:bg-[#111a2d]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(activeTab === 'scope' || activeTab === 'siggen') && !collapsed && (
            <button
              type="button"
              disabled={!canSideBySide}
              aria-pressed={effectiveSideBySide}
              onClick={() => setSideBySide((v) => !v)}
              title={
                canSideBySide
                  ? 'Toggle side-by-side Oscilloscope + Signal Generator view'
                  : 'Side-by-Side requires center panel width ≥ 1050px'
              }
              className={`h-6 px-2 rounded-[4px] border text-[9.5px] font-mono font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                effectiveSideBySide
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-[#1d2942] bg-[#060a13] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Columns2 size={11} />
              <span className="hidden sm:inline">Side-by-Side</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand bottom dock' : 'Collapse bottom dock'}
            className="h-6 px-2 rounded-[4px] border border-[#1d2942] bg-[#060a13] hover:bg-[#142038] text-slate-300 text-[9.5px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {collapsed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            <span>{collapsed ? 'Expand' : 'Collapse'}</span>
          </button>
        </div>
      </div>

      {/* Dock Body with clean scroll fallback so zero knobs/jacks ever clip */}
      {!collapsed && (
        <div className="flex-1 min-h-0 p-2 overflow-y-auto overflow-x-auto custom-scrollbar">
          {effectiveSideBySide && (activeTab === 'scope' || activeTab === 'siggen') ? (
            <div className="h-full min-h-[220px] grid grid-cols-[minmax(0,1.25fr)_minmax(390px,0.95fr)] gap-2">
              {renderScope(true)}
              {renderSigGen(true)}
            </div>
          ) : activeTab === 'siggen' ? (
            renderSigGen(false)
          ) : activeTab === 'iv' && canTraceLabDut(props.dut) ? (
            renderIvTrace()
          ) : activeTab === 'logic' && showLogicAnalyzer ? (
            renderLogic()
          ) : (
            renderScope(false)
          )}
        </div>
      )}
    </section>
  );
}

interface DiagnosticsDrawerProps {
  open: boolean;
  onClose: () => void;
  result: SimulateResponsePayload | null;
  statusText: string;
  rateLimited: boolean;
}

export function LabDiagnosticsDrawer({
  open,
  onClose,
  result,
  statusText,
  rateLimited,
}: DiagnosticsDrawerProps) {
  if (!open) return null;
  const nodeEntries = Object.entries(result?.nodeTelemetry || {});

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      onClick={onClose}
      role="dialog"
      aria-label="Solver diagnostics drawer"
    >
      <div
        className="w-full max-w-[380px] h-full bg-[#0b111c] border-l border-[#243044] p-4 flex flex-col gap-3 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center justify-between border-b border-[#1c2638] pb-2.5">
          <div className="flex items-center gap-2">
            <Activity size={15} className="text-cyan-300" />
            <h2 className="m-0 text-xs font-mono font-bold uppercase tracking-[0.14em] text-white">
              Solver Diagnostics
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagnostics"
            className="w-6 h-6 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 font-mono text-[11px] custom-scrollbar">
          <div className="rounded-md border border-[#1f2c40] bg-[#070c14] p-2.5 space-y-1">
            <div className="text-[9.5px] uppercase text-slate-500">Source &amp; Status</div>
            <div className={result?.source === 'backend' ? 'text-emerald-300 font-bold' : rateLimited ? 'text-amber-300 font-bold' : 'text-slate-200 font-bold'}>
              {result?.source === 'backend'
                ? 'Backend Engineering Kernel'
                : result?.source === 'local_preview'
                  ? 'Local Analytical Preview'
                  : 'Idle'}
            </div>
            {statusText && <p className="m-0 text-[10.5px] text-slate-400">{statusText}</p>}
          </div>

          <div>
            <div className="text-[9.5px] uppercase text-slate-500 mb-1.5">Messages ({result?.diagnostics.length || 0})</div>
            {!result?.diagnostics.length ? (
              <p className="m-0 text-slate-500 text-[10.5px]">No solver warnings or errors.</p>
            ) : (
              <div className="space-y-1.5">
                {result.diagnostics.map((diag) => (
                  <div
                    key={diag.id}
                    className={`rounded-md border p-2 text-[10.5px] ${
                      diag.severity === 'error'
                        ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                        : 'border-amber-500/35 bg-amber-950/25 text-amber-200'
                    }`}
                  >
                    <div className="font-bold">{diag.code}</div>
                    <div className="opacity-90">{diag.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {nodeEntries.length > 0 && (
            <div>
              <div className="text-[9.5px] uppercase text-slate-500 mb-1.5">Node Voltages</div>
              <div className="rounded-md border border-[#1f2c40] bg-[#070c14] divide-y divide-slate-800/60">
                {nodeEntries.map(([node, entry]) => (
                  <div key={node} className="flex justify-between px-2.5 py-1 text-[10.5px]">
                    <span className="text-slate-300 truncate pr-2">{node}</span>
                    <span className="text-cyan-200 tabular-nums shrink-0">{Number(entry.voltageV).toFixed(4)} V</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
