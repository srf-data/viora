import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDateBR, getTodayISO } from '../../utils/formatters';

interface VioraDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  compact?: boolean;
  clearable?: boolean;
}

const MONTHS_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const VioraDatePicker: React.FC<VioraDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'Selecionar data',
  className = '',
  compact = false,
  clearable = true,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });

  const initialDate = value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date();

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [pickerView, setPickerView] = useState<'days' | 'months' | 'years'>('days');
  const [yearRangeStart, setYearRangeStart] = useState(initialDate.getFullYear() - 7);

  useEffect(() => {
    if (!open) setPickerView('days');
  }, [open]);

  useEffect(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split('-').map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
      setYearRangeStart(y - 7);
    }
  }, [value]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 268;
    const popH = 300;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH && rect.top > spaceBelow;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setPos({ top, left, openUp });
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
        popupRef.current &&
        !popupRef.current.contains(target)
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

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayISO = getTodayISO();

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDay = (day: number) => {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onChange(iso);
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`viora-input w-full flex items-center justify-between gap-2 text-left cursor-pointer ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          <CalendarIcon size={compact ? 12 : 14} strokeWidth={1.6} style={{ color: 'var(--accent-secondary)' }} className="shrink-0" />
          <span
            className="truncate tabular-nums"
            style={{ color: value ? 'var(--text-primary)' : 'var(--text-muted)' }}
          >
            {value ? formatDateBR(value) : placeholder}
          </span>
        </span>
        {clearable && value && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="p-0.5 rounded hover:bg-[var(--bg-hover)] shrink-0"
            style={{ color: 'var(--text-muted)' }}
            title="Limpar data"
          >
            <X size={11} />
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            className="fixed z-[9999] w-[268px] p-3.5 rounded-2xl border animate-fade-up"
            style={{
              top: pos.top,
              left: pos.left,
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            {/* Header Month & Year */}
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => {
                  if (pickerView === 'years') setYearRangeStart((s) => s - 12);
                  else if (pickerView === 'months') setViewYear((y) => y - 1);
                  else prevMonth();
                }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronLeft size={15} />
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPickerView((v) => (v === 'months' ? 'days' : 'months'))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    color: pickerView === 'months' ? 'var(--accent-secondary)' : 'var(--text-primary)',
                    backgroundColor: pickerView === 'months' ? 'var(--accent-soft)' : 'transparent',
                  }}
                  title="Selecionar mês"
                >
                  {MONTHS_FULL[viewMonth]}
                  <ChevronDown size={11} className="opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setYearRangeStart(viewYear - 7);
                    setPickerView((v) => (v === 'years' ? 'days' : 'years'));
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors"
                  style={{
                    backgroundColor: pickerView === 'years' ? 'var(--accent-primary)' : 'var(--bg-muted)',
                    color: pickerView === 'years' ? '#ffffff' : 'var(--accent-secondary)',
                  }}
                  title="Selecionar ano"
                >
                  {viewYear}
                  <ChevronDown size={11} className="opacity-80" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (pickerView === 'years') setYearRangeStart((s) => s + 12);
                  else if (pickerView === 'months') setViewYear((y) => y + 1);
                  else nextMonth();
                }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ChevronRight size={15} />
              </button>
            </div>

            {pickerView === 'years' ? (
              <div className="grid grid-cols-3 gap-1.5 py-1">
                {Array.from({ length: 12 }, (_, idx) => yearRangeStart + idx).map((yr) => {
                  const isActive = yr === viewYear;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setViewYear(yr);
                        setPickerView('days');
                      }}
                      className="py-2 rounded-xl text-xs font-semibold tabular-nums cursor-pointer transition-all hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isActive ? 'var(--accent-primary)' : 'var(--bg-muted)',
                        color: isActive ? '#ffffff' : 'var(--text-primary)',
                      }}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            ) : pickerView === 'months' ? (
              <div className="grid grid-cols-3 gap-1.5 py-1">
                {MONTHS_FULL.map((mName, idx) => {
                  const isActive = idx === viewMonth;
                  return (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => {
                        setViewMonth(idx);
                        setPickerView('days');
                      }}
                      className="py-2 rounded-xl text-xs font-medium cursor-pointer transition-all hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isActive ? 'var(--accent-primary)' : 'var(--bg-muted)',
                        color: isActive ? '#ffffff' : 'var(--text-primary)',
                      }}
                    >
                      {mName.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                {/* Weekday Row */}
                <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                  {WEEKDAYS.map((w) => (
                    <span key={w} className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      {w}
                    </span>
                  ))}
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 gap-1">
                  {cells.map((day, i) => {
                    if (!day) return <div key={`e_${i}`} className="h-7" />;
                    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const isSelected = iso === value;
                    const isToday = iso === todayISO;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => selectDay(day)}
                        className="h-7 w-full rounded-lg text-[11px] font-medium tabular-nums transition-all cursor-pointer flex items-center justify-center"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--accent-primary)'
                            : isToday
                            ? 'var(--accent-soft)'
                            : 'transparent',
                          color: isSelected
                            ? '#ffffff'
                            : isToday
                            ? 'var(--accent-secondary)'
                            : 'var(--text-primary)',
                          border: isToday && !isSelected ? '1px solid var(--accent-primary)' : '1px solid transparent',
                        }}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {/* Footer Shortcuts */}
            <div
              className="flex items-center justify-between mt-3 pt-2.5 border-t text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => {
                  onChange(todayISO);
                  setOpen(false);
                }}
                className="font-semibold cursor-pointer hover:underline"
                style={{ color: 'var(--accent-secondary)' }}
              >
                Hoje
              </button>
              {clearable && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="cursor-pointer hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Limpar
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
