// Gestión de tema (claro por defecto) para Ensayos - Visualización 3D.

const THEME_KEY = 'gema_vis3d_theme';

export const getStoredDarkMode = (): boolean => {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
  } catch {
    // localStorage no disponible
  }
  return false; // Por defecto: Modo Claro técnico
};

export const applyThemeClass = (dark: boolean): void => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
};

export const applyStoredTheme = (): void => {
  applyThemeClass(getStoredDarkMode());
};

export const persistTheme = (dark: boolean): void => {
  applyThemeClass(dark);
  try {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  } catch {
    // Memoria fallback
  }
};
