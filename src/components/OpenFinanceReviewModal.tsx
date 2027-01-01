import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Landmark,
  Link2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { Transaction } from '../types/finance';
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

const TYPE_OPTIONS = [
  { value: 'expense', label: 'Despesa' },
  { value: 'income', label: 'Receita' },
  { value: 'transfer', label: 'Transferência' },
  { value: 'invoice_payment', label: 'Pag. Fatura' },
];

type DraftEdit = {
  description: string;
  categoryId: string;
  type: Transaction['type'];
  showLinkPicker?: boolean;
};

function daysBetweenISO(a: string, b: string): number {
  const ta = new Date(`${a}T12:00:00`).getTime();
  const tb = new Date(`${b}T12:00:00`).getTime();
  return Math.abs(ta - tb) / (1000 * 60 * 60 * 24);
}

export const OpenFinanceReviewModal: React.FC = () => {
  const {
    reviewModalOpen,
    setReviewModalOpen,
    unreviewedOpenFinanceTxs,
    confirmOpenFinanceTx,
    confirmAllOpenFinanceTxs,
    linkOpenFinanceTxToManual,
    dismissOpenFinanceTx,
    transactions,
    categories,
    cards,
    accounts,
    privacyMode,
  } = useFinance();

  const [drafts, setDrafts] = useState<Record<string, DraftEdit>>({});

  // Existing manual/confirmed transactions eligible to be linked without duplicating
  const manualCandidates = useMemo(
    () =>
      transactions.filter(
        (t) =>
          !t.needsReview &&
          t.source !== 'open_finance' &&
          !(t.tags ?? []).some((tag) => tag.startsWith('pluggy:'))
      ),
    [transactions]
  );

  useEffect(() => {
    if (!reviewModalOpen) return;
    setDrafts((prev) => {
      const next: Record<string, DraftEdit> = {};
      for (const tx of unreviewedOpenFinanceTxs) {
        next[tx.id] = prev[tx.id] ?? {
          description: tx.description,
          categoryId: tx.categoryId,
          type: tx.type,
        };
      }
      return next;
    });
  }, [reviewModalOpen, unreviewedOpenFinanceTxs]);

  useEffect(() => {
    if (!reviewModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReviewModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reviewModalOpen, setReviewModalOpen]);

  // Auto-close if user confirmed/dismissed the last item
  useEffect(() => {
    if (reviewModalOpen && unreviewedOpenFinanceTxs.length === 0) {
      setReviewModalOpen(false);
    }
  }, [reviewModalOpen, unreviewedOpenFinanceTxs.length, setReviewModalOpen]);

  if (!reviewModalOpen || unreviewedOpenFinanceTxs.length === 0) return null;

  const updateDraft = (txId: string, patch: Partial<DraftEdit>) => {
    setDrafts((prev) => {
      const cur = prev[txId];
      if (!cur) return prev;
      return { ...prev, [txId]: { ...cur, ...patch } };
    });
  };

  const handleConfirmSingle = (tx: Transaction) => {
    const d = drafts[tx.id];
    confirmOpenFinanceTx(
      tx.id,
      d
        ? {
            description: d.description,
            categoryId: d.categoryId,
            type: d.type,
          }
        : undefined,
      { learnRule: true }
    );
  };

  const handleConfirmAllWithEdits = () => {
    for (const tx of unreviewedOpenFinanceTxs) {
      const d = drafts[tx.id];
      if (
        d &&
        (d.description !== tx.description ||
          d.categoryId !== tx.categoryId ||
          d.type !== tx.type)
      ) {
        confirmOpenFinanceTx(
          tx.id,
          {
            description: d.description,
            categoryId: d.categoryId,
            type: d.type,
          },
          { learnRule: true }
        );
      }
    }
    confirmAllOpenFinanceTxs();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={() => setReviewModalOpen(false)}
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
                Confirmar lançamentos do Open Finance ({unreviewedOpenFinanceTxs.length})
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Estes lançamentos <strong>já aparecem</strong> no seu saldo e faturas com categoria sugerida automaticamente. Confirme ou ajuste o que precisar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setReviewModalOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Info strip */}
        <div
          className="px-4 sm:px-6 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-muted)' }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>
            Ao corrigir uma categoria, a Viora <strong>aprende</strong> para as próximas compras no mesmo local.
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            Se você fechar, eles continuam salvos no sino
          </span>
        </div>

        {/* Rows list */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2.5 flex-1">
          {unreviewedOpenFinanceTxs.map((tx) => {
            const draft = drafts[tx.id] ?? {
              description: tx.description,
              categoryId: tx.categoryId,
              type: tx.type,
            };
            const card = tx.cardId ? cards.find((c) => c.id === tx.cardId) : undefined;
            const acc = tx.accountId
              ? accounts.find((a) => a.id === tx.accountId)
              : tx.toAccountId
              ? accounts.find((a) => a.id === tx.toAccountId)
              : undefined;

            const showCategoryPicker = draft.type === 'expense' || draft.type === 'income';
            const catOptions = categories
              .filter((c) => c.type === (draft.type === 'income' ? 'income' : 'expense'))
              .map((c) => ({ value: c.id, label: c.name, colorDot: c.color }));

            // Nearby unlinked manual transactions (±30 days) for 1-click deduplication
            const matchingList = manualCandidates
              .filter((m) => daysBetweenISO(m.date, tx.date) <= 30)
              .sort((a, b) => {
                const diffA = Math.abs(a.amount - tx.amount);
                const diffB = Math.abs(b.amount - tx.amount);
                if (Math.abs(diffA - diffB) > 0.05) return diffA - diffB;
                return daysBetweenISO(a.date, tx.date) - daysBetweenISO(b.date, tx.date);
              })
              .slice(0, 15);

            const suggestedMatch = matchingList.find(
              (m) =>
                m.type === tx.type &&
                Math.abs(m.amount - tx.amount) <= 0.1 &&
                daysBetweenISO(m.date, tx.date) <= 10
            );

            return (
              <div
                key={tx.id}
                className="p-3 rounded-2xl border space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-card-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      type="text"
                      value={draft.description}
                      onChange={(e) => updateDraft(tx.id, { description: e.target.value })}
                      className="viora-input w-full px-2.5 py-1 text-xs font-medium"
                    />
                    <div
                      className="flex flex-wrap items-center gap-1.5 text-[10.5px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span className="tabular-nums font-medium">{formatDateBR(tx.date)}</span>
                      <span>·</span>
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor:
                            tx.paymentMethod === 'credit'
                              ? 'var(--accent-soft)'
                              : 'var(--bg-muted)',
                          color:
                            tx.paymentMethod === 'credit'
                              ? 'var(--accent-secondary)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {tx.paymentMethod === 'credit' ? (
                          <CreditCard size={10} />
                        ) : (
                          <Landmark size={10} />
                        )}
                        {METHOD_BADGE[tx.paymentMethod] || tx.paymentMethod}
                        {card ? ` (${card.name})` : acc ? ` (${acc.name})` : ''}
                      </span>
                      {tx.installment && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-muted)]">
                          {tx.installment.current}/{tx.installment.total}
                        </span>
                      )}
                      {matchingList.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(tx.id, { showLinkPicker: !draft.showLinkPicker })
                          }
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold hover:underline cursor-pointer"
                          style={{
                            backgroundColor: 'var(--bg-muted)',
                            color: 'var(--accent-secondary)',
                          }}
                          title="Vincular a um lançamento manual já cadastrado sem duplicar"
                        >
                          <Link2 size={10} /> Vincular manual
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="w-28 min-w-0">
                      <VioraSelect
                        compact
                        value={draft.type}
                        onChange={(v) => {
                          const nextType = v as Transaction['type'];
                          const fallbackCat =
                            nextType === 'income'
                              ? 'cat_rec_ativa'
                              : nextType === 'expense'
                              ? 'cat_diversos'
                              : 'cat_outros';
                          updateDraft(tx.id, {
                            type: nextType,
                            categoryId:
                              categories.some(
                                (c) =>
                                  c.id === draft.categoryId &&
                                  c.type === (nextType === 'income' ? 'income' : 'expense')
                              )
                                ? draft.categoryId
                                : fallbackCat,
                          });
                        }}
                        options={TYPE_OPTIONS}
                      />
                    </div>

                    {showCategoryPicker && (
                      <div className="w-36 sm:w-40 min-w-0">
                        <VioraSelect
                          compact
                          value={draft.categoryId}
                          onChange={(v) => updateDraft(tx.id, { categoryId: v })}
                          options={catOptions}
                        />
                      </div>
                    )}

                    <div
                      className="text-xs font-bold tabular-nums shrink-0 text-right min-w-[76px]"
                      style={{
                        color:
                          draft.type === 'income'
                            ? 'var(--income)'
                            : draft.type === 'expense'
                            ? 'var(--text-primary)'
                            : 'var(--accent-secondary)',
                      }}
                    >
                      {draft.type === 'income' ? '+' : draft.type === 'expense' ? '−' : ''}{' '}
                      {formatBRL(tx.amount, privacyMode)}
                    </div>

                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleConfirmSingle(tx)}
                        title="Confirmar este lançamento"
                        className="p-1.5 rounded-lg cursor-pointer transition-colors"
                        style={{
                          backgroundColor: 'var(--income-soft)',
                          color: 'var(--income)',
                        }}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => dismissOpenFinanceTx(tx.id)}
                        title="Ignorar e remover este lançamento"
                        className="p-1.5 rounded-lg hover:bg-[var(--expense-soft)] cursor-pointer transition-colors"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Smart 1-click duplicate suggestion */}
                {suggestedMatch && !draft.showLinkPicker && (
                  <div
                    className="px-3 py-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                    }}
                  >
                    <span className="truncate">
                      Possível duplicata manual: <strong>{suggestedMatch.description}</strong> (
                      {formatDateBR(suggestedMatch.date)})
                    </span>
                    <button
                      type="button"
                      onClick={() => linkOpenFinanceTxToManual(tx.id, suggestedMatch.id)}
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
                {draft.showLinkPicker && matchingList.length > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <VioraSelect
                        compact
                        value=""
                        placeholder="Escolha o lançamento manual para vincular sem duplicar..."
                        onChange={(manualTxId) => {
                          if (!manualTxId) return;
                          linkOpenFinanceTxToManual(tx.id, manualTxId);
                        }}
                        options={matchingList.map((m) => ({
                          value: m.id,
                          label: `${m.description} · ${formatBRL(m.amount, privacyMode)} · ${formatDateBR(m.date)}`,
                        }))}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => updateDraft(tx.id, { showLinkPicker: false })}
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
            onClick={() => setReviewModalOpen(false)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Revisar depois
          </button>
          <button
            type="button"
            onClick={handleConfirmAllWithEdits}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <CheckCircle2 size={14} />
            Confirmar todos ({unreviewedOpenFinanceTxs.length})
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
