import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import {
  getDeliveries,
  getPendingDeliveries,
  markDelivered,
  markDeliveryFailed,
} from '../api/api';
import type { PaymentMethod } from '../api/api';
import toast from 'react-hot-toast';
import MediaImage from '../components/MediaImage';
import { Button, Card, EmptyState, Field, Input, LoadingRegion, Modal, Select, Skeleton, Textarea } from '../components/ui';
import StatusPill from '../components/StatusPill';
import L from 'leaflet';
import 'leaflet-routing-machine';
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const FARM_LOCATION = { lat: 9.9886, lng: 124.3442 }; // Corazon, San Miguel, Bohol
const FARM_NAME = 'EggTrack Farm';

const getValidCoordinates = (lat: unknown, lng: unknown): [number, number] | null => {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }
  return [lat, lng];
};

const farmIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

const buyerIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

// Helper: Fly to Location
const FlyToLocation = ({ position }: { position: [number, number] | null }) => {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, 18, { duration: 1.2 });
  }, [position, map]);
  return null;
};

// Helper: Routing Machine
const RoutingMachine = ({ from, to }: { from: [number, number]; to: [number, number] | null }) => {
  const map = useMap();
  
  useEffect(() => {
    if (!to) return;
    // @ts-ignore
    const routingControl = L.Routing.control({
      waypoints: [L.latLng(from[0], from[1]), L.latLng(to[0], to[1])],
      routeWhileDragging: false,
      showAlternatives: false,
      fitSelectedRoutes: false,
      lineOptions: { styles: [{ color: '#3b82f6', weight: 5, opacity: 0.8 }] },
      createMarker: () => null,
      show: false,
      addWaypoints: false,
      draggableWaypoints: false,
    }).addTo(map);

    return () => {
      map.removeControl(routingControl);
    };
  }, [map, from, to]);

  return null;
};

const DeliveryProofImage = ({
  src,
  onRefresh,
}: {
  src: string;
  onRefresh?: () => Promise<void> | void;
}) => {
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="relative h-24 w-24 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
      {!loaded && <Skeleton className="absolute inset-0" />}
      <MediaImage
        src={src}
        alt="Delivery proof"
        className="h-full w-full object-cover"
        onLoad={() => setLoaded(true)}
        onRefresh={onRefresh}
        fallback={
          <span className="relative z-10 flex h-full w-full items-center justify-center bg-slate-50 p-1 text-center text-[11px] text-slate-400 dark:bg-slate-900 dark:text-slate-500">
            Image unavailable
          </span>
        }
      />
    </div>
  );
};

