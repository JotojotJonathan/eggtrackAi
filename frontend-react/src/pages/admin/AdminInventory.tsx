import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  EXPORT_URLS,
  getEggPrices,
  getInventory,
  getInventoryHistory,
  getStockLogs,
  getTomorrowForecast,
  setEggPrice,
} from '../../api/api';
import type {
  EggPrice,
  EggSize,
  Forecast,
  InventoryHistoryEntry,
  InventorySummary,
  StockLog,
  StockLogQuery,
} from '../../api/api';
import ExportButton from '../../components/ExportButton';
import StatusPill from '../../components/StatusPill';
import { useAdminAppearance } from '../../context/AdminAppearanceContext';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  StatCard,
} from '../../components/ui';
import Icon from '../../components/Icon';
import toast from 'react-hot-toast';

const SIZE_ORDER: { value: EggSize; shortLabel: string; label: string }[] = [
  { value: 'PEEWEE', shortLabel: 'P', label: 'Peewee' },
  { value: 'SMALL', shortLabel: 'S', label: 'Small' },
  { value: 'MEDIUM', shortLabel: 'M', label: 'Medium' },
  { value: 'LARGE', shortLabel: 'L', label: 'Large' },
  { value: 'XL', shortLabel: 'XL', label: 'Extra Large' },
  { value: 'JUMBO', shortLabel: 'J', label: 'Jumbo' },
];

const LOW_STOCK_TRAY_THRESHOLD = 5;

const EMPTY_STOCK: InventorySummary = {
  available: 0,
  reserved: 0,
  sold: 0,
  spoiled: 0,
  sellable_now: 0,
  trays_available: 0,
  by_size: [],
};

const formatTrays = (value: number) => {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
};

const formatCurrency = (value: number | string) => {
  const amount = Number(value) || 0;
  return `₱${amount.toFixed(2)}`;
};

const getErrorMessage = (error: any) => {
  const data = error?.response?.data;
  if (data && typeof data === 'object') {
    return Object.values(data).flat().join(', ');
  }
  return error?.message || 'Something went wrong';
};

