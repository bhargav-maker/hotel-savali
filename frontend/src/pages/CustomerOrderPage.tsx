import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Box,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Utensils,
} from 'lucide-react';
import type {
  CategoryWithItems,
  CustomerSessionSummary,
  MenuItemRecord,
  OrderStatus,
  OrderWithItems,
  WaiterRequestRecord,
} from '@savali/shared';
import {
  ApiClientError,
  api,
  buildApiUrl,
  resolveAssetUrl,
  type CustomerBillResponse,
  type QrInfoResponse,
} from '../lib/api';
import { QUICK_INSTRUCTION_CHIPS, useI18n } from '../lib/i18n';
import {
  getCustomerCartKey,
  getCustomerSessionKey,
  readSessionJson,
  removeSessionKey,
  writeSessionJson,
} from '../lib/storage';
import { LanguageToggle } from '../components/common/LanguageToggle';
import { ModalDialog } from '../components/common/ModalDialog';
import { PureVegPill, VegEmblem } from '../components/common/VegBadge';
import { DishPreviewBox } from '../components/three/DishShowcase3D';
import type { ProceduralDishKind } from '../components/three/DishShowcase3DCanvas';

interface CartEntry {
  item: MenuItemRecord;
  quantity: number;
  notes: string;
}

interface StoredCustomerSession {
  sessionToken: string;
  session: CustomerSessionSummary;
}

type CustomerTab = 'menu' | 'orders' | 'bill';

const ORDER_STEPS: readonly OrderStatus[] = ['new', 'accepted', 'preparing', 'ready', 'served'];

function inferDishKind(item: MenuItemRecord): ProceduralDishKind {
  const text = `${item.nameEn} ${item.nameMr}`.toLowerCase();
  if (text.includes('biryani') || text.includes('pulao') || text.includes('rice')) return 'biryani';
  if (text.includes('shev')) return 'shev';
  if (text.includes('tikka') || text.includes('kabab') || text.includes('tandoor') || text.includes('naan')) {
    return 'tandoori';
  }
  return 'paneer';
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId: string) => void;
    };
  }
}

