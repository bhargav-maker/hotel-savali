import { z } from 'zod';

const pin4Regex = /^\d{4}$/;

export const verifySessionSchema = z.object({
  qrToken: z.string().trim().min(10).max(512),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  accuracyMeters: z.number().finite().min(0).max(100000).optional(),
  waiterPin: z
    .string()
    .trim()
    .regex(pin4Regex, 'Waiter PIN must be 4 digits')
    .optional(),
  turnstileToken: z.string().trim().min(1).max(4096).optional(),
});

export const createOrderItemSchema = z.object({
  menuItemId: z.string().trim().min(1).max(100),
  quantity: z.number().int().min(1).max(50),
  notes: z.string().trim().max(200).optional().default(''),
});

export const createOrderSchema = z.object({
  items: z.array(createOrderItemSchema).min(1).max(100),
  notes: z.string().trim().max(300).optional().default(''),
  idempotencyKey: z.string().trim().min(1).max(100).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum([
    'new',
    'accepted',
    'preparing',
    'ready',
    'served',
    'rejected',
    'cancelled',
  ]),
});

export const waiterRequestSchema = z.object({
  type: z.enum(['call_waiter', 'request_bill']),
  note: z.string().trim().max(250).optional().default(''),
});

export const initiatePaymentSchema = z.object({
  method: z.enum(['upi', 'qr', 'cash']),
  utrReference: z.string().trim().max(80).optional().default(''),
});

export const confirmPaymentSchema = z.object({
  status: z.enum(['paid', 'cash_confirmed', 'failed']),
  receivedAmount: z.number().finite().min(0).max(1000000).optional(),
  note: z.string().trim().max(300).optional().default(''),
});

export const menuCategoryInputSchema = z.object({
  nameMr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  descriptionMr: z.string().trim().max(500).optional().default(''),
  descriptionEn: z.string().trim().max(500).optional().default(''),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional().default(true),
});

export const menuCategoryUpdateSchema = menuCategoryInputSchema.partial();

export const reorderCategoriesSchema = z.object({
  categoryIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
});

export const menuItemInputSchema = z.object({
  categoryId: z.string().trim().min(1).max(100),
  nameMr: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  descriptionMr: z.string().trim().max(600).optional().default(''),
  descriptionEn: z.string().trim().max(600).optional().default(''),
  price: z.number().finite().min(0).max(100000),
  imageUrl: z.string().trim().max(1000).optional().default(''),
  modelGlbUrl: z.string().trim().max(1000).optional().default(''),
  isVeg: z.boolean().optional().default(true),
  isAvailable: z.boolean().optional().default(true),
  needsPriceReview: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const menuItemUpdateSchema = menuItemInputSchema.partial();

export const tableInputSchema = z.object({
  tableNumber: z.number().int().min(1).max(999),
  label: z.string().trim().min(1).max(60),
  capacity: z.number().int().min(1).max(50).optional().default(4),
  waiterPin: z
    .string()
    .trim()
    .regex(pin4Regex, 'Waiter PIN must be 4 digits')
    .optional(),
});

export const tableUpdateSchema = z.object({
  tableNumber: z.number().int().min(1).max(999).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  capacity: z.number().int().min(1).max(50).optional(),
  waiterPin: z
    .string()
    .trim()
    .regex(pin4Regex, 'Waiter PIN must be 4 digits')
    .optional(),
  isActive: z.boolean().optional(),
});

export const restaurantSettingsInputSchema = z
  .object({
    nameMr: z.string().trim().min(1).max(160),
    nameEn: z.string().trim().min(1).max(160),
    taglineMr: z.string().trim().max(240),
    taglineEn: z.string().trim().max(240),
    address: z.string().trim().min(1).max(400),
    plusCode: z.string().trim().max(120),
    phone: z.string().trim().min(5).max(40),
    openingHours: z.string().trim().min(1).max(160),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    geofenceRadiusMeters: z.number().int().min(10).max(5000),
    gpsMode: z.enum([
      'geofence',
      'geofence_or_pin',
      'pin_only',
      'disabled_for_testing',
    ]),
    gstPercent: z.number().finite().min(0).max(50),
    upiId: z.string().trim().max(120),
    upiName: z.string().trim().max(120),
    upiQrImageUrl: z.string().trim().max(1000),
    turnstileEnabled: z.boolean(),
    aboutMr: z.string().trim().max(2000),
    aboutEn: z.string().trim().max(2000),
  })
  .partial();

export const managerLoginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
});

export const googleLoginSchema = z.object({
  credential: z.string().trim().min(10).max(8192),
});

export const kitchenLoginSchema = z.object({
  pin: z.string().trim().regex(pin4Regex, 'Kitchen PIN must be 4 digits'),
});

export const billDiscountSchema = z.object({
  discountAmount: z.number().finite().min(0).max(1000000),
});

export const uploadImageSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().trim().min(1).max(4 * 1024 * 1024),
});
