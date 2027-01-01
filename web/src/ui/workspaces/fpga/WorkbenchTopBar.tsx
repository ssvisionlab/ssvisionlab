import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  Upload,
  Download,
  Save,
  HardDrive,
  Loader2,
  Home,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  X,
  MoreVertical,
  Share2,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { useWorkbenchStore } from '../../../core/state/useWorkbenchStore';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { ProgressStrip } from '../../components/OperationProgressBar';
import { AccountSyncControls } from '../../components/AccountSyncControls';
import type { TopBarActivity } from './topBarProgress';
import { useDriveSync } from '../../../storage/useDriveSync';
import { syncVaultWithDrive } from '../../../storage/driveSync';

interface WorkbenchTopBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  showSidebarToggle?: boolean;
  activeInnerTabLabel?: string;
  onResetWorkspaceTab?: () => void;
  onSaveProject?: () => void;
  onSaveToDrive?: () => void;
  onImportProject?: () => void;
  onExportProject?: () => void;
  onShareProject?: () => void;
  isExternalDriveSyncing?: boolean;
  onRequestLeaveWorkspace?: () => void;
  onRequestSignOut?: () => void;
  hasUnsavedChanges?: boolean;
  activity?: TopBarActivity | null;
  onDismissActivity?: () => void;
}

const FPGA_STUDIO_LABELS: Record<string, string> = {
  overview: 'Overview',
  monaco: 'RTL Editor',
  waveform: 'Simulation Waves',
  rtl_viewer: 'RTL Schematic',
  digital_twin: 'Digital Twin',
  board: 'Digital Twin',
  pin_planner: 'Pin Planner',
  timing_studio: 'Timing Analyzer',
  floorplan_studio: 'Floorplan',
  hardware_manager: 'Flash & JTAG',
};

