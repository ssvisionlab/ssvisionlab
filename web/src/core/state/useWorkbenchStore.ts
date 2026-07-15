import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ViewType = 'entry' | 'home' | 'project_overview' | 'playground' | 'guide' | 'privacy' | 'terms' | 'about' | 'contact' | 'validation' | 'coming_soon';
export type WorkspaceType = 'schematic' | 'logic_simulation' | 'fpga_development';

export interface WorkbenchLayoutState {
  activityBarVisible: boolean;
  sidebarVisible: boolean;
  sidebarWidth: number;
  bottomPanelVisible: boolean;
  bottomPanelHeight: number;
  activeSidebarPanel: string;
  activeBottomPanel: string;
}

interface WorkbenchState {
  layout: WorkbenchLayoutState;
  
  // Legacy App Shell fields
  activeView: ViewType;
  activeGuideId: string | null;
  activeWorkspace: WorkspaceType;
  setActiveView: (view: ViewType) => void;
  setActiveGuideId: (id: string | null) => void;
  setActiveWorkspace: (workspace: WorkspaceType) => void;
  
  // Actions
  toggleSidebar: () => void;
  setSidebarVisible: (visible: boolean) => void;
  setSidebarWidth: (width: number) => void;
  setActiveSidebarPanel: (panelId: string) => void;
  
  toggleBottomPanel: () => void;
  setBottomPanelVisible: (visible: boolean) => void;
  setBottomPanelHeight: (height: number) => void;
  setActiveBottomPanel: (panelId: string) => void;
  
  toggleActivityBar: () => void;
}

const defaultLayout: WorkbenchLayoutState = {
  activityBarVisible: true,
  sidebarVisible: true,
  sidebarWidth: 280,
  bottomPanelVisible: true,
  bottomPanelHeight: 220,
  activeSidebarPanel: 'explorer',
  activeBottomPanel: 'terminal',
};

export const useWorkbenchStore = create<WorkbenchState>()(
  persist(
    (set) => ({
      layout: defaultLayout,
      
      activeView: 'entry',
      activeGuideId: null,
      activeWorkspace: 'schematic',
      setActiveView: (view) => set({ activeView: view }),
      setActiveGuideId: (id) => set({ activeGuideId: id }),
      setActiveWorkspace: (workspace) => set({ activeWorkspace: workspace }),

      toggleSidebar: () => set((state) => ({
        layout: { ...state.layout, sidebarVisible: !state.layout.sidebarVisible }
      })),
      
      setSidebarVisible: (visible) => set((state) => ({
        layout: { ...state.layout, sidebarVisible: visible }
      })),
      
      setSidebarWidth: (width) => set((state) => ({
        layout: { ...state.layout, sidebarWidth: width }
      })),
      
      setActiveSidebarPanel: (panelId) => set((state) => ({
        layout: { 
          ...state.layout, 
          activeSidebarPanel: panelId,
          sidebarVisible: true 
        }
      })),

      toggleBottomPanel: () => set((state) => ({
        layout: { ...state.layout, bottomPanelVisible: !state.layout.bottomPanelVisible }
      })),

      setBottomPanelVisible: (visible) => set((state) => ({
        layout: { ...state.layout, bottomPanelVisible: visible }
      })),

      setBottomPanelHeight: (height) => set((state) => ({
        layout: { ...state.layout, bottomPanelHeight: height }
      })),

      setActiveBottomPanel: (panelId) => set((state) => ({
        layout: { 
          ...state.layout, 
          activeBottomPanel: panelId,
          bottomPanelVisible: true 
        }
      })),

      toggleActivityBar: () => set((state) => ({
        layout: { ...state.layout, activityBarVisible: !state.layout.activityBarVisible }
      })),
    }),
    {
      name: 'ssvisionlab_workbench_layout',
      partialize: (state) => ({ 
        layout: state.layout,
        activeWorkspace: state.activeWorkspace
      }),
    }
  )
);
