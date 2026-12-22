import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ERROR_MESSAGES,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  WAITER_REQUEST_LABELS,
  type ApiErrorCode,
  type BilingualMessage,
  type BillStatus,
  type Language,
  type OrderStatus,
  type PaymentStatus,
  type WaiterRequestType,
} from '@savali/shared';

const LANG_STORAGE_KEY = 'savali_lang';

export interface UiStrings {
  brandName: string;
  brandSubtitle: string;
  pureVegBadge: string;
  navHome: string;
  navAbout: string;
  navMenu: string;
  navGallery: string;
  navReviews: string;
  navLocation: string;
  navOrderGuide: string;
  navKitchen: string;
  navManager: string;
  langSwitchLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  heroExploreMenu: string;
  heroFindUs: string;
  heroQrGuide: string;
  ratingBadge: string;
  priceRangeBadge: string;
  parkingBadge: string;
  hoursBadge: string;
  familyBadge: string;
  aboutHeading: string;
  aboutPoints: readonly string[];
  showcaseHeading: string;
  showcaseSubheading: string;
  showcaseRotateHint: string;
  showcaseIngredientsLabel: string;
  showcaseAddSample: string;
  menuHeading: string;
  menuSubheading: string;
  menuSearchPlaceholder: string;
  menuAllCategories: string;
  menuVegOnlyNote: string;
  menuNoResults: string;
  menuNeedsReview: string;
  menuUnavailable: string;
  galleryHeading: string;
  gallerySubheading: string;
  reviewsHeading: string;
  reviewsSubheading: string;
  locationHeading: string;
  locationSubheading: string;
  locationAddressLabel: string;
  locationPlusCodeLabel: string;
  locationCoordsLabel: string;
  locationPhoneLabel: string;
  locationHoursLabel: string;
  locationDirectionsBtn: string;
  locationCallBtn: string;
  locationMapsFallbackNote: string;
  qrGuideHeading: string;
  qrGuideSubheading: string;
  qrGuideSteps: readonly { title: string; desc: string }[];
  footerNote: string;

  // Customer QR Ordering
  qrLoading: string;
  qrMissingToken: string;
  qrMissingTokenHint: string;
  qrDemoPromptTitle: string;
  qrDemoPromptInput: string;
  qrDemoPromptBtn: string;
  verifyHeading: string;
  verifyTableBadge: string;
  verifyRationaleTitle: string;
  verifyRationaleBody: string;
  verifyPrivacyBullet1: string;
  verifyPrivacyBullet2: string;
  verifyGpsBtn: string;
  verifyGpsLoading: string;
  verifyOrWaiterPin: string;
  verifyPinLabel: string;
  verifyPinPlaceholder: string;
  verifyPinBtn: string;
  verifyPinToggle: string;
  verifyDisabledBtn: string;
  verifyTurnstileLabel: string;
  verifyTurnstileLoading: string;
  sessionActiveBadge: string;
  sessionExpiresLabel: string;
  tabMenu: string;
  tabOrders: string;
  tabBill: string;
  cartTitle: string;
  cartEmpty: string;
  cartEmptyHint: string;
  cartQuickChipsLabel: string;
  cartCustomNoteLabel: string;
  cartCustomNotePlaceholder: string;
  cartEstimatedSubtotal: string;
  cartTaxNote: string;
  cartPlaceOrder: string;
  cartPlacing: string;
  cartAddedToast: string;
  addBtn: string;
  viewCartBtn: string;
  itemsCountLabel: string;
  callWaiterBtn: string;
  requestBillBtn: string;
  waiterSentToast: string;
  ordersEmpty: string;
  ordersEmptyHint: string;
  orderMoreBtn: string;
  orderNumberLabel: string;
  orderNotesLabel: string;
  orderTrackerTitle: string;
  billTitle: string;
  billEmpty: string;
  billSubtotal: string;
  billDiscount: string;
  billGst: string;
  billTotal: string;
  billSettledBanner: string;
  paySectionTitle: string;
  payUpiAppBtn: string;
  payUpiHonestNote: string;
  payCounterQrTitle: string;
  payUpiIdLabel: string;
  payUtrLabel: string;
  payUtrPlaceholder: string;
  payConfirmUpiSubmittedBtn: string;
  payCashBtn: string;
  payCashWaiting: string;
  payPendingBanner: string;
  payPaidBanner: string;
  payFailedBanner: string;
  payNotConfiguredNote: string;
  closeBtn: string;
  retryBtn: string;
  rescanHint: string;
}

