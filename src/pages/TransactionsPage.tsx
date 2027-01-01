import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import { VioraDatePicker } from '../components/ui/VioraDatePicker';
import { VioraSelect } from '../components/ui/VioraSelect';
import { PaymentMethod, Transaction, TransactionType } from '../types/finance';
import { formatBRL, formatCompactBRL, formatDateBR, MONTH_LABELS_PT } from '../utils/formatters';
import { exportPersonalControlExcel } from '../utils/personalControlExcel';
import { exportVioraPdfReport } from '../utils/vioraPdfReport';

interface TransactionsPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import', txType?: TransactionType) => void;
}

type SortKey = 'date' | 'amount' | 'description' | 'category' | 'status';

const METHOD_SHORT: Record<PaymentMethod, string> = {
  credit: 'Crédito',
  debit: 'Débito',
  pix: 'Pix',
  cash: 'Dinheiro',
  transfer: 'Transf.',
  boleto: 'Boleto',
};

function isSystemTag(tag: string): boolean {
  return (
    tag.startsWith('pluggy:') ||
    tag.startsWith('fatura_ym:') ||
    tag === 'open_finance' ||
    tag === 'fatura_parcial' ||
    tag === 'fatura'
  );
}

function getVisibleUserTags(tags?: string[]): string[] {
  return (tags ?? []).filter((t) => !isSystemTag(t));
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

function isContributionTx(tx: Transaction): boolean {
  return (tx.tags ?? []).includes('aporte') || tx.subcategory === 'Aplicação em Investimento';
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({ onOpenQuickEntry }) => {
  const {
    transactions,
    categories,
    accounts,
    cards,
    privacyMode,
    totalNetWorth,
    setActiveNav,
    setSelectedCardId,
    toggleTransactionStatus,
    updateTransaction,
    updateTransactionsBatch,
    duplicateTransaction,
    deleteTransaction,
    deleteTransactionsBatch,
    unreviewedOpenFinanceTxs,
    confirmOpenFinanceTx,
    confirmAllOpenFinanceTxs,
    setReviewModalOpen,
  } = useFinance();
  const { user } = useAuth();

  const [exportOpen, setExportOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [exportOpen]);

  // Filters (default period = Este mês)
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<string>('this_month');
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [monthPickerPos, setMonthPickerPos] = useState<{ top: number; left: number } | null>(null);
  const [pickerYear, setPickerYear] = useState(new Date().getFullYear());
  const monthPickerBtnRef = useRef<HTMLButtonElement>(null);
  const monthPickerPopRef = useRef<HTMLDivElement>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [cardFilter, setCardFilter] = useState('all');
  const [statusOriginFilter, setStatusOriginFilter] = useState<
    'all' | 'completed' | 'pending' | 'needs_review' | 'open_finance' | 'manual'
  >('all');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Single-row delete confirmation state
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);

  // Multi-select & Bulk modal state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkTab, setBulkTab] = useState<'mass' | 'list'>('mass');
  const [bulkCatId, setBulkCatId] = useState<string>('__keep__');
  const [bulkTarget, setBulkTarget] = useState<string>('__keep__');
  const [bulkStatus, setBulkStatus] = useState<'__keep__' | 'completed' | 'pending'>('__keep__');
  const [bulkAddTag, setBulkAddTag] = useState('');
  const [bulkConfirmOF, setBulkConfirmOF] = useState(true);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [listRowDrafts, setListRowDrafts] = useState<
    Record<string, { description: string; categoryId: string }>
  >({});

  // Single Edit transaction modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [eType, setEType] = useState<TransactionType>('expense');
  const [eDesc, setEDesc] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState('');
  const [eCategoryId, setECategoryId] = useState('');
  const [eSubcategory, setESubcategory] = useState('');
  const [ePaymentMethod, setEPaymentMethod] = useState<PaymentMethod>('pix');
  const [eAccountId, setEAccountId] = useState('');
  const [eToAccountId, setEToAccountId] = useState('');
  const [eCardId, setECardId] = useState('');
  const [eStatus, setEStatus] = useState<'completed' | 'pending'>('completed');
  const [eMerchant, setEMerchant] = useState('');
  const [eTags, setETags] = useState('');
  const [eNotes, setENotes] = useState('');

  useEffect(() => {
    if (!editingTx && !bulkModalOpen && !deletingTx) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingTx(null);
        setBulkModalOpen(false);
        setConfirmBulkDelete(false);
        setDeletingTx(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editingTx, bulkModalOpen, deletingTx]);

  useEffect(() => {
    if (!monthPickerOpen) return;
    const updatePos = () => {
      const btn = monthPickerBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popW = 256;
      const popH = 290;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
      const openAbove = rect.bottom + 8 + popH > window.innerHeight && rect.top - 8 - popH > 12;
      const top = openAbove ? rect.top - popH - 8 : rect.bottom + 8;
      setMonthPickerPos({ top, left });
    };
    updatePos();

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        monthPickerBtnRef.current?.contains(target) ||
        monthPickerPopRef.current?.contains(target)
      ) {
        return;
      }
      setMonthPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMonthPickerOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [monthPickerOpen]);

  // Set of YYYY-MM strings that actually contain transactions (for disabling empty months in the calendar)
  const availableMonthsSet = useMemo(() => {
    const set = new Set<string>();
    for (const t of transactions) {
      if (t.date && /^\d{4}-\d{2}/.test(t.date)) set.add(t.date.slice(0, 7));
    }
    return set;
  }, [transactions]);

  const availableYearsSet = useMemo(() => {
    const set = new Set<number>();
    for (const ym of availableMonthsSet) {
      const y = Number(ym.slice(0, 4));
      if (!isNaN(y)) set.add(y);
    }
    return set;
  }, [availableMonthsSet]);

  const now = new Date();
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthYM = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;
  const last3StartDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const last3StartYM = `${last3StartDate.getFullYear()}-${String(last3StartDate.getMonth() + 1).padStart(2, '0')}`;

  const periodOptions = useMemo(
    () => [
      { value: 'this_month', label: 'Este mês' },
      { value: 'last_month', label: 'Mês passado' },
      { value: 'last_3_months', label: 'Últimos 3 meses' },
      { value: 'this_year', label: `Este ano (${now.getFullYear()})` },
      { value: 'all', label: 'Todo o histórico' },
    ],
    []
  );

  const selectedSpecificYM = periodFilter.startsWith('ym:') ? periodFilter.slice(3) : null;
  const selectedSpecificLabel = useMemo(() => {
    if (!selectedSpecificYM) return null;
    const [y, m] = selectedSpecificYM.split('-').map(Number);
    return `${MONTH_LABELS_PT[(m || 1) - 1]}/${y}`;
  }, [selectedSpecificYM]);

  const hasNonDefaultFilters =
    search.trim() !== '' ||
    periodFilter !== 'this_month' ||
    typeFilter !== 'all' ||
    catFilter !== 'all' ||
    accountFilter !== 'all' ||
    cardFilter !== 'all' ||
    statusOriginFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setPeriodFilter('this_month');
    setTypeFilter('all');
    setCatFilter('all');
    setAccountFilter('all');
    setCardFilter('all');
    setStatusOriginFilter('all');
  };

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEType(tx.type);
    setEDesc(tx.description);
    setEAmount(String(tx.amount.toFixed(2)).replace('.', ','));
    setEDate(tx.date);
    setECategoryId(tx.categoryId);
    setESubcategory(tx.subcategory ?? '');
    setEPaymentMethod(tx.paymentMethod);
    setEAccountId(tx.accountId ?? '');
    setEToAccountId(tx.toAccountId ?? '');
    setECardId(tx.cardId ?? '');
    setEStatus(tx.status);
    setEMerchant(tx.merchant ?? '');
    // Show ONLY user-facing tags (preserve system tags silently on save!)
    setETags(getVisibleUserTags(tx.tags).join(', '));
    setENotes(tx.notes ?? '');
  };

  const handleEditTypeChange = (nextType: TransactionType) => {
    setEType(nextType);
    if (nextType === 'income') {
      const stillValid = categories.some((c) => c.id === eCategoryId && c.type === 'income');
      if (!stillValid) setECategoryId('cat_rec_ativa');
    } else if (nextType === 'expense') {
      const stillValid = categories.some((c) => c.id === eCategoryId && c.type === 'expense');
      if (!stillValid) setECategoryId('cat_diversos');
    } else if (nextType === 'transfer') {
      setEPaymentMethod('transfer');
      setECardId('');
      if (!eToAccountId && accounts.length > 1) {
        const other = accounts.find((a) => a.id !== eAccountId);
        if (other) setEToAccountId(other.id);
      }
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx || !eDesc.trim()) return;
    const cleaned = eAmount.replace(/[R$\s]/g, '').trim();
    const parsedAmount =
      cleaned.includes(',') && cleaned.includes('.')
        ? parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
        : parseFloat(cleaned.replace(',', '.')) || 0;
    if (parsedAmount <= 0) return;

    // Preserve ALL system tags (pluggy:*, open_finance, fatura_ym:*, etc.) intact!
    const preservedSystemTags = (editingTx.tags ?? []).filter(isSystemTag);
    const userTagsArray = eTags
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter((s) => s.length > 0 && !isSystemTag(s));
    const mergedTags = Array.from(new Set([...preservedSystemTags, ...userTagsArray]));

    const patch: Partial<Omit<Transaction, 'id' | 'createdAt'>> = {
      type: eType,
      description: eDesc.trim(),
      amount: parsedAmount,
      date: eDate || editingTx.date,
      categoryId:
        eType === 'transfer' || eType === 'invoice_payment'
          ? 'cat_outros'
          : eCategoryId || editingTx.categoryId,
      subcategory: eSubcategory.trim() || undefined,
      paymentMethod: ePaymentMethod,
      accountId: eAccountId || undefined,
      toAccountId: eType === 'transfer' ? eToAccountId || undefined : undefined,
      cardId: eType === 'transfer' ? undefined : eCardId || undefined,
      status: eStatus,
      merchant: eMerchant.trim() || undefined,
      tags: mergedTags,
      notes: eNotes.trim() || undefined,
      needsReview: false,
    };

    if (editingTx.needsReview) {
      confirmOpenFinanceTx(
        editingTx.id,
        {
          description: patch.description,
          categoryId: patch.categoryId,
          type: patch.type,
          notes: patch.notes,
        },
        { learnRule: true }
      );
    }
    updateTransaction(editingTx.id, patch);
    setEditingTx(null);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'description' || key === 'category' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={11} className="opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp size={11} style={{ color: 'var(--accent-secondary)' }} />
    ) : (
      <ArrowDown size={11} style={{ color: 'var(--accent-secondary)' }} />
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((t) => {
      // Period filter
      const txYM = t.date.slice(0, 7);
      if (periodFilter === 'this_month' && txYM !== currentYM) return false;
      if (periodFilter === 'last_month' && txYM !== lastMonthYM) return false;
      if (periodFilter === 'last_3_months' && (txYM < last3StartYM || txYM > currentYM)) return false;
      if (periodFilter === 'this_year' && !t.date.startsWith(String(now.getFullYear()))) return false;
      if (periodFilter.startsWith('ym:') && txYM !== periodFilter.slice(3)) return false;

      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (catFilter !== 'all' && t.categoryId !== catFilter) return false;

      if (accountFilter !== 'all') {
        const matchesAcc =
          t.accountId === accountFilter ||
          t.toAccountId === accountFilter ||
          Boolean(t.paymentSplits?.some((sp) => sp.accountId === accountFilter));
        if (!matchesAcc) return false;
      }

      if (cardFilter !== 'all') {
        const matchesDirectCard = t.cardId === cardFilter;
        const matchesSplitCard = Boolean(t.paymentSplits?.some((sp) => sp.cardId === cardFilter));
        if (!matchesDirectCard && !matchesSplitCard) return false;
      }

      const isOF = t.source === 'open_finance' || (t.tags ?? []).includes('open_finance');
      if (statusOriginFilter === 'completed' && t.status !== 'completed') return false;
      if (statusOriginFilter === 'pending' && t.status !== 'pending') return false;
      if (statusOriginFilter === 'needs_review' && !t.needsReview) return false;
      if (statusOriginFilter === 'open_finance' && !isOF) return false;
      if (statusOriginFilter === 'manual' && isOF) return false;

      if (
        q &&
        !t.description.toLowerCase().includes(q) &&
        !t.merchant?.toLowerCase().includes(q) &&
        !t.notes?.toLowerCase().includes(q) &&
        !getVisibleUserTags(t.tags).some((tag) => tag.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'date') return a.date.localeCompare(b.date) * mult;
      if (sortKey === 'amount') return (a.amount - b.amount) * mult;
      if (sortKey === 'description') return a.description.localeCompare(b.description, 'pt-BR') * mult;
      if (sortKey === 'status') return a.status.localeCompare(b.status) * mult;
      const catA = categories.find((c) => c.id === a.categoryId)?.name ?? '';
      const catB = categories.find((c) => c.id === b.categoryId)?.name ?? '';
      return catA.localeCompare(catB, 'pt-BR') * mult;
    });
  }, [
    transactions,
    categories,
    search,
    periodFilter,
    currentYM,
    lastMonthYM,
    last3StartYM,
    typeFilter,
    catFilter,
    accountFilter,
    cardFilter,
    statusOriginFilter,
    sortKey,
    sortDir,
  ]);

  // Visible selected transactions (matches active filters)
  const visibleSelectedTxs = useMemo(
    () => filtered.filter((t) => selectedIds.has(t.id)),
    [filtered, selectedIds]
  );
  const allFilteredSelected =
    filtered.length > 0 && visibleSelectedTxs.length === filtered.length;

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((t) => t.id)));
    }
  };

  const openBulkEditModal = (tab: 'mass' | 'list' = 'mass') => {
    setBulkTab(tab);
    setBulkCatId('__keep__');
    setBulkTarget('__keep__');
    setBulkStatus('__keep__');
    setBulkAddTag('');
    setBulkConfirmOF(true);
    setConfirmBulkDelete(false);
    const drafts: Record<string, { description: string; categoryId: string }> = {};
    for (const tx of visibleSelectedTxs) {
      drafts[tx.id] = { description: tx.description, categoryId: tx.categoryId };
    }
    setListRowDrafts(drafts);
    setBulkModalOpen(true);
  };

  const handleApplyBulkEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const ids = visibleSelectedTxs.map((t) => t.id);
    if (ids.length === 0) return;

    if (bulkTab === 'list') {
      for (const tx of visibleSelectedTxs) {
        const d = listRowDrafts[tx.id];
        if (!d) continue;
        const changed = d.description.trim() !== tx.description || d.categoryId !== tx.categoryId;
        if (changed || (bulkConfirmOF && tx.needsReview)) {
          if (tx.needsReview) {
            confirmOpenFinanceTx(
              tx.id,
              { description: d.description.trim() || tx.description, categoryId: d.categoryId },
              { learnRule: true }
            );
          } else {
            updateTransaction(tx.id, {
              description: d.description.trim() || tx.description,
              categoryId: d.categoryId,
            });
          }
        }
      }
      setBulkModalOpen(false);
      setSelectedIds(new Set());
      return;
    }

    const patch: Partial<Omit<Transaction, 'id' | 'createdAt'>> = {};
    if (bulkCatId !== '__keep__') patch.categoryId = bulkCatId;
    if (bulkStatus !== '__keep__') patch.status = bulkStatus;
    if (bulkTarget !== '__keep__') {
      if (bulkTarget.startsWith('card:')) {
        const cid = bulkTarget.slice(5);
        const card = cards.find((c) => c.id === cid);
        patch.cardId = cid;
        if (card?.linkedAccountId) patch.accountId = card.linkedAccountId;
        patch.paymentMethod = card?.kind === 'debit' ? 'debit' : 'credit';
      } else if (bulkTarget.startsWith('acc:')) {
        patch.accountId = bulkTarget.slice(4);
        patch.cardId = undefined;
      }
    }

    updateTransactionsBatch(ids, patch, {
      addTag: bulkAddTag.trim() || undefined,
      confirmReview: bulkConfirmOF,
    });
    setBulkModalOpen(false);
    setSelectedIds(new Set());
  };

  const handleBulkDeleteConfirmed = () => {
    const ids = visibleSelectedTxs.map((t) => t.id);
    if (ids.length === 0) return;
    deleteTransactionsBatch(ids);
    setSelectedIds(new Set());
    setBulkModalOpen(false);
    setConfirmBulkDelete(false);
  };

  // Summary metrics of currently filtered list (strictly excluding redemptions from income!)
  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let paidExpense = 0;
    let pendingExpense = 0;
    let reviewCount = 0;

    for (const tx of filtered) {
      if (tx.needsReview) reviewCount += 1;
      if (tx.type === 'income' && !isRedemptionTx(tx)) {
        income += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
        if (tx.status === 'completed') paidExpense += tx.amount;
        else pendingExpense += tx.amount;
      }
    }
    return {
      count: filtered.length,
      income,
      expense,
      paidExpense,
      pendingExpense,
      net: income - expense,
      reviewCount,
    };
  }, [filtered]);

  const selectedTotalValue = useMemo(
    () => visibleSelectedTxs.reduce((s, t) => s + t.amount, 0),
    [visibleSelectedTxs]
  );

  // Helper to render clear Origin -> Destination / Account / Card text
  const renderOriginColumn = (tx: Transaction) => {
    const card = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
    const fromAcc = tx.accountId ? accounts.find((a) => a.id === tx.accountId) : undefined;
    const toAcc = tx.toAccountId ? accounts.find((a) => a.id === tx.toAccountId) : undefined;

    if (tx.type === 'transfer') {
      if (isRedemptionTx(tx)) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px]">
            <span style={{ color: 'var(--text-muted)' }}>Investimento</span>
            <ArrowRight size={10} style={{ color: 'var(--accent-secondary)' }} />
            <span className="font-medium">{toAcc?.name ?? fromAcc?.name ?? 'Conta'}</span>
          </span>
        );
      }
      if (isContributionTx(tx)) {
        return (
          <span className="inline-flex items-center gap-1 text-[11px]">
            <span>{fromAcc?.name ?? 'Conta'}</span>
            <ArrowRight size={10} style={{ color: 'var(--accent-secondary)' }} />
            <span className="font-medium" style={{ color: 'var(--accent-secondary)' }}>
              Investimento
            </span>
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 text-[11px]">
          <span>{fromAcc?.name ?? 'Origem'}</span>
          <ArrowRight size={10} style={{ color: 'var(--accent-secondary)' }} />
          <span className="font-medium">{toAcc?.name ?? 'Destino'}</span>
        </span>
      );
    }

    if (tx.type === 'invoice_payment') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px]">
          <span>{fromAcc?.name ?? 'Conta'}</span>
          <ArrowRight size={10} style={{ color: 'var(--accent-secondary)' }} />
          <span className="font-medium">{card ? `Fatura ${card.name}` : 'Fatura'}</span>
        </span>
      );
    }

    if (tx.paymentSplits && tx.paymentSplits.length > 1) {
      return (
        <div className="space-y-0.5">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            Pagamento Misto
          </span>
          <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {tx.paymentSplits
              .map((sp) => {
                const spCard = sp.cardId ? cards.find((c) => c.id === sp.cardId) : undefined;
                const methodNames: Record<string, string> = {
                  credit: spCard ? `${spCard.name} (Créd.)` : 'Crédito',
                  debit: spCard ? `${spCard.name} (Déb.)` : 'Débito',
                  pix: 'Pix',
                  cash: 'Dinheiro',
                  boleto: 'Boleto',
                  transfer: 'Transf.',
                };
                return `${methodNames[sp.method] || sp.method} ${formatBRL(sp.amount, privacyMode)}`;
              })
              .join(' + ')}
          </div>
        </div>
      );
    }

    if (card) {
      return (
        <span className="inline-flex items-center gap-1.5">
          <CreditCard size={11} style={{ color: 'var(--accent-secondary)' }} />
          <span>{card.name}</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5">
        <span>{fromAcc?.name ?? toAcc?.name ?? '—'}</span>
        <span
          className="text-[9.5px] px-1.5 py-0.5 rounded"
          style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-muted)' }}
        >
          {METHOD_SHORT[tx.paymentMethod] || tx.paymentMethod}
        </span>
      </span>
    );
  };

  // Helper to render Category badge cleanly (distinguishing Transfer/Redemption/Invoice Payment)
  const renderCategoryBadge = (tx: Transaction) => {
    if (tx.type === 'invoice_payment') {
      return (
        <span
          className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-medium"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
        >
          Pag. Fatura
        </span>
      );
    }
    if (tx.type === 'transfer') {
      const label = isRedemptionTx(tx)
        ? 'Resgate'
        : isContributionTx(tx)
        ? 'Aporte'
        : 'Transferência';
      return (
        <span
          className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-medium"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
        >
          {label}
        </span>
      );
    }
    const cat = categories.find((c) => c.id === tx.categoryId);
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-medium"
          style={{
            backgroundColor: `${cat?.color ?? '#8b5cf6'}22`,
            color: cat?.color ?? '#a78bfa',
          }}
        >
          {cat?.name ?? 'Geral'}
        </span>
        {tx.subcategory && (
          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {tx.subcategory}
          </span>
        )}
      </span>
    );
  };

  // Helper to render consistent Status pill (credit card purchases controlled by invoice payment!)
  const renderStatusControl = (tx: Transaction) => {
    const card = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
    const isCreditPurchase =
      tx.type === 'expense' && (tx.paymentMethod === 'credit' || card?.kind === 'credit');

    if (isCreditPurchase) {
      if (tx.status === 'pending') {
        return (
          <button
            type="button"
            onClick={() => {
              if (card) setSelectedCardId(card.id);
              setActiveNav('cards');
            }}
            title="Compra na fatura aberta — clique para ver e pagar a fatura em Contas & Cartões"
            className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap hover:opacity-90"
            style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
          >
            Na fatura
          </button>
        );
      }
      return (
        <span
          title="Fatura já quitada"
          className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap inline-block"
          style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
        >
          Fatura paga
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => toggleTransactionStatus(tx.id)}
        className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
        style={{
          backgroundColor: tx.status === 'completed' ? 'var(--income-soft)' : 'var(--warning-soft)',
          color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
        }}
      >
        {tx.status === 'completed' ? 'Pago' : 'Pendente'}
      </button>
    );
  };

  const editingCategoryObj = useMemo(
    () => categories.find((c) => c.id === eCategoryId),
    [categories, eCategoryId]
  );
  const editingCardObj = useMemo(
    () => (eCardId ? cards.find((c) => c.id === eCardId) : undefined),
    [cards, eCardId]
  );
  const isEditingCreditPurchase =
    eType === 'expense' && (ePaymentMethod === 'credit' || editingCardObj?.kind === 'credit');

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Movimentações</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Extrato completo de contas, cartões, transferências, resgates e Open Finance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)]/40 transition-colors"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: exportOpen ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download size={14} style={{ color: 'var(--accent-secondary)' }} />
              {exportingExcel ? 'Gerando...' : 'Exportar'}
              <ChevronDown size={13} className={`transition-transform ${exportOpen ? 'rotate-180' : ''}`} />
            </button>

            {exportOpen && (
              <div
                className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-[min(260px,calc(100vw-2rem))] rounded-2xl border p-1.5 shadow-2xl z-50 space-y-0.5 animate-fade-up"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <button
                  type="button"
                  disabled={exportingExcel}
                  onClick={async () => {
                    setExportOpen(false);
                    setExportingExcel(true);
                    try {
                      await exportPersonalControlExcel(
                        transactions,
                        categories,
                        accounts,
                        cards,
                        new Date().getFullYear()
                      );
                    } finally {
                      setExportingExcel(false);
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-2.5 hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--income)' }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Planilha Excel (.xlsx)
                    </div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Estilo Viora roxo com fórmulas e somas
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    exportVioraPdfReport({
                      transactions,
                      categories,
                      accounts,
                      cards,
                      totalNetWorth,
                      userName: user?.name,
                      periodKey: currentYM,
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-2.5 hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
                >
                  <FileText size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      PDF — Relatório Mensal ({MONTH_LABELS_PT[now.getMonth()]}/{now.getFullYear()})
                    </div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Histórico mensal no design da Viora
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    exportVioraPdfReport({
                      transactions,
                      categories,
                      accounts,
                      cards,
                      totalNetWorth,
                      userName: user?.name,
                      periodKey: String(now.getFullYear()),
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-2.5 hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
                >
                  <FileText size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      PDF — Relatório Anual ({now.getFullYear()})
                    </div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Resumo completo do ano em PDF
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => onOpenQuickEntry('import')}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Importar extrato
          </button>
          <button
            onClick={() => onOpenQuickEntry('smart')}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Plus size={15} />
            Nova movimentação
          </button>
        </div>
      </div>

      {/* Open Finance Pending Banner */}
      {unreviewedOpenFinanceTxs.length > 0 && (
        <div
          className="viora-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-primary)',
          }}
        >
          <div className="flex items-center gap-2.5 text-xs min-w-0">
            <Sparkles size={15} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
            <span className="truncate">
              <strong>{unreviewedOpenFinanceTxs.length}</strong> lançamento(s) do Open Finance aguardando confirmação de categoria.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPeriodFilter('all');
                setStatusOriginFilter('needs_review');
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              Filtrar ({unreviewedOpenFinanceTxs.length})
            </button>
            <button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent-secondary)',
              }}
            >
              Revisar
            </button>
            <button
              type="button"
              onClick={confirmAllOpenFinanceTxs}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Check size={12} /> Confirmar tudo
            </button>
          </div>
        </div>
      )}

      {/* Live Summary KPI Strip for Active Filters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Lançamentos
            </div>
            <div className="font-display text-lg font-bold tabular-nums mt-0.5">{summary.count}</div>
            {summary.reviewCount > 0 && (
              <div className="text-[10px]" style={{ color: 'var(--accent-secondary)' }}>
                {summary.reviewCount} a confirmar
              </div>
            )}
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--accent-secondary)' }}
          >
            <Layers size={15} />
          </div>
        </div>

        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Receitas no filtro
            </div>
            <div className="font-display text-lg font-bold tabular-nums mt-0.5 truncate" style={{ color: 'var(--income)' }}>
              {formatBRL(summary.income, privacyMode)}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
          >
            <ArrowDownLeft size={15} />
          </div>
        </div>

        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Despesas no filtro
            </div>
            <div className="font-display text-lg font-bold tabular-nums mt-0.5 truncate">
              {formatBRL(summary.expense, privacyMode)}
            </div>
            {summary.pendingExpense > 0 && (
              <div className="text-[10px] tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                Pago {formatCompactBRL(summary.paidExpense, privacyMode)} · Aberto{' '}
                {formatCompactBRL(summary.pendingExpense, privacyMode)}
              </div>
            )}
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
          >
            <ArrowUpRight size={15} />
          </div>
        </div>

        <div className="viora-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Saldo do filtro
            </div>
            <div
              className="font-display text-lg font-bold tabular-nums mt-0.5 truncate"
              style={{ color: summary.net >= 0 ? 'var(--income)' : 'var(--expense)' }}
            >
              {summary.net >= 0 ? '+' : ''}
              {formatBRL(summary.net, privacyMode)}
            </div>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Wallet size={15} />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="viora-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar descrição, estabelecimento ou tag..."
              className="viora-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <VioraSelect
            value={selectedSpecificYM ? 'all' : periodFilter}
            onChange={(v) => setPeriodFilter(v)}
            className="min-w-[148px]"
            options={periodOptions}
          />

          {/* Stylized Month / Year Calendar Picker (Popover rendered in Portal so nothing overlaps it) */}
          <div className="relative">
            <button
              ref={monthPickerBtnRef}
              type="button"
              onClick={() => {
                if (!monthPickerOpen && selectedSpecificYM) {
                  setPickerYear(Number(selectedSpecificYM.slice(0, 4)) || now.getFullYear());
                }
                setMonthPickerOpen((v) => !v);
              }}
              className="px-3 py-2 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:border-[var(--accent-primary)]"
              style={{
                backgroundColor: selectedSpecificYM ? 'var(--accent-soft)' : 'var(--bg-muted)',
                borderColor:
                  selectedSpecificYM || monthPickerOpen
                    ? 'var(--accent-primary)'
                    : 'var(--border-subtle)',
                color: selectedSpecificYM ? 'var(--accent-secondary)' : 'var(--text-primary)',
              }}
              title="Escolher um mês e ano específico"
            >
              <Calendar size={13} />
              <span className="tabular-nums">{selectedSpecificLabel ?? 'Mês / Ano'}</span>
              {selectedSpecificYM && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPeriodFilter('this_month');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      setPeriodFilter('this_month');
                    }
                  }}
                  className="ml-0.5 p-0.5 rounded hover:bg-black/15"
                  title="Voltar para Este mês"
                >
                  <X size={11} />
                </span>
              )}
            </button>

            {monthPickerOpen &&
              monthPickerPos &&
              createPortal(
                <div
                  ref={monthPickerPopRef}
                  className="fixed w-[256px] rounded-2xl border p-3.5 shadow-2xl z-[9500] space-y-3 animate-fade-up"
                  style={{
                    top: `${monthPickerPos.top}px`,
                    left: `${monthPickerPos.left}px`,
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-strong)',
                    boxShadow: 'var(--shadow-modal)',
                  }}
                >
                  {/* Year Switcher */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y - 1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-muted)] cursor-pointer transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                      aria-label="Ano anterior"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold tabular-nums">{pickerYear}</span>
                      {!availableYearsSet.has(pickerYear) && (
                        <span
                          className="text-[9.5px] px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-muted)' }}
                        >
                          Sem dados
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y + 1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-muted)] cursor-pointer transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                      aria-label="Próximo ano"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>

                  {/* 4x3 Months Grid */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {MONTH_LABELS_PT.map((label, idx) => {
                      const ym = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                      const hasData = availableMonthsSet.has(ym);
                      const isSelected = selectedSpecificYM === ym;
                      const isCurrent = ym === currentYM;
                      return (
                        <button
                          key={ym}
                          type="button"
                          disabled={!hasData}
                          onClick={() => {
                            setPeriodFilter(`ym:${ym}`);
                            setMonthPickerOpen(false);
                          }}
                          title={
                            hasData
                              ? `Filtrar ${label}/${pickerYear}`
                              : `Sem movimentações em ${label}/${pickerYear}`
                          }
                          className={`relative py-2 rounded-xl text-xs font-medium transition-all ${
                            hasData
                              ? 'cursor-pointer hover:bg-[var(--bg-hover)]'
                              : 'opacity-30 cursor-not-allowed'
                          }`}
                          style={{
                            backgroundColor: isSelected
                              ? 'var(--accent-primary)'
                              : hasData
                              ? 'var(--bg-card-elevated)'
                              : 'transparent',
                            color: isSelected
                              ? '#ffffff'
                              : hasData
                              ? 'var(--text-primary)'
                              : 'var(--text-muted)',
                            border:
                              isCurrent && !isSelected
                                ? '1px solid var(--accent-primary)'
                                : '1px solid var(--border-subtle)',
                          }}
                        >
                          {label}
                          {hasData && !isSelected && (
                            <span
                              className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                              style={{ backgroundColor: 'var(--accent-secondary)' }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="pt-2 border-t flex items-center justify-between text-[10.5px]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    <span>Meses apagados não têm dados</span>
                    {selectedSpecificYM && (
                      <button
                        type="button"
                        onClick={() => {
                          setPeriodFilter('this_month');
                          setMonthPickerOpen(false);
                        }}
                        className="font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-secondary)' }}
                      >
                        Este mês
                      </button>
                    )}
                  </div>
                </div>,
                document.body
              )}
          </div>

          <VioraSelect
            value={typeFilter}
            onChange={(v) => setTypeFilter(v as typeof typeFilter)}
            className="min-w-[142px]"
            options={[
              { value: 'all', label: 'Todos os tipos' },
              { value: 'income', label: 'Receitas', colorDot: '#34d399' },
              { value: 'expense', label: 'Despesas', colorDot: '#f87171' },
              { value: 'transfer', label: 'Transferências / Resgates', colorDot: '#a78bfa' },
              { value: 'invoice_payment', label: 'Pag. Fatura', colorDot: '#8b5cf6' },
            ]}
          />

          <VioraSelect
            value={catFilter}
            onChange={setCatFilter}
            className="min-w-[158px]"
            options={[
              { value: 'all', label: 'Todas as categorias' },
              ...categories.map((c) => ({ value: c.id, label: c.name, colorDot: c.color })),
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {accounts.length > 0 && (
            <VioraSelect
              value={accountFilter}
              onChange={setAccountFilter}
              className="min-w-[152px]"
              options={[
                { value: 'all', label: 'Todas as contas' },
                ...accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color })),
              ]}
            />
          )}

          {cards.length > 0 && (
            <VioraSelect
              value={cardFilter}
              onChange={setCardFilter}
              className="min-w-[152px]"
              options={[
                { value: 'all', label: 'Todos os cartões' },
                ...cards.map((c) => ({
                  value: c.id,
                  label: `Cartão ${c.name}`,
                  colorDot: '#8b5cf6',
                })),
              ]}
            />
          )}

          <VioraSelect
            value={statusOriginFilter}
            onChange={(v) => setStatusOriginFilter(v as typeof statusOriginFilter)}
            className="min-w-[168px]"
            options={[
              { value: 'all', label: 'Status e origem: todos' },
              { value: 'completed', label: 'Pagos / Fatura paga', colorDot: '#34d399' },
              { value: 'pending', label: 'Pendentes / Na fatura', colorDot: '#f59e0b' },
              { value: 'needs_review', label: 'A confirmar (Open Finance)', colorDot: '#8b5cf6' },
              { value: 'open_finance', label: 'Origem: Open Finance' },
              { value: 'manual', label: 'Origem: Manual' },
            ]}
          />

          <VioraSelect
            value={`${sortKey}:${sortDir}`}
            onChange={(val) => {
              const [k, d] = val.split(':');
              setSortKey(k as SortKey);
              setSortDir(d as 'asc' | 'desc');
            }}
            className="min-w-[168px]"
            options={[
              { value: 'date:desc', label: 'Data: mais recente' },
              { value: 'date:asc', label: 'Data: mais antiga' },
              { value: 'amount:desc', label: 'Valor: maior → menor' },
              { value: 'amount:asc', label: 'Valor: menor → maior' },
              { value: 'description:asc', label: 'Descrição: A → Z' },
              { value: 'category:asc', label: 'Categoria: A → Z' },
              { value: 'status:desc', label: 'Status: Pendentes primeiro' },
            ]}
          />

          {hasNonDefaultFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--bg-muted)] transition-colors"
              style={{ color: 'var(--accent-secondary)' }}
            >
              <RotateCcw size={12} /> Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar (shown when 1+ rows checked) */}
      {visibleSelectedTxs.length > 0 && (
        <div
          className="viora-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 border animate-fade-up"
          style={{
            backgroundColor: 'var(--bg-card-elevated)',
            borderColor: 'var(--accent-primary)',
          }}
        >
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className="px-2 py-0.5 rounded-lg font-bold tabular-nums text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              {visibleSelectedTxs.length}
            </span>
            <span className="font-medium">
              selecionado(s) · Soma:{' '}
              <strong className="tabular-nums">{formatBRL(selectedTotalValue, privacyMode)}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openBulkEditModal('mass')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Pencil size={12} /> Editar em lote
            </button>
            <button
              type="button"
              onClick={() => openBulkEditModal('list')}
              className="px-3 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              Editar em lista
            </button>
            {visibleSelectedTxs.some((t) => t.needsReview) && (
              <button
                type="button"
                onClick={() => {
                  updateTransactionsBatch(
                    visibleSelectedTxs.map((t) => t.id),
                    {},
                    { confirmReview: true }
                  );
                  setSelectedIds(new Set());
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
              >
                <Check size={12} /> Confirmar Open Finance
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setConfirmBulkDelete(true);
                setBulkModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
            >
              <Trash2 size={12} /> Excluir ({visibleSelectedTxs.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              title="Limpar seleção"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Card List + Desktop Table */}
      <div className="viora-card p-4 sm:p-5">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-xs font-medium">Nenhuma movimentação encontrada neste filtro.</p>
            {periodFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setPeriodFilter('all')}
                className="text-xs font-semibold cursor-pointer hover:underline"
                style={{ color: 'var(--accent-secondary)' }}
              >
                Ver todo o histórico →
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Select-All Bar */}
            <div
              className="md:hidden pb-3 mb-2 border-b flex items-center justify-between text-xs"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <label className="flex items-center gap-2 cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAll}
                  className="accent-violet-500 rounded cursor-pointer"
                />
                <span>Selecionar todos ({filtered.length})</span>
              </label>
            </div>

            {/* Mobile View */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filtered.map((tx) => {
                const isOF = tx.source === 'open_finance' || (tx.tags ?? []).includes('open_finance');
                const visibleTags = getVisibleUserTags(tx.tags);
                const checked = selectedIds.has(tx.id);
                return (
                  <div
                    key={tx.id}
                    className="py-3 first:pt-0 last:pb-0 space-y-2"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(tx.id)}
                        className="mt-1 accent-violet-500 rounded cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[12.5px] font-medium truncate">{tx.description}</span>
                          {isOF && (
                            <span style={{ color: 'var(--accent-secondary)' }} title="Open Finance">
                              <Landmark size={11} />
                            </span>
                          )}
                          {tx.needsReview && (
                            <button
                              type="button"
                              onClick={() => confirmOpenFinanceTx(tx.id)}
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold cursor-pointer shrink-0"
                              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                            >
                              ✓ Confirmar
                            </button>
                          )}
                        </div>
                        {tx.notes && (
                          <div className="text-[10.5px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                            {tx.notes}
                          </div>
                        )}
                        <div className="text-[10.5px] mt-1 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                          {renderCategoryBadge(tx)}
                          <span>·</span>
                          <span className="truncate">{renderOriginColumn(tx)}</span>
                          <span>·</span>
                          <span className="tabular-nums">{formatDateBR(tx.date)}</span>
                        </div>
                        {visibleTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {visibleTags.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-medium"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-secondary)',
                                }}
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div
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
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5 pl-6">
                      {renderStatusControl(tx)}

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(tx)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--accent-secondary)' }}
                          title="Editar"
                        >
                          <Pencil size={13} strokeWidth={1.6} />
                        </button>
                        <button
                          onClick={() => duplicateTransaction(tx.id)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="Duplicar"
                        >
                          <Copy size={13} strokeWidth={1.6} />
                        </button>
                        <button
                          onClick={() => setDeletingTx(tx)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="Excluir"
                        >
                          <Trash2 size={13} strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tablet & Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[11.5px] border-separate border-spacing-x-0">
                <thead>
                  <tr
                    className="text-left border-b"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    <th className="pb-3 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        aria-label="Selecionar todas as movimentações"
                        className="accent-violet-500 rounded cursor-pointer"
                      />
                    </th>
                    <th className="pb-3 pr-4 font-medium">
                      <button type="button" onClick={() => toggleSort('description')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)]">
                        Descrição {renderSortIcon('description')}
                      </button>
                    </th>
                    <th className="pb-3 px-3 font-medium">
                      <button type="button" onClick={() => toggleSort('category')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)]">
                        Categoria {renderSortIcon('category')}
                      </button>
                    </th>
                    <th className="pb-3 px-3 font-medium">Conta / Cartão</th>
                    <th className="pb-3 px-3 font-medium whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('date')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)]">
                        Data {renderSortIcon('date')}
                      </button>
                    </th>
                    <th className="pb-3 px-4 font-medium text-right whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('amount')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)] ml-auto">
                        Valor {renderSortIcon('amount')}
                      </button>
                    </th>
                    <th className="pb-3 px-4 font-medium text-center whitespace-nowrap">
                      <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)] mx-auto">
                        Status {renderSortIcon('status')}
                      </button>
                    </th>
                    <th className="pb-3 pl-3 font-medium text-right whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((tx) => {
                    const isOF = tx.source === 'open_finance' || (tx.tags ?? []).includes('open_finance');
                    const visibleTags = getVisibleUserTags(tx.tags);
                    const checked = selectedIds.has(tx.id);
                    return (
                      <tr
                        key={tx.id}
                        className="border-b last:border-none hover:bg-[var(--bg-hover)]/40 transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: checked ? 'var(--accent-soft)' : undefined,
                        }}
                      >
                        <td className="py-3 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOne(tx.id)}
                            aria-label={`Selecionar ${tx.description}`}
                            className="mt-0.5 accent-violet-500 rounded cursor-pointer"
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-xs">{tx.description}</span>
                            {isOF && (
                              <span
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
                                title="Categoria sugerida automaticamente — clique para confirmar em 1 clique"
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold cursor-pointer hover:opacity-90"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-secondary)',
                                }}
                              >
                                ✓ Confirmar
                              </button>
                            )}
                          </div>
                          {(tx.merchant || tx.notes) && (
                            <div className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                              {[tx.merchant, tx.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {visibleTags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {visibleTags.map((tag) => (
                                <span
                                  key={tag}
                                  className="px-1.5 py-0.5 rounded text-[9.5px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent-secondary)',
                                  }}
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{renderCategoryBadge(tx)}</td>
                        <td className="py-3 px-3 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          {renderOriginColumn(tx)}
                        </td>
                        <td className="py-3 px-3 tabular-nums whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          {formatDateBR(tx.date)}
                        </td>
                        <td
                          className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap"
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
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {renderStatusControl(tx)}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => openEditModal(tx)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--accent-secondary)' }}
                            title="Editar"
                          >
                            <Pencil size={13} strokeWidth={1.6} />
                          </button>
                          <button
                            onClick={() => duplicateTransaction(tx.id)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            title="Duplicar"
                          >
                            <Copy size={13} strokeWidth={1.6} />
                          </button>
                          <button
                            onClick={() => setDeletingTx(tx)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            title="Excluir"
                          >
                            <Trash2 size={13} strokeWidth={1.6} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Bulk Edit / List Edit / Bulk Delete Modal */}
      {bulkModalOpen &&
        visibleSelectedTxs.length > 0 &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => {
              setBulkModalOpen(false);
              setConfirmBulkDelete(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden viora-card shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <h3 className="font-display text-base font-bold">
                    {confirmBulkDelete
                      ? `Excluir ${visibleSelectedTxs.length} movimentação(ões)?`
                      : `Editar ${visibleSelectedTxs.length} movimentação(ões)`}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Total selecionado: {formatBRL(selectedTotalValue, privacyMode)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBulkModalOpen(false);
                    setConfirmBulkDelete(false);
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              {confirmBulkDelete ? (
                <div className="p-5 space-y-4">
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Tem certeza que deseja excluir as <strong>{visibleSelectedTxs.length}</strong> movimentações selecionadas? Você ainda poderá usar o botão <strong>Desfazer</strong> logo após confirmar.
                  </p>
                  <div className="max-h-48 overflow-y-auto rounded-xl border divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {visibleSelectedTxs.map((t) => (
                      <div key={t.id} className="px-3 py-2 flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                        <span className="truncate pr-2">{t.description}</span>
                        <span className="font-semibold tabular-nums shrink-0">{formatBRL(t.amount, privacyMode)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkDeleteConfirmed}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--expense)' }}
                    >
                      Sim, excluir ({visibleSelectedTxs.length})
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleApplyBulkEdit} className="flex flex-col flex-1 overflow-hidden">
                  {/* Tabs: Em massa vs Em lista */}
                  <div
                    className="px-5 pt-3 pb-2 border-b flex items-center justify-between gap-2 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="inline-flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                      <button
                        type="button"
                        onClick={() => setBulkTab('mass')}
                        className="px-3 py-1 rounded-lg text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: bulkTab === 'mass' ? 'var(--bg-card)' : 'transparent',
                          color: bulkTab === 'mass' ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        Aplicar a todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkTab('list')}
                        className="px-3 py-1 rounded-lg text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: bulkTab === 'list' ? 'var(--bg-card)' : 'transparent',
                          color: bulkTab === 'list' ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        Editar em lista ({visibleSelectedTxs.length})
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:underline"
                      style={{ color: 'var(--expense)' }}
                    >
                      <Trash2 size={12} /> Excluir selecionados
                    </button>
                  </div>

                  <div className="p-5 overflow-y-auto flex-1 space-y-4">
                    {bulkTab === 'mass' ? (
                      <>
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Apenas os campos que você alterar abaixo serão aplicados às{' '}
                          <strong>{visibleSelectedTxs.length}</strong> movimentações selecionadas.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1">
                            <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              Categoria
                            </label>
                            <VioraSelect
                              value={bulkCatId}
                              onChange={setBulkCatId}
                              options={[
                                { value: '__keep__', label: 'Manter categoria atual' },
                                ...categories.map((c) => ({
                                  value: c.id,
                                  label: `${c.name} (${c.type === 'income' ? 'Receita' : 'Despesa'})`,
                                  colorDot: c.color,
                                })),
                              ]}
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              Conta / Cartão
                            </label>
                            <VioraSelect
                              value={bulkTarget}
                              onChange={setBulkTarget}
                              options={[
                                { value: '__keep__', label: 'Manter conta/cartão atual' },
                                ...accounts.map((a) => ({
                                  value: `acc:${a.id}`,
                                  label: a.name,
                                  colorDot: a.color,
                                })),
                                ...cards.map((c) => ({
                                  value: `card:${c.id}`,
                                  label: `Cartão ${c.name}`,
                                  colorDot: '#8b5cf6',
                                })),
                              ]}
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              Status (exceto compras no crédito)
                            </label>
                            <VioraSelect
                              value={bulkStatus}
                              onChange={(v) => setBulkStatus(v as typeof bulkStatus)}
                              options={[
                                { value: '__keep__', label: 'Manter status atual' },
                                { value: 'completed', label: 'Marcar como Pago', colorDot: '#34d399' },
                                { value: 'pending', label: 'Marcar como Pendente', colorDot: '#f59e0b' },
                              ]}
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              Adicionar tag
                            </label>
                            <input
                              type="text"
                              value={bulkAddTag}
                              onChange={(e) => setBulkAddTag(e.target.value)}
                              placeholder="Ex: viagem, trabalho"
                              className="viora-input w-full px-3 py-2 text-xs"
                            />
                          </div>
                        </div>

                        {visibleSelectedTxs.some((t) => t.needsReview) && (
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={bulkConfirmOF}
                              onChange={(e) => setBulkConfirmOF(e.target.checked)}
                              className="accent-violet-500 rounded"
                            />
                            <span>Confirmar lançamentos pendentes do Open Finance selecionados</span>
                          </label>
                        )}
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        {visibleSelectedTxs.map((tx) => {
                          const d = listRowDrafts[tx.id] ?? {
                            description: tx.description,
                            categoryId: tx.categoryId,
                          };
                          const catOpts = categories
                            .filter((c) =>
                              tx.type === 'income'
                                ? c.type === 'income'
                                : tx.type === 'expense'
                                ? c.type === 'expense'
                                : true
                            )
                            .map((c) => ({ value: c.id, label: c.name, colorDot: c.color }));
                          return (
                            <div
                              key={tx.id}
                              className="p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2"
                              style={{
                                backgroundColor: 'var(--bg-card-elevated)',
                                borderColor: 'var(--border-subtle)',
                              }}
                            >
                              <input
                                type="text"
                                value={d.description}
                                onChange={(e) =>
                                  setListRowDrafts((prev) => ({
                                    ...prev,
                                    [tx.id]: { ...d, description: e.target.value },
                                  }))
                                }
                                className="viora-input flex-1 px-2.5 py-1.5 text-xs"
                              />
                              {(tx.type === 'expense' || tx.type === 'income') && (
                                <div className="w-full sm:w-44">
                                  <VioraSelect
                                    compact
                                    value={d.categoryId}
                                    onChange={(v) =>
                                      setListRowDrafts((prev) => ({
                                        ...prev,
                                        [tx.id]: { ...d, categoryId: v },
                                      }))
                                    }
                                    options={catOpts}
                                  />
                                </div>
                              )}
                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                <span className="text-xs font-semibold tabular-nums">
                                  {formatBRL(tx.amount, privacyMode)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleSelectOne(tx.id)}
                                  title="Remover da seleção"
                                  className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div
                    className="px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setBulkModalOpen(false)}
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
                      <CheckCircle2 size={14} /> Aplicar alterações
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Single Delete Confirmation Modal */}
      {deletingTx &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => setDeletingTx(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
              style={{ backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-modal)' }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                >
                  <Trash2 size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold">Excluir movimentação?</h3>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    <strong>{deletingTx.description}</strong>
                  </p>
                  <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {formatDateBR(deletingTx.date)} · {formatBRL(deletingTx.amount, privacyMode)}
                  </p>
                  {(deletingTx.source === 'open_finance' ||
                    (deletingTx.tags ?? []).includes('open_finance')) && (
                    <p
                      className="text-[10.5px] mt-2 px-2.5 py-1.5 rounded-lg"
                      style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                    >
                      Este lançamento veio do Open Finance. Você poderá desfazer logo após excluir.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeletingTx(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = deletingTx.id;
                    setDeletingTx(null);
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.delete(id);
                      return next;
                    });
                    deleteTransaction(id);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
                  style={{ backgroundColor: 'var(--expense)' }}
                >
                  Sim, excluir
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Single Edit Transaction Modal */}
      {editingTx &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs"
            onClick={() => setEditingTx(null)}
          >
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-lg max-h-[92dvh] overflow-y-auto viora-card p-4 sm:p-6 space-y-4 animate-fade-up"
              style={{ boxShadow: 'var(--shadow-modal)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold">Editar Movimentação</h3>
                  {(editingTx.source === 'open_finance' ||
                    (editingTx.tags ?? []).includes('open_finance')) && (
                    <p className="text-[10.5px] flex items-center gap-1 mt-0.5" style={{ color: 'var(--accent-secondary)' }}>
                      <Landmark size={10} /> Sincronizado via Open Finance (vínculo bancário preservado)
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Tipo
                  </label>
                  <VioraSelect
                    value={eType}
                    onChange={(v) => handleEditTypeChange(v as TransactionType)}
                    options={[
                      { value: 'expense', label: 'Despesa', colorDot: '#f87171' },
                      { value: 'income', label: 'Receita', colorDot: '#34d399' },
                      { value: 'transfer', label: 'Transferência / Resgate', colorDot: '#a78bfa' },
                      { value: 'invoice_payment', label: 'Pag. Fatura', colorDot: '#8b5cf6' },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Valor (R$)
                  </label>
                  <input
                    required
                    type="text"
                    value={eAmount}
                    onChange={(e) => setEAmount(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                    placeholder="Ex: 150,00"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Descrição
                  </label>
                  <input
                    required
                    type="text"
                    value={eDesc}
                    onChange={(e) => setEDesc(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                    placeholder="Ex: Supermercado, Salário..."
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Data
                  </label>
                  <VioraDatePicker value={eDate} onChange={setEDate} clearable={false} />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Status
                  </label>
                  {isEditingCreditPurchase ? (
                    <div
                      className="px-3 py-2 rounded-xl border text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-muted)',
                        borderColor: 'var(--border-subtle)',
                        color: eStatus === 'completed' ? 'var(--income)' : 'var(--warning)',
                      }}
                    >
                      {eStatus === 'completed'
                        ? 'Fatura paga'
                        : 'Na fatura (quitado ao pagar a fatura)'}
                    </div>
                  ) : (
                    <VioraSelect
                      value={eStatus}
                      onChange={(v) => setEStatus(v as 'completed' | 'pending')}
                      options={[
                        { value: 'completed', label: 'Pago / Efetivado', colorDot: '#34d399' },
                        { value: 'pending', label: 'Pendente', colorDot: '#f59e0b' },
                      ]}
                    />
                  )}
                </div>

                {(eType === 'expense' || eType === 'income') && (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Categoria
                      </label>
                      <VioraSelect
                        value={eCategoryId}
                        onChange={(val) => {
                          setECategoryId(val);
                          setESubcategory('');
                        }}
                        options={categories
                          .filter((c) => (eType === 'income' ? c.type === 'income' : c.type === 'expense'))
                          .map((c) => ({
                            value: c.id,
                            label: c.name,
                            colorDot: c.color,
                          }))}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Subcategoria
                      </label>
                      <input
                        type="text"
                        list="viora-edit-subcats"
                        value={eSubcategory}
                        onChange={(e) => setESubcategory(e.target.value)}
                        className="viora-input w-full px-3 py-2 text-xs"
                        placeholder="Escolha ou digite..."
                      />
                      {editingCategoryObj && editingCategoryObj.subcategories.length > 0 && (
                        <datalist id="viora-edit-subcats">
                          {editingCategoryObj.subcategories.map((sub) => (
                            <option key={sub} value={sub} />
                          ))}
                        </datalist>
                      )}
                    </div>
                  </>
                )}

                {eType === 'transfer' ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Conta Origem (opcional em resgate)
                      </label>
                      <VioraSelect
                        value={eAccountId || '__none__'}
                        onChange={(v) => setEAccountId(v === '__none__' ? '' : v)}
                        options={[
                          { value: '__none__', label: 'Investimento / Externa' },
                          ...accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color })),
                        ]}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Conta Destino (opcional em aporte)
                      </label>
                      <VioraSelect
                        value={eToAccountId || '__none__'}
                        onChange={(v) => setEToAccountId(v === '__none__' ? '' : v)}
                        options={[
                          { value: '__none__', label: 'Investimento / Externa' },
                          ...accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color })),
                        ]}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Forma de pagamento
                      </label>
                      <VioraSelect
                        value={ePaymentMethod}
                        onChange={(v) => setEPaymentMethod(v as PaymentMethod)}
                        options={[
                          { value: 'pix', label: 'PIX' },
                          { value: 'debit', label: 'Débito' },
                          { value: 'credit', label: 'Cartão de Crédito' },
                          { value: 'transfer', label: 'Transferência' },
                          { value: 'boleto', label: 'Boleto' },
                          { value: 'cash', label: 'Dinheiro' },
                        ]}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Conta / Cartão
                      </label>
                      <VioraSelect
                        value={eCardId ? `card:${eCardId}` : `acc:${eAccountId || accounts[0]?.id || ''}`}
                        onChange={(val) => {
                          if (val.startsWith('card:')) {
                            const cid = val.slice(5);
                            const card = cards.find((c) => c.id === cid);
                            setECardId(cid);
                            if (card?.linkedAccountId) setEAccountId(card.linkedAccountId);
                            if (ePaymentMethod !== 'credit' && ePaymentMethod !== 'debit') {
                              setEPaymentMethod(card?.kind === 'debit' ? 'debit' : 'credit');
                            }
                          } else if (val.startsWith('acc:')) {
                            setEAccountId(val.slice(4));
                            setECardId('');
                            if (ePaymentMethod === 'credit') setEPaymentMethod('pix');
                          }
                        }}
                        options={[
                          ...accounts.map((a) => ({
                            value: `acc:${a.id}`,
                            label: a.name,
                            colorDot: a.color,
                          })),
                          ...cards.map((c) => ({
                            value: `card:${c.id}`,
                            label: `Cartão ${c.name}`,
                            colorDot: '#8b5cf6',
                          })),
                        ]}
                      />
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Estabelecimento
                  </label>
                  <input
                    type="text"
                    value={eMerchant}
                    onChange={(e) => setEMerchant(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                    placeholder="Ex: Zaffari, Uber..."
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Tags (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    value={eTags}
                    onChange={(e) => setETags(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                    placeholder="Ex: mercado, casa"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Observações
                  </label>
                  <input
                    type="text"
                    value={eNotes}
                    onChange={(e) => setENotes(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                    placeholder="Detalhes ou anotações..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-3.5 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
