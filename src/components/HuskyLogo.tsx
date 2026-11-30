import React, { useState } from 'react';

const HUSKGENIX_LOGO_URL = '/assets/aistudio/icon_b6d7184e.jpg';

interface HuskyLogoProps {
  className?: string;
  size?: number;
  animate?: boolean;
  variant?: 'svg' | 'image';
}

export const HuskyLogo: React.FC<HuskyLogoProps> = ({
  className = '',
  size = 24,
  animate = false,
  variant = 'image',
}) => {
  const [imgError, setImgError] = useState(false);

  const isCircle = variant === 'image' && size <= 32;
  const radiusClass = isCircle
    ? 'rounded-full'
    : size >= 44
    ? 'rounded-2xl'
    : size >= 28
    ? 'rounded-xl'
    : 'rounded-lg';

  const padClass = size >= 44 ? 'p-[2px]' : 'p-[1.5px]';

  if (!imgError) {
    return (
      <div
        className={`relative inline-flex items-center justify-center shrink-0 ${radiusClass} ${padClass} bg-gradient-to-br from-[#62D9FF]/80 via-[#438BFF] to-[#2563EB] ${
          animate
            ? 'shadow-[0_0_24px_rgba(67,139,255,0.45),0_8px_20px_rgba(98,217,255,0.18)] scale-[1.02]'
            : 'shadow-[0_4px_14px_rgba(0,0,0,0.35),0_0_12px_rgba(67,139,255,0.18)]'
        } transition-[transform,box-shadow] duration-200 ${className}`}
        style={{ width: size, height: size }}
        title="HUSKGENIX · Rio 9.0"
      >
        <div className="relative w-full h-full rounded-[inherit] overflow-hidden bg-[#09090B]">
          <img
            src={HUSKGENIX_LOGO_URL}
            alt="HUSKGENIX Logo"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center select-none pointer-events-none"
            draggable={false}
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/20 pointer-events-none"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      title="HUSKGENIX"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={
          animate
            ? 'drop-shadow-[0_0_12px_rgba(0,229,255,0.65)] transition-[filter]'
            : 'drop-shadow-[0_0_8px_rgba(0,217,255,0.3)]'
        }
      >
        <defs>
          <linearGradient id="husk9FurGrad" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#143A6B" />
            <stop offset="55%" stopColor="#0D2144" />
            <stop offset="100%" stopColor="#071124" />
          </linearGradient>
          <linearGradient id="husk9MaskGrad" x1="32" y1="16" x2="32" y2="35" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1B4D89" />
            <stop offset="100%" stopColor="#0B1930" />
          </linearGradient>
        </defs>
        <path
          d="M15 24 L10 8 L15 11 L17 7 L24 17 L28 14 L32 13 L36 14 L40 17 L47 7 L49 11 L54 8 L49 24 L54 30 L50 32 L53 37 L48 41 L46 47 L38 54 L32 57 L26 54 L18 47 L16 41 L11 37 L14 32 L10 30 Z"
          fill="url(#husk9FurGrad)"
          stroke="#00E5FF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 33 L21 31 L25 26 C27 25 29 27 30 31 L32 32 L34 31 C35 27 37 25 39 26 L43 31 L48 33 L46 41 L43 46 L37 52 L32 55 L27 52 L21 46 L18 41 Z"
          fill="#F5FAFF"
          stroke="#07111F"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M32 17 L35.2 23 L32 29 L28.8 23 Z" fill="#80E5FF" stroke="#07111F" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="24" cy="29.4" r="2.2" fill="#00E5FF" />
        <circle cx="40" cy="29.4" r="2.2" fill="#00E5FF" />
        <path
          d="M28.5 40.5 C30 39.2 34 39.2 35.5 40.5 L33.5 44.2 C32.6 45 31.4 45 30.5 44.2 Z"
          fill="#07111F"
        />
      </svg>
    </div>
  );
};
