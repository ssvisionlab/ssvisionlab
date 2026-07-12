import { create } from 'zustand';

export interface ToastNotification {
  id: string;
  message: string;
  type: 'success' | 'warning' | 'info' | 'error';
  timestamp: number;
}

interface NotificationState {
  toasts: ToastNotification[];
  history: ToastNotification[];
  addToast: (message: string, type?: ToastNotification['type']) => void;
  removeToast: (id: string) => void;
  clearHistory: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  toasts: [],
  history: [],

  addToast: (message, type = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast: ToastNotification = { id, message, type, timestamp: Date.now() };

    set((state) => ({
      toasts: [...state.toasts, newToast],
      history: [newToast, ...state.history].slice(0, 100), // Keep last 100
    }));

    // Auto-remove toast after 5 seconds
    setTimeout(() => {
      get().removeToast(id);
    }, 5000);
  },

  removeToast: (id) => set((state) => ({
    toasts: state.toasts.filter((t) => t.id !== id),
  })),

  clearHistory: () => set({ history: [] }),
}));
