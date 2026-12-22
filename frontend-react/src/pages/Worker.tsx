import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  createProduction,
  deleteProduction,
  getProductions,
  getTomorrowForecast,
  updateProduction,
} from '../api/api';
import type {
  EggGrade,
  EggSize,
  Forecast,
  Production,
  ProductionInput,
} from '../api/api';
import TrayQuantityInput from '../components/TrayQuantityInput';
import {
  EMPTY_TRAY_QUANTITY,
  eggsToTrayQuantity,
  trayQuantityToEggs,
} from '../components/trayQuantity';
import type { TrayQuantityValue } from '../components/trayQuantity';
import { Button, Card, EmptyState, Input, LoadingRegion, Skeleton, Textarea } from '../components/ui';
import toast from 'react-hot-toast';

const SIZES: { value: EggSize; label: string; shortLabel: string }[] = [
  { value: 'PEEWEE', label: 'Peewee', shortLabel: 'P' },
  { value: 'SMALL', label: 'Small', shortLabel: 'S' },
  { value: 'MEDIUM', label: 'Medium', shortLabel: 'M' },
  { value: 'LARGE', label: 'Large', shortLabel: 'L' },
  { value: 'XL', label: 'Extra Large', shortLabel: 'XL' },
  { value: 'JUMBO', label: 'Jumbo', shortLabel: 'J' },
];

const GRADES: {
  value: EggGrade;
  label: string;
  accent: string;
  dot: string;
}[] = [
  {
    value: 'GOOD',
    label: 'Good',
    accent: 'text-emerald-700 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  {
    value: 'DIRTY',
    label: 'Dirty',
    accent: 'text-amber-700 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  {
    value: 'BROKEN',
    label: 'Broken',
    accent: 'text-red-700 dark:text-red-400',
    dot: 'bg-red-500',
  },
];

type CountMap = Record<string, TrayQuantityValue>;

const countKey = (size: EggSize, grade: EggGrade) => `${size}:${grade}`;

const getTodayISO = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const emptyForm = () => ({
  date: getTodayISO(),
  batch_name: 'Main Batch',
  man_hours: '',
  notes: '',
});

const formatTrays = (eggs: number) => {
  const trays = eggs / 30;
  return Number.isInteger(trays) ? String(trays) : trays.toFixed(2);
};

const getErrorMessage = (error: any) => {
  const data = error?.response?.data;
  if (data && typeof data === 'object') {
    return Object.values(data).flat().join(', ');
  }
  return error?.message || 'Something went wrong';
};