export function CustomerOrderPage() {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { lang, t, pickText, getOrderStatusLabel, getPaymentStatusLabel, getBillStatusLabel } =
    useI18n();

  const qrToken = useMemo(() => {
    const raw = (paramToken || searchParams.get('qr') || '').trim();
    return raw;
  }, [paramToken, searchParams]);

  const [manualTokenInput, setManualTokenInput] = useState('');
  const [qrInfo, setQrInfo] = useState<QrInfoResponse | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const [sessionState, setSessionState] = useState<StoredCustomerSession | null>(null);
  const [verifyingGps, setVerifyingGps] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [waiterPin, setWaiterPin] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<CustomerTab>('menu');
  const [categories, setCategories] = useState<CategoryWithItems[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<Record<string, CartEntry>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [cartPulse, setCartPulse] = useState(false);
  const [detailDish, setDetailDish] = useState<MenuItemRecord | null>(null);

  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [waiterRequests, setWaiterRequests] = useState<WaiterRequestRecord[]>([]);
  const [billData, setBillData] = useState<CustomerBillResponse | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [paying, setPaying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const handleFatalSessionError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiClientError) {
        if (
          err.code === 'SESSION_EXPIRED' ||
          err.code === 'QR_REVOKED_OR_INVALID' ||
          err.code === 'TABLE_DISABLED' ||
          err.code === 'UNAUTHORIZED'
        ) {
          if (qrToken) {
            removeSessionKey(getCustomerSessionKey(qrToken));
          }
          setSessionState(null);
          setVerifyError(err.localized(lang));
          return true;
        }
        setActionError(err.localized(lang));
        return true;
      }
      return false;
    },
    [lang, qrToken],
  );

  // Restore saved session & cart when qrToken changes
  useEffect(() => {
    if (!qrToken) {
      setQrInfo(null);
      setSessionState(null);
      return;
    }

    const savedSession = readSessionJson<StoredCustomerSession>(getCustomerSessionKey(qrToken));
    setSessionState(savedSession);

    const savedCart = readSessionJson<Record<string, CartEntry>>(getCustomerCartKey(qrToken));
    if (savedCart) {
      setCart(savedCart);
    }
  }, [qrToken]);

  // Persist cart to sessionStorage
  useEffect(() => {
    if (qrToken) {
      writeSessionJson(getCustomerCartKey(qrToken), cart);
    }
  }, [qrToken, cart]);

  // Load QR info
  const loadQrInfo = useCallback(async () => {
    if (!qrToken) return;
    setQrLoading(true);
    setQrError(null);
    try {
      const info = await api.getQrInfo(qrToken);
      setQrInfo(info);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setQrError(err.localized(lang));
      } else {
        setQrError(t.rescanHint);
      }
    } finally {
      setQrLoading(false);
    }
  }, [qrToken, lang, t.rescanHint]);

  useEffect(() => {
    void loadQrInfo();
  }, [loadQrInfo]);

  // Load Cloudflare Turnstile widget if configured
  const effectiveTurnstileSiteKey =
    (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim() ||
    qrInfo?.restaurant.turnstileSiteKey ||
    '';

  useEffect(() => {
    if (!qrInfo?.restaurant.turnstileEnabled || !effectiveTurnstileSiteKey || sessionState) {
      return;
    }

    const renderWidget = () => {
      if (!turnstileRef.current || !window.turnstile || turnstileWidgetId.current) return;
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: effectiveTurnstileSiteKey,
        callback: (tok) => setTurnstileToken(tok),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [qrInfo, effectiveTurnstileSiteKey, sessionState]);

  const loadCustomerData = useCallback(async () => {
    if (!sessionState?.sessionToken) return;
    const tok = sessionState.sessionToken;
    try {
      const [sessRes, menuRes, ordersRes, waiterRes, billRes] = await Promise.all([
        api.getCustomerSession(tok),
        api.getCustomerMenu(tok),
        api.getCustomerOrders(tok),
        api.getCustomerWaiterRequests(tok),
        api.getCustomerBill(tok),
      ]);
      setSessionState({ sessionToken: tok, session: sessRes.session });
      setCategories(menuRes.categories);
      setOrders(ordersRes.orders);
      setWaiterRequests(waiterRes.requests);
      setBillData(billRes);
    } catch (err) {
      handleFatalSessionError(err);
    }
  }, [sessionState?.sessionToken, handleFatalSessionError]);

  useEffect(() => {
    if (sessionState?.sessionToken) {
      void loadCustomerData();
    }
  }, [sessionState?.sessionToken, loadCustomerData]);

  // SSE Real-time updates + 15s polling fallback
  useEffect(() => {
    const tok = sessionState?.sessionToken;
    if (!tok) return;

    const url = buildApiUrl(`/api/customer/events?token=${encodeURIComponent(tok)}`);
    const es = new EventSource(url);

    const refreshOrdersAndBill = () => {
      void Promise.all([
        api.getCustomerOrders(tok).then((r) => setOrders(r.orders)),
        api.getCustomerBill(tok).then((r) => setBillData(r)),
      ]).catch((err) => handleFatalSessionError(err));
    };

    const refreshWaiter = () => {
      void api
        .getCustomerWaiterRequests(tok)
        .then((r) => setWaiterRequests(r.requests))
        .catch((err) => handleFatalSessionError(err));
    };

    es.addEventListener('order:updated', refreshOrdersAndBill);
    es.addEventListener('order:created', refreshOrdersAndBill);
    es.addEventListener('bill:updated', refreshOrdersAndBill);
    es.addEventListener('payment:updated', refreshOrdersAndBill);
    es.addEventListener('waiter_request:updated', refreshWaiter);

    const pollId = window.setInterval(() => {
      refreshOrdersAndBill();
      refreshWaiter();
    }, 15000);

    return () => {
      es.close();
      window.clearInterval(pollId);
    };
  }, [sessionState?.sessionToken, handleFatalSessionError]);

  const completeVerification = useCallback(
    (res: { sessionToken: string; session: CustomerSessionSummary }) => {
      const next: StoredCustomerSession = {
        sessionToken: res.sessionToken,
        session: res.session,
      };
      if (qrToken) {
        writeSessionJson(getCustomerSessionKey(qrToken), next);
      }
      setSessionState(next);
      setVerifyError(null);
      setPinModalOpen(false);
    },
    [qrToken],
  );

  const handleVerifyWithGps = async () => {
    if (!qrToken) return;
    setVerifyError(null);
    setVerifyingGps(true);

    if (!navigator.geolocation) {
      setVerifyingGps(false);
      setVerifyError(
        lang === 'mr'
          ? 'या डिव्हाइसवर GPS उपलब्ध नाही. कृपया वेटर पिन वापरा.'
          : 'Geolocation is not supported on this device. Please use Waiter PIN.',
      );
      if (qrInfo?.restaurant.gpsMode === 'geofence_or_pin') {
        setPinModalOpen(true);
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.verifySession({
            qrToken,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
            turnstileToken: turnstileToken || undefined,
          });
          completeVerification(res);
        } catch (err) {
          if (err instanceof ApiClientError) {
            setVerifyError(err.localized(lang));
            if (
              qrInfo?.restaurant.gpsMode === 'geofence_or_pin' &&
              (err.code === 'LOCATION_OUTSIDE' || err.code === 'LOCATION_DENIED')
            ) {
              setPinModalOpen(true);
            }
          } else {
            setVerifyError(lang === 'mr' ? 'पडताळणी अयशस्वी झाली.' : 'Verification failed.');
          }
        } finally {
          setVerifyingGps(false);
        }
      },
      async () => {
        setVerifyingGps(false);
        setVerifyError(
          lang === 'mr'
            ? 'डाइन-इन ऑर्डर देण्यासाठी लोकेशन परवानगी आवश्यक आहे.'
            : 'Location permission is required to place a dine-in order.',
        );
        if (qrInfo?.restaurant.gpsMode === 'geofence_or_pin') {
          setPinModalOpen(true);
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  };

  const handleVerifyWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrToken) return;
    setVerifyError(null);
    setVerifyingPin(true);
    try {
      const res = await api.verifySession({
        qrToken,
        waiterPin: waiterPin.trim(),
        turnstileToken: turnstileToken || undefined,
      });
      completeVerification(res);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setVerifyError(err.localized(lang));
      } else {
        setVerifyError(lang === 'mr' ? 'पिन पडताळणी अयशस्वी.' : 'PIN verification failed.');
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleVerifyDisabledMode = async () => {
    if (!qrToken) return;
    setVerifyError(null);
    setVerifyingGps(true);
    try {
      const res = await api.verifySession({
        qrToken,
        turnstileToken: turnstileToken || undefined,
      });
      completeVerification(res);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setVerifyError(err.localized(lang));
      }
    } finally {
      setVerifyingGps(false);
    }
  };

  // Cart helpers
  const adjustCart = (item: MenuItemRecord, delta: number) => {
    setCart((prev) => {
      const existing = prev[item.id];
      const nextQty = (existing?.quantity ?? 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return {
        ...prev,
        [item.id]: {
          item,
          quantity: Math.min(50, nextQty),
          notes: existing?.notes ?? '',
        },
      };
    });

    if (delta > 0) {
      setCartPulse(true);
      window.setTimeout(() => setCartPulse(false), 300);
    }
  };

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const totalCartItems = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.quantity, 0),
    [cartEntries],
  );
  const estimatedSubtotal = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.item.price * e.quantity, 0),
    [cartEntries],
  );

  const toggleQuickChip = (chipId: string) => {
    setSelectedChips((prev) =>
      prev.includes(chipId) ? prev.filter((id) => id !== chipId) : [...prev, chipId],
    );
  };

  const handlePlaceOrder = async () => {
    if (!sessionState?.sessionToken || cartEntries.length === 0) return;
    setActionError(null);
    setPlacingOrder(true);

    const chipLabels = selectedChips
      .map((id) => QUICK_INSTRUCTION_CHIPS.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => (lang === 'mr' ? c.mr : c.en));
    const combinedNote = [...chipLabels, customNote.trim()].filter(Boolean).join(' • ');

    try {
      await api.createCustomerOrder(sessionState.sessionToken, {
        items: cartEntries.map((entry) => ({
          menuItemId: entry.item.id,
          quantity: entry.quantity,
          notes: entry.notes || undefined,
        })),
        notes: combinedNote || undefined,
        idempotencyKey,
      });

      setCart({});
      setSelectedChips([]);
      setCustomNote('');
      setCartOpen(false);
      setIdempotencyKey(makeIdempotencyKey());
      setActiveTab('orders');
      showToast(lang === 'mr' ? 'ऑर्डर किचनकडे पाठवली!' : 'Order sent to kitchen!');
      await loadCustomerData();
    } catch (err) {
      handleFatalSessionError(err);
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleWaiterAction = async (type: 'call_waiter' | 'request_bill') => {
    if (!sessionState?.sessionToken) return;
    setActionError(null);
    try {
      await api.createWaiterRequest(sessionState.sessionToken, { type });
      showToast(t.waiterSentToast);
      const res = await api.getCustomerWaiterRequests(sessionState.sessionToken);
      setWaiterRequests(res.requests);
    } catch (err) {
      handleFatalSessionError(err);
    }
  };

  const handleInitiatePayment = async (method: 'upi' | 'qr' | 'cash') => {
    if (!sessionState?.sessionToken) return;
    setActionError(null);
    setPaying(true);
    try {
      await api.initiateCustomerPayment(sessionState.sessionToken, {
        method,
        utrReference: method === 'cash' ? '' : utrInput.trim(),
      });
      setUtrInput('');
      await loadCustomerData();
      showToast(
        method === 'cash' ? t.payCashWaiting : t.payPendingBanner,
      );
    } catch (err) {
      handleFatalSessionError(err);
    } finally {
      setPaying(false);
    }
  };

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories
      .filter((c) => selectedCatId === 'all' || c.id === selectedCatId)
      .map((c) => ({
        ...c,
        items: c.items.filter((item) => {
          if (!q) return true;
          return (
            item.nameMr.toLowerCase().includes(q) ||
            item.nameEn.toLowerCase().includes(q) ||
            item.descriptionMr.toLowerCase().includes(q) ||
            item.descriptionEn.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((c) => c.items.length > 0);
  }, [categories, selectedCatId, searchQuery]);

  // Helper to extract token if user pastes full scan URL
  const handleManualTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualTokenInput.trim();
    if (!raw) return;
    const match = raw.match(/\/t\/([^/?#]+)/);
    const extracted = match?.[1] || raw;
    navigate(`/t/${encodeURIComponent(extracted)}`);
  };

  // Missing QR token screen
  if (!qrToken) {
    return (
      <div style={{ minHeight: '100vh', padding: '24px 16px' }}>
        <div className="container" style={{ maxWidth: 520 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              ← {t.navHome}
            </Link>
            <LanguageToggle />
          </div>

          <div className="card" style={{ padding: 24, textAlign: 'center' }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 64, height: 64, borderRadius: 20, background: 'var(--primary-soft)', color: 'var(--primary)', marginBottom: 14 }}>
              <QrCode size={32} />
            </div>
            <h1 style={{ margin: '0 0 8px', fontSize: '1.35rem', fontWeight: 800 }}>
              {t.qrMissingToken}
            </h1>
            <p style={{ margin: '0 0 20px', color: 'var(--text-muted)' }}>
              {t.qrMissingTokenHint}
            </p>

            <form onSubmit={handleManualTokenSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input"
                value={manualTokenInput}
                onChange={(e) => setManualTokenInput(e.target.value)}
                placeholder={t.qrDemoPromptInput}
                aria-label={t.qrDemoPromptInput}
              />
              <button type="submit" className="btn btn-primary">
                {t.qrDemoPromptBtn}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Loading QR info
  if (qrLoading && !qrInfo && !sessionState) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div className="card" style={{ padding: 28, textAlign: 'center', maxWidth: 380, width: '100%' }}>
          <QrCode size={36} color="#c84b12" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 700 }}>{t.qrLoading}</div>
        </div>
      </div>
    );
  }

  // Invalid / Revoked QR error screen
  if (qrError && !sessionState) {
    return (
      <div style={{ minHeight: '100vh', padding: '24px 16px' }}>
        <div className="container" style={{ maxWidth: 500 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              ← {t.navHome}
            </Link>
            <LanguageToggle />
          </div>
          <div className="card" style={{ padding: 24, textAlign: 'center' }}>
            <AlertCircle size={40} color="#b91c1c" style={{ margin: '0 auto 12px' }} />
            <h1 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 800 }}>
              {t.verifyHeading}
            </h1>
            <p style={{ margin: '0 0 18px', color: 'var(--danger)' }}>{qrError}</p>
            <button type="button" className="btn btn-primary" onClick={() => void loadQrInfo()}>
              <RefreshCw size={16} />
              <span>{t.retryBtn}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Verification Gate
  if (!sessionState && qrInfo) {
    const gpsMode = qrInfo.restaurant.gpsMode;
    const showGpsButton = gpsMode === 'geofence' || gpsMode === 'geofence_or_pin';
    const showPinSection = gpsMode === 'pin_only' || gpsMode === 'geofence_or_pin';

    return (
      <div style={{ minHeight: '100vh', padding: '18px 16px 40px' }}>
        <div className="container" style={{ maxWidth: 520 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              ← {t.navHome}
            </Link>
            <LanguageToggle />
          </div>

          <div className="card" style={{ padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
              <PureVegPill />
              <span className="pill pill-primary" style={{ fontSize: '0.88rem' }}>
                {t.verifyTableBadge}: {qrInfo.table.label} ({qrInfo.table.tableCode})
              </span>
            </div>

            <h1 style={{ margin: '0 0 6px', fontSize: '1.4rem', fontWeight: 800 }}>
              {pickText(qrInfo.restaurant.nameMr, qrInfo.restaurant.nameEn)}
            </h1>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: 18 }}>
              {t.verifyHeading}
            </div>

            <div
              style={{
                background: 'var(--bg-warm)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                padding: 14,
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 6 }}>
                <MapPin size={18} color="#c84b12" />
                <span>{t.verifyRationaleTitle}</span>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: '0.88rem' }}>{t.verifyRationaleBody}</p>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <li>{t.verifyPrivacyBullet1}</li>
                <li>{t.verifyPrivacyBullet2}</li>
              </ul>
            </div>

            {qrInfo.restaurant.turnstileEnabled && effectiveTurnstileSiteKey && (
              <div style={{ marginBottom: 16 }}>
                <div className="field-label">{t.verifyTurnstileLabel}</div>
                <div ref={turnstileRef} />
              </div>
            )}

            {verifyError && (
              <div
                role="alert"
                style={{
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  marginBottom: 16,
                }}
              >
                {verifyError}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {showGpsButton && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={verifyingGps}
                  onClick={() => void handleVerifyWithGps()}
                >
                  <MapPin size={18} />
                  <span>{verifyingGps ? t.verifyGpsLoading : t.verifyGpsBtn}</span>
                </button>
              )}

              {gpsMode === 'disabled_for_testing' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={verifyingGps}
                  onClick={() => void handleVerifyDisabledMode()}
                >
                  <Utensils size={18} />
                  <span>{t.verifyDisabledBtn}</span>
                </button>
              )}

              {gpsMode === 'geofence_or_pin' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setVerifyError(null);
                    setPinModalOpen(true);
                  }}
                >
                  <KeyRound size={18} />
                  <span>{t.verifyPinToggle}</span>
                </button>
              )}

              {gpsMode === 'pin_only' && showPinSection && (
                <form onSubmit={handleVerifyWithPin} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label className="field-label" htmlFor="waiter-pin-direct">
                    {t.verifyPinLabel}
                  </label>
                  <input
                    id="waiter-pin-direct"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    className="input"
                    value={waiterPin}
                    onChange={(e) => setWaiterPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={t.verifyPinPlaceholder}
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={verifyingPin || waiterPin.length !== 4}
                  >
                    <KeyRound size={18} />
                    <span>{t.verifyPinBtn}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        <ModalDialog
          open={pinModalOpen}
          onClose={() => {
            setVerifyError(null);
            setPinModalOpen(false);
          }}
          title={t.verifyOrWaiterPin}
        >
          <form onSubmit={handleVerifyWithPin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              {t.verifyPrivacyBullet2}
            </p>
            {verifyError && (
              <div
                role="alert"
                style={{
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: '0.9rem',
                  fontWeight: 600,
                }}
              >
                {verifyError}
              </div>
            )}
            <div>
              <label className="field-label" htmlFor="waiter-pin-modal">
                {t.verifyPinLabel}
              </label>
              <input
                id="waiter-pin-modal"
                type="password"
                inputMode="numeric"
                maxLength={4}
                className="input"
                value={waiterPin}
                onChange={(e) => setWaiterPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={t.verifyPinPlaceholder}
                autoFocus
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={verifyingPin || waiterPin.length !== 4}
            >
              <KeyRound size={18} />
              <span>{t.verifyPinBtn}</span>
            </button>
          </form>
        </ModalDialog>
      </div>
    );
  }

  // Verified Customer Ordering Experience
  const bill = billData?.bill ?? null;
  const latestPayment = billData?.payments[0] ?? null;

  return (
    <div style={{ minHeight: '100vh', paddingBottom: totalCartItems > 0 ? 92 : 28 }}>
      {/* Top Customer Header */}
      <header className="site-header">
        <div className="container" style={{ paddingTop: 10, paddingBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="pill pill-primary">
                  {sessionState?.session.label} ({sessionState?.session.tableCode})
                </span>
                <span className="pill pill-veg">
                  <CheckCircle2 size={13} />
                  <span>{t.sessionActiveBadge}</span>
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                {qrInfo ? pickText(qrInfo.restaurant.nameMr, qrInfo.restaurant.nameEn) : t.brandName}
              </div>
            </div>

            <LanguageToggle compact />
          </div>

          {/* Waiter Actions + Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'menu' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('menu')}
              >
                <Utensils size={15} />
                <span>{t.tabMenu}</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'orders' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('orders')}
              >
                <Clock size={15} />
                <span>
                  {t.tabOrders} ({orders.length})
                </span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${activeTab === 'bill' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('bill')}
              >
                <Receipt size={15} />
                <span>{t.tabBill}</span>
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleWaiterAction('call_waiter')}
              >
                <Bell size={15} />
                <span>{t.callWaiterBtn}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleWaiterAction('request_bill')}
              >
                <Receipt size={15} />
                <span>{t.requestBillBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {toastMsg && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
            background: 'var(--bg-dark)',
            color: '#fff',
            padding: '10px 18px',
            borderRadius: 999,
            fontWeight: 600,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {toastMsg}
        </div>
      )}

      {actionError && (
        <div className="container" style={{ marginTop: 12 }}>
          <div
            role="alert"
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              padding: '10px 14px',
              borderRadius: 12,
              fontWeight: 600,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span>{actionError}</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setActionError(null)}>
              ✕
            </button>
          </div>
        </div>
      )}

      {/* MENU TAB */}
      {activeTab === 'menu' && (
        <div>
          <div className="container" style={{ paddingTop: 14 }}>
            <div style={{ position: 'relative', marginBottom: 10 }}>
              <Search
                size={18}
                style={{
                  position: 'absolute',
                  left: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: 42 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.menuSearchPlaceholder}
              />
            </div>
          </div>

          <div className="category-bar-wrap customer-category-bar">
            <div className="container">
              <div className="category-scroll">
                <button
                  type="button"
                  className={`category-chip ${selectedCatId === 'all' ? 'active' : ''}`}
                  onClick={() => setSelectedCatId('all')}
                >
                  {t.menuAllCategories}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`category-chip ${selectedCatId === cat.id ? 'active' : ''}`}
                    onClick={() => setSelectedCatId(cat.id)}
                  >
                    {pickText(cat.nameMr, cat.nameEn)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="container" style={{ paddingTop: 18 }}>
            {filteredCategories.length === 0 ? (
              <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                {t.menuNoResults}
              </div>
            ) : (
              filteredCategories.map((cat) => (
                <section key={cat.id} className="menu-category-block">
                  <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800 }}>
                    {pickText(cat.nameMr, cat.nameEn)}
                  </h2>
                  <div className="dish-grid">
                    {cat.items.map((item) => {
                      const inCartQty = cart[item.id]?.quantity ?? 0;
                      return (
                        <article
                          key={item.id}
                          className={`dish-card ${!item.isAvailable ? 'dish-card-unavailable' : ''}`}
                        >
                          <div style={{ display: 'flex', gap: 12 }}>
                            {item.imageUrl && (
                              <img
                                src={resolveAssetUrl(item.imageUrl)}
                                alt={pickText(item.nameMr, item.nameEn)}
                                className="dish-thumb"
                                loading="lazy"
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <VegEmblem title={t.pureVegBadge} />
                                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                                  {pickText(item.nameMr, item.nameEn)}
                                </h3>
                              </div>
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                {lang === 'mr' ? item.nameEn : item.nameMr}
                              </div>
                              {(item.descriptionMr || item.descriptionEn) && (
                                <p style={{ margin: '6px 0 0', fontSize: '0.83rem', color: 'var(--text-muted)' }}>
                                  {pickText(item.descriptionMr, item.descriptionEn)}
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              paddingTop: 8,
                              borderTop: '1px dashed var(--border)',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '1.05rem', color: 'var(--primary-hover)' }}>
                                ₹{item.price}
                              </strong>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="3D Preview"
                                onClick={() => setDetailDish(item)}
                                style={{ padding: '4px 8px', minHeight: 34 }}
                              >
                                <Box size={15} />
                                <span style={{ fontSize: '0.76rem' }}>3D</span>
                              </button>
                            </div>

                            {!item.isAvailable ? (
                              <span className="pill pill-danger">{t.menuUnavailable}</span>
                            ) : inCartQty === 0 ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => adjustCart(item, 1)}
                              >
                                <Plus size={16} />
                                <span>{t.addBtn}</span>
                              </button>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ minWidth: 38, minHeight: 38 }}
                                  aria-label="Decrease quantity"
                                  onClick={() => adjustCart(item, -1)}
                                >
                                  <Minus size={16} />
                                </button>
                                <strong style={{ minWidth: 24, textAlign: 'center' }}>
                                  {inCartQty}
                                </strong>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ minWidth: 38, minHeight: 38, background: 'var(--primary)', color: '#fff', borderColor: 'var(--primary)' }}
                                  aria-label="Increase quantity"
                                  onClick={() => adjustCart(item, 1)}
                                >
                                  <Plus size={16} />
                                </button>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      )}

      {/* MY ORDERS TAB */}
      {activeTab === 'orders' && (
        <div className="container" style={{ paddingTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
              {t.orderTrackerTitle}
            </h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setActiveTab('menu')}
            >
              <Plus size={16} />
              <span>{t.orderMoreBtn}</span>
            </button>
          </div>

          {waiterRequests.length > 0 && (
            <div className="card" style={{ padding: 14, marginBottom: 14, background: 'var(--bg-warm)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 6 }}>
                {lang === 'mr' ? 'वेटर / बिल विनंत्या' : 'Staff Requests'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {waiterRequests.map((wr) => (
                  <span
                    key={wr.id}
                    className={`pill ${wr.status === 'handled' ? 'pill-veg' : 'pill-gold'}`}
                  >
                    {wr.type === 'call_waiter' ? t.callWaiterBtn : t.requestBillBtn} —{' '}
                    {wr.status === 'handled'
                      ? lang === 'mr'
                        ? 'पूर्ण'
                        : 'Handled'
                      : lang === 'mr'
                        ? 'प्रलंबित'
                        : 'Pending'}
                  </span>
                ))}
              </div>
            </div>
          )}

          {orders.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center' }}>
              <p style={{ margin: '0 0 6px', fontWeight: 700 }}>{t.ordersEmpty}</p>
              <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                {t.ordersEmptyHint}
              </p>
              <button type="button" className="btn btn-primary" onClick={() => setActiveTab('menu')}>
                {t.tabMenu}
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {orders.map((order) => {
                const isClosedBad = order.status === 'rejected' || order.status === 'cancelled';
                const currentStepIndex = ORDER_STEPS.indexOf(order.status);
                return (
                  <div key={order.id} className="card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                      <div>
                        <div style={{ fontWeight: 800 }}>
                          {t.orderNumberLabel} {order.orderNumber}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {new Date(order.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <span
                        className={`pill ${
                          isClosedBad
                            ? 'pill-danger'
                            : order.status === 'served' || order.status === 'ready'
                              ? 'pill-veg'
                              : 'pill-primary'
                        }`}
                      >
                        {getOrderStatusLabel(order.status)}
                      </span>
                    </div>

                    {!isClosedBad && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(5, 1fr)',
                          gap: 6,
                          marginBottom: 12,
                        }}
                      >
                        {ORDER_STEPS.map((step, idx) => {
                          const done = currentStepIndex >= idx;
                          return (
                            <div key={step} style={{ textAlign: 'center' }}>
                              <div
                                style={{
                                  height: 6,
                                  borderRadius: 999,
                                  background: done ? 'var(--veg)' : 'var(--border)',
                                  marginBottom: 4,
                                }}
                              />
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: done ? 700 : 500,
                                  color: done ? 'var(--veg)' : 'var(--text-muted)',
                                }}
                              >
                                {getOrderStatusLabel(step)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <ul style={{ margin: '0 0 8px', paddingLeft: 18 }}>
                      {order.items.map((item) => (
                        <li key={item.id} style={{ fontSize: '0.92rem', marginBottom: 3 }}>
                          <strong>{item.quantity}×</strong>{' '}
                          {pickText(item.itemNameMr, item.itemNameEn)} — ₹{item.lineTotal}
                        </li>
                      ))}
                    </ul>

                    {order.notes && (
                      <div
                        style={{
                          fontSize: '0.84rem',
                          background: 'var(--bg-warm)',
                          padding: '8px 10px',
                          borderRadius: 8,
                          marginTop: 6,
                        }}
                      >
                        <strong>{t.orderNotesLabel}:</strong> {order.notes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* BILL & PAY TAB */}
      {activeTab === 'bill' && (
        <div className="container" style={{ paddingTop: 18, maxWidth: 680 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: '1.25rem', fontWeight: 800 }}>{t.billTitle}</h2>

          {!bill ? (
            <div className="card" style={{ padding: 26, textAlign: 'center', color: 'var(--text-muted)' }}>
              {t.billEmpty}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {bill.status === 'settled' && (
                <div
                  className="card"
                  style={{
                    padding: 16,
                    background: 'var(--veg-soft)',
                    borderColor: '#86efac',
                    color: '#14532d',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <CheckCircle2 size={22} />
                  <span>{t.billSettledBanner}</span>
                </div>
              )}

              <div className="card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <strong>{bill.billNumber}</strong>
                  <span className={`pill ${bill.status === 'settled' ? 'pill-veg' : 'pill-gold'}`}>
                    {getBillStatusLabel(bill.status)}
                  </span>
                </div>

                {billData?.items.map((item, idx) => (
                  <div
                    key={`${item.itemNameEn}-${idx}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '6px 0',
                      borderBottom: '1px dashed var(--border)',
                      fontSize: '0.92rem',
                    }}
                  >
                    <span>
                      {item.quantity}× {pickText(item.itemNameMr, item.itemNameEn)}
                    </span>
                    <strong>₹{item.lineTotal.toFixed(2)}</strong>
                  </div>
                ))}

                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.92rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{t.billSubtotal}</span>
                    <span>₹{bill.subtotal.toFixed(2)}</span>
                  </div>
                  {bill.discountAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--veg)' }}>
                      <span>{t.billDiscount}</span>
                      <span>-₹{bill.discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                      {t.billGst} ({bill.taxPercent}%)
                    </span>
                    <span>₹{bill.taxAmount.toFixed(2)}</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '1.15rem',
                      fontWeight: 800,
                      paddingTop: 8,
                      borderTop: '2px solid var(--border)',
                    }}
                  >
                    <span>{t.billTotal}</span>
                    <span style={{ color: 'var(--primary-hover)' }}>₹{bill.totalAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Latest Payment Status Banner */}
              {latestPayment && (
                <div
                  className="card"
                  style={{
                    padding: 14,
                    background:
                      latestPayment.status === 'paid' || latestPayment.status === 'cash_confirmed'
                        ? 'var(--veg-soft)'
                        : latestPayment.status === 'failed'
                          ? 'var(--danger-soft)'
                          : 'var(--gold-soft)',
                  }}
                >
                  <div style={{ fontWeight: 700 }}>
                    {getPaymentStatusLabel(latestPayment.status)} ({latestPayment.method.toUpperCase()} — ₹
                    {latestPayment.amount.toFixed(2)})
                  </div>
                  {latestPayment.status === 'cash_pending' && (
                    <div style={{ fontSize: '0.88rem', marginTop: 4 }}>{t.payCashWaiting}</div>
                  )}
                  {latestPayment.status === 'pending' && (
                    <div style={{ fontSize: '0.88rem', marginTop: 4 }}>{t.payPendingBanner}</div>
                  )}
                  {latestPayment.status === 'failed' && (
                    <div style={{ fontSize: '0.88rem', marginTop: 4 }}>{t.payFailedBanner}</div>
                  )}
                </div>
              )}

              {/* Payment Controls when open */}
              {bill.status === 'open' && bill.totalAmount > 0 && (
                <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>{t.paySectionTitle}</h3>

                  {billData?.upiUri || billData?.upiQrImageUrl ? (
                    <>
                      {billData.upiUri && (
                        <>
                          <a href={billData.upiUri} className="btn btn-primary">
                            <CreditCard size={18} />
                            <span>
                              {t.payUpiAppBtn} (₹{bill.totalAmount.toFixed(2)})
                            </span>
                          </a>

                          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {t.payUpiHonestNote}
                          </p>
                        </>
                      )}

                      {billData.upiQrImageUrl && (
                        <div style={{ textAlign: 'center', padding: 12, background: 'var(--bg)', borderRadius: 12, border: '1px solid var(--border)' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>
                            {t.payCounterQrTitle}
                          </div>
                          <img
                            src={resolveAssetUrl(billData.upiQrImageUrl)}
                            alt="Counter UPI QR"
                            style={{ width: 180, height: 180, objectFit: 'contain', margin: '0 auto 6px' }}
                          />
                          {billData.upiId && (
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              {t.payUpiIdLabel}: <strong>{billData.upiId}</strong>
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="field-label" htmlFor="utr-ref">
                          {t.payUtrLabel}
                        </label>
                        <input
                          id="utr-ref"
                          type="text"
                          className="input"
                          value={utrInput}
                          onChange={(e) => setUtrInput(e.target.value)}
                          placeholder={t.payUtrPlaceholder}
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-veg"
                        disabled={paying}
                        onClick={() => void handleInitiatePayment(billData.upiQrImageUrl ? 'qr' : 'upi')}
                      >
                        {t.payConfirmUpiSubmittedBtn}
                      </button>
                    </>
                  ) : (
                    <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                      {t.payNotConfiguredNote}
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={paying}
                    onClick={() => void handleInitiatePayment('cash')}
                  >
                    {t.payCashBtn}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sticky Bottom Cart Bar */}
      {totalCartItems > 0 && activeTab === 'menu' && (
        <div className="bottom-cart-bar">
          <div
            className={`container ${cartPulse ? 'animate-pop' : ''}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontWeight: 800 }}>
                {totalCartItems} {t.itemsCountLabel} • ₹{estimatedSubtotal.toFixed(0)}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.cartTaxNote}</div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setCartOpen(true)}>
              <ShoppingBag size={18} />
              <span>{t.viewCartBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart Drawer Modal */}
      <ModalDialog
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title={t.cartTitle}
        variant="bottom-drawer"
      >
        {cartEntries.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 20 }}>
            <p style={{ fontWeight: 700 }}>{t.cartEmpty}</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t.cartEmptyHint}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {cartEntries.map(({ item, quantity }) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <VegEmblem />
                    <strong style={{ fontSize: '0.95rem' }}>
                      {pickText(item.nameMr, item.nameEn)}
                    </strong>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    ₹{item.price} × {quantity} = ₹{(item.price * quantity).toFixed(0)}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: 38, minHeight: 38 }}
                    onClick={() => adjustCart(item, -1)}
                    aria-label="Decrease"
                  >
                    <Minus size={15} />
                  </button>
                  <strong style={{ minWidth: 22, textAlign: 'center' }}>{quantity}</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: 38, minHeight: 38 }}
                    onClick={() => adjustCart(item, 1)}
                    aria-label="Increase"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            ))}

            <div>
              <div className="field-label">{t.cartQuickChipsLabel}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {QUICK_INSTRUCTION_CHIPS.map((chip) => {
                  const active = selectedChips.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      className={`category-chip ${active ? 'active' : ''}`}
                      onClick={() => toggleQuickChip(chip.id)}
                    >
                      {lang === 'mr' ? chip.mr : chip.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="cart-custom-note">
                {t.cartCustomNoteLabel}
              </label>
              <textarea
                id="cart-custom-note"
                className="textarea"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder={t.cartCustomNotePlaceholder}
                maxLength={300}
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 8,
                borderTop: '2px solid var(--border)',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>
                  {t.cartEstimatedSubtotal}: ₹{estimatedSubtotal.toFixed(0)}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t.cartTaxNote}</div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={placingOrder}
              onClick={() => void handlePlaceOrder()}
            >
              <Sparkles size={18} />
              <span>{placingOrder ? t.cartPlacing : t.cartPlaceOrder}</span>
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Dish 3D / Detail Modal */}
      <ModalDialog
        open={Boolean(detailDish)}
        onClose={() => setDetailDish(null)}
        title={detailDish ? pickText(detailDish.nameMr, detailDish.nameEn) : ''}
      >
        {detailDish && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <DishPreviewBox
              kind={inferDishKind(detailDish)}
              label={pickText(detailDish.nameMr, detailDish.nameEn)}
              modelGlbUrl={detailDish.modelGlbUrl ? resolveAssetUrl(detailDish.modelGlbUrl) : undefined}
              height={230}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <PureVegPill />
              <strong style={{ fontSize: '1.2rem', color: 'var(--primary-hover)' }}>
                ₹{detailDish.price}
              </strong>
            </div>
            {(detailDish.descriptionMr || detailDish.descriptionEn) && (
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                {pickText(detailDish.descriptionMr, detailDish.descriptionEn)}
              </p>
            )}
            {detailDish.isAvailable && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  adjustCart(detailDish, 1);
                  setDetailDish(null);
                  showToast(t.cartAddedToast);
                }}
              >
                <Plus size={18} />
                <span>{t.addBtn} — ₹{detailDish.price}</span>
              </button>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
