import React from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { 
  ChevronRight,
  Monitor,
  Code,
  Activity,
  Layers,
  Grid,
  Sliders,
  FolderOpen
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

  const { activePerspective, setActivePerspective } = usePerspectiveStore();

  const activeStage = activeJob.stage;
  const jobStatus = activeJob.status;

  const activeFileName = project?.activeFilePath ? project.activeFilePath.split('/').pop() : null;

  // Determine stage status dynamically based on current job state
  const getStageStatusText = (stageName: string) => {
    if (stageName === 'Compile' && !project?.topModule) {
      return { text: 'No top module selected', color: 'text-rose-400 font-bold animate-pulse' };
    }

    if (activeStage === stageName) {
      if (jobStatus === 'running') return { text: `● ${activeJob.progress}%`, color: 'text-indigo-400 font-bold' };
      if (jobStatus === 'completed') return { text: '✔ Success', color: 'text-emerald-500 font-bold' };
      if (jobStatus === 'failed') return { text: '✘ Failed', color: 'text-rose-500 font-bold' };
    }

    if (stageName === 'Compile' || stageName === 'Simulate' || stageName === 'Synthesize' || stageName === 'Place & Route' || stageName === 'Configure Twin') {
      return { text: '✔ Ready', color: 'text-slate-500 font-medium' };
    }

    if (stageName === 'Virtual Debug') {
      return { text: '⧗ Idle', color: 'text-slate-600' };
    }
    if (stageName === 'Verify') {
      return { text: '✔ Verified', color: 'text-emerald-500 font-bold' };
    }
    if (stageName === 'Connect Virt Probe') {
      return { text: '● Live', color: 'text-emerald-400 font-bold' };
    }

    return { text: 'Pending', color: 'text-slate-650' };
  };

  const getContextualSteps = () => {
    switch (activePerspective) {
      case 'board':
        return [
          { id: 'Compile',       num: 1, label: 'Compile',       action: handleCompile },
          { id: 'Program',       num: 2, label: 'Configure Twin', action: handleProgram },
          { id: 'Virtual Debug', num: 3, label: 'Virtual Debug', action: async () => {} },
        ];
      case 'hdl':
      case 'simulation':
        return [
          { id: 'Compile',       num: 1, label: 'Compile',       action: handleCompile },
          { id: 'Simulate',      num: 2, label: 'Simulate',      action: handleSimulate },
          { id: 'Analyze',       num: 3, label: 'Analyze',       action: handleSynthesize },
        ];
      case 'schematic':
        return [
          { id: 'Synthesize',    num: 1, label: 'Synthesize',    action: handleSynthesize },
          { id: 'Place & Route', num: 2, label: 'Place & Route', action: handlePlaceAndRoute },
        ];
      case 'programming':
        return [
          { id: 'Configure Twin', num: 1, label: 'Configure Twin', action: handleProgram },
          { id: 'Verify',        num: 2, label: 'Verify Twin',  action: async () => {} },
        ];
      default:
        return [];
    }
  };

  const perspectiveItems = [
    { id: 'dashboard',   label: 'Project Summary', icon: <Monitor size={12} /> },
    { id: 'board',       label: 'Digital Twin',    icon: <Monitor size={12} /> },
    { id: 'hdl',         label: 'HDL Editor',      icon: <Code size={12} /> },
    { id: 'simulation',  label: 'Simulation',      icon: <Activity size={12} /> },
    { id: 'schematic',   label: 'RTL/Timing',      icon: <Layers size={12} /> },
    { id: 'programming', label: 'Virtual Flasher', icon: <Grid size={12} /> },
  ];

  const steps = getContextualSteps();

  return (
    <div className="flex items-center justify-between h-[52px] px-4 bg-[#0c0f17] border-b border-[#1f2937]/50 shrink-0 select-none text-slate-300 w-full">
      
      {/* 1. Left Zone: Breadcrumbs */}
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 shrink-0 select-none max-w-[250px]">
        <FolderOpen size={13} className="text-amber-500/85 shrink-0" />
        <span className="hover:text-slate-200 cursor-pointer transition-colors font-sans">projects</span>
        <ChevronRight size={10} className="text-slate-700 shrink-0" />
        <span className="text-slate-350 hover:text-white cursor-pointer transition-colors font-semibold truncate font-sans">
          {project?.name || 'No project'}
        </span>
        {activeFileName && (
          <>
            <ChevronRight size={10} className="text-slate-700 shrink-0" />
            <span className="font-mono text-cyan-400/90 font-semibold bg-cyan-500/5 px-1.5 py-0.5 rounded border border-cyan-500/10 truncate">
              {activeFileName}
            </span>
          </>
        )}
      </div>

      {/* 2. Middle Zone: Contextual Pipeline Buttons */}
      <div className="flex items-center gap-1 overflow-x-auto scrollbar-none px-4">
        {steps.map((s, idx) => {
          const statusInfo = getStageStatusText(s.id);
          const isActive = activeStage === s.id;
          const isCompileDisabled = s.id === 'Compile' && !project?.topModule;

          return (
            <React.Fragment key={s.id}>
              {idx > 0 && <ChevronRight size={10} className="text-slate-800 shrink-0" />}
              <button 
                onClick={isCompileDisabled ? undefined : () => { s.action(); }}
                disabled={isCompileDisabled}
                className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors text-left border-none bg-transparent shrink-0 ${
                  isCompileDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isActive ? 'bg-[#1a2335]/30' : isCompileDisabled ? '' : 'hover:bg-slate-900/40'
                }`}
                title={isCompileDisabled ? 'No top module selected' : undefined}
              >
                <span className={`text-[11px] font-bold ${
                  isActive ? 'text-white' : 'text-slate-400'
                }`}>{s.num}</span>
                <div className="flex flex-col leading-none">
                  <span className={`text-[10px] font-bold ${
                    isActive ? 'text-white' : 'text-slate-350'
                  }`}>{s.label}</span>
                  <span className={`text-[8px] font-mono mt-0.5 font-extrabold ${statusInfo.color}`}>
                    {statusInfo.text}
                  </span>
                </div>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* 3. Right Zone: Environment Status Tag */}
      <div className="flex items-center gap-2 text-[10px] bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-1 font-mono font-bold select-none shrink-0 text-slate-400">
        <span>ENVIRONMENT:</span>
        <span className="text-cyan-400 font-extrabold uppercase">VIRTUAL TWIN</span>
      </div>

    </div>
  );
};

export default FPGAToolbar;
