import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { ActivityBar } from './ActivityBar';
import { SideBar } from './SideBar';
import { BottomPanel } from './BottomPanel';
import { StatusBar } from './StatusBar';
import { WorkspaceContextData, WorkspaceRegistry } from '../../core/registry/WorkspaceRegistry';

// Ensure all engineering workspaces are registered from the single centralized entry point.
import '../workspaces';

export interface IDEShellProps {
  activeWorkspaceId?: string;
  workspaceProps?: WorkspaceContextData;
}

export const IDEShell: React.FC<IDEShellProps> = ({
  activeWorkspaceId = 'fpga_development',
  workspaceProps,
}) => {
  const layout = useWorkbenchStore(state => state.layout);

  const workspaceConfig = WorkspaceRegistry.get(activeWorkspaceId);
  const WorkspaceComponent = workspaceConfig?.entryComponent as React.ComponentType<any> | undefined;
  const usesInternalShell = Boolean(workspaceConfig?.usesInternalShell);

  const workspaceView = WorkspaceComponent ? (
    workspaceProps ? (
      <WorkspaceComponent {...workspaceProps} />
    ) : (
      <WorkspaceComponent />
    )
  ) : (
    <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-xs">
      No active engineering workspace registered.
    </div>
  );

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0B0F17] text-[#c9d1d9] overflow-hidden select-none font-sans">
      <div className="flex flex-1 overflow-hidden">
        {!usesInternalShell && layout.activityBarVisible && <ActivityBar />}
        {!usesInternalShell && layout.sidebarVisible && <SideBar />}

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
          {workspaceView}
          {!usesInternalShell && layout.bottomPanelVisible && <BottomPanel />}
        </div>
      </div>

      <StatusBar />
    </div>
  );
};
