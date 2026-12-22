import { useEffect, useMemo, useState } from 'react';
import { getAlerts, markAlertRead } from '../../api/api';
import type { Alert } from '../../api/api';
import { Button, Card, EmptyState, PageHeader, Spinner } from '../../components/ui';
import toast from 'react-hot-toast';

const severityStyles: Record<string, { border: string; badge: string; dot: string }> = {
  CRITICAL: {
    border: 'border-l-red-500',
    badge: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
    dot: 'bg-red-500',
  },
  WARNING: {
    border: 'border-l-amber-500',
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  INFO: {
    border: 'border-l-blue-500',
    badge: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    dot: 'bg-blue-500',
  },
};

const AdminAlerts = () => {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingId, setMarkingId] = useState<number | null>(null);

  const loadAlerts = async () => {
    try {
      const res = await getAlerts();
      setAlerts(res.data);
    } catch {
      toast.error('Failed to load alerts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const visibleAlerts = useMemo(
    () => (filter === 'unread' ? alerts.filter((a) => !a.is_read) : alerts),
    [alerts, filter]
  );

  const unreadCount = alerts.filter((a) => !a.is_read).length;

  const handleMarkRead = async (id: number) => {
    setMarkingId(id);
    try {
      await markAlertRead(id);
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_read: true } : a)));
    } catch {
      toast.error('Failed to mark alert as read');
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Alerts"
        description="Inventory warnings and operational notifications."
        icon="alerts"
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            {(['all', 'unread'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                  filter === key
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {key === 'unread' ? `Unread (${unreadCount})` : 'All'}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <Spinner label="Loading alerts..." />
      ) : visibleAlerts.length === 0 ? (
        <Card>
          <EmptyState
            icon="shield"
            title={filter === 'unread' ? 'No unread alerts' : 'No alerts'}
            description="Everything is running smoothly. New alerts will appear here."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((a) => {
            const style = severityStyles[a.severity] || severityStyles.INFO;
            return (
              <Card key={a.id} className={`border-l-4 p-5 ${style.border}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                        {a.severity}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {a.alert_type}
                      </span>
                      {!a.is_read && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                          New
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">{a.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{a.message}</p>
                    <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                      {new Date(a.created_at).toLocaleString()}
                    </p>
                  </div>
                  {!a.is_read && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon="check"
                      disabled={markingId === a.id}
                      onClick={() => handleMarkRead(a.id)}
                      className="shrink-0"
                    >
                      {markingId === a.id ? 'Saving...' : 'Mark read'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AdminAlerts;
