import React from 'react';
import {
  Cpu,
  Home,
  GitBranch,
  FileCode2,
  Settings2,
  CheckCircle2,
  Clock,
  Check,
  Loader2,
  AlertCircle,
  Workflow,
  AlertTriangle,
  FolderOpen,
  Plus,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import {
  FlowStepStatus,
  computeDashboardMetrics,
  deriveFlowSteps,
} from './workbenchHelpers';

function getStepBadgeTone(index: number): string {
  switch (index) {
    case 0:
      return 'bg-[#1a1f44] text-indigo-300 border-[#2d346b]';
    case 1:
      return 'bg-[#0e2a38] text-cyan-300 border-[#1b4a5e]';
    case 2:
      return 'bg-[#251a40] text-violet-300 border-[#3f2c6a]';
    default:
      return 'bg-[#0e2838] text-sky-300 border-[#1b465e]';
  }
}

function renderStepStatus(status: FlowStepStatus, label: string) {
  switch (status) {
    case 'ready':
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-emerald-400 uppercase whitespace-nowrap shrink-0">
          <Check size={11} strokeWidth={2.5} />
          {label}
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-indigo-300 uppercase whitespace-nowrap shrink-0">
          <Loader2 size={11} className="animate-spin" />
          {label}
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-rose-400 uppercase whitespace-nowrap shrink-0">
          <AlertCircle size={11} />
          {label}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.06em] text-slate-400 uppercase whitespace-nowrap shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
          {label}
        </span>
      );
  }
}

