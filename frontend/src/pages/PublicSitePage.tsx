import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Car,
  Clock,
  MapPin,
  Menu as MenuIcon,
  Phone,
  QrCode,
  Search,
  Star,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { CategoryWithItems, PublicRestaurantInfo } from '@savali/shared';
import { api, resolveAssetUrl } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { LanguageToggle } from '../components/common/LanguageToggle';
import { ModalDialog } from '../components/common/ModalDialog';
import { PureVegPill, VegEmblem } from '../components/common/VegBadge';
import { HeroPlate3D } from '../components/three/HeroPlate3D';
import { DishShowcase3D } from '../components/three/DishShowcase3D';
import { SavaliMap } from '../components/maps/SavaliMap';

const GALLERY_ITEMS = [
  {
    id: 'thali',
    titleMr: 'स्पेशल सावली व्हेज थाळी',
    titleEn: 'Special Savali Pure Veg Thali',
    accent: '#ea580c',
    bg: 'linear-gradient(135deg, #fff7ed 0%, #fed7aa 100%)',
  },
  {
    id: 'tandoor',
    titleMr: 'तंदुरी पनीर व नान प्लॅटर',
    titleEn: 'Tandoori Paneer & Naan Platter',
    accent: '#b45309',
    bg: 'linear-gradient(135deg, #fefce8 0%, #fde68a 100%)',
  },
  {
    id: 'biryani',
    titleMr: 'सुगंधी व्हेज दम बिर्याणी',
    titleEn: 'Fragrant Veg Dum Biryani',
    accent: '#15803d',
    bg: 'linear-gradient(135deg, #f0fdf4 0%, #bbf7d0 100%)',
  },
  {
    id: 'family',
    titleMr: 'प्रशस्त फॅमिली डायनिंग हॉल',
    titleEn: 'Spacious Family Dining Hall',
    accent: '#9a3412',
    bg: 'linear-gradient(135deg, #fff1f2 0%, #fecdd3 100%)',
  },
];

const REVIEWS_LIST = [
  {
    name: 'Amol Patil',
    rating: 5,
    textMr: 'चाळीसगाव-भडगाव रोडवर कुटुंबासोबत जेवण्यासाठी उत्तम शुद्ध शाकाहारी हॉटेल. शेव भाजी आणि बटर नान अप्रतिम!',
    textEn: 'Best pure veg family restaurant on Bhadgaon road. Shev Bhaji and Butter Naan are delicious, and parking is hassle-free.',
  },
  {
    name: 'Sneha Deshmukh',
    rating: 5,
    textMr: 'स्वच्छ वातावरण, जलद सर्व्हिस आणि पनीर टिक्का बिर्याणी खूपच चविष्ट होती. किमतीही योग्य आहेत.',
    textEn: 'Clean family ambiance, quick service, and very tasty Paneer Tikka Biryani. Very reasonable pricing.',
  },
  {
    name: 'Rajesh Kulkarni',
    rating: 4,
    textMr: 'प्रवासात थांबलो होतो; ताजे जेवण आणि मोफत पार्किंगमुळे खूप सोयीचे झाले. नक्कीच पुन्हा भेट देऊ.',
    textEn: 'Stopped during highway travel; fresh hot food and free parking made it super convenient for our family.',
  },
];

