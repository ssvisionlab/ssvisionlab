import { create } from 'zustand';

export interface TerminalInstance {
  id: string;
  title: string;
  history: string[];
}

interface TerminalState {
  terminals: TerminalInstance[];
  activeTerminalId: string | null;
  
  createTerminal: (title?: string) => string;
  closeTerminal: (id: string) => void;
  setActiveTerminal: (id: string) => void;
  appendOutput: (id: string, text: string) => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  terminals: [],
  activeTerminalId: null,

  createTerminal: (title = 'Terminal') => {
    const id = `term_${Math.random().toString(36).substring(2, 9)}`;
    set((state) => ({
      terminals: [...state.terminals, { id, title, history: [] }],
      activeTerminalId: id,
    }));
    return id;
  },

  closeTerminal: (id) => set((state) => {
    const newTerminals = state.terminals.filter(t => t.id !== id);
    return {
      terminals: newTerminals,
      activeTerminalId: state.activeTerminalId === id 
        ? (newTerminals.length > 0 ? newTerminals[0].id : null) 
        : state.activeTerminalId
    };
  }),

  setActiveTerminal: (id) => set({ activeTerminalId: id }),

  appendOutput: (id, text) => set((state) => ({
    terminals: state.terminals.map(t => 
      t.id === id ? { ...t, history: [...t.history, text] } : t
    )
  })),
}));
