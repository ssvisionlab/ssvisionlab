import React from 'react';
import { usePerspectiveStore, PerspectiveType } from '../../../core/state/usePerspectiveStore';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { Cpu, Zap, Activity, Bug, Layout, Code2, Monitor, ChevronRight } from 'lucide-react';

export const FPGAToolbar: React.FC = () => {
  const { activePerspective, setActivePerspective } = usePerspectiveStore();
  const {
    project,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
  } = useFPGAContext();

  const perspectives: { id: PerspectiveType; label: string; icon: React.ReactNode }[] = [
    { id: 'board',       label: 'Digital Twin',   icon: <Monitor size={14} /> },
    { id: 'hdl',         label: 'HDL Editor',     icon: <Code2 size={14} /> },
    { id: 'simulation',  label: 'Simulation',     icon: <Activity size={14} /> },
    { id: 'timing',      label: 'RTL / Timing',   icon: <Layout size={14} /> },
    { id: 'programming', label: 'Programmer',     icon: <Zap size={14} /> },
    { id: 'debug',       label: 'Hardware Debug', icon: <Bug size={14} /> },
  ];

  return (
    <div className="flex items-center justify-between h-[40px] px-4 bg-[#0d1117] border-b border-[#30363d] shrink-0 select-none">

      {/* Left: Project path breadcrumb + Execution Pipeline */}
      <div className="flex items-center gap-4">

        {/* Breadcrumb */}
        <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
          <span>projects</span>
          <ChevronRight size={10} />
          <span className="text-slate-400">{project?.name ?? 'untitled'}</span>
          <ChevronRight size={10} />
          {project?.activeFilePath && (
            <span className="text-slate-300">{project.activeFilePath.split('/').pop()}</span>
          )}
          {project?.activeFilePath && (
            <>
              <ChevronRight size={10} />
              <span className="text-cyan-500">module top</span>
            </>
          )}
        </div>

        <div className="h-4 w-[1px] bg-[#30363d]" />

        {/* Professional Execution Pipeline */}
        <div className="flex items-center bg-[#010409] border border-[#30363d] rounded-md overflow-hidden p-0.5">

          {(activePerspective === 'hdl' || activePerspective === 'simulation') && (
            <>
              <button onClick={handleCompile} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-cyan-400 rounded transition-colors cursor-pointer">
                <Cpu size={14} className="text-cyan-500" /> Compile
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button onClick={handleSimulate} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-emerald-400 rounded transition-colors cursor-pointer">
                <Activity size={14} className="text-emerald-500" /> Simulate
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button onClick={handleSynthesize} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-amber-400 rounded transition-colors cursor-pointer">
                <Layout size={14} className="text-amber-500" /> Analyze
              </button>
            </>
          )}

          {activePerspective === 'board' && (
            <>
              <button onClick={handleCompile} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-cyan-400 rounded transition-colors cursor-pointer">
                <Cpu size={14} className="text-cyan-500" /> Compile
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button onClick={handleProgram} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-rose-400 rounded transition-colors cursor-pointer">
                <Zap size={14} className="text-rose-500" /> Program
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-indigo-400 rounded transition-colors cursor-pointer">
                <Bug size={14} className="text-indigo-500" /> Debug
              </button>
            </>
          )}

          {activePerspective === 'timing' && (
            <>
              <button onClick={handleSynthesize} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-emerald-400 rounded transition-colors cursor-pointer">
                <Layout size={14} className="text-emerald-500" /> Synthesize
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button onClick={handlePlaceAndRoute} className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-amber-400 rounded transition-colors cursor-pointer">
                <Activity size={14} className="text-amber-500" /> Place & Route
              </button>
            </>
          )}

          {activePerspective === 'programming' && (
            <>
              <button onClick={handleProgram} className="flex items-center gap-1.5 px-3 py-1 text-xs font-black text-[#c9d1d9] hover:bg-rose-500/10 hover:text-rose-400 rounded transition-colors cursor-pointer">
                <Zap size={14} className="text-rose-500" /> Program Board
              </button>
              <ChevronRight size={12} className="text-[#484f58]" />
              <button className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-cyan-400 rounded transition-colors cursor-pointer">
                Verify
              </button>
            </>
          )}

          {activePerspective === 'debug' && (
            <button className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#c9d1d9] hover:bg-[#1f242d] hover:text-indigo-400 rounded transition-colors cursor-pointer">
              <Bug size={14} className="text-indigo-500" /> Connect Debugger
            </button>
          )}
        </div>
      </div>

      {/* Right: Perspective Switcher */}
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase font-bold tracking-widest text-[#8b949e] mr-2">Perspective</span>
        <div className="flex bg-[#010409] border border-[#30363d] rounded-md p-0.5">
          {perspectives.map(p => (
            <button
              key={p.id}
              onClick={() => setActivePerspective(p.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-all duration-200 ${
                activePerspective === p.id
                  ? 'bg-[#1f242d] text-white shadow-sm border border-[#30363d]'
                  : 'text-[#8b949e] hover:text-[#c9d1d9] hover:bg-[#161b22] border border-transparent'
              }`}
              title={p.label}
            >
              {p.icon}
              <span className="hidden xl:inline">{p.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
