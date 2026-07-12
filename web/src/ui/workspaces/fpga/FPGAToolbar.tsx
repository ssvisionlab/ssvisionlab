import React from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { 
  Cpu, 
  Activity, 
  Layers, 
  Grid, 
  Clock, 
  Box, 
  Zap, 
  ChevronRight, 
  Bell, 
  HelpCircle, 
  User
} from 'lucide-react';

export const FPGAToolbar: React.FC = () => {
  const {
    project,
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
    { id: 'Compile',       label: 'Compile',       action: handleCompile,       icon: <Cpu size={12} /> },
    { id: 'Simulate',      label: 'Simulate',      action: handleSimulate,      icon: <Activity size={12} /> },
    { id: 'Synthesize',    label: 'Synthesize',    action: handleSynthesize,    icon: <Layers size={12} /> },
    { id: 'Place & Route', label: 'Place & Route', action: handlePlaceAndRoute, icon: <Grid size={12} /> },
    { id: 'Timing',        label: 'Timing',        action: handlePlaceAndRoute, icon: <Clock size={12} /> },
    { id: 'Bitstream',     label: 'Bitstream',     action: handlePlaceAndRoute, icon: <Box size={12} /> },
    { id: 'Program',       label: 'Program',       action: handleProgram,       icon: <Zap size={12} /> },
  ];

  return (
    <div className="flex items-center justify-between h-12 px-4 bg-[#121826] border-b border-[#1f2937]/50 shrink-0 select-none text-slate-300">
      
      {/* 1. Logo & Project Info */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-blue-500/10 border border-blue-500/25 flex items-center justify-center">
            <Cpu size={12} className="text-blue-400" />
          </div>
          <span className="font-sans font-black text-xs text-white tracking-wider">SSVisionLab</span>
        </div>

        <div className="h-4 w-[1px] bg-[#1f2937]/60" />

        {/* Breadcrumb path */}
        <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
          <span>projects</span>
          <ChevronRight size={10} />
          <span className="text-slate-400 font-bold">{project?.name ?? 'untitled'}</span>
          {project?.activeFilePath && (
            <>
              <ChevronRight size={10} />
              <span className="text-blue-400 select-all font-semibold">{project.activeFilePath.split('/').pop()}</span>
            </>
          )}
        </div>
      </div>

      {/* 2. Center Workflow Pipeline Stepper */}
      <div className="flex items-center bg-[#0b0f17] border border-[#1f2937]/45 rounded-lg p-1 gap-1">
        {steps.map((s, idx) => {
          const status = getStageStatus(s.id);
          const isRunning = status === 'running';
          const isSuccess = status === 'success';
          const isFailed = status === 'failed';

          // Visual styles based on status
          let itemStyle = 'text-slate-500 hover:text-slate-300 hover:bg-[#1a2335]/30';
          let statusText = 'Pending';
          let statusColor = 'text-slate-600';

          if (isRunning) {
            itemStyle = 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
            statusText = `${activeJob.progress}%`;
            statusColor = 'text-blue-400 font-bold';
          } else if (isSuccess) {
            itemStyle = 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
            statusText = s.id === 'Bitstream' ? 'Generated' : 'Success';
            statusColor = 'text-emerald-400 font-bold';
          } else if (isFailed) {
            itemStyle = 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
            statusText = 'Failed';
            statusColor = 'text-rose-400 font-bold';
          }

          // Special case for timing warning matching mockup
          if (s.id === 'Timing' && getStageStatus('Place & Route') === 'success') {
            itemStyle = 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
            statusText = 'WNS: -0.18 ns';
            statusColor = 'text-amber-500 font-bold';
          }

          return (
            <React.Fragment key={s.id}>
              {idx > 0 && <ChevronRight size={10} className="text-slate-700" />}
              <button 
                onClick={s.action}
                className={`flex items-center gap-2 px-3 py-1 rounded-md text-[10.5px] font-semibold transition-all border-none bg-transparent cursor-pointer ${itemStyle}`}
              >
                <span className="shrink-0">{s.icon}</span>
                <div className="flex flex-col items-start leading-none text-left">
                  <span>{s.label}</span>
                  <span className={`text-[7.5px] font-mono mt-0.5 ${statusColor}`}>
                    {statusText}
                  </span>
                </div>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* 3. Right: Board selector & System items */}
      <div className="flex items-center gap-3">
        {/* Board Connected Selector */}
        <div className="flex items-center bg-[#0b0f17] border border-[#1f2937]/45 rounded-lg px-3 py-1.5 gap-2 text-[10.5px]">
          <span className="text-slate-500 font-bold">Board</span>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_4px_#10b981]" />
            <span className="text-white font-bold font-mono">Basys3</span>
          </div>
        </div>

        <div className="h-4 w-[1px] bg-[#1f2937]/60" />

        {/* Action icons */}
        <div className="flex items-center gap-1">
          <button className="p-1.5 hover:bg-[#1a2335]/40 rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors">
            <Bell size={13} />
          </button>
          <button className="p-1.5 hover:bg-[#1a2335]/40 rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors">
            <HelpCircle size={13} />
          </button>
          <button className="p-1.5 hover:bg-[#1a2335]/40 rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors">
            <User size={13} />
          </button>
        </div>
      </div>

    </div>
  );
};
export default FPGAToolbar;
