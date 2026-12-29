import React, { useMemo } from 'react';
import { 
  BarChart2, 
  Cpu, 
  Layers, 
  GitBranch, 
  Activity, 
  Info,
  Clock,
  History
} from 'lucide-react';
import { ResourceMetrics } from './types';

interface SynthesisDashboardProps {
  isSynthesizing: boolean;
  isSynthesized: boolean;
  metrics: ResourceMetrics | null;
  onRunSynthesis: () => void;
  logs: string[];
}

export const SynthesisDashboard: React.FC<SynthesisDashboardProps> = ({
  isSynthesizing,
  isSynthesized,
  metrics,
  onRunSynthesis,
  logs
}) => {
  
  // Default fallback metrics
  const displayMetrics = useMemo(() => {
    return metrics || {
      lutsUsed: 124,
      lutsTotal: 20800,
      ffsUsed: 84,
      ffsTotal: 41600,
      bramsUsed: 2,
      bramsTotal: 50,
      dspsUsed: 0,
      dspsTotal: 90,
      ioUsed: 8,
      ioTotal: 106
    };
  }, [metrics]);

  // SVG Radial Gauge renderer (F51)
  const renderRadialGauge = (label: string, used: number, total: number, strokeColor: string) => {
    const pct = Math.min(100, Math.max(0.1, (used / total) * 100));
    const radius = 24;
    const circ = 2 * Math.PI * radius;
    const strokeOffset = circ - (pct / 100) * circ;

    return (
      <div className="flex flex-col items-center p-3 bg-[#0c101b] border border-slate-800 rounded-lg hover:border-slate-700/80 transition-all shrink-0">
        <span className="text-[9px] uppercase font-black text-slate-500 mb-2 tracking-wide">{label}</span>
        <div className="relative w-16 h-16 flex items-center justify-center">
          <svg className="w-full h-full transform -rotate-90">
            <circle
              cx="32"
              cy="32"
              r={radius}
              className="stroke-slate-900"
              strokeWidth="4"
              fill="transparent"
            />
            <circle
              cx="32"
              cy="32"
              r={radius}
              className="transition-all duration-700 ease-out"
              stroke={strokeColor}
              strokeWidth="5"
              fill="transparent"
              strokeDasharray={circ}
              strokeDashoffset={strokeOffset}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="text-[10px] font-black text-slate-200 font-mono">{pct.toFixed(1)}%</span>
          </div>
        </div>
        <span className="text-[8px] text-slate-500 font-mono mt-1.5">{used} / {total}</span>
      </div>
    );
  };

  const renderProgressBar = (label: string, used: number, total: number, color: string) => {
    const percentage = Math.min(100, Math.max(0.1, (used / total) * 100));
    return (
      <div className="flex flex-col gap-1 py-0.5">
        <div className="flex justify-between text-[11px]">
          <span className="font-bold text-slate-400 font-sans">{label}</span>
          <span className="font-mono text-slate-400">
            <b className="text-slate-200 font-bold">{used}</b> / {total} ({percentage.toFixed(2)}%)
          </span>
        </div>
        <div className="h-1.5 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-900">
          <div 
            className={`h-full rounded-full transition-all duration-500 ${color}`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-4 text-slate-300 h-full scrollbar-thin select-none">
      
      {/* Header and trigger */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-3 mb-4">
        <div>
          <h2 className="text-base font-black text-white flex items-center gap-2 font-sans tracking-tight">
            <BarChart2 className="text-emerald-400" size={16} />
            Yosys Logic Synthesis & Technology Mapping
          </h2>
          <p className="text-[11px] text-slate-500 leading-relaxed max-w-lg mt-0.5 font-sans">
            Synthesize RTL verilog design modules into mapped digital primitives targeting Artix-7 gate architectures.
          </p>
        </div>

        <button
          onClick={onRunSynthesis}
          disabled={isSynthesizing}
          className={`px-3 py-1.5 rounded font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer shadow-md ${isSynthesizing ? 'bg-slate-850 text-slate-500 border border-slate-800' : 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold border-none'}`}
        >
          {isSynthesizing ? 'Synthesizing...' : 'Run Yosys Synthesis'}
        </button>
      </div>

      {/* Synthesis state banners */}
      {!isSynthesized && !isSynthesizing ? (
        <div className="p-6 rounded-lg bg-slate-900/40 border border-dashed border-slate-800/80 text-center flex flex-col items-center gap-2.5 py-12 mb-4">
          <Cpu size={28} className="text-slate-650 animate-pulse" />
          <h4 className="text-xs font-black text-slate-400">RTL Primitives Technology Mapping Required</h4>
          <p className="text-[11px] text-slate-600 max-w-xs leading-relaxed">
            Please run the synthesis pipeline stage to analyze cells allocations and compile your Verilog gates.
          </p>
        </div>
      ) : isSynthesizing ? (
        <div className="p-6 rounded-lg bg-slate-900/20 border border-slate-850 text-center flex flex-col items-center gap-2.5 py-12 mb-4 animate-pulse">
          <Activity size={28} className="text-emerald-400 animate-spin" />
          <h4 className="text-xs font-bold text-slate-300 font-mono">Running logic mapping optimizer...</h4>
          <p className="text-[10px] text-slate-500 max-w-xs leading-relaxed font-mono">
            Optimizing registers tree... <br />
            Routing technology library mappings...
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          
          {/* Dashboard row (F51) */}
          <div className="grid grid-cols-5 gap-3">
            {renderRadialGauge('LUTs', displayMetrics.lutsUsed, displayMetrics.lutsTotal, '#38bdf8')}
            {renderRadialGauge('Registers / FF', displayMetrics.ffsUsed, displayMetrics.ffsTotal, '#10b981')}
            {renderRadialGauge('BRAM Blocks', displayMetrics.bramsUsed, displayMetrics.bramsTotal, '#a855f7')}
            {renderRadialGauge('DSP Primitives', displayMetrics.dspsUsed, displayMetrics.dspsTotal, '#f59e0b')}
            {renderRadialGauge('IO Pins', displayMetrics.ioUsed, displayMetrics.ioTotal, '#f43f5e')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            {/* Allocation report progress list */}
            <div className="bg-[#04060a]/40 p-3.5 border border-slate-850 rounded-lg flex flex-col gap-3">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-850 pb-2 mb-0.5">
                <Layers size={12} className="text-sky-400" />
                Utilization Allocations Report
              </h3>
              
              <div className="space-y-3.5">
                {renderProgressBar('Look-Up Tables (LUTs)', displayMetrics.lutsUsed, displayMetrics.lutsTotal, 'bg-sky-500')}
                {renderProgressBar('Registers / Flip-Flops', displayMetrics.ffsUsed, displayMetrics.ffsTotal, 'bg-emerald-500')}
                {renderProgressBar('Block RAM (BRAM)', displayMetrics.bramsUsed, displayMetrics.bramsTotal, 'bg-purple-500')}
                {renderProgressBar('DSP Multipliers (DSP48)', displayMetrics.dspsUsed, displayMetrics.dspsTotal, 'bg-amber-500')}
                {renderProgressBar('Input / Output Pins (IOBs)', displayMetrics.ioUsed, displayMetrics.ioTotal, 'bg-rose-500')}
              </div>
            </div>

            {/* Run History comparison log panel (F52) */}
            <div className="bg-[#04060a]/40 p-3.5 border border-slate-850 rounded-lg flex flex-col gap-3">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-850 pb-2 mb-0.5">
                <History size={12} className="text-amber-400" />
                Compilation History Logger
              </h3>

              <div className="flex-1 flex flex-col justify-center divide-y divide-slate-850">
                <div className="py-2 flex justify-between text-xs items-center">
                  <div className="flex flex-col">
                    <span className="text-slate-350 font-bold">Run #1 (Initial)</span>
                    <span className="text-[10px] text-slate-550">124 LUTs, 84 FFs</span>
                  </div>
                  <span className="text-slate-500 font-mono font-bold text-[10px]">Reference</span>
                </div>
                
                <div className="py-2.5 flex justify-between text-xs items-center">
                  <div className="flex flex-col">
                    <span className="text-sky-400 font-black">Run #2 (Current Compile)</span>
                    <span className="text-[10px] text-slate-550">{displayMetrics.lutsUsed} LUTs, {displayMetrics.ffsUsed} FFs</span>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-emerald-400 font-extrabold text-[10px]">-0.00% Area Dev</span>
                    <span className="text-[9px] text-slate-600">Stable Utilization</span>
                  </div>
                </div>

                <div className="p-2 bg-slate-900/40 rounded border border-slate-850 flex items-center gap-2 mt-2">
                  <Clock size={12} className="text-slate-500" />
                  <span className="text-[9px] text-slate-500 font-semibold leading-relaxed">
                    Utilization is stable. Design compiles are optimized within target area metrics.
                  </span>
                </div>
              </div>
            </div>

            {/* Live Yosys console output log snippet */}
            <div className="bg-[#04060a]/40 p-3.5 border border-slate-850 rounded-lg flex flex-col h-60">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-850 pb-2 shrink-0">
                <GitBranch size={12} className="text-emerald-400" />
                Yosys Synthesizer Log Output
              </h3>
              <div className="flex-1 overflow-y-auto mt-2 font-mono text-[9px] leading-relaxed text-slate-500 p-2 bg-[#020306]/85 rounded border border-slate-900 scrollbar-thin">
                {logs.slice(-20).map((line, idx) => (
                  <div key={idx} className="whitespace-pre-wrap">{line}</div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Synthesis details footer info card */}
      <div className="mt-4 p-3 bg-sky-500/5 rounded-lg border border-sky-500/10 flex items-start gap-2.5">
        <Info size={14} className="text-sky-400 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-0.5 text-[11px]">
          <span className="font-bold text-slate-200">RTL Primitives Mapping Explanation</span>
          <span className="text-slate-450 leading-relaxed font-medium">
            Yosys translates abstract behavior logic gates into look-up tables (LUTs) and registers. The structural gate-level JSON netlist file is saved in the <code className="text-sky-400 font-mono">generated/</code> folder, ready for placement routing.
          </span>
        </div>
      </div>
    </div>
  );
};
