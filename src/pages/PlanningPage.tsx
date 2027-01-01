import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Pencil,
  Percent,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../store/financeStore';
import { VioraSelect } from '../components/ui/VioraSelect';
import { VioraDatePicker } from '../components/ui/VioraDatePicker';
import { PaymentMethod, Transaction } from '../types/finance';
import {
  formatBRL,
  formatCompactBRL,
  formatShortDateBR,
  getCategoryBudgetForMonth,
  getMostFrequentCreditCard,
  MONTH_LABELS_PT,
} from '../utils/formatters';

function isRedemptionTx(tx: Transaction): boolean {
  if ((tx.tags ?? []).includes('resgate')) return true;
  if (tx.subcategory === 'Resgate de Investimentos') return true;
  const norm = tx.description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /^resgate\b/.test(norm);
}

function parseBRLInput(raw: string): number {
  const c = raw.replace(/[R$\s]/g, '').trim();
  if (!c) return 0;
  if (c.includes(',') && c.includes('.')) {
    return parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return parseFloat(c.replace(',', '.')) || 0;
}

export const PlanningPage: React.FC = () => {
  const {
    categories,
    transactions,
    accounts,
    cards,
    privacyMode,
    setActiveNav,
    setSelectedCardId,
    updateCategoryBudget,
    setMonthCategoryBudgets,
    addTransaction,
    addTransactionsBatch,
    updateTransaction,
    deleteTransaction,
    toggleTransactionStatus,
    savingsTargetPct,
    setSavingsTargetPct,
    monthlyBudgetOverride,
  } = useFinance();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth()); // 0..11
  const [viewMode, setViewMode] = useState<'monthly' | 'annual'>('monthly');
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);

  // Inline editing of category monthly budget (Previsto)
  const [editingBudgetCatId, setEditingBudgetCatId] = useState<string | null>(null);
  const [budgetInput, setBudgetInput] = useState('');

  // Modal to add a new planned expense (Gasto Previsto)
  const [showPlannedModal, setShowPlannedModal] = useState(false);
  const [plannedDesc, setPlannedDesc] = useState('');
  const [plannedAmountInput, setPlannedAmountInput] = useState('');
  const [plannedCategoryId, setPlannedCategoryId] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const [plannedMethod, setPlannedMethod] = useState<PaymentMethod>('boleto');
  const [plannedAccountId, setPlannedAccountId] = useState(accounts[0]?.id ?? '');
  const [plannedCardId, setPlannedCardId] = useState('');
  const [plannedAddToCategoryBudget, setPlannedAddToCategoryBudget] = useState(true);
  const [plannedRecurring, setPlannedRecurring] = useState(false);
  const [plannedRecurMonths, setPlannedRecurMonths] = useState(12);

  // Confirm delete planned item modal
  const [deletingPlannedTx, setDeletingPlannedTx] = useState<Transaction | null>(null);

  // Inline "Realizar / Pagar" confirmation for a pending/planned item (allows same or different realized value)
  const [realizingTxId, setRealizingTxId] = useState<string | null>(null);
  const [realizeAmountInput, setRealizeAmountInput] = useState('');

  // Inline edit of a pending/planned item's planned amount & description
  const [editingPlannedTxId, setEditingPlannedTxId] = useState<string | null>(null);
  const [editPlannedDesc, setEditPlannedDesc] = useState('');
  const [editPlannedAmt, setEditPlannedAmt] = useState('');

  const selectedYM = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const preferredCardId = useMemo(
    () => getMostFrequentCreditCard(transactions, cards),
    [transactions, cards]
  );

  // Close modals with ESC
  useEffect(() => {
    if (!showPlannedModal && !deletingPlannedTx) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPlannedModal(false);
        setDeletingPlannedTx(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPlannedModal, deletingPlannedTx]);

  const openNewPlannedModal = (presetCategoryId?: string) => {
    const targetCatId = presetCategoryId || expenseCategories[0]?.id || 'cat_moradia';
    const targetCat = expenseCategories.find((c) => c.id === targetCatId);
    const defaultDay = String(Math.min(now.getDate(), 28)).padStart(2, '0');
    setPlannedCategoryId(targetCatId);
    setPlannedDesc('');
    setPlannedAmountInput('');
    setPlannedDate(`${selectedYM}-${defaultDay}`);
    setPlannedMethod('boleto');
    setPlannedAccountId(accounts[0]?.id ?? '');
    setPlannedCardId(preferredCardId ?? cards[0]?.id ?? '');
    setPlannedAddToCategoryBudget(targetCat ? getCategoryBudgetForMonth(targetCat, selectedYM) === 0 : true);
    setPlannedRecurring(false);
    setPlannedRecurMonths(12);
    setShowPlannedModal(true);
  };

  const handleSaveNewPlanned = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseBRLInput(plannedAmountInput);
    if (!plannedDesc.trim() || amount <= 0 || !plannedCategoryId) return;

    const cat = expenseCategories.find((c) => c.id === plannedCategoryId);
    const baseDate = plannedDate || `${selectedYM}-15`;
    const [baseY, baseM, baseD] = baseDate.split('-').map(Number);
    const totalMonths = plannedRecurring ? Math.max(2, Math.min(24, plannedRecurMonths)) : 1;
    const cleanAmt = Math.round(amount * 100) / 100;
    const isCredit = plannedMethod === 'credit';
    const resolvedCard = isCredit ? cards.find((c) => c.id === plannedCardId) : undefined;
    const resolvedAccountId = isCredit
      ? resolvedCard?.linkedAccountId ?? accounts[0]?.id
      : plannedAccountId || accounts[0]?.id;

    const batchToCreate: Array<Omit<Transaction, 'id' | 'createdAt'>> = [];
    const budgetIncrements: Array<{ ym: string; nextVal: number }> = [];

    for (let i = 0; i < totalMonths; i++) {
      const targetDateObj = new Date(baseY, baseM - 1 + i, 1);
      const ty = targetDateObj.getFullYear();
      const tm = targetDateObj.getMonth() + 1;
      const maxDay = new Date(ty, tm, 0).getDate();
      const safeDay = Math.min(Math.max(1, baseD || 15), maxDay);
      const isoDate = `${ty}-${String(tm).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
      const targetYM = isoDate.slice(0, 7);

      batchToCreate.push({
        description: plannedDesc.trim(),
        amount: cleanAmt,
        plannedAmount: cleanAmt,
        type: 'expense',
        categoryId: plannedCategoryId,
        subcategory: cat?.subcategories[0],
        date: isoDate,
        status: 'pending',
        paymentMethod: plannedMethod,
        cardId: isCredit ? resolvedCard?.id : undefined,
        accountId: resolvedAccountId,
        tags: plannedRecurring ? ['previsto', 'recorrente'] : ['previsto'],
        isRecurring: plannedRecurring,
        recurrenceInterval: plannedRecurring ? 'monthly' : undefined,
        notes: plannedRecurring
          ? 'Gasto previsto recorrente mensal (Planejamento)'
          : 'Gasto previsto criado no Planejamento',
      });

      if (plannedAddToCategoryBudget && cat) {
        const currentMonthBudget = getCategoryBudgetForMonth(cat, targetYM);
        budgetIncrements.push({
          ym: targetYM,
          nextVal: Math.round((currentMonthBudget + cleanAmt) * 100) / 100,
        });
      }
    }

    if (batchToCreate.length === 1) {
      addTransaction(batchToCreate[0]);
    } else {
      addTransactionsBatch(batchToCreate);
    }

    if (cat) {
      for (const inc of budgetIncrements) {
        updateCategoryBudget(cat.id, inc.nextVal, inc.ym);
      }
    }

    setExpandedCatId(plannedCategoryId);
    setShowPlannedModal(false);
  };

  const handleConfirmRealize = (tx: Transaction) => {
    const actualVal = parseBRLInput(realizeAmountInput);
    if (actualVal <= 0) return;
    updateTransaction(tx.id, {
      status: 'completed',
      amount: Math.round(actualVal * 100) / 100,
      plannedAmount: tx.plannedAmount ?? tx.amount,
    });
    setRealizingTxId(null);
    setRealizeAmountInput('');
  };

  const handleSavePlannedEdit = (tx: Transaction) => {
    const newAmt = parseBRLInput(editPlannedAmt);
    if (!editPlannedDesc.trim() || newAmt <= 0) return;
    updateTransaction(tx.id, {
      description: editPlannedDesc.trim(),
      amount: Math.round(newAmt * 100) / 100,
      plannedAmount: Math.round(newAmt * 100) / 100,
    });
    setEditingPlannedTxId(null);
  };

  // Monthly metrics
  const monthlySummary = useMemo(() => {
    let activeIncome = 0;
    let passiveIncome = 0;
    let salaryIncome = 0;
    let totalPaidExpense = 0;
    let totalPendingExpense = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(selectedYM)) continue;
      if (tx.type === 'income' && !isRedemptionTx(tx)) {
        const textNorm = `${tx.description} ${tx.subcategory ?? ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const isPassive =
          tx.categoryId === 'cat_rec_passiva' ||
          textNorm.includes('rendimento') ||
          textNorm.includes('dividendo');

        if (isPassive) {
          passiveIncome += tx.amount;
        } else {
          activeIncome += tx.amount;
          if (textNorm.includes('salario')) {
            salaryIncome += tx.amount;
          }
        }
      } else if (tx.type === 'expense') {
        if (tx.status === 'completed') totalPaidExpense += tx.amount;
        else totalPendingExpense += tx.amount;
      }
    }

    const totalExpense = totalPaidExpense + totalPendingExpense;
    const totalIncome = activeIncome + passiveIncome;
    // Aligned 100% with Dashboard: includes both paid expenses AND open credit card / pending expenses
    const saved = totalIncome - totalExpense;

    // Renda comprometida considera o Salário do mês (ou orçamento mensal / receita ativa como fallback)
    const committedBase =
      salaryIncome > 0
        ? salaryIncome
        : monthlyBudgetOverride && monthlyBudgetOverride > 0
        ? monthlyBudgetOverride
        : activeIncome > 0
        ? activeIncome
        : totalIncome;
    const committedBaseLabel =
      salaryIncome > 0
        ? 'Salário'
        : monthlyBudgetOverride && monthlyBudgetOverride > 0
        ? 'Orçamento'
        : activeIncome > 0
        ? 'Receita ativa'
        : 'Receitas';

    const committedPct = committedBase > 0 ? (totalExpense / committedBase) * 100 : 0;
    const savedPct = totalIncome > 0 ? (saved / totalIncome) * 100 : 0;
    const independencePct = totalExpense > 0 ? (passiveIncome / totalExpense) * 100 : 0;
    const benchmark30 = committedBase * 0.3;
    const benchmark50 = committedBase * 0.5;
    const customTargetVal = committedBase * (savingsTargetPct / 100);

    return {
      activeIncome,
      passiveIncome,
      salaryIncome,
      committedBase,
      committedBaseLabel,
      totalIncome,
      totalPaidExpense,
      totalPendingExpense,
      totalExpense,
      saved,
      committedPct,
      savedPct,
      independencePct,
      benchmark30,
      benchmark50,
      customTargetVal,
    };
  }, [transactions, selectedYM, savingsTargetPct, monthlyBudgetOverride]);

  // Per-category monthly breakdown (aligned 100% with Dashboard: totalSpent = Pagos + Na fatura/Pendentes)
  const categoryRows = useMemo(() => {
    return expenseCategories.map((cat) => {
      const catTxs = transactions
        .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(selectedYM))
        .sort((a, b) => a.date.localeCompare(b.date));

      const paidTxs = catTxs.filter((t) => t.status === 'completed');
      const pendingTxs = catTxs.filter((t) => t.status === 'pending');

      const realized = paidTxs.reduce((s, t) => s + t.amount, 0);
      const pendingTotal = pendingTxs.reduce((s, t) => s + t.amount, 0);
      const totalSpent = Math.round((realized + pendingTotal) * 100) / 100;
      const itemsPlannedSum = catTxs.reduce((s, t) => s + (t.plannedAmount ?? t.amount), 0);
      const budget = getCategoryBudgetForMonth(cat, selectedYM);

      const pctPaid = budget > 0 ? (realized / budget) * 100 : realized > 0 ? 100 : 0;
      const pctPending = budget > 0 ? (pendingTotal / budget) * 100 : pendingTotal > 0 ? 100 : 0;

      return {
        category: cat,
        budget,
        realized,
        pendingTotal,
        totalSpent,
        itemsPlannedSum,
        diff: Math.round((budget - totalSpent) * 100) / 100,
        pctPaid,
        pctPending,
        paidTxs,
        pendingTxs,
      };
    });
  }, [expenseCategories, transactions, selectedYM]);

  const totalBudget = categoryRows.reduce((s, r) => s + r.budget, 0);

  // Verifica se o mês selecionado já foi confirmado/configurado pelo usuário
  const hasExplicitMonthBudgets = useMemo(
    () =>
      expenseCategories.some(
        (c) => c.monthlyBudgets && Object.prototype.hasOwnProperty.call(c.monthlyBudgets, selectedYM)
      ),
    [expenseCategories, selectedYM]
  );

  const prevMonthDate = new Date(selectedYear, selectedMonth - 1, 1);
  const prevYM = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthBudgetTotal = useMemo(
    () => expenseCategories.reduce((sum, c) => sum + getCategoryBudgetForMonth(c, prevYM), 0),
    [expenseCategories, prevYM]
  );

  const handleConfirmKeepBudgets = () => {
    const map: Record<string, number> = {};
    for (const r of categoryRows) map[r.category.id] = r.budget;
    setMonthCategoryBudgets(
      selectedYM,
      map,
      `Previstos de ${MONTH_LABELS_PT[selectedMonth]}/${selectedYear} confirmados.`
    );
  };

  const handleResetMonthBudgets = () => {
    const map: Record<string, number> = {};
    for (const c of expenseCategories) map[c.id] = 0;
    setMonthCategoryBudgets(
      selectedYM,
      map,
      `Previstos de ${MONTH_LABELS_PT[selectedMonth]}/${selectedYear} zerados.`
    );
  };

  const handleCopyPrevMonthBudgets = () => {
    const map: Record<string, number> = {};
    for (const c of expenseCategories) map[c.id] = getCategoryBudgetForMonth(c, prevYM);
    setMonthCategoryBudgets(
      selectedYM,
      map,
      `Previstos copiados de ${MONTH_LABELS_PT[prevMonthDate.getMonth()]}/${prevMonthDate.getFullYear()}.`
    );
  };

  // Annual 12-month series (Jan..Dec)
  const annualSeries = useMemo(() => {
    return MONTH_LABELS_PT.map((label, idx) => {
      const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      let activeInc = 0;
      let passiveInc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (!tx.date.startsWith(ym)) continue;
        if (tx.type === 'income' && !isRedemptionTx(tx)) {
          if (tx.categoryId === 'cat_rec_passiva') passiveInc += tx.amount;
          else activeInc += tx.amount;
        } else if (tx.type === 'expense') {
          exp += tx.amount;
        }
      }
      const totalInc = activeInc + passiveInc;
      return {
        month: label,
        ym,
        activeInc: Math.round(activeInc),
        passiveInc: Math.round(passiveInc),
        Receitas: Math.round(totalInc),
        Despesas: Math.round(exp),
        Economia: Math.round(totalInc - exp),
      };
    });
  }, [transactions, selectedYear]);

  // Annual category matrix
  const annualCategoryMatrix = useMemo(() => {
    return expenseCategories.map((cat) => {
      const months = MONTH_LABELS_PT.map((_, idx) => {
        const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
        return transactions
          .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(ym))
          .reduce((s, t) => s + t.amount, 0);
      });
      const total = months.reduce((a, b) => a + b, 0);
      return { cat, months, total };
    });
  }, [expenseCategories, transactions, selectedYear]);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Planejamento — Previsto × Realizado</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Defina o previsto por categoria, lance gastos previstos e marque como Pago para cair automaticamente em Realizado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <button
              onClick={() => setViewMode('monthly')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === 'monthly' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'monthly' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Visão Mensal
            </button>
            <button
              onClick={() => setViewMode('annual')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === 'annual' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'annual' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Planejamento Anual
            </button>
          </div>

          {viewMode === 'monthly' && (
            <VioraSelect
              value={String(selectedMonth)}
              onChange={(v) => setSelectedMonth(Number(v))}
              className="min-w-[110px]"
              options={MONTH_LABELS_PT.map((m, idx) => ({
                value: String(idx),
                label: `${m} ${selectedYear}`,
              }))}
            />
          )}

          <VioraSelect
            value={String(selectedYear)}
            onChange={(v) => setSelectedYear(Number(v))}
            className="min-w-[85px]"
            align="right"
            options={[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => ({
              value: String(y),
              label: String(y),
            }))}
          />
        </div>
      </div>

      {/* Top 4 Indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Receitas ({MONTH_LABELS_PT[selectedMonth]})</span>
            <TrendingUp size={15} style={{ color: 'var(--income)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums">
            {formatBRL(monthlySummary.totalIncome, privacyMode)}
          </div>
          <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            <span>Ativa: {formatCompactBRL(monthlySummary.activeIncome, privacyMode)}</span>
            <span style={{ color: 'var(--accent-secondary)' }}>
              Passiva: {formatCompactBRL(monthlySummary.passiveIncome, privacyMode)}
            </span>
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Renda Comprometida</span>
            <Percent size={15} style={{ color: monthlySummary.committedPct > 70 ? 'var(--expense)' : 'var(--accent-secondary)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums">
            {monthlySummary.committedPct.toFixed(1)}%
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, monthlySummary.committedPct)}%`,
                backgroundColor:
                  monthlySummary.committedPct > 80
                    ? 'var(--expense)'
                    : monthlySummary.committedPct > 65
                    ? 'var(--warning)'
                    : 'var(--income)',
              }}
            />
          </div>
          <div className="text-[10.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            Base: {monthlySummary.committedBaseLabel} ({formatCompactBRL(monthlySummary.committedBase, privacyMode)})
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Economia do Mês (Receitas − Gastos)</span>
            <PiggyBank size={15} style={{ color: 'var(--accent-secondary)' }} />
          </div>
          <div
            className="font-display text-xl font-bold tabular-nums"
            style={{ color: monthlySummary.saved >= 0 ? 'var(--income)' : 'var(--expense)' }}
          >
            {formatBRL(monthlySummary.saved, privacyMode)}
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {monthlySummary.savedPct.toFixed(1)}% da renda • Meta {savingsTargetPct}%:{' '}
            {formatCompactBRL(monthlySummary.customTargetVal, privacyMode)}
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Independenciômetro Real</span>
            <TrendingDown size={15} style={{ color: 'var(--accent-secondary)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
            {monthlySummary.independencePct.toFixed(1)}%
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Quanto da sua despesa já é paga por renda passiva
          </div>
        </div>
      </div>

      {/* Custom Savings Goal Benchmark Bar */}
      <div className="viora-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <SlidersHorizontal size={16} />
          </div>
          <div>
            <div className="text-xs font-semibold">Meta de Economia Mensal ({savingsTargetPct}% da renda)</div>
            <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Referências: 30% = {formatBRL(monthlySummary.benchmark30, privacyMode)} • 50% ={' '}
              {formatBRL(monthlySummary.benchmark50, privacyMode)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto md:min-w-[220px]">
          <input
            type="range"
            min={10}
            max={70}
            step={5}
            value={savingsTargetPct}
            onChange={(e) => setSavingsTargetPct(Number(e.target.value))}
            className="flex-1 accent-violet-500 cursor-pointer"
          />
          <span className="text-xs font-bold tabular-nums w-10 text-right">{savingsTargetPct}%</span>
        </div>
      </div>

      {/* VIEW 1: MONTHLY PREVISTO x REALIZADO BY CATEGORY */}
      {viewMode === 'monthly' && (
        <div className="viora-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">
                Previsto × Realizado por Categoria — {MONTH_LABELS_PT[selectedMonth]}/{selectedYear}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                O total <strong>Previsto</strong> alimenta automaticamente o <strong>Orçamento Mensal</strong> do Dashboard. Gastos <strong>Pagos + Na fatura/Pendentes</strong> consomem o saldo disponível da categoria.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className="flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-xl text-[11px] tabular-nums border"
                style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
              >
                <span>
                  Previsto: <strong style={{ color: 'var(--text-primary)' }}>{formatBRL(totalBudget, privacyMode)}</strong>
                </span>
                <span style={{ color: 'var(--border-strong)' }}>|</span>
                <span>
                  Gasto total:{' '}
                  <strong style={{ color: 'var(--accent-secondary)' }}>
                    {formatBRL(monthlySummary.totalExpense, privacyMode)}
                  </strong>
                </span>
                <span style={{ color: 'var(--border-strong)' }}>|</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  Pago {formatCompactBRL(monthlySummary.totalPaidExpense, privacyMode)}
                  {monthlySummary.totalPendingExpense > 0 &&
                    ` · Pend. ${formatCompactBRL(monthlySummary.totalPendingExpense, privacyMode)}`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => openNewPlannedModal()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <Plus size={14} /> Novo previsto
              </button>
            </div>
          </div>

          {/* Banner de confirmação ao virar o mês: nunca zera sem autorização do usuário */}
          {!hasExplicitMonthBudgets && totalBudget > 0 && (
            <div
              className="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Previstos de {MONTH_LABELS_PT[selectedMonth]}/{selectedYear} mantidos do mês anterior ({formatBRL(totalBudget, privacyMode)})
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  O Viora não zera seu planejamento automaticamente. Você prefere manter estes valores ou zerar este mês?
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmKeepBudgets}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Manter previstos
                </button>
                <button
                  type="button"
                  onClick={handleResetMonthBudgets}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer hover:bg-[var(--bg-card)] transition-colors"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-card)',
                  }}
                >
                  Zerar este mês
                </button>
              </div>
            </div>
          )}

          {hasExplicitMonthBudgets && totalBudget === 0 && prevMonthBudgetTotal > 0 && (
            <div
              className="px-3.5 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                Previstos de {MONTH_LABELS_PT[selectedMonth]}/{selectedYear} estão zerados.
              </span>
              <button
                type="button"
                onClick={handleCopyPrevMonthBudgets}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
              >
                Copiar de {MONTH_LABELS_PT[prevMonthDate.getMonth()]}/{prevMonthDate.getFullYear()} ({formatBRL(prevMonthBudgetTotal, privacyMode)})
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {categoryRows.map(
              ({
                category,
                budget,
                realized,
                pendingTotal,
                totalSpent,
                itemsPlannedSum,
                diff,
                pctPaid,
                pctPending,
                paidTxs,
                pendingTxs,
              }) => {
                const isExpanded = expandedCatId === category.id;
                const isEditingBudget = editingBudgetCatId === category.id;
                const isOver = budget > 0 && totalSpent > budget;

                return (
                  <div
                    key={category.id}
                    className="rounded-2xl border overflow-hidden transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-card-elevated)',
                      borderColor: isOver ? 'rgba(244,63,94,0.35)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedCatId(isExpanded ? null : category.id)}
                        className="flex items-center gap-2.5 text-left cursor-pointer min-w-0 flex-1"
                      >
                        {isExpanded ? (
                          <ChevronDown size={15} style={{ color: 'var(--text-muted)' }} />
                        ) : (
                          <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} />
                        )}
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: category.color }}
                        />
                        <span className="text-xs font-semibold truncate">{category.name}</span>

                        {pendingTxs.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                            style={{ backgroundColor: 'rgba(245,158,11,0.14)', color: 'var(--warning)' }}
                          >
                            {pendingTxs.length} {pendingTxs.length === 1 ? 'previsto' : 'previstos'}
                          </span>
                        )}

                        {paidTxs.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                          >
                            {paidTxs.length} {paidTxs.length === 1 ? 'pago' : 'pagos'}
                          </span>
                        )}

                        {isOver && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                            style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                          >
                            <AlertTriangle size={10} /> Acima do previsto
                          </span>
                        )}
                      </button>

                      {/* 3 clear columns: Previsto (editável) | Realizado (Pago) | Restante */}
                      <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-2 sm:gap-5 w-full md:w-auto text-xs">
                        {/* Previsto */}
                        <div className="sm:min-w-[130px] text-left sm:text-right">
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            Previsto
                          </div>
                          {isEditingBudget ? (
                            <div className="flex items-center justify-end gap-1 mt-0.5">
                              <input
                                type="text"
                                autoFocus
                                value={budgetInput}
                                onChange={(e) => setBudgetInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    updateCategoryBudget(category.id, Math.max(0, parseBRLInput(budgetInput)), selectedYM);
                                    setEditingBudgetCatId(null);
                                  } else if (e.key === 'Escape') {
                                    setEditingBudgetCatId(null);
                                  }
                                }}
                                placeholder="0,00"
                                className="viora-input w-24 px-2 py-0.5 text-xs text-right tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  updateCategoryBudget(category.id, Math.max(0, parseBRLInput(budgetInput)), selectedYM);
                                  setEditingBudgetCatId(null);
                                }}
                                className="p-1 rounded-lg text-white cursor-pointer"
                                style={{ backgroundColor: 'var(--accent-primary)' }}
                                title="Salvar previsto"
                              >
                                <Check size={11} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBudgetCatId(null)}
                                className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBudgetCatId(category.id);
                                setBudgetInput(budget > 0 ? budget.toFixed(2).replace('.', ',') : '');
                              }}
                              className="inline-flex items-center justify-end gap-1.5 font-semibold tabular-nums hover:underline cursor-pointer"
                              style={{ color: budget > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}
                              title="Clique para editar o valor previsto desta categoria"
                            >
                              <span>{formatBRL(budget, privacyMode)}</span>
                              <Pencil size={11} style={{ color: 'var(--accent-secondary)' }} />
                            </button>
                          )}
                        </div>

                        {/* Gasto Total (Pagos + Fatura/Pendente) */}
                        <div className="sm:min-w-[115px] text-center sm:text-right tabular-nums">
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            Gasto Total
                          </div>
                          <div className="font-semibold">{formatBRL(totalSpent, privacyMode)}</div>
                          {pendingTotal > 0 && (
                            <div className="text-[10px]" style={{ color: 'var(--warning)' }}>
                              {realized > 0 ? `Pago ${formatCompactBRL(realized, privacyMode)} · ` : ''}
                              Pend. {formatCompactBRL(pendingTotal, privacyMode)}
                            </div>
                          )}
                        </div>

                        {/* Disponível / Excedente */}
                        <div className="sm:min-w-[92px] text-right tabular-nums">
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {diff >= 0 ? 'Disponível' : 'Excedente'}
                          </div>
                          <div
                            className="font-semibold"
                            style={{
                              color:
                                budget === 0 && totalSpent === 0
                                  ? 'var(--text-muted)'
                                  : diff >= 0
                                  ? 'var(--income)'
                                  : 'var(--expense)',
                            }}
                          >
                            {formatBRL(Math.abs(diff), privacyMode)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Dual progress strip: solid = Pago (Realizado), faded = Pendente */}
                    <div className="px-3.5 pb-3">
                      <div
                        className="h-1.5 rounded-full overflow-hidden flex"
                        style={{ backgroundColor: 'var(--bg-muted)' }}
                      >
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, pctPaid)}%`,
                            backgroundColor: isOver ? 'var(--expense)' : category.color,
                          }}
                        />
                        {pctPending > 0 && pctPaid < 100 && (
                          <div
                            className="h-full transition-all duration-300 opacity-35"
                            style={{
                              width: `${Math.min(100 - Math.min(100, pctPaid), pctPending)}%`,
                              backgroundColor: 'var(--warning)',
                            }}
                            title={`Pendente: ${formatBRL(pendingTotal, privacyMode)}`}
                          />
                        )}
                      </div>
                    </div>

                    {/* Expanded Drilldown: Itens Previstos (Pendentes) + Já Realizados (Pagos) */}
                    {isExpanded && (
                      <div
                        className="px-4 py-3.5 border-t text-xs space-y-4"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                            Lançamentos de {category.name} em {MONTH_LABELS_PT[selectedMonth]}/{selectedYear}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {itemsPlannedSum > 0 && Math.abs(itemsPlannedSum - budget) > 0.01 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCategoryBudget(
                                    category.id,
                                    Math.round(itemsPlannedSum * 100) / 100,
                                    selectedYM
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer hover:bg-[var(--bg-muted)] transition-colors"
                                style={{
                                  borderColor: 'var(--border-strong)',
                                  color: 'var(--accent-secondary)',
                                }}
                                title="Igualar o Previsto da categoria à soma dos itens cadastrados"
                              >
                                Igualar previsto à soma ({formatBRL(itemsPlannedSum, privacyMode)})
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openNewPlannedModal(category.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                              style={{ backgroundColor: 'var(--accent-primary)' }}
                            >
                              <Plus size={12} /> Adicionar previsto
                            </button>
                          </div>
                        </div>

                        {/* 1. Pendentes / Previstos a pagar */}
                        <div className="space-y-2">
                          <div
                            className="flex items-center gap-1.5 text-[11px] font-semibold"
                            style={{ color: 'var(--warning)' }}
                          >
                            <CalendarClock size={13} />
                            <span>Previstos / A Pagar ({pendingTxs.length})</span>
                          </div>

                          {pendingTxs.length === 0 ? (
                            <p className="text-[11px] pl-1" style={{ color: 'var(--text-muted)' }}>
                              Nenhum gasto previsto pendente nesta categoria. Clique em <strong>Adicionar previsto</strong> para planejar uma conta.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {pendingTxs.map((tx) => {
                                const isRealizing = realizingTxId === tx.id;
                                const isEditing = editingPlannedTxId === tx.id;
                                const linkedCard = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
                                const isCreditPurchase =
                                  tx.paymentMethod === 'credit' || linkedCard?.kind === 'credit';
                                return (
                                  <div
                                    key={tx.id}
                                    className="rounded-xl px-3 py-2.5 border space-y-2"
                                    style={{
                                      backgroundColor: 'var(--bg-muted)',
                                      borderColor: 'var(--border-subtle)',
                                    }}
                                  >
                                    {isEditing ? (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          value={editPlannedDesc}
                                          onChange={(e) => setEditPlannedDesc(e.target.value)}
                                          className="viora-input flex-1 min-w-[140px] px-2.5 py-1 text-xs"
                                          placeholder="Descrição"
                                        />
                                        <input
                                          type="text"
                                          value={editPlannedAmt}
                                          onChange={(e) => setEditPlannedAmt(e.target.value)}
                                          className="viora-input w-28 px-2.5 py-1 text-xs tabular-nums"
                                          placeholder="Valor previsto"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleSavePlannedEdit(tx)}
                                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                                          style={{ backgroundColor: 'var(--accent-primary)' }}
                                        >
                                          Salvar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingPlannedTxId(null)}
                                          className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          <X size={13} />
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="font-medium truncate">{tx.description}</div>
                                          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                                            {isCreditPurchase ? 'Compra em' : 'Previsto para'}{' '}
                                            {formatShortDateBR(tx.date)}
                                            {linkedCard ? ` · ${linkedCard.name}` : ''}
                                            {tx.subcategory ? ` · ${tx.subcategory}` : ''}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                          <span className="font-semibold tabular-nums">
                                            {formatBRL(tx.amount, privacyMode)}
                                          </span>

                                          {isCreditPurchase ? (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (linkedCard) setSelectedCardId(linkedCard.id);
                                                setActiveNav('cards');
                                              }}
                                              className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer hover:opacity-90"
                                              style={{
                                                backgroundColor: 'var(--warning-soft)',
                                                color: 'var(--warning)',
                                              }}
                                              title="Compra no cartão — quitada ao pagar a fatura em Contas & Cartões"
                                            >
                                              Na fatura
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setRealizingTxId(isRealizing ? null : tx.id);
                                                setRealizeAmountInput(tx.amount.toFixed(2).replace('.', ','));
                                              }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                                              style={{
                                                backgroundColor: 'var(--income-soft)',
                                                color: 'var(--income)',
                                              }}
                                              title="Marcar como Pago (pode manter ou alterar o valor realizado)"
                                            >
                                              <CheckCircle2 size={12} /> Realizar
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingPlannedTxId(tx.id);
                                              setEditPlannedDesc(tx.description);
                                              setEditPlannedAmt(tx.amount.toFixed(2).replace('.', ','));
                                            }}
                                            className="p-1.5 rounded-lg hover:bg-[var(--bg-card)] cursor-pointer"
                                            style={{ color: 'var(--text-muted)' }}
                                            title="Editar previsto"
                                          >
                                            <Pencil size={12} />
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => setDeletingPlannedTx(tx)}
                                            className="p-1.5 rounded-lg hover:bg-[var(--bg-card)] cursor-pointer"
                                            style={{ color: 'var(--text-muted)' }}
                                            title="Excluir previsto"
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    {/* Realize inline bar: confirm same or different actual value */}
                                    {isRealizing && (
                                      <div
                                        className="pt-2 border-t flex flex-wrap items-center justify-between gap-2"
                                        style={{ borderColor: 'var(--border-subtle)' }}
                                      >
                                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                          Valor realmente pago (pode manter o previsto ou informar outro valor):
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            autoFocus
                                            value={realizeAmountInput}
                                            onChange={(e) => setRealizeAmountInput(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') handleConfirmRealize(tx);
                                              else if (e.key === 'Escape') setRealizingTxId(null);
                                            }}
                                            className="viora-input w-28 px-2.5 py-1 text-xs tabular-nums"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleConfirmRealize(tx)}
                                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                                            style={{ backgroundColor: 'var(--income)' }}
                                          >
                                            Confirmar Pago
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setRealizingTxId(null)}
                                            className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                                            style={{ color: 'var(--text-muted)' }}
                                          >
                                            <X size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* 2. Já Realizados (Pagos) */}
                        <div className="space-y-2">
                          <div
                            className="flex items-center gap-1.5 text-[11px] font-semibold"
                            style={{ color: 'var(--income)' }}
                          >
                            <CheckCircle2 size={13} />
                            <span>Já Realizados / Pagos ({paidTxs.length})</span>
                          </div>

                          {paidTxs.length === 0 ? (
                            <p className="text-[11px] pl-1" style={{ color: 'var(--text-muted)' }}>
                              Nenhuma despesa paga nesta categoria neste mês ainda.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {paidTxs.map((tx) => {
                                const hasDiff =
                                  tx.plannedAmount !== undefined &&
                                  Math.abs(tx.plannedAmount - tx.amount) > 0.01;
                                const diffVal = hasDiff ? tx.amount - (tx.plannedAmount ?? 0) : 0;

                                return (
                                  <div
                                    key={tx.id}
                                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
                                    style={{ backgroundColor: 'var(--bg-muted)' }}
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium truncate">{tx.description}</div>
                                      <div className="text-[10.5px] flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                                        <span>{formatShortDateBR(tx.date)}</span>
                                        {hasDiff && (
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                                            style={{
                                              backgroundColor:
                                                diffVal > 0 ? 'var(--expense-soft)' : 'var(--income-soft)',
                                              color: diffVal > 0 ? 'var(--expense)' : 'var(--income)',
                                            }}
                                          >
                                            Previsto {formatBRL(tx.plannedAmount!, privacyMode)} ({diffVal > 0 ? '+' : ''}
                                            {formatBRL(diffVal, privacyMode)})
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-semibold tabular-nums">
                                        {formatBRL(tx.amount, privacyMode)}
                                      </span>
                                      {!(
                                        tx.paymentMethod === 'credit' ||
                                        (tx.cardId && cards.find((c) => c.id === tx.cardId)?.kind === 'credit')
                                      ) && (
                                        <button
                                          type="button"
                                          onClick={() => toggleTransactionStatus(tx.id)}
                                          className="p-1 rounded-lg hover:bg-[var(--bg-card)] cursor-pointer"
                                          style={{ color: 'var(--text-muted)' }}
                                          title="Voltar para Pendente"
                                        >
                                          <Undo2 size={11} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: ANNUAL EVOLUTION & MATRIX */}
      {viewMode === 'annual' && (
        <div className="space-y-5">
          <div className="viora-card p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Evolução Financeira Anual — {selectedYear}</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Acompanhe receitas, despesas e saldo economizado mês a mês.
              </p>
            </div>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={annualSeries} margin={{ top: 10, right: 10, left: 4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="gradRec" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradEco" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    tickFormatter={(v) => (privacyMode ? '••' : formatCompactBRL(v))}
                  />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v, privacyMode)}
                    contentStyle={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="Receitas" stroke="#8b5cf6" strokeWidth={2} fill="url(#gradRec)" isAnimationActive={false} />
                  <Area type="monotone" dataKey="Despesas" stroke="#fb7185" strokeWidth={2} fill="none" isAnimationActive={false} />
                  <Area type="monotone" dataKey="Economia" stroke="#34d399" strokeWidth={2} fill="url(#gradEco)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="viora-card p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-semibold">Matriz Anual por Categoria ({selectedYear})</h3>
            <table className="w-full text-[11px] min-w-[780px]">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  <th className="pb-2.5 pr-3 font-medium">Categoria</th>
                  {MONTH_LABELS_PT.map((m, idx) => (
                    <th key={m} className="pb-2.5 px-1.5 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMonth(idx);
                          setViewMode('monthly');
                        }}
                        className="hover:underline cursor-pointer hover:text-[var(--accent-secondary)]"
                        title={`Abrir planejamento mensal de ${m}/${selectedYear}`}
                      >
                        {m}
                      </button>
                    </th>
                  ))}
                  <th className="pb-2.5 pl-3 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {annualCategoryMatrix.map(({ cat, months, total }) => (
                  <tr
                    key={cat.id}
                    className="border-b last:border-none hover:bg-[var(--bg-hover)]/40"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td className="py-2.5 pr-3 font-medium whitespace-nowrap">
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-2"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.name}
                    </td>
                    {months.map((val, idx) => (
                      <td
                        key={idx}
                        onClick={() => {
                          setSelectedMonth(idx);
                          setExpandedCatId(cat.id);
                          setViewMode('monthly');
                        }}
                        className="py-2.5 px-1.5 text-right tabular-nums cursor-pointer hover:text-[var(--accent-secondary)]"
                        style={{ color: val > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}
                        title={`Ver ${cat.name} em ${MONTH_LABELS_PT[idx]}/${selectedYear}`}
                      >
                        {val > 0 ? (privacyMode ? '••' : Math.round(val)) : '—'}
                      </td>
                    ))}
                    <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">
                      {formatBRL(total, privacyMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Portal Modal: Novo Gasto Previsto */}
      {showPlannedModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
            onClick={() => setShowPlannedModal(false)}
          >
            <form
              onSubmit={handleSaveNewPlanned}
              onClick={(e) => e.stopPropagation()}
              className="viora-card w-full max-w-md p-4 sm:p-5 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">Novo Gasto Previsto</h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Fica como Pendente até você realizar (podendo confirmar ou alterar o valor pago).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPlannedModal(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Categoria
                  </label>
                  <VioraSelect
                    value={plannedCategoryId}
                    onChange={(v) => setPlannedCategoryId(v)}
                    options={expenseCategories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      colorDot: c.color,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Descrição do gasto previsto
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={plannedDesc}
                    onChange={(e) => setPlannedDesc(e.target.value)}
                    placeholder="Ex: Conta de luz, Supermercado, Internet..."
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Valor previsto (R$)
                    </label>
                    <input
                      type="text"
                      required
                      value={plannedAmountInput}
                      onChange={(e) => setPlannedAmountInput(e.target.value)}
                      placeholder="Ex: 150,00"
                      className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Data prevista
                    </label>
                    <VioraDatePicker value={plannedDate} onChange={setPlannedDate} />
                  </div>
                </div>

                {/* Forma de pagamento + Conta ou Cartão explícito */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Forma de pagamento
                    </label>
                    <VioraSelect
                      value={plannedMethod}
                      onChange={(v) => setPlannedMethod(v as PaymentMethod)}
                      options={[
                        { value: 'boleto', label: 'Boleto / Conta fixa' },
                        { value: 'pix', label: 'Pix' },
                        { value: 'debit', label: 'Débito em conta' },
                        ...(cards.length > 0 ? [{ value: 'credit', label: 'Cartão de Crédito' }] : []),
                        { value: 'transfer', label: 'Transferência' },
                        { value: 'cash', label: 'Dinheiro' },
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      {plannedMethod === 'credit' ? 'Cartão de Crédito' : 'Conta prevista'}
                    </label>
                    {plannedMethod === 'credit' ? (
                      <VioraSelect
                        value={plannedCardId || cards[0]?.id || ''}
                        onChange={setPlannedCardId}
                        options={cards.map((c) => ({
                          value: c.id,
                          label: c.name,
                          colorDot: '#8b5cf6',
                        }))}
                      />
                    ) : (
                      <VioraSelect
                        value={plannedAccountId || accounts[0]?.id || ''}
                        onChange={setPlannedAccountId}
                        options={accounts.map((a) => ({
                          value: a.id,
                          label: a.name,
                          colorDot: a.color,
                        }))}
                      />
                    )}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={plannedRecurring}
                    onChange={(e) => setPlannedRecurring(e.target.checked)}
                    className="accent-violet-500 rounded cursor-pointer"
                  />
                  <span style={{ color: 'var(--text-secondary)' }}>
                    <strong>Recorrente mensal</strong> (entra como Pendente em Movimentações todo mês)
                  </span>
                </label>

                {plannedRecurring && (
                  <div
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border"
                    style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                  >
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Repetir pelos próximos:
                    </span>
                    <VioraSelect
                      value={String(plannedRecurMonths)}
                      onChange={(v) => setPlannedRecurMonths(Number(v))}
                      className="min-w-[115px]"
                      align="right"
                      options={[
                        { value: '3', label: '3 meses' },
                        { value: '6', label: '6 meses' },
                        { value: '12', label: '12 meses' },
                        { value: '24', label: '24 meses' },
                      ]}
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-[11px] cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={plannedAddToCategoryBudget}
                    onChange={(e) => setPlannedAddToCategoryBudget(e.target.checked)}
                    className="accent-violet-500 rounded cursor-pointer"
                  />
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Somar automaticamente ao <strong>Previsto</strong> desta categoria
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPlannedModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Salvar previsto
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
      {/* Confirm Delete Planned Expense Modal */}
      {deletingPlannedTx &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
            onClick={() => setDeletingPlannedTx(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="viora-card w-full max-w-sm p-5 space-y-4 shadow-2xl"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                >
                  <Trash2 size={16} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold">Excluir gasto previsto?</h3>
                  <p className="text-xs mt-1 font-medium truncate">{deletingPlannedTx.description}</p>
                  <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {formatShortDateBR(deletingPlannedTx.date)} ·{' '}
                    {formatBRL(deletingPlannedTx.amount, privacyMode)}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingPlannedTx(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteTransaction(deletingPlannedTx.id);
                    setDeletingPlannedTx(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--expense)' }}
                >
                  Sim, excluir
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
