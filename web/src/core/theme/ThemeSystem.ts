import { create } from 'zustand';

export interface ThemeColors {
  background: string;
  sidebarBackground: string;
  headerBackground: string;
  statusBarBackground: string;
  border: string;
  accent: string;
  accentHover: string;
  text: string;
  textMuted: string;
  cardBackground: string;
}

export type ThemeType = 'dark' | 'light' | 'high-contrast';

const themes: Record<ThemeType, ThemeColors> = {
  dark: {
    background: 'bg-[#060a12]',
    sidebarBackground: 'bg-[#0b0f19]',
    headerBackground: 'bg-[#070b13]',
    statusBarBackground: 'bg-[#03060b]',
    border: 'border-slate-800/80',
    accent: 'bg-sky-600 text-white border-sky-500',
    accentHover: 'hover:bg-sky-500',
    text: 'text-slate-100',
    textMuted: 'text-slate-400',
    cardBackground: 'bg-slate-950/70',
  },
  light: {
    background: 'bg-slate-50',
    sidebarBackground: 'bg-slate-100',
    headerBackground: 'bg-slate-200',
    statusBarBackground: 'bg-slate-300',
    border: 'border-slate-350',
    accent: 'bg-sky-600 text-white border-sky-600',
    accentHover: 'hover:bg-sky-700',
    text: 'text-slate-900',
    textMuted: 'text-slate-600',
    cardBackground: 'bg-white',
  },
  'high-contrast': {
    background: 'bg-black',
    sidebarBackground: 'bg-black border-r border-white',
    headerBackground: 'bg-black border-b border-white',
    statusBarBackground: 'bg-black border-t border-white',
    border: 'border-white',
    accent: 'bg-white text-black border-white',
    accentHover: 'hover:bg-gray-200',
    text: 'text-white',
    textMuted: 'text-gray-300',
    cardBackground: 'bg-black border border-white',
  },
};

interface ThemeStore {
  activeTheme: ThemeType;
  setTheme: (theme: ThemeType) => void;
  getColors: () => ThemeColors;
}

export const useThemeStore = create<ThemeStore>((set, get) => ({
  activeTheme: (() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_theme') : null;
      return (saved as ThemeType) || 'dark';
    } catch {
      return 'dark';
    }
  })(),
  setTheme: (theme) => {
    set({ activeTheme: theme });
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ssvisionlab_theme', theme);
      }
    } catch (e) {
      console.warn('Storage theme save blocked:', e);
    }
  },
  getColors: () => themes[get().activeTheme],
}));
