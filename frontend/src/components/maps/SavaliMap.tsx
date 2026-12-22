import { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { Clock, ExternalLink, MapPin, Navigation, Phone } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

export interface SavaliMapProps {
  nameMr?: string;
  nameEn?: string;
  address?: string;
  plusCode?: string;
  phone?: string;
  openingHours?: string;
  lat?: number;
  lng?: number;
}

const DEFAULT_LAT = 20.4703676;
const DEFAULT_LNG = 75.0202225;

function RestaurantMarkerAndInfo({
  lat,
  lng,
  title,
  address,
  plusCode,
  phone,
  openingHours,
  directionsUrl,
}: {
  lat: number;
  lng: number;
  title: string;
  address: string;
  plusCode: string;
  phone: string;
  openingHours: string;
  directionsUrl: string;
}) {
  const { t } = useI18n();
  const [infoOpen, setInfoOpen] = useState(true);
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat, lng }}
        onClick={() => setInfoOpen((prev) => !prev)}
        title={title}
      >
        <Pin background="#c84b12" borderColor="#7c2d12" glyphColor="#fff7ed" scale={1.15} />
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={290}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div style={{ color: '#1f1610', fontSize: '0.88rem', lineHeight: 1.45 }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>{title}</div>
            <div style={{ color: '#6b5647', marginBottom: 6 }}>{address}</div>
            <div style={{ fontSize: '0.8rem', marginBottom: 4 }}>
              <strong>{t.locationPlusCodeLabel}:</strong> {plusCode}
            </div>
            <div style={{ fontSize: '0.8rem', marginBottom: 4 }}>
              <strong>{t.locationHoursLabel}:</strong> {openingHours}
            </div>
            <div style={{ fontSize: '0.8rem', marginBottom: 8 }}>
              <strong>{t.locationPhoneLabel}:</strong> {phone}
            </div>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: '#c84b12',
                fontWeight: 700,
                textDecoration: 'underline',
              }}
            >
              <span>{t.locationDirectionsBtn}</span>
              <ExternalLink size={14} />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function SavaliMap({
  nameMr = 'हॉटेल सावली प्युअर व्हेज फॅमिली रेस्टॉरंट',
  nameEn = 'Hotel Savali Pure Veg Family Restaurant',
  address = 'Nagai Mata towar, Bhadgaon road, Kharjai Naka Rd, Takali Pr. Chalisgaon, Maharashtra 424119',
  plusCode = 'F2CC+43 Takali Pr. Chalisgaon, Maharashtra',
  phone = '090110 15156',
  openingHours = 'Monday – Sunday: 10:30 AM – 11:30 PM',
  lat = DEFAULT_LAT,
  lng = DEFAULT_LNG,
}: SavaliMapProps) {
  const { t, pickText } = useI18n();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const title = pickText(nameMr, nameEn);
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const telHref = `tel:${phone.replace(/\s+/g, '')}`;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
        gap: 20,
        alignItems: 'stretch',
      }}
    >
      <div
        className="card"
        style={{
          overflow: 'hidden',
          minHeight: 360,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {apiKey ? (
          <div style={{ width: '100%', height: 360 }}>
            <APIProvider apiKey={apiKey} libraries={['marker']}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_git_agentskills_v1']}
                defaultCenter={{ lat, lng }}
                defaultZoom={16}
                gestureHandling="cooperative"
                style={{ width: '100%', height: '100%' }}
              >
                <RestaurantMarkerAndInfo
                  lat={lat}
                  lng={lng}
                  title={title}
                  address={address}
                  plusCode={plusCode}
                  phone={phone}
                  openingHours={openingHours}
                  directionsUrl={directionsUrl}
                />
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div
            style={{
              height: '100%',
              minHeight: 360,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              background:
                'radial-gradient(circle at 80% 18%, #fde68a 0%, #fff7ed 45%, #ffedd5 100%)',
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 14px',
                  borderRadius: 999,
                  background: '#ffffff',
                  border: '1px solid var(--border)',
                  fontWeight: 700,
                  marginBottom: 16,
                }}
              >
                <MapPin size={18} color="#c84b12" />
                <span>Takali Pr. Chalisgaon, MH 424119</span>
              </div>

              <div
                style={{
                  position: 'relative',
                  height: 150,
                  borderRadius: 16,
                  border: '1px dashed #d97706',
                  background: 'rgba(255,255,255,0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: 16,
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: '#c84b12',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                    boxShadow: '0 8px 20px rgba(200,75,18,0.35)',
                  }}
                >
                  <MapPin size={22} />
                </div>
                <div style={{ fontWeight: 700 }}>{title}</div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {lat.toFixed(7)}, {lng.toFixed(7)} • {plusCode}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {t.locationMapsFallbackNote}
              </p>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                style={{ width: '100%' }}
              >
                <Navigation size={18} />
                <span>{t.locationDirectionsBtn}</span>
              </a>
            </div>
          </div>
        )}
      </div>

      <div className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>{title}</h3>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <MapPin size={19} color="#c84b12" style={{ marginTop: 2, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {t.locationAddressLabel}
            </div>
            <div>{address}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Navigation size={19} color="#c84b12" style={{ marginTop: 2, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {t.locationPlusCodeLabel} &amp; {t.locationCoordsLabel}
            </div>
            <div>{plusCode}</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {lat.toFixed(7)}, {lng.toFixed(7)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Clock size={19} color="#c84b12" style={{ marginTop: 2, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {t.locationHoursLabel}
            </div>
            <div>{openingHours}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Phone size={19} color="#c84b12" style={{ marginTop: 2, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {t.locationPhoneLabel}
            </div>
            <div>{phone}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 'auto', paddingTop: 6 }}>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ flex: '1 1 180px' }}
          >
            <Navigation size={17} />
            <span>{t.locationDirectionsBtn}</span>
          </a>
          <a href={telHref} className="btn btn-secondary" style={{ flex: '1 1 140px' }}>
            <Phone size={17} />
            <span>{t.locationCallBtn}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
