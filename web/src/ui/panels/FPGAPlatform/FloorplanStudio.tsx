import React, { useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { 
  Layers,
  Cpu,
  Hash,
  GitMerge,
  Maximize2,
  GitBranch,
  Terminal,
  Activity,
  FileCode
} from 'lucide-react';

export const FloorplanStudio: React.FC = () => {
  const { project } = useFPGAContext();
  
  // 1. Parse netlist.json safely if it exists in project outputs
  const netlistData = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    const netlistFile = model?.buildOutputs.find(f => f.name === 'netlist.json');
    if (!netlistFile || !netlistFile.content) return null;
    try {
      return JSON.parse(netlistFile.content);
    } catch {
      return null;
    }
  }, [project]);

  // 2. Compute truthful statistics derived strictly from compilation artifacts
  const stats = useMemo(() => {
    if (!netlistData) {
      return {
        gateCount: 'Pending',
        moduleCount: 'Pending',
        inputCount: 'Pending',
        outputCount: 'Pending',
        wireCount: 'Pending',
        registerCount: 'Pending',
        hierarchyDepth: 'Pending'
      };
    }

    const cells = netlistData.cells || [];
    const ports = netlistData.ports || [];
    const wires = netlistData.wires || [];

    const gateTypes = ['AND', 'OR', 'XOR', 'NOT', 'BUF', 'MUX', 'NAND', 'NOR', 'XNOR'];
    const gateCount = cells.filter((c: any) => gateTypes.includes(c.type?.toUpperCase())).length;

    const registerCount = cells.filter((c: any) => 
      ['FDRE', 'DFF', 'FDSE', 'FDCE'].includes(c.type?.toUpperCase()) || 
      c.type?.toLowerCase().includes('flipflop') || 
      c.type?.toLowerCase().includes('register') ||
      c.type?.toLowerCase().includes('dff')
    ).length;

    const inputCount = ports.filter((p: any) => p.direction === 'input').reduce((sum: number, p: any) => sum + (p.width || 1), 0);
    const outputCount = ports.filter((p: any) => p.direction === 'output').reduce((sum: number, p: any) => sum + (p.width || 1), 0);
    const wireCount = wires.reduce((sum: number, w: any) => sum + (w.width || 1), 0);

    const model = ProjectManager.getInstance().getProjectModel();
    const moduleCount = model?.modules?.length || 1;

    // Hierarchy depth estimation
    let hierarchyDepth = 1;
    if (model && model.modules && model.modules.length > 0) {
      const moduleMap = new Map(model.modules.map(m => [m.name, m]));
      const memo = new Map<string, number>();
      
      const getDepth = (modName: string): number => {
        if (memo.has(modName)) return memo.get(modName)!;
        const mod = moduleMap.get(modName);
        if (!mod || mod.instances.length === 0) return 1;
        let maxSubDepth = 0;
        for (const inst of mod.instances) {
          maxSubDepth = Math.max(maxSubDepth, getDepth(inst.moduleType));
        }
        const d = 1 + maxSubDepth;
        memo.set(modName, d);
        return d;
      };

      try {
        hierarchyDepth = getDepth(model.topModule || model.modules[0].name);
      } catch {
        hierarchyDepth = 1;
      }
    }

    return {
      gateCount,
      moduleCount,
      inputCount,
      outputCount,
      wireCount,
      registerCount,
      hierarchyDepth
    };
  }, [netlistData, project]);

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-350 p-6 h-full overflow-y-auto select-none border border-slate-800 rounded-lg font-sans">
      
      {/* Header */}
      <div className="flex justify-between items-start border-b border-slate-800/80 pb-5 mb-6">
        <div>
          <h1 className="text-lg font-black text-white flex items-center gap-2.5 tracking-tight">
            <Layers className="text-sky-400" size={18} />
            Physical Floorplan & Placement Studio
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed max-w-2xl mt-1">
            Analyze physical placement configurations, routing bounds, and netlist metrics derived from compiling synthesis artifacts.
          </p>
        </div>
      </div>

      {/* Warning/Status Banner */}
      <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-4 mb-6 flex items-start gap-3">
        <Maximize2 className="text-amber-500 mt-0.5 shrink-0" size={18} />
        <div>
          <h4 className="text-sm font-black text-white uppercase tracking-wider font-mono">No placement information available.</h4>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            The physical placing and routing (PnR) phases have not been executed on the virtual board. 
            Detailed coordinate layouts are currently unavailable. Synthesis structural statistics are displayed below.
          </p>
        </div>
      </div>

      {/* Grid of Netlist Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        
        {/* Gate Count */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Gate Count</span>
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <Cpu size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.gateCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">Combinational primitive logic gates</p>
          </div>
        </div>

        {/* Module Count */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Module Count</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <FileCode size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.moduleCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">HDL design modules defined</p>
          </div>
        </div>

        {/* Input Ports */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Input Count</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Terminal size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.inputCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">Total hardware input pins</p>
          </div>
        </div>

        {/* Output Ports */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Output Count</span>
            <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <Activity size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.outputCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">Total hardware output pins</p>
          </div>
        </div>

        {/* Wire Count */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Wire Count</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <GitMerge size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.wireCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">Interconnecting signal networks</p>
          </div>
        </div>

        {/* Register Count */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Register Count</span>
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Hash size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.registerCount}</span>
            <p className="text-[10px] text-slate-450 mt-1">Sequential flip-flop cells</p>
          </div>
        </div>

        {/* Hierarchy Depth */}
        <div className="bg-[#111622]/60 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between hover:border-slate-700/60 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Hierarchy Depth</span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <GitBranch size={16} />
            </div>
          </div>
          <div>
            <span className="text-2xl font-black text-white font-mono">{stats.hierarchyDepth}</span>
            <p className="text-[10px] text-slate-450 mt-1">Max nested submodule level</p>
          </div>
        </div>

      </div>
    </div>
  );
};

export default FloorplanStudio;
