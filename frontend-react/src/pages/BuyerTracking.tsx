import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { getOrders } from '../api/api';
import type { Order } from '../api/api';
import { Card, EmptyState, PageHeader, Spinner } from '../components/ui';
import StatusPill from '../components/StatusPill';
import Icon from '../components/Icon';

const BuyerTracking = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = async () => {
    try {
      const res = await getOrders();
      setOrders(res.data);
    } catch {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    const interval = setInterval(loadOrders, 15000);
    return () => clearInterval(interval);
  }, []);

  const getProgress = (status: string) => {
    switch (status) {
      case 'PENDING':
        return 1;
      case 'APPROVED':
        return 2;
      case 'IN_DELIVERY':
        return 3;
      case 'COMPLETED':
        return 4;
      default:
        return 0;
    }
  };

  const steps = ['Placed', 'Approved', 'On the way', 'Delivered'];

  if (loading) return <Spinner label="Loading orders..." />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Track My Orders"
        description="Follow each order from placement to delivery."
        icon="map"
      />

      {orders.length === 0 ? (
        <Card>
          <EmptyState
            icon="orders"
            title="No orders to track"
            description="Place your first order to see live delivery progress here."
            action={
              <Link
                to="/buyer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Place an order
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const progress = getProgress(o.status);
            const cancelled = o.status === 'CANCELLED';
            return (
              <Card key={o.id} className="p-5 lg:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {o.order_number || `Order #${o.id}`}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {o.quantity} {o.is_tray ? 'trays' : 'pcs'} · {o.egg_size} {o.egg_type} · ₱
                      {Number(o.total_amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                      Delivery date: {o.delivery_date}
                    </p>
                  </div>
                  <StatusPill status={o.status} size="md" />
                </div>

                {cancelled && o.cancellation_reason && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                    <span className="font-semibold">Cancellation reason:</span> {o.cancellation_reason}
                  </div>
                )}

                <div className="mt-7 flex items-start">
                  {steps.map((step, i) => {
                    const stepNum = i + 1;
                    const complete = !cancelled && progress >= stepNum;
                    return (
                      <div key={step} className="relative flex flex-1 flex-col items-center">
                        {i > 0 && (
                          <span
                            className={`absolute right-1/2 top-3.5 h-0.5 w-full ${
                              complete ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        )}
                        <span
                          className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                            complete
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700'
                          }`}
                        >
                          {complete ? <Icon name="check" className="h-3.5 w-3.5" /> : stepNum}
                        </span>
                        <span
                          className={`mt-2 text-center text-[11px] font-medium ${
                            complete
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default BuyerTracking;
