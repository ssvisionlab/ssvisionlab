import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { 
  ChevronDown, 
  ChevronUp, 
  Terminal, 
  CheckCircle2, 
  XCircle, 
  Loader2, 
  Trash2,
  Copy,
  ExternalLink
} from 'lucide-react';

export const JobMonitor: React.FC = () => {
  const { activeJob, setActiveJob } = useFPGAContext();
  const [isExpanded, setIsExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'All' | 'Compile' | 'Simulate' | 'Synthesize' | 'Program' | 'System'>('All');
  const consoleEndRef = useRef<HTMLDivElement>(null);

  // Auto-expand when a job starts running
  useEffect(() => {
    if (activeJob.status === 'running') {
      setIsExpanded(true);
      // Auto-switch tab to match active stage
      if (activeJob.stage === 'Compile') setActiveTab('Compile');
      if (activeJob.stage === 'Simulation') setActiveTab('Simulate');
      if (activeJob.stage === 'Synthesis') setActiveTab('Synthesize');
      if (activeJob.stage === 'Programming') setActiveTab('Program');
    }
  }, [activeJob.status, activeJob.stage]);

  // Auto-scroll logs
  useEffect(() => {
    if (isExpanded) {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeJob.logs, isExpanded, activeTab]);

  // Filter logs contextually
  const filteredLogs = useMemo(() => {
    const logs = activeJob.logs;
    if (activeTab === 'All') return logs;
    
    const mapping: Record<string, string> = {
      Compile: 'compile',
      Simulate: 'simulation',
      Synthesize: 'synthesis',
      Program: 'programming',
      System: 'system'
    };
    
    const targetTabId = mapping[activeTab];
    return logs.filter(l => l.tabId === targetTabId);
  }, [activeJob.logs, activeTab]);

  const clearLogs = () => {
    setActiveJob(prev => ({
      ...prev,
      logs: []
    }));
  };

  const copyLogs = () => {
    const text = filteredLogs.map(l => `[${new Date(l.timestamp).toLocaleTimeString()}] ${l.text}`).join('\n');
    navigator.clipboard.writeText(text);
  };

  // Helper to colorize lines
  const renderLogLine = (log: any, index: number) => {
    const time = new Date(log.timestamp).toLocaleTimeString();
    let textStyle = 'text-slate-300';
    if (log.type === 'error') textStyle = 'text-rose-400 font-bold';
    else if (log.type === 'warning') textStyle = 'text-amber-400';
    else if (log.type === 'success') textStyle = 'text-emerald-400 font-bold';
    else if (log.type === 'info' && log.text.includes('Starting')) textStyle = 'text-cyan-400 font-semibold';

    return (
      <div key={index} className="flex gap-2.5 mb-1 leading-relaxed hover:bg-[#1a2335]/25 py-0.5 rounded px-1 transition-colors">
        <span className="text-slate-600 font-mono text-[9px] select-none shrink-0">[{time}]</span>
        <span className={`${textStyle} font-mono text-[9.5px]`}>{log.text}</span>
      </div>
    );
  };

  return (
    <div 
      className="flex flex-col bg-[#121826] border-t border-[#1f2937]/50 shrink-0 font-sans z-10 transition-all duration-200" 
      style={{ height: isExpanded ? '210px' : '36px' }}
    >
      {/* 1. Header Toolbar */}
      <div className="h-9 px-4 flex items-center justify-between border-b border-[#1f2937]/45 shrink-0 bg-[#0f1420] select-none">
        
        {/* Left Side: Tabs */}
        <div className="flex items-center gap-1.5 h-full">
          <div className="flex items-center gap-1 text-slate-500 font-bold uppercase tracking-wider text-[9px] mr-2">
            <Terminal size={11} className="text-slate-455" />
            <span>Console</span>
          </div>

          {(['All', 'Compile', 'Simulate', 'Synthesize', 'Program', 'System'] as const).map(tab => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`h-[26px] px-2.5 rounded-md text-[10px] font-semibold border-none cursor-pointer transition-colors ${
                  isActive 
                    ? 'bg-[#1a2335] text-white' 
                    : 'text-slate-500 hover:text-slate-350 hover:bg-[#1a2335]/30'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Right Side: Expansion & Controls */}
        <div className="flex items-center gap-2">
          {activeJob.status === 'running' && (
            <div className="flex items-center gap-1.5 mr-2">
              <Loader2 size={12} className="animate-spin text-blue-400" />
              <span className="text-[9px] font-mono text-blue-400 font-bold">{activeJob.stage} ({activeJob.progress}%)</span>
            </div>
          )}

          <button onClick={copyLogs} className="p-1 hover:bg-[#1a2335] rounded-md text-slate-500 hover:text-white bg-transparent border-none cursor-pointer text-[9.5px] font-bold flex items-center gap-1 transition-colors">
            <Copy size={11} /> Copy
          </button>
          <button onClick={clearLogs} className="p-1 hover:bg-[#1a2335] rounded-md text-slate-555 hover:text-white bg-transparent border-none cursor-pointer text-[9.5px] font-bold flex items-center gap-1 transition-colors">
            <Trash2 size={11} /> Clear
          </button>
          
          <div className="w-[1px] h-4 bg-[#1f2937]/50 mx-1" />

          <button 
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 hover:bg-[#1a2335] rounded-md text-slate-500 hover:text-white bg-transparent border-none cursor-pointer transition-colors"
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>

      </div>

      {/* 2. Dual Pane Log/Job Section */}
      {isExpanded && (
        <div className="flex-1 flex overflow-hidden min-h-0 bg-[#0b0f17]">
          
          {/* Logs scroll console */}
          <div className="flex-1 p-3 overflow-y-auto select-text scrollbar-thin selection:bg-blue-500/20 selection:text-blue-300">
            {filteredLogs.map((log, i) => renderLogLine(log, i))}
            {filteredLogs.length === 0 && (
              <div className="text-slate-650 italic text-[10px] font-mono pl-1">No console output.</div>
            )}
            <div ref={consoleEndRef} />
          </div>

          {/* Current Job Sidebar Card */}
          <div className="w-72 border-l border-[#1f2937]/45 bg-[#121826] p-3.5 flex flex-col justify-between shrink-0 select-none">
            <div className="flex flex-col gap-2.5">
              <span className="text-[8.5px] text-slate-500 font-extrabold uppercase tracking-widest pl-0.5">Current Job Details</span>
              
              <div className="bg-[#0b0f17]/45 border border-[#1f2937]/35 rounded-lg p-3 flex flex-col gap-2">
                <div className="flex justify-between items-center text-[10px]">
                  <span className="font-bold text-white">
                    {activeJob.stage === 'None' ? 'Idle' : activeJob.stage}
                  </span>
                  {activeJob.status === 'running' && <span className="text-blue-400 font-black animate-pulse font-mono text-[9px]">RUNNING</span>}
                  {activeJob.status === 'completed' && <span className="text-emerald-400 font-black font-mono text-[9px] flex items-center gap-0.5"><CheckCircle2 size={10} /> DONE</span>}
                  {activeJob.status === 'failed' && <span className="text-rose-400 font-black font-mono text-[9px] flex items-center gap-0.5"><XCircle size={10} /> FAILED</span>}
                  {activeJob.status === 'idle' && <span className="text-slate-600 font-black font-mono text-[9px]">READY</span>}
                </div>

                {/* Progress bar */}
                <div className="w-full bg-[#1b2335] h-1.5 rounded-full overflow-hidden border border-[#0b0f17]">
                  <div 
                    className={`h-full transition-all duration-300 ${
                      activeJob.status === 'failed' ? 'bg-rose-500' : 'bg-blue-500'
                    }`} 
                    style={{ width: `${activeJob.progress}%` }} 
                  />
                </div>

                {/* Telemetry info */}
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[9px] font-mono text-slate-500 border-t border-[#1f2937]/40 pt-2 mt-1">
                  <div>Programmer:</div>
                  <div className="text-slate-350 font-semibold text-right">FT2232 JTAG</div>
                  <div>Target Device:</div>
                  <div className="text-slate-350 font-semibold text-right">XC7A35T</div>
                  <div>Bitstream:</div>
                  <div className="text-slate-350 font-semibold text-right truncate">top.bit</div>
                  <div>Duration:</div>
                  <div className="text-slate-350 font-semibold text-right">00:00:04</div>
                </div>
              </div>
            </div>

            <button className="w-full py-1.5 rounded bg-[#0b0f17] border border-[#1f2937] hover:bg-[#1a2335]/40 text-[9.5px] font-bold text-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
              <span>View Generated Artifacts</span>
              <ExternalLink size={10} />
            </button>
          </div>

        </div>
      )}

    </div>
  );
};
export default JobMonitor;
