import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  History,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFinance } from '../store/financeStore';
import { BankBrandBadge, BankCardVisual, BANK_THEMES } from '../components/BankCardVisual';
import { VioraSelect } from '../components/ui/VioraSelect';
import { BankAccount, BankCard, BankInstitution, CardBrand, PaymentMethod } from '../types/finance';
import {
  computeCardDueDateISO,
  formatBRL,
  formatCardNameTitleCase,
  formatCompactBRL,
  formatShortDateBR,
  getActiveInvoiceDueDateISO,
  getTodayISO,
} from '../utils/formatters';

const INSTITUTIONS: BankInstitution[] = [
  'itau',
  'nubank',
  'btg',
  'santander',
  'bradesco',
  'bb',
  'caixa',
  'inter',
  'c6',
  'outro',
];

const ACCOUNT_TYPE_LABELS: Record<BankAccount['type'], string> = {
  checking: 'Conta Corrente',
  savings: 'Reserva / Poupança',
  investment: 'Corretora',
  wallet: 'Carteira',
};

function parseBRLInput(raw: string): number {
  const cleaned = raw.replace(/[R$\s]/g, '').trim();
  if (!cleaned) return 0;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return parseFloat(cleaned.replace(',', '.')) || 0;
}

interface PayInvoiceModalTarget {
  cardId: string;
  cardName: string;
  dueDate: string;
  amount: number;
  linkedAccountId?: string;
  txIds: string[];
}

