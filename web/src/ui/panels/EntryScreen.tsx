import { Cpu, Terminal, Layers, Plus, Binary, ArrowUpRight, RotateCcw, Lock } from 'lucide-react';

interface EntryScreenProps {
  onSelectProject: (projectId: string) => void;
  lastSession?: { projectId: string; label: string } | null;
  onResumeLastSession?: () => void;
  isAuthenticated?: boolean;
  onRequestSignIn?: () => void;
}

export default function EntryScreen({
  onSelectProject,
  lastSession = null,
  onResumeLastSession,
  isAuthenticated = false,
  onRequestSignIn,
}: EntryScreenProps) {
  const targets = [
    {
      id: 'blinky_uno',
      name: 'Arduino Uno',
      core: 'ATmega328P',
      hint: 'Blink LEDs, wire relays, run C code.',
      icon: Cpu,
      iconTone: 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300',
      hoverBorder: 'hover:border-emerald-400/45',
      workspaceLabel: 'MCU',
    },
    {
      id: 'blinky_f103',
      name: 'STM32 Blue Pill',
      core: 'Cortex-M3',
      hint: 'Registers, timers & live twin pins.',
      icon: Terminal,
      iconTone: 'bg-sky-500/15 border-sky-400/30 text-sky-300',
      hoverBorder: 'hover:border-sky-400/45',
      workspaceLabel: 'MCU',
    },
    {
      id: 'blinky_esp32',
      name: 'ESP32 DevKit',
      core: 'Dual-Core Xtensa',
      hint: 'Fast GPIO & external module wiring.',
      icon: Cpu,
      iconTone: 'bg-amber-500/15 border-amber-400/30 text-amber-300',
      hoverBorder: 'hover:border-amber-400/45',
      workspaceLabel: 'MCU',
    },
    {
      id: 'basys3_fpga',
      name: 'Basys 3 FPGA',
      core: 'Artix-7',
      hint: 'Verilog, switches, LEDs & Pmod pins.',
      icon: Layers,
      iconTone: 'bg-indigo-500/15 border-indigo-400/30 text-indigo-300',
      hoverBorder: 'hover:border-indigo-400/45',
      workspaceLabel: 'FPGA',
    },
    {
      id: 'custom_blank',
      name: 'Blank Canvas',
      core: 'Custom Circuit',
      hint: 'Start fresh with parts & wires.',
      icon: Plus,
      iconTone: 'bg-slate-700/30 border-slate-600/40 text-slate-200',
      hoverBorder: 'hover:border-slate-400/45',
      workspaceLabel: 'Circuit',
    },
    {
      id: 'logic_sim_lab',
      name: 'Logic Simulator',
      core: 'Gates & Timing',
      hint: '1-tap switches & live voltage probes.',
      icon: Binary,
      iconTone: 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300',
      hoverBorder: 'hover:border-cyan-400/45',
      workspaceLabel: 'Logic',
    },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center select-none w-full font-sans px-2 sm:px-6 lg:px-8 py-4 sm:py-10">
      <div className="max-w-5xl w-full flex flex-col gap-6 sm:gap-9 text-center items-center relative z-10">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logos/logo.png"
            alt="SSVisionLab Logo"
            className="h-12 sm:h-16 w-auto object-contain"
          />
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
            Pick a Board to Start
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
            {isAuthenticated
              ? 'Build, wire, and test circuits live in one workspace.'
              : 'Sign in with Google for Drive projects, or continue anonymously for a local workspace.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
            {!isAuthenticated && onRequestSignIn && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#f8fafc] hover:bg-white text-[#0f172a] border border-slate-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock size={13} className="shrink-0" />
                <span>Choose sign-in option</span>
              </button>
            )}
            {lastSession && onResumeLastSession && isAuthenticated && (
              <button
                type="button"
                onClick={onResumeLastSession}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#0e1628] hover:bg-[#15223d] border border-[#223354] hover:border-sky-400/50 text-sky-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>Resume {lastSession.label}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5 w-full">
          {targets.map((tgt) => {
            const Icon = tgt.icon;
            return (
              <button
                key={tgt.id}
                type="button"
                onClick={() => onSelectProject(tgt.id)}
                className={`group text-left p-4 sm:p-5 rounded-2xl border border-[#1d2942] bg-[#0a101d]/90 hover:bg-[#0e1628] ${tgt.hoverBorder} transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/40 cursor-pointer flex flex-col justify-between gap-4 min-h-[140px] sm:min-h-[164px]`}
              >
                <div className="flex items-center justify-between gap-3 w-full">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${tgt.iconTone}`}>
                    <Icon size={19} />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>{tgt.workspaceLabel}</span>
                    <ArrowUpRight
                      size={14}
                      className="text-slate-500 group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <h3 className="text-base font-bold text-white group-hover:text-cyan-200 transition-colors">
                    {tgt.name}
                  </h3>
                  <div className="text-[11px] font-mono text-slate-400">
                    {tgt.core}
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed mt-0.5">
                    {tgt.hint}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
