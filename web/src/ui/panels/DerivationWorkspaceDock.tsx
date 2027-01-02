import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  ListChecks,
  SlidersHorizontal,
  Activity,
  Binary,
  Gauge,
  AlertTriangle,
  Crosshair,
  ChevronDown,
  Zap,
  Waves,
} from 'lucide-react';
import type { SolveValue } from '../../core/kernel/EngineeringAPI';
import {
  computeCircuitDesignSignature,
  verifyCircuitDesign,
} from '../../electronics/electrical/circuitVerification';
import { parseElectricalValue } from '../../electronics/electrical/realWorldSpecs';
import { UpdateComponentPropertiesCommand } from '../../editor/commands/Command';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { DEFAULT_SIGGEN_SETTINGS, type SignalGenSettings } from '../../lab/labWorkbenchModel';
import type { SimulationDiagnostic } from '../../core/api/simulateClient';
import type { ExplainLevel } from './circuitExplainEngine';
import {
  closeDerivationSession,
  extractPrimaryMna,
  formatSceneEquation,
  getDerivationState,
  setDerivationExplainLevel,
  setDerivationStepIndex,
  subscribeDerivationStore,
  toggleDerivationRightPanel,
  type DerivationSessionState,
} from './derivationStore';
import { VirtualCroPanel, DiagnosticsListPanel } from './VirtualCroPanel';
import { FloatingDmmWidget } from './FloatingDmmWidget';
import { WanptekPsuFaceplate } from './WanptekPsuFaceplate';
import { SiglentSdg2042xGenerator } from './SiglentSdg2042xGenerator';
import {
  openLabDock,
  refreshLabSimulationLocal,
  setDmmOpen,
  setLabDockHeight,
  setLabDockOpen,
  setLabDockTab,
  setProbeMode,
  useLabInstruments,
} from './labInstrumentsStore';

type PlaybackSpeed = 0.5 | 1 | 2;
const SPEEDS: readonly PlaybackSpeed[] = [0.5, 1, 2];

function updateSourceProperties(workspace: any, component: any, patch: Record<string, unknown>): void {
  const nextProperties = { ...(component.properties || {}), ...patch };
  workspace.commandManager.execute(
    new UpdateComponentPropertiesCommand(
      workspace,
      [{ componentId: component.id, newProperties: nextProperties }],
      () => {
        refreshLabSimulationLocal(workspace);
      }
    )
  );
}

export function useDerivationSession(workspace?: any): DerivationSessionState {
  const [snap, setSnap] = useState<DerivationSessionState>(() => getDerivationState());
  const designSignature = workspace
    ? computeCircuitDesignSignature(
        workspace.componentManager?.getAllComponents?.() || [],
        workspace.wireManager?.getWires?.() || []
      )
    : '';
  const isStale = Boolean(
    snap.isOpen &&
    workspace &&
    snap.workspace === workspace &&
    snap.designSignature &&
    snap.designSignature !== designSignature
  );

  useEffect(() => {
    setSnap(getDerivationState());
    return subscribeDerivationStore(() => {
      setSnap(getDerivationState());
    });
  }, []);

  useEffect(() => {
    if (isStale) closeDerivationSession();
  }, [isStale]);

  if (isStale) return { ...snap, isOpen: false };
  if (!snap.isOpen || !snap.result || snap.scenes.length === 0) {
    return snap;
  }
  if (workspace && snap.workspace && snap.workspace !== workspace) {
    return { ...snap, isOpen: false };
  }
  return snap;
}

function formatParamValue(val: SolveValue | undefined, unit: 'V' | 'A' | 'W'): string {
  if (val === undefined || val === null) return '—';
  if (typeof val !== 'number') {
    return `${val.mag.toFixed(3)} ${unit} ∠${val.deg.toFixed(1)}°`;
  }
  if (!Number.isFinite(val)) return '—';
  const ax = Math.abs(val);
  if (unit === 'A') {
    if (ax >= 1) return `${val.toFixed(3)} A`;
    if (ax >= 1e-3) return `${(val * 1e3).toFixed(2)} mA`;
    return `${(val * 1e6).toFixed(1)} µA`;
  }
  if (unit === 'W') {
    if (ax >= 1) return `${val.toFixed(3)} W`;
    if (ax >= 1e-3) return `${(val * 1e3).toFixed(2)} mW`;
    return `${(val * 1e6).toFixed(1)} µW`;
  }
  return `${val.toFixed(3)} V`;
}

