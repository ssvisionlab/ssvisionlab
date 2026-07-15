import React from 'react';
import { EngineeringCanvas } from '../../shell/EngineeringCanvas';
import { WorkspaceRegistry } from '../../../core/registry/WorkspaceRegistry';
import { JobMonitor } from './JobMonitor';

export const FPGAWorkbench: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full bg-[#0c0f17] relative select-none font-sans">
      
      {/* Middle Row */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        
        {/* Center Area containing Canvas (top) and Console Log Monitor (bottom) */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 bg-[#0B0F17]">
          
          {/* 2. CENTER Region: Engineering Workspace Canvas */}
          <div className="flex-1 flex overflow-hidden min-h-0 bg-[#0B0F17]">
            <div className="flex-1 overflow-hidden min-h-0 relative">
              <EngineeringCanvas />
            </div>
          </div>

          {/* 3. BOTTOM Region: Console log & Current Job Card */}
          <JobMonitor />

        </div>

      </div>

    </div>
  );
};

// Register the workspace
WorkspaceRegistry.register({
  id: 'fpga',
  name: 'FPGA Development',
  perspectives: ['dashboard', 'hdl', 'simulation', 'schematic', 'board', 'programming'],
  defaultPerspective: 'dashboard',
  component: FPGAWorkbench
});
