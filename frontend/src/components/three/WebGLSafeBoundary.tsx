import React, { useEffect, useState, type RefObject } from 'react';

export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useIsOnScreen(ref: RefObject<Element | null>, rootMargin = '120px'): boolean {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return isVisible;
}

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class WebGLSafeBoundary extends React.Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function FallbackThaliSvg({
  label,
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? 12 : 20,
        background: 'radial-gradient(circle at center, #fff7ed 0%, #fde6c8 100%)',
      }}
    >
      <svg
        viewBox="0 0 320 240"
        style={{ width: '100%', maxWidth: compact ? 220 : 300, height: 'auto' }}
        role="img"
        aria-label={label || 'Hotel Savali Pure Veg Thali'}
      >
        <defs>
          <radialGradient id="thaliRim" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="70%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#d97706" />
          </radialGradient>
          <radialGradient id="riceGrad" cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#fef3c7" />
          </radialGradient>
        </defs>

        {/* Shadow */}
        <ellipse cx="160" cy="136" rx="112" ry="86" fill="rgba(124,45,18,0.12)" />

        {/* Brass/Steel Thali */}
        <ellipse cx="160" cy="124" rx="108" ry="84" fill="url(#thaliRim)" stroke="#b45309" strokeWidth="3" />
        <ellipse cx="160" cy="124" rx="94" ry="72" fill="#fffaf0" stroke="#f59e0b" strokeWidth="1.5" />

        {/* Katori 1: Paneer Masala */}
        <circle cx="110" cy="84" r="24" fill="#fef3c7" stroke="#d97706" strokeWidth="2.5" />
        <circle cx="110" cy="84" r="19" fill="#ea580c" />
        <rect x="101" y="77" width="8" height="7" rx="2" fill="#fff7ed" />
        <rect x="112" y="83" width="8" height="7" rx="2" fill="#fff7ed" />
        <circle cx="105" cy="91" r="2" fill="#15803d" />

        {/* Katori 2: Dal Tadka */}
        <circle cx="164" cy="74" r="22" fill="#fef3c7" stroke="#d97706" strokeWidth="2.5" />
        <circle cx="164" cy="74" r="17" fill="#f59e0b" />
        <path d="M158 72 q6 6 12 -2" stroke="#b91c1c" strokeWidth="2" fill="none" strokeLinecap="round" />

        {/* Katori 3: Raita */}
        <circle cx="216" cy="88" r="21" fill="#fef3c7" stroke="#d97706" strokeWidth="2.5" />
        <circle cx="216" cy="88" r="16" fill="#f8fafc" />
        <circle cx="212" cy="86" r="2" fill="#15803d" />
        <circle cx="220" cy="91" r="2" fill="#ea580c" />

        {/* Saffron Jeera Rice */}
        <ellipse cx="132" cy="138" rx="34" ry="26" fill="url(#riceGrad)" stroke="#fcd34d" strokeWidth="1.5" />
        <circle cx="128" cy="134" r="2.2" fill="#d97706" />
        <circle cx="138" cy="140" r="2" fill="#15803d" />
        <circle cx="122" cy="144" r="1.8" fill="#d97706" />

        {/* Tandoori Butter Naan */}
        <path
          d="M168 122 C192 108, 232 120, 224 152 C216 172, 174 172, 166 146 Z"
          fill="#f6d58e"
          stroke="#c27829"
          strokeWidth="2"
        />
        <ellipse cx="192" cy="136" rx="5" ry="3" fill="#9a4e12" opacity="0.65" />
        <ellipse cx="206" cy="148" rx="4" ry="2.5" fill="#9a4e12" opacity="0.65" />

        {/* Floating Spices & Herbs */}
        <path d="M40 52 C48 40, 62 46, 54 58 C46 64, 36 58, 40 52 Z" fill="#15803d" />
        <path d="M266 56 C276 46, 286 56, 276 64 C268 68, 260 60, 266 56 Z" fill="#dc2626" />
        <circle cx="272" cy="182" r="5" fill="#92400e" />
        <circle cx="52" cy="176" r="6" fill="#d97706" />
      </svg>
      {label && (
        <span
          style={{
            marginTop: 6,
            fontSize: '0.82rem',
            fontWeight: 700,
            color: '#7c2d12',
            textAlign: 'center',
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
}
