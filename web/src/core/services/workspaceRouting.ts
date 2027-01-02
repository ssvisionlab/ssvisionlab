import type { WorkspaceType } from './WorkspaceContext';

export type WorkspaceFamily = 'fpga' | 'circuit' | 'microcontroller';

/**
 * Resolves the workspace that belongs to a selected Home-page device or project ID.
 * Workspaces are grouped into 3 families: FPGA, Circuit Simulation, and Microcontroller.
 */
export function resolveWorkspaceForProject(projectId: string | null | undefined): WorkspaceType {
  const normalized = (projectId ?? '').trim().toLowerCase();
  if (!normalized) return 'schematic';

  if (
    normalized.includes('fpga') ||
    normalized.includes('basys3') ||
    normalized.includes('ice40') ||
    normalized.includes('artix')
  ) {
    return 'fpga_development';
  }

  if (
    normalized.includes('uno') ||
    normalized.includes('f103') ||
    normalized.includes('stm32') ||
    normalized.includes('esp32') ||
    normalized.includes('rp2040') ||
    normalized.includes('pico') ||
    normalized.includes('atmega') ||
    normalized.includes('arduino') ||
    normalized.includes('mcu') ||
    normalized.includes('8051') ||
    normalized.includes('pic16') ||
    normalized.includes('msp430')
  ) {
    return 'microcontroller';
  }

  if (normalized.includes('logic_sim') || normalized === 'logic_lab') {
    return 'logic_simulation';
  }

  return 'schematic';
}

export function getWorkspaceFamily(workspace: WorkspaceType): WorkspaceFamily {
  if (workspace === 'fpga_development') return 'fpga';
  if (workspace === 'microcontroller') return 'microcontroller';
  return 'circuit';
}

export function getWorkspaceFamilyLabel(workspace: WorkspaceType | WorkspaceFamily): string {
  if (workspace === 'logic_simulation') return 'Logic Simulator';
  const family: WorkspaceFamily =
    workspace === 'fpga' || workspace === 'circuit' || workspace === 'microcontroller'
      ? workspace
      : getWorkspaceFamily(workspace);
  switch (family) {
    case 'fpga':
      return 'FPGA';
    case 'microcontroller':
      return 'Microcontroller';
    case 'circuit':
    default:
      return 'Circuit Simulation';
  }
}

export function isFpgaProjectId(projectId: string | null | undefined): boolean {
  return resolveWorkspaceForProject(projectId) === 'fpga_development';
}

export type WorkspaceTabBlockReason = 'project_required' | 'verify_required';

export interface WorkspaceTabAccessResult {
  allowed: boolean;
  reason?: WorkspaceTabBlockReason;
  message?: string;
}

/**
 * Enforces strict ordered workflow progression across FPGA, Circuit, and Microcontroller workspaces:
 *   1. Overview (always accessible — create or load a project here)
 *   2. Design / Canvas / RTL / Studio tabs (require an active created or loaded project)
 *   3. Live Simulation ('logic' for Circuit, 'sim' for MCU with placed components) (requires verification)
 */
export function evaluateWorkspaceTabAccess(params: {
  family: WorkspaceFamily;
  targetTab: string;
  hasActiveProject: boolean;
  verificationStatus?: 'unverified' | 'verified' | 'failed';
  componentCount?: number;
}): WorkspaceTabAccessResult {
  const {
    family,
    targetTab,
    hasActiveProject,
    verificationStatus = 'unverified',
    componentCount = 0,
  } = params;

  if (targetTab === 'overview') {
    return { allowed: true };
  }
  if (!hasActiveProject) {
    return {
      allowed: false,
      reason: 'project_required',
      message: 'Create or load a project in Overview first.',
    };
  }

  if (family === 'circuit' && targetTab === 'logic' && verificationStatus !== 'verified') {
    return {
      allowed: false,
      reason: 'verify_required',
      message: 'Verify design first',
    };
  }

  if (
    family === 'microcontroller' &&
    targetTab === 'sim' &&
    componentCount > 0 &&
    verificationStatus !== 'verified'
  ) {
    return {
      allowed: false,
      reason: 'verify_required',
      message: 'Fix circuit issues or use Circuit & Digital Twin bench.',
    };
  }

  return { allowed: true };
}
