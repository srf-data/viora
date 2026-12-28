import React from 'react';
import { BankCard, BankInstitution, CardBrand } from '../types/finance';
import { formatBRL } from '../utils/formatters';

interface BankTheme {
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  textColor: string;
  mark: string;
}

export const BANK_THEMES: Record<BankInstitution, BankTheme> = {
  itau: {
    label: 'Itaú',
    bgFrom: '#1c1824',
    bgTo: '#3a2210',
    accent: '#ec7000',
    textColor: '#ffffff',
    mark: 'itaú',
  },
  nubank: {
    label: 'Nubank',
    bgFrom: '#4c0c7a',
    bgTo: '#820ad1',
    accent: '#d8b4fe',
    textColor: '#ffffff',
    mark: 'nu',
  },
  btg: {
    label: 'BTG Pactual',
    bgFrom: '#0a162c',
    bgTo: '#162d54',
    accent: '#60a5fa',
    textColor: '#ffffff',
    mark: 'BTG',
  },
  santander: {
    label: 'Santander',
    bgFrom: '#6e0d12',
    bgTo: '#b8141c',
    accent: '#fca5a5',
    textColor: '#ffffff',
    mark: 'Santander',
  },
  bradesco: {
    label: 'Bradesco',
    bgFrom: '#5c0c20',
    bgTo: '#9c1434',
    accent: '#fda4af',
    textColor: '#ffffff',
    mark: 'bradesco',
  },
  bb: {
    label: 'Banco do Brasil',
    bgFrom: '#172554',
    bgTo: '#1e3a8a',
    accent: '#facc15',
    textColor: '#ffffff',
    mark: 'BB',
  },
  caixa: {
    label: 'Caixa',
    bgFrom: '#0b3668',
    bgTo: '#005ca9',
    accent: '#f97316',
    textColor: '#ffffff',
    mark: 'CAIXA',
  },
  inter: {
    label: 'Inter',
    bgFrom: '#2b190c',
    bgTo: '#b84b00',
    accent: '#ff7a00',
    textColor: '#ffffff',
    mark: 'inter',
  },
  c6: {
    label: 'C6 Bank',
    bgFrom: '#141418',
    bgTo: '#27272e',
    accent: '#e4e4e7',
    textColor: '#ffffff',
    mark: 'C6',
  },
  outro: {
    label: 'Viora',
    bgFrom: '#241744',
    bgTo: '#4c2889',
    accent: '#c4b5fd',
    textColor: '#ffffff',
    mark: 'viora',
  },
};

function renderBrandSvg(brand: CardBrand) {
  if (brand === 'mastercard') {
    return (
      <svg width="36" height="22" viewBox="0 0 36 22" fill="none">
        <circle cx="13" cy="11" r="9" fill="#EB001B" fillOpacity="0.88" />
        <circle cx="23" cy="11" r="9" fill="#F79E1B" fillOpacity="0.88" />
      </svg>
    );
  }
  if (brand === 'visa') {
    return (
      <span className="font-display font-extrabold italic text-base tracking-tight text-white/95">
        VISA
      </span>
    );
  }
  if (brand === 'elo') {
    return (
      <span className="font-display font-bold text-sm tracking-wide text-white/95">
        elo
      </span>
    );
  }
  return (
    <span className="font-display font-bold text-xs tracking-widest text-white/90">
      AMEX
    </span>
  );
}

interface BankCardVisualProps {
  card: BankCard | null;
  displayLabel: string;
  displayAmount: number;
  subtitle?: string;
  privacyMode?: boolean;
  compact?: boolean;
  onClick?: () => void;
  selected?: boolean;
}

