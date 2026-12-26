import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  FileSpreadsheet,
  Filter,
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
import {
  computeCardDueDateISO,
  formatBRL,
  formatCompactBRL,
  getCategoryBudgetForMonth,
  formatShortDateBR,
  MONTH_LABELS_PT,
} from '../utils/formatters';

interface DashboardPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import') => void;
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
    getCardCurrentInvoice,
    payCardInvoice,
    toggleTransactionStatus,
    duplicateTransaction,
    deleteTransaction,
    loadDemoData,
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

  const now = new Date();
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId]
  );

  const selectedAccount = useMemo(
    () => (filterAccountId !== 'all' ? accounts.find((a) => a.id === filterAccountId) ?? null : null),
    [accounts, filterAccountId]
  );

  // Cards belonging to the selected account (or all cards when filterAccountId === 'all')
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

  // Filter transactions by period, account, card, category (excluding transfers/invoice payments from income/expense)
  const filteredTransactions = useMemo(() => {
    const toYM = (y: number, mZeroIdx: number) => {
      const d = new Date(y, mZeroIdx, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const last3StartYM = toYM(now.getFullYear(), now.getMonth() - 2);
    const next3StartYM = toYM(now.getFullYear(), now.getMonth() + 1);
    const next3EndYM = toYM(now.getFullYear(), now.getMonth() + 3);

    return transactions.filter((tx) => {
      if (selectedCardId && tx.cardId !== selectedCardId) return false;
      if (filterAccountId !== 'all' && tx.accountId !== filterAccountId) return false;
      if (filterCategoryId !== 'all' && tx.categoryId !== filterCategoryId) return false;

      const txYM = tx.date.slice(0, 7);
      if (period === 'this_month') {
        return txYM === currentYM;
      }
      if (period === 'last_3_months') {
        return txYM >= last3StartYM && txYM <= currentYM;
      }
      if (period === 'next_3_months') {
        return txYM >= next3StartYM && txYM <= next3EndYM;
      }
      return tx.date.startsWith(String(now.getFullYear()));
    });
  }, [transactions, selectedCardId, filterAccountId, filterCategoryId, period, currentYM]);

  // Core KPIs (strictly excluding transfers & invoice payments to prevent double counting)
  const kpis = useMemo(() => {
    let income = 0;
    let passiveIncome = 0;
    let expense = 0;

    for (const tx of filteredTransactions) {
      if (tx.type === 'income') {
        income += tx.amount;
        if (tx.categoryId === 'cat_rec_passiva') passiveIncome += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
      }
    }

    // Orçamento Mensal acompanha Salário + Resgates de Investimentos do período em TODAS as contas
    // (não some com o salário quando você filtra uma conta ou cartão específico)
    const last3Start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const last3StartYM = `${last3Start.getFullYear()}-${String(last3Start.getMonth() + 1).padStart(2, '0')}`;
    const next3Start = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const next3End = new Date(now.getFullYear(), now.getMonth() + 3, 1);
    const next3StartYM = `${next3Start.getFullYear()}-${String(next3Start.getMonth() + 1).padStart(2, '0')}`;
    const next3EndYM = `${next3End.getFullYear()}-${String(next3End.getMonth() + 1).padStart(2, '0')}`;

    let periodSalary = 0;
    let periodRedemptions = 0;
    let periodTotalIncome = 0;

    for (const tx of transactions) {
      if (tx.type !== 'income') continue;
      const txYM = tx.date.slice(0, 7);
      const inPeriod =
        period === 'this_month'
          ? txYM === currentYM
          : period === 'last_3_months'
          ? txYM >= last3StartYM && txYM <= currentYM
          : period === 'next_3_months'
          ? txYM >= next3StartYM && txYM <= next3EndYM
          : tx.date.startsWith(String(now.getFullYear()));
      if (!inPeriod) continue;

      periodTotalIncome += tx.amount;
      const label = `${tx.description} ${tx.subcategory ?? ''} ${(tx.tags ?? []).join(' ')}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (label.includes('salario')) {
        periodSalary += tx.amount;
      } else if (label.includes('resgate')) {
        periodRedemptions += tx.amount;
      }
    }

    const savings = income - expense;
    const savingsRate = income > 0 ? (savings / income) * 100 : 0;
    const independencePct = expense > 0 ? (passiveIncome / expense) * 100 : 0;

    // Default Monthly Budget = Salário + Resgates de Investimentos do período
    const salaryBase =
      periodSalary > 0
        ? Math.round((periodSalary + periodRedemptions) * 100) / 100
        : periodTotalIncome;
    const totalBudget =
      monthlyBudgetOverride !== undefined && monthlyBudgetOverride > 0
        ? monthlyBudgetOverride
        : salaryBase;

    const budgetBaseLabel =
      monthlyBudgetOverride !== undefined && monthlyBudgetOverride > 0
        ? 'Personalizado'
        : periodSalary > 0 && periodRedemptions > 0
        ? 'Salário + Resgates'
        : periodSalary > 0
        ? 'Salário'
        : 'Receitas';

    return {
      income,
      salaryBase,
      budgetBaseLabel,
      passiveIncome,
      expense,
      savings,
      savingsRate,
      independencePct,
      totalBudget,
    };
  }, [filteredTransactions, transactions, period, currentYM, monthlyBudgetOverride]);

  // Monthly cashflow chart (respects card, account, category, and future period filter)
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
        if (!tx.date.startsWith(ym)) continue;
        if (selectedCardId && tx.cardId !== selectedCardId) continue;
        if (filterAccountId !== 'all' && tx.accountId !== filterAccountId) continue;
        if (filterCategoryId !== 'all' && tx.categoryId !== filterCategoryId) continue;
        if (tx.type === 'income') inc += tx.amount;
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
  }, [transactions, selectedCardId, filterAccountId, filterCategoryId, period]);

  // Clean, round Y-axis ticks for Cashflow (always includes 0 and never wraps labels)
  const cashflowYAxis = useMemo(() => {
    const maxInc = Math.max(0, ...cashflowData.map((d) => d.income));
    const maxExp = Math.max(0, ...cashflowData.map((d) => d.expenseAbs));
    const peak = Math.max(maxInc, maxExp, 100);

    // Choose a clean whole-number step (1, 2, 5, 10 — never 2.5) so ticks are always crisp integers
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

  // Previsto x Realizado by expense categories (Realizado = despesas PAGAS; respects per-month budgets & category filter)
  const budgetComparisonData = useMemo(() => {
    const now = new Date();
    const ymForOffset = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const activeYMs =
      period === 'this_month'
        ? [ymForOffset(0)]
        : period === 'last_3_months'
        ? [ymForOffset(-2), ymForOffset(-1), ymForOffset(0)]
        : period === 'next_3_months'
        ? [ymForOffset(1), ymForOffset(2), ymForOffset(3)]
        : Array.from({ length: 12 }, (_, i) => `${now.getFullYear()}-${String(i + 1).padStart(2, '0')}`);

    const expenseCats = categories.filter((c) => c.type === 'expense');
    const allRows = expenseCats.map((cat) => {
      const realized = filteredTransactions
        .filter((t) => t.type === 'expense' && t.status === 'completed' && t.categoryId === cat.id)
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
  }, [categories, filteredTransactions, filterCategoryId, period]);

  // Category Donut data
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of filteredTransactions) {
      if (tx.type !== statTab) continue;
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

  // Upcoming pending bills + open credit card invoices (updates in real time on every new expense)
  const upcomingBills = useMemo(() => {
    const todayISO = new Date().toISOString().slice(0, 10);

    type UpcomingItem = {
      id: string;
      kind: 'bill' | 'card_invoice';
      description: string;
      dueDate: string;
      amount: number;
      cardName?: string;
      cardId?: string;
      linkedAccountId?: string;
      pendingTxIds?: string[];
    };

    const items: UpcomingItem[] = [];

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
      });
    }

    // 2. Credit card invoices grouped by card + actual invoice dueDate (includes both completed & pending purchases)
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
      }
    >();

    for (const t of transactions) {
      if (t.type !== 'expense') continue;

      // Multi-method split expense: add only pending credit splits to their respective card invoices
      if (t.paymentSplits && t.paymentSplits.length > 0) {
        for (const sp of t.paymentSplits) {
          if (sp.method !== 'credit' || (sp.status ?? t.status) !== 'pending') continue;
          const card = sp.cardId ? cards.find((c) => c.id === sp.cardId) : cards.length === 1 ? cards[0] : undefined;
          if (!card) continue;
          const dueDate = computeCardDueDateISO(t.date, card.closingDay, card.dueDay);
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
            });
          }
        }
        continue;
      }

      if (t.status !== 'pending') continue;
      const linkedCard = t.cardId ? cards.find((c) => c.id === t.cardId) : undefined;
      const isCreditExpense = t.paymentMethod === 'credit' || linkedCard?.kind === 'credit';
      if (!isCreditExpense) continue;
      const card =
        linkedCard ?? (cards.length === 1 ? cards[0] : undefined);
      if (!card) {
        items.push({
          id: t.id,
          kind: 'bill',
          description: t.description,
          dueDate: t.date,
          amount: t.amount,
        });
        continue;
      }

      const dueDate = computeCardDueDateISO(t.date, card.closingDay, card.dueDay);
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
        });
      }
    }

    for (const grp of invoiceGroups.values()) {
      const partialPaidForCard = transactions
        .filter(
          (t) =>
            t.type === 'invoice_payment' &&
            t.status === 'completed' &&
            t.cardId === grp.cardId &&
            t.tags.includes('fatura_parcial')
        )
        .reduce((s, t) => s + t.amount, 0);
      const netInvoiceAmt = Math.max(0, Math.round((grp.amount - partialPaidForCard) * 100) / 100);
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
        });
      }
    }

    return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5);
  }, [transactions, cards]);

  const upcomingTotal = useMemo(
    () => upcomingBills.reduce((s, b) => s + b.amount, 0),
    [upcomingBills]
  );

  // Projected balance until next paycheck (available - upcoming pending expenses)
  const projectedUntilPaycheck = totalAvailableBalance - upcomingTotal;

  // Smart Insights computed from real data
  const insights = useMemo(() => {
    const list: Array<{ title: string; detail: string; tone: 'good' | 'warn' | 'info' }> = [];

    if (transactions.length === 0) {
      return [
        {
          title: 'Comece pelo Lançamento Inteligente',
          detail: 'Digite um gasto acima em linguagem natural ou carregue a conta demonstração para explorar.',
          tone: 'info' as const,
        },
      ];
    }

    // Check categories over monthly budget
    for (const cat of categories) {
      if (cat.type !== 'expense' || !cat.monthlyBudget) continue;
      const spent = transactions
        .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(currentYM))
        .reduce((s, t) => s + t.amount, 0);
      if (spent > cat.monthlyBudget) {
        list.push({
          title: `${cat.name} acima do orçamento`,
          detail: `Você gastou ${formatBRL(spent, privacyMode)} de ${formatBRL(cat.monthlyBudget, privacyMode)} previstos.`,
          tone: 'warn',
        });
      }
    }

    if (kpis.income > 0) {
      if (kpis.savingsRate >= 30) {
        list.push({
          title: `Economia de ${kpis.savingsRate.toFixed(0)}% da renda`,
          detail: 'Você superou a meta de 30% de poupança da sua planilha financeira.',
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
        detail: 'Sua receita passiva já cobre parte das despesas deste período.',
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
  const totalCardsLimit = useMemo(
    () => cards.reduce((s, c) => s + c.limit, 0),
    [cards]
  );
  const totalCardsAvailable = Math.max(0, totalCardsLimit - totalCardsInvoice);

  const cardDisplayAmount = selectedCard
    ? getCardCurrentInvoice(selectedCard.id)
    : selectedAccount
    ? getAccountBalance(selectedAccount.id)
    : cards.length > 0
    ? totalCardsInvoice
    : totalAvailableBalance;

  const cardDisplayLabel = selectedCard
    ? 'Fatura Atual'
    : selectedAccount
    ? 'Saldo da Conta'
    : cards.length > 0
    ? 'Fatura Consolidada'
    : 'Saldo Disponível';

  const cardSubtitle = selectedCard
    ? `Limite disponível: ${formatBRL(
        Math.max(0, selectedCard.limit - getCardCurrentInvoice(selectedCard.id)),
        privacyMode
      )}`
    : selectedAccount
    ? `${visibleCards.length} cartão(ões) vinculado(s)`
    : cards.length > 0
    ? `Limite disponível: ${formatBRL(totalCardsAvailable, privacyMode)} • ${cards.length} cartão(ões)`
    : `${accounts.length} conta(s) • 0 cartões`;

  // When an account is filtered without a specific card, show a virtual card styled with that account's bank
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

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Compact Filters + Smart AI Button Row */}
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

          {selectedCard && (
            <button
              onClick={() => setSelectedCardId(null)}
              className="text-xs px-2.5 py-1.5 rounded-xl font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              Cartão: {selectedCard.name} ✕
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

      {/* Main Bento Grid with clean explicit tracks so nothing squishes on laptops */}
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
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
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
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Actions (like Top Up / Transfer / Request / History in referencia.jpg) */}
          <div className="viora-card p-3 grid grid-cols-4 gap-1.5">
            {[
              { label: 'Lançar', icon: Plus, action: () => onOpenQuickEntry('smart') },
              { label: 'Transferir', icon: Send, action: () => onOpenQuickEntry('manual') },
              { label: 'Importar', icon: FileSpreadsheet, action: () => onOpenQuickEntry('import') },
              { label: 'Cartões', icon: CreditCard, action: () => setActiveNav('cards') },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  onClick={item.action}
                  className="flex flex-col items-center justify-center gap-1.5 py-2.5 rounded-xl transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--accent-secondary)' }}
                  >
                    <Icon size={15} />
                  </div>
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Projection until next paycheck + Monthly Budget bar */}
          <div className="viora-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold whitespace-nowrap">
                  {period === 'this_month'
                    ? 'Orçamento Mensal'
                    : period === 'last_3_months'
                    ? 'Orçamento (3 meses)'
                    : period === 'next_3_months'
                    ? 'Orçamento (Próx. 3m)'
                    : 'Orçamento Anual'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBudget((v) => !v);
                    setBudgetInput(String(kpis.totalBudget.toFixed(2)).replace('.', ','));
                  }}
                  className="p-0.5 rounded-md hover:bg-[var(--bg-muted)] cursor-pointer transition-colors shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                  title="Editar orçamento mensal (por padrão acompanha o salário)"
                >
                  <Pencil size={10} />
                </button>
              </div>
              <span className="text-[11px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--accent-secondary)' }}>
                {kpis.totalBudget > 0 ? `${Math.min(100, Math.round((kpis.expense / kpis.totalBudget) * 100))}%` : '—'}
              </span>
            </div>
            <div className="text-[11px] tabular-nums flex items-center justify-between gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <span className="whitespace-nowrap">
                <strong style={{ color: 'var(--text-primary)' }}>{formatBRL(kpis.expense, privacyMode)}</strong>{' '}
                de {formatBRL(kpis.totalBudget, privacyMode)}
              </span>
              <span className="text-[10px] whitespace-nowrap shrink-0" style={{ color: 'var(--text-muted)' }}>
                {kpis.budgetBaseLabel}
              </span>
            </div>

            {editingBudget && (
              <div
                className="p-2.5 rounded-xl border space-y-2 animate-fade-up"
                style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Defina seu teto de orçamento mensal ou clique em <strong>Usar salário</strong> ({formatBRL(kpis.salaryBase, privacyMode)}).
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
                        const val = c.includes(',') && c.includes('.')
                          ? parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0
                          : parseFloat(c.replace(',', '.')) || 0;
                        setMonthlyBudgetOverride(val > 0 ? val : undefined);
                        setEditingBudget(false);
                      } else if (e.key === 'Escape') {
                        setEditingBudget(false);
                      }
                    }}
                    placeholder="Ex: 2715,14"
                    className="viora-input flex-1 px-2 py-1 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const c = budgetInput.replace(/[R$\s]/g, '').trim();
                      const val = c.includes(',') && c.includes('.')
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
                    Usar salário automaticamente
                  </button>
                )}
              </div>
            )}
            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${kpis.totalBudget > 0 ? Math.min(100, (kpis.expense / kpis.totalBudget) * 100) : 0}%`,
                  backgroundColor:
                    kpis.expense > kpis.totalBudget ? 'var(--expense)' : 'var(--accent-primary)',
                }}
              />
            </div>

            <div
              className="pt-2.5 border-t space-y-1.5 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>Livre após pendentes</span>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className="font-semibold tabular-nums whitespace-nowrap"
                    style={{ color: projectedUntilPaycheck >= 0 ? 'var(--income)' : 'var(--expense)' }}
                  >
                    {formatBRL(projectedUntilPaycheck, privacyMode)}
                  </span>
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBalance((v) => !v);
                        setBalanceInput(String(totalAvailableBalance.toFixed(2)).replace('.', ','));
                      }}
                      className="p-0.5 rounded-md hover:bg-[var(--bg-muted)] cursor-pointer transition-colors shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                      title="Ajustar saldo real em conta hoje (sem alterar gastos/receitas do mês)"
                    >
                      <Pencil size={10} />
                    </button>
                  )}
                </div>
              </div>

              {editingBalance && accounts.length > 0 && (
                <div
                  className="p-2.5 rounded-xl border space-y-2 animate-fade-up"
                  style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                >
                  <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                    Informe quanto você tem <strong>livre em conta hoje</strong> (ex: <code>0,00</code> se tudo já está em investimentos). Não altera seus gastos do mês.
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
                          const val = c.includes(',') && c.includes('.')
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
                      placeholder="Ex: 0,00"
                      className="viora-input flex-1 px-2 py-1 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const c = balanceInput.replace(/[R$\s]/g, '').trim();
                        const val = c.includes(',') && c.includes('.')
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

              <div className="flex items-center justify-between gap-1.5">
                <span className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>Patrimônio total</span>
                <button
                  onClick={() => setActiveNav('investments')}
                  className="font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-secondary)' }}
                  title={`Contas + Investimentos (${formatBRL(totalInvestmentsValue, privacyMode)})`}
                >
                  {formatBRL(totalNetWorth, privacyMode)}
                </button>
              </div>
            </div>
          </div>

          {/* Saving Plans / Metas (like Saving Plans in referencia.jpg) */}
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
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium truncate pr-2">{goal.name}</span>
                        <span className="font-semibold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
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
          {/* KPI Row: 2x2 grid on laptop (spacious, never truncates), 4-across only on ultra-wide 2xl */}
          <div className="grid grid-cols-2 2xl:grid-cols-4 gap-3.5">
            {[
              {
                label: 'Receitas',
                value: formatBRL(kpis.income, privacyMode),
                badge: kpis.passiveIncome > 0 ? `Passiva ${formatCompactBRL(kpis.passiveIncome, privacyMode)}` : 'Ativa + Passiva',
                badgeBg: 'var(--income-soft)',
                badgeColor: 'var(--income)',
                icon: ArrowDownLeft,
              },
              {
                label: 'Despesas',
                value: formatBRL(kpis.expense, privacyMode),
                badge: `${filteredTransactions.filter((t) => t.type === 'expense').length} lançamentos`,
                badgeBg: 'var(--expense-soft)',
                badgeColor: 'var(--expense)',
                icon: ArrowUpRight,
              },
              {
                label: 'Economia',
                value: formatBRL(kpis.savings, privacyMode),
                badge: `${kpis.savingsRate.toFixed(0)}% da renda`,
                badgeBg: kpis.savings >= 0 ? 'var(--accent-soft)' : 'var(--expense-soft)',
                badgeColor: kpis.savings >= 0 ? 'var(--accent-secondary)' : 'var(--expense)',
                icon: PiggyBank,
              },
              {
                label: 'Independenciômetro',
                value: `${kpis.independencePct.toFixed(1)}%`,
                badge: 'Passiva / Gastos',
                badgeBg: 'var(--accent-soft)',
                badgeColor: 'var(--accent-secondary)',
                icon: TrendingUp,
              },
            ].map((kpi, idx) => {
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
                      className="text-[11px] font-medium px-2.5 py-0.5 rounded-full truncate"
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
                      : 'Receitas e despesas dos últimos 6 meses'
                    : 'Previsto por categoria × Realizado (despesas pagas)'}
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
                  Clique no status para marcar como pago ou pendente
                </p>
              </div>
              <button
                onClick={() => setActiveNav('transactions')}
                className="text-xs font-medium cursor-pointer"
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
                  Use a barra inteligente acima para registrar seu primeiro lançamento em segundos.
                </p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {filteredTransactions.slice(0, 7).map((tx) => {
                  const cat = categories.find((c) => c.id === tx.categoryId);
                  const card = cards.find((c) => c.id === tx.cardId);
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
                          style={{ backgroundColor: cat?.color ?? '#8b5cf6' }}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[13px] font-medium truncate leading-snug"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {tx.description}
                          </div>
                          <div
                            className="text-[11px] truncate mt-0.5 flex items-center gap-1.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">{cat?.name ?? 'Movimentação'}</span>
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
                                  <span className="truncate">{card.name}</span>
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
          {/* Statistics Donut (like Statistic card in referencia.jpg) */}
          <div className="viora-card p-4 sm:p-5 space-y-3.5">
            {aiInsightsError && (
              <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                {aiInsightsError}
              </p>
            )}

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
                        contentStyle={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: '12px',
                          fontSize: '12px',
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
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock size={15} style={{ color: 'var(--accent-secondary)' }} />
                <h3 className="text-sm font-semibold">Próximos Vencimentos</h3>
              </div>
              <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--warning)' }}>
                {formatBRL(upcomingTotal, privacyMode)}
              </span>
            </div>

            {upcomingBills.length === 0 ? (
              <p className="text-xs py-3 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhuma conta pendente próxima.
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingBills.map((bill) => (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg-card-elevated)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-medium truncate">{bill.description}</p>
                      <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Vence em {formatShortDateBR(bill.dueDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold tabular-nums">
                        {formatBRL(bill.amount, privacyMode)}
                      </span>
                      <button
                        onClick={() => {
                          if (bill.kind === 'card_invoice' && bill.cardId) {
                            payCardInvoice({
                              cardId: bill.cardId,
                              cardName: bill.cardName || 'Cartão',
                              dueDate: bill.dueDate,
                              amount: bill.amount,
                              linkedAccountId: bill.linkedAccountId,
                              txIds: bill.pendingTxIds ?? [],
                            });
                          } else {
                            toggleTransactionStatus(bill.id);
                          }
                        }}
                        title={
                          bill.kind === 'card_invoice'
                            ? 'Registrar pagamento desta fatura'
                            : 'Marcar como pago'
                        }
                        className="p-1 rounded-lg hover:bg-[var(--income-soft)] cursor-pointer"
                        style={{ color: 'var(--income)' }}
                      >
                        <CheckCircle2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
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
    </div>
  );
};
