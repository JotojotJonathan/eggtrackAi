import { useEffect, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import toast from 'react-hot-toast';
import {
  getMyBuyerProfile,
  setMyBuyerLocation,
  updateMyBuyerProfile,
} from '../api/api';
import type { BuyerProfile } from '../api/api';
import { barangays, provinces, provincesList } from '../data/philippines';
import Icon from './Icon';
import { Button, Card, Field, Input, Select, Spinner } from './ui';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const buyerPinIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});

const DEFAULT_CENTER: [number, number] = [9.9886, 124.3442];

const validCoordinates = (lat: unknown, lng: unknown): [number, number] | null => {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return [lat, lng];
};

const MapFocus = ({ position }: { position: [number, number] | null }) => {
  const map = useMap();
  useEffect(() => {
    if (position) {
      map.flyTo(position, Math.max(map.getZoom(), 16), { duration: 0.8 });
    }
  }, [position, map]);
  return null;
};

const MapClickHandler = ({ onPick }: { onPick: (position: [number, number]) => void }) => {
  useMapEvents({
    click(event) {
      onPick([event.latlng.lat, event.latlng.lng]);
    },
  });
  return null;
};

interface AddressFormState {
  province: string;
  municipality: string;
  barangay: string;
  purok: string;
  landmark: string;
}

const emptyAddress = (): AddressFormState => ({
  province: '',
  municipality: '',
  barangay: '',
  purok: '',
  landmark: '',
});

