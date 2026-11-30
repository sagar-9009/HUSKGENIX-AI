import React, { useId } from 'react';

export type ThinkingOrbPhase =
  | 'processing'
  | 'analyzing'
  | 'thinking'
  | 'preparing'
  | 'agent';

interface RioNeuralThinkingOrbProps {
  active?: boolean;
  phase?: ThinkingOrbPhase;
  statusText?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'standard' | 'compact';
  className?: string;
}

const DEFAULT_PHASE_LABELS: Record<ThinkingOrbPhase, string> = {
  processing: 'Processing...',
  analyzing: 'Analyzing your request...',
  thinking: 'Thinking...',
  preparing: 'Preparing response...',
  agent: 'Processing...',
};

export const RioNeuralThinkingOrb: React.FC<RioNeuralThinkingOrbProps> = ({
  active = true,
  phase = 'processing',
  statusText,
  size = 'md',
  variant = 'standard',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const primaryGradId = `rio-orb-primary-${uid}`;
  const trailGradId = `rio-orb-trail-${uid}`;
  const secondaryGradId = `rio-orb-secondary-${uid}`;
  const coreGradId = `rio-orb-core-${uid}`;

  const dimension = size === 'sm' ? 22 : size === 'lg' ? 46 : 34;
  const resolvedLabel = statusText !== undefined ? statusText : DEFAULT_PHASE_LABELS[phase];

  return (
    <div
      className={`rio-orb-root inline-flex items-center ${
        variant === 'compact' ? 'gap-2' : 'gap-3'
      } min-w-0 max-w-full transition-[opacity,transform] duration-150 ease-out ${
        active ? 'opacity-100 scale-100' : 'opacity-0 scale-95 pointer-events-none'
      } ${className}`}
      role="status"
      aria-live="polite"
      aria-label={resolvedLabel || 'RIO 9.0 ULTRA processing'}
    >
      {/* Circular Neural Orb */}
      <div
        className="relative flex items-center justify-center shrink-0"
        style={{ width: dimension, height: dimension }}
      >
        {/* Soft Ambient Pulsing Glow */}
        <span
          aria-hidden="true"
          className="rio-orb-halo absolute -inset-1.5 rounded-full pointer-events-none bg-[radial-gradient(circle,rgba(67,139,255,0.28)_0%,rgba(98,217,255,0.12)_52%,transparent_76%)] dark:bg-[radial-gradient(circle,rgba(67,139,255,0.34)_0%,rgba(98,217,255,0.14)_52%,transparent_76%)]"
        />

        <svg
          width={dimension}
          height={dimension}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="relative z-10 overflow-visible"
        >
          <defs>
            <linearGradient id={primaryGradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#62D9FF" stopOpacity="1" />
              <stop offset="55%" stopColor="#438BFF" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0.08" />
            </linearGradient>

            <linearGradient id={trailGradId} x1="32" y1="5" x2="58" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#62D9FF" stopOpacity="0.7" />
              <stop offset="65%" stopColor="#438BFF" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#438BFF" stopOpacity="0" />
            </linearGradient>

            <linearGradient id={secondaryGradId} x1="14" y1="50" x2="50" y2="14" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#438BFF" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#62D9FF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#438BFF" stopOpacity="0.1" />
            </linearGradient>

            <radialGradient id={coreGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#E0F7FF" stopOpacity="1" />
              <stop offset="48%" stopColor="#62D9FF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#438BFF" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle Base Track */}
          <circle
            cx="32"
            cy="32"
            r="25"
            stroke="currentColor"
            className="text-[#2563EB]/20 dark:text-[#438BFF]/20"
            strokeWidth="1.5"
          />

          {/* Primary Rotating Electric-Blue & Cyan Ring + Soft Light Trail */}
          <g className="rio-orb-ring-cw">
            <circle
              cx="32"
              cy="32"
              r="25"
              stroke={`url(#${trailGradId})`}
              strokeWidth="5.2"
              strokeLinecap="round"
              strokeDasharray="64 94"
              strokeDashoffset="14"
              opacity="0.55"
            />
            <circle
              cx="32"
              cy="32"
              r="25"
              stroke={`url(#${primaryGradId})`}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="88 70"
            />
            {/* Leading Orbital Light Head */}
            <circle cx="57" cy="32" r="2.3" fill="#62D9FF" />
          </g>

          {/* Counter-Rotating Inner Harmonic Neural Ring */}
          <g className="rio-orb-ring-ccw">
            <circle
              cx="32"
              cy="32"
              r="18"
              stroke={`url(#${secondaryGradId})`}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeDasharray="20 14 8 16"
            />
          </g>

          {/* Orbital Particle Group A */}
          <g className="rio-orb-particle-a">
            <path
              d="M 32 7 A 25 25 0 0 1 48 12.6"
              stroke="#62D9FF"
              strokeWidth="1.2"
              strokeOpacity="0.4"
              strokeLinecap="round"
            />
            <circle cx="32" cy="7" r="1.8" fill="#62D9FF" />
          </g>

          {/* Orbital Particle Group B */}
          <g className="rio-orb-particle-b">
            <circle cx="14" cy="32" r="1.5" fill="#438BFF" opacity="0.9" />
            <circle cx="46" cy="43.5" r="1.2" fill="#62D9FF" opacity="0.8" />
          </g>

          {/* Neural Core & Pulsing Halo */}
          <g className="rio-orb-core">
            <circle cx="32" cy="32" r="10.5" fill={`url(#${coreGradId})`} opacity="0.55" />
            <circle
              cx="32"
              cy="32"
              r="4.6"
              className="fill-[#2563EB] dark:fill-[#62D9FF]"
            />
            <circle cx="32" cy="32" r="2.1" fill="#F0F9FF" />
          </g>
        </svg>
      </div>

      {/* Subtle Honest Status Text */}
      {resolvedLabel && (
        <span
          className={`min-w-0 truncate ${
            variant === 'compact'
              ? 'text-xs font-medium text-[var(--husk-text-muted)]'
              : 'text-xs sm:text-[13px] font-medium text-[var(--husk-text-secondary)]'
          }`}
        >
          {resolvedLabel}
        </span>
      )}
    </div>
  );
};
