import React from 'react';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';
import { useProjectStore } from '../../core/state/useProjectStore';

import { FirstPageDashboard } from '../panels/FPGAPlatform/FirstPageDashboard';
import { HDLEditor } from '../panels/FPGAPlatform/HDLEditor';
import { WaveformViewer } from '../panels/FPGAPlatform/WaveformViewer';
import { DigitalTwinStudio } from '../panels/FPGAPlatform/DigitalTwinStudio';
import { RTLViewer } from '../panels/FPGAPlatform/RTLViewer';
import { PinPlanner } from '../panels/FPGAPlatform/PinPlanner';
import { FloorplanStudio } from '../panels/FPGAPlatform/FloorplanStudio';

export const EngineeringCanvas: React.FC = () => {
  const { activeCanvasView, setActiveCanvasView, activePerspective } = usePerspectiveStore();
  const activeProjectId = useProjectStore(state => state.activeProjectId);

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#010409] h-full overflow-hidden relative">
      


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



        {/* 7. Resource & Floorplanning View */}
        <div 
          className="absolute inset-0 p-2"
          style={{ display: activeCanvasView === 'floorplan_studio' ? 'block' : 'none' }}
        >
          <FloorplanStudio />
        </div>

        {/* 9. First Page Dashboard View */}
        <div 
          className="absolute inset-0"
          style={{ display: activeCanvasView === 'dashboard' ? 'block' : 'none' }}
        >
          <FirstPageDashboard />
        </div>
      </div>

    </div>
  );
};
