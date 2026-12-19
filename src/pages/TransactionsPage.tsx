import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Copy, Plus, Search, Trash2 } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { VioraSelect } from '../components/ui/VioraSelect';
import { formatBRL, formatDateBR } from '../utils/formatters';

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
    toggleTransactionStatus,
    duplicateTransaction,
    deleteTransaction,
  } = useFinance();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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
  }, [transactions, categories, search, typeFilter, catFilter, sortKey, sortDir]);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Movimentações</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Histórico completo de receitas, despesas, transferências e parcelas.
          </p>
        </div>

        <div className="flex items-center gap-2">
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
          className="min-w-[170px]"
          options={[
            { value: 'all', label: 'Todas as categorias' },
            ...categories.map((c) => ({ value: c.id, label: c.name, colorDot: c.color })),
          ]}
        />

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
                          {card ? card.name : acc?.name ?? '—'}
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
    </div>
  );
};