const MR_STRINGS: UiStrings = {
  brandName: 'हॉटेल सावली प्युअर व्हेज फॅमिली रेस्टॉरंट',
  brandSubtitle: '१००% शुद्ध शाकाहारी • फॅमिली डायनिंग • टाकळी प्र. चाळीसगाव',
  pureVegBadge: '१००% शुद्ध शाकाहारी',
  navHome: 'मुख्य पान',
  navAbout: 'आमच्याबद्दल',
  navMenu: 'मेनू',
  navGallery: 'गॅलरी',
  navReviews: 'ग्राहक अनुभव',
  navLocation: 'पत्ता आणि नकाशा',
  navOrderGuide: 'QR ऑर्डर माहिती',
  navKitchen: 'किचन',
  navManager: 'मॅनेजर',
  langSwitchLabel: 'English',
  heroTitle: 'सावलीचा अस्सल शुद्ध शाकाहारी स्वाद',
  heroSubtitle:
    'ताज्या मसाल्यांत बनवलेली शेव भाजी, मराठा पनीर मसाला, तंदुरी रोटी-नान आणि सुगंधी बिर्याणी — कुटुंबासोबत आनंद घेण्यासाठी एक उबदार व स्वच्छ ठिकाण.',
  heroExploreMenu: 'संपूर्ण मेनू पहा',
  heroFindUs: 'दिशा आणि पत्ता',
  heroQrGuide: 'टेबल QR ने ऑर्डर कशी द्यावी?',
  ratingBadge: '४.६ ★ • १९३ Google रिव्ह्यूज',
  priceRangeBadge: '₹२००–४०० प्रति व्यक्ती',
  parkingBadge: 'मोफत पार्किंग उपलब्ध',
  hoursBadge: 'दररोज स. १०:३० – रा. ११:३०',
  familyBadge: 'फॅमिली फ्रेंडली वातावरण',
  aboutHeading: 'हॉटेल सावली बद्दल',
  aboutPoints: [
    'नागाई माता टॉवर, भडगाव रोड, खरजई नाका रोड येथे सहज पोहोचता येणारे फॅमिली रेस्टॉरंट.',
    'प्रत्येक पदार्थ ताजा, स्वच्छ आणि १००% शुद्ध शाकाहारी पद्धतीने तयार केला जातो.',
    'डाइन-इन, टेकअवे आणि डिलिव्हरी सेवांसह विनामूल्य पार्किंगची सोय.',
  ],
  showcaseHeading: 'खास पसंतीचे पदार्थ (३D प्रिव्ह्यू)',
  showcaseSubheading: 'डिश फिरवून पहा, मुख्य साहित्य जाणून घ्या आणि चव अनुभवा.',
  showcaseRotateHint: 'फिरवण्यासाठी ड्रॅग किंवा स्पर्श करा',
  showcaseIngredientsLabel: 'मुख्य साहित्य',
  showcaseAddSample: 'मेनूमध्ये पहा',
  menuHeading: 'आमचा शुद्ध शाकाहारी मेनू',
  menuSubheading: '१० खास विभाग • १८६ अस्सल शाकाहारी पदार्थ',
  menuSearchPlaceholder: 'पदार्थ शोधा (उदा. पनीर, शेव भाजी, नान, बिर्याणी)...',
  menuAllCategories: 'सर्व पदार्थ',
  menuVegOnlyNote: 'सर्व पदार्थ १००% शुद्ध शाकाहारी आहेत',
  menuNoResults: 'या शोधासाठी कोणताही पदार्थ आढळला नाही.',
  menuNeedsReview: 'तात्पुरती किंमत',
  menuUnavailable: 'सध्या उपलब्ध नाही',
  galleryHeading: 'फोटो गॅलरी',
  gallerySubheading: 'आमची खास थाळी, तंदुरी स्टार्टर्स आणि फॅमिली डायनिंग',
  reviewsHeading: 'ग्राहकांचे अभिप्राय',
  reviewsSubheading: 'Google वर ४.६ ★ रेटिंग (१९३+ समाधानी कुटुंबे)',
  locationHeading: 'रेस्टॉरंटचा पत्ता आणि नकाशा',
  locationSubheading: 'टाकळी प्र. चाळीसगाव, भडगाव रोड येथे आमची भेट घ्या',
  locationAddressLabel: 'पत्ता',
  locationPlusCodeLabel: 'Plus Code',
  locationCoordsLabel: 'अक्षांश / रेखांश',
  locationPhoneLabel: 'फोन',
  locationHoursLabel: 'वेळ',
  locationDirectionsBtn: 'Google Maps वर दिशा पहा',
  locationCallBtn: 'कॉल करा',
  locationMapsFallbackNote: 'Google Maps API की सेट केल्यावर येथे थेट परस्परसंवादी नकाशा दिसेल.',
  qrGuideHeading: 'टेबलवरून QR ने ऑर्डर कशी द्यावी?',
  qrGuideSubheading: 'अॅप डाउनलोड न करता अवघ्या काही सेकंदांत ताजी ऑर्डर द्या',
  qrGuideSteps: [
    {
      title: '१. टेबलावरील QR स्कॅन करा',
      desc: 'प्रत्येक टेबलावर खास QR स्टँड आहे. मोबाईल कॅमेऱ्याने तो स्कॅन करा.',
    },
    {
      title: '२. लोकेशन किंवा वेटर पिन पडताळणी',
      desc: 'तुम्ही रेस्टॉरंटमध्ये आहात याची खात्री करण्यासाठी लोकेशन किंवा टेबलाचा ४-अंकी पिन वापरा.',
    },
    {
      title: '३. पदार्थ निवडा आणि ऑर्डर करा',
      desc: 'मराठी/इंग्रजी मेनूमधून पदार्थ, प्रमाण व खास सूचना ("कमी तिखट" इ.) जोडा.',
    },
    {
      title: '४. लाईव्ह ट्रॅकिंग व सोपे पेमेंट',
      desc: 'किचन स्टेटस लाईव्ह पहा आणि UPI, काउंटर QR किंवा रोख स्वरूपात बिल भरा.',
    },
  ],
  footerNote: '© २०२६ हॉटेल सावली प्युअर व्हेज फॅमिली रेस्टॉरंट. सर्व हक्क राखीव.',

  qrLoading: 'टेबल QR तपासत आहे...',
  qrMissingToken: 'टेबल QR टोकन आढळले नाही',
  qrMissingTokenHint: 'कृपया तुमच्या टेबलावरील QR कोड स्कॅन करा किंवा खाली QR टोकन प्रविष्ट करा.',
  qrDemoPromptTitle: 'QR टोकन प्रविष्ट करा',
  qrDemoPromptInput: 'QR टोकन किंवा URL मधील टोकन टाका',
  qrDemoPromptBtn: 'टेबल सुरू करा',
  verifyHeading: 'डाइन-इन पडताळणी',
  verifyTableBadge: 'टेबल',
  verifyRationaleTitle: 'आम्ही तुमचे लोकेशन का विचारतो?',
  verifyRationaleBody:
    'तुम्ही प्रत्यक्ष हॉटेल सावलीच्या टेबलावर बसूनच ऑर्डर देत आहात याची खात्री करण्यासाठी आम्ही फक्त एकदाच लोकेशन तपासतो.',
  verifyPrivacyBullet1: 'तुमचा मोबाईल नंबर, कुकीज किंवा पार्श्वभूमीवरील लोकेशन ट्रॅक केले जात नाही.',
  verifyPrivacyBullet2: 'घरामध्ये GPS सिग्नल कमजोर असल्यास तुम्ही वेटरकडून ४-अंकी टेबल पिन वापरू शकता.',
  verifyGpsBtn: 'लोकेशन तपासून ऑर्डर सुरू करा',
  verifyGpsLoading: 'लोकेशन तपासत आहे...',
  verifyOrWaiterPin: 'किंवा वेटर/टेबल पिन वापरा',
  verifyPinLabel: '४-अंकी वेटर पिन',
  verifyPinPlaceholder: 'उदा. 4821',
  verifyPinBtn: 'पिनने पडताळणी करा',
  verifyPinToggle: 'GPS काम करत नसेल तर वेटर पिन वापरा',
  verifyDisabledBtn: 'टेबल ऑर्डरिंग सुरू करा',
  verifyTurnstileLabel: 'सुरक्षा पडताळणी',
  verifyTurnstileLoading: 'मानवी पडताळणी लोड होत आहे...',
  sessionActiveBadge: 'पडताळणी पूर्ण',
  sessionExpiresLabel: 'सेशन वैध',
  tabMenu: 'मेनू',
  tabOrders: 'माझ्या ऑर्डर्स',
  tabBill: 'बिल व पेमेंट',
  cartTitle: 'तुमची ऑर्डर कार्ट',
  cartEmpty: 'तुमचे कार्ट सध्या रिकामे आहे.',
  cartEmptyHint: 'मेनूमधून आवडते पदार्थ निवडा.',
  cartQuickChipsLabel: 'झटपट स्वयंपाक सूचना',
  cartCustomNoteLabel: 'इतर सूचना (ऐच्छिक)',
  cartCustomNotePlaceholder: 'उदा. कांदा-लसूण कमी, भाजी गरम पाठवा...',
  cartEstimatedSubtotal: 'अंदाजे रक्कम',
  cartTaxNote: 'अंतिम बिल व GST सर्व्हरवर मोजले जाते.',
  cartPlaceOrder: 'किचनकडे ऑर्डर पाठवा',
  cartPlacing: 'ऑर्डर पाठवत आहे...',
  cartAddedToast: 'कार्टमध्ये जोडले',
  addBtn: 'जोडा',
  viewCartBtn: 'कार्ट पहा',
  itemsCountLabel: 'पदार्थ',
  callWaiterBtn: 'वेटर बोलवा',
  requestBillBtn: 'बिल मागवा',
  waiterSentToast: 'तुमची विनंती कर्मचाऱ्यांपर्यंत पोहोचली आहे.',
  ordersEmpty: 'अजून कोणतीही ऑर्डर दिलेली नाही.',
  ordersEmptyHint: 'मेनूमधून पदार्थ निवडून तुमची पहिली ऑर्डर द्या.',
  orderMoreBtn: 'अजून पदार्थ ऑर्डर करा',
  orderNumberLabel: 'ऑर्डर क्र.',
  orderNotesLabel: 'सूचना',
  orderTrackerTitle: 'ऑर्डर स्थिती (लाईव्ह)',
  billTitle: 'टेबल बिल आणि पेमेंट',
  billEmpty: 'अद्याप बिल तयार झालेले नाही. ऑर्डर दिल्यानंतर बिल येथे दिसेल.',
  billSubtotal: 'एकूण पदार्थ रक्कम',
  billDiscount: 'सवलत',
  billGst: 'GST',
  billTotal: 'एकूण देय रक्कम',
  billSettledBanner: 'या टेबलाचे बिल पूर्ण झाले आहे. भेट दिल्याबद्दल धन्यवाद!',
  paySectionTitle: 'पेमेंट पर्याय निवडा',
  payUpiAppBtn: 'UPI अॅपने पैसे भरा',
  payUpiHonestNote:
    'टीप: ब्राउझर थेट तुमच्या फोनमधील कोणते UPI अॅप इन्स्टॉल आहे ते पाहू शकत नाही. बटण दाबल्यावर तुमचा फोन उपलब्ध UPI अॅप्स दाखवेल. पेमेंट केल्यानंतर UTR/संदर्भ क्रमांक टाकून पुष्टीसाठी पाठवा.',
  payCounterQrTitle: 'किंवा रेस्टॉरंट काउंटर UPI QR स्कॅन करा',
  payUpiIdLabel: 'UPI ID',
  payUtrLabel: 'UPI व्यवहार क्रमांक / UTR (ऐच्छिक)',
  payUtrPlaceholder: 'उदा. 412345678901',
  payConfirmUpiSubmittedBtn: 'मी UPI / QR पेमेंट केले आहे (पडताळणीसाठी पाठवा)',
  payCashBtn: 'रोख (Cash) पेमेंटची विनंती करा',
  payCashWaiting: 'रोख पेमेंट विनंती पाठवली आहे — वेटर/मॅनेजरच्या पुष्टीची प्रतीक्षा आहे.',
  payPendingBanner: 'पेमेंट पडताळणी प्रलंबित आहे — मॅनेजर पुष्टी केल्यानंतर बिल पूर्ण होईल.',
  payPaidBanner: 'पेमेंट यशस्वीरित्या पूर्ण झाले आहे!',
  payFailedBanner: 'मागील पेमेंट पुष्टी होऊ शकली नाही. कृपया पुन्हा प्रयत्न करा किंवा दुसरा पर्याय निवडा.',
  payNotConfiguredNote: 'ऑनलाइन UPI अद्याप सेट केलेले नाही. कृपया काउंटरवर किंवा रोख स्वरूपात पेमेंट करा.',
  closeBtn: 'बंद करा',
  retryBtn: 'पुन्हा प्रयत्न करा',
  rescanHint: 'कृपया टेबलावरील QR कोड पुन्हा स्कॅन करा.',
};

