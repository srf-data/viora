import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, CreditCard, Landmark, Sparkles, X } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { PendingOpenFinanceTx } from '../types/finance';
import { VioraSelect } from './ui/VioraSelect';
import { formatBRL, formatDateBR } from '../utils/formatters';

const METHOD_BADGE: Record<string, string> = {
  credit: 'Crédito',
  debit: 'Débito',
  pix: 'Pix',
  boleto: 'Boleto',
  transfer: 'Transf.',
  cash: 'Dinheiro',
};

export const OpenFinanceReviewModal: React.FC = () => {
  const {
    pendingPluggyReview,
    confirmPluggyReview,
    clearPluggyReview,
    categories,
    cards,
    privacyMode,
  } = useFinance();

  const [rows, setRows] = useState<Array<PendingOpenFinanceTx & { checked: boolean }>>([]);

  useEffect(() => {
    if (pendingPluggyReview.length > 0) {
      setRows(pendingPluggyReview.map((tx) => ({ ...tx, checked: true })));
    } else {
      setRows([]);
    }
  }, [pendingPluggyReview]);

  useEffect(() => {
    if (rows.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearPluggyReview();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rows.length, clearPluggyReview]);

  if (rows.length === 0) return null;

  const selectedCount = rows.filter((r) => r.checked).length;
  const allChecked = selectedCount === rows.length;

  const toggleAll = () => {
    setRows((prev) => prev.map((r) => ({ ...r, checked: !allChecked })));
  };

  const updateRow = (pluggyId: string, patch: Partial<PendingOpenFinanceTx & { checked: boolean }>) => {
    setRows((prev) => prev.map((r) => (r.pluggyId === pluggyId ? { ...r, ...patch } : r)));
  };

  const handleConfirm = () => {
    const selected = rows
      .filter((r) => r.checked)
      .map(({ checked: _c, ...tx }) => tx);
    const dismissedIds = rows.filter((r) => !r.checked).map((r) => r.pluggyId);
    confirmPluggyReview(selected, dismissedIds);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={clearPluggyReview}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="viora-card w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'var(--bg-card)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Novos lançamentos do Open Finance ({rows.length})
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Data, valor e forma de pagamento (Crédito/Débito/Pix) já vieram do banco. Escolha a categoria e desmarque o que já tiver lançado.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={clearPluggyReview}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Select-all strip */}
        <div
          className="px-6 py-2 border-b flex items-center justify-between text-[11px] shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-muted)' }}
        >
          <label className="flex items-center gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={toggleAll}
              className="accent-violet-500 rounded cursor-pointer"
            />
            <span>
              {allChecked ? 'Desmarcar todos' : 'Selecionar todos'} ({selectedCount} de {rows.length} selecionado(s))
            </span>
          </label>
          <span style={{ color: 'var(--text-muted)' }}>
            Itens desmarcados não voltarão a aparecer
          </span>
        </div>

        {/* Rows list */}
        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
          {rows.map((row) => {
            const card = row.cardId ? cards.find((c) => c.id === row.cardId) : undefined;
            const catOptions = categories
              .filter((c) => c.type === row.type)
              .map((c) => ({ value: c.id, label: c.name, colorDot: c.color }));

            return (
              <div
                key={row.pluggyId}
                className="p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 transition-opacity"
                style={{
                  backgroundColor: 'var(--bg-card-elevated)',
                  borderColor: row.checked ? 'var(--border-subtle)' : 'transparent',
                  opacity: row.checked ? 1 : 0.5,
                }}
              >
                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(e) => updateRow(row.pluggyId, { checked: e.target.checked })}
                    className="mt-1.5 accent-violet-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      type="text"
                      value={row.description}
                      onChange={(e) => updateRow(row.pluggyId, { description: e.target.value })}
                      className="viora-input w-full px-2.5 py-1 text-xs font-medium"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      <span className="tabular-nums font-medium">{formatDateBR(row.date)}</span>
                      <span>·</span>
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor:
                            row.paymentMethod === 'credit'
                              ? 'var(--accent-soft)'
                              : 'var(--bg-muted)',
                          color:
                            row.paymentMethod === 'credit'
                              ? 'var(--accent-secondary)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {row.paymentMethod === 'credit' ? <CreditCard size={10} /> : <Landmark size={10} />}
                        {METHOD_BADGE[row.paymentMethod] || row.paymentMethod}
                        {card ? ` (${card.name})` : ` (${row.bankName})`}
                      </span>
                      {row.installment && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-muted)]">
                          {row.installment.current}/{row.installment.total}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-6 sm:pl-0">
                  <div className="flex-1 sm:flex-none sm:w-40 min-w-0">
                    <VioraSelect
                      compact
                      value={row.categoryId}
                      onChange={(v) => updateRow(row.pluggyId, { categoryId: v })}
                      options={catOptions}
                    />
                  </div>
                  <div
                    className="text-xs font-bold tabular-nums shrink-0 text-right"
                    style={{ color: row.type === 'income' ? 'var(--income)' : 'var(--text-primary)' }}
                  >
                    {row.type === 'income' ? '+' : '−'} {formatBRL(row.amount, privacyMode)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 border-t flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={clearPluggyReview}
            className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Revisar depois
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <CheckCircle2 size={14} />
            {selectedCount > 0
              ? `Confirmar e lançar (${selectedCount})`
              : 'Ignorar selecionados'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
