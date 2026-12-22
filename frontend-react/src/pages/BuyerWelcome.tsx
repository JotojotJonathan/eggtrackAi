import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyBuyerProfile, getOrders } from '../api/api';
import type { BuyerProfile, Order } from '../api/api';
import Icon from '../components/Icon';
import StatusPill from '../components/StatusPill';
import { Card, LoadingRegion, Skeleton, SkeletonText } from '../components/ui';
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
      description: 'Browse sizes and place an order.',
      icon: 'egg' as const,
    },
    {
      to: '/tracking',
      label: 'Track deliveries',
      description: 'Follow orders from approval to delivery.',
      icon: 'truck' as const,
    },
    {
      to: '/profile',
      label: 'Delivery location',
      description: 'Update address or pin your spot.',
      icon: 'location' as const,
    },
  ];

  const stats = [
    {
      label: 'Active orders',
      value: activeOrders,
      hint: 'Pending, approved, or on the way',
      icon: 'orders' as const,
      tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    },
    {
      label: 'Unpaid orders',
      value: unpaidOrders,
      hint: 'With a remaining balance',
      icon: 'wallet' as const,
      tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    },
    {
      label: 'All orders',
      value: orders.length,
      hint: 'Orders placed with the farm',
      icon: 'package' as const,
      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
  ];

  return (
    <div className="space-y-4 pb-2">
      <section className="relative overflow-hidden rounded-2xl bg-emerald-950 px-4 py-4 text-white shadow-sm sm:px-6 sm:py-5">
        <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200">
              Buyer dashboard
            </p>
            {loading ? (
              <LoadingRegion label="Loading your buyer dashboard...">
                <div aria-hidden="true" className="motion-safe:animate-pulse">
                  <div className="mt-2 h-7 w-52 max-w-full rounded-md bg-white/20 sm:h-8" />
                  <div className="mt-2 h-3 w-72 max-w-full rounded-md bg-white/15" />
                </div>
              </LoadingRegion>
            ) : (
              <>
                <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                  Welcome back, {displayName}!
                </h1>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                  Fresh eggs from our farm, ready for your next order.
                </p>
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 md:flex md:shrink-0 md:items-center">
            <Link
              to="/buyer"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950"
            >
              <Icon name="egg" className="h-4 w-4" />
              Order eggs
            </Link>
            <Link
              to="/tracking"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Icon name="truck" className="h-4 w-4" />
              Track deliveries
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-3 gap-3">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-3 sm:p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:text-xs">
                  {stat.label}
                </p>
                {loading ? (
                  <>
                    <Skeleton className="mt-1.5 h-6 w-12 sm:h-7" />
                    <Skeleton className="mt-1.5 hidden h-3 w-24 sm:block" />
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                      {stat.value}
                    </p>
                    <p className="mt-0.5 hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:block">
                      {stat.hint}
                    </p>
                  </>
                )}
              </div>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 ${stat.tone}`}
              >
                <Icon name={stat.icon} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
          </Card>
        ))}
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Quick actions</h2>
          <span className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:inline">
            Jump straight to common tasks
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {quickActions.map((action) => (
            <Link
              key={action.to}
              to={action.to}
              className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white dark:bg-slate-900 p-3 shadow-sm transition hover:border-emerald-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:hover:border-emerald-800"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition group-hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300">
                <Icon name={action.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {action.label}
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
                  {action.description}
                </span>
              </span>
              <Icon
                name="arrowRight"
                className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600 dark:group-hover:text-emerald-400"
              />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent orders</h2>
            <Link
              to="/buyer"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              View all orders
            </Link>
          </div>

          {loading ? (
            <LoadingRegion label="Loading your recent orders..." className="mt-3 space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="flex flex-col gap-2 border-b border-slate-100 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="mt-1.5 h-3 w-56 max-w-full" />
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                </div>
              ))}
            </LoadingRegion>
          ) : recentOrders.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No orders yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Place your first order to see it here.
              </p>
              <Link
                to="/buyer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Icon name="egg" className="h-3.5 w-3.5" />
                Order eggs
              </Link>
            </div>
          ) : (
            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {recentOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {order.order_number}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {order.quantity_trays} trays ({order.quantity_eggs} eggs) · Delivery{' '}
                      {formatDate(order.delivery_date)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end sm:gap-3">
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

        <Card className="p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Icon name="location" className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Delivery location</h2>
              {loading ? (
                <LoadingRegion label="Loading your delivery location..." className="mt-1.5">
                  <SkeletonText lines={2} />
                </LoadingRegion>
              ) : (
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {profile?.full_address || 'Add your delivery address so we can find you.'}
                </p>
              )}
            </div>
          </div>
          {loading ? (
            <LoadingRegion label="Loading location details..." className="mt-3 flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-4 w-20" />
            </LoadingRegion>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  profile?.location_source === 'MANUAL'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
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
          )}
          {loading ? (
            <Skeleton className="mt-3 h-4 w-28" />
          ) : (
            <Link
              to="/profile"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              Update location
              <Icon name="arrowRight" className="h-3.5 w-3.5" />
            </Link>
          )}
        </Card>
      </div>

      <footer className="flex flex-col gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <Link
          to="/tracking"
          className="inline-flex items-center gap-1.5 font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
        >
          Need help? Go to tracking
          <Icon name="arrowRight" className="h-3.5 w-3.5" />
        </Link>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          System owned by{' '}
          <span className="font-semibold uppercase tracking-[0.14em] text-slate-700 dark:text-slate-200">
            AUSTRAL
          </span>
        </p>
      </footer>
    </div>
  );
};

export default BuyerWelcome;