export const WorkbenchOverview: React.FC = () => {
  const {
    project,
    setProject,
    projectMeta,
    flowStates,
    isAutoFlowRunning,
    isDriveSyncing,
    runAutoFullFlow,
    openProjectsHub,
    activeJob,
    authStatus,
    authUser,
    activeProjectSource,
    driveProjects,
    savedProjects,
    isDriveLoading,
    switchProject,
    showToast,
  } = useFPGAContext();
  const { setActivePerspective, setActiveCanvasView } = usePerspectiveStore();

  const isDefaultPlaceholder =
    !project ||
    (activeProjectSource !== 'drive' &&
      project.id === 'fpga_default_basys3' &&
      project.name === 'Untitled Project');
  const isProjectReady = !isDefaultPlaceholder;

  const openEditorForFile = (filePath?: string) => {
    if (!isProjectReady) {
      showToast('Create or load a project in Overview first.', 'warning');
      openProjectsHub();
      return;
    }
    if (filePath && project?.files?.[filePath]) {
      setProject((prev) => {
        if (!prev) return prev;
        const openFilePaths = prev.openFilePaths.includes(filePath)
          ? prev.openFilePaths
          : [...prev.openFilePaths, filePath];
        return { ...prev, activeFilePath: filePath, openFilePaths };
      });
    }
    setActivePerspective('hdl');
    setActiveCanvasView('monaco');
  };

  const loadedProjectFiles = project ? Object.values(project.files || {}) : [];

  const metrics = computeDashboardMetrics(project, flowStates);
  const flowSteps = deriveFlowSteps(project, flowStates, projectMeta);

  const isWorkspaceOperationActive =
    isAutoFlowRunning || activeJob.status === 'running' || isDriveSyncing;

  const accountProjects =
    authStatus === 'signed_in' && driveProjects.length > 0
      ? driveProjects.map((dp) => ({
          id: dp.driveFolderId,
          name: dp.name,
          subtitle: dp.updatedAt ? `Updated ${new Date(dp.updatedAt).toLocaleDateString()}` : 'Google Drive',
        }))
      : savedProjects
          .filter((entry) => entry.id !== 'fpga_default_basys3' || entry.project.name !== 'Untitled Project')
          .map((entry) => ({
            id: entry.id,
            name: entry.project.name,
            subtitle: entry.meta?.part || 'Local Project',
          }));

  const showSavedProjectsCard = authStatus === 'signed_in' || accountProjects.length > 0;

  const marginColor =
    metrics.clockMarginTone === 'error'
      ? 'text-rose-400'
      : metrics.clockMarginTone === 'warning'
      ? 'text-amber-300'
      : metrics.clockMarginTone === 'neutral'
      ? 'text-slate-300'
      : 'text-emerald-400';

  const latestFlowError =
    activeJob.status === 'failed'
      ? activeJob.logs.filter((l) => l.type === 'error').slice(-1)[0]?.text
      : null;

  return (
    <div className="w-full h-full overflow-y-auto bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)] scrollbar-thin @container">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 flex flex-col gap-5 sm:gap-6">
        {/* Top Header Row */}
        <section className="flex flex-col @[900px]:flex-row @[900px]:items-center @[900px]:justify-between gap-5">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="px-2.5 py-1 rounded bg-[#181f40] border border-[#2d3870] text-[10px] font-bold tracking-[0.09em] text-indigo-300 uppercase">
                {projectMeta.familyLabel}
              </span>
              <span className="text-[11.5px] font-mono text-slate-400">
                Device: {projectMeta.part}
              </span>
            </div>

            <div className="flex items-center gap-3 min-w-0">
              <Cpu size={22} className="text-indigo-400 shrink-0" />
              <h1 className="text-[24px] sm:text-[28px] font-bold tracking-tight text-white leading-tight truncate">
                {project?.name || 'Untitled Project'}
              </h1>
            </div>

            <p className="text-[13px] text-slate-400 leading-relaxed max-w-[650px]">
              {isProjectReady
                ? 'Manage target device resources, active HDL modules, physical pin mappings, and pipeline status.'
                : 'Create or open a project first to unlock Auto Full Flow and sync builds cleanly.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
            {isProjectReady ? (
              <>
                <button
                  type="button"
                  onClick={openProjectsHub}
                  className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-[#0e1525] hover:bg-[#162038] border-[#23304c] hover:border-[#34466c] text-slate-100"
                >
                  <Home size={14} className="text-slate-300" />
                  <span>Projects Hub</span>
                </button>

                <button
                  type="button"
                  onClick={() => openEditorForFile(project?.activeFilePath || undefined)}
                  className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-100"
                >
                  <span>Continue to Editor</span>
                  <ArrowRight size={14} className="text-cyan-300" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openProjectsHub}
                className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-indigo-600/25 hover:bg-indigo-600/35 border-indigo-400/55 text-white"
              >
                <Plus size={14} className="text-indigo-200" />
                <span>Create / Open Project</span>
              </button>
            )}

            <button
              type="button"
              onClick={runAutoFullFlow}
              disabled={isWorkspaceOperationActive || !isProjectReady}
              title={
                isWorkspaceOperationActive
                  ? 'Wait for the current FPGA operation to finish'
                  : isProjectReady
                    ? 'Run syntax check, simulation, synthesis, and PnR'
                    : 'Create or open a project first to run Auto Full Flow'
              }
              className={`h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                !isProjectReady
                  ? 'bg-[#0c1220] border-[#1d273c] text-slate-500 cursor-not-allowed'
                  : isWorkspaceOperationActive
                    ? 'bg-[#1d2252] border-indigo-400/50 text-indigo-200 cursor-wait'
                    : 'bg-[#181f48] hover:bg-[#232c66] border-indigo-400/45 hover:border-indigo-400/75 text-white cursor-pointer'
              }`}
            >
              {isAutoFlowRunning ? (
                <Loader2 size={14} className="animate-spin text-indigo-300" />
              ) : (
                <GitBranch size={14} className={isProjectReady ? 'text-indigo-300' : 'text-slate-500'} />
              )}
              <span>
                {isAutoFlowRunning
                  ? 'Running Flow...'
                  : activeJob.status === 'running'
                    ? `${activeJob.stage} Running...`
                    : 'Auto Full Flow'}
              </span>
            </button>
          </div>
        </section>

        {/* Loaded Project Files Card */}
        {isProjectReady && loadedProjectFiles.length > 0 && (
          <section className="rounded-2xl bg-[#0b111f] border border-[#1d2942] p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <FileCode2 size={15} className="text-cyan-400" />
                <h2 className="text-[12px] font-bold uppercase tracking-[0.09em] text-white">
                  Loaded Project Files
                </h2>
                <span className="px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/15 text-[9.5px] font-bold uppercase tracking-[0.07em] text-emerald-300">
                  {loadedProjectFiles.length} Loaded
                </span>
              </div>
              <button
                type="button"
                onClick={() => openEditorForFile(project?.activeFilePath || undefined)}
                className="text-[11px] font-semibold text-cyan-300 hover:text-white bg-transparent border-none cursor-pointer flex items-center gap-1 transition-colors"
              >
                <span>Open RTL Editor</span>
                <ArrowRight size={12} />
              </button>
            </div>

            <div className="grid grid-cols-1 @[560px]:grid-cols-2 @[1020px]:grid-cols-3 gap-2.5">
              {loadedProjectFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => openEditorForFile(file.path)}
                  className="text-left rounded-xl border border-[#243558] hover:border-cyan-400/55 bg-[#0e172a] hover:bg-[#14203b] px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer min-w-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCode2 size={14} className="text-indigo-300 shrink-0" />
                    <div className="flex flex-col min-w-0">
                      <span className="text-[12px] font-semibold text-white truncate">
                        {file.name}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400 truncate">
                        {file.path}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-cyan-300 shrink-0">
                    Open
                    <ArrowRight size={10} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Saved Projects for Signed-In Accounts (or existing non-placeholder projects) */}
        {showSavedProjectsCard && (
          <section className="rounded-2xl bg-[#0b111f] border border-[#1d2942] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <FolderOpen size={15} className="text-sky-400" />
                <h2 className="text-[12px] font-bold uppercase tracking-[0.09em] text-white">
                  {authStatus === 'signed_in' ? 'Your Saved Projects' : 'Saved Projects'}
                </h2>
                {authStatus === 'signed_in' && authUser?.email && (
                  <span className="text-[11px] text-slate-400 truncate max-w-[220px]">
                    ({authUser.email})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={openProjectsHub}
                className="text-[11px] font-semibold text-indigo-300 hover:text-white bg-transparent border-none cursor-pointer transition-colors"
              >
                Manage All
              </button>
            </div>

            {isDriveLoading ? (
              <div className="flex items-center gap-2 text-[12px] text-slate-400 py-2">
                <Loader2 size={14} className="animate-spin text-indigo-400" />
                <span>Loading saved projects...</span>
              </div>
            ) : accountProjects.length === 0 ? (
              <div className="text-[12px] text-slate-400 py-1 flex items-center justify-between gap-3 flex-wrap">
                <span>No saved projects yet. Create a project to get started.</span>
                <button
                  type="button"
                  onClick={openProjectsHub}
                  className="px-3 py-1.5 rounded-lg bg-[#141d33] hover:bg-[#1d2947] border border-[#2a3b61] text-[11px] font-semibold text-slate-100 cursor-pointer"
                >
                  New Project
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 @[560px]:grid-cols-2 @[1020px]:grid-cols-3 gap-3">
                {accountProjects.slice(0, 6).map((item) => {
                  const isCurrent = project?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (isCurrent) {
                          openEditorForFile(project?.activeFilePath || undefined);
                        } else {
                          void switchProject(item.id);
                        }
                      }}
                      disabled={isWorkspaceOperationActive && !isCurrent}
                      title={
                        isWorkspaceOperationActive && !isCurrent
                          ? 'Wait for the current FPGA operation to finish before switching projects'
                          : isCurrent
                            ? 'Continue into RTL Editor'
                            : undefined
                      }
                      className={`text-left rounded-xl border px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer min-w-0 ${
                        isCurrent
                          ? 'bg-[#171f42] border-emerald-400/55 text-white'
                          : 'bg-[#0e1526] hover:bg-[#131d34] border-[#1f2c48] hover:border-sky-400/40 text-slate-200'
                      }`}
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[12.5px] font-semibold truncate">{item.name}</span>
                        <span className="text-[10.5px] font-mono text-slate-400 truncate">
                          {item.subtitle}
                        </span>
                      </div>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.07em] text-emerald-400 shrink-0">
                          Continue
                          <ArrowRight size={10} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4 KPI Cards Row */}
        <section className="grid grid-cols-1 @[540px]:grid-cols-2 @[1020px]:grid-cols-4 gap-4">
          {/* HDL Sources */}
          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#181e42] border border-[#2b346a] flex items-center justify-center shrink-0">
              <FileCode2 size={19} className="text-indigo-300" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                HDL Sources
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {metrics.hdlModulesCount} Modules
              </span>
            </div>
          </div>

          {/* Physical XDC */}
          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0d2838] border border-[#184862] flex items-center justify-center shrink-0">
              <Settings2 size={19} className="text-cyan-400" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                Physical XDC
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {metrics.xdcFilesCount} Files
              </span>
            </div>
          </div>

          {/* Clock Margins */}
          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0d2c28] border border-[#185249] flex items-center justify-center shrink-0">
              <CheckCircle2 size={19} className="text-emerald-400" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                Clock Margins
              </span>
              <span className={`text-[17px] font-mono font-bold tabular-nums leading-none truncate ${marginColor}`}>
                {metrics.clockMarginText}
              </span>
            </div>
          </div>

          {/* Frequency Target */}
          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#201940] border border-[#3a2c6e] flex items-center justify-center shrink-0">
              <Clock size={19} className="text-violet-300" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                Frequency Target
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {metrics.frequencyLabel}
              </span>
            </div>
          </div>
        </section>

        {/* EDA Technology Compilation Flow Card */}
        <section className="rounded-2xl bg-[#0b111f] border border-[#1d2942] p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2.5">
              <Workflow size={15} className="text-indigo-400" />
              <h2 className="text-[12px] font-bold uppercase tracking-[0.09em] text-white">
                EDA Technology Compilation Flow
              </h2>
            </div>

            {isAutoFlowRunning && (
              <span className="text-[11px] font-mono font-semibold text-indigo-300">
                Pipeline progress: {activeJob.progress}%
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 @[600px]:grid-cols-2 @[1220px]:grid-cols-4 gap-4">
            {flowSteps.map((step, index) => {
              const isStepLocked = !isProjectReady;
              return (
                <button
                  key={step.id}
                  type="button"
                  data-step-locked={isStepLocked ? 'true' : undefined}
                  title={isStepLocked ? 'Create or open a project first' : undefined}
                  onClick={() => {
                    if (isStepLocked) {
                      showToast('Create or load a project in Overview first.', 'warning');
                      openProjectsHub();
                      return;
                    }
                    setActivePerspective(step.targetPerspective);
                    setActiveCanvasView(step.targetView);
                  }}
                  className={`group text-left rounded-xl border px-4 py-4 flex items-center justify-between gap-3 transition-colors cursor-pointer min-w-0 ${
                    isStepLocked
                      ? 'bg-[#0a101d] border-[#182235] opacity-75 hover:border-amber-400/45'
                      : 'bg-[#0e1526] hover:bg-[#131d34] border-[#1f2c48] hover:border-indigo-400/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${
                        isStepLocked
                          ? 'bg-[#0f172a] text-slate-500 border-[#24324a]'
                          : getStepBadgeTone(index)
                      }`}
                    >
                      {isStepLocked ? <Lock size={12} /> : step.stepNumber}
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span
                        className={`text-[12.5px] font-bold truncate ${
                          isStepLocked ? 'text-slate-400 group-hover:text-slate-200' : 'text-white group-hover:text-indigo-100'
                        }`}
                      >
                        {step.title}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate">
                        {isStepLocked ? 'Create or open a project first' : step.subtitle}
                      </span>
                    </div>
                  </div>

                  {isStepLocked ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-amber-300/80 uppercase whitespace-nowrap shrink-0">
                      <Lock size={10} />
                      Locked
                    </span>
                  ) : (
                    renderStepStatus(step.status, step.statusLabel)
                  )}
                </button>
              );
            })}
          </div>

          {latestFlowError && isProjectReady && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 flex items-center justify-between gap-3 text-[12px] text-rose-200">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle size={14} className="text-rose-400 shrink-0" />
                <span className="truncate">{latestFlowError}</span>
              </div>
              <button
                type="button"
                onClick={() => openEditorForFile(project?.activeFilePath || undefined)}
                className="text-[11px] font-bold text-rose-300 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer bg-transparent border-none"
              >
                Open RTL Editor
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
