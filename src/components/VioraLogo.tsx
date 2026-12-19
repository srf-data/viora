import React, { useId } from 'react';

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
  const gradId = useId();
  const iconDim = size === 'lg' ? 44 : size === 'sm' ? 30 : 36;
  const textSize = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-[22px]';

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2.5 select-none">
        <svg
          width={iconDim}
          height={iconDim}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0"
          aria-label="Viora"
        >
          <defs>
            <linearGradient id={gradId} x1="12" y1="14" x2="48" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="55%" stopColor="#9B6DFF" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="18" fill="#1D172E" />
          <path
            d="M14.5 18.5H23.2L31.4 39.2L40.4 20.8L48.6 16.5L35.4 47.6C34.5 49.6 31.6 49.6 30.7 47.6L14.5 18.5Z"
            fill={`url(#${gradId})`}
          />
          <circle cx="48.5" cy="11.5" r="4" fill="#C4B5FD" />
        </svg>

        {!compact && (
          <span className={`font-display font-bold tracking-tight ${textSize} leading-none flex items-baseline`}>
            <span style={{ color: 'var(--text-primary)' }}>viora</span>
            <span className="ml-0.5 inline-block w-1.5 h-1.5 rounded-full bg-[#a78bfa]" />
          </span>
        )}
      </div>
      {showTagline && !compact && (
        <p className="text-xs mt-1.5 tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Sua vida financeira, em equilíbrio.
        </p>
      )}
    </div>
  );
};
