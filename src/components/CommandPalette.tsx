import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CreditCard,
  Eye,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { NavSection } from '../types/finance';
import { formatBRL } from '../utils/formatters';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenQuickEntry: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onOpenQuickEntry,
}) => {
  const {
    setActiveNav,
    toggleTheme,
    theme,
    togglePrivacyMode,
    privacyMode,
    transactions,
  } = useFinance();

  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Ir para Dashboard', icon: <LayoutDashboard size={15} /> },
    { id: 'transactions', label: 'Ir para Movimentações', icon: <ArrowRight size={15} /> },
    { id: 'cards', label: 'Ir para Contas & Cartões', icon: <CreditCard size={15} /> },
    { id: 'planning', label: 'Ir para Controle Financeiro & Planejamento', icon: <TrendingUp size={15} /> },
    { id: 'goals', label: 'Ir para Metas & Sonhos', icon: <Target size={15} /> },
    { id: 'calendar', label: 'Ir para Calendário & Mapa de Calor', icon: <ArrowRight size={15} /> },
  ];

  const filteredTx = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return transactions
      .filter((t) => t.description.toLowerCase().includes(q) || t.merchant?.toLowerCase().includes(q))
      .slice(0, 5);
  }, [query, transactions]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg viora-card overflow-hidden animate-fade-up"
        style={{ boxShadow: 'var(--shadow-modal)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search size={17} style={{ color: 'var(--accent-secondary)' }} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar página, transação ou comando..."
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <kbd
            className="text-[10px] px-1.5 py-0.5 rounded border"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="p-2 max-h-[380px] overflow-y-auto space-y-1">
          <button
            onClick={() => {
              onClose();
              onOpenQuickEntry();
            }}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <span className="flex items-center gap-2.5">
              <Sparkles size={15} />
              Novo lançamento inteligente
            </span>
            <Plus size={14} />
          </button>

          <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Navegação & Ações
          </div>

          {navItems
            .filter((n) => n.label.toLowerCase().includes(query.toLowerCase()))
            .map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveNav(item.id);
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <span style={{ color: 'var(--text-muted)' }}>{item.icon}</span>
                {item.label}
              </button>
            ))}

          <button
            onClick={() => {
              toggleTheme();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <span style={{ color: 'var(--text-muted)' }}>
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </span>
            Alternar para tema {theme === 'dark' ? 'Claro' : 'Escuro'}
          </button>

          <button
            onClick={() => {
              togglePrivacyMode();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <span style={{ color: 'var(--text-muted)' }}>
              <Eye size={15} />
            </span>
            {privacyMode ? 'Desativar Modo Privacidade' : 'Ativar Modo Privacidade'}
          </button>

          {filteredTx.length > 0 && (
            <>
              <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Transações encontradas
              </div>
              {filteredTx.map((tx) => (
                <button
                  key={tx.id}
                  onClick={() => {
                    setActiveNav('transactions');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <span className="truncate">{tx.description}</span>
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: tx.type === 'income' ? 'var(--income)' : 'var(--expense)' }}
                  >
                    {formatBRL(tx.amount, privacyMode)}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
