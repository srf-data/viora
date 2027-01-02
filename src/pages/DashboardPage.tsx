import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  FileSpreadsheet,
  Filter,
  Landmark,
  Lightbulb,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import { BankCardVisual } from '../components/BankCardVisual';
import { VioraSelect } from '../components/ui/VioraSelect';
import { PaymentMethod, Transaction, TransactionType } from '../types/finance';
import {
  computeCardDueDateISO,
  formatBRL,
  formatCardNameTitleCase,
  formatCompactBRL,
  formatDateBR,
  formatShortDateBR,
  getActiveInvoiceDueDateISO,
  getCategoryBudgetForMonth,
  getTodayISO,
  MONTH_LABELS_PT,
} from '../utils/formatters';

interface DashboardPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import', txType?: TransactionType) => void;
}

function formatChartValue(value: number, privacy = false): string {
  if (privacy) return '••';
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1_000_000) {
    return `${(abs / 1_000_000).toFixed(1).replace('.0', '').replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    return `${(abs / 1_000).toFixed(1).replace('.0', '').replace('.', ',')}k`;
  }
  return String(Math.round(abs));
}

function formatDueIntervalLabel(dueDateISO: string): {
  short: string;
  full: string;
  isOverdue: boolean;
  isSoon: boolean;
} {
  const todayISO = getTodayISO();
  const todayMs = new Date(`${todayISO}T12:00:00`).getTime();
  const dueMs = new Date(`${dueDateISO}T12:00:00`).getTime();
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  const brDate = formatDateBR(dueDateISO);

  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      short: `Atrasado há ${abs}d`,
      full: `Vencido em ${brDate} (há ${abs} ${abs === 1 ? 'dia' : 'dias'})`,
      isOverdue: true,
      isSoon: false,
    };
  }
  if (diffDays === 0) {
    return { short: 'Vence hoje', full: `Vence hoje (${brDate})`, isOverdue: false, isSoon: true };
  }
  if (diffDays === 1) {
    return { short: 'Vence amanhã', full: `Vence amanhã (${brDate})`, isOverdue: false, isSoon: true };
  }
  return {
    short: `Em ${diffDays} dias`,
    full: `Vence em ${brDate} (daqui a ${diffDays} dias)`,
    isOverdue: false,
    isSoon: diffDays <= 5,
  };
}

function isRedemptionTx(tx: Transaction): boolean {
  if ((tx.tags ?? []).includes('resgate')) return true;
  if (tx.subcategory === 'Resgate de Investimentos') return true;
  const norm = tx.description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /^resgate\b/.test(norm);
}

interface PayInvoiceModalTarget {
  cardId: string;
  cardName: string;
  dueDate: string;
  amount: number;
  linkedAccountId?: string;
  pendingTxIds: string[];
}

interface UpcomingBillItem {
  id: string;
  kind: 'bill' | 'card_invoice';
  description: string;
  dueDate: string;
  amount: number;
  cardName?: string;
  cardId?: string;
  linkedAccountId?: string;
  pendingTxIds?: string[];
  partialPaid?: number;
  isCurrentCycle: boolean;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onOpenQuickEntry }) => {
  const {
    accounts,
    cards,
    categories,
    transactions,
    goals,
    privacyMode,
    selectedCardId,
    setSelectedCardId,
    setActiveNav,
    totalAvailableBalance,
    totalInvestmentsValue,
    totalNetWorth,
    getAccountBalance,
    reconcileAccountBalance,
    monthlyBudgetOverride,
    setMonthlyBudgetOverride,
    budgetMode,
    setBudgetMode,
    creditDateBasis,
    setCreditDateBasis,
    getCardCurrentInvoice,
    getCardCommittedLimit,
    getCardNextInvoices,
    payCardInvoice,
    toggleTransactionStatus,
    duplicateTransaction,
    deleteTransaction,
    loadDemoData,
    pluggyConfig,
    setOpenFinanceModalOpen,
    setReviewModalOpen,
    unreviewedOpenFinanceTxs,
    confirmOpenFinanceTx,
    confirmAllOpenFinanceTxs,
  } = useFinance();

  const { getAccessToken } = useAuth();
  const [period, setPeriod] = useState<'this_month' | 'last_3_months' | 'next_3_months' | 'this_year'>('this_month');
  const [filterAccountId, setFilterAccountId] = useState<string>('all');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('all');
  const [chartTab, setChartTab] = useState<'cashflow' | 'budget'>('cashflow');
  const [statTab, setStatTab] = useState<'expense' | 'income'>('expense');
  const [aiInsights, setAiInsights] = useState<Array<{ title: string; detail: string; tone: 'good' | 'warn' | 'info' }> | null>(null);
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);
  const [aiInsightsError, setAiInsightsError] = useState<string | null>(null);
  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceInput, setBalanceInput] = useState('');
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');

  // Controlled Invoice Payment confirmation modal (avoids blind account debit)
  const [payModalTarget, setPayModalTarget] = useState<PayInvoiceModalTarget | null>(null);
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(getTodayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('pix');

  // Detail inspector modal for Próximos Vencimentos
  const [selectedUpcomingDetail, setSelectedUpcomingDetail] = useState<UpcomingBillItem | null>(null);

  // Horizontal pill scroller with corner minimalist arrows (no visible scrollbar)
  const cardPillsRef = useRef<HTMLDivElement>(null);
  const [canScrollCardsLeft, setCanScrollCardsLeft] = useState(false);
  const [canScrollCardsRight, setCanScrollCardsRight] = useState(false);

  const updateCardScrollArrows = () => {
    const el = cardPillsRef.current;
    if (!el) return;
    setCanScrollCardsLeft(el.scrollLeft > 4);
    setCanScrollCardsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateCardScrollArrows();
    const onResize = () => updateCardScrollArrows();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [cards, filterAccountId]);

  const scrollCardPills = (dir: -1 | 1) => {
    const el = cardPillsRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 150, behavior: 'smooth' });
  };

  const now = new Date();
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const activeYMs = useMemo(() => {
    const ymForOffset = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    if (period === 'this_month') return [ymForOffset(0)];
    if (period === 'last_3_months') return [ymForOffset(-2), ymForOffset(-1), ymForOffset(0)];
    if (period === 'next_3_months') return [ymForOffset(1), ymForOffset(2), ymForOffset(3)];
    return Array.from({ length: 12 }, (_, i) => `${now.getFullYear()}-${String(i + 1).padStart(2, '0')}`);
  }, [period, currentYM]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId]
  );

  const selectedAccount = useMemo(
    () => (filterAccountId !== 'all' ? accounts.find((a) => a.id === filterAccountId) ?? null : null),
    [accounts, filterAccountId]
  );

  const visibleCards = useMemo(() => {
    if (filterAccountId === 'all') return cards;
    return cards.filter((c) => c.linkedAccountId === filterAccountId);
  }, [cards, filterAccountId]);

  const handleAccountFilterChange = (nextAccountId: string) => {
    setFilterAccountId(nextAccountId);
    if (nextAccountId !== 'all' && selectedCardId) {
      const card = cards.find((c) => c.id === selectedCardId);
      if (card && card.linkedAccountId !== nextAccountId) {
        setSelectedCardId(null);
      }
    }
  };

  const handleSelectCard = (cardId: string | null) => {
    setSelectedCardId(cardId);
    if (cardId && filterAccountId !== 'all') {
      const card = cards.find((c) => c.id === cardId);
      if (card && card.linkedAccountId && card.linkedAccountId !== filterAccountId) {
        setFilterAccountId(card.linkedAccountId);
      }
    }
  };

  const openPayInvoiceModal = (target: PayInvoiceModalTarget) => {
    setPayModalTarget(target);
    setPayAccountId(target.linkedAccountId || accounts[0]?.id || '');
    setPayAmountInput(target.amount.toFixed(2).replace('.', ','));
    setPayDate(getTodayISO());
    setPayMethod('pix');
  };

  const handleConfirmPayInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTarget) return;
    const cleaned = payAmountInput.replace(/[R$\s]/g, '').trim();
    const parsedAmt =
      cleaned.includes(',') && cleaned.includes('.')
        ? parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
        : parseFloat(cleaned.replace(',', '.')) || 0;
    if (parsedAmt <= 0) return;

    payCardInvoice({
      cardId: payModalTarget.cardId,
      cardName: payModalTarget.cardName,
      dueDate: payModalTarget.dueDate,
      amount: parsedAmt,
      linkedAccountId: payAccountId || payModalTarget.linkedAccountId || accounts[0]?.id,
      txIds: payModalTarget.pendingTxIds,
      date: payDate || getTodayISO(),
      paymentMethod: payMethod,
    });
    setPayModalTarget(null);
  };

  // Adaptive credit card period basis:
  // - 'auto' (default): 'invoice' when viewing an individual card (matches Fatura Atual to the cent!),
  //                     'purchase' when viewing Consolidated/Accounts.
  // - 'purchase': always filter credit card expenses by purchase date
  // - 'invoice': always filter credit card expenses by their billing cycle (due month)
  const effectiveCreditBasis: 'purchase' | 'invoice' =
    creditDateBasis === 'auto'
      ? selectedCard
        ? 'invoice'
        : 'purchase'
      : creditDateBasis;

  const periodOffsets = useMemo(() => {
    if (period === 'this_month') return [0];
    if (period === 'last_3_months') return [-2, -1, 0];
    if (period === 'next_3_months') return [1, 2, 3];
    return null; // this_year
  }, [period]);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const shiftYearMonth = (baseYM: string, offset: number): string => {
    const [y, m] = baseYM.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + offset, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const todayISO = getTodayISO();

  // Filter transactions by period (respecting purchase date vs billing cycle basis), account, card, category
  const filteredTransactions = useMemo(() => {
    const ymSet = new Set(activeYMs);
    return transactions.filter((tx) => {
      if (selectedCardId && tx.cardId !== selectedCardId) return false;
      if (filterAccountId !== 'all') {
        const matchesAcc = tx.accountId === filterAccountId || tx.toAccountId === filterAccountId;
        if (!matchesAcc) return false;
      }
      if (filterCategoryId !== 'all' && tx.categoryId !== filterCategoryId) return false;

      const linkedCard = tx.cardId ? cardById.get(tx.cardId) : undefined;
      const isCreditExpense =
        tx.type === 'expense' &&
        linkedCard &&
        (tx.paymentMethod === 'credit' || linkedCard.kind === 'credit');

      if (effectiveCreditBasis === 'invoice' && isCreditExpense && linkedCard) {
        const txDueYM = computeCardDueDateISO(tx.date, linkedCard.closingDay, linkedCard.dueDay).slice(0, 7);
        if (!periodOffsets) {
          return txDueYM.startsWith(String(now.getFullYear()));
        }
        const activeDueYM = getActiveInvoiceDueDateISO(todayISO, linkedCard.dueDay).slice(0, 7);
        return periodOffsets.some((off) => shiftYearMonth(activeDueYM, off) === txDueYM);
      }

      const txYM = tx.date.slice(0, 7);
      return ymSet.has(txYM);
    });
  }, [
    transactions,
    selectedCardId,
    filterAccountId,
    filterCategoryId,
    activeYMs,
    effectiveCreditBasis,
    periodOffsets,
    cardById,
    todayISO,
  ]);

  // Sum of category budgets configured in PlanningPage for the active period
  const planningBudgetTotal = useMemo(() => {
    const expenseCats = categories.filter((c) => c.type === 'expense');
    let total = 0;
    for (const cat of expenseCats) {
      if (filterCategoryId !== 'all' && cat.id !== filterCategoryId) continue;
      for (const ym of activeYMs) {
        total += getCategoryBudgetForMonth(cat, ym);
      }
    }
    return Math.round(total * 100) / 100;
  }, [categories, activeYMs, filterCategoryId]);

  // Core KPIs (strictly excluding transfers, invoice payments, and investment redemptions)
  const kpis = useMemo(() => {
    let income = 0;
    let passiveIncome = 0;
    let expense = 0;
    let paidExpense = 0;
    let pendingExpense = 0;

    for (const tx of filteredTransactions) {
      if (tx.type === 'income' && !isRedemptionTx(tx)) {
        income += tx.amount;
        if (tx.categoryId === 'cat_rec_passiva') passiveIncome += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
        if (tx.status === 'completed') paidExpense += tx.amount;
        else pendingExpense += tx.amount;
      }
    }

    // Period salary / real income across all accounts (never counting redemptions!)
    const ymSet = new Set(activeYMs);
    let periodSalary = 0;
    let periodTotalIncome = 0;

    for (const tx of transactions) {
      if (tx.type !== 'income' || isRedemptionTx(tx)) continue;
      if (!ymSet.has(tx.date.slice(0, 7))) continue;

      periodTotalIncome += tx.amount;
      const label = `${tx.description} ${tx.subcategory ?? ''} ${(tx.tags ?? []).join(' ')}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (label.includes('salario')) {
        periodSalary += tx.amount;
      }
    }

    const savings = income - expense;
    const savingsRate = income > 0 ? (savings / income) * 100 : 0;
    const independencePct = expense > 0 ? (passiveIncome / expense) * 100 : 0;

    const salaryBase =
      periodSalary > 0 ? Math.round(periodSalary * 100) / 100 : Math.round(periodTotalIncome * 100) / 100;

    // Unified budget logic: Planning mode (default) uses sum of category budgets from PlanningPage;
    // falls back to custom/salary if Planning is zero. Custom mode uses override or salary.
    const monthMult = activeYMs.length;
    const customCap =
      monthlyBudgetOverride !== undefined && monthlyBudgetOverride > 0
        ? Math.round(monthlyBudgetOverride * monthMult * 100) / 100
        : salaryBase;

    const usingPlanning = budgetMode === 'planning' && planningBudgetTotal > 0;
    const totalBudget = usingPlanning ? planningBudgetTotal : customCap;

    const budgetBaseLabel = usingPlanning
      ? 'Planejamento'
      : budgetMode === 'planning' && planningBudgetTotal === 0
      ? salaryBase > 0
        ? 'Renda (Planej. zerado)'
        : 'Defina no Planejamento'
      : monthlyBudgetOverride !== undefined && monthlyBudgetOverride > 0
      ? 'Teto personalizado'
      : periodSalary > 0
      ? 'Salário'
      : 'Receitas';

    return {
      income,
      salaryBase,
      budgetBaseLabel,
      usingPlanning,
      passiveIncome,
      expense,
      paidExpense,
      pendingExpense,
      savings,
      savingsRate,
      independencePct,
      totalBudget,
    };
  }, [
    filteredTransactions,
    transactions,
    activeYMs,
    monthlyBudgetOverride,
    budgetMode,
    planningBudgetTotal,
  ]);

  // Monthly cashflow chart (excludes redemptions, respects filters + adaptive invoice cycle basis)
  const cashflowData = useMemo(() => {
    const result = [];
    const offsets =
      period === 'next_3_months' ? [0, 1, 2, 3, 4, 5] : [-5, -4, -3, -2, -1, 0];
    for (const offset of offsets) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      let inc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (selectedCardId && tx.cardId !== selectedCardId) continue;
        if (filterAccountId !== 'all' && tx.accountId !== filterAccountId && tx.toAccountId !== filterAccountId) {
          continue;
        }
        if (filterCategoryId !== 'all' && tx.categoryId !== filterCategoryId) continue;

        const linkedCard = tx.cardId ? cardById.get(tx.cardId) : undefined;
        const isCreditExpense =
          tx.type === 'expense' &&
          linkedCard &&
          (tx.paymentMethod === 'credit' || linkedCard.kind === 'credit');

        let matchesSlot = tx.date.startsWith(ym);
        if (effectiveCreditBasis === 'invoice' && isCreditExpense && linkedCard) {
          const activeDueYM = getActiveInvoiceDueDateISO(todayISO, linkedCard.dueDay).slice(0, 7);
          const slotDueYM = shiftYearMonth(activeDueYM, offset);
          const txDueYM = computeCardDueDateISO(tx.date, linkedCard.closingDay, linkedCard.dueDay).slice(0, 7);
          matchesSlot = txDueYM === slotDueYM;
        }
        if (!matchesSlot) continue;

        if (tx.type === 'income' && !isRedemptionTx(tx)) inc += tx.amount;
        if (tx.type === 'expense') exp += tx.amount;
      }
      result.push({
        month: MONTH_LABELS_PT[d.getMonth()],
        income: Math.round(inc),
        expenseNeg: -Math.round(exp),
        expenseAbs: Math.round(exp),
      });
    }
    return result;
  }, [transactions, selectedCardId, filterAccountId, filterCategoryId, period, effectiveCreditBasis, cardById, todayISO]);

  const cashflowYAxis = useMemo(() => {
    const maxInc = Math.max(0, ...cashflowData.map((d) => d.income));
    const maxExp = Math.max(0, ...cashflowData.map((d) => d.expenseAbs));
    const peak = Math.max(maxInc, maxExp, 100);

    const rawStep = peak / 2.8;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const normalized = rawStep / magnitude;
    const niceMult = normalized <= 1 ? 1 : normalized <= 2.2 ? 2 : normalized <= 5 ? 5 : 10;
    const step = Math.max(100, niceMult * magnitude);

    const yMax = Math.max(step, Math.ceil((maxInc * 1.15) / step) * step);
    const yMin = maxExp > 0 ? -Math.ceil((maxExp * 1.22) / step) * step : 0;

    const ticks: number[] = [];
    for (let v = yMin; v <= yMax; v += step) {
      ticks.push(Math.round(v));
    }
    return { domain: [yMin, yMax] as [number, number], ticks };
  }, [cashflowData]);

  // Previsto x Realizado by expense categories (syncs with PlanningPage monthly budgets)
  const budgetComparisonData = useMemo(() => {
    const expenseCats = categories.filter((c) => c.type === 'expense');
    const allRows = expenseCats.map((cat) => {
      const realized = filteredTransactions
        .filter((t) => t.type === 'expense' && t.categoryId === cat.id)
        .reduce((s, t) => s + t.amount, 0);
      const plannedForPeriod = activeYMs.reduce(
        (sum, ym) => sum + getCategoryBudgetForMonth(cat, ym),
        0
      );
      return {
        id: cat.id,
        name: cat.name.length > 12 ? cat.name.slice(0, 12) + '…' : cat.name,
        Previsto: Math.round(plannedForPeriod * 100) / 100,
        Realizado: Math.round(realized * 100) / 100,
      };
    });

    if (filterCategoryId !== 'all') {
      return allRows.filter((r) => r.id === filterCategoryId);
    }

    return allRows
      .filter((r) => r.Previsto > 0 || r.Realizado > 0)
      .sort((a, b) => Math.max(b.Previsto, b.Realizado) - Math.max(a.Previsto, a.Realizado))
      .slice(0, 6);
  }, [categories, filteredTransactions, filterCategoryId, activeYMs]);

  // Category Donut data (excludes redemptions from income breakdown)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of filteredTransactions) {
      if (tx.type !== statTab) continue;
      if (tx.type === 'income' && isRedemptionTx(tx)) continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + tx.amount);
    }
    const total = Array.from(map.values()).reduce((a, b) => a + b, 0);
    return Array.from(map.entries())
      .map(([catId, amount]) => {
        const cat = categories.find((c) => c.id === catId);
        return {
          id: catId,
          name: cat?.name ?? 'Outros',
          color: cat?.color ?? '#8b5cf6',
          amount,
          pct: total > 0 ? Math.round((amount / total) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [filteredTransactions, categories, statTab]);

  // ALL upcoming pending bills + open credit card invoices (NO premature .slice(0, 5) before summing!)
  const allUpcomingBills = useMemo<UpcomingBillItem[]>(() => {
    const todayISO = getTodayISO();
    const items: UpcomingBillItem[] = [];

    // 1. Non-credit pending expenses (boletos, contas fixas, etc.)
    for (const t of transactions) {
      const linkedCard = t.cardId ? cards.find((c) => c.id === t.cardId) : undefined;
      const isCreditExpense = t.paymentMethod === 'credit' || linkedCard?.kind === 'credit';
      if (t.type !== 'expense' || t.status !== 'pending' || isCreditExpense) continue;
      items.push({
        id: t.id,
        kind: 'bill',
        description: t.description,
        dueDate: t.date,
        amount: t.amount,
        isCurrentCycle: t.date.slice(0, 7) <= currentYM,
      });
    }

    // 2. Credit card invoices grouped by card + actual invoice dueDate
    const invoiceGroups = new Map<
      string,
      {
        cardId: string;
        cardName: string;
        linkedAccountId?: string;
        dueDate: string;
        amount: number;
        count: number;
        pendingTxIds: string[];
        isCurrentCycle: boolean;
      }
    >();

    for (const t of transactions) {
      if (t.type !== 'expense') continue;

      if (t.paymentSplits && t.paymentSplits.length > 0) {
        for (const sp of t.paymentSplits) {
          if (sp.method !== 'credit' || (sp.status ?? t.status) !== 'pending') continue;
          const card = sp.cardId ? cards.find((c) => c.id === sp.cardId) : cards.length === 1 ? cards[0] : undefined;
          if (!card) continue;
          const dueDate = computeCardDueDateISO(t.date, card.closingDay, card.dueDay);
          const activeDueYM = getActiveInvoiceDueDateISO(todayISO, card.dueDay).slice(0, 7);
          const key = `${card.id}_${dueDate}`;
          const existing = invoiceGroups.get(key);
          if (existing) {
            existing.amount = Math.round((existing.amount + sp.amount) * 100) / 100;
            existing.count += 1;
            if (!existing.pendingTxIds.includes(t.id)) existing.pendingTxIds.push(t.id);
          } else {
            invoiceGroups.set(key, {
              cardId: card.id,
              cardName: card.name,
              linkedAccountId: card.linkedAccountId,
              dueDate,
              amount: Math.round(sp.amount * 100) / 100,
              count: 1,
              pendingTxIds: [t.id],
              isCurrentCycle: dueDate.slice(0, 7) <= activeDueYM,
            });
          }
        }
        continue;
      }

      if (t.status !== 'pending') continue;
      const linkedCard = t.cardId ? cards.find((c) => c.id === t.cardId) : undefined;
      const isCreditExpense = t.paymentMethod === 'credit' || linkedCard?.kind === 'credit';
      if (!isCreditExpense) continue;
      const card = linkedCard ?? (cards.length === 1 ? cards[0] : undefined);
      if (!card) {
        items.push({
          id: t.id,
          kind: 'bill',
          description: t.description,
          dueDate: t.date,
          amount: t.amount,
          isCurrentCycle: t.date.slice(0, 7) <= currentYM,
        });
        continue;
      }

      const dueDate = computeCardDueDateISO(t.date, card.closingDay, card.dueDay);
      const activeDueYM = getActiveInvoiceDueDateISO(todayISO, card.dueDay).slice(0, 7);
      const key = `${card.id}_${dueDate}`;
      const existing = invoiceGroups.get(key);
      if (existing) {
        existing.amount = Math.round((existing.amount + t.amount) * 100) / 100;
        existing.count += 1;
        existing.pendingTxIds.push(t.id);
      } else {
        invoiceGroups.set(key, {
          cardId: card.id,
          cardName: card.name,
          linkedAccountId: card.linkedAccountId,
          dueDate,
          amount: Math.round(t.amount * 100) / 100,
          count: 1,
          pendingTxIds: [t.id],
          isCurrentCycle: dueDate.slice(0, 7) <= activeDueYM,
        });
      }
    }

    for (const grp of invoiceGroups.values()) {
      const grpDueYM = grp.dueDate.slice(0, 7);
      const partialPaidForCycle = transactions
        .filter((t) => {
          if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== grp.cardId) {
            return false;
          }
          if (!t.tags.includes('fatura_parcial')) return false;
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          return ymTag ? ymTag === `fatura_ym:${grpDueYM}` : grp.isCurrentCycle;
        })
        .reduce((s, t) => s + t.amount, 0);

      const netInvoiceAmt = Math.max(0, Math.round((grp.amount - partialPaidForCycle) * 100) / 100);
      if (netInvoiceAmt > 0.01) {
        items.push({
          id: `inv_${grp.cardId}_${grp.dueDate}`,
          kind: 'card_invoice',
          description: `Fatura ${grp.cardName} (${grp.count} ${grp.count === 1 ? 'item' : 'itens'})`,
          dueDate: grp.dueDate,
          amount: netInvoiceAmt,
          cardName: grp.cardName,
          cardId: grp.cardId,
          linkedAccountId: grp.linkedAccountId,
          pendingTxIds: grp.pendingTxIds,
          partialPaid: partialPaidForCycle > 0 ? partialPaidForCycle : undefined,
          isCurrentCycle: grp.isCurrentCycle,
        });
      }
    }

    return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [transactions, cards, currentYM]);

  const upcomingBillsDisplayed = useMemo(() => allUpcomingBills.slice(0, 5), [allUpcomingBills]);

  // Total pending of the current cycle (all overdue + current month bills + current open card invoices)
  const currentCyclePendingTotal = useMemo(
    () =>
      Math.round(
        allUpcomingBills
          .filter((b) => b.isCurrentCycle)
          .reduce((s, b) => s + b.amount, 0) * 100
      ) / 100,
    [allUpcomingBills]
  );

  const upcomingAllTotal = useMemo(
    () => Math.round(allUpcomingBills.reduce((s, b) => s + b.amount, 0) * 100) / 100,
    [allUpcomingBills]
  );

  // Projected cash balance after settling ALL current-cycle pending bills & invoices
  const activeCashBalance = selectedAccount
    ? getAccountBalance(selectedAccount.id)
    : totalAvailableBalance;
  const projectedUntilPaycheck = Math.round((activeCashBalance - currentCyclePendingTotal) * 100) / 100;

  // Smart Insights computed from real data (using getCategoryBudgetForMonth — no legacy bug!)
  const insights = useMemo(() => {
    const list: Array<{ title: string; detail: string; tone: 'good' | 'warn' | 'info' }> = [];

    if (transactions.length === 0) {
      return [
        {
          title: 'Comece pelo Registro IA ou Open Finance',
          detail: 'Clique em Registro IA no topo, conecte seus bancos via Open Finance ou carregue a conta demonstração.',
          tone: 'info' as const,
        },
      ];
    }

    for (const cat of categories) {
      if (cat.type !== 'expense') continue;
      const monthBudget = getCategoryBudgetForMonth(cat, currentYM);
      if (monthBudget <= 0) continue;
      const spent = transactions
        .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(currentYM))
        .reduce((s, t) => s + t.amount, 0);
      if (spent > monthBudget) {
        list.push({
          title: `${cat.name} acima do orçamento`,
          detail: `Você gastou ${formatBRL(spent, privacyMode)} de ${formatBRL(monthBudget, privacyMode)} previstos.`,
          tone: 'warn',
        });
      }
    }

    if (kpis.income > 0) {
      if (kpis.savingsRate >= 30) {
        list.push({
          title: `Economia de ${kpis.savingsRate.toFixed(0)}% da renda`,
          detail: 'Você superou a meta de 30% de poupança neste período.',
          tone: 'good',
        });
      } else if (kpis.savingsRate >= 0) {
        const missing = kpis.income * 0.3 - kpis.savings;
        list.push({
          title: `Faltam ${formatBRL(Math.max(0, missing), privacyMode)} para a meta de 30%`,
          detail: `Taxa atual de economia: ${kpis.savingsRate.toFixed(1)}% das receitas.`,
          tone: 'info',
        });
      }
    }

    if (kpis.independencePct > 0) {
      list.push({
        title: `Independenciômetro Real: ${kpis.independencePct.toFixed(1)}%`,
        detail: 'Seus rendimentos e dividendos já cobrem parte das despesas deste período.',
        tone: 'good',
      });
    }

    return list.slice(0, 3);
  }, [transactions, categories, currentYM, kpis, privacyMode]);

  const handleGenerateAiInsights = async () => {
    setAiInsightsLoading(true);
    setAiInsightsError(null);
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const resp = await fetch('/api/parse-transaction', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'insights',
          summary: {
            periodo: period,
            receitas: Math.round(kpis.income),
            receitaPassiva: Math.round(kpis.passiveIncome),
            despesas: Math.round(kpis.expense),
            economia: Math.round(kpis.savings),
            taxaEconomiaPct: Number(kpis.savingsRate.toFixed(1)),
            independenciometroPct: Number(kpis.independencePct.toFixed(1)),
            orcamentoTotal: kpis.totalBudget,
            patrimonioTotal: Math.round(totalNetWorth),
            topCategoriasDespesa: categoryBreakdown.slice(0, 5).map((c) => ({
              categoria: c.name,
              valor: Math.round(c.amount),
              pct: c.pct,
            })),
          },
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        if (Array.isArray(json.insights) && json.insights.length > 0) {
          setAiInsights(json.insights);
          return;
        }
      }
      setAiInsightsError('Análise por Gemini IA disponível em produção (Vercel). Exibindo insights locais.');
    } catch {
      setAiInsightsError('Não foi possível conectar à Gemini IA agora. Exibindo insights locais.');
    } finally {
      setAiInsightsLoading(false);
    }
  };

  const displayedInsights = aiInsights ?? insights;

  const totalCardsInvoice = useMemo(
    () => cards.reduce((s, c) => s + getCardCurrentInvoice(c.id), 0),
    [cards, transactions]
  );
  const totalCardsCommitted = useMemo(
    () => cards.reduce((s, c) => s + getCardCommittedLimit(c.id), 0),
    [cards, transactions]
  );
  const totalCardsLimit = useMemo(
    () => cards.reduce((s, c) => s + c.limit, 0),
    [cards]
  );
  const totalCardsAvailable = Math.max(0, totalCardsLimit - totalCardsCommitted);

  const activeCardInvoice = selectedCard ? getCardCurrentInvoice(selectedCard.id) : totalCardsInvoice;
  const activeCardCommitted = selectedCard ? getCardCommittedLimit(selectedCard.id) : totalCardsCommitted;
  const selectedCardNextInvoice = useMemo(() => {
    if (!selectedCard) return null;
    const nextList = getCardNextInvoices(selectedCard.id);
    return nextList.slice(1).find((inv) => inv.amount > 0) ?? null;
  }, [selectedCard, transactions]);

  const activeCardLimitAvail = selectedCard
    ? Math.max(0, selectedCard.limit - activeCardCommitted)
    : totalCardsAvailable;
  const activeCardUsagePct = selectedCard
    ? selectedCard.limit > 0
      ? Math.min(100, (activeCardCommitted / selectedCard.limit) * 100)
      : 0
    : totalCardsLimit > 0
    ? Math.min(100, (totalCardsCommitted / totalCardsLimit) * 100)
    : 0;

  // Check if active account(s) are managed by Open Finance
  const isCashSyncedByOpenFinance = selectedAccount
    ? Boolean(selectedAccount.pluggyId)
    : accounts.length > 0 && accounts.every((a) => Boolean(a.pluggyId));

  const cardDisplayAmount = selectedCard
    ? activeCardInvoice
    : selectedAccount
    ? getAccountBalance(selectedAccount.id)
    : totalAvailableBalance;

  const cardDisplayLabel = selectedCard
    ? 'Fatura Atual'
    : selectedAccount
    ? 'Saldo da Conta'
    : 'Consolidado em Contas';

  const cardSubtitle = selectedCard
    ? activeCardInvoice === 0 && selectedCardNextInvoice
      ? `Próx. fatura (${selectedCardNextInvoice.monthLabel}): ${formatBRL(selectedCardNextInvoice.amount, privacyMode)}`
      : `Limite disponível: ${formatBRL(activeCardLimitAvail, privacyMode)}`
    : selectedAccount
    ? `${visibleCards.length} cartão(ões) vinculado(s)${selectedAccount.pluggyId ? ' · Open Finance' : ''}`
    : cards.length > 0
    ? `${accounts.length} conta(s) · Faturas abertas: ${formatBRL(totalCardsInvoice, privacyMode)}`
    : `${accounts.length} conta(s) · 0 cartões`;

  const visualCardObj = useMemo(() => {
    if (selectedCard) return selectedCard;
    if (selectedAccount) {
      return {
        id: selectedAccount.id,
        name: selectedAccount.name,
        institution: selectedAccount.institution,
        kind: 'debit' as const,
        brand: 'visa' as const,
        limit: 0,
        closingDay: 1,
        dueDay: 1,
      };
    }
    return null;
  }, [selectedCard, selectedAccount]);

  const totalGoalsSaved = goals.reduce((s, g) => s + g.currentAmount, 0);

  // Progress bar percentages (paid vs pending inside budget)
  const budgetPaidPct =
    kpis.totalBudget > 0 ? Math.min(100, (kpis.paidExpense / kpis.totalBudget) * 100) : 0;
  const budgetTotalPct =
    kpis.totalBudget > 0 ? Math.min(100, (kpis.expense / kpis.totalBudget) * 100) : 0;
  const budgetPendingWidthPct = Math.max(0, budgetTotalPct - budgetPaidPct);
  const budgetRemaining = kpis.totalBudget - kpis.expense;

  // Helper to open invoice modal for any card directly
  const triggerPayForCard = (cardId: string) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card) return;
    const dueDate = getActiveInvoiceDueDateISO(getTodayISO(), card.dueDay);
    const matchingUpcoming = allUpcomingBills.find(
      (b) => b.kind === 'card_invoice' && b.cardId === cardId && b.isCurrentCycle
    );
    openPayInvoiceModal({
      cardId: card.id,
      cardName: card.name,
      dueDate: matchingUpcoming?.dueDate ?? dueDate,
      amount: matchingUpcoming?.amount ?? getCardCurrentInvoice(card.id),
      linkedAccountId: card.linkedAccountId,
      pendingTxIds: matchingUpcoming?.pendingTxIds ?? [],
    });
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Open Finance Auto-Categorized Notification Banner */}
      {unreviewedOpenFinanceTxs.length > 0 && (
        <div
          className="viora-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 border animate-fade-up"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-primary)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Sparkles size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {unreviewedOpenFinanceTxs.length}{' '}
                {unreviewedOpenFinanceTxs.length === 1
                  ? 'nova movimentação do Open Finance categorizada automaticamente'
                  : 'novas movimentações do Open Finance categorizadas automaticamente'}
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Elas já estão refletidas no seu saldo e faturas — confirme em 1 clique ou ajuste alguma categoria.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors hover:bg-[var(--bg-card)]"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              Revisar ({unreviewedOpenFinanceTxs.length})
            </button>
            <button
              type="button"
              onClick={confirmAllOpenFinanceTxs}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer hover:opacity-95"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Check size={13} /> Confirmar tudo
            </button>
          </div>
        </div>
      )}

      {/* Compact Filters Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            <Filter size={13} strokeWidth={1.6} /> Filtros:
          </div>

          <VioraSelect
            value={period}
            onChange={(v) => setPeriod(v as typeof period)}
            className="min-w-[148px]"
            options={[
              { value: 'this_month', label: 'Este mês' },
              { value: 'last_3_months', label: 'Últimos 3 meses' },
              { value: 'next_3_months', label: 'Próximos 3 meses' },
              { value: 'this_year', label: 'Este ano' },
            ]}
          />

          <VioraSelect
            value={filterAccountId}
            onChange={handleAccountFilterChange}
            className="min-w-[155px]"
            options={[
              { value: 'all', label: 'Todas as contas' },
              ...accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color })),
            ]}
          />

          <VioraSelect
            value={filterCategoryId}
            onChange={setFilterCategoryId}
            className="min-w-[165px]"
            options={[
              { value: 'all', label: 'Todas as categorias' },
              ...categories.map((c) => ({ value: c.id, label: c.name, colorDot: c.color })),
            ]}
          />

          {cards.length > 0 && (
            <div
              className="inline-flex items-center p-0.5 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
              }}
              title={
                creditDateBasis === 'auto'
                  ? `Adaptativo ativo: ${
                      effectiveCreditBasis === 'invoice'
                        ? 'usando Ciclo da Fatura (cartão selecionado)'
                        : 'usando Data da Compra (consolidado)'
                    }`
                  : creditDateBasis === 'invoice'
                  ? 'Agrupando gastos de cartão pelo ciclo/mês da fatura'
                  : 'Agrupando gastos de cartão pela data da compra'
              }
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'purchase', label: 'Compra' },
                  { id: 'invoice', label: 'Fatura' },
                ] as const
              ).map((opt) => {
                const active = creditDateBasis === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCreditDateBasis(opt.id)}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent-secondary)' : 'var(--text-muted)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {selectedCard && (
            <button
              onClick={() => setSelectedCardId(null)}
              className="text-xs px-2.5 py-1.5 rounded-xl font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              Cartão: {formatCardNameTitleCase(selectedCard.name)} ✕
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {transactions.length === 0 && (
            <button
              onClick={loadDemoData}
              className="text-xs px-3 py-1.5 rounded-xl font-medium border cursor-pointer transition-colors hover:border-[var(--accent-primary)]"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent-secondary)',
              }}
            >
              Carregar dados demo
            </button>
          )}
        </div>
      </div>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 lg:grid-cols-[268px_minmax(0,1fr)_258px] xl:grid-cols-[288px_minmax(0,1fr)_280px] gap-4 xl:gap-5 items-start">
        {/* LEFT COLUMN */}
        <div className="md:col-span-5 lg:col-auto space-y-4 min-w-0">
          {/* Dynamic Card Visual + Selector */}
          <div className="space-y-2.5">
            <BankCardVisual
              card={visualCardObj}
              displayLabel={cardDisplayLabel}
              displayAmount={cardDisplayAmount}
              subtitle={cardSubtitle}
              privacyMode={privacyMode}
            />

            {visibleCards.length > 0 && (
              <div className="relative flex items-center">
                {canScrollCardsLeft && (
                  <div
                    className="absolute left-0 top-0 bottom-0 z-10 flex items-center pr-3 pointer-events-none"
                    style={{
                      background: 'linear-gradient(90deg, var(--bg-app) 55%, transparent 100%)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => scrollCardPills(-1)}
                      aria-label="Ver opções anteriores"
                      className="pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-all hover:border-[var(--accent-primary)] hover:text-[var(--accent-secondary)] shadow-sm"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <ChevronLeft size={13} strokeWidth={2} />
                    </button>
                  </div>
                )}

                <div
                  ref={cardPillsRef}
                  onScroll={updateCardScrollArrows}
                  className="viora-no-scrollbar flex items-center gap-1.5 overflow-x-auto w-full py-0.5"
                >
                  <button
                    onClick={() => handleSelectCard(null)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: !selectedCardId ? 'var(--accent-primary)' : 'var(--bg-card)',
                      color: !selectedCardId ? '#fff' : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {selectedAccount ? 'Saldo Conta' : 'Consolidado'}
                  </button>
                  {visibleCards.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => handleSelectCard(c.id)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: selectedCardId === c.id ? 'var(--accent-primary)' : 'var(--bg-card)',
                        color: selectedCardId === c.id ? '#fff' : 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {formatCardNameTitleCase(c.name)}
                    </button>
                  ))}
                </div>

                {canScrollCardsRight && (
                  <div
                    className="absolute right-0 top-0 bottom-0 z-10 flex items-center pl-3 pointer-events-none"
                    style={{
                      background: 'linear-gradient(270deg, var(--bg-app) 55%, transparent 100%)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => scrollCardPills(1)}
                      aria-label="Ver mais cartões"
                      className="pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-all hover:border-[var(--accent-primary)] hover:text-[var(--accent-secondary)] shadow-sm"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <ChevronRight size={13} strokeWidth={2} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Liquidity Strip: Saldo em Contas + Fatura Atual (always clear & separate) */}
          <div className="viora-card p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className="p-2.5 rounded-xl border min-w-0"
                style={{
                  backgroundColor: 'var(--bg-card-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                    {selectedAccount ? 'Em conta' : 'Saldo Contas'}
                  </span>
                  {isCashSyncedByOpenFinance ? (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--income)' }}
                      title="Saldo sincronizado via Open Finance"
                    />
                  ) : (
                    accounts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBalance((v) => !v);
                          setBalanceInput(String(activeCashBalance.toFixed(2)).replace('.', ','));
                        }}
                        className="p-0.5 rounded hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        title="Ajustar saldo real em conta hoje"
                      >
                        <Pencil size={10} />
                      </button>
                    )
                  )}
                </div>
                <p
                  className="font-display text-xs sm:text-[13px] font-bold tabular-nums mt-1 truncate"
                  style={{ color: activeCashBalance >= 0 ? 'var(--income)' : 'var(--expense)' }}
                >
                  {formatBRL(activeCashBalance, privacyMode)}
                </p>
              </div>

              <div
                className="p-2.5 rounded-xl border min-w-0"
                style={{
                  backgroundColor: 'var(--bg-card-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                    {selectedCard ? 'Fatura Cartão' : 'Faturas Abertas'}
                  </span>
                  {selectedCard && activeCardInvoice > 0 ? (
                    <button
                      type="button"
                      onClick={() => triggerPayForCard(selectedCard.id)}
                      className="text-[9.5px] font-semibold cursor-pointer hover:underline shrink-0"
                      style={{ color: 'var(--accent-secondary)' }}
                    >
                      Pagar
                    </button>
                  ) : (
                    <CreditCard size={10} style={{ color: 'var(--text-muted)' }} />
                  )}
                </div>
                <p className="font-display text-xs sm:text-[13px] font-bold tabular-nums mt-1 truncate">
                  {formatBRL(activeCardInvoice, privacyMode)}
                </p>
              </div>
            </div>

            {editingBalance && accounts.length > 0 && (
              <div
                className="p-2.5 rounded-xl border space-y-2 animate-fade-up"
                style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Informe seu saldo <strong>livre em conta hoje</strong>. Não altera seus gastos/receitas do mês.
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={balanceInput}
                    onChange={(e) => setBalanceInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const c = balanceInput.replace(/[R$\s]/g, '').trim();
                        const val =
                          c.includes(',') && c.includes('.')
                            ? parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0
                            : parseFloat(c.replace(',', '.')) || 0;
                        const targetAccId = selectedAccount?.id ?? accounts[0].id;
                        const otherAccountsTotal = selectedAccount
                          ? 0
                          : accounts
                              .filter((a) => a.id !== targetAccId)
                              .reduce((s, a) => s + getAccountBalance(a.id), 0);
                        reconcileAccountBalance(targetAccId, val - otherAccountsTotal);
                        setEditingBalance(false);
                      } else if (e.key === 'Escape') {
                        setEditingBalance(false);
                      }
                    }}
                    placeholder="Ex: 1500,00"
                    className="viora-input flex-1 px-2 py-1 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const c = balanceInput.replace(/[R$\s]/g, '').trim();
                      const val =
                        c.includes(',') && c.includes('.')
                          ? parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0
                          : parseFloat(c.replace(',', '.')) || 0;
                      const targetAccId = selectedAccount?.id ?? accounts[0].id;
                      const otherAccountsTotal = selectedAccount
                        ? 0
                        : accounts
                            .filter((a) => a.id !== targetAccId)
                            .reduce((s, a) => s + getAccountBalance(a.id), 0);
                      reconcileAccountBalance(targetAccId, val - otherAccountsTotal);
                      setEditingBalance(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBalance(false)}
                    className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="viora-card p-3 grid grid-cols-4 gap-1.5">
            {[
              { label: 'Lançar', icon: Plus, action: () => onOpenQuickEntry('smart', 'expense') },
              { label: 'Transferir', icon: Send, action: () => onOpenQuickEntry('manual', 'transfer') },
              {
                label: 'Open Fin.',
                icon: Landmark,
                badgeDot: Boolean(pluggyConfig?.clientId),
                action: () => setOpenFinanceModalOpen(true),
              },
              { label: 'Importar', icon: FileSpreadsheet, action: () => onOpenQuickEntry('import') },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  onClick={item.action}
                  className="flex flex-col items-center justify-center gap-1.5 py-2.5 rounded-xl transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                >
                  <div
                    className="relative w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--accent-secondary)' }}
                  >
                    <Icon size={15} />
                    {item.badgeDot && (
                      <span
                        className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full"
                        style={{ backgroundColor: 'var(--income)' }}
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Monthly Budget (Unified with PlanningPage + Toggle) & Liquidity Projection */}
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-semibold truncate">
                  {period === 'this_month'
                    ? 'Orçamento Mensal'
                    : period === 'last_3_months'
                    ? 'Orçamento (3 meses)'
                    : period === 'next_3_months'
                    ? 'Orçamento (Próx. 3m)'
                    : 'Orçamento Anual'}
                </span>
              </div>

              {/* Mode toggle: Planejamento (default) vs Teto Livre */}
              <div className="inline-flex p-0.5 rounded-lg shrink-0" style={{ backgroundColor: 'var(--bg-muted)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setBudgetMode('planning');
                    setEditingBudget(false);
                  }}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: budgetMode === 'planning' ? 'var(--bg-card)' : 'transparent',
                    color: budgetMode === 'planning' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  title="Soma automática dos limites por categoria definidos em Planejamento"
                >
                  Categ.
                </button>
                <button
                  type="button"
                  onClick={() => setBudgetMode('custom')}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: budgetMode === 'custom' ? 'var(--bg-card)' : 'transparent',
                    color: budgetMode === 'custom' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  title="Teto livre personalizado (ou baseado na sua renda)"
                >
                  Teto
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 text-[11px] tabular-nums">
              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>{formatBRL(kpis.expense, privacyMode)}</strong>{' '}
                de {formatBRL(kpis.totalBudget, privacyMode)}
              </span>
              <span
                className="font-semibold shrink-0"
                style={{
                  color:
                    kpis.totalBudget > 0 && kpis.expense > kpis.totalBudget
                      ? 'var(--expense)'
                      : 'var(--accent-secondary)',
                }}
              >
                {kpis.totalBudget > 0 ? `${Math.round((kpis.expense / kpis.totalBudget) * 100)}%` : '—'}
              </span>
            </div>

            {/* Dual-layer progress bar: Paid (solid) + Pending/Open Invoice (soft) */}
            <div className="h-2 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--bg-muted)' }}>
              <div
                className="h-full transition-all duration-500"
                style={{
                  width: `${budgetPaidPct}%`,
                  backgroundColor:
                    kpis.totalBudget > 0 && kpis.expense > kpis.totalBudget
                      ? 'var(--expense)'
                      : 'var(--accent-primary)',
                }}
              />
              {budgetPendingWidthPct > 0 && (
                <div
                  className="h-full transition-all duration-500 opacity-45"
                  style={{
                    width: `${budgetPendingWidthPct}%`,
                    backgroundColor:
                      kpis.totalBudget > 0 && kpis.expense > kpis.totalBudget
                        ? 'var(--expense)'
                        : 'var(--accent-secondary)',
                  }}
                />
              )}
            </div>

            {/* Micro breakdown & source action */}
            <div className="flex items-center justify-between gap-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              <span className="tabular-nums truncate">
                Pago {formatCompactBRL(kpis.paidExpense, privacyMode)}
                {kpis.pendingExpense > 0 && ` · Pend. ${formatCompactBRL(kpis.pendingExpense, privacyMode)}`}
              </span>
              {budgetMode === 'planning' ? (
                <button
                  type="button"
                  onClick={() => setActiveNav('planning')}
                  className="font-medium hover:underline cursor-pointer shrink-0"
                  style={{ color: 'var(--accent-secondary)' }}
                >
                  {kpis.usingPlanning ? 'Ajustar' : 'Configurar'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBudget((v) => !v);
                    setBudgetInput(String((monthlyBudgetOverride ?? kpis.salaryBase).toFixed(2)).replace('.', ','));
                  }}
                  className="inline-flex items-center gap-0.5 font-medium hover:underline cursor-pointer shrink-0"
                  style={{ color: 'var(--accent-secondary)' }}
                >
                  <Pencil size={9} /> {kpis.budgetBaseLabel}
                </button>
              )}
            </div>

            {kpis.totalBudget > 0 && (
              <div className="text-[10.5px] tabular-nums" style={{ color: budgetRemaining >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                {budgetRemaining >= 0
                  ? `Restam ${formatBRL(budgetRemaining, privacyMode)} no orçamento`
                  : `Excedido em ${formatBRL(Math.abs(budgetRemaining), privacyMode)}`}
              </div>
            )}

            {editingBudget && budgetMode === 'custom' && (
              <div
                className="p-2.5 rounded-xl border space-y-2 animate-fade-up"
                style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Defina seu teto mensal ou use sua renda ({formatBRL(kpis.salaryBase, privacyMode)}).
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const c = budgetInput.replace(/[R$\s]/g, '').trim();
                        const val =
                          c.includes(',') && c.includes('.')
                            ? parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0
                            : parseFloat(c.replace(',', '.')) || 0;
                        setMonthlyBudgetOverride(val > 0 ? val : undefined);
                        setEditingBudget(false);
                      } else if (e.key === 'Escape') {
                        setEditingBudget(false);
                      }
                    }}
                    placeholder="Ex: 4500,00"
                    className="viora-input flex-1 px-2 py-1 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const c = budgetInput.replace(/[R$\s]/g, '').trim();
                      const val =
                        c.includes(',') && c.includes('.')
                          ? parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0
                          : parseFloat(c.replace(',', '.')) || 0;
                      setMonthlyBudgetOverride(val > 0 ? val : undefined);
                      setEditingBudget(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBudget(false)}
                    className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={12} />
                  </button>
                </div>
                {monthlyBudgetOverride !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      setMonthlyBudgetOverride(undefined);
                      setEditingBudget(false);
                    }}
                    className="text-[10.5px] underline cursor-pointer"
                    style={{ color: 'var(--accent-secondary)' }}
                  >
                    Usar renda automaticamente
                  </button>
                )}
              </div>
            )}

            <div
              className="pt-2.5 border-t space-y-1.5 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="flex items-center justify-between gap-1.5"
                title={`Saldo em contas (${formatBRL(activeCashBalance, privacyMode)}) − Pendências do mês atual (${formatBRL(currentCyclePendingTotal, privacyMode)})`}
              >
                <span className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                  Livre após pendentes
                </span>
                <span
                  className="font-semibold tabular-nums whitespace-nowrap shrink-0"
                  style={{ color: projectedUntilPaycheck >= 0 ? 'var(--income)' : 'var(--expense)' }}
                >
                  {formatBRL(projectedUntilPaycheck, privacyMode)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <span className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                  Patrimônio total
                </span>
                <button
                  onClick={() => setActiveNav('investments')}
                  className="font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-secondary)' }}
                  title={`Contas (${formatBRL(totalAvailableBalance, privacyMode)}) + Investimentos (${formatBRL(totalInvestmentsValue, privacyMode)})`}
                >
                  {formatBRL(totalNetWorth, privacyMode)}
                </button>
              </div>
            </div>
          </div>

          {/* Saving Plans / Metas */}
          <div className="viora-card p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Metas Financeiras</h3>
                <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Acumulado: {formatBRL(totalGoalsSaved, privacyMode)}
                </p>
              </div>
              <button
                onClick={() => setActiveNav('goals')}
                className="text-[11px] font-medium cursor-pointer"
                style={{ color: 'var(--accent-secondary)' }}
              >
                Ver todas
              </button>
            </div>

            {goals.length === 0 ? (
              <div className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Nenhuma meta cadastrada ainda.
              </div>
            ) : (
              <div className="space-y-3">
                {goals.slice(0, 3).map((goal) => {
                  const pct = Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100));
                  return (
                    <div
                      key={goal.id}
                      className="p-3 rounded-xl border space-y-2"
                      style={{
                        backgroundColor: 'var(--bg-card-elevated)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium truncate">{goal.name}</span>
                        <span className="font-semibold tabular-nums shrink-0" style={{ color: 'var(--accent-secondary)' }}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: goal.color }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        <span>{formatBRL(goal.currentAmount, privacyMode)}</span>
                        <span>Meta: {formatBRL(goal.targetAmount, privacyMode)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* CENTER COLUMN */}
        <div className="md:col-span-7 lg:col-auto space-y-4 min-w-0">
          {/* Context-aware KPI Row (switches to Card Intelligence when filtering a specific Credit Card) */}
          <div className="grid grid-cols-2 2xl:grid-cols-4 gap-3.5">
            {(selectedCard
              ? [
                  {
                    label: 'Fatura Atual',
                    value: formatBRL(activeCardInvoice, privacyMode),
                    badge: `Vence dia ${String(selectedCard.dueDay).padStart(2, '0')}`,
                    badgeBg: 'var(--accent-soft)',
                    badgeColor: 'var(--accent-secondary)',
                    icon: CreditCard,
                  },
                  {
                    label: 'Gastos no Período',
                    value: formatBRL(kpis.expense, privacyMode),
                    badge: `${filteredTransactions.filter((t) => t.type === 'expense').length} compras`,
                    badgeBg: 'var(--expense-soft)',
                    badgeColor: 'var(--expense)',
                    icon: ArrowUpRight,
                  },
                  {
                    label: 'Limite Disponível',
                    value: formatBRL(activeCardLimitAvail, privacyMode),
                    badge: `Limite ${formatCompactBRL(selectedCard.limit, privacyMode)}`,
                    badgeBg: 'var(--income-soft)',
                    badgeColor: 'var(--income)',
                    icon: Wallet,
                  },
                  {
                    label: 'Uso do Limite',
                    value: `${activeCardUsagePct.toFixed(0)}%`,
                    badge: `Fecha dia ${String(selectedCard.closingDay).padStart(2, '0')}`,
                    badgeBg: activeCardUsagePct >= 80 ? 'var(--expense-soft)' : 'var(--accent-soft)',
                    badgeColor: activeCardUsagePct >= 80 ? 'var(--expense)' : 'var(--accent-secondary)',
                    icon: TrendingUp,
                  },
                ]
              : [
                  {
                    label: 'Receitas',
                    value: formatBRL(kpis.income, privacyMode),
                    badge:
                      kpis.passiveIncome > 0
                        ? `Passiva ${formatCompactBRL(kpis.passiveIncome, privacyMode)}`
                        : 'Ativa + Passiva',
                    badgeBg: 'var(--income-soft)',
                    badgeColor: 'var(--income)',
                    icon: ArrowDownLeft,
                  },
                  {
                    label: 'Despesas',
                    value: formatBRL(kpis.expense, privacyMode),
                    badge:
                      kpis.pendingExpense > 0
                        ? `Pago ${formatCompactBRL(kpis.paidExpense, privacyMode)} · Pend. ${formatCompactBRL(kpis.pendingExpense, privacyMode)}`
                        : `${filteredTransactions.filter((t) => t.type === 'expense').length} lançamentos`,
                    badgeBg: 'var(--expense-soft)',
                    badgeColor: 'var(--expense)',
                    icon: ArrowUpRight,
                  },
                  {
                    label: 'Economia',
                    value: formatBRL(kpis.savings, privacyMode),
                    badge: kpis.income > 0 ? `${kpis.savingsRate.toFixed(0)}% da renda` : 'Sem receita no período',
                    badgeBg: kpis.savings >= 0 ? 'var(--accent-soft)' : 'var(--expense-soft)',
                    badgeColor: kpis.savings >= 0 ? 'var(--accent-secondary)' : 'var(--expense)',
                    icon: PiggyBank,
                  },
                  {
                    label: 'Independenciômetro',
                    value: `${kpis.independencePct.toFixed(1)}%`,
                    badge: 'Rendimentos / Gastos',
                    badgeBg: 'var(--accent-soft)',
                    badgeColor: 'var(--accent-secondary)',
                    icon: TrendingUp,
                  },
                ]
            ).map((kpi, idx) => {
              const Icon = kpi.icon;
              const staggerClass = `viora-stagger-${idx + 1}`;
              return (
                <div key={kpi.label} className={`viora-card viora-card-hover p-4 space-y-3 min-w-0 ${staggerClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--accent-secondary)' }}
                    >
                      <Icon size={15} strokeWidth={1.6} />
                    </div>
                    <span
                      className="text-[10.5px] font-medium px-2 py-0.5 rounded-full truncate"
                      style={{ backgroundColor: kpi.badgeBg, color: kpi.badgeColor }}
                    >
                      {kpi.badge}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xl font-bold tabular-nums tracking-tight truncate">
                      {kpi.value}
                    </p>
                    <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      {kpi.label}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Cashflow / Previsto vs Realizado Chart */}
          <div className="viora-card p-5 space-y-4 viora-stagger-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  {chartTab === 'cashflow' ? 'Fluxo de Caixa Mensal' : 'Previsto × Realizado por Categoria'}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {chartTab === 'cashflow'
                    ? period === 'next_3_months'
                      ? 'Projeção de receitas e despesas dos próximos meses'
                      : 'Receitas reais e despesas dos últimos 6 meses (sem transferências)'
                    : 'Limites do Planejamento × Gastos totais no período'}
                </p>
              </div>

              <div className="inline-flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                <button
                  onClick={() => setChartTab('cashflow')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: chartTab === 'cashflow' ? 'var(--bg-card)' : 'transparent',
                    color: chartTab === 'cashflow' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Fluxo de Caixa
                </button>
                <button
                  onClick={() => setChartTab('budget')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: chartTab === 'budget' ? 'var(--bg-card)' : 'transparent',
                    color: chartTab === 'budget' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  Previsto × Realizado
                </button>
              </div>
            </div>

            <div className="h-[265px] w-full">
              {chartTab === 'cashflow' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={cashflowData}
                    stackOffset="sign"
                    barGap={4}
                    margin={{ top: 20, right: 8, left: -16, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickMargin={14}
                    />
                    <YAxis
                      tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                      domain={cashflowYAxis.domain}
                      ticks={cashflowYAxis.ticks}
                      tickFormatter={(v: number) => {
                        if (privacyMode) return '••';
                        if (v === 0) return 'R$ 0';
                        const sign = v < 0 ? '-' : '';
                        return `${sign}R$ ${formatChartValue(v)}`;
                      }}
                    />
                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                    <Tooltip
                      cursor={{ fill: 'var(--accent-soft)' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload;
                        return (
                          <div
                            className="p-3 rounded-xl border text-xs space-y-1"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              borderColor: 'var(--border-strong)',
                              boxShadow: 'var(--shadow-card)',
                            }}
                          >
                            <div className="font-semibold mb-1">{label}</div>
                            <div className="flex items-center justify-between gap-4">
                              <span style={{ color: 'var(--text-secondary)' }}>Receitas:</span>
                              <span className="font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                                {formatBRL(row.income, privacyMode)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span style={{ color: 'var(--text-secondary)' }}>Despesas:</span>
                              <span className="font-semibold tabular-nums" style={{ color: '#c4b5fd' }}>
                                {formatBRL(row.expenseAbs, privacyMode)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="income" name="Receitas" fill="#7c3aed" radius={[6, 6, 0, 0]} maxBarSize={26} isAnimationActive={false}>
                      <LabelList
                        dataKey="income"
                        position="top"
                        offset={5}
                        formatter={(v: number) => (v > 0 ? formatChartValue(v, privacyMode) : '')}
                        style={{ fill: 'var(--text-secondary)', fontSize: 9.5, fontWeight: 500 }}
                      />
                    </Bar>
                    <Bar dataKey="expenseNeg" name="Despesas" fill="#c4b5fd" radius={[6, 6, 0, 0]} maxBarSize={26} isAnimationActive={false}>
                      <LabelList
                        dataKey="expenseAbs"
                        content={(props) => {
                          const { x, y, width, height, value } = props as {
                            x?: number;
                            y?: number;
                            width?: number;
                            height?: number;
                            value?: number;
                          };
                          if (!value || value <= 0 || x == null || y == null || width == null || height == null) {
                            return null;
                          }
                          const bottomY = Math.max(y, y + height) + 12;
                          return (
                            <text
                              x={x + width / 2}
                              y={bottomY}
                              textAnchor="middle"
                              fill="var(--text-muted)"
                              fontSize={9.5}
                              fontWeight={500}
                            >
                              {formatChartValue(value, privacyMode)}
                            </text>
                          );
                        }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : budgetComparisonData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-center px-4" style={{ color: 'var(--text-muted)' }}>
                  A categoria filtrada é de receita — selecione uma categoria de despesa ou "Todas as categorias" para comparar Previsto × Realizado.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={budgetComparisonData}
                    barGap={6}
                    margin={{ top: 20, right: 10, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => (privacyMode ? '••' : `R$ ${formatChartValue(v)}`)}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--accent-soft)' }}
                      formatter={(val: number) => formatBRL(val, privacyMode)}
                      contentStyle={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Previsto" fill="#4c3b7c" radius={[6, 6, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                      <LabelList
                        dataKey="Previsto"
                        position="top"
                        offset={5}
                        formatter={(v: number) => (v > 0 ? formatChartValue(v, privacyMode) : '')}
                        style={{ fill: 'var(--text-muted)', fontSize: 9.5, fontWeight: 500 }}
                      />
                    </Bar>
                    <Bar dataKey="Realizado" fill="#a78bfa" radius={[6, 6, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                      <LabelList
                        dataKey="Realizado"
                        position="top"
                        offset={5}
                        formatter={(v: number) => (v > 0 ? formatChartValue(v, privacyMode) : '')}
                        style={{ fill: 'var(--text-primary)', fontSize: 9.5, fontWeight: 500 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Recent Transactions Table */}
          <div className="viora-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Transações Recentes</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Contas em Pix/Boleto alternam Pago/Pendente · Compras no Crédito são quitadas pela fatura
                </p>
              </div>
              <button
                onClick={() => setActiveNav('transactions')}
                className="text-xs font-medium cursor-pointer shrink-0"
                style={{ color: 'var(--accent-secondary)' }}
              >
                Ver todas →
              </button>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Wallet size={28} className="mx-auto" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium">Nenhuma movimentação neste filtro</p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Use o botão <strong>Registro IA</strong> no topo para lançar em segundos ou sincronize via <strong>Open Finance</strong>.
                </p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {filteredTransactions.slice(0, 7).map((tx) => {
                  const cat = categories.find((c) => c.id === tx.categoryId);
                  const card = cards.find((c) => c.id === tx.cardId);
                  const isCreditPurchase =
                    tx.type === 'expense' && (tx.paymentMethod === 'credit' || card?.kind === 'credit');
                  const isOpenFinance =
                    tx.source === 'open_finance' || (tx.tags ?? []).includes('open_finance');

                  return (
                    <div
                      key={tx.id}
                      className="group flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--bg-hover)]/45 transition-colors"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {/* Left: Category dot + Description + compact metadata */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              tx.type === 'transfer' || tx.type === 'invoice_payment'
                                ? 'var(--accent-secondary)'
                                : cat?.color ?? '#8b5cf6',
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="text-[13px] font-medium truncate leading-snug"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {tx.description}
                            </span>
                            {isOpenFinance && (
                              <span
                                className="inline-flex items-center shrink-0"
                                style={{ color: 'var(--accent-secondary)' }}
                                title="Sincronizado via Open Finance"
                              >
                                <Landmark size={11} />
                              </span>
                            )}
                            {tx.needsReview && (
                              <button
                                type="button"
                                onClick={() => confirmOpenFinanceTx(tx.id)}
                                title="Categoria sugerida pelo Open Finance — clique para confirmar em 1 clique"
                                className="px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold shrink-0 cursor-pointer hover:opacity-90"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-secondary)',
                                }}
                              >
                                ✓ Confirmar
                              </button>
                            )}
                          </div>
                          <div
                            className="text-[11px] truncate mt-0.5 flex items-center gap-1.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">
                              {tx.type === 'invoice_payment'
                                ? 'Pagamento de Fatura'
                                : tx.type === 'transfer'
                                ? isRedemptionTx(tx)
                                  ? 'Resgate de Investimento'
                                  : 'Transferência'
                                : cat?.name ?? 'Movimentação'}
                            </span>
                            {tx.paymentSplits && tx.paymentSplits.length > 1 ? (
                              <>
                                <span>·</span>
                                <span
                                  className="truncate font-medium"
                                  style={{ color: 'var(--accent-secondary)' }}
                                >
                                  Pagamento Misto
                                </span>
                              </>
                            ) : (
                              card && (
                                <>
                                  <span>·</span>
                                  <span className="truncate">{formatCardNameTitleCase(card.name)}</span>
                                </>
                              )
                            )}
                            <span>·</span>
                            <span className="shrink-0 tabular-nums">{formatShortDateBR(tx.date)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Amount + Status + Actions */}
                      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                        <span
                          className="text-[12.5px] font-semibold tabular-nums whitespace-nowrap"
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
                          tx.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => (card ? triggerPayForCard(card.id) : setActiveNav('cards'))}
                              title="Compra na fatura aberta — clique para pagar a fatura deste cartão"
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap hover:opacity-90"
                              style={{
                                backgroundColor: 'var(--warning-soft)',
                                color: 'var(--warning)',
                              }}
                            >
                              Na fatura
                            </button>
                          ) : (
                            <span
                              title="Fatura deste cartão já quitada"
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--income-soft)',
                                color: 'var(--income)',
                              }}
                            >
                              Fatura paga
                            </span>
                          )
                        ) : (
                          <button
                            onClick={() => toggleTransactionStatus(tx.id)}
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor:
                                tx.status === 'completed' ? 'var(--income-soft)' : 'var(--warning-soft)',
                              color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                            }}
                          >
                            {tx.status === 'completed' ? 'Pago' : 'Pendente'}
                          </button>
                        )}

                        <div className="hidden sm:inline-flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => duplicateTransaction(tx.id)}
                            title="Duplicar para hoje"
                            className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Copy size={13} strokeWidth={1.6} />
                          </button>
                          <button
                            onClick={() => deleteTransaction(tx.id)}
                            title="Excluir"
                            className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 size={13} strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="md:col-span-12 lg:col-auto grid grid-cols-1 md:grid-cols-3 lg:grid-cols-1 gap-4 content-start min-w-0">
          {/* Statistics Donut */}
          <div className="viora-card p-4 sm:p-5 space-y-3.5">
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold">Distribuição</h3>
              <div className="grid grid-cols-2 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                <button
                  onClick={() => setStatTab('expense')}
                  className="py-1.5 text-xs rounded-lg font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: statTab === 'expense' ? 'var(--bg-card)' : 'transparent',
                    color: statTab === 'expense' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Despesas
                </button>
                <button
                  onClick={() => setStatTab('income')}
                  className="py-1.5 text-xs rounded-lg font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: statTab === 'income' ? 'var(--bg-card)' : 'transparent',
                    color: statTab === 'income' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Receitas
                </button>
              </div>
            </div>

            {categoryBreakdown.length === 0 ? (
              <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Sem dados para o período selecionado.
              </div>
            ) : (
              <>
                <div className="h-[180px] relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryBreakdown}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={78}
                        paddingAngle={3}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {categoryBreakdown.map((entry) => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: number) => formatBRL(val, privacyMode)}
                        wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
                        position={{ x: 6, y: -12 }}
                        contentStyle={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: '12px',
                          fontSize: '11.5px',
                          padding: '6px 10px',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 z-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {statTab === 'expense' ? 'Total Despesas' : 'Total Receitas'}
                    </span>
                    <span className="font-display text-sm font-bold tabular-nums mt-0.5">
                      {formatCompactBRL(
                        statTab === 'expense' ? kpis.expense : kpis.income,
                        privacyMode
                      )}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {categoryBreakdown.slice(0, 5).map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0"
                          style={{ backgroundColor: `${item.color}24`, color: item.color }}
                        >
                          {item.pct}%
                        </span>
                        <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                          {item.name}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums shrink-0">
                        {formatBRL(item.amount, privacyMode)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Upcoming Bills */}
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarClock size={15} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                <h3 className="text-sm font-semibold truncate">Próximos Vencimentos</h3>
              </div>
              <span
                className="text-[11px] font-semibold tabular-nums shrink-0"
                style={{ color: 'var(--warning)' }}
                title={`Total somando todos os ${allUpcomingBills.length} vencimento(s) pendentes`}
              >
                {formatBRL(upcomingAllTotal, privacyMode)}
              </span>
            </div>

            {upcomingBillsDisplayed.length === 0 ? (
              <p className="text-xs py-3 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhuma conta pendente próxima.
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingBillsDisplayed.map((bill) => {
                  const dueInfo = formatDueIntervalLabel(bill.dueDate);
                  const billCard = bill.cardId ? cards.find((c) => c.id === bill.cardId) : undefined;
                  const cycleHint = billCard
                    ? ` · Fecha dia ${String(billCard.closingDay).padStart(2, '0')} · Vence dia ${String(billCard.dueDay).padStart(2, '0')}`
                    : '';
                  return (
                    <div
                      key={bill.id}
                      onClick={() => setSelectedUpcomingDetail(bill)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedUpcomingDetail(bill);
                        }
                      }}
                      className="group relative flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors hover:border-[var(--accent-primary)]/50"
                      style={{
                        backgroundColor: 'var(--bg-card-elevated)',
                        borderColor: 'var(--border-subtle)',
                      }}
                      title={`${dueInfo.full}${cycleHint} — Clique para ver detalhes`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate group-hover:text-[var(--accent-secondary)] transition-colors">
                          {bill.description}
                        </p>
                        <p
                          className="text-[10px] truncate whitespace-nowrap mt-0.5"
                          style={{
                            color: dueInfo.isOverdue ? 'var(--expense)' : 'var(--text-muted)',
                          }}
                        >
                          Vence {formatShortDateBR(bill.dueDate)} ·{' '}
                          <span className="underline decoration-dotted">Detalhes</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-semibold tabular-nums whitespace-nowrap">
                          {formatBRL(bill.amount, privacyMode)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (bill.kind === 'card_invoice' && bill.cardId) {
                              openPayInvoiceModal({
                                cardId: bill.cardId,
                                cardName: bill.cardName || 'Cartão',
                                dueDate: bill.dueDate,
                                amount: bill.amount,
                                linkedAccountId: bill.linkedAccountId,
                                pendingTxIds: bill.pendingTxIds ?? [],
                              });
                            } else {
                              toggleTransactionStatus(bill.id);
                            }
                          }}
                          title={
                            bill.kind === 'card_invoice'
                              ? 'Escolher conta e pagar esta fatura'
                              : 'Marcar como pago'
                          }
                          className="p-1 rounded-lg hover:bg-[var(--income-soft)] cursor-pointer"
                          style={{ color: 'var(--income)' }}
                        >
                          <CheckCircle2 size={15} />
                        </button>
                      </div>

                      {/* Styled hover popover (desktop) anchored right so it never overflows the screen */}
                      <div
                        className="hidden lg:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-1.5 z-30 w-max max-w-[240px] px-2.5 py-1.5 rounded-xl border text-[10.5px] font-medium leading-snug shadow-xl"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-strong)',
                          color: dueInfo.isOverdue ? 'var(--expense)' : 'var(--text-primary)',
                        }}
                      >
                        <div>{dueInfo.full}</div>
                        {billCard && (
                          <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            Fecha dia {String(billCard.closingDay).padStart(2, '0')} · Vence dia{' '}
                            {String(billCard.dueDay).padStart(2, '0')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {allUpcomingBills.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setActiveNav('calendar')}
                    className="w-full py-1.5 text-[11px] font-medium text-center rounded-xl hover:bg-[var(--bg-muted)] cursor-pointer transition-colors"
                    style={{ color: 'var(--accent-secondary)' }}
                  >
                    Ver todos os {allUpcomingBills.length} vencimentos →
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Real-Data Smart Insights + On-Demand Gemini AI */}
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lightbulb size={15} style={{ color: 'var(--accent-secondary)' }} />
                <h3 className="text-sm font-semibold">Insights Viora</h3>
              </div>
              <button
                type="button"
                onClick={handleGenerateAiInsights}
                disabled={aiInsightsLoading || transactions.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer disabled:opacity-45 hover:border-[var(--accent-primary)] transition-colors"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--accent-secondary)',
                }}
                title="Gerar análise personalizada com Gemini IA"
              >
                {aiInsightsLoading ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
                {aiInsights ? 'Atualizar IA' : 'Analisar IA'}
              </button>
            </div>

            {aiInsightsError && (
              <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                {aiInsightsError}
              </p>
            )}

            <div className="space-y-2.5">
              {aiInsightsLoading ? (
                [1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl border space-y-2"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card-elevated)' }}
                  >
                    <div className="viora-skeleton h-3 w-32" />
                    <div className="viora-skeleton h-2.5 w-full" />
                    <div className="viora-skeleton h-2.5 w-3/4" />
                  </div>
                ))
              ) : (
                displayedInsights.map((ins, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl border space-y-1"
                    style={{
                      backgroundColor:
                        ins.tone === 'warn'
                          ? 'var(--warning-soft)'
                          : ins.tone === 'good'
                          ? 'var(--income-soft)'
                          : 'var(--accent-soft)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <Target size={12} />
                      {ins.title}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {ins.detail}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Bill / Invoice Details Modal */}
      {selectedUpcomingDetail &&
        createPortal(
          (() => {
            const detail = selectedUpcomingDetail;
            const isInvoice = detail.kind === 'card_invoice';
            const dueInfo = formatDueIntervalLabel(detail.dueDate);
            const detailCard = detail.cardId ? cards.find((c) => c.id === detail.cardId) : undefined;
            const invoiceTxs = isInvoice
              ? transactions
                  .filter((t) => detail.pendingTxIds?.includes(t.id))
                  .sort((a, b) => b.date.localeCompare(a.date))
              : [];
            const singleBillTx = !isInvoice
              ? transactions.find((t) => t.id === detail.id)
              : undefined;
            const singleCat = singleBillTx
              ? categories.find((c) => c.id === singleBillTx.categoryId)
              : undefined;
            const singleAcc = singleBillTx?.accountId
              ? accounts.find((a) => a.id === singleBillTx.accountId)
              : undefined;

            return (
              <div
                className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
                onClick={() => setSelectedUpcomingDetail(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="viora-card w-full max-w-md max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  <div
                    className="px-5 py-4 border-b flex items-start justify-between gap-3 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                      >
                        {isInvoice ? <CreditCard size={17} /> : <CalendarClock size={17} />}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold truncate">
                          {detail.description}
                        </h3>
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Total:{' '}
                          <strong style={{ color: 'var(--text-primary)' }}>
                            {formatBRL(detail.amount, privacyMode)}
                          </strong>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedUpcomingDetail(null)}
                      className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {/* Due interval & billing cycle banner (visible on mobile & desktop) */}
                  <div
                    className="px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: dueInfo.isOverdue ? 'var(--expense-soft)' : 'var(--bg-muted)',
                    }}
                  >
                    <span
                      className="font-semibold"
                      style={{
                        color: dueInfo.isOverdue
                          ? 'var(--expense)'
                          : dueInfo.isSoon
                          ? 'var(--warning)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {dueInfo.full}
                    </span>
                    {detailCard && (
                      <span style={{ color: 'var(--text-muted)' }}>
                        Fecha dia {String(detailCard.closingDay).padStart(2, '0')} · Vence dia{' '}
                        {String(detailCard.dueDay).padStart(2, '0')}
                      </span>
                    )}
                  </div>

                  <div className="p-5 overflow-y-auto space-y-3 flex-1">
                    {isInvoice ? (
                      <>
                        {invoiceTxs.length === 0 ? (
                          <p className="text-xs text-center py-4" style={{ color: 'var(--text-muted)' }}>
                            Nenhum lançamento pendente encontrado nesta fatura.
                          </p>
                        ) : (
                          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                            {invoiceTxs.map((tx) => {
                              const cat = categories.find((c) => c.id === tx.categoryId);
                              const splitForCard = tx.paymentSplits?.find(
                                (sp) => sp.method === 'credit' && sp.cardId === detail.cardId
                              );
                              const lineAmount = splitForCard ? splitForCard.amount : tx.amount;
                              return (
                                <div
                                  key={tx.id}
                                  className="py-2.5 flex items-center justify-between gap-3"
                                  style={{ borderColor: 'var(--border-subtle)' }}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: cat?.color ?? '#8b5cf6' }}
                                    />
                                    <div className="min-w-0">
                                      <p className="text-xs font-medium truncate">{tx.description}</p>
                                      <p className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                                        {cat?.name ?? 'Despesa'} · Compra em {formatShortDateBR(tx.date)}
                                        {tx.installment && ` · Parcela ${tx.installment.current}/${tx.installment.total}`}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="text-xs font-semibold tabular-nums shrink-0">
                                    {formatBRL(lineAmount, privacyMode)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {detail.partialPaid && detail.partialPaid > 0 && (
                          <div
                            className="px-3 py-2 rounded-xl flex items-center justify-between text-xs"
                            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                          >
                            <span>Pagamento parcial já abatido</span>
                            <span className="font-semibold tabular-nums">
                              − {formatBRL(detail.partialPaid, privacyMode)}
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        <div
                          className="p-3 rounded-xl border space-y-2"
                          style={{
                            backgroundColor: 'var(--bg-card-elevated)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <span style={{ color: 'var(--text-muted)' }}>Categoria</span>
                            <span className="font-medium flex items-center gap-1.5">
                              {singleCat && (
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: singleCat.color }}
                                />
                              )}
                              {singleCat?.name ?? 'Despesa'}
                              {singleBillTx?.subcategory ? ` · ${singleBillTx.subcategory}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span style={{ color: 'var(--text-muted)' }}>Forma de pagamento</span>
                            <span className="font-medium uppercase text-[11px]">
                              {singleBillTx?.paymentMethod ?? 'boleto'}
                            </span>
                          </div>
                          {singleAcc && (
                            <div className="flex items-center justify-between">
                              <span style={{ color: 'var(--text-muted)' }}>Conta vinculada</span>
                              <span className="font-medium">{singleAcc.name}</span>
                            </div>
                          )}
                          {singleBillTx?.merchant && (
                            <div className="flex items-center justify-between">
                              <span style={{ color: 'var(--text-muted)' }}>Estabelecimento</span>
                              <span className="font-medium">{singleBillTx.merchant}</span>
                            </div>
                          )}
                          {singleBillTx?.notes && (
                            <div className="pt-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                              <span className="block text-[10.5px] mb-0.5" style={{ color: 'var(--text-muted)' }}>
                                Observações
                              </span>
                              <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                                {singleBillTx.notes}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    className="px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUpcomingDetail(null);
                        setActiveNav(isInvoice ? 'cards' : 'transactions');
                      }}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-secondary)' }}
                    >
                      {isInvoice ? 'Ver em Cartões' : 'Ver em Movimentações'}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedUpcomingDetail(null)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Fechar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUpcomingDetail(null);
                          if (isInvoice && detail.cardId) {
                            openPayInvoiceModal({
                              cardId: detail.cardId,
                              cardName: detail.cardName || 'Cartão',
                              dueDate: detail.dueDate,
                              amount: detail.amount,
                              linkedAccountId: detail.linkedAccountId,
                              pendingTxIds: detail.pendingTxIds ?? [],
                            });
                          } else {
                            toggleTransactionStatus(detail.id);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      >
                        <CheckCircle2 size={13} />
                        {isInvoice ? 'Pagar fatura' : 'Marcar como pago'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {/* Controlled Invoice Payment Confirmation Modal */}
      {payModalTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
            onClick={() => setPayModalTarget(null)}
          >
            <form
              onSubmit={handleConfirmPayInvoice}
              onClick={(e) => e.stopPropagation()}
              className="viora-card w-full max-w-md p-5 space-y-4 shadow-2xl"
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
                      Pagar Fatura {payModalTarget.cardName}
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Vencimento {formatShortDateBR(payModalTarget.dueDate)} · Total aberto{' '}
                      {formatBRL(payModalTarget.amount, privacyMode)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPayModalTarget(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Conta pagadora (onde o dinheiro vai sair)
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

                {accounts.find((a) => a.id === payAccountId)?.pluggyId && (
                  <p
                    className="text-[10.5px] px-3 py-2 rounded-xl"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                  >
                    Esta conta usa <strong>Open Finance</strong>: quando o banco registrar esse pagamento no extrato, a Viora reconhece e evita duplicar automaticamente.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setPayModalTarget(null)}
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