export const CardsAccountsPage: React.FC = () => {
  const {
    accounts,
    cards,
    categories,
    transactions,
    privacyMode,
    totalAvailableBalance,
    addAccount,
    updateAccount,
    deleteAccount,
    reconcileAccountBalance,
    addCard,
    updateCard,
    deleteCard,
    getAccountBalance,
    getCardCurrentInvoice,
    getCardCommittedLimit,
    getCardNextInvoices,
    payCardInvoice,
    pluggyConfig,
    setOpenFinanceModalOpen,
    openOpenFinanceModal,
    selectedCardId,
    setSelectedCardId,
  } = useFinance();

  const [showCardForm, setShowCardForm] = useState(false);
  const [showAccForm, setShowAccForm] = useState(false);
  const [invoiceView, setInvoiceView] = useState<'upcoming' | 'past'>('upcoming');
  const [upcomingMonthsCount, setUpcomingMonthsCount] = useState<4 | 6 | 12>(4);
  const [expandedUpcomingYM, setExpandedUpcomingYM] = useState<string | null>(null);
  const [expandedPastYM, setExpandedPastYM] = useState<string | null>(null);
  const [installmentsTab, setInstallmentsTab] = useState<'active' | 'paid'>('active');

  // Create Card form
  const [cName, setCName] = useState('');
  const [cInst, setCInst] = useState<BankInstitution>('nubank');
  const [cBrand, setCBrand] = useState<CardBrand>('mastercard');
  const [cLimit, setCLimit] = useState('10000');
  const [cClosing, setCClosing] = useState('20');
  const [cDue, setCDue] = useState('27');
  const [cLast4, setCLast4] = useState('');
  const [cAccId, setCAccId] = useState(accounts[0]?.id ?? '');

  // Create Account form
  const [aName, setAName] = useState('');
  const [aInst, setAInst] = useState<BankInstitution>('itau');
  const [aType, setAType] = useState<BankAccount['type']>('checking');
  const [aBalance, setABalance] = useState('0');

  // Edit Card modal
  const [editingCard, setEditingCard] = useState<BankCard | null>(null);
  const [ecName, setEcName] = useState('');
  const [ecInst, setEcInst] = useState<BankInstitution>('nubank');
  const [ecBrand, setEcBrand] = useState<CardBrand>('mastercard');
  const [ecLimit, setEcLimit] = useState('');
  const [ecClosing, setEcClosing] = useState('20');
  const [ecDue, setEcDue] = useState('27');
  const [ecLast4, setEcLast4] = useState('');
  const [ecAccId, setEcAccId] = useState('');

  // Edit Account modal
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [eaName, setEaName] = useState('');
  const [eaInst, setEaInst] = useState<BankInstitution>('itau');
  const [eaType, setEaType] = useState<BankAccount['type']>('checking');

  // Reconcile manual account balance modal
  const [reconcilingAcc, setReconcilingAcc] = useState<BankAccount | null>(null);
  const [reconcileInput, setReconcileInput] = useState('');

  // Controlled Pay Invoice modal
  const [payModalTarget, setPayModalTarget] = useState<PayInvoiceModalTarget | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('pix');

  // Safe Delete Confirmation modal (card or account)
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'card'; item: BankCard } | { kind: 'account'; item: BankAccount } | null
  >(null);

  useEffect(() => {
    if (!editingCard && !editingAccount && !reconcilingAcc && !payModalTarget && !confirmDelete) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingCard(null);
        setEditingAccount(null);
        setReconcilingAcc(null);
        setPayModalTarget(null);
        setConfirmDelete(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editingCard, editingAccount, reconcilingAcc, payModalTarget, confirmDelete]);

  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? cards[0] ?? null,
    [cards, selectedCardId]
  );

  // Top KPIs across all accounts & cards
  const summaryStats = useMemo(() => {
    const totalCurrentInvoice = cards.reduce((s, c) => s + getCardCurrentInvoice(c.id), 0);
    const totalCommitted = cards.reduce((s, c) => s + getCardCommittedLimit(c.id), 0);
    const totalLimit = cards.reduce((s, c) => s + c.limit, 0);
    const totalRealAvailable = Math.max(0, totalLimit - totalCommitted);
    const connectedCount = pluggyConfig?.itemIds?.length ?? 0;
    return {
      totalCurrentInvoice,
      totalCommitted,
      totalLimit,
      totalRealAvailable,
      connectedCount,
    };
  }, [cards, transactions, pluggyConfig]);

  const invoiceProjection = useMemo(
    () => (activeCard ? getCardNextInvoices(activeCard.id, upcomingMonthsCount) : []),
    [activeCard, transactions, upcomingMonthsCount]
  );

  // Detailed upcoming billing cycles (4m / 6m / 12m) with individual items so user can inspect & pay any cycle
  const upcomingCycles = useMemo(() => {
    if (!activeCard) return [];
    const monthsPt = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const todayISO = getTodayISO();
    const baseDueISO = getActiveInvoiceDueDateISO(todayISO, activeCard.dueDay);
    const [baseY, baseM] = baseDueISO.split('-').map(Number);

    const cycles: Array<{
      ym: string;
      dueDate: string;
      monthLabel: string;
      isCurrent: boolean;
      grossTotal: number;
      partialPaid: number;
      netTotal: number;
      txIds: string[];
      items: Array<{
        id: string;
        description: string;
        date: string;
        amount: number;
        categoryId: string;
        installment?: { current: number; total: number };
      }>;
    }> = [];

    for (let i = 0; i < upcomingMonthsCount; i++) {
      const target = new Date(baseY, baseM - 1 + i, 1);
      const ty = target.getFullYear();
      const tm = target.getMonth();
      const targetYM = `${ty}-${String(tm + 1).padStart(2, '0')}`;
      const maxDay = new Date(ty, tm + 1, 0).getDate();
      const safeDue = Math.min(Math.max(1, activeCard.dueDay), maxDay);
      const dueDate = `${targetYM}-${String(safeDue).padStart(2, '0')}`;
      const monthLabel = `${monthsPt[tm]}/${String(ty).slice(-2)}`;

      const items: Array<{
        id: string;
        description: string;
        date: string;
        amount: number;
        categoryId: string;
        installment?: { current: number; total: number };
      }> = [];
      const txIds: string[] = [];

      for (const t of transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = computeCardDueDateISO(t.date, activeCard.closingDay, activeCard.dueDay).slice(0, 7);
        if (txDueYM !== targetYM) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === activeCard.id && (sp.status ?? t.status) === 'pending') {
              items.push({
                id: `${t.id}_sp`,
                description: `${t.description} (Misto)`,
                date: t.date,
                amount: sp.amount,
                categoryId: t.categoryId,
                installment: t.installment,
              });
              if (!txIds.includes(t.id)) txIds.push(t.id);
            }
          }
          continue;
        }

        if (t.cardId !== activeCard.id || t.status !== 'pending') continue;
        if (t.paymentMethod === 'debit' && activeCard.kind !== 'credit') continue;
        if (!(t.paymentMethod === 'credit' || activeCard.kind === 'credit')) continue;

        items.push({
          id: t.id,
          description: t.description,
          date: t.date,
          amount: t.amount,
          categoryId: t.categoryId,
          installment: t.installment,
        });
        txIds.push(t.id);
      }

      const partialPaid = transactions
        .filter((t) => {
          if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== activeCard.id) {
            return false;
          }
          if (!t.tags.includes('fatura_parcial')) return false;
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          return ymTag ? ymTag === `fatura_ym:${targetYM}` : i === 0;
        })
        .reduce((sum, t) => sum + t.amount, 0);

      const grossTotal = Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100;
      const netTotal = Math.max(0, Math.round((grossTotal - partialPaid) * 100) / 100);

      cycles.push({
        ym: targetYM,
        dueDate,
        monthLabel,
        isCurrent: i === 0,
        grossTotal,
        partialPaid,
        netTotal,
        txIds,
        items: items.sort((a, b) => b.date.localeCompare(a.date)),
      });
    }

    return cycles;
  }, [activeCard, transactions, upcomingMonthsCount]);

  // Previous 6 closed/paid billing cycles + current cycle if already paid early
  const pastInvoices = useMemo(() => {
    if (!activeCard) return [];
    const monthsPt = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const todayISO = getTodayISO();
    const baseDueISO = getActiveInvoiceDueDateISO(todayISO, activeCard.dueDay);
    const [baseY, baseM] = baseDueISO.split('-').map(Number);

    const cycles: Array<{
      ym: string;
      monthLabel: string;
      total: number;
      allPaid: boolean;
      items: Array<{
        id: string;
        description: string;
        date: string;
        amount: number;
        categoryId: string;
        status: 'completed' | 'pending';
      }>;
    }> = [];

    for (let i = 0; i <= 6; i++) {
      const target = new Date(baseY, baseM - 1 - i, 1);
      const targetYM = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
      const label = `${monthsPt[target.getMonth()]}/${String(target.getFullYear()).slice(2)}`;

      const items: Array<{
        id: string;
        description: string;
        date: string;
        amount: number;
        categoryId: string;
        status: 'completed' | 'pending';
      }> = [];
      for (const t of transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = computeCardDueDateISO(t.date, activeCard.closingDay, activeCard.dueDay).slice(0, 7);
        if (txDueYM !== targetYM) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === activeCard.id) {
              const st = sp.status ?? t.status;
              if (i === 0 && st !== 'completed') continue;
              items.push({
                id: `${t.id}_sp`,
                description: `${t.description} (Misto)`,
                date: t.date,
                amount: sp.amount,
                categoryId: t.categoryId,
                status: st,
              });
            }
          }
          continue;
        }

        if (t.cardId !== activeCard.id) continue;
        if (t.paymentMethod === 'debit' && activeCard.kind !== 'credit') continue;
        if (i === 0 && t.status !== 'completed') continue;
        items.push({
          id: t.id,
          description: t.description,
          date: t.date,
          amount: t.amount,
          categoryId: t.categoryId,
          status: t.status,
        });
      }

      if (i === 0 && items.length === 0) continue;

      const total = Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100;
      const allPaid = items.every((it) => it.status === 'completed');
      cycles.push({
        ym: targetYM,
        monthLabel: label,
        total,
        allPaid,
        items: items.sort((a, b) => b.date.localeCompare(a.date)),
      });
    }

    return cycles;
  }, [activeCard, transactions, upcomingMonthsCount]);

  const activeCardInstallments = useMemo(() => {
    if (!activeCard) return { active: [], paid: [], activeRemainingTotal: 0 };
    const all = transactions
      .filter((t) => t.cardId === activeCard.id && t.installment)
      .sort((a, b) => a.date.localeCompare(b.date));
    const active = all.filter((t) => t.status === 'pending');
    const paid = all.filter((t) => t.status === 'completed').reverse();
    const activeRemainingTotal = Math.round(active.reduce((s, t) => s + t.amount, 0) * 100) / 100;
    return { active, paid, activeRemainingTotal };
  }, [activeCard, transactions]);

  const openPayModal = (target: PayInvoiceModalTarget) => {
    setPayModalTarget(target);
    setPayAccountId(target.linkedAccountId || accounts[0]?.id || '');
    setPayAmountInput(target.amount.toFixed(2).replace('.', ','));
    setPayDate(getTodayISO());
    setPayMethod('pix');
  };

  const handleConfirmPayInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTarget) return;
    const amt = parseBRLInput(payAmountInput);
    if (amt <= 0) return;
    payCardInvoice({
      cardId: payModalTarget.cardId,
      cardName: payModalTarget.cardName,
      dueDate: payModalTarget.dueDate,
      amount: amt,
      linkedAccountId: payAccountId || payModalTarget.linkedAccountId || accounts[0]?.id,
      txIds: payModalTarget.txIds,
      date: payDate || getTodayISO(),
      paymentMethod: payMethod,
    });
    setPayModalTarget(null);
  };

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    addCard({
      name: cName.trim(),
      institution: cInst,
      kind: 'credit',
      brand: cBrand,
      limit: parseBRLInput(cLimit) || 5000,
      closingDay: Math.min(31, Math.max(1, parseInt(cClosing, 10) || 20)),
      dueDay: Math.min(31, Math.max(1, parseInt(cDue, 10) || 27)),
      lastFour: cLast4.slice(0, 4) || undefined,
      linkedAccountId: cAccId || accounts[0]?.id,
    });
    setCName('');
    setCLast4('');
    setShowCardForm(false);
  };

  const openEditCardModal = (card: BankCard) => {
    setEditingCard(card);
    setEcName(card.name);
    setEcInst(card.institution);
    setEcBrand(card.brand);
    setEcLimit(String(card.limit));
    setEcClosing(String(card.closingDay));
    setEcDue(String(card.dueDay));
    setEcLast4(card.lastFour ?? '');
    setEcAccId(card.linkedAccountId ?? accounts[0]?.id ?? '');
  };

  const handleSaveCardEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || !ecName.trim()) return;
    updateCard({
      ...editingCard,
      name: ecName.trim(),
      institution: ecInst,
      brand: ecBrand,
      limit: Math.max(0, parseBRLInput(ecLimit) || editingCard.limit),
      closingDay: Math.min(31, Math.max(1, parseInt(ecClosing, 10) || editingCard.closingDay)),
      dueDay: Math.min(31, Math.max(1, parseInt(ecDue, 10) || editingCard.dueDay)),
      lastFour: ecLast4.replace(/\D/g, '').slice(0, 4) || undefined,
      linkedAccountId: ecAccId || undefined,
    });
    setEditingCard(null);
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim()) return;
    addAccount({
      name: aName.trim(),
      institution: aInst,
      type: aType,
      initialBalance: parseBRLInput(aBalance),
      color: BANK_THEMES[aInst].accent,
    });
    setAName('');
    setABalance('0');
    setShowAccForm(false);
  };

  const openEditAccountModal = (acc: BankAccount) => {
    setEditingAccount(acc);
    setEaName(acc.name);
    setEaInst(acc.institution);
    setEaType(acc.type);
  };

  const handleSaveAccountEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || !eaName.trim()) return;
    updateAccount({
      ...editingAccount,
      name: eaName.trim(),
      institution: eaInst,
      type: eaType,
      color: BANK_THEMES[eaInst].accent,
    });
    setEditingAccount(null);
  };

  const handleConfirmReconcile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcilingAcc) return;
    const val = parseBRLInput(reconcileInput);
    reconcileAccountBalance(reconcilingAcc.id, val);
    setReconcilingAcc(null);
  };

  const openPayForCardCurrentOrNext = (card: BankCard) => {
    const todayISO = getTodayISO();
    const curInv = getCardCurrentInvoice(card.id);
    const activeDueDate = getActiveInvoiceDueDateISO(todayISO, card.dueDay);

    if (curInv > 0) {
      const currentDueYM = activeDueDate.slice(0, 7);
      const txIds = transactions
        .filter((t) => {
          if (t.cardId !== card.id || t.type !== 'expense' || t.status !== 'pending') return false;
          const txDueYM = computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7);
          return txDueYM === currentDueYM;
        })
        .map((t) => t.id);

      openPayModal({
        cardId: card.id,
        cardName: card.name,
        dueDate: activeDueDate,
        amount: curInv,
        linkedAccountId: card.linkedAccountId,
        txIds,
      });
      return;
    }

    // Fallback: pay earliest future cycle that has pending purchases (e.g., post-closing purchases)
    const pendingTxs = transactions
      .filter((t) => t.cardId === card.id && t.type === 'expense' && t.status === 'pending' && t.paymentMethod !== 'debit')
      .map((t) => ({ tx: t, dueDate: computeCardDueDateISO(t.date, card.closingDay, card.dueDay) }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    if (pendingTxs.length === 0) return;
    const targetDueDate = pendingTxs[0].dueDate;
    const targetYM = targetDueDate.slice(0, 7);
    const cycleItems = pendingTxs.filter((x) => x.dueDate.slice(0, 7) === targetYM);
    const cycleAmt = Math.round(cycleItems.reduce((s, x) => s + x.tx.amount, 0) * 100) / 100;

    openPayModal({
      cardId: card.id,
      cardName: card.name,
      dueDate: targetDueDate,
      amount: cycleAmt,
      linkedAccountId: card.linkedAccountId,
      txIds: cycleItems.map((x) => x.tx.id),
    });
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Bancos, Contas e Cartões</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Gerencie múltiplas instituições, faturas detalhadas, limite disponível real e compras parceladas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {pluggyConfig?.clientId && (
            <button
              type="button"
              onClick={() => openOpenFinanceModal(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
              style={{ backgroundColor: 'var(--accent-primary)' }}
              title="Sincronizar todos os bancos conectados com status em tempo real"
            >
              <RefreshCw size={14} />
              Sincronizar
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpenFinanceModalOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent-secondary)',
            }}
            title="Conectar e sincronizar bancos gratuitamente via Open Finance (Meu Pluggy)"
          >
            <Landmark size={14} />
            Open Finance
            {pluggyConfig?.clientId && (
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: 'var(--income)' }}
                title="Conectado via Meu Pluggy"
              />
            )}
          </button>
          <button
            onClick={() => setShowAccForm((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Building2 size={14} /> Nova Conta
          </button>
          <button
            onClick={() => setShowCardForm((v) => !v)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Plus size={15} /> Novo Cartão
          </button>
        </div>
      </div>

      {/* Consolidated Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Saldo em Contas
            </div>
            <div
              className="font-display text-lg font-bold tabular-nums mt-0.5 truncate"
              style={{ color: totalAvailableBalance >= 0 ? 'var(--income)' : 'var(--expense)' }}
            >
              {formatBRL(totalAvailableBalance, privacyMode)}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {accounts.length} {accounts.length === 1 ? 'conta ativa' : 'contas ativas'}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
          >
            <Wallet size={15} />
          </div>
        </div>

        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Fatura Atual (Mês)
            </div>
            <div className="font-display text-lg font-bold tabular-nums mt-0.5 truncate">
              {formatBRL(summaryStats.totalCurrentInvoice, privacyMode)}
            </div>
            <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
              {summaryStats.totalCommitted > summaryStats.totalCurrentInvoice + 0.01
                ? `+ ${formatCompactBRL(summaryStats.totalCommitted - summaryStats.totalCurrentInvoice, privacyMode)} próx. faturas`
                : `${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}`}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <CreditCard size={15} />
          </div>
        </div>

        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Limite Disponível Real
            </div>
            <div className="font-display text-lg font-bold tabular-nums mt-0.5 truncate" style={{ color: 'var(--accent-secondary)' }}>
              {formatBRL(summaryStats.totalRealAvailable, privacyMode)}
            </div>
            <div className="text-[10px] tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
              Total: {formatCompactBRL(summaryStats.totalLimit, privacyMode)} · Uso{' '}
              {summaryStats.totalLimit > 0
                ? `${Math.round((summaryStats.totalCommitted / summaryStats.totalLimit) * 100)}%`
                : '0%'}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--accent-secondary)' }}
          >
            <ShieldCheck size={15} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpenFinanceModalOpen(true)}
          className="viora-card viora-card-hover p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Open Finance
            </div>
            <div className="font-display text-sm font-bold mt-1 truncate">
              {summaryStats.connectedCount > 0
                ? `${summaryStats.connectedCount} banco(s) ativo(s)`
                : 'Conectar bancos'}
            </div>
            <div className="text-[10px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {pluggyConfig?.lastSyncedAt
                ? `Sync ${new Date(pluggyConfig.lastSyncedAt).toLocaleDateString('pt-BR')}`
                : 'Sincronização automática grátis'}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor:
                summaryStats.connectedCount > 0 ? 'var(--income-soft)' : 'var(--accent-soft)',
              color:
                summaryStats.connectedCount > 0 ? 'var(--income)' : 'var(--accent-secondary)',
            }}
          >
            <Landmark size={15} />
          </div>
        </button>
      </div>

      {/* Create Account Form */}
      {showAccForm && (
        <form onSubmit={handleCreateAccount} className="viora-card p-5 space-y-4 animate-fade-up">
          <h3 className="text-sm font-semibold">Adicionar conta bancária</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="Nome da conta (ex: Itaú Corrente)"
              className="viora-input px-3 py-2 text-xs"
            />
            <VioraSelect
              value={aInst}
              onChange={(v) => setAInst(v as BankInstitution)}
              options={INSTITUTIONS.map((inst) => ({
                value: inst,
                label: BANK_THEMES[inst].label,
                colorDot: BANK_THEMES[inst].accent,
              }))}
            />
            <VioraSelect
              value={aType}
              onChange={(v) => setAType(v as BankAccount['type'])}
              options={[
                { value: 'checking', label: 'Conta Corrente' },
                { value: 'savings', label: 'Reserva / Poupança' },
                { value: 'investment', label: 'Corretora' },
                { value: 'wallet', label: 'Carteira' },
              ]}
            />
            <input
              type="text"
              value={aBalance}
              onChange={(e) => setABalance(e.target.value)}
              placeholder="Saldo inicial (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAccForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Salvar conta
            </button>
          </div>
        </form>
      )}

      {/* Create Card Form */}
      {showCardForm && (
        <form onSubmit={handleCreateCard} className="viora-card p-5 space-y-4 animate-fade-up">
          <h3 className="text-sm font-semibold">Adicionar cartão personalizado</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Nome (ex: Nubank Ultravioleta)"
              className="viora-input px-3 py-2 text-xs"
            />
            <VioraSelect
              value={cInst}
              onChange={(v) => setCInst(v as BankInstitution)}
              options={INSTITUTIONS.map((inst) => ({
                value: inst,
                label: BANK_THEMES[inst].label,
                colorDot: BANK_THEMES[inst].accent,
              }))}
            />
            <VioraSelect
              value={cBrand}
              onChange={(v) => setCBrand(v as CardBrand)}
              options={[
                { value: 'mastercard', label: 'Mastercard' },
                { value: 'visa', label: 'Visa' },
                { value: 'elo', label: 'Elo' },
                { value: 'amex', label: 'American Express' },
              ]}
            />
            <input
              type="text"
              value={cLimit}
              onChange={(e) => setCLimit(e.target.value)}
              placeholder="Limite (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <input
              type="number"
              min={1}
              max={31}
              value={cClosing}
              onChange={(e) => setCClosing(e.target.value)}
              placeholder="Dia de fechamento"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={1}
              max={31}
              value={cDue}
              onChange={(e) => setCDue(e.target.value)}
              placeholder="Dia de vencimento"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              type="text"
              maxLength={4}
              value={cLast4}
              onChange={(e) => setCLast4(e.target.value.replace(/\D/g, ''))}
              placeholder="4 últimos dígitos (opcional)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <VioraSelect
              value={cAccId}
              onChange={setCAccId}
              options={accounts.map((a) => ({ value: a.id, label: `Conta: ${a.name}` }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCardForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Criar cartão
            </button>
          </div>
        </form>
      )}

      {/* Cards Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <CreditCard size={15} style={{ color: 'var(--accent-secondary)' }} /> Meus Cartões ({cards.length})
        </h3>

        {cards.length === 0 ? (
          <div className="viora-card p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            Nenhum cartão cadastrado ainda. Clique em <strong>Novo Cartão</strong> ou conecte via <strong>Open Finance</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => {
              const currentInv = getCardCurrentInvoice(card.id);
              const committed = getCardCommittedLimit(card.id);
              const futureCommitted = Math.max(0, Math.round((committed - currentInv) * 100) / 100);
              const available = Math.max(0, card.limit - committed);
              const pctUsed = card.limit > 0 ? Math.min(100, (committed / card.limit) * 100) : 0;
              const linkedAcc = accounts.find((a) => a.id === card.linkedAccountId);

              return (
                <div key={card.id} className="viora-card p-4 space-y-3">
                  <BankCardVisual
                    card={card}
                    displayLabel="Fatura Atual"
                    displayAmount={currentInv}
                    subtitle={
                      currentInv === 0 && futureCommitted > 0
                        ? `Próx. faturas/parcelas: ${formatBRL(futureCommitted, privacyMode)}`
                        : `Fecha dia ${String(card.closingDay).padStart(2, '0')} • Vence dia ${String(card.dueDay).padStart(2, '0')}`
                    }
                    privacyMode={privacyMode}
                    selected={activeCard?.id === card.id}
                    onClick={() => {
                      setSelectedCardId(card.id);
                      setExpandedUpcomingYM(null);
                      setExpandedPastYM(null);
                    }}
                  />

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] tabular-nums">
                      <span style={{ color: 'var(--text-muted)' }}>Limite disponível real</span>
                      <span className="font-semibold">{formatBRL(available, privacyMode)}</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pctUsed}%`,
                          backgroundColor: pctUsed > 80 ? 'var(--expense)' : 'var(--accent-primary)',
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <span>Limite: {formatBRL(card.limit, privacyMode)}</span>
                      <span>
                        {futureCommitted > 0
                          ? `Comprom.: ${formatCompactBRL(committed, privacyMode)}`
                          : linkedAcc
                          ? `Conta: ${linkedAcc.name}`
                          : `${pctUsed.toFixed(0)}% usado`}
                      </span>
                    </div>

                    <div className="flex justify-between items-center pt-1.5 gap-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      {currentInv > 0 ? (
                        <button
                          type="button"
                          onClick={() => openPayForCardCurrentOrNext(card)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                          style={{
                            backgroundColor: 'var(--income-soft)',
                            color: 'var(--income)',
                          }}
                          title="Escolher conta e pagar fatura atual"
                        >
                          <CheckCircle2 size={12} /> Pagar fatura
                        </button>
                      ) : futureCommitted > 0 ? (
                        <button
                          type="button"
                          onClick={() => openPayForCardCurrentOrNext(card)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-secondary)',
                          }}
                          title="Antecipar pagamento da próxima fatura"
                        >
                          <CheckCircle2 size={12} /> Antecipar fatura
                        </button>
                      ) : (
                        <span
                          className="text-[10px] font-medium px-2 py-0.5 rounded-md"
                          style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-muted)' }}
                        >
                          Em dia
                        </span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCardModal(card)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--accent-secondary)' }}
                          title="Editar cartão"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ kind: 'card', item: card })}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="Remover cartão"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Card Invoice Projection, Cycle Details & Installments */}
      {activeCard && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <div className="viora-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  {invoiceView === 'upcoming'
                    ? `Faturas Abertas & Projeção — ${formatCardNameTitleCase(activeCard.name)}`
                    : `Faturas Anteriores — ${formatCardNameTitleCase(activeCard.name)}`}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {invoiceView === 'upcoming'
                    ? 'Clique em qualquer mês abaixo para ver os lançamentos ou pagar'
                    : 'Últimas 6 faturas fechadas — clique para ver os lançamentos'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {invoiceView === 'upcoming' && (
                  <div className="inline-flex p-0.5 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                    {([4, 6, 12] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setUpcomingMonthsCount(m)}
                        className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold cursor-pointer transition-colors"
                        style={{
                          backgroundColor: upcomingMonthsCount === m ? 'var(--bg-card)' : 'transparent',
                          color: upcomingMonthsCount === m ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                        title={`Projetar próximos ${m} meses`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceView((v) => (v === 'upcoming' ? 'past' : 'upcoming'));
                    setExpandedPastYM(null);
                    setExpandedUpcomingYM(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors shrink-0"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-secondary)',
                  }}
                >
                  <History size={12} />
                  {invoiceView === 'upcoming' ? 'Anteriores' : 'Próximas'}
                </button>
              </div>
            </div>

            {invoiceView === 'upcoming' ? (
              <div className="space-y-4">
                <div className="h-[170px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={invoiceProjection}>
                      <XAxis dataKey="monthLabel" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        formatter={(v: number) => formatBRL(v, privacyMode)}
                        contentStyle={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="amount" name="Fatura estimada" fill="#8b5cf6" radius={[8, 8, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Expandable list of upcoming invoice cycles (styled scroll above 4 months) */}
                <div
                  className={`space-y-2 ${
                    upcomingMonthsCount > 4 ? 'max-h-[260px] overflow-y-auto viora-thin-scroll pr-1' : ''
                  }`}
                >
                  {upcomingCycles.map((cycle) => {
                    const isOpen = expandedUpcomingYM === cycle.ym;
                    return (
                      <div
                        key={cycle.ym}
                        className="rounded-xl border overflow-hidden"
                        style={{
                          backgroundColor: 'var(--bg-card-elevated)',
                          borderColor: isOpen ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        }}
                      >
                        <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setExpandedUpcomingYM(isOpen ? null : cycle.ym)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown size={13} style={{ color: 'var(--accent-secondary)' }} />
                            ) : (
                              <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
                            )}
                            <span className="font-semibold">{cycle.monthLabel}</span>
                            {cycle.isCurrent && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold"
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                              >
                                Atual
                              </span>
                            )}
                            <span className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                              ({cycle.items.length} {cycle.items.length === 1 ? 'item' : 'itens'})
                            </span>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold tabular-nums">
                              {formatBRL(cycle.netTotal, privacyMode)}
                            </span>
                            {cycle.netTotal > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  openPayModal({
                                    cardId: activeCard.id,
                                    cardName: activeCard.name,
                                    dueDate: cycle.dueDate,
                                    amount: cycle.netTotal,
                                    linkedAccountId: activeCard.linkedAccountId,
                                    txIds: cycle.txIds,
                                  })
                                }
                                className="px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer hover:opacity-90"
                                style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                              >
                                Pagar
                              </button>
                            )}
                          </div>
                        </div>

                        {isOpen && (
                          <div
                            className="px-3 pb-2.5 pt-1.5 border-t space-y-1.5 text-[11px]"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
                          >
                            {cycle.items.length === 0 ? (
                              <p className="py-2 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                Sem compras lançadas para o vencimento {formatShortDateBR(cycle.dueDate)}.
                              </p>
                            ) : (
                              <>
                                {cycle.items.map((it) => {
                                  const cat = categories.find((c) => c.id === it.categoryId);
                                  return (
                                    <div key={it.id} className="flex items-center justify-between gap-2 py-1">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ backgroundColor: cat?.color ?? '#8b5cf6' }}
                                        />
                                        <div className="min-w-0">
                                          <span className="truncate block font-medium">{it.description}</span>
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            {cat?.name ?? 'Despesa'} · {formatShortDateBR(it.date)}
                                            {it.installment && ` · ${it.installment.current}/${it.installment.total}`}
                                          </span>
                                        </div>
                                      </div>
                                      <span className="font-semibold tabular-nums shrink-0">
                                        {formatBRL(it.amount, privacyMode)}
                                      </span>
                                    </div>
                                  );
                                })}
                                {cycle.partialPaid > 0 && (
                                  <div
                                    className="pt-1.5 mt-1 border-t flex items-center justify-between text-[10.5px]"
                                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--income)' }}
                                  >
                                    <span>Pagamento parcial já abatido</span>
                                    <span className="font-semibold tabular-nums">
                                      − {formatBRL(cycle.partialPaid, privacyMode)}
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {pastInvoices.every((c) => c.items.length === 0) ? (
                  <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                    Nenhuma fatura anterior registrada para este cartão nos últimos 6 meses.
                  </p>
                ) : (
                  pastInvoices.map((cycle) => {
                    const isOpen = expandedPastYM === cycle.ym;
                    return (
                      <div
                        key={cycle.ym}
                        className="rounded-xl border overflow-hidden"
                        style={{
                          backgroundColor: 'var(--bg-card-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedPastYM(isOpen ? null : cycle.ym)}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)]/40 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isOpen ? (
                              <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
                            ) : (
                              <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
                            )}
                            <span className="font-semibold">{cycle.monthLabel}</span>
                            <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                              ({cycle.items.length} {cycle.items.length === 1 ? 'item' : 'itens'})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                              style={{
                                backgroundColor:
                                  cycle.items.length === 0
                                    ? 'var(--bg-muted)'
                                    : cycle.allPaid
                                    ? 'var(--income-soft)'
                                    : 'var(--warning-soft)',
                                color:
                                  cycle.items.length === 0
                                    ? 'var(--text-muted)'
                                    : cycle.allPaid
                                    ? 'var(--income)'
                                    : 'var(--warning)',
                              }}
                            >
                              {cycle.items.length === 0 ? 'Sem gastos' : cycle.allPaid ? 'Paga' : 'Pendente'}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatBRL(cycle.total, privacyMode)}
                            </span>
                          </div>
                        </button>
                        {isOpen && cycle.items.length > 0 && (
                          <div
                            className="px-3 pb-2.5 pt-1.5 border-t space-y-1 text-[11px]"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
                          >
                            {cycle.items.map((it) => {
                              const cat = categories.find((c) => c.id === it.categoryId);
                              return (
                                <div key={it.id} className="flex items-center justify-between gap-2 py-1">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: cat?.color ?? '#8b5cf6' }}
                                    />
                                    <div className="min-w-0">
                                      <span className="truncate block">{it.description}</span>
                                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                        {cat?.name ?? 'Despesa'} · {formatShortDateBR(it.date)}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="font-medium tabular-nums shrink-0">
                                    {formatBRL(it.amount, privacyMode)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Installments Card (Active vs Paid) */}
          <div className="viora-card p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  Compras Parceladas — {formatCardNameTitleCase(activeCard.name)}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {activeCardInstallments.active.length > 0
                    ? `Saldo restante em parcelas abertas: ${formatBRL(activeCardInstallments.activeRemainingTotal, privacyMode)}`
                    : 'Sem parcelas em aberto neste cartão'}
                </p>
              </div>
              <div className="inline-flex p-0.5 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                <button
                  type="button"
                  onClick={() => setInstallmentsTab('active')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: installmentsTab === 'active' ? 'var(--bg-card)' : 'transparent',
                    color: installmentsTab === 'active' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Ativas ({activeCardInstallments.active.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInstallmentsTab('paid')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: installmentsTab === 'paid' ? 'var(--bg-card)' : 'transparent',
                    color: installmentsTab === 'paid' ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  Quitadas ({activeCardInstallments.paid.length})
                </button>
              </div>
            </div>

            {(installmentsTab === 'active'
              ? activeCardInstallments.active
              : activeCardInstallments.paid
            ).length === 0 ? (
              <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                {installmentsTab === 'active'
                  ? 'Nenhuma compra parcelada em aberto neste cartão.'
                  : 'Nenhuma parcela quitada registrada neste cartão.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {(installmentsTab === 'active'
                  ? activeCardInstallments.active
                  : activeCardInstallments.paid
                ).map((tx) => {
                  const dueDate = computeCardDueDateISO(tx.date, activeCard.closingDay, activeCard.dueDay);
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl border text-xs"
                      style={{ backgroundColor: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{tx.description}</div>
                        <div className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          Parcela {tx.installment?.current} de {tx.installment?.total} · Vence{' '}
                          {formatShortDateBR(dueDate)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold tabular-nums">{formatBRL(tx.amount, privacyMode)}</div>
                        <span
                          className="text-[9.5px] font-semibold"
                          style={{
                            color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                          }}
                        >
                          {tx.status === 'completed' ? 'Fatura paga' : 'Na fatura'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bank Accounts Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Building2 size={15} style={{ color: 'var(--accent-secondary)' }} /> Contas Bancárias ({accounts.length})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const bal = getAccountBalance(acc.id);
            return (
              <div key={acc.id} className="viora-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <BankBrandBadge institution={acc.institution} size={42} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate" title={acc.name}>
                        {acc.name}
                      </div>
                      <div className="text-[11px] flex flex-wrap items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        <span className="truncate">{ACCOUNT_TYPE_LABELS[acc.type]}</span>
                        {acc.pluggyId && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold shrink-0"
                            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                          >
                            Open Finance
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className="font-display text-sm font-bold tabular-nums"
                      style={{ color: bal >= 0 ? 'var(--text-primary)' : 'var(--expense)' }}
                    >
                      {formatBRL(bal, privacyMode)}
                    </div>
                  </div>
                </div>

                <div
                  className="pt-2.5 border-t flex items-center justify-between gap-2 text-[11px]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {acc.pluggyId ? (
                    <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Saldo atualizado pelo banco
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setReconcilingAcc(acc);
                        setReconcileInput(bal.toFixed(2).replace('.', ','));
                      }}
                      className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-secondary)' }}
                    >
                      <SlidersHorizontal size={11} /> Ajustar saldo
                    </button>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAccountModal(acc)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--accent-secondary)' }}
                      title="Editar conta"
                    >
                      <Pencil size={12} />
                    </button>
                    {accounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'account', item: acc })}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                        title="Remover conta"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Edit Card Modal */}
      {editingCard &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setEditingCard(null)}
          >
            <form
              onSubmit={handleSaveCardEdit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">Editar Cartão</h3>
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Nome do cartão
                  </label>
                  <input
                    required
                    value={ecName}
                    onChange={(e) => setEcName(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Instituição
                  </label>
                  <VioraSelect
                    value={ecInst}
                    onChange={(v) => setEcInst(v as BankInstitution)}
                    options={INSTITUTIONS.map((inst) => ({
                      value: inst,
                      label: BANK_THEMES[inst].label,
                      colorDot: BANK_THEMES[inst].accent,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Bandeira
                  </label>
                  <VioraSelect
                    value={ecBrand}
                    onChange={(v) => setEcBrand(v as CardBrand)}
                    options={[
                      { value: 'mastercard', label: 'Mastercard' },
                      { value: 'visa', label: 'Visa' },
                      { value: 'elo', label: 'Elo' },
                      { value: 'amex', label: 'American Express' },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Limite total (R$)
                  </label>
                  <input
                    type="text"
                    value={ecLimit}
                    onChange={(e) => setEcLimit(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Últimos 4 dígitos
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={ecLast4}
                    onChange={(e) => setEcLast4(e.target.value.replace(/\D/g, ''))}
                    placeholder="Opcional"
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Dia de fechamento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={ecClosing}
                    onChange={(e) => setEcClosing(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Dia de vencimento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={ecDue}
                    onChange={(e) => setEcDue(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Conta bancária padrão para pagamento da fatura
                  </label>
                  <VioraSelect
                    value={ecAccId}
                    onChange={setEcAccId}
                    options={accounts.map((a) => ({
                      value: a.id,
                      label: a.name,
                      colorDot: a.color,
                    }))}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setEditingCard(null)}
                  className="px-3.5 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Salvar cartão
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Edit Account Modal */}
      {editingAccount &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setEditingAccount(null)}
          >
            <form
              onSubmit={handleSaveAccountEdit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">Editar Conta</h3>
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Nome da conta
                  </label>
                  <input
                    required
                    value={eaName}
                    onChange={(e) => setEaName(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Instituição
                  </label>
                  <VioraSelect
                    value={eaInst}
                    onChange={(v) => setEaInst(v as BankInstitution)}
                    options={INSTITUTIONS.map((inst) => ({
                      value: inst,
                      label: BANK_THEMES[inst].label,
                      colorDot: BANK_THEMES[inst].accent,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Tipo
                  </label>
                  <VioraSelect
                    value={eaType}
                    onChange={(v) => setEaType(v as BankAccount['type'])}
                    options={[
                      { value: 'checking', label: 'Conta Corrente' },
                      { value: 'savings', label: 'Reserva / Poupança' },
                      { value: 'investment', label: 'Corretora' },
                      { value: 'wallet', label: 'Carteira' },
                    ]}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="px-3.5 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Salvar conta
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Reconcile Manual Account Balance Modal */}
      {reconcilingAcc &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setReconcilingAcc(null)}
          >
            <form
              onSubmit={handleConfirmReconcile}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Ajustar saldo — {reconcilingAcc.name}</h3>
                <button
                  type="button"
                  onClick={() => setReconcilingAcc(null)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Informe o saldo real que aparece hoje no app do seu banco. Isso ajusta o saldo inicial sem distorcer seus gastos ou receitas do mês.
              </p>
              <input
                type="text"
                autoFocus
                required
                value={reconcileInput}
                onChange={(e) => setReconcileInput(e.target.value)}
                placeholder="Ex: 4120,50"
                className="viora-input w-full px-3 py-2 text-sm font-semibold tabular-nums"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReconcilingAcc(null)}
                  className="px-3.5 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Atualizar saldo
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Controlled Pay Invoice Modal */}
      {payModalTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setPayModalTarget(null)}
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

                {accounts.find((a) => a.id === payAccountId)?.pluggyId && (
                  <p
                    className="text-[10.5px] px-3 py-2 rounded-xl"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                  >
                    Esta conta usa <strong>Open Finance</strong>: quando o banco registrar o pagamento no extrato, a Viora evita duplicar automaticamente.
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

      {/* Safe Delete Confirmation Modal (Card or Account) */}
      {confirmDelete &&
        createPortal(
          (() => {
            const isCard = confirmDelete.kind === 'card';
            const linkedTxsCount = isCard
              ? transactions.filter((t) => t.cardId === confirmDelete.item.id).length
              : transactions.filter(
                  (t) =>
                    t.accountId === confirmDelete.item.id ||
                    t.toAccountId === confirmDelete.item.id
                ).length;

            return (
              <div
                className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
                onClick={() => setConfirmDelete(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                    >
                      <Trash2 size={18} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold">
                        Remover {isCard ? 'cartão' : 'conta'}?
                      </h3>
                      <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                        <strong>{confirmDelete.item.name}</strong>
                      </p>
                      {linkedTxsCount > 0 && (
                        <p
                          className="text-[11px] mt-2 px-2.5 py-1.5 rounded-lg"
                          style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                        >
                          Existem <strong>{linkedTxsCount}</strong> movimentação(ões) ligadas a este cadastro (elas permanecerão no histórico).
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(null)}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isCard) deleteCard(confirmDelete.item.id);
                        else deleteAccount(confirmDelete.item.id);
                        setConfirmDelete(null);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--expense)' }}
                    >
                      Sim, remover
                    </button>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
};
