export type ThemeMode = 'light' | 'dark';
export type FontFamilyKey = 'system' | 'arial' | 'verdana' | 'trebuchet' | 'georgia' | 'mono';
export type FontSizeKey = 'small' | 'medium' | 'large' | 'xlarge';

export type AppearanceColorKey =
  | 'sidebar_bg'
  | 'sidebar_text'
  | 'sidebar_active_bg'
  | 'sidebar_active_text'
  | 'navbar_bg'
  | 'navbar_text'
  | 'dashboard_bg'
  | 'surface_bg';

export interface AppearanceSettings {
  id?: number;
  theme_mode: ThemeMode;
  primary_color: string;
  font_family: FontFamilyKey;
  font_size: FontSizeKey;
  sidebar_bg: string;
  sidebar_text: string;
  sidebar_active_bg: string;
  sidebar_active_text: string;
  navbar_bg: string;
  navbar_text: string;
  dashboard_bg: string;
  surface_bg: string;
  updated_at?: string;
}

export interface ResolvedAppearanceColors {
  sidebar_bg: string;
  sidebar_text: string;
  sidebar_active_bg: string;
  sidebar_active_text: string;
  navbar_bg: string;
  navbar_text: string;
  dashboard_bg: string;
  surface_bg: string;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme_mode: 'light',
  primary_color: '#059669',
  font_family: 'system',
  font_size: 'medium',
  sidebar_bg: '',
  sidebar_text: '',
  sidebar_active_bg: '',
  sidebar_active_text: '',
  navbar_bg: '',
  navbar_text: '',
  dashboard_bg: '',
  surface_bg: '',
};

export const OPTIONAL_COLOR_FIELDS: AppearanceColorKey[] = [
  'sidebar_bg',
  'sidebar_text',
  'sidebar_active_bg',
  'sidebar_active_text',
  'navbar_bg',
  'navbar_text',
  'dashboard_bg',
  'surface_bg',
];

export const COLOR_PALETTES = [
  { name: 'Emerald', value: '#059669' },
  { name: 'Ocean', value: '#0284C7' },
  { name: 'Indigo', value: '#4F46E5' },
  { name: 'Violet', value: '#7C3AED' },
  { name: 'Rose', value: '#E11D48' },
  { name: 'Amber', value: '#D97706' },
  { name: 'Teal', value: '#0D9488' },
  { name: 'Slate', value: '#475569' },
];

export const SURFACE_PRESETS = [
  { name: 'White', value: '#FFFFFF' },
  { name: 'Mist', value: '#F8FAFC' },
  { name: 'Cloud', value: '#F1F5F9' },
  { name: 'Slate', value: '#E2E8F0' },
  { name: 'Ink', value: '#0F172A' },
  { name: 'Night', value: '#111827' },
  { name: 'Navy', value: '#1E293B' },
  { name: 'Deep', value: '#020617' },
];

export const TEXT_PRESETS = [
  { name: 'Ink', value: '#0F172A' },
  { name: 'Slate', value: '#334155' },
  { name: 'Muted', value: '#64748B' },
  { name: 'White', value: '#FFFFFF' },
  { name: 'Soft', value: '#E2E8F0' },
  { name: 'Mist', value: '#CBD5E1' },
];

export const NAVIGATION_PRESETS = [
  { name: 'White', value: '#FFFFFF' },
  { name: 'Mist', value: '#F8FAFC' },
  { name: 'Navy', value: '#1E293B' },
  { name: 'Ink', value: '#0F172A' },
  { name: 'Forest', value: '#022C22' },
  { name: 'Indigo', value: '#1E1B4B' },
];

