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
