export type FontFamilyKey = 'system' | 'arial' | 'verdana' | 'trebuchet' | 'georgia' | 'mono';
export type FontSizeKey = 'small' | 'medium' | 'large' | 'xlarge';

export interface AppearanceSettings {
  id?: number;
  primary_color: string;
  font_family: FontFamilyKey;
  font_size: FontSizeKey;
  updated_at?: string;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  primary_color: '#059669',
  font_family: 'system',
  font_size: 'medium',
};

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

export const normalizeHexColor = (value: string) => {
  const color = value.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color.toUpperCase() : DEFAULT_APPEARANCE.primary_color;
};

const hexToRgb = (hex: string) => {
  const value = normalizeHexColor(hex).slice(1);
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

export const buildAppearanceVariables = (settings: AppearanceSettings) => {
  const palette = buildBrandPalette(settings.primary_color);
  const font =
    FONT_FAMILY_OPTIONS.find((option) => option.value === settings.font_family) ||
    FONT_FAMILY_OPTIONS[0];
  const size =
    FONT_SIZE_OPTIONS.find((option) => option.value === settings.font_size) ||
    FONT_SIZE_OPTIONS[1];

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
  };
};

export const applyAppearanceVariables = (variables: Record<string, string>) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  Object.entries(variables).forEach(([name, value]) => {
    root.style.setProperty(name, value);
  });
  if (variables['--app-font-size']) {
    root.style.fontSize = variables['--app-font-size'];
  }
};

export const applyAppearanceToDocument = (settings: AppearanceSettings) => {
  const variables = buildAppearanceVariables(settings);
  applyAppearanceVariables(variables);
  return variables;
};
