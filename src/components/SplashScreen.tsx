import React, { useEffect, useRef, useState } from 'react';
import { HuskyLogo } from './HuskyLogo';

interface SplashScreenProps {
  onComplete: () => void;
}

interface SplashParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  dx: string;
  dy: string;
  delay: string;
  duration: string;
  opacity: number;
  tone: 'cyan' | 'blue' | 'mint';
}

const SPLASH_PARTICLES: SplashParticleSpec[] = [
  { id: 1, left: '14%', top: '26%', size: 2.5, dx: '10px', dy: '-40px', delay: '60ms', duration: '2.0s', opacity: 0.55, tone: 'cyan' },
  { id: 2, left: '22%', top: '72%', size: 3, dx: '-8px', dy: '-48px', delay: '140ms', duration: '2.1s', opacity: 0.65, tone: 'blue' },
  { id: 3, left: '34%', top: '36%', size: 2, dx: '12px', dy: '-34px', delay: '100ms', duration: '1.9s', opacity: 0.45, tone: 'cyan' },
  { id: 4, left: '44%', top: '80%', size: 2.5, dx: '6px', dy: '-44px', delay: '220ms', duration: '2.0s', opacity: 0.6, tone: 'mint' },
  { id: 5, left: '56%', top: '20%', size: 2.5, dx: '-10px', dy: '-34px', delay: '90ms', duration: '1.95s', opacity: 0.52, tone: 'blue' },
  { id: 6, left: '68%', top: '68%', size: 3, dx: '12px', dy: '-50px', delay: '160ms', duration: '2.15s', opacity: 0.68, tone: 'cyan' },
  { id: 7, left: '78%', top: '28%', size: 2.5, dx: '-10px', dy: '-38px', delay: '200ms', duration: '2.0s', opacity: 0.55, tone: 'blue' },
  { id: 8, left: '85%', top: '64%', size: 2, dx: '8px', dy: '-42px', delay: '50ms', duration: '2.05s', opacity: 0.5, tone: 'cyan' },
  { id: 9, left: '18%', top: '52%', size: 2, dx: '12px', dy: '-36px', delay: '260ms', duration: '1.9s', opacity: 0.48, tone: 'mint' },
  { id: 10, left: '62%', top: '82%', size: 2.5, dx: '-10px', dy: '-46px', delay: '240ms', duration: '2.05s', opacity: 0.58, tone: 'blue' },
];

