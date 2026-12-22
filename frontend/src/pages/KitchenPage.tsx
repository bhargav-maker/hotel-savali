import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  ChefHat,
  Check,
  Clock,
  LogOut,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  KitchenOrderView,
  OrderStatus,
  StaffAuthUser,
  WaiterRequestRecord,
} from '@savali/shared';
import { ApiClientError, api, buildApiUrl } from '../lib/api';
import { useI18n } from '../lib/i18n';
import {
  STORAGE_KEYS,
  readSessionJson,
  removeSessionKey,
  writeSessionJson,
} from '../lib/storage';
import { LanguageToggle } from '../components/common/LanguageToggle';

function playKitchenChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restriction errors
  }
}

function formatAgeMinutes(iso: string, nowMs: number): string {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return '<1m';
  return `${diffMin}m`;
}

export function KitchenPage() {
  const { lang, pickText, getOrderStatusLabel, getWaiterRequestLabel } = useI18n();
  const [token, setToken] = useState<string | null>(() =>
    readSessionJson<string>(STORAGE_KEYS.kitchenToken),
  );
  const [user, setUser] = useState<StaffAuthUser | null>(() =>
    readSessionJson<StaffAuthUser>(STORAGE_KEYS.kitchenUser),
  );

  const [pin, setPin] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [orders, setOrders] = useState<KitchenOrderView[]>([]);
  const [waiterRequests, setWaiterRequests] = useState<WaiterRequestRecord[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  // Age clock
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const logout = useCallback(() => {
    removeSessionKey(STORAGE_KEYS.kitchenToken);
    removeSessionKey(STORAGE_KEYS.kitchenUser);
    setToken(null);
    setUser(null);
    setOrders([]);
    setWaiterRequests([]);
  }, []);

  const fetchKitchenBoard = useCallback(async () => {
    if (!token) return;
    try {
      const [ordRes, reqRes] = await Promise.all([
        api.getKitchenOrders(token),
        api.getKitchenWaiterRequests(token),
      ]);
      setOrders(ordRes.orders);
      setWaiterRequests(reqRes.requests);
      setErrorMsg(null);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        logout();
      } else if (err instanceof ApiClientError) {
        setErrorMsg(err.localized(lang));
      }
    }
  }, [token, lang, logout]);

  useEffect(() => {
    if (!token) return;
    void fetchKitchenBoard();

    const url = buildApiUrl(`/api/kitchen/events?token=${encodeURIComponent(token)}`);
    const es = new EventSource(url);

    const onCreated = () => {
      if (soundRef.current) playKitchenChime();
      void fetchKitchenBoard();
    };
    const onUpdated = () => {
      void fetchKitchenBoard();
    };

    es.addEventListener('order:created', onCreated);
    es.addEventListener('order:updated', onUpdated);
    es.addEventListener('waiter_request:created', onCreated);
    es.addEventListener('waiter_request:updated', onUpdated);

    const pollId = window.setInterval(() => {
      void fetchKitchenBoard();
    }, 15000);

    return () => {
      es.close();
      window.clearInterval(pollId);
    };
  }, [token, fetchKitchenBoard]);

  const handlePinSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (pin.length !== 4) return;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await api.loginKitchen(pin);
      writeSessionJson(STORAGE_KEYS.kitchenToken, res.token);
      writeSessionJson(STORAGE_KEYS.kitchenUser, res.user);
      setToken(res.token);
      setUser(res.user);
      setPin('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLoginError(err.localized(lang));
      } else {
        setLoginError(lang === 'mr' ? 'लॉगिन अयशस्वी झाले.' : 'Login failed.');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status === 'new' || o.status === 'accepted' || o.status === 'preparing' || o.status === 'ready',
      ),
    [orders],
  );

  const pendingRequests = useMemo(
    () => waiterRequests.filter((r) => r.status === 'pending'),
    [waiterRequests],
  );

  const updateStatus = async (orderId: string, nextStatus: OrderStatus) => {
    if (!token) return;
    setBusyId(orderId);
    try {
      await api.updateKitchenOrderStatus(token, orderId, nextStatus);
      await fetchKitchenBoard();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(err.localized(lang));
    } finally {
      setBusyId(null);
    }
  };

  const markHandled = async (requestId: string) => {
    if (!token) return;
    setBusyId(requestId);
    try {
      await api.handleKitchenWaiterRequest(token, requestId);
      await fetchKitchenBoard();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(err.localized(lang));
    } finally {
      setBusyId(null);
    }
  };

  // PIN Login Screen
  if (!token) {
    return (
      <div className="kds-shell" style={{ display: 'grid', placeItems: 'center', padding: 16 }}>
        <div className="kds-card" style={{ width: '100%', maxWidth: 380, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              ← {lang === 'mr' ? 'वेबसाइट' : 'Home'}
            </Link>
            <LanguageToggle compact />
          </div>

          <div style={{ textAlign: 'center', marginBottom: 18 }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 56, height: 56, borderRadius: 16, background: '#c84b12', color: '#fff', marginBottom: 10 }}>
              <ChefHat size={28} />
            </div>
            <h1 style={{ margin: '0 0 4px', fontSize: '1.35rem', fontWeight: 800 }}>
              {lang === 'mr' ? 'हॉटेल सावली — किचन स्क्रीन' : 'Hotel Savali — Kitchen Display'}
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.88rem' }}>
              {lang === 'mr' ? '४-अंकी किचन पिन प्रविष्ट करा' : 'Enter 4-digit Kitchen PIN'}
            </p>
          </div>

          <form onSubmit={handlePinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              aria-label="Kitchen PIN"
              style={{
                width: '100%',
                minHeight: 52,
                textAlign: 'center',
                fontSize: '1.6rem',
                letterSpacing: '0.45em',
                borderRadius: 12,
                border: '1px solid #334155',
                background: '#0f172a',
                color: '#ffffff',
              }}
              autoFocus
            />

            {/* Touch-friendly numeric keypad */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'C') setPin('');
                    else if (key === '⌫') setPin((p) => p.slice(0, -1));
                    else if (pin.length < 4) setPin((p) => p + key);
                  }}
                  style={{
                    minHeight: 48,
                    borderRadius: 12,
                    border: '1px solid #334155',
                    background: '#262f3d',
                    color: '#f8fafc',
                    fontSize: '1.15rem',
                    fontWeight: 700,
                  }}
                >
                  {key}
                </button>
              ))}
            </div>

            {loginError && (
              <div style={{ background: '#7f1d1d', color: '#fecaca', padding: '8px 12px', borderRadius: 10, fontSize: '0.88rem', textAlign: 'center' }}>
                {loginError}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loginLoading || pin.length !== 4}
            >
              {loginLoading
                ? lang === 'mr'
                  ? 'तपासत आहे...'
                  : 'Signing in...'
                : lang === 'mr'
                  ? 'किचन सुरू करा'
                  : 'Open Kitchen Board'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="kds-shell">
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          background: '#1a2029',
          borderBottom: '1px solid #303947',
          padding: '12px 16px',
        }}
      >
        <div
          className="container"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ChefHat size={26} color="#fb923c" />
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>
                {lang === 'mr' ? 'हॉटेल सावली — किचन' : 'Hotel Savali — Kitchen'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                {user?.name || 'Kitchen'} • {activeOrders.length}{' '}
                {lang === 'mr' ? 'सक्रिय ऑर्डर्स' : 'Active Orders'} • {pendingRequests.length}{' '}
                {lang === 'mr' ? 'विनंत्या' : 'Requests'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ background: '#262f3d', borderColor: '#3b4657', color: '#fff' }}
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <LanguageToggle compact />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ background: '#262f3d', borderColor: '#3b4657', color: '#fff' }}
              onClick={logout}
            >
              <LogOut size={16} />
              <span>{lang === 'mr' ? 'बाहेर पडा' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container" style={{ padding: '18px 16px 36px' }}>
        {errorMsg && (
          <div
            role="alert"
            style={{
              background: '#7f1d1d',
              color: '#fecaca',
              padding: '10px 14px',
              borderRadius: 12,
              marginBottom: 14,
            }}
          >
            {errorMsg}
          </div>
        )}

        <div className="kitchen-board">
          {/* Active Orders Column */}
          <section>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              {lang === 'mr' ? 'सक्रिय किचन ऑर्डर्स' : 'Active Kitchen Orders'} ({activeOrders.length})
            </h2>

            {activeOrders.length === 0 ? (
              <div className="kds-card" style={{ padding: 28, textAlign: 'center', color: '#94a3b8' }}>
                {lang === 'mr' ? 'सध्या कोणतीही सक्रिय ऑर्डर नाही.' : 'No active orders right now.'}
              </div>
            ) : (
              <div className="kitchen-orders-grid">
                {activeOrders.map((order) => {
                  const ageStr = formatAgeMinutes(order.createdAt, nowMs);
                  const isBusy = busyId === order.id;
                  return (
                    <article
                      key={order.id}
                      className="kds-card"
                      style={{
                        padding: 16,
                        borderLeft: `6px solid ${
                          order.status === 'new'
                            ? '#f59e0b'
                            : order.status === 'accepted'
                              ? '#38bdf8'
                              : order.status === 'preparing'
                                ? '#fb923c'
                                : '#22c55e'
                        }`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            background: '#fb923c',
                            color: '#14171c',
                            fontWeight: 900,
                            fontSize: '1.05rem',
                            padding: '6px 12px',
                            borderRadius: 10,
                          }}
                        >
                          {order.tableLabel} ({order.tableCode})
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#cbd5e1', fontWeight: 700 }}>
                          <Clock size={15} />
                          <span>{ageStr}</span>
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#94a3b8' }}>
                        <span>{order.orderNumber}</span>
                        <span style={{ fontWeight: 800, color: '#f8fafc' }}>
                          {getOrderStatusLabel(order.status)}
                        </span>
                      </div>

                      <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 8,
                              background: '#262f3d',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                              <span style={{ color: '#fbbf24', marginRight: 8 }}>{item.quantity}×</span>
                              {pickText(item.itemNameMr, item.itemNameEn)}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                              {lang === 'mr' ? item.itemNameEn : item.itemNameMr}
                            </div>
                            {item.notes && (
                              <div style={{ fontSize: '0.82rem', color: '#fde047', fontWeight: 700 }}>
                                ★ {item.notes}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>

                      {order.notes && (
                        <div
                          style={{
                            background: '#422006',
                            border: '1px solid #f59e0b',
                            color: '#fef08a',
                            padding: '8px 12px',
                            borderRadius: 10,
                            fontWeight: 700,
                            fontSize: '0.9rem',
                          }}
                        >
                          {lang === 'mr' ? 'खास सूचना:' : 'Instructions:'} {order.notes}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
                        {order.status === 'new' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-veg"
                              style={{ flex: 1 }}
                              disabled={isBusy}
                              onClick={() => void updateStatus(order.id, 'accepted')}
                            >
                              <Check size={16} />
                              <span>{lang === 'mr' ? 'स्वीकारा' : 'Accept'}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={isBusy}
                              onClick={() => void updateStatus(order.id, 'rejected')}
                            >
                              <XCircle size={16} />
                              <span>{lang === 'mr' ? 'नाकारा' : 'Reject'}</span>
                            </button>
                          </>
                        )}
                        {order.status === 'accepted' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ flex: 1 }}
                            disabled={isBusy}
                            onClick={() => void updateStatus(order.id, 'preparing')}
                          >
                            {lang === 'mr' ? 'तयार करणे सुरू करा' : 'Start Preparing'}
                          </button>
                        )}
                        {order.status === 'preparing' && (
                          <button
                            type="button"
                            className="btn btn-veg"
                            style={{ flex: 1 }}
                            disabled={isBusy}
                            onClick={() => void updateStatus(order.id, 'ready')}
                          >
                            {lang === 'mr' ? 'तयार झाले (Ready)' : 'Mark Ready'}
                          </button>
                        )}
                        {order.status === 'ready' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ flex: 1 }}
                            disabled={isBusy}
                            onClick={() => void updateStatus(order.id, 'served')}
                          >
                            {lang === 'mr' ? 'सर्व्ह केले (Served)' : 'Mark Served'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Waiter / Bill Requests Column */}
          <section>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              {lang === 'mr' ? 'वेटर व बिल विनंत्या' : 'Waiter & Bill Requests'} ({pendingRequests.length})
            </h2>

            {pendingRequests.length === 0 ? (
              <div className="kds-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>
                {lang === 'mr' ? 'कोणतीही प्रलंबित विनंती नाही.' : 'No pending table requests.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="kds-card"
                    style={{ padding: 14, borderLeft: '5px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="pill pill-gold">
                        <Bell size={14} />
                        <span>{req.tableLabel || req.tableCode || 'Table'}</span>
                      </span>
                      <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                        {formatAgeMinutes(req.createdAt, nowMs)}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                      {getWaiterRequestLabel(req.type)}
                    </div>
                    {req.note && (
                      <div style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>{req.note}</div>
                    )}
                    <button
                      type="button"
                      className="btn btn-veg btn-sm"
                      disabled={busyId === req.id}
                      onClick={() => void markHandled(req.id)}
                    >
                      <Check size={16} />
                      <span>{lang === 'mr' ? 'पूर्ण झाले' : 'Mark Handled'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