/**
 * Renders an equation string with semantic EDA syntax highlighting:
 * Voltages (V) in cyan, Currents (I) in emerald, Resistance/Impedance (R/Z/Ω) in amber.
 */
const ColorCodedEquation: React.FC<{ equation: string }> = ({ equation }) => {
  const tokens = useMemo(() => {
    const parts = equation.split(/(\s+|[=+\-*/()])/g);
    return parts.map((part, idx) => {
      if (/^V[A-Za-z0-9_()]*$|V$/i.test(part) || /\d+(?:\.\d+)?\s*(?:m?V)\b/i.test(part)) {
        return <span key={idx} className="text-sky-300 font-semibold">{part}</span>;
      }
      if (/^I[A-Za-z0-9_()]*$|I$/i.test(part) || /\d+(?:\.\d+)?\s*(?:µ|u|m)?A\b/i.test(part)) {
        return <span key={idx} className="text-emerald-300 font-semibold">{part}</span>;
      }
      if (/^R[A-Za-z0-9_()]*$|[kMµ]?Ω/i.test(part)) {
        return <span key={idx} className="text-amber-300 font-semibold">{part}</span>;
      }
      if (/^P[A-Za-z0-9_()]*$|\d+(?:\.\d+)?\s*(?:m|µ)?W\b/i.test(part)) {
        return <span key={idx} className="text-rose-300 font-semibold">{part}</span>;
      }
      if (/^(KVL|KCL|Ohm|Thevenin|Norton):?$/i.test(part)) {
        return <span key={idx} className="text-cyan-400 font-bold">{part}</span>;
      }
      return <span key={idx} className="text-slate-200">{part}</span>;
    });
  }, [equation]);

  return (
    <div className="px-2.5 py-1.5 rounded-lg bg-[#060a14] border border-[#1d2840] font-mono text-[11.5px] leading-snug overflow-x-auto whitespace-nowrap">
      {tokens}
    </div>
  );
};

