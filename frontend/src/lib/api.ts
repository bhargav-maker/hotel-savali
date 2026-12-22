import {
  ERROR_MESSAGES,
  type AnalyticsSummary,
  type ApiErrorBody,
  type ApiErrorCode,
  type BillRecord,
  type BillWithPayments,
  type CategoryRecord,
  type CategoryWithItems,
  type CustomerSessionSummary,
  type GpsMode,
  type KitchenOrderView,
  type Language,
  type MenuItemRecord,
  type OrderStatus,
  type OrderWithItems,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentStatus,
  type PublicRestaurantInfo,
  type QrCardSheetItem,
  type QrCodeRecord,
  type RestaurantSettings,
  type StaffAuthUser,
  type TableRecord,
  type TableWithActiveQr,
  type WaiterRequestRecord,
  type WaiterRequestType,
} from '@savali/shared';

export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  if (url.startsWith('/uploads/')) {
    return `${API_BASE}${url}`;
  }
  return url;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly messageMr: string;
  readonly messageEn: string;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: ApiErrorCode,
    messageMr: string,
    messageEn: string,
    details: Record<string, unknown> = {},
  ) {
    super(messageEn || messageMr || code);
    this.status = status;
    this.code = code;
    this.messageMr = messageMr;
    this.messageEn = messageEn;
    this.details = details;
  }

  localized(lang: Language): string {
    return lang === 'mr' ? this.messageMr : this.messageEn;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string; lang?: Language } = {},
): Promise<T> {
  const { token, lang = 'mr', headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    reqHeaders.set('Authorization', `Bearer ${token}`);
  }
  reqHeaders.set('Accept-Language', lang);

  const response = await fetch(buildApiUrl(path), {
    ...rest,
    headers: reqHeaders,
  });

  if (!response.ok) {
    let parsed: Partial<ApiErrorBody> | null = null;
    try {
      parsed = (await response.json()) as Partial<ApiErrorBody>;
    } catch {
      parsed = null;
    }

    const errObj = parsed?.error;
    const code: ApiErrorCode = errObj?.code ?? 'INTERNAL_ERROR';
    const fallback = ERROR_MESSAGES[code] ?? ERROR_MESSAGES.INTERNAL_ERROR;

    throw new ApiClientError(
      response.status,
      code,
      errObj?.messageMr || fallback.mr,
      errObj?.messageEn || errObj?.message || fallback.en,
      errObj?.details ?? {},
    );
  }

  return (await response.json()) as T;
}

export interface QrInfoResponse {
  table: {
    id: string;
    tableCode: string;
    tableNumber: number;
    label: string;
  };
  restaurant: {
    nameMr: string;
    nameEn: string;
    gpsMode: GpsMode;
    geofenceRadiusMeters: number;
    turnstileEnabled: boolean;
    turnstileSiteKey: string;
  };
}

export interface VerifySessionResponse {
  sessionToken: string;
  session: CustomerSessionSummary;
  turnstileBypassed?: boolean;
}

