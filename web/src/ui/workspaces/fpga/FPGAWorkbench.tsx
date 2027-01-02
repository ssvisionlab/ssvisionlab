import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
  X,
} from 'lucide-react';
import { EngineeringCanvas } from '../../shell/EngineeringCanvas';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';
import {
  evaluateWorkspaceTabAccess,
  getWorkspaceFamily,
  getWorkspaceFamilyLabel,
  type WorkspaceFamily,
} from '../../../core/services/workspaceRouting';
import type { WorkspaceContextData } from '../../../core/registry/WorkspaceRegistry';
import { SchematicWorkspace } from '../SchematicWorkspace';
import { LogicSimulationWorkspace } from '../LogicSimulationWorkspace';
import { CircuitAnalysisView } from '../circuit/CircuitAnalysisView';
import {
  MicrocontrollerWorkspace,
  type MicrocontrollerTab,
} from '../microcontroller/MicrocontrollerWorkspace';
import type { EmbeddedProject } from '../../panels/EmbeddedPlatform/types';
import { FPGAWorkbenchProvider, useFPGAContext } from './FPGAWorkbenchContext';
import { WorkbenchTopBar } from './WorkbenchTopBar';
import { ProjectConfigSidebar } from './ProjectConfigSidebar';
import { UnifiedProjectConfigSidebar } from '../shared/UnifiedProjectConfigSidebar';
import { WorkspaceOverview } from '../shared/WorkspaceOverview';
import { WorkbenchOverview } from './WorkbenchOverview';
import {
  CIRCUIT_RAIL_TABS,
  MCU_RAIL_TABS,
  WorkbenchLeftRail,
  type RailStudioItem,
} from './WorkbenchLeftRail';
import { ProjectsHubModal } from './ProjectsHubModal';
import { JobMonitor } from './JobMonitor';
import { FPGASignalInspector } from '../../panels/FPGAPlatform/FPGASignalInspector';
import { resolveActiveRunAction } from './workbenchRunAction';
import { CircuitStartModal } from '../circuit/CircuitStartModal';
import { LeaveWorkspaceDialog } from '../../dialogs/LeaveWorkspaceDialog';
import { SignInDialog } from '../../dialogs/SignInDialog';
import { SignOutVaultDialog } from '../../dialogs/SignOutVaultDialog';
import {
  getLeavePromptReason,
  type LeavePromptReason,
} from '../../../core/services/navigationFlow';
import {
  computeCircuitDesignSignature,
  verifyCircuitDesign,
  type CircuitVerificationStatus,
} from '../../../electronics/electrical/circuitVerification';
import { type ProjectOperationState } from '../../components/OperationProgressBar';
import { resolveTopBarActivity, type TopBarActivity } from './topBarProgress';
import {
  isDuplicateProjectName,
  listLocalSavedProjects,
  parseWorkspaceLocalBundle,
} from '../../../core/utils/projectFileTransfer';
import { ProjectSerializer } from '../../../editor/workspace/ProjectSerializer';
import { closeDerivationSession } from '../../panels/derivationStore';
import { resetLabSimulation } from '../../panels/labInstrumentsStore';