export function PublicSitePage() {
  const { lang, t, pickText } = useI18n();
  const [restaurant, setRestaurant] = useState<PublicRestaurantInfo | null>(null);
  const [categories, setCategories] = useState<CategoryWithItems[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.getPublicRestaurant(), api.getPublicMenu()]).then(
      ([restRes, menuRes]) => {
        if (!active) return;
        if (restRes.status === 'fulfilled') {
          setRestaurant(restRes.value.restaurant);
        }
        if (menuRes.status === 'fulfilled') {
          setCategories(menuRes.value.categories);
        }
        setLoadingMenu(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories
      .filter((cat) => selectedCategoryId === 'all' || cat.id === selectedCategoryId)
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => {
          if (!q) return true;
          return (
            item.nameMr.toLowerCase().includes(q) ||
            item.nameEn.toLowerCase().includes(q) ||
            item.descriptionMr.toLowerCase().includes(q) ||
            item.descriptionEn.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, selectedCategoryId, searchQuery]);

  const scrollToSection = (id: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const brandName = restaurant
    ? pickText(restaurant.nameMr, restaurant.nameEn)
    : t.brandName;

  return (
    <div id="top">
      {/* Header */}
      <header className="site-header">
        <div className="container site-header-inner">
          <a href="#top" className="brand-mark">
            <img src="/favicon.svg" alt="" className="brand-logo" />
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">{brandName}</div>
              <div className="brand-sub">{t.brandSubtitle}</div>
            </div>
          </a>

          <nav className="desktop-nav" aria-label="Primary Navigation">
            <a href="#about">{t.navAbout}</a>
            <a href="#menu">{t.navMenu}</a>
            <a href="#gallery">{t.navGallery}</a>
            <a href="#reviews">{t.navReviews}</a>
            <a href="#location">{t.navLocation}</a>
            <a href="#qr-guide">{t.navOrderGuide}</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LanguageToggle />
            <button
              type="button"
              className="icon-btn mobile-menu-trigger"
              aria-label="Open menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <MenuIcon size={20} />
            </button>
          </div>
        </div>
      </header>

      <ModalDialog
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title={brandName}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[
            ['about', t.navAbout],
            ['menu', t.navMenu],
            ['gallery', t.navGallery],
            ['reviews', t.navReviews],
            ['location', t.navLocation],
            ['qr-guide', t.navOrderGuide],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="btn btn-secondary"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => scrollToSection(id)}
            >
              {label}
            </button>
          ))}
          <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />
          <Link to="/order" className="btn btn-primary" onClick={() => setMobileNavOpen(false)}>
            <QrCode size={18} />
            <span>{t.navOrderGuide}</span>
          </Link>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Link to="/kitchen" className="btn btn-secondary" onClick={() => setMobileNavOpen(false)}>
              {t.navKitchen}
            </Link>
            <Link to="/manager" className="btn btn-secondary" onClick={() => setMobileNavOpen(false)}>
              {t.navManager}
            </Link>
          </div>
        </div>
      </ModalDialog>

      {/* Hero Section */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div>
            <PureVegPill />
            <h1 className="hero-title">{t.heroTitle}</h1>
            <p className="hero-subtitle">
              {restaurant
                ? pickText(restaurant.taglineMr, restaurant.taglineEn) || t.heroSubtitle
                : t.heroSubtitle}
            </p>

            <div className="badge-row">
              <span className="pill pill-gold">
                <Star size={14} fill="currentColor" />
                <span>{t.ratingBadge}</span>
              </span>
              <span className="pill pill-primary">{t.priceRangeBadge}</span>
              <span className="pill pill-neutral">
                <Car size={14} />
                <span>{t.parkingBadge}</span>
              </span>
              <span className="pill pill-neutral">
                <Clock size={14} />
                <span>{t.hoursBadge}</span>
              </span>
              <span className="pill pill-neutral">
                <Users size={14} />
                <span>{t.familyBadge}</span>
              </span>
            </div>

            <div className="cta-row">
              <a href="#menu" className="btn btn-primary">
                <UtensilsCrossed size={18} />
                <span>{t.heroExploreMenu}</span>
              </a>
              <a href="#location" className="btn btn-secondary">
                <MapPin size={18} />
                <span>{t.heroFindUs}</span>
              </a>
              <a href="#qr-guide" className="btn btn-ghost">
                <QrCode size={18} />
                <span>{t.heroQrGuide}</span>
              </a>
            </div>
          </div>

          <HeroPlate3D />
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="section">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.aboutHeading}</h2>
            <p className="section-subtitle">
              {restaurant ? pickText(restaurant.aboutMr, restaurant.aboutEn) : t.brandSubtitle}
            </p>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: 16,
            }}
          >
            {t.aboutPoints.map((pt, idx) => (
              <div key={idx} className="card" style={{ padding: 18 }}>
                <div className="pill pill-primary" style={{ marginBottom: 10 }}>
                  0{idx + 1}
                </div>
                <p style={{ margin: 0, fontWeight: 500 }}>{pt}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3D Interactive Dish Showcase */}
      <section className="section section-alt">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.showcaseHeading}</h2>
            <p className="section-subtitle">{t.showcaseSubheading}</p>
          </div>
          <DishShowcase3D onExploreMenu={() => scrollToSection('menu')} />
        </div>
      </section>

      {/* Public Menu Explorer */}
      <section id="menu" className="section">
        <div className="container">
          <div className="section-header" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'flex-end' }}>
            <div>
              <h2 className="section-title">{t.menuHeading}</h2>
              <p className="section-subtitle">{t.menuSubheading}</p>
            </div>
            <PureVegPill />
          </div>

          <div style={{ marginBottom: 14, position: 'relative', maxWidth: 520 }}>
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
              aria-label={t.menuSearchPlaceholder}
            />
          </div>
        </div>

        <div className="category-bar-wrap">
          <div className="container">
            <div className="category-scroll" role="tablist" aria-label={t.menuHeading}>
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategoryId === 'all'}
                className={`category-chip ${selectedCategoryId === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedCategoryId('all')}
              >
                {t.menuAllCategories}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategoryId === cat.id}
                  className={`category-chip ${selectedCategoryId === cat.id ? 'active' : ''}`}
                  onClick={() => setSelectedCategoryId(cat.id)}
                >
                  {pickText(cat.nameMr, cat.nameEn)} ({cat.items.length})
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="container" style={{ paddingTop: 24 }}>
          {loadingMenu ? (
            <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
              {lang === 'mr' ? 'मेनू लोड होत आहे...' : 'Loading pure veg menu...'}
            </div>
          ) : filteredCategories.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
              {t.menuNoResults}
            </div>
          ) : (
            filteredCategories.map((cat) => (
              <div key={cat.id} className="menu-category-block">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 12,
                    borderBottom: '2px solid var(--border)',
                    paddingBottom: 6,
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                      {pickText(cat.nameMr, cat.nameEn)}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      {lang === 'mr' ? cat.nameEn : cat.nameMr}
                    </div>
                  </div>
                  <span className="pill pill-neutral">{cat.items.length}</span>
                </div>

                <div className="dish-grid">
                  {cat.items.map((item) => (
                    <article
                      key={item.id}
                      className={`dish-card ${!item.isAvailable ? 'dish-card-unavailable' : ''}`}
                    >
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        {item.imageUrl && (
                          <img
                            src={resolveAssetUrl(item.imageUrl)}
                            alt={pickText(item.nameMr, item.nameEn)}
                            className="dish-thumb"
                            loading="lazy"
                          />
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <VegEmblem title={t.pureVegBadge} />
                            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                              {pickText(item.nameMr, item.nameEn)}
                            </h4>
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                            {lang === 'mr' ? item.nameEn : item.nameMr}
                          </div>
                          {(item.descriptionMr || item.descriptionEn) && (
                            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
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
                          paddingTop: 6,
                          borderTop: '1px dashed var(--border)',
                        }}
                      >
                        <strong style={{ fontSize: '1.05rem', color: 'var(--primary-hover)' }}>
                          ₹{item.price}
                        </strong>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {item.needsPriceReview && (
                            <span className="pill pill-gold">{t.menuNeedsReview}</span>
                          )}
                          {!item.isAvailable && (
                            <span className="pill pill-danger">{t.menuUnavailable}</span>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Gallery */}
      <section id="gallery" className="section section-alt">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.galleryHeading}</h2>
            <p className="section-subtitle">{t.gallerySubheading}</p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: 16,
            }}
          >
            {GALLERY_ITEMS.map((g) => (
              <div
                key={g.id}
                className="card"
                style={{
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  style={{
                    height: 160,
                    background: g.bg,
                    display: 'grid',
                    placeItems: 'center',
                    padding: 16,
                  }}
                >
                  <UtensilsCrossed size={48} color={g.accent} />
                </div>
                <div style={{ padding: 14, fontWeight: 700 }}>
                  {pickText(g.titleMr, g.titleEn)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Reviews */}
      <section id="reviews" className="section">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.reviewsHeading}</h2>
            <p className="section-subtitle">{t.reviewsSubheading}</p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 16,
            }}
          >
            {REVIEWS_LIST.map((r) => (
              <div key={r.name} className="card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <strong>{r.name}</strong>
                  <span className="pill pill-gold">
                    <Star size={14} fill="currentColor" />
                    <span>{r.rating}.0</span>
                  </span>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.92rem' }}>
                  “{pickText(r.textMr, r.textEn)}”
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Location & Google Maps */}
      <section id="location" className="section section-alt">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.locationHeading}</h2>
            <p className="section-subtitle">{t.locationSubheading}</p>
          </div>

          <SavaliMap
            nameMr={restaurant?.nameMr}
            nameEn={restaurant?.nameEn}
            address={restaurant?.address}
            plusCode={restaurant?.plusCode}
            phone={restaurant?.phone}
            openingHours={restaurant?.openingHours}
            lat={restaurant?.latitude}
            lng={restaurant?.longitude}
          />
        </div>
      </section>

      {/* Dine-In QR Ordering Guide */}
      <section id="qr-guide" className="section">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.qrGuideHeading}</h2>
            <p className="section-subtitle">{t.qrGuideSubheading}</p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: 14,
              marginBottom: 20,
            }}
          >
            {t.qrGuideSteps.map((step) => (
              <div key={step.title} className="card" style={{ padding: 18 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary-hover)' }}>
                  {step.title}
                </h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <QrCode size={28} color="#c84b12" />
              <div>
                <div style={{ fontWeight: 700 }}>{t.qrDemoPromptTitle}</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  {t.qrMissingTokenHint}
                </div>
              </div>
            </div>
            <Link to="/order" className="btn btn-primary">
              <QrCode size={18} />
              <span>{t.qrDemoPromptBtn}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer
        style={{
          background: 'var(--bg-dark)',
          color: '#f5ebe0',
          padding: '32px 0',
          marginTop: 24,
        }}
      >
        <div
          className="container"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 4 }}>{brandName}</div>
            <div style={{ fontSize: '0.85rem', color: '#d6c3b3' }}>
              {restaurant?.address ??
                'Nagai Mata towar, Bhadgaon road, Kharjai Naka Rd, Takali Pr. Chalisgaon, Maharashtra 424119'}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#bfa896', marginTop: 6 }}>{t.footerNote}</div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <a
              href={`tel:${(restaurant?.phone || '09011015156').replace(/\s+/g, '')}`}
              className="btn btn-secondary btn-sm"
            >
              <Phone size={15} />
              <span>{restaurant?.phone || '090110 15156'}</span>
            </a>
            <Link to="/kitchen" className="btn btn-secondary btn-sm">
              {t.navKitchen}
            </Link>
            <Link to="/manager" className="btn btn-secondary btn-sm">
              {t.navManager}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
