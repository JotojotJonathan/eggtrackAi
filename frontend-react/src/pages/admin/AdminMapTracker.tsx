import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { useSearchParams } from 'react-router-dom';
import {
  geocodeAllBuyers as geocodeAllBuyersApi,
  getBuyer,
  getDeliveries,
  getOrder,
  setBuyerLocation,
} from '../../api/api';
import { Button, Card, EmptyState, PageHeader } from '../../components/ui';
import StatusPill from '../../components/StatusPill';
import toast from 'react-hot-toast';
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
const FARM_NAME = 'EggTrack Farm — Corazon, San Miguel, Bohol';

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

const pendingIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

const deliveredIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

const failedIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-grey.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

const manualPinIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34],
});

const getMarkerIcon = (status?: string) => {
  if (status === 'DELIVERED') return deliveredIcon;
  if (status === 'FAILED') return failedIcon;
  return pendingIcon;
};

// Helper: Fly to location
const FlyToMarker = ({ position }: { position: [number, number] | null }) => {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, 18, { duration: 1.2 }); 
  }, [position, map]);
  return null;
};

// Helper: Routing Machine (Actual Road Route)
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

const AdminMapTracker = () => {
  const [searchParams] = useSearchParams();
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const [focusOrderId, setFocusOrderId] = useState<string>('');
  const [mapType, setMapType] = useState<'street' | 'satellite'>('street');
  const [manualPin, setManualPin] = useState<[number, number] | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  useEffect(() => {
    loadDeliveries();
    const orderParam = searchParams.get('order');
    const buyerParam = searchParams.get('buyer');
    if (orderParam) setFocusOrderId(orderParam);
    if (buyerParam) {
      const buyerId = Number(buyerParam);
      if (Number.isInteger(buyerId) && buyerId > 0) {
        getBuyer(buyerId)
          .then((res) => {
            const buyer = res.data;
            const coordinates = getValidCoordinates(buyer.latitude, buyer.longitude);
            if (!coordinates) {
              toast.error('This buyer has no pinned location yet. Edit the buyer to add one.');
              return;
            }
            const mappedBuyer = {
              id: `buyer-${buyer.id}`,
              buyer_id: buyer.id,
              order_buyer: buyer.name,
              order_address: buyer.full_address,
              order_phone: buyer.phone,
              buyer_lat: coordinates[0],
              buyer_lng: coordinates[1],
              buyer_location_source: buyer.location_source,
              status: 'PENDING',
            };
            setSelected(mappedBuyer);
            setManualPin(coordinates);
            setFlyTo(coordinates);
          })
          .catch(() => toast.error('Failed to load buyer'));
      }
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    if (!focusOrderId) return;

    const target = deliveries.find(
      (d) => d.order?.toString() === focusOrderId || d.order_number === focusOrderId
    );
    const targetCoordinates = target
      ? getValidCoordinates(target.buyer_lat, target.buyer_lng)
      : null;
    if (target && targetCoordinates) {
      setFlyTo(targetCoordinates);
      setSelected(target);
      setManualPin(targetCoordinates);
      return;
    }

    const orderId = Number(focusOrderId);
    if (!Number.isInteger(orderId) || orderId <= 0) return;

    getOrder(orderId)
      .then((res) => {
        if (cancelled) return;
        const order: any = res.data;
        const coordinates = getValidCoordinates(order.buyer_lat, order.buyer_lng);
        if (!coordinates) return;
        setFlyTo(coordinates);
        setManualPin(coordinates);
        setSelected({
          id: `order-${order.id}`,
          order: order.id,
          buyer_id: order.buyer,
          order_number: order.order_number,
          order_buyer: order.buyer_name,
          order_address: order.buyer_address,
          order_phone: order.buyer_phone,
          buyer_lat: coordinates[0],
          buyer_lng: coordinates[1],
          buyer_location_source: order.buyer_location_source,
          status: order.status === 'COMPLETED' ? 'DELIVERED' : 'PENDING',
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [deliveries, focusOrderId]);

  const loadDeliveries = async () => {
    try {
      const res = await getDeliveries();
      const withCoords = res.data.filter((d: any) =>
        getValidCoordinates(d.buyer_lat, d.buyer_lng) !== null
      );
      setDeliveries(withCoords);
    } catch {
      toast.error('Failed to load deliveries');
    }
  };

  const geocodeAllBuyers = async () => {
    try {
      const res = await geocodeAllBuyersApi(true);
      toast.success(`Re-geocoded ${res.data.geocoded} of ${res.data.total} buyers`);
      loadDeliveries();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to geocode');
    }
  };

  const saveManualPin = async () => {
    if (!selected?.buyer_id || !manualPin) {
      toast.error('Select a buyer marker first');
      return;
    }
    setSavingPin(true);
    try {
      await setBuyerLocation(selected.buyer_id, {
        latitude: manualPin[0],
        longitude: manualPin[1],
      });
      setSelected((prev: any) =>
        prev
          ? {
              ...prev,
              buyer_lat: manualPin[0],
              buyer_lng: manualPin[1],
              buyer_location_source: 'MANUAL',
            }
          : prev
      );
      setDeliveries((prev) =>
        prev.map((delivery) =>
          delivery.buyer_id === selected.buyer_id
            ? {
                ...delivery,
                buyer_lat: manualPin[0],
                buyer_lng: manualPin[1],
                buyer_location_source: 'MANUAL',
              }
            : delivery
        )
      );
      toast.success('Exact location pinned');
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to save location');
    } finally {
      setSavingPin(false);
    }
  };

  const getDirectionsUrl = (lat: number, lng: number) =>
    `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${FARM_LOCATION.lat},${FARM_LOCATION.lng}`)}&destination=${encodeURIComponent(`${lat},${lng}`)}&travelmode=driving`;

  const getStreetViewUrl = (lat: number, lng: number) =>
    `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(`${lat},${lng}`)}`;

  const selectedCoordinates = selected
    ? getValidCoordinates(selected.buyer_lat, selected.buyer_lng)
    : null;

  const mappedDeliveries =
    selected &&
    selectedCoordinates &&
    !deliveries.some((d) => String(d.id) === String(selected.id))
      ? [selected, ...deliveries]
      : deliveries;

  return (
    <div>
      <PageHeader
        title="Map tracker"
        description="View delivery locations and route from the farm."
        icon="map"
        actions={
          <>
            <Button variant="outline" onClick={geocodeAllBuyers}>
              Re-geocode buyers
            </Button>
            <Button variant="secondary" onClick={() => setMapType(mapType === 'street' ? 'satellite' : 'street')}>
              {mapType === 'street' ? 'Satellite' : 'Street'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="relative z-0 h-[500px] overflow-hidden lg:col-span-2 lg:h-[600px]">
          <MapContainer center={[FARM_LOCATION.lat, FARM_LOCATION.lng]} zoom={12} style={{ height: '100%', width: '100%' }}>
            {mapType === 'satellite' ? (
              <TileLayer url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}" attribution='&copy; Google Maps Satellite' />
            ) : (
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap' />
            )}

            <FlyToMarker position={flyTo} />

            <Marker position={[FARM_LOCATION.lat, FARM_LOCATION.lng]} icon={farmIcon}>
              <Popup><strong>{FARM_NAME}</strong></Popup>
            </Marker>

            {mappedDeliveries.map((d) => (
              <Marker
                key={d.id}
                position={[d.buyer_lat, d.buyer_lng]}
                icon={getMarkerIcon(d.status)}
                eventHandlers={{
                  click: () => {
                    setSelected(d);
                    setManualPin([d.buyer_lat, d.buyer_lng]);
                    setFlyTo([d.buyer_lat, d.buyer_lng]);
                  },
                }}
              >
                <Popup>
                  <div className="text-center">
                    <strong className="mb-1 block">{d.order_number || `#${d.order}`}</strong>
                    <p className="mb-2 text-xs">{d.order_buyer}</p>
                    <div className="mb-2 flex justify-center">
                      <StatusPill status={d.status} />
                    </div>
                    <a
                      href={getStreetViewUrl(d.buyer_lat, d.buyer_lng)}
                      target="_blank"
                      rel="noreferrer"
                      className="mb-1 block w-full rounded bg-slate-700 px-2 py-1 text-xs text-white hover:bg-slate-800"
                    >
                      Street view
                    </a>
                    <a
                      href={getDirectionsUrl(d.buyer_lat, d.buyer_lng)}
                      target="_blank"
                      rel="noreferrer"
                      className="block w-full rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                    >
                      Directions
                    </a>
                  </div>
                </Popup>
              </Marker>
            ))}

            {selected && manualPin && selected.buyer_id && (
              <Marker
                draggable
                position={manualPin}
                icon={manualPinIcon}
                eventHandlers={{
                  dragend: (event) => {
                    const point = (event.target as L.Marker).getLatLng();
                    setManualPin([point.lat, point.lng]);
                  },
                }}
              >
                <Popup>
                  <div className="text-center">
                    <strong className="mb-1 block">Exact location pin</strong>
                    <p className="text-xs">Drag this pin, then use “Save exact pin”.</p>
                  </div>
                </Popup>
              </Marker>
            )}

            {selected && selectedCoordinates && (
              <RoutingMachine from={[FARM_LOCATION.lat, FARM_LOCATION.lng]} to={selectedCoordinates} />
            )}
          </MapContainer>
        </Card>

        <Card className="max-h-[600px] overflow-y-auto p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            Deliveries ({mappedDeliveries.length})
          </h2>
          {mappedDeliveries.length === 0 ? (
            <EmptyState icon="map" title="No mapped deliveries" description="Geocode buyers to see their locations." />
          ) : (
            <div className="space-y-2">
              {mappedDeliveries.map((d) => (
                <div
                  key={d.id}
                  onClick={() => {
                    setSelected(d);
                    setManualPin([d.buyer_lat, d.buyer_lng]);
                    setFlyTo([d.buyer_lat, d.buyer_lng]);
                  }}
                  className={`cursor-pointer rounded-xl border border-l-4 p-3 transition ${
                    selected?.id === d.id
                      ? 'border-blue-200 border-l-blue-500 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/50'
                      : `border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60 ${
                          d.status === 'DELIVERED'
                            ? 'border-l-emerald-500'
                            : d.status === 'FAILED'
                              ? 'border-l-slate-400'
                              : 'border-l-red-500'
                        }`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{d.order_number || `#${d.order}`}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{d.order_buyer}</p>
                    </div>
                    <StatusPill status={d.status} />
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{d.order_address}</p>
                </div>
              ))}
            </div>
          )}

          {selected && (
            <div className="mt-6 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Location details</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {selected.order_address || 'No address recorded'}
                </p>
                {selected.order_phone && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Contact: {selected.order_phone}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {selected.buyer_location_source === 'MANUAL' ? 'Manual pin' : 'Automatic geocode'}
                  </span>
                  {manualPin && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {manualPin[0].toFixed(6)}, {manualPin[1].toFixed(6)}
                    </span>
                  )}
                </div>
              </div>

              {selected.buyer_id && manualPin && (
                <Button
                  variant="outline"
                  onClick={saveManualPin}
                  disabled={savingPin}
                  icon="map"
                  className="w-full"
                >
                  {savingPin ? 'Saving...' : 'Save exact pin'}
                </Button>
              )}

              {selectedCoordinates && (
                <>
                  <a
                    href={getDirectionsUrl(selectedCoordinates[0], selectedCoordinates[1])}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg bg-emerald-600 py-2 text-center text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    Get directions
                  </a>
                  <a
                    href={getStreetViewUrl(selectedCoordinates[0], selectedCoordinates[1])}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-slate-300 bg-white py-2 text-center text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    View street view
                  </a>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdminMapTracker;
