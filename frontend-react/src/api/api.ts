import axios from 'axios';
import type { AppearanceSettings } from '../theme/appearance';

export type EggSize = 'PEEWEE' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'XL' | 'JUMBO';
export type EggGrade = 'GOOD' | 'DIRTY' | 'BROKEN';
export type EggType = 'GOOD' | 'DIRTY';
export type OrderStatus = 'PENDING' | 'APPROVED' | 'IN_DELIVERY' | 'COMPLETED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type PaymentMethod = 'COD' | 'GCASH' | 'BANK' | 'MAYA';

export interface ProductionSizeCountInput {
  egg_size: EggSize;
  grade: EggGrade;
  count: number;
}

export interface ProductionSizeCount extends ProductionSizeCountInput {
  id: number;
  production: number;
  egg_size_display?: string;
  grade_display?: string;
}

export interface Production {
  id: number;
  date: string;
  batch_name: string;
  total_eggs: number;
  good_eggs: number;
  broken_eggs: number;
  dirty_eggs: number;
  man_hours: string;
  notes: string;
  size_counts: ProductionSizeCount[];
  production_rate?: number;
  recorded_by?: number | null;
  recorded_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ProductionInput {
  date: string;
  batch_name: string;
  man_hours?: string | number;
  notes?: string;
  size_counts: ProductionSizeCountInput[];
}

export interface InventoryItem {
  id: number;
  inventory: number;
  egg_size: EggSize;
  grade: EggGrade;
  available_eggs: number;
  reserved_eggs: number;
  sold_eggs: number;
  spoiled_eggs: number;
  total_eggs?: number;
  egg_size_display?: string;
  grade_display?: string;
}

export interface InventoryBySize {
  egg_size: EggSize;
  grade: EggGrade;
  available_eggs: number;
  reserved_eggs: number;
  sold_eggs: number;
  spoiled_eggs: number;
  available_trays: number;
}

export interface InventorySummary {
  available: number;
  reserved: number;
  sold: number;
  spoiled: number;
  sellable_now: number;
  trays_available: number;
  by_size: InventoryBySize[];
}

export interface InventoryHistoryEntry {
  date: string;
  available: number;
  reserved: number;
  sold: number;
  spoiled: number;
  total_eggs: number;
  items: InventoryItem[];
}

export interface StockLog {
  id: number;
  inventory: number;
  inventory_date?: string;
  action: string;
  action_display?: string;
  quantity: number;
  egg_size?: EggSize | null;
  grade?: EggGrade | null;
  egg_size_display?: string;
  grade_display?: string;
  reference: string;
  notes: string;
  created_at: string;
}

export interface EggPrice {
  size: EggSize;
  good_range: [number, number];
  dirty_range: [number, number];
  good_mid: number;
  dirty_mid: number;
  good_tray: number;
  dirty_tray: number;
  price_per_egg: number;
  price_source: 'DB' | 'FALLBACK';
}

export interface EggPriceRecord {
  id: number;
  egg_size: EggSize;
  egg_size_display?: string;
  price_per_egg: string;
  is_active: boolean;
  updated_by?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface EggPriceInput {
  egg_size: EggSize;
  price_per_egg: number | string;
  is_active?: boolean;
}

export interface Payment {
  id: number;
  order: number;
  order_number?: string;
  amount: string;
  method: PaymentMethod;
  method_display?: string;
  reference: string;
  proof_data?: string;
  proof_text?: string;
  paid_at: string;
  recorded_by?: number | null;
  recorded_by_name?: string | null;
  created_at?: string;
}

export interface PaymentInput {
  amount: number | string;
  method?: PaymentMethod;
  reference?: string;
  proof_data?: string;
  proof_text?: string;
  paid_at?: string;
}

export interface Order {
  id: number;
  order_number: string;
  buyer: number;
  buyer_name?: string;
  buyer_email?: string;
  buyer_phone?: string;
  buyer_address?: string;
  order_date: string;
  delivery_date: string;
  egg_size: EggSize;
  egg_type: EggType;
  is_tray: boolean;
  quantity: number;
  quantity_eggs: number;
  quantity_trays: number;
  price_per_egg: string;
  total_amount: string;
  balance: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  payment_reference: string;
  amount_paid: string;
  buyer_lat?: number | null;
  buyer_lng?: number | null;
  buyer_location_source?: 'AUTO' | 'MANUAL';
  notes: string;
  cancellation_reason?: string;
  cancelled_at?: string | null;
  cancelled_by?: number | null;
  cancelled_by_name?: string | null;
  payments?: Payment[];
  created_at?: string;
  updated_at?: string;
}

export interface OrderInput {
  buyer: number;
  delivery_date: string;
  egg_size: EggSize;
  egg_type: EggType;
  is_tray: boolean;
  quantity: number;
  price_per_egg?: number | string;
  notes?: string;
}

export interface BuyerProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
  province?: string;
  municipality?: string;
  barangay?: string;
  purok?: string;
  landmark?: string;
  full_address: string;
  latitude?: number | null;
  longitude?: number | null;
  location_source?: 'AUTO' | 'MANUAL';
}

export interface BuyerAddressInput {
  province: string;
  municipality: string;
  barangay: string;
  purok?: string;
  landmark?: string;
}

export interface BuyerLocationInput {
  latitude: number;
  longitude: number;
}

export type DeliveryStatus = 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';

export interface Delivery {
  id: number;
  order: number;
  order_number?: string;
  order_buyer?: string;
  order_address?: string;
  order_phone?: string;
  order_quantity?: number;
  order_quantity_eggs?: number;
  order_egg_size?: EggSize;
  order_egg_type?: EggType;
  buyer_id?: number;
  buyer_lat?: number | null;
  buyer_lng?: number | null;
  buyer_location_source?: 'AUTO' | 'MANUAL';
  order_cancellation_reason?: string;
  delivery_staff?: number | null;
  staff_name?: string | null;
  delivery_date: string;
  status: DeliveryStatus;
  photo_proof?: string | null;
  order_total_amount?: string;
  order_amount_paid?: string;
  order_balance?: string;
  order_payment_status?: PaymentStatus;
  order_payment_method?: PaymentMethod;
  order_payment_reference?: string;
  order_payments?: Payment[];
  failure_reason?: string | null;
  notes?: string;
  delivered_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface StaffMember {
  id: number;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  role?: 'ADMIN' | 'WORKER' | 'BUYER' | 'DELIVERY';
  phone?: string;
  avatar_url?: string | null;
}

export interface Buyer {
  id: number;
  name: string;
  email: string;
  phone: string;
  address?: string;
  province?: string;
  municipality?: string;
  barangay?: string;
  purok?: string;
  landmark?: string;
  full_address?: string;
  latitude?: number | null;
  longitude?: number | null;
  location_source?: 'AUTO' | 'MANUAL';
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BuyerInput {
  name: string;
  email: string;
  phone: string;
  province?: string;
  municipality?: string;
  barangay?: string;
  purok?: string;
  landmark?: string;
  address?: string;
  is_active?: boolean;
}

export interface RegisterBuyerInput {
  username: string;
  password: string;
  email: string;
  name: string;
  phone: string;
  province: string;
  municipality: string;
  barangay: string;
  purok?: string;
  landmark?: string;
}

export interface Alert {
  id: number;
  alert_type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  is_read: boolean;
  related_production?: number | null;
  related_order?: number | null;
  created_at: string;
}

export interface DeliveryRating {
  id: number;
  delivery: number;
  buyer?: number;
  buyer_name?: string;
  order_id?: number;
  rating: number;
  comment?: string;
  created_at?: string;
}

export interface ReportData {
  production: { date: string; eggs: number; good: number }[];
  sales: { date: string; orders: number; revenue: number }[];
  totals: {
    total_eggs: number;
    total_orders: number;
    total_revenue: number;
  };
}

export interface StockLogQuery {
  action?: string;
  egg_size?: string;
  grade?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CreateStaffInput {
  username: string;
  password: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  role: 'ADMIN' | 'WORKER' | 'DELIVERY';
}

export interface InventoryAdjustmentInput {
  egg_size: EggSize;
  grade: EggGrade;
  quantity: number;
  action?: 'ADJUSTMENT' | 'SPOILED';
  date?: string;
  notes?: string;
  reference?: string;
}

export interface Forecast {
  id: number;
  forecasted_date: string;
  forecasted_eggs: number;
  confidence_score: number;
  model_used?: string;
  actual_eggs?: number | null;
  accuracy?: number | null;
}

// ✅ Use VITE_API_BASE_URL from environment (set in .env) for API base path
//    Falls back to '/api' so Nginx reverse proxy can route /api/ to the backend
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const API_ORIGIN = /^https?:\/\//i.test(API_BASE) ? new URL(API_BASE).origin : '';

export const resolveMediaUrl = (url?: string | null) => {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) {
    if (url.startsWith('/media/') && API_ORIGIN) return `${API_ORIGIN}${url}`;
    return url;
  }
  const mediaPath = `/media/${url.replace(/^media\//, '')}`;
  return API_ORIGIN ? `${API_ORIGIN}${mediaPath}` : mediaPath;
};

const API = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ✅ Login: authenticate user and store JWT tokens
export const login = async (username: string, password: string) => {
  const response = await API.post('/auth/login/', { username, password });
  localStorage.setItem('access_token', response.data.access);
  localStorage.setItem('refresh_token', response.data.refresh);
  return response.data;
};

// Attach JWT token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData) {
    config.headers.delete?.('Content-Type');
    delete (config.headers as any)['Content-Type'];
  }
  return config;
});

