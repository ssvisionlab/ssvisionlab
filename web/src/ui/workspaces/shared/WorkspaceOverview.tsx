import React from 'react';
import {
  Cpu,
  GitBranch,
  CheckCircle2,
  AlertCircle,
  Workflow,
  FolderOpen,
  Plus,
  Cable,
  Activity,
  FileCode2,
  Play,
  Check,
  ArrowRight,
  FileText,
} from 'lucide-react';
import type { WorkspaceFamily } from '../../../core/services/workspaceRouting';
import type { CircuitVerificationStatus } from '../../../electronics/electrical/circuitVerification';

export interface WorkspaceOverviewStep {
  id: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  status: 'ready' | 'pending' | 'failed';
  statusLabel: string;
  targetTab: string;
}

export interface WorkspaceOverviewFileItem {
  id: string;
  name: string;
  subtitle?: string;
  targetTab: string;
  isActive?: boolean;
}

export interface WorkspaceOverviewSavedProject {
  id: string;
  name: string;
  subtitle: string;
}

export interface WorkspaceOverviewProps {
  workspaceFamily: Exclude<WorkspaceFamily, 'fpga'>;
  workspaceLabel: string;
  targetLabel: string;
  projectName: string;
  componentCount: number;
  wireCount: number;
  firmwareFileCount?: number;
  loadedFiles?: WorkspaceOverviewFileItem[];
  savedProjects?: WorkspaceOverviewSavedProject[];
  onOpenSavedProject?: (id: string) => void;
  verificationStatus: CircuitVerificationStatus;
  isSimulating: boolean;
  onSelectTab: (tabView: string) => void;
  onVerifyDesign: () => boolean | void;
  onCreateProject: () => void;
  onOpenProject: () => void;
  onPrimaryAction: () => void;
}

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

