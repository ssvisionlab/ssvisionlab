import React, { useEffect, useState } from 'react';
import {
  Trash2,
  Copy,
  Download,
  Terminal,
  AlertTriangle,
  CheckCircle,
  Info,
  Clock,
  X,
  ChevronDown,
  Zap,
  Wrench,
  Cpu,
  Loader2,
} from 'lucide-react';
import { EmbeddedConsoleLogEntry } from './types';

export interface EmbeddedConsoleStatusSummary {
  readonly deviceName?: string;
  readonly toolchain?: string;
  readonly isBuilding?: boolean;
  readonly isFlashing?: boolean;
  readonly flashProgress?: number;
  readonly isBuilt?: boolean;
  readonly isProgrammed?: boolean;
  readonly buildSizeBytes?: number;
  readonly flashPercent?: number;
}

export interface ConsolePanelProps {
  logs: Record<string, EmbeddedConsoleLogEntry[]>; // consoleType -> log list
  onClearLogs: (type: string) => void;
  dock?: 'bottom' | 'right';
  width?: number;
  onResizeWidth?: (newWidth: number) => void;
  height?: number;
  onResize?: (newHeight: number) => void;
  onClose?: () => void;
  defaultTab?: string;
  statusSummary?: EmbeddedConsoleStatusSummary;
}

const CONSOLE_TABS = [
  { id: 'build', name: 'Build', icon: Wrench },
  { id: 'programming', name: 'Flash', icon: Zap },
  { id: 'error', name: 'Issues', icon: AlertTriangle },
  { id: 'toolchain', name: 'Env', icon: Cpu },
];