const Delivery = () => {
  const [pending, setPending] = useState<any[]>([]);
  const [completed, setCompleted] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDelivery, setSelectedDelivery] = useState<any>(null);
  const [showModal, setShowModal] = useState(false);
  const [showFailModal, setShowFailModal] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [failureReason, setFailureReason] = useState('');
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const [mapType, setMapType] = useState<'street' | 'satellite'>('street');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [paymentReference, setPaymentReference] = useState('');
  const [amountPaid, setAmountPaid] = useState('0');

  const formatPeso = (value?: string | number | null) =>
    `₱${Number(value || 0).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  useEffect(() => {
    loadDeliveries(true);
  }, []);

  const loadDeliveries = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const pendingRes = await getPendingDeliveries();
      setPending(pendingRes.data);
      const allRes = await getDeliveries();
      setCompleted(allRes.data.filter((d: any) => d.status === 'DELIVERED').slice(0, 20));
    } catch (error) {
      console.error('Error loading deliveries:', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const openDeliverModal = (delivery: any) => {
    setSelectedDelivery(delivery);
    setPhoto(null);
    setPaymentMethod((delivery.order_payment_method as PaymentMethod) || 'COD');
    setPaymentReference(delivery.order_payment_reference || '');
    setAmountPaid(String(delivery.order_amount_paid ?? '0'));
    setShowModal(true);
  };

  const selectedTotal = Number(selectedDelivery?.order_total_amount || 0);
  const selectedPreviousPaid = Number(selectedDelivery?.order_amount_paid || 0);
  const parsedAmountPaid = Number(amountPaid);
  const selectedRemaining =
    Number.isFinite(parsedAmountPaid) && Number.isFinite(selectedTotal)
      ? Math.max(selectedTotal - parsedAmountPaid, 0)
      : 0;
  const livePaymentStatus =
    !Number.isFinite(parsedAmountPaid) || parsedAmountPaid <= 0
      ? 'UNPAID'
      : parsedAmountPaid >= selectedTotal
        ? 'PAID'
        : 'PARTIAL';

  const handleMarkDelivered = async () => {
    if (!selectedDelivery) return;
    const paidValue = Number(amountPaid);
    if (amountPaid === '' || !Number.isFinite(paidValue) || paidValue < 0) {
      toast.error('Enter a valid amount paid');
      return;
    }
    if (paidValue < selectedPreviousPaid) {
      toast.error('Amount paid cannot be lower than the previous payment');
      return;
    }
    if (paidValue > selectedTotal) {
      toast.error('Amount paid cannot exceed the order total');
      return;
    }
    const formData = new FormData();
    if (photo) formData.append('photo_proof', photo);
    formData.append('amount_paid', paidValue.toFixed(2));
    formData.append('payment_method', paymentMethod);
    formData.append('payment_reference', paymentReference.trim());
    try {
      await markDelivered(selectedDelivery.id, formData);
      toast.success('Delivery completed');
      setShowModal(false);
      setSelectedDelivery(null);
      setFlyTo(null);
      loadDeliveries();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to mark as delivered');
    }
  };

  const handleMarkFailed = async () => {
    if (!selectedDelivery) return;
    if (!failureReason.trim()) {
      toast.error('Please provide a reason');
      return;
    }
    try {
      await markDeliveryFailed(selectedDelivery.id, failureReason.trim());
      toast.success('Delivery marked as failed');
      setShowFailModal(false);
      setShowModal(false);
      setFailureReason('');
      loadDeliveries();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to update delivery');
    }
  };

  const routeTo = selectedDelivery
    ? getValidCoordinates(selectedDelivery.buyer_lat, selectedDelivery.buyer_lng)
    : null;

  const getDirectionsUrl = (lat: number, lng: number) =>
    `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${FARM_LOCATION.lat},${FARM_LOCATION.lng}`)}&destination=${encodeURIComponent(`${lat},${lng}`)}&travelmode=driving`;

  const getStreetViewUrl = (lat: number, lng: number) =>
    `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(`${lat},${lng}`)}`;

  return (
    <div className="space-y-6">
      <Card className="p-4 lg:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white lg:text-xl">
            Delivery route map
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setMapType(mapType === 'street' ? 'satellite' : 'street')}
          >
            {mapType === 'street' ? 'Satellite' : 'Street'}
          </Button>
        </div>

        {loading ? (
          <LoadingRegion label="Loading delivery map...">
            <div aria-hidden="true" className="space-y-4">
              <Skeleton className="h-4 w-80 max-w-full" />
              <Skeleton className="h-[450px] w-full rounded-xl" />
            </div>
          </LoadingRegion>
        ) : (
          <>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          Select a pending delivery to view its road route and exact location.
        </p>

        <div className="relative z-0 h-[450px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <MapContainer center={[FARM_LOCATION.lat, FARM_LOCATION.lng]} zoom={13} style={{ height: '100%', width: '100%' }}>
            {mapType === 'satellite' ? (
              <TileLayer url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}" attribution='&copy; Google Satellite' />
            ) : (
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap' />
            )}

            <FlyToLocation position={flyTo} />

            <Marker position={[FARM_LOCATION.lat, FARM_LOCATION.lng]} icon={farmIcon}>
              <Popup><strong>{FARM_NAME}</strong></Popup>
            </Marker>

            {pending.map((d) => {
              const coordinates = getValidCoordinates(d.buyer_lat, d.buyer_lng);
              if (!coordinates) return null;
              return (
                <Marker key={d.id} position={coordinates} icon={buyerIcon}>
                  <Popup>
                    <div className="text-center">
                      <strong className="mb-1 block">{d.order_number || `#${d.order}`}</strong>
                      <p className="mb-2 text-xs">{d.order_buyer}</p>
                      <a
                        href={getStreetViewUrl(coordinates[0], coordinates[1])}
                        target="_blank"
                        rel="noreferrer"
                        className="mb-1 block w-full rounded bg-slate-700 px-2 py-1 text-xs text-white hover:bg-slate-800"
                      >
                        Street view
                      </a>
                      <a
                        href={getDirectionsUrl(coordinates[0], coordinates[1])}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                      >
                        Directions
                      </a>
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            {routeTo && <RoutingMachine from={[FARM_LOCATION.lat, FARM_LOCATION.lng]} to={routeTo} />}
          </MapContainer>
        </div>

        {selectedDelivery && routeTo && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <a
              href={getDirectionsUrl(routeTo[0], routeTo[1])}
              target="_blank"
              rel="noreferrer"
              className="flex flex-1 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
            >
              Open route in Google Maps
            </a>
            <a
              href={getStreetViewUrl(routeTo[0], routeTo[1])}
              target="_blank"
              rel="noreferrer"
              className="flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Street view
            </a>
          </div>
        )}
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-4 lg:p-6">
          <h2 className="mb-4 text-lg font-semibold tracking-tight text-slate-900 dark:text-white lg:text-xl">
            Pending deliveries
          </h2>
          {loading ? (
            <LoadingRegion label="Loading pending deliveries..." className="space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3.5 w-40" />
                      <Skeleton className="h-3.5 w-full max-w-sm" />
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3.5 w-20" />
                    </div>
                    <Skeleton className="h-8 w-20 rounded-lg" />
                  </div>
                </div>
              ))}
            </LoadingRegion>
          ) : pending.length === 0 ? (
            <EmptyState icon="truck" title="No pending deliveries" description="New assigned deliveries will appear here." />
          ) : (
            <div className="space-y-3">
              {pending.map((d) => (
                <div
                  key={d.id}
                  onClick={() => {
                    setSelectedDelivery(d);
                    const coordinates = getValidCoordinates(d.buyer_lat, d.buyer_lng);
                    if (coordinates) setFlyTo(coordinates);
                  }}
                  className={`cursor-pointer rounded-xl border border-l-4 border-slate-200 border-l-amber-400 bg-slate-50 p-4 transition hover:bg-amber-50/60 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:bg-slate-800 ${
                    selectedDelivery?.id === d.id ? 'ring-2 ring-amber-500/60' : ''
                  }`}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex-1">
                      <p className="font-semibold text-slate-900 dark:text-white">{d.order_number || `#${d.order}`}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{d.order_buyer}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">{d.order_address}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">{d.order_phone}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {d.order_quantity} {d.is_tray ? 'trays' : 'pcs'}
                      </p>

                      {d.buyer_lat && d.buyer_lng && (
                        <div className="mt-2 flex gap-2" onClick={(e) => e.stopPropagation()}>
                          <a href={getDirectionsUrl(d.buyer_lat, d.buyer_lng)} target="_blank" rel="noreferrer" className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300">
                            Navigate
                          </a>
                          <a href={getStreetViewUrl(d.buyer_lat, d.buyer_lng)} target="_blank" rel="noreferrer" className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200">
                            Street view
                          </a>
                        </div>
                      )}
                    </div>
                    <Button
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDeliverModal(d);
                      }}
                      className="whitespace-nowrap"
                    >
                      Deliver
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 lg:p-6">
          <h2 className="mb-4 text-lg font-semibold tracking-tight text-slate-900 dark:text-white lg:text-xl">
            Completed deliveries
          </h2>
          {loading ? (
            <LoadingRegion label="Loading completed deliveries..." className="space-y-3">
              {Array.from({ length: 2 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3.5 w-24" />
                    </div>
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                  <Skeleton className="mt-2 h-3.5 w-48" />
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-white/70 p-3 dark:bg-slate-900/50">
                    {Array.from({ length: 4 }).map((__, itemIndex) => (
                      <Skeleton key={itemIndex} className="h-3.5 w-24" />
                    ))}
                  </div>
                  <div className="mt-3">
                    <Skeleton className="mb-1 h-3 w-20" />
                    <Skeleton className="h-24 w-24 rounded-lg" />
                  </div>
                </div>
              ))}
            </LoadingRegion>
          ) : completed.length === 0 ? (
            <EmptyState icon="check" title="No completed deliveries" description="Delivered orders will be listed here." />
          ) : (
            <div className="max-h-[500px] space-y-3 overflow-y-auto">
              {completed.map((d) => (
                <div key={d.id} className="rounded-xl border border-slate-200 border-l-4 border-l-emerald-400 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{d.order_number || `#${d.order}`}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{d.order_buyer}</p>
                    </div>
                    <StatusPill status={d.order_payment_status || 'UNPAID'} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Delivered: {d.delivered_at ? new Date(d.delivered_at).toLocaleString() : 'N/A'}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-white/70 p-3 text-xs text-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
                    <span>Total: <strong>{formatPeso(d.order_total_amount)}</strong></span>
                    <span>Paid: <strong>{formatPeso(d.order_amount_paid)}</strong></span>
                    <span>Balance: <strong>{formatPeso(d.order_balance)}</strong></span>
                    <span>Method: <strong>{d.order_payment_method || 'COD'}</strong></span>
                    {d.order_payment_reference && (
                      <span className="col-span-2">Reference: <strong>{d.order_payment_reference}</strong></span>
                    )}
                  </div>
                  {d.photo_proof && (
                    <div className="mt-3">
                      <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Image Proof</p>
                      <DeliveryProofImage
                        src={d.photo_proof}
                        onRefresh={() => loadDeliveries()}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {showModal && (
        <Modal
          title="Complete delivery"
          description={`${selectedDelivery?.order_number || `Order #${selectedDelivery?.order}`} · ${selectedDelivery?.order_buyer || ''}`}
          onClose={() => setShowModal(false)}
          size="lg"
          footer={
            <>
              <Button variant="danger" onClick={() => setShowFailModal(true)}>
                Mark failed
              </Button>
              <Button onClick={handleMarkDelivered} icon="check">
                Confirm delivery
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <section className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Image Proof
              </h3>
              <Field label="Delivery photo">
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                />
                {photo && (
                  <img src={URL.createObjectURL(photo)} alt="Preview" className="mt-2 h-40 w-full rounded-xl border border-slate-200 object-cover dark:border-slate-700" />
                )}
              </Field>
            </section>

            <section className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Payment Method
                </h3>
                <StatusPill status={livePaymentStatus} />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Payment method" required>
                  <Select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  >
                    <option value="COD">Cash on Delivery</option>
                    <option value="GCASH">GCash</option>
                    <option value="MAYA">Maya</option>
                    <option value="BANK">Bank Transfer</option>
                  </Select>
                </Field>

                <Field label="Reference number">
                  <Input
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Optional"
                    maxLength={100}
                  />
                </Field>

                <Field label="Amount paid" hint="Cumulative total paid for this order." required>
                  <Input
                    type="number"
                    min={0}
                    max={selectedTotal}
                    step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                  />
                </Field>

                <Field label="Partial amount" hint="Remaining balance after this payment.">
                  <Input value={formatPeso(selectedRemaining)} disabled readOnly />
                </Field>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <span>Order total: <strong>{formatPeso(selectedTotal)}</strong></span>
                <span>Previously paid: <strong>{formatPeso(selectedPreviousPaid)}</strong></span>
                <span>Payment status: <strong>{livePaymentStatus}</strong></span>
              </div>
            </section>
          </div>
        </Modal>
      )}

      {showFailModal && (
        <Modal
          title="Delivery failed"
          description="Tell us why this delivery could not be completed."
          onClose={() => setShowFailModal(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setShowFailModal(false)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={handleMarkFailed}>
                Confirm failed
              </Button>
            </>
          }
        >
          <Field label="Reason" required>
            <Textarea
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
              rows={3}
              placeholder="e.g., Buyer not available, wrong address..."
            />
          </Field>
        </Modal>
      )}
    </div>
  );
};

export default Delivery;