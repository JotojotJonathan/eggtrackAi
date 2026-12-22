import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import Icon from '../../components/Icon';
import type { IconName } from '../../components/Icon';
import ColorField from '../../components/ColorField';
import { Button, Card, Field, PageHeader, Select } from '../../components/ui';
import { useAdminAppearance } from '../../context/AdminAppearanceContext';
import {
  COLOR_PALETTES,
  DEFAULT_APPEARANCE,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  NAVIGATION_PRESETS,
  OPTIONAL_COLOR_FIELDS,
  SURFACE_PRESETS,
  TEXT_PRESETS,
  normalizeAppearance,
  resolveAppearanceColors,
} from '../../theme/appearance';
import type {
  AppearanceColorKey,
  AppearanceSettings,
  FontFamilyKey,
  FontSizeKey,
  ThemeMode,
} from '../../theme/appearance';

const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const appearanceSignature = (settings: AppearanceSettings) =>
  JSON.stringify({
    theme_mode: settings.theme_mode,
    primary_color: settings.primary_color.toUpperCase(),
    font_family: settings.font_family,
    font_size: settings.font_size,
    ...OPTIONAL_COLOR_FIELDS.reduce<Record<string, string>>((values, field) => {
      values[field] = settings[field].toUpperCase();
      return values;
    }, {}),
  });

const getErrorMessage = (error: unknown) => {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
  if (!data) return 'Could not save appearance settings';
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data.error === 'string') return data.error;
  const firstValue = Object.values(data)[0];
  if (Array.isArray(firstValue) && typeof firstValue[0] === 'string') return firstValue[0];
  if (typeof firstValue === 'string') return firstValue;
  return 'Could not save appearance settings';
};

const SectionHeading = ({
  icon,
  title,
  description,
}: {
  icon: IconName;
  title: string;
  description: string;
}) => (
  <div className="flex items-start gap-3">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
      <Icon name={icon} className="h-4 w-4" />
    </span>
    <div>
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
    </div>
  </div>
);

