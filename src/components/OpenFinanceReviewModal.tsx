import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, CreditCard, Landmark, Link2, Sparkles, Unlink, X } from 'lucide-react';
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

type ReviewRow = PendingOpenFinanceTx & {
  checked: boolean;
  linkToTxId?: string;
  showLinkPicker?: boolean;
};

function daysBetweenISO(a: string, b: string): number {
  const ta = new Date(`${a}T12:00:00`).getTime();
  const tb = new Date(`${b}T12:00:00`).getTime();
  return Math.abs(ta - tb) / (1000 * 60 * 60 * 24);
}

export const OpenFinanceReviewModal: React.FC = () => {
  const {
    pendingPluggyReview,
    confirmPluggyReview,
    clearPluggyReview,
    transactions,
    categories,
    cards,
    privacyMode,
  } = useFinance();

  const [rows, setRows] = useState<ReviewRow[]>([]);

  // Existing unlinked manual transactions eligible to be linked without duplicating
  const manualCandidates = useMemo(
    () =>
      transactions.filter(
        (t) =>
          (t.type === 'expense' || t.type === 'income') &&
          !(t.tags ?? []).some((tag) => tag.startsWith('pluggy:'))
      ),
    [transactions]
  );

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

  const linkedCount = rows.filter((r) => r.checked && r.linkToTxId).length;
  const newCount = rows.filter((r) => r.checked && !r.linkToTxId).length;
  const selectedCount = linkedCount + newCount;
  const allChecked = selectedCount === rows.length;

  const toggleAll = () => {
    setRows((prev) => prev.map((r) => ({ ...r, checked: !allChecked })));
  };

  const updateRow = (pluggyId: string, patch: Partial<ReviewRow>) => {
    setRows((prev) => prev.map((r) => (r.pluggyId === pluggyId ? { ...r, ...patch } : r)));
  };

  const handleConfirm = () => {
    const selected: PendingOpenFinanceTx[] = [];
    const links: Array<{
      pluggyId: string;
      existingTxId: string;
      cardId?: string;
      accountId?: string;
      paymentMethod?: PendingOpenFinanceTx['paymentMethod'];
    }> = [];

    for (const r of rows) {
      if (!r.checked) continue;
      if (r.linkToTxId) {
        links.push({
          pluggyId: r.pluggyId,
          existingTxId: r.linkToTxId,
          cardId: r.cardId,
          accountId: r.accountId,
          paymentMethod: r.paymentMethod,
        });
      } else {
        const { checked: _c, linkToTxId: _l, showLinkPicker: _p, ...tx } = r;
        selected.push(tx);
      }
    }

    const dismissedIds = rows.filter((r) => !r.checked).map((r) => r.pluggyId);
    confirmPluggyReview(selected, dismissedIds, links);
  };

  const alreadyLinkedTxIds = new Set(rows.map((r) => r.linkToTxId).filter(Boolean) as string[]);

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
          className="px-4 sm:px-6 py-3.5 sm:py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Novos lançamentos do Open Finance ({rows.length})
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Escolha a categoria ou clique em <strong>Vincular</strong> para associar a uma movimentação já cadastrada sem duplicar valores.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={clearPluggyReview}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Select-all strip */}
        <div
          className="px-4 sm:px-6 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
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
              {allChecked ? 'Desmarcar todos' : 'Selecionar todos'} ({selectedCount} de {rows.length})
            </span>
          </label>
          <span style={{ color: 'var(--text-muted)' }}>
            Itens desmarcados não voltarão a aparecer
          </span>
        </div>

        {/* Rows list */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2.5 flex-1">
          {rows.map((row) => {
            const card = row.cardId ? cards.find((c) => c.id === row.cardId) : undefined;
            const catOptions = categories
              .filter((c) => c.type === row.type)
              .map((c) => ({ value: c.id, label: c.name, colorDot: c.color }));

            // Nearby unlinked manual transactions of same type (±35 days), sorted by closest amount & date
            const matchingList = manualCandidates
              .filter(
                (t) =>
                  t.type === row.type &&
                  daysBetweenISO(t.date, row.date) <= 35 &&
                  (!alreadyLinkedTxIds.has(t.id) || row.linkToTxId === t.id)
              )
              .sort((a, b) => {
                const diffA = Math.abs(a.amount - row.amount);
                const diffB = Math.abs(b.amount - row.amount);
                if (Math.abs(diffA - diffB) > 0.05) return diffA - diffB;
                return daysBetweenISO(a.date, row.date) - daysBetweenISO(b.date, row.date);
              })
              .slice(0, 20);

            const suggestedMatch = matchingList.find(
              (t) => Math.abs(t.amount - row.amount) <= 0.1 && daysBetweenISO(t.date, row.date) <= 10
            );
            const linkedTx = row.linkToTxId
              ? transactions.find((t) => t.id === row.linkToTxId)
              : undefined;

            return (
              <div
                key={row.pluggyId}
                className="p-3 rounded-2xl border space-y-2.5 transition-opacity"
                style={{
                  backgroundColor: 'var(--bg-card-elevated)',
                  borderColor: linkedTx
                    ? 'rgba(16,185,129,0.45)'
                    : row.checked
                    ? 'var(--border-subtle)'
                    : 'transparent',
                  opacity: row.checked ? 1 : 0.5,
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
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
                        disabled={Boolean(linkedTx)}
                        onChange={(e) => updateRow(row.pluggyId, { description: e.target.value })}
                        className="viora-input w-full px-2.5 py-1 text-xs font-medium disabled:opacity-70"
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
                        {matchingList.length > 0 && !linkedTx && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(row.pluggyId, { showLinkPicker: !row.showLinkPicker })
                            }
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold hover:underline cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-muted)',
                              color: 'var(--accent-secondary)',
                            }}
                            title="Vincular a uma movimentação já cadastrada sem duplicar"
                          >
                            <Link2 size={10} /> Vincular existente
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-6 sm:pl-0">
                    {!linkedTx && (
                      <div className="flex-1 sm:flex-none sm:w-40 min-w-0">
                        <VioraSelect
                          compact
                          value={row.categoryId}
                          onChange={(v) => updateRow(row.pluggyId, { categoryId: v })}
                          options={catOptions}
                        />
                      </div>
                    )}
                    <div
                      className="text-xs font-bold tabular-nums shrink-0 text-right"
                      style={{ color: row.type === 'income' ? 'var(--income)' : 'var(--text-primary)' }}
                    >
                      {row.type === 'income' ? '+' : '−'} {formatBRL(row.amount, privacyMode)}
                    </div>
                  </div>
                </div>

                {/* Linked banner */}
                {linkedTx && (
                  <div
                    className="ml-0 sm:ml-6 px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-[11px]"
                    style={{
                      backgroundColor: 'rgba(16,185,129,0.12)',
                      color: '#10b981',
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Link2 size={13} className="shrink-0" />
                      <span className="truncate">
                        Será vinculado a <strong>{linkedTx.description}</strong> ({formatDateBR(linkedTx.date)} ·{' '}
                        {formatBRL(linkedTx.amount, privacyMode)}) — <strong>sem duplicar</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(row.pluggyId, { linkToTxId: undefined, showLinkPicker: false })
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold hover:bg-black/10 cursor-pointer shrink-0"
                    >
                      <Unlink size={11} /> Desvincular
                    </button>
                  </div>
                )}

                {/* Smart 1-click duplicate suggestion */}
                {!linkedTx && suggestedMatch && !row.showLinkPicker && (
                  <div
                    className="ml-0 sm:ml-6 px-3 py-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                    }}
                  >
                    <span className="truncate">
                      Possível duplicata: <strong>{suggestedMatch.description}</strong> ({formatDateBR(suggestedMatch.date)})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(row.pluggyId, {
                          linkToTxId: suggestedMatch.id,
                          checked: true,
                          showLinkPicker: false,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10.5px] font-semibold cursor-pointer shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--accent-secondary)',
                      }}
                    >
                      <Link2 size={11} /> Vincular sem duplicar
                    </button>
                  </div>
                )}

                {/* Manual link picker */}
                {!linkedTx && row.showLinkPicker && matchingList.length > 0 && (
                  <div className="ml-0 sm:ml-6 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <VioraSelect
                        compact
                        value=""
                        placeholder="Escolha a movimentação já cadastrada para vincular..."
                        onChange={(txId) => {
                          if (!txId) return;
                          updateRow(row.pluggyId, {
                            linkToTxId: txId,
                            checked: true,
                            showLinkPicker: false,
                          });
                        }}
                        options={matchingList.map((t) => ({
                          value: t.id,
                          label: `${t.description} · ${formatBRL(t.amount, privacyMode)} · ${formatDateBR(t.date)}`,
                        }))}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => updateRow(row.pluggyId, { showLinkPicker: false })}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className="px-4 sm:px-6 py-3.5 border-t flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0"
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
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <CheckCircle2 size={14} />
            {selectedCount === 0
              ? 'Ignorar selecionados'
              : linkedCount > 0 && newCount > 0
              ? `Confirmar (${newCount} novo(s) · ${linkedCount} vinculado(s))`
              : linkedCount > 0
              ? `Vincular sem duplicar (${linkedCount})`
              : `Confirmar e lançar (${newCount})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
