import React, { useRef } from 'react';
import {
  Menu,
  Upload,
  Download,
  Save,
  HardDrive,
  LogOut,
  RefreshCw,
  Loader2,
  Home,
  ChevronRight,
  UserRound,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { useWorkbenchStore } from '../../../core/state/useWorkbenchStore';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import type { TopBarActivity } from './topBarProgress';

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

  const isFpga = activeWorkspace === 'fpga_development';
  const busyDrive = isFpga ? isDriveSyncing : isExternalDriveSyncing;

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
    <header className="relative h-14 shrink-0 bg-[#080d18] border-b border-[#1b2438] px-2 sm:px-4 flex items-center justify-between gap-1 sm:gap-3 select-none z-20 overflow-hidden">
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

        <button
          type="button"
          data-testid="topbar-save-drive-btn"
          onClick={handleDriveClick}
          disabled={busyDrive}
          aria-label="Save to Google Drive"
          title={
            authStatus === 'signed_in'
              ? `Save to Google Drive (${authUser?.email || 'Engineering Karnal'})`
              : 'Connect & Save to Google Drive'
          }
          className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 hover:border-sky-300/60 text-sky-300 hover:text-sky-200 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          {busyDrive ? <Loader2 size={15} className="animate-spin" /> : <HardDrive size={15} />}
        </button>

        <button
          type="button"
          onClick={handleImportClick}
          aria-label="Import project"
          title={`Import ${workspaceLabel} project (.json / .ssvision.json)`}
          className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-[#0d1626] hover:bg-[#132138] border border-[#1e3148] hover:border-[#2c4b6e] text-[#2dd4bf] hover:text-teal-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Upload size={15} />
        </button>

        <button
          type="button"
          onClick={handleExportClick}
          aria-label="Download project JSON"
          title={`Download / Export ${workspaceLabel} project (.ssvision.json)`}
          className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-[#0f1728] hover:bg-[#17223a] border border-[#24324e] hover:border-[#374c74] text-[#38bdf8] hover:text-sky-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Download size={15} />
        </button>

        <div className="h-5 w-px bg-[#1f2a42] mx-0.5 hidden sm:block" />

        {authStatus === 'signed_in' && authUser ? (
          <div className="flex items-center gap-2 pl-1">
            {authUser.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || authUser.email || 'Google Account'}
                title={authUser.email || authUser.displayName || 'Connected to Google Drive'}
                className="w-7 h-7 rounded-full border border-[#2e3d62] object-cover shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div
                title={authUser.email || authUser.displayName || 'Connected to Google Drive'}
                className="w-7 h-7 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[11px] font-bold flex items-center justify-center shrink-0"
              >
                {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                if (onRequestSignOut) {
                  onRequestSignOut();
                  return;
                }
                void signOutGoogle();
              }}
              title="Sign out"
              aria-label="Sign out of Google Drive"
              className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-[#11192c] hover:bg-[#1c2742] border border-[#22304e] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <LogOut size={14} />
            </button>
          </div>
        ) : authStatus === 'needs_reauth' ? (
          <div className="flex items-center gap-1 sm:gap-2 pl-0.5 sm:pl-1">
            {authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || authUser.email || 'Google Account'}
                title={authUser.email || authUser.displayName || 'Signed in'}
                className="w-7 h-7 rounded-full border border-amber-400/50 object-cover shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : authUser ? (
              <div
                title={authUser.email || authUser.displayName || 'Signed in'}
                className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[11px] font-bold flex items-center justify-center shrink-0"
              >
                {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              title="Refresh Google Drive access (keeps your signed-in account)"
              aria-label="Reconnect Google Drive"
              className="w-10 h-10 sm:w-auto sm:px-2.5 md:h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
            >
              <RefreshCw size={13} />
              <span className="hidden sm:inline">Reconnect</span>
            </button>
          </div>
        ) : authStatus === 'anonymous' ? (
          <div className="flex items-center gap-1 sm:gap-1.5 pl-0.5 sm:pl-1">
            <button
              type="button"
              onClick={openSignInDialog}
              title="Guest / Trial session (anonymous account auto-deleted when you leave). Click to sign in with Google."
              aria-label="Guest / Trial account - sign in with Google"
              className="w-10 h-10 sm:w-auto sm:px-2.5 md:h-8 rounded-lg bg-[#11192b] hover:bg-[#19243d] border border-[#24324f] hover:border-slate-500/70 text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
            >
              <UserRound size={14} className="text-slate-300 shrink-0" />
              <span className="hidden sm:inline">Guest / Trial</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onRequestSignOut) {
                  onRequestSignOut();
                  return;
                }
                void signOutGoogle();
              }}
              title="End session and delete Guest / Trial account"
              aria-label="Sign out and delete Guest / Trial account"
              className="w-10 h-10 md:w-8 md:h-8 rounded-lg bg-[#11192c] hover:bg-rose-500/15 border border-[#22304e] hover:border-rose-400/50 text-slate-300 hover:text-rose-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <LogOut size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={openSignInDialog}
            disabled={authStatus === 'signing_in'}
            className="h-10 md:h-8 px-3 rounded-lg bg-[#f8fafc] hover:bg-white text-[#0f172a] border border-slate-300 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {authStatus === 'signing_in' ? (
              <Loader2 size={13} className="animate-spin text-slate-600 shrink-0" />
            ) : (
              <UserRound size={13} className="text-slate-700 shrink-0" />
            )}
            <span>{authStatus === 'signing_in' ? 'Signing in...' : 'Sign in'}</span>
          </button>
        )}
      </div>

      {/* Attached Bottom-Edge Loading & Progress Strip on External Workspace Top Bar */}
      {activity && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={activity.status === 'running' ? activityPct : 100}
          aria-label={activity.label}
          data-testid="topbar-progress-strip"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-[#141a2b]/95 overflow-hidden z-30"
        >
          <div
            className={`h-full transition-all duration-200 ease-out ${
              activity.status === 'success'
                ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 shadow-[0_0_10px_rgba(16,185,129,0.8)]'
                : activity.status === 'error'
                  ? 'bg-gradient-to-r from-rose-500 via-red-400 to-amber-400 shadow-[0_0_10px_rgba(244,63,94,0.85)]'
                  : activity.indeterminate
                    ? 'topbar-progress-indeterminate bg-gradient-to-r from-violet-600 via-fuchsia-500 to-indigo-400 shadow-[0_0_14px_rgba(139,92,246,0.95)]'
                    : 'bg-gradient-to-r from-violet-600 via-purple-500 to-indigo-400 shadow-[0_0_14px_rgba(139,92,246,0.95)]'
            }`}
            style={
              activity.status === 'running' && activity.indeterminate
                ? undefined
                : { width: `${activity.status === 'running' ? Math.max(8, activityPct) : 100}%` }
            }
          />
        </div>
      )}
    </header>
  );
};