export const WorkbenchTopBar: React.FC<WorkbenchTopBarProps> = ({
  sidebarOpen,
  onToggleSidebar,
  showSidebarToggle = true,
  activeInnerTabLabel,
  onResetWorkspaceTab,
  onSaveProject,
  onSaveToDrive,
  onImportProject,
  onExportProject,
  onShareProject,
  isExternalDriveSyncing = false,
  onRequestLeaveWorkspace,
  onRequestSignOut,
  hasUnsavedChanges = false,
  activity = null,
  onDismissActivity,
}) => {
  const {
    importProjectJson,
    exportProjectJson,
    handleSave,
    showToast,
    authStatus,
    authUser,
    isDriveSyncing,
    openSignInDialog,
    signInWithGoogle,
    signOutGoogle,
  } = useFPGAContext();
  const setActiveView = useWorkbenchStore((state) => state.setActiveView);
  const { activeWorkspace, getWorkspaceLabel } = useWorkspaceManager();
  const { activeCanvasView, setActivePerspective, setActiveCanvasView } = usePerspectiveStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const driveSync = useDriveSync();

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [actionsMenuOpen]);

  const isFpga = activeWorkspace === 'fpga_development';
  const busyDrive = (isFpga ? isDriveSyncing : isExternalDriveSyncing) || driveSync.status === 'syncing';

  const handleImportClick = () => {
    if (isFpga) {
      fileInputRef.current?.click();
    } else {
      onImportProject?.();
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      importProjectJson(text);
    } catch {
      showToast('Could not read the selected project file.', 'error');
    }
  };

  const handleSaveClick = () => {
    if (isFpga) {
      void handleSave();
    } else {
      onSaveProject?.();
    }
  };

  const handleDriveClick = () => {
    if (isFpga) {
      if (authStatus === 'signed_in') {
        void handleSave();
      } else {
        void signInWithGoogle();
      }
      return;
    }
    onSaveToDrive?.();
  };

  const handleExportClick = () => {
    if (isFpga) {
      void exportProjectJson();
    } else {
      onExportProject?.();
    }
  };

  const goHome = () => {
    if (onRequestLeaveWorkspace) {
      onRequestLeaveWorkspace();
      return;
    }
    setActiveView('entry');
  };

  const workspaceLabel = getWorkspaceLabel(activeWorkspace);
  const innerTabLabel =
    activeInnerTabLabel ??
    (isFpga ? (FPGA_STUDIO_LABELS[activeCanvasView] ?? 'Overview') : 'Workspace');

  const accentText =
    activeWorkspace === 'fpga_development'
      ? 'text-indigo-300'
      : activeWorkspace === 'microcontroller'
        ? 'text-amber-300'
        : 'text-cyan-300';

  const activityPct = activity ? Math.max(0, Math.min(100, Math.round(activity.progress))) : 0;

  return (
    <header className="relative h-14 shrink-0 bg-[#080d18] border-b border-[#1b2438] px-2 sm:px-4 flex items-center justify-between gap-1 sm:gap-3 select-none z-20 overflow-visible">
      {/* Left: Burger Config Toggle, Brand & Unified Workspace > Inner Tab Breadcrumb */}
      <div className="flex items-center gap-1 sm:gap-3 min-w-0">
        {showSidebarToggle && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle Project Config Sidebar"
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Hide Project Config' : 'Show Project Config'}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
              sidebarOpen
                ? 'bg-[#162038] border-[#2e3d62] text-white'
                : 'bg-[#0f1626] border-[#1f2a42] text-slate-300 hover:text-white hover:border-[#2e3d62]'
            }`}
          >
            <Menu size={16} />
          </button>
        )}

        <nav
          aria-label="Workspace Path"
          className="flex items-center gap-1 sm:gap-1.5 text-[11.5px] text-slate-400 min-w-0"
        >
          <button
            type="button"
            data-testid="topbar-home-btn"
            onClick={goHome}
            title="Home"
            aria-label="Home"
            className="w-10 h-10 md:w-7 md:h-7 rounded-md bg-[#0f1626] hover:bg-[#19243d] border border-[#1f2a42] hover:border-sky-400/40 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Home size={13} className="text-sky-400" />
          </button>

          <ChevronRight size={12} className="hidden sm:block text-slate-600 shrink-0" />

          <button
            type="button"
            onClick={() => {
              if (isFpga) {
                setActivePerspective('overview');
                setActiveCanvasView('overview');
              } else {
                onResetWorkspaceTab?.();
              }
            }}
            className="hidden sm:inline-flex px-1.5 py-0.5 rounded hover:bg-[#152039] hover:text-white transition-colors cursor-pointer bg-transparent border-none text-slate-300 font-medium whitespace-nowrap"
          >
            {workspaceLabel}
          </button>

          <ChevronRight size={12} className="hidden sm:block text-slate-600 shrink-0" />

          <span className={`hidden sm:inline ${accentText} font-semibold whitespace-nowrap`}>
            {innerTabLabel}
          </span>
        </nav>
      </div>

      {/* Center/Inline Top-Bar Activity Readout (replaces floating top-right popup) */}
      {activity && (
        <div
          role="status"
          aria-live="polite"
          data-testid="topbar-activity-indicator"
          title={activity.detail || activity.label}
          className="hidden md:flex items-center gap-2 min-w-0 max-w-[260px] px-2.5 py-1 rounded-md bg-[#0e1526] border border-[#222f4d] text-[11px] font-medium"
        >
          {activity.status === 'running' ? (
            <Loader2 size={13} className="animate-spin text-violet-400 shrink-0" />
          ) : activity.status === 'success' ? (
            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={13} className="text-rose-400 shrink-0" />
          )}
          <span className="truncate text-slate-200">{activity.label}</span>
          {activity.status === 'running' && !activity.indeterminate && activityPct > 0 && (
            <span className="font-mono text-[10.5px] font-bold text-violet-300 tabular-nums shrink-0">
              {activityPct}%
            </span>
          )}
          {onDismissActivity && activity.status !== 'running' && (
            <button
              type="button"
              onClick={onDismissActivity}
              aria-label="Dismiss status"
              className="text-slate-400 hover:text-white bg-transparent border-none p-0.5 cursor-pointer shrink-0 flex items-center justify-center"
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {/* Right: Unified Actions Across All 3 Workspaces (Save, Save to Drive, Import, Export, Auth) */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {isFpga && (
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.ssvision.json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Import FPGA Project JSON"
          />
        )}

        <button
          type="button"
          onClick={handleSaveClick}
          disabled={busyDrive}
          aria-label={hasUnsavedChanges ? 'Save unsaved changes' : 'Save project'}
          title={
            hasUnsavedChanges
              ? `Save unsaved changes in ${workspaceLabel}`
              : `Save ${workspaceLabel} project`
          }
          className={`w-10 h-10 md:w-8 md:h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
            hasUnsavedChanges
              ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/55 text-amber-300'
              : 'bg-[#101c30] hover:bg-[#162742] border-[#223959] hover:border-[#355685] text-emerald-400 hover:text-emerald-300'
          }`}
        >
          <Save size={15} />
        </button>

        <div ref={actionsMenuRef} className="relative shrink-0">
          <button
            type="button"
            data-testid="topbar-more-actions-btn"
            aria-label="More project actions"
            aria-expanded={actionsMenuOpen}
            title="More project actions (Drive, Import, Export)"
            onClick={() => setActionsMenuOpen((prev) => !prev)}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              actionsMenuOpen
                ? 'bg-[#162038] border-sky-400/45 text-white'
                : 'bg-[#0f1626] hover:bg-[#17223a] border-[#1f2a42] hover:border-[#334668] text-slate-300 hover:text-white'
            }`}
          >
            {busyDrive ? <Loader2 size={15} className="animate-spin text-sky-300" /> : <MoreVertical size={15} />}
          </button>

          {actionsMenuOpen && (
            <div
              role="menu"
              data-testid="topbar-more-actions-menu"
              className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[#0b111e] border border-[#22304a] shadow-[0_14px_38px_rgba(0,0,0,0.65)] p-1.5 z-50 flex flex-col gap-0.5"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="topbar-save-drive-btn"
                disabled={busyDrive}
                onClick={() => {
                  setActionsMenuOpen(false);
                  handleDriveClick();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-[12px] font-medium text-sky-200 hover:bg-sky-500/15 flex items-center gap-2.5 cursor-pointer bg-transparent border-none disabled:opacity-50"
              >
                <HardDrive size={14} className="text-sky-400 shrink-0" />
                <span>{authStatus === 'signed_in' ? 'Save to Google Drive' : 'Connect & Save to Drive'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActionsMenuOpen(false);
                  handleImportClick();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-[12px] font-medium text-slate-200 hover:bg-slate-800/80 flex items-center gap-2.5 cursor-pointer bg-transparent border-none"
              >
                <Upload size={14} className="text-teal-400 shrink-0" />
                <span>Import Project (.json)</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActionsMenuOpen(false);
                  handleExportClick();
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left text-[12px] font-medium text-slate-200 hover:bg-slate-800/80 flex items-center gap-2.5 cursor-pointer bg-transparent border-none"
              >
                <Download size={14} className="text-sky-400 shrink-0" />
                <span>Export Project (.json)</span>
              </button>

              {!isFpga && onShareProject && (
                <>
                  <div className="my-1 h-px bg-[#1b2438]" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="topbar-share-link-btn"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      onShareProject();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left text-[12px] font-medium text-cyan-200 hover:bg-cyan-500/15 flex items-center gap-2.5 cursor-pointer bg-transparent border-none"
                  >
                    <Share2 size={14} className="text-cyan-400 shrink-0" />
                    <span>Share Link</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="h-5 w-px bg-[#1f2a42] mx-0.5 hidden sm:block" />

        <AccountSyncControls
          status={authStatus}
          user={authUser}
          driveSync={driveSync}
          onOpenSignIn={openSignInDialog}
          onReconnect={() => void signInWithGoogle()}
          onSyncNow={() => void syncVaultWithDrive()}
          onRequestSignOut={() => {
            if (onRequestSignOut) {
              onRequestSignOut();
              return;
            }
            void signOutGoogle();
          }}
        />
      </div>

      {/* Attached Bottom-Edge Loading & Progress Strip on External Workspace Top Bar */}
      {activity && (
        <ProgressStrip
          progress={activity.progress}
          status={activity.status}
          label={activity.label}
          indeterminate={activity.indeterminate}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
          testId="topbar-progress-strip"
        />
      )}
    </header>
  );
};
