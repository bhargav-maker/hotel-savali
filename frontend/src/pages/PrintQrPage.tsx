import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import type { QrCardSheetItem } from '@savali/shared';
import { ApiClientError, api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { STORAGE_KEYS, readSessionJson } from '../lib/storage';

export function PrintQrPage() {
  const { lang } = useI18n();
  const [token] = useState<string | null>(() =>
    readSessionJson<string>(STORAGE_KEYS.managerToken),
  );
  const [cards, setCards] = useState<QrCardSheetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .getQrSheet(token)
      .then((res) => setCards(res.cards))
      .catch((err) => {
        if (err instanceof ApiClientError) setError(err.localized(lang));
        else setError(lang === 'mr' ? 'QR शीट लोड करता आली नाही.' : 'Failed to load QR sheet.');
      })
      .finally(() => setLoading(false));
  }, [token, lang]);

  if (!token) {
    return (
      <div className="container" style={{ padding: 32, maxWidth: 500 }}>
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <h1 style={{ margin: '0 0 10px', fontSize: '1.25rem' }}>
            {lang === 'mr' ? 'मॅनेजर लॉगिन आवश्यक आहे' : 'Manager Login Required'}
          </h1>
          <Link to="/manager" className="btn btn-primary">
            {lang === 'mr' ? 'मॅनेजर डॅशबोर्डवर जा' : 'Go to Manager Login'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', padding: '18px 16px 40px' }}>
      <div className="container">
        <div
          className="no-print"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <Link to="/manager" className="btn btn-secondary btn-sm">
              ← {lang === 'mr' ? 'डॅशबोर्डवर परत जा' : 'Back to Manager Dashboard'}
            </Link>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={18} />
            <span>{lang === 'mr' ? 'QR कार्ड्स प्रिंट करा' : 'Print QR Sheet'}</span>
          </button>
        </div>

        {loading ? (
          <div className="card" style={{ padding: 28, textAlign: 'center' }}>
            {lang === 'mr' ? 'QR कार्ड्स तयार होत आहेत...' : 'Generating QR cards...'}
          </div>
        ) : error ? (
          <div className="card" style={{ padding: 24, color: 'var(--danger)' }}>
            {error}
          </div>
        ) : (
          <div className="qr-print-grid">
            {cards.map((card) => (
              <div key={card.tableId} className="qr-print-card">
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#c84b12', marginBottom: 4 }}>
                  हॉटेल सावली • HOTEL SAVALI PURE VEG
                </div>
                <div style={{ fontSize: '1.2rem', fontWeight: 900, marginBottom: 4 }}>
                  {card.label} ({card.tableCode})
                </div>
                <div style={{ fontSize: '0.75rem', color: '#6b5647', marginBottom: 10 }}>
                  QR v{card.qrVersion} • {card.isActive ? 'Active' : 'Disabled'}
                </div>

                {card.qrDataUrl ? (
                  <img
                    src={card.qrDataUrl}
                    alt={`${card.label} QR`}
                    style={{ width: 170, height: 170, margin: '0 auto 10px' }}
                  />
                ) : (
                  <div
                    dangerouslySetInnerHTML={{ __html: card.qrSvg }}
                    style={{ width: 170, height: 170, margin: '0 auto 10px' }}
                  />
                )}

                <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 2 }}>
                  ऑर्डरसाठी QR स्कॅन करा • Scan to Order
                </div>
                <div style={{ fontSize: '0.72rem', color: '#6b5647' }}>
                  Waiter PIN: <strong>{card.waiterPin}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
