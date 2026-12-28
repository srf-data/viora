import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Copy, Download, FileSpreadsheet, FileText, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import { VioraDatePicker } from '../components/ui/VioraDatePicker';
import { VioraSelect } from '../components/ui/VioraSelect';
import { PaymentMethod, Transaction, TransactionType } from '../types/finance';
import { formatBRL, formatDateBR, MONTH_LABELS_PT } from '../utils/formatters';
import { exportPersonalControlExcel } from '../utils/personalControlExcel';
import { exportVioraPdfReport } from '../utils/vioraPdfReport';

interface TransactionsPageProps {
  onOpenQuickEntry: (mode?: 'smart' | 'manual' | 'import') => void;
}

type SortKey = 'date' | 'amount' | 'description' | 'category' | 'status';

export const TransactionsPage: React.FC<TransactionsPageProps> = ({ onOpenQuickEntry }) => {
  const {
    transactions,
    categories,
    accounts,
    cards,
    privacyMode,
    totalNetWorth,
    toggleTransactionStatus,
    updateTransaction,
    duplicateTransaction,
    deleteTransaction,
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

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [cardFilter, setCardFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Edit transaction modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [eType, setEType] = useState<TransactionType>('expense');
  const [eDesc, setEDesc] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState('');
  const [eCategoryId, setECategoryId] = useState('');
  const [eSubcategory, setESubcategory] = useState('');
  const [ePaymentMethod, setEPaymentMethod] = useState<PaymentMethod>('pix');
  const [eAccountId, setEAccountId] = useState('');
  const [eCardId, setECardId] = useState('');
  const [eStatus, setEStatus] = useState<'completed' | 'pending'>('completed');
  const [eMerchant, setEMerchant] = useState('');
  const [eTags, setETags] = useState('');
  const [eNotes, setENotes] = useState('');

  useEffect(() => {
    if (!editingTx) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingTx(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editingTx]);

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEType(tx.type);
    setEDesc(tx.description);
    setEAmount(String(tx.amount.toFixed(2)).replace('.', ','));
    setEDate(tx.date);
    setECategoryId(tx.categoryId);
    setESubcategory(tx.subcategory ?? '');
    setEPaymentMethod(tx.paymentMethod);
    setEAccountId(tx.accountId ?? accounts[0]?.id ?? '');
    setECardId(tx.cardId ?? '');
    setEStatus(tx.status);
    setEMerchant(tx.merchant ?? '');
    setETags((tx.tags ?? []).join(', '));
    setENotes(tx.notes ?? '');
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

    const tagsArray = eTags
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);

    updateTransaction(editingTx.id, {
      type: eType,
      description: eDesc.trim(),
      amount: parsedAmount,
      date: eDate || editingTx.date,
      categoryId: eCategoryId || editingTx.categoryId,
      subcategory: eSubcategory.trim() || undefined,
      paymentMethod: ePaymentMethod,
      accountId: eAccountId || undefined,
      cardId: eCardId || undefined,
      status: eStatus,
      merchant: eMerchant.trim() || undefined,
      tags: tagsArray,
      notes: eNotes.trim() || undefined,
    });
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
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (catFilter !== 'all' && t.categoryId !== catFilter) return false;
      if (cardFilter !== 'all') {
        const matchesDirectCard = t.cardId === cardFilter;
        const matchesSplitCard = Boolean(t.paymentSplits?.some((sp) => sp.cardId === cardFilter));
        if (!matchesDirectCard && !matchesSplitCard) return false;
      }
      if (
        q &&
        !t.description.toLowerCase().includes(q) &&
        !t.merchant?.toLowerCase().includes(q) &&
        !t.notes?.toLowerCase().includes(q) &&
        !t.tags.some((tag) => tag.toLowerCase().includes(q))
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
  }, [transactions, categories, search, typeFilter, catFilter, cardFilter, sortKey, sortDir]);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Movimentações</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Histórico completo de receitas, despesas, transferências e parcelas.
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
                    const now = new Date();
                    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    exportVioraPdfReport({
                      transactions,
                      categories,
                      accounts,
                      cards,
                      totalNetWorth,
                      userName: user?.name,
                      periodKey: ym,
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-2.5 hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
                >
                  <FileText size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      PDF — Relatório Mensal ({MONTH_LABELS_PT[new Date().getMonth()]}/{new Date().getFullYear()})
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
                      periodKey: String(new Date().getFullYear()),
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left flex items-start gap-2.5 hover:bg-[var(--bg-muted)] transition-colors cursor-pointer"
                >
                  <FileText size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                  <div>
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      PDF — Relatório Anual ({new Date().getFullYear()})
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

      {/* Filters */}
      <div className="viora-card p-4 flex flex-wrap items-center gap-3">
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
          value={typeFilter}
          onChange={(v) => setTypeFilter(v as typeof typeFilter)}
          className="min-w-[140px]"
          options={[
            { value: 'all', label: 'Todos os tipos' },
            { value: 'income', label: 'Receitas' },
            { value: 'expense', label: 'Despesas' },
            { value: 'transfer', label: 'Transferências' },
          ]}
        />

        <VioraSelect
          value={catFilter}
          onChange={setCatFilter}
          className="min-w-[165px]"
          options={[
            { value: 'all', label: 'Todas as categorias' },
            ...categories.map((c) => ({ value: c.id, label: c.name, colorDot: c.color })),
          ]}
        />

        {cards.length > 0 && (
          <VioraSelect
            value={cardFilter}
            onChange={setCardFilter}
            className="min-w-[155px]"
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
          value={`${sortKey}:${sortDir}`}
          onChange={(val) => {
            const [k, d] = val.split(':');
            setSortKey(k as SortKey);
            setSortDir(d as 'asc' | 'desc');
          }}
          className="min-w-[165px]"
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
      </div>

      {/* Mobile Card List (zero horizontal scroll, comfortable touch) + Desktop Table */}
      <div className="viora-card p-4 sm:p-5">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            Nenhuma movimentação encontrada para estes filtros.
          </div>
        ) : (
          <>
            {/* Mobile View */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filtered.map((tx) => {
                const cat = categories.find((c) => c.id === tx.categoryId);
                const card = cards.find((c) => c.id === tx.cardId);
                const acc = accounts.find((a) => a.id === tx.accountId);
                return (
                  <div
                    key={tx.id}
                    className="py-3 first:pt-0 last:pb-0 space-y-2"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium truncate">{tx.description}</div>
                        {tx.notes && (
                          <div className="text-[10.5px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                            {tx.notes}
                          </div>
                        )}
                        <div className="text-[10.5px] mt-0.5 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium"
                            style={{
                              backgroundColor: `${cat?.color ?? '#8b5cf6'}22`,
                              color: cat?.color ?? '#a78bfa',
                            }}
                          >
                            {cat?.name ?? 'Geral'}
                          </span>
                          <span>·</span>
                          <span className="truncate">{card ? card.name : acc?.name ?? '—'}</span>
                          <span>·</span>
                          <span className="tabular-nums">{formatDateBR(tx.date)}</span>
                        </div>
                        {tx.tags && tx.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {tx.tags.map((tag) => (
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

                    <div className="flex items-center justify-between pt-0.5">
                      <button
                        onClick={() => toggleTransactionStatus(tx.id)}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer"
                        style={{
                          backgroundColor:
                            tx.status === 'completed' ? 'var(--income-soft)' : 'var(--warning-soft)',
                          color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                        }}
                      >
                        {tx.status === 'completed' ? 'Pago' : 'Pendente'}
                      </button>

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
                          onClick={() => deleteTransaction(tx.id)}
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

            {/* Tablet & Desktop Table with generous column gaps */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[11.5px] border-separate border-spacing-x-0">
                <thead>
                  <tr
                    className="text-left border-b"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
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
                    const cat = categories.find((c) => c.id === tx.categoryId);
                    const card = cards.find((c) => c.id === tx.cardId);
                    const acc = accounts.find((a) => a.id === tx.accountId);
                    return (
                      <tr
                        key={tx.id}
                        className="border-b last:border-none hover:bg-[var(--bg-hover)]/40 transition-colors"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-3 pr-4">
                          <div className="font-medium text-xs">{tx.description}</div>
                          {(tx.merchant || tx.notes) && (
                            <div className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                              {[tx.merchant, tx.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {tx.tags && tx.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {tx.tags.map((tag) => (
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
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-medium"
                            style={{ backgroundColor: `${cat?.color ?? '#8b5cf6'}22`, color: cat?.color ?? '#a78bfa' }}
                          >
                            {cat?.name ?? 'Geral'}
                          </span>
                          {tx.subcategory && (
                            <span className="ml-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                              {tx.subcategory}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          {tx.paymentSplits && tx.paymentSplits.length > 1 ? (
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
                          ) : card ? (
                            card.name
                          ) : (
                            acc?.name ?? '—'
                          )}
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
                          <button
                            onClick={() => toggleTransactionStatus(tx.id)}
                            className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor:
                                tx.status === 'completed' ? 'var(--income-soft)' : 'var(--warning-soft)',
                              color: tx.status === 'completed' ? 'var(--income)' : 'var(--warning)',
                            }}
                          >
                            {tx.status === 'completed' ? 'Pago' : 'Pendente'}
                          </button>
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
                            onClick={() => deleteTransaction(tx.id)}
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

      {/* Edit Transaction Modal (rendered in Portal so viewport centering works regardless of scroll/transforms) */}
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
              <h3 className="font-display text-base font-bold">Editar Movimentação</h3>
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
                  onChange={(v) => setEType(v as TransactionType)}
                  options={[
                    { value: 'expense', label: 'Despesa', colorDot: '#f87171' },
                    { value: 'income', label: 'Receita', colorDot: '#34d399' },
                    { value: 'transfer', label: 'Transferência', colorDot: '#a78bfa' },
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
                <VioraSelect
                  value={eStatus}
                  onChange={(v) => setEStatus(v as 'completed' | 'pending')}
                  options={[
                    { value: 'completed', label: 'Pago / Efetivado', colorDot: '#34d399' },
                    { value: 'pending', label: 'Pendente', colorDot: '#f59e0b' },
                  ]}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Categoria
                </label>
                <VioraSelect
                  value={eCategoryId}
                  onChange={setECategoryId}
                  options={categories
                    .filter((c) =>
                      eType === 'income' ? c.type === 'income' : eType === 'expense' ? c.type === 'expense' : true
                    )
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
                  value={eSubcategory}
                  onChange={(e) => setESubcategory(e.target.value)}
                  className="viora-input w-full px-3 py-2 text-xs"
                  placeholder="Opcional"
                />
              </div>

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
