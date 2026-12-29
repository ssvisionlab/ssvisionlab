import { create } from 'zustand';

export type PerspectiveType = 'overview' | 'board' | 'hdl' | 'simulation' | 'timing' | 'programming' | 'debug';

interface PerspectiveState {
  activePerspective: PerspectiveType;
  setActivePerspective: (perspective: PerspectiveType) => void;
  
  // The Engineering Canvas manages the active view (e.g. overview, digital_twin, monaco, waveform)
  activeCanvasView: string;
  setActiveCanvasView: (viewId: string) => void;
}

export const usePerspectiveStore = create<PerspectiveState>((set) => ({
  activePerspective: 'overview',
  
  setActivePerspective: (perspective) => {
    // Automatically switch canvas based on perspective
    const viewMap: Record<PerspectiveType, string> = {
      overview:    'overview',
      board:       'digital_twin',
      hdl:         'monaco',
      simulation:  'waveform',
      timing:      'rtl_viewer',
      programming: 'pin_planner',
      debug:       'hardware_manager',
    };
    set({ activePerspective: perspective, activeCanvasView: viewMap[perspective] ?? 'overview' });
  },

  activeCanvasView: 'overview',
  setActiveCanvasView: (viewId) => set({ activeCanvasView: viewId })
}));
