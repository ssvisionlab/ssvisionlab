import { create } from 'zustand';

export interface BackgroundTask {
  id: string;
  title: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress?: number;
  output?: string[];
}

interface TaskState {
  tasks: BackgroundTask[];
  
  addTask: (task: BackgroundTask) => void;
  updateTask: (id: string, updates: Partial<BackgroundTask>) => void;
  removeTask: (id: string) => void;
  appendTaskOutput: (id: string, text: string) => void;
}

export const useTaskStore = create<TaskState>((set) => ({
  tasks: [],

  addTask: (task) => set((state) => ({ tasks: [...state.tasks, task] })),
  
  updateTask: (id, updates) => set((state) => ({
    tasks: state.tasks.map(t => t.id === id ? { ...t, ...updates } : t)
  })),

  removeTask: (id) => set((state) => ({
    tasks: state.tasks.filter(t => t.id !== id)
  })),

  appendTaskOutput: (id, text) => set((state) => ({
    tasks: state.tasks.map(t => 
      t.id === id 
        ? { ...t, output: [...(t.output || []), text] } 
        : t
    )
  })),
}));
