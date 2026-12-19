import React from 'react';
import { NavSection } from '../types/finance';

interface NavIconProps {
  section: NavSection;
  active?: boolean;
}

export const NavIcon: React.FC<NavIconProps> = ({ section, active = false }) => {
  const baseClass =
    'w-[19px] h-[19px] shrink-0 transition-transform duration-300 ease-out group-hover:scale-110';

  switch (section) {
    case 'dashboard':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={baseClass}>
          <rect
            x="3.5"
            y="3.5"
            width="7"
            height="7"
            rx="2"
            className="transition-transform duration-300 origin-center group-hover:-translate-y-[0.8px]"
            fill={active ? 'currentColor' : 'none'}
            fillOpacity={active ? 0.18 : 0}
          />
          <rect
            x="13.5"
            y="3.5"
            width="7"
            height="5"
            rx="2"
            className="transition-transform duration-300 origin-center group-hover:translate-x-[0.8px]"
          />
          <rect
            x="13.5"
            y="11.5"
            width="7"
            height="9"
            rx="2"
            className="transition-transform duration-300 origin-center group-hover:translate-y-[0.8px]"
            fill={active ? 'currentColor' : 'none'}
            fillOpacity={active ? 0.18 : 0}
          />
          <rect
            x="3.5"
            y="13.5"
            width="7"
            height="7"
            rx="2"
            className="transition-transform duration-300 origin-center group-hover:-translate-x-[0.8px]"
          />
        </svg>
      );

    case 'transactions':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={baseClass}>
          <g className="transition-transform duration-300 group-hover:translate-x-[1.5px]">
            <path d="M5 8.5h13.5" />
            <path d="M15 5l3.5 3.5L15 12" />
          </g>
          <g className="transition-transform duration-300 group-hover:-translate-x-[1.5px]">
            <path d="M19 15.5H5.5" />
            <path d="M9 12l-3.5 3.5L9 19" />
          </g>
        </svg>
      );

    case 'cards':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={`${baseClass} group-hover:-rotate-3`}>
          <rect
            x="2.75"
            y="5.25"
            width="18.5"
            height="13.5"
            rx="3"
            fill={active ? 'currentColor' : 'none'}
            fillOpacity={active ? 0.14 : 0}
          />
          <path d="M3 10h18" />
          <path d="M7 14.5h3.5" />
          <circle cx="16.5" cy="14.5" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'planning':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={baseClass}>
          <path d="M4 19.5h16" />
          <path
            d="M5.5 15l4.2-4.2 3.3 2.8 5.5-6.6"
            className="transition-transform duration-300 group-hover:-translate-y-[1px]"
          />
          <path
            d="M15.2 7h3.3v3.3"
            className="transition-transform duration-300 group-hover:translate-x-[0.8px] group-hover:-translate-y-[0.8px]"
          />
        </svg>
      );

    case 'goals':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={baseClass}>
          <circle cx="12" cy="12" r="8.5" />
          <circle
            cx="12"
            cy="12"
            r="4.8"
            className="transition-transform duration-300 origin-center group-hover:scale-90"
          />
          <circle
            cx="12"
            cy="12"
            r="1.4"
            fill="currentColor"
            stroke="none"
            className="transition-transform duration-300 origin-center group-hover:scale-125"
          />
        </svg>
      );

    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={`${baseClass} group-hover:-translate-y-[1px]`}>
          <rect
            x="3.5"
            y="5"
            width="17"
            height="15.5"
            rx="3"
            fill={active ? 'currentColor' : 'none'}
            fillOpacity={active ? 0.14 : 0}
          />
          <path d="M8 3.2v3.3M16 3.2v3.3M3.8 9.8h16.4" />
          <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
          <circle cx="12" cy="14" r="1" fill="currentColor" stroke="none" />
          <circle cx="15" cy="14" r="1" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'investments':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" className={baseClass}>
          <path
            d="M12 3.5L3.5 8l8.5 4.5L20.5 8 12 3.5z"
            fill={active ? 'currentColor' : 'none'}
            fillOpacity={active ? 0.18 : 0}
            className="transition-transform duration-300 group-hover:-translate-y-[1.2px]"
          />
          <path d="M3.5 12.2L12 16.7l8.5-4.5" />
          <path
            d="M3.5 16.2L12 20.7l8.5-4.5"
            className="transition-transform duration-300 group-hover:translate-y-[1.2px]"
          />
        </svg>
      );
  }
};
