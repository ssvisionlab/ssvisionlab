import { Cpu, Terminal, Layers, Sparkles, Plus } from 'lucide-react';

interface EntryScreenProps {
  onSelectProject: (projectId: string) => void;
}

export default function EntryScreen({ onSelectProject }: EntryScreenProps) {
  const targets = [
    {
      id: 'basys3_fpga',
      name: 'FPGA Development',
      core: 'Xilinx Artix-7',
      desc: 'Create, simulate, synthesize, and debug Verilog designs for the Digilent Basys 3 FPGA.',
      icon: Layers,
      color: 'from-purple-500/20 to-pink-500/10 border-purple-500/30 text-purple-400',
      badge: 'Logic Design'
    },
    {
      id: 'blinky_uno',
      name: 'Arduino Development',
      core: 'AVR ATmega328P',
      desc: 'Arduino development support will be available in a future release.',
      icon: Cpu,
      color: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/30 text-emerald-400',
      badge: 'Beginner'
    },
    {
      id: 'blinky_f103',
      name: 'STM32 Development',
      core: 'ARM Cortex-M3',
      desc: 'STM32 development support will be available in a future release.',
      icon: Terminal,
      color: 'from-blue-500/20 to-indigo-500/10 border-blue-500/30 text-blue-400',
      badge: 'Intermediate'
    },
    {
      id: 'blinky_esp32',
      name: 'ESP32 Development',
      core: 'Xtensa Dual-Core',
      desc: 'ESP32 development support will be available in a future release.',
      icon: Cpu,
      color: 'from-orange-500/20 to-amber-500/10 border-orange-500/30 text-orange-400',
      badge: 'Advanced'
    },
    {
      id: 'custom_blank',
      name: 'Digital Logic Designer',
      core: 'Custom Board Layout',
      desc: 'Visual digital logic design will be available in a future release.',
      icon: Plus,
      color: 'from-slate-700/20 to-slate-800/10 border-slate-700 text-slate-400',
      badge: 'Sandbox'
    }
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center select-none w-full font-sans">
      <div className="max-w-4xl w-full flex flex-col gap-8 text-center items-center py-12 relative z-10">
        
        {/* Decorative ambient background glows */}
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-[500px] h-[300px] bg-gradient-to-b from-sky-500/5 to-transparent blur-3xl pointer-events-none" />

        <div className="flex flex-col items-center gap-4">
          <div className="w-20 h-20 rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-transparent transition-all hover:scale-105 duration-200">
            <img src="/logos/logo.png" alt="SSVisionLab Logo" className="w-full h-full object-contain rounded-full" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/80 border border-slate-800 text-[11px] font-bold text-sky-400 tracking-wider uppercase shadow-inner">
            <Sparkles size={12} className="animate-pulse" />
            Virtual FPGA Workbench
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h1 className="text-3xl md:text-5xl font-black text-white tracking-tight leading-tight">
            Create or Open a Project
          </h1>
          <p className="text-slate-400 text-xs md:text-sm max-w-xl mx-auto leading-relaxed">
            Choose a project type to begin developing, simulating, and testing your design.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full mt-6">
          {targets.map((tgt) => {
            const Icon = tgt.icon;
            const isFpga = tgt.id === 'basys3_fpga';
            
            if (isFpga) {
              return (
                <button
                  key={tgt.id}
                  onClick={() => onSelectProject(tgt.id)}
                  className={`group text-left p-6 rounded-xl border bg-slate-950/40 hover:bg-slate-950/80 bg-gradient-to-br ${tgt.color} transition-all duration-300 transform hover:-translate-y-1 hover:shadow-xl cursor-pointer flex flex-col justify-between h-56 relative`}
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 group-hover:border-slate-700 transition-all">
                      <Icon size={20} />
                    </div>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-900/60 border border-slate-800 text-slate-400">
                      {tgt.badge}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white mb-1 group-hover:text-sky-300 transition-all">
                      {tgt.name}
                    </h3>
                    <div className="text-[10px] font-mono text-slate-500 mb-2 font-bold">
                      {tgt.core}
                    </div>
                    <p className="text-slate-400 text-[11px] leading-relaxed line-clamp-3">
                      {tgt.desc}
                    </p>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={tgt.id}
                className={`text-left p-6 rounded-xl border bg-slate-950/20 bg-gradient-to-br ${tgt.color} opacity-50 flex flex-col justify-between h-56 relative border-slate-800/40 select-none`}
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="p-2 rounded-lg bg-slate-900/60 border border-slate-800">
                    <Icon size={20} className="text-slate-500" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-900/40 border border-slate-800/60 text-slate-500">
                      {tgt.badge}
                    </span>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                      Coming Soon
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-400 mb-1">
                    {tgt.name}
                  </h3>
                  <div className="text-[10px] font-mono text-slate-600 mb-2 font-bold">
                    {tgt.core}
                  </div>
                  <p className="text-slate-500 text-[11px] leading-relaxed line-clamp-3">
                    {tgt.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