const WorkbenchToasts: React.FC = () => {
  const { toasts, dismissToast } = useFPGAContext();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-8 right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((toast) => {
        const tone =
          toast.type === 'success'
            ? 'bg-[#0c1d1c] border-emerald-500/40 text-emerald-100'
            : toast.type === 'error'
              ? 'bg-[#221016] border-rose-500/40 text-rose-100'
              : toast.type === 'warning'
                ? 'bg-[#221a0d] border-amber-500/40 text-amber-100'
                : 'bg-[#0f172b] border-indigo-400/40 text-slate-100';

        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : toast.type === 'warning'
                ? AlertTriangle
                : Info;

        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-400'
            : toast.type === 'error'
              ? 'text-rose-400'
              : toast.type === 'warning'
                ? 'text-amber-400'
                : 'text-indigo-300';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] shadow-lg ${tone}`}
          >
            <Icon size={15} className={`${iconColor} shrink-0`} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white bg-transparent border-none cursor-pointer p-0.5 shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

interface FPGAWorkbenchShellProps {
  workspaceContext?: Partial<WorkspaceContextData>;
  targetLabel?: string;
  embeddedProject?: EmbeddedProject | null;
  onUpdateEmbeddedProject?: React.Dispatch<React.SetStateAction<EmbeddedProject>>;
  onNewCircuitProject?: () => void;
  onOpenCircuitProject?: () => void;
  onSaveCircuitProject?: () => void;
  onSaveCircuitToDrive?: () => void;
  onImportCircuitProject?: () => void;
  onExportCircuitProject?: () => void;
  onShareCircuitProject?: () => void;
  onDeleteCircuitProject?: () => void;
  externalOperationProgress?: ProjectOperationState | null;
  onClearExternalOperationProgress?: () => void;
  hasExternalUnsavedChanges?: boolean;
  loadedProjectTick?: number;
  resetProjectTick?: number;
  onActiveDriveFolderIdChange?: (folderId: string | null) => void;
  onSaveBeforeLeave?: () => Promise<boolean | void> | boolean | void;
  onConfirmLeaveWorkspace?: () => void;
  exitGuardRef?: React.MutableRefObject<((onApproved?: () => void) => void) | null>;
}

const FPGAWorkbenchShell: React.FC<FPGAWorkbenchShellProps> = ({
  workspaceContext,
  targetLabel = 'Schematic Canvas',
  embeddedProject = null,
  onUpdateEmbeddedProject,
  onOpenCircuitProject,
  onSaveCircuitProject,
  onSaveCircuitToDrive,
  onImportCircuitProject,
  onExportCircuitProject,
  onShareCircuitProject,
  onDeleteCircuitProject,
  externalOperationProgress = null,
  onClearExternalOperationProgress,
  hasExternalUnsavedChanges = false,
  loadedProjectTick = 0,
  resetProjectTick = 0,
  onActiveDriveFolderIdChange,
  onSaveBeforeLeave,
  onConfirmLeaveWorkspace,
  exitGuardRef,
}) => {
  const {
    project,
    driveProjects,
    savedProjects,
    isDriveLoading,
    refreshDriveProjects,
    activeProjectSource,
    preferences,
    activeJob,
    isAutoFlowRunning,
    runAutoFullFlow,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
    handleSave,
    hasUnsavedChanges: fpgaHasUnsavedChanges,
    signOutGoogle,
    signInWithGoogle,
    showSignInDialog,
    closeSignInDialog,
    authStatus,
    authUser,
    authError,
    showToast,
    operationProgress,
    clearOperationProgress,
  } = useFPGAContext();
  const { activeWorkspace, setWorkspace } = useWorkspaceManager();
  const { activeCanvasView, setActiveCanvasView, setActivePerspective } = usePerspectiveStore();

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(preferences.sidebarDefaultOpen);
  const [showCreateProjectModal, setShowCreateProjectModal] = useState<boolean>(false);
  const [isDesktopFpgaRightOpen, setIsDesktopFpgaRightOpen] = useState<boolean>(true);
  const [isMobileFpgaRightOpen, setIsMobileFpgaRightOpen] = useState<boolean>(false);
  const [isDesktopFpgaConsoleOpen, setIsDesktopFpgaConsoleOpen] = useState<boolean>(true);
  const [isDesktopFpgaTwinConsoleOpen, setIsDesktopFpgaTwinConsoleOpen] = useState<boolean>(false);
  const [isMobileFpgaConsoleOpen, setIsMobileFpgaConsoleOpen] = useState<boolean>(false);
  const [fpgaConsoleHeight, setFpgaConsoleHeight] = useState<number>(210);
  const [hasOpenedStudio, setHasOpenedStudio] = useState<boolean>(false);
  const [hasExplicitProject, setHasExplicitProject] = useState<boolean>(false);

  // Inner tab state for Circuit Simulation ('overview' | 'schematic' | 'logic' | 'analysis')
  const [circuitInnerTab, setCircuitInnerTab] = useState<'overview' | 'schematic' | 'logic' | 'analysis'>('overview');
  const [verifiedSignature, setVerifiedSignature] = useState<string | null>(null);
  const [failedSignature, setFailedSignature] = useState<string | null>(null);
  // Inner tab state for Microcontroller ('overview' | 'board' | 'sim' | 'firmware' | 'serial' | 'specs')
  const [mcuInnerTab, setMcuInnerTab] = useState<MicrocontrollerTab>('overview');
  const [mcuRunTrigger, setMcuRunTrigger] = useState<number>(0);
  const [isDesktopMcuConsoleOpen, setIsDesktopMcuConsoleOpen] = useState<boolean>(true);
  const [isMobileMcuConsoleOpen, setIsMobileMcuConsoleOpen] = useState<boolean>(false);
  const [mcuIssueCount, setMcuIssueCount] = useState<number>(0);
  const [mcuActivity, setMcuActivity] = useState<TopBarActivity | null>(null);
  const [circuitActivity, setCircuitActivity] = useState<TopBarActivity | null>(null);
  const [leaveModalState, setLeaveModalState] = useState<{
    reason: Exclude<LeavePromptReason, null>;
    action: 'leave_workspace' | 'sign_out';
    destinationLabel: string;
    onApproved?: () => void;
  } | null>(null);
  const [isSavingForExit, setIsSavingForExit] = useState<boolean>(false);
  const [showSignOutVaultDialog, setShowSignOutVaultDialog] = useState<boolean>(false);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);

  const hasCircuitHost = Boolean(
    workspaceContext?.workspace &&
      workspaceContext?.registry &&
      workspaceContext?.assetLoader
  );

  const effectiveWorkspace =
    !hasCircuitHost && activeWorkspace !== 'fpga_development'
      ? 'fpga_development'
      : activeWorkspace;

  const family = getWorkspaceFamily(effectiveWorkspace);
  const familyLabel = getWorkspaceFamilyLabel(effectiveWorkspace);
  const isJobRunning = isAutoFlowRunning || activeJob.status === 'running';
  const effectiveUnsavedChanges =
    family === 'fpga' ? fpgaHasUnsavedChanges : hasExternalUnsavedChanges;
  const isSimRunning = Boolean(workspaceContext?.isSimulating);

  const setIsSimulatingRef = useRef(workspaceContext?.setIsSimulating);
  setIsSimulatingRef.current = workspaceContext?.setIsSimulating;
  const onConfirmLeaveRef = useRef(onConfirmLeaveWorkspace);
  onConfirmLeaveRef.current = onConfirmLeaveWorkspace;

  const performLeaveWorkspace = useCallback(
    (onApproved?: () => void) => {
      setIsSimulatingRef.current?.(false);
      if (onApproved) {
        onApproved();
      } else {
        onConfirmLeaveRef.current?.();
      }
    },
    []
  );

  const requestLeaveWorkspace = useCallback(
    (onApproved?: () => void) => {
      const reason = getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: effectiveUnsavedChanges,
        isSimulating: isSimRunning,
        isJobRunning,
      });
      if (!reason) {
        performLeaveWorkspace(onApproved);
        return;
      }
      setLeaveModalState({
        reason,
        action: 'leave_workspace',
        destinationLabel: 'the hub',
        onApproved,
      });
    },
    [effectiveUnsavedChanges, isSimRunning, isJobRunning, performLeaveWorkspace]
  );

  const requestSignOut = useCallback(() => {
    const reason = getLeavePromptReason({
      inWorkspace: true,
      hasUnsavedChanges: fpgaHasUnsavedChanges,
      isSimulating: false,
      isJobRunning,
    });
    if (!reason) {
      setShowSignOutVaultDialog(true);
      return;
    }
    setLeaveModalState({
      reason,
      action: 'sign_out',
      destinationLabel: 'Local workspace',
    });
  }, [fpgaHasUnsavedChanges, isJobRunning]);

  useEffect(() => {
    if (!exitGuardRef) return;
    exitGuardRef.current = requestLeaveWorkspace;
    return () => {
      exitGuardRef.current = null;
    };
  }, [exitGuardRef, requestLeaveWorkspace]);

  // Warn before closing or refreshing the browser tab when unsaved edits or active runs exist
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const reason = getLeavePromptReason({
        inWorkspace: true,
        hasUnsavedChanges: effectiveUnsavedChanges,
        isSimulating: isSimRunning,
        isJobRunning,
      });
      if (!reason) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [effectiveUnsavedChanges, isSimRunning, isJobRunning]);

  const handleLeaveSaveAndContinue = useCallback(async () => {
    if (!leaveModalState) return;
    setIsSavingForExit(true);
    try {
      if (leaveModalState.action === 'sign_out') {
        await handleSave();
        setLeaveModalState(null);
        setShowSignOutVaultDialog(true);
        return;
      }
      if (family === 'fpga') {
        await handleSave();
      } else {
        const saved = await onSaveBeforeLeave?.();
        if (saved === false) {
          setIsSavingForExit(false);
          return;
        }
      }
      const nextApproved = leaveModalState.onApproved;
      setLeaveModalState(null);
      performLeaveWorkspace(nextApproved);
    } finally {
      setIsSavingForExit(false);
    }
  }, [leaveModalState, family, handleSave, onSaveBeforeLeave, performLeaveWorkspace]);

  const handleLeaveDiscard = useCallback(() => {
    if (!leaveModalState) return;
    const { action, onApproved } = leaveModalState;
    setLeaveModalState(null);
    if (action === 'sign_out') {
      setShowSignOutVaultDialog(true);
    } else {
      performLeaveWorkspace(onApproved);
    }
  }, [leaveModalState, performLeaveWorkspace]);

  const handleConfirmSignOutVault = useCallback(
    async (clearLocalData: boolean) => {
      setIsSigningOut(true);
      try {
        await signOutGoogle(clearLocalData);
        setShowSignOutVaultDialog(false);
      } finally {
        setIsSigningOut(false);
      }
    },
    [signOutGoogle]
  );

  const fullCircuitContext = hasCircuitHost ? (workspaceContext as WorkspaceContextData) : null;
  const resetCircuitAnalysisState = useCallback(() => {
    closeDerivationSession();
    resetLabSimulation(fullCircuitContext?.workspace || workspaceContext?.workspace);
  }, [fullCircuitContext, workspaceContext]);
  const circuitComponents = fullCircuitContext?.workspace.componentManager.getAllComponents() ?? [];
  const circuitWires = fullCircuitContext?.workspace.wireManager?.getWires() ?? [];
  const componentCount = circuitComponents.filter(
    (component) => String(component.definitionId || '').toLowerCase() !== 'wire_junction'
  ).length;
  const wireCount = circuitWires.length;

  const localWorkspaceFamily: 'circuit' | 'microcontroller' =
    family === 'microcontroller' ? 'microcontroller' : 'circuit';
  const savedWorkspaceProjects =
    family !== 'fpga' ? listLocalSavedProjects(localWorkspaceFamily) : [];
  const workspaceDriveProjects =
    family !== 'fpga'
      ? driveProjects.filter((item) => (item.manifest.workspaceType ?? 'fpga') === family)
      : [];
  const existingWorkspaceProjectNames = [
    ...workspaceDriveProjects.map((entry) => entry.name),
    ...savedWorkspaceProjects.map((entry) => entry.name),
  ];

  const inlineSavedProjects =
    family !== 'fpga'
      ? [
          ...workspaceDriveProjects.map((entry) => ({
            id: entry.driveFolderId,
            name: entry.name,
            subtitle: entry.updatedAt
              ? `Updated ${new Date(entry.updatedAt).toLocaleString()}`
              : 'Google Drive',
            source: 'drive' as const,
          })),
          ...savedWorkspaceProjects.map((entry) => ({
            id: entry.id,
            name: entry.name,
            subtitle:
              family === 'microcontroller'
                ? `${entry.componentCount} Parts · ${entry.firmwareFileCount} Files`
                : `${entry.componentCount} Parts · ${entry.wireCount} Wires`,
            source: 'local' as const,
          })),
        ]
      : [];

  const handleQuickOpenDriveProject = useCallback(
    async (driveFolderId: string) => {
      if (!fullCircuitContext) return;
      const entry = workspaceDriveProjects.find((item) => item.driveFolderId === driveFolderId);
      if (!entry) return;
      try {
        if (entry.manifest.circuitData) {
          await ProjectSerializer.deserialize(fullCircuitContext.workspace, entry.manifest.circuitData);
        } else {
          fullCircuitContext.workspace.reset();
        }
        resetCircuitAnalysisState();
        if (entry.manifest.embeddedProject && onUpdateEmbeddedProject) {
          onUpdateEmbeddedProject(() => entry.manifest.embeddedProject as unknown as EmbeddedProject);
        }
        onActiveDriveFolderIdChange?.(entry.driveFolderId);
        setVerifiedSignature(null);
        setFailedSignature(null);
        fullCircuitContext.setProjectName(entry.name);
        setHasExplicitProject(true);
        fullCircuitContext.triggerUpdate();
        showToast(`Loaded "${entry.name}" from Google Drive.`, 'success');
      } catch (err: any) {
        showToast(err?.message || 'Failed to load project from Google Drive.', 'error');
      }
    },
    [
      fullCircuitContext,
      resetCircuitAnalysisState,
      workspaceDriveProjects,
      onUpdateEmbeddedProject,
      onActiveDriveFolderIdChange,
      showToast,
    ]
  );

  const handleQuickOpenSavedProject = useCallback(
    async (recordId: string) => {
      if (!fullCircuitContext) return;
      const target = listLocalSavedProjects(localWorkspaceFamily).find((r) => r.id === recordId);
      if (!target) return;
      const parsed = parseWorkspaceLocalBundle(target.bundleJson);
      if (!parsed.ok) {
        showToast(parsed.error, 'error');
        return;
      }
      try {
        await ProjectSerializer.deserialize(fullCircuitContext.workspace, parsed.circuitJson);
        resetCircuitAnalysisState();
        if (parsed.embeddedProject && onUpdateEmbeddedProject) {
          onUpdateEmbeddedProject(() => parsed.embeddedProject as unknown as EmbeddedProject);
        }
        onActiveDriveFolderIdChange?.(null);
        setVerifiedSignature(null);
        setFailedSignature(null);
        fullCircuitContext.setProjectName(parsed.name);
        setHasExplicitProject(true);
        fullCircuitContext.triggerUpdate();
        showToast(`Loaded "${parsed.name}".`, 'success');
      } catch (err: any) {
        showToast(err?.message || 'Failed to load saved project.', 'error');
      }
    },
    [
      fullCircuitContext,
      resetCircuitAnalysisState,
      localWorkspaceFamily,
      onUpdateEmbeddedProject,
      onActiveDriveFolderIdChange,
      showToast,
    ]
  );

  const handleRefreshInlineProjects = useCallback(() => {
    if (authStatus === 'signed_in') {
      void refreshDriveProjects();
    }
    fullCircuitContext?.triggerUpdate();
  }, [authStatus, refreshDriveProjects, fullCircuitContext]);

  const hasActiveCircuitOrMcuProject =
    hasExplicitProject ||
    (Boolean(workspaceContext?.projectName) && workspaceContext?.projectName !== 'Untitled Project') ||
    (family === 'circuit' && (componentCount > 0 || wireCount > 0));

  const hasActiveFpgaProject =
    Boolean(project) &&
    !(
      activeProjectSource !== 'drive' &&
      project?.id === 'fpga_default_basys3' &&
      project?.name === 'Untitled Project'
    );

  const hasActiveProject =
    family === 'fpga' ? hasActiveFpgaProject : hasActiveCircuitOrMcuProject;

  const prevLoadedTickRef = useRef<number>(loadedProjectTick);
  useEffect(() => {
    if (loadedProjectTick !== prevLoadedTickRef.current) {
      prevLoadedTickRef.current = loadedProjectTick;
      resetCircuitAnalysisState();
      setHasExplicitProject(true);
      if (authStatus === 'signed_in') {
        void refreshDriveProjects();
      }
    }
  }, [loadedProjectTick, authStatus, refreshDriveProjects, resetCircuitAnalysisState]);

  const prevResetTickRef = useRef<number>(resetProjectTick);
  useEffect(() => {
    if (resetProjectTick !== prevResetTickRef.current) {
      prevResetTickRef.current = resetProjectTick;
      resetCircuitAnalysisState();
      setHasExplicitProject(false);
      setVerifiedSignature(null);
      setFailedSignature(null);
      if (authStatus === 'signed_in') {
        void refreshDriveProjects();
      }
      if (family === 'circuit') {
        setCircuitInnerTab('overview');
        setWorkspace('schematic');
      } else if (family === 'microcontroller') {
        setMcuInnerTab('overview');
      }
    }
  }, [resetProjectTick, family, setWorkspace, authStatus, refreshDriveProjects, resetCircuitAnalysisState]);

  void savedProjects;

  const circuitLoadedFiles =
    fullCircuitContext &&
    ((workspaceContext?.projectName && workspaceContext.projectName !== 'Untitled Project') ||
      componentCount > 0 ||
      wireCount > 0)
      ? [
          {
            id: 'active-schematic',
            name: `${workspaceContext?.projectName || 'Untitled Project'} (Schematic)`,
            subtitle: `${componentCount} parts · ${wireCount} wires`,
            targetTab: 'schematic',
            isActive: true,
          },
        ]
      : [];

  const mcuLoadedFiles =
    family === 'microcontroller' && embeddedProject
      ? Object.values(embeddedProject.files || {}).map((file) => ({
          id: file.path,
          name: file.name,
          subtitle: file.path,
          targetTab: 'firmware',
        }))
      : [];

  const circuitTopologySignature = hasCircuitHost
    ? computeCircuitDesignSignature(circuitComponents, circuitWires)
    : '';

  const verificationStatus: CircuitVerificationStatus =
    verifiedSignature !== null && verifiedSignature === circuitTopologySignature
      ? 'verified'
      : failedSignature !== null && failedSignature === circuitTopologySignature
        ? 'failed'
        : 'unverified';

  const prevFamilyRef = useRef<WorkspaceFamily>(family);

  // Land on Overview when switching into any workspace, and gate Design/Studio/Simulation behind an active project & verification
  useEffect(() => {
    if (prevFamilyRef.current !== family) {
      prevFamilyRef.current = family;
      setHasExplicitProject(false);
      if (family === 'circuit') {
        if (isSimRunning) {
          setIsSimulatingRef.current?.(false);
        }
        setCircuitInnerTab((prev) => (prev === 'overview' ? prev : 'overview'));
        if (effectiveWorkspace === 'logic_simulation') {
          setWorkspace('schematic');
        }
      } else if (family === 'microcontroller') {
        if (isSimRunning) {
          setIsSimulatingRef.current?.(false);
        }
        setMcuInnerTab((prev) => (prev === 'overview' ? prev : 'overview'));
      } else if (family === 'fpga') {
        if (!hasActiveFpgaProject && activeCanvasView !== 'overview') {
          setActivePerspective('overview');
          setActiveCanvasView('overview');
        }
      }
      return;
    }

    if (family === 'fpga') {
      if (!hasActiveFpgaProject && activeCanvasView !== 'overview') {
        setActivePerspective('overview');
        setActiveCanvasView('overview');
      }
      return;
    }

    if (family !== 'circuit') return;
    if (!hasActiveCircuitOrMcuProject) {
      if (isSimRunning) {
        setIsSimulatingRef.current?.(false);
      }
      if (circuitInnerTab !== 'overview') {
        setCircuitInnerTab('overview');
      }
      if (effectiveWorkspace === 'logic_simulation') {
        setWorkspace('schematic');
      }
      return;
    }
    if (effectiveWorkspace === 'logic_simulation') {
      if (verificationStatus === 'verified') {
        setCircuitInnerTab((prev) => (prev === 'logic' ? prev : 'logic'));
      } else {
        if (isSimRunning) {
          setIsSimulatingRef.current?.(false);
        }
        setCircuitInnerTab((prev) => (prev === 'schematic' ? prev : 'schematic'));
        setWorkspace('schematic');
      }
    }
  }, [
    effectiveWorkspace,
    family,
    isSimRunning,
    verificationStatus,
    setWorkspace,
    hasActiveFpgaProject,
    hasActiveCircuitOrMcuProject,
    activeCanvasView,
    circuitInnerTab,
    setActivePerspective,
    setActiveCanvasView,
  ]);

  const isOverview = family === 'fpga' && activeCanvasView === 'overview';
  const isFpgaStudio = family === 'fpga' && activeCanvasView !== 'overview';
  const isFpgaTwinView = isFpgaStudio && (activeCanvasView === 'digital_twin' || activeCanvasView === 'board');
  const isCircuitOverview = hasCircuitHost && family === 'circuit' && circuitInnerTab === 'overview';
  const isCircuitSchematic = hasCircuitHost && family === 'circuit' && circuitInnerTab === 'schematic';
  const isCircuitLogic = hasCircuitHost && family === 'circuit' && circuitInnerTab === 'logic';
  const isCircuitAnalysis = hasCircuitHost && family === 'circuit' && circuitInnerTab === 'analysis';
  const isMcuOverview = hasCircuitHost && family === 'microcontroller' && mcuInnerTab === 'overview';
  const isMicrocontroller = hasCircuitHost && family === 'microcontroller' && mcuInnerTab !== 'overview';

  useEffect(() => {
    if (isFpgaStudio && !hasOpenedStudio) {
      setHasOpenedStudio(true);
    }
  }, [isFpgaStudio, hasOpenedStudio]);

  const openFpgaConsole = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileFpgaConsoleOpen(true);
    } else if (isFpgaTwinView) {
      setIsDesktopFpgaTwinConsoleOpen(true);
    } else {
      setIsDesktopFpgaConsoleOpen(true);
    }
  }, [isFpgaTwinView]);

  useEffect(() => {
    if (family === 'fpga' && activeJob.status === 'running') {
      openFpgaConsole();
    }
  }, [family, activeJob.status, openFpgaConsole]);

  const fpgaIssueCount = activeJob.logs.filter(
    (l) => l.type === 'error' || l.type === 'warning'
  ).length;

  // Single non-blocking probe to confirm toolchain endpoint availability on mount
  useEffect(() => {
    let active = true;
    EngineeringKernel.getInstance()
      .api.getTools()
      .catch(() => {
        if (active) {
          // Remote backend may be waking up or temporarily rate-limited
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const activeInnerTab =
    family === 'fpga'
      ? activeCanvasView
      : family === 'microcontroller'
        ? mcuInnerTab
        : circuitInnerTab;

  const activeInnerTabLabel =
    family === 'fpga'
      ? undefined
      : family === 'microcontroller'
        ? MCU_RAIL_TABS.find((t) => t.view === mcuInnerTab)?.label ?? 'Project Overview'
        : circuitInnerTab === 'logic'
          ? 'Sim'
          : CIRCUIT_RAIL_TABS.find((t) => t.view === circuitInnerTab)?.label ?? 'Project Overview';

  const handleVerifyCircuit = useCallback(() => {
    if (!fullCircuitContext) return false;
    const comps = fullCircuitContext.workspace.componentManager.getAllComponents();
    const wires = fullCircuitContext.workspace.wireManager?.getWires() ?? [];
    const sig = computeCircuitDesignSignature(comps, wires);
    const result = verifyCircuitDesign(comps, wires);

    if (result.passed) {
      setVerifiedSignature(sig);
      setFailedSignature(null);
      showToast(result.reason, 'success');
      fullCircuitContext.triggerUpdate();
      return true;
    }

    setVerifiedSignature(null);
    setFailedSignature(sig);
    fullCircuitContext.workspace.emit('selectBottomTab' as any, { tab: 'problems' });
    showToast(result.reason, 'warning');
    fullCircuitContext.triggerUpdate();
    return false;
  }, [fullCircuitContext, showToast]);

  const handleSelectInnerTab = useCallback(
    (tab: RailStudioItem) => {
      const access = evaluateWorkspaceTabAccess({
        family,
        targetTab: tab.view,
        hasActiveProject,
        verificationStatus,
        componentCount,
      });
      const autoVerifyCircuitRun =
        family === 'circuit' &&
        tab.view === 'logic' &&
        hasActiveProject &&
        !access.allowed &&
        access.reason === 'verify_required';

      if (autoVerifyCircuitRun && !handleVerifyCircuit()) return;

      if (!access.allowed && !autoVerifyCircuitRun) {
        if (access.reason === 'project_required') {
          showToast(access.message || 'Create or load a project in Overview first.', 'warning');
          if (family === 'fpga') {
            setActivePerspective('overview');
            setActiveCanvasView('overview');
          } else if (family === 'microcontroller') {
            setMcuInnerTab('overview');
          } else {
            setCircuitInnerTab('overview');
            setWorkspace('schematic');
          }
          return;
        }
        if (family === 'microcontroller' && tab.view === 'sim') {
          if (!handleVerifyCircuit()) {
            showToast(access.message || 'Fix circuit issues or use Circuit & Digital Twin bench.', 'warning');
            setMcuInnerTab('board');
            return;
          }
          setMcuInnerTab('sim');
          return;
        }
        showToast(access.message || 'Verify design first', 'warning');
        fullCircuitContext?.workspace.emit('selectBottomTab' as any, { tab: 'problems' });
        return;
      }

      if (family === 'fpga') {
        if (tab.perspective) setActivePerspective(tab.perspective);
        setActiveCanvasView(tab.view);
        return;
      }
      if (family === 'microcontroller') {
        const nextMcu = tab.view as MicrocontrollerTab;
        if (mcuInnerTab === 'sim' && nextMcu !== 'sim') {
          workspaceContext?.setIsSimulating?.(false);
        }
        setMcuInnerTab(nextMcu);
        return;
      }
      const next = tab.view as 'overview' | 'schematic' | 'logic' | 'analysis';
      if (next === 'logic') {
        setCircuitInnerTab('logic');
        setWorkspace('logic_simulation');
        return;
      }

      // Leaving Simulation -> stop live solver cleanly before returning to Design / Overview
      workspaceContext?.setIsSimulating?.(false);
      setCircuitInnerTab(next);
      if (next === 'schematic' || next === 'overview') {
        setWorkspace('schematic');
      }
    },
    [
      family,
      hasActiveProject,
      mcuInnerTab,
      componentCount,
      verificationStatus,
      handleVerifyCircuit,
      showToast,
      fullCircuitContext,
      setActivePerspective,
      setActiveCanvasView,
      setWorkspace,
      workspaceContext,
    ]
  );

  const activeRunAction = resolveActiveRunAction({
    activeWorkspace: effectiveWorkspace,
    activeCanvasView: activeInnerTab,
    isAutoFlowRunning,
    isJobRunning: activeJob.status === 'running',
    isCircuitSimulating: Boolean(workspaceContext?.isSimulating),
    isCircuitVerified: verificationStatus === 'verified',
  });

  const handleExecuteActiveRun = useCallback(() => {
    if (activeRunAction.disabled) return;

    if (family === 'microcontroller' && mcuInnerTab === 'overview') {
      setMcuInnerTab('board');
      return;
    }

    if (family === 'microcontroller' && mcuInnerTab !== 'sim') {
      setMcuRunTrigger((prev) => prev + 1);
      return;
    }

    switch (activeRunAction.id) {
      case 'verify_circuit':
        handleVerifyCircuit();
        break;
      case 'toggle_circuit_sim':
        workspaceContext?.setIsSimulating?.(!workspaceContext?.isSimulating);
        break;
      case 'compile':
        openFpgaConsole();
        void handleCompile();
        break;
      case 'simulate':
        openFpgaConsole();
        void handleSimulate();
        break;
      case 'synthesize':
        openFpgaConsole();
        void handleSynthesize();
        break;
      case 'place_and_route':
        openFpgaConsole();
        void handlePlaceAndRoute();
        break;
      case 'program':
        openFpgaConsole();
        void handleProgram();
        break;
      case 'auto_flow':
      default:
        openFpgaConsole();
        void runAutoFullFlow();
        break;
    }
  }, [
    activeRunAction.disabled,
    activeRunAction.id,
    family,
    mcuInnerTab,
    workspaceContext,
    handleVerifyCircuit,
    openFpgaConsole,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
    runAutoFullFlow,
  ]);

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[#060a13] relative font-sans text-slate-200">
      {/* OUTER TAB 1: Unified Top Workbench Bar (Identical Across All 3 Workspaces, with Attached Progress Indicator) */}
      <WorkbenchTopBar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        showSidebarToggle={true}
        activeInnerTabLabel={activeInnerTabLabel}
        onResetWorkspaceTab={() => {
          if (family === 'microcontroller') {
            workspaceContext?.setIsSimulating?.(false);
            setMcuInnerTab('overview');
          }
          if (family === 'circuit') {
            workspaceContext?.setIsSimulating?.(false);
            setCircuitInnerTab('overview');
            setWorkspace('schematic');
          }
        }}
        onSaveProject={onSaveCircuitProject}
        onSaveToDrive={onSaveCircuitToDrive}
        onImportProject={onImportCircuitProject ?? onOpenCircuitProject}
        onExportProject={onExportCircuitProject ?? onSaveCircuitProject}
        onShareProject={onShareCircuitProject}
        hasUnsavedChanges={effectiveUnsavedChanges}
        onRequestLeaveWorkspace={() => requestLeaveWorkspace()}
        onRequestSignOut={requestSignOut}
        activity={resolveTopBarActivity({
          externalOperation: externalOperationProgress,
          fpgaOperation: operationProgress,
          fpgaJob: family === 'fpga' ? activeJob : null,
          isFpgaAutoFlowRunning: family === 'fpga' && isAutoFlowRunning,
          mcuActivity: family === 'microcontroller' ? mcuActivity : null,
          circuitActivity: family === 'circuit' ? circuitActivity : null,
        })}
        onDismissActivity={() => {
          clearOperationProgress();
          onClearExternalOperationProgress?.();
          setMcuActivity(null);
          setCircuitActivity(null);
        }}
      />

      {/* Unified Body: Outer Tab 2 (Left Config) | Center Inner Tabs | Outer Tab 3 (Right Rail on desktop / Bottom Bar on mobile) */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0 relative">
        {sidebarOpen && (
          <div
            className="md:hidden fixed inset-0 bg-slate-950/55 z-30"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* OUTER TAB 2: Project Config Sidebar */}
        {family === 'fpga' ? (
          <ProjectConfigSidebar isOpen={sidebarOpen} />
        ) : (
          <UnifiedProjectConfigSidebar
            isOpen={sidebarOpen}
            workspaceFamily={family}
            workspaceLabel={familyLabel}
            targetLabel={targetLabel}
            projectName={workspaceContext?.projectName || 'Untitled Project'}
            existingProjectNames={existingWorkspaceProjectNames}
            componentCount={componentCount}
            wireCount={wireCount}
            onRenameProject={(nextName) => {
              const currentName = workspaceContext?.projectName || 'Untitled Project';
              const trimmed = nextName.trim();
              if (!trimmed) return false;
              if (isDuplicateProjectName(trimmed, existingWorkspaceProjectNames, currentName)) {
                showToast(
                  `A project named "${trimmed}" already exists. Choose a different name.`,
                  'warning'
                );
                return false;
              }
              workspaceContext?.setProjectName?.(trimmed);
              if (onUpdateEmbeddedProject) {
                onUpdateEmbeddedProject((prev) => ({ ...prev, name: trimmed }));
              }
              showToast(`Renamed project to "${trimmed}".`, 'success');
              return true;
            }}
            onNewProject={() => {
              setShowCreateProjectModal(true);
            }}
            onOpenProject={() => onOpenCircuitProject?.()}
            onSaveProject={() => onSaveCircuitProject?.()}
            onSaveToDrive={() => onSaveCircuitToDrive?.()}
            onImportProject={() => onImportCircuitProject?.()}
            onExportProject={() => onExportCircuitProject?.()}
            onDeleteProject={onDeleteCircuitProject}
            driveConnectedLabel={authStatus === 'signed_in' ? authUser?.email || 'Google Drive connected' : null}
            embeddedProject={family === 'microcontroller' ? embeddedProject : null}
            onUpdateEmbeddedProject={family === 'microcontroller' ? onUpdateEmbeddedProject : undefined}
            onOpenFirmwareFile={(path) => {
              if (onUpdateEmbeddedProject) {
                onUpdateEmbeddedProject((prev) => ({
                  ...prev,
                  activeFilePath: path,
                  openFilePaths: prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path],
                }));
              }
              setMcuInnerTab('firmware');
            }}
          />
        )}

        {/* CENTER: Workspace-Specific Inner Tabs */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 min-h-0 bg-[#060a13] relative">
          {/* On-demand New Project Dialog for Circuit Simulation & Microcontroller */}
          {family !== 'fpga' && showCreateProjectModal && (
            <CircuitStartModal
              isOpen={true}
              workspaceLabel={familyLabel}
              targetLabel={targetLabel}
              existingProjectNames={existingWorkspaceProjectNames}
              onCreateProject={(newName) => {
                const trimmed = newName.trim();
                if (!trimmed) return;
                if (isDuplicateProjectName(trimmed, existingWorkspaceProjectNames)) {
                  showToast(
                    `A project named "${trimmed}" already exists. Choose a different name.`,
                    'warning'
                  );
                  return;
                }
                if (fullCircuitContext && (componentCount > 0 || wireCount > 0 || hasExplicitProject)) {
                  fullCircuitContext.workspace.reset();
                }
                resetCircuitAnalysisState();
                onActiveDriveFolderIdChange?.(null);
                setVerifiedSignature(null);
                setFailedSignature(null);
                workspaceContext?.setProjectName?.(trimmed);
                setHasExplicitProject(true);
                setShowCreateProjectModal(false);
                if (onUpdateEmbeddedProject) {
                  onUpdateEmbeddedProject((prev) => ({ ...prev, name: trimmed }));
                }
                if (family === 'microcontroller') {
                  setMcuInnerTab('board');
                } else {
                  setCircuitInnerTab('schematic');
                  setWorkspace('schematic');
                }
                fullCircuitContext?.triggerUpdate();
              }}
              onOpenProject={() => {
                setShowCreateProjectModal(false);
                handleRefreshInlineProjects();
                if (family === 'microcontroller') {
                  setMcuInnerTab('overview');
                } else {
                  setCircuitInnerTab('overview');
                  setWorkspace('schematic');
                }
              }}
              onGoHome={() => setShowCreateProjectModal(false)}
            />
          )}

          {/* CIRCUIT SIMULATION INNER TABS — mount only the active canvas so shared SVG component nodes are never stolen */}
          {fullCircuitContext && isCircuitOverview && (
            <WorkspaceOverview
              workspaceFamily="circuit"
              workspaceLabel={familyLabel}
              targetLabel={targetLabel}
              projectName={workspaceContext?.projectName || 'Untitled Project'}
              componentCount={componentCount}
              wireCount={wireCount}
              loadedFiles={circuitLoadedFiles}
              savedProjects={inlineSavedProjects}
              isLoadingSavedProjects={authStatus === 'signed_in' && isDriveLoading}
              isDriveConnected={authStatus === 'signed_in'}
              onOpenSavedProject={(id, source) => {
                if (source === 'drive') {
                  void handleQuickOpenDriveProject(id);
                } else {
                  void handleQuickOpenSavedProject(id);
                }
              }}
              onImportProject={onImportCircuitProject ?? onOpenCircuitProject}
              verificationStatus={verificationStatus}
              hasActiveProject={hasActiveProject}
              isSimulating={Boolean(workspaceContext?.isSimulating)}
              onCreateProject={() => setShowCreateProjectModal(true)}
              onOpenProject={handleRefreshInlineProjects}
              onVerifyDesign={() => {
                if (!hasActiveProject) {
                  showToast('Create or load a project in Overview first.', 'warning');
                  return false;
                }
                return handleVerifyCircuit();
              }}
              onSelectTab={(tabView) => {
                if (!hasActiveProject) {
                  showToast('Create or load a project in Overview first.', 'warning');
                  return;
                }
                if (tabView === 'logic') {
                  if (verificationStatus !== 'verified') {
                    showToast('Verify design first', 'warning');
                    setCircuitInnerTab('schematic');
                    return;
                  }
                  setCircuitInnerTab('logic');
                  setWorkspace('logic_simulation');
                  return;
                }
                setCircuitInnerTab(tabView as 'schematic' | 'analysis');
              }}
              onPrimaryAction={() => {
                if (!hasActiveProject) {
                  setShowCreateProjectModal(true);
                  return;
                }
                if (verificationStatus === 'verified') {
                  setCircuitInnerTab('logic');
                  setWorkspace('logic_simulation');
                  workspaceContext?.setIsSimulating?.(true);
                } else {
                  const passed = handleVerifyCircuit();
                  setCircuitInnerTab(passed ? 'logic' : 'schematic');
                  if (passed) setWorkspace('logic_simulation');
                }
              }}
            />
          )}

          {fullCircuitContext && isCircuitSchematic && (
            <div className="flex-1 flex overflow-hidden min-h-0">
              <SchematicWorkspace
                {...fullCircuitContext}
                verificationStatus={verificationStatus}
                onVerifyDesign={handleVerifyCircuit}
              />
            </div>
          )}

          {fullCircuitContext && isCircuitLogic && (
            <div className="flex-1 flex overflow-hidden min-h-0">
              <LogicSimulationWorkspace {...fullCircuitContext} />
            </div>
          )}

          {fullCircuitContext && isCircuitAnalysis && (
            <CircuitAnalysisView
              workspace={fullCircuitContext.workspace}
              projectName={fullCircuitContext.projectName}
              isSimulating={fullCircuitContext.isSimulating}
              onToggleSimulation={() => fullCircuitContext.setIsSimulating(!fullCircuitContext.isSimulating)}
              updateTrigger={fullCircuitContext.updateTrigger}
              onActivityChange={setCircuitActivity}
            />
          )}

          {/* MICROCONTROLLER INNER TABS */}
          {fullCircuitContext && isMcuOverview && (
            <WorkspaceOverview
              workspaceFamily="microcontroller"
              workspaceLabel={familyLabel}
              targetLabel={targetLabel}
              projectName={workspaceContext?.projectName || 'Untitled Project'}
              componentCount={componentCount}
              wireCount={wireCount}
              firmwareFileCount={embeddedProject ? Object.keys(embeddedProject.files).length : 0}
              loadedFiles={mcuLoadedFiles}
              savedProjects={inlineSavedProjects}
              isLoadingSavedProjects={authStatus === 'signed_in' && isDriveLoading}
              isDriveConnected={authStatus === 'signed_in'}
              onOpenSavedProject={(id, source) => {
                if (source === 'drive') {
                  void handleQuickOpenDriveProject(id);
                } else {
                  void handleQuickOpenSavedProject(id);
                }
              }}
              onImportProject={onImportCircuitProject ?? onOpenCircuitProject}
              verificationStatus={verificationStatus}
              hasActiveProject={hasActiveProject}
              isSimulating={Boolean(workspaceContext?.isSimulating)}
              onCreateProject={() => setShowCreateProjectModal(true)}
              onOpenProject={handleRefreshInlineProjects}
              onVerifyDesign={() => {
                if (!hasActiveProject) {
                  showToast('Create or load a project in Overview first.', 'warning');
                  return false;
                }
                return handleVerifyCircuit();
              }}
              onSelectTab={(tabView) => {
                if (!hasActiveProject) {
                  showToast('Create or load a project in Overview first.', 'warning');
                  return;
                }
                if (tabView === 'sim' && componentCount > 0 && verificationStatus !== 'verified') {
                  if (!handleVerifyCircuit()) {
                    showToast('Fix circuit issues or open Circuit & Digital Twin bench.', 'warning');
                    setMcuInnerTab('board');
                    return;
                  }
                }
                setMcuInnerTab(tabView as MicrocontrollerTab);
              }}
              onPrimaryAction={() => {
                if (!hasActiveProject) {
                  setShowCreateProjectModal(true);
                  return;
                }
                setMcuInnerTab('board');
              }}
            />
          )}

          {fullCircuitContext && isMicrocontroller && embeddedProject && onUpdateEmbeddedProject && (
            <MicrocontrollerWorkspace
              circuitContext={fullCircuitContext}
              activeTab={mcuInnerTab}
              project={embeddedProject}
              onUpdateProject={onUpdateEmbeddedProject}
              onNotify={(msg, type = 'info') => showToast(msg, type)}
              runTriggerCounter={mcuRunTrigger}
              verificationStatus={verificationStatus}
              onVerifyDesign={handleVerifyCircuit}
              isDesktopConsoleOpen={isDesktopMcuConsoleOpen}
              isMobileConsoleOpen={isMobileMcuConsoleOpen}
              onSetDesktopConsoleOpen={setIsDesktopMcuConsoleOpen}
              onSetMobileConsoleOpen={setIsMobileMcuConsoleOpen}
              onIssuesCountChange={setMcuIssueCount}
              onActivityChange={setMcuActivity}
            />
          )}

          {/* FPGA INNER TABS */}
          <div
            className="flex-1 overflow-hidden min-h-0"
            style={{ display: isOverview ? 'flex' : 'none' }}
          >
            <WorkbenchOverview />
          </div>

          {hasOpenedStudio && (
            <div
              className="flex-1 flex flex-col overflow-hidden relative min-h-0"
              style={{ display: isFpgaStudio ? 'flex' : 'none' }}
            >
              <div className="flex-1 flex overflow-hidden relative min-h-0">

                {/* Center Canvas + Desktop Bottom Slide Console */}
                <div className="flex-1 flex flex-col overflow-hidden min-w-0 min-h-0 bg-[#010409]">
                  <div className="flex-1 overflow-hidden min-w-0 min-h-0 flex flex-col">
                    <EngineeringCanvas />
                  </div>

                  {(isFpgaTwinView ? isDesktopFpgaTwinConsoleOpen : isDesktopFpgaConsoleOpen) && (
                    <div className="hidden md:block shrink-0" data-testid="desktop-fpga-console-bottom">
                      <JobMonitor
                        dock="bottom"
                        height={fpgaConsoleHeight}
                        onResize={setFpgaConsoleHeight}
                        onClose={() =>
                          isFpgaTwinView
                            ? setIsDesktopFpgaTwinConsoleOpen(false)
                            : setIsDesktopFpgaConsoleOpen(false)
                        }
                      />
                    </div>
                  )}
                </div>

                {/* Desktop Right Slide (Signal Inspector) */}
                {!isFpgaTwinView && isDesktopFpgaRightOpen && (
                  <div className="hidden md:flex h-full shrink-0" data-testid="desktop-fpga-right-slide">
                    <FPGASignalInspector onClose={() => setIsDesktopFpgaRightOpen(false)} />
                  </div>
                )}

                {/* Mobile Right Slide Drawer (< md) */}
                {!isFpgaTwinView && isMobileFpgaRightOpen && (
                  <>
                    <div
                      className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
                      onClick={() => setIsMobileFpgaRightOpen(false)}
                    />
                    <div
                      data-testid="mobile-fpga-right-drawer"
                      className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[85vw] shadow-2xl"
                    >
                      <FPGASignalInspector onClose={() => setIsMobileFpgaRightOpen(false)} />
                    </div>
                  </>
                )}

                {/* Mobile Bottom Slide FPGA Console Drawer (< md) */}
                {isMobileFpgaConsoleOpen && (
                  <>
                    <div
                      className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
                      onClick={() => setIsMobileFpgaConsoleOpen(false)}
                    />
                    <div
                      data-testid="mobile-fpga-console-drawer"
                      className="md:hidden absolute inset-x-0 bottom-0 z-40 h-[55vh] max-h-[420px] flex flex-col shadow-2xl"
                    >
                      <JobMonitor
                        dock="bottom"
                        height={300}
                        onClose={() => setIsMobileFpgaConsoleOpen(false)}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* OUTER TAB 3: Shared Right Icon Rail (Shows Active Workspace's Own Inner Tabs) */}
        <WorkbenchLeftRail
          activeRunAction={activeRunAction}
          onExecuteActiveRun={handleExecuteActiveRun}
          activeInnerTab={activeInnerTab}
          onSelectInnerTab={handleSelectInnerTab}
          onSaveToDrive={family === 'fpga' ? undefined : onSaveCircuitToDrive}
          circuitWorkspace={fullCircuitContext?.workspace}
          onWorkspaceUpdate={fullCircuitContext?.triggerUpdate}
          circuitVerificationStatus={verificationStatus}
          hasActiveProject={hasActiveProject}
          showConsoleToggle={
            (family === 'fpga' && isFpgaStudio) ||
            (family === 'circuit' && (isCircuitSchematic || isCircuitLogic)) ||
            (family === 'microcontroller' && (mcuInnerTab === 'firmware' || mcuInnerTab === 'serial' || mcuInnerTab === 'specs'))
          }
          isConsoleOpen={
            family === 'fpga'
              ? (isFpgaTwinView ? isDesktopFpgaTwinConsoleOpen : isDesktopFpgaConsoleOpen) || isMobileFpgaConsoleOpen
              : family === 'microcontroller'
                ? isDesktopMcuConsoleOpen || isMobileMcuConsoleOpen
                : false
          }
          onToggleConsole={() => {
            if (family === 'fpga') {
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                setIsMobileFpgaConsoleOpen((prev) => !prev);
              } else if (isFpgaTwinView) {
                setIsDesktopFpgaTwinConsoleOpen((prev) => !prev);
              } else {
                setIsDesktopFpgaConsoleOpen((prev) => !prev);
              }
            } else if (family === 'circuit') {
              workspaceContext?.workspace?.emit('toggleBottomPanel' as any, {});
            } else if (family === 'microcontroller') {
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                setIsMobileMcuConsoleOpen((prev) => !prev);
              } else {
                setIsDesktopMcuConsoleOpen((prev) => !prev);
              }
            }
          }}
          consoleBadgeCount={family === 'fpga' ? fpgaIssueCount : mcuIssueCount}
        />
      </div>

      {/* Modals & Notifications */}
      <ProjectsHubModal />
      <SignInDialog
        isOpen={showSignInDialog}
        isBusy={authStatus === 'signing_in'}
        errorMessage={authError}
        onClose={closeSignInDialog}
        onContinueWithGoogle={() => void signInWithGoogle()}
      />
      <LeaveWorkspaceDialog
        isOpen={Boolean(leaveModalState)}
        reason={leaveModalState?.reason ?? 'unsaved'}
        destinationLabel={leaveModalState?.destinationLabel}
        projectName={family === 'fpga' ? undefined : workspaceContext?.projectName}
        isSaving={isSavingForExit}
        onStay={() => setLeaveModalState(null)}
        onSaveAndLeave={() => void handleLeaveSaveAndContinue()}
        onLeaveWithoutSaving={handleLeaveDiscard}
      />
      <SignOutVaultDialog
        isOpen={showSignOutVaultDialog}
        isBusy={isSigningOut}
        userLabel={authUser?.email || authUser?.displayName || null}
        onCancel={() => setShowSignOutVaultDialog(false)}
        onSignOutKeepLocal={() => void handleConfirmSignOutVault(false)}
        onSignOutClearLocal={() => void handleConfirmSignOutVault(true)}
      />
      <WorkbenchToasts />
    </div>
  );
};

export interface FPGAWorkbenchProps extends Partial<WorkspaceContextData> {
  targetLabel?: string;
  embeddedProject?: EmbeddedProject | null;
  onUpdateEmbeddedProject?: React.Dispatch<React.SetStateAction<EmbeddedProject>>;
  onNewCircuitProject?: () => void;
  onOpenCircuitProject?: () => void;
  onSaveCircuitProject?: () => void;
  onSaveCircuitToDrive?: () => void;
  onImportCircuitProject?: () => void;
  onExportCircuitProject?: () => void;
  onShareCircuitProject?: () => void;
  onDeleteCircuitProject?: () => void;
  externalOperationProgress?: ProjectOperationState | null;
  onClearExternalOperationProgress?: () => void;
  hasExternalUnsavedChanges?: boolean;
  loadedProjectTick?: number;
  resetProjectTick?: number;
  onActiveDriveFolderIdChange?: (folderId: string | null) => void;
  onSaveBeforeLeave?: () => Promise<boolean | void> | boolean | void;
  onConfirmLeaveWorkspace?: () => void;
  exitGuardRef?: React.MutableRefObject<((onApproved?: () => void) => void) | null>;
}

export const FPGAWorkbench: React.FC<FPGAWorkbenchProps> = ({
  targetLabel,
  embeddedProject,
  onUpdateEmbeddedProject,
  onNewCircuitProject,
  onOpenCircuitProject,
  onSaveCircuitProject,
  onSaveCircuitToDrive,
  onImportCircuitProject,
  onExportCircuitProject,
  onShareCircuitProject,
  onDeleteCircuitProject,
  externalOperationProgress,
  onClearExternalOperationProgress,
  hasExternalUnsavedChanges,
  loadedProjectTick,
  resetProjectTick,
  onActiveDriveFolderIdChange,
  onSaveBeforeLeave,
  onConfirmLeaveWorkspace,
  exitGuardRef,
  ...workspaceContext
}) => {
  const memoizedWorkspaceContext = React.useMemo(
    () => workspaceContext,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      workspaceContext.workspace,
      workspaceContext.registry,
      workspaceContext.assetLoader,
      workspaceContext.projectName,
      workspaceContext.updateTrigger,
      workspaceContext.triggerUpdate,
      workspaceContext.isSimulating,
      workspaceContext.setIsSimulating,
      workspaceContext.selectedComponent,
      workspaceContext.setSelectedComponent,
    ]
  );

  return (
    <FPGAWorkbenchProvider>
      <FPGAWorkbenchShell
        workspaceContext={memoizedWorkspaceContext}
        targetLabel={targetLabel}
        embeddedProject={embeddedProject}
        onUpdateEmbeddedProject={onUpdateEmbeddedProject}
        onNewCircuitProject={onNewCircuitProject}
        onOpenCircuitProject={onOpenCircuitProject}
        onSaveCircuitProject={onSaveCircuitProject}
        onSaveCircuitToDrive={onSaveCircuitToDrive}
        onImportCircuitProject={onImportCircuitProject}
        onExportCircuitProject={onExportCircuitProject}
        onShareCircuitProject={onShareCircuitProject}
        onDeleteCircuitProject={onDeleteCircuitProject}
        externalOperationProgress={externalOperationProgress}
        onClearExternalOperationProgress={onClearExternalOperationProgress}
        hasExternalUnsavedChanges={hasExternalUnsavedChanges}
        loadedProjectTick={loadedProjectTick}
        resetProjectTick={resetProjectTick}
        onActiveDriveFolderIdChange={onActiveDriveFolderIdChange}
        onSaveBeforeLeave={onSaveBeforeLeave}
        onConfirmLeaveWorkspace={onConfirmLeaveWorkspace}
        exitGuardRef={exitGuardRef}
      />
    </FPGAWorkbenchProvider>
  );
};
