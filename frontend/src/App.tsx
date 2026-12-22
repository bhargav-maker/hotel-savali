import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { I18nProvider } from './lib/i18n';
import { PublicSitePage } from './pages/PublicSitePage';

const CustomerOrderPage = lazy(() =>
  import('./pages/CustomerOrderPage').then((m) => ({ default: m.CustomerOrderPage })),
);
const KitchenPage = lazy(() =>
  import('./pages/KitchenPage').then((m) => ({ default: m.KitchenPage })),
);
const ManagerPage = lazy(() =>
  import('./pages/ManagerPage').then((m) => ({ default: m.ManagerPage })),
);
const PrintQrPage = lazy(() =>
  import('./pages/PrintQrPage').then((m) => ({ default: m.PrintQrPage })),
);

function RouteLoadingFallback() {
  return (
    <div style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ padding: '18px 24px', fontWeight: 700, color: 'var(--text-muted)' }}>
        Loading Hotel Savali...
      </div>
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<PublicSitePage />} />
            <Route path="/t/:token" element={<CustomerOrderPage />} />
            <Route path="/order" element={<CustomerOrderPage />} />
            <Route path="/kitchen" element={<KitchenPage />} />
            <Route path="/manager" element={<ManagerPage />} />
            <Route path="/manager/print-qr" element={<PrintQrPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </I18nProvider>
  );
}

export default App;