export const WorkspaceOverview: React.FC<WorkspaceOverviewProps> = ({
  workspaceFamily,
  workspaceLabel,
  targetLabel,
  projectName,
  componentCount,
  wireCount,
  firmwareFileCount = 0,
  loadedFiles = [],
  savedProjects = [],
  onOpenSavedProject,
  verificationStatus,
  isSimulating,
  onSelectTab,
  onVerifyDesign,
  onCreateProject,
  onOpenProject,
  onPrimaryAction,
}) => {
  const isMcu = workspaceFamily === 'microcontroller';
  const isDefaultName = !projectName || projectName === 'Untitled Project';
  const hasLoadedProject =
    !isDefaultName || componentCount > 0 || wireCount > 0 || loadedFiles.length > 0;
  const verificationLabel =
    verificationStatus === 'verified'
      ? 'Verified'
      : verificationStatus === 'failed'
        ? 'Needs Fix'
        : 'Unverified';

  const verificationColor =
    verificationStatus === 'verified'
      ? 'text-emerald-400'
      : verificationStatus === 'failed'
        ? 'text-rose-400'
        : 'text-slate-300';

  const steps: WorkspaceOverviewStep[] = isMcu
    ? [
        {
          id: 'board',
          stepNumber: 1,
          title: 'Circuit & Digital Twin',
          subtitle: `${componentCount} parts · Live external pins`,
          status: 'ready',
          statusLabel: 'Bench',
          targetTab: 'board',
        },
        {
          id: 'firmware',
          stepNumber: 2,
          title: 'Firmware IDE',
          subtitle: `${firmwareFileCount} source files`,
          status: firmwareFileCount > 0 ? 'ready' : 'pending',
          statusLabel: 'Code',
          targetTab: 'firmware',
        },
        {
          id: 'verify',
          stepNumber: 3,
          title: 'Verify Circuit Rules',
          subtitle: 'Short/open, wire gauge & ratings',
          status:
            verificationStatus === 'verified'
              ? 'ready'
              : verificationStatus === 'failed'
                ? 'failed'
                : 'pending',
          statusLabel: verificationLabel,
          targetTab: '__verify__',
        },
        {
          id: 'sim',
          stepNumber: 4,
          title: 'Live Simulation',
          subtitle: verificationStatus === 'verified' ? 'Rules verified' : 'Verify circuit first',
          status:
            verificationStatus === 'verified'
              ? 'ready'
              : verificationStatus === 'failed'
                ? 'failed'
                : 'pending',
          statusLabel: verificationStatus === 'verified' ? 'Run' : 'Verify',
          targetTab: verificationStatus === 'verified' ? 'sim' : 'board',
        },
      ]
    : [
        {
          id: 'schematic',
          stepNumber: 1,
          title: 'Design Schematic',
          subtitle: `${componentCount} parts · ${wireCount} wires`,
          status: componentCount > 0 ? 'ready' : 'pending',
          statusLabel: componentCount > 0 ? 'Ready' : 'Place Parts',
          targetTab: 'schematic',
        },
        {
          id: 'verify',
          stepNumber: 2,
          title: 'Verify Circuit Rules',
          subtitle: 'Short/open, wire gauge & ratings',
          status:
            verificationStatus === 'verified'
              ? 'ready'
              : verificationStatus === 'failed'
                ? 'failed'
                : 'pending',
          statusLabel: verificationLabel,
          targetTab: '__verify__',
        },
        {
          id: 'logic',
          stepNumber: 3,
          title: 'Live Simulation',
          subtitle: componentCount === 0
            ? 'Add parts in the schematic to begin'
            : verificationStatus === 'verified'
              ? isSimulating ? 'Simulation running' : 'Interactive probes & loads'
              : 'Circuit rules are checked on entry',
          status: componentCount === 0
            ? 'pending'
            : verificationStatus === 'verified'
              ? 'ready'
              : verificationStatus === 'failed'
                ? 'failed'
                : 'pending',
          statusLabel: componentCount === 0
            ? 'Add Parts'
            : isSimulating
              ? 'Running'
              : verificationStatus === 'verified'
                ? 'Ready'
                : 'Verify & Run',
          targetTab: componentCount === 0 ? 'schematic' : 'logic',
        },
        {
          id: 'analysis',
          stepNumber: 4,
          title: 'Circuit Analysis',
          subtitle: 'Voltage & current summary',
          status: componentCount > 0 ? 'ready' : 'pending',
          statusLabel: 'Inspect',
          targetTab: 'analysis',
        },
      ];

  const badgeTone = isMcu
    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300';

  const heroIcon = isMcu ? (
    <Cpu size={22} className="text-amber-400 shrink-0" />
  ) : (
    <GitBranch size={22} className="text-cyan-400 shrink-0" />
  );

  const forwardTab = isMcu ? 'board' : 'schematic';

  return (
    <div className="w-full h-full overflow-y-auto bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)] scrollbar-thin @container">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 flex flex-col gap-5 sm:gap-6">
        {/* Top Header Row (Mirrors WorkbenchOverview.tsx) */}
        <section className="flex flex-col @[900px]:flex-row @[900px]:items-center @[900px]:justify-between gap-5">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <span className={`px-2.5 py-1 rounded border text-[10px] font-bold tracking-[0.09em] uppercase ${badgeTone}`}>
                {workspaceLabel}
              </span>
              <span className="text-[11.5px] font-mono text-slate-400">
                Target: {targetLabel}
              </span>
              {hasLoadedProject && (
                <span className="px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/15 text-[10px] font-bold tracking-[0.08em] uppercase text-emerald-300">
                  Loaded
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 min-w-0">
              {heroIcon}
              <h1 className="text-[24px] sm:text-[28px] font-bold tracking-tight text-white leading-tight truncate">
                {projectName || 'Untitled Project'}
              </h1>
            </div>

            <p className="text-[13px] text-slate-400 leading-relaxed max-w-[650px]">
              {hasLoadedProject
                ? isMcu
                  ? 'Project loaded. Review your firmware files below or continue directly into the Digital Twin bench.'
                  : 'Project loaded. Review your schematic summary below or continue directly into the design canvas.'
                : isMcu
                  ? 'Manage target MCU peripherals, C firmware modules, Digital Twin external pins, and live simulation.'
                  : 'Design real-world electrical schematics, verify wire gauges & fault rules, and launch live physics simulation.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
            {hasLoadedProject ? (
              <>
                <button
                  type="button"
                  onClick={onOpenProject}
                  className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-[#0e1525] hover:bg-[#162038] border-[#23304c] hover:border-[#34466c] text-slate-200"
                >
                  <FolderOpen size={14} className="text-slate-300" />
                  <span>Switch Project</span>
                </button>

                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className={`h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isMcu
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-100'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-100'
                  }`}
                >
                  {isMcu ? (
                    <>
                      <span>Continue to Bench</span>
                      <ArrowRight size={14} className="text-amber-300" />
                    </>
                  ) : (
                    <>
                      <Play size={14} className="text-emerald-300" />
                      <span>{verificationStatus === 'verified' ? 'Start Simulation' : 'Verify & Start Simulation'}</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCreateProject}
                  className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-[#0e1525] hover:bg-[#162038] border-[#23304c] hover:border-[#34466c] text-slate-100"
                >
                  <Plus size={14} className={isMcu ? 'text-amber-300' : 'text-cyan-300'} />
                  <span>Create / Open Project</span>
                </button>

                {isMcu && (
                  <button
                    type="button"
                    onClick={onPrimaryAction}
                    className="h-10 px-4 rounded-xl border text-[11px] font-bold uppercase tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-100"
                  >
                    <Play size={14} className="text-amber-300" />
                    <span>Open Digital Twin</span>
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {/* Loaded Files & Saved Projects Card */}
        <section className="rounded-2xl bg-[#0b111f] border border-[#1d2942] p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FolderOpen size={16} className="text-sky-400 shrink-0" />
              <div className="flex flex-col min-w-0">
                <h2 className="text-[12px] font-bold uppercase tracking-[0.09em] text-white">
                  {hasLoadedProject ? 'Loaded Project Files' : 'Workspace Files & Project Controls'}
                </h2>
                <span className="text-[12px] text-slate-400 truncate">
                  {hasLoadedProject
                    ? 'Click any loaded file below to open it directly, or switch to another saved project.'
                    : isMcu
                      ? 'Open or create a project to access its firmware and simulation tools.'
                      : 'Create a named schematic or open a saved circuit before verifying and simulating.'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={onCreateProject}
                className="px-3.5 py-2 rounded-lg bg-[#141d33] hover:bg-[#1d2947] border border-[#2a3b61] text-[11.5px] font-semibold text-slate-100 cursor-pointer flex items-center gap-1.5"
              >
                <Plus size={13} />
                <span>New Project</span>
              </button>
              <button
                type="button"
                onClick={onOpenProject}
                className="px-3.5 py-2 rounded-lg bg-[#0e1526] hover:bg-[#17233d] border border-[#23314f] text-[11.5px] font-semibold text-slate-200 cursor-pointer flex items-center gap-1.5"
              >
                <FolderOpen size={13} className="text-sky-400" />
                <span>Load Saved</span>
              </button>
            </div>
          </div>

          {loadedFiles.length > 0 && (
            <div className="grid grid-cols-1 @[560px]:grid-cols-2 @[1020px]:grid-cols-3 gap-2.5">
              {loadedFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => onSelectTab(file.targetTab)}
                  className="text-left rounded-xl border border-[#243558] hover:border-cyan-400/55 bg-[#0e172a] hover:bg-[#14203b] px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer min-w-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isMcu ? (
                      <FileCode2 size={15} className="text-amber-300 shrink-0" />
                    ) : (
                      <FileText size={15} className="text-cyan-300 shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="text-[12px] font-semibold text-white truncate">
                        {file.name}
                      </span>
                      {file.subtitle && (
                        <span className="text-[10.5px] font-mono text-slate-400 truncate">
                          {file.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-cyan-300 shrink-0">
                    Open
                    <ArrowRight size={11} />
                  </span>
                </button>
              ))}
            </div>
          )}

          {savedProjects.length > 0 && (
            <div className="flex flex-col gap-2 pt-3 border-t border-[#182235]">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                Saved in This Browser
              </span>
              <div className="grid grid-cols-1 @[560px]:grid-cols-2 @[1020px]:grid-cols-3 gap-2.5">
                {savedProjects.slice(0, 6).map((item) => {
                  const isCurrent =
                    Boolean(projectName) &&
                    item.name.trim().toLowerCase() === projectName.trim().toLowerCase();
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (isCurrent) {
                          onSelectTab(forwardTab);
                        } else {
                          onOpenSavedProject?.(item.id);
                        }
                      }}
                      className={`text-left rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer min-w-0 ${
                        isCurrent
                          ? 'bg-[#122036] border-emerald-400/50 text-white'
                          : 'bg-[#0e1526] hover:bg-[#131d34] border-[#1f2c48] hover:border-sky-400/40 text-slate-200'
                      }`}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="text-[12px] font-semibold truncate">{item.name}</span>
                        <span className="text-[10.5px] font-mono text-slate-400 truncate">
                          {item.subtitle}
                        </span>
                      </div>
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.07em] text-emerald-300 shrink-0">
                          Continue
                          <ArrowRight size={10} />
                        </span>
                      ) : (
                        <span className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-sky-300 shrink-0">
                          Load
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 4 KPI Cards Row */}
        <section className="grid grid-cols-1 @[540px]:grid-cols-2 @[1020px]:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#181e42] border border-[#2b346a] flex items-center justify-center shrink-0">
              <Cpu size={19} className={isMcu ? 'text-amber-300' : 'text-indigo-300'} />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                {isMcu ? 'Target MCU' : 'Components'}
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {isMcu ? targetLabel : `${componentCount} Placed`}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0d2838] border border-[#184862] flex items-center justify-center shrink-0">
              {isMcu ? (
                <FileCode2 size={19} className="text-cyan-400" />
              ) : (
                <Cable size={19} className="text-cyan-400" />
              )}
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                {isMcu ? 'Firmware Sources' : 'Net Connections'}
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {isMcu ? `${firmwareFileCount} Files` : `${wireCount} Wires`}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0d2c28] border border-[#185249] flex items-center justify-center shrink-0">
              <CheckCircle2 size={19} className="text-emerald-400" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                Electrical Check
              </span>
              <span className={`text-[17px] font-mono font-bold tabular-nums leading-none truncate ${verificationColor}`}>
                {verificationLabel}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0b111f] border border-[#1d2942] px-5 py-5 flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#201940] border border-[#3a2c6e] flex items-center justify-center shrink-0">
              <Activity size={19} className="text-violet-300" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                {isMcu ? 'Board Topology' : 'Simulation State'}
              </span>
              <span className="text-[17px] font-mono font-bold tabular-nums text-white leading-none truncate">
                {isMcu ? `${componentCount} Parts · ${wireCount} W` : isSimulating ? 'Running' : 'Standby'}
              </span>
            </div>
          </div>
        </section>

        {/* 4-Step Pipeline Flow Card */}
        <section className="rounded-2xl bg-[#0b111f] border border-[#1d2942] p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2.5">
              <Workflow size={15} className={isMcu ? 'text-amber-400' : 'text-cyan-400'} />
              <h2 className="text-[12px] font-bold uppercase tracking-[0.09em] text-white">
                {isMcu ? 'Microcontroller Engineering Flow' : 'Circuit Design & Verification Flow'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 @[600px]:grid-cols-2 @[1220px]:grid-cols-4 gap-4">
            {steps.map((step, index) => (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  if (step.targetTab === '__verify__') {
                    onVerifyDesign();
                  } else {
                    onSelectTab(step.targetTab);
                  }
                }}
                className="group text-left rounded-xl bg-[#0e1526] hover:bg-[#131d34] border border-[#1f2c48] hover:border-sky-400/50 px-4 py-4 flex items-center justify-between gap-3 transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${getStepBadgeTone(
                      index
                    )}`}
                  >
                    {step.stepNumber}
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[12.5px] font-bold text-white group-hover:text-sky-100 truncate">
                      {step.title}
                    </span>
                    <span className="text-[11px] text-slate-400 truncate">
                      {step.subtitle}
                    </span>
                  </div>
                </div>

                {step.status === 'ready' ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-emerald-400 uppercase whitespace-nowrap shrink-0">
                    <Check size={11} strokeWidth={2.5} />
                    {step.statusLabel}
                  </span>
                ) : step.status === 'failed' ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.06em] text-rose-400 uppercase whitespace-nowrap shrink-0">
                    <AlertCircle size={11} />
                    {step.statusLabel}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.06em] text-slate-400 uppercase whitespace-nowrap shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    {step.statusLabel}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
