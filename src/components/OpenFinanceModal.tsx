import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import {
  OpenFinanceInvestmentMode,
  PluggyItemDiagnostic,
  PluggySyncResponse,
  PluggySyncResult,
} from '../types/finance';
import { VioraSelect } from './ui/VioraSelect';

interface OpenFinanceModalProps {
  open: boolean;
  onClose: () => void;
  autoStart?: boolean;
}

interface BankSyncProgressRow {
  itemId: string;
  label: string;
  state: 'queued' | 'loading' | 'success' | 'warning' | 'error';
  stepText: string;
  diagnostic?: PluggyItemDiagnostic;
  errorMessage?: string;
}

export const OpenFinanceModal: React.FC<OpenFinanceModalProps> = ({
  open,
  onClose,
  autoStart = false,
}) => {
  const { pluggyConfig, setPluggyConfig, applyPluggySync, setInvestmentSyncMode } = useFinance();
  const { getAccessToken } = useAuth();

  const [clientId, setClientId] = useState(pluggyConfig?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState(pluggyConfig?.clientSecret ?? '');
  const [showSecret, setShowSecret] = useState(false);
  const [items, setItems] = useState<Array<{ id: string; label: string }>>(() =>
    pluggyConfig?.itemIds?.length
      ? pluggyConfig.itemIds.map((it) => ({ id: it.id, label: it.label ?? '' }))
      : [{ id: '', label: 'Ex: Nubank ou BTG' }]
  );
  const [rangeDays, setRangeDays] = useState<'30' | '90' | 'year'>('90');
  const [syncAccounts, setSyncAccounts] = useState(true);
  const [syncTransactions, setSyncTransactions] = useState(true);
  const [syncInvestments, setSyncInvestments] = useState(true);
  const [showGuide, setShowGuide] = useState(!pluggyConfig?.clientId);

  const [view, setView] = useState<'form' | 'progress'>('form');
  const [syncing, setSyncing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [activePhaseText, setActivePhaseText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [bankRows, setBankRows] = useState<BankSyncProgressRow[]>([]);
  const [result, setResult] = useState<PluggySyncResult | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    const nextClientId = pluggyConfig?.clientId ?? '';
    const nextSecret = pluggyConfig?.clientSecret ?? '';
    const nextItems = pluggyConfig?.itemIds?.length
      ? pluggyConfig.itemIds.map((it) => ({ id: it.id, label: it.label ?? '' }))
      : [{ id: '', label: '' }];
    setClientId(nextClientId);
    setClientSecret(nextSecret);
    setItems(nextItems);
    setShowGuide(!nextClientId);
    setGlobalError(null);
    setResult(null);
    setBankRows([]);
    setProgressPct(0);
    setActivePhaseText('');

    if (autoStart && nextClientId && nextSecret && nextItems.some((it) => it.id.trim().length > 0)) {
      void runSync({
        clientId: nextClientId,
        clientSecret: nextSecret,
        items: nextItems,
      });
    } else {
      setView('form');
    }
  }, [open, autoStart, pluggyConfig]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !syncing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, syncing]);

  const runSync = async (override?: {
    clientId: string;
    clientSecret: string;
    items: Array<{ id: string; label: string }>;
  }) => {
    setGlobalError(null);
    setResult(null);

    const cleanClientId = (override?.clientId ?? clientId).trim();
    const cleanSecret = (override?.clientSecret ?? clientSecret).trim();
    const sourceItems = override?.items ?? items;
    const cleanItems = sourceItems
      .map((it) => ({ id: it.id.trim(), label: it.label.trim() || undefined }))
      .filter((it) => it.id.length > 0);

    if (!cleanClientId || !cleanSecret) {
      setGlobalError('Informe seu Client ID e Client Secret do Meu Pluggy.');
      return;
    }
    if (cleanItems.length === 0) {
      setGlobalError('Adicione pelo menos um Item ID de banco conectado em meu.pluggy.ai.');
      return;
    }

    // Persist credentials securely in user's isolated account (RLS)
    setPluggyConfig({
      clientId: cleanClientId,
      clientSecret: cleanSecret,
      itemIds: cleanItems,
      lastSyncedAt: pluggyConfig?.lastSyncedAt,
      dismissedPluggyIds: pluggyConfig?.dismissedPluggyIds,
      dismissedPluggyInvestmentIds: pluggyConfig?.dismissedPluggyInvestmentIds,
      investmentSyncModes: pluggyConfig?.investmentSyncModes,
      lastSyncedOpenFinanceProfit: pluggyConfig?.lastSyncedOpenFinanceProfit,
    });

    const initialRows: BankSyncProgressRow[] = cleanItems.map((it, idx) => ({
      itemId: it.id,
      label: it.label || `Banco ${idx + 1}`,
      state: 'queued',
      stepText: 'Na fila para sincronização…',
    }));

    setBankRows(initialRows);
    setView('progress');
    setSyncing(true);
    setProgressPct(8);
    setActivePhaseText('Autenticando com o Meu Pluggy…');

    const totalSummary: PluggySyncResult = {
      addedAccounts: 0,
      updatedAccounts: 0,
      addedCards: 0,
      addedTransactions: 0,
      skippedDuplicates: 0,
      syncedInvestments: 0,
    };

    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const now = new Date();
      const fromDate =
        rangeDays === 'year'
          ? `${now.getFullYear()}-01-01`
          : new Date(now.getTime() - Number(rangeDays) * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 10);

      let authFailed = false;

      for (let i = 0; i < cleanItems.length; i++) {
        const item = cleanItems[i];
        const bankLabel = item.label || `Banco ${i + 1}`;
        const basePct = Math.round(12 + (i / cleanItems.length) * 82);
        setProgressPct(basePct);
        setActivePhaseText(
          `Sincronizando ${bankLabel} (${i + 1} de ${cleanItems.length}): contas, cartões, faturas e investimentos…`
        );

        setBankRows((prev) =>
          prev.map((row, idx) =>
            idx === i
              ? {
                  ...row,
                  state: 'loading',
                  stepText: 'Consultando contas, cartões, faturas, extrato e investimentos…',
                }
              : row
          )
        );

        try {
          const resp = await fetch('/api/pluggy-sync', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              clientId: cleanClientId,
              clientSecret: cleanSecret,
              itemIds: [item.id],
              itemLabels: item.label ? { [item.id]: item.label } : {},
              fromDate,
              syncAccounts,
              syncTransactions,
              syncInvestments,
            }),
          });

          const json = await resp.json().catch(() => ({}));

          if (!resp.ok) {
            const errMsg = json?.error || `Falha ao sincronizar (HTTP ${resp.status}).`;
            if (resp.status === 401 || resp.status === 400 || resp.status === 429) {
              authFailed = true;
              setGlobalError(errMsg);
              setBankRows((prev) =>
                prev.map((row, idx) =>
                  idx >= i
                    ? {
                        ...row,
                        state: 'error',
                        stepText: 'Interrompido',
                        errorMessage: errMsg,
                      }
                    : row
                )
              );
              break;
            }
            setBankRows((prev) =>
              prev.map((row, idx) =>
                idx === i
                  ? {
                      ...row,
                      state: 'error',
                      stepText: 'Falha na comunicação',
                      errorMessage: errMsg,
                    }
                  : row
              )
            );
            continue;
          }

          const payload = json as PluggySyncResponse;
          const diag = payload.diagnostics?.[0];
          const itemErr = payload.errors?.[0];

          const isLast = i === cleanItems.length - 1;
          const bankSummary = applyPluggySync(payload, {
            sendNewTxsToReview: true,
            silentToast: !isLast,
          });

          totalSummary.addedAccounts += bankSummary.addedAccounts;
          totalSummary.updatedAccounts += bankSummary.updatedAccounts;
          totalSummary.addedCards += bankSummary.addedCards;
          totalSummary.addedTransactions += bankSummary.addedTransactions;
          totalSummary.skippedDuplicates += bankSummary.skippedDuplicates;
          totalSummary.syncedInvestments += bankSummary.syncedInvestments;

          const hasError = Boolean(itemErr) || diag?.status === 'ERROR';
          const hasWarnings = Boolean(diag?.warnings && diag.warnings.length > 0);

          setBankRows((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? {
                    ...row,
                    label:
                      diag?.bankName && diag.bankName !== 'Banco Open Finance' && diag.bankName !== 'Falha na conexão'
                        ? item.label
                          ? `${item.label} (${diag.bankName})`
                          : diag.bankName
                        : row.label,
                    state: hasError ? 'error' : hasWarnings ? 'warning' : 'success',
                    stepText: hasError
                      ? 'Falha ao sincronizar este banco'
                      : hasWarnings
                      ? 'Sincronizado com avisos'
                      : 'Sincronizado com sucesso',
                    diagnostic: diag,
                    errorMessage: itemErr?.message,
                  }
                : row
            )
          );
        } catch {
          setBankRows((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? {
                    ...row,
                    state: 'error',
                    stepText: 'Erro de rede / timeout',
                    errorMessage:
                      'Não foi possível conectar ao servidor de sincronização para este banco. Tente novamente.',
                  }
                : row
            )
          );
        }
      }

      setProgressPct(100);
      if (!authFailed) {
        setResult(totalSummary);
        setActivePhaseText('Sincronização finalizada.');
      } else {
        setActivePhaseText('Sincronização interrompida por erro de autenticação.');
      }
    } catch {
      setGlobalError('Não foi possível conectar ao servidor de sincronização agora. Tente novamente.');
      setProgressPct(100);
      setActivePhaseText('Erro inesperado na sincronização.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSync();
  };

  const hasAnyError =
    Boolean(globalError) || bankRows.some((r) => r.state === 'error');
  const hasAnyWarning = bankRows.some((r) => r.state === 'warning');
  const allSucceededClean =
    !syncing && !hasAnyError && !hasAnyWarning && bankRows.length > 0;

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={() => {
        if (!syncing) onClose();
      }}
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
                {view === 'progress'
                  ? syncing
                    ? 'Acompanhe o carregamento em tempo real de cada banco'
                    : 'Resumo e diagnóstico da sincronização por instituição'
                  : 'Sincronize suas contas, cartões, extratos e investimentos direto do banco (grátis)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            style={{ color: 'var(--text-muted)' }}
            title={syncing ? 'Aguarde a sincronização terminar' : 'Fechar'}
          >
            <X size={16} />
          </button>
        </div>

        {/* PROGRESS & DIAGNOSTIC VIEW */}
        {view === 'progress' ? (
          <div className="p-6 overflow-y-auto space-y-4">
            {/* Top Status Hero */}
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: syncing
                  ? 'var(--accent-soft)'
                  : hasAnyError
                  ? 'var(--expense-soft)'
                  : hasAnyWarning
                  ? 'var(--warning-soft)'
                  : 'var(--income-soft)',
                borderColor: syncing
                  ? 'var(--border-strong)'
                  : hasAnyError
                  ? 'rgba(244,63,94,0.32)'
                  : hasAnyWarning
                  ? 'rgba(245,158,11,0.35)'
                  : 'rgba(52,211,153,0.35)',
              }}
            >
              <div className="flex items-center gap-3">
                <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                  {syncing ? (
                    <>
                      <span
                        className="absolute inset-0 rounded-full animate-ping opacity-25"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                      <span
                        className="relative w-10 h-10 rounded-full flex items-center justify-center text-white"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      >
                        <Loader2 size={20} className="animate-spin" />
                      </span>
                    </>
                  ) : hasAnyError ? (
                    <span
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: 'var(--expense)' }}
                    >
                      <XCircle size={20} />
                    </span>
                  ) : hasAnyWarning ? (
                    <span
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: 'var(--warning)' }}
                    >
                      <AlertTriangle size={20} />
                    </span>
                  ) : (
                    <span
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: 'var(--income)' }}
                    >
                      <CheckCircle2 size={20} />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div
                    className="font-display text-sm font-bold"
                    style={{
                      color: syncing
                        ? 'var(--text-primary)'
                        : hasAnyError
                        ? 'var(--expense)'
                        : hasAnyWarning
                        ? 'var(--warning)'
                        : 'var(--income)',
                    }}
                  >
                    {syncing
                      ? 'Sincronizando com o Open Finance…'
                      : hasAnyError
                      ? 'Sincronização concluída com falhas'
                      : hasAnyWarning
                      ? 'Sincronizado com avisos importantes'
                      : 'Bancos sincronizados com sucesso!'}
                  </div>
                  <p className="text-[11.5px] leading-snug mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {globalError || activePhaseText}
                  </p>
                </div>

                <span
                  className="text-xs font-bold tabular-nums shrink-0"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {progressPct}%
                </span>
              </div>

              {/* Animated progress bar */}
              <div
                className="w-full h-2 rounded-full overflow-hidden"
                style={{ backgroundColor: 'rgba(0,0,0,0.16)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: syncing
                      ? 'var(--accent-primary)'
                      : hasAnyError
                      ? 'var(--expense)'
                      : hasAnyWarning
                      ? 'var(--warning)'
                      : 'var(--income)',
                  }}
                />
              </div>
            </div>

            {/* Per-bank live cards */}
            <div className="space-y-2.5">
              {bankRows.map((row) => {
                const diag = row.diagnostic;
                return (
                  <div
                    key={row.itemId}
                    className="rounded-2xl border p-3.5 space-y-2.5 transition-all"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor:
                        row.state === 'error'
                          ? 'rgba(244,63,94,0.35)'
                          : row.state === 'warning'
                          ? 'rgba(245,158,11,0.35)'
                          : row.state === 'loading'
                          ? 'var(--accent-primary)'
                          : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {row.state === 'loading' && (
                          <Loader2
                            size={16}
                            className="animate-spin shrink-0"
                            style={{ color: 'var(--accent-secondary)' }}
                          />
                        )}
                        {row.state === 'queued' && (
                          <span
                            className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
                            style={{ borderColor: 'var(--border-strong)' }}
                          />
                        )}
                        {row.state === 'success' && (
                          <CheckCircle2
                            size={16}
                            className="shrink-0"
                            style={{ color: 'var(--income)' }}
                          />
                        )}
                        {row.state === 'warning' && (
                          <AlertTriangle
                            size={16}
                            className="shrink-0"
                            style={{ color: 'var(--warning)' }}
                          />
                        )}
                        {row.state === 'error' && (
                          <XCircle
                            size={16}
                            className="shrink-0"
                            style={{ color: 'var(--expense)' }}
                          />
                        )}
                        <div className="min-w-0">
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {row.label}
                          </div>
                          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            {row.stepText}
                          </div>
                        </div>
                      </div>

                      {diag?.status && (
                        <span
                          className="text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              diag.status === 'UPDATED'
                                ? 'var(--income-soft)'
                                : diag.status === 'ERROR' || diag.status === 'LOGIN_ERROR'
                                ? 'var(--expense-soft)'
                                : 'var(--warning-soft)',
                            color:
                              diag.status === 'UPDATED'
                                ? 'var(--income)'
                                : diag.status === 'ERROR' || diag.status === 'LOGIN_ERROR'
                                ? 'var(--expense)'
                                : 'var(--warning)',
                          }}
                        >
                          {diag.executionStatus && diag.executionStatus !== 'SUCCESS'
                            ? `${diag.status} · ${diag.executionStatus}`
                            : diag.status}
                        </span>
                      )}
                    </div>

                    {/* Counters returned by Pluggy for this bank */}
                    {diag && row.state !== 'error' && (
                      <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                        <div
                          className="rounded-xl px-2.5 py-1.5 text-center border"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            <Wallet size={10} /> Contas
                          </div>
                          <div className="text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                            {diag.accountsCount}
                          </div>
                        </div>
                        <div
                          className="rounded-xl px-2.5 py-1.5 text-center border"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: diag.cardsCount === 0 && syncAccounts ? 'rgba(245,158,11,0.35)' : 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            <CreditCard size={10} /> Cartões
                          </div>
                          <div
                            className="text-xs font-bold tabular-nums mt-0.5"
                            style={{ color: diag.cardsCount > 0 ? 'var(--text-primary)' : 'var(--warning)' }}
                          >
                            {diag.cardsCount}
                            {diag.billsCount > 0 ? (
                              <span className="text-[9.5px] font-normal ml-0.5" style={{ color: 'var(--text-muted)' }}>
                                ({diag.billsCount} fat.)
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div
                          className="rounded-xl px-2.5 py-1.5 text-center border"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            Lançam.
                          </div>
                          <div className="text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                            {diag.transactionsCount}
                          </div>
                        </div>
                        <div
                          className="rounded-xl px-2.5 py-1.5 text-center border"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: diag.investmentsCount === 0 && syncInvestments ? 'rgba(245,158,11,0.35)' : 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-center gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            <TrendingUp size={10} /> Invest.
                          </div>
                          <div
                            className="text-xs font-bold tabular-nums mt-0.5"
                            style={{ color: diag.investmentsCount > 0 ? 'var(--text-primary)' : 'var(--warning)' }}
                          >
                            {diag.investmentsCount}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Error or Warnings for this bank */}
                    {row.errorMessage && (
                      <div
                        className="px-3 py-2 rounded-xl text-[11px] leading-snug border"
                        style={{
                          backgroundColor: 'var(--expense-soft)',
                          borderColor: 'rgba(244,63,94,0.28)',
                          color: 'var(--expense)',
                        }}
                      >
                        {row.errorMessage}
                      </div>
                    )}

                    {diag?.warnings && diag.warnings.length > 0 && (
                      <div
                        className="px-3 py-2 rounded-xl text-[11px] leading-snug space-y-1 border"
                        style={{
                          backgroundColor: 'var(--warning-soft)',
                          borderColor: 'rgba(245,158,11,0.3)',
                          color: 'var(--warning)',
                        }}
                      >
                        {diag.warnings.map((w, wIdx) => (
                          <div key={wIdx}>• {w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Consolidated summary when done */}
            {!syncing && result && (
              <div
                className="rounded-2xl border p-3.5 text-[11.5px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-muted)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                  Resumo aplicado na sua conta Viora
                </div>
                Contas: <strong>{result.addedAccounts + result.updatedAccounts}</strong> · Cartões novos:{' '}
                <strong>+{result.addedCards}</strong> · Investimentos sincronizados:{' '}
                <strong>{result.syncedInvestments}</strong> · Novos lançamentos:{' '}
                <strong>+{result.addedTransactions}</strong>
                {result.skippedDuplicates > 0 && (
                  <> ({result.skippedDuplicates} já existentes ignorados)</>
                )}
                {result.addedTransactions > 0 && (
                  <div className="mt-1" style={{ color: 'var(--accent-secondary)' }}>
                    Novas movimentações já entraram categorizadas — confirme quando quiser pelo sino ou Dashboard.
                  </div>
                )}
              </div>
            )}

            {/* Footer actions */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                disabled={syncing}
                onClick={() => setView('form')}
                className="px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-muted)] cursor-pointer disabled:opacity-40"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ArrowLeft size={13} /> Editar chaves / bancos
              </button>

              <div className="flex items-center gap-2">
                {!syncing && (hasAnyError || hasAnyWarning) && (
                  <button
                    type="button"
                    onClick={() => void runSync()}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-muted)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RefreshCw size={13} /> Tentar novamente
                  </button>
                )}
                <button
                  type="button"
                  disabled={syncing}
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  style={{
                    backgroundColor: allSucceededClean
                      ? 'var(--income)'
                      : 'var(--accent-primary)',
                  }}
                >
                  {syncing ? 'Aguarde…' : 'Concluir'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* CONFIGURATION FORM VIEW */
          <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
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
                    (grátis para uso pessoal, até 5 bancos no seu CPF) e conecte Itaú, Nubank, BTG etc.,
                    autorizando <strong>Contas, Cartões e Investimentos</strong>.
                  </p>
                  <p>
                    <strong>2.</strong> No menu <strong>Acesso via API (API Access)</strong>, habilite o
                    acesso, marque os bancos autorizados e copie seu <strong>Client ID</strong> e{' '}
                    <strong>Client Secret</strong>.
                  </p>
                  <p>
                    <strong>3.</strong> Copie o <strong>Item ID</strong> de cada banco conectado e cole
                    abaixo. No BTG, se tiver conta e corretora separadas, adicione ambos os Item IDs.
                  </p>
                </div>
              )}
            </div>

            {globalError && (
              <div
                className="px-3.5 py-2.5 rounded-xl text-xs font-medium border flex items-start gap-2"
                style={{
                  backgroundColor: 'var(--expense-soft)',
                  borderColor: 'rgba(244,63,94,0.28)',
                  color: 'var(--expense)',
                }}
              >
                <XCircle size={15} className="shrink-0 mt-0.5" />
                <span>{globalError}</span>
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
                      placeholder="Apelido (ex: Nubank)"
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
            <div
              className="flex items-center justify-end gap-2 pt-2 border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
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
                <RefreshCw size={14} /> Sincronizar Bancos Agora
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