const PARTICLE_COLOR_CLASS: Record<SplashParticleSpec['tone'], string> = {
  cyan: 'bg-[#62D9FF]',
  blue: 'bg-[#438BFF]',
  mint: 'bg-[#62D9FF]',
};

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [isExiting, setIsExiting] = useState(false);
  const [logoSize] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 114 : 134
  );
  const completedRef = useRef(false);
  const earlyTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const completeSplash = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const exitStartMs = prefersReducedMotion ? 350 : 1900;
    const finishMs = prefersReducedMotion ? 550 : 2300;

    const exitTimer = window.setTimeout(() => {
      setIsExiting(true);
    }, exitStartMs);

    const doneTimer = window.setTimeout(() => {
      completeSplash();
    }, finishMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      if (earlyTimerRef.current !== null) {
        window.clearTimeout(earlyTimerRef.current);
      }
    };
  }, []);

  const triggerEarlyDismiss = () => {
    if (completedRef.current) return;
    if (isExiting) {
      completeSplash();
      return;
    }
    setIsExiting(true);
    earlyTimerRef.current = window.setTimeout(() => {
      completeSplash();
    }, 380);
  };

  return (
    <div
      role="region"
      aria-label="HUSKGENIX Launch Screen"
      onClick={triggerEarlyDismiss}
      onTransitionEnd={(e) => {
        if (isExiting && e.target === e.currentTarget && e.propertyName === 'opacity') {
          completeSplash();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerEarlyDismiss();
        }
      }}
      tabIndex={0}
      className={`fixed inset-0 z-[120] h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-center select-none outline-none transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        isExiting
          ? 'opacity-0 scale-[1.02] pointer-events-none'
          : 'opacity-100 scale-100 pointer-events-auto'
      }`}
      style={{
        contain: 'strict',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
        background:
          'radial-gradient(ellipse 85% 58% at 50% 22%, rgba(67, 139, 255, 0.16), transparent 68%), radial-gradient(circle at 50% 52%, rgba(98, 217, 255, 0.08), transparent 52%), linear-gradient(180deg, #09090B 0%, #0D0D10 52%, #111114 100%)',
      }}
    >
      {/* Subtle dark atmospheric grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(rgba(98, 217, 255, 0.08) 1px, transparent 1px)',
          backgroundSize: '30px 30px',
        }}
      />

      {/* Cinematic diagonal electric-blue light sweep across backdrop */}
      <div
        aria-hidden="true"
        className="absolute -inset-y-24 left-0 w-[55%] pointer-events-none husk-splash-beam will-change-transform"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(67, 139, 255, 0.06) 38%, rgba(98, 217, 255, 0.16) 50%, rgba(67, 139, 255, 0.06) 62%, transparent 100%)',
        }}
      />

      {/* Lightweight GPU-composited floating aurora particles */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        {SPLASH_PARTICLES.map((p) => (
          <span
            key={p.id}
            className={`absolute rounded-full husk-splash-particle ${PARTICLE_COLOR_CLASS[p.tone]}`}
            style={
              {
                left: p.left,
                top: p.top,
                width: `${p.size}px`,
                height: `${p.size}px`,
                '--p-dx': p.dx,
                '--p-dy': p.dy,
                '--p-delay': p.delay,
                '--p-duration': p.duration,
                '--p-opacity': p.opacity,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Centered Brand Stage */}
      <div className="relative z-10 flex flex-col items-center justify-center px-4 sm:px-6 max-w-full text-center">
        {/* Emblem Halo + Futuristic Blue Husky Logo */}
        <div className="relative flex items-center justify-center mb-7 sm:mb-8 husk-splash-logo-in will-change-[transform,opacity]">
          {/* Outer soft electric-blue ambient bloom */}
          <div
            aria-hidden="true"
            className="absolute -inset-9 sm:-inset-11 rounded-full husk-splash-aura pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(67, 139, 255, 0.34) 0%, rgba(98, 217, 255, 0.16) 45%, transparent 72%)',
            }}
          />

          {/* Subtle orbital perimeter ring */}
          <div
            aria-hidden="true"
            className="absolute -inset-3.5 sm:-inset-4 rounded-[26px] border border-[#438BFF]/30 pointer-events-none shadow-[0_0_28px_rgba(67,139,255,0.22)]"
          />
          <div
            aria-hidden="true"
            className="absolute -inset-6 sm:-inset-7 rounded-[32px] border border-[#292930] pointer-events-none"
          />

          {/* Futuristic Blue Husky Emblem */}
          <div className="relative rounded-2xl overflow-hidden shadow-[0_0_32px_rgba(67,139,255,0.4),0_0_16px_rgba(98,217,255,0.24)]">
            <HuskyLogo size={logoSize} variant="image" />

            {/* Smooth diagonal specular light sweep across logo rim */}
            <span
              aria-hidden="true"
              className="absolute inset-y-0 -left-1/2 w-[55%] pointer-events-none husk-splash-sheen"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(245, 245, 247, 0.14) 45%, rgba(98, 217, 255, 0.32) 52%, transparent 100%)',
              }}
            />
          </div>
        </div>

        {/* Brand Name */}
        <h1
          className="husk-splash-wordmark-in text-[26px] sm:text-[36px] font-extrabold tracking-[0.14em] sm:tracking-[0.2em] pl-[0.14em] sm:pl-[0.2em] leading-none text-[#F5F5F7] max-w-full text-balance"
          style={{
            textShadow:
              '0 0 24px rgba(67, 139, 255, 0.36), 0 0 10px rgba(98, 217, 255, 0.22)',
          }}
        >
          HUSKGENIX
        </h1>

        {/* Precision Electric-Blue Divider */}
        <div
          aria-hidden="true"
          className="husk-splash-line-in mt-4 mb-3.5 h-[1px] w-28 sm:w-36 bg-gradient-to-r from-transparent via-[#62D9FF]/85 to-transparent"
        />

        {/* Tagline */}
        <p className="husk-splash-tagline-in text-[10px] sm:text-xs font-semibold tracking-[0.12em] sm:tracking-[0.24em] pl-[0.12em] sm:pl-[0.24em] uppercase text-[#A1A1AA] max-w-full leading-relaxed break-words">
          THE NEXT EVOLUTION OF INTELLIGENCE.
        </p>
      </div>
    </div>
  );
};
