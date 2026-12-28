import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; openUp: boolean }>({
    top: 0,
    left: 0,
    minWidth: 140,
    openUp: false,
  });

  const selected = options.find((o) => o.value === value);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuMaxH = 240;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuMaxH && rect.top > spaceBelow;
    const maxMenuW = Math.min(260, window.innerWidth - 24);
    const minWidth = Math.min(Math.max(rect.width, 150), maxMenuW);
    const effectiveW = Math.max(minWidth, Math.min(220, maxMenuW));
    let left = align === 'right' ? rect.right - minWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - effectiveW - 12));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setPos({ top, left, minWidth, openUp });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePosition();
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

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
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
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

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[9999] max-h-60 overflow-y-auto p-1.5 rounded-2xl border animate-fade-up"
            style={{
              top: pos.top,
              left: pos.left,
              minWidth: pos.minWidth,
              maxWidth: 'min(260px, calc(100vw - 24px))',
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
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
                      className="w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-xl text-xs text-left transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isActive ? 'var(--accent-soft)' : undefined,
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
          </div>,
          document.body
        )}
    </div>
  );
};
