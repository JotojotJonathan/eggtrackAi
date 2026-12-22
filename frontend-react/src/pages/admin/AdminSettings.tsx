import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import Icon from '../../components/Icon';
import { Button, Card, Field, Input, PageHeader, Select } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import {
  COLOR_PALETTES,
  DEFAULT_APPEARANCE,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  applyAppearanceToDocument,
  normalizeHexColor,
} from '../../theme/appearance';
import type { AppearanceSettings, FontFamilyKey, FontSizeKey } from '../../theme/appearance';

const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const appearanceSignature = (settings: AppearanceSettings) =>
  `${normalizeHexColor(settings.primary_color)}|${settings.font_family}|${settings.font_size}`;

const AdminSettings = () => {
  const { appearance, appearanceLoading, saveAppearance, resetAppearance } = useTheme();
  const [draft, setDraft] = useState<AppearanceSettings>(appearance);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const savedAppearanceRef = useRef(appearance);

  useEffect(() => {
    savedAppearanceRef.current = appearance;
  }, [appearance]);

  useEffect(() => {
    setDraft(appearance);
  }, [appearance]);

  useEffect(() => {
    applyAppearanceToDocument(draft);
  }, [draft]);

  useEffect(
    () => () => {
      applyAppearanceToDocument(savedAppearanceRef.current);
    },
    []
  );

  const hexValid = HEX_PATTERN.test(draft.primary_color);
  const dirty = appearanceSignature(draft) !== appearanceSignature(appearance);
  const normalizedDraft = {
    ...draft,
    primary_color: normalizeHexColor(draft.primary_color),
  };

  const handleColorText = (value: string) => {
    setDraft((current) => ({
      ...current,
      primary_color: value.toUpperCase().slice(0, 7),
    }));
  };

  const handleSave = async () => {
    if (!hexValid) {
      toast.error('Enter a valid 6-digit hex color, for example #059669');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveAppearance(normalizedDraft);
      setDraft(saved);
      toast.success('Appearance saved');
    } catch (error: unknown) {
      const message =
        (error as { response?: { data?: { detail?: string; primary_color?: string[] } } })?.response?.data
          ?.detail ||
        (error as { response?: { data?: { primary_color?: string[] } } })?.response?.data
          ?.primary_color?.[0] ||
        'Could not save appearance settings';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(appearance);
    toast('Preview reverted to the saved appearance');
  };

  const handleReset = async () => {
    if (!window.confirm('Reset appearance to the default theme for all users?')) return;
    setResetting(true);
    try {
      const saved = await resetAppearance();
      setDraft(saved);
      toast.success('Appearance reset to defaults');
    } catch {
      toast.error('Could not reset appearance settings');
    } finally {
      setResetting(false);
    }
  };

  if (appearanceLoading) {
    return (
      <div>
        <PageHeader title="Appearance" description="Customize the shared look and feel of EggTrack." icon="settings" />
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
        description="Customize the primary color and typography for everyone using EggTrack."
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

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                <Icon name="settings" className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">Primary color</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Used for buttons, links, active navigation, focus rings, and highlights. Status colors stay
                  semantic.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-4 gap-3 sm:grid-cols-8">
              {COLOR_PALETTES.map((palette) => {
                const selected = normalizeHexColor(draft.primary_color) === palette.value;
                return (
                  <button
                    key={palette.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, primary_color: palette.value })}
                    className={`group flex flex-col items-center gap-2 rounded-xl border p-2 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      selected
                        ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200'
                        : 'border-slate-200 text-slate-600 hover:border-brand-300 dark:border-slate-700 dark:text-slate-300'
                    }`}
                    aria-pressed={selected}
                  >
                    <span
                      className="flex h-9 w-full items-center justify-center rounded-lg shadow-sm ring-1 ring-black/5"
                      style={{ backgroundColor: palette.value }}
                    >
                      {selected && <Icon name="check" className="h-4 w-4 text-white" />}
                    </span>
                    <span>{palette.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
              <Field label="Custom color" hint="Pick any color">
                <input
                  type="color"
                  value={hexValid ? draft.primary_color : DEFAULT_APPEARANCE.primary_color}
                  onChange={(event) => setDraft({ ...draft, primary_color: event.target.value.toUpperCase() })}
                  className="h-[38px] w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                  aria-label="Pick a custom primary color"
                />
              </Field>
              <Field
                label="Hex value"
                hint={hexValid ? `Current color: ${draft.primary_color}` : 'Use a 6-digit hex color such as #059669'}
              >
                <Input
                  value={draft.primary_color}
                  onChange={(event) => handleColorText(event.target.value)}
                  placeholder="#059669"
                  maxLength={7}
                  spellCheck={false}
                  aria-invalid={!hexValid}
                />
              </Field>
            </div>
            {!hexValid && (
              <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                Enter a valid hex color to save.
              </p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                <Icon name="eye" className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">Typography</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Changes the font family and base text size across the interface.
                </p>
              </div>
            </div>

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

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <p className="text-lg font-semibold text-slate-900 dark:text-white">
                Fresh eggs, delivered on time.
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                This is how body text looks with the selected font and size. The quick brown fox jumps over the
                lazy dog. 0123456789
              </p>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleSave} icon="check" disabled={saving || resetting || !dirty || !hexValid}>
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
            <Button variant="outline" icon="x" onClick={handleDiscard} disabled={saving || resetting || !dirty}>
              Discard preview
            </Button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {dirty ? 'Preview is not saved yet.' : 'Saved appearance is live.'}
            </span>
          </div>
        </div>

        <div className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Live preview</p>
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                  {draft.font_size}
                </span>
              </div>
            </div>
            <div className="space-y-4 p-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/40">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s production</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">1,248 eggs</p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                  <Icon name="egg" className="h-5 w-5" />
                </span>
              </div>
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 dark:border-brand-900 dark:bg-brand-950/50">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                  Next delivery
                </p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Order EGG-2026-0042 is ready for dispatch.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon="orders">
                  View orders
                </Button>
                <Button size="sm" variant="outline" icon="truck">
                  Assign delivery
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-200">
                  Active
                </span>
                <a href="#preview" className="text-sm font-medium text-brand-600 underline-offset-2 hover:underline dark:text-brand-400">
                  Brand link
                </a>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-sm font-medium text-slate-900 dark:text-white">Sample card title</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Font and color changes apply immediately.
                </p>
              </div>
            </div>
          </Card>
          <p className="px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            The selected brand color is automatically shaded to keep white button text readable. Light and dark
            mode preferences remain per device.
          </p>
        </div>
      </div>
    </div>
  );
};

export default AdminSettings;
