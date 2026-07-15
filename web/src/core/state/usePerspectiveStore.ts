import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PerspectiveType = 'dashboard' | 'hdl' | 'logic_simulator' | 'simulation' | 'schematic' | 'board' | 'programming';

interface PerspectiveState {
  activePerspective: PerspectiveType;
  setActivePerspective: (perspective: PerspectiveType) => void;
  
  // The Engineering Canvas manages the active view (e.g. digital_twin, monaco, waveform)
  activeCanvasView: string;
  setActiveCanvasView: (viewId: string) => void;
}

export const usePerspectiveStore = create<PerspectiveState>()(
  persist(
    (set) => ({
      activePerspective: 'dashboard', // Project Summary Dashboard is default first page
      
      setActivePerspective: (perspective) => {
        // Automatically switch canvas based on perspective
        const viewMap: Record<PerspectiveType, string> = {
          dashboard:       'dashboard',
          board:           'digital_twin',
          hdl:             'monaco',
          logic_simulator: 'logic_simulator',
          simulation:      'waveform',
          schematic:       'rtl_viewer',
          programming:     'pin_planner',
        };
        set({ activePerspective: perspective, activeCanvasView: viewMap[perspective] ?? 'dashboard' });
      },

      activeCanvasView: 'dashboard',
      setActiveCanvasView: (viewId) => set({ activeCanvasView: viewId })
    }),
    {
      name: 'ssvisionlab_perspective_store',
    }
  )
);
