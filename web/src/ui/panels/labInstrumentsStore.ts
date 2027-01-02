import { useEffect, useState } from 'react';
import {
  type CroChannelId,
  type CroCoupling,
  type CroRunMode,
  type DmmMode,
  type SimulateResponsePayload,
  type TriggerEdge,
  CRO_PRETRIGGER_FRACTION,
  CRO_VISIBLE_DIVISIONS,
  averageSimulateResponses,
  buildLocalSimulationSnapshot,
  fetchSimulate,
  serializeCircuitForSimulate,
} from '../../core/api/simulateClient';
import { getRealWorldPhysicsSettings } from '../../core/api/realWorldPhysicsSettings';
import { computeCircuitSimulationSignature } from '../../electronics/electrical/circuitVerification';

export type LabDockTab = 'derivation' | 'cro' | 'logic' | 'diagnostics' | 'psu' | 'siggen';

export interface CroChannelState {
  enabled: boolean;
  voltsPerDiv: number;
  coupling: CroCoupling;
  offsetDiv: number;
  probeAttenuation: '1x' | '10x';
}

export interface LabInstrumentsState {
  dockOpen: boolean;
  activeDockTab: LabDockTab;
  dockHeightPx: number;
  cro: {
    timePerDivSec: number;
    channels: Record<CroChannelId, CroChannelState>;
    nodeAssignments: Partial<Record<'CH1' | 'CH2', string>>;
    averageCount: 1 | 4 | 16;
    triggerSource: CroChannelId;
    triggerLevelV: number;
    triggerEdge: TriggerEdge;
    runMode: CroRunMode;
    xyMode: boolean;
    singleArmed: boolean;
  };
  dmm: {
    open: boolean;
    mode: DmmMode;
    dialPosition: string;
    hold: boolean;
    backlight: boolean;
    redNode: string | null;
    blackNode: string | null;
    currentWireId: string | null;
    pickTarget: 'red' | 'black' | 'current' | null;
    beepEnabled: boolean;
    position: { x: number; y: number };
  };
  probeMode: boolean;
  croPickTarget: 'CH1' | 'CH2' | null;
  lastResponse: SimulateResponsePayload | null;
  responseDesignSignature: string | null;
  responseWorkspace: any | null;
  dmmReadingStale: boolean;
  isSimulating: boolean;
  simTick: number;
}

const DEFAULT_STATE: LabInstrumentsState = {
  dockOpen: false,
  activeDockTab: 'cro',
  dockHeightPx: 340,
  cro: {
    timePerDivSec: 0.0005, // 500 us/div (10 divs = 5 ms window)
    channels: {
      CH1: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
      CH2: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
      CH3: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
      CH4: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0, probeAttenuation: '10x' },
    },
    nodeAssignments: {},
    averageCount: 1,
    triggerSource: 'CH1',
    triggerLevelV: 0,
    triggerEdge: 'rising',
    runMode: 'run',
    xyMode: false,
    singleArmed: false,
  },
  dmm: {
    open: false,
    mode: 'vdc',
    dialPosition: 'dcv_20',
    hold: false,
    backlight: false,
    redNode: null,
    blackNode: null,
    currentWireId: null,
    pickTarget: null,
    beepEnabled: true,
    position: { x: -1, y: -1 },
  },
  probeMode: false,
  croPickTarget: null,
  lastResponse: null,
  responseDesignSignature: null,
  responseWorkspace: null,
  dmmReadingStale: false,
  isSimulating: false,
  simTick: 0,
};

let state: LabInstrumentsState = DEFAULT_STATE;
const listeners = new Set<() => void>();
let beepCtx: AudioContext | null = null;
let lastBeepAt = 0;
let simulationRequestId = 0;

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function getLabInstrumentsState(): LabInstrumentsState {
  return state;
}

