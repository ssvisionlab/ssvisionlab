import { create } from 'zustand';

export interface ConnectedBoard {
  id: string;
  name: string;
  port: string;
  status: 'connected' | 'programming' | 'error';
}

interface BoardState {
  connectedBoards: ConnectedBoard[];
  activeBoardId: string | null;
  
  setConnectedBoards: (boards: ConnectedBoard[]) => void;
  setActiveBoardId: (id: string | null) => void;
  updateBoardStatus: (id: string, status: ConnectedBoard['status']) => void;
}

export const useBoardStore = create<BoardState>((set) => ({
  connectedBoards: [],
  activeBoardId: null,

  setConnectedBoards: (boards) => set({ connectedBoards: boards }),
  setActiveBoardId: (id) => set({ activeBoardId: id }),
  updateBoardStatus: (id, status) => set((state) => ({
    connectedBoards: state.connectedBoards.map(b => 
      b.id === id ? { ...b, status } : b
    )
  })),
}));
