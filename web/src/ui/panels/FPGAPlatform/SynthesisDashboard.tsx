import React from 'react';
import { 
  BarChart2, 
  Cpu, 
  Layers, 
  GitBranch, 
  Activity, 
  CheckCircle2, 
  Zap,
  Info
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
  const displayMetrics = metrics || {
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

  const renderProgressBar = (label: string, used: number, total: number, color: string) => {
    const percentage = Math.min(100, Math.max(0.1, (used / total) * 100));
    return (
      <div className="flex flex-col gap-1.5 py-1">
        <div className="flex justify-between text-xs">
          <span className="font-semibold text-slate-300 font-sans">{label}</span>
          <span className="font-mono text-slate-400">
            <b className="text-slate-200 font-bold">{used}</b> / {total} ({percentage.toFixed(2)}%)
          </span>
        </div>
        <div className="h-2 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800/80">
          <div 
            className={`h-full rounded-full transition-all duration-500 ${color}`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-5 text-slate-300 h-full scrollbar-thin select-none">
      {/* Header and trigger */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-4 mb-5">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2 font-sans tracking-tight">
            <BarChart2 className="text-emerald-400" size={18} />
            Yosys Open Synthesis & Technology Mapping
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed max-w-lg mt-1 font-sans">
            Compile register-transfer level (RTL) descriptions into physical technology library cells for Artix-7 architectures.
          </p>
        </div>

        <button
          onClick={onRunSynthesis}
          disabled={isSynthesizing}
          className={`px-4 py-2 rounded font-extrabold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md ${isSynthesizing ? 'bg-slate-800 text-slate-500 border border-slate-700' : 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold border-none'}`}
        >
          {isSynthesizing ? 'Synthesizing...' : 'Run Yosys Synthesis'}
        </button>
      </div>

      {/* Synthesis state banners */}
      {!isSynthesized && !isSynthesizing ? (
        <div className="p-6 rounded-lg bg-slate-900/50 border border-dashed border-slate-800 text-center flex flex-col items-center gap-3 py-10 mb-5">
          <Cpu size={32} className="text-slate-600 animate-pulse" />
          <h4 className="text-sm font-bold text-slate-400">RTL Technology Mapping Pending</h4>
          <p className="text-xs text-slate-600 max-w-sm leading-relaxed">
            Execute the synthesis step to compile Verilog modules and analyze gate-level cell mapping.
          </p>
        </div>
      ) : isSynthesizing ? (
        <div className="p-6 rounded-lg bg-slate-900/30 border border-slate-800 text-center flex flex-col items-center gap-3 py-10 mb-5 animate-pulse">
          <Activity size={32} className="text-emerald-400 animate-spin" />
          <h4 className="text-sm font-bold text-slate-300">Technology Mapping In Progress</h4>
          <p className="text-xs text-slate-500 max-w-xs leading-relaxed font-mono">
            Reading verilog modules... <br />
            Optimizing logic gates... <br />
            Mapping to Artix-7 LUTs...
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Column 1: Resource utilization */}
          <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-800 pb-2 mb-1">
              <Layers size={13} className="text-sky-400" />
              Resource Allocation Report
            </h3>
            
            <div className="space-y-3.5">
              {renderProgressBar('Look-Up Tables (LUTs)', displayMetrics.lutsUsed, displayMetrics.lutsTotal, 'bg-sky-500')}
              {renderProgressBar('Registers / Flip-Flops', displayMetrics.ffsUsed, displayMetrics.ffsTotal, 'bg-emerald-500')}
              {renderProgressBar('Block RAM (BRAM)', displayMetrics.bramsUsed, displayMetrics.bramsTotal, 'bg-purple-500')}
              {renderProgressBar('DSP Multipliers (DSP48)', displayMetrics.dspsUsed, displayMetrics.dspsTotal, 'bg-amber-500')}
              {renderProgressBar('Input / Output Pins (IOBs)', displayMetrics.ioUsed, displayMetrics.ioTotal, 'bg-rose-500')}
            </div>
          </div>

          {/* Column 2: Technology Mapping summary */}
          <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-800 pb-2 mb-1">
              <Zap size={13} className="text-amber-400" />
              Technology Summary
            </h3>

            <div className="space-y-3 flex-1">
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Target FPGA Chip</span>
                <span className="font-mono text-slate-300 font-bold">Xilinx Artix-7 XC7A35T</span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Speed Grade</span>
                <span className="font-mono text-slate-300 font-bold">-1 (cpg236)</span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Technology Standard</span>
                <span className="font-mono text-slate-300 font-bold">CMOS 28nm HKMG</span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Worst Negative Slack</span>
                <span className="font-mono text-emerald-400 font-bold">+4.120 ns (PASS)</span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Total Cell Power (Est)</span>
                <span className="font-mono text-slate-300 font-bold">48 mW</span>
              </div>
              <div className="flex justify-between text-xs py-1.5 border-b border-slate-900">
                <span className="text-slate-500">Max Frequency</span>
                <span className="font-mono text-slate-300 font-bold">170.12 MHz</span>
              </div>
            </div>

            <div className="p-3 bg-emerald-500/5 rounded border border-emerald-500/10 flex gap-2">
              <CheckCircle2 className="text-emerald-400 shrink-0 mt-0.5" size={14} />
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-bold text-slate-300">Timing Constraints Satisfied</span>
                <span className="text-[9px] text-slate-500">System clocked at default 100MHz with zero setup or hold violations.</span>
              </div>
            </div>
          </div>

          {/* Column 3: Live Compilation logs parsing */}
          <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col h-72">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-b border-slate-800 pb-2 shrink-0">
              <GitBranch size={13} className="text-emerald-400" />
              Yosys Log Output
            </h3>
            <div className="flex-1 overflow-y-auto mt-2 font-mono text-[10px] leading-relaxed text-slate-500 p-2 bg-[#020306]/85 rounded border border-slate-900 scrollbar-thin">
              {logs.slice(-20).map((line, idx) => (
                <div key={idx} className="whitespace-pre-wrap">{line}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Synthesis details footer info card */}
      <div className="mt-5 p-3.5 bg-sky-500/5 rounded-lg border border-sky-500/15 flex items-start gap-2.5">
        <Info size={15} className="text-sky-400 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-bold text-slate-200">About Yosys Technology Mapping</span>
          <span className="text-slate-400 leading-relaxed">
            Yosys maps abstract HDL behavior into physical logic elements such as Look-Up Tables (LUTs) and D-type Flip-Flops. The output of this step is a structural gate-level JSON or Verilog netlist file generated under the <code className="text-sky-400 font-mono">generated/</code> directory, ready for the next Place & Route (pnr) layout solver step.
          </span>
        </div>
      </div>
    </div>
  );
};
