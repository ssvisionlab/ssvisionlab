import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { ActivityBar } from './ActivityBar';
import { SideBar } from './SideBar';
import { BottomPanel } from './BottomPanel';
import { StatusBar } from './StatusBar';
import { WorkspaceRegistry } from '../../core/registry/WorkspaceRegistry';

// We import the workspaces so they self-register on load
import '../workspaces/fpga/FPGAWorkbench';

export const IDEShell: React.FC = () => {
  const layout = useWorkbenchStore(state => state.layout);
  
  // In a full implementation this would be read from a store or derived from the project type
  // For Sprint FP-01, we lock the IDE into FPGA mode
  const activeWorkspaceId = 'fpga';
  
  const WorkspaceConfig = WorkspaceRegistry.getWorkspace(activeWorkspaceId);
  const WorkspaceComponent = WorkspaceConfig?.component;
  
  return (
    <div className="flex flex-col h-screen w-screen bg-[#0B0F17] text-[#c9d1d9] overflow-hidden select-none font-sans">
      
      <div className="flex flex-1 overflow-hidden">
        {activeWorkspaceId === 'fpga' ? (
          WorkspaceComponent ? (
            <WorkspaceComponent />
          ) : (
            <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-xs">
              No active engineering workspace registered.
            </div>
          )
        ) : (
          <>
            {/* Leftmost Activity Bar */}
            {layout.activityBarVisible && <ActivityBar />}
            
            {/* Resizable Sidebar (Project Explorer, Search, etc.) */}
            {layout.sidebarVisible && <SideBar />}
            
            {/* Main Workspace Area (The Docking Frame) */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
              
              {WorkspaceComponent ? (
                <WorkspaceComponent />
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-xs">
                  No active engineering workspace registered.
                </div>
              )}
              
              {/* Bottom dock for terminal/logs */}
              {layout.bottomPanelVisible && <BottomPanel />}
            </div>
          </>
        )}
      </div>
      
      {/* Bottom Status Bar */}
      <StatusBar />
    </div>
  );
};
