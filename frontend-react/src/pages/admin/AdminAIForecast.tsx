import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { getForecasts, runAITasks } from '../../api/api';
import type { Forecast } from '../../api/api';
import { Button, Card, PageHeader, Spinner } from '../../components/ui';
import Icon from '../../components/Icon';

interface ForecastResult {
  predicted_eggs?: number;
  confidence?: number;
  date?: string;
  model_used?: string;
  backtest_mae?: number;
  backtest_mape?: number;
  training_days?: number;
}

interface AnomalyResult {
  detected?: boolean;
  today?: number;
  average?: number;
  drop_percent?: number;
}

interface OvercommitmentResult {
  detected?: boolean;
  total_orders?: number;
  forecasted?: number;
  shortage?: number;
}

interface LowStockResult {
  detected?: boolean;
  available?: number;
  threshold?: number;
}

const AdminAIForecast = () => {
  const [prediction, setPrediction] = useState<ForecastResult | null>(null);
  const [anomaly, setAnomaly] = useState<AnomalyResult | null>(null);
  const [overcommitment, setOvercommitment] = useState<OvercommitmentResult | null>(null);
  const [lowStock, setLowStock] = useState<LowStockResult | null>(null);
  const [forecasts, setForecasts] = useState<Forecast[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    runAllAI();
    loadForecastHistory();
  }, []);

  const loadForecastHistory = async () => {
    try {
      const res = await getForecasts();
      setForecasts(res.data.slice(0, 10));
    } catch {
      toast.error('Failed to load forecast history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const runAllAI = async () => {
    setLoading(true);
    try {
      const res = await runAITasks();
      const data = res.data;
      setPrediction(data.forecast);
      setAnomaly(data.anomaly);
      setOvercommitment(data.overcommitment);
      setLowStock(data.low_stock);
      await loadForecastHistory();
      toast.success('AI analysis complete');
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to run analysis');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Insights"
        description="Production forecasts, anomaly checks, and order overcommitment analysis."
        icon="forecast"
        actions={
          <Button onClick={runAllAI} disabled={loading} icon="refresh">
            {loading ? 'Analyzing...' : 'Refresh analysis'}
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 bg-emerald-50/60 px-6 py-4 dark:border-slate-800 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
            <Icon name="trendingUp" className="h-4 w-4" />
            <h2 className="text-sm font-semibold">Tomorrow's Forecast</h2>
          </div>
        </div>
        <div className="p-6">
          {prediction ? (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Predicted eggs</p>
                  <p className="mt-1 text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {prediction.predicted_eggs ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Confidence</p>
                  <p className="mt-1 text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {((prediction.confidence ?? 0) * 100).toFixed(0)}%
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Forecast date</p>
                  <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {prediction.date || '-'}
                  </p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-xs sm:grid-cols-4 dark:border-slate-800">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Model</p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {prediction.model_used || 'Ensemble'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Backtest MAE</p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {prediction.backtest_mae != null ? prediction.backtest_mae.toFixed(2) : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Backtest MAPE</p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {prediction.backtest_mape != null ? `${prediction.backtest_mape.toFixed(2)}%` : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Training days</p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {prediction.training_days ?? '-'}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
              <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
              Not enough production data to generate a forecast yet. Record more production entries.
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <Icon name="alert" className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Anomaly detection</h2>
          </div>
          {anomaly?.detected ? (
            <div className="rounded-xl border border-red-200 border-l-4 border-l-red-500 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/40">
              <p className="font-semibold text-red-800 dark:text-red-300">Production drop detected</p>
              <dl className="mt-3 space-y-1.5 text-sm text-red-700 dark:text-red-300">
                <div className="flex justify-between gap-3">
                  <dt>Today's production</dt>
                  <dd className="font-semibold">{anomaly.today ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>14-day average</dt>
                  <dd className="font-semibold">{anomaly.average ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Drop</dt>
                  <dd className="font-semibold">{anomaly.drop_percent ?? 0}%</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
              No anomalies detected. Production is within the normal range.
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <Icon name="orders" className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Order vs forecast</h2>
          </div>
          {overcommitment?.detected ? (
            <div className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
              <p className="font-semibold text-amber-800 dark:text-amber-300">Overcommitment warning</p>
              <dl className="mt-3 space-y-1.5 text-sm text-amber-700 dark:text-amber-300">
                <div className="flex justify-between gap-3">
                  <dt>Total orders tomorrow</dt>
                  <dd className="font-semibold">{overcommitment.total_orders ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Forecasted production</dt>
                  <dd className="font-semibold">{overcommitment.forecasted ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Shortage</dt>
                  <dd className="font-semibold">{overcommitment.shortage ?? 0} eggs</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
              Orders are within forecasted production.
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <Icon name="inventory" className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Low stock</h2>
          </div>
          {lowStock?.detected ? (
            <div className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
              <p className="font-semibold text-amber-800 dark:text-amber-300">Low inventory alert</p>
              <dl className="mt-3 space-y-1.5 text-sm text-amber-700 dark:text-amber-300">
                <div className="flex justify-between gap-3">
                  <dt>Available eggs</dt>
                  <dd className="font-semibold">{lowStock.available ?? 0}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Threshold</dt>
                  <dd className="font-semibold">{lowStock.threshold ?? 0}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
              Inventory is above the low-stock threshold.
            </div>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Forecast history</h2>
        </div>
        {loadingHistory ? (
          <Spinner label="Loading forecast history..." />
        ) : forecasts.length === 0 ? (
          <p className="px-6 py-6 text-sm text-slate-500 dark:text-slate-400">
            No saved forecasts yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3 text-right">Forecast</th>
                  <th className="px-6 py-3 text-right">Actual</th>
                  <th className="px-6 py-3 text-right">Accuracy</th>
                  <th className="px-6 py-3">Model</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {forecasts.map((forecast) => (
                  <tr key={forecast.id}>
                    <td className="px-6 py-3 text-slate-700 dark:text-slate-300">{forecast.forecasted_date}</td>
                    <td className="px-6 py-3 text-right font-medium text-slate-900 dark:text-white">
                      {forecast.forecasted_eggs}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-700 dark:text-slate-300">
                      {forecast.actual_eggs ?? '-'}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-700 dark:text-slate-300">
                      {forecast.accuracy != null ? `${Number(forecast.accuracy).toFixed(1)}%` : '-'}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {forecast.model_used || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

export default AdminAIForecast;
