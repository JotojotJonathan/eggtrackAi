import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  approveOrder,
  createOrderPayment,
  deleteOrderPayment,
  EXPORT_URLS,
  getOrder,
  getOrderPayments,
  getOrders,
  rejectOrder,
  updateOrderPayment,
} from '../../api/api';
import type { Order, Payment, PaymentMethod } from '../../api/api';
import toast from 'react-hot-toast';
import SearchBar from '../../components/SearchBar';
import Pagination from '../../components/Pagination';
import ExportButton from '../../components/ExportButton';
import StatusPill from '../../components/StatusPill';
import Icon from '../../components/Icon';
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
  Textarea,
} from '../../components/ui';

const formatCurrency = (value: number | string | undefined) =>
  `₱${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const AdminOrders = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [actionId, setActionId] = useState<number | null>(null);

  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [ledgerOrder, setLedgerOrder] = useState<Order | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<number | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentForm, setPaymentForm] = useState<{
    amount: string;
    method: PaymentMethod;
    reference: string;
  }>({
    amount: '',
    method: 'COD',
    reference: '',
  });

  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const itemsPerPage = 10;

  useEffect(() => {
    loadOrders();
  }, []);

  const filtered = useMemo(() => {
    let result = [...orders];
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(
        (o) =>
          o.buyer_name?.toLowerCase().includes(s) ||
          o.order_number?.toLowerCase().includes(s) ||
          o.id.toString().includes(s) ||
          o.buyer_email?.toLowerCase().includes(s)
      );
    }
    if (statusFilter) result = result.filter((o) => o.status === statusFilter);
    if (paymentFilter) result = result.filter((o) => o.payment_status === paymentFilter);
    return result;
  }, [search, statusFilter, paymentFilter, orders]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, paymentFilter]);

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

  const handleApprove = async (id: number) => {
    setActionId(id);
    try {
      await approveOrder(id);
      toast.success('Order approved');
      await loadOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to approve order');
    } finally {
      setActionId(null);
    }
  };

  const openCancelModal = (order: Order) => {
    setCancelTarget(order);
    setCancelReason('');
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (!reason) {
      toast.error('Cancellation reason is required');
      return;
    }
    setCancelling(true);
    setActionId(cancelTarget.id);
    try {
      await rejectOrder(cancelTarget.id, reason);
      toast.success('Order cancelled');
      setCancelTarget(null);
      setCancelReason('');
      await loadOrders();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to cancel order');
    } finally {
      setCancelling(false);
      setActionId(null);
    }
  };

  const loadLedger = async (orderId: number) => {
    setLoadingPayments(true);
    try {
      const [orderRes, paymentsRes] = await Promise.all([
        getOrder(orderId),
        getOrderPayments(orderId),
      ]);
      setLedgerOrder(orderRes.data);
      setPayments(paymentsRes.data);
    } catch {
      toast.error('Failed to load payment ledger');
    } finally {
      setLoadingPayments(false);
    }
  };

  const openLedgerModal = async (order: Order) => {
    setLedgerOrder(order);
    setPayments(order.payments || []);
    setPaymentForm({
      amount: '',
      method: order.payment_method || 'COD',
      reference: '',
    });
    setEditingPaymentId(null);
    setShowLedgerModal(true);
    await loadLedger(order.id);
  };

  const resetPaymentForm = () => {
    setPaymentForm({
      amount: '',
      method: ledgerOrder?.payment_method || 'COD',
      reference: '',
    });
    setEditingPaymentId(null);
  };

  const startEditPayment = (payment: Payment) => {
    setEditingPaymentId(payment.id);
    setPaymentForm({
      amount: String(payment.amount),
      method: payment.method,
      reference: payment.reference || '',
    });
  };

  const savePayment = async () => {
    if (!ledgerOrder) return;
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    setSavingPayment(true);
    try {
      if (editingPaymentId) {
        await updateOrderPayment(ledgerOrder.id, editingPaymentId, {
          amount: paymentForm.amount,
          method: paymentForm.method,
          reference: paymentForm.reference,
        });
        toast.success('Payment updated');
      } else {
        await createOrderPayment(ledgerOrder.id, {
          amount: paymentForm.amount,
          method: paymentForm.method,
          reference: paymentForm.reference,
        });
        toast.success('Payment recorded');
      }
      resetPaymentForm();
      await Promise.all([loadLedger(ledgerOrder.id), loadOrders()]);
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to save payment');
    } finally {
      setSavingPayment(false);
    }
  };

  const removePayment = async (payment: Payment) => {
    if (!ledgerOrder) return;
    if (!confirm(`Delete payment of ${formatCurrency(payment.amount)}?`)) return;
    setSavingPayment(true);
    try {
      await deleteOrderPayment(ledgerOrder.id, payment.id);
      if (editingPaymentId === payment.id) resetPaymentForm();
      toast.success('Payment deleted');
      await Promise.all([loadLedger(ledgerOrder.id), loadOrders()]);
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to delete payment');
    } finally {
      setSavingPayment(false);
    }
  };

  const recordRemainingBalance = () => {
    if (!ledgerOrder) return;
    const balance = Number(ledgerOrder.balance || 0);
    if (balance <= 0) {
      toast('This order is already fully paid');
      return;
    }
    setEditingPaymentId(null);
    setPaymentForm((prev) => ({
      ...prev,
      amount: balance.toFixed(2),
      method: ledgerOrder.payment_method || prev.method,
    }));
  };

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Review, approve, and track buyer orders."
        icon="orders"
        actions={<ExportButton url={EXPORT_URLS.orders} filename="orders.csv" />}
      />

      <Card className="mb-5 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SearchBar value={search} onChange={setSearch} placeholder="Search buyer, order #, email..." />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="IN_DELIVERY">In delivery</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
          <Select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
            <option value="">All payments</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
          </Select>
        </div>
      </Card>

      {loading ? (
        <Spinner label="Loading orders..." />
      ) : paginated.length === 0 ? (
        <Card>
          <EmptyState
            icon="orders"
            title="No orders found"
            description="Try adjusting your search or filters."
          />
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginated.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {o.order_number || `#${o.id}`}
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{o.order_date}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800 dark:text-slate-200">{o.buyer_name || 'Unknown'}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{o.buyer_email || '-'}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {o.egg_size} · {o.egg_type}
                        <span className="block text-slate-400 dark:text-slate-500">
                          {o.quantity} {o.is_tray ? 'trays' : 'pcs'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900 dark:text-white">
                        {formatCurrency(o.total_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={o.status} />
                        {o.status === 'CANCELLED' && o.cancellation_reason && (
                          <p className="mt-1 max-w-[180px] whitespace-normal text-xs text-red-600 dark:text-red-400">
                            Reason: {o.cancellation_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openLedgerModal(o)}
                          title="Open payment ledger"
                          className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          <StatusPill status={o.payment_status || 'UNPAID'} />
                        </button>
                        <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                          {formatCurrency(o.amount_paid)} / {formatCurrency(o.total_amount)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          {o.status === 'PENDING' && (
                            <Button
                              size="sm"
                              icon="check"
                              disabled={actionId === o.id}
                              onClick={() => handleApprove(o.id)}
                              title="Approve order"
                            >
                              Approve
                            </Button>
                          )}
                          {['PENDING', 'APPROVED', 'IN_DELIVERY'].includes(o.status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              icon="x"
                              disabled={actionId === o.id}
                              onClick={() => openCancelModal(o)}
                              className="text-red-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:border-red-900 dark:hover:bg-red-950"
                              title="Cancel order"
                            >
                              Cancel
                            </Button>
                          )}
                          {o.status !== 'CANCELLED' && (
                            <Link
                              to={`/admin/map?order=${o.id}`}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                              title="View on map"
                            >
                              <Icon name="map" className="h-4 w-4" />
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      {showLedgerModal && ledgerOrder && (
        <Modal
          title="Payment ledger"
          description={`Order ${ledgerOrder.order_number || `#${ledgerOrder.id}`} · ${ledgerOrder.buyer_name || 'Unknown'}`}
          onClose={() => {
            setShowLedgerModal(false);
            setLedgerOrder(null);
            resetPaymentForm();
          }}
          footer={
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setShowLedgerModal(false);
                  setLedgerOrder(null);
                  resetPaymentForm();
                }}
              >
                Close
              </Button>
              <Button onClick={savePayment} disabled={savingPayment} icon="check">
                {savingPayment ? 'Saving...' : editingPaymentId ? 'Update payment' : 'Record payment'}
              </Button>
            </>
          }
        >
          <div className="mb-4 grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Order total</p>
              <p className="font-semibold text-slate-900 dark:text-white">{formatCurrency(ledgerOrder.total_amount)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Paid</p>
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">{formatCurrency(ledgerOrder.amount_paid)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Balance</p>
              <p className="font-semibold text-amber-700 dark:text-amber-300">{formatCurrency(ledgerOrder.balance)}</p>
            </div>
          </div>

          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {editingPaymentId ? 'Edit payment entry' : 'Add payment entry'}
            </p>
            <div className="flex gap-2">
              {Number(ledgerOrder.balance || 0) > 0 && !editingPaymentId && (
                <Button size="sm" variant="secondary" onClick={recordRemainingBalance}>
                  Record remaining balance
                </Button>
              )}
              {editingPaymentId && (
                <Button size="sm" variant="ghost" onClick={resetPaymentForm}>
                  Cancel edit
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Amount (₱)" required>
              <Input
                type="number"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                step="0.01"
                min="0.01"
                placeholder="0.00"
              />
            </Field>
            <Field label="Method" required>
              <Select
                value={paymentForm.method}
                onChange={(e) =>
                  setPaymentForm({ ...paymentForm, method: e.target.value as PaymentMethod })
                }
              >
                <option value="COD">Cash on delivery</option>
                <option value="GCASH">GCash</option>
                <option value="MAYA">Maya</option>
                <option value="BANK">Bank transfer</option>
              </Select>
            </Field>
            <Field label="Reference">
              <Input
                type="text"
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                placeholder="e.g. GCash reference"
              />
            </Field>
          </div>

          <div className="mt-5">
            <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Payment history</p>
            {loadingPayments ? (
              <Spinner label="Loading payments..." />
            ) : payments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No payments recorded yet.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-xs last:border-0 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {formatCurrency(p.amount)} · {p.method_display || p.method}
                        {p.reference ? ` · ${p.reference}` : ''}
                      </p>
                      <p className="text-slate-400 dark:text-slate-500">
                        {new Date(p.paid_at).toLocaleString()}
                        {p.recorded_by_name ? ` · ${p.recorded_by_name}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => startEditPayment(p)} disabled={savingPayment}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removePayment(p)}
                        disabled={savingPayment}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {cancelTarget && (
        <Modal
          title="Cancel order"
          description={`Order ${cancelTarget.order_number || `#${cancelTarget.id}`} · ${cancelTarget.buyer_name || 'Unknown'}`}
          onClose={() => {
            setCancelTarget(null);
            setCancelReason('');
          }}
          footer={
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason('');
                }}
              >
                Keep order
              </Button>
              <Button
                variant="danger"
                onClick={confirmCancel}
                disabled={cancelling}
                icon="x"
              >
                {cancelling ? 'Cancelling...' : 'Cancel order'}
              </Button>
            </>
          }
        >
          <Field label="Cancellation reason" required hint="This will be shown to the buyer and saved in the order history.">
            <Textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Out of stock, buyer requested cancellation, delivery issue..."
            />
          </Field>
        </Modal>
      )}
    </div>
  );
};

export default AdminOrders;
