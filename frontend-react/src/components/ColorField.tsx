import { Input } from './ui';
import Icon from './Icon';

interface ColorFieldProps {
  label: string;
  hint?: string;
  value: string;
  fallback: string;
  presets: { name: string; value: string }[];
  onChange: (value: string) => void;
  onAuto?: () => void;
  error?: string;
}

const normalize = (value: string) => value.trim().toUpperCase();

const ColorField = ({
  label,
  hint,
  value,
  fallback,
  presets,
  onChange,
  onAuto,
  error,
}: ColorFieldProps) => {
  const isAuto = !value;
  const shownValue = value || fallback;
  const isHex = /^#[0-9A-Fa-f]{6}$/.test(value || fallback);
  const effective = isHex ? normalize(shownValue) : fallback;

  return (
    <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{label}</p>
            {isAuto && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                Auto
              </span>
            )}
          </div>
          {hint && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        {!isAuto && onAuto && (
          <button
            type="button"
            onClick={onAuto}
            className="shrink-0 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Use auto
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {presets.map((preset) => {
          const selected = effective === preset.value.toUpperCase();
          return (
            <button
              key={`${label}-${preset.value}`}
              type="button"
              onClick={() => onChange(preset.value)}
              title={preset.name}
              aria-label={`${label}: ${preset.name}`}
              aria-pressed={selected}
              className={`h-7 w-7 rounded-full ring-2 ring-offset-2 transition focus:outline-none focus-visible:ring-brand-500 dark:ring-offset-slate-900 ${
                selected ? 'ring-brand-500' : 'ring-transparent hover:ring-slate-300 dark:hover:ring-slate-600'
              }`}
              style={{ backgroundColor: preset.value }}
            >
              {selected && (
                <Icon
                  name="check"
                  className={`mx-auto h-3.5 w-3.5 ${
                    preset.value === '#FFFFFF' || preset.value === '#F8FAFC' || preset.value === '#F1F5F9'
                      ? 'text-slate-700'
                      : 'text-white'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-[46px_minmax(0,1fr)] gap-2">
        <input
          type="color"
          value={effective.toLowerCase()}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="h-[38px] w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
          aria-label={`Pick ${label.toLowerCase()} color`}
        />
        <Input
          value={shownValue}
          onChange={(event) => onChange(event.target.value.toUpperCase().slice(0, 7))}
          onFocus={(event) => event.target.select()}
          placeholder="#059669"
          maxLength={7}
          spellCheck={false}
          aria-invalid={Boolean(error)}
        />
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default ColorField;
