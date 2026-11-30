import React from 'react';
import { HuskyLogo } from './HuskyLogo';

interface HuskLoadingAnimationProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const HuskLoadingAnimation: React.FC<HuskLoadingAnimationProps> = ({
  label = 'Rio 9.0 is thinking',
  size = 'md',
  className = '',
}) => {
  const iconSize = size === 'sm' ? 22 : size === 'lg' ? 42 : 30;
  const ringClass = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      <div className={`relative flex items-center justify-center shrink-0 ${ringClass}`}>
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-[#438BFF]/20 border-t-[#438BFF] border-r-[#62D9FF]/80 husk-orbit-spin"
        />
        <span
          aria-hidden="true"
          className="absolute inset-1 rounded-full bg-gradient-to-tr from-[#438BFF]/15 to-[#62D9FF]/10"
        />
        <HuskyLogo size={iconSize} animate />
      </div>

      {label && (
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs sm:text-sm font-medium text-[var(--husk-text-secondary)] truncate">
            {label}
          </span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            <span className="w-1.5 h-1.5 rounded-full bg-[#438BFF] husk-typing-dot" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#62D9FF] husk-typing-dot" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#438BFF] husk-typing-dot" />
          </span>
        </div>
      )}
    </div>
  );
};
