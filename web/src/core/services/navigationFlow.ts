import type { ViewType } from '../state/useWorkbenchStore';

export interface AppRouteState {
  view: ViewType;
  projectId?: string | null;
  guideId?: string | null;
}

export interface LeaveGuardInput {
  inWorkspace: boolean;
  hasUnsavedChanges: boolean;
  isSimulating: boolean;
  isJobRunning: boolean;
}

export type LeavePromptReason =
  | 'unsaved_and_running'
  | 'job_running'
  | 'simulating'
  | 'unsaved'
  | null;

export interface LeavePromptCopy {
  title: string;
  body: string;
  saveLabel: string;
  leaveLabel: string;
  stayLabel: string;
}

export const KNOWN_ENTRY_TARGETS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'blinky_uno', label: 'Arduino Uno' },
  { id: 'blinky_f103', label: 'STM32 Blue Pill' },
  { id: 'blinky_esp32', label: 'ESP32 DevKit' },
  { id: 'basys3_fpga', label: 'Basys 3 FPGA' },
  { id: 'custom_blank', label: 'Blank Canvas' },
  { id: 'logic_sim_lab', label: 'Logic Simulator' },
  { id: 'custom_uno', label: 'Arduino Uno' },
  { id: 'custom_stm32', label: 'STM32 Blue Pill' },
  { id: 'custom_esp32', label: 'ESP32 DevKit' },
  { id: 'custom_basys3', label: 'Basys 3 FPGA' },
  { id: 'usart_f401', label: 'STM32F401 USART' },
  { id: 'timer_f446', label: 'STM32F446 TIM2' },
  { id: 'wifi_esp32', label: 'ESP32 Wi-Fi' },
  { id: 'gate_basys3', label: 'FPGA Logic Gates' },
  { id: 'counter_basys3', label: 'FPGA Up-Counter' },
  { id: 'decoder_basys3', label: 'FPGA 7-Segment' },
];

export const LAST_SESSION_STORAGE_KEY = 'ssvisionlab_last_workspace_project';

export function getTargetDisplayLabel(projectId: string | null | undefined): string {
  if (!projectId) return 'Workspace';
  const match = KNOWN_ENTRY_TARGETS.find((t) => t.id === projectId);
  return match?.label ?? 'Workspace';
}

export function isValidRouteSegment(segment: string): boolean {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(segment);
}

/**
 * Strictly parses a browser pathname into a valid app route.
 * Unknown or malformed paths safely normalize back to the Entry Hub ('/').
 */
export function parseRouteFromPath(pathname: string): AppRouteState {
  const cleaned = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  if (cleaned === '/' || cleaned === '/index.html' || cleaned === '/hub') {
    return { view: 'entry' };
  }
  if (cleaned === '/academy' || cleaned === '/home') {
    return { view: 'home' };
  }
  if (cleaned === '/privacy' || cleaned === '/privacy.html') {
    return { view: 'privacy' };
  }
  if (cleaned === '/terms' || cleaned === '/terms.html') {
    return { view: 'terms' };
  }
  if (cleaned === '/about') {
    return { view: 'about' };
  }
  if (cleaned === '/contact') {
    return { view: 'contact' };
  }
  if (cleaned === '/validation') {
    return { view: 'validation' };
  }

  const workspaceMatch = cleaned.match(/^\/workspace\/([^/]+)$/);
  if (workspaceMatch && isValidRouteSegment(workspaceMatch[1])) {
    return { view: 'playground', projectId: workspaceMatch[1] };
  }
  if (cleaned === '/workspace') {
    return { view: 'entry' };
  }

  const projectMatch = cleaned.match(/^\/project\/([^/]+)$/);
  if (projectMatch && isValidRouteSegment(projectMatch[1])) {
    return { view: 'project_overview', projectId: projectMatch[1] };
  }

  const guideMatch = cleaned.match(/^\/guide\/([^/]+)$/);
  if (guideMatch && isValidRouteSegment(guideMatch[1])) {
    return { view: 'guide', guideId: guideMatch[1] };
  }

  return { view: 'entry' };
}

