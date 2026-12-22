import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import {
  DEFAULT_APPEARANCE,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  applyAppearanceToDocument,
  buildAppearanceVariables,
  normalizeHexColor,
} from '../theme/appearance';
import type { AppearanceSettings, FontFamilyKey, FontSizeKey } from '../theme/appearance';
import { getAppearanceSettings, updateAppearanceSettings } from '../api/api';

const APPEARANCE_CACHE_KEY = 'eggtrack_appearance';

const normalizeAppearance = (value: Partial<AppearanceSettings> | null | undefined): AppearanceSettings => {
  const fontFamily = FONT_FAMILY_OPTIONS.some((option) => option.value === value?.font_family)
    ? (value?.font_family as FontFamilyKey)
    : DEFAULT_APPEARANCE.font_family;
  const fontSize = FONT_SIZE_OPTIONS.some((option) => option.value === value?.font_size)
    ? (value?.font_size as FontSizeKey)
    : DEFAULT_APPEARANCE.font_size;
  return {
    ...DEFAULT_APPEARANCE,
    ...value,
    primary_color: normalizeHexColor(value?.primary_color || DEFAULT_APPEARANCE.primary_color),
    font_family: fontFamily,
    font_size: fontSize,
  };
};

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

interface ThemeContextType {
  dark: boolean;
  toggle: () => void;
  appearance: AppearanceSettings;
  appearanceLoading: boolean;
  saveAppearance: (settings: AppearanceSettings) => Promise<AppearanceSettings>;
  resetAppearance: () => Promise<AppearanceSettings>;
  previewAppearance: (settings: AppearanceSettings) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');
  const [appearance, setAppearance] = useState<AppearanceSettings>(readCachedAppearance);
  const [appearanceLoading, setAppearanceLoading] = useState(true);

  useEffect(() => {
    if (dark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [dark]);

  useEffect(() => {
    applyAppearanceToDocument(appearance);
    cacheAppearance(appearance);
    try {
      localStorage.setItem(
        `${APPEARANCE_CACHE_KEY}_vars`,
        JSON.stringify(buildAppearanceVariables(appearance))
      );
    } catch {
      // Browser storage may be unavailable; the document still gets the live theme.
    }
  }, [appearance]);

  useEffect(() => {
    let active = true;
    getAppearanceSettings()
      .then((response) => {
        if (!active) return;
        setAppearance(normalizeAppearance(response.data));
      })
      .catch(() => {
        // Keep the cached/default appearance if the public endpoint is unreachable.
      })
      .finally(() => {
        if (active) setAppearanceLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggle = () => setDark(!dark);

  const saveAppearance = async (settings: AppearanceSettings) => {
    const response = await updateAppearanceSettings(normalizeAppearance(settings));
    const saved = normalizeAppearance(response.data);
    setAppearance(saved);
    return saved;
  };

  const resetAppearance = async () => {
    const response = await updateAppearanceSettings(DEFAULT_APPEARANCE);
    const saved = normalizeAppearance(response.data);
    setAppearance(saved);
    return saved;
  };

  const previewAppearance = (settings: AppearanceSettings) => {
    applyAppearanceToDocument(normalizeAppearance(settings));
  };

  return (
    <ThemeContext.Provider
      value={{
        dark,
        toggle,
        appearance,
        appearanceLoading,
        saveAppearance,
        resetAppearance,
        previewAppearance,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be inside ThemeProvider');
  return ctx;
};
