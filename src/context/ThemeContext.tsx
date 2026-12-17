import React, { createContext, useContext, useEffect } from 'react';

export type ThemeMode = 'dark';
export type ResolvedTheme = 'dark';

interface ThemeContextType {
  theme: ThemeMode;
  effectiveTheme: ResolvedTheme;
  isBright: boolean;
  isDark: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = 'rt_theme_mode_v3';

function applyDarkThemeToDocument() {
  try {
    const root = document.documentElement;
    root.classList.remove('light');
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
    root.style.colorScheme = 'dark';

    let metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (!metaThemeColor) {
      metaThemeColor = document.createElement('meta');
      metaThemeColor.setAttribute('name', 'theme-color');
      document.head.appendChild(metaThemeColor);
    }
    metaThemeColor.setAttribute('content', '#0B0A0A');
  } catch {
    // Ignore DOM exceptions
  }
}

const defaultThemeContext: ThemeContextType = {
  theme: 'dark',
  effectiveTheme: 'dark',
  isBright: false,
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
};

const ThemeContext = createContext<ThemeContextType>(defaultThemeContext);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    applyDarkThemeToDocument();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage exceptions
    }
  }, []);

  return <ThemeContext.Provider value={defaultThemeContext}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  return context || defaultThemeContext;
}
