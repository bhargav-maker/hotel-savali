import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/i18n';
import {
  FallbackThaliSvg,
  WebGLSafeBoundary,
  detectWebGLSupport,
  useIsOnScreen,
  usePrefersReducedMotion,
} from './WebGLSafeBoundary';

const HeroPlate3DCanvas = lazy(() => import('./HeroPlate3DCanvas'));

export function HeroPlate3D({ modelGlbUrl }: { modelGlbUrl?: string }) {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const isVisible = useIsOnScreen(stageRef, '160px');
  const reducedMotion = usePrefersReducedMotion();
  const [webglSupported, setWebglSupported] = useState<boolean>(false);

  useEffect(() => {
    setWebglSupported(detectWebGLSupport());
  }, []);

  const use3D = webglSupported && !reducedMotion;
  const fallback = <FallbackThaliSvg label={t.pureVegBadge} />;

  return (
    <div ref={stageRef} className="stage-3d" aria-label={t.pureVegBadge}>
      {use3D ? (
        <WebGLSafeBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <HeroPlate3DCanvas modelGlbUrl={modelGlbUrl} paused={!isVisible} />
          </Suspense>
        </WebGLSafeBoundary>
      ) : (
        fallback
      )}

      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 12,
          padding: '6px 12px',
          borderRadius: 999,
          background: 'rgba(255,255,255,0.92)',
          border: '1px solid var(--border)',
          fontSize: '0.78rem',
          fontWeight: 600,
          color: 'var(--text-muted)',
          pointerEvents: 'none',
        }}
      >
        {use3D ? t.showcaseRotateHint : t.pureVegBadge}
      </div>
    </div>
  );
}