export const ConsolePanel: React.FC<ConsolePanelProps> = ({
  logs,
  onClearLogs,
  dock = 'bottom',
  width = 390,
  onResizeWidth,
  height = 200,
  onResize,
  onClose,
  defaultTab = 'build',
  statusSummary,
}) => {
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const activeLogs = logs[activeTab] || [];

  const handleCopyLogs = () => {
    const rawText = activeLogs.map((l) => `[${l.timestamp}] ${l.text}`).join('\n');
    navigator.clipboard
      .writeText(rawText)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch((err) => console.error('Failed to copy logs:', err));
  };

  const handleDownloadLogs = () => {
    const rawText = activeLogs.map((l) => `[${l.timestamp}] ${l.text}`).join('\n');
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ssvisionlab_embedded_${activeTab}_log_${Date.now()}.txt`;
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
        onResizeWidth?.(Math.max(290, Math.min(580, startWidth + dx)));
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
      onResize?.(Math.max(120, Math.min(520, startHeight - dy)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const tabClass = (isActive: boolean) =>
    `flex items-center gap-1 ${dock === 'right' ? 'px-2 text-[10px]' : 'px-2.5 sm:px-3 text-[11px]'} font-semibold uppercase tracking-wider h-9 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-transparent ${
      isActive
        ? 'border-amber-400 text-amber-300 bg-[#0f1319]/60'
        : 'border-transparent text-[#64748b] hover:text-[#cbd5e1]'
    }`;

  return (
    <div
      id="embedded-console-panel"
      data-testid={dock === 'right' ? 'mcu-right-console-panel' : 'mcu-bottom-console-drawer'}
      className={
        dock === 'right'
          ? 'bg-[#0b0f19] border-l border-[#1e293b] flex flex-col relative select-none shrink-0 h-full max-w-full'
          : 'bg-[#0b0f19] border-t border-[#1e293b] flex flex-col relative select-none shrink-0 overflow-hidden'
      }
      style={dock === 'right' ? { width } : { height }}
    >
      {/* Drag Resize Handle */}
      {(onResizeWidth || onResize) && (
        <div
          onMouseDown={handleResizeMouseDown}
          className={
            dock === 'right'
              ? 'hidden md:block absolute top-0 left-0 h-full w-1.5 cursor-col-resize hover:bg-amber-500/60 transition-colors z-30'
              : 'absolute top-0 left-0 w-full h-1.5 cursor-ns-resize hover:bg-amber-500/60 transition-colors z-30'
          }
        />
      )}

      {/* Single-line Scrollable Header Tabs */}
      <div className="h-9 bg-[#0b0f19] border-b border-[#1e293b] flex items-center justify-between px-2 gap-1.5 shrink-0 z-20">
        <div className="flex items-center overflow-x-auto scrollbar-none min-w-0">
          {CONSOLE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const tabLogs = logs[tab.id] || [];
            const hasErrors = tab.id === 'error' && tabLogs.some((l) => l.type === 'error');
            const hasWarnings = tab.id === 'error' && tabLogs.some((l) => l.type === 'warning');

            return (
              <button
                key={tab.id}
                type="button"
                id={`console-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={tabClass(isActive)}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.name}</span>
                {tabLogs.length > 0 && (
                  <span
                    className={`text-[10px] font-bold px-1.5 rounded tabular-nums ${
                      hasErrors
                        ? 'bg-rose-500/20 text-rose-300'
                        : hasWarnings
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800/90 text-slate-300'
                    }`}
                  >
                    {tabLogs.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Action controls */}
        <div className="flex items-center gap-0.5 text-slate-500 shrink-0">
          {copied && (
            <span className="text-[10px] text-amber-400 font-bold px-1 select-none">Copied</span>
          )}
          <button
            type="button"
            onClick={handleCopyLogs}
            disabled={activeLogs.length === 0}
            className="w-6 h-6 hover:bg-[#1e293b] hover:text-white rounded disabled:opacity-25 border-none bg-transparent cursor-pointer flex items-center justify-center"
            title="Copy logs"
            aria-label="Copy logs"
            id="btn-copy-embedded-logs"
          >
            <Copy size={12} />
          </button>
          <button
            type="button"
            onClick={handleDownloadLogs}
            disabled={activeLogs.length === 0}
            className="w-6 h-6 hover:bg-[#1e293b] hover:text-white rounded disabled:opacity-25 border-none bg-transparent cursor-pointer flex items-center justify-center"
            title="Download log file"
            aria-label="Download log file"
            id="btn-download-embedded-logs"
          >
            <Download size={12} />
          </button>
          <button
            type="button"
            onClick={() => onClearLogs(activeTab)}
            disabled={activeLogs.length === 0}
            className="w-6 h-6 hover:bg-[#1e293b] hover:text-rose-400 rounded disabled:opacity-25 border-none bg-transparent cursor-pointer flex items-center justify-center"
            title="Clear active console"
            aria-label="Clear active console"
            id="btn-clear-embedded-logs"
          >
            <Trash2 size={12} />
          </button>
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

      {/* Compact Live Status Bar (when statusSummary provided) */}
      {statusSummary && (
        <div className="px-3 py-2 bg-[#0e1420] border-b border-[#1e293b] flex items-center justify-between gap-2 text-[10.5px] font-mono shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {statusSummary.isBuilding || statusSummary.isFlashing ? (
              <Loader2 className="w-3 h-3 text-amber-400 animate-spin shrink-0" />
            ) : (
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  statusSummary.isProgrammed
                    ? 'bg-emerald-400'
                    : statusSummary.isBuilt
                      ? 'bg-amber-400'
                      : 'bg-slate-500'
                }`}
              />
            )}
            <span className="text-slate-200 font-semibold truncate">
              {statusSummary.isFlashing
                ? `Flashing ${statusSummary.flashProgress ?? 0}%`
                : statusSummary.isBuilding
                  ? 'Compiling...'
                  : statusSummary.isProgrammed
                    ? 'Flashed'
                    : statusSummary.isBuilt
                      ? 'Compiled'
                      : statusSummary.toolchain || 'Idle'}
            </span>
          </div>
          {typeof statusSummary.buildSizeBytes === 'number' &&
            typeof statusSummary.flashPercent === 'number' && (
              <span className="text-emerald-300 tabular-nums shrink-0">
                {(statusSummary.buildSizeBytes / 1024).toFixed(1)} KB ({statusSummary.flashPercent}%)
              </span>
            )}
        </div>
      )}

      {/* Terminal logs content */}
      <div
        className="flex-1 overflow-y-auto p-3 font-mono text-[11px] bg-[#0b0f19] select-text selection:bg-amber-500/20"
        id="embedded-console-content"
      >
        {activeLogs.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 text-[#475569] justify-center h-full select-none py-6">
            {activeTab === 'error' ? (
              <>
                <CheckCircle size={18} className="text-emerald-500/75" />
                <span className="text-xs font-semibold text-emerald-400">0 Errors / Warnings</span>
              </>
            ) : (
              <>
                <Terminal size={18} className="text-[#334155]" />
                <span className="text-xs font-medium">No console output</span>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {activeLogs.map((log, idx) => {
              let textClass = 'text-slate-300';
              let icon = <Info size={11} className="text-slate-500 shrink-0" />;

              if (log.type === 'error') {
                textClass = 'text-rose-400 font-semibold';
                icon = <AlertTriangle size={11} className="text-rose-400 shrink-0" />;
              } else if (log.type === 'warning') {
                textClass = 'text-amber-300';
                icon = <AlertTriangle size={11} className="text-amber-400 shrink-0" />;
              } else if (log.type === 'success') {
                textClass = 'text-emerald-400 font-semibold';
                icon = <CheckCircle size={11} className="text-emerald-400 shrink-0" />;
              }

              return (
                <div
                  key={idx}
                  className="flex items-start gap-2 border-b border-[#182235]/60 pb-1 last:border-none"
                >
                  <span className="text-[10px] text-slate-600 font-semibold flex items-center gap-0.5 font-mono select-none shrink-0 tabular-nums">
                    <Clock size={10} />
                    {log.timestamp}
                  </span>
                  <span className="pt-0.5">{icon}</span>
                  <span
                    className={`whitespace-pre-wrap break-words select-text flex-1 font-mono leading-relaxed ${textClass}`}
                  >
                    {log.text}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
