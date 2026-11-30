import React from 'react';

export interface ThemeTransitionEffect {
  id: number;
  targetTheme: 'dark' | 'light';
  x: number;
  y: number;
  radius: number;
}

interface ThemeTransitionOverlayProps {
  effect: ThemeTransitionEffect | null;
}

export const ThemeTransitionOverlay: React.FC<ThemeTransitionOverlayProps> = ({ effect }) => {
  if (!effect) return null;

  const isDark = effect.targetTheme === 'dark';

  return (
    <div
      key={effect.id}
      aria-hidden="true"
      className="husk-theme-fx-layer fixed inset-0 z-[115] pointer-events-none overflow-hidden"
    >
      {/* Compact 460px GPU texture scaled smoothly from the toggle origin */}
      <div
        className="absolute w-[460px] h-[460px] rounded-full husk-theme-aurora-wave will-change-[transform,opacity]"
        style={{
          left: `${effect.x}px`,
          top: `${effect.y}px`,
          background: isDark
            ? 'radial-gradient(circle, transparent 48%, rgba(67, 139, 255, 0.18) 70%, rgba(98, 217, 255, 0.24) 84%, rgba(67, 139, 255, 0.1) 94%, transparent 100%)'
            : 'radial-gradient(circle, transparent 48%, rgba(98, 217, 255, 0.2) 70%, rgba(67, 139, 255, 0.22) 84%, rgba(255, 255, 255, 0.26) 94%, transparent 100%)',
        }}
      />

      {/* Splash-matched Diagonal Specular Light Sweep */}
      <div
        className="absolute -inset-y-24 left-0 w-[55%] husk-theme-light-sweep will-change-transform"
        style={{
          background: isDark
            ? 'linear-gradient(90deg, transparent 0%, rgba(67, 139, 255, 0.06) 38%, rgba(98, 217, 255, 0.16) 50%, rgba(67, 139, 255, 0.06) 62%, transparent 100%)'
            : 'linear-gradient(90deg, transparent 0%, rgba(67, 139, 255, 0.06) 36%, rgba(98, 217, 255, 0.18) 50%, rgba(255, 255, 255, 0.22) 64%, transparent 100%)',
        }}
      />
    </div>
  );
};
