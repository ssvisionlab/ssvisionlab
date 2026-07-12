import React, { createContext, useContext, useState } from 'react';
import { Workspace } from '../../editor/workspace/Workspace';
import { useWorkbenchStore, WorkspaceLayoutState } from '../state/useWorkbenchStore';

export type WorkspaceType = 'schematic' | 'logic_simulation' | 'fpga_development';

export interface WorkspaceLayout {
  propertyPanelWidth: number;
  sidebarWidth: number;
  isBottomOpen: boolean;
  bottomPanelHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

interface WorkspaceContextProps {
  activeWorkspace: WorkspaceType;
  setWorkspace: (type: WorkspaceType, workspaceInstance?: Workspace) => void;
  layouts: Record<WorkspaceType, WorkspaceLayout>;
  updateLayout: (type: WorkspaceType, layout: Partial<WorkspaceLayout>) => void;
  getWorkspaceLabel: (type: WorkspaceType) => string;
}

const WorkspaceContext = createContext<WorkspaceContextProps | undefined>(undefined);

export const WorkspaceProvider: React.FC<{ readonly children: React.ReactNode }> = ({ children }) => {
  const activeWorkspace = useWorkbenchStore((state) => state.activeView === 'playground' ? 'fpga_development' : 'schematic');
  const [activeWorkspaceInternal, setActiveWorkspaceInternal] = useState<WorkspaceType>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_active_workspace') : null;
      return (saved as WorkspaceType) || 'schematic';
    } catch {
      return 'schematic';
    }
  });

  const storeLayouts = useWorkbenchStore((state) => state.layouts);
  const updateStoreLayout = useWorkbenchStore((state) => state.updateLayout);

  const layouts = storeLayouts as unknown as Record<WorkspaceType, WorkspaceLayout>;

  const updateLayout = (type: WorkspaceType, layout: Partial<WorkspaceLayout>) => {
    updateStoreLayout(type, layout as Partial<WorkspaceLayoutState>);
  };

  const setWorkspace = (type: WorkspaceType, workspaceInstance?: Workspace) => {
    if (workspaceInstance) {
      // 1. Save current workspace's layout state before switching
      const currentLayout: Partial<WorkspaceLayout> = {
        zoom: workspaceInstance.camera.zoom,
        offsetX: workspaceInstance.camera.offset.x,
        offsetY: workspaceInstance.camera.offset.y,
      };
      updateLayout(activeWorkspaceInternal, currentLayout);

      // 2. Load target workspace's layout state and apply to camera
      const targetLayout = layouts[type];
      if (targetLayout) {
        workspaceInstance.camera.setZoom(targetLayout.zoom);
        const cameraOffset = workspaceInstance.camera.offset as any;
        cameraOffset.x = targetLayout.offsetX;
        cameraOffset.y = targetLayout.offsetY;
      }

      // Force render update
      workspaceInstance.emit('stateRestore', { reason: 'workspace_switch' });
    }

    setActiveWorkspaceInternal(type);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ssvisionlab_active_workspace', type);
      }
    } catch (e) {
      console.warn('Storage active workspace save blocked:', e);
    }
  };

  const getWorkspaceLabel = (type: WorkspaceType): string => {
    switch (type) {
      case 'schematic':
        return 'Schematic Design';
      case 'logic_simulation':
        return 'Logic Simulation';
      case 'fpga_development':
        return 'FPGA Development';
      default:
        return 'Workspace';
    }
  };

  return (
    <WorkspaceContext.Provider value={{ activeWorkspace: activeWorkspaceInternal, setWorkspace, layouts, updateLayout, getWorkspaceLabel }}>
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
