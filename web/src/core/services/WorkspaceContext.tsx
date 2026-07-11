import React, { createContext, useContext, useState } from 'react';
import { Workspace } from '../../editor/workspace/Workspace';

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

const defaultLayouts: Record<WorkspaceType, WorkspaceLayout> = {
  schematic: {
    propertyPanelWidth: 280,
    sidebarWidth: 285,
    isBottomOpen: false,
    bottomPanelHeight: 180,
    zoom: 1.0,
    offsetX: 0,
    offsetY: 0,
  },
  logic_simulation: {
    propertyPanelWidth: 300,
    sidebarWidth: 310,
    isBottomOpen: true,
    bottomPanelHeight: 200,
    zoom: 1.2,
    offsetX: 50,
    offsetY: 50,
  },
  fpga_development: {
    propertyPanelWidth: 290,
    sidebarWidth: 320,
    isBottomOpen: true,
    bottomPanelHeight: 220,
    zoom: 0.95,
    offsetX: -40,
    offsetY: -20,
  },
};

const WorkspaceContext = createContext<WorkspaceContextProps | undefined>(undefined);

export const WorkspaceProvider: React.FC<{ readonly children: React.ReactNode }> = ({ children }) => {
  const [activeWorkspace, setActiveWorkspaceInternal] = useState<WorkspaceType>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_active_workspace') : null;
      return (saved as WorkspaceType) || 'schematic';
    } catch {
      return 'schematic';
    }
  });

  const [layouts, setLayouts] = useState<Record<WorkspaceType, WorkspaceLayout>>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_workspace_layouts') : null;
      return saved ? JSON.parse(saved) : defaultLayouts;
    } catch {
      return defaultLayouts;
    }
  });

  const updateLayout = (type: WorkspaceType, layout: Partial<WorkspaceLayout>) => {
    setLayouts(prev => {
      const updated = {
        ...prev,
        [type]: {
          ...prev[type],
          ...layout,
        },
      };
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ssvisionlab_workspace_layouts', JSON.stringify(updated));
        }
      } catch (e) {
        console.warn('Storage layout save blocked:', e);
      }
      return updated;
    });
  };

  const setWorkspace = (type: WorkspaceType, workspaceInstance?: Workspace) => {
    if (workspaceInstance) {
      // 1. Save current workspace's layout state before switching
      const currentLayout: Partial<WorkspaceLayout> = {
        zoom: workspaceInstance.camera.zoom,
        offsetX: workspaceInstance.camera.offset.x,
        offsetY: workspaceInstance.camera.offset.y,
      };
      updateLayout(activeWorkspace, currentLayout);

      // 2. Load target workspace's layout state and apply to camera
      const targetLayout = layouts[type];
      workspaceInstance.camera.setZoom(targetLayout.zoom);
      const cameraOffset = workspaceInstance.camera.offset as any;
      cameraOffset.x = targetLayout.offsetX;
      cameraOffset.y = targetLayout.offsetY;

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
    <WorkspaceContext.Provider value={{ activeWorkspace, setWorkspace, layouts, updateLayout, getWorkspaceLabel }}>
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