export const FONT_FAMILY_OPTIONS: {
  value: FontFamilyKey;
  label: string;
  stack: string;
}[] = [
  {
    value: 'system',
    label: 'System default',
    stack: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    value: 'arial',
    label: 'Arial',
    stack: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
  },
  {
    value: 'verdana',
    label: 'Verdana',
    stack: 'Verdana, Geneva, sans-serif',
  },
  {
    value: 'trebuchet',
    label: 'Trebuchet MS',
    stack: '"Trebuchet MS", "Lucida Grande", sans-serif',
  },
  {
    value: 'georgia',
    label: 'Georgia',
    stack: 'Georgia, "Times New Roman", serif',
  },
  {
    value: 'mono',
    label: 'Monospace',
    stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
];

export const FONT_SIZE_OPTIONS: {
  value: FontSizeKey;
  label: string;
  px: number;
}[] = [
  { value: 'small', label: 'Small', px: 14 },
  { value: 'medium', label: 'Medium', px: 16 },
  { value: 'large', label: 'Large', px: 18 },
  { value: 'xlarge', label: 'Extra large', px: 20 },
];

export const normalizeOptionalHexColor = (value?: string | null) => {
  const color = (value || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color.toUpperCase() : '';
};

export const normalizeHexColor = (value: string, fallback = DEFAULT_APPEARANCE.primary_color) => {
  const color = normalizeOptionalHexColor(value);
  return color || fallback;
};

export const normalizeAppearance = (
  value: Partial<AppearanceSettings> | null | undefined
): AppearanceSettings => {
  const fontFamily = FONT_FAMILY_OPTIONS.some((option) => option.value === value?.font_family)
    ? (value?.font_family as FontFamilyKey)
    : DEFAULT_APPEARANCE.font_family;
  const fontSize = FONT_SIZE_OPTIONS.some((option) => option.value === value?.font_size)
    ? (value?.font_size as FontSizeKey)
    : DEFAULT_APPEARANCE.font_size;

  return {
    ...(value?.id != null ? { id: value.id } : {}),
    ...(value?.updated_at ? { updated_at: value.updated_at } : {}),
    theme_mode: value?.theme_mode === 'dark' ? 'dark' : 'light',
    primary_color: normalizeHexColor(value?.primary_color || DEFAULT_APPEARANCE.primary_color),
    font_family: fontFamily,
    font_size: fontSize,
    sidebar_bg: normalizeOptionalHexColor(value?.sidebar_bg),
    sidebar_text: normalizeOptionalHexColor(value?.sidebar_text),
    sidebar_active_bg: normalizeOptionalHexColor(value?.sidebar_active_bg),
    sidebar_active_text: normalizeOptionalHexColor(value?.sidebar_active_text),
    navbar_bg: normalizeOptionalHexColor(value?.navbar_bg),
    navbar_text: normalizeOptionalHexColor(value?.navbar_text),
    dashboard_bg: normalizeOptionalHexColor(value?.dashboard_bg),
    surface_bg: normalizeOptionalHexColor(value?.surface_bg),
  };
};

const hexToRgb = (hex: string) => {
  const value = normalizeOptionalHexColor(hex).slice(1);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
};

const rgbToHex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  `#${[r, g, b]
    .map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();

const mixRgb = (
  from: { r: number; g: number; b: number },
  to: { r: number; g: number; b: number },
  weight: number
) => ({
  r: from.r + (to.r - from.r) * weight,
  g: from.g + (to.g - from.g) * weight,
  b: from.b + (to.b - from.b) * weight,
});

const mixHex = (from: string, to: string, weight: number) =>
  rgbToHex(mixRgb(hexToRgb(from), hexToRgb(to), weight));

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

const relativeLuminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
  const channels = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrastWithWhite = (color: { r: number; g: number; b: number }) =>
  (1.05) / (relativeLuminance(color) + 0.05);

const buildBrandPalette = (hex: string) => {
  const seed = hexToRgb(hex);
  let button = mixRgb(seed, BLACK, 0.08);
  let darken = 0.12;
  while (contrastWithWhite(button) < 4.5 && darken <= 0.9) {
    button = mixRgb(seed, BLACK, darken);
    darken += 0.04;
  }

  return {
    50: rgbToHex(mixRgb(seed, WHITE, 0.92)),
    100: rgbToHex(mixRgb(seed, WHITE, 0.84)),
    200: rgbToHex(mixRgb(seed, WHITE, 0.7)),
    300: rgbToHex(mixRgb(seed, WHITE, 0.54)),
    400: rgbToHex(mixRgb(seed, WHITE, 0.34)),
    500: rgbToHex(seed),
    600: rgbToHex(button),
    700: rgbToHex(mixRgb(button, BLACK, 0.16)),
    800: rgbToHex(mixRgb(button, BLACK, 0.3)),
    900: rgbToHex(mixRgb(button, BLACK, 0.44)),
    950: rgbToHex(mixRgb(button, BLACK, 0.6)),
  };
};

const buildAutoColors = (
  themeMode: ThemeMode,
  palette: ReturnType<typeof buildBrandPalette>
): ResolvedAppearanceColors => {
  const dark = themeMode === 'dark';
  return {
    sidebar_bg: dark ? '#0F172A' : '#FFFFFF',
    sidebar_text: dark ? '#CBD5E1' : '#475569',
    sidebar_active_bg: dark ? palette[950] : palette[50],
    sidebar_active_text: dark ? palette[300] : palette[700],
    navbar_bg: dark ? '#0F172A' : '#FFFFFF',
    navbar_text: dark ? '#CBD5E1' : '#475569',
    dashboard_bg: dark ? '#020617' : '#F8FAFC',
    surface_bg: dark ? '#0F172A' : '#FFFFFF',
  };
};

export const resolveAppearanceColors = (
  settings: AppearanceSettings
): ResolvedAppearanceColors => {
  const normalized = normalizeAppearance(settings);
  const palette = buildBrandPalette(normalized.primary_color);
  const auto = buildAutoColors(normalized.theme_mode, palette);

  return {
    sidebar_bg: normalized.sidebar_bg || auto.sidebar_bg,
    sidebar_text: normalized.sidebar_text || auto.sidebar_text,
    sidebar_active_bg: normalized.sidebar_active_bg || auto.sidebar_active_bg,
    sidebar_active_text: normalized.sidebar_active_text || auto.sidebar_active_text,
    navbar_bg: normalized.navbar_bg || auto.navbar_bg,
    navbar_text: normalized.navbar_text || auto.navbar_text,
    dashboard_bg: normalized.dashboard_bg || auto.dashboard_bg,
    surface_bg: normalized.surface_bg || auto.surface_bg,
  };
};

export const buildAppearanceVariables = (settings: AppearanceSettings) => {
  const normalized = normalizeAppearance(settings);
  const palette = buildBrandPalette(normalized.primary_color);
  const font =
    FONT_FAMILY_OPTIONS.find((option) => option.value === normalized.font_family) ||
    FONT_FAMILY_OPTIONS[0];
  const size =
    FONT_SIZE_OPTIONS.find((option) => option.value === normalized.font_size) ||
    FONT_SIZE_OPTIONS[1];
  const colors = resolveAppearanceColors(normalized);

  return {
    '--brand-50': palette[50],
    '--brand-100': palette[100],
    '--brand-200': palette[200],
    '--brand-300': palette[300],
    '--brand-400': palette[400],
    '--brand-500': palette[500],
    '--brand-600': palette[600],
    '--brand-700': palette[700],
    '--brand-800': palette[800],
    '--brand-900': palette[900],
    '--brand-950': palette[950],
    '--app-font-family': font.stack,
    '--app-font-size': `${size.px}px`,
    '--app-page-bg': colors.dashboard_bg,
    '--app-surface-bg': colors.surface_bg,
    '--app-sidebar-bg': colors.sidebar_bg,
    '--app-sidebar-text': colors.sidebar_text,
    '--app-sidebar-active-bg': colors.sidebar_active_bg,
    '--app-sidebar-active-text': colors.sidebar_active_text,
    '--app-sidebar-hover-bg': mixHex(colors.sidebar_bg, colors.sidebar_text, 0.09),
    '--app-navbar-bg': colors.navbar_bg,
    '--app-navbar-text': colors.navbar_text,
    '--app-navbar-hover-bg': mixHex(colors.navbar_bg, colors.navbar_text, 0.09),
  };
};

export const APPEARANCE_VARIABLE_KEYS = [
  '--brand-50',
  '--brand-100',
  '--brand-200',
  '--brand-300',
  '--brand-400',
  '--brand-500',
  '--brand-600',
  '--brand-700',
  '--brand-800',
  '--brand-900',
  '--brand-950',
  '--app-font-family',
  '--app-font-size',
  '--app-page-bg',
  '--app-surface-bg',
  '--app-sidebar-bg',
  '--app-sidebar-text',
  '--app-sidebar-active-bg',
  '--app-sidebar-active-text',
  '--app-sidebar-hover-bg',
  '--app-navbar-bg',
  '--app-navbar-text',
  '--app-navbar-hover-bg',
];

export const applyAppearanceVariables = (variables: Record<string, string>) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  Object.entries(variables).forEach(([name, value]) => {
    root.style.setProperty(name, value);
  });
};

export const clearAppearanceVariables = () => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  APPEARANCE_VARIABLE_KEYS.forEach((name) => {
    root.style.removeProperty(name);
  });
};

export const applyAppearanceToDocument = (settings: AppearanceSettings) => {
  const variables = buildAppearanceVariables(settings);
  applyAppearanceVariables(variables);
  return variables;
};
