import React, { useState } from 'react';
import { 
  Compass, 
  MapPin, 
  Cpu, 
  CheckCircle, 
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
  const [selectedCell, setSelectedCell] = useState<{ x: number, y: number, name: string } | null>(null);

  // Generate mock CLB grid representing the Artix-7 logic array (12 columns x 10 rows)
  const gridCols = 12;
  const gridRows = 10;
  
  // Deterministic cell names/placements for visual grid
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
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-5 text-slate-300 h-full scrollbar-thin select-none">
      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-4 mb-5">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2 font-sans tracking-tight">
            <Compass className="text-purple-400 animate-spin-slow" size={18} />
            nextpnr Gate-Level Physical Placement & Route
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed max-w-lg mt-1 font-sans">
            Load XDC/PCF physical pin maps, place logical technology cells inside Configurable Logic Blocks (CLBs), and resolve metal interconnect routing traces.
          </p>
        </div>

        <button
          onClick={onRunPNR}
          disabled={isRouting}
          className={`px-4 py-2 rounded font-extrabold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md ${isRouting ? 'bg-slate-800 text-slate-500 border border-slate-700' : 'bg-purple-600 hover:bg-purple-500 text-white font-bold border-none'}`}
        >
          {isRouting ? 'Routing Interconnects...' : 'Run nextpnr Place & Route'}
        </button>
      </div>

      {/* State banner */}
      {!isRouted && !isRouting ? (
        <div className="p-6 rounded-lg bg-slate-900/50 border border-dashed border-slate-800 text-center flex flex-col items-center gap-3 py-10 mb-5">
          <MapPin size={32} className="text-slate-600" />
          <h4 className="text-sm font-bold text-slate-400">Interconnect Routing Pending</h4>
          <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
            Run Place & Route layout solving to fit synthesized technology LUT cells onto the silicon fabric.
          </p>
        </div>
      ) : isRouting ? (
        <div className="p-6 rounded-lg bg-slate-900/30 border border-slate-800 text-center flex flex-col items-center gap-3 py-10 mb-5 animate-pulse">
          <Compass size={32} className="text-purple-400 animate-spin" />
          <h4 className="text-sm font-bold text-slate-300">Evaluating Placement Annealing</h4>
          <p className="text-xs text-slate-550 max-w-xs leading-relaxed font-mono">
            Loading physical pin mappings... <br />
            Running Simulated Annealing solver... <br />
            Solving wire lengths routing paths...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: 2D CLB Silicon Grid Map */}
          <div className="lg:col-span-8 bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Cpu size={13} className="text-purple-400" />
                Artix-7 Silicon Die Visualizer (XC7A35T)
              </h3>
              <span className="text-[10px] text-slate-500 font-bold">120 Configurable logic blocks (CLBs)</span>
            </div>

            {/* Interactive Grid Map */}
            <div className="bg-slate-950 p-4 rounded-lg flex items-center justify-center border border-slate-900 overflow-x-auto">
              <div className="flex flex-col gap-1.5">
                {Array.from({ length: gridRows }).map((_, r) => (
                  <div key={r} className="flex gap-1.5">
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
                              setSelectedCell({ x: c, y: r, name: 'Empty Configurable Logic Block (CLB)' });
                            }
                          }}
                          className={`w-6 h-6 rounded cursor-pointer flex items-center justify-center text-[8px] font-bold font-mono transition-all border ${isSelected ? 'bg-amber-500 text-[#1e1e1e] border-amber-400 shadow-lg scale-110' : isPlaced ? 'bg-purple-500/20 text-purple-400 border-purple-500/50 hover:bg-purple-500/45' : 'bg-[#080d16] text-slate-800 border-slate-850 hover:border-slate-700/50 hover:bg-[#0c121e]'}`}
                          title={`CLB[X${c}, Y${r}]: ${cellName || 'Unused'}`}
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
            <div className="h-12 px-3 py-2 bg-slate-950 rounded border border-slate-900 flex items-center justify-between text-xs">
              {selectedCell ? (
                <div className="flex items-center gap-2">
                  <MapPin size={14} className="text-amber-500" />
                  <span className="font-semibold text-slate-300">CLB [X{selectedCell.x}, Y{selectedCell.y}]:</span>
                  <span className="font-mono text-slate-400 font-bold">{selectedCell.name}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-650 italic">
                  <Info size={14} />
                  <span>Click any highlighted "LUT" CLB cell above to view placement mapping detail.</span>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: PNR stats, timing, constraints */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Constraint configuration */}
            <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-2">
                Constraint Settings
              </h3>
              <div className="flex justify-between items-center text-xs pt-1">
                <span className="text-slate-500 font-semibold">Active constraints</span>
                <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-400/20 font-mono text-[10px] font-bold">
                  {constraintsFile || 'constraints/basys3.xdc'}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs py-1 border-b border-slate-900">
                <span className="text-slate-500">Constraint parser</span>
                <span className="font-semibold text-slate-300">Vivado XDC Standard</span>
              </div>
              <div className="flex justify-between items-center text-xs py-1 border-b border-slate-900">
                <span className="text-slate-500">Routing passes</span>
                <span className="font-semibold text-slate-300 font-mono">14 passes (SUCCESS)</span>
              </div>
            </div>

            {/* Timing report */}
            <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-2.5 flex-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-2">
                Static Timing Report (STA)
              </h3>
              
              <div className="space-y-2 text-xs flex-1">
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-550">Worst Setup Slack</span>
                  <span className="font-mono text-emerald-400 font-bold">+4.120 ns (PASS)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-550">Worst Hold Slack</span>
                  <span className="font-mono text-emerald-400 font-bold">+0.184 ns (PASS)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-550">Total Wire Interconnects</span>
                  <span className="font-mono text-slate-300 font-bold">418 nets</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-900">
                  <span className="text-slate-550">Average Fanout</span>
                  <span className="font-mono text-slate-300 font-bold">2.41</span>
                </div>
              </div>

              <div className="p-3 bg-purple-500/5 rounded border border-purple-500/10 flex gap-2">
                <CheckCircle className="text-purple-400 shrink-0 mt-0.5" size={14} />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold text-slate-300">Physical Bitstream Safe</span>
                  <span className="text-[9px] text-slate-500">Metal interconnect delays solved with zero hold-time violations.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* footer */}
      <div className="mt-5 p-3.5 bg-sky-500/5 rounded-lg border border-sky-500/15 flex items-start gap-2.5">
        <Info size={15} className="text-sky-400 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-bold text-slate-200">About nextpnr Placement Solver</span>
          <span className="text-slate-400 leading-relaxed">
            nextpnr resolves the exact coordinates of individual cells on the physical silicon wafer, mapping technological nets to microsecond metal traces. It reads the pin locations from physical constraints (<code className="text-purple-400 font-mono">constraints/basys3.xdc</code>) to map logic outputs to physical board pins (such as SW0 to pin V17, or LED0 to pin U16).
          </span>
        </div>
      </div>
    </div>
  );
};
