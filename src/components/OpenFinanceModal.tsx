import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import { OpenFinanceInvestmentMode, PluggySyncResponse, PluggySyncResult } from '../types/finance';
import { VioraSelect } from './ui/VioraSelect';

interface OpenFinanceModalProps {
  open: boolean;
  onClose: () => void;
}

export const OpenFinanceModal: React.FC<OpenFinanceModalProps> = ({ open, onClose }) => {
  const { pluggyConfig, setPluggyConfig, applyPluggySync, setInvestmentSyncMode } = useFinance();
  const { getAccessToken } = useAuth();

  const [clientId, setClientId] = useState(pluggyConfig?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState(pluggyConfig?.clientSecret ?? '');
  const [showSecret, setShowSecret] = useState(false);
  const [items, setItems] = useState<Array<{ id: string; label: string }>>(() =>
    pluggyConfig?.itemIds?.length
      ? pluggyConfig.itemIds.map((it) => ({ id: it.id, label: it.label ?? '' }))
      : [{ id: '', label: 'Ex: Nubank ou Itaú' }]
  );
  const [rangeDays, setRangeDays] = useState<'30' | '90' | 'year'>('90');
  const [syncAccounts, setSyncAccounts] = useState(true);
  const [syncTransactions, setSyncTransactions] = useState(true);
  const [syncInvestments, setSyncInvestments] = useState(true);
  const [showGuide, setShowGuide] = useState(!pluggyConfig?.clientId);

  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PluggySyncResult | null>(null);
  const [itemWarnings, setItemWarnings] = useState<Array<{ itemId: string; message: string }>>([]);

  useEffect(() => {
    if (!open) return;
    setClientId(pluggyConfig?.clientId ?? '');
    setClientSecret(pluggyConfig?.clientSecret ?? '');
    setItems(
      pluggyConfig?.itemIds?.length
        ? pluggyConfig.itemIds.map((it) => ({ id: it.id, label: it.label ?? '' }))
        : [{ id: '', label: '' }]
    );
    setShowGuide(!pluggyConfig?.clientId);
    setError(null);
    setResult(null);
    setItemWarnings([]);
  }, [open, pluggyConfig]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setItemWarnings([]);

    const cleanClientId = clientId.trim();
    const cleanSecret = clientSecret.trim();
    const cleanItems = items
      .map((it) => ({ id: it.id.trim(), label: it.label.trim() || undefined }))
      .filter((it) => it.id.length > 0);

    if (!cleanClientId || !cleanSecret) {
      setError('Informe seu Client ID e Client Secret do Meu Pluggy.');
      return;
    }
    if (cleanItems.length === 0) {
      setError('Adicione pelo menos um Item ID de banco conectado em meu.pluggy.ai.');
      return;
    }

    // Persist credentials securely in user's isolated account (RLS)
    setPluggyConfig({
      clientId: cleanClientId,
      clientSecret: cleanSecret,
      itemIds: cleanItems,
      lastSyncedAt: pluggyConfig?.lastSyncedAt,
    });

    setSyncing(true);
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const now = new Date();
      const fromDate =
        rangeDays === 'year'
          ? `${now.getFullYear()}-01-01`
          : new Date(now.getTime() - Number(rangeDays) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const resp = await fetch('/api/pluggy-sync', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientId: cleanClientId,
          clientSecret: cleanSecret,
          itemIds: cleanItems.map((it) => it.id),
          fromDate,
          syncAccounts,
          syncTransactions,
          syncInvestments,
        }),
      });

      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setError(json?.error || `Falha ao sincronizar (HTTP ${resp.status}).`);
        return;
      }

      const payload = json as PluggySyncResponse;
      if (payload.errors && payload.errors.length > 0) {
        setItemWarnings(payload.errors);
      }

      const summary = applyPluggySync(payload, { sendNewTxsToReview: true });
      setResult(summary);
      // Auto-close smoothly after showing the animated synced state
      setTimeout(() => {
        onClose();
      }, 1550);
    } catch {
      setError('Não foi possível conectar ao servidor de sincronização agora. Tente novamente.');
    } finally {
      setSyncing(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="viora-card w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'var(--bg-card)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              <Landmark size={18} />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Open Finance — Meu Pluggy
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Sincronize suas contas, cartões, extratos e investimentos direto do banco (grátis)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSync} className="p-6 overflow-y-auto space-y-4">
          {/* Collapsible 3-step guide */}
          <div
            className="rounded-2xl border overflow-hidden"
            style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <span>Como conectar grátis pelo Meu Pluggy (3 passos)</span>
              {showGuide ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showGuide && (
              <div
                className="px-4 pb-3.5 pt-1 text-[11.5px] space-y-2 border-t"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <p>
                  <strong>1.</strong> Acesse{' '}
                  <a
                    href="https://meu.pluggy.ai"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold underline"
                    style={{ color: 'var(--accent-secondary)' }}
                  >
                    meu.pluggy.ai <ExternalLink size={10} />
                  </a>{' '}
                  (grátis para uso pessoal, até 5 bancos no seu CPF) e conecte Itaú, Nubank, BTG etc.
                </p>
                <p>
                  <strong>2.</strong> No menu <strong>Acesso via API (API Access)</strong>, habilite o
                  acesso, marque os bancos autorizados e copie seu <strong>Client ID</strong> e{' '}
                  <strong>Client Secret</strong>.
                </p>
                <p>
                  <strong>3.</strong> Copie o <strong>Item ID</strong> de cada banco conectado e cole
                  abaixo. Cada usuário da Viora conecta seu próprio CPF de forma isolada.
                </p>
              </div>
            )}
          </div>

          {error && (
            <div
              className="px-3.5 py-2.5 rounded-xl text-xs font-medium border"
              style={{
                backgroundColor: 'var(--expense-soft)',
                borderColor: 'rgba(244,63,94,0.28)',
                color: 'var(--expense)',
              }}
            >
              {error}
            </div>
          )}

          {result && (
            <div
              className="p-5 rounded-2xl border text-center space-y-2.5 animate-fade-up"
              style={{
                backgroundColor: 'var(--income-soft)',
                borderColor: 'rgba(52,211,153,0.35)',
              }}
            >
              <div className="relative w-12 h-12 mx-auto flex items-center justify-center">
                <span
                  className="absolute inset-0 rounded-full animate-ping opacity-30"
                  style={{ backgroundColor: 'var(--income)' }}
                />
                <span
                  className="relative w-12 h-12 rounded-full flex items-center justify-center text-white shadow-lg"
                  style={{ backgroundColor: 'var(--income)' }}
                >
                  <CheckCircle2 size={24} />
                </span>
              </div>
              <div className="font-display text-sm font-bold" style={{ color: 'var(--income)' }}>
                Bancos sincronizados com sucesso!
              </div>
              <div className="text-[11px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                Contas atualizadas: <strong>{result.addedAccounts + result.updatedAccounts}</strong> · Cartões:{' '}
                <strong>+{result.addedCards}</strong> · Investimentos: <strong>{result.syncedInvestments}</strong>
                <br />
                {result.addedTransactions > 0 ? (
                  <>
                    <strong>{result.addedTransactions} novo(s) lançamento(s)</strong> importado(s) com categoria automática — confirme quando quiser pelo sino ou Dashboard.
                  </>
                ) : (
                  <>Tudo em dia! Nenhuma movimentação nova pendente.</>
                )}
              </div>
            </div>
          )}

          {itemWarnings.length > 0 && (
            <div
              className="p-3 rounded-xl border text-[11px] space-y-1"
              style={{
                backgroundColor: 'var(--warning-soft)',
                borderColor: 'rgba(245,158,11,0.3)',
                color: 'var(--warning)',
              }}
            >
              <div className="font-semibold">Avisos em alguns bancos:</div>
              {itemWarnings.map((w) => (
                <div key={w.itemId}>
                  • <code>{w.itemId.slice(0, 12)}…</code>: {w.message}
                </div>
              ))}
            </div>
          )}

          {/* Credentials */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Client ID (Meu Pluggy)
              </label>
              <input
                type="text"
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="Ex: 8f3a1c20-..."
                className="viora-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Client Secret
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="••••••••••••"
                  className="viora-input w-full pl-3 pr-9 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>

          {/* Item IDs (Banks) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Item IDs dos bancos conectados (até 5 no Meu Pluggy)
              </label>
              {items.length < 5 && (
                <button
                  type="button"
                  onClick={() => setItems((prev) => [...prev, { id: '', label: '' }])}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-secondary)' }}
                >
                  <Plus size={12} /> Adicionar banco
                </button>
              )}
            </div>

            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={it.label}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row))
                      )
                    }
                    placeholder="Apelido (ex: Itaú)"
                    className="viora-input w-full sm:w-32 px-2.5 py-2 text-xs"
                  />
                  <div className="flex items-center gap-1.5 flex-1">
                    <input
                      type="text"
                      required
                      value={it.id}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, id: e.target.value } : row))
                        )
                      }
                      placeholder="Cole o Item ID do Meu Pluggy"
                      className="viora-input flex-1 min-w-0 px-3 py-2 text-xs font-mono"
                    />
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Sync options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Período do extrato
              </label>
              <VioraSelect
                value={rangeDays}
                onChange={(v) => setRangeDays(v as '30' | '90' | 'year')}
                options={[
                  { value: '30', label: 'Últimos 30 dias' },
                  { value: '90', label: 'Últimos 90 dias' },
                  { value: 'year', label: `Todo o ano (${new Date().getFullYear()})` },
                ]}
              />
            </div>

            <div className="space-y-1.5 pt-1 text-[11.5px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncAccounts}
                  onChange={(e) => setSyncAccounts(e.target.checked)}
                  className="accent-violet-500 rounded"
                />
                <span>Contas &amp; Cartões</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncTransactions}
                  onChange={(e) => setSyncTransactions(e.target.checked)}
                  className="accent-violet-500 rounded"
                />
                <span>Movimentações (sem duplicar)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncInvestments}
                  onChange={(e) => setSyncInvestments(e.target.checked)}
                  className="accent-violet-500 rounded"
                />
                <span>Investimentos</span>
              </label>
            </div>
          </div>

          {/* Saved per-bank investment reconciliation preferences */}
          {pluggyConfig?.investmentSyncModes &&
            Object.keys(pluggyConfig.investmentSyncModes).length > 0 && (
              <div
                className="rounded-xl p-3 border space-y-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Modo de investimentos por banco
                </div>
                <div className="space-y-2">
                  {Object.entries(pluggyConfig.investmentSyncModes).map(([bKey, mode]) => (
                    <div
                      key={bKey}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <span
                        className="text-xs font-medium capitalize"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {bKey === 'itau' ? 'Itaú' : bKey === 'btgpactual' ? 'BTG Pactual' : bKey}
                      </span>
                      <div className="w-full sm:w-64">
                        <VioraSelect
                          value={mode}
                          onChange={(v) =>
                            setInvestmentSyncMode(
                              bKey,
                              v === 'ask' ? undefined : (v as OpenFinanceInvestmentMode)
                            )
                          }
                          options={[
                            { value: 'link_caixinhas', label: 'Vincular Caixinhas (rend. auto)' },
                            { value: 'official', label: 'Open Finance oficial (100% auto)' },
                            { value: 'manual_only', label: 'Manter só manual' },
                            { value: 'keep_both', label: 'Manter ambos separados' },
                            { value: 'ask', label: 'Perguntar na próxima sincronização' },
                          ]}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          <div
            className="flex items-center gap-1.5 text-[10.5px] pt-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <ShieldCheck size={13} style={{ color: 'var(--income)' }} />
            <span>
              Suas chaves ficam salvas isoladamente apenas na sua conta (RLS + LGPD).
              {pluggyConfig?.lastSyncedAt && (
                <> Última sincronização: {new Date(pluggyConfig.lastSyncedAt).toLocaleString('pt-BR')}.</>
              )}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={syncing}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              {syncing ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Sincronizando...
                </>
              ) : (
                <>
                  <RefreshCw size={14} /> Sincronizar Bancos Agora
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
