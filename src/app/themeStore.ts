import { create } from 'zustand';
import type { ThemeMode } from '@/core/model';

const THEME_STORAGE_KEY = 'inkboard-studio-theme';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore storage access failures in restricted environments
  }
  return 'dark';
}

function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota/access errors
    }
  }
}

interface ThemeStore {
  theme: ThemeMode;
  brandName: string;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setBrandName: (name: string) => void;
}

const initialTheme = readInitialTheme();
applyThemeToDom(initialTheme);

export const useThemeStore = create<ThemeStore>((set) => ({
  theme: initialTheme,
  brandName: 'InkBoard Studio',
  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      applyThemeToDom(next);
      return { theme: next };
    }),
  setBrandName: (brandName) => set({ brandName }),
}));
