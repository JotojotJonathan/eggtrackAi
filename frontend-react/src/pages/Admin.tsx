import { useState, useEffect } from 'react';
import { getBuyers, getOrders, getPendingOrders, getUnreadAlerts, getTodayProduction } from '../api/api';
import StatusPill from '../components/StatusPill';
import { Card, EmptyState, PageHeader, StatCard } from '../components/ui';

const Admin = () => {
  const [stats, setStats] = useState({
    todayProduction: 0,
    pendingOrders: 0,
    activeBuyers: 0,
    unreadAlerts: 0,
  });
  const [orders, setOrders] = useState<any[]>([]);
  const [buyers, setBuyers] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);

  useEffect(() => {
    loadDashboard();
  }, []);

  const loadDashboard = async () => {
    try {
      try {
        const prodRes = await getTodayProduction();
        setStats((prev) => ({ ...prev, todayProduction: prodRes.data.total_eggs || 0 }));
      } catch {}

      const orderRes = await getPendingOrders();
      setStats((prev) => ({ ...prev, pendingOrders: orderRes.data.length }));

      const buyerRes = await getBuyers();
      setStats((prev) => ({ ...prev, activeBuyers: buyerRes.data.filter((b: any) => b.is_active).length }));
      setBuyers(buyerRes.data);

      const alertRes = await getUnreadAlerts();
      setStats((prev) => ({ ...prev, unreadAlerts: alertRes.data.length }));
      setAlerts(alertRes.data);

      const allOrders = await getOrders();
      setOrders(allOrders.data.slice(0, 20));
    } catch (error) {
      console.error('Error loading dashboard:', error);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Admin overview" description="Live snapshot of production, orders, buyers, and alerts." icon="dashboard" />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Today's production" value={stats.todayProduction} icon="egg" tone="emerald" />
        <StatCard label="Pending orders" value={stats.pendingOrders} icon="orders" tone="amber" />
        <StatCard label="Active buyers" value={stats.activeBuyers} icon="buyers" tone="blue" />
        <StatCard label="Unread alerts" value={stats.unreadAlerts} icon="alerts" tone="red" />
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Recent alerts</h2>
        {alerts.length === 0 ? (
          <EmptyState icon="alerts" title="No unread alerts" description="You are all caught up." />
        ) : (
          <div className="space-y-2">
            {alerts.slice(0, 10).map((alert) => (
              <div
                key={alert.id}
                className={`rounded-xl border border-l-4 p-3 ${
                  alert.severity === 'CRITICAL'
                    ? 'border-red-200 border-l-red-500 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
                    : alert.severity === 'WARNING'
                      ? 'border-amber-200 border-l-amber-500 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
                      : 'border-blue-200 border-l-blue-500 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40'
                }`}
              >
                <div className="flex justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{alert.title}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(alert.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{alert.message}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent orders</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">#{order.id}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{order.buyer_name || 'Unknown'}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{order.order_date}</td>
                  <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">{order.quantity}</td>
                  <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">₱{order.total_amount}</td>
                  <td className="px-4 py-3">
                    <StatusPill status={order.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Buyers</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3 text-center">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {buyers.map((buyer) => (
                <tr key={buyer.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{buyer.name}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{buyer.email}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{buyer.phone}</td>
                  <td className="px-4 py-3 text-center">
                    <StatusPill status={buyer.is_active ? 'ACTIVE' : 'INACTIVE'} label={buyer.is_active ? 'Active' : 'Inactive'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default Admin;