export function subscribeLabInstruments(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLabInstruments(workspace?: any): LabInstrumentsState {
  const [snap, setSnap] = useState<LabInstrumentsState>(() => state);
  useEffect(() => {
    if (workspace && state.responseWorkspace !== workspace) resetLabSimulation(workspace);
    setSnap(state);
    return subscribeLabInstruments(() => setSnap(state));
  }, [workspace]);
  return snap;
}

export function resetLabSimulation(workspace?: any): void {
  simulationRequestId += 1;
  state = {
    ...state,
    lastResponse: null,
    responseDesignSignature: null,
    responseWorkspace: workspace || null,
    dmmReadingStale: true,
    isSimulating: false,
    simTick: state.simTick + 1,
    probeMode: false,
    croPickTarget: null,
    cro: {
      ...state.cro,
      nodeAssignments: {},
      runMode: 'stop',
      singleArmed: false,
    },
    dmm: {
      ...state.dmm,
      redNode: null,
      blackNode: null,
      currentWireId: null,
      pickTarget: null,
      hold: false,
    },
  };
  if (workspace) {
    workspace.simulationSummary = null;
    workspace.highlightedComponentIds = [];
    workspace.highlightedStepEquation = '';
    workspace.emit?.('stateChange', { reason: 'simulation_reset' });
  }
  emit();
}

export function clearDmmReading(): void {
  simulationRequestId += 1;
  state = { ...state, dmmReadingStale: true };
  emit();
}

export function openLabDock(tab: LabDockTab): void {
  state = { ...state, dockOpen: true, activeDockTab: tab };
  emit();
}

export function setLabDockOpen(open: boolean): void {
  state = { ...state, dockOpen: open };
  emit();
}

export function setLabDockTab(tab: LabDockTab): void {
  state = { ...state, dockOpen: true, activeDockTab: tab };
  emit();
}

export function setLabDockHeight(heightPx: number): void {
  state = { ...state, dockHeightPx: Math.min(460, Math.max(320, Math.round(heightPx))) };
  emit();
}

export function updateCroSettings(patch: Partial<LabInstrumentsState['cro']>): void {
  state = {
    ...state,
    cro: {
      ...state.cro,
      ...patch,
    },
  };
  emit();
}

export function updateCroChannel(channel: CroChannelId, patch: Partial<CroChannelState>): void {
  state = {
    ...state,
    cro: {
      ...state.cro,
      channels: {
        ...state.cro.channels,
        [channel]: {
          ...state.cro.channels[channel],
          ...patch,
        },
      },
    },
  };
  emit();
}

export function setDmmOpen(open: boolean): void {
  state = {
    ...state,
    dmm: {
      ...state.dmm,
      open,
      pickTarget: open ? state.dmm.pickTarget : null,
    },
  };
  emit();
}

export function updateDmmState(patch: Partial<LabInstrumentsState['dmm']>): void {
  state = {
    ...state,
    dmm: {
      ...state.dmm,
      ...patch,
    },
  };
  emit();
}

export function setProbeMode(active: boolean, workspace?: any): void {
  state = {
    ...state,
    probeMode: active,
    croPickTarget: active ? state.croPickTarget || 'CH1' : null,
  };
  if (workspace) {
    (workspace as any).probeMode = active;
    workspace.emit?.('probeModeChange' as any, { active });
    workspace.updateRender?.();
  }
  emit();
}

export function armCroProbe(channel: 'CH1' | 'CH2', workspace?: any): void {
  state = { ...state, probeMode: true, croPickTarget: channel };
  if (workspace) {
    workspace.probeMode = true;
    workspace.emit?.('probeModeChange' as any, { active: true });
    workspace.updateRender?.();
  }
  emit();
}

export function assignCroProbeNode(nodeKey: string, workspace?: any): boolean {
  const channel = state.croPickTarget;
  if (!channel) return false;
  state = {
    ...state,
    probeMode: false,
    croPickTarget: null,
    cro: {
      ...state.cro,
      nodeAssignments: { ...state.cro.nodeAssignments, [channel]: nodeKey },
    },
  };
  if (workspace) {
    workspace.probeMode = false;
    workspace.emit?.('probeModeChange' as any, { active: false });
    workspace.updateRender?.();
  }
  emit();
  return true;
}

export function assignDmmProbeNode(nodeKey: string): void {
  const target = state.dmm.pickTarget;
  if (target !== 'red' && target !== 'black') return;
  state = {
    ...state,
    dmm: {
      ...state.dmm,
      redNode: target === 'red' ? nodeKey : state.dmm.redNode,
      blackNode: target === 'black' ? nodeKey : state.dmm.blackNode,
      pickTarget: null,
    },
  };
  emit();
}

export function assignDmmProbeWire(wireId: string): void {
  if (state.dmm.pickTarget !== 'current') return;
  state = {
    ...state,
    dmm: {
      ...state.dmm,
      currentWireId: wireId,
      pickTarget: null,
    },
  };
  emit();
}

export function playContinuityBeep(enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastBeepAt < 650) return;
  lastBeepAt = now;
  try {
    const AudioCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtor) return;
    if (!beepCtx) beepCtx = new AudioCtor();
    if (beepCtx.state === 'suspended') {
      void beepCtx.resume().catch(() => undefined);
    }
    const osc = beepCtx.createOscillator();
    const gain = beepCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 2150;
    gain.gain.value = 0.04;
    osc.connect(gain);
    gain.connect(beepCtx.destination);
    osc.start();
    osc.stop(beepCtx.currentTime + 0.14);
  } catch {
    // Autoplay or headless environments gracefully ignore audio errors
  }
}