let refreshPromise: Promise<any> | null = null;

const clearSessionAndRedirect = () => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
};

// Handle 401 responses by refreshing the access token once, then redirecting
API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !String(original.url || '').includes('/auth/')
    ) {
      const refresh = localStorage.getItem('refresh_token');
      if (refresh) {
        original._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${API_BASE}/auth/token/refresh/`, { refresh })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const refreshResponse = await refreshPromise;
          localStorage.setItem('access_token', refreshResponse.data.access);
          if (refreshResponse.data.refresh) {
            localStorage.setItem('refresh_token', refreshResponse.data.refresh);
          }
          original.headers = original.headers || {};
          original.headers.Authorization = `Bearer ${refreshResponse.data.access}`;
          return API(original);
        } catch {
          clearSessionAndRedirect();
        }
      } else {
        clearSessionAndRedirect();
      }
    }
    return Promise.reject(error);
  }
);

// Production API
export const getProductions = () => API.get<Production[]>('/production/');
export const createProduction = (data: ProductionInput) =>
  API.post<Production>('/production/', data);
export const updateProduction = (id: number, data: ProductionInput) =>
  API.patch<Production>(`/production/${id}/`, data);
export const deleteProduction = (id: number) => API.delete(`/production/${id}/`);
export const getTodayProduction = () => API.get<Production>('/production/today/');

// Buyer API
export const getBuyers = () => API.get<Buyer[]>('/buyers/');
export const getBuyer = (id: number) => API.get<Buyer>(`/buyers/${id}/`);
export const createBuyer = (data: BuyerInput | FormData) => API.post<Buyer>('/buyers/', data);
export const updateBuyer = (id: number, data: Partial<BuyerInput>) =>
  API.patch<Buyer>(`/buyers/${id}/`, data);
export const deleteBuyer = (id: number) => API.delete(`/buyers/${id}/`);
export const geocodeAllBuyers = (force = false) =>
  API.post('/buyers/geocode_all/', { force });
export const setBuyerLocation = (id: number, data: { latitude: number; longitude: number }) =>
  API.post(`/buyers/${id}/set_location/`, data);

// Order API
export const getOrders = () => API.get<Order[]>('/orders/');
export const getOrder = (id: number) => API.get<Order>(`/orders/${id}/`);
export const createOrder = (data: OrderInput) => API.post<Order>('/orders/', data);
export const updateOrder = (id: number, data: Partial<OrderInput>) =>
  API.patch<Order>(`/orders/${id}/`, data);
export const deleteOrder = (id: number) => API.delete(`/orders/${id}/`);
export const getPendingOrders = () => API.get<Order[]>('/orders/pending/');
export const approveOrder = (id: number) => API.post(`/orders/${id}/approve/`);
export const rejectOrder = (id: number, cancellationReason: string) =>
  API.post(`/orders/${id}/reject/`, { cancellation_reason: cancellationReason });

// Order payments
export const getOrderPayments = (orderId: number) =>
  API.get<Payment[]>(`/orders/${orderId}/payments/`);
export const createOrderPayment = (orderId: number, data: PaymentInput) =>
  API.post<Payment>(`/orders/${orderId}/payments/`, data);
export const updateOrderPayment = (
  orderId: number,
  paymentId: number,
  data: Partial<PaymentInput>
) => API.patch<Payment>(`/orders/${orderId}/payments/${paymentId}/`, data);
export const deleteOrderPayment = (orderId: number, paymentId: number) =>
  API.delete(`/orders/${orderId}/payments/${paymentId}/`);

// Delivery API
export const getDeliveries = () => API.get<Delivery[]>('/deliveries/');
export const getDelivery = (id: number) => API.get<Delivery>(`/deliveries/${id}/`);
export const getDeliveryStaff = () =>
  API.get<StaffMember[]>('/users/delivery_staff/');
export const assignDeliveryStaff = (deliveryId: number, staffId: number | null) =>
  API.post(`/deliveries/${deliveryId}/assign_staff/`, { staff_id: staffId });
export const markDelivered = (id: number, data?: FormData | Record<string, unknown>) =>
  API.post(`/deliveries/${id}/mark_delivered/`, data || {});
export const markDeliveryFailed = (id: number, failure_reason: string) =>
  API.post(`/deliveries/${id}/mark_failed/`, { failure_reason });
export const getPendingDeliveries = () => API.get<Delivery[]>('/deliveries/pending_deliveries/');
export const getMyDeliveries = () => API.get<Delivery[]>('/deliveries/my_deliveries/');
export const getTodayDeliveries = () => API.get<Delivery[]>('/deliveries/today_deliveries/');

// Alert API
export const getAlerts = () => API.get<Alert[]>('/alerts/');
export const getUnreadAlerts = () => API.get<Alert[]>('/alerts/unread/');
export const getCriticalAlerts = () => API.get<Alert[]>('/alerts/critical/');
export const markAlertRead = (id: number) => API.post(`/alerts/${id}/mark_read/`);

// Forecast API
export const getTomorrowForecast = () => API.get<Forecast>('/forecasts/latest/');
export const getForecasts = () => API.get<Forecast[]>('/forecasts/');
export const generateForecast = () => API.post<Forecast>('/forecasts/generate/');
export const runAITasks = () => API.get('/ai/run/');

// Inventory API
export const getInventory = () => API.get<InventorySummary>('/inventory/');
export const getInventoryHistory = () =>
  API.get<InventoryHistoryEntry[]>('/inventory/history/');
export const getStockLogs = (params?: StockLogQuery) =>
  API.get<StockLog[]>('/inventory/logs/', { params });
export const adjustInventory = (data: InventoryAdjustmentInput) =>
  API.post<InventoryItem>('/inventory/adjust/', data);

// Pricing API
export const getEggPrices = () => API.get<EggPrice[]>('/prices/');
export const getEggPriceRecord = (eggSize: EggSize) =>
  API.get<EggPriceRecord>(`/prices/${eggSize}/`);
export const setEggPrice = (data: EggPriceInput) =>
  API.post<EggPriceRecord>('/prices/', data);
export const updateEggPrice = (eggSize: EggSize, data: Partial<EggPriceInput>) =>
  API.patch<EggPriceRecord>(`/prices/${eggSize}/`, data);
export const deleteEggPrice = (eggSize: EggSize) =>
  API.delete(`/prices/${eggSize}/`);

// Auth
export const getCurrentUser = () => API.get('/auth/me/');
export const updateCurrentUser = (data: { email: string }) =>
  API.patch('/auth/me/', data);
export const changePassword = (data: { old_password: string; new_password: string }) =>
  API.post('/auth/change_password/', data);
export const uploadAvatar = (file: File) => {
  const formData = new FormData();
  formData.append('avatar', file);
  return API.post<{ avatar_url: string }>('/auth/avatar/', formData);
};
export const removeAvatar = () => API.delete<{ avatar_url: null }>('/auth/avatar/');
export const registerBuyer = (data: RegisterBuyerInput) =>
  API.post('/auth/register/', data);
export const createStaffAccount = (data: CreateStaffInput) =>
  API.post('/auth/create_staff/', data);
export const getUsers = () => API.get<StaffMember[]>('/users/');
export const getWorkers = () => API.get<StaffMember[]>('/users/workers/');
export const resetUserPassword = (id: number, newPassword: string) =>
  API.post(`/users/${id}/reset_password/`, { new_password: newPassword });

// Reports
export const getReports = () => API.get<ReportData>('/reports/');

// Notifications
export const getNotifications = () => API.get('/notifications/');
export const getUnreadCount = () => API.get('/notifications/unread_count/');
export const markNotificationRead = (id: number) => API.post(`/notifications/${id}/read/`);
export const markAllRead = () => API.post('/notifications/read_all/');

// Legacy payment helper (kept for admin screens)
export const updatePayment = (orderId: number, data: any) =>
  API.post(`/orders/${orderId}/update_payment/`, data);

// Export URLs
export const EXPORT_URLS = {
  orders: `${API_BASE}/export/orders/`,
  buyers: `${API_BASE}/export/buyers/`,
  production: `${API_BASE}/export/production/`,
  deliveries: `${API_BASE}/export/deliveries/`,
  inventory: `${API_BASE}/export/inventory/`,
  stockLogs: `${API_BASE}/export/stock_logs/`,
  alerts: `${API_BASE}/export/alerts/`,
  backup: `${API_BASE}/export/backup/`,
};

export const downloadExport = async (key: keyof typeof EXPORT_URLS, fallbackName: string) => {
  const response = await API.get(`/export/${key === 'stockLogs' ? 'stock_logs' : key}/`, {
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
};

export const downloadBackup = () => downloadExport('backup', 'eggtrack_backup.zip');

export const submitRating = (data: any) => API.post('/ratings/', data);
export const getRatingSummary = () => API.get('/ratings/summary/');
export const getRatings = () => API.get<DeliveryRating[]>('/ratings/');
export default API;

export const getMyBuyerProfile = () => API.get<BuyerProfile>('/buyers/me/');
export const updateMyBuyerProfile = (data: BuyerAddressInput) =>
  API.patch<BuyerProfile>('/buyers/me/', data);
export const setMyBuyerLocation = (data: BuyerLocationInput) =>
  API.post<BuyerProfile>('/buyers/me/location/', data);
export const validateBuyer = (email: string, phone?: string) =>
  API.post('/validate-buyer/', { email, phone });

export const getAppearanceSettings = () => API.get<AppearanceSettings>('/appearance/');
export const updateAppearanceSettings = (data: AppearanceSettings) =>
  API.patch<AppearanceSettings>('/appearance/', data);
