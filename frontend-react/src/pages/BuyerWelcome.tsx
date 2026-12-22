import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyBuyerProfile, getOrders } from '../api/api';
import type { BuyerProfile, Order } from '../api/api';
import Icon from '../components/Icon';
import StatusPill from '../components/StatusPill';
import { Card, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const formatCurrency = (value: number | string) => {
  const amount = Number(value) || 0;
  return `₱${amount.toFixed(2)}`;
};

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const BuyerWelcome = () => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<BuyerProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getMyBuyerProfile(), getOrders()])
      .then(([profileResult, ordersResult]) => {
        if (!active) return;
        if (profileResult.status === 'fulfilled') setProfile(profileResult.value.data);
        if (ordersResult.status === 'fulfilled') setOrders(ordersResult.value.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const recentOrders = useMemo(
    () =>
      [...orders]
        .sort((a, b) => {
          const aDate = new Date(a.created_at || a.order_date).getTime();
          const bDate = new Date(b.created_at || b.order_date).getTime();
          return bDate - aDate || b.id - a.id;
        })
        .slice(0, 3),
    [orders]
  );

  const activeOrders = orders.filter(
    (order) => !['COMPLETED', 'CANCELLED'].includes(order.status)
  ).length;
  const unpaidOrders = orders.filter((order) => order.payment_status !== 'PAID').length;
  const displayName = profile?.name || user?.username || 'there';

  const quickActions = [
    {
      to: '/buyer',
      label: 'Order eggs',
      description: 'Browse available sizes and place a new order.',
      icon: 'egg' as const,
    },
    {
      to: '/tracking',
      label: 'Track deliveries',
      description: 'Follow your orders from approval to your door.',
      icon: 'truck' as const,
    },
    {
      to: '/profile',
      label: 'Delivery location',
      description: 'Update your address or pin your exact location.',
      icon: 'location' as const,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-2xl bg-brand-950 p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-brand-400/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">
              Buyer dashboard
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Welcome back, {displayName}!
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-brand-100/85">
              Fresh eggs from our farm, ready for your next order. Check your deliveries, keep your
              contact and location details current, and reorder in a few clicks.
            </p>
          </div>
          <Link
            to="/buyer"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-brand-800 shadow-sm transition hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-950"
          >
            <Icon name="egg" className="h-4 w-4" />
            Place an order
          </Link>
        </div>
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Active orders</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <Icon name="orders" className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? '-' : activeOrders}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pending, approved, or on the way
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Unpaid orders</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <Icon name="wallet" className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? '-' : unpaidOrders}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            With a remaining balance
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">All orders</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Icon name="package" className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? '-' : orders.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Orders placed with the farm
          </p>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Quick actions</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              {quickActions.map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-800"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition group-hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-300">
                    <Icon name={action.icon} className="h-5 w-5" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    {action.label}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {action.description}
                  </p>
                </Link>
              ))}
            </div>
          </div>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent orders</h2>
              <Link
                to="/buyer"
                className="text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400"
              >
                View all orders
              </Link>
            </div>

            {loading ? (
              <Spinner label="Loading your orders..." />
            ) : recentOrders.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No orders yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Place your first order to see it here.
                </p>
                <Link
                  to="/buyer"
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-brand-700"
                >
                  <Icon name="egg" className="h-4 w-4" />
                  Order eggs
                </Link>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {recentOrders.map((order) => (
                  <div key={order.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {order.order_number}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {order.quantity_trays} trays ({order.quantity_eggs} eggs) · Delivery{' '}
                        {formatDate(order.delivery_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusPill status={order.status} />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(order.total_amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                <Icon name="location" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">Delivery location</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {profile?.full_address || 'Add your delivery address so we can find you.'}
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  profile?.location_source === 'MANUAL'
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {profile?.location_source === 'MANUAL'
                  ? 'Pinned location'
                  : profile?.latitude != null
                    ? 'Auto-geocoded'
                    : 'No map pin yet'}
              </span>
              {profile?.phone && (
                <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {profile.phone}
                </span>
              )}
            </div>
            <Link
              to="/profile"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
            >
              Update location
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </Card>

          <Card className="bg-slate-50 p-5 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Need help?</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              You can review your order status and delivery progress anytime from the tracking page.
            </p>
            <Link
              to="/tracking"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
            >
              Go to tracking
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default BuyerWelcome;
