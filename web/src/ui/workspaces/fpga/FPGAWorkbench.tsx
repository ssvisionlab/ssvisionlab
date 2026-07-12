import React from 'react';
import ReactDOM from 'react-dom';
import { FPGAToolbar } from './FPGAToolbar';
import { EngineeringCanvas } from '../../shell/EngineeringCanvas';
import { WorkspaceRegistry } from '../../../core/registry/WorkspaceRegistry';
import { FPGAWorkbenchProvider } from './FPGAWorkbenchContext';
import { JobMonitor } from './JobMonitor';
import { FPGAExplorer } from '../../panels/FPGAExplorer';
import { useWorkbenchStore } from '../../../core/state/useWorkbenchStore';

const FPGAExplorerPortal: React.FC = () => {
  const [target, setTarget] = React.useState<HTMLElement | null>(null);
  const activePanel = useWorkbenchStore(state => state.layout.activeSidebarPanel);

  React.useEffect(() => {
    setTarget(document.getElementById('sidebar-explorer-portal'));
  }, [activePanel]);

  if (!target) return null;
  return ReactDOM.createPortal(<FPGAExplorer />, target);
};

export const FPGAWorkbench: React.FC = () => {
  return (
    <FPGAWorkbenchProvider>
      <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[#0d1117] relative">
        {/* Top domain-specific toolbar (Build pipeline & Perspectives) */}
        <FPGAToolbar />

        {/* Main content row: Engineering Canvas */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* Center – Engineering Canvas (all perspectives) */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <EngineeringCanvas />
          </div>
        </div>

        {/* Bottom Job Monitor */}
        <JobMonitor />

        {/* Project the Explorer into the shell sidebar target */}
        <FPGAExplorerPortal />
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
