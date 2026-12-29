import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Terminal,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertTriangle,
  Copy,
  Download,
  Trash2,
  X,
  ChevronDown,
  Activity,
  Code2,
  Layers,
  Cpu,
  SlidersHorizontal,
  GitBranch,
  Info,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';

export type FPGAConsoleTab =
  | 'job'
  | 'all'
  | 'issues'
  | 'compile'
  | 'simulation'
  | 'synthesis'
  | 'pnr'
  | 'programming'
  | 'system';

export interface JobMonitorProps {
  readonly dock?: 'right' | 'bottom';
  readonly width?: number;
  readonly onResizeWidth?: (newWidth: number) => void;
  readonly height?: number;
  readonly onResize?: (newHeight: number) => void;
  readonly onClose?: () => void;
  readonly defaultTab?: FPGAConsoleTab;
}

function formatDurationMs(startedAt?: string, finishedAt?: string): string {
  if (!startedAt) return '—';
  const startMs = new Date(startedAt).getTime();
  if (Number.isNaN(startMs)) return '—';
  const endMs = finishedAt ? new Date(finishedAt).getTime() : Date.now();
  const deltaSec = Math.max(0, (endMs - startMs) / 1000);
  if (deltaSec < 60) return `${deltaSec.toFixed(1)}s`;
  const mins = Math.floor(deltaSec / 60);
  const secs = Math.floor(deltaSec % 60);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function formatStartTime(startedAt?: string): string {
  if (!startedAt) return '—';
  const d = new Date(startedAt);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour12: false });
}

