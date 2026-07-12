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
      <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[#0B0F17] relative select-none font-sans">
        
        {/* 1. TOP Region: Smart Engineering Toolbar */}
        <FPGAToolbar />

        {/* Middle row containing Left Sidebar, Center Canvas, Right Inspector */}
        <div className="flex-1 flex overflow-hidden relative min-h-0">
          
          {/* 2. LEFT Region: Project Explorer & Studios list */}
          <FPGAWorkspaceSidebar />

          {/* 3. CENTER Region: Engineering Workspace Canvas */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0 bg-[#0B0F17]">
            <EngineeringCanvas />
          </div>

          {/* 4. RIGHT Region: Signal Inspector */}
          <FPGASignalInspector />

        </div>

        {/* 5. BOTTOM Region: Console & Current Job Pane */}
        <JobMonitor />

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
