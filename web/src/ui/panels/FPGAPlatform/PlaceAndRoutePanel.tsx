import React, { useState } from 'react';
import { 
  Compass, 
  MapPin, 
  Cpu, 
  Info
} from 'lucide-react';

interface PlaceAndRoutePanelProps {
  isRouting: boolean;
  isRouted: boolean;
  onRunPNR: () => void;
  logs: string[];
  constraintsFile: string | null;
}

export const PlaceAndRoutePanel: React.FC<PlaceAndRoutePanelProps> = ({
  isRouting,
  isRouted,
  onRunPNR,
  logs: _logs,
  constraintsFile
}) => {
  const [activeTab, setActiveTab] = useState<'die' | 'timing'>('die');
  const [selectedCell, setSelectedCell] = useState<{ x: number, y: number, name: string } | null>(null);

  // Generate mock CLB grid representing the Artix-7 logic array (12 columns x 10 rows)
  const gridCols = 12;
  const gridRows = 10;
  
  const getPlacedCellName = (x: number, y: number) => {
    if (x === 2 && y === 3) return 'LUT4: clk_buf_inst (Clock Buffer)';
    if (x === 4 && y === 4) return 'LUT2: count_add_inst_0 (Adder LSB)';
    if (x === 4 && y === 5) return 'LUT3: count_add_inst_1';
    if (x === 5 && y === 4) return 'FDRE: count_reg_0 (Flip-Flop)';
    if (x === 5 && y === 5) return 'FDRE: count_reg_1 (Flip-Flop)';
    if (x === 7 && y === 2) return 'OBUF: led0_obuf (Output Buffer)';
    if (x === 7 && y === 3) return 'OBUF: led1_obuf (Output Buffer)';
    if (x === 1 && y === 5) return 'IBUF: sw0_ibuf (Input Buffer)';
    return null;
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-4 text-slate-300 h-full scrollbar-thin select-none">
      
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-3 mb-4">
        <div>
          <h2 className="text-base font-black text-white flex items-center gap-2 font-sans tracking-tight">
            <Compass className="text-purple-400 animate-spin-slow" size={16} />
            nextpnr Gate-Level Placement & Interconnect Routing
          </h2>
          <p className="text-[11px] text-slate-500 leading-relaxed max-w-lg mt-0.5 font-sans">
            Solve simulated physical annealing maps, arrange technology LUT cells inside silicon logic slices, and verify timing slack constraints.
          </p>
        </div>

        <button
          onClick={onRunPNR}
          disabled={isRouting}
          className={`px-3 py-1.5 rounded font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer shadow-md ${isRouting ? 'bg-slate-850 text-slate-555 border border-slate-800' : 'bg-purple-600 hover:bg-purple-500 text-white font-bold border-none'}`}
        >
          {isRouting ? 'Routing Interconnects...' : 'Run nextpnr Place & Route'}
        </button>
      </div>

      {/* State banner */}
      {!isRouted && !isRouting ? (
        <div className="p-6 rounded-lg bg-slate-900/40 border border-dashed border-slate-800/80 text-center flex flex-col items-center gap-2.5 py-12 mb-4">
          <MapPin size={28} className="text-slate-650 animate-bounce" />
          <h4 className="text-xs font-black text-slate-400">Interconnect Silicon Routing Required</h4>
          <p className="text-[11px] text-slate-600 max-w-xs leading-relaxed">
            Please run the layout solver to fit synthesized primitives onto the FPGA slice grid.
          </p>
        </div>
      ) : isRouting ? (
        <div className="p-6 rounded-lg bg-slate-900/20 border border-slate-850 text-center flex flex-col items-center gap-2.5 py-12 mb-4 animate-pulse">
          <Compass size={28} className="text-purple-400 animate-spin" />
          <h4 className="text-xs font-bold text-slate-300 font-mono">Running simulated annealing layout solver...</h4>
          <p className="text-[10px] text-slate-500 max-w-xs leading-relaxed font-mono">
            Optimizing path delays... <br />
            Solving metal wires coordinates...
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          
          {/* Sub-tab view switchers */}
          <div className="flex bg-slate-950 border border-slate-850 rounded p-0.5 text-[10px] font-bold w-fit">
            <button
              onClick={() => setActiveTab('die')}
              className={`px-3 py-1 rounded-sm border-none cursor-pointer ${activeTab === 'die' ? 'bg-[#0b101b] text-purple-400' : 'bg-transparent text-slate-500 hover:text-slate-300'}`}
            >
              SILICON DIE VISUALIZER
            </button>
            <button
              onClick={() => setActiveTab('timing')}
              className={`px-3 py-1 rounded-sm border-none cursor-pointer ${activeTab === 'timing' ? 'bg-[#0b101b] text-purple-400' : 'bg-transparent text-slate-500 hover:text-slate-300'}`}
            >
              TIMING ANALYZER (STA)
            </button>
          </div>

          {activeTab === 'die' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-in">
              {/* LEFT: 2D CLB Silicon Grid Map */}
              <div className="lg:col-span-8 bg-[#04060a]/40 p-3.5 border border-slate-850 rounded-lg flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-slate-850 pb-2 mb-0.5">
                  <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Cpu size={12} className="text-purple-400" />
                    Artix-7 Logic Array Die Visualizer
                  </h3>
                  <span className="text-[9px] text-slate-500 font-black">120 Configurable Logic Slices (CLBs)</span>
                </div>

                {/* Interactive Grid Map */}
                <div className="bg-slate-950 p-4 rounded-lg flex items-center justify-center border border-slate-900 overflow-x-auto">
                  <div className="flex flex-col gap-1">
                    {Array.from({ length: gridRows }).map((_, r) => (
                      <div key={r} className="flex gap-1">
                        {Array.from({ length: gridCols }).map((_, c) => {
                          const cellName = getPlacedCellName(c, r);
                          const isPlaced = cellName !== null;
                          const isSelected = selectedCell?.x === c && selectedCell?.y === r;

                          return (
                            <div
                              key={c}
                              onClick={() => {
                                if (isPlaced) {
                                  setSelectedCell({ x: c, y: r, name: cellName });
                                } else {
                                  setSelectedCell({ x: c, y: r, name: 'Unassigned Logic Slice (CLB)' });
                                }
                              }}
                              className={`w-6.5 h-6.5 rounded-sm cursor-pointer flex items-center justify-center text-[7.5px] font-black font-mono transition-all border ${isSelected ? 'bg-amber-505 text-[#1e1e1e] border-amber-400 shadow-md scale-105' : isPlaced ? 'bg-purple-500/20 text-purple-400 border-purple-500/50 hover:bg-purple-500/35' : 'bg-[#080d16] text-slate-800 border-slate-850 hover:border-slate-700/50 hover:bg-[#0c121e]'}`}
                              title={`CLB slice [X${c}, Y${r}]`}
                            >
                              {isPlaced ? 'LUT' : '•'}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Active Placed Element details */}
                <div className="h-10 px-3 py-1.5 bg-slate-950 rounded border border-slate-900 flex items-center justify-between text-[11px] font-medium font-sans">
                  {selectedCell ? (
                    <div className="flex items-center gap-1.5">
                      <MapPin size={12} className="text-amber-500" />
                      <span className="font-bold text-slate-400">CLB Slice [X{selectedCell.x}, Y{selectedCell.y}]:</span>
                      <span className="font-mono text-slate-350 font-bold">{selectedCell.name}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-slate-600 italic">
                      <Info size={12} />
                      <span>Hover and click logic slices (LUTs) on the silicon grid map to inspect element layouts.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: constraints */}
              <div className="lg:col-span-4 flex flex-col gap-4">
                <div className="bg-[#04060a]/40 p-3.5 border border-slate-850 rounded-lg flex flex-col gap-2">
                  <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-450 border-b border-slate-850 pb-2">
                    Physical Pin Constraints
                  </h3>
                  <div className="flex justify-between items-center text-[11px] pt-1">
                    <span className="text-slate-500 font-bold">Constraints file</span>
                    <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-400/20 font-mono text-[9px] font-black">
                      {constraintsFile || 'constraints/basys3.xdc'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] py-1 border-b border-slate-900/60">
                    <span className="text-slate-500">Routing Passes</span>
                    <span className="font-bold text-slate-300 font-mono">14 passes (SUCCESS)</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] py-1 border-b border-slate-900/60">
                    <span className="text-slate-500">Interconnect Delays</span>
                    <span className="font-bold text-emerald-400 font-mono">solved</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            
            // TIMING REPORT VIEW (F61)
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 animate-fade-in">
              {/* Worst Slack statistics widgets */}
              <div className="bg-[#0c101b] border border-slate-850 rounded-lg p-3.5 flex flex-col gap-3 justify-center">
                <span className="text-[10px] uppercase font-black text-slate-500 border-b border-slate-850 pb-1.5">Timing Slack Status</span>
                
                <div className="flex justify-between items-center bg-slate-950/60 border border-slate-900 rounded p-2.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-slate-550">Worst Negative Setup Slack (WNS)</span>
                    <span className="text-[9px] text-slate-650">Required clock setup delay slack</span>
                  </div>
                  <span className="text-xs font-black text-emerald-400 font-mono">+4.120 ns</span>
                </div>

                <div className="flex justify-between items-center bg-slate-950/60 border border-slate-900 rounded p-2.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-slate-550">Worst Hold Slack (WHS)</span>
                    <span className="text-[9px] text-slate-650">Race condition flip-flop delay slack</span>
                  </div>
                  <span className="text-xs font-black text-emerald-400 font-mono">+0.184 ns</span>
                </div>
              </div>

              {/* Timing clock domain paths */}
              <div className="bg-[#0c101b] border border-slate-850 rounded-lg p-3.5 flex flex-col gap-2">
                <span className="text-[10px] uppercase font-black text-slate-500 border-b border-slate-850 pb-1.5">Clock Domains</span>
                
                <div className="flex justify-between text-xs py-1.5 border-b border-slate-905">
                  <span className="text-slate-500 font-semibold">sys_clk_pin</span>
                  <span className="font-mono text-slate-300 font-black">100.0 MHz (Period: 10.00 ns)</span>
                </div>
                <div className="flex justify-between text-xs py-1.5 border-b border-slate-905">
                  <span className="text-slate-500 font-semibold">Source Path Delay (Max)</span>
                  <span className="font-mono text-slate-300 font-black">5.880 ns</span>
                </div>
                <div className="flex justify-between text-xs py-1.5 border-b border-slate-905">
                  <span className="text-slate-500 font-semibold">Timing Violations</span>
                  <span className="text-emerald-400 font-bold">0 Violations</span>
                </div>
              </div>

              {/* Critical paths listing (Worst Timing Paths) */}
              <div className="bg-[#0c101b] border border-slate-850 rounded-lg p-3.5 flex flex-col gap-2.5">
                <span className="text-[10px] uppercase font-black text-slate-500 border-b border-slate-850 pb-1.5">Critical Paths list</span>
                
                <div className="space-y-2 flex-1 overflow-y-auto max-h-[140px] pr-1">
                  <div className="p-2 bg-slate-950 rounded border border-slate-900 flex flex-col gap-1 text-[10px]">
                    <div className="flex justify-between font-mono font-bold text-slate-350">
                      <span className="text-sky-400">Path #1 (Setup): count_reg_0 {"->"} count_reg_1</span>
                      <span className="text-emerald-400">+4.120 ns</span>
                    </div>
                    <div className="text-slate-550 leading-relaxed font-sans">
                      Start Cell: FDRE (count_reg_0) <br />
                      End Cell: FDRE (count_reg_1) <br />
                      Gate delay: 1.150ns | Net Delay: 1.004ns
                    </div>
                  </div>

                  <div className="p-2 bg-slate-950 rounded border border-slate-900 flex flex-col gap-1 text-[10px]">
                    <div className="flex justify-between font-mono font-bold text-slate-350">
                      <span className="text-sky-400">Path #2 (Combinational): sw[0] {"->"} led[0]</span>
                      <span className="text-emerald-400">+5.150 ns</span>
                    </div>
                    <div className="text-slate-550 leading-relaxed font-sans">
                      Start Pin: sw0_ibuf (Pin V17) <br />
                      End Pin: led0_obuf (Pin U16) <br />
                      Path delay: 4.850ns | Slack: continuous
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>
      )}

      {/* footer */}
      <div className="mt-4 p-3 bg-sky-500/5 rounded-lg border border-sky-500/10 flex items-start gap-2.5">
        <Info size={14} className="text-sky-400 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-0.5 text-[11px]">
          <span className="font-bold text-slate-200 font-sans">Physical Routing Delay Analysis</span>
          <span className="text-slate-450 leading-relaxed font-medium">
            nextpnr computes individual gate delay values and trace lengths, ensuring constraints from <code className="text-purple-400 font-mono">{constraintsFile || 'constraints/basys3.xdc'}</code> are met.
          </span>
        </div>
      </div>
    </div>
  );
};
