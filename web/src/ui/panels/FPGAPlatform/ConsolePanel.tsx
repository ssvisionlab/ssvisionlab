import React, { useState, useMemo } from 'react';
import { 
  Trash2, 
  Copy, 
  Download, 
  Terminal, 
  AlertTriangle, 
  CheckCircle, 
  Info,
  Clock,
  Search,
  Check
} from 'lucide-react';
import { ConsoleLogEntry } from './types';

interface ConsolePanelProps {
  logs: Record<string, ConsoleLogEntry[]>; // consoleType -> log list
  onClearLogs: (type: string) => void;
}

const CONSOLE_TABS = [
  { id: 'compile', name: 'Compile' },
  { id: 'simulation', name: 'Simulation' },
  { id: 'synthesis', name: 'Synthesis' },
  { id: 'pnr', name: 'Place & Route' },
  { id: 'programming', name: 'Programming' },
  { id: 'system', name: 'System' }
];

export const ConsolePanel: React.FC<ConsolePanelProps> = ({ logs, onClearLogs }) => {
  const [activeTab, setActiveTab] = useState('compile');
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'error' | 'success'>('all');

  // Client-side mapping & extraction of logs to tabs
  const filteredLogs = useMemo(() => {
    let rawLogs: ConsoleLogEntry[] = [];
    if (activeTab === 'compile') {
      rawLogs = [...(logs.compile || []), ...(logs.toolchain || []).filter(l => l.text.includes('[iverilog]'))];
    } else if (activeTab === 'simulation') {
      rawLogs = [...(logs.simulation || []), ...(logs.toolchain || []).filter(l => l.text.includes('[vvp]'))];
    } else if (activeTab === 'synthesis') {
      rawLogs = (logs.toolchain || []).filter(l => l.text.includes('[yosys]'));
    } else if (activeTab === 'pnr') {
      rawLogs = (logs.toolchain || []).filter(l => l.text.includes('[nextpnr]'));
    } else if (activeTab === 'programming') {
      rawLogs = [...(logs.programming || []), ...(logs.toolchain || []).filter(l => l.text.includes('[openFPGALoader]'))];
    } else if (activeTab === 'system') {
      rawLogs = (logs.toolchain || []).filter(l => 
        !l.text.includes('[iverilog]') && 
        !l.text.includes('[vvp]') && 
        !l.text.includes('[yosys]') && 
        !l.text.includes('[nextpnr]') && 
        !l.text.includes('[openFPGALoader]')
      );
    }

    // Apply text search
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      rawLogs = rawLogs.filter(l => l.text.toLowerCase().includes(q));
    }

    // Apply severity level filter
    if (severityFilter !== 'all') {
      rawLogs = rawLogs.filter(l => l.type === severityFilter);
    }

    return rawLogs;
  }, [logs, activeTab, searchQuery, severityFilter]);

  const handleCopyLogs = () => {
    const rawText = filteredLogs.map(l => `[${l.timestamp}] ${l.text}`).join('\n');
    navigator.clipboard.writeText(rawText)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch((err) => console.error('Failed to copy logs:', err));
  };

  const handleDownloadLogs = () => {
    const rawText = filteredLogs.map(l => `[${l.timestamp}] ${l.text}`).join('\n');
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ssvisionlab_${activeTab}_logs_${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    if (activeTab === 'synthesis' || activeTab === 'pnr' || activeTab === 'system') {
      onClearLogs('toolchain');
    } else {
      onClearLogs(activeTab);
    }
  };

  return (
    <div className="h-44 bg-[#05080f] border-t border-slate-800 flex flex-col overflow-hidden select-none">
      
      {/* Console Tab bar */}
      <div className="h-8 bg-[#03050a] border-b border-slate-800 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-0.5 h-full overflow-x-auto scrollbar-none">
          {CONSOLE_TABS.map(tab => {
            const isActive = activeTab === tab.id;
            
            // Derive count of logs for indicator badge
            const count = (logs[tab.id] || []).length;
            
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearchQuery('');
                  setSeverityFilter('all');
                }}
                className={`h-full px-3 text-[11px] font-bold border-none transition-all cursor-pointer relative flex items-center gap-1.5 bg-transparent ${isActive ? 'text-sky-400 bg-[#05080f] border-t border-t-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <span>{tab.name}</span>
                {count > 0 && (
                  <span className="text-[9px] px-1 rounded-full bg-slate-800 text-slate-400">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search, filters, and actions controls */}
        <div className="flex items-center gap-2 text-slate-500">
          
          {/* Text Search Input (F31) */}
          <div className="flex items-center bg-slate-900/80 border border-slate-800 rounded px-1.5 py-0.5">
            <Search size={11} className="text-slate-650 mr-1" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-24 placeholder-slate-600 font-sans"
            />
          </div>

          {/* Severity Filter Buttons (F32) */}
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 text-[9px] font-bold">
            <button
              onClick={() => setSeverityFilter('all')}
              className={`px-1.5 py-0.5 rounded-sm border-none cursor-pointer ${severityFilter === 'all' ? 'bg-slate-800 text-sky-400' : 'bg-transparent text-slate-500 hover:text-slate-300'}`}
            >
              ALL
            </button>
            <button
              onClick={() => setSeverityFilter('error')}
              className={`px-1.5 py-0.5 rounded-sm border-none cursor-pointer ${severityFilter === 'error' ? 'bg-rose-500/20 text-rose-400' : 'bg-transparent text-slate-500 hover:text-rose-400'}`}
            >
              ERR
            </button>
            <button
              onClick={() => setSeverityFilter('warning')}
              className={`px-1.5 py-0.5 rounded-sm border-none cursor-pointer ${severityFilter === 'warning' ? 'bg-amber-500/20 text-amber-400' : 'bg-transparent text-slate-500 hover:text-amber-400'}`}
            >
              WARN
            </button>
            <button
              onClick={() => setSeverityFilter('success')}
              className={`px-1.5 py-0.5 rounded-sm border-none cursor-pointer ${severityFilter === 'success' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-transparent text-slate-500 hover:text-emerald-400'}`}
            >
              OK
            </button>
          </div>

          {/* Copy and Export Buttons */}
          <div className="h-3.5 w-[1px] bg-slate-800 mx-0.5"></div>
          {copied ? (
            <Check size={12} className="text-emerald-400 shrink-0 mr-1" />
          ) : (
            <button
              onClick={handleCopyLogs}
              disabled={filteredLogs.length === 0}
              className="p-1 hover:bg-slate-800 hover:text-white rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
              title="Copy active logs"
            >
              <Copy size={11} />
            </button>
          )}
          <button
            onClick={handleDownloadLogs}
            disabled={filteredLogs.length === 0}
            className="p-1 hover:bg-slate-800 hover:text-white rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Download log file"
          >
            <Download size={11} />
          </button>
          <button
            onClick={handleClear}
            disabled={filteredLogs.length === 0}
            className="p-1 hover:bg-slate-800 hover:text-rose-450 rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Clear logs"
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>

      {/* Terminal logs content (ANSI Colors / timestamps) */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-xs select-text selection:bg-sky-500/20 scrollbar-thin">
        {filteredLogs.length === 0 ? (
          <div className="flex items-center gap-2 text-slate-650 justify-center h-full italic select-none">
            <Terminal size={12} />
            <span>Console output is empty. No log entries found.</span>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {filteredLogs.map((log, idx) => {
              let textClass = 'text-slate-350';
              let icon = <Info size={11} className="text-slate-500 shrink-0 mt-0.5" />;

              if (log.type === 'error') {
                textClass = 'text-rose-400 font-semibold';
                icon = <AlertTriangle size={11} className="text-rose-450 shrink-0 mt-0.5" />;
              } else if (log.type === 'warning') {
                textClass = 'text-amber-400';
                icon = <AlertTriangle size={11} className="text-amber-450 shrink-0 mt-0.5" />;
              } else if (log.type === 'success') {
                textClass = 'text-emerald-450 font-semibold';
                icon = <CheckCircle size={11} className="text-emerald-450 shrink-0 mt-0.5" />;
              }

              return (
                <div key={idx} className="flex items-start gap-2 border-b border-slate-900 pb-0.5 last:border-none">
                  
                  {/* Log Timestamp */}
                  <span className="text-[9px] text-slate-600 font-bold flex items-center gap-0.5 font-mono select-none mt-0.5">
                    <Clock size={9} />
                    {log.timestamp}
                  </span>
                  
                  <span className="shrink-0">{icon}</span>

                  {/* Log Text with custom colored highlights */}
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