export const BankCardVisual: React.FC<BankCardVisualProps> = ({
  card,
  displayLabel,
  displayAmount,
  subtitle,
  privacyMode = false,
  compact = false,
  onClick,
  selected = false,
}) => {
  const theme = card ? BANK_THEMES[card.institution] : BANK_THEMES.outro;
  const customBg = card?.color;

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden rounded-[20px] select-none transition-all duration-200 flex flex-col justify-between aspect-[1.62/1] w-full ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      } ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''}`}
      style={{
        background: customBg
          ? `linear-gradient(135deg, ${customBg} 0%, #171226 100%)`
          : `linear-gradient(135deg, ${theme.bgFrom} 0%, ${theme.bgTo} 100%)`,
        color: theme.textColor,
        boxShadow: selected
          ? `0 0 0 2px var(--accent-secondary), 0 12px 28px -10px rgba(0,0,0,0.45)`
          : '0 10px 26px -12px rgba(0,0,0,0.45)',
      }}
    >
      {/* Subtle geometric SVG accent */}
      <svg
        className="absolute -right-8 -bottom-10 w-40 h-40 opacity-[0.12] pointer-events-none"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="100" cy="100" r="88" stroke={theme.accent} strokeWidth="18" />
        <circle cx="100" cy="100" r="52" stroke="white" strokeWidth="10" />
      </svg>

      {/* Top Row: Institution + Contactless */}
      <div className="flex items-center justify-between gap-2 relative z-10">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: theme.accent }}
          />
          <span className="font-display font-bold text-[13px] tracking-tight text-white/95 truncate">
            {card ? card.name : 'Visão Consolidada'}
          </span>
        </div>

        {/* Contactless SVG */}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-white/60 shrink-0">
          <path d="M8.5 15.5a5 5 0 0 0 0-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M12 18a8.5 8.5 0 0 0 0-12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M15.5 20.5a12 12 0 0 0 0-17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>

      {/* Middle: Amount */}
      <div className="relative z-10 my-auto py-1">
        <p className="text-[10px] font-medium uppercase tracking-wider text-white/65">
          {displayLabel}
        </p>
        <p className={`font-display font-bold tabular-nums leading-tight ${compact ? 'text-lg' : 'text-[22px]'} mt-0.5`}>
          {formatBRL(displayAmount, privacyMode)}
        </p>
        {subtitle && (
          <p className="text-[10px] text-white/70 mt-0.5 truncate">{subtitle}</p>
        )}
      </div>

      {/* Bottom Row: Digits / Metadata + Brand */}
      <div className="flex items-end justify-between gap-2 relative z-10">
        <div className="flex items-center gap-3 text-[11px] text-white/80 tabular-nums min-w-0">
          {card ? (
            <>
              <span className="shrink-0">•••• {card.lastFour || '0000'}</span>
              <span className="text-[10px] text-white/60 truncate">
                Venc. {String(card.dueDay).padStart(2, '0')}
              </span>
            </>
          ) : (
            <span className="text-[10px] text-white/70 truncate">Todas as contas e cartões</span>
          )}
        </div>

        <div className="shrink-0">
          {card ? (
            renderBrandSvg(card.brand)
          ) : (
            <span className="font-display font-bold text-xs tracking-wide text-violet-200">
              viora.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const BankBrandBadge: React.FC<{ institution: BankInstitution; size?: number }> = ({
  institution,
  size = 42,
}) => {
  const s = `${size}px`;

  switch (institution) {
    case 'nubank':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #820AD1 0%, #6107A8 100%)' }}
          aria-label="Nubank"
        >
          <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 40 24" fill="none">
            <path
              d="M3 20V9.5C3 5.9 5.6 3.5 9 3.5C12.4 3.5 15 5.9 15 9.5V20M15 20V9.5C15 5.9 17.6 3.5 21 3.5"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M23 4V14.5C23 18.1 25.6 20.5 29 20.5C32.4 20.5 35 18.1 35 14.5V4"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'itau':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #FF6D00 0%, #EC7000 100%)' }}
          aria-label="Itaú"
        >
          <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 40 40" fill="none">
            <rect x="3" y="3" width="34" height="34" rx="8" fill="#003399" />
            <text
              x="20"
              y="26"
              textAnchor="middle"
              fill="#FFD500"
              fontFamily="Inter, system-ui, sans-serif"
              fontWeight="800"
              fontSize="13.5"
              letterSpacing="-0.5"
            >
              itaú
            </text>
          </svg>
        </div>
      );

    case 'btg':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #001E62 0%, #0A2E7A 100%)' }}
          aria-label="BTG Pactual"
        >
          <svg width={size * 0.74} height={size * 0.74} viewBox="0 0 40 40" fill="none">
            <text
              x="20"
              y="22"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily="Inter, system-ui, sans-serif"
              fontWeight="800"
              fontSize="12"
              letterSpacing="0.4"
            >
              btg
            </text>
            <rect x="9" y="26" width="22" height="2" rx="1" fill="#60A5FA" />
          </svg>
        </div>
      );

    case 'inter':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #FF7A00 0%, #EA580C 100%)' }}
          aria-label="Inter"
        >
          <span className="font-display font-extrabold text-[11px] tracking-tight text-white">inter</span>
        </div>
      );

    case 'santander':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #EC0000 0%, #B91C1C 100%)' }}
          aria-label="Santander"
        >
          <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
            <path
              d="M12 3C12 7 9.5 8.5 9.5 11.5C9.5 13 10.5 14 12 14C13.5 14 14.5 13 14.5 11.5C14.5 8.5 12 7 12 3ZM6 14.5C6 17.8 8.7 20 12 20C15.3 20 18 17.8 18 14.5C18 12.2 16.5 10.5 15.2 9.5C15.8 11.2 15 13.5 12 13.5C9 13.5 8.2 11.2 8.8 9.5C7.5 10.5 6 12.2 6 14.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>
      );

    case 'bradesco':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #CC092F 0%, #991B1B 100%)' }}
          aria-label="Bradesco"
        >
          <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
            <path d="M5 17C5 11.5 8.5 8 12 8C15.5 8 19 11.5 19 17" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M9 17C9 13.8 10.5 12 12 12C13.5 12 15 13.8 15 17" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="12" cy="5.2" r="1.5" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'bb':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #FACC15 0%, #EAB308 100%)' }}
          aria-label="Banco do Brasil"
        >
          <span className="font-display font-black text-sm tracking-tight" style={{ color: '#0038A8' }}>
            BB
          </span>
        </div>
      );

    case 'caixa':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #005CA9 0%, #003F7D 100%)' }}
          aria-label="Caixa"
        >
          <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
            <path d="M6 6L18 18" stroke="#F97316" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M18 6L6 18" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'c6':
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm border border-white/15"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #18181B 0%, #27272A 100%)' }}
          aria-label="C6 Bank"
        >
          <span className="font-display font-extrabold text-xs tracking-tight text-white">C6</span>
        </div>
      );

    default:
      return (
        <div
          className="rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          style={{ width: s, height: s, background: 'linear-gradient(135deg, #1D172E 0%, #3B1D7A 100%)' }}
          aria-label="Viora"
        >
          <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 64 64" fill="none">
            <path
              d="M14.5 18.5H23.2L31.4 39.2L40.4 20.8L48.6 16.5L35.4 47.6C34.5 49.6 31.6 49.6 30.7 47.6L14.5 18.5Z"
              fill="#C4B5FD"
            />
            <circle cx="48.5" cy="11.5" r="4.2" fill="#E9D5FF" />
          </svg>
        </div>
      );
  }
};
