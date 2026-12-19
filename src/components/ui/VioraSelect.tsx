import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface VioraSelectOption {
  value: string;
  label: string;
  group?: string;
  colorDot?: string;
}

interface VioraSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: VioraSelectOption[];
  placeholder?: string;
  className?: string;
  compact?: boolean;
  align?: 'left' | 'right';
}

export const VioraSelect: React.FC<VioraSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Selecionar...',
  className = '',
  compact = false,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Group options preserving order
  const groups = React.useMemo(() => {
    const map = new Map<string, VioraSelectOption[]>();
    for (const opt of options) {
      const g = opt.group ?? '';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(opt);
    }
    return Array.from(map.entries());
  }, [options]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`viora-input w-full flex items-center justify-between gap-2 text-left cursor-pointer transition-all ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
        style={{
          borderColor: open ? 'var(--accent-primary)' : undefined,
        }}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selected?.colorDot && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selected.colorDot }}
            />
          )}
          <span
            className="truncate"
            style={{ color: selected ? 'var(--text-primary)' : 'var(--text-muted)' }}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={compact ? 12 : 14}
          strokeWidth={1.7}
          className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>

      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} mt-1.5 z-50 min-w-full w-max max-w-[260px] max-h-60 overflow-y-auto p-1.5 rounded-2xl border animate-fade-up`}
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          {groups.map(([groupName, items]) => (
            <div key={groupName || '__default'}>
              {groupName && (
                <div
                  className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {groupName}
                </div>
              )}
              {items.map((opt) => {
                const isActive = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-left transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                      color: isActive ? 'var(--accent-secondary)' : 'var(--text-primary)',
                      fontWeight: isActive ? 600 : 400,
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      {opt.colorDot && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.colorDot }}
                        />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isActive && <Check size={13} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
