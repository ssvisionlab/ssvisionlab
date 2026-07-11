import React, { useState } from 'react';
import { 
  Trash2, 
  Copy, 
  Download, 
  Terminal, 
  AlertTriangle, 
  CheckCircle, 
  Info,
  Clock
} from 'lucide-react';
import { EmbeddedConsoleLogEntry } from './types';

interface ConsolePanelProps {
  logs: Record<string, EmbeddedConsoleLogEntry[]>; // consoleType -> log list
  onClearLogs: (type: string) => void;
}

const CONSOLE_TABS = [
  { id: 'build', name: 'Build Console' },
  { id: 'programming', name: 'Programmer Console' },
  { id: 'toolchain', name: 'Toolchain Environment' },
  { id: 'error', name: 'Errors & Warnings' }
];

export const ConsolePanel: React.FC<ConsolePanelProps> = ({ logs, onClearLogs }) => {
  const [activeTab, setActiveTab] = useState('build');
  const [copied, setCopied] = useState(false);

  const activeLogs = logs[activeTab] || [];

  const handleCopyLogs = () => {
    const rawText = activeLogs.map(l => `[${l.timestamp}] ${l.text}`).join('\n');
    navigator.clipboard.writeText(rawText)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch((err) => console.error('Failed to copy logs:', err));
  };

  const handleDownloadLogs = () => {
    const rawText = activeLogs.map(l => `[${l.timestamp}] ${l.text}`).join('\n');
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ssvisionlab_embedded_${activeTab}_log_${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-44 bg-[#03060d] border-t border-slate-800 flex flex-col overflow-hidden select-none" id="embedded-console-panel">
      {/* Console Menu header */}
      <div className="h-8 bg-[#010307] border-b border-slate-800 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-1 h-full overflow-x-auto scrollbar-none">
          {CONSOLE_TABS.map(tab => {
            const isActive = activeTab === tab.id;
            const tabLogs = logs[tab.id] || [];
            const hasErrors = tab.id === 'error' && tabLogs.some(l => l.type === 'error');
            const hasWarnings = tab.id === 'error' && tabLogs.some(l => l.type === 'warning');

            return (
              <button
                key={tab.id}
                id={`console-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`h-full px-3 text-[11px] font-bold border-none transition-all cursor-pointer relative flex items-center gap-1.5 bg-transparent ${isActive ? 'text-amber-400 bg-[#03060d] border-t border-t-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <span>{tab.name}</span>
                {tabLogs.length > 0 && (
                  <span className={`text-[9px] px-1 rounded-full ${hasErrors ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' : hasWarnings ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-slate-800 text-slate-400'}`}>
                    {tabLogs.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Action controls */}
        <div className="flex items-center gap-1.5 text-slate-500">
          {copied && (
            <span className="text-[10px] text-amber-400 font-bold px-1 animate-fade-in select-none">
              Copied!
            </span>
          )}
          <button
            onClick={handleCopyLogs}
            disabled={activeLogs.length === 0}
            className="p-1 hover:bg-slate-800 hover:text-white rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Copy all logs to clipboard"
            id="btn-copy-embedded-logs"
          >
            <Copy size={12} />
          </button>
          <button
            onClick={handleDownloadLogs}
            disabled={activeLogs.length === 0}
            className="p-1 hover:bg-slate-800 hover:text-white rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Download log file"
            id="btn-download-embedded-logs"
          >
            <Download size={12} />
          </button>
          <div className="h-3.5 w-[1px] bg-slate-800 mx-1"></div>
          <button
            onClick={() => onClearLogs(activeTab)}
            disabled={activeLogs.length === 0}
            className="p-1 hover:bg-slate-800 hover:text-rose-400 rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Clear active console"
            id="btn-clear-embedded-logs"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Terminal logs content */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-xs select-text selection:bg-amber-500/20" id="embedded-console-content">
        {activeLogs.length === 0 ? (
          <div className="flex items-center gap-2 text-slate-600 justify-center h-full italic select-none">
            <Terminal size={13} />
            <span>Embedded Compiler Console quiet.</span>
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
                textClass = 'text-amber-400';
                icon = <AlertTriangle size={11} className="text-amber-400 shrink-0" />;
              } else if (log.type === 'success') {
                textClass = 'text-emerald-400 font-bold';
                icon = <CheckCircle size={11} className="text-emerald-400 shrink-0" />;
              }

              return (
                <div key={idx} className="flex items-start gap-2 border-b border-slate-900 pb-0.5 last:border-none">
                  {/* Timestamp */}
                  <span className="text-[10px] text-slate-600 font-bold flex items-center gap-0.5 font-mono select-none">
                    <Clock size={10} />
                    {log.timestamp}
                  </span>
                  
                  {/* Icon */}
                  <span className="pt-0.5">{icon}</span>

                  {/* Text */}
                  <span className={`whitespace-pre-wrap select-text flex-1 font-mono tracking-tight leading-5 ${textClass}`}>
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
