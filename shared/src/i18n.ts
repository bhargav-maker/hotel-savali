import type {
  ApiErrorBody,
  ApiErrorCode,
  Language,
  OrderStatus,
  PaymentStatus,
  WaiterRequestType,
} from './types.js';

export interface BilingualMessage {
  mr: string;
  en: string;
}

export const ERROR_MESSAGES: Record<ApiErrorCode, BilingualMessage> = {
  LOCATION_DENIED: {
    en: 'Location permission is required to place a dine-in order.',
    mr: 'डाइन-इन ऑर्डर देण्यासाठी लोकेशन परवानगी आवश्यक आहे.',
  },
  LOCATION_OUTSIDE: {
    en: 'You appear to be outside the restaurant. Please scan the table QR while you are at Hotel Savali.',
    mr: 'तुम्ही रेस्टॉरंटच्या बाहेर आहात असे दिसते. कृपया हॉटेल सावलीमध्ये असतानाच टेबल QR स्कॅन करा.',
  },
  SESSION_EXPIRED: {
    en: 'Your ordering session has expired. Please scan the table QR again.',
    mr: 'तुमचे ऑर्डरिंग सेशन संपले आहे. कृपया टेबल QR पुन्हा स्कॅन करा.',
  },
  PAYMENT_FAILED: {
    en: 'Payment could not be confirmed. Please try again or choose another payment method.',
    mr: 'पेमेंटची पुष्टी होऊ शकली नाही. कृपया पुन्हा प्रयत्न करा किंवा दुसरी पेमेंट पद्धत निवडा.',
  },
  QR_REVOKED_OR_INVALID: {
    en: 'This QR code is no longer active. Please scan the current QR code on your table or ask staff for assistance.',
    mr: 'हा QR कोड आता सक्रिय नाही. कृपया तुमच्या टेबलावरील नवीन QR कोड स्कॅन करा किंवा वेटरची मदत घ्या.',
  },
  TABLE_DISABLED: {
    en: 'This table is currently unavailable for digital ordering. Please ask staff for assistance.',
    mr: 'हे टेबल सध्या डिजिटल ऑर्डरसाठी उपलब्ध नाही. कृपया कर्मचाऱ्यांची मदत घ्या.',
  },
  INVALID_WAITER_PIN: {
    en: 'Invalid table/waiter PIN. Please check with your waiter and try again.',
    mr: 'टेबल/वेटर पिन चुकीचा आहे. कृपया वेटरकडे तपासून पुन्हा प्रयत्न करा.',
  },
  TURNSTILE_FAILED: {
    en: 'Human verification failed. Please complete the check and try again.',
    mr: 'मानवी पडताळणी अयशस्वी झाली. कृपया तपासणी पूर्ण करून पुन्हा प्रयत्न करा.',
  },
  BILL_ALREADY_SETTLED: {
    en: 'This table bill is already settled. Please scan the table QR again for a new session.',
    mr: 'या टेबलाचे बिल आधीच पूर्ण झाले आहे. नवीन ऑर्डरसाठी कृपया टेबल QR पुन्हा स्कॅन करा.',
  },
  CATEGORY_HAS_ITEMS: {
    en: 'Cannot delete a category that still has active menu items. Remove or reassign items first.',
    mr: 'सक्रिय पदार्थ असलेली श्रेणी हटवता येत नाही. कृपया आधी पदार्थ हटवा किंवा बदला.',
  },
  ITEM_UNAVAILABLE: {
    en: 'One or more selected items are currently unavailable. Please review your cart.',
    mr: 'निवडलेल्यांपैकी काही पदार्थ सध्या उपलब्ध नाहीत. कृपया तुमचे कार्ट तपासा.',
  },
  GOOGLE_OAUTH_NOT_CONFIGURED: {
    en: 'Google Sign-In is not configured on this server. Please use email and password.',
    mr: 'या सर्व्हरवर Google साइन-इन कॉन्फिगर केलेले नाही. कृपया ईमेल आणि पासवर्ड वापरा.',
  },
  RATE_LIMITED: {
    en: 'Too many requests. Please wait a moment and try again.',
    mr: 'खूप जास्त विनंत्या पाठवल्या गेल्या आहेत. कृपया थोडा वेळ थांबून पुन्हा प्रयत्न करा.',
  },
  UNAUTHORIZED: {
    en: 'Authentication is required to access this resource.',
    mr: 'हा विभाग वापरण्यासाठी लॉगिन करणे आवश्यक आहे.',
  },
  FORBIDDEN: {
    en: 'You do not have permission to perform this action.',
    mr: 'तुम्हाला ही कृती करण्याची परवानगी नाही.',
  },
  VALIDATION_ERROR: {
    en: 'Some submitted details are invalid. Please check and try again.',
    mr: 'पाठवलेली माहिती अवैध आहे. कृपया तपासून पुन्हा प्रयत्न करा.',
  },
  NOT_FOUND: {
    en: 'The requested record was not found.',
    mr: 'विनंती केलेली माहिती आढळली नाही.',
  },
  INVALID_TRANSITION: {
    en: 'This order status change is not allowed.',
    mr: 'ऑर्डर स्थितीतील हा बदल अनुमत नाही.',
  },
  INTERNAL_ERROR: {
    en: 'Something went wrong on our side. Please try again.',
    mr: 'सर्व्हरवर तांत्रिक अडचण आली आहे. कृपया पुन्हा प्रयत्न करा.',
  },
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, BilingualMessage> = {
  new: { mr: 'नवीन ऑर्डर', en: 'New' },
  accepted: { mr: 'स्वीकारली', en: 'Accepted' },
  preparing: { mr: 'तयार होत आहे', en: 'Preparing' },
  ready: { mr: 'तयार आहे', en: 'Ready' },
  served: { mr: 'सर्व्ह केली', en: 'Served' },
  rejected: { mr: 'नाकारली', en: 'Rejected' },
  cancelled: { mr: 'रद्द केली', en: 'Cancelled' },
};

export const WAITER_REQUEST_LABELS: Record<WaiterRequestType, BilingualMessage> = {
  call_waiter: { mr: 'वेटर बोलवा', en: 'Call Waiter' },
  request_bill: { mr: 'बिल मागवा', en: 'Request Bill' },
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, BilingualMessage> = {
  pending: { mr: 'पडताळणी प्रलंबित', en: 'Pending Confirmation' },
  paid: { mr: 'पेमेंट पूर्ण', en: 'Paid' },
  failed: { mr: 'अयशस्वी', en: 'Failed' },
  cash_pending: { mr: 'रोख पेमेंट प्रलंबित', en: 'Cash Pending' },
  cash_confirmed: { mr: 'रोख पेमेंट पूर्ण', en: 'Cash Confirmed' },
};

export function formatApiError(
  code: ApiErrorCode,
  details?: Record<string, unknown>,
  preferredLang: Language = 'en',
): ApiErrorBody {
  const entry = ERROR_MESSAGES[code] ?? ERROR_MESSAGES.INTERNAL_ERROR;
  return {
    error: {
      code,
      message: preferredLang === 'mr' ? entry.mr : entry.en,
      messageMr: entry.mr,
      messageEn: entry.en,
      details: details ?? {},
    },
  };
}
