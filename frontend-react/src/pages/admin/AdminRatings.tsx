import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { getRatings, getRatingSummary } from '../../api/api';
import type { DeliveryRating } from '../../api/api';
import Pagination from '../../components/Pagination';
import { Card, EmptyState, PageHeader, Spinner } from '../../components/ui';
import Icon from '../../components/Icon';

const AdminRatings = () => {
  const [ratings, setRatings] = useState<DeliveryRating[]>([]);
  const [summary, setSummary] = useState({ average: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);

  const itemsPerPage = 10;

  useEffect(() => {
    loadRatings();
  }, []);

  const loadRatings = async () => {
    try {
      const [rRes, sRes] = await Promise.all([getRatings(), getRatingSummary()]);
      setRatings(rRes.data);
      setSummary(sRes.data);
    } catch {
      toast.error('Failed to load ratings');
    } finally {
      setLoading(false);
    }
  };

  const renderStars = (n: number) =>
    Array.from({ length: 5 }, (_, index) => (
      <Icon
        key={index}
        name="star"
        filled={index < n}
        className={`h-4 w-4 ${index < n ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
      />
    ));

  const totalPages = Math.ceil(ratings.length / itemsPerPage);
  const paginated = ratings.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Ratings"
        description="Delivery feedback submitted by buyers."
        icon="star"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Average rating</p>
          <div className="mt-1 flex items-center gap-3">
            <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {Number(summary.average || 0).toFixed(1)}
            </p>
            <div className="flex items-center gap-0.5">{renderStars(Math.round(Number(summary.average || 0)))}</div>
          </div>
        </Card>
        <Card className="p-5">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Total reviews</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {summary.total}
          </p>
        </Card>
      </div>

      {loading ? (
        <Spinner label="Loading ratings..." />
      ) : paginated.length === 0 ? (
        <Card>
          <EmptyState icon="star" title="No ratings yet" description="Buyer feedback will appear here after deliveries." />
        </Card>
      ) : (
        <>
          <div className="space-y-3">
            {paginated.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Order #{r.order_id}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">by {r.buyer_name || 'Buyer'}</p>
                  </div>
                  <div className="flex items-center gap-0.5">{renderStars(r.rating)}</div>
                </div>
                {r.comment && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm italic text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                    "{r.comment}"
                  </p>
                )}
                <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                  {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}
                </p>
              </Card>
            ))}
          </div>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      )}
    </div>
  );
};

export default AdminRatings;
