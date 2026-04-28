import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { themeSettingsApi } from '../services/api';
import {
  createUsisTheme,
  DEFAULT_THEME_COLORS,
  sanitizeThemeColors,
  type ThemeColorConfig,
} from '../theme';
import { useAuth } from '../hooks/useAuth';

interface ThemeSettingsContextType {
  appliedColors: ThemeColorConfig;
  previewColors: ThemeColorConfig;
  setPreviewColors: (next: Partial<ThemeColorConfig>) => void;
  resetPreviewToApplied: () => void;
  resetPreviewToDefault: () => void;
  savePreviewToServer: () => Promise<void>;
  reloadFromServer: () => Promise<void>;
  isSaving: boolean;
  isLoading: boolean;
}

const ThemeSettingsContext = createContext<ThemeSettingsContextType | undefined>(undefined);

export const ThemeSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const defaultColors = useMemo(() => sanitizeThemeColors(DEFAULT_THEME_COLORS), []);
  const [appliedColors, setAppliedColors] = useState<ThemeColorConfig>(defaultColors);
  const [previewColors, setPreviewColorsState] = useState<ThemeColorConfig>(defaultColors);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const applyResolvedColors = (next?: Partial<ThemeColorConfig> | null) => {
    const resolved = sanitizeThemeColors({ ...defaultColors, ...(next || {}) });
    setAppliedColors(resolved);
    setPreviewColorsState(resolved);
    return resolved;
  };

  const setPreviewColors = (next: Partial<ThemeColorConfig>) => {
    setPreviewColorsState((prev) => sanitizeThemeColors({ ...prev, ...next }));
  };

  const reloadFromServer = async () => {
    const token = localStorage.getItem('token');
    if (!token || !isAuthenticated) {
      applyResolvedColors(defaultColors);
      return;
    }
    setIsLoading(true);
    try {
      const res = await themeSettingsApi.get();
      const payload = res?.data?.data || {};
      const hasSavedTheme = Boolean(payload?.has_saved_theme);
      const serverColors = hasSavedTheme ? payload?.colors : defaultColors;
      applyResolvedColors(serverColors);
    } catch {
      applyResolvedColors(defaultColors);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    applyResolvedColors(defaultColors);
    reloadFromServer();
  }, [isAuthenticated, defaultColors]);

  const resetPreviewToApplied = () => {
    setPreviewColorsState(appliedColors);
  };

  const resetPreviewToDefault = () => {
    setPreviewColorsState(defaultColors);
  };

  const savePreviewToServer = async () => {
    setIsSaving(true);
    try {
      const res = await themeSettingsApi.save(previewColors);
      const persistedColors = sanitizeThemeColors(res?.data?.data?.colors || previewColors);
      setAppliedColors(persistedColors);
      setPreviewColorsState(persistedColors);
    } finally {
      setIsSaving(false);
    }
  };

  const muiTheme = useMemo(() => createUsisTheme(previewColors), [previewColors]);

  return (
    <ThemeSettingsContext.Provider
      value={{
        appliedColors,
        previewColors,
        setPreviewColors,
        resetPreviewToApplied,
        resetPreviewToDefault,
        savePreviewToServer,
        reloadFromServer,
        isSaving,
        isLoading,
      }}
    >
      <ThemeProvider theme={muiTheme}>{children}</ThemeProvider>
    </ThemeSettingsContext.Provider>
  );
};

export const useThemeSettings = (): ThemeSettingsContextType => {
  const ctx = useContext(ThemeSettingsContext);
  if (!ctx) {
    throw new Error('useThemeSettings must be used inside ThemeSettingsProvider');
  }
  return ctx;
};
