import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const THEME_STORAGE_KEY = 'agentshield.theme';
export const THEME_EXPLICIT_KEY = 'agentshield.theme.explicit';

export function resolveInitialTheme(
  saved: string | null,
  explicit?: string | null
): ThemeMode {
  if (explicit === undefined) {
    return saved === 'light' ? 'light' : 'dark';
  }
  return saved === 'light' && explicit === '1' ? 'light' : 'dark';
}

function persistExplicitTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
    localStorage.setItem(THEME_EXPLICIT_KEY, '1');
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      const explicit = localStorage.getItem(THEME_EXPLICIT_KEY);
      const resolved = resolveInitialTheme(saved, explicit);
      // Clear any stale implicit 'light' entry from prior builds so first-visit defaults stay Dark
      if (resolved === 'dark' && saved === 'light' && explicit !== '1') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      }
      return resolved;
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  }, [theme]);

  const setTheme = (mode: ThemeMode) => {
    setThemeState(mode);
    persistExplicitTheme(mode);
  };

  const toggleTheme = () => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      persistExplicitTheme(next);
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
