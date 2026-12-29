import type { ProjectOperationState } from '../../components/OperationProgressBar';
import type { JobState } from './FPGAWorkbenchContext';

export interface TopBarActivity {
  status: 'running' | 'success' | 'error';
  label: string;
  detail?: string;
  progress: number;
  indeterminate?: boolean;
  source: 'external' | 'operation' | 'fpga_job' | 'mcu' | 'circuit';
}

export interface ResolveTopBarActivityInput {
  externalOperation?: ProjectOperationState | null;
  fpgaOperation?: ProjectOperationState | null;
  fpgaJob?: JobState | null;
  isFpgaAutoFlowRunning?: boolean;
  mcuActivity?: TopBarActivity | null;
  circuitActivity?: TopBarActivity | null;
}

const FPGA_STAGE_LABELS: Record<string, string> = {
  idle: 'Working',
  compiling: 'Compiling RTL',
  simulating: 'Simulating Testbench',
  synthesizing: 'Synthesizing Netlist',
  routing: 'Place & Route',
  programming: 'Programming Bitstream',
  done: 'Flow Complete',
};

export function resolveTopBarActivity(
  input: ResolveTopBarActivityInput
): TopBarActivity | null {
  const {
    externalOperation,
    fpgaOperation,
    fpgaJob,
    isFpgaAutoFlowRunning,
    mcuActivity,
    circuitActivity,
  } = input;

  // Priority 1: Active external / file / Google Drive save/import/export operations
  if (externalOperation && externalOperation.status !== 'idle') {
    return {
      status: externalOperation.status,
      label: externalOperation.label,
      detail: externalOperation.detail,
      progress: Math.max(0, Math.min(100, externalOperation.progress)),
      indeterminate: externalOperation.status === 'running' && externalOperation.progress <= 0,
      source: 'external',
    };
  }

  if (fpgaOperation && fpgaOperation.status !== 'idle') {
    return {
      status: fpgaOperation.status,
      label: fpgaOperation.label,
      detail: fpgaOperation.detail,
      progress: Math.max(0, Math.min(100, fpgaOperation.progress)),
      indeterminate: fpgaOperation.status === 'running' && fpgaOperation.progress <= 0,
      source: 'operation',
    };
  }

  // Priority 2: Running MCU firmware build / flash / erase / reset
  if (mcuActivity) {
    return mcuActivity;
  }

  // Priority 3: Running Circuit Analysis / DRC check
  if (circuitActivity) {
    return circuitActivity;
  }

  // Priority 4: Active FPGA synthesis / compile / sim / PnR backend job
  if (isFpgaAutoFlowRunning || fpgaJob?.status === 'queued' || fpgaJob?.status === 'running') {
    const stageKey = (fpgaJob?.stage || 'compiling').toLowerCase();
    const label = FPGA_STAGE_LABELS[stageKey] || fpgaJob?.stage || 'Running FPGA Job';
    const progress = typeof fpgaJob?.progress === 'number' ? fpgaJob.progress : 0;
    return {
      status: 'running',
      label,
      progress: Math.max(0, Math.min(100, progress)),
      indeterminate: progress <= 0,
      source: 'fpga_job',
    };
  }

  return null;
}