export const DerivationBottomPlayer: React.FC<{
  workspace?: any;
  dock?: 'bottom' | 'side';
  onOpenComponentLibrary?: () => void;
}> = ({ workspace, dock = 'bottom', onOpenComponentLibrary }) => {
  const isSideDock = dock === 'side';
  const session = useDerivationSession(workspace);
  const lab = useLabInstruments(workspace);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [isMuted, setIsMuted] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resizeStartRef = useRef<{ startY: number; startH: number } | null>(null);

  const scenes = session.scenes;
  const safeIdx = Math.min(session.activeIndex, Math.max(0, scenes.length - 1));
  const activeScene = scenes[safeIdx];
  const hasDerivation = Boolean(session.isOpen && activeScene);
  const simulationDiagnostics = lab.lastResponse?.diagnostics || [];
  const components = workspace?.componentManager?.getAllComponents?.() || [];
  const wires = workspace?.wireManager?.getWires?.() || [];
  const componentLabels = useMemo(() => buildComponentLabelMap(components), [components]);
  const selectedIds = new Set<string>(workspace?.selection?.selectedComponentIds || []);
  const dcSources = components.filter((component: any) =>
    ['dc_voltage', 'power_source'].includes(String(component.definitionId || '').toLowerCase())
  );
  const functionGenerators = components.filter(
    (component: any) => String(component.definitionId || '').toLowerCase() === 'function_generator'
  );
  const psuSource = dcSources.find((component: any) => selectedIds.has(component.id)) || dcSources[0] || null;
  const sigGenSource =
    functionGenerators.find((component: any) => selectedIds.has(component.id)) || functionGenerators[0] || null;
  const psuProperties = psuSource?.properties || {};
  const sigGenProperties = sigGenSource?.properties || {};
  const psuVoltageV = parseElectricalValue(psuProperties.voltage, 5);
  const psuCurrentLimitA = Math.max(0.1, parseElectricalValue(psuProperties.maxSafeCurrent, 3));
  const psuOutputEnabled = psuProperties.outputEnabled !== false;
  const psuOcpEnabled = psuProperties.ocpEnabled !== false;
  const psuProtectionTripped = psuProperties.protectionTripped === true;
  const simulationMetrics = {
    ...(lab.lastResponse?.componentMetrics || {}),
    ...(workspace?.simulationSummary?.componentMetrics || {}),
  };
  const psuMetrics = psuSource ? simulationMetrics[psuSource.id] : undefined;
  const psuMeasuredCurrentA =
    typeof psuMetrics?.currentMa === 'number' ? Math.abs(psuMetrics.currentMa) / 1000 : null;
  const psuMeasuredVoltageV =
    typeof psuMetrics?.voltageAcrossV === 'number'
      ? Math.abs(psuMetrics.voltageAcrossV)
      : psuOutputEnabled
        ? psuVoltageV
        : 0;
  const frequencyMultipliers: Record<string, number> = { Hz: 1, kHz: 1e3, MHz: 1e6 };
  const sigGenFrequencyHz =
    sigGenProperties.freq_hz !== undefined || sigGenProperties.frequencyHz !== undefined
      ? parseElectricalValue(sigGenProperties.freq_hz ?? sigGenProperties.frequencyHz, 1000)
      : parseElectricalValue(sigGenProperties.frequency, 1) *
        (frequencyMultipliers[String(sigGenProperties.frequencyUnit || 'kHz')] || 1e3);
  const sigGenWaveform = ['sine', 'square', 'triangle', 'pulse'].includes(
    String(sigGenProperties.waveform || '').toLowerCase()
  )
    ? (String(sigGenProperties.waveform).toLowerCase() as SignalGenSettings['waveform'])
    : DEFAULT_SIGGEN_SETTINGS.waveform;
  const sigGenSettings: SignalGenSettings = sigGenSource
    ? {
        enabled: sigGenProperties.outputEnabled !== false,
        waveform: sigGenWaveform,
        frequencyHz: sigGenFrequencyHz,
        amplitudeVpp: parseElectricalValue(sigGenProperties.amplitudeVpp, 5),
        offsetV: parseElectricalValue(sigGenProperties.dcOffsetV, 0),
        dutyCyclePct: parseElectricalValue(sigGenProperties.dutyCyclePct, 50),
      }
    : DEFAULT_SIGGEN_SETTINGS;
  const getConnectedPinLabel = (component: any, pin: any): string => {
    const pinName = String(pin?.name || pin?.id || '');
    const wire = wires.find((candidate: any) =>
      (candidate.from === component.id && candidate.fromPin === pinName) ||
      (candidate.to === component.id && candidate.toPin === pinName)
    );
    if (!wire) return '';
    const otherId = wire.from === component.id ? wire.to : wire.from;
    const otherPin = wire.from === component.id ? wire.toPin : wire.fromPin;
    const otherComponent = components.find((candidate: any) => candidate.id === otherId);
    const reference = componentLabels.get(otherId)?.reference || otherComponent?.name || otherId;
    return `${reference}.${otherPin}`;
  };
  const psuPins = psuSource?.pins || [];
  const positivePin =
    psuPins.find((pin: any) => /^(POS|V\+|OUT|OUTPUT|\+)/i.test(String(pin.name || pin.id || ''))) || psuPins[0];
  const negativePin =
    psuPins.find((pin: any) => /^(NEG|V-|COM|GND|−|-)/i.test(String(pin.name || pin.id || ''))) ||
    psuPins.find((pin: any) => pin !== positivePin);
  const currentLimitExceeded =
    psuMeasuredCurrentA !== null && psuMeasuredCurrentA > psuCurrentLimitA;

  useEffect(() => {
    if (!psuSource || !psuOutputEnabled || !psuOcpEnabled || psuProtectionTripped || !currentLimitExceeded) return;
    updateSourceProperties(workspace, psuSource, {
      outputEnabled: false,
      protectionTripped: true,
    });
  }, [
    workspace,
    psuSource,
    psuOutputEnabled,
    psuOcpEnabled,
    psuProtectionTripped,
    currentLimitExceeded,
  ]);

  const designSignature = workspace ? computeCircuitDesignSignature(components, wires) : '';
  const designDiagnostics = useMemo<SimulationDiagnostic[]>(
    () => workspace
      ? verifyCircuitDesign(components, wires).violations.map((violation) => ({
        id: violation.id,
        code: violation.ruleId.includes('short')
          ? 'short_circuit'
          : violation.ruleId.includes('overcurrent')
            ? 'overcurrent'
            : violation.ruleId,
        severity: violation.severity.toLowerCase() as SimulationDiagnostic['severity'],
        message: violation.description,
        ...(violation.componentId ? { componentId: violation.componentId } : {}),
        ...(violation.pinName?.startsWith('wire_') ? { wireId: violation.pinName } : {}),
      }))
      : [],
    [workspace, designSignature]
  );
  const diagnostics = simulationDiagnostics.length > 0 ? simulationDiagnostics : designDiagnostics;
  const errCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.length - errCount;

  // Auto-select derivation tab when a derivation session opens
  useEffect(() => {
    if (hasDerivation && !lab.dockOpen) {
      setLabDockTab('derivation');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDerivation]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!resizeStartRef.current) return;
      const delta = resizeStartRef.current.startY - e.clientY;
      setLabDockHeight(resizeStartRef.current.startH + delta);
    };
    const onUp = () => {
      resizeStartRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const activeCaption = useMemo(() => {
    if (!activeScene) return '';
    if (session.explainLevel === 'kids') return activeScene.kids_caption;
    if (session.explainLevel === 'pro') return activeScene.pro_caption;
    return activeScene.student_caption;
  }, [activeScene, session.explainLevel]);

  // Web Speech TTS narration synced to play state & active step
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (hasDerivation && !isMuted && isPlaying && activeCaption) {
      const utter = new SpeechSynthesisUtterance(activeCaption);
      utter.rate = speed === 2 ? 1.25 : speed === 0.5 ? 0.85 : 1.0;
      window.speechSynthesis.speak(utter);
    }
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [hasDerivation, isMuted, isPlaying, activeCaption, speed]);

  // Auto-advance timer when playing
  useEffect(() => {
    if (!hasDerivation || !isPlaying || !activeScene) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const duration = Math.max(1200, Math.round((activeScene.duration_ms || 2800) / speed));
    timerRef.current = setTimeout(() => {
      if (safeIdx < scenes.length - 1) {
        setDerivationStepIndex(safeIdx + 1);
      } else {
        setIsPlaying(false);
      }
    }, duration);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [hasDerivation, isPlaying, activeScene, safeIdx, scenes.length, speed]);

  const effectiveTab =
    lab.activeDockTab === 'derivation' && !hasDerivation ? 'cro' : lab.activeDockTab;

  const isDrawerOpen = lab.dockOpen || (hasDerivation && lab.activeDockTab === 'derivation');

  return (
    <>
      <FloatingDmmWidget workspace={workspace} />

      <section
        data-testid={isSideDock ? 'lab-side-dock' : 'lab-bottom-dock'}
        aria-label="Virtual Lab Instruments Dock"
        style={!isSideDock && isDrawerOpen ? { height: lab.dockHeightPx } : undefined}
        className={
          isSideDock
            ? 'flex-1 min-h-0 bg-[#080d18] border-b border-[#1d2840] flex flex-col select-none overflow-hidden'
            : 'shrink-0 bg-[#080d18] border-t border-[#1d2840] flex flex-col select-none z-20'
        }
      >
        {/* Top Resize Handle when open (bottom dock only) */}
        {!isSideDock && isDrawerOpen && (
          <div
            onPointerDown={(e) => {
              resizeStartRef.current = { startY: e.clientY, startH: lab.dockHeightPx };
            }}
            className="h-1 w-full cursor-row-resize hover:bg-[#38BDF8]/40 transition-colors shrink-0"
          />
        )}

        {/* Unified Dock Tab Bar / Compact Bench Launcher */}
        <div
          className={
            isSideDock
              ? 'px-2 py-1.5 bg-[#060a13] border-b border-[#182235] flex flex-wrap items-center justify-between gap-1 shrink-0'
              : 'h-8 px-2 bg-[#060a13] border-b border-[#182235] flex items-center justify-between gap-2 shrink-0'
          }
        >
          <div className={isSideDock ? 'flex flex-wrap items-center gap-1 min-w-0' : 'flex items-center gap-1 min-w-0 overflow-x-auto'}>
            <button
              type="button"
              onClick={() => openLabDock('cro')}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                isDrawerOpen && effectiveTab === 'cro'
                  ? 'bg-[#162640] border-[#38BDF8]/50 text-[#38BDF8]'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
              }`}
            >
              <Activity className="w-3 h-3" />
              Virtual CRO
            </button>

            <button
              type="button"
              onClick={() => openLabDock('psu')}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                isDrawerOpen && effectiveTab === 'psu'
                  ? 'bg-rose-500/10 border-rose-400/50 text-rose-300'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
              }`}
            >
              <Zap className="w-3 h-3" />
              Bench PSU
            </button>

            <button
              type="button"
              onClick={() => openLabDock('siggen')}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                isDrawerOpen && effectiveTab === 'siggen'
                  ? 'bg-orange-500/10 border-orange-400/50 text-orange-300'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
              }`}
            >
              <Waves className="w-3 h-3" />
              Signal Gen
            </button>

            <button
              type="button"
              onClick={() => openLabDock('logic')}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                isDrawerOpen && effectiveTab === 'logic'
                  ? 'bg-[#122b26] border-emerald-400/50 text-emerald-300'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
              }`}
            >
              <Binary className="w-3 h-3" />
              Logic Analyzer
            </button>

            <button
              type="button"
              onClick={() => openLabDock('diagnostics')}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                isDrawerOpen && effectiveTab === 'diagnostics'
                  ? 'bg-[#2a1f10] border-amber-400/50 text-amber-300'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              Diagnostics
              {diagnostics.length > 0 && (
                <span
                  className={`px-1 rounded font-mono text-[9px] tabular-nums ${
                    errCount > 0 ? 'bg-rose-500/25 text-rose-300' : 'bg-amber-500/25 text-amber-300'
                  }`}
                >
                  {errCount > 0 ? errCount : warnCount}
                </span>
              )}
            </button>

            {hasDerivation && (
              <button
                type="button"
                onClick={() => openLabDock('derivation')}
                className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer whitespace-nowrap transition-colors ${
                  isDrawerOpen && effectiveTab === 'derivation'
                    ? 'bg-[#162640] border-[#38BDF8]/50 text-[#38BDF8]'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0f172a]'
                }`}
              >
                <ListChecks className="w-3 h-3" />
                Step-by-Step Derivation
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="open-component-library"
              onClick={() => {
                if (onOpenComponentLibrary) {
                  onOpenComponentLibrary();
                } else {
                  workspace?.emit?.('toggleExplorerPanel', { open: true });
                }
              }}
              className="h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1 border border-[#1d2840] bg-transparent text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Components
            </button>
            <button
              type="button"
              onClick={() => setDmmOpen(!lab.dmm.open)}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1 border cursor-pointer whitespace-nowrap ${
                lab.dmm.open
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                  : 'bg-transparent border-[#1d2840] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Gauge className="w-3 h-3" />
              DMM
            </button>

            <button
              type="button"
              onClick={() => setProbeMode(!lab.probeMode, workspace)}
              className={`h-6 px-2 rounded text-[10px] font-semibold inline-flex items-center gap-1 border cursor-pointer whitespace-nowrap ${
                lab.probeMode
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                  : 'bg-transparent border-[#1d2840] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              Probe
            </button>

            {isDrawerOpen && (
              <button
                type="button"
                onClick={() => setLabDockOpen(false)}
                aria-label="Collapse bottom dock"
                title="Collapse dock"
                className="w-6 h-6 rounded bg-transparent hover:bg-[#162038] text-slate-400 hover:text-white flex items-center justify-center border-none cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Active Dock Body */}
        {isDrawerOpen && effectiveTab === 'cro' && (
          <div className={isSideDock ? 'flex-1 min-h-0 overflow-auto border-b border-[#182235]' : 'contents'}>
            <VirtualCroPanel workspace={workspace} mode="cro" />
          </div>
        )}

        {isDrawerOpen && effectiveTab === 'psu' && (
          <div className="flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center gap-2 p-2">
            {psuSource ? (
              <>
                <div className="w-full max-w-[720px] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
                  <span>
                    Controls <strong className="text-slate-200">{componentLabels.get(psuSource.id)?.reference || psuSource.name || psuSource.id}</strong>
                  </span>
                  <span>Wire the source pins directly on the canvas.</span>
                </div>
                <div className="w-full max-w-[720px]">
                  <WanptekPsuFaceplate
                    voltageSetV={psuVoltageV}
                    onChangeVoltageSetV={(voltage) => updateSourceProperties(workspace, psuSource, { voltage })}
                    currentLimitA={psuCurrentLimitA}
                    onChangeCurrentLimitA={(currentLimit) =>
                      updateSourceProperties(workspace, psuSource, { maxSafeCurrent: currentLimit })
                    }
                    measuredCurrentA={psuMeasuredCurrentA}
                    measuredVoltageV={psuMeasuredVoltageV}
                    protectionTripped={psuProtectionTripped}
                    outputEnabled={psuOutputEnabled}
                    onToggleOutput={() =>
                      updateSourceProperties(workspace, psuSource, {
                        outputEnabled: !psuOutputEnabled,
                        protectionTripped: false,
                      })
                    }
                    ocpEnabled={psuOcpEnabled}
                    onToggleOcp={() =>
                      updateSourceProperties(workspace, psuSource, { ocpEnabled: !psuOcpEnabled })
                    }
                    posPin={getConnectedPinLabel(psuSource, positivePin)}
                    negPin={getConnectedPinLabel(psuSource, negativePin)}
                    gndPin=""
                    activePickTerminal={null}
                    groundReferencePick={false}
                    onClickTerminal={() => {
                      workspace?.selection?.clear?.();
                      workspace?.selection?.select?.(psuSource.id);
                      workspace?.updateRender?.();
                    }}
                    readOnlyTerminals
                    className="mx-auto"
                  />
                </div>
              </>
            ) : (
              <div className="max-w-md rounded-lg border border-[#26344d] bg-[#0b1220] p-4 text-center">
                <div className="text-sm font-semibold text-slate-100">Place a DC Voltage Source to use the bench PSU</div>
                <p className="mt-1 text-xs text-slate-400">
                  Add a DC Voltage Source from the Components panel. Its voltage, output switch, current limit, and OCP are controlled here.
                </p>
              </div>
            )}
          </div>
        )}

        {isDrawerOpen && effectiveTab === 'siggen' && (
          <div className="flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center gap-2 p-2">
            {sigGenSource ? (
              <>
                <div className="w-full max-w-[700px] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
                  <span>
                    Controls <strong className="text-slate-200">{componentLabels.get(sigGenSource.id)?.reference || sigGenSource.name || sigGenSource.id}</strong>
                  </span>
                  <span>Use its OUT and COM pins on the canvas to connect the waveform.</span>
                </div>
                <div className="w-full max-w-[700px] min-h-[260px] aspect-[35/13] flex justify-center">
                  <SiglentSdg2042xGenerator
                    sigGen={sigGenSettings}
                    onChangeSigGen={(next) =>
                      updateSourceProperties(workspace, sigGenSource, {
                        waveform: next.waveform,
                        frequency: next.frequencyHz,
                        frequencyUnit: 'Hz',
                        frequencyHz: next.frequencyHz,
                        amplitudeVpp: next.amplitudeVpp,
                        dcOffsetV: next.offsetV,
                        dutyCyclePct: next.dutyCyclePct,
                        outputEnabled: next.enabled,
                      })
                    }
                    targetLabel={componentLabels.get(sigGenSource.id)?.reference || sigGenSource.name || 'Function Generator'}
                    ch1TargetLabel={componentLabels.get(sigGenSource.id)?.reference || sigGenSource.name || 'Function Generator'}
                    ch2TargetLabel="AUX"
                    className="w-full h-full min-h-[260px]"
                  />
                </div>
              </>
            ) : (
              <div className="max-w-md rounded-lg border border-[#26344d] bg-[#0b1220] p-4 text-center">
                <div className="text-sm font-semibold text-slate-100">Place a Function Generator to use the signal generator</div>
                <p className="mt-1 text-xs text-slate-400">
                  Add a Function Generator from the Components panel. Its waveform, frequency, amplitude, offset, and output switch are controlled here.
                </p>
              </div>
            )}
          </div>
        )}

        {isDrawerOpen && effectiveTab === 'logic' && (
          <div className={isSideDock ? 'flex-1 min-h-0 overflow-auto border-b border-[#182235]' : 'contents'}>
            <VirtualCroPanel workspace={workspace} mode="logic" />
          </div>
        )}

        {isDrawerOpen && effectiveTab === 'diagnostics' && (
          <div className={isSideDock ? 'flex-1 min-h-0 overflow-auto border-b border-[#182235]' : 'contents'}>
            <DiagnosticsListPanel workspace={workspace} diagnostics={diagnostics} />
          </div>
        )}

        {isDrawerOpen && effectiveTab === 'derivation' && hasDerivation && activeScene && (
          <div
            data-testid="derivation-bottom-player"
            className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-2"
          >
            {/* Top Row: Title + Level Pills + Step Counter + Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#38BDF8] whitespace-nowrap">
            STEP-BY-STEP DERIVATION PLAYER
          </span>
          <span className="px-2 py-0.5 rounded bg-[#111b2f] border border-[#22304a] font-mono text-[10px] font-semibold text-slate-200 whitespace-nowrap tabular-nums">
            Step {safeIdx + 1} of {scenes.length}
          </span>
          {activeScene.highlight_ids?.length > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-400/25 font-mono text-[10px] text-sky-300 whitespace-nowrap">
              Focus: {activeScene.highlight_ids.join(', ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Kids | Student | Pro */}
          <div className="inline-flex items-center rounded-md bg-[#060a13] border border-[#1d2840] p-0.5">
            {([
              { id: 'kids', label: 'Kids' },
              { id: 'student', label: 'Student' },
              { id: 'pro', label: 'Pro' },
            ] as Array<{ id: ExplainLevel; label: string }>).map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setDerivationExplainLevel(lvl.id)}
                className={`px-2 h-6 rounded text-[10px] font-semibold border-none cursor-pointer transition-colors whitespace-nowrap ${
                  session.explainLevel === lvl.id
                    ? 'bg-[#162038] text-[#38BDF8]'
                    : 'bg-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => toggleDerivationRightPanel()}
            title="Toggle Parameters & Step Flow Checklist"
            className={`h-7 px-2 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              session.showRightPanel
                ? 'bg-[#162038] border-[#38BDF8]/40 text-[#38BDF8]'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-300 hover:text-white'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Parameters</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              closeDerivationSession();
            }}
            aria-label="Close Derivation Player"
            title="Close Derivation Player"
            className="w-7 h-7 rounded-md bg-[#0b1220] hover:bg-[#19233a] border border-[#1d2840] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Equation + Plain-English Caption */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
        <div className="lg:col-span-5 min-w-0">
          <ColorCodedEquation equation={formatSceneEquation(activeScene, workspace)} />
        </div>
        <div className="lg:col-span-7 text-[11.5px] text-slate-300 leading-snug line-clamp-2 min-w-0">
          {activeCaption}
        </div>
      </div>

      {/* Playback Controls + Timeline Scrubber */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => {
              setIsPlaying(false);
              setDerivationStepIndex(safeIdx - 1);
            }}
            className="h-7 px-2 rounded-md bg-[#111b2f] hover:bg-[#182540] disabled:opacity-40 border border-[#22304a] text-[10.5px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <SkipBack className="w-3 h-3" />
            <span>Prev Step</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="h-7 px-2.5 rounded-md bg-[#38BDF8] hover:bg-sky-300 text-slate-950 text-[10.5px] font-bold inline-flex items-center gap-1 border-none cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            disabled={safeIdx >= scenes.length - 1}
            onClick={() => {
              setIsPlaying(false);
              setDerivationStepIndex(safeIdx + 1);
            }}
            className="h-7 px-2 rounded-md bg-[#111b2f] hover:bg-[#182540] disabled:opacity-40 border border-[#22304a] text-[10.5px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Next Step</span>
            <SkipForward className="w-3 h-3" />
          </button>
        </div>

        {/* Scrubber */}
        <div className="flex-1 min-w-[120px] flex items-center gap-2">
          <input
            type="range"
            aria-label="Derivation step timeline scrubber"
            min={0}
            max={Math.max(0, scenes.length - 1)}
            value={safeIdx}
            onChange={(e) => {
              setIsPlaying(false);
              setDerivationStepIndex(Number(e.target.value));
            }}
            className="w-full h-1.5 bg-[#1a243b] rounded-lg appearance-none cursor-pointer accent-[#38BDF8]"
          />
        </div>

        {/* Speed + TTS Audio */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex items-center rounded-md bg-[#060a13] border border-[#1d2840] p-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`px-1.5 h-6 rounded text-[10px] font-mono border-none cursor-pointer ${
                  speed === s ? 'bg-[#162038] text-[#38BDF8] font-bold' : 'bg-transparent text-slate-400'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Enable spoken narration' : 'Mute spoken narration'}
            title={isMuted ? 'Speak step captions' : 'Mute speech'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer ${
              !isMuted
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-400 hover:text-white'
            }`}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
          </div>
        )}
      </section>
    </>
  );
};

export const DerivationParametersPanel: React.FC<{ workspace?: any }> = ({ workspace }) => {
  const session = useDerivationSession(workspace);
  const mna = useMemo(() => extractPrimaryMna(session.result), [session.result]);

  if (!session.isOpen || !session.showRightPanel || !session.result) return null;

  const nodeEntries = Object.entries(mna?.nodeVoltages || {});
  const branchEntries = Object.entries(mna?.branches || {});

  return (
    <aside
      data-testid="derivation-parameters-panel"
      aria-label="All Parameters and Step Flow Checklist"
      className="hidden md:flex w-[264px] shrink-0 h-full flex-col bg-[#090e1a] border-l border-[#1d2840] text-slate-200 select-none overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-[#1d2840] bg-[#080d18] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-200 truncate">
            ALL PARAMETERS
          </span>
        </div>
        <button
          type="button"
          onClick={() => toggleDerivationRightPanel(false)}
          aria-label="Hide Parameters Panel"
          className="w-6 h-6 rounded text-slate-400 hover:text-white hover:bg-[#162038] flex items-center justify-center bg-transparent border-none cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 scrollbar-thin">
        {/* Node Voltages */}
        <div className="rounded-lg border border-[#1d2840] bg-[#060a13] overflow-hidden">
          <div className="px-2.5 py-1.5 bg-[#0c1322] border-b border-[#1d2840] text-[10px] font-bold uppercase tracking-wider text-sky-300">
            Node Voltages ({nodeEntries.length})
          </div>
          <div className="divide-y divide-[#182235]">
            {nodeEntries.length === 0 ? (
              <div className="px-2.5 py-2 text-[10.5px] text-slate-500">No node data</div>
            ) : (
              nodeEntries.map(([node, v]) => (
                <div key={node} className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-300 truncate">{node}</span>
                  <span className="text-sky-300 font-semibold tabular-nums">{formatParamValue(v, 'V')}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Branch Currents & Power Dissipation */}
        <div className="rounded-lg border border-[#1d2840] bg-[#060a13] overflow-hidden">
          <div className="px-2.5 py-1.5 bg-[#0c1322] border-b border-[#1d2840] text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Branch Currents &amp; Power
          </div>
          <div className="divide-y divide-[#182235]">
            {branchEntries.length === 0 ? (
              <div className="px-2.5 py-2 text-[10.5px] text-slate-500">No branch data</div>
            ) : (
              branchEntries.map(([id, b]) => {
                const overheated = b.type === 'R' && Math.abs(b.power_w ?? 0) > 0.25;
                return (
                  <div key={id} className="px-2.5 py-1.5 flex flex-col gap-0.5 text-[10.5px] font-mono">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-200 font-semibold truncate">{id}</span>
                      <span className="text-emerald-300 tabular-nums">
                        {formatParamValue(b.current_n1_to_n2, 'A')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">
                        ΔV {formatParamValue(b.v_drop, 'V')}
                      </span>
                      <span className={overheated ? 'text-amber-300 font-bold tabular-nums' : 'text-slate-300 tabular-nums'}>
                        P {formatParamValue(b.power_w, 'W')}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Clickable Step Flow Checklist */}
        <div className="rounded-lg border border-[#1d2840] bg-[#060a13] overflow-hidden">
          <div className="px-2.5 py-1.5 bg-[#0c1322] border-b border-[#1d2840] text-[10px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <ListChecks className="w-3 h-3 text-[#38BDF8]" />
            <span>Step Flow Checklist</span>
          </div>
          <div className="p-1.5 flex flex-col gap-1">
            {session.scenes.map((sc, idx) => {
              const isActive = idx === session.activeIndex;
              const isDone = idx < session.activeIndex;
              return (
                <button
                  key={`${sc.id}-${idx}`}
                  type="button"
                  onClick={() => setDerivationStepIndex(idx)}
                  className={`w-full text-left px-2 py-1.5 rounded-md border text-[10.5px] transition-colors cursor-pointer flex items-start gap-2 ${
                    isActive
                      ? 'bg-[#12223c] border-[#38BDF8]/55 text-white'
                      : 'bg-[#090e1a] border-[#182235] text-slate-400 hover:text-slate-200 hover:border-[#2a3b5e]'
                  }`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-full text-[9.5px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#38BDF8] text-slate-950'
                        : isDone
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-[#141d31] text-slate-400'
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="w-3 h-3" /> : idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[10px] text-sky-300 truncate">
                      {formatSceneEquation(sc, workspace)}
                    </div>
                    <div className="text-[10px] opacity-80 truncate">
                      {sc.highlight_ids?.join(', ') || `Step ${idx + 1}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