const AdminSettings = () => {
  const { appearance, appearanceLoading, saveAppearance, resetAppearance, previewAppearance } =
    useAdminAppearance();
  const [draft, setDraft] = useState<AppearanceSettings>(appearance);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const savedAppearanceRef = useRef(appearance);

  useEffect(() => {
    savedAppearanceRef.current = appearance;
    setDraft(appearance);
  }, [appearance]);

  useEffect(() => {
    previewAppearance(draft);
  }, [draft, previewAppearance]);

  useEffect(
    () => () => {
      previewAppearance(savedAppearanceRef.current);
    },
    [previewAppearance]
  );

  const primaryValid = HEX_PATTERN.test(draft.primary_color);
  const invalidColorField = OPTIONAL_COLOR_FIELDS.find(
    (field) => draft[field] !== '' && !HEX_PATTERN.test(draft[field])
  );
  const colorsValid = !invalidColorField;
  const dirty = appearanceSignature(draft) !== appearanceSignature(appearance);
  const normalizedDraft = normalizeAppearance(draft);
  const effectiveColors = resolveAppearanceColors(normalizedDraft);

  const updateColor = (field: AppearanceColorKey, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const setThemeMode = (theme_mode: ThemeMode) => {
    setDraft((current) => ({ ...current, theme_mode }));
  };

  const handleSave = async () => {
    if (!primaryValid) {
      toast.error('Enter a valid 6-digit hex color for the brand accent');
      return;
    }
    if (!colorsValid) {
      toast.error('Enter valid 6-digit hex colors or use auto for color fields');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveAppearance(normalizedDraft);
      setDraft(saved);
      toast.success('Admin appearance saved');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(appearance);
    toast('Preview reverted to the saved appearance');
  };

  const handleReset = async () => {
    if (!window.confirm('Reset Admin Panel appearance to the default theme?')) return;
    setResetting(true);
    try {
      const saved = await resetAppearance();
      setDraft(saved);
      toast.success('Admin appearance reset to defaults');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error));
    } finally {
      setResetting(false);
    }
  };

  if (appearanceLoading) {
    return (
      <div>
        <PageHeader
          title="Appearance"
          description="Applies to the Admin Panel only."
          icon="settings"
        />
        <Card className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading appearance settings...
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Appearance"
        description="Applies to the Admin Panel only. Buyer, worker, delivery, and login screens keep their existing design."
        icon="settings"
        actions={
          <Button
            variant="outline"
            icon="refresh"
            onClick={handleReset}
            disabled={resetting || saving}
          >
            {resetting ? 'Resetting...' : 'Reset to defaults'}
          </Button>
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeading
              icon="settings"
              title="Theme & brand"
              description="Choose the Admin Panel color mode and accent color for buttons, links, and highlights."
            />

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {(['light', 'dark'] as ThemeMode[]).map((mode) => {
                const selected = draft.theme_mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setThemeMode(mode)}
                    aria-pressed={selected}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      selected
                        ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200'
                        : 'border-slate-200 text-slate-700 hover:border-brand-300 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                        mode === 'light'
                          ? 'bg-amber-50 text-amber-600'
                          : 'bg-slate-900 text-slate-100'
                      }`}
                    >
                      <Icon name={mode === 'light' ? 'sun' : 'moon'} className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">
                        {mode === 'light' ? 'Light mode' : 'Dark mode'}
                      </span>
                      <span className="block text-xs opacity-70">
                        {mode === 'light' ? 'Bright workspace' : 'Dim workspace'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <ColorField
                label="Brand accent"
                hint="Used for primary buttons, links, focus rings, and active highlights."
                value={draft.primary_color}
                fallback={DEFAULT_APPEARANCE.primary_color}
                presets={COLOR_PALETTES}
                onChange={(value) => setDraft({ ...draft, primary_color: value })}
                error={primaryValid ? undefined : 'Enter a valid 6-digit hex color.'}
              />
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeading
              icon="eye"
              title="Typography"
              description="Set the Admin Panel font family and base text size."
            />

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Font family">
                <Select
                  value={draft.font_family}
                  onChange={(event) =>
                    setDraft({ ...draft, font_family: event.target.value as FontFamilyKey })
                  }
                >
                  {FONT_FAMILY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Text size">
                <Select
                  value={draft.font_size}
                  onChange={(event) =>
                    setDraft({ ...draft, font_size: event.target.value as FontSizeKey })
                  }
                >
                  {FONT_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} ({option.px}px)
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                Fresh eggs, delivered on time.
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                This is how Admin Panel body text looks with the selected font and size. 0123456789
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeading
              icon="dashboard"
              title="Sidebar colors"
              description="Customize the Admin Panel sidebar background, labels, and active navigation item."
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ColorField
                label="Background"
                value={draft.sidebar_bg}
                fallback={effectiveColors.sidebar_bg}
                presets={NAVIGATION_PRESETS}
                onChange={(value) => updateColor('sidebar_bg', value)}
                onAuto={() => updateColor('sidebar_bg', '')}
              />
              <ColorField
                label="Text"
                value={draft.sidebar_text}
                fallback={effectiveColors.sidebar_text}
                presets={TEXT_PRESETS}
                onChange={(value) => updateColor('sidebar_text', value)}
                onAuto={() => updateColor('sidebar_text', '')}
              />
              <ColorField
                label="Active background"
                value={draft.sidebar_active_bg}
                fallback={effectiveColors.sidebar_active_bg}
                presets={COLOR_PALETTES}
                onChange={(value) => updateColor('sidebar_active_bg', value)}
                onAuto={() => updateColor('sidebar_active_bg', '')}
              />
              <ColorField
                label="Active text"
                value={draft.sidebar_active_text}
                fallback={effectiveColors.sidebar_active_text}
                presets={TEXT_PRESETS}
                onChange={(value) => updateColor('sidebar_active_text', value)}
                onAuto={() => updateColor('sidebar_active_text', '')}
              />
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeading
              icon="reports"
              title="Navbar colors"
              description="Customize the Admin Panel top bar background and text."
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ColorField
                label="Background"
                value={draft.navbar_bg}
                fallback={effectiveColors.navbar_bg}
                presets={NAVIGATION_PRESETS}
                onChange={(value) => updateColor('navbar_bg', value)}
                onAuto={() => updateColor('navbar_bg', '')}
              />
              <ColorField
                label="Text"
                value={draft.navbar_text}
                fallback={effectiveColors.navbar_text}
                presets={TEXT_PRESETS}
                onChange={(value) => updateColor('navbar_text', value)}
                onAuto={() => updateColor('navbar_text', '')}
              />
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeading
              icon="inventory"
              title="Dashboard & background"
              description="Set the Admin Panel page background and card surface color."
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ColorField
                label="Page background"
                value={draft.dashboard_bg}
                fallback={effectiveColors.dashboard_bg}
                presets={SURFACE_PRESETS}
                onChange={(value) => updateColor('dashboard_bg', value)}
                onAuto={() => updateColor('dashboard_bg', '')}
              />
              <ColorField
                label="Card surface"
                value={draft.surface_bg}
                fallback={effectiveColors.surface_bg}
                presets={SURFACE_PRESETS}
                onChange={(value) => updateColor('surface_bg', value)}
                onAuto={() => updateColor('surface_bg', '')}
              />
            </div>
          </Card>

          {!colorsValid && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              Enter valid 6-digit hex colors or use auto before saving.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={handleSave}
              icon="check"
              disabled={saving || resetting || !dirty || !primaryValid || !colorsValid}
            >
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
            <Button
              variant="outline"
              icon="x"
              onClick={handleDiscard}
              disabled={saving || resetting || !dirty}
            >
              Discard preview
            </Button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {dirty ? 'Preview is not saved yet.' : 'Saved Admin Panel appearance is live.'}
            </span>
          </div>
        </div>

        <div className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Live preview</p>
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                  {draft.theme_mode === 'dark' ? 'Dark' : 'Light'}
                </span>
              </div>
            </div>

            <div className="p-4">
              <div className="overflow-hidden rounded-xl border border-slate-200 shadow-inner dark:border-slate-800">
                <div className="flex h-56">
                  <div className="hidden w-24 shrink-0 flex-col bg-app-sidebar p-2.5 text-app-sidebar-text sm:flex">
                    <div className="flex items-center gap-1.5 px-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-brand-500" />
                      <span className="text-[10px] font-bold">EggTrack</span>
                    </div>
                    <div className="mt-4 space-y-1">
                      <div className="rounded-md bg-app-sidebar-active px-2 py-1 text-[10px] font-semibold text-app-sidebar-active-text">
                        Dashboard
                      </div>
                      <div className="px-2 py-1 text-[10px] opacity-80">Production</div>
                      <div className="px-2 py-1 text-[10px] opacity-80">Orders</div>
                      <div className="px-2 py-1 text-[10px] opacity-80">Buyers</div>
                    </div>
                    <div className="mt-auto rounded-md bg-app-sidebar-hover px-2 py-1.5 text-[9px] opacity-80">
                      Administrator
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col bg-app-page">
                    <div className="flex h-8 shrink-0 items-center justify-between border-b border-slate-200 bg-app-navbar px-3 text-app-navbar-text dark:border-slate-800">
                      <span className="text-[10px] font-medium">Admin workspace</span>
                      <span className="h-2 w-2 rounded-full bg-brand-500" />
                    </div>

                    <div className="flex-1 space-y-2 overflow-hidden p-3">
                      <div className="rounded-lg border border-slate-200 bg-app-surface p-2.5 shadow-sm dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              Today&apos;s production
                            </p>
                            <p className="text-base font-bold text-slate-900 dark:text-white">
                              1,248 eggs
                            </p>
                          </div>
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                            <Icon name="egg" className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-brand-200 bg-brand-50 p-2 text-[10px] font-medium text-brand-800 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-200">
                        Brand accent sample
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-brand-600 px-2 py-1 text-[10px] font-semibold text-white">
                          View orders
                        </span>
                        <span className="rounded-md border border-slate-300 px-2 py-1 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          Reports
                        </span>
                        <span className="text-[10px] font-medium text-brand-600 underline-offset-2 dark:text-brand-400">
                          Brand link
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <p className="px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Admin appearance is stored in the database and applies only inside the Admin Panel. Buyer,
            worker, delivery, and login screens are not affected.
          </p>
        </div>
      </div>
    </div>
  );
};

export default AdminSettings;
