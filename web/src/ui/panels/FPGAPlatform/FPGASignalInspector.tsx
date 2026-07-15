import React, { useMemo, useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
import { ConstraintParser } from '../../../core/tal/constraintParser';
import { RTLParser } from '../../../core/tal/rtlParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { 
  Cpu, 
  Eye, 
  Database,
  Search,
  ExternalLink,
  Plus
} from 'lucide-react';

export const FPGASignalInspector: React.FC = () => {
  const { selectedSignal, setSelectedSignal, project } = useFPGAContext();
  const { setActiveCanvasView, setActivePerspective } = usePerspectiveStore();
  const { inputs, outputs } = useSimulationStore();
  const [searchQuery, setSearchQuery] = useState('');

  // 1. Parse active ports from top verilog file via AuthoritativeProjectManager
  const activePorts = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    if (!model) return [];
    const topFile = model.hdlFiles.find(f => f.path.endsWith('top.v') || f.name === 'top.v');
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

  // Grouped signals list (buses are shown as single items, matching mockup)
  const groupedSignals = useMemo(() => {
    const list: { name: string; size: number; direction: 'input' | 'output'; value: string; isClock: boolean }[] = [];
    
    activePorts.forEach(port => {
      const isClock = port.name.toLowerCase().includes('clk');
      if (port.size > 1) {
        // Group bus values
        let binaryVal = '';
        for (let i = port.size - 1; i >= 0; i--) {
          const bitName = `${port.name}[${i}]`;
          const map = port.direction === 'input' ? inputs : outputs;
          binaryVal += (map[bitName] ?? 0).toString();
          
          // Format with underscores every 4 bits
          if (i > 0 && i % 4 === 0) {
            binaryVal += '_';
          }
        }
        list.push({
          name: `${port.name}[${port.size - 1}:0]`,
          size: port.size,
          direction: port.direction === 'input' ? 'input' : 'output',
          value: binaryVal,
          isClock
        });
      } else {
        const map = port.direction === 'input' ? inputs : outputs;
        list.push({
          name: port.name,
          size: 1,
          direction: port.direction === 'input' ? 'input' : 'output',
          value: (map[port.name] ?? 0).toString(),
          isClock
        });
      }
    });

    return list;
  }, [activePorts, inputs, outputs]);

  // Filter signals list by query
  const filteredSignals = useMemo(() => {
    if (!searchQuery.trim()) return groupedSignals;
    const q = searchQuery.toLowerCase();
    return groupedSignals.filter(s => s.name.toLowerCase().includes(q));
  }, [groupedSignals, searchQuery]);

  // 2. Parse active constraints from XDC file via AuthoritativeProjectManager
  const constraints = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    if (!model) return [];
    const xdcFile = model.constraints[0];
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

    // Resolve Board Element based on HDL Signal name
    let boardElement = 'N/A (Virtual Net)';
    let boardElementType = 'Internal Signal';
    const signalUpper = selectedSignal.toUpperCase();
    if (signalUpper.startsWith('SW')) {
      const idxMatch = selectedSignal.match(/\[(\d+)\]/);
      const idx = idxMatch ? idxMatch[1] : '0';
      boardElement = `SW${idx}`;
      boardElementType = `Slide Switch ${idx}`;
    } else if (signalUpper.startsWith('LED')) {
      const idxMatch = selectedSignal.match(/\[(\d+)\]/);
      const idx = idxMatch ? idxMatch[1] : '0';
      boardElement = `LD${idx}`;
      boardElementType = `Discrete LED ${idx}`;
    } else if (signalUpper.startsWith('BTN')) {
      const char = selectedSignal.charAt(3) || 'C';
      const btnMap: Record<string, string> = { 'C': 'Center', 'U': 'Up', 'L': 'Left', 'R': 'Right', 'D': 'Down' };
      boardElement = `BTN${char}`;
      boardElementType = `Push Button (${btnMap[char] || 'Unknown'})`;
    } else if (signalUpper.startsWith('SEG')) {
      const idxMatch = selectedSignal.match(/\[(\d+)\]/);
      const idx = idxMatch ? idxMatch[1] : '0';
      boardElement = `SEG_${idx}`;
      boardElementType = `7-Segment Cathode Segment ${idx}`;
    } else if (signalUpper.startsWith('AN')) {
      const idxMatch = selectedSignal.match(/\[(\d+)\]/);
      const idx = idxMatch ? idxMatch[1] : '0';
      boardElement = `AN_${idx}`;
      boardElementType = `7-Segment Anode Digit ${idx}`;
    } else if (signalUpper === 'DP') {
      boardElement = 'DP';
      boardElementType = '7-Segment Decimal Point';
    } else if (signalUpper === 'CLK') {
      boardElement = 'CLK100';
      boardElementType = '100MHz System Clock Oscillator';
    } else if (signalUpper === 'RST') {
      boardElement = 'SW0 (Reset)';
      boardElementType = 'System Reset Switch';
    }

    const hdlType = port ? (port.isReg ? 'reg' : 'wire') : 'wire';

    return {
      name: selectedSignal,
      direction,
      hdlType,
      boardElement,
      boardElementType,
      fpgaPin,
      ioStd,
      bank: fpgaPin.startsWith('P') || fpgaPin.startsWith('R') || fpgaPin.startsWith('T') || fpgaPin.startsWith('U') ? '14' : '34',
      value: currentVal,
      source: direction === 'Input' ? 'external_port' : `top/${cleanName}_reg/Q`
    };
  }, [selectedSignal, activePorts, constraints, inputs, outputs, project]);

  const handleJumpToSource = () => {
    setActiveCanvasView('monaco');
    setActivePerspective('hdl');
  };

  return (
    <div className="w-[240px] border-l border-[#1f2937]/50 bg-[#0c0f17] flex flex-col shrink-0 h-full overflow-hidden text-slate-350 select-none">
      
      {/* 1. SIGNAL INSPECTOR CARD */}
      <div className="border-b border-[#1f2937]/40 flex flex-col shrink-0 bg-[#0c0f17]">
        <div className="h-[40px] bg-[#0c0f17] border-b border-[#1f2937]/35 flex items-center px-4 justify-between text-[10px] font-extrabold text-slate-500 uppercase tracking-widest select-none">
          <span className="flex items-center gap-1.5"><Eye size={12} className="text-indigo-400" /> Signal Inspector</span>
        </div>
        
        {signalDetails ? (
          <div className="p-3.5 flex flex-col gap-3 font-sans max-h-[420px] overflow-y-auto scrollbar-none">
            
            <div className="flex flex-col gap-3 text-[10.5px]">
              {/* Category 1: Board Element */}
              <div className="border border-slate-800/60 rounded bg-slate-950/40 p-2">
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-indigo-400 mb-1.5 border-b border-slate-800/40 pb-0.5">
                  1. Board Element
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Component</span>
                  <span className="text-white font-mono font-bold">{signalDetails.boardElement}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Type</span>
                  <span className="text-slate-300 font-semibold">{signalDetails.boardElementType}</span>
                </div>
              </div>

              {/* Category 2: FPGA Pin Mapping */}
              <div className="border border-slate-800/60 rounded bg-slate-950/40 p-2">
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-teal-400 mb-1.5 border-b border-slate-800/40 pb-0.5">
                  2. Mapped FPGA Pin
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Package Pin</span>
                  <span className="text-teal-300 font-mono font-bold">Pin {signalDetails.fpgaPin}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">I/O Standard</span>
                  <span className="text-slate-300 font-mono font-semibold">{signalDetails.ioStd}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">I/O Bank</span>
                  <span className="text-slate-300 font-mono">Bank {signalDetails.bank}</span>
                </div>
              </div>

              {/* Category 3: HDL Signal */}
              <div className="border border-slate-800/60 rounded bg-slate-950/40 p-2">
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-amber-400 mb-1.5 border-b border-slate-800/40 pb-0.5">
                  3. Mapped HDL Signal
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Signal Name</span>
                  <span className="text-white font-mono font-bold select-all">{signalDetails.name}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">HDL Type</span>
                  <span className="text-slate-300 font-mono font-semibold">{signalDetails.hdlType}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Direction</span>
                  <span className="text-slate-300 font-semibold">{signalDetails.direction}</span>
                </div>
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-500">Current Value</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <div className={`w-1.5 h-1.5 rounded-full ${
                      signalDetails.value === 1 
                        ? 'bg-rose-500 shadow-[0_0_4px_#ef4444]' 
                        : 'bg-slate-700'
                    }`} />
                    <span className={signalDetails.value === 1 ? 'text-rose-400 font-bold' : 'text-slate-450'}>
                      {signalDetails.value}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Go to Source button matching mockup */}
            <button 
              onClick={handleJumpToSource} 
              className="w-full mt-1 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800/80 rounded text-[10px] font-bold text-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer animate-fade-in"
            >
              <ExternalLink size={11} />
              Go to Source
            </button>

          </div>
        ) : (
          <div className="p-8 text-center text-slate-650 flex flex-col items-center justify-center select-none">
            <Cpu size={20} className="text-slate-800 mb-2" />
            <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-550">No Signal Selected</span>
            <span className="text-[8.5px] text-slate-700 mt-1 max-w-[170px] leading-normal">
              Click a switch, LED, pin, or net node to inspect.
            </span>
          </div>
        )}
      </div>

      {/* 2. LIVE SIGNALS MONITOR */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-[40px] bg-[#0c0f17] border-b border-[#1f2937]/35 flex items-center px-4 justify-between text-[10px] font-extrabold text-slate-500 uppercase tracking-widest shrink-0 select-none">
          <span className="flex items-center gap-1.5"><Database size={11} className="text-indigo-400" /> Live Signals</span>
        </div>

        {/* Search Input */}
        <div className="p-2 border-b border-slate-900 bg-[#0a0c13]/30 flex items-center shrink-0">
          <Search size={11} className="text-slate-600 mr-2 ml-1" />
          <input 
            type="text"
            placeholder="Search signals..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-[9.5px] text-slate-400 w-full font-sans"
          />
        </div>

        {/* Signals List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5 scrollbar-thin">
          {filteredSignals.map(s => {
            const isSelected = selectedSignal === s.name.split('[')[0];
            return (
              <div 
                key={s.name}
                onClick={() => setSelectedSignal(s.name.split('[')[0])}
                className={`flex items-center justify-between py-1 px-2 rounded-md font-mono text-[10px] cursor-pointer transition-colors ${
                  isSelected 
                    ? 'bg-slate-800/40 text-white font-bold' 
                    : 'hover:bg-slate-900/40 text-slate-400'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-slate-600">♦</span>
                  <span className="truncate max-w-[130px]">{s.name}</span>
                </div>
                
                {s.isClock ? (
                  /* Mini clock sparkline waveform matching mockup */
                  <svg className="w-10 h-3 text-indigo-400 stroke-current stroke-2 fill-none mr-0.5" viewBox="0 0 40 12">
                    <path d="M0,10 L5,10 L5,2 L15,2 L15,10 L25,10 L25,2 L35,2 L35,10 L40,10" />
                  </svg>
                ) : (
                  <span className={`font-black ${
                    s.value.includes('1') ? 'text-indigo-400' : 'text-slate-600'
                  }`}>{s.value}</span>
                )}
              </div>
            );
          })}

          {filteredSignals.length === 0 && (
            <div className="text-[9.5px] text-slate-650 italic text-center p-4">No signals.</div>
          )}
        </div>

        {/* Add Probe Button matching mockup */}
        <div className="p-2 border-t border-slate-900 bg-[#0a0c13]/30 shrink-0">
          <button className="w-full py-1 bg-transparent hover:bg-slate-800/40 border border-slate-850 rounded text-[9.5px] text-slate-450 hover:text-slate-200 font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors">
            <Plus size={11} />
            Add Probe
          </button>
        </div>

      </div>

    </div>
  );
};
export default FPGASignalInspector;
