import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Cpu, 
  Clock, 
  Database, 
  Layers, 
  Sliders,
  PenSquare,
  HelpCircle,
  FileCode
} from 'lucide-react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { apiClient } from '../../../core/api/ApiClient';

export const ProjectConfigSidebar: React.FC = () => {
  const { project, setProject, handleRename, appendLog } = useFPGAContext();
  const [board] = useState('basys3');
  const [topModule, setTopModule] = useState(project?.topModule || 'top');
  const [simulator, setSimulator] = useState('icarus');
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(project?.name || 'Untitled Project');

  useEffect(() => {
    if (project?.topModule) {
      setTopModule(project.topModule);
    }
  }, [project?.topModule]);

  const commitTopModule = async (newTop: string) => {
    const val = newTop.trim();
    if (!val || !project) return;
    try {
      await apiClient.put(`/api/v1/project/${project.id}/top`, { topModule: val });
      setProject(prev => {
        if (!prev) return prev;
        return { ...prev, topModule: val };
      });
      if (appendLog) {
        appendLog(`Successfully set top module to "${val}".`, 'success');
      }
    } catch (err: any) {
      console.error('Failed to set top module:', err);
    }
  };

  const getFpgaPart = (b: string) => {
    switch (b) {
      case 'arty': return 'XC7A35T-LCSG324-1';
      case 'nexys': return 'XC7A100T-CSG324-1';
      default: return 'XC7A35T-CPG236-1';
    }
  };

  const saveProjectName = () => {
    if (tempName.trim()) {
      handleRename(tempName.trim());
    }
    setIsEditingName(false);
  };

  return (
    <div className="flex flex-col h-full bg-[#161B22] border-[#30363D] text-[#c9d1d9] select-none font-sans overflow-y-auto scrollbar-thin">
      
      {/* Header */}
      <div className="p-4 border-b border-[#30363D] flex items-center gap-2.5 bg-[#0D1117]/40">
        <Settings className="text-indigo-400 shrink-0" size={16} />
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-200">
          Project Config
        </span>
      </div>

      <div className="p-4 flex flex-col gap-5">
        
        {/* Project Name Config Section */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest flex items-center gap-1">
            <PenSquare size={10} />
            <span>Project Identity</span>
          </label>
          
          {isEditingName ? (
            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="text"
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                onBlur={saveProjectName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveProjectName();
                  if (e.key === 'Escape') {
                    setTempName(project?.name || 'Untitled Project');
                    setIsEditingName(false);
                  }
                }}
                className="flex-1 bg-[#0D1117] border border-indigo-500/50 text-white rounded px-2 py-1 text-xs outline-none font-sans"
                autoFocus
              />
            </div>
          ) : (
            <div 
              onClick={() => {
                setTempName(project?.name || 'Untitled Project');
                setIsEditingName(true);
              }}
              className="flex items-center justify-between bg-[#0D1117]/60 border border-[#30363D] rounded-lg px-2.5 py-1.5 text-xs text-white hover:border-indigo-500/40 hover:bg-[#0D1117]/80 cursor-pointer transition-all duration-150"
            >
              <span className="truncate font-bold">{project?.name || 'Untitled Project'}</span>
              <PenSquare size={11} className="text-slate-500 shrink-0" />
            </div>
          )}
        </div>

        {/* Board Config Section */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest flex items-center gap-1">
            <Cpu size={10} />
            <span>Target Platform</span>
          </label>
          
          <div className="flex flex-col gap-1 mt-1">
            <div className="w-full bg-[#0D1117] border border-[#30363D] text-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-sans">
              Digilent Basys 3 (Active)
            </div>
          </div>

          <div className="bg-[#0D1117]/40 border border-[#30363D]/40 rounded-lg p-2.5 mt-1">
            <span className="text-[8px] font-bold text-slate-500 uppercase tracking-wider block">Part Identifier</span>
            <span className="text-[10px] font-mono font-bold text-indigo-400 mt-0.5 block">{getFpgaPart(board)}</span>
          </div>
        </div>

        {/* Synthesis Top Module */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest flex items-center gap-1">
            <FileCode size={10} />
            <span>Top-Level Entity</span>
          </label>
          <input
            type="text"
            value={topModule}
            onChange={(e) => setTopModule(e.target.value)}
            onBlur={() => commitTopModule(topModule)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitTopModule(topModule);
                e.currentTarget.blur();
              }
            }}
            className="w-full bg-[#0D1117] border border-[#30363D] text-slate-200 rounded-lg px-2.5 py-1.5 text-xs outline-none font-mono focus:border-indigo-500/50"
            placeholder="e.g. top"
          />
          <span className="text-[8.5px] text-slate-500 leading-normal">
            Synthesizer entry module containing ports matched with constraint ports.
          </span>
        </div>

        {/* Clock Constraint Section */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest flex items-center gap-1">
            <Clock size={10} />
            <span>Clock Constraints</span>
          </label>
          <div className="flex items-center gap-2 mt-1">
            <div className="flex-1 bg-[#0D1117] border border-[#30363D] text-slate-300 rounded-lg px-2.5 py-1.5 text-xs">
              100.00 MHz
            </div>
          </div>
        </div>

        {/* Advanced Toolchain Environment */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[9px] font-extrabold text-slate-500 uppercase tracking-widest flex items-center gap-1">
            <Sliders size={10} />
            <span>Toolchain Config</span>
          </label>
          
          <div className="space-y-2 mt-1.5">
            <div className="flex justify-between items-center bg-[#0D1117]/30 border border-[#30363D]/40 p-2 rounded-lg">
              <span className="text-[10px] text-slate-400">Simulator</span>
              <select
                value={simulator}
                onChange={(e) => setSimulator(e.target.value)}
                className="bg-transparent text-slate-300 text-[10px] outline-none cursor-pointer border-none font-bold text-right py-0 pr-1.5"
              >
                <option value="icarus">Icarus Verilog</option>
                <option value="verilator">Verilator C++</option>
              </select>
            </div>

            <div className="flex justify-between items-center bg-[#0D1117]/30 border border-[#30363D]/40 p-2 rounded-lg">
              <span className="text-[10px] text-slate-400">Synthesizer</span>
              <span className="text-[10px] font-bold text-slate-300">Yosys 0.38</span>
            </div>

            <div className="flex justify-between items-center bg-[#0D1117]/30 border border-[#30363D]/40 p-2 rounded-lg">
              <span className="text-[10px] text-slate-400">Place & Route</span>
              <span className="text-[10px] font-bold text-slate-300">nextpnr-xc7</span>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
