import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import type { ProceduralDishKind } from './DishShowcase3DCanvas';
import {
  FallbackThaliSvg,
  WebGLSafeBoundary,
  detectWebGLSupport,
  useIsOnScreen,
  usePrefersReducedMotion,
} from './WebGLSafeBoundary';

const DishShowcase3DCanvas = lazy(() => import('./DishShowcase3DCanvas'));

export interface ShowcaseDish {
  id: string;
  kind: ProceduralDishKind;
  nameMr: string;
  nameEn: string;
  descMr: string;
  descEn: string;
  price: number;
  ingredientsMr: string[];
  ingredientsEn: string[];
  modelGlbUrl?: string;
}

export const SIGNATURE_DISHES: ShowcaseDish[] = [
  {
    id: 'maratha-paneer',
    kind: 'paneer',
    nameMr: 'मराठा पनीर मसाला',
    nameEn: 'Maratha Paneer Masala',
    descMr: 'मऊ ताज्या पनीरचे तुकडे आणि झणझणीत कोल्हापुरी-मराठा मसाल्याची अस्सल रस्सा ग्रेव्ही.',
    descEn: 'Soft fresh paneer cubes simmered in a rich, aromatic Maratha spiced gravy.',
    price: 200,
    ingredientsMr: ['ताजे पनीर', 'भाजलेले मसाले', 'कांदा-लसूण', 'कोथिंबीर'],
    ingredientsEn: ['Fresh Paneer', 'Roasted Spices', 'Onion-Garlic Base', 'Coriander'],
  },
  {
    id: 'paneer-tikka-biryani',
    kind: 'biryani',
    nameMr: 'पनीर टिक्का बिर्याणी',
    nameEn: 'Paneer Tikka Biryani',
    descMr: 'तंदूरमध्ये भाजलेला पनीर टिक्का आणि केशरी बासमती तांदळाचा सुगंधी थर.',
    descEn: 'Char-grilled paneer tikka layered with fragrant saffron basmati rice and mint.',
    price: 220,
    ingredientsMr: ['बासमती तांदूळ', 'पनीर टिक्का', 'केशर', 'पुदिना व तूप'],
    ingredientsEn: ['Basmati Rice', 'Paneer Tikka', 'Saffron', 'Mint & Ghee'],
  },
  {
    id: 'special-shev-bhaji',
    kind: 'shev',
    nameMr: 'स्पेशल शेव भाजी',
    nameEn: 'Special Shev Bhaji',
    descMr: 'खान्देशी व मराठमोळ्या पद्धतीची कुरकुरीत शेव आणि चविष्ट मसाला तर्री.',
    descEn: 'Khandeshi-style spiced red-gravy curry topped generously with crispy thick sev.',
    price: 130,
    ingredientsMr: ['जाड शेव', 'काळा मसाला', 'तीळ व खोबरे', 'लसूण तडका'],
    ingredientsEn: ['Crispy Thick Sev', 'Kala Masala', 'Coconut-Sesame', 'Garlic Tadka'],
  },
  {
    id: 'tandoori-platter',
    kind: 'tandoori',
    nameMr: 'तंदुरी प्लेटर',
    nameEn: 'Tandoori Platter',
    descMr: 'संपूर्ण कुटुंबासाठी पनीर टिक्का, हरा-भरा कबाब, सीख कबाब आणि पुदिना चटणी.',
    descEn: 'Family assortment of Paneer Tikka, Hara Bhara Kabab, Seekh Kabab & mint chutney.',
    price: 600,
    ingredientsMr: ['पनीर टिक्का', 'हरा-भरा कबाब', 'व्हेज सीख', 'पुदिना चटणी'],
    ingredientsEn: ['Paneer Tikka', 'Hara Bhara Kabab', 'Veg Seekh', 'Mint Chutney'],
  },
];

export function DishPreviewBox({
  kind,
  label,
  modelGlbUrl,
  height = 240,
}: {
  kind: ProceduralDishKind;
  label: string;
  modelGlbUrl?: string;
  height?: number;
}) {
  const { t } = useI18n();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const isVisible = useIsOnScreen(boxRef, '120px');
  const reducedMotion = usePrefersReducedMotion();
  const [webgl, setWebgl] = useState(false);

  useEffect(() => {
    setWebgl(detectWebGLSupport());
  }, []);

  const canRender3D = webgl && !reducedMotion && isVisible;
  const fallback = <FallbackThaliSvg label={label} compact />;

  return (
    <div
      ref={boxRef}
      style={{
        position: 'relative',
        height,
        width: '100%',
        borderRadius: 16,
        overflow: 'hidden',
        border: '1px solid var(--border)',
        background: 'radial-gradient(circle at center, #fff7ed 0%, #fde7cc 100%)',
      }}
    >
      {canRender3D ? (
        <WebGLSafeBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <DishShowcase3DCanvas kind={kind} modelGlbUrl={modelGlbUrl} paused={!isVisible} />
          </Suspense>
        </WebGLSafeBoundary>
      ) : (
        fallback
      )}

      <span
        style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
          padding: '4px 10px',
          borderRadius: 999,
          background: 'rgba(255,255,255,0.9)',
          fontSize: '0.75rem',
          fontWeight: 600,
          color: 'var(--text-muted)',
          pointerEvents: 'none',
        }}
      >
        {canRender3D ? t.showcaseRotateHint : t.pureVegBadge}
      </span>
    </div>
  );
}

export function DishShowcase3D({ onExploreMenu }: { onExploreMenu?: () => void }) {
  const { t, pickText } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const activeDish = SIGNATURE_DISHES[activeIndex] ?? SIGNATURE_DISHES[0];

  return (
    <div className="card" style={{ padding: 20 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 20,
          alignItems: 'center',
        }}
      >
        <DishPreviewBox
          kind={activeDish.kind}
          label={pickText(activeDish.nameMr, activeDish.nameEn)}
          modelGlbUrl={activeDish.modelGlbUrl}
          height={280}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {SIGNATURE_DISHES.map((dish, idx) => (
              <button
                key={dish.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`category-chip ${idx === activeIndex ? 'active' : ''}`}
              >
                {pickText(dish.nameMr, dish.nameEn)}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>
              {pickText(activeDish.nameMr, activeDish.nameEn)}
            </h3>
            <span className="pill pill-primary" style={{ fontSize: '0.95rem' }}>
              ₹{activeDish.price}
            </span>
          </div>

          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            {pickText(activeDish.descMr, activeDish.descEn)}
          </p>

          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.82rem',
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: 8,
              }}
            >
              <Sparkles size={15} color="#c84b12" />
              <span>{t.showcaseIngredientsLabel}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(pickText('mr', 'en') === 'mr' ? activeDish.ingredientsMr : activeDish.ingredientsEn).map(
                (ing) => (
                  <span key={ing} className="pill pill-veg">
                    {ing}
                  </span>
                ),
              )}
            </div>
          </div>

          {onExploreMenu && (
            <div style={{ marginTop: 4 }}>
              <button type="button" onClick={onExploreMenu} className="btn btn-primary">
                {t.showcaseAddSample}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
