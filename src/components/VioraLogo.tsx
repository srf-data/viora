import React from 'react';
import { useFinance } from '../store/financeStore';

interface VioraLogoProps {
  compact?: boolean;
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const VioraLogo: React.FC<VioraLogoProps> = ({
  compact = false,
  showTagline = false,
  size = 'md',
}) => {
  const { theme } = useFinance();

  const iconHeight = size === 'lg' ? 38 : size === 'sm' ? 24 : 30;
  const logoHeight = size === 'lg' ? 42 : size === 'sm' ? 28 : 34;

  const src = compact
    ? '/viora-icon.svg'
    : theme === 'light'
    ? '/viora-logo-light.svg'
    : '/viora-logo-dark.svg';

  return (
    <div className="flex flex-col shrink-0">
      <div className="flex items-center select-none shrink-0">
        <img
          src={src}
          alt="Viora"
          draggable={false}
          style={{
            height: `${compact ? iconHeight : logoHeight}px`,
            width: compact ? `${Math.round(iconHeight * 1.24)}px` : 'auto',
            maxWidth: 'none',
          }}
          className="object-contain shrink-0 block"
        />
      </div>
      {showTagline && !compact && (
        <p className="text-xs mt-1.5 tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Sua vida financeira, em equilíbrio.
        </p>
      )}
    </div>
  );
};