const BuyerLocationEditor = () => {
  const [profile, setProfile] = useState<BuyerProfile | null>(null);
  const [address, setAddress] = useState<AddressFormState>(emptyAddress);
  const [pin, setPin] = useState<[number, number] | null>(null);
  const [focusPosition, setFocusPosition] = useState<[number, number] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingAddress, setSavingAddress] = useState(false);
  const [savingPin, setSavingPin] = useState(false);

  useEffect(() => {
    let active = true;
    getMyBuyerProfile()
      .then((response) => {
        if (!active) return;
        const data = response.data;
        setProfile(data);
        setAddress({
          province: data.province || '',
          municipality: data.municipality || '',
          barangay: data.barangay || '',
          purok: data.purok || '',
          landmark: data.landmark || '',
        });
        const coordinates = validCoordinates(data.latitude, data.longitude);
        setPin(coordinates);
        setFocusPosition(coordinates);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const status = (error as { response?: { status?: number } })?.response?.status;
        setLoadError(
          status === 404
            ? 'Buyer profile not found. Please contact the farm to link your account.'
            : 'Could not load your delivery location.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const municipalities = address.province ? provinces[address.province] || [] : [];
  const barangayList = address.municipality ? barangays[address.municipality] || [] : [];
  const hasPin = pin !== null;
  const isManual = profile?.location_source === 'MANUAL';

  const getError = (error: unknown, fallback: string) => {
    const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
    if (data?.error && typeof data.error === 'string') return data.error;
    if (data?.detail && typeof data.detail === 'string') return data.detail;
    return fallback;
  };

  const handleAddressChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = event.target;
    if (name === 'province') {
      setAddress((current) => ({
        ...current,
        province: value,
        municipality: '',
        barangay: '',
      }));
    } else if (name === 'municipality') {
      setAddress((current) => ({ ...current, municipality: value, barangay: '' }));
    } else {
      setAddress((current) => ({ ...current, [name]: value }));
    }
  };

  const handleSaveAddress = async () => {
    if (!address.province || !address.municipality || !address.barangay) {
      toast.error('Please select province, municipality, and barangay');
      return;
    }
    setSavingAddress(true);
    try {
      const response = await updateMyBuyerProfile({
        province: address.province,
        municipality: address.municipality,
        barangay: address.barangay,
        purok: address.purok.trim(),
        landmark: address.landmark.trim(),
      });
      const data = response.data;
      setProfile(data);
      setAddress({
        province: data.province || '',
        municipality: data.municipality || '',
        barangay: data.barangay || '',
        purok: data.purok || '',
        landmark: data.landmark || '',
      });
      const coordinates = validCoordinates(data.latitude, data.longitude);
      setPin(coordinates);
      setFocusPosition(coordinates);
      if (coordinates) {
        toast.success('Address updated and map location found');
      } else {
        toast.success('Address updated. Pin your exact location on the map below.');
      }
    } catch (error: unknown) {
      toast.error(getError(error, 'Could not update your address'));
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSavePin = async () => {
    if (!pin) {
      toast.error('Click the map to place your pin first');
      return;
    }
    setSavingPin(true);
    try {
      const response = await setMyBuyerLocation({
        latitude: pin[0],
        longitude: pin[1],
      });
      setProfile(response.data);
      const coordinates = validCoordinates(response.data.latitude, response.data.longitude);
      setPin(coordinates || pin);
      setFocusPosition(coordinates || pin);
      toast.success('Delivery pin saved');
    } catch (error: unknown) {
      toast.error(getError(error, 'Could not save your map pin'));
    } finally {
      setSavingPin(false);
    }
  };

  if (loading) {
    return (
      <Card className="p-6">
        <Spinner label="Loading delivery location..." />
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="p-6">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Delivery location</h2>
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{loadError}</p>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Icon name="location" className="h-4 w-4" />
            </span>
            Delivery location
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Keep your structured address current and pin your exact spot on the map to help delivery staff find
            you.
          </p>
        </div>
        <span
          className={`self-start rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            isManual
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
              : hasPin
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {isManual ? 'Pinned manually' : hasPin ? 'Auto-located' : 'No map pin yet'}
        </span>
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/50">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Current address
        </p>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
          {profile?.full_address || 'No address saved yet'}
        </p>
        {hasPin && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pin: {pin[0].toFixed(6)}, {pin[1].toFixed(6)}
          </p>
        )}
      </div>

      <div className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Province" required>
            <Select name="province" value={address.province} onChange={handleAddressChange}>
              <option value="">Select province</option>
              {provincesList.map((province) => (
                <option key={province}>{province}</option>
              ))}
            </Select>
          </Field>
          <Field label="Municipality / City" required>
            <Select
              name="municipality"
              value={address.municipality}
              onChange={handleAddressChange}
              disabled={!address.province}
            >
              <option value="">Select municipality</option>
              {municipalities.map((municipality) => (
                <option key={municipality}>{municipality}</option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Barangay" required>
            <Select
              name="barangay"
              value={address.barangay}
              onChange={handleAddressChange}
              disabled={!address.municipality}
            >
              <option value="">Select barangay</option>
              {barangayList.map((barangay) => (
                <option key={barangay}>{barangay}</option>
              ))}
            </Select>
          </Field>
          <Field label="Purok / Street" hint="Optional">
            <Input
              name="purok"
              value={address.purok}
              onChange={handleAddressChange}
              placeholder="e.g. Purok 3"
              maxLength={100}
            />
          </Field>
        </div>

        <Field label="Landmark" hint="Optional, up to 200 characters">
          <Input
            name="landmark"
            value={address.landmark}
            onChange={handleAddressChange}
            placeholder="Near barangay hall"
            maxLength={200}
          />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={handleSaveAddress} disabled={savingAddress || savingPin} icon="check">
            {savingAddress ? 'Saving address...' : 'Save address'}
          </Button>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Saving a new address updates map matching automatically.
          </p>
        </div>
      </div>

      <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Exact map pin</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Click anywhere on the map or drag the blue pin to mark your delivery point.
            </p>
          </div>
          <Button
            variant="outline"
            icon="location"
            onClick={handleSavePin}
            disabled={!pin || savingPin || savingAddress}
          >
            {savingPin ? 'Saving pin...' : 'Save pin'}
          </Button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <MapContainer
            center={pin || DEFAULT_CENTER}
            zoom={pin ? 16 : 11}
            scrollWheelZoom
            className="z-0 h-72 w-full"
            style={{ height: '288px', width: '100%' }}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />
            <MapFocus position={focusPosition} />
            <MapClickHandler onPick={(position) => setPin(position)} />
            {pin && (
              <Marker
                position={pin}
                icon={buyerPinIcon}
                draggable
                eventHandlers={{
                  dragend: (event) => {
                    const latlng = (event.target as L.Marker).getLatLng();
                    setPin([latlng.lat, latlng.lng]);
                  },
                }}
              />
            )}
          </MapContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {pin
            ? 'Pin placed. Drag it for fine adjustments, then press Save pin to use it for deliveries.'
            : 'No pin placed yet. Click the map to choose your location.'}
        </p>
      </div>
    </Card>
  );
};

export default BuyerLocationEditor;
