import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Landmark, Loader2, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { InvestmentMovementType } from '../types/finance';
import { formatBRL, formatDateBR } from '../utils/formatters';
import { ensureBaselineMovements, getInvestmentSummary } from '../utils/investmentExcel';
import { VioraDatePicker } from './ui/VioraDatePicker';
import { VioraSelect } from './ui/VioraSelect';

const MONTH_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function formatYearMonth(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  if (isNaN(idx) || idx < 0 || idx > 11) return ym;
  return `${MONTH_PT[idx]}/${y}`;
}

function parseMoney(raw: string): number {
  const s = raw.replace(/[R$\s]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) {
    return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return parseFloat(s.replace(',', '.')) || 0;
}

interface InvestmentStatementTabProps {
  cdiAnnual?: number;
  netOfIr?: boolean;
  onChangeNetOfIr?: (next: boolean) => void;
}

export const InvestmentStatementTab: React.FC<InvestmentStatementTabProps> = ({
  cdiAnnual = 11.15,
  netOfIr = true,
  onChangeNetOfIr,
}) => {
  const {
    investments,
    privacyMode,
    updateInvestmentDetails,
    updateInvestmentMovement,
    deleteInvestmentMovement,
    deleteInvestment,
    applyCdiYieldUntilToday,
    reconcileInvestmentBalance,
  } = useFinance();

  const [recalcId, setRecalcId] = useState<string | null>(null);
  const [syncAssetId, setSyncAssetId] = useState<string | null>(null);
  const [syncBalanceInput, setSyncBalanceInput] = useState('');
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);

  // Filters for monthly/detailed statement
  const [filterAssetId, setFilterAssetId] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');

  // Inline edit state for Total table
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [hoverTip, setHoverTip] = useState<{ text: string; x: number; y: number } | null>(null);

  const showTip = (text: string, e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverTip({ text, x: rect.left + rect.width / 2, y: rect.top - 8 });
  };
  const hideTip = () => setHoverTip(null);
  const [editTicker, setEditTicker] = useState('');
  const [editBroker, setEditBroker] = useState('');
  const [editSector, setEditSector] = useState('');
  const [editAppliedDate, setEditAppliedDate] = useState('');
  const [editCdi, setEditCdi] = useState('');
  const [editInitialBalance, setEditInitialBalance] = useState('');
  const [editAdditionalIn, setEditAdditionalIn] = useState('');
  const [editTotalOut, setEditTotalOut] = useState('');
  const [editTotalYield, setEditTotalYield] = useState('');

  // Inline edit state for Detailed movement row
  const [editingMovKey, setEditingMovKey] = useState<string | null>(null);
  const [editMovType, setEditMovType] = useState<InvestmentMovementType>('aporte');
  const [editMovDate, setEditMovDate] = useState('');
  const [editMovAmount, setEditMovAmount] = useState('');
  const [editMovNote, setEditMovNote] = useState('');

  const assetSummaries = useMemo(
    () =>
      investments.map((asset) => ({
        asset,
        summary: getInvestmentSummary(asset),
      })),
    [investments]
  );

  const grandTotals = useMemo(() => {
    return assetSummaries.reduce(
      (acc, item) => ({
        initialBalance: acc.initialBalance + item.summary.initialBalance,
        additionalIn: acc.additionalIn + item.summary.additionalIn,
        totalIn: acc.totalIn + item.summary.totalIn,
        totalOut: acc.totalOut + item.summary.totalOut,
        totalYield: acc.totalYield + item.summary.totalYield,
        netInvested: acc.netInvested + item.summary.netInvested,
        currentBalance: acc.currentBalance + item.summary.currentBalance,
      }),
      { initialBalance: 0, additionalIn: 0, totalIn: 0, totalOut: 0, totalYield: 0, netInvested: 0, currentBalance: 0 }
    );
  }, [assetSummaries]);

  // Flatten all movements across investments
  const allMovements = useMemo(() => {
    const rows: Array<{
      assetId: string;
      assetTicker: string;
      assetBroker?: string;
      movId: string;
      isPersisted: boolean;
      type: InvestmentMovementType;
      amount: number;
      date: string;
      note?: string;
    }> = [];

    for (const inv of investments) {
      if (filterAssetId !== 'all' && inv.id !== filterAssetId) continue;
      const persistedIds = new Set((inv.movements ?? []).map((m) => m.id));
      const movs = ensureBaselineMovements(inv);
      for (const m of movs) {
        rows.push({
          assetId: inv.id,
          assetTicker: inv.ticker,
          assetBroker: inv.broker,
          movId: m.id,
          isPersisted: persistedIds.has(m.id),
          type: m.type,
          amount: m.amount,
          date: m.date,
          note: m.note,
        });
      }
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [investments, filterAssetId]);

  // Available months for dropdown
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of allMovements) {
      if (r.date && r.date.length >= 7) set.add(r.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allMovements]);

  // Monthly aggregated statement
  const monthlyStatement = useMemo(() => {
    const map = new Map<
      string,
      { ym: string; entradas: number; saidas: number; rendimentos: number; count: number }
    >();

    for (const r of allMovements) {
      const ym = r.date.slice(0, 7);
      const cur = map.get(ym) ?? { ym, entradas: 0, saidas: 0, rendimentos: 0, count: 0 };
      if (r.type === 'aporte') cur.entradas += r.amount;
      else if (r.type === 'resgate') cur.saidas += r.amount;
      else if (r.type === 'rendimento') cur.rendimentos += r.amount;
      cur.count += 1;
      map.set(ym, cur);
    }

    // Compute running cumulative balance in chronological order, then display newest first
    const chrono = Array.from(map.values()).sort((a, b) => a.ym.localeCompare(b.ym));
    let running = 0;
    const withBalance = chrono.map((row) => {
      const net = row.entradas - row.saidas + row.rendimentos;
      running = Math.max(0, running + net);
      return { ...row, net, cumulativeBalance: running };
    });

    return withBalance.reverse();
  }, [allMovements]);

  const filteredDetailedMovements = useMemo(() => {
    if (filterMonth === 'all') return allMovements;
    return allMovements.filter((r) => r.date.startsWith(filterMonth));
  }, [allMovements, filterMonth]);

  const startEditAsset = (assetId: string) => {
    const item = assetSummaries.find((x) => x.asset.id === assetId);
    if (!item) return;
    const earliestDate =
      item.asset.appliedDate ||
      [...ensureBaselineMovements(item.asset)].sort((a, b) => a.date.localeCompare(b.date))[0]?.date ||
      '';
    setEditingAssetId(assetId);
    setEditTicker(item.asset.ticker);
    setEditBroker(item.asset.broker ?? '');
    setEditSector(item.asset.sector ?? '');
    setEditAppliedDate(earliestDate);
    setEditCdi(item.asset.cdiPercent ? String(item.asset.cdiPercent) : '');
    setEditInitialBalance(String(item.summary.initialBalance.toFixed(2)).replace('.', ','));
    setEditAdditionalIn(String(item.summary.additionalIn.toFixed(2)).replace('.', ','));
    setEditTotalOut(String(item.summary.totalOut.toFixed(2)).replace('.', ','));
    setEditTotalYield(String(item.summary.totalYield.toFixed(2)).replace('.', ','));
  };

  const saveEditAsset = (assetId: string) => {
    updateInvestmentDetails(assetId, {
      ticker: editTicker,
      broker: editBroker,
      sector: editSector,
      appliedDate: editAppliedDate || undefined,
      cdiPercent: editCdi.trim() ? parseMoney(editCdi) : 0,
      initialBalance: parseMoney(editInitialBalance),
      additionalIn: parseMoney(editAdditionalIn),
      totalOut: parseMoney(editTotalOut),
      totalYield: parseMoney(editTotalYield),
    });
    setEditingAssetId(null);
  };

  const startEditMov = (row: (typeof allMovements)[number]) => {
    setEditingMovKey(`${row.assetId}:${row.movId}`);
    setEditMovType(row.type);
    setEditMovDate(row.date);
    setEditMovAmount(String(row.amount.toFixed(2)).replace('.', ','));
    setEditMovNote(row.note ?? '');
  };

  const saveEditMov = (assetId: string, movId: string) => {
    const val = parseMoney(editMovAmount);
    if (val <= 0) return;
    updateInvestmentMovement(assetId, movId, {
      type: editMovType,
      date: editMovDate,
      amount: val,
      note: editMovNote.trim() || undefined,
    });
    setEditingMovKey(null);
  };

  const grandGain = grandTotals.currentBalance - grandTotals.netInvested;
  const grandGainPct = grandTotals.netInvested > 0 ? (grandGain / grandTotals.netInvested) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* 1. EXTRATO TOTAL POR ATIVO (EDITÁVEL) */}
      <div className="viora-card p-4 sm:p-5 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Extrato Total por Investimento</h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Use <strong>Recalcular</strong> (CDI real dia a dia do BCB), <strong>Bater banco</strong> (para igualar ao centavo com seu app) ou <strong>Editar</strong>.
            </p>
          </div>
          {onChangeNetOfIr && (
            <div
              className="inline-flex p-0.5 rounded-xl border"
              style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => onChangeNetOfIr(true)}
                className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: netOfIr ? 'var(--bg-card)' : 'transparent',
                  color: netOfIr ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Líquido (c/ IR)
              </button>
              <button
                type="button"
                onClick={() => onChangeNetOfIr(false)}
                className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: !netOfIr ? 'var(--bg-card)' : 'transparent',
                  color: !netOfIr ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Bruto
              </button>
            </div>
          )}
        </div>

        {assetSummaries.length === 0 ? (
          <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
            Nenhum investimento cadastrado ainda.
          </p>
        ) : (
          <table className="w-full text-[11.5px] min-w-[900px]">
            <thead>
              <tr
                className="border-b text-left"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                <th className="pb-2.5 pr-3 font-medium">Ativo / Caixinha</th>
                <th className="pb-2.5 px-2 font-medium">Banco / Produto</th>
                <th className="pb-2.5 px-2 font-medium">Data Início</th>
                <th className="pb-2.5 px-2 text-right font-medium">% CDI</th>
                <th className="pb-2.5 px-2.5 text-right font-medium">Saldo Inicial</th>
                <th className="pb-2.5 px-2.5 text-right font-medium">Entradas</th>
                <th className="pb-2.5 px-2.5 text-right font-medium">Saídas</th>
                <th className="pb-2.5 px-2.5 text-right font-medium">Rendimentos</th>
                <th className="pb-2.5 px-2.5 text-right font-medium">Saldo Final</th>
                <th className="pb-2.5 px-2 text-right font-medium">Rentab.</th>
                <th className="pb-2.5 pl-2 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody>
              {assetSummaries.map(({ asset, summary }) => {
                const isEditing = editingAssetId === asset.id;
                const displayDate =
                  asset.appliedDate ||
                  [...ensureBaselineMovements(asset)].sort((a, b) => a.date.localeCompare(b.date))[0]?.date;

                return (
                  <tr
                    key={asset.id}
                    className="border-b last:border-none hover:bg-[var(--bg-hover)]/40"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td className="py-2.5 pr-3 max-w-[135px]">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTicker}
                          onChange={(e) => setEditTicker(e.target.value)}
                          className="viora-input w-full min-w-[130px] px-2 py-1 text-xs"
                          placeholder="Nome do ativo"
                        />
                      ) : (
                        <span
                          className="font-semibold block truncate cursor-default"
                          onMouseEnter={(e) => showTip(asset.ticker, e)}
                          onMouseLeave={hideTip}
                        >
                          {asset.ticker}
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-2 max-w-[140px]" style={{ color: 'var(--text-secondary)' }}>
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={editBroker}
                            onChange={(e) => setEditBroker(e.target.value)}
                            className="viora-input w-24 px-2 py-1 text-xs"
                            placeholder="Banco"
                          />
                          <input
                            type="text"
                            value={editSector}
                            onChange={(e) => setEditSector(e.target.value)}
                            className="viora-input w-24 px-2 py-1 text-xs"
                            placeholder="Produto"
                          />
                        </div>
                      ) : (
                        (() => {
                          const fullLabel = `${asset.broker || '—'}${asset.sector ? ` • ${asset.sector}` : ''}`;
                          return (
                            <span
                              className="block truncate cursor-default"
                              onMouseEnter={(e) => showTip(fullLabel, e)}
                              onMouseLeave={hideTip}
                            >
                              {fullLabel}
                            </span>
                          );
                        })()
                      )}
                    </td>

                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {isEditing ? (
                        <div className="w-32">
                          <VioraDatePicker
                            value={editAppliedDate}
                            onChange={setEditAppliedDate}
                            placeholder="dd/mm/aaaa"
                          />
                        </div>
                      ) : (
                        <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {displayDate ? formatDateBR(displayDate) : '—'}
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editCdi}
                          onChange={(e) => setEditCdi(e.target.value)}
                          className="viora-input w-16 px-2 py-1 text-xs text-right tabular-nums"
                          placeholder="100"
                        />
                      ) : asset.cdiPercent ? (
                        <span style={{ color: 'var(--accent-secondary)' }}>{asset.cdiPercent}%</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editInitialBalance}
                          onChange={(e) => setEditInitialBalance(e.target.value)}
                          className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                          title="Saldo inicial da aplicação"
                        />
                      ) : (
                        formatBRL(summary.initialBalance, privacyMode)
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-right tabular-nums">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editAdditionalIn}
                          onChange={(e) => setEditAdditionalIn(e.target.value)}
                          className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                          title="Entradas / aportes adicionais"
                        />
                      ) : (
                        formatBRL(summary.additionalIn, privacyMode)
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-right tabular-nums" style={{ color: summary.totalOut > 0 ? 'var(--expense)' : 'var(--text-muted)' }}>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTotalOut}
                          onChange={(e) => setEditTotalOut(e.target.value)}
                          className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                          title="Total de saídas / resgates"
                        />
                      ) : summary.totalOut > 0 ? (
                        `−${formatBRL(summary.totalOut, privacyMode)}`
                      ) : (
                        formatBRL(0, privacyMode)
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-right tabular-nums font-medium" style={{ color: 'var(--income)' }}>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTotalYield}
                          onChange={(e) => setEditTotalYield(e.target.value)}
                          className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                          title="Corrija aqui o valor total de rendimentos"
                        />
                      ) : (
                        `+${formatBRL(summary.totalYield, privacyMode)}`
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold">
                      {isEditing
                        ? formatBRL(
                            Math.max(
                              0,
                              parseMoney(editInitialBalance) +
                                parseMoney(editAdditionalIn) -
                                parseMoney(editTotalOut) +
                                parseMoney(editTotalYield)
                            ),
                            privacyMode
                          )
                        : formatBRL(summary.currentBalance, privacyMode)}
                    </td>

                    <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                      <span
                        className="font-semibold"
                        style={{ color: summary.gain >= 0 ? 'var(--income)' : 'var(--expense)' }}
                      >
                        {summary.gain >= 0 ? '+' : ''}
                        {summary.gainPct.toFixed(1)}%
                      </span>
                    </td>

                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => saveEditAsset(asset.id)}
                            className="px-2 py-1 rounded-lg text-[10.5px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-primary)' }}
                          >
                            <Check size={12} /> Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAssetId(null)}
                            className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : syncAssetId === asset.id ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={syncBalanceInput}
                            onChange={(e) => setSyncBalanceInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const val = parseMoney(syncBalanceInput);
                                if (val > 0) reconcileInvestmentBalance(asset.id, val);
                                setSyncAssetId(null);
                                setSyncBalanceInput('');
                              } else if (e.key === 'Escape') {
                                setSyncAssetId(null);
                              }
                            }}
                            placeholder="Saldo no banco"
                            className="viora-input w-24 px-2 py-1 text-[11px] text-right tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const val = parseMoney(syncBalanceInput);
                              if (val > 0) reconcileInvestmentBalance(asset.id, val);
                              setSyncAssetId(null);
                              setSyncBalanceInput('');
                            }}
                            className="px-2 py-1 rounded-lg text-[10.5px] font-semibold text-white cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-primary)' }}
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setSyncAssetId(null)}
                            className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {asset.assetClass === 'renda_fixa' && asset.cdiPercent && (
                            <button
                              type="button"
                              disabled={recalcId === asset.id}
                              onClick={async () => {
                                setRecalcId(asset.id);
                                try {
                                  await applyCdiYieldUntilToday(asset.id, cdiAnnual, {
                                    fromStart: true,
                                    netOfIr,
                                  });
                                } finally {
                                  setRecalcId(null);
                                }
                              }}
                              className="px-2 py-1 rounded-lg text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90 disabled:opacity-60"
                              style={{
                                backgroundColor: 'var(--income-soft)',
                                color: 'var(--income)',
                              }}
                              title={`Recalcular com CDI histórico real do BCB (${netOfIr ? 'líquido c/ IR' : 'bruto'})`}
                            >
                              {recalcId === asset.id ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <RefreshCw size={11} />
                              )}
                              Recalcular
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSyncAssetId(asset.id);
                              setSyncBalanceInput(String(summary.currentBalance.toFixed(2)).replace('.', ','));
                            }}
                            className="px-2 py-1 rounded-lg text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-secondary)',
                            }}
                            title="Digitar o saldo exato que aparece no app do banco para igualar o rendimento até o centavo"
                          >
                            <Landmark size={11} /> Bater banco
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditAsset(asset.id)}
                            className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                            style={{
                              backgroundColor: 'var(--bg-muted)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <Pencil size={11} /> Editar
                          </button>
                          {confirmDeleteAssetId === asset.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  deleteInvestment(asset.id);
                                  setConfirmDeleteAssetId(null);
                                }}
                                className="px-2 py-1 rounded-lg text-[10.5px] font-semibold text-white cursor-pointer"
                                style={{ backgroundColor: 'var(--expense)' }}
                              >
                                Remover
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAssetId(null)}
                                className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                                title="Cancelar"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAssetId(asset.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 hover:text-rose-400 transition-colors cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                              title="Remover ativo"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr
                className="border-t-2 font-semibold"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                <td className="pt-3 pr-3" colSpan={4}>
                  Total Geral ({assetSummaries.length} ativo{assetSummaries.length === 1 ? '' : 's'})
                </td>
                <td className="pt-3 px-2.5 text-right tabular-nums">
                  {formatBRL(grandTotals.initialBalance, privacyMode)}
                </td>
                <td className="pt-3 px-2.5 text-right tabular-nums">
                  {formatBRL(grandTotals.additionalIn, privacyMode)}
                </td>
                <td className="pt-3 px-2.5 text-right tabular-nums" style={{ color: 'var(--expense)' }}>
                  {grandTotals.totalOut > 0 ? `−${formatBRL(grandTotals.totalOut, privacyMode)}` : formatBRL(0, privacyMode)}
                </td>
                <td className="pt-3 px-2.5 text-right tabular-nums" style={{ color: 'var(--income)' }}>
                  +{formatBRL(grandTotals.totalYield, privacyMode)}
                </td>
                <td className="pt-3 px-2.5 text-right tabular-nums">
                  {formatBRL(grandTotals.currentBalance, privacyMode)}
                </td>
                <td
                  className="pt-3 px-2 text-right tabular-nums"
                  style={{ color: grandGain >= 0 ? 'var(--income)' : 'var(--expense)' }}
                >
                  {grandGain >= 0 ? '+' : ''}
                  {grandGainPct.toFixed(1)}%
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* 2. EXTRATO MENSAL CONSOLIDADO */}
      <div className="viora-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Extrato Mensal de Investimentos</h3>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Acompanhe mês a mês suas entradas, saídas, rendimentos e evolução acumulada.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <VioraSelect
                value={filterAssetId}
                onChange={setFilterAssetId}
                options={[
                  { value: 'all', label: 'Todos os ativos' },
                  ...investments.map((inv) => ({
                    value: inv.id,
                    label: inv.ticker,
                  })),
                ]}
              />
            </div>
            <div className="w-36">
              <VioraSelect
                value={filterMonth}
                onChange={setFilterMonth}
                options={[
                  { value: 'all', label: 'Todos os meses' },
                  ...availableMonths.map((ym) => ({
                    value: ym,
                    label: formatYearMonth(ym),
                  })),
                ]}
              />
            </div>
          </div>
        </div>

        {/* Tabela Resumo Mensal */}
        <div className="overflow-x-auto">
          {monthlyStatement.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              Nenhuma movimentação de investimento encontrada para o filtro selecionado.
            </p>
          ) : (
            <table className="w-full text-[11.5px] min-w-[620px]">
              <thead>
                <tr
                  className="border-b text-left"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  <th className="pb-2.5 pr-3 font-medium">Mês</th>
                  <th className="pb-2.5 px-2 text-right font-medium">Lançamentos</th>
                  <th className="pb-2.5 px-3 text-right font-medium">Entradas</th>
                  <th className="pb-2.5 px-3 text-right font-medium">Saídas</th>
                  <th className="pb-2.5 px-3 text-right font-medium">Rendimentos</th>
                  <th className="pb-2.5 px-3 text-right font-medium">Resultado do Mês</th>
                  <th className="pb-2.5 pl-3 text-right font-medium">Saldo Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {monthlyStatement
                  .filter((row) => filterMonth === 'all' || row.ym === filterMonth)
                  .map((row) => (
                    <tr
                      key={row.ym}
                      className="border-b last:border-none hover:bg-[var(--bg-hover)]/40 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onClick={() =>
                        setFilterMonth((prev) => (prev === row.ym ? 'all' : row.ym))
                      }
                      title="Clique para filtrar os lançamentos deste mês abaixo"
                    >
                      <td className="py-2.5 pr-3 font-semibold">{formatYearMonth(row.ym)}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {row.count}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
                        +{formatBRL(row.entradas, privacyMode)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: row.saidas > 0 ? 'var(--expense)' : 'var(--text-muted)' }}>
                        {row.saidas > 0 ? `−${formatBRL(row.saidas, privacyMode)}` : formatBRL(0, privacyMode)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium" style={{ color: 'var(--income)' }}>
                        +{formatBRL(row.rendimentos, privacyMode)}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right tabular-nums font-semibold"
                        style={{ color: row.net >= 0 ? 'var(--income)' : 'var(--expense)' }}
                      >
                        {row.net >= 0 ? '+' : ''}
                        {formatBRL(row.net, privacyMode)}
                      </td>
                      <td className="py-2.5 pl-3 text-right tabular-nums font-semibold">
                        {formatBRL(row.cumulativeBalance, privacyMode)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Lançamentos Detalhados do Extrato (com edição inline) */}
        <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold">
              Lançamentos do Extrato ({filteredDetailedMovements.length})
              {filterMonth !== 'all' && ` • ${formatYearMonth(filterMonth)}`}
            </h4>
            {filterMonth !== 'all' && (
              <button
                type="button"
                onClick={() => setFilterMonth('all')}
                className="text-[11px] underline cursor-pointer"
                style={{ color: 'var(--accent-secondary)' }}
              >
                Ver todos os meses
              </button>
            )}
          </div>

          {filteredDetailedMovements.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              Nenhum lançamento neste período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11.5px] min-w-[680px]">
                <thead>
                  <tr
                    className="border-b text-left"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    <th className="pb-2 pr-2 font-medium">Data</th>
                    <th className="pb-2 px-2 font-medium">Ativo</th>
                    <th className="pb-2 px-2 font-medium">Tipo</th>
                    <th className="pb-2 px-2 font-medium">Observação</th>
                    <th className="pb-2 px-2 text-right font-medium">Valor</th>
                    <th className="pb-2 pl-2 text-right font-medium">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDetailedMovements.map((row) => {
                    const rowKey = `${row.assetId}:${row.movId}`;
                    const isEditing = editingMovKey === rowKey;
                    const badge =
                      row.type === 'aporte'
                        ? { bg: 'var(--accent-soft)', color: 'var(--accent-secondary)', label: 'Entrada', prefix: '+' }
                        : row.type === 'resgate'
                        ? { bg: 'var(--expense-soft)', color: 'var(--expense)', label: 'Saída', prefix: '−' }
                        : { bg: 'var(--income-soft)', color: 'var(--income)', label: 'Rendimento', prefix: '+' };

                    return (
                      <tr
                        key={rowKey}
                        className="border-b last:border-none hover:bg-[var(--bg-hover)]/40"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-2 pr-2 whitespace-nowrap">
                          {isEditing ? (
                            <div className="w-32">
                              <VioraDatePicker value={editMovDate} onChange={setEditMovDate} />
                            </div>
                          ) : (
                            <span className="tabular-nums">{formatDateBR(row.date)}</span>
                          )}
                        </td>

                        <td className="py-2 px-2 font-medium">
                          {row.assetTicker}
                          {row.assetBroker && (
                            <span className="text-[10px] ml-1" style={{ color: 'var(--text-muted)' }}>
                              ({row.assetBroker})
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2">
                          {isEditing ? (
                            <div className="w-32">
                              <VioraSelect
                                value={editMovType}
                                onChange={(v) => setEditMovType(v as InvestmentMovementType)}
                                options={[
                                  { value: 'aporte', label: 'Entrada' },
                                  { value: 'resgate', label: 'Saída' },
                                  { value: 'rendimento', label: 'Rendimento' },
                                ]}
                              />
                            </div>
                          ) : (
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-semibold"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {badge.label}
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2" style={{ color: 'var(--text-secondary)' }}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editMovNote}
                              onChange={(e) => setEditMovNote(e.target.value)}
                              className="viora-input w-full min-w-[140px] px-2 py-1 text-xs"
                              placeholder="Observação"
                            />
                          ) : (
                            <span>{row.note || '—'}</span>
                          )}
                        </td>

                        <td className="py-2 px-2 text-right tabular-nums font-semibold" style={{ color: badge.color }}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editMovAmount}
                              onChange={(e) => setEditMovAmount(e.target.value)}
                              className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                            />
                          ) : (
                            `${badge.prefix}${formatBRL(row.amount, privacyMode)}`
                          )}
                        </td>

                        <td className="py-2 pl-2 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => saveEditMov(row.assetId, row.movId)}
                                className="px-2 py-1 rounded-lg text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                style={{ backgroundColor: 'var(--accent-primary)' }}
                              >
                                <Check size={11} /> Salvar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMovKey(null)}
                                className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditMov(row)}
                                className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                                title="Editar lançamento"
                              >
                                <Pencil size={12} />
                              </button>
                              {row.isPersisted && (
                                <button
                                  type="button"
                                  onClick={() => deleteInvestmentMovement(row.assetId, row.movId)}
                                  className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                                  style={{ color: 'var(--text-muted)' }}
                                  title="Excluir lançamento"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {hoverTip &&
        createPortal(
          <div
            className="fixed z-[120] pointer-events-none px-2.5 py-1.5 rounded-lg border text-[11px] font-medium shadow-xl whitespace-nowrap"
            style={{
              left: hoverTip.x,
              top: hoverTip.y,
              transform: 'translate(-50%, -100%)',
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            {hoverTip.text}
          </div>,
          document.body
        )}
    </div>
  );
};
