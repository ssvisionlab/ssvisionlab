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
  buildLocalSimulationSnapshot,
  fetchSimulate,
  serializeCircuitForSimulate,
} from '../../core/api/simulateClient';

export type LabDockTab = 'derivation' | 'cro' | 'logic' | 'diagnostics';

export interface CroChannelState {
  enabled: boolean;
  voltsPerDiv: number;
  coupling: CroCoupling;
  offsetDiv: number;
}

export interface LabInstrumentsState {
  dockOpen: boolean;
  activeDockTab: LabDockTab;
  dockHeightPx: number;
  cro: {
    timePerDivSec: number;
    channels: Record<CroChannelId, CroChannelState>;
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
  lastResponse: SimulateResponsePayload | null;
  isSimulating: boolean;
  simTick: number;
}

const DEFAULT_STATE: LabInstrumentsState = {
  dockOpen: false,
  activeDockTab: 'cro',
  dockHeightPx: 256,
  cro: {
    timePerDivSec: 0.0005, // 500 us/div (10 divs = 5 ms window)
    channels: {
      CH1: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
      CH2: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
      CH3: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
      CH4: { enabled: true, voltsPerDiv: 2, coupling: 'DC', offsetDiv: 0 },
    },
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
    position: { x: 24, y: 76 },
  },
  probeMode: false,
  lastResponse: null,
  isSimulating: false,
  simTick: 0,
};

let state: LabInstrumentsState = DEFAULT_STATE;
const listeners = new Set<() => void>();
let beepCtx: AudioContext | null = null;
let lastBeepAt = 0;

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

export function useLabInstruments(): LabInstrumentsState {
  const [snap, setSnap] = useState<LabInstrumentsState>(() => state);
  useEffect(() => {
    setSnap(state);
    return subscribeLabInstruments(() => setSnap(state));
  }, []);
  return snap;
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
  state = { ...state, dockHeightPx: Math.min(460, Math.max(170, Math.round(heightPx))) };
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
  state = { ...state, probeMode: active };
  if (workspace) {
    (workspace as any).probeMode = active;
    workspace.emit?.('probeModeChange' as any, { active });
    workspace.updateRender?.();
  }
  emit();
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
  });
  const local = buildLocalSimulationSnapshot(workspace, payload);
  state = {
    ...state,
    lastResponse: local,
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
  signal?: AbortSignal
): Promise<SimulateResponsePayload> {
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
  });
  state = { ...state, isSimulating: true };
  emit();

  try {
    const res = await fetchSimulate(workspace, payload, signal);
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
      };
    }
    state = {
      ...state,
      isSimulating: false,
      lastResponse: res,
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
    state = { ...state, isSimulating: false, lastResponse: fallback, simTick: state.simTick + 1 };
    emit();
    return fallback;
  }
}
