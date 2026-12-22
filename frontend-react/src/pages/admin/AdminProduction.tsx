import { useEffect, useMemo, useState } from 'react';
import { getInventory, getProductions } from '../../api/api';
import type { EggSize, Production } from '../../api/api';
import ExportButton from '../../components/ExportButton';
import StatusPill from '../../components/StatusPill';
import { Button, Card, EmptyState, Input, PageHeader, Select, Spinner } from '../../components/ui';
import { EXPORT_URLS } from '../../api/api';
import toast from 'react-hot-toast';

const SIZE_ORDER: { value: EggSize; shortLabel: string; label: string }[] = [
  { value: 'PEEWEE', shortLabel: 'P', label: 'Peewee' },
  { value: 'SMALL', shortLabel: 'S', label: 'Small' },
  { value: 'MEDIUM', shortLabel: 'M', label: 'Medium' },
  { value: 'LARGE', shortLabel: 'L', label: 'Large' },
  { value: 'XL', shortLabel: 'XL', label: 'Extra Large' },
  { value: 'JUMBO', shortLabel: 'J', label: 'Jumbo' },
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const formatTrays = (value: number) => {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
};

const AdminProduction = () => {
  const [records, setRecords] = useState<Production[]>([]);
  const [inventoryTrays, setInventoryTrays] = useState(0);
  const [inventorySold, setInventorySold] = useState(0);
  const [currentYear, setCurrentYear] = useState(() => new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [filterYear, setFilterYear] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterDate, setFilterDate] = useState('');

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentYear(new Date().getFullYear());
    }, 60_000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      const [productionResult, inventoryResult] = await Promise.allSettled([
        getProductions(),
        getInventory(),
      ]);

      if (!active) return;

      if (productionResult.status === 'fulfilled') {
        setRecords(productionResult.value.data);
      } else {
        toast.error('Failed to load production records');
      }

      if (inventoryResult.status === 'fulfilled') {
        const inventory = inventoryResult.value.data;
        setInventoryTrays(Number(inventory.trays_available) || 0);
        setInventorySold(
          Number(inventory.sold) ||
            (inventory.by_size || []).reduce(
              (sum, row) => sum + Number(row.sold_eggs || 0),
              0
            )
        );
      }

      setLoading(false);
    };

    loadData();
    return () => {
      active = false;
    };
  }, []);

  const years = useMemo(
    () =>
      Array.from(
        new Set(
          records
            .map((record) => record.date?.slice(0, 4))
            .filter((year): year is string => Boolean(year))
        )
      ).sort((a, b) => b.localeCompare(a)),
    [records]
  );

  const filteredRecords = useMemo(
    () =>
      records.filter((record) => {
        const date = record.date || '';
        if (filterDate && date !== filterDate) return false;
        if (filterYear && date && !date.startsWith(filterYear)) return false;
        if (filterMonth && date.slice(5, 7) !== filterMonth.padStart(2, '0')) {
          return false;
        }
        return true;
      }),
    [records, filterDate, filterYear, filterMonth]
  );

  const summary = useMemo(() => {
    const totalEggs = filteredRecords.reduce(
      (sum, record) => sum + Number(record.total_eggs || 0),
      0
    );
    return {
      totalEggs,
      trays: Math.floor(totalEggs / 30),
      pieces: totalEggs % 30,
    };
  }, [filteredRecords]);

  const getSizeBreakdown = (record: Production) => {
    const counts: Partial<Record<EggSize, number>> = {};
    (record.size_counts || []).forEach((row) => {
      counts[row.egg_size] =
        (counts[row.egg_size] || 0) + Number(row.count || 0);
    });

    return SIZE_ORDER.map((size) => ({
      ...size,
      count: counts[size.value] || 0,
    })).filter((size) => size.count > 0);
  };

  const clearFilters = () => {
    setFilterYear('');
    setFilterMonth('');
    setFilterDate('');
  };

  return (
    <div>
      <PageHeader
        title="Production records"
        description="Daily egg harvest per batch with size breakdown."
        icon="egg"
        actions={<ExportButton url={EXPORT_URLS.production} filename="production.csv" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            value={filterYear}
            onChange={(event) => setFilterYear(event.target.value)}
            aria-label="Filter by year"
          >
            <option value="">All years</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </Select>

          <Select
            value={filterMonth}
            onChange={(event) => setFilterMonth(event.target.value)}
            aria-label="Filter by month"
          >
            <option value="">All months</option>
            {MONTHS.map((month, index) => (
              <option key={month} value={String(index + 1)}>
                {month}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
            aria-label="Filter by date"
          />

          <Button type="button" variant="secondary" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      </Card>

      {loading ? (
        <Spinner label="Loading records..." />
      ) : records.length === 0 ? (
        <Card>
          <EmptyState icon="egg" title="No production records" description="Production records will appear here once added." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Batch name</th>
                <th className="px-4 py-3">Egg size</th>
                <th className="px-4 py-3 text-right">Broken</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    No production records match your filters
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record) => {
                  const breakdown = getSizeBreakdown(record);
                  const isDone = Number(record.total_eggs) > 0;

                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                        {record.date}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {record.batch_name || 'Main'}
                      </td>
                      <td className="px-4 py-3">
                        {breakdown.length === 0 ? (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            No size breakdown
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {breakdown.map((size) => (
                              <span
                                key={size.value}
                                title={`${size.label}: ${size.count} eggs`}
                                className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                {size.shortLabel}: {size.count}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-red-600 dark:text-red-400">
                        {record.broken_eggs}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                        {record.total_eggs}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill
                          status={isDone ? 'DONE' : 'NEED'}
                          label={isDone ? 'Done' : 'Need'}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50">
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Total trays &amp; pieces
                </td>
                <td className="px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-white">
                  {summary.trays} trays + {summary.pieces} pcs
                </td>
              </tr>
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Total trays available
                </td>
                <td className="px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatTrays(inventoryTrays)} trays
                </td>
              </tr>
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Total eggs sold
                </td>
                <td className="px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {inventorySold} eggs
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        </Card>
      )}

      <div className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">
        © {currentYear} EggTrack AI. All rights reserved.
      </div>
    </div>
  );
};

export default AdminProduction;