const Worker = () => {
  const [formData, setFormData] = useState(emptyForm);
  const [counts, setCounts] = useState<CountMap>({});
  const [history, setHistory] = useState<Production[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [forecastLoading, setForecastLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingLegacy, setEditingLegacy] = useState(false);

  const loadHistory = async () => {
    try {
      const res = await getProductions();
      setHistory(res.data.slice(0, 30));
    } catch (error) {
      console.error('Error loading history:', error);
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadForecast = async () => {
    setForecastLoading(true);
    try {
      const res = await getTomorrowForecast();
      setForecast(res.data);
    } catch (error: any) {
      if (error.response?.status !== 404) {
        console.error('Error loading forecast:', error);
      }
      setForecast(null);
    } finally {
      setForecastLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    const loadInitialData = async () => {
      try {
        const res = await getProductions();
        if (active) setHistory(res.data.slice(0, 30));
      } catch (error) {
        console.error('Error loading history:', error);
      } finally {
        if (active) setHistoryLoading(false);
      }

      try {
        const res = await getTomorrowForecast();
        if (active) setForecast(res.data);
      } catch (error: any) {
        if (error.response?.status !== 404) {
          console.error('Error loading forecast:', error);
        }
        if (active) setForecast(null);
      } finally {
        if (active) setForecastLoading(false);
      }
    };

    loadInitialData();
    return () => {
      active = false;
    };
  }, []);

  const totals = useMemo(() => {
    let total = 0;
    let good = 0;
    let dirty = 0;
    let broken = 0;

    SIZES.forEach((size) => {
      GRADES.forEach((grade) => {
        const eggs = trayQuantityToEggs(
          counts[countKey(size.value, grade.value)] || EMPTY_TRAY_QUANTITY
        );
        total += eggs;
        if (grade.value === 'GOOD') good += eggs;
        if (grade.value === 'DIRTY') dirty += eggs;
        if (grade.value === 'BROKEN') broken += eggs;
      });
    });

    return { total, good, dirty, broken, trays: total / 30 };
  }, [counts]);

  const updateCount = (
    size: EggSize,
    grade: EggGrade,
    value: TrayQuantityValue
  ) => {
    setCounts((prev) => ({ ...prev, [countKey(size, grade)]: value }));
  };

  const rowTotals = useMemo(() => {
    const result: Record<string, number> = {};
    SIZES.forEach((size) => {
      result[size.value] = GRADES.reduce(
        (sum, grade) =>
          sum +
          trayQuantityToEggs(
            counts[countKey(size.value, grade.value)] || EMPTY_TRAY_QUANTITY
          ),
        0
      );
    });
    return result;
  }, [counts]);

  const resetForm = () => {
    setFormData(emptyForm());
    setCounts({});
    setEditingId(null);
    setEditingLegacy(false);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!formData.date) {
      toast.error('Please select a date');
      return;
    }

    if (totals.total <= 0) {
      toast.error('Enter at least one egg count');
      return;
    }

    const size_counts: ProductionInput['size_counts'] = [];
    SIZES.forEach((size) => {
      GRADES.forEach((grade) => {
        const count = trayQuantityToEggs(
          counts[countKey(size.value, grade.value)] || EMPTY_TRAY_QUANTITY
        );
        if (count > 0) {
          size_counts.push({
            egg_size: size.value,
            grade: grade.value,
            count,
          });
        }
      });
    });

    const payload: ProductionInput = {
      date: formData.date,
      batch_name: formData.batch_name.trim() || 'Main Batch',
      man_hours: formData.man_hours === '' ? 0 : formData.man_hours,
      notes: formData.notes.trim(),
      size_counts,
    };

    setLoading(true);
    try {
      if (editingId) {
        await updateProduction(editingId, payload);
        toast.success('Production updated');
      } else {
        await createProduction(payload);
        toast.success('Production recorded');
      }

      resetForm();
      await Promise.all([loadHistory(), loadForecast()]);
    } catch (error: any) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (record: Production) => {
    setEditingId(record.id);
    setFormData({
      date: record.date,
      batch_name: record.batch_name || 'Main Batch',
      man_hours: record.man_hours ?? '',
      notes: record.notes || '',
    });

    const nextCounts: CountMap = {};
    let hasSizeCounts = false;

    (record.size_counts || []).forEach((row) => {
      const count = Number(row.count) || 0;
      if (count > 0) {
        nextCounts[countKey(row.egg_size, row.grade)] =
          eggsToTrayQuantity(count);
        hasSizeCounts = true;
      }
    });

    setCounts(nextCounts);
    setEditingLegacy(!hasSizeCounts && Number(record.total_eggs) > 0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this production record?')) return;

    try {
      await deleteProduction(id);
      toast.success('Record deleted');
      if (editingId === id) resetForm();
      await loadHistory();
    } catch (error: any) {
      toast.error(getErrorMessage(error));
    }
  };

  const handleChange = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-3">
      <Card className="p-4 lg:p-6 xl:col-span-2">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white lg:text-2xl">
              {editingId ? 'Edit production record' : "Record today's production"}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Enter counts per size and grade. Totals are calculated automatically.
            </p>
          </div>
          {totals.total > 0 && (
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right dark:bg-emerald-950">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {totals.total}
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                eggs · {formatTrays(totals.total)} trays
              </p>
            </div>
          )}
        </div>

        {editingId && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Editing record #{editingId}. Click Cancel to stop editing.
          </div>
        )}

        {editingLegacy && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            This record has no per-size breakdown. Enter size counts below to
            replace the old totals when you save.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Date <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                name="date"
                value={formData.date}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Hen house / batch
              </label>
              <Input
                type="text"
                name="batch_name"
                value={formData.batch_name}
                onChange={handleChange}
                placeholder="e.g., Hen House A"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Man-hours
              </label>
              <Input
                type="number"
                name="man_hours"
                value={formData.man_hours}
                onChange={handleChange}
                min={0}
                step={0.25}
                placeholder="0"
              />
            </div>
          </div>

          <div className="mt-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Egg counts by size and grade
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter whole trays and loose pieces. 30 eggs per tray.
                </p>
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Total: {totals.total} eggs · {formatTrays(totals.total)} trays
              </p>
            </div>

            <div className="mt-3 space-y-3">
              {SIZES.map((size) => (
                <div
                  key={size.value}
                  className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        {size.shortLabel}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {size.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Size {size.shortLabel}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {rowTotals[size.value] || 0} eggs ·{' '}
                      {formatTrays(rowTotals[size.value] || 0)} trays
                    </p>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {GRADES.map((grade) => (
                      <div key={grade.value}>
                        <label
                          className={`mb-1 flex items-center gap-1.5 text-xs font-semibold ${grade.accent}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${grade.dot}`}
                          />
                          {grade.label}
                        </label>
                        <TrayQuantityInput
                          compact
                          value={
                            counts[countKey(size.value, grade.value)] ||
                            EMPTY_TRAY_QUANTITY
                          }
                          onChange={(value) =>
                            updateCount(size.value, grade.value, value)
                          }
                          ariaLabel={`${size.label} ${grade.label}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total eggs
              </p>
              <p className="text-xl font-bold text-slate-900 dark:text-white">
                {totals.total}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/60">
              <p className="text-[11px] uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Good
              </p>
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                {totals.good}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/60">
              <p className="text-[11px] uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Dirty
              </p>
              <p className="text-xl font-bold text-amber-700 dark:text-amber-300">
                {totals.dirty}
              </p>
            </div>
            <div className="rounded-xl bg-red-50 p-3 dark:bg-red-950/60">
              <p className="text-[11px] uppercase tracking-wide text-red-700 dark:text-red-400">
                Broken
              </p>
              <p className="text-xl font-bold text-red-700 dark:text-red-300">
                {totals.broken}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Notes (optional)
            </label>
            <Textarea
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows={2}
              placeholder="Any observations for this batch?"
            />
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              size="lg"
              disabled={loading}
              className="flex-1"
            >
              {loading
                ? 'Saving...'
                : editingId
                  ? 'Update record'
                  : 'Save production'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" size="lg" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </Card>

      <div className="space-y-4 lg:space-y-6">
        <Card className="p-4 lg:p-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Tomorrow&apos;s forecast
          </h3>
          {forecastLoading ? (
            <LoadingRegion label="Loading tomorrow's forecast..." className="mt-3">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="mt-1.5 h-4 w-12" />
              <Skeleton className="mt-2 h-4 w-36" />
            </LoadingRegion>
          ) : forecast ? (
            <div className="mt-3">
              <p className="text-3xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {forecast.forecasted_eggs}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">eggs</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Confidence: {(forecast.confidence_score * 100).toFixed(1)}%
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No forecast available yet.
            </p>
          )}
        </Card>

        <Card className="p-4 lg:p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent history
            </h3>
          </div>

          <div className="mt-3 max-h-96 overflow-auto">
            {historyLoading ? (
              <LoadingRegion label="Loading production history...">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-2 py-2">Date</th>
                      <th className="px-2 py-2">Batch</th>
                      <th className="px-2 py-2 text-right">Total</th>
                      <th className="px-2 py-2 text-right">Good</th>
                      <th className="px-2 py-2 text-right">Dirty</th>
                      <th className="px-2 py-2 text-right">Broken</th>
                      <th className="px-2 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <tr key={index}>
                        <td className="px-2 py-3"><Skeleton className="h-3.5 w-20" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-3.5 w-24" /></td>
                        <td className="px-2 py-3"><Skeleton className="ml-auto h-3.5 w-12" /></td>
                        <td className="px-2 py-3"><Skeleton className="ml-auto h-3.5 w-12" /></td>
                        <td className="px-2 py-3"><Skeleton className="ml-auto h-3.5 w-12" /></td>
                        <td className="px-2 py-3"><Skeleton className="ml-auto h-3.5 w-12" /></td>
                        <td className="px-2 py-3"><Skeleton className="ml-auto h-6 w-24 rounded-md" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </LoadingRegion>
            ) : history.length === 0 ? (
              <EmptyState icon="egg" title="No records yet" description="Your saved production entries will show here." />
            ) : (
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Batch</th>
                    <th className="px-2 py-2 text-right">Total</th>
                    <th className="px-2 py-2 text-right">Good</th>
                    <th className="px-2 py-2 text-right">Dirty</th>
                    <th className="px-2 py-2 text-right">Broken</th>
                    <th className="px-2 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((record) => (
                    <tr
                      key={record.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-2 py-2 text-slate-700 dark:text-slate-300">
                        {record.date}
                      </td>
                      <td className="px-2 py-2 text-xs text-slate-600 dark:text-slate-400">
                        {record.batch_name || 'Main'}
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-slate-900 dark:text-white">
                        {record.total_eggs}
                      </td>
                      <td className="px-2 py-2 text-right text-emerald-700 dark:text-emerald-400">
                        {record.good_eggs}
                      </td>
                      <td className="px-2 py-2 text-right text-amber-700 dark:text-amber-400">
                        {record.dirty_eggs}
                      </td>
                      <td className="px-2 py-2 text-right text-red-700 dark:text-red-400">
                        {record.broken_eggs}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEdit(record)}
                            className="rounded-md px-2 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(record.id)}
                            className="rounded-md px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};

export default Worker;
