import React, { createContext, useCallback, useContext, useMemo, useState, ReactNode } from 'react';
import {
  defaultWorkbenchLayout,
  useWorkbenchStore,
  WorkbenchLayoutState,
} from '../state/useWorkbenchStore';
import { useProjectStore } from '../state/useProjectStore';
import { resolveWorkspaceForProject } from './workspaceRouting';

export type WorkspaceType = 'schematic' | 'logic_simulation' | 'fpga_development' | 'microcontroller';

interface WorkspaceContextProps {
  activeWorkspace: WorkspaceType;
  setWorkspace: (type: WorkspaceType, workspaceInstance?: any) => void;
  layout: WorkbenchLayoutState;
  updateLayout: (newLayout: Partial<WorkbenchLayoutState>) => void;
  getWorkspaceLabel: (type: WorkspaceType) => string;
}

const WorkspaceContext = createContext<WorkspaceContextProps | undefined>(undefined);

export const WorkspaceProvider: React.FC<{ readonly children: ReactNode }> = ({ children }) => {
  const [activeWorkspaceInternal, setActiveWorkspaceInternal] = useState<WorkspaceType>('schematic');

  const storeLayout = useWorkbenchStore((state) => state.layout);
  const activeProjectId = useProjectStore((state) => state.activeProjectId);
  const currentLayout = storeLayout || defaultWorkbenchLayout;
  const isLogicSimulatorProject = resolveWorkspaceForProject(activeProjectId) === 'logic_simulation';

  const updateLayout = useCallback((_newLayout: Partial<WorkbenchLayoutState>) => {
    // Stubbed until IDE shell is fully integrated
  }, []);

  const setWorkspace = useCallback((type: WorkspaceType, _workspaceInstance?: any) => {
    setActiveWorkspaceInternal((prev) => (prev === type ? prev : type));
  }, []);

  const getWorkspaceLabel = useCallback((type: WorkspaceType): string => {
    switch (type) {
      case 'fpga_development':
        return 'FPGA';
      case 'microcontroller':
        return 'Microcontroller';
      case 'logic_simulation':
        return 'Logic Simulator';
      case 'schematic':
        return isLogicSimulatorProject ? 'Logic Simulator' : 'Circuit Simulation';
      default:
        return 'Circuit Simulation';
    }
  }, [isLogicSimulatorProject]);

  const value = useMemo<WorkspaceContextProps>(
    () => ({
      activeWorkspace: activeWorkspaceInternal,
      setWorkspace,
      layout: currentLayout,
      updateLayout,
      getWorkspaceLabel,
    }),
    [activeWorkspaceInternal, setWorkspace, currentLayout, updateLayout, getWorkspaceLabel]
  );

  return (
    <WorkspaceContext.Provider value={value}>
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
