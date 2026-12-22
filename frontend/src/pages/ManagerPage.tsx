import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  Download,
  Edit3,
  LogOut,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Upload,
  Utensils,
  XCircle,
} from 'lucide-react';
import {
  ORDER_TRANSITIONS,
  type AnalyticsSummary,
  type BillWithPayments,
  type CategoryRecord,
  type CategoryWithItems,
  type GpsMode,
  type MenuItemRecord,
  type OrderStatus,
  type OrderWithItems,
  type RestaurantSettings,
  type StaffAuthUser,
  type TableWithActiveQr,
  type WaiterRequestRecord,
} from '@savali/shared';
import { ApiClientError, api, buildApiUrl, resolveAssetUrl } from '../lib/api';
import { useI18n } from '../lib/i18n';
import {
  STORAGE_KEYS,
  readSessionJson,
  removeSessionKey,
  writeSessionJson,
} from '../lib/storage';
import { LanguageToggle } from '../components/common/LanguageToggle';
import { ModalDialog } from '../components/common/ModalDialog';
import { VegEmblem } from '../components/common/VegBadge';

type ManagerTab = 'overview' | 'orders' | 'menu' | 'tables' | 'settings';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

async function fileToBase64Upload(file: File): Promise<{
  filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}> {
  const mimeType =
    file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] || '' : result;
      resolve({ filename: file.name, mimeType, dataBase64: base64 });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function ManagerPage() {
  const { lang, pickText, getOrderStatusLabel, getPaymentStatusLabel, getBillStatusLabel, getWaiterRequestLabel } =
    useI18n();

  const [token, setToken] = useState<string | null>(() =>
    readSessionJson<string>(STORAGE_KEYS.managerToken),
  );
  const [user, setUser] = useState<StaffAuthUser | null>(() =>
    readSessionJson<StaffAuthUser>(STORAGE_KEYS.managerUser),
  );

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const googleClientId = (import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID || '').trim();

  // Dashboard state
  const [activeTab, setActiveTab] = useState<ManagerTab>('overview');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [waiterRequests, setWaiterRequests] = useState<WaiterRequestRecord[]>([]);
  const [bills, setBills] = useState<BillWithPayments[]>([]);
  const [discountDrafts, setDiscountDrafts] = useState<Record<string, string>>({});
  const [cashReceivedDrafts, setCashReceivedDrafts] = useState<Record<string, string>>({});

  const [categories, setCategories] = useState<CategoryWithItems[]>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);

  const [tables, setTables] = useState<TableWithActiveQr[]>([]);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Modals
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRecord | null>(null);
  const [catForm, setCatForm] = useState({
    nameMr: '',
    nameEn: '',
    descriptionMr: '',
    descriptionEn: '',
    isActive: true,
  });

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemRecord | null>(null);
  const [itemForm, setItemForm] = useState({
    categoryId: '',
    nameMr: '',
    nameEn: '',
    descriptionMr: '',
    descriptionEn: '',
    price: '0',
    imageUrl: '',
    modelGlbUrl: '',
    isAvailable: true,
    needsPriceReview: false,
  });
  const [uploadingImage, setUploadingImage] = useState(false);

  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<TableWithActiveQr | null>(null);
  const [tableForm, setTableForm] = useState({
    tableNumber: '16',
    label: 'Table 16',
    capacity: '4',
    waiterPin: '',
    isActive: true,
  });

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const logout = useCallback(() => {
    removeSessionKey(STORAGE_KEYS.managerToken);
    removeSessionKey(STORAGE_KEYS.managerUser);
    setToken(null);
    setUser(null);
  }, []);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiClientError) {
        if (err.status === 401 || err.status === 403) {
          logout();
        }
        setBannerError(err.localized(lang));
        return;
      }
      setBannerError(lang === 'mr' ? 'अपेक्षित त्रुटी आली.' : 'Unexpected error occurred.');
    },
    [lang, logout],
  );

  // Google Sign-In button initialization when configured
  useEffect(() => {
    if (token || !googleClientId) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          setLoginError(null);
          setLoginLoading(true);
          try {
            const res = await api.loginManagerGoogle(response.credential);
            writeSessionJson(STORAGE_KEYS.managerToken, res.token);
            writeSessionJson(STORAGE_KEYS.managerUser, res.user);
            setToken(res.token);
            setUser(res.user);
          } catch (err) {
            if (err instanceof ApiClientError) setLoginError(err.localized(lang));
          } finally {
            setLoginLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
      });
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
  }, [token, googleClientId, lang]);

  const fetchAllManagerData = useCallback(async () => {
    if (!token) return;
    try {
      const [anRes, ordRes, reqRes, billRes, menuRes, tblRes, setRes] = await Promise.all([
        api.getManagerAnalytics(token),
        api.getManagerOrders(token),
        api.getManagerWaiterRequests(token),
        api.getManagerBills(token),
        api.getManagerMenu(token),
        api.getManagerTables(token),
        api.getManagerSettings(token),
      ]);
      setAnalytics(anRes);
      setOrders(ordRes.orders);
      setWaiterRequests(reqRes.requests);
      setBills(billRes.bills);
      setCategories(menuRes.categories);
      setTables(tblRes.tables);
      setSettings(setRes.settings);
      setBannerError(null);
    } catch (err) {
      handleApiError(err);
    }
  }, [token, handleApiError]);

  const refreshLiveFeeds = useCallback(async () => {
    if (!token) return;
    try {
      const [anRes, ordRes, reqRes, billRes] = await Promise.all([
        api.getManagerAnalytics(token),
        api.getManagerOrders(token),
        api.getManagerWaiterRequests(token),
        api.getManagerBills(token),
      ]);
      setAnalytics(anRes);
      setOrders(ordRes.orders);
      setWaiterRequests(reqRes.requests);
      setBills(billRes.bills);
    } catch (err) {
      handleApiError(err);
    }
  }, [token, handleApiError]);

  useEffect(() => {
    if (!token) return;
    void fetchAllManagerData();

    const url = buildApiUrl(`/api/manager/events?token=${encodeURIComponent(token)}`);
    const es = new EventSource(url);
    const onLiveEvent = () => {
      void refreshLiveFeeds();
    };

    es.addEventListener('order:created', onLiveEvent);
    es.addEventListener('order:updated', onLiveEvent);
    es.addEventListener('waiter_request:created', onLiveEvent);
    es.addEventListener('waiter_request:updated', onLiveEvent);
    es.addEventListener('bill:updated', onLiveEvent);
    es.addEventListener('payment:updated', onLiveEvent);

    const pollId = window.setInterval(() => {
      void refreshLiveFeeds();
    }, 15000);

    return () => {
      es.close();
      window.clearInterval(pollId);
    };
  }, [token, fetchAllManagerData, refreshLiveFeeds]);

  const handleManagerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await api.loginManager(email.trim(), password);
      writeSessionJson(STORAGE_KEYS.managerToken, res.token);
      writeSessionJson(STORAGE_KEYS.managerUser, res.user);
      setToken(res.token);
      setUser(res.user);
      setPassword('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLoginError(err.localized(lang));
      } else {
        setLoginError(lang === 'mr' ? 'लॉगिन अयशस्वी.' : 'Login failed.');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  // Filtered orders & menu
  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  const filteredMenuCategories = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => {
          if (onlyNeedsReview && !item.needsPriceReview) return false;
          if (!q) return true;
          return (
            item.nameMr.toLowerCase().includes(q) ||
            item.nameEn.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((cat) => (q || onlyNeedsReview ? cat.items.length > 0 : true));
  }, [categories, menuSearch, onlyNeedsReview]);

  const pendingWaiterRequests = useMemo(
    () => waiterRequests.filter((r) => r.status === 'pending'),
    [waiterRequests],
  );

  // Category CRUD handlers
  const openCreateCategory = () => {
    setEditingCat(null);
    setCatForm({ nameMr: '', nameEn: '', descriptionMr: '', descriptionEn: '', isActive: true });
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: CategoryRecord) => {
    setEditingCat(cat);
    setCatForm({
      nameMr: cat.nameMr,
      nameEn: cat.nameEn,
      descriptionMr: cat.descriptionMr,
      descriptionEn: cat.descriptionEn,
      isActive: cat.isActive,
    });
    setCatModalOpen(true);
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      if (editingCat) {
        await api.updateCategory(token, editingCat.id, catForm);
      } else {
        await api.createCategory(token, { ...catForm, sortOrder: categories.length + 1 });
      }
      setCatModalOpen(false);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'श्रेणी जतन झाली.' : 'Category saved.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const deleteCategory = async (cat: CategoryRecord) => {
    if (!token) return;
    try {
      await api.deleteCategory(token, cat.id);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'श्रेणी हटवली.' : 'Category deleted.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    if (!token) return;
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    try {
      await api.reorderCategories(
        token,
        copy.map((c) => c.id),
      );
      await fetchAllManagerData();
    } catch (err) {
      handleApiError(err);
    }
  };

  // Menu Item CRUD handlers
  const openCreateItem = (defaultCatId?: string) => {
    setEditingItem(null);
    setItemForm({
      categoryId: defaultCatId || categories[0]?.id || '',
      nameMr: '',
      nameEn: '',
      descriptionMr: '',
      descriptionEn: '',
      price: '100',
      imageUrl: '',
      modelGlbUrl: '',
      isAvailable: true,
      needsPriceReview: false,
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItemRecord) => {
    setEditingItem(item);
    setItemForm({
      categoryId: item.categoryId,
      nameMr: item.nameMr,
      nameEn: item.nameEn,
      descriptionMr: item.descriptionMr,
      descriptionEn: item.descriptionEn,
      price: String(item.price),
      imageUrl: item.imageUrl,
      modelGlbUrl: item.modelGlbUrl,
      isAvailable: item.isAvailable,
      needsPriceReview: item.needsPriceReview,
    });
    setItemModalOpen(true);
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const payload = {
      categoryId: itemForm.categoryId,
      nameMr: itemForm.nameMr,
      nameEn: itemForm.nameEn,
      descriptionMr: itemForm.descriptionMr,
      descriptionEn: itemForm.descriptionEn,
      price: Number(itemForm.price) || 0,
      imageUrl: itemForm.imageUrl,
      modelGlbUrl: itemForm.modelGlbUrl,
      isVeg: true,
      isAvailable: itemForm.isAvailable,
      needsPriceReview: itemForm.needsPriceReview,
    };
    try {
      if (editingItem) {
        await api.updateMenuItem(token, editingItem.id, payload);
      } else {
        await api.createMenuItem(token, payload);
      }
      setItemModalOpen(false);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'पदार्थ जतन झाला.' : 'Menu item saved.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const toggleItemAvailability = async (item: MenuItemRecord) => {
    if (!token) return;
    try {
      await api.updateMenuItem(token, item.id, { isAvailable: !item.isAvailable });
      await fetchAllManagerData();
    } catch (err) {
      handleApiError(err);
    }
  };

  const deleteItem = async (item: MenuItemRecord) => {
    if (!token) return;
    try {
      await api.deleteMenuItem(token, item.id);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'पदार्थ हटवला.' : 'Item deleted.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleItemImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setUploadingImage(true);
    try {
      const encoded = await fileToBase64Upload(file);
      const res = await api.uploadImage(token, encoded);
      setItemForm((prev) => ({ ...prev, imageUrl: res.url }));
      notify(lang === 'mr' ? 'फोटो अपलोड झाला.' : 'Image uploaded.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUpiQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token || !settings) return;
    setUploadingImage(true);
    try {
      const encoded = await fileToBase64Upload(file);
      const res = await api.uploadImage(token, encoded);
      setSettings({ ...settings, upiQrImageUrl: res.url });
      notify(lang === 'mr' ? 'UPI QR फोटो अपलोड झाला.' : 'UPI QR image uploaded.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setUploadingImage(false);
    }
  };

  // Tables & QR handlers
  const openCreateTable = () => {
    const nextNum = tables.reduce((m, t) => Math.max(m, t.tableNumber), 0) + 1;
    setEditingTable(null);
    setTableForm({
      tableNumber: String(nextNum),
      label: `Table ${String(nextNum).padStart(2, '0')}`,
      capacity: '4',
      waiterPin: '',
      isActive: true,
    });
    setTableModalOpen(true);
  };

  const openEditTable = (tbl: TableWithActiveQr) => {
    setEditingTable(tbl);
    setTableForm({
      tableNumber: String(tbl.tableNumber),
      label: tbl.label,
      capacity: String(tbl.capacity),
      waiterPin: tbl.waiterPin,
      isActive: tbl.isActive,
    });
    setTableModalOpen(true);
  };

  const saveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      if (editingTable) {
        await api.updateTable(token, editingTable.id, {
          tableNumber: Number(tableForm.tableNumber),
          label: tableForm.label,
          capacity: Number(tableForm.capacity),
          waiterPin: tableForm.waiterPin || undefined,
          isActive: tableForm.isActive,
        });
      } else {
        await api.createTable(token, {
          tableNumber: Number(tableForm.tableNumber),
          label: tableForm.label,
          capacity: Number(tableForm.capacity),
          waiterPin: tableForm.waiterPin || undefined,
        });
      }
      setTableModalOpen(false);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'टेबल जतन झाले.' : 'Table saved.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const rotateQr = async (tbl: TableWithActiveQr) => {
    if (!token) return;
    const confirmed = window.confirm(
      lang === 'mr'
        ? `${tbl.label} (${tbl.tableCode}) साठी नवीन QR तयार करायचा का? जुना QR लगेच रद्द होईल.`
        : `Rotate QR for ${tbl.label} (${tbl.tableCode})? The previous QR code will be revoked immediately.`,
    );
    if (!confirmed) return;
    try {
      await api.rotateTableQr(token, tbl.id);
      await fetchAllManagerData();
      notify(lang === 'mr' ? 'नवीन QR तयार झाला व जुना रद्द झाला.' : 'QR rotated; old QR revoked.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(lang === 'mr' ? 'लिंक कॉपी केली.' : 'Link copied.');
    } catch {
      notify(text);
    }
  };

  // Manager Login Screen
  if (!token) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div className="card" style={{ width: '100%', maxWidth: 420, padding: 26 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
            <Link to="/" className="btn btn-secondary btn-sm">
              ← {lang === 'mr' ? 'वेबसाइट' : 'Home'}
            </Link>
            <LanguageToggle compact />
          </div>

          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ display: 'inline-grid', placeItems: 'center', width: 56, height: 56, borderRadius: 16, background: 'var(--primary-soft)', color: 'var(--primary)', marginBottom: 10 }}>
              <ShieldCheck size={28} />
            </div>
            <h1 style={{ margin: '0 0 4px', fontSize: '1.35rem', fontWeight: 800 }}>
              {lang === 'mr' ? 'मॅनेजर डॅशबोर्ड लॉगिन' : 'Manager Dashboard Login'}
            </h1>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Hotel Savali Pure Veg Family Restaurant
            </p>
          </div>

          <form onSubmit={handleManagerLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label className="field-label" htmlFor="mgr-email">
                {lang === 'mr' ? 'ईमेल' : 'Email'}
              </label>
              <input
                id="mgr-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="manager@hotelsavali.in"
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="mgr-password">
                {lang === 'mr' ? 'पासवर्ड' : 'Password'}
              </label>
              <input
                id="mgr-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {loginError && (
              <div role="alert" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '10px 12px', borderRadius: 10, fontSize: '0.88rem', fontWeight: 600 }}>
                {loginError}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={loginLoading}>
              {loginLoading
                ? lang === 'mr'
                  ? 'लॉगिन होत आहे...'
                  : 'Signing in...'
                : lang === 'mr'
                  ? 'लॉगिन करा'
                  : 'Sign In'}
            </button>
          </form>

          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)', textAlign: 'center' }}>
            {googleClientId ? (
              <div ref={googleBtnRef} style={{ display: 'flex', justifyContent: 'center' }} />
            ) : (
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {lang === 'mr'
                  ? 'Google साइन-इन सक्षम करण्यासाठी VITE_GOOGLE_OAUTH_CLIENT_ID आणि GOOGLE_OAUTH_CLIENT_ID सेट करा.'
                  : 'Configure VITE_GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_ID to enable Google Sign-In.'}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', paddingBottom: 40 }}>
      <header className="site-header">
        <div className="container" style={{ paddingTop: 10, paddingBottom: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>
                {lang === 'mr' ? 'हॉटेल सावली — मॅनेजर' : 'Hotel Savali — Manager'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {user?.name} ({user?.email})
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <Link to="/kitchen" className="btn btn-secondary btn-sm">
                {lang === 'mr' ? 'किचन' : 'Kitchen'}
              </Link>
              <LanguageToggle compact />
              <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
                <LogOut size={15} />
                <span>{lang === 'mr' ? 'लॉगआउट' : 'Logout'}</span>
              </button>
            </div>
          </div>

          <div className="category-scroll" style={{ marginTop: 10 }}>
            {(
              [
                ['overview', lang === 'mr' ? 'आढावा व विश्लेषणे' : 'Overview & Analytics', BarChart3],
                ['orders', lang === 'mr' ? 'ऑर्डर्स व पेमेंट्स' : 'Orders & Payments', ShoppingBag],
                ['menu', lang === 'mr' ? 'मेनू व श्रेण्या' : 'Menu & Categories', Utensils],
                ['tables', lang === 'mr' ? 'टेबल्स व QR कोड्स' : 'Tables & QR Codes', QrCode],
                ['settings', lang === 'mr' ? 'सेटिंग्ज' : 'Settings', SettingsIcon],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={`category-chip ${activeTab === id ? 'active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {toast && (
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
          {toast}
        </div>
      )}

      <main className="container" style={{ paddingTop: 18 }}>
        {bannerError && (
          <div
            role="alert"
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              padding: '10px 14px',
              borderRadius: 12,
              marginBottom: 14,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>{bannerError}</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setBannerError(null)}>
              ✕
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW & ANALYTICS */}
        {activeTab === 'overview' && analytics && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800 }}>
                {lang === 'mr' ? 'आजचा व्यवसाय आढावा' : 'Operations & Analytics'}
              </h1>
              <button
                type="button"
                className="btn btn-primary"
                disabled={exporting}
                onClick={async () => {
                  if (!token) return;
                  setExporting(true);
                  try {
                    await api.downloadExcelExport(token);
                    notify(lang === 'mr' ? 'Excel फाइल डाउनलोड झाली.' : 'Excel workbook exported.');
                  } catch (err) {
                    handleApiError(err);
                  } finally {
                    setExporting(false);
                  }
                }}
              >
                <Download size={18} />
                <span>{exporting ? '...' : lang === 'mr' ? 'Excel (.xlsx) डाउनलोड करा' : 'Export Excel (.xlsx)'}</span>
              </button>
            </div>

            <div className="kpi-grid">
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {lang === 'mr' ? 'आजची कमाई' : "Today's Revenue"}
                </div>
                <div style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--primary-hover)' }}>
                  ₹{analytics.todayRevenue.toFixed(2)}
                </div>
              </div>
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {lang === 'mr' ? 'एकूण ऑर्डर्स' : 'Total Orders'}
                </div>
                <div style={{ fontSize: '1.6rem', fontWeight: 900 }}>{analytics.orderCount}</div>
              </div>
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {lang === 'mr' ? 'सरासरी बिल (AOV)' : 'Average Order Value'}
                </div>
                <div style={{ fontSize: '1.6rem', fontWeight: 900 }}>
                  ₹{analytics.averageOrderValue.toFixed(2)}
                </div>
              </div>
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {lang === 'mr' ? 'सक्रिय / पूर्ण / रद्द' : 'Active / Served / Cancelled'}
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: 4 }}>
                  {analytics.statusCounts.new +
                    analytics.statusCounts.accepted +
                    analytics.statusCounts.preparing +
                    analytics.statusCounts.ready}{' '}
                  / {analytics.statusCounts.served} /{' '}
                  {analytics.statusCounts.rejected + analytics.statusCounts.cancelled}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
              <div className="card" style={{ padding: 16 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'लोकप्रिय पदार्थ' : 'Popular Dishes'}
                </h2>
                {analytics.popularItems.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No order data yet.</p>
                ) : (
                  analytics.popularItems.slice(0, 8).map((item) => (
                    <div key={item.menuItemId} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px dashed var(--border)', fontSize: '0.9rem' }}>
                      <span>{pickText(item.nameMr, item.nameEn)}</span>
                      <strong>
                        {item.quantity} × (₹{item.revenue.toFixed(0)})
                      </strong>
                    </div>
                  ))
                )}
              </div>

              <div className="card" style={{ padding: 16 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'लोकप्रिय श्रेण्या' : 'Popular Categories'}
                </h2>
                {analytics.popularCategories.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No category data yet.</p>
                ) : (
                  analytics.popularCategories.map((cat) => (
                    <div key={cat.categoryNameEn} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px dashed var(--border)', fontSize: '0.9rem' }}>
                      <span>{pickText(cat.categoryNameMr, cat.categoryNameEn)}</span>
                      <strong>
                        {cat.quantity} (₹{cat.revenue.toFixed(0)})
                      </strong>
                    </div>
                  ))
                )}
              </div>

              <div className="card" style={{ padding: 16 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'गर्दीचे तास (Peak Hours)' : 'Peak Hours'}
                </h2>
                {analytics.peakHours.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No hourly data yet.</p>
                ) : (
                  (() => {
                    const maxOrders = Math.max(1, ...analytics.peakHours.map((h) => h.orders));
                    return analytics.peakHours.map((h) => (
                      <div key={h.hour} style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                          <span>{h.label}</span>
                          <strong>{h.orders} orders (₹{h.revenue.toFixed(0)})</strong>
                        </div>
                        <div style={{ height: 8, background: 'var(--bg-warm)', borderRadius: 999, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.round((h.orders / maxOrders) * 100)}%`,
                              height: '100%',
                              background: 'var(--primary)',
                            }}
                          />
                        </div>
                      </div>
                    ));
                  })()
                )}
              </div>

              <div className="card" style={{ padding: 16 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'टेबल क्रिया व पेमेंट विभाग' : 'Table Activity & Payments'}
                </h2>
                {analytics.paymentBreakdown.map((pb) => (
                  <div key={pb.method} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: '0.9rem' }}>
                    <span className="pill pill-neutral">{pb.method.toUpperCase()} ({pb.count})</span>
                    <strong>₹{pb.amount.toFixed(2)}</strong>
                  </div>
                ))}
                <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '10px 0' }} />
                {analytics.tableActivity.slice(0, 6).map((ta) => (
                  <div key={ta.tableId} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '0.88rem' }}>
                    <span>{ta.label} ({ta.tableCode})</span>
                    <span>{ta.orders} orders • ₹{ta.revenue.toFixed(0)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LIVE ORDERS & PAYMENTS */}
        {activeTab === 'orders' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Waiter Requests */}
            {pendingWaiterRequests.length > 0 && (
              <div className="card" style={{ padding: 16, background: 'var(--gold-soft)' }}>
                <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'प्रलंबित वेटर / बिल विनंत्या' : 'Pending Waiter & Bill Requests'}
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {pendingWaiterRequests.map((wr) => (
                    <div key={wr.id} className="card" style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div>
                        <strong>{wr.tableLabel || wr.tableCode}</strong>
                        <div style={{ fontSize: '0.85rem' }}>{getWaiterRequestLabel(wr.type)}</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-veg btn-sm"
                        onClick={async () => {
                          if (!token) return;
                          try {
                            await api.handleManagerWaiterRequest(token, wr.id);
                            await refreshLiveFeeds();
                          } catch (err) {
                            handleApiError(err);
                          }
                        }}
                      >
                        <Check size={15} />
                        <span>{lang === 'mr' ? 'पूर्ण' : 'Handle'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bills & Cash/UPI Payments Confirmation */}
            <section className="card" style={{ padding: 16 }}>
              <h2 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 800 }}>
                {lang === 'mr' ? 'बिले, सवलत व रोख/UPI पेमेंट पुष्टी' : 'Bills, Discounts & Payment Confirmation'}
              </h2>
              {bills.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No bills yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {bills.map((bill) => {
                    const discountDraft = discountDrafts[bill.id] ?? String(bill.discountAmount);
                    return (
                      <div key={bill.id} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                          <div>
                            <strong>{bill.billNumber}</strong> • {bill.tableLabel} ({bill.tableCode})
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              Subtotal ₹{bill.subtotal.toFixed(2)} | Discount ₹{bill.discountAmount.toFixed(2)} | GST ₹{bill.taxAmount.toFixed(2)} |{' '}
                              <strong>Total ₹{bill.totalAmount.toFixed(2)}</strong>
                            </div>
                          </div>
                          <span className={`pill ${bill.status === 'settled' ? 'pill-veg' : 'pill-gold'}`}>
                            {getBillStatusLabel(bill.status)}
                          </span>
                        </div>

                        {bill.status === 'open' && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                            <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                              {lang === 'mr' ? 'सवलत (₹):' : 'Discount (₹):'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={bill.subtotal}
                              className="input"
                              style={{ width: 110, minHeight: 38 }}
                              value={discountDraft}
                              onChange={(e) =>
                                setDiscountDrafts((prev) => ({ ...prev, [bill.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                if (!token) return;
                                try {
                                  await api.updateManagerBillDiscount(token, bill.id, Number(discountDraft) || 0);
                                  await refreshLiveFeeds();
                                  notify(lang === 'mr' ? 'सवलत लागू झाली.' : 'Discount updated.');
                                } catch (err) {
                                  handleApiError(err);
                                }
                              }}
                            >
                              {lang === 'mr' ? 'सवलत जतन करा' : 'Apply Discount'}
                            </button>
                          </div>
                        )}

                        {bill.payments.map((pmt) => {
                          const receivedStr = cashReceivedDrafts[pmt.id] ?? String(pmt.amount);
                          const receivedNum = Number(receivedStr) || 0;
                          const changeDue = Math.max(0, receivedNum - pmt.amount);
                          const isActionable = pmt.status === 'pending' || pmt.status === 'cash_pending';

                          return (
                            <div
                              key={pmt.id}
                              style={{
                                background: 'var(--bg)',
                                border: '1px solid var(--border)',
                                borderRadius: 10,
                                padding: 10,
                                marginTop: 8,
                              }}
                            >
                              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                                <div style={{ fontSize: '0.88rem' }}>
                                  <strong>{pmt.method.toUpperCase()}</strong> • ₹{pmt.amount.toFixed(2)} •{' '}
                                  <span className="pill pill-neutral">{getPaymentStatusLabel(pmt.status)}</span>
                                  {pmt.utrReference && (
                                    <span style={{ marginLeft: 8, color: 'var(--info)' }}>
                                      UTR: {pmt.utrReference}
                                    </span>
                                  )}
                                  {pmt.status === 'cash_confirmed' && pmt.receivedAmount !== null && (
                                    <span style={{ marginLeft: 8 }}>
                                      Received ₹{pmt.receivedAmount.toFixed(2)} • Change ₹{pmt.changeReturned.toFixed(2)}
                                    </span>
                                  )}
                                </div>

                                {isActionable && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                                    {pmt.method === 'cash' ? (
                                      <>
                                        <input
                                          type="number"
                                          min={pmt.amount}
                                          step="1"
                                          className="input"
                                          style={{ width: 120, minHeight: 38 }}
                                          value={receivedStr}
                                          onChange={(e) =>
                                            setCashReceivedDrafts((prev) => ({
                                              ...prev,
                                              [pmt.id]: e.target.value,
                                            }))
                                          }
                                          aria-label="Cash received"
                                        />
                                        <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                                          {lang === 'mr' ? 'सुट्टे परत:' : 'Change:'} ₹{changeDue.toFixed(2)}
                                        </span>
                                        <button
                                          type="button"
                                          className="btn btn-veg btn-sm"
                                          disabled={receivedNum < pmt.amount}
                                          onClick={async () => {
                                            if (!token) return;
                                            try {
                                              await api.confirmManagerPayment(token, pmt.id, {
                                                status: 'cash_confirmed',
                                                receivedAmount: receivedNum,
                                              });
                                              await refreshLiveFeeds();
                                              notify(lang === 'mr' ? 'रोख पेमेंट पुष्टी झाली.' : 'Cash confirmed.');
                                            } catch (err) {
                                              handleApiError(err);
                                            }
                                          }}
                                        >
                                          <Check size={15} />
                                          <span>{lang === 'mr' ? 'रोख पुष्टी करा' : 'Confirm Cash'}</span>
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-veg btn-sm"
                                        onClick={async () => {
                                          if (!token) return;
                                          try {
                                            await api.confirmManagerPayment(token, pmt.id, {
                                              status: 'paid',
                                            });
                                            await refreshLiveFeeds();
                                            notify(lang === 'mr' ? 'UPI पेमेंट पुष्टी झाली.' : 'UPI payment confirmed.');
                                          } catch (err) {
                                            handleApiError(err);
                                          }
                                        }}
                                      >
                                        <Check size={15} />
                                        <span>{lang === 'mr' ? 'पेमेंट पूर्ण करा' : 'Confirm Paid'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      onClick={async () => {
                                        if (!token) return;
                                        try {
                                          await api.confirmManagerPayment(token, pmt.id, {
                                            status: 'failed',
                                          });
                                          await refreshLiveFeeds();
                                        } catch (err) {
                                          handleApiError(err);
                                        }
                                      }}
                                    >
                                      <XCircle size={15} />
                                      <span>{lang === 'mr' ? 'अयशस्वी' : 'Mark Failed'}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Live Order Feed */}
            <section className="card" style={{ padding: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  {lang === 'mr' ? 'लाईव्ह ऑर्डर्स' : 'Live Orders'} ({filteredOrders.length})
                </h2>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: 160 }}
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                >
                  <option value="all">{lang === 'mr' ? 'सर्व स्थिती' : 'All Statuses'}</option>
                  {(['new', 'accepted', 'preparing', 'ready', 'served', 'rejected', 'cancelled'] as OrderStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {getOrderStatusLabel(st)}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredOrders.map((ord) => {
                  const nextStates = ORDER_TRANSITIONS[ord.status];
                  return (
                    <div key={ord.id} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                        <div>
                          <strong>{ord.orderNumber}</strong> • {ord.tableLabel} ({ord.tableCode})
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <strong>₹{ord.totalAmount.toFixed(2)}</strong>
                          <span className="pill pill-primary">{getOrderStatusLabel(ord.status)}</span>
                        </div>
                      </div>
                      <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                        {ord.items.map((i) => `${i.quantity}× ${pickText(i.itemNameMr, i.itemNameEn)}`).join(', ')}
                      </div>
                      {nextStates.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {nextStates.map((ns) => (
                            <button
                              key={ns}
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                if (!token) return;
                                try {
                                  await api.updateManagerOrderStatus(token, ord.id, ns);
                                  await refreshLiveFeeds();
                                } catch (err) {
                                  handleApiError(err);
                                }
                              }}
                            >
                              → {getOrderStatusLabel(ns)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: MENU & CATEGORIES */}
        {activeTab === 'menu' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <input
                  type="search"
                  className="input"
                  style={{ width: 250 }}
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder={lang === 'mr' ? 'पदार्थ शोधा...' : 'Search menu items...'}
                />
                <button
                  type="button"
                  className={`category-chip ${onlyNeedsReview ? 'active' : ''}`}
                  onClick={() => setOnlyNeedsReview((v) => !v)}
                >
                  {lang === 'mr' ? 'किंमत पुनरावलोकन (Ice Cream)' : 'Needs Price Review'}
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateCategory}>
                  <Plus size={16} />
                  <span>{lang === 'mr' ? 'नवीन श्रेणी' : 'Add Category'}</span>
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreateItem()}>
                  <Plus size={16} />
                  <span>{lang === 'mr' ? 'नवीन पदार्थ' : 'Add Dish'}</span>
                </button>
              </div>
            </div>

            {filteredMenuCategories.map((cat) => {
              const isMenuFiltered = Boolean(menuSearch.trim() || onlyNeedsReview);
              const trueIdx = categories.findIndex((c) => c.id === cat.id);
              return (
                <div key={cat.id} className="card" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <div>
                      <h3 style={{ margin: 0, fontWeight: 800 }}>
                        {cat.nameMr} / {cat.nameEn}
                      </h3>
                      <span className={`pill ${cat.isActive ? 'pill-veg' : 'pill-danger'}`}>
                        {cat.isActive ? 'Active' : 'Hidden'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={isMenuFiltered || trueIdx <= 0}
                        onClick={() => void moveCategory(trueIdx, -1)}
                        aria-label="Move category up"
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={isMenuFiltered || trueIdx === -1 || trueIdx >= categories.length - 1}
                        onClick={() => void moveCategory(trueIdx, 1)}
                        aria-label="Move category down"
                      >
                        <ArrowDown size={16} />
                      </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditCategory(cat)}>
                      <Edit3 size={15} />
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCreateItem(cat.id)}>
                      <Plus size={15} />
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void deleteCategory(cat)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Dish (MR / EN)</th>
                        <th>Price</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cat.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <VegEmblem />
                              <div>
                                <strong>{item.nameMr}</strong>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                  {item.nameEn}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <strong>₹{item.price}</strong>
                            {item.needsPriceReview && (
                              <div>
                                <span className="pill pill-gold" style={{ fontSize: '0.7rem' }}>
                                  Needs Price Review
                                </span>
                              </div>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`pill ${item.isAvailable ? 'pill-veg' : 'pill-danger'}`}
                              style={{ border: 0, cursor: 'pointer' }}
                              onClick={() => void toggleItemAvailability(item)}
                            >
                              {item.isAvailable ? 'Available' : 'Unavailable'}
                            </button>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditItem(item)}
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => void deleteItem(item)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: TABLES & QR CODES */}
        {activeTab === 'tables' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
                {lang === 'mr' ? 'टेबल्स आणि QR व्यवस्थापन' : 'Tables & QR Codes'} ({tables.length})
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Link to="/manager/print-qr" className="btn btn-secondary btn-sm">
                  <Printer size={16} />
                  <span>{lang === 'mr' ? 'प्रिंट QR शीट उघडा' : 'Open Printable QR Sheet'}</span>
                </Link>
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreateTable}>
                  <Plus size={16} />
                  <span>{lang === 'mr' ? 'नवीन टेबल जोडा' : 'Add Table'}</span>
                </button>
              </div>
            </div>

            <div className="card table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Label</th>
                    <th>Capacity</th>
                    <th>Waiter PIN</th>
                    <th>QR Version</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((tbl) => (
                    <tr key={tbl.id}>
                      <td>
                        <strong>{tbl.tableCode}</strong>
                      </td>
                      <td>{tbl.label}</td>
                      <td>{tbl.capacity}</td>
                      <td>
                        <code>{tbl.waiterPin}</code>
                      </td>
                      <td>v{tbl.activeQr?.version ?? 0}</td>
                      <td>
                        <span className={`pill ${tbl.isActive ? 'pill-veg' : 'pill-danger'}`}>
                          {tbl.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditTable(tbl)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => void rotateQr(tbl)}
                            title="Rotate QR (Revokes old QR)"
                          >
                            <RefreshCw size={14} />
                            <span>Rotate QR</span>
                          </button>
                          {tbl.scanUrl && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void copyText(tbl.scanUrl || '')}
                              title="Copy customer scan URL"
                            >
                              <Copy size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: SETTINGS */}
        {activeTab === 'settings' && settings && (
          <form
            className="card"
            style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!token) return;
              setSavingSettings(true);
              try {
                const res = await api.updateManagerSettings(token, {
                  nameMr: settings.nameMr,
                  nameEn: settings.nameEn,
                  taglineMr: settings.taglineMr,
                  taglineEn: settings.taglineEn,
                  address: settings.address,
                  plusCode: settings.plusCode,
                  phone: settings.phone,
                  openingHours: settings.openingHours,
                  latitude: Number(settings.latitude),
                  longitude: Number(settings.longitude),
                  geofenceRadiusMeters: Number(settings.geofenceRadiusMeters),
                  gpsMode: settings.gpsMode,
                  gstPercent: Number(settings.gstPercent),
                  upiId: settings.upiId,
                  upiName: settings.upiName,
                  upiQrImageUrl: settings.upiQrImageUrl,
                  turnstileEnabled: settings.turnstileEnabled,
                  aboutMr: settings.aboutMr,
                  aboutEn: settings.aboutEn,
                });
                setSettings(res.settings);
                notify(lang === 'mr' ? 'सेटिंग्ज जतन झाल्या.' : 'Settings saved.');
              } catch (err) {
                handleApiError(err);
              } finally {
                setSavingSettings(false);
              }
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
              {lang === 'mr' ? 'रेस्टॉरंट, जिओफेन्स आणि पेमेंट सेटिंग्ज' : 'Restaurant, Geofence & Payment Settings'}
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <div>
                <label className="field-label">Latitude</label>
                <input
                  type="number"
                  step="any"
                  className="input"
                  value={settings.latitude}
                  onChange={(e) => setSettings({ ...settings, latitude: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="field-label">Longitude</label>
                <input
                  type="number"
                  step="any"
                  className="input"
                  value={settings.longitude}
                  onChange={(e) => setSettings({ ...settings, longitude: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="field-label">Geofence Radius (meters)</label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  className="input"
                  value={settings.geofenceRadiusMeters}
                  onChange={(e) =>
                    setSettings({ ...settings, geofenceRadiusMeters: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="field-label">GPS Verification Mode</label>
                <select
                  className="select"
                  value={settings.gpsMode}
                  onChange={(e) =>
                    setSettings({ ...settings, gpsMode: e.target.value as GpsMode })
                  }
                >
                  <option value="geofence_or_pin">geofence_or_pin (Recommended)</option>
                  <option value="geofence">geofence (Strict GPS)</option>
                  <option value="pin_only">pin_only (4-digit Waiter PIN)</option>
                  <option value="disabled_for_testing">disabled_for_testing</option>
                </select>
              </div>
              <div>
                <label className="field-label">GST Percent (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  className="input"
                  value={settings.gstPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, gstPercent: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="field-label">Merchant UPI ID</label>
                <input
                  type="text"
                  className="input"
                  value={settings.upiId}
                  onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                  placeholder="hotelsavali@upi"
                />
              </div>
              <div>
                <label className="field-label">Merchant UPI Display Name</label>
                <input
                  type="text"
                  className="input"
                  value={settings.upiName}
                  onChange={(e) => setSettings({ ...settings, upiName: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Counter UPI QR Image URL</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    className="input"
                    value={settings.upiQrImageUrl}
                    onChange={(e) => setSettings({ ...settings, upiQrImageUrl: e.target.value })}
                    placeholder="/uploads/..."
                  />
                  <label className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }}>
                    <Upload size={15} />
                    <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleUpiQrUpload} />
                  </label>
                </div>
              </div>
              <div>
                <label className="field-label">Phone</label>
                <input
                  type="text"
                  className="input"
                  value={settings.phone}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Opening Hours</label>
                <input
                  type="text"
                  className="input"
                  value={settings.openingHours}
                  onChange={(e) => setSettings({ ...settings, openingHours: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="field-label">Address</label>
              <input
                type="text"
                className="input"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
              <div>
                <label className="field-label">About (Marathi)</label>
                <textarea
                  className="textarea"
                  value={settings.aboutMr}
                  onChange={(e) => setSettings({ ...settings, aboutMr: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">About (English)</label>
                <textarea
                  className="textarea"
                  value={settings.aboutEn}
                  onChange={(e) => setSettings({ ...settings, aboutEn: e.target.value })}
                />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.turnstileEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, turnstileEnabled: e.target.checked })
                }
              />
              <span>Enable Cloudflare Turnstile Verification (when configured)</span>
            </label>

            <div>
              <button type="submit" className="btn btn-primary" disabled={savingSettings}>
                {savingSettings ? 'Saving...' : lang === 'mr' ? 'सेटिंग्ज जतन करा' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </main>

      {/* Category Modal */}
      <ModalDialog
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit Category' : 'Add Category'}
      >
        <form onSubmit={saveCategory} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="field-label">Marathi Name</label>
            <input
              type="text"
              className="input"
              required
              value={catForm.nameMr}
              onChange={(e) => setCatForm({ ...catForm, nameMr: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">English Name</label>
            <input
              type="text"
              className="input"
              required
              value={catForm.nameEn}
              onChange={(e) => setCatForm({ ...catForm, nameEn: e.target.value })}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={catForm.isActive}
              onChange={(e) => setCatForm({ ...catForm, isActive: e.target.checked })}
            />
            <span>Active on Menu</span>
          </label>
          <button type="submit" className="btn btn-primary">
            Save Category
          </button>
        </form>
      </ModalDialog>

      {/* Item Modal */}
      <ModalDialog
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Edit Menu Dish' : 'Add Menu Dish'}
      >
        <form onSubmit={saveItem} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="field-label">Category</label>
            <select
              className="select"
              value={itemForm.categoryId}
              onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameMr} / {c.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Marathi Name</label>
              <input
                type="text"
                className="input"
                required
                value={itemForm.nameMr}
                onChange={(e) => setItemForm({ ...itemForm, nameMr: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label">English Name</label>
              <input
                type="text"
                className="input"
                required
                value={itemForm.nameEn}
                onChange={(e) => setItemForm({ ...itemForm, nameEn: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="field-label">Marathi Description</label>
            <input
              type="text"
              className="input"
              value={itemForm.descriptionMr}
              onChange={(e) => setItemForm({ ...itemForm, descriptionMr: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">English Description</label>
            <input
              type="text"
              className="input"
              value={itemForm.descriptionEn}
              onChange={(e) => setItemForm({ ...itemForm, descriptionEn: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Price (₹)</label>
            <input
              type="number"
              min={0}
              step="1"
              className="input"
              required
              value={itemForm.price}
              onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Image URL or Upload (&le; 2MB)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input"
                value={itemForm.imageUrl}
                onChange={(e) => setItemForm({ ...itemForm, imageUrl: e.target.value })}
                placeholder="/uploads/..."
              />
              <label className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }}>
                <Upload size={15} />
                <span>{uploadingImage ? '...' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleItemImageFile}
                />
              </label>
            </div>
            {itemForm.imageUrl && (
              <img
                src={resolveAssetUrl(itemForm.imageUrl)}
                alt="Preview"
                style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10, marginTop: 8 }}
              />
            )}
          </div>
          <div>
            <label className="field-label">Optional 3D GLB Model URL</label>
            <input
              type="text"
              className="input"
              value={itemForm.modelGlbUrl}
              onChange={(e) => setItemForm({ ...itemForm, modelGlbUrl: e.target.value })}
              placeholder="https://.../dish.glb"
            />
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={itemForm.isAvailable}
                onChange={(e) => setItemForm({ ...itemForm, isAvailable: e.target.checked })}
              />
              <span>Available</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={itemForm.needsPriceReview}
                onChange={(e) => setItemForm({ ...itemForm, needsPriceReview: e.target.checked })}
              />
              <span>Needs Price Review</span>
            </label>
          </div>
          <button type="submit" className="btn btn-primary">
            Save Dish
          </button>
        </form>
      </ModalDialog>

      {/* Table Modal */}
      <ModalDialog
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        title={editingTable ? `Edit ${editingTable.tableCode}` : 'Add New Table'}
      >
        <form onSubmit={saveTable} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Table Number</label>
              <input
                type="number"
                min={1}
                max={999}
                className="input"
                required
                value={tableForm.tableNumber}
                onChange={(e) => setTableForm({ ...tableForm, tableNumber: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label">Capacity</label>
              <input
                type="number"
                min={1}
                max={50}
                className="input"
                required
                value={tableForm.capacity}
                onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="field-label">Table Label</label>
            <input
              type="text"
              className="input"
              required
              value={tableForm.label}
              onChange={(e) => setTableForm({ ...tableForm, label: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Waiter Fallback PIN (4 digits, optional on create)</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              className="input"
              value={tableForm.waiterPin}
              onChange={(e) =>
                setTableForm({
                  ...tableForm,
                  waiterPin: e.target.value.replace(/\D/g, '').slice(0, 4),
                })
              }
              placeholder="e.g. 4821"
            />
          </div>
          {editingTable && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={tableForm.isActive}
                onChange={(e) => setTableForm({ ...tableForm, isActive: e.target.checked })}
              />
              <span>Table Active for Ordering</span>
            </label>
          )}
          <button type="submit" className="btn btn-primary">
            Save Table
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