export const JobMonitor: React.FC<JobMonitorProps> = ({
  dock = 'right',
  width = 400,
  onResizeWidth,
  height = 220,
  onResize,
  onClose,
  defaultTab = 'job',
}) => {
  const { activeJob, setActiveJob, project, projectMeta, flowStates } = useFPGAContext();
  const { setActivePerspective, setActiveCanvasView } = usePerspectiveStore();
  const [activeTab, setActiveTab] = useState<FPGAConsoleTab>(defaultTab);
  const [copied, setCopied] = useState(false);
  const consoleEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  // Auto-switch to the active stage tab when a job begins running
  useEffect(() => {
    if (activeJob.status === 'running') {
      const stageLower = activeJob.stage.toLowerCase();
      if (stageLower === 'compile') setActiveTab('compile');
      else if (stageLower === 'simulation') setActiveTab('simulation');
      else if (stageLower === 'synthesis') setActiveTab('synthesis');
      else if (stageLower.includes('place') || stageLower.includes('route')) setActiveTab('pnr');
      else if (stageLower === 'programming') setActiveTab('programming');
      else setActiveTab('job');
    }
  }, [activeJob.status, activeJob.stage]);

  // Auto-scroll when logs update
  useEffect(() => {
    if (activeTab !== 'job') {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeJob.logs.length, activeTab]);

  const issueLogs = useMemo(
    () => activeJob.logs.filter((l) => l.type === 'error' || l.type === 'warning'),
    [activeJob.logs]
  );
  const errorCount = useMemo(
    () => issueLogs.filter((l) => l.type === 'error').length,
    [issueLogs]
  );

  const filteredLogs = useMemo(() => {
    const logs = activeJob.logs;
    if (activeTab === 'all' || activeTab === 'job') return logs;
    if (activeTab === 'issues') return issueLogs;
    if (activeTab === 'pnr') {
      return logs.filter(
        (l) => l.tabId === 'place & route' || l.tabId === 'pnr' || l.tabId === 'implementation'
      );
    }
    return logs.filter((l) => l.tabId === activeTab);
  }, [activeJob.logs, activeTab, issueLogs]);

  const clearLogs = () => {
    setActiveJob((prev) => ({
      ...prev,
      logs: [],
    }));
  };

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map((l) => `[${new Date(l.timestamp).toLocaleTimeString([], { hour12: false })}] [${l.tabId || 'system'}] ${l.text}`)
      .join('\n');
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  const handleDownloadLogs = () => {
    const text = filteredLogs
      .map((l) => `[${new Date(l.timestamp).toLocaleTimeString([], { hour12: false })}] [${l.tabId || 'system'}] ${l.text}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fpga_${activeTab}_log_${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    if (dock === 'right') {
      const startX = e.clientX;
      const startWidth = width;
      const onMove = (moveEvent: MouseEvent) => {
        const dx = startX - moveEvent.clientX;
        onResizeWidth?.(Math.max(300, Math.min(600, startWidth + dx)));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const startY = e.clientY;
    const startHeight = height;
    const onMove = (moveEvent: MouseEvent) => {
      const dy = moveEvent.clientY - startY;
      onResize?.(Math.max(130, Math.min(520, startHeight - dy)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const tabClass = (tab: FPGAConsoleTab) =>
    `flex items-center gap-1 ${dock === 'right' ? 'px-2 text-[10px]' : 'px-2.5 text-[11px]'} font-semibold uppercase tracking-wider h-9 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-transparent ${
      activeTab === tab
        ? 'border-indigo-400 text-indigo-300 bg-[#0f1319]/60'
        : 'border-transparent text-[#64748b] hover:text-[#cbd5e1]'
    }`;

  const renderLogLine = (log: (typeof activeJob.logs)[number], index: number) => {
    const time = new Date(log.timestamp).toLocaleTimeString([], { hour12: false });
    const stageId = log.tabId || 'system';
    let stageLabel = '[SYS]';
    let stageColor = 'text-slate-500';

    if (stageId === 'compile') {
      stageLabel = '[CMP]';
      stageColor = log.type === 'error' ? 'text-rose-400' : 'text-indigo-400';
    } else if (stageId === 'simulation') {
      stageLabel = '[SIM]';
      stageColor = 'text-cyan-400';
    } else if (stageId === 'synthesis') {
      stageLabel = '[SYN]';
      stageColor = 'text-violet-400';
    } else if (stageId === 'place & route' || stageId === 'pnr' || stageId === 'implementation') {
      stageLabel = '[PNR]';
      stageColor = 'text-sky-400';
    } else if (stageId === 'programming') {
      stageLabel = '[PRG]';
      stageColor = 'text-amber-400';
    }

    let textStyle = 'text-slate-300';
    if (log.type === 'error') textStyle = 'text-rose-400 font-semibold';
    else if (log.type === 'warning') textStyle = 'text-amber-300';
    else if (log.type === 'success') textStyle = 'text-emerald-400';

    return (
      <div
        key={`${log.timestamp}_${index}`}
        className="flex items-start gap-2 py-1 px-1.5 border-b border-[#182235]/60 last:border-b-0 font-mono text-[11px] leading-relaxed"
      >
        <span className="text-slate-600 select-none shrink-0 text-[10px] tabular-nums">{time}</span>
        <span className={`${stageColor} font-bold shrink-0 text-[10px]`}>{stageLabel}</span>
        <span className={`${textStyle} flex-1 whitespace-pre-wrap break-words`}>{log.text}</span>
      </div>
    );
  };

  const statusTone =
    activeJob.status === 'running'
      ? 'text-indigo-300'
      : activeJob.status === 'completed'
        ? 'text-emerald-400'
        : activeJob.status === 'failed'
          ? 'text-rose-400'
          : 'text-slate-400';

  const statusLabel =
    activeJob.status === 'running'
      ? 'RUNNING'
      : activeJob.status === 'completed'
        ? 'PASSED'
        : activeJob.status === 'failed'
          ? 'FAILED'
          : 'READY';

  const flowItems = [
    { label: 'RTL Compile', state: flowStates.editor, perspective: 'hdl' as const, view: 'monaco' },
    { label: 'Simulation', state: flowStates.simulation, perspective: 'simulation' as const, view: 'waveform' },
    { label: 'Synthesis', state: flowStates.schematic, perspective: 'timing' as const, view: 'rtl_viewer' },
    { label: 'Program', state: flowStates.program, perspective: 'programming' as const, view: 'hardware_manager' },
  ];

  const countForStage = (stage: 'compile' | 'simulation' | 'synthesis' | 'pnr' | 'programming' | 'system') => {
    if (stage === 'pnr') {
      return activeJob.logs.filter(
        (l) => l.tabId === 'place & route' || l.tabId === 'pnr' || l.tabId === 'implementation'
      ).length;
    }
    return activeJob.logs.filter((l) => l.tabId === stage).length;
  };

  const formatFreq = () => {
    const hz = project?.settings?.frequencyHz;
    if (!hz) return '—';
    return `${(hz / 1_000_000).toFixed(hz % 1_000_000 === 0 ? 0 : 2)} MHz`;
  };

  return (
    <div
      data-testid={dock === 'right' ? 'fpga-right-console-panel' : 'fpga-bottom-console-drawer'}
      className={
        dock === 'right'
          ? 'bg-[#0b0f19] border-l border-[#1e293b] flex flex-col relative select-none shrink-0 h-full max-w-full'
          : 'bg-[#0b0f19] border-t border-[#1e293b] flex flex-col relative select-none shrink-0'
      }
      style={dock === 'right' ? { width } : { height }}
    >
      {/* Drag Resize Handle */}
      <div
        onMouseDown={handleResizeMouseDown}
        className={
          dock === 'right'
            ? 'hidden md:block absolute top-0 left-0 h-full w-1.5 cursor-col-resize hover:bg-indigo-500/60 transition-colors z-30'
            : 'absolute top-0 left-0 w-full h-1.5 cursor-ns-resize hover:bg-indigo-500/60 transition-colors z-30'
        }
      />

      {/* Single-line Scrollable Tab Header */}
      <div className="h-9 bg-[#0b0f19] border-b border-[#1e293b] flex items-center justify-between px-2 gap-1.5 z-20 shrink-0">
        <div className="flex items-center overflow-x-auto scrollbar-none min-w-0">
          <button
            type="button"
            data-testid="fpga-tab-job"
            onClick={() => setActiveTab('job')}
            className={tabClass('job')}
          >
            <GitBranch className="w-3.5 h-3.5 shrink-0" />
            <span>Job</span>
          </button>

          <button
            type="button"
            data-testid="fpga-tab-issues"
            onClick={() => setActiveTab('issues')}
            className={tabClass('issues')}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Issues</span>
            <span
              className={`text-[10px] font-bold px-1.5 rounded tabular-nums ${
                issueLogs.length === 0
                  ? 'bg-slate-800/90 text-slate-400'
                  : errorCount > 0
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {issueLogs.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="fpga-tab-all"
            onClick={() => setActiveTab('all')}
            className={tabClass('all')}
          >
            <Terminal className="w-3.5 h-3.5 shrink-0" />
            <span>All</span>
            {activeJob.logs.length > 0 && (
              <span className="text-[10px] px-1.5 bg-slate-800/90 rounded text-slate-300 tabular-nums">
                {activeJob.logs.length}
              </span>
            )}
          </button>

          <button type="button" onClick={() => setActiveTab('compile')} className={tabClass('compile')}>
            <Code2 className="w-3 h-3 shrink-0" />
            <span>Cmp</span>
            {countForStage('compile') > 0 && (
              <span className="text-[9.5px] text-slate-400 tabular-nums">{countForStage('compile')}</span>
            )}
          </button>

          <button type="button" onClick={() => setActiveTab('simulation')} className={tabClass('simulation')}>
            <Activity className="w-3 h-3 shrink-0" />
            <span>Sim</span>
          </button>

          <button type="button" onClick={() => setActiveTab('synthesis')} className={tabClass('synthesis')}>
            <Layers className="w-3 h-3 shrink-0" />
            <span>Syn</span>
          </button>

          <button type="button" onClick={() => setActiveTab('pnr')} className={tabClass('pnr')}>
            <Cpu className="w-3 h-3 shrink-0" />
            <span>P&amp;R</span>
          </button>

          <button type="button" onClick={() => setActiveTab('programming')} className={tabClass('programming')}>
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>Prog</span>
          </button>

          <button type="button" onClick={() => setActiveTab('system')} className={tabClass('system')}>
            <Info className="w-3 h-3 shrink-0" />
            <span>Sys</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {activeTab !== 'job' && (
            <>
              <button
                type="button"
                onClick={handleCopyLogs}
                disabled={filteredLogs.length === 0}
                title={copied ? 'Copied' : 'Copy logs'}
                aria-label="Copy logs"
                className="w-6 h-6 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-white disabled:opacity-25 flex items-center justify-center bg-transparent border-none cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownloadLogs}
                disabled={filteredLogs.length === 0}
                title="Download logs"
                aria-label="Download logs"
                className="w-6 h-6 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-white disabled:opacity-25 flex items-center justify-center bg-transparent border-none cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={clearLogs}
                disabled={activeJob.logs.length === 0}
                title="Clear logs"
                aria-label="Clear logs"
                className="w-6 h-6 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-rose-400 disabled:opacity-25 flex items-center justify-center bg-transparent border-none cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title={dock === 'right' ? 'Close Console Panel' : 'Minimize Console Panel'}
              aria-label={dock === 'right' ? 'Close Console Panel' : 'Minimize Console Panel'}
              className="w-7 h-7 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-white transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent"
            >
              {dock === 'right' ? <X className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Body Content */}
      <div className="flex-1 overflow-auto p-3 bg-[#0b0f19] font-mono text-xs text-[#94a3b8] select-text">
        {activeTab === 'job' ? (
          <div className="flex flex-col gap-3 select-none">
            {/* Active Stage & Progress Card */}
            <div className="rounded-lg bg-[#0e1420] border border-[#1e293b] p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {activeJob.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin shrink-0" />
                  ) : activeJob.status === 'completed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : activeJob.status === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-slate-500 shrink-0" />
                  )}
                  <span className="text-[12px] font-bold text-white truncate">
                    {activeJob.stage === 'None' ? 'Idle Pipeline' : activeJob.stage}
                  </span>
                </div>
                <span className={`text-[10px] font-bold tracking-wider tabular-nums shrink-0 ${statusTone}`}>
                  {statusLabel}
                  {activeJob.status === 'running' ? ` · ${activeJob.progress}%` : ''}
                </span>
              </div>

              <div className="w-full h-1.5 rounded-full bg-[#151f33] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    activeJob.status === 'failed'
                      ? 'bg-rose-500'
                      : activeJob.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-indigo-500'
                  }`}
                  style={{
                    width:
                      activeJob.status === 'idle'
                        ? '0%'
                        : `${Math.max(4, Math.min(100, activeJob.progress))}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px] pt-1 border-t border-[#182235]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Part</span>
                  <span className="text-indigo-300 font-semibold truncate">{projectMeta.part}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Clock</span>
                  <span className="text-slate-200 tabular-nums">{formatFreq()}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Top</span>
                  <span className="text-slate-200 truncate">{projectMeta.topModule}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Sim</span>
                  <span className="text-slate-200 truncate">{projectMeta.simulator}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Synth</span>
                  <span className="text-slate-200 truncate">{projectMeta.synthesizer}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">P&amp;R</span>
                  <span className="text-slate-200 truncate">{projectMeta.pnr}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Started</span>
                  <span className="text-slate-300 tabular-nums">{formatStartTime(activeJob.startedAt)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Duration</span>
                  <span className="text-slate-300 tabular-nums">
                    {formatDurationMs(activeJob.startedAt, activeJob.finishedAt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Stage Status Grid */}
            <div className="grid grid-cols-2 gap-2">
              {flowItems.map((item) => {
                const isDone = item.state === 'completed' || item.state === 'ready';
                const isRun = item.state === 'running';
                const isFail = item.state === 'failed';
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setActivePerspective(item.perspective);
                      setActiveCanvasView(item.view);
                    }}
                    className="rounded-lg bg-[#0e1420] hover:bg-[#141d31] border border-[#1e293b] hover:border-indigo-400/40 px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <span className="text-[11px] font-sans font-semibold text-slate-200 truncate">
                      {item.label}
                    </span>
                    <span
                      className={`text-[9.5px] font-bold uppercase shrink-0 ${
                        isDone
                          ? 'text-emerald-400'
                          : isRun
                            ? 'text-indigo-300'
                            : isFail
                              ? 'text-rose-400'
                              : 'text-slate-500'
                      }`}
                    >
                      {isDone ? 'OK' : isRun ? 'RUN' : isFail ? 'ERR' : 'IDLE'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className="h-8 rounded-lg bg-[#0e1420] hover:bg-[#152038] border border-[#1e293b] text-slate-200 text-[11px] font-sans font-semibold cursor-pointer transition-colors"
              >
                View All Logs ({activeJob.logs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePerspective('programming');
                  setActiveCanvasView('hardware_manager');
                }}
                className="h-8 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[11px] font-sans font-semibold cursor-pointer transition-colors"
              >
                Open Programmer
              </button>
            </div>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex flex-col h-full items-center justify-center space-y-1.5 text-[#475569] select-none py-6">
            {activeTab === 'issues' ? (
              <>
                <CheckCircle2 className="w-6 h-6 text-emerald-500/75" />
                <span className="text-xs font-semibold text-emerald-400">0 Errors / Warnings</span>
              </>
            ) : (
              <>
                <Terminal className="w-6 h-6 text-[#334155]" />
                <span className="text-xs font-medium">No console output</span>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col">
            {filteredLogs.map((log, i) => renderLogLine(log, i))}
            <div ref={consoleEndRef} />
          </div>
        )}
      </div>
    </div>
  );
};

export default JobMonitor;
