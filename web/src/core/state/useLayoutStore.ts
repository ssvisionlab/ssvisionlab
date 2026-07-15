import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface LayoutState {
  leftSidebarOpen: boolean;
  leftSidebarWidth: number;
  leftTab: 'explorer' | 'search' | 'favorites' | 'recent';
  
  rightPanelOpen: boolean;
  rightPanelWidth: number;
  rightPanelFloating: boolean;
  rightPanelPos: { x: number; y: number };
  rightPanelMinimized: boolean;
  
  bottomConsoleOpen: boolean;
  bottomConsoleHeight: number;
  bottomConsolePinned: boolean;
  
  splitScreenMode: boolean;
  splitCanvasView: string;
  
  activePreset: string;

  // Board Zoom and Pan State
  boardScale: number;
  boardPosition: { x: number; y: number };
  
  setLeftSidebarOpen: (open: boolean) => void;
  setLeftSidebarWidth: (width: number) => void;
  setLeftTab: (tab: 'explorer' | 'search' | 'favorites' | 'recent') => void;
  
  setRightPanelOpen: (open: boolean) => void;
  setRightPanelWidth: (width: number) => void;
  setRightPanelFloating: (floating: boolean) => void;
  setRightPanelPos: (pos: { x: number; y: number }) => void;
  setRightPanelMinimized: (minimized: boolean) => void;
  
  setBottomConsoleOpen: (open: boolean) => void;
  setBottomConsoleHeight: (height: number) => void;
  setBottomConsolePinned: (pinned: boolean) => void;
  
  setSplitScreenMode: (mode: boolean) => void;
  setSplitCanvasView: (view: string) => void;

  setBoardScale: (scale: number | ((prev: number) => number)) => void;
  setBoardPosition: (pos: { x: number; y: number } | ((prev: { x: number; y: number }) => { x: number; y: number })) => void;
  
  applyPreset: (preset: 'coding' | 'simulation' | 'rtl_debug' | 'teaching' | 'board_only') => void;
  resetLayout: () => void;
}

const defaultLayout = {
  leftSidebarOpen: true,
  leftSidebarWidth: 260,
  leftTab: 'explorer' as const,
  
  rightPanelOpen: true,
  rightPanelWidth: 240,
  rightPanelFloating: false,
  rightPanelPos: { x: 300, y: 150 },
  rightPanelMinimized: false,
  
  bottomConsoleOpen: true,
  bottomConsoleHeight: 200,
  bottomConsolePinned: false,
  
  splitScreenMode: false,
  splitCanvasView: 'waveform',
  
  activePreset: 'default',

  boardScale: 1,
  boardPosition: { x: 0, y: 0 },
};

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set) => ({
      ...defaultLayout,
      
      setLeftSidebarOpen: (open) => set({ leftSidebarOpen: open }),
      setLeftSidebarWidth: (width) => set({ leftSidebarWidth: Math.max(160, Math.min(500, width)) }),
      setLeftTab: (tab) => set({ leftTab: tab, leftSidebarOpen: true }),
      
      setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
      setRightPanelWidth: (width) => set({ rightPanelWidth: Math.max(180, Math.min(600, width)) }),
      setRightPanelFloating: (floating) => set({ rightPanelFloating: floating }),
      setRightPanelPos: (pos) => set({ rightPanelPos: pos }),
      setRightPanelMinimized: (minimized) => set({ rightPanelMinimized: minimized }),
      
      setBottomConsoleOpen: (open) => set({ bottomConsoleOpen: open }),
      setBottomConsoleHeight: (height) => set({ bottomConsoleHeight: Math.max(40, Math.min(600, height)) }),
      setBottomConsolePinned: (pinned) => set({ bottomConsolePinned: pinned }),
      
      setSplitScreenMode: (mode) => set({ splitScreenMode: mode }),
      setSplitCanvasView: (view) => set({ splitCanvasView: view }),
      
      setBoardScale: (scale) => set((state) => ({ boardScale: typeof scale === 'function' ? scale(state.boardScale) : scale })),
      setBoardPosition: (pos) => set((state) => ({ boardPosition: typeof pos === 'function' ? pos(state.boardPosition) : pos })),
      
      applyPreset: (preset) => {
        if (preset === 'coding') {
          set({
            leftSidebarOpen: true,
            leftSidebarWidth: 260,
            leftTab: 'explorer',
            rightPanelOpen: false,
            bottomConsoleOpen: true,
            bottomConsoleHeight: 40,
            splitScreenMode: false,
            activePreset: 'coding'
          });
        } else if (preset === 'simulation') {
          set({
            leftSidebarOpen: false,
            rightPanelOpen: true,
            rightPanelWidth: 260,
            bottomConsoleOpen: true,
            bottomConsoleHeight: 250,
            splitScreenMode: false,
            activePreset: 'simulation'
          });
        } else if (preset === 'rtl_debug') {
          set({
            leftSidebarOpen: false,
            rightPanelOpen: true,
            rightPanelWidth: 280,
            bottomConsoleOpen: true,
            bottomConsoleHeight: 40,
            splitScreenMode: false,
            splitCanvasView: 'timing_studio',
            activePreset: 'rtl_debug'
          });
        } else if (preset === 'teaching') {
          set({
            leftSidebarOpen: true,
            leftSidebarWidth: 210,
            rightPanelOpen: true,
            rightPanelWidth: 260,
            bottomConsoleOpen: true,
            bottomConsoleHeight: 40,
            splitScreenMode: false,
            splitCanvasView: 'digital_twin',
            activePreset: 'teaching'
          });
        } else if (preset === 'board_only') {
          set({
            leftSidebarOpen: false,
            rightPanelOpen: false,
            bottomConsoleOpen: false,
            splitScreenMode: false,
            activePreset: 'board_only'
          });
        }
      },
      
      resetLayout: () => set(defaultLayout),
    }),
    {
      name: 'ssvisionlab_custom_layout',
    }
  )
);
