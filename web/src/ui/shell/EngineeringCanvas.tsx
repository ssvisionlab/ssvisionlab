import React from 'react';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';
import { useProjectStore } from '../../core/state/useProjectStore';

import { HDLEditor } from '../panels/FPGAPlatform/HDLEditor';
import { WaveformViewer } from '../panels/FPGAPlatform/WaveformViewer';
import { DigitalTwinStudio } from '../panels/FPGAPlatform/DigitalTwinStudio';
import { RTLViewer } from '../panels/FPGAPlatform/RTLViewer';
import { PinPlanner } from '../panels/FPGAPlatform/PinPlanner';
import { TimingStudio } from '../panels/FPGAPlatform/TimingStudio';
import { FloorplanStudio } from '../panels/FPGAPlatform/FloorplanStudio';
import { ProgrammingStudio } from '../panels/FPGAPlatform/ProgrammingStudio';

export const EngineeringCanvas: React.FC = () => {
  const { activeCanvasView, setActiveCanvasView, activePerspective } = usePerspectiveStore();
  const activeProjectId = useProjectStore(state => state.activeProjectId);



  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#010409] h-full overflow-hidden relative">
      
      {/* Sub tabs for RTL / Timing perspective */}
      {activePerspective === 'timing' && (
        <div className="h-8 bg-[#0d1117] border-b border-slate-800/80 flex items-center px-4 gap-2 shrink-0 z-10">
          <button
            onClick={() => setActiveCanvasView('rtl_viewer')}
            className={`px-2.5 py-0.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded border cursor-pointer transition-colors ${
              activeCanvasView === 'rtl_viewer' ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-350 border-transparent bg-transparent'
            }`}
          >
            RTL Schematic
          </button>
          <button
            onClick={() => setActiveCanvasView('timing_studio')}
            className={`px-2.5 py-0.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded border cursor-pointer transition-colors ${
              activeCanvasView === 'timing_studio' ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-350 border-transparent bg-transparent'
            }`}
          >
            Timing Analyzer
          </button>
          <button
            onClick={() => setActiveCanvasView('floorplan_studio')}
            className={`px-2.5 py-0.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded border cursor-pointer transition-colors ${
              activeCanvasView === 'floorplan_studio' ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-350 border-transparent bg-transparent'
            }`}
          >
            Resource Floorplan
          </button>
        </div>
      )}

      {/* Sub tabs for Programming perspective */}
      {activePerspective === 'programming' && (
        <div className="h-8 bg-[#0d1117] border-b border-slate-800/80 flex items-center px-4 gap-2 shrink-0 z-10">
          <button
            onClick={() => setActiveCanvasView('pin_planner')}
            className={`px-2.5 py-0.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded border cursor-pointer transition-colors ${
              activeCanvasView === 'pin_planner' ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-350 border-transparent bg-transparent'
            }`}
          >
            Pin Planner
          </button>
          <button
            onClick={() => setActiveCanvasView('hardware_manager')}
            className={`px-2.5 py-0.5 text-[10px] font-sans font-bold uppercase tracking-wider rounded border cursor-pointer transition-colors ${
              activeCanvasView === 'hardware_manager' ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-350 border-transparent bg-transparent'
            }`}
          >
            Programming Studio
          </button>
        </div>
      )}

      {/* 
        We use conditional CSS display (display: none) to preserve the DOM state of these heavy components 
        rather than unmounting them. This ensures instant switching without losing Monaco scroll position 
        or Waveform zoom level.
      */}
      <div className="flex-1 relative w-full h-full overflow-hidden">
        {/* 1. Digital Twin View */}
        <div 
          className="absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ display: activeCanvasView === 'digital_twin' || activeCanvasView === 'board' ? 'flex' : 'none' }}
        >
          <DigitalTwinStudio projectId={activeProjectId || ''} />
        </div>

        {/* 2. Monaco HDL Editor View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'monaco' ? 'block' : 'none' }}
        >
          <HDLEditor />
        </div>

        {/* 3. Waveform Viewer View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'waveform' ? 'block' : 'none' }}
        >
          <WaveformViewer />
        </div>

        {/* 4. RTL / Netlist Viewer View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'rtl_viewer' ? 'block' : 'none' }}
        >
          <RTLViewer />
        </div>

        {/* 5. Pin Planner / Constraint Studio View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'pin_planner' ? 'block' : 'none' }}
        >
          <PinPlanner />
        </div>

        {/* 6. Timing Summary Studio View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'timing_studio' ? 'block' : 'none' }}
        >
          <TimingStudio />
        </div>

        {/* 7. Resource & Floorplanning View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'floorplan_studio' ? 'block' : 'none' }}
        >
          <FloorplanStudio />
        </div>

        {/* 8. Programming Studio View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'hardware_manager' ? 'block' : 'none' }}
        >
          <ProgrammingStudio />
        </div>
      </div>

    </div>
  );
};