export function refreshLabSimulationLocal(workspace: any): SimulateResponsePayload {
  const components = workspace?.componentManager?.getAllComponents?.() || [];
  const wires = workspace?.wireManager?.getWires?.() || [];
  const responseDesignSignature = computeCircuitSimulationSignature(components, wires);
  const durationSec = Math.max(
    1e-5,
    (state.cro.timePerDivSec * CRO_VISIBLE_DIVISIONS) / (1 - CRO_PRETRIGGER_FRACTION)
  );
  const payload = serializeCircuitForSimulate(workspace, {
    durationSec,
    sampleCount: 320,
    dmmMode: state.dmm.mode,
    redNode: state.dmm.redNode,
    blackNode: state.dmm.blackNode,
    wireId: state.dmm.currentWireId,
    croChannels: Object.entries(state.cro.nodeAssignments)
      .filter((entry): entry is ['CH1' | 'CH2', string] => Boolean(entry[1]))
      .map(([channel, nodeKey]) => ({
        channel,
        nodeKey,
        probeAttenuation: state.cro.channels[channel].probeAttenuation,
        voltsPerDiv: state.cro.channels[channel].voltsPerDiv,
      })),
      croProbeAttenuation: {
        CH1: state.cro.channels.CH1.probeAttenuation,
        CH2: state.cro.channels.CH2.probeAttenuation,
      },
      croProbeVoltsPerDiv: {
        CH1: state.cro.channels.CH1.voltsPerDiv,
        CH2: state.cro.channels.CH2.voltsPerDiv,
      },
    currentRange: state.dmm.dialPosition.includes('10') ? '10A' : 'mA',
  });
  const local = buildLocalSimulationSnapshot(workspace, payload);
  state = {
    ...state,
    lastResponse: local,
    responseDesignSignature,
    responseWorkspace: workspace,
    dmmReadingStale: false,
    simTick: state.simTick + 1,
  };
  if (local.dmm.continuityBeep && state.dmm.open && state.dmm.mode === 'continuity') {
    playContinuityBeep(state.dmm.beepEnabled);
  }
  emit();
  return local;
}