const EN_STRINGS: UiStrings = {
  brandName: 'Hotel Savali Pure Veg Family Restaurant',
  brandSubtitle: '100% Pure Veg • Family Dining • Takali Pr. Chalisgaon',
  pureVegBadge: '100% Pure Veg',
  navHome: 'Home',
  navAbout: 'About',
  navMenu: 'Menu',
  navGallery: 'Gallery',
  navReviews: 'Reviews',
  navLocation: 'Location',
  navOrderGuide: 'QR Ordering',
  navKitchen: 'Kitchen',
  navManager: 'Manager',
  langSwitchLabel: 'मराठी',
  heroTitle: 'Authentic Pure Veg Flavors at Hotel Savali',
  heroSubtitle:
    'Freshly prepared Shev Bhaji, Maratha Paneer Masala, Tandoori Roti-Naan, and fragrant Biryani — crafted for families in a warm, welcoming space.',
  heroExploreMenu: 'Explore Full Menu',
  heroFindUs: 'Location & Directions',
  heroQrGuide: 'How Table QR Ordering Works',
  ratingBadge: '4.6 ★ • 193 Google Reviews',
  priceRangeBadge: '₹200–400 per person',
  parkingBadge: 'Free Parking Available',
  hoursBadge: 'Daily 10:30 AM – 11:30 PM',
  familyBadge: 'Family Friendly Dining',
  aboutHeading: 'About Hotel Savali',
  aboutPoints: [
    'Conveniently located at Nagai Mata Tower, Bhadgaon Road, Kharjai Naka Rd, Takali Pr. Chalisgaon.',
    'Every dish is freshly cooked in a dedicated 100% Pure Veg kitchen.',
    'Dine-in, Takeaway, and Delivery with ample free parking for families.',
  ],
  showcaseHeading: 'Signature Dishes (3D Preview)',
  showcaseSubheading: 'Rotate the dish, inspect key ingredients, and explore our pure veg classics.',
  showcaseRotateHint: 'Drag or touch to rotate',
  showcaseIngredientsLabel: 'Key Ingredients',
  showcaseAddSample: 'View in Menu',
  menuHeading: 'Our Pure Veg Menu',
  menuSubheading: '10 Authentic Categories • 186 Fresh Pure Veg Dishes',
  menuSearchPlaceholder: 'Search dishes (e.g. Paneer, Shev Bhaji, Naan, Biryani)...',
  menuAllCategories: 'All Dishes',
  menuVegOnlyNote: '100% Pure Vegetarian Kitchen',
  menuNoResults: 'No dishes match your search.',
  menuNeedsReview: 'Estimated Price',
  menuUnavailable: 'Currently Unavailable',
  galleryHeading: 'Gallery',
  gallerySubheading: 'Signature thalis, tandoori platters & warm family dining',
  reviewsHeading: 'Guest Reviews',
  reviewsSubheading: 'Rated 4.6 ★ across 193+ reviews on Google',
  locationHeading: 'Visit Hotel Savali',
  locationSubheading: 'Find us on Bhadgaon Road, Takali Pr. Chalisgaon',
  locationAddressLabel: 'Address',
  locationPlusCodeLabel: 'Plus Code',
  locationCoordsLabel: 'Coordinates',
  locationPhoneLabel: 'Phone',
  locationHoursLabel: 'Opening Hours',
  locationDirectionsBtn: 'Get Google Maps Directions',
  locationCallBtn: 'Call Restaurant',
  locationMapsFallbackNote: 'Interactive Google Map appears automatically when VITE_GOOGLE_MAPS_API_KEY is configured.',
  qrGuideHeading: 'How Table QR Ordering Works',
  qrGuideSubheading: 'No app download required — order fresh food straight from your table',
  qrGuideSteps: [
    {
      title: '1. Scan Your Table QR',
      desc: 'Each table has a dedicated QR stand. Point your camera to open the menu.',
    },
    {
      title: '2. Quick Dine-In Check',
      desc: 'Confirm you are at Hotel Savali using one-tap location check or a 4-digit Waiter PIN.',
    },
    {
      title: '3. Customize & Order',
      desc: 'Browse Marathi or English dishes, pick quantities, and add kitchen instructions.',
    },
    {
      title: '4. Live Tracker & Easy Pay',
      desc: 'Follow kitchen progress live and pay via UPI app, counter QR, or cash.',
    },
  ],
  footerNote: '© 2026 Hotel Savali Pure Veg Family Restaurant. All rights reserved.',

  qrLoading: 'Checking table QR...',
  qrMissingToken: 'Table QR Token Not Found',
  qrMissingTokenHint: 'Please scan the QR code on your table, or enter a table QR token below.',
  qrDemoPromptTitle: 'Enter QR Token',
  qrDemoPromptInput: 'Paste QR token',
  qrDemoPromptBtn: 'Open Table',
  verifyHeading: 'Dine-In Verification',
  verifyTableBadge: 'Table',
  verifyRationaleTitle: 'Why do we ask for your location?',
  verifyRationaleBody:
    'We check your location once solely to confirm you are seated inside Hotel Savali before sending orders to the kitchen.',
  verifyPrivacyBullet1: 'We never collect your phone number, scrape cookies, or track you in the background.',
  verifyPrivacyBullet2: 'If indoor GPS is weak or blocked, simply ask your waiter for the 4-digit Table PIN.',
  verifyGpsBtn: 'Verify Location & Start Ordering',
  verifyGpsLoading: 'Checking location...',
  verifyOrWaiterPin: 'Or use Waiter / Table PIN',
  verifyPinLabel: '4-Digit Waiter PIN',
  verifyPinPlaceholder: 'e.g. 4821',
  verifyPinBtn: 'Verify with PIN',
  verifyPinToggle: 'Having GPS trouble? Use Waiter PIN',
  verifyDisabledBtn: 'Start Table Ordering',
  verifyTurnstileLabel: 'Human Verification',
  verifyTurnstileLoading: 'Loading verification check...',
  sessionActiveBadge: 'Verified Table',
  sessionExpiresLabel: 'Session active',
  tabMenu: 'Menu',
  tabOrders: 'My Orders',
  tabBill: 'Bill & Pay',
  cartTitle: 'Your Order Cart',
  cartEmpty: 'Your cart is empty.',
  cartEmptyHint: 'Add dishes from the menu to start an order.',
  cartQuickChipsLabel: 'Quick Kitchen Instructions',
  cartCustomNoteLabel: 'Custom Note (Optional)',
  cartCustomNotePlaceholder: 'e.g. Less oil, serve starters first...',
  cartEstimatedSubtotal: 'Estimated Subtotal',
  cartTaxNote: 'Final totals & GST are calculated securely on the server.',
  cartPlaceOrder: 'Send Order to Kitchen',
  cartPlacing: 'Sending Order...',
  cartAddedToast: 'Added to cart',
  addBtn: 'Add',
  viewCartBtn: 'View Cart',
  itemsCountLabel: 'items',
  callWaiterBtn: 'Call Waiter',
  requestBillBtn: 'Request Bill',
  waiterSentToast: 'Request sent to our staff.',
  ordersEmpty: 'No orders placed in this session yet.',
  ordersEmptyHint: 'Select dishes from the Menu tab to place your first order.',
  orderMoreBtn: 'Order More Items',
  orderNumberLabel: 'Order #',
  orderNotesLabel: 'Instructions',
  orderTrackerTitle: 'Live Order Status',
  billTitle: 'Table Bill & Payment',
  billEmpty: 'No bill generated yet. Your bill appears as soon as an order is placed.',
  billSubtotal: 'Items Subtotal',
  billDiscount: 'Discount',
  billGst: 'GST',
  billTotal: 'Total Payable',
  billSettledBanner: 'This table bill has been settled. Thank you for dining with us!',
  paySectionTitle: 'Choose Payment Method',
  payUpiAppBtn: 'Pay via UPI App',
  payUpiHonestNote:
    'Note: Web browsers cannot directly inspect which UPI apps are installed on your phone. Tapping Pay hands off to your device to choose an installed UPI app. Enter your UTR reference after paying if available.',
  payCounterQrTitle: 'Or Scan Counter UPI QR',
  payUpiIdLabel: 'UPI ID',
  payUtrLabel: 'UPI Transaction / UTR Reference (Optional)',
  payUtrPlaceholder: 'e.g. 412345678901',
  payConfirmUpiSubmittedBtn: 'I Paid via UPI / QR (Submit for Confirmation)',
  payCashBtn: 'Request Cash Payment',
  payCashWaiting: 'Cash payment requested — waiting for staff confirmation.',
  payPendingBanner: 'Payment verification pending — staff will confirm your payment shortly.',
  payPaidBanner: 'Payment confirmed! Thank you.',
  payFailedBanner: 'Previous payment could not be confirmed. Please retry or pick another method.',
  payNotConfiguredNote: 'Merchant UPI is not configured yet. Please pay in cash or at the counter.',
  closeBtn: 'Close',
  retryBtn: 'Try Again',
  rescanHint: 'Please scan the QR code on your table again.',
};

