import React, { useState } from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { CheckCircle2, XCircle, Loader2, ChevronDown, ChevronUp, FileCode } from 'lucide-react';

export const JobMonitor: React.FC = () => {
  const { activeJob } = useFPGAContext();
  const [isExpanded, setIsExpanded] = useState(true);

  if (activeJob.status === 'idle') return null;

  return (
    <div className="flex flex-col bg-[#010409] border-t border-[#30363d] shrink-0 font-sans z-10 transition-all duration-300" style={{ height: isExpanded ? '250px' : '35px' }}>
      
      {/* Header bar */}
      <div 
        className="h-[35px] flex items-center justify-between px-3 cursor-pointer hover:bg-[#0d1117] transition-colors border-b border-[#30363d] shrink-0"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-3">
          {activeJob.status === 'running' && <Loader2 size={14} className="animate-spin text-sky-400" />}
          {activeJob.status === 'completed' && <CheckCircle2 size={14} className="text-emerald-500" />}
          {activeJob.status === 'failed' && <XCircle size={14} className="text-rose-500" />}
          
          <span className="text-xs font-bold text-[#c9d1d9] uppercase tracking-wide">
            {activeJob.stage} {activeJob.status}
          </span>

          <div className="w-64 h-1.5 bg-[#161b22] rounded-full overflow-hidden ml-4">
            <div 
              className={`h-full transition-all duration-300 ${activeJob.status === 'failed' ? 'bg-rose-500' : 'bg-sky-500'}`} 
              style={{ width: `${activeJob.progress}%` }} 
            />
          </div>
          <span className="text-[10px] text-[#8b949e] font-mono">{activeJob.progress}%</span>
        </div>

        <button className="p-1 text-[#8b949e] hover:text-white bg-transparent border-none">
          {isExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      </div>

      {/* Terminal Output */}
      {isExpanded && (
        <div className="flex-1 flex overflow-hidden">
          <div className="flex-1 p-3 bg-[#0d1117] overflow-y-auto font-mono text-[11px] leading-relaxed scrollbar-thin">
            {activeJob.logs.map((log, i) => (
              <div key={i} className="flex gap-3 mb-1">
                <span className="text-[#484f58] shrink-0">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                <span className={`
                  ${log.type === 'error' ? 'text-rose-400' : ''}
                  ${log.type === 'warning' ? 'text-amber-400' : ''}
                  ${log.type === 'success' ? 'text-emerald-400' : ''}
                  ${log.type === 'info' ? 'text-[#c9d1d9]' : ''}
                `}>
                  {log.text}
                </span>
              </div>
            ))}
            {activeJob.logs.length === 0 && (
              <div className="text-[#8b949e] italic">No output.</div>
            )}
          </div>
          
          {/* Artifacts Sidebar */}
          <div className="w-56 border-l border-[#30363d] bg-[#010409] flex flex-col">
            <div className="h-8 border-b border-[#30363d] flex items-center px-3 text-[10px] font-bold text-[#8b949e] uppercase tracking-wider">
              Generated Artifacts
            </div>
            <div className="p-2 flex flex-col gap-1">
               {/* Just mocking typical artifacts for now */}
               {activeJob.status === 'completed' && activeJob.stage === 'Compile' && (
                 <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#161b22] rounded cursor-pointer transition-colors">
                   <FileCode size={12} className="text-emerald-500" />
                   <span>compile.log</span>
                 </div>
               )}
               {activeJob.status === 'completed' && activeJob.stage === 'Simulation' && (
                 <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#161b22] rounded cursor-pointer transition-colors">
                   <FileCode size={12} className="text-amber-500" />
                   <span>dump.vcd</span>
                 </div>
               )}
               {activeJob.status === 'completed' && activeJob.stage === 'Synthesis' && (
                 <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#161b22] rounded cursor-pointer transition-colors">
                   <FileCode size={12} className="text-cyan-500" />
                   <span>netlist.json</span>
                 </div>
               )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