export interface CustomerBillResponse {
  bill: BillRecord | null;
  items: Array<{
    itemNameMr: string;
    itemNameEn: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  orders: OrderWithItems[];
  payments: PaymentRecord[];
  upiUri: string | null;
  upiQrImageUrl: string;
  upiId: string;
  upiName: string;
}

export const api = {
  // Public
  getPublicRestaurant: () =>
    requestJson<{ restaurant: PublicRestaurantInfo }>('/api/public/restaurant'),
  getPublicMenu: () =>
    requestJson<{ categories: CategoryWithItems[] }>('/api/public/menu'),

  // QR & Session Verification
  getQrInfo: (qrToken: string) =>
    requestJson<QrInfoResponse>(`/api/qr/${encodeURIComponent(qrToken)}/info`),
  verifySession: (body: {
    qrToken: string;
    lat?: number;
    lng?: number;
    accuracyMeters?: number;
    waiterPin?: string;
    turnstileToken?: string;
  }) =>
    requestJson<VerifySessionResponse>('/api/sessions/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Customer Session
  getCustomerSession: (token: string) =>
    requestJson<{
      session: CustomerSessionSummary;
      table: TableRecord;
      restaurant: PublicRestaurantInfo;
    }>('/api/customer/session', { token }),
  getCustomerMenu: (token: string) =>
    requestJson<{ categories: CategoryWithItems[] }>('/api/customer/menu', { token }),
  createCustomerOrder: (
    token: string,
    body: {
      items: Array<{ menuItemId: string; quantity: number; notes?: string }>;
      notes?: string;
      idempotencyKey?: string;
    },
  ) =>
    requestJson<{ order: OrderWithItems; bill: BillRecord }>('/api/customer/orders', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  getCustomerOrders: (token: string) =>
    requestJson<{ orders: OrderWithItems[] }>('/api/customer/orders', { token }),
  createWaiterRequest: (
    token: string,
    body: { type: WaiterRequestType; note?: string },
  ) =>
    requestJson<{ request: WaiterRequestRecord }>('/api/customer/waiter-requests', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  getCustomerWaiterRequests: (token: string) =>
    requestJson<{ requests: WaiterRequestRecord[] }>('/api/customer/waiter-requests', { token }),
  getCustomerBill: (token: string) =>
    requestJson<CustomerBillResponse>('/api/customer/bill', { token }),
  initiateCustomerPayment: (
    token: string,
    body: { method: PaymentMethod; utrReference?: string },
  ) =>
    requestJson<{ payment: PaymentRecord; bill: BillRecord; upiUri?: string | null }>(
      '/api/customer/payments/initiate',
      {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      },
    ),

  // Staff Auth
  loginKitchen: (pin: string) =>
    requestJson<{ token: string; user: StaffAuthUser }>('/api/auth/kitchen/login', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  loginManager: (email: string, password: string) =>
    requestJson<{ token: string; user: StaffAuthUser }>('/api/auth/manager/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  loginManagerGoogle: (credential: string) =>
    requestJson<{ token: string; user: StaffAuthUser }>('/api/auth/manager/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
  getAuthMe: (token: string) =>
    requestJson<{ user: StaffAuthUser }>('/api/auth/me', { token }),

  // Kitchen
  getKitchenOrders: (token: string, status?: string) =>
    requestJson<{ orders: KitchenOrderView[] }>(
      `/api/kitchen/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { token },
    ),
  updateKitchenOrderStatus: (token: string, orderId: string, status: OrderStatus) =>
    requestJson<{ order: KitchenOrderView }>(`/api/kitchen/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ status }),
    }),
  getKitchenWaiterRequests: (token: string) =>
    requestJson<{ requests: WaiterRequestRecord[] }>('/api/kitchen/waiter-requests', { token }),
  handleKitchenWaiterRequest: (token: string, requestId: string) =>
    requestJson<{ request: WaiterRequestRecord }>(
      `/api/kitchen/waiter-requests/${requestId}/handle`,
      { method: 'PATCH', token },
    ),

  // Manager
  getManagerAnalytics: (token: string, from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<AnalyticsSummary>(`/api/manager/analytics${suffix}`, { token });
  },
  getManagerOrders: (token: string, status?: string, tableId?: string) => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (tableId) qs.set('tableId', tableId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ orders: OrderWithItems[] }>(`/api/manager/orders${suffix}`, { token });
  },
  updateManagerOrderStatus: (token: string, orderId: string, status: OrderStatus) =>
    requestJson<{ order: OrderWithItems }>(`/api/manager/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ status }),
    }),
  getManagerWaiterRequests: (token: string, status?: string) =>
    requestJson<{ requests: WaiterRequestRecord[] }>(
      `/api/manager/waiter-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { token },
    ),
  handleManagerWaiterRequest: (token: string, requestId: string) =>
    requestJson<{ request: WaiterRequestRecord }>(
      `/api/manager/waiter-requests/${requestId}/handle`,
      { method: 'PATCH', token },
    ),
  getManagerBills: (token: string, status?: string) =>
    requestJson<{ bills: BillWithPayments[] }>(
      `/api/manager/bills${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { token },
    ),
  updateManagerBillDiscount: (token: string, billId: string, discountAmount: number) =>
    requestJson<{ bill: BillRecord }>(`/api/manager/bills/${billId}/discount`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ discountAmount }),
    }),
  confirmManagerPayment: (
    token: string,
    paymentId: string,
    body: {
      status: Extract<PaymentStatus, 'paid' | 'cash_confirmed' | 'failed'>;
      receivedAmount?: number;
      note?: string;
    },
  ) =>
    requestJson<{ payment: PaymentRecord; bill: BillRecord }>(
      `/api/manager/payments/${paymentId}/confirm`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(body),
      },
    ),

  // Manager Menu & Categories
  getManagerMenu: (token: string) =>
    requestJson<{ categories: CategoryWithItems[] }>('/api/manager/menu', { token }),
  createCategory: (
    token: string,
    body: {
      nameMr: string;
      nameEn: string;
      descriptionMr?: string;
      descriptionEn?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
  ) =>
    requestJson<{ category: CategoryRecord }>('/api/manager/categories', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  updateCategory: (
    token: string,
    id: string,
    body: Partial<{
      nameMr: string;
      nameEn: string;
      descriptionMr: string;
      descriptionEn: string;
      sortOrder: number;
      isActive: boolean;
    }>,
  ) =>
    requestJson<{ category: CategoryRecord }>(`/api/manager/categories/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  deleteCategory: (token: string, id: string) =>
    requestJson<{ deleted: boolean }>(`/api/manager/categories/${id}`, {
      method: 'DELETE',
      token,
    }),
  reorderCategories: (token: string, categoryIds: string[]) =>
    requestJson<{ categories: CategoryRecord[] }>('/api/manager/categories/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ categoryIds }),
    }),
  createMenuItem: (
    token: string,
    body: {
      categoryId: string;
      nameMr: string;
      nameEn: string;
      descriptionMr?: string;
      descriptionEn?: string;
      price: number;
      imageUrl?: string;
      modelGlbUrl?: string;
      isVeg?: boolean;
      isAvailable?: boolean;
      needsPriceReview?: boolean;
      sortOrder?: number;
    },
  ) =>
    requestJson<{ item: MenuItemRecord }>('/api/manager/items', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  updateMenuItem: (
    token: string,
    id: string,
    body: Partial<{
      categoryId: string;
      nameMr: string;
      nameEn: string;
      descriptionMr: string;
      descriptionEn: string;
      price: number;
      imageUrl: string;
      modelGlbUrl: string;
      isVeg: boolean;
      isAvailable: boolean;
      needsPriceReview: boolean;
      sortOrder: number;
    }>,
  ) =>
    requestJson<{ item: MenuItemRecord }>(`/api/manager/items/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  deleteMenuItem: (token: string, id: string) =>
    requestJson<{ deleted: boolean }>(`/api/manager/items/${id}`, {
      method: 'DELETE',
      token,
    }),
  uploadImage: (
    token: string,
    body: { filename: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string },
  ) =>
    requestJson<{ url: string; storage: string }>('/api/manager/uploads', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),

  // Manager Tables & QR
  getManagerTables: (token: string) =>
    requestJson<{ tables: TableWithActiveQr[] }>('/api/manager/tables', { token }),
  createTable: (
    token: string,
    body: { tableNumber: number; label: string; capacity?: number; waiterPin?: string },
  ) =>
    requestJson<{ table: TableRecord; qrCode: QrCodeRecord; scanUrl: string }>(
      '/api/manager/tables',
      {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      },
    ),
  updateTable: (
    token: string,
    id: string,
    body: Partial<{
      tableNumber: number;
      label: string;
      capacity: number;
      waiterPin: string;
      isActive: boolean;
    }>,
  ) =>
    requestJson<{ table: TableRecord }>(`/api/manager/tables/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  rotateTableQr: (token: string, id: string) =>
    requestJson<{ table: TableRecord; qrCode: QrCodeRecord; scanUrl: string; revokedCount: number }>(
      `/api/manager/tables/${id}/rotate-qr`,
      {
        method: 'POST',
        token,
      },
    ),
  getQrSheet: (token: string) =>
    requestJson<{ cards: QrCardSheetItem[] }>('/api/manager/tables/qr-sheet', { token }),

  // Manager Settings & Export
  getManagerSettings: (token: string) =>
    requestJson<{ settings: RestaurantSettings }>('/api/manager/settings', { token }),
  updateManagerSettings: (token: string, body: Partial<RestaurantSettings>) =>
    requestJson<{ settings: RestaurantSettings }>('/api/manager/settings', {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  downloadExcelExport: async (token: string, from?: string, to?: string): Promise<void> => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const response = await fetch(buildApiUrl(`/api/manager/export/excel${suffix}`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      throw new Error(`Export failed (${response.status})`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `hotel-savali-export-${today}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
