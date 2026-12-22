import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  getBuyers,
  getOrders,
  getPendingDeliveries,
  getPendingOrders,
  // getUnreadAlerts,
  getTodayProduction,
} from '../../api/api';
import type { Order } from '../../api/api';
// import type { Alert } from '../../api/api';
import { Card, EmptyState, LoadingRegion, PageHeader, Skeleton, StatCard } from '../../components/ui';
import StatusPill from '../../components/StatusPill';
import Icon from '../../components/Icon';

const AdminDashboard = () => {
  const [stats, setStats] = useState({
    todayProduction: 0,
    pendingOrders: 0,
    activeBuyers: 0,
    // unreadAlerts: 0,
    todayRevenue: 0,
    activeDeliveries: 0,
  });
  const [orders, setOrders] = useState<Order[]>([]);
  // const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard();
    const interval = setInterval(loadDashboard, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadDashboard = async () => {
    try {
      const [prodResult, orderResult, buyerResult, allOrdersResult, deliveryResult] =
        await Promise.allSettled([
          getTodayProduction(),
          getPendingOrders(),
          getBuyers(),
          // getUnreadAlerts(),
          getOrders(),
          getPendingDeliveries(),
        ]);

      setStats((prev) => ({
        ...prev,
        todayProduction:
          prodResult.status === 'fulfilled' ? prodResult.value.data.total_eggs || 0 : prev.todayProduction,
        pendingOrders:
          orderResult.status === 'fulfilled' ? orderResult.value.data.length : prev.pendingOrders,
        activeBuyers:
          buyerResult.status === 'fulfilled'
            ? buyerResult.value.data.filter((b: { is_active: boolean }) => b.is_active).length
            : prev.activeBuyers,
        // unreadAlerts:
        //   alertResult.status === 'fulfilled' ? alertResult.value.data.length : prev.unreadAlerts,
        activeDeliveries:
          deliveryResult.status === 'fulfilled' ? deliveryResult.value.data.length : prev.activeDeliveries,
      }));

      // if (alertResult.status === 'fulfilled') {
      //   setAlerts(alertResult.value.data.slice(0, 5));
      // }

      if (allOrdersResult.status === 'fulfilled') {
        const allOrders: Order[] = allOrdersResult.value.data;
        setOrders(allOrders.slice(0, 6));
        const today = new Date().toISOString().split('T')[0];
        const revenue = allOrders
          .filter(
            (o) =>
              o.order_date === today &&
              o.status !== 'CANCELLED' &&
              o.payment_status === 'PAID'
          )
          .reduce((sum, o) => sum + parseFloat(String(o.total_amount || 0)), 0);
        setStats((prev) => ({ ...prev, todayRevenue: revenue }));
      }
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Overview of today's farm operations."
        icon="dashboard"
      />

      {loading ? (
        <LoadingRegion label="Loading dashboard..." className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Card key={index} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="mt-2 h-7 w-20" />
                    <Skeleton className="mt-2 h-3 w-24" />
                  </div>
                  <Skeleton className="h-10 w-10 rounded-xl" />
                </div>
              </Card>
            ))}
          </div>

          <Card>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-14" />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="flex items-center gap-4 px-5 py-3.5">
                  <Skeleton className="h-4 w-24 shrink-0" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-20 shrink-0" />
                  <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </Card>
        </LoadingRegion>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Today's Production"
              value={stats.todayProduction}
              hint="eggs collected"
              icon="egg"
              tone="emerald"
              to="/admin/production"
            />
            <StatCard
              label="Pending Orders"
              value={stats.pendingOrders}
              hint="waiting for approval"
              icon="orders"
              tone="amber"
              to="/admin/orders"
            />
            <StatCard
              label="Active Buyers"
              value={stats.activeBuyers}
              hint="registered accounts"
              icon="buyers"
              tone="blue"
              to="/admin/buyers"
            />
            {/* <StatCard
              label="Unread Alerts"
              value={stats.unreadAlerts}
              hint="need attention"
              icon="alerts"
              tone="red"
              to="/admin/alerts"
            /> */}
            <StatCard
              label="Active Deliveries"
              value={stats.activeDeliveries}
              hint="ready or in transit"
              icon="truck"
              tone="violet"
              to="/admin/deliveries"
            />
            <StatCard
              label="Today's Revenue"
              value={`₱${stats.todayRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              hint="from paid orders"
              icon="wallet"
              tone="slate"
            />
          </div>

          <div className="grid grid-cols-1 gap-6">
            {/* <Card>
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Icon name="alerts" className="h-4 w-4 text-slate-500" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Alerts</h2>
                </div>
                <Link to="/admin/alerts" className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
                  View all
                </Link>
              </div>
              {alerts.length === 0 ? (
                <EmptyState icon="shield" title="No unread alerts" description="Everything is running smoothly." />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {alerts.map((a) => (
                    <div key={a.id} className="flex gap-3 px-5 py-3.5">
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                          a.severity === 'CRITICAL'
                            ? 'bg-red-500'
                            : a.severity === 'WARNING'
                              ? 'bg-amber-500'
                              : 'bg-blue-500'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                          <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                            {new Date(a.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{a.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card> */}

            <Card>
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Icon name="orders" className="h-4 w-4 text-slate-500" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Orders</h2>
                </div>
                <Link to="/admin/orders" className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
                  View all
                </Link>
              </div>
              {orders.length === 0 ? (
                <EmptyState icon="orders" title="No orders yet" description="New buyer orders will appear here." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-5 py-2.5">Order</th>
                        <th className="px-3 py-2.5">Buyer</th>
                        <th className="px-3 py-2.5 text-right">Total</th>
                        <th className="px-5 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {orders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-900 dark:text-white">
                            {o.order_number || `#${o.id}`}
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{o.buyer_name || 'Unknown'}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-slate-900 dark:text-white">
                            ₱{Number(o.total_amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-5 py-3">
                            <StatusPill status={o.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminDashboard;
