import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Flame,
  Landmark,
  Plus,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { PaymentMethod, Transaction, TransactionType } from '../types/finance';
import {
  computeCardDueDateISO,
  formatBRL,
  formatCompactBRL,
  formatDateBR,
  formatShortDateBR,
  getTodayISO,
  MONTH_LABELS_PT,
} from '../utils/formatters';
import { VioraSelect } from '../components/ui/VioraSelect';

interface CalendarPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import', txType?: TransactionType) => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function isRedemptionTx(tx: Transaction): boolean {
  if ((tx.tags ?? []).includes('resgate')) return true;
  if (tx.subcategory === 'Resgate de Investimentos') return true;
  const norm = tx.description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /^resgate\b/.test(norm);
}

interface CalendarInvoiceEvent {
  id: string;
  cardId: string;
  cardName: string;
  dueDate: string;
  linkedAccountId?: string;
  amount: number;
  count: number;
  txIds: string[];
}

export const CalendarPage: React.FC<CalendarPageProps> = ({ onOpenQuickEntry }) => {
  const {
    transactions,
    categories,
    accounts,
    cards,
    privacyMode,
    setActiveNav,
    setSelectedCardId,
    toggleTransactionStatus,
    payCardInvoice,
    getAccountBalance,
  } = useFinance();

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [mode, setMode] = useState<'calendar' | 'heatmap'>('calendar');
  const [selectedDayISO, setSelectedDayISO] = useState<string>(getTodayISO());

  // Controlled Pay Invoice Modal
  const [payTarget, setPayTarget] = useState<CalendarInvoiceEvent | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('pix');

  useEffect(() => {
    if (!payTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPayTarget(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [payTarget]);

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

  // Project Credit Card Invoice Due Events & Closing Days for the displayed month
  const { invoicesByDay, closingsByDay, totalMonthInvoicesDue } = useMemo(() => {
    const invMap = new Map<string, CalendarInvoiceEvent[]>();
    const closeMap = new Map<string, string[]>();
    let totalDue = 0;
    const maxDay = new Date(year, month + 1, 0).getDate();

    for (const card of cards) {
      // Closing day marker
      const safeClose = Math.min(Math.max(1, card.closingDay), maxDay);
      const closeISO = `${monthPrefix}-${String(safeClose).padStart(2, '0')}`;
      const existingCloses = closeMap.get(closeISO) ?? [];
      existingCloses.push(card.name);
      closeMap.set(closeISO, existingCloses);

      // Due day open invoice calculation
      const safeDue = Math.min(Math.max(1, card.dueDay), maxDay);
      const dueISO = `${monthPrefix}-${String(safeDue).padStart(2, '0')}`;

      let pendingTotal = 0;
      const txIds: string[] = [];

      for (const t of transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7);
        if (txDueYM !== monthPrefix) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === card.id && (sp.status ?? t.status) === 'pending') {
              pendingTotal += sp.amount;
              if (!txIds.includes(t.id)) txIds.push(t.id);
            }
          }
          continue;
        }

        if (t.cardId !== card.id || t.status !== 'pending') continue;
        if (t.paymentMethod === 'debit' && card.kind !== 'credit') continue;
        if (!(t.paymentMethod === 'credit' || card.kind === 'credit')) continue;
        pendingTotal += t.amount;
        txIds.push(t.id);
      }

      const partialPaid = transactions
        .filter((t) => {
          if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== card.id) {
            return false;
          }
          if (!t.tags.includes('fatura_parcial')) return false;
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          return ymTag ? ymTag === `fatura_ym:${monthPrefix}` : false;
        })
        .reduce((s, t) => s + t.amount, 0);

      const netAmt = Math.max(0, Math.round((pendingTotal - partialPaid) * 100) / 100);
      if (netAmt > 0.01) {
        const list = invMap.get(dueISO) ?? [];
        list.push({
          id: `cal_inv_${card.id}_${dueISO}`,
          cardId: card.id,
          cardName: card.name,
          dueDate: dueISO,
          linkedAccountId: card.linkedAccountId,
          amount: netAmt,
          count: txIds.length,
          txIds,
        });
        invMap.set(dueISO, list);
        totalDue += netAmt;
      }
    }

    return {
      invoicesByDay: invMap,
      closingsByDay: closeMap,
      totalMonthInvoicesDue: Math.round(totalDue * 100) / 100,
    };
  }, [cards, transactions, year, month, monthPrefix]);

  const dailyStats = useMemo(() => {
    const map = new Map<
      string,
      { income: number; expense: number; pendingBills: number; count: number }
    >();
    let maxExpense = 0;
    let maxExpenseDayISO: string | null = null;
    let totalMonthIncome = 0;
    let totalMonthExpense = 0;
    let totalMonthPendingBills = 0;
    let daysWithExpense = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(monthPrefix)) continue;
      const cur = map.get(tx.date) ?? { income: 0, expense: 0, pendingBills: 0, count: 0 };
      cur.count += 1;
      if (tx.type === 'income' && !isRedemptionTx(tx)) {
        cur.income += tx.amount;
        totalMonthIncome += tx.amount;
      } else if (tx.type === 'expense') {
        cur.expense += tx.amount;
        const card = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
        const isCredit = tx.paymentMethod === 'credit' || card?.kind === 'credit';
        if (tx.status === 'pending' && !isCredit) {
          cur.pendingBills += tx.amount;
          totalMonthPendingBills += tx.amount;
        }
      }
      map.set(tx.date, cur);
    }

    for (const [iso, v] of map.entries()) {
      if (v.expense > 0) {
        daysWithExpense += 1;
        totalMonthExpense += v.expense;
        if (v.expense > maxExpense) {
          maxExpense = v.expense;
          maxExpenseDayISO = iso;
        }
      }
    }

    return {
      map,
      maxExpense,
      maxExpenseDayISO,
      totalMonthIncome,
      totalMonthExpense,
      totalMonthPendingBills,
      avgActiveDay: daysWithExpense > 0 ? totalMonthExpense / daysWithExpense : 0,
    };
  }, [transactions, cards, monthPrefix]);

  const selectedDayTransactions = useMemo(
    () => transactions.filter((t) => t.date === selectedDayISO),
    [transactions, selectedDayISO]
  );
  const selectedDayInvoices = invoicesByDay.get(selectedDayISO) ?? [];
  const selectedDayClosings = closingsByDay.get(selectedDayISO) ?? [];

  const goToday = () => {
    const t = new Date();
    setYear(t.getFullYear());
    setMonth(t.getMonth());
    setSelectedDayISO(getTodayISO());
  };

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

  const getHeatInfo = (expense: number): { bg: string; strong: boolean } => {
    if (expense <= 0 || dailyStats.maxExpense <= 0) return { bg: 'transparent', strong: false };
    const ratio = expense / dailyStats.maxExpense;
    if (ratio < 0.25) return { bg: 'rgba(139, 92, 246, 0.16)', strong: false };
    if (ratio < 0.5) return { bg: 'rgba(139, 92, 246, 0.32)', strong: false };
    if (ratio < 0.78) return { bg: 'rgba(139, 92, 246, 0.58)', strong: true };
    return { bg: 'rgba(124, 58, 237, 0.85)', strong: true };
  };

  const openPayModal = (inv: CalendarInvoiceEvent) => {
    setPayTarget(inv);
    setPayAccountId(inv.linkedAccountId || accounts[0]?.id || '');
    setPayAmountInput(inv.amount.toFixed(2).replace('.', ','));
    setPayDate(getTodayISO());
    setPayMethod('pix');
  };

  const handleConfirmPayInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const cleaned = payAmountInput.replace(/[R$\s]/g, '').trim();
    const amt =
      cleaned.includes(',') && cleaned.includes('.')
        ? parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
        : parseFloat(cleaned.replace(',', '.')) || 0;
    if (amt <= 0) return;

    payCardInvoice({
      cardId: payTarget.cardId,
      cardName: payTarget.cardName,
      dueDate: payTarget.dueDate,
      amount: amt,
      linkedAccountId: payAccountId || payTarget.linkedAccountId || accounts[0]?.id,
      txIds: payTarget.txIds,
      date: payDate || getTodayISO(),
      paymentMethod: payMethod,
    });
    setPayTarget(null);
  };

  const todayISO = getTodayISO();
  const isViewingCurrentMonth =
    year === now.getFullYear() && month === now.getMonth() && selectedDayISO === todayISO;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Calendário Financeiro &amp; Mapa de Calor</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Visualize entradas, vencimentos de contas e faturas de cartões e a intensidade dos gastos dia a dia.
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={prevMonth}
                className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)' }}
                aria-label="Mês anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <h3 className="font-display text-sm font-bold min-w-[64px] text-center">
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
                aria-label="Próximo mês"
              >
                <ChevronRight size={16} />
              </button>

              {!isViewingCurrentMonth && (
                <button
                  type="button"
                  onClick={goToday}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                >
                  Hoje
                </button>
              )}
            </div>

            {mode === 'heatmap' ? (
              <div className="hidden sm:flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                <span>Menor gasto</span>
                {[0.16, 0.32, 0.58, 0.85].map((op) => (
                  <span
                    key={op}
                    className="w-3 h-3 rounded-sm"
                    style={{ backgroundColor: `rgba(139, 92, 246, ${op})` }}
                  />
                ))}
                <span>Maior gasto</span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-3 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent-primary)' }} />
                  Venc. fatura
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Conta pendente
                </span>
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
                return <div key={`empty_${idx}`} className="h-16 sm:h-[74px] rounded-xl" />;
              }
              const stat = dailyStats.map.get(cell.iso);
              const dayInvs = invoicesByDay.get(cell.iso) ?? [];
              const dayInvTotal = dayInvs.reduce((s, x) => s + x.amount, 0);
              const isSelected = selectedDayISO === cell.iso;
              const isToday = cell.iso === todayISO;
              const heat = getHeatInfo(stat?.expense ?? 0);

              return (
                <button
                  key={cell.iso}
                  onClick={() => setSelectedDayISO(cell.iso!)}
                  className="h-16 sm:h-[74px] p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between text-left transition-all cursor-pointer overflow-hidden"
                  style={{
                    backgroundColor:
                      mode === 'heatmap'
                        ? heat.bg !== 'transparent'
                          ? heat.bg
                          : 'var(--bg-card-elevated)'
                        : 'var(--bg-card-elevated)',
                    borderColor: isSelected
                      ? 'var(--accent-primary)'
                      : isToday
                      ? 'var(--accent-secondary)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between w-full gap-1">
                    <span
                      className="text-[11px] font-semibold tabular-nums"
                      style={{
                        color:
                          mode === 'heatmap' && heat.strong
                            ? '#ffffff'
                            : isToday
                            ? 'var(--accent-secondary)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="flex items-center gap-1">
                      {dayInvTotal > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                          title={`Fatura(s) vencendo: ${formatBRL(dayInvTotal, privacyMode)}`}
                        />
                      )}
                      {stat && stat.pendingBills > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="Conta pendente" />
                      )}
                    </div>
                  </div>

                  {mode === 'calendar' && (
                    <div className="space-y-0.5 w-full overflow-hidden">
                      {dayInvTotal > 0 && (
                        <div
                          className="text-[8.5px] font-semibold truncate tabular-nums px-1 rounded"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-secondary)',
                          }}
                        >
                          Fat {privacyMode ? '••' : Math.round(dayInvTotal)}
                        </div>
                      )}
                      {stat && stat.income > 0 && (
                        <div className="text-[9px] font-semibold truncate tabular-nums" style={{ color: 'var(--income)' }}>
                          +{privacyMode ? '••' : Math.round(stat.income)}
                        </div>
                      )}
                      {stat && stat.expense > 0 && (
                        <div className="text-[9px] font-semibold truncate tabular-nums" style={{ color: 'var(--expense)' }}>
                          -{privacyMode ? '••' : Math.round(stat.expense)}
                        </div>
                      )}
                    </div>
                  )}

                  {stat && mode === 'heatmap' && stat.expense > 0 && (
                    <div
                      className="text-[9px] font-semibold truncate tabular-nums"
                      style={{ color: heat.strong ? '#ffffff' : 'var(--text-primary)' }}
                    >
                      {privacyMode ? '••' : `R$${Math.round(stat.expense)}`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Side: Selected Day Details & Month Summary */}
        <div className="lg:col-span-4 space-y-4">
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Dia {formatDateBR(selectedDayISO)}</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {selectedDayTransactions.length} lançamento(s)
                  {selectedDayInvoices.length > 0 && ` · ${selectedDayInvoices.length} fatura(s)`}
                </p>
              </div>
              <button
                onClick={() => onOpenQuickEntry('smart', 'expense')}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <Plus size={13} /> Lançar
              </button>
            </div>

            {/* Closing day note */}
            {selectedDayClosings.length > 0 && (
              <div
                className="px-3 py-2 rounded-xl text-[11px] flex items-center gap-2"
                style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
              >
                <CreditCard size={13} style={{ color: 'var(--accent-secondary)' }} />
                <span>
                  Fechamento de fatura: <strong>{selectedDayClosings.join(', ')}</strong>
                </span>
              </div>
            )}

            {/* Credit Card Invoices due on this day */}
            {selectedDayInvoices.length > 0 && (
              <div className="space-y-2">
                {selectedDayInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-3 rounded-xl border space-y-2"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-primary)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CreditCard size={14} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            Vencimento Fatura {inv.cardName}
                          </div>
                          <div className="text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                            {inv.count} {inv.count === 1 ? 'compra' : 'compras'} em aberto
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums shrink-0">
                        {formatBRL(inv.amount, privacyMode)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCardId(inv.cardId);
                          setActiveNav('cards');
                        }}
                        className="text-[11px] font-medium hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-secondary)' }}
                      >
                        Ver itens em Cartões
                      </button>
                      <button
                        type="button"
                        onClick={() => openPayModal(inv)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      >
                        <CheckCircle2 size={12} /> Pagar fatura
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Day transactions */}
            {selectedDayTransactions.length === 0 && selectedDayInvoices.length === 0 ? (
              <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhuma movimentação ou vencimento neste dia.
              </p>
            ) : (
              selectedDayTransactions.length > 0 && (
                <div className="space-y-2 max-h-[320px] overflow-y-auto viora-thin-scroll pr-0.5">
                  {selectedDayTransactions.map((tx) => {
                    const cat = categories.find((c) => c.id === tx.categoryId);
                    const card = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
                    const isCreditPurchase =
                      tx.type === 'expense' && (tx.paymentMethod === 'credit' || card?.kind === 'credit');
                    const isOF = tx.source === 'open_finance' || (tx.tags ?? []).includes('open_finance');
                    const subtitle =
                      tx.type === 'invoice_payment'
                        ? 'Pagamento de Fatura'
                        : tx.type === 'transfer'
                        ? isRedemptionTx(tx)
                          ? 'Resgate de Investimento'
                          : 'Transferência'
                        : `${cat?.name ?? 'Geral'}${card ? ` · ${card.name}` : ''}`;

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
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-medium truncate">{tx.description}</span>
                            {isOF && (
                              <Landmark size={10} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                            )}
                          </div>
                          <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {subtitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="font-semibold tabular-nums whitespace-nowrap"
                            style={{
                              color:
                                tx.type === 'income'
                                  ? 'var(--income)'
                                  : tx.type === 'expense'
                                  ? 'var(--text-primary)'
                                  : 'var(--accent-secondary)',
                            }}
                          >
                            {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}{' '}
                            {formatBRL(tx.amount, privacyMode)}
                          </span>
                          {isCreditPurchase ? (
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold"
                              style={{
                                backgroundColor:
                                  tx.status === 'completed' ? 'var(--income-soft)' : 'var(--warning-soft)',
                                color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                              }}
                              title="Quitado ao pagar a fatura do cartão"
                            >
                              {tx.status === 'completed' ? 'Fatura paga' : 'Na fatura'}
                            </span>
                          ) : (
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
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </div>

          {/* Month & Heatmap Summary Card */}
          <div className="viora-card p-4 space-y-2.5 text-xs">
            <h4 className="font-semibold">
              Resumo de {MONTH_LABELS_PT[month]}/{year}
            </h4>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Receitas do mês</span>
              <span className="font-semibold" style={{ color: 'var(--income)' }}>
                {formatBRL(dailyStats.totalMonthIncome, privacyMode)}
              </span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Despesas do mês</span>
              <span className="font-semibold">{formatBRL(dailyStats.totalMonthExpense, privacyMode)}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Faturas a vencer no mês</span>
              <span className="font-semibold" style={{ color: 'var(--accent-secondary)' }}>
                {formatBRL(totalMonthInvoicesDue, privacyMode)}
              </span>
            </div>
            {dailyStats.totalMonthPendingBills > 0 && (
              <div className="flex justify-between tabular-nums">
                <span style={{ color: 'var(--text-muted)' }}>Contas/Boletos pendentes</span>
                <span className="font-semibold" style={{ color: 'var(--warning)' }}>
                  {formatBRL(dailyStats.totalMonthPendingBills, privacyMode)}
                </span>
              </div>
            )}
            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex justify-between tabular-nums">
                <span style={{ color: 'var(--text-muted)' }}>Média por dia com gasto</span>
                <span className="font-semibold">{formatBRL(dailyStats.avgActiveDay, privacyMode)}</span>
              </div>
              <div className="flex justify-between items-center tabular-nums">
                <span style={{ color: 'var(--text-muted)' }}>Maior gasto em um dia</span>
                {dailyStats.maxExpenseDayISO ? (
                  <button
                    type="button"
                    onClick={() => setSelectedDayISO(dailyStats.maxExpenseDayISO!)}
                    className="font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--accent-secondary)' }}
                    title="Clique para ir até este dia"
                  >
                    {formatCompactBRL(dailyStats.maxExpense, privacyMode)} ({formatShortDateBR(dailyStats.maxExpenseDayISO)})
                  </button>
                ) : (
                  <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {formatBRL(0, privacyMode)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controlled Pay Invoice Modal */}
      {payTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setPayTarget(null)}
          >
            <form
              onSubmit={handleConfirmPayInvoice}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                  >
                    <CreditCard size={17} />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      Pagar Fatura {payTarget.cardName}
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Vencimento {formatDateBR(payTarget.dueDate)} · Total aberto{' '}
                      {formatBRL(payTarget.amount, privacyMode)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Conta pagadora
                  </label>
                  <VioraSelect
                    value={payAccountId}
                    onChange={setPayAccountId}
                    options={accounts.map((a) => ({
                      value: a.id,
                      label: `${a.name} (${formatBRL(getAccountBalance(a.id), privacyMode)})`,
                      colorDot: a.color,
                    }))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Valor pago (total ou parcial)
                    </label>
                    <input
                      type="text"
                      required
                      value={payAmountInput}
                      onChange={(e) => setPayAmountInput(e.target.value)}
                      className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Forma de pagamento
                    </label>
                    <VioraSelect
                      value={payMethod}
                      onChange={(v) => setPayMethod(v as PaymentMethod)}
                      options={[
                        { value: 'pix', label: 'Pix' },
                        { value: 'debit', label: 'Débito em conta' },
                        { value: 'boleto', label: 'Boleto' },
                        { value: 'transfer', label: 'Transferência' },
                      ]}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Data do pagamento
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  <CheckCircle2 size={14} /> Confirmar pagamento
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
