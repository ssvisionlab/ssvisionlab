import { create } from 'zustand';

export type ViewType = 'entry' | 'home' | 'project_overview' | 'playground' | 'guide' | 'privacy' | 'terms' | 'about' | 'contact' | 'validation';

export interface ToastNotification {
  id: string;
  message: string;
  type: 'success' | 'warning' | 'info' | 'error';
}

export interface WorkspaceLayoutState {
  propertyPanelWidth: number;
  sidebarWidth: number;
  isBottomOpen: boolean;
  bottomPanelHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface EmbeddedProjectState {
  componentId: string;
  definitionId: string;
  name: string;
}

interface WorkbenchState {
  activeView: ViewType;
  activeProjectId: string;
  activeGuideId: string | null;
  activeEmbeddedProject: EmbeddedProjectState | null;
  projectName: string;
  isSimulating: boolean;
  selectedComponent: any | null;
  toasts: ToastNotification[];
  layouts: Record<string, WorkspaceLayoutState>;
  
  // Actions
  setActiveView: (view: ViewType) => void;
  setActiveProjectId: (id: string) => void;
  setActiveGuideId: (id: string | null) => void;
  setActiveEmbeddedProject: (proj: EmbeddedProjectState | null) => void;
  setProjectName: (name: string) => void;
  setIsSimulating: (simulating: boolean) => void;
  setSelectedComponent: (comp: any | null) => void;
  addToast: (message: string, type?: ToastNotification['type']) => void;
  removeToast: (id: string) => void;
  updateLayout: (workspaceType: string, layout: Partial<WorkspaceLayoutState>) => void;
}

const defaultLayouts: Record<string, WorkspaceLayoutState> = {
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

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  activeView: (() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_active_view') : null;
      return (saved as ViewType) || 'entry';
    } catch {
      return 'entry';
    }
  })(),
  activeProjectId: 'blinky_f103',
  activeGuideId: null,
  activeEmbeddedProject: null,
  projectName: 'Untitled Project',
  isSimulating: false,
  selectedComponent: null,
  toasts: [],
  layouts: (() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_workspace_layouts') : null;
      return saved ? JSON.parse(saved) : defaultLayouts;
    } catch {
      return defaultLayouts;
    }
  })(),

  setActiveView: (view) => {
    set({ activeView: view });
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ssvisionlab_active_view', view);
      }
    } catch (e) {
      console.warn('Storage active view save blocked:', e);
    }
  },
  setActiveProjectId: (id) => set({ activeProjectId: id }),
  setActiveGuideId: (id) => set({ activeGuideId: id }),
  setActiveEmbeddedProject: (proj) => set({ activeEmbeddedProject: proj }),
  setProjectName: (name) => set({ projectName: name }),
  setIsSimulating: (simulating) => set({ isSimulating: simulating }),
  setSelectedComponent: (comp) => set({ selectedComponent: comp }),
  addToast: (message, type = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    set((state) => ({
      toasts: [...state.toasts, { id, message, type }],
    }));
    setTimeout(() => {
      get().removeToast(id);
    }, 5000);
  },
  removeToast: (id) => set((state) => ({
    toasts: state.toasts.filter((t) => t.id !== id),
  })),
  updateLayout: (workspaceType, layout) => {
    set((state) => {
      const current = state.layouts[workspaceType] || {
        propertyPanelWidth: 290,
        sidebarWidth: 280,
        isBottomOpen: true,
        bottomPanelHeight: 200,
        zoom: 1.0,
        offsetX: 0,
        offsetY: 0,
      };
      const updated = {
        ...state.layouts,
        [workspaceType]: {
          ...current,
          ...layout,
        },
      };
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ssvisionlab_workspace_layouts', JSON.stringify(updated));
        }
      } catch (e) {
        console.warn('Storage layouts save blocked:', e);
      }
      return { layouts: updated };
    });
  },
}));