/**
 * Builds the canonical URL pathname for any app view state.
 */
export function buildPathForRoute(route: AppRouteState): string {
  switch (route.view) {
    case 'entry':
      return '/';
    case 'home':
      return '/academy';
    case 'playground': {
      const id = route.projectId && isValidRouteSegment(route.projectId) ? route.projectId : '';
      return id ? `/workspace/${id}` : '/workspace/custom_blank';
    }
    case 'project_overview': {
      const id = route.projectId && isValidRouteSegment(route.projectId) ? route.projectId : '';
      return id ? `/project/${id}` : '/academy';
    }
    case 'guide': {
      const id = route.guideId && isValidRouteSegment(route.guideId) ? route.guideId : '';
      return id ? `/guide/${id}` : '/academy';
    }
    case 'privacy':
      return '/privacy';
    case 'terms':
      return '/terms';
    case 'about':
      return '/about';
    case 'contact':
      return '/contact';
    case 'validation':
      return '/validation';
    default:
      return '/';
  }
}

export function getLeavePromptReason(state: LeaveGuardInput): LeavePromptReason {
  if (!state.inWorkspace) return null;
  const activeRun = state.isSimulating || state.isJobRunning;
  if (state.hasUnsavedChanges && activeRun) return 'unsaved_and_running';
  if (state.isJobRunning) return 'job_running';
  if (state.hasUnsavedChanges) return 'unsaved';
  if (state.isSimulating) return 'simulating';
  return null;
}

export function shouldPromptOnLeave(state: LeaveGuardInput): boolean {
  return getLeavePromptReason(state) !== null;
}

export function getLeavePromptCopy(
  reason: Exclude<LeavePromptReason, null>,
  destinationLabel: string = 'the hub'
): LeavePromptCopy {
  switch (reason) {
    case 'unsaved_and_running':
      return {
        title: 'Save before leaving?',
        body: `You have unsaved changes and an active run. Leaving stops the run and returns to ${destinationLabel}.`,
        saveLabel: 'Save & Leave',
        leaveLabel: 'Leave Without Saving',
        stayLabel: 'Stay Here',
      };
    case 'job_running':
      return {
        title: 'Stop active job and leave?',
        body: `A build or simulation job is still running. Leaving stops tracking it and returns to ${destinationLabel}.`,
        saveLabel: 'Save & Leave',
        leaveLabel: 'Stop & Leave',
        stayLabel: 'Stay Here',
      };
    case 'simulating':
      return {
        title: 'Stop simulation and leave?',
        body: `Live simulation is currently running. Leaving pauses the circuit and returns to ${destinationLabel}.`,
        saveLabel: 'Save & Leave',
        leaveLabel: 'Stop & Leave',
        stayLabel: 'Stay Here',
      };
    case 'unsaved':
    default:
      return {
        title: 'Unsaved changes',
        body: `Save your latest work before leaving to ${destinationLabel}, or discard unsaved edits.`,
        saveLabel: 'Save & Leave',
        leaveLabel: 'Discard & Leave',
        stayLabel: 'Stay Here',
      };
  }
}

export function requiresAuthForRoute(route: AppRouteState): boolean {
  return route.view === 'playground';
}

export function resolveAuthorizedRoute(
  route: AppRouteState,
  isAuthenticated: boolean
): {
  allowed: boolean;
  resolvedRoute: AppRouteState;
  pendingProjectId: string | null;
} {
  if (!isAuthenticated && requiresAuthForRoute(route)) {
    return {
      allowed: false,
      resolvedRoute: { view: 'entry', guideId: null },
      pendingProjectId: route.projectId ?? 'custom_blank',
    };
  }
  return {
    allowed: true,
    resolvedRoute: route,
    pendingProjectId: null,
  };
}

