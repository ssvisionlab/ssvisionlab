import React, { useMemo } from 'react';
import { 
  Cpu, 
  FileCode, 
  Settings, 
  Clock, 
  CheckCircle, 
  Play, 
  Network, 
  ChevronRight,
  Home,
  Workflow
} from 'lucide-react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useWorkbenchStore } from '../../../core/state/useWorkbenchStore';
import { TimingParser } from '../../../core/tal/timingParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';

export const FirstPageDashboard: React.FC = () => {
  const { 
    project, 
    handleCompile, 
    handleSimulate,
    handleSynthesize, 
    handlePlaceAndRoute,
    handleProgram,
    activeJob,
    handleRunRegression 
  } = useFPGAContext();
  const { setActivePerspective } = usePerspectiveStore();
  const { setActiveView } = useWorkbenchStore();

  const hdlFiles = Object.keys(project?.files || {}).filter(f => f.startsWith('hdl/'));
  const constraintFiles = Object.keys(project?.files || {}).filter(f => f.startsWith('constraints/'));

  const isSimulated = !!project?.files['waveforms/simulation.vcd'];
  const isSynthesized = !!project?.files['logs/synthesis.log'];
  const isProgrammed = !!project?.files['logs/pnr.log'];

  const handleAutoFullFlow = React.useCallback(async () => {
    try {
      // 1. Compile (navigates to HDL Editor page)
      const compileRes = await handleCompile(false);
      if (!compileRes || !compileRes.success) return;
      
      // Delay for a natural, visual step-by-step transition
      await new Promise(resolve => setTimeout(resolve, 1500));

      // 2. Simulation (navigates to Waveform Viewer page, run if testbenches are present)
      const model = ProjectManager.getInstance().getProjectModel();
      const hasTestbench = model && model.testbenches && model.testbenches.length > 0;
      if (hasTestbench) {
        const simRes = await handleSimulate(false);
        if (!simRes || !simRes.success) return;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      
      // 3. Synthesize (navigates to RTL Schematic page)
      const synthRes = await handleSynthesize(false);
      if (!synthRes || !synthRes.success) return;
      
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // 4. Place & Route (navigates to IO Pin Planner page)
      const pnrRes = await handlePlaceAndRoute(false);
      if (!pnrRes || !pnrRes.success) return;
      
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // 5. Program Twin (navigates to Digital Twin Board virtual simulation page)
      await handleProgram(false);
    } catch (err) {
      console.error('Auto Full Flow pipeline failed:', err);
    }
  }, [handleCompile, handleSimulate, handleSynthesize, handlePlaceAndRoute, handleProgram]);

  const wnsText = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    const timingFile = model ? model.reports.find(f => f.name.includes('timing') || f.name.endsWith('.rpt')) : null;
    if (timingFile && timingFile.content) {
      try {
        const parsed = TimingParser.parse(timingFile.content);
        return `${parsed.wns >= 0 ? '+' : ''}${parsed.wns.toFixed(3)} ns`;
      } catch (err) {
        console.warn('Failed to parse timing file on dashboard:', err);
      }
    }
    return 'N/A (Pending)';
  }, [project]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-6 text-slate-300 h-full scrollbar-thin select-none font-sans min-w-0">
      
      {/* 1. Header Hero section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800/80 pb-5 mb-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 bg-indigo-500/10 text-indigo-400 border border-indigo-500/25 rounded font-mono text-[9px] font-black uppercase tracking-wider">
              Artix-7 FPGA
            </span>
            <span className="text-[11px] text-slate-500 font-mono font-bold">
              Device: XC7A35T-CPG236-1
            </span>
          </div>
          <h1 className="text-xl font-black text-white flex items-center gap-2.5 mt-1.5 tracking-tight">
            <Cpu className="text-indigo-400" size={20} />
            {project?.name || 'basys3_demo_project'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed max-w-2xl mt-1 font-sans">
            Welcome to SSVisionLab virtual design environment. This dashboard provides a consolidated overview of target device resources, active HDL modules, physical pin mappings, and synthesizer pipeline status.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3 shrink-0 mt-2 md:mt-0">
          <button
            onClick={() => {
              setActiveView('entry');
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0c101b]/80 hover:bg-slate-800/80 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700/80 text-[11px] font-extrabold uppercase tracking-widest font-sans transition-all cursor-pointer shadow-md shadow-black/30 hover:scale-[1.01] active:scale-[0.99]"
            title="Return to starting project entry page"
          >
            <Home size={13} className="text-slate-400" />
            <span>Projects Hub</span>
          </button>

          <button
            onClick={handleAutoFullFlow}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 border border-indigo-500/25 hover:border-indigo-500/40 text-[11px] font-extrabold uppercase tracking-widest font-sans transition-all cursor-pointer shadow-md shadow-indigo-500/5 hover:scale-[1.01] active:scale-[0.99] ${
              activeJob.status === 'running' ? 'animate-pulse' : ''
            }`}
            title="Execute entire compiler and synthesizer toolchain pipeline sequentially"
          >
            <Workflow size={13} className={activeJob.status === 'running' ? 'animate-spin text-indigo-300' : 'text-indigo-400'} />
            <span>Auto Full Flow</span>
          </button>
        </div>
      </div>

      {/* 2. Top-level quick KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex items-center gap-3.5 hover:border-slate-700/60 transition-colors">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
            <FileCode size={20} />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-sans">HDL Sources</span>
            <span className="text-lg font-black text-white font-mono mt-0.5">{hdlFiles.length} Modules</span>
          </div>
        </div>

        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex items-center gap-3.5 hover:border-slate-700/60 transition-colors">
          <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
            <Settings size={20} />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-sans">Physical XDC</span>
            <span className="text-lg font-black text-white font-mono mt-0.5">{constraintFiles.length} Files</span>
          </div>
        </div>

        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex items-center gap-3.5 hover:border-slate-700/60 transition-colors">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <CheckCircle size={20} />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-sans">Clock Margins</span>
            <span className="text-lg font-black text-emerald-400 font-mono mt-0.5">
              {wnsText}
            </span>
          </div>
        </div>

        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex items-center gap-3.5 hover:border-slate-700/60 transition-colors">
          <div className="w-10 h-10 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
            <Clock size={20} />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-sans">Frequency Target</span>
            <span className="text-lg font-black text-white font-mono mt-0.5">100.00 MHz</span>
          </div>
        </div>
      </div>

      {/* 3. Compilation Pipeline status flowchart */}
      <div className="bg-[#111622]/40 border border-slate-800/60 rounded-xl p-4 mb-6">
        <h3 className="text-xs font-black text-slate-200 uppercase tracking-wider mb-4 flex items-center gap-1.5 border-b border-slate-800/60 pb-2">
          <Network size={14} className="text-indigo-400" />
          EDA Technology Compilation Flow
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 px-2">
          
          <div className="bg-[#0c101b] border border-slate-800 p-3.5 rounded-lg flex items-center justify-between hover:border-indigo-500/30 transition-colors cursor-pointer" onClick={() => setActivePerspective('hdl')}>
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-indigo-500/10 text-indigo-400 text-xs font-bold flex items-center justify-center font-mono shrink-0">01</span>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-white leading-none truncate">RTL Editor</span>
                <span className="text-[9px] text-slate-500 mt-1 font-mono truncate">HDL source studio</span>
              </div>
            </div>
            <span className={`text-[10px] font-black shrink-0 ml-2 ${hdlFiles.length > 0 ? "text-emerald-400" : "text-amber-500"}`}>
              {hdlFiles.length > 0 ? "✔ READY" : "● NO SOURCES"}
            </span>
          </div>

          <div className="bg-[#0c101b] border border-slate-800 p-3.5 rounded-lg flex items-center justify-between hover:border-teal-500/30 transition-colors cursor-pointer" onClick={() => setActivePerspective('simulation')}>
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-teal-500/10 text-teal-400 text-xs font-bold flex items-center justify-center font-mono shrink-0">02</span>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-white leading-none truncate">Simulation Waves</span>
                <span className="text-[9px] text-slate-550 mt-1 font-mono truncate">Icarus simulator</span>
              </div>
            </div>
            <span className={`text-[10px] font-black shrink-0 ml-2 ${isSimulated ? "text-teal-400" : "text-slate-500"}`}>
              {isSimulated ? "✔ VERIFIED" : "● PENDING"}
            </span>
          </div>

          <div className="bg-[#0c101b] border border-slate-800 p-3.5 rounded-lg flex items-center justify-between hover:border-purple-500/30 transition-colors cursor-pointer" onClick={() => setActivePerspective('schematic')}>
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-purple-500/10 text-purple-400 text-xs font-bold flex items-center justify-center font-mono shrink-0">03</span>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-white leading-none truncate">RTL Schematic</span>
                <span className="text-[9px] text-slate-550 mt-1 font-mono truncate">Yosys logic viewer</span>
              </div>
            </div>
            <span className={`text-[10px] font-black shrink-0 ml-2 ${isSynthesized ? "text-purple-400" : "text-slate-500"}`}>
              {isSynthesized ? "✔ MAPPED" : "● PENDING"}
            </span>
          </div>

          <div className="bg-[#0c101b] border border-slate-800 p-3.5 rounded-lg flex items-center justify-between hover:border-cyan-500/30 transition-colors cursor-pointer" onClick={() => setActivePerspective('programming')}>
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-cyan-500/10 text-cyan-400 text-xs font-bold flex items-center justify-center font-mono shrink-0">04</span>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-white leading-none truncate">Flash & JTAG</span>
                <span className="text-[9px] text-slate-550 mt-1 font-mono truncate">Bitstream config</span>
              </div>
            </div>
            <span className={`text-[10px] font-black shrink-0 ml-2 ${isProgrammed ? "text-indigo-400 animate-pulse" : "text-slate-500"}`}>
              {isProgrammed ? "✔ READY" : "● STANDBY"}
            </span>
          </div>

        </div>
      </div>

    </div>
  );
};
