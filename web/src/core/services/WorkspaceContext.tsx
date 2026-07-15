import React, { createContext, useContext, useState, ReactNode } from 'react';
import { useWorkbenchStore, WorkbenchLayoutState } from '../state/useWorkbenchStore';

export type WorkspaceType = 'schematic' | 'logic_simulation' | 'fpga_development';

export const defaultLayout: WorkbenchLayoutState = {
  activityBarVisible: true,
  sidebarVisible: true,
  sidebarWidth: 280,
  bottomPanelVisible: true,
  bottomPanelHeight: 200,
  activeSidebarPanel: 'explorer',
  activeBottomPanel: 'terminal',
};

interface WorkspaceContextProps {
  activeWorkspace: WorkspaceType;
  setWorkspace: (type: WorkspaceType, workspaceInstance?: any) => void;
  layout: WorkbenchLayoutState;
  updateLayout: (newLayout: Partial<WorkbenchLayoutState>) => void;
  getWorkspaceLabel: (type: WorkspaceType) => string;
}

const WorkspaceContext = createContext<WorkspaceContextProps | undefined>(undefined);

export const WorkspaceProvider: React.FC<{ readonly children: ReactNode }> = ({ children }) => {
  const activeWorkspaceInternal = useWorkbenchStore((state) => state.activeWorkspace);
  const setActiveWorkspaceInternal = useWorkbenchStore((state) => state.setActiveWorkspace);

  const storeLayout = useWorkbenchStore((state) => state.layout);
  const currentLayout = storeLayout || defaultLayout;

  const updateLayout = (_newLayout: Partial<WorkbenchLayoutState>) => {
    // Stubbed until IDE shell is fully integrated
  };

  const setWorkspace = (type: WorkspaceType, _workspaceInstance?: any) => {
    setActiveWorkspaceInternal(type);
  };

  const getWorkspaceLabel = (type: WorkspaceType): string => {
    switch (type) {
      case 'schematic': return 'Schematic Design';
      case 'logic_simulation': return 'Logic Simulation';
      case 'fpga_development': return 'FPGA Development';
      default: return 'Workspace';
    }
  };

  return (
    <WorkspaceContext.Provider value={{ 
      activeWorkspace: activeWorkspaceInternal, 
      setWorkspace, 
      layout: currentLayout, 
      updateLayout, 
      getWorkspaceLabel 
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspaceManager = () => {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspaceManager must be used within a WorkspaceProvider');
  }
  return context;
};

export const useWorkspaceType = () => {
  return useWorkspaceManager().activeWorkspace;
};
