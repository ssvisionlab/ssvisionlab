import React, { useMemo, useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
import { ConstraintParser } from '../../../core/tal/constraintParser';
import { RTLParser } from '../../../core/tal/rtlParser';
import { 
  Cpu, 
  Eye, 
  Database,
  ArrowRight,
  Code2,
  GitFork,
  Activity,
  Search
} from 'lucide-react';

export const FPGASignalInspector: React.FC = () => {
  const { selectedSignal, setSelectedSignal, project } = useFPGAContext();
  const { setActiveCanvasView, setActivePerspective } = usePerspectiveStore();
  const { inputs, outputs } = useSimulationStore();
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Parse active ports from top verilog file
  const activePorts = useMemo(() => {
    if (!project) return [];
    const topFile = Object.values(project.files).find(f => f.path.endsWith('top.v') || f.name === 'top.v');
    if (!topFile) return [];
    try {
      const parsed = RTLParser.parse(topFile.content);
      if (parsed && parsed[0]) {
        return parsed[0].ports;
      }
    } catch (e) {
      console.warn('[SignalInspector] Failed to parse top.v ports', e);
    }
    return [];
  }, [project]);

  // Expand ports into individual bits for live monitoring
  const expandedSignals = useMemo(() => {
    const list: { name: string; direction: 'input' | 'output'; value: number }[] = [];
    activePorts.forEach(port => {
      if (port.size > 1) {
        for (let i = 0; i < port.size; i++) {
          const bitName = `${port.name}[${i}]`;
          const map = port.direction === 'input' ? inputs : outputs;
          list.push({
            name: bitName,
            direction: port.direction === 'input' ? 'input' : 'output',
            value: map[bitName] ?? 0
          });
        }
      } else {
        const map = port.direction === 'input' ? inputs : outputs;
        list.push({
          name: port.name,
          direction: port.direction === 'input' ? 'input' : 'output',
          value: map[port.name] ?? 0
        });
      }
    });
    return list;
  }, [activePorts, inputs, outputs]);

  // Filter signal list by query
  const filteredSignals = useMemo(() => {
    if (!searchQuery.trim()) return expandedSignals;
    const q = searchQuery.toLowerCase();
    return expandedSignals.filter(s => s.name.toLowerCase().includes(q));
  }, [expandedSignals, searchQuery]);

  // 2. Parse active constraints from XDC file
  const constraints = useMemo(() => {
    if (!project) return [];
    const xdcFile = Object.values(project.files).find(f => f.name.endsWith('.xdc') || f.path.endsWith('.xdc'));
    if (!xdcFile) return [];
    try {
      return ConstraintParser.parse(xdcFile.content);
    } catch {
      return [];
    }
  }, [project]);

  // Resolve properties for selected signal
  const signalDetails = useMemo(() => {
    if (!selectedSignal || !project) return null;
    
    // Check direction
    const cleanName = selectedSignal.split('[')[0];
    const port = activePorts.find(p => p.name.toLowerCase() === cleanName.toLowerCase());
    const direction = port ? (port.direction === 'input' ? 'Input' : 'Output') : 'Internal';

    // Find mapped physical pin
    const match = constraints.find(c => c.portName.toLowerCase() === selectedSignal.toLowerCase());
    const fpgaPin = match ? match.packagePin : 'Unassigned';
    const ioStd = match ? match.ioStandard : 'LVCMOS33';

    // Get current value
    const valMap = direction === 'Input' ? inputs : outputs;
    const currentVal = valMap[selectedSignal] ?? 0;

    // Derived properties
    const mappedTo = selectedSignal.toUpperCase().startsWith('SW') 
      ? selectedSignal.toUpperCase() 
      : selectedSignal.toUpperCase().startsWith('LED') 
        ? selectedSignal.toUpperCase().replace('LED', 'LD') 
        : selectedSignal.toUpperCase().startsWith('CLK')
          ? 'CLK100'
          : 'GND';

    return {
      name: selectedSignal,
      direction,
      mappedTo,
      fpgaPin,
      ioStd,
      bank: fpgaPin.startsWith('P') ? '34' : '14',
      value: currentVal,
      source: direction === 'Input' ? 'external_port' : `top/${cleanName}_reg/Q`
    };
  }, [selectedSignal, activePorts, constraints, inputs, outputs, project]);

  const handleJump = (studio: string) => {
    const viewMap: Record<string, { view: string; perspective: any }> = {
      hdl: { view: 'monaco', perspective: 'hdl' },
      rtl: { view: 'rtl_viewer', perspective: 'timing' },
      sim: { view: 'waveform', perspective: 'simulation' },
    };
    const target = viewMap[studio];
    if (target) {
      setActiveCanvasView(target.view);
      setActivePerspective(target.perspective);
    }
  };

  return (
    <div className="w-80 border-l border-[#1f2937]/40 bg-[#121826] flex flex-col shrink-0 h-full overflow-hidden text-slate-350">
      
      {/* 1. SIGNAL INSPECTOR */}
      <div className="border-b border-[#1f2937]/50 flex flex-col shrink-0">
        <div className="h-10 bg-[#0f1420] border-b border-[#1f2937]/40 flex items-center px-4 justify-between text-[10.5px] font-bold text-slate-400 uppercase tracking-wider select-none">
          <span className="flex items-center gap-1.5"><Eye size={12} className="text-blue-400" /> Signal Inspector</span>
        </div>
        
        {signalDetails ? (
          <div className="p-4 flex flex-col gap-3">
            <div className="flex justify-between items-center pb-2 border-b border-[#1f2937]/35">
              <span className="text-[11px] font-mono font-bold text-white select-all">{signalDetails.name}</span>
              <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${
                signalDetails.direction === 'Input' 
                  ? 'bg-blue-500/10 text-blue-400 border-blue-500/10' 
                  : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/10'
              }`}>{signalDetails.direction}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
              <div className="bg-[#0b0f17]/40 p-2 border border-[#1f2937]/20 rounded">
                <span className="text-slate-500 block text-[8px] uppercase font-bold tracking-wider">Mapped To</span>
                <span className="text-slate-300 font-semibold mt-0.5 block">{signalDetails.mappedTo}</span>
              </div>
              <div className="bg-[#0b0f17]/40 p-2 border border-[#1f2937]/20 rounded">
                <span className="text-slate-500 block text-[8px] uppercase font-bold tracking-wider">FPGA Pin</span>
                <span className="text-slate-300 font-semibold mt-0.5 block">{signalDetails.fpgaPin}</span>
              </div>
              <div className="bg-[#0b0f17]/40 p-2 border border-[#1f2937]/20 rounded">
                <span className="text-slate-500 block text-[8px] uppercase font-bold tracking-wider">I/O Standard</span>
                <span className="text-slate-300 font-semibold mt-0.5 block">{signalDetails.ioStd}</span>
              </div>
              <div className="bg-[#0b0f17]/40 p-2 border border-[#1f2937]/20 rounded">
                <span className="text-slate-500 block text-[8px] uppercase font-bold tracking-wider">Bank / Volt</span>
                <span className="text-slate-300 font-semibold mt-0.5 block">Bank {signalDetails.bank}</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/45 border border-[#1f2937]/20 rounded p-2.5 flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-500 font-bold uppercase tracking-wider text-[8px]">Current Value</span>
              <div className="flex items-center gap-1.5">
                <div className={`w-1.5 h-1.5 rounded-full ${signalDetails.value === 1 ? 'bg-emerald-500 shadow-[0_0_4px_#10b981]' : 'bg-slate-700'}`} />
                <span className={signalDetails.value === 1 ? 'text-emerald-400 font-bold' : 'text-slate-400'}>{signalDetails.value}</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/25 border border-[#1f2937]/15 rounded p-2 text-[9px] font-mono text-slate-500 select-all truncate">
              Source: <span className="text-slate-400 font-semibold">{signalDetails.source}</span>
            </div>

            {/* Quick jump navigation */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-[#1f2937]/30">
              <button onClick={() => handleJump('hdl')} className="flex items-center justify-between w-full p-2 bg-[#0b0f17]/30 hover:bg-[#0b0f17]/60 rounded text-[9.5px] font-bold text-slate-300 border border-[#1f2937]/25 transition-colors cursor-pointer">
                <span className="flex items-center gap-1.5"><Code2 size={11} className="text-blue-400" /> Go to HDL Source</span>
                <ArrowRight size={10} className="text-slate-500" />
              </button>
              <button onClick={() => handleJump('rtl')} className="flex items-center justify-between w-full p-2 bg-[#0b0f17]/30 hover:bg-[#0b0f17]/60 rounded text-[9.5px] font-bold text-slate-300 border border-[#1f2937]/25 transition-colors cursor-pointer">
                <span className="flex items-center gap-1.5"><GitFork size={11} className="text-cyan-400" /> Go to RTL Schematic</span>
                <ArrowRight size={10} className="text-slate-500" />
              </button>
              <button onClick={() => handleJump('sim')} className="flex items-center justify-between w-full p-2 bg-[#0b0f17]/30 hover:bg-[#0b0f17]/60 rounded text-[9.5px] font-bold text-slate-300 border border-[#1f2937]/25 transition-colors cursor-pointer">
                <span className="flex items-center gap-1.5"><Activity size={11} className="text-emerald-400" /> Go to Simulation</span>
                <ArrowRight size={10} className="text-slate-500" />
              </button>
            </div>

          </div>
        ) : (
          <div className="p-8 text-center text-slate-500 flex flex-col items-center justify-center select-none">
            <Cpu size={24} className="text-slate-700 mb-2.5" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-455">No Signal Selected</span>
            <span className="text-[9px] text-slate-650 mt-1 max-w-[200px]">Click a switch, LED, pin, or schematic node to view properties.</span>
          </div>
        )}
      </div>

      {/* 2. LIVE SIGNALS MONITOR */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-10 bg-[#0f1420] border-b border-[#1f2937]/40 flex items-center px-4 justify-between text-[10.5px] font-bold text-slate-400 uppercase tracking-wider shrink-0 select-none">
          <span className="flex items-center gap-1.5"><Database size={12} className="text-emerald-400" /> Live Signals</span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-950/60 border border-[#1f2937]/40 text-slate-500 font-extrabold">{expandedSignals.length} Probes</span>
        </div>

        {/* Search */}
        <div className="p-2 border-b border-[#1f2937]/35 bg-[#0b0f17]/20 flex items-center shrink-0">
          <Search size={11} className="text-slate-600 mr-2 ml-1" />
          <input 
            type="text"
            placeholder="Search signals..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-[9.5px] text-slate-300 w-full font-sans"
          />
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1 scrollbar-thin">
          {filteredSignals.map(s => {
            const isSelected = selectedSignal === s.name;
            return (
              <div 
                key={s.name}
                onClick={() => setSelectedSignal(s.name)}
                className={`flex items-center justify-between py-1.5 px-2.5 rounded border font-mono text-[9.5px] cursor-pointer transition-all ${
                  isSelected 
                    ? 'bg-blue-500/10 border-blue-500/35 text-white font-bold' 
                    : 'hover:bg-[#1a2335]/30 border-transparent hover:border-[#1f2937]/30 text-slate-400'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className={`w-1 h-1 rounded-full ${s.direction === 'input' ? 'bg-blue-400' : 'bg-indigo-400'}`} />
                  <span className="truncate max-w-[170px]">{s.name}</span>
                </div>
                
                <span className={`font-black ${
                  s.value === 1 ? 'text-emerald-400' : 'text-slate-550'
                }`}>{s.value}</span>
              </div>
            );
          })}

          {filteredSignals.length === 0 && (
            <div className="text-[9.5px] text-slate-600 italic text-center p-4">No signals found.</div>
          )}
        </div>
      </div>

    </div>
  );
};
export default FPGASignalInspector;