export async function runLabSimulationRequest(
  workspace: any,
  signal?: AbortSignal,
  options: { averageCount?: 1 | 4 | 16 } = {},
): Promise<SimulateResponsePayload> {
  const requestId = ++simulationRequestId;
  const durationSec = Math.max(
    1e-5,
    (state.cro.timePerDivSec * CRO_VISIBLE_DIVISIONS) / (1 - CRO_PRETRIGGER_FRACTION)
  );
  const payload = serializeCircuitForSimulate(workspace, {
    durationSec,
    sampleCount: 320,
    dmmMode: state.dmm.mode,
    redNode: state.dmm.redNode,
    blackNode: state.dmm.blackNode,
    wireId: state.dmm.currentWireId,
    croChannels: Object.entries(state.cro.nodeAssignments)
      .filter((entry): entry is ['CH1' | 'CH2', string] => Boolean(entry[1]))
      .map(([channel, nodeKey]) => ({
        channel,
        nodeKey,
        probeAttenuation: state.cro.channels[channel].probeAttenuation,
        voltsPerDiv: state.cro.channels[channel].voltsPerDiv,
      })),
      croProbeAttenuation: {
        CH1: state.cro.channels.CH1.probeAttenuation,
        CH2: state.cro.channels.CH2.probeAttenuation,
      },
      croProbeVoltsPerDiv: {
        CH1: state.cro.channels.CH1.voltsPerDiv,
        CH2: state.cro.channels.CH2.voltsPerDiv,
      },
    currentRange: state.dmm.dialPosition.includes('10') ? '10A' : 'mA',
  });
  const components = workspace?.componentManager?.getAllComponents?.() || [];
  const wires = workspace?.wireManager?.getWires?.() || [];
  const responseDesignSignature = computeCircuitSimulationSignature(components, wires);
  state = {
    ...state,
    responseWorkspace: workspace,
    dmmReadingStale: true,
    lastResponse: state.responseWorkspace === workspace ? state.lastResponse : null,
    responseDesignSignature:
      state.responseWorkspace === workspace ? state.responseDesignSignature : null,
    isSimulating: true,
  };
  emit();

  try {
    const physicsSettings = getRealWorldPhysicsSettings();
    const requestedAverageCount = options.averageCount ?? 1;
    const averageCount = physicsSettings.includeRealWorld && physicsSettings.config.enable_noise
      ? requestedAverageCount
      : 1;
    const captures: SimulateResponsePayload[] = [];
    const seedBase = physicsSettings.config.seed ?? Date.now() + requestId * 31;
    for (let index = 0; index < averageCount; index += 1) {
      if (signal?.aborted) break;
      captures.push(await fetchSimulate(
        workspace,
        payload,
        signal,
        averageCount > 1 ? { seed: seedBase + index } : undefined,
      ));
    }
    const res = averageCount > 1 && captures.length > 0
      ? averageSimulateResponses(captures)
      : captures[0] || buildLocalSimulationSnapshot(workspace, payload);
    if (requestId !== simulationRequestId) return res;
    const currentComponents = workspace?.componentManager?.getAllComponents?.() || [];
    const currentWires = workspace?.wireManager?.getWires?.() || [];
    if (
      computeCircuitSimulationSignature(currentComponents, currentWires) !==
      responseDesignSignature
    ) {
      state = {
        ...state,
        isSimulating: false,
        lastResponse: null,
        responseDesignSignature: null,
        dmmReadingStale: true,
        simTick: state.simTick + 1,
      };
      emit();
      return res;
    }
    if (workspace && (res.componentMetrics || res.internalComponentMetrics)) {
      const prev = workspace.simulationSummary || {};
      workspace.simulationSummary = {
        ...prev,
        componentMetrics: {
          ...prev.componentMetrics,
          ...res.componentMetrics,
        },
        ...(res.internalComponentMetrics
          ? {
              internalComponentMetrics: {
                ...prev.internalComponentMetrics,
                ...res.internalComponentMetrics,
              },
            }
          : {}),
        ...(res.actualValues
          ? { actualValues: { ...prev.actualValues, ...res.actualValues } }
          : {}),
        ...(res.noiseMetrics ? { noiseMetrics: res.noiseMetrics } : {}),
      };
    }
    state = {
      ...state,
      responseWorkspace: workspace,
      isSimulating: false,
      lastResponse: res,
      responseDesignSignature,
      simTick: state.simTick + 1,
      cro: state.cro.singleArmed ? { ...state.cro, singleArmed: false, runMode: 'stop' } : state.cro,
    };
    if (res.dmm.continuityBeep && state.dmm.open && state.dmm.mode === 'continuity') {
      playContinuityBeep(state.dmm.beepEnabled);
    }
    emit();
    return res;
  } catch {
    const fallback = buildLocalSimulationSnapshot(workspace, payload);
    if (requestId !== simulationRequestId) return fallback;
    const currentComponents = workspace?.componentManager?.getAllComponents?.() || [];
    const currentWires = workspace?.wireManager?.getWires?.() || [];
    if (
      computeCircuitSimulationSignature(currentComponents, currentWires) !==
      responseDesignSignature
    ) {
      state = {
        ...state,
        isSimulating: false,
        lastResponse: null,
        responseDesignSignature: null,
        dmmReadingStale: true,
        simTick: state.simTick + 1,
      };
      emit();
      return fallback;
    }
    state = {
      ...state,
      responseWorkspace: workspace,
      dmmReadingStale: false,
      isSimulating: false,
      lastResponse: fallback,
      responseDesignSignature,
      simTick: state.simTick + 1,
    };
    emit();
    return fallback;
  }
}
