import { createContext, useCallback, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import {
  DEFAULT_APPEARANCE,
  applyAppearanceToDocument,
  clearAppearanceVariables,
  normalizeAppearance,
} from '../theme/appearance';
import type { AppearanceSettings } from '../theme/appearance';
import { getAppearanceSettings, updateAppearanceSettings } from '../api/api';

const APPEARANCE_CACHE_KEY = 'eggtrack_admin_appearance';

const readCachedAppearance = () => {
  try {
    const cached = localStorage.getItem(APPEARANCE_CACHE_KEY);
    if (!cached) return DEFAULT_APPEARANCE;
    return normalizeAppearance(JSON.parse(cached));
  } catch {
    return DEFAULT_APPEARANCE;
  }
};

const cacheAppearance = (settings: AppearanceSettings) => {
  try {
    localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Browser storage may be unavailable; the document still gets the live theme.
  }
};

const applyThemeMode = (settings: AppearanceSettings) => {
  document.documentElement.classList.toggle('dark', settings.theme_mode === 'dark');
};

interface AdminAppearanceContextType {
  appearance: AppearanceSettings;
  appearanceLoading: boolean;
  saveAppearance: (settings: AppearanceSettings) => Promise<AppearanceSettings>;
  resetAppearance: () => Promise<AppearanceSettings>;
  previewAppearance: (settings: AppearanceSettings) => void;
}

const AdminAppearanceContext = createContext<AdminAppearanceContextType | undefined>(undefined);

export const AdminAppearanceProvider = ({ children }: { children: ReactNode }) => {
  const [appearance, setAppearance] = useState<AppearanceSettings>(readCachedAppearance);
  const [appearanceLoading, setAppearanceLoading] = useState(true);

  useEffect(() => {
    applyAppearanceToDocument(appearance);
    applyThemeMode(appearance);
    cacheAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    let active = true;
    getAppearanceSettings()
      .then((response) => {
        if (!active) return;
        setAppearance(normalizeAppearance(response.data));
      })
      .catch(() => {
        // Keep the cached/default admin appearance if the endpoint is unreachable.
      })
      .finally(() => {
        if (active) setAppearanceLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      clearAppearanceVariables();
      const legacyDark = localStorage.getItem('theme') === 'dark';
      document.documentElement.classList.toggle('dark', legacyDark);
    },
    []
  );

  const saveAppearance = useCallback(async (settings: AppearanceSettings) => {
    const response = await updateAppearanceSettings(normalizeAppearance(settings));
    const saved = normalizeAppearance(response.data);
    setAppearance(saved);
    return saved;
  }, []);

  const resetAppearance = useCallback(async () => {
    const response = await updateAppearanceSettings(DEFAULT_APPEARANCE);
    const saved = normalizeAppearance(response.data);
    setAppearance(saved);
    return saved;
  }, []);

  const previewAppearance = useCallback((settings: AppearanceSettings) => {
    const normalized = normalizeAppearance(settings);
    applyAppearanceToDocument(normalized);
    applyThemeMode(normalized);
  }, []);

  return (
    <AdminAppearanceContext.Provider
      value={{
        appearance,
        appearanceLoading,
        saveAppearance,
        resetAppearance,
        previewAppearance,
      }}
    >
      {children}
    </AdminAppearanceContext.Provider>
  );
};

export const useAdminAppearance = () => {
  const ctx = useContext(AdminAppearanceContext);
  if (!ctx) throw new Error('useAdminAppearance must be inside AdminAppearanceProvider');
  return ctx;
};