export const QUICK_INSTRUCTION_CHIPS: readonly { id: string; mr: string; en: string }[] = [
  { id: 'less_spicy', mr: 'कमी तिखट', en: 'Less spicy' },
  { id: 'little_salt', mr: 'कमी मीठ', en: 'Little salt' },
  { id: 'extra_onions', mr: 'जादा कांदा', en: 'Extra onions' },
  { id: 'no_garlic', mr: 'लसूण नको', en: 'No garlic' },
];

export const BILL_STATUS_LABELS: Record<BillStatus, BilingualMessage> = {
  open: { mr: 'उघडे', en: 'OPEN' },
  settled: { mr: 'पेड (पूर्ण)', en: 'SETTLED' },
  void: { mr: 'रद्द', en: 'VOID' },
};

export interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: UiStrings;
  pickText: (mr: string | null | undefined, en: string | null | undefined) => string;
  getOrderStatusLabel: (status: OrderStatus) => string;
  getPaymentStatusLabel: (status: PaymentStatus) => string;
  getBillStatusLabel: (status: BillStatus) => string;
  getWaiterRequestLabel: (type: WaiterRequestType) => string;
  getErrorText: (code: ApiErrorCode) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'mr') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'mr';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLang);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'mr' ? 'en' : 'mr');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(() => {
    const t = lang === 'mr' ? MR_STRINGS : EN_STRINGS;
    return {
      lang,
      setLang,
      toggleLang,
      t,
      pickText: (mr, en) => {
        if (lang === 'mr') return (mr && mr.trim()) || en || '';
        return (en && en.trim()) || mr || '';
      },
      getOrderStatusLabel: (status) => {
        const entry = ORDER_STATUS_LABELS[status];
        return entry ? entry[lang] : status;
      },
      getPaymentStatusLabel: (status) => {
        const entry = PAYMENT_STATUS_LABELS[status];
        return entry ? entry[lang] : status;
      },
      getBillStatusLabel: (status) => {
        const entry = BILL_STATUS_LABELS[status];
        return entry ? entry[lang] : status;
      },
      getWaiterRequestLabel: (type) => {
        const entry = WAITER_REQUEST_LABELS[type];
        return entry ? entry[lang] : type;
      },
      getErrorText: (code) => {
        const entry = ERROR_MESSAGES[code] ?? ERROR_MESSAGES.INTERNAL_ERROR;
        return entry[lang];
      },
    };
  }, [lang, setLang, toggleLang]);

  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
