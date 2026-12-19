import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Plus,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { formatBRL, formatDateBR, getTodayISO, MONTH_LABELS_PT } from '../utils/formatters';
import { VioraSelect } from '../components/ui/VioraSelect';

interface CalendarPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import') => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const CalendarPage: React.FC<CalendarPageProps> = ({ onOpenQuickEntry }) => {
  const { transactions, categories, privacyMode, toggleTransactionStatus } = useFinance();

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [mode, setMode] = useState<'calendar' | 'heatmap'>('calendar');
  const [selectedDayISO, setSelectedDayISO] = useState<string>(getTodayISO());

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const daysGrid = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const totalDays = new Date(year, month + 1, 0).getDate();
    const startWeekday = firstDay.getDay();

    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [year, month, monthPrefix]);

  const dailyStats = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; pending: number; count: number }>();
    let maxExpense = 0;
    let totalMonthExpense = 0;
    let daysWithExpense = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(monthPrefix)) continue;
      const cur = map.get(tx.date) ?? { income: 0, expense: 0, pending: 0, count: 0 };
      cur.count += 1;
      if (tx.type === 'income') cur.income += tx.amount;
      if (tx.type === 'expense') {
        cur.expense += tx.amount;
        if (tx.status === 'pending') cur.pending += tx.amount;
      }
      map.set(tx.date, cur);
    }

    for (const v of map.values()) {
      if (v.expense > 0) {
        daysWithExpense += 1;
        totalMonthExpense += v.expense;
        if (v.expense > maxExpense) maxExpense = v.expense;
      }
    }

    return {
      map,
      maxExpense,
      totalMonthExpense,
      avgActiveDay: daysWithExpense > 0 ? totalMonthExpense / daysWithExpense : 0,
    };
  }, [transactions, monthPrefix]);

  const selectedDayTransactions = useMemo(
    () => transactions.filter((t) => t.date === selectedDayISO),
    [transactions, selectedDayISO]
  );

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const getHeatColor = (expense: number): string => {
    if (expense <= 0 || dailyStats.maxExpense <= 0) return 'transparent';
    const ratio = expense / dailyStats.maxExpense;
    if (ratio < 0.25) return 'rgba(139, 92, 246, 0.16)';
    if (ratio < 0.5) return 'rgba(139, 92, 246, 0.34)';
    if (ratio < 0.78) return 'rgba(139, 92, 246, 0.58)';
    return 'rgba(124, 58, 237, 0.85)';
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Calendário Financeiro & Mapa de Calor</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Visualize entradas, vencimentos e a intensidade dos seus gastos dia a dia.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <button
              onClick={() => setMode('calendar')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: mode === 'calendar' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'calendar' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <CalendarIcon size={13} /> Calendário
            </button>
            <button
              onClick={() => setMode('heatmap')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: mode === 'heatmap' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'heatmap' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Flame size={13} /> Mapa de Calor
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendar / Heatmap Card */}
        <div className="lg:col-span-8 viora-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={prevMonth}
                className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronLeft size={16} />
              </button>
              <h3 className="font-display text-sm font-bold min-w-[72px] text-center">
                {MONTH_LABELS_PT[month]}
              </h3>
              <div className="w-24">
                <VioraSelect
                  compact
                  value={String(year)}
                  onChange={(v) => setYear(parseInt(v, 10) || now.getFullYear())}
                  options={Array.from({ length: 11 }, (_, idx) => {
                    const y = now.getFullYear() - 6 + idx;
                    return { value: String(y), label: String(y) };
                  })}
                />
              </div>
              <button
                onClick={nextMonth}
                className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {mode === 'heatmap' && (
              <div className="hidden sm:flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                <span>Menor gasto</span>
                {[0.16, 0.34, 0.58, 0.85].map((op) => (
                  <span
                    key={op}
                    className="w-3 h-3 rounded-sm"
                    style={{ backgroundColor: `rgba(139, 92, 246, ${op})` }}
                  />
                ))}
                <span>Maior gasto</span>
              </div>
            )}
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 gap-1.5">
            {daysGrid.map((cell, idx) => {
              if (!cell.iso || !cell.dayNum) {
                return <div key={`empty_${idx}`} className="h-14 sm:h-16 rounded-xl" />;
              }
              const stat = dailyStats.map.get(cell.iso);
              const isSelected = selectedDayISO === cell.iso;
              const isToday = cell.iso === getTodayISO();

              return (
                <button
                  key={cell.iso}
                  onClick={() => setSelectedDayISO(cell.iso!)}
                  className="h-14 sm:h-16 p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor:
                      mode === 'heatmap'
                        ? getHeatColor(stat?.expense ?? 0) || 'var(--bg-card-elevated)'
                        : 'var(--bg-card-elevated)',
                    borderColor: isSelected
                      ? 'var(--accent-primary)'
                      : isToday
                      ? 'var(--accent-secondary)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className="text-[11px] font-semibold tabular-nums"
                      style={{ color: isToday ? 'var(--accent-secondary)' : 'var(--text-primary)' }}
                    >
                      {cell.dayNum}
                    </span>
                    {stat && stat.pending > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="Conta pendente" />
                    )}
                  </div>

                  {stat && mode === 'calendar' && (
                    <div className="space-y-0.5 w-full overflow-hidden">
                      {stat.income > 0 && (
                        <div className="text-[9px] font-semibold truncate tabular-nums" style={{ color: 'var(--income)' }}>
                          +{privacyMode ? '••' : Math.round(stat.income)}
                        </div>
                      )}
                      {stat.expense > 0 && (
                        <div className="text-[9px] font-semibold truncate tabular-nums" style={{ color: 'var(--expense)' }}>
                          -{privacyMode ? '••' : Math.round(stat.expense)}
                        </div>
                      )}
                    </div>
                  )}

                  {stat && mode === 'heatmap' && stat.expense > 0 && (
                    <div className="text-[9px] font-semibold truncate tabular-nums text-white/90">
                      {privacyMode ? '••' : `R$${Math.round(stat.expense)}`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Side: Selected Day Details & Heatmap Stats */}
        <div className="lg:col-span-4 space-y-4">
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Dia {formatDateBR(selectedDayISO)}</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {selectedDayTransactions.length} lançamento(s)
                </p>
              </div>
              <button
                onClick={() => onOpenQuickEntry('smart')}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <Plus size={13} /> Lançar
              </button>
            </div>

            {selectedDayTransactions.length === 0 ? (
              <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhuma movimentação registrada neste dia.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedDayTransactions.map((tx) => {
                  const cat = categories.find((c) => c.id === tx.categoryId);
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs"
                      style={{
                        backgroundColor: 'var(--bg-card-elevated)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{tx.description}</div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {cat?.name ?? 'Geral'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="font-semibold tabular-nums"
                          style={{ color: tx.type === 'income' ? 'var(--income)' : 'var(--text-primary)' }}
                        >
                          {tx.type === 'income' ? '+' : '-'} {formatBRL(tx.amount, privacyMode)}
                        </span>
                        <button
                          onClick={() => toggleTransactionStatus(tx.id)}
                          className="p-1 rounded-lg cursor-pointer"
                          style={{
                            color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                          }}
                          title={tx.status === 'completed' ? 'Pago' : 'Marcar como pago'}
                        >
                          <CheckCircle2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="viora-card p-4 space-y-2.5 text-xs">
            <h4 className="font-semibold">Resumo do Mapa de Calor</h4>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Total gasto no mês</span>
              <span className="font-semibold">{formatBRL(dailyStats.totalMonthExpense, privacyMode)}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Média por dia com gasto</span>
              <span className="font-semibold">{formatBRL(dailyStats.avgActiveDay, privacyMode)}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Maior gasto em um dia</span>
              <span className="font-semibold" style={{ color: 'var(--accent-secondary)' }}>
                {formatBRL(dailyStats.maxExpense, privacyMode)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
