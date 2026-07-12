import React from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { 
  Bell, 
  HelpCircle, 
  User, 
  ChevronRight
} from 'lucide-react';

export const FPGAToolbar: React.FC = () => {
  const {
    activeJob,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
  } = useFPGAContext();

  const activeStage = activeJob.stage;
  const jobStatus = activeJob.status;

  // Determine stage status dynamically based on current job state
  const getStageStatus = (stageName: string) => {
    if (activeStage === stageName) {
      if (jobStatus === 'running') return 'running';
      if (jobStatus === 'completed') return 'success';
      if (jobStatus === 'failed') return 'failed';
    }

    // Heuristics for previous/downstream completion states
    if (stageName === 'Compile') {
      if (['Simulation', 'Synthesis', 'Place & Route', 'Programming'].includes(activeStage) && jobStatus === 'completed') {
        return 'success';
      }
    }
    if (stageName === 'Simulate') {
      if (['Simulation'].includes(activeStage) && jobStatus === 'completed') {
        return 'success';
      }
    }
    if (stageName === 'Synthesize') {
      if (['Place & Route', 'Programming'].includes(activeStage) && jobStatus === 'completed') {
        return 'success';
      }
    }
    if (stageName === 'Place & Route') {
      if (['Programming'].includes(activeStage) && jobStatus === 'completed') {
        return 'success';
      }
    }
    
    return 'pending';
  };

  const steps = [
    { id: 'Compile',       num: 1, label: 'Compile',       action: handleCompile },
    { id: 'Simulate',      num: 2, label: 'Simulate',      action: handleSimulate },
    { id: 'Synthesize',    num: 3, label: 'Synthesize',    action: handleSynthesize },
    { id: 'Place & Route', num: 4, label: 'Place & Route', action: handlePlaceAndRoute },
    { id: 'Timing',        num: 5, label: 'Timing',        action: handlePlaceAndRoute },
    { id: 'Bitstream',     num: 6, label: 'Bitstream',     action: handlePlaceAndRoute },
    { id: 'Program',       num: 7, label: 'Program',       action: handleProgram },
  ];

  return (
    <div className="flex items-center justify-between h-[52px] px-4 bg-[#0c0f17] border-b border-[#1f2937]/50 shrink-0 select-none text-slate-300">
      
      {/* Left Stepper Workflow Pipeline */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pr-4">
        {steps.map((s, idx) => {
          const status = getStageStatus(s.id);
          const isRunning = status === 'running';
          const isSuccess = status === 'success';
          const isFailed = status === 'failed';

          // Heuristic default status matching mockup
          let isMockSuccess = idx < 4; // steps 1-4 success in mockup
          let isMockTiming = s.id === 'Timing';
          let isMockBitstream = s.id === 'Bitstream';
          let isMockProgram = s.id === 'Program';

          let statusText = 'Pending';
          let statusColor = 'text-slate-650';

          if (isRunning) {
            statusText = `● ${activeJob.progress}%`;
            statusColor = 'text-indigo-400 font-bold';
          } else if (isSuccess || (isMockSuccess && status === 'pending')) {
            statusText = '✔ Success';
            statusColor = 'text-emerald-500 font-bold';
          } else if (isFailed) {
            statusText = '✘ Failed';
            statusColor = 'text-rose-500 font-bold';
          } else if (isMockTiming) {
            statusText = '▲ WNS: -0.18 ns';
            statusColor = 'text-amber-500 font-bold';
          } else if (isMockBitstream) {
            statusText = '✔ Generated';
            statusColor = 'text-emerald-500 font-bold';
          } else if (isMockProgram) {
            statusText = '⧗ Ready';
            statusColor = 'text-indigo-400 font-bold';
          }

          const isActive = activeStage === s.id;

          return (
            <React.Fragment key={s.id}>
              {idx > 0 && <ChevronRight size={10} className="text-slate-800 shrink-0" />}
              <button 
                onClick={s.action}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors text-left border-none bg-transparent cursor-pointer shrink-0 ${
                  isActive ? 'bg-[#1a2335]/30' : 'hover:bg-slate-900/40'
                }`}
              >
                <span className={`text-[11px] font-bold ${
                  isActive ? 'text-white' : 'text-slate-400'
                }`}>{s.num}</span>
                <div className="flex flex-col leading-none">
                  <span className={`text-[10px] font-bold ${
                    isActive ? 'text-white' : 'text-slate-350'
                  }`}>{s.label}</span>
                  <span className={`text-[8px] font-mono mt-0.5 font-extrabold ${statusColor}`}>
                    {statusText}
                  </span>
                </div>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Right Board & Action Utilities */}
      <div className="flex items-center gap-4 shrink-0">
        
        {/* Board Connected Indicator */}
        <div className="flex flex-col text-left">
          <span className="text-[8.5px] uppercase tracking-widest text-slate-550 font-extrabold">Board</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[11px] font-bold text-white leading-none">Basys3</span>
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_4px_#10b981]" />
              <span className="text-[8.5px] text-emerald-500 font-bold uppercase leading-none tracking-wider">Connected</span>
            </div>
          </div>
        </div>

        <div className="h-5 w-[1px] bg-slate-850" />

        {/* Icons */}
        <div className="flex items-center gap-1">
          <button className="p-1.5 hover:bg-slate-900 rounded-md text-slate-500 hover:text-white bg-transparent border-none cursor-pointer transition-colors">
            <Bell size={14} />
          </button>
          <button className="p-1.5 hover:bg-slate-900 rounded-md text-slate-500 hover:text-white bg-transparent border-none cursor-pointer transition-colors">
            <HelpCircle size={14} />
          </button>
          <div className="w-6 h-6 rounded-full bg-indigo-600/20 border border-indigo-500/25 flex items-center justify-center cursor-pointer ml-1">
            <User size={13} className="text-indigo-400" />
          </div>
        </div>
      </div>

    </div>
  );
};
export default FPGAToolbar;
