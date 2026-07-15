import React, { useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { normalizeBehavioralRTL, BehavioralModule } from '../../../core/tal/behavioralRtlParser';
import { Search, Cpu } from 'lucide-react';

export const RTLExplorer: React.FC = () => {
  const { project, selectedRTLModule, setSelectedRTLModule } = useFPGAContext();
  const [searchQuery, setSearchQuery] = useState('');

  // Load RTL modules ONLY from the generated build/BehavioralRTL.json artifact
  const parsedModules = useMemo(() => {
    const buildOutputs = ProjectManager.getInstance().getBuildOutputs();
    const rtlFile = buildOutputs.find(f => f.name === 'BehavioralRTL.json' || f.path.endsWith('BehavioralRTL.json'));
    
    if (!rtlFile || !rtlFile.content) {
      return [];
    }

    try {
      const parsed = JSON.parse(rtlFile.content);
      return normalizeBehavioralRTL(parsed);
    } catch (e) {
      console.error('[RTLExplorer] Error parsing BehavioralRTL.json:', e);
      return [];
    }
  }, [project]);

  // Filtered modules
  const filteredTreeModules = useMemo(() => {
    if (!searchQuery.trim()) return parsedModules;
    const q = searchQuery.toLowerCase();
    return parsedModules.filter(m => m.name.toLowerCase().includes(q));
  }, [parsedModules, searchQuery]);

  // Currently active module
  const activeModule = useMemo(() => {
    if (parsedModules.length === 0) return null;
    if (!selectedRTLModule) return parsedModules[0];
    return parsedModules.find(m => m.name === selectedRTLModule) || parsedModules[0];
  }, [parsedModules, selectedRTLModule]);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#161B22] text-slate-300 select-none">
      {/* Title / Header */}
      <div className="p-3 border-b border-[#30363D] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Cpu size={14} className="text-sky-400" />
          <span className="text-[10px] font-black tracking-wider uppercase text-slate-200">
            RTL Explorer
          </span>
        </div>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-[#30363D] bg-[#0d1117]/40 flex items-center shrink-0">
        <Search size={11} className="text-slate-500 mr-2 shrink-0" />
        <input 
          type="text"
          placeholder="Search Modules Tree..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full font-sans"
        />
      </div>

      {/* Modules List */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1 min-h-0">
        <div className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest px-2 mb-1.5">
          RTL Hierarchy Modules
        </div>
        
        {filteredTreeModules.length === 0 ? (
          <div className="text-[10px] text-slate-500 italic p-2 text-center">
            No modules found. Compile project to generate RTL.
          </div>
        ) : (
          filteredTreeModules.map((m) => {
            const isActive = activeModule?.name === m.name;
            return (
              <div 
                key={m.name}
                onClick={() => {
                  setSelectedRTLModule(m.name);
                }}
                className={`flex items-center gap-2 py-1.5 px-3 rounded cursor-pointer transition-colors text-[10px] font-mono ${isActive ? 'bg-sky-500/10 text-sky-400 font-bold border border-sky-500/30' : 'hover:bg-slate-800/20 text-slate-300 border border-transparent'}`}
              >
                <Cpu size={12} className={isActive ? 'text-sky-400' : 'text-slate-500'} />
                <span>{m.name}</span>
              </div>
            );
          })
        )}
      </div>

      {/* Netlist Stats */}
      {activeModule && (
        <div className="p-3 border-t border-[#30363D] bg-[#0d1117]/30 text-[9px] font-mono text-slate-400 shrink-0 space-y-1.5">
          <div className="text-[8px] font-bold text-slate-500 uppercase tracking-wider mb-2">Netlist Statistics ({activeModule.name})</div>
          <div className="flex justify-between"><span>Inputs:</span> <span className="text-slate-200 font-bold">{activeModule.ports.filter(p => p.direction === 'input').length}</span></div>
          <div className="flex justify-between"><span>Outputs:</span> <span className="text-slate-200 font-bold">{activeModule.ports.filter(p => p.direction === 'output').length}</span></div>
          <div className="flex justify-between"><span>Behavioral Blocks:</span> <span className="text-slate-200 font-bold">{activeModule.blocks.length}</span></div>
        </div>
      )}
    </div>
  );
};

export default RTLExplorer;