const AdminInventory = () => {
  const { appearance } = useAdminAppearance();
  const dark = appearance.theme_mode === 'dark';
  const [stock, setStock] = useState<InventorySummary>(EMPTY_STOCK);
  const [history, setHistory] = useState<InventoryHistoryEntry[]>([]);
  const [logs, setLogs] = useState<StockLog[]>([]);
  const [prices, setPrices] = useState<EggPrice[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [priceModalSize, setPriceModalSize] = useState<EggSize | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const [logFilters, setLogFilters] = useState({
    search: '',
    action: '',
    egg_size: '',
    date_from: '',
    date_to: '',
  });

  useEffect(() => {
    let active = true;

    const loadAll = async () => {
      const results = await Promise.allSettled([
        getInventory(),
        getInventoryHistory(),
        getEggPrices(),
        getTomorrowForecast(),
      ]);

      if (!active) return;

      const [stockResult, historyResult, pricesResult, forecastResult] = results;

      if (stockResult.status === 'fulfilled') {
        setStock(stockResult.value.data);
      }
      if (historyResult.status === 'fulfilled') {
        setHistory([...historyResult.value.data].reverse());
      }
      if (pricesResult.status === 'fulfilled') {
        setPrices(pricesResult.value.data);
      }
      if (forecastResult.status === 'fulfilled') {
        setForecast(forecastResult.value.data);
      } else {
        setForecast(null);
      }

      const forecastMissing =
        forecastResult.status === 'rejected' &&
        forecastResult.reason?.response?.status === 404;
      const otherFailures = [
        stockResult,
        historyResult,
        pricesResult,
        forecastResult,
      ].some(
        (result) =>
          result.status === 'rejected' &&
          !(result === forecastResult && forecastMissing)
      );

      if (otherFailures) {
        toast.error('Some inventory data could not be loaded');
      }

      setLoading(false);
    };

    loadAll();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadLogs = async () => {
      setLogsLoading(true);
      try {
        const params: StockLogQuery = { limit: 50 };
        if (logFilters.search.trim()) params.search = logFilters.search.trim();
        if (logFilters.action) params.action = logFilters.action;
        if (logFilters.egg_size) params.egg_size = logFilters.egg_size;
        if (logFilters.date_from) params.date_from = logFilters.date_from;
        if (logFilters.date_to) params.date_to = logFilters.date_to;

        const res = await getStockLogs(params);
        if (active) setLogs(res.data);
      } catch {
        if (active) setLogs([]);
      } finally {
        if (active) setLogsLoading(false);
      }
    };

    loadLogs();
    return () => {
      active = false;
    };
  }, [logFilters]);

  const sizeRows = useMemo(
    () =>
      SIZE_ORDER.map((size) => {
        const rows = stock.by_size.filter(
          (row) => row.egg_size === size.value
        );
        const availableEggs = rows.reduce(
          (sum, row) => sum + Number(row.available_eggs || 0),
          0
        );
        const reservedEggs = rows.reduce(
          (sum, row) => sum + Number(row.reserved_eggs || 0),
          0
        );
        const soldEggs = rows.reduce(
          (sum, row) => sum + Number(row.sold_eggs || 0),
          0
        );
        const availableTrays = availableEggs / 30;
        const price = prices.find((item) => item.size === size.value);
        const status =
          availableTrays < 1
            ? 'NEED'
            : availableTrays < LOW_STOCK_TRAY_THRESHOLD
              ? 'LOW'
              : 'OKAY';

        return {
          ...size,
          availableEggs,
          availableTrays,
          reservedEggs,
          soldEggs,
          price,
          status,
        };
      }),
    [stock.by_size, prices]
  );

  const openPriceModal = (size: EggSize) => {
    const price = prices.find((item) => item.size === size);
    setPriceModalSize(size);
    setPriceInput(price ? String(price.price_per_egg) : '');
  };

  const handleSavePrice = async () => {
    if (!priceModalSize) return;

    const amount = Number(priceInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid price greater than zero');
      return;
    }

    setSavingPrice(true);
    try {
      await setEggPrice({
        egg_size: priceModalSize,
        price_per_egg: amount,
      });
      toast.success('Egg price updated');
      setPriceModalSize(null);
      const res = await getEggPrices();
      setPrices(res.data);
    } catch (error: any) {
      toast.error(getErrorMessage(error));
    } finally {
      setSavingPrice(false);
    }
  };

  if (loading) {
    return <Spinner label="Loading inventory..." />;
  }

  const gridColor = dark ? '#1e293b' : '#e2e8f0';
  const axisColor = dark ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: dark ? '#0f172a' : '#ffffff',
    borderColor: dark ? '#334155' : '#e2e8f0',
    color: dark ? '#f8fafc' : '#0f172a',
    borderRadius: '12px',
    fontSize: '12px',
  };

  const priceModalLabel = SIZE_ORDER.find(
    (size) => size.value === priceModalSize
  )?.label;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Live stock levels, pricing, and ledger activity."
        icon="inventory"
        actions={
          <>
            <ExportButton
              url={EXPORT_URLS.inventory}
              filename="inventory-report.csv"
              label="Report"
            />
            <ExportButton
              url={EXPORT_URLS.stockLogs}
              filename="stock_logs.csv"
              label="Logs"
            />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Available Eggs" value={stock.available} hint="Ready to sell" icon="egg" tone="emerald" />
        <StatCard label="Reserved" value={stock.reserved} hint="For approved orders" icon="clock" tone="amber" />
        <StatCard label="Sold" value={stock.sold} hint="Delivered to buyers" icon="truck" tone="blue" />
        <StatCard label="Sellable Now" value={stock.sellable_now} hint="Available for new orders" icon="inventory" tone="violet" />
        <StatCard label="Trays Available" value={formatTrays(stock.trays_available)} hint="30 eggs per tray" icon="package" tone="slate" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:p-6">
          <div className="flex items-center gap-2">
            <Icon name="forecast" className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">AI forecast</h2>
          </div>
          {forecast ? (
            <div className="mt-4">
              <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {forecast.forecasted_eggs}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">forecasted eggs</p>
              <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>Trays</span>
                  <span className="font-medium">{formatTrays(forecast.forecasted_eggs / 30)}</span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>Confidence</span>
                  <span className="font-medium">{(Number(forecast.confidence_score) * 100).toFixed(1)}%</span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>For</span>
                  <span className="font-medium">{forecast.forecasted_date}</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No forecast available yet.</p>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2 lg:p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
            Inventory trend (last 30 days)
          </h2>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={history}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="date" stroke={axisColor} fontSize={12} />
              <YAxis stroke={axisColor} fontSize={12} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Line type="monotone" dataKey="available" stroke="#10b981" strokeWidth={2} name="Available" dot={false} />
              <Line type="monotone" dataKey="reserved" stroke="#f59e0b" strokeWidth={2} name="Reserved" dot={false} />
              <Line type="monotone" dataKey="sold" stroke="#3b82f6" strokeWidth={2} name="Sold" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Stock by egg size
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Available trays and current price per size.
            </p>
          </div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Total trays available: {formatTrays(stock.trays_available)}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3 text-right">Available eggs</th>
                <th className="px-4 py-3 text-right">Available trays</th>
                <th className="px-4 py-3 text-right">Reserved</th>
                <th className="px-4 py-3 text-right">Sold</th>
                <th className="px-4 py-3 text-right">Price / egg</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sizeRows.map((row) => (
                <tr
                  key={row.value}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                        {row.shortLabel}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {row.label}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                    {row.availableEggs}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                    {formatTrays(row.availableTrays)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                    {row.reservedEggs}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                    {row.soldEggs}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.price ? (
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">
                          {formatCurrency(row.price.price_per_egg)}
                        </p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500">
                          {row.price.price_source === 'DB'
                            ? 'Admin price'
                            : 'Fallback price'}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Not set</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill
                      status={row.status}
                      label={
                        row.status === 'OKAY'
                          ? 'Okay'
                          : row.status === 'LOW'
                            ? 'Low stock'
                            : 'Need'
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openPriceModal(row.value)}
                    >
                      Set price
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent stock activity
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Latest 50 stock ledger entries. Filter by action, size, or date.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setLogFilters({
                search: '',
                action: '',
                egg_size: '',
                date_from: '',
                date_to: '',
              })
            }
            className="self-start lg:self-auto"
          >
            Clear filters
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            type="text"
            value={logFilters.search}
            onChange={(e) =>
              setLogFilters({ ...logFilters, search: e.target.value })
            }
            placeholder="Search reference or notes"
          />
          <Select
            value={logFilters.action}
            onChange={(e) =>
              setLogFilters({ ...logFilters, action: e.target.value })
            }
          >
            <option value="">All actions</option>
            <option value="PRODUCTION">Production</option>
            <option value="ORDER_RESERVED">Order reserved</option>
            <option value="DELIVERED">Delivered</option>
            <option value="ORDER_CANCELLED">Order cancelled</option>
            <option value="ADJUSTMENT">Adjustment</option>
            <option value="SPOILED">Spoiled</option>
          </Select>
          <Select
            value={logFilters.egg_size}
            onChange={(e) =>
              setLogFilters({ ...logFilters, egg_size: e.target.value })
            }
          >
            <option value="">All sizes</option>
            {SIZE_ORDER.map((size) => (
              <option key={size.value} value={size.value}>
                {size.label}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            value={logFilters.date_from}
            onChange={(e) =>
              setLogFilters({ ...logFilters, date_from: e.target.value })
            }
            aria-label="From date"
          />
          <Input
            type="date"
            value={logFilters.date_to}
            onChange={(e) =>
              setLogFilters({ ...logFilters, date_to: e.target.value })
            }
            aria-label="To date"
          />
        </div>

        {logsLoading ? (
          <Spinner label="Loading stock activity..." />
        ) : logs.length === 0 ? (
          <EmptyState
            icon="inventory"
            title="No stock activity"
            description="No ledger entries match your filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Size / grade</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="hidden px-4 py-3 lg:table-cell">Reference</th>
                  <th className="hidden px-4 py-3 lg:table-cell">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                          log.action === 'PRODUCTION'
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300'
                            : log.action === 'ORDER_RESERVED'
                              ? 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300'
                              : log.action === 'DELIVERED'
                                ? 'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-950 dark:text-blue-300'
                                : log.action === 'ORDER_CANCELLED'
                                  ? 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950 dark:text-red-300'
                                  : 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {log.action.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {[log.egg_size_display || log.egg_size, log.grade_display || log.grade]
                        .filter(Boolean)
                        .join(' · ') || '-'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${
                        log.quantity > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {log.quantity > 0 ? '+' : ''}
                      {log.quantity}
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 dark:text-slate-300 lg:table-cell">
                      {log.reference || '-'}
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-slate-500 dark:text-slate-400 lg:table-cell">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {priceModalSize && (
        <Modal
          title="Set egg price"
          description={`${priceModalLabel} · price per egg`}
          onClose={() => setPriceModalSize(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => setPriceModalSize(null)}>
                Cancel
              </Button>
              <Button onClick={handleSavePrice} disabled={savingPrice} icon="check">
                {savingPrice ? 'Saving...' : 'Save price'}
              </Button>
            </>
          }
        >
          <Field label="Price per egg" hint="Used for both good and dirty eggs of this size.">
            <Input
              type="number"
              min={0.01}
              step={0.01}
              value={priceInput}
              onChange={(event) => setPriceInput(event.target.value)}
              placeholder="0.00"
            />
          </Field>
        </Modal>
      )}
    </div>
  );
};

export default AdminInventory;
