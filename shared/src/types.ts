export type Language = 'mr' | 'en';

export type StaffRole = 'manager' | 'kitchen';

export type GpsMode =
  | 'geofence'
  | 'geofence_or_pin'
  | 'pin_only'
  | 'disabled_for_testing';

export type VerificationMethod = 'gps' | 'waiter_pin' | 'disabled_for_testing';

export type QrStatus = 'active' | 'revoked';

export type SessionStatus = 'active' | 'closed' | 'expired';

export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'rejected'
  | 'cancelled';

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ['accepted', 'rejected', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  rejected: [],
  cancelled: [],
};

export function isValidOrderTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export type BillStatus = 'open' | 'settled' | 'void';

export type PaymentMethod = 'upi' | 'qr' | 'cash';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'cash_pending'
  | 'cash_confirmed';

export type WaiterRequestType = 'call_waiter' | 'request_bill';

export type WaiterRequestStatus = 'pending' | 'handled';

export interface RestaurantInfo {
  id: string;
  nameMr: string;
  nameEn: string;
  taglineMr: string;
  taglineEn: string;
  address: string;
  plusCode: string;
  phone: string;
  openingHours: string;
  rating: number;
  reviewCount: number;
  priceRange: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  gpsMode: GpsMode;
  gstPercent: number;
  upiId: string;
  upiName: string;
  upiQrImageUrl: string;
  turnstileEnabled: boolean;
  aboutMr: string;
  aboutEn: string;
  updatedAt: string;
}

export interface PublicRestaurantInfo {
  id: string;
  nameMr: string;
  nameEn: string;
  taglineMr: string;
  taglineEn: string;
  address: string;
  plusCode: string;
  phone: string;
  openingHours: string;
  rating: number;
  reviewCount: number;
  priceRange: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  gpsMode: GpsMode;
  gstPercent: number;
  aboutMr: string;
  aboutEn: string;
  turnstileEnabled: boolean;
  turnstileSiteKey: string;
  googleOauthEnabled: boolean;
  upiConfigured: boolean;
}

export type RestaurantSettings = RestaurantInfo;

export interface TableRecord {
  id: string;
  restaurantId: string;
  tableCode: string;
  tableNumber: number;
  label: string;
  capacity: number;
  waiterPin: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QrCodeRecord {
  id: string;
  tableId: string;
  version: number;
  status: QrStatus;
  createdAt: string;
  revokedAt: string | null;
}

export interface TableWithActiveQr extends TableRecord {
  activeQr: QrCodeRecord | null;
  scanUrl: string | null;
}

export interface QrCardSheetItem {
  tableId: string;
  tableCode: string;
  tableNumber: number;
  label: string;
  waiterPin: string;
  isActive: boolean;
  qrVersion: number;
  scanUrl: string;
  qrSvg: string;
  qrDataUrl: string;
}

export interface SessionRecord {
  id: string;
  restaurantId: string;
  tableId: string;
  qrCodeId: string;
  verificationMethod: VerificationMethod;
  verifiedLat: number | null;
  verifiedLng: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  status: SessionStatus;
  createdAt: string;
  expiresAt: string;
}

export interface CustomerSessionSummary {
  id: string;
  tableId: string;
  tableCode: string;
  tableNumber: number;
  label: string;
  verificationMethod: VerificationMethod;
  expiresAt: string;
}

export interface CategoryRecord {
  id: string;
  restaurantId: string;
  nameMr: string;
  nameEn: string;
  descriptionMr: string;
  descriptionEn: string;
  sortOrder: number;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MenuItemRecord {
  id: string;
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
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryWithItems extends CategoryRecord {
  items: MenuItemRecord[];
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  restaurantId: string;
  tableId: string;
  sessionId: string;
  idempotencyKey: string | null;
  status: OrderStatus;
  notes: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  servedAt: string | null;
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  menuItemId: string;
  itemNameMr: string;
  itemNameEn: string;
  categoryNameMr: string;
  categoryNameEn: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes: string;
  createdAt: string;
}

export interface OrderWithItems extends OrderRecord {
  tableCode: string;
  tableLabel: string;
  tableNumber: number;
  items: OrderItemRecord[];
}

export interface KitchenOrderItemView {
  id: string;
  menuItemId: string;
  itemNameMr: string;
  itemNameEn: string;
  categoryNameMr: string;
  categoryNameEn: string;
  quantity: number;
  notes: string;
}

export interface KitchenOrderView {
  id: string;
  orderNumber: string;
  tableId: string;
  tableCode: string;
  tableLabel: string;
  tableNumber: number;
  status: OrderStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  servedAt: string | null;
  items: KitchenOrderItemView[];
}

export interface WaiterRequestRecord {
  id: string;
  tableId: string;
  tableCode?: string;
  tableLabel?: string;
  tableNumber?: number;
  sessionId: string;
  type: WaiterRequestType;
  note: string;
  status: WaiterRequestStatus;
  handledBy: string | null;
  createdAt: string;
  handledAt: string | null;
}

export interface BillRecord {
  id: string;
  billNumber: string;
  tableId: string;
  sessionId: string;
  subtotal: number;
  taxPercent: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  status: BillStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  billId: string;
  sessionId: string;
  tableId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  receivedAmount: number | null;
  changeReturned: number;
  utrReference: string;
  confirmedBy: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
}

export interface BillWithPayments extends BillRecord {
  tableCode: string;
  tableLabel: string;
  tableNumber: number;
  payments: PaymentRecord[];
}

export interface StaffUserRecord {
  id: string;
  email: string | null;
  name: string;
  role: StaffRole;
  googleSub: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface StaffAuthUser {
  id: string;
  email?: string;
  name: string;
  role: StaffRole;
}

export interface AnalyticsSummary {
  todayRevenue: number;
  orderCount: number;
  averageOrderValue: number;
  statusCounts: Record<OrderStatus, number>;
  popularItems: Array<{
    menuItemId: string;
    nameMr: string;
    nameEn: string;
    quantity: number;
    revenue: number;
  }>;
  popularCategories: Array<{
    categoryNameMr: string;
    categoryNameEn: string;
    quantity: number;
    revenue: number;
  }>;
  peakHours: Array<{
    hour: number;
    label: string;
    orders: number;
    revenue: number;
  }>;
  tableActivity: Array<{
    tableId: string;
    tableCode: string;
    label: string;
    orders: number;
    revenue: number;
  }>;
  paymentBreakdown: Array<{
    method: PaymentMethod;
    count: number;
    amount: number;
  }>;
}

export type ApiErrorCode =
  | 'LOCATION_DENIED'
  | 'LOCATION_OUTSIDE'
  | 'SESSION_EXPIRED'
  | 'PAYMENT_FAILED'
  | 'QR_REVOKED_OR_INVALID'
  | 'TABLE_DISABLED'
  | 'INVALID_WAITER_PIN'
  | 'TURNSTILE_FAILED'
  | 'BILL_ALREADY_SETTLED'
  | 'CATEGORY_HAS_ITEMS'
  | 'ITEM_UNAVAILABLE'
  | 'GOOGLE_OAUTH_NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'INVALID_TRANSITION'
  | 'INTERNAL_ERROR';

export interface ApiErrorDetail {
  code: ApiErrorCode;
  message: string;
  messageMr: string;
  messageEn: string;
  details: Record<string, unknown>;
}

export interface ApiErrorBody {
  error: ApiErrorDetail;
}
