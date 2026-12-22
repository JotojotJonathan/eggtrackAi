import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  assignDeliveryStaff,
  getDeliveries,
  getDeliveryStaff,
} from '../../api/api';
import type { Delivery, DeliveryStatus, StaffMember } from '../../api/api';
import MediaImage from '../../components/MediaImage';
import StatusPill from '../../components/StatusPill';
import { Button, Card, EmptyState, Field, Modal, PageHeader, Select, Spinner } from '../../components/ui';
import toast from 'react-hot-toast';

const DELIVERY_STEPS: { key: DeliveryStatus; label: string }[] = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'IN_TRANSIT', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Done' },
];

const DeliveryTimeline = ({ status }: { status: DeliveryStatus }) => {
  const failed = status === 'FAILED';
  const currentIndex =
    status === 'DELIVERED' ? 2 : status === 'IN_TRANSIT' ? 1 : 0;

  return (
    <div className="flex min-w-[220px] items-center gap-1">
      {DELIVERY_STEPS.map((step, index) => {
        const complete = !failed && index <= currentIndex;
        const current = index === currentIndex;
        const dotClass =
          failed && current
            ? 'bg-red-500'
            : complete
              ? 'bg-emerald-500'
              : 'bg-slate-200 dark:bg-slate-700';
        const labelClass = complete
          ? 'text-emerald-700 dark:text-emerald-400'
          : current
            ? 'text-slate-700 dark:text-slate-200'
            : 'text-slate-400 dark:text-slate-500';

        return (
          <div key={step.key} className="flex items-center gap-1">
            <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
            <span className={`text-[10px] ${labelClass}`}>{step.label}</span>
            {index < DELIVERY_STEPS.length - 1 && (
              <span
                className={`h-px w-3 ${
                  complete && !failed
                    ? 'bg-emerald-500'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            )}
          </div>
        );
      })}
      {failed && (
        <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">
          Failed
        </span>
      )}
    </div>
  );
};

const getStatusProps = (status: DeliveryStatus) => {
  switch (status) {
    case 'DELIVERED':
      return { status: 'DONE', label: 'Done' };
    case 'IN_TRANSIT':
      return { status: 'IN_TRANSIT', label: 'Out for Delivery' };
    case 'FAILED':
      return { status: 'FAILED', label: 'Failed' };
    default:
      return { status: 'NEED_TO_DELIVER', label: 'Need to deliver' };
  }
};

const getErrorMessage = (error: any) => {
  const data = error?.response?.data;
  if (data && typeof data === 'object') {
    return Object.values(data).flat().join(', ');
  }
  return error?.message || 'Something went wrong';
};

const formatDateTime = (value?: string | null) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const formatPeso = (value?: string | number | null) =>
  `₱${Number(value || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const AdminDeliveries = () => {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedDelivery, setSelectedDelivery] = useState<Delivery | null>(
    null
  );
  const [selectedStaff, setSelectedStaff] = useState('');
  const [proofDelivery, setProofDelivery] = useState<Delivery | null>(null);

  useEffect(() => {
    let active = true;

    const loadInitialData = async () => {
      const [deliveriesResult, staffResult] = await Promise.allSettled([
        getDeliveries(),
        getDeliveryStaff(),
      ]);

      if (!active) return;

      if (deliveriesResult.status === 'fulfilled') {
        setDeliveries(deliveriesResult.value.data);
      } else {
        toast.error('Failed to load deliveries');
      }

      if (staffResult.status === 'fulfilled') {
        setStaffList(staffResult.value.data);
      } else {
        console.error('Failed to load staff');
      }

      setLoading(false);
    };

    loadInitialData();
    return () => {
      active = false;
    };
  }, []);

  const loadDeliveries = async () => {
    try {
      const res = await getDeliveries();
      setDeliveries(res.data);
      return res.data;
    } catch {
      toast.error('Failed to load deliveries');
      return null;
    }
  };

  const refreshProofDelivery = async () => {
    if (!proofDelivery) return;
    const updated = await loadDeliveries();
    const current = updated?.find((delivery) => delivery.id === proofDelivery.id);
    if (current) setProofDelivery(current);
  };

  const openAssignModal = (delivery: Delivery) => {
    setSelectedDelivery(delivery);
    setSelectedStaff(
      delivery.delivery_staff ? String(delivery.delivery_staff) : ''
    );
    setShowAssignModal(true);
  };

  const handleAssign = async () => {
    if (!selectedDelivery) return;

    try {
      await assignDeliveryStaff(
        selectedDelivery.id,
        selectedStaff ? Number(selectedStaff) : null
      );
      toast.success(selectedStaff ? 'Staff assigned' : 'Staff unassigned');
      setShowAssignModal(false);
      await loadDeliveries();
    } catch (error: any) {
      toast.error(getErrorMessage(error));
    }
  };

  const proofStatus = proofDelivery
    ? getStatusProps(proofDelivery.status)
    : null;

  return (
    <div>
      <PageHeader
        title="Deliveries"
        description={`${deliveries.length} deliveries · track status, assign staff, and review proof`}
        icon="truck"
      />

      {loading ? (
        <Spinner label="Loading deliveries..." />
      ) : deliveries.length === 0 ? (
        <Card>
          <EmptyState icon="truck" title="No deliveries yet" description="Deliveries are created when orders are approved." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Buyer</th>
                <th className="px-4 py-3">Home address</th>
                <th className="px-4 py-3">Timeline</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {deliveries.map((delivery) => {
                const statusProps = getStatusProps(delivery.status);
                const hasCoordinates = Boolean(
                  delivery.buyer_lat && delivery.buyer_lng
                );

                return (
                  <tr
                    key={delivery.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {delivery.order_number || `#${delivery.order}`}
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        {formatDateTime(delivery.delivery_date)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {delivery.order_buyer || 'Unknown'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="block max-w-[240px] truncate text-xs text-slate-600 dark:text-slate-400"
                        title={delivery.order_address || ''}
                      >
                        {delivery.order_address || '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <DeliveryTimeline status={delivery.status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill
                        status={statusProps.status}
                        label={statusProps.label}
                      />
                    </td>
                    <td className="px-4 py-3">
                      {delivery.staff_name ? (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-950 dark:text-blue-300">
                          {delivery.staff_name}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => openAssignModal(delivery)}
                        >
                          {delivery.staff_name ? 'Reassign' : 'Assign'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setProofDelivery(delivery)}
                        >
                          Proof
                        </Button>
                        {hasCoordinates ? (
                          <Link
                            to={`/admin/map?order=${delivery.order}`}
                            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Map
                          </Link>
                        ) : (
                          <span
                            className="cursor-not-allowed rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-300 dark:border-slate-800 dark:text-slate-600"
                            title="Buyer location is not geocoded"
                          >
                            Map
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      {showAssignModal && (
        <Modal
          title="Assign delivery staff"
          description={`${selectedDelivery?.order_number || `#${selectedDelivery?.order}`} · ${selectedDelivery?.order_buyer || ''}`}
          onClose={() => setShowAssignModal(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setShowAssignModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleAssign} icon="check">
                Save
              </Button>
            </>
          }
        >
          <Field label="Select staff">
            <Select
              value={selectedStaff}
              onChange={(event) => setSelectedStaff(event.target.value)}
            >
              <option value="">- Unassigned -</option>
              {staffList.map((staff) => (
                <option key={staff.id} value={staff.id}>
                  {staff.username} ({staff.email})
                </option>
              ))}
            </Select>
          </Field>
        </Modal>
      )}

      {proofDelivery && proofStatus && (
        <Modal
          title="Proof of delivery"
          description={`${proofDelivery.order_number || `#${proofDelivery.order}`} · ${proofDelivery.order_buyer || ''}`}
          onClose={() => setProofDelivery(null)}
          size="lg"
          footer={
            <>
              {proofDelivery.buyer_lat && proofDelivery.buyer_lng && (
                <Link
                  to={`/admin/map?order=${proofDelivery.order}`}
                  className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
                >
                  View on map
                </Link>
              )}
              <Button variant="outline" onClick={() => setProofDelivery(null)}>
                Close
              </Button>
            </>
          }
        >
          <div className="mb-4">
            <StatusPill status={proofStatus.status} label={proofStatus.label} size="md" />
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
              Image Proof
            </h4>
            {proofDelivery.photo_proof ? (
              <MediaImage
                src={proofDelivery.photo_proof}
                alt="Delivery proof"
                className="max-h-72 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain dark:border-slate-700 dark:bg-slate-950"
                onRefresh={refreshProofDelivery}
                fallback={
                  <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
                    No photo proof uploaded
                  </div>
                }
              />
            ) : (
              <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
                No photo proof uploaded
              </div>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Payment Method
              </h4>
              <StatusPill status={proofDelivery.order_payment_status || 'UNPAID'} />
            </div>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Total amount
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {formatPeso(proofDelivery.order_total_amount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Amount paid
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {formatPeso(proofDelivery.order_amount_paid)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Partial amount
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {formatPeso(proofDelivery.order_balance)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Payment method
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {proofDelivery.order_payment_method || 'COD'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Reference number
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {proofDelivery.order_payment_reference || '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Payment status
                </p>
                <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {proofDelivery.order_payment_status || 'UNPAID'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Home address
              </p>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {proofDelivery.order_address || '-'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Delivered at
              </p>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {formatDateTime(proofDelivery.delivered_at)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Failure reason
              </p>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {proofDelivery.failure_reason || '-'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Notes
              </p>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                {proofDelivery.notes || '-'}
              </p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AdminDeliveries;
