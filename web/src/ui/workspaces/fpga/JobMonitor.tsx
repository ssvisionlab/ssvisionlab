import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { 
  ChevronDown, 
  ChevronUp, 
  Terminal, 
  CheckCircle2, 
  XCircle, 
  Loader2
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

  // Helper to colorize lines matching mockup
  const renderLogLine = (log: any, index: number) => {
    const time = new Date(log.timestamp).toLocaleTimeString();
    let textStyle = 'text-slate-350';
    let stageLabel = '';
    let stageColor = 'text-slate-500';

    if (log.tabId === 'compile') {
      stageLabel = '[Compile]';
      stageColor = log.type === 'error' ? 'text-rose-500' : 'text-emerald-500';
    } else if (log.tabId === 'simulation') {
      stageLabel = '[Simulate]';
      stageColor = 'text-emerald-500';
    } else if (log.tabId === 'synthesis') {
      stageLabel = '[Synthesize]';
      stageColor = 'text-emerald-500';
    } else if (log.tabId === 'programming') {
      stageLabel = '[Program]';
      stageColor = 'text-indigo-400';
    }

    if (log.type === 'error') textStyle = 'text-rose-400 font-bold';
    else if (log.type === 'warning') textStyle = 'text-amber-400';
    else if (log.type === 'success') textStyle = 'text-emerald-400';

    return (
      <div key={index} className="flex gap-2 mb-0.5 py-0.5 rounded px-1 font-mono text-[9.5px]">
        <span className="text-slate-600 select-none shrink-0">{time}</span>
        {stageLabel && <span className={`${stageColor} font-bold shrink-0`}>{stageLabel}</span>}
        <span className={`${textStyle} flex-1`}>{log.text}</span>
      </div>
    );
  };

  return (
    <div 
      className="flex flex-col bg-[#07090e] border-t border-[#1f2937]/40 shrink-0 font-sans z-10 transition-all duration-200" 
      style={{ height: isExpanded ? '210px' : '36px' }}
    >
      {/* 1. Header Toolbar */}
      <div className="h-9 px-4 flex items-center justify-between border-b border-[#1f2937]/35 shrink-0 bg-[#0c0f16] select-none">
        
        {/* Left Side: Tabs */}
        <div className="flex items-center gap-1 h-full">
          <div className="flex items-center gap-1.5 text-slate-500 font-extrabold uppercase tracking-widest text-[9.5px] mr-3">
            <Terminal size={11} className="text-slate-500" />
            <span>Console</span>
          </div>

          {(['All', 'Compile', 'Simulate', 'Synthesize', 'Program', 'System'] as const).map(tab => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`h-[24px] px-2.5 rounded text-[10px] font-semibold border-none cursor-pointer transition-colors ${
                  isActive 
                    ? 'bg-[#1a2335]/70 text-white' 
                    : 'text-slate-500 hover:text-slate-350 hover:bg-slate-800/20'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Right Side: Clear & Expansion controls */}
        <div className="flex items-center gap-2">
          {activeJob.status === 'running' && (
            <div className="flex items-center gap-1.5 mr-2">
              <Loader2 size={11} className="animate-spin text-indigo-400" />
              <span className="text-[9px] font-mono text-indigo-400 font-bold">{activeJob.stage} ({activeJob.progress}%)</span>
            </div>
          )}

          <button onClick={clearLogs} className="h-[22px] px-2 bg-transparent hover:bg-slate-800/40 border border-slate-800 rounded text-[9.5px] font-bold text-slate-450 hover:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors">
            Clear
          </button>
          
          <div className="w-[1px] h-3 bg-slate-800 mx-1" />

          <button 
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 hover:bg-slate-800/45 rounded text-slate-500 hover:text-slate-200 bg-transparent border-none cursor-pointer transition-colors"
          >
            {isExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>

      </div>

      {/* 2. Dual Pane Log/Job Section */}
      {isExpanded && (
        <div className="flex-1 flex overflow-hidden min-h-0 bg-[#07090e]">
          
          {/* Logs console */}
          <div className="flex-1 p-3 overflow-y-auto select-text scrollbar-thin bg-[#07090e]">
            {filteredLogs.map((log, i) => renderLogLine(log, i))}
            {filteredLogs.length === 0 && (
              <div className="text-slate-700 italic text-[9.5px] font-mono pl-1">No console output.</div>
            )}
            <div ref={consoleEndRef} />
          </div>

          {/* Current Job Sidebar Card matching mockup */}
          <div className="w-[250px] border-l border-[#1f2937]/45 bg-[#0c0f17] p-3 flex flex-col justify-between shrink-0 select-none">
            <div className="flex flex-col gap-2">
              <span className="text-[8.5px] text-slate-500 font-extrabold uppercase tracking-widest pl-0.5">Current Job</span>
              
              <div className="bg-[#07090e]/40 border border-[#1f2937]/35 rounded-md p-2.5 flex flex-col gap-2">
                <div className="flex justify-between items-center text-[10px]">
                  <span className="font-bold text-white leading-none">
                    {activeJob.stage === 'None' ? 'Program FPGA' : `${activeJob.stage} FPGA`}
                  </span>
                  {activeJob.status === 'running' && <span className="text-indigo-400 font-black animate-pulse font-mono text-[9px]">RUNNING</span>}
                  {activeJob.status === 'completed' || activeJob.status === 'idle' ? (
                    <span className="text-emerald-400 font-bold font-mono text-[9px] flex items-center gap-0.5"><CheckCircle2 size={10} /> Completed</span>
                  ) : (
                    <span className="text-rose-400 font-bold font-mono text-[9px] flex items-center gap-0.5"><XCircle size={10} /> Failed</span>
                  )}
                </div>

                {/* Progress bar */}
                <div className="w-full bg-[#1b2335]/50 h-1.5 rounded-full overflow-hidden border border-[#07090e] mt-0.5">
                  <div 
                    className="h-full transition-all duration-300 bg-indigo-500 shadow-[0_0_6px_#6366f1]" 
                    style={{ width: activeJob.status === 'idle' ? '100%' : `${activeJob.progress}%` }} 
                  />
                </div>

                {/* Telemetry info */}
                <div className="flex flex-col gap-1 text-[9px] font-mono text-slate-500 border-t border-[#1f2937]/30 pt-2 mt-1">
                  <div className="flex justify-between">
                    <span>Programmer</span>
                    <span className="text-slate-350 font-semibold">FT2232 USB-JTAG</span>
                  </div>
                  <div className="flex justify-between mt-0.5">
                    <span>Target Device</span>
                    <span className="text-slate-350 font-semibold">XC7A35T-1CPG236</span>
                  </div>
                  <div className="flex justify-between mt-0.5">
                    <span>Bitstream</span>
                    <span className="text-slate-350 font-semibold truncate max-w-[90px]">build_105.bit</span>
                  </div>
                  <div className="flex justify-between mt-0.5">
                    <span>Started</span>
                    <span className="text-slate-350 font-semibold">18:52:58</span>
                  </div>
                  <div className="flex justify-between mt-0.5">
                    <span>Duration</span>
                    <span className="text-slate-350 font-semibold">00:00:04</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button className="flex-1 py-1 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[9.5px] font-bold text-slate-300 rounded cursor-pointer transition-colors">
                View Logs
              </button>
              <button className="flex-1 py-1 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[9.5px] font-bold text-slate-300 rounded cursor-pointer transition-colors">
                Open Programmer
              </button>
            </div>
          </div>

        </div>
      )}

    </div>
  );
};
export default JobMonitor;
