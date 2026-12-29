import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Layers,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { OpenFinanceInvestmentMode } from '../types/finance';
import { formatBRL } from '../utils/formatters';

interface ModeOption {
  id: OpenFinanceInvestmentMode;
  title: string;
  badge?: string;
  description: string;
  icon: React.ReactNode;
}

const MODE_OPTIONS: ModeOption[] = [
  {
    id: 'link_caixinhas',
    title: 'Vincular Caixinhas ao rendimento automático',
    badge: 'Recomendado',
    description:
      'Mantém os nomes e metas das suas Caixinhas manuais, sem criar CDB duplicado, e distribui automaticamente o rendimento real diário do Open Finance entre elas.',
    icon: <Link2 size={16} />,
  },
  {
    id: 'official',
    title: 'Usar Open Finance como fonte oficial',
    description:
      'Substitui os investimentos manuais deste banco pelo saldo consolidado oficial vindo do Open Finance (100% automático).',
    icon: <RefreshCw size={16} />,
  },
  {
    id: 'manual_only',
    title: 'Manter investimentos manuais neste banco',
    description:
      'Conta corrente e cartão continuam sincronizando no Open Finance normalmente, mas os investimentos deste banco ficam sob seu controle manual.',
    icon: <Sliders size={16} />,
  },
  {
    id: 'keep_both',
    title: 'Manter ambos (são investimentos diferentes)',
    description:
      'Soma os investimentos manuais e os do Open Finance separadamente — ideal se forem aplicações distintas.',
    icon: <Layers size={16} />,
  },
];

export const OpenFinanceInvestmentConflictModal: React.FC = () => {
  const {
    pendingInvestmentConflicts,
    resolveInvestmentConflict,
    clearInvestmentConflicts,
    privacyMode,
  } = useFinance();

  const current = pendingInvestmentConflicts[0];
  const [selectedMode, setSelectedMode] = useState<OpenFinanceInvestmentMode>('link_caixinhas');

  useEffect(() => {
    if (!current) return;
    setSelectedMode('link_caixinhas');
  }, [current?.brokerKey]);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearInvestmentConflicts();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, clearInvestmentConflicts]);

  if (!current) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[97] flex items-center justify-center p-2.5 sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
      onClick={clearInvestmentConflicts}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 sm:py-4 border-b flex items-start justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-secondary)',
                }}
              >
                <ShieldCheck size={11} /> Conciliação Open Finance
              </span>
              {pendingInvestmentConflicts.length > 1 && (
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  1 de {pendingInvestmentConflicts.length} bancos
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-display font-bold mt-1.5" style={{ color: 'var(--text-primary)' }}>
              Investimentos em {current.brokerLabel}
            </h3>
            <p className="text-[11px] sm:text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Você já tem investimentos manuais neste banco. Escolha como a Viora deve sincronizar sem duplicar valores:
            </p>
          </div>
          <button
            type="button"
            onClick={clearInvestmentConflicts}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Comparison Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              className="rounded-xl p-3 border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Cadastrados manualmente ({current.manualInvestments.length})
              </div>
              <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {formatBRL(current.manualTotal, privacyMode)}
              </div>
              <div className="text-[11px] mt-1 truncate" style={{ color: 'var(--text-secondary)' }}>
                {current.manualInvestments.map((m) => m.ticker).join(' • ')}
              </div>
            </div>

            <div
              className="rounded-xl p-3 border"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-accent)',
              }}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--accent-secondary)' }}>
                Encontrado no Open Finance
              </div>
              <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {formatBRL(current.openFinanceTotal, privacyMode)}
              </div>
              <div className="text-[11px] mt-1 truncate" style={{ color: 'var(--text-secondary)' }}>
                {current.openFinanceInvestments
                  .map((i) =>
                    i.trancheCount && i.trancheCount > 1
                      ? `${i.name} (${i.trancheCount} aplic.)`
                      : i.name
                  )
                  .join(' • ')}
              </div>
            </div>
          </div>

          {/* 4 Strategy Cards */}
          <div className="space-y-2">
            {MODE_OPTIONS.map((opt) => {
              const active = selectedMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedMode(opt.id)}
                  className="w-full text-left rounded-xl p-3 border transition-all cursor-pointer flex items-start gap-3"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    style={{
                      backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-muted)',
                      color: active ? '#ffffff' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {opt.title}
                      </span>
                      {opt.badge && (
                        <span
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'rgba(16,185,129,0.16)',
                            color: '#10b981',
                          }}
                        >
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {opt.description}
                    </p>
                  </div>
                  <div
                    className="w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 mt-1"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-strong)',
                    }}
                  >
                    {active && (
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Você pode alterar essa preferência a qualquer momento em <strong>Contas & Cartões → Open Finance</strong>.
          </p>
        </div>

        {/* Footer */}
        <div
          className="px-4 sm:px-5 py-3 border-t flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <button
            type="button"
            onClick={clearInvestmentConflicts}
            className="viora-btn-ghost px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            Decidir depois
          </button>
          <button
            type="button"
            onClick={() => resolveInvestmentConflict(current.brokerKey, selectedMode)}
            className="viora-btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 size={14} /> Confirmar escolha
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
