import React from 'react';
import { FPGAToolbar } from './FPGAToolbar';
import { FPGAWorkspaceSidebar } from '../../panels/FPGAPlatform/FPGAWorkspaceSidebar';
import { FPGASignalInspector } from '../../panels/FPGAPlatform/FPGASignalInspector';
import { EngineeringCanvas } from '../../shell/EngineeringCanvas';
import { WorkspaceRegistry } from '../../../core/registry/WorkspaceRegistry';
import { FPGAWorkbenchProvider } from './FPGAWorkbenchContext';
import { JobMonitor } from './JobMonitor';

export const FPGAWorkbench: React.FC = () => {
  return (
    <FPGAWorkbenchProvider>
      <div className="flex-1 flex h-full w-full overflow-hidden bg-[#0c0f17] relative select-none font-sans">
        
        {/* 1. LEFT Region: Sidebar Project & Studios List (Spans 100% height) */}
        <FPGAWorkspaceSidebar />

        {/* Right column (rest of the screen width) */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full">
          
          {/* 2. TOP Region: Smart Engineering Toolbar */}
          <FPGAToolbar />

          {/* Middle Row (Toolbar down to Status Bar) */}
          <div className="flex-1 flex overflow-hidden min-h-0">
            
            {/* Center Area containing Canvas (top) and Console Log Monitor (bottom) */}
            <div className="flex-1 flex flex-col overflow-hidden min-w-0 bg-[#0B0F17]">
              
              {/* 3. CENTER Region: Engineering Workspace Canvas */}
              <div className="flex-1 overflow-hidden min-h-0 bg-[#0B0F17]">
                <EngineeringCanvas />
              </div>

              {/* 4. BOTTOM Region: Console log & Current Job Card (inside the middle column) */}
              <JobMonitor />

            </div>

            {/* 5. RIGHT Region: Signal Inspector (Starts below toolbar, goes to status bar) */}
            <FPGASignalInspector />

          </div>

          {/* 6. BOTTOM STATUS BAR (At the very bottom, right of Left Sidebar) */}
          <div className="h-6 bg-[#0a0c13] border-t border-[#1f2937]/35 px-4 flex items-center justify-between text-[10px] text-slate-550 shrink-0 font-mono select-none">
            {/* Left elements */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_4px_#10b981]" />
                <span className="text-slate-350 font-bold">Ready</span>
              </div>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">Project: <span className="text-slate-300 font-bold font-sans">blinky_demo</span></span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">Target: <span className="text-slate-350 font-bold uppercase">xc7a35t-1cpg236</span></span>
            </div>

            {/* Right telemetry */}
            <div className="flex items-center gap-4">
              <span className="text-slate-400">CPU: <span className="text-slate-300 font-bold">12%</span></span>
              <span className="text-slate-400">MEM: <span className="text-slate-300 font-bold">452 MB</span></span>
              <span className="text-slate-650">|</span>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-slate-350 font-bold">WS Connected</span>
              </div>
              <span className="text-slate-650">|</span>
              <span className="text-slate-500 font-bold">v2.1.0</span>
            </div>
          </div>

        </div>

      </div>
    </FPGAWorkbenchProvider>
  );
};

// Register the workspace
WorkspaceRegistry.register({
  id: 'fpga',
  name: 'FPGA Development',
  perspectives: ['board', 'hdl', 'simulation', 'timing', 'programming', 'debug'],
  defaultPerspective: 'board',
  component: FPGAWorkbench
});
