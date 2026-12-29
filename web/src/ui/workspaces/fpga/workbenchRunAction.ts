import type { WorkspaceType } from '../../../core/services/WorkspaceContext';

export type ActiveRunActionId =
  | 'auto_flow'
  | 'compile'
  | 'simulate'
  | 'synthesize'
  | 'place_and_route'
  | 'program'
  | 'verify_circuit'
  | 'toggle_circuit_sim';

export interface ActiveRunActionDescriptor {
  id: ActiveRunActionId;
  label: string;
  shortLabel: string;
  title: string;
  isRunning: boolean;
  isStopAction: boolean;
  disabled: boolean;
}

export interface ResolveActiveRunActionParams {
  activeWorkspace: WorkspaceType;
  activeCanvasView: string;
  isAutoFlowRunning: boolean;
  isJobRunning: boolean;
  isCircuitSimulating: boolean;
  isCircuitVerified?: boolean;
}

export function resolveActiveRunAction({
  activeWorkspace,
  activeCanvasView,
  isAutoFlowRunning,
  isJobRunning,
  isCircuitSimulating,
  isCircuitVerified = false,
}: ResolveActiveRunActionParams): ActiveRunActionDescriptor {
  if (activeWorkspace === 'schematic') {
    return {
      id: 'verify_circuit',
      label: isCircuitVerified ? 'Verified' : 'Verify',
      shortLabel: isCircuitVerified ? 'Verified' : 'Verify',
      title: isCircuitVerified ? 'Verified' : 'Verify',
      isRunning: false,
      isStopAction: false,
      disabled: false,
    };
  }

  if (activeWorkspace === 'logic_simulation') {
    if (isCircuitSimulating) {
      return {
        id: 'toggle_circuit_sim',
        label: 'Stop',
        shortLabel: 'Stop',
        title: 'Stop',
        isRunning: true,
        isStopAction: true,
        disabled: false,
      };
    }
    return {
      id: 'toggle_circuit_sim',
      label: 'Start',
      shortLabel: 'Start',
      title: 'Start',
      isRunning: false,
      isStopAction: false,
      disabled: false,
    };
  }

  if (activeWorkspace === 'microcontroller') {
    if (activeCanvasView === 'overview') {
      return {
        id: 'auto_flow',
        label: 'Verify & Run',
        shortLabel: 'Run',
        title: 'Verify Circuit & Open Digital Twin',
        isRunning: isAutoFlowRunning || isJobRunning,
        isStopAction: false,
        disabled: isAutoFlowRunning || isJobRunning,
      };
    }
    if (activeCanvasView === 'board') {
      return {
        id: 'simulate',
        label: 'Test Board',
        shortLabel: 'Run',
        title: 'Run Digital Twin Board Test',
        isRunning: isJobRunning,
        isStopAction: false,
        disabled: isJobRunning,
      };
    }
    if (activeCanvasView === 'sim') {
      if (isCircuitSimulating) {
        return {
          id: 'toggle_circuit_sim',
          label: 'Stop',
          shortLabel: 'Stop',
          title: 'Stop Simulation',
          isRunning: true,
          isStopAction: true,
          disabled: false,
        };
      }
      return {
        id: 'toggle_circuit_sim',
        label: 'Start',
        shortLabel: 'Start',
        title: 'Start Simulation',
        isRunning: false,
        isStopAction: false,
        disabled: false,
      };
    }
    if (activeCanvasView === 'firmware' || activeCanvasView === 'specs') {
      return {
        id: 'compile',
        label: 'Build Firmware',
        shortLabel: 'Build',
        title: 'Compile MCU Firmware',
        isRunning: isJobRunning,
        isStopAction: false,
        disabled: isJobRunning,
      };
    }
    return {
      id: 'program',
      label: 'Flash Device',
      shortLabel: 'Flash',
      title: 'Flash Firmware to MCU',
      isRunning: isJobRunning,
      isStopAction: false,
      disabled: isJobRunning,
    };
  }

  const fpgaBusy = isAutoFlowRunning || isJobRunning;

  switch (activeCanvasView) {
    case 'monaco':
      return {
        id: 'compile',
        label: 'Compile RTL',
        shortLabel: 'Compile',
        title: fpgaBusy ? 'Compiling RTL...' : 'Compile RTL',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    case 'waveform':
      return {
        id: 'simulate',
        label: 'Simulate Waves',
        shortLabel: 'Sim',
        title: fpgaBusy ? 'Running Simulation...' : 'Run Waveform Simulation',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    case 'rtl_viewer':
      return {
        id: 'synthesize',
        label: 'Synthesize RTL',
        shortLabel: 'Synth',
        title: fpgaBusy ? 'Running Synthesis...' : 'Run RTL Synthesis',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    case 'digital_twin':
    case 'board':
      return {
        id: 'simulate',
        label: 'Simulate Board',
        shortLabel: 'Sim',
        title: fpgaBusy ? 'Running Board Simulation...' : 'Run Digital Twin Simulation',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    case 'pin_planner':
    case 'timing_studio':
    case 'floorplan_studio':
      return {
        id: 'place_and_route',
        label: 'Place & Route',
        shortLabel: 'P&R',
        title: fpgaBusy ? 'Running Place & Route...' : 'Run Place & Route',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    case 'hardware_manager':
      return {
        id: 'program',
        label: 'Program Board',
        shortLabel: 'Flash',
        title: fpgaBusy ? 'Programming Board...' : 'Program FPGA Bitstream',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
    default:
      return {
        id: 'auto_flow',
        label: 'Auto Full Flow',
        shortLabel: 'Run',
        title: fpgaBusy ? 'Running Auto Full Flow...' : 'Run Auto Full Flow',
        isRunning: fpgaBusy,
        isStopAction: false,
        disabled: fpgaBusy,
      };
  }
}

export function isFpgaStudioRailActive(
  studioView: string,
  activeWorkspace: WorkspaceType,
  activeCanvasView: string
): boolean {
  if (activeWorkspace !== 'fpga_development') return false;
  if (activeCanvasView === studioView) return true;
  if (studioView === 'digital_twin' && activeCanvasView === 'board') return true;
  if (studioView === 'timing_studio' && activeCanvasView === 'floorplan_studio') return true;
  return false;
}
