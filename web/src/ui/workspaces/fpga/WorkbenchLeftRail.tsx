import React, { useState } from 'react';
import {
  Play,
  Square,
  Loader2,
  Home,
  Code2,
  Activity,
  Layers,
  LayoutGrid,
  Grid3x3,
  Cpu,
  SlidersHorizontal,
  Settings,
  PanelRightOpen,
  PanelRightClose,
  X,
  HardDrive,
  Terminal,
  GitBranch,
  Grid,
  Tag,
  LocateFixed,
  Eye,
  Compass,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import type { CircuitVerificationStatus } from '../../../electronics/electrical/circuitVerification';
import { usePerspectiveStore, PerspectiveType } from '../../../core/state/usePerspectiveStore';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';
import { getWorkspaceFamily, type WorkspaceFamily } from '../../../core/services/workspaceRouting';
import { ActiveRunActionDescriptor } from './workbenchRunAction';
import type { Workspace } from '../../../editor/workspace/Workspace';

type DrawerMode = 'copilot' | 'settings' | null;

export interface RailStudioItem {
  id: string;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
  view: string;
  perspective?: PerspectiveType;
}

interface HoverTooltipState {
  label: string;
  hint?: string;
  badge?: string;
  tone?: 'emerald' | 'indigo' | 'rose' | 'cyan' | 'amber' | 'slate';
  top: number;
  right: number;
}

export const FPGA_RAIL_TABS: RailStudioItem[] = [
  { id: 'overview', label: 'Project Overview', icon: Home, view: 'overview', perspective: 'overview' },
  { id: 'monaco', label: 'RTL Code Editor', icon: Code2, view: 'monaco', perspective: 'hdl' },
  { id: 'waveform', label: 'Simulation Waveform Viewer', icon: Activity, view: 'waveform', perspective: 'simulation' },
  { id: 'rtl_viewer', label: 'RTL Schematic Viewer', icon: Layers, view: 'rtl_viewer', perspective: 'timing' },
  { id: 'digital_twin', label: 'Digital Twin Board', icon: LayoutGrid, view: 'digital_twin', perspective: 'board' },
  { id: 'pin_planner', label: 'Pin Planner & XDC', icon: Grid3x3, view: 'pin_planner', perspective: 'programming' },
  { id: 'timing_studio', label: 'Timing & Floorplan Studio', icon: Cpu, view: 'timing_studio', perspective: 'timing' },
  { id: 'hardware_manager', label: 'Flash & JTAG Programmer', icon: SlidersHorizontal, view: 'hardware_manager', perspective: 'programming' },
];

export const CIRCUIT_RAIL_TABS: RailStudioItem[] = [
  { id: 'overview', label: 'Project Overview', icon: Home, view: 'overview' },
  { id: 'schematic', label: 'Design', icon: GitBranch, view: 'schematic' },
  { id: 'logic', label: 'Sim', icon: Activity, view: 'logic' },
];

export const MCU_RAIL_TABS: RailStudioItem[] = [
  { id: 'overview', label: 'Project Overview', icon: Home, view: 'overview' },
  { id: 'board', label: 'Circuit & Digital Twin', icon: Cpu, view: 'board' },
  { id: 'sim', label: 'Sim', icon: Activity, view: 'sim' },
  { id: 'firmware', label: 'Firmware IDE', icon: Code2, view: 'firmware' },
  { id: 'serial', label: 'Serial Monitor', icon: Terminal, view: 'serial' },
  { id: 'specs', label: 'Pinout & Specs', icon: SlidersHorizontal, view: 'specs' },
];

export interface WorkbenchLeftRailProps {
  activeRunAction: ActiveRunActionDescriptor;
  onExecuteActiveRun: () => void;
  activeInnerTab: string;
  onSelectInnerTab: (tab: RailStudioItem) => void;
  onSaveToDrive?: () => void;
  circuitWorkspace?: Workspace;
  onWorkspaceUpdate?: () => void;
  circuitVerificationStatus?: CircuitVerificationStatus;
  showConsoleToggle?: boolean;
  isConsoleOpen?: boolean;
  onToggleConsole?: () => void;
  consoleBadgeCount?: number;
}

export const WorkbenchLeftRail: React.FC<WorkbenchLeftRailProps> = ({
  activeRunAction,
  onExecuteActiveRun,
  activeInnerTab,
  onSelectInnerTab,
  onSaveToDrive,
  circuitWorkspace,
  onWorkspaceUpdate,
  circuitVerificationStatus = 'unverified',
  showConsoleToggle = false,
  isConsoleOpen = false,
  onToggleConsole,
  consoleBadgeCount = 0,
}) => {
  const { activeCanvasView } = usePerspectiveStore();
  const { preferences, updatePreferences, handleSave, showToast, authStatus, signInWithGoogle } = useFPGAContext();
  const { activeWorkspace } = useWorkspaceManager();
  const [drawerMode, setDrawerMode] = useState<DrawerMode>(null);
  const [tooltip, setTooltip] = useState<HoverTooltipState | null>(null);
  const [, setDesignTick] = useState(0);

  const family: WorkspaceFamily = getWorkspaceFamily(activeWorkspace);
  const tabs =
    family === 'fpga'
      ? FPGA_RAIL_TABS
      : family === 'microcontroller'
        ? MCU_RAIL_TABS
        : CIRCUIT_RAIL_TABS;
  const topTabs = tabs;

  const accentTone: 'indigo' | 'cyan' | 'amber' =
    family === 'fpga' ? 'indigo' : family === 'microcontroller' ? 'amber' : 'cyan';

  const isVerifyAction = activeRunAction.id === 'verify_circuit';
  const activeRunClasses = activeRunAction.isStopAction
    ? 'bg-rose-500/20 border-rose-400/70 text-rose-300 shadow-[inset_0_0_0_1px_rgba(244,63,94,0.28)]'
    : isVerifyAction
      ? circuitVerificationStatus === 'verified'
        ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.28)]'
        : circuitVerificationStatus === 'failed'
          ? 'bg-rose-500/20 border-rose-400/70 text-rose-300 shadow-[inset_0_0_0_1px_rgba(244,63,94,0.28)]'
          : 'bg-cyan-500/20 border-cyan-400/70 text-cyan-300 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.28)]'
      : activeRunAction.isRunning
        ? 'bg-indigo-500/20 border-indigo-400/70 text-indigo-300 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.28)]'
        : 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.28)]';

  const isTabActive = (studio: RailStudioItem): boolean => {
    if (family === 'fpga') {
      if (activeCanvasView === studio.view) return true;
      if (studio.view === 'digital_twin' && activeCanvasView === 'board') return true;
      if (studio.view === 'timing_studio' && activeCanvasView === 'floorplan_studio') return true;
      return false;
    }
    return activeInnerTab === studio.view;
  };

  const showTooltip = (
    event: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>,
    data: Omit<HoverTooltipState, 'top' | 'right'>
  ) => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({
      ...data,
      top: rect.top + rect.height / 2,
      right: window.innerWidth - rect.left + 10,
    });
  };

  const hideTooltip = () => setTooltip(null);

  const toggleDrawer = (target: Exclude<DrawerMode, null>) => {
    hideTooltip();
    setDrawerMode((prev) => (prev === target ? null : target));
  };

  const handleEdgeToggle = () => {
    hideTooltip();
    setDrawerMode((prev) => (prev ? null : 'copilot'));
  };

  const handleStudioButtonClick = (studio: RailStudioItem) => {
    hideTooltip();
    if (isTabActive(studio)) {
      if (!activeRunAction.disabled) {
        onExecuteActiveRun();
      }
      return;
    }
    onSelectInnerTab(studio);
  };

  const tooltipBadgeClass =
    tooltip?.tone === 'emerald'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
      : tooltip?.tone === 'rose'
        ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
        : tooltip?.tone === 'cyan'
          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40'
          : tooltip?.tone === 'amber'
            ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
            : tooltip?.tone === 'indigo'
              ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40'
              : 'bg-slate-700/40 text-slate-300 border-slate-600/40';

  const triggerDriveSave = () => {
    if (onSaveToDrive) {
      onSaveToDrive();
      return;
    }
    if (authStatus === 'signed_in') {
      void handleSave();
    } else {
      void signInWithGoogle();
    }
  };

  return (
    <div className="relative flex w-full md:w-auto md:h-full shrink-0 z-20 select-none">
      {drawerMode && (
        <div
          className="md:hidden fixed inset-x-0 top-14 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] bg-slate-950/55 z-30"
          onClick={() => setDrawerMode(null)}
          aria-hidden="true"
        />
      )}

      {/* Shared Collapsible Utility Drawer */}
      <div
        className={`fixed md:static top-14 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:top-auto md:bottom-auto right-0 md:right-auto z-40 md:z-auto shadow-2xl md:shadow-none md:h-full bg-[#0b111e] border-l border-[#1b2438] overflow-hidden transition-[width] duration-200 ease-out ${
          drawerMode ? 'w-[288px] max-w-[90vw]' : 'w-0 border-l-0'
        }`}
      >
        <div className="w-[288px] max-w-[calc(100vw-48px)] h-full flex flex-col">
          <div className="h-12 px-4 border-b border-[#182235] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              {drawerMode === 'settings' ? (
                <>
                  <Settings size={14} className="text-cyan-400" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-white">
                    Settings
                  </span>
                </>
              ) : (
                <>
                  <Compass size={14} className="text-indigo-400" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-white">
                    Studios
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDrawerMode(null)}
              aria-label="Close"
              className="w-10 h-10 md:w-7 md:h-7 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border-none cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          {drawerMode === 'copilot' && (
            <div className="p-4 flex flex-col gap-3 flex-1 overflow-y-auto">

              {topTabs.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 px-1">
                    Inner Tabs
                  </span>
                  {topTabs.map((studio) => {
                    const Icon = studio.icon;
                    return (
                      <button
                        key={studio.id}
                        type="button"
                        onClick={() => {
                          onSelectInnerTab(studio);
                          setDrawerMode(null);
                        }}
                        className="w-full min-h-[44px] md:min-h-0 px-3 py-2 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1d2942] text-left flex items-center gap-2.5 text-[12px] text-slate-200 transition-colors cursor-pointer"
                      >
                        <Icon size={14} className="text-sky-300 shrink-0" />
                        <span className="truncate">{studio.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {drawerMode === 'settings' && (
            <div className="p-4 flex flex-col gap-4 flex-1 overflow-y-auto">
              {circuitWorkspace && (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-cyan-400">
                    Canvas
                  </span>

                  <label className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px] md:min-h-0 rounded-lg bg-[#0e1526] border border-[#1d2942] cursor-pointer">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Eye size={14} className="text-cyan-300 shrink-0" />
                      <span className="text-[12px] font-semibold text-white">Grid</span>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="Grid"
                      checked={circuitWorkspace.grid.visible}
                      onChange={(e) => {
                        circuitWorkspace.grid.setVisible(e.target.checked);
                        onWorkspaceUpdate?.();
                        setDesignTick((t) => t + 1);
                      }}
                      className="accent-cyan-500 w-5 h-5 md:w-4 md:h-4 cursor-pointer shrink-0"
                    />
                  </label>

                  <div className="px-3 py-2 rounded-lg bg-[#0e1526] border border-[#1d2942] flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Grid size={13} className="text-cyan-300 shrink-0" />
                        <span className="text-[12px] font-semibold text-white">Step</span>
                      </div>
                      <span className="text-[10.5px] font-mono tabular-nums text-cyan-300">
                        {circuitWorkspace.grid.snapSize}px
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[10, 20, 40].map((size) => {
                        const isSelected = circuitWorkspace.grid.snapSize === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            onClick={() => {
                              circuitWorkspace.grid.setSnapSize(size);
                              onWorkspaceUpdate?.();
                              setDesignTick((t) => t + 1);
                            }}
                            className={`h-10 md:h-8 rounded-md text-[11px] font-mono font-bold border transition-colors cursor-pointer tabular-nums ${
                              isSelected
                                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                                : 'bg-[#090f1d] border-[#1f2d47] text-slate-400 hover:text-white hover:border-[#31476e]'
                            }`}
                          >
                            {size}px
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px] md:min-h-0 rounded-lg bg-[#0e1526] border border-[#1d2942] cursor-pointer">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <LocateFixed size={14} className="text-amber-300 shrink-0" />
                      <span className="text-[12px] font-semibold text-white">Snap</span>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="Snap"
                      checked={circuitWorkspace.grid.snapEnabled}
                      onChange={(e) => {
                        circuitWorkspace.grid.setSnapEnabled(e.target.checked);
                        onWorkspaceUpdate?.();
                        setDesignTick((t) => t + 1);
                      }}
                      className="accent-amber-500 w-5 h-5 md:w-4 md:h-4 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px] md:min-h-0 rounded-lg bg-[#0e1526] border border-[#1d2942] cursor-pointer">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Tag size={14} className="text-emerald-300 shrink-0" />
                      <span className="text-[12px] font-semibold text-white">Labels</span>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="Labels"
                      checked={circuitWorkspace.showComponentLabels !== false}
                      onChange={(e) => {
                        circuitWorkspace.showComponentLabels = e.target.checked;
                        onWorkspaceUpdate?.();
                        setDesignTick((t) => t + 1);
                      }}
                      className="accent-emerald-500 w-5 h-5 md:w-4 md:h-4 cursor-pointer shrink-0"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        circuitWorkspace.camera.reset();
                        onWorkspaceUpdate?.();
                        setDesignTick((t) => t + 1);
                      }}
                      className="h-10 md:h-8 rounded-lg bg-[#0e1526] hover:bg-[#17233b] border border-[#1d2942] text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <LocateFixed size={12} className="text-cyan-300" />
                      <span>100%</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        circuitWorkspace.camera.offset.x = 0;
                        circuitWorkspace.camera.offset.y = 0;
                        onWorkspaceUpdate?.();
                        setDesignTick((t) => t + 1);
                      }}
                      className="h-10 md:h-8 rounded-lg bg-[#0e1526] hover:bg-[#17233b] border border-[#1d2942] text-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Compass size={12} className="text-cyan-300" />
                      <span>Origin</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Sync
                </span>

                <label className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px] md:min-h-0 rounded-lg bg-[#0e1526] border border-[#1d2942] cursor-pointer">
                  <span className="text-[12px] font-semibold text-white">Auto-Save</span>
                  <input
                    type="checkbox"
                    checked={preferences.autoSave}
                    onChange={(e) => {
                      updatePreferences({ autoSave: e.target.checked });
                      showToast(
                        e.target.checked ? 'Auto-save on.' : 'Auto-save off.',
                        'info'
                      );
                    }}
                    className="accent-indigo-500 w-5 h-5 md:w-4 md:h-4 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px] md:min-h-0 rounded-lg bg-[#0e1526] border border-[#1d2942] cursor-pointer">
                  <span className="text-[12px] font-semibold text-white">Config Panel</span>
                  <input
                    type="checkbox"
                    checked={preferences.sidebarDefaultOpen}
                    onChange={(e) => updatePreferences({ sidebarDefaultOpen: e.target.checked })}
                    className="accent-indigo-500 w-5 h-5 md:w-4 md:h-4 cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={triggerDriveSave}
                  className="h-11 md:h-9 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-200 text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <HardDrive size={14} />
                  <span>Drive Save</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Responsive Navigation Rail — Bottom Bar on Mobile (< md), Vertical Right Rail on Desktop (md+) */}
      <nav
        aria-label="Workspace Inner Tabs Rail"
        data-testid="workspace-mode-rail"
        className="w-full h-[calc(3.5rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] px-2 md:px-1.5 md:py-2.5 md:w-14 md:h-full bg-[#090e1a] border-t md:border-t-0 md:border-l border-[#1b2438] flex flex-row md:flex-col items-center justify-between gap-2 md:gap-0 shrink-0 z-20"
      >
        <div
          className="flex-1 md:flex-none flex flex-row md:flex-col items-center gap-1.5 min-w-0 py-1 md:py-0 md:w-full overflow-x-auto md:overflow-x-visible md:overflow-y-auto scrollbar-none"
          onScroll={hideTooltip}
        >
          {topTabs.map((studio) => {
            const Icon = studio.icon;
            const active = isTabActive(studio);
            const isSimLocked =
              ((family === 'circuit' && studio.view === 'logic') ||
                (family === 'microcontroller' && studio.view === 'sim')) &&
              circuitVerificationStatus !== 'verified';
            const activeShortAction = isVerifyAction
              ? activeRunAction.shortLabel
              : activeRunAction.isStopAction
                ? 'Stop'
                : activeRunAction.isRunning
                  ? activeRunAction.shortLabel
                  : studio.label;
            const buttonAria = active
              ? isVerifyAction
                ? activeRunAction.shortLabel
                : `${activeRunAction.isStopAction ? 'Stop' : 'Start'} ${studio.label}`
              : isSimLocked
                ? `${studio.label} (Verify first)`
                : studio.label;
            const renderTabIcon = () => {
              if (!active) {
                return (
                  <>
                    <Icon size={17} className="shrink-0" />
                    {isSimLocked && (
                      <span className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-[#090e1a] border border-amber-500/50 flex items-center justify-center text-amber-300">
                        <Lock size={8} />
                      </span>
                    )}
                  </>
                );
              }
              if (isVerifyAction) {
                if (circuitVerificationStatus === 'verified') {
                  return <CheckCircle2 size={17} className="shrink-0" />;
                }
                if (circuitVerificationStatus === 'failed') {
                  return <AlertTriangle size={17} className="shrink-0" />;
                }
                return <ShieldCheck size={17} className="shrink-0" />;
              }
              if (activeRunAction.isStopAction) {
                return <Square size={15} className="fill-current shrink-0" />;
              }
              if (activeRunAction.isRunning) {
                return <Loader2 size={17} className="animate-spin shrink-0" />;
              }
              return <Play size={17} className="fill-current translate-x-[0.5px] shrink-0" />;
            };
            return (
              <button
                key={studio.id}
                type="button"
                data-testid={`left-rail-studio-${studio.id}`}
                data-active-run={active ? 'true' : undefined}
                data-sim-locked={isSimLocked ? 'true' : undefined}
                aria-label={buttonAria}
                aria-pressed={active}
                disabled={active && activeRunAction.disabled}
                onClick={() => handleStudioButtonClick(studio)}
                onMouseEnter={(e) =>
                  showTooltip(e, {
                    label: active ? activeShortAction : studio.label,
                    hint: isSimLocked ? 'Verify first' : undefined,
                    tone: active
                      ? activeRunAction.isStopAction || (isVerifyAction && circuitVerificationStatus === 'failed')
                        ? 'rose'
                        : isVerifyAction && circuitVerificationStatus !== 'verified'
                          ? 'cyan'
                          : activeRunAction.isRunning
                            ? 'indigo'
                            : 'emerald'
                      : isSimLocked
                        ? 'amber'
                        : accentTone,
                  })
                }
                onFocus={(e) =>
                  showTooltip(e, {
                    label: active ? activeShortAction : studio.label,
                    hint: isSimLocked ? 'Verify first' : undefined,
                    tone: active
                      ? activeRunAction.isStopAction || (isVerifyAction && circuitVerificationStatus === 'failed')
                        ? 'rose'
                        : isVerifyAction && circuitVerificationStatus !== 'verified'
                          ? 'cyan'
                          : activeRunAction.isRunning
                            ? 'indigo'
                            : 'emerald'
                      : isSimLocked
                        ? 'amber'
                        : accentTone,
                  })
                }
                onMouseLeave={hideTooltip}
                onBlur={hideTooltip}
                className={`relative w-11 h-11 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border shrink-0 disabled:opacity-70 ${
                  active
                    ? activeRunClasses
                    : isSimLocked
                      ? 'bg-transparent border-transparent text-slate-500/75 hover:text-amber-300 hover:bg-[#121a2d]'
                      : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#121a2d]'
                }`}
              >
                {renderTabIcon()}
              </button>
            );
          })}
        </div>

        {/* Utility Actions (inline at right end on mobile bottom bar, pinned at bottom on desktop rail) */}
        <div className="flex flex-row md:flex-col items-center gap-1.5 md:w-full md:pt-2 shrink-0 pl-2 md:pl-0 border-l border-[#1b2438] md:border-l-0">
          {family !== 'circuit' && (
            <>
              <button
                type="button"
                aria-label={drawerMode ? 'Collapse Drawer' : 'Expand Drawer'}
                onClick={handleEdgeToggle}
                onMouseEnter={(e) =>
                  showTooltip(e, {
                    label: drawerMode ? 'Collapse' : 'Expand',
                    tone: 'slate',
                  })
                }
                onMouseLeave={hideTooltip}
                onBlur={hideTooltip}
                className="hidden md:flex w-10 h-10 rounded-xl items-center justify-center transition-colors cursor-pointer border bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#121a2d]"
              >
                {drawerMode ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
              </button>

              <button
                type="button"
                aria-label="Studios"
                onClick={() => toggleDrawer('copilot')}
                onMouseEnter={(e) =>
                  showTooltip(e, {
                    label: 'Studios',
                    tone: 'indigo',
                  })
                }
                onMouseLeave={hideTooltip}
                onBlur={hideTooltip}
                className={`min-w-[44px] h-11 w-11 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border shrink-0 ${
                  drawerMode === 'copilot'
                    ? 'bg-[#192046] border-indigo-400/60 text-indigo-300'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-indigo-300 hover:bg-[#121a2d]'
                }`}
              >
                <Compass size={17} />
              </button>
            </>
          )}

          {showConsoleToggle && onToggleConsole && (
            <button
              type="button"
              data-testid="rail-console-btn"
              aria-label={isConsoleOpen ? 'Hide Console' : 'Show Console'}
              aria-pressed={isConsoleOpen}
              onClick={() => {
                hideTooltip();
                onToggleConsole();
              }}
              onMouseEnter={(e) =>
                showTooltip(e, {
                  label: isConsoleOpen ? 'Hide Console' : 'Console',
                  badge: consoleBadgeCount > 0 ? String(consoleBadgeCount) : undefined,
                  tone: consoleBadgeCount > 0 ? 'rose' : 'emerald',
                })
              }
              onMouseLeave={hideTooltip}
              onBlur={hideTooltip}
              className={`relative min-w-[44px] h-11 w-11 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border shrink-0 ${
                isConsoleOpen
                  ? 'bg-[#0f2428] border-emerald-400/50 text-emerald-300'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#121a2d]'
              }`}
            >
              <Terminal size={17} />
              {consoleBadgeCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-500 text-white text-[8.5px] font-bold flex items-center justify-center leading-none">
                  {consoleBadgeCount > 9 ? '9+' : consoleBadgeCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="rail-settings-btn"
            aria-label="Settings"
            onClick={() => toggleDrawer('settings')}
            onMouseEnter={(e) =>
              showTooltip(e, {
                label: 'Settings',
                tone: 'cyan',
              })
            }
            onMouseLeave={hideTooltip}
            onBlur={hideTooltip}
            className={`min-w-[44px] h-11 w-11 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border shrink-0 ${
              drawerMode === 'settings'
                ? 'bg-[#102638] border-cyan-400/50 text-cyan-300'
                : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#121a2d]'
            }`}
          >
            <Settings size={17} />
          </button>
        </div>
      </nav>

      {/* Instant Floating Hover Tooltip */}
      {tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, right: tooltip.right }}
          className="fixed -translate-y-1/2 z-[9999] pointer-events-none px-3 py-2 rounded-lg bg-[#0d1424]/95 border border-[#2a3b5c] shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-sm flex flex-col gap-0.5 max-w-[230px]"
        >
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-white whitespace-nowrap">
              {tooltip.label}
            </span>
            {tooltip.badge && (
              <span
                className={`text-[9px] font-bold uppercase tracking-[0.06em] px-1.5 py-0.5 rounded border whitespace-nowrap ${tooltipBadgeClass}`}
              >
                {tooltip.badge}
              </span>
            )}
          </div>
          {tooltip.hint && (
            <span className="text-[10.5px] text-slate-400 leading-snug whitespace-nowrap">
              {tooltip.hint}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
