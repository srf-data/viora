import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Info,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../store/financeStore';
import { VioraDatePicker } from '../components/ui/VioraDatePicker';
import { VioraSelect } from '../components/ui/VioraSelect';
import { AssetClass } from '../types/finance';
import { formatBRL, formatCompactBRL, formatDateBR } from '../utils/formatters';
import {
  BANK_CAIXINHA_PRESETS,
  computeCdiAccruedSince,
  computeCdiMonthlyYield,
  fetchBcbOfficialRates,
} from '../utils/bcbRates';
import {
  OperationalCostsTab,
  OptionTradesTab,
  StockTradesTab,
} from '../components/TradingAndCostsTabs';

function formatShortVal(value: number, privacy = false): string {
  if (privacy) return '••';
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(1).replace('.0', '').replace('.', ',')}M`;
  if (abs >= 1_000) return `${(abs / 1_000).toFixed(1).replace('.0', '').replace('.', ',')}k`;
  return String(Math.round(abs));
}

type InvestmentTab =
  | 'consolidado'
  | AssetClass
  | 'trade_acoes'
  | 'trade_opcoes'
  | 'custos';

const CLASS_META: Record<AssetClass, { label: string; color: string; short: string }> = {
  renda_fixa: { label: 'Renda Fixa & Caixinhas CDI', color: '#8b5cf6', short: 'Renda Fixa' },
  acoes: { label: 'Ações, Stocks & ETFs', color: '#a78bfa', short: 'Ações/ETFs' },
  fiis: { label: 'FIIs & REITs', color: '#34d399', short: 'FIIs/REITs' },
  cripto: { label: 'Criptomoedas', color: '#f59e0b', short: 'Cripto' },
  imobilizado: { label: 'Imobilizado', color: '#38bdf8', short: 'Imobilizado' },
};

const TABS: Array<{ id: InvestmentTab; label: string }> = [
  { id: 'consolidado', label: 'Consolidado' },
  { id: 'renda_fixa', label: 'Renda Fixa / CDI' },
  { id: 'acoes', label: 'Ações / ETFs' },
  { id: 'fiis', label: 'FIIs / REITs' },
  { id: 'cripto', label: 'Cripto' },
  { id: 'imobilizado', label: 'Imobilizado' },
  { id: 'trade_acoes', label: 'Trade Ações' },
  { id: 'trade_opcoes', label: 'Trade Opções' },
  { id: 'custos', label: 'Custos' },
];

export const InvestmentsPage: React.FC = () => {
  const {
    accounts,
    investments,
    addInvestment,
    updateInvestmentPrice,
    addInvestmentYield,
    redeemInvestment,
    deleteInvestment,
    totalInvestmentsValue,
    totalNetWorth,
    totalAvailableBalance,
    privacyMode,
  } = useFinance();

  const [activeTab, setActiveTab] = useState<InvestmentTab>('consolidado');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add asset form
  const [fTicker, setFTicker] = useState('');
  const [fCaixinhaName, setFCaixinhaName] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const caixinhaNameRef = useRef<HTMLInputElement>(null);
  const [fClass, setFClass] = useState<AssetClass>('renda_fixa');
  const [fSector, setFSector] = useState('');
  const [fBroker, setFBroker] = useState('');
  const [fQty, setFQty] = useState('1');
  const [fAvgPrice, setFAvgPrice] = useState('');
  const [fCurPrice, setFCurPrice] = useState('');
  const [fBeta, setFBeta] = useState('1');
  const [fMonthlyInc, setFMonthlyInc] = useState('0');
  const [fCdiPct, setFCdiPct] = useState('100');
  const [fAppliedDate, setFAppliedDate] = useState('');
  const [fPrevYield, setFPrevYield] = useState('');
  const [entryInputMode, setEntryInputMode] = useState<'invested' | 'total_and_yield'>('invested');
  const [fTotalBalance, setFTotalBalance] = useState('');
  const [fYieldPortion, setFYieldPortion] = useState('');

  // Inline "+ Rendimento" state for existing assets
  const [yieldTargetId, setYieldTargetId] = useState<string | null>(null);
  const [yieldInputVal, setYieldInputVal] = useState('');

  // Redeem modal state
  const [redeemAssetId, setRedeemAssetId] = useState<string | null>(null);
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeemAccountId, setRedeemAccountId] = useState(accounts[0]?.id ?? '');

  const redeemAsset = useMemo(
    () => investments.find((a) => a.id === redeemAssetId) ?? null,
    [investments, redeemAssetId]
  );

  useEffect(() => {
    if (!redeemAssetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRedeemAssetId(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [redeemAssetId]);

  // Official BCB CDI & Selic state (fetched live from api.bcb.gov.br when available)
  const [cdiAnnual, setCdiAnnual] = useState<number>(11.15);
  const [selicAnnual, setSelicAnnual] = useState<number>(11.25);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [rateStatus, setRateStatus] = useState<'idle' | 'loading' | 'live' | 'fallback'>('idle');

  const handleFetchBcb = async () => {
    setRateStatus('loading');
    try {
      const res = await fetchBcbOfficialRates();
      setCdiAnnual(res.cdiAnnual);
      setSelicAnnual(res.selicAnnual);
      setRateDate(res.referenceDate);
      setRateStatus('live');
    } catch {
      setRateStatus('fallback');
    }
  };

  useEffect(() => {
    handleFetchBcb();
  }, []);

  const portfolioStats = useMemo(() => {
    let totalInvested = 0;
    let totalCurrent = 0;
    let monthlyPassiveEst = 0;

    const byClass: Record<AssetClass, { invested: number; current: number }> = {
      renda_fixa: { invested: 0, current: 0 },
      acoes: { invested: 0, current: 0 },
      fiis: { invested: 0, current: 0 },
      cripto: { invested: 0, current: 0 },
      imobilizado: { invested: 0, current: 0 },
    };

    for (const a of investments) {
      const inv = a.quantity * a.averagePrice;
      const cur = a.quantity * a.currentPrice;
      totalInvested += inv;
      totalCurrent += cur;
      const autoMonthly =
        a.assetClass === 'renda_fixa' && a.cdiPercent
          ? computeCdiMonthlyYield(cur, cdiAnnual, a.cdiPercent)
          : a.monthlyIncome ?? 0;
      monthlyPassiveEst += autoMonthly;
      byClass[a.assetClass].invested += inv;
      byClass[a.assetClass].current += cur;
    }

    const totalGain = totalCurrent - totalInvested;
    const totalGainPct = totalInvested > 0 ? (totalGain / totalInvested) * 100 : 0;

    const allocation = (Object.keys(byClass) as AssetClass[])
      .map((cls) => ({
        id: cls,
        name: CLASS_META[cls].short,
        fullName: CLASS_META[cls].label,
        color: CLASS_META[cls].color,
        Aportado: Math.round(byClass[cls].invested),
        Atual: Math.round(byClass[cls].current),
        pct: totalCurrent > 0 ? (byClass[cls].current / totalCurrent) * 100 : 0,
      }))
      .filter((x) => x.Atual > 0 || x.Aportado > 0);

    return { totalInvested, totalCurrent, totalGain, totalGainPct, monthlyPassiveEst, allocation };
  }, [investments, cdiAnnual]);

  const isAssetClassTab = (t: InvestmentTab): t is AssetClass =>
    t === 'renda_fixa' || t === 'acoes' || t === 'fiis' || t === 'cripto' || t === 'imobilizado';

  const currentClassAssets = useMemo(() => {
    if (!isAssetClassTab(activeTab)) return [];
    return investments.filter((a) => a.assetClass === activeTab);
  }, [investments, activeTab]);

  const handleOpenAdd = () => {
    if (isAssetClassTab(activeTab)) {
      setFClass(activeTab);
    }
    setShowAddForm((v) => !v);
  };

  // Automatic CDI yield preview when user enters appliedDate + principal in Renda Fixa
  const autoAccruedPreview = useMemo(() => {
    if (fClass !== 'renda_fixa' || !fAppliedDate) return null;
    const principal = (parseFloat(fQty.replace(',', '.')) || 1) * (parseFloat(fAvgPrice.replace(',', '.')) || 0);
    const cdiMult = parseFloat(fCdiPct.replace(',', '.')) || 0;
    if (principal <= 0 || cdiMult <= 0) return null;
    return computeCdiAccruedSince(principal, cdiAnnual, cdiMult, fAppliedDate);
  }, [fClass, fAppliedDate, fQty, fAvgPrice, fCdiPct, cdiAnnual]);

  const handleCreateAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const customCaixinha = fClass === 'renda_fixa' ? fCaixinhaName.trim() : '';
    const finalTicker = customCaixinha || fTicker.trim();
    if (!finalTicker) return;
    const qtyNum = parseFloat(fQty.replace(',', '.')) || 1;
    const cdiNum = fClass === 'renda_fixa' ? parseFloat(fCdiPct.replace(',', '.')) || undefined : undefined;

    let avg = 0;
    let cur = 0;
    let prevYieldNum = 0;

    if (entryInputMode === 'total_and_yield') {
      const totalNow = parseFloat(fTotalBalance.replace(',', '.')) || 0;
      const yieldPart = parseFloat(fYieldPortion.replace(',', '.')) || 0;
      const principalTotal = Math.max(0, totalNow - yieldPart);
      avg = Math.round((principalTotal / qtyNum) * 100) / 100;
      cur = Math.round((totalNow / qtyNum) * 100) / 100;
      prevYieldNum = yieldPart;
    } else {
      avg = parseFloat(fAvgPrice.replace(',', '.')) || 0;
      prevYieldNum = parseFloat(fPrevYield.replace(',', '.')) || 0;
      const manualCur = parseFloat(fCurPrice.replace(',', '.'));
      if (!isNaN(manualCur) && manualCur > 0) {
        cur = manualCur;
      } else if (autoAccruedPreview && autoAccruedPreview.accruedYield > 0) {
        cur = Math.round(((autoAccruedPreview.currentValue + prevYieldNum) / qtyNum) * 100) / 100;
      } else {
        cur = Math.round((avg + prevYieldNum / qtyNum) * 100) / 100;
      }
    }

    const autoInc =
      cdiNum && cdiNum > 0
        ? computeCdiMonthlyYield(qtyNum * cur, cdiAnnual, cdiNum)
        : parseFloat(fMonthlyInc.replace(',', '.')) || 0;

    const finalSector = customCaixinha
      ? (fSector.trim() || fTicker.trim() || 'Caixinha / CDI')
      : (fSector.trim() || (cdiNum ? 'Caixinha / CDI' : undefined));

    addInvestment({
      assetClass: fClass,
      ticker: finalTicker,
      sector: finalSector,
      broker: fBroker.trim() || undefined,
      quantity: qtyNum,
      averagePrice: avg,
      currentPrice: cur,
      beta: fClass === 'acoes' || fClass === 'fiis' ? parseFloat(fBeta.replace(',', '.')) || 1 : undefined,
      cdiPercent: cdiNum,
      appliedDate: fAppliedDate || undefined,
      previousYield: prevYieldNum > 0 ? prevYieldNum : undefined,
      monthlyIncome: autoInc,
    });
    setFTicker('');
    setFCaixinhaName('');
    setSelectedPresetId(null);
    setFSector('');
    setFAvgPrice('');
    setFCurPrice('');
    setFTotalBalance('');
    setFYieldPortion('');
    setFAppliedDate('');
    setFPrevYield('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Investimentos & Patrimônio</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Consolidado patrimonial, carteiras por classe, operações de trade e rateio de custos.
          </p>
        </div>

        {(activeTab === 'consolidado' || isAssetClassTab(activeTab)) && (
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Plus size={15} /> Adicionar Ativo
          </button>
        )}
      </div>

      {/* Sub-navigation Pills (keeps sidebar clean!) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer border"
              style={{
                backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-card)',
                borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: active ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Add Asset Form */}
      {showAddForm && (
        <form onSubmit={handleCreateAsset} className="viora-card p-5 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Novo ativo na carteira</h3>
            <div className="inline-flex p-0.5 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
              <button
                type="button"
                onClick={() => setEntryInputMode('invested')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: entryInputMode === 'invested' ? 'var(--bg-card)' : 'transparent',
                  color: entryInputMode === 'invested' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Por valor aportado
              </button>
              <button
                type="button"
                onClick={() => setEntryInputMode('total_and_yield')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: entryInputMode === 'total_and_yield' ? 'var(--bg-card)' : 'transparent',
                  color: entryInputMode === 'total_and_yield' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Valor total + quanto rendeu
              </button>
            </div>
          </div>

          {fClass === 'renda_fixa' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Atalhos rápidos de Caixinhas & CDBs por banco:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {BANK_CAIXINHA_PRESETS.map((preset) => {
                    const isSelected = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setSelectedPresetId(preset.id);
                          setFTicker(`${preset.productName} (${preset.defaultCdiPct}% CDI)`);
                          setFBroker(preset.bank);
                          setFSector(preset.productName);
                          setFQty('1');
                          setFCdiPct(String(preset.defaultCdiPct));
                          setTimeout(() => caixinhaNameRef.current?.focus(), 0);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer hover:border-[var(--accent-primary)]"
                        style={{
                          backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-muted)',
                          borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                          color: isSelected ? 'var(--accent-secondary)' : 'var(--text-secondary)',
                          fontWeight: isSelected ? 600 : 400,
                        }}
                      >
                        {preset.bank} · {preset.defaultCdiPct}% CDI
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className="p-3 rounded-xl border space-y-2"
                style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Nome / objetivo da caixinha <span className="font-normal" style={{ color: 'var(--text-muted)' }}>(opcional — ideal para separar várias caixinhas no mesmo banco)</span>
                  </label>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={caixinhaNameRef}
                    type="text"
                    value={fCaixinhaName}
                    onChange={(e) => setFCaixinhaName(e.target.value)}
                    placeholder="Ex: Reserva de Emergência, Viagem Europa, Carro Novo, Troca de Notebook..."
                    className="viora-input flex-1 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Reserva de Emergência', 'Viagem', 'Carro Novo', 'Casa Própria', 'Férias', 'Curto Prazo'].map(
                    (goalLabel) => {
                      const activeGoal = fCaixinhaName === goalLabel;
                      return (
                        <button
                          key={goalLabel}
                          type="button"
                          onClick={() => setFCaixinhaName(goalLabel)}
                          className="px-2 py-0.5 rounded-md text-[10.5px] border transition-colors cursor-pointer"
                          style={{
                            backgroundColor: activeGoal ? 'var(--accent-soft)' : 'var(--bg-card)',
                            borderColor: activeGoal ? 'var(--accent-primary)' : 'var(--border-subtle)',
                            color: activeGoal ? 'var(--accent-secondary)' : 'var(--text-muted)',
                          }}
                        >
                          {goalLabel}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <VioraSelect
              value={fClass}
              onChange={(v) => setFClass(v as AssetClass)}
              options={(Object.keys(CLASS_META) as AssetClass[]).map((k) => ({
                value: k,
                label: CLASS_META[k].label,
                colorDot: CLASS_META[k].color,
              }))}
            />
            <input
              required={!(fClass === 'renda_fixa' && fCaixinhaName.trim().length > 0)}
              value={fTicker}
              onChange={(e) => setFTicker(e.target.value)}
              placeholder={
                fClass === 'renda_fixa'
                  ? 'Produto (ex: Caixinha Nubank, CDB Itaú, Tesouro Selic)'
                  : 'Ativo / Ticker (ex: PETR4, HGLG11, BTC)'
              }
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              value={fSector}
              onChange={(e) => setFSector(e.target.value)}
              placeholder="Setor / Indexador"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              value={fBroker}
              onChange={(e) => setFBroker(e.target.value)}
              placeholder="Banco / Corretora"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={fQty}
              onChange={(e) => setFQty(e.target.value)}
              placeholder="Quantidade (1 p/ Caixinha ou CDB)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            {entryInputMode === 'total_and_yield' ? (
              <>
                <input
                  required
                  type="text"
                  value={fTotalBalance}
                  onChange={(e) => setFTotalBalance(e.target.value)}
                  placeholder="Valor total atual (ex: 5420,00)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={fYieldPortion}
                  onChange={(e) => setFYieldPortion(e.target.value)}
                  placeholder="Quanto disso é rendimento (ex: 420,00)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
              </>
            ) : (
              <>
                <input
                  required
                  type="text"
                  value={fAvgPrice}
                  onChange={(e) => setFAvgPrice(e.target.value)}
                  placeholder="Valor aportado / Preço médio (R$)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={fCurPrice}
                  onChange={(e) => setFCurPrice(e.target.value)}
                  placeholder="Valor atual (vazio = auto pela data)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
              </>
            )}
            {fClass === 'renda_fixa' ? (
              <input
                type="text"
                value={fCdiPct}
                onChange={(e) => setFCdiPct(e.target.value)}
                placeholder="% do CDI (ex: 100, 102, 115)"
                className="viora-input px-3 py-2 text-xs tabular-nums"
              />
            ) : (
              <input
                type="text"
                value={fMonthlyInc}
                onChange={(e) => setFMonthlyInc(e.target.value)}
                placeholder="Renda mensal est. (R$)"
                className="viora-input px-3 py-2 text-xs tabular-nums"
              />
            )}
            <div className="space-y-1">
              <label className="text-[10px] block" style={{ color: 'var(--text-muted)' }}>
                Data da aplicação (cálculo auto CDI)
              </label>
              <VioraDatePicker
                value={fAppliedDate}
                onChange={setFAppliedDate}
                placeholder="dd/mm/aaaa"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] block" style={{ color: 'var(--text-muted)' }}>
                Rendimento anterior já recebido (R$)
              </label>
              <input
                type="text"
                value={fPrevYield}
                onChange={(e) => setFPrevYield(e.target.value)}
                placeholder="Opcional (ex: 340,50)"
                className="viora-input w-full px-3 py-1.5 text-xs tabular-nums"
              />
            </div>
          </div>

          {entryInputMode === 'total_and_yield' && (parseFloat(fTotalBalance.replace(',', '.')) || 0) > 0 && (
            <div
              className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-strong)',
              }}
            >
              {(() => {
                const tot = parseFloat(fTotalBalance.replace(',', '.')) || 0;
                const yld = parseFloat(fYieldPortion.replace(',', '.')) || 0;
                const princ = Math.max(0, tot - yld);
                const pct = princ > 0 ? (yld / princ) * 100 : 0;
                return (
                  <span className="tabular-nums">
                    Aportado calculado: <strong>{formatBRL(princ, privacyMode)}</strong> • Rendimento acumulado:{' '}
                    <strong style={{ color: yld >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                      {yld >= 0 ? '+' : ''}{formatBRL(yld, privacyMode)} ({pct.toFixed(2)}%)
                    </strong>
                  </span>
                );
              })()}
            </div>
          )}

          {entryInputMode === 'invested' && autoAccruedPreview && autoAccruedPreview.accruedYield > 0 && (
            <div
              className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--income-soft)',
                borderColor: 'rgba(52, 211, 153, 0.3)',
              }}
            >
              <div>
                <span className="font-semibold" style={{ color: 'var(--income)' }}>
                  Cálculo automático desde {formatDateBR(fAppliedDate)} ({autoAccruedPreview.businessDays} dias úteis):
                </span>{' '}
                <span className="tabular-nums">
                  +{formatBRL(autoAccruedPreview.accruedYield, privacyMode)} → Valor estimado:{' '}
                  <strong>{formatBRL(autoAccruedPreview.currentValue, privacyMode)}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFCurPrice(String(autoAccruedPreview.currentValue))}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Preencher valor atual
              </button>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAddForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Salvar ativo
            </button>
          </div>
        </form>
      )}

      {/* TAB: CONSOLIDADO PATRIMONIAL */}
      {activeTab === 'consolidado' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="viora-card p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Patrimônio Total</span>
                <Layers size={15} style={{ color: 'var(--accent-secondary)' }} />
              </div>
              <div className="font-display text-xl font-bold tabular-nums">
                {formatBRL(totalNetWorth, privacyMode)}
              </div>
              <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Contas ({formatCompactBRL(totalAvailableBalance, privacyMode)}) + Carteira
              </div>
            </div>

            <div className="viora-card p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Total em Investimentos</span>
                <Wallet size={15} style={{ color: 'var(--accent-secondary)' }} />
              </div>
              <div className="font-display text-xl font-bold tabular-nums">
                {formatBRL(totalInvestmentsValue, privacyMode)}
              </div>
              <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Custo aportado: {formatBRL(portfolioStats.totalInvested, privacyMode)}
              </div>
            </div>

            <div className="viora-card p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Crescimento sem Aportes</span>
                <TrendingUp size={15} style={{ color: portfolioStats.totalGain >= 0 ? 'var(--income)' : 'var(--expense)' }} />
              </div>
              <div
                className="font-display text-xl font-bold tabular-nums"
                style={{ color: portfolioStats.totalGain >= 0 ? 'var(--income)' : 'var(--expense)' }}
              >
                {portfolioStats.totalGain >= 0 ? '+' : ''}
                {formatBRL(portfolioStats.totalGain, privacyMode)}
              </div>
              <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                Rentabilidade acumulada: {portfolioStats.totalGainPct >= 0 ? '+' : ''}
                {portfolioStats.totalGainPct.toFixed(2)}%
              </div>
            </div>

            <div className="viora-card p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Renda Passiva Estimada</span>
                <TrendingUp size={15} style={{ color: 'var(--accent-secondary)' }} />
              </div>
              <div className="font-display text-xl font-bold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
                {formatBRL(portfolioStats.monthlyPassiveEst, privacyMode)}/mês
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Proventos e rendimentos recorrentes
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Donut Allocation */}
            <div className="lg:col-span-5 viora-card p-5 space-y-4">
              <h3 className="text-sm font-semibold">Distribuição da Carteira</h3>
              {portfolioStats.allocation.length === 0 ? (
                <p className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                  Adicione ativos para visualizar a alocação patrimonial.
                </p>
              ) : (
                <>
                  <div className="h-[210px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={portfolioStats.allocation}
                          dataKey="Atual"
                          nameKey="name"
                          innerRadius={62}
                          outerRadius={86}
                          paddingAngle={3}
                          stroke="none"
                          isAnimationActive={false}
                        >
                          {portfolioStats.allocation.map((entry) => (
                            <Cell key={entry.id} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v: number) => formatBRL(v, privacyMode)}
                          contentStyle={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Total Carteira
                      </span>
                      <span className="font-display text-sm font-bold tabular-nums mt-0.5">
                        {formatCompactBRL(portfolioStats.totalCurrent, privacyMode)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {portfolioStats.allocation.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums"
                            style={{ backgroundColor: `${item.color}24`, color: item.color }}
                          >
                            {item.pct.toFixed(1)}%
                          </span>
                          <span style={{ color: 'var(--text-secondary)' }}>{item.fullName}</span>
                        </div>
                        <span className="font-semibold tabular-nums">{formatBRL(item.Atual, privacyMode)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Aportado vs Atual by Class */}
            <div className="lg:col-span-7 viora-card p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold">Aportado × Valor Atual por Classe</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Compare o capital investido com a valorização atual em cada classe de ativo.
                </p>
              </div>
              {portfolioStats.allocation.length === 0 ? (
                <p className="text-xs py-16 text-center" style={{ color: 'var(--text-muted)' }}>
                  Adicione ativos para comparar o capital aportado com a valorização atual.
                </p>
              ) : (
              <div className="h-[275px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={portfolioStats.allocation} margin={{ top: 22, right: 10, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      domain={[0, (max: number) => Math.ceil(max * 1.18)]}
                      tickFormatter={(v) => (privacyMode ? '••' : `R$ ${formatShortVal(v)}`)}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--accent-soft)' }}
                      formatter={(v: number) => formatBRL(v, privacyMode)}
                      contentStyle={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: 'var(--text-primary)',
                      }}
                      itemStyle={{ color: 'var(--text-primary)' }}
                      labelStyle={{ color: 'var(--text-secondary)', fontWeight: 600 }}
                    />
                    <Bar dataKey="Aportado" fill="#4c3b7c" radius={[6, 6, 0, 0]} maxBarSize={26} isAnimationActive={false}>
                      <LabelList
                        dataKey="Aportado"
                        position="top"
                        offset={5}
                        formatter={(v: number) => (v > 0 ? formatShortVal(v, privacyMode) : '')}
                        style={{ fill: 'var(--text-muted)', fontSize: 9.5, fontWeight: 500 }}
                      />
                    </Bar>
                    <Bar dataKey="Atual" fill="#a78bfa" radius={[6, 6, 0, 0]} maxBarSize={26} isAnimationActive={false}>
                      <LabelList
                        dataKey="Atual"
                        position="top"
                        offset={5}
                        formatter={(v: number) => (v > 0 ? formatShortVal(v, privacyMode) : '')}
                        style={{ fill: 'var(--text-primary)', fontSize: 9.5, fontWeight: 600 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: SPECIFIC ASSET CLASS (Renda Fixa, Ações, FIIs, Cripto, Imobilizado) */}
      {isAssetClassTab(activeTab) && (
        <div className="space-y-4">
          {activeTab === 'renda_fixa' ? (
            <div className="viora-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span>Taxa CDI & Selic Oficial (Banco Central do Brasil)</span>
                  {rateStatus === 'live' && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                    >
                      Ao vivo • {rateDate}
                    </span>
                  )}
                  {rateStatus === 'fallback' && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                    >
                      Modo manual (BCB indisponível)
                    </span>
                  )}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Caixinhas e CDBs indexados ao CDI recalculam o rendimento mensal automaticamente com base nesta taxa.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <label className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>CDI (% a.a.):</span>
                  <input
                    type="number"
                    step="0.05"
                    value={cdiAnnual}
                    onChange={(e) => setCdiAnnual(parseFloat(e.target.value) || 0)}
                    className="viora-input w-20 px-2 py-1 text-xs text-right tabular-nums"
                  />
                </label>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Selic: {selicAnnual.toFixed(2)}%
                </span>
                <button
                  type="button"
                  onClick={handleFetchBcb}
                  disabled={rateStatus === 'loading'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:border-[var(--accent-primary)]"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--accent-secondary)',
                  }}
                >
                  {rateStatus === 'loading' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                  Atualizar BCB
                </button>
              </div>
            </div>
          ) : (
            <div
              className="px-4 py-2.5 rounded-xl border text-[11px] flex items-center gap-2"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <Info size={14} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
              <span>
                As cotações são atualizadas manualmente direto na tabela (sem feed externo simulado). Edite o campo <strong>Cotação / Atual</strong> para recalcular sua rentabilidade na hora.
              </span>
            </div>
          )}

          <div className="viora-card p-4 sm:p-5 overflow-x-auto">
            {currentClassAssets.length === 0 ? (
              <p className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhum ativo cadastrado em <strong>{CLASS_META[activeTab].label}</strong>. Clique em{' '}
                <strong>Adicionar Ativo</strong> acima.
              </p>
            ) : (
              <table className="w-full text-[11.5px] min-w-[700px]">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <th className="pb-2.5 pr-3 font-medium">Ativo</th>
                    <th className="pb-2.5 px-2 font-medium">Setor / Corretora</th>
                    <th className="pb-2.5 px-2 text-right font-medium">Qtd</th>
                    <th className="pb-2.5 px-3 text-right font-medium">Preço Médio</th>
                    <th className="pb-2.5 px-3 text-right font-medium">Cotação / Atual</th>
                    <th className="pb-2.5 px-3 text-right font-medium">Total Atual</th>
                    <th className="pb-2.5 px-3 text-right font-medium">Valorização</th>
                    <th className="pb-2.5 pl-2 text-right font-medium">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {currentClassAssets.map((a) => {
                    const totalCost = a.quantity * a.averagePrice;
                    const totalNow = a.quantity * a.currentPrice;
                    const diff = totalNow - totalCost;
                    const diffPct = totalCost > 0 ? (diff / totalCost) * 100 : 0;

                    return (
                      <tr key={a.id} className="border-b last:border-none hover:bg-[var(--bg-hover)]/40" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3 pr-3">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span>{a.ticker}</span>
                            {a.cdiPercent && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                              >
                                {a.cdiPercent}% CDI
                              </span>
                            )}
                          </div>
                          {a.assetClass === 'renda_fixa' && a.cdiPercent && (
                            <div className="text-[10px] mt-0.5 tabular-nums flex flex-wrap items-center gap-2" style={{ color: 'var(--income)' }}>
                              <span>
                                ~{formatBRL(computeCdiMonthlyYield(totalNow, cdiAnnual, a.cdiPercent), privacyMode)}/mês ({((cdiAnnual * a.cdiPercent) / 100).toFixed(2)}% a.a.)
                              </span>
                              {a.appliedDate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const calc = computeCdiAccruedSince(totalCost, cdiAnnual, a.cdiPercent!, a.appliedDate!);
                                    if (calc.currentValue > 0 && a.quantity > 0) {
                                      updateInvestmentPrice(
                                        a.id,
                                        Math.round(((calc.currentValue + (a.previousYield ?? 0)) / a.quantity) * 100) / 100
                                      );
                                    }
                                  }}
                                  className="underline cursor-pointer"
                                  style={{ color: 'var(--accent-secondary)' }}
                                  title={`Recalcular valor atual desde ${formatDateBR(a.appliedDate)}`}
                                >
                                  Recalcular desde {formatDateBR(a.appliedDate)}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2" style={{ color: 'var(--text-secondary)' }}>
                          {a.sector || '—'} {a.broker ? `• ${a.broker}` : ''}
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums">{a.quantity}</td>
                        <td className="py-3 px-3 text-right tabular-nums">{formatBRL(a.averagePrice, privacyMode)}</td>
                        <td className="py-3 px-3 text-right">
                          <input
                            type="number"
                            step="0.01"
                            value={a.currentPrice}
                            onChange={(e) =>
                              updateInvestmentPrice(a.id, parseFloat(e.target.value) || 0)
                            }
                            className="viora-input w-24 px-2 py-1 text-xs text-right tabular-nums"
                          />
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums">
                          {formatBRL(totalNow, privacyMode)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                          <span className="font-semibold" style={{ color: diff >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                            {diff >= 0 ? '+' : ''}{diffPct.toFixed(1)}%
                          </span>
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {diff >= 0 ? '+' : ''}{formatBRL(diff, privacyMode)}
                          </div>
                        </td>
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          {yieldTargetId === a.id ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                autoFocus
                                value={yieldInputVal}
                                onChange={(e) => setYieldInputVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const val = parseFloat(yieldInputVal.replace(',', '.')) || 0;
                                    if (val !== 0) addInvestmentYield(a.id, val);
                                    setYieldInputVal('');
                                    setYieldTargetId(null);
                                  }
                                }}
                                placeholder="+R$"
                                className="viora-input w-16 px-1.5 py-0.5 text-[11px] tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const val = parseFloat(yieldInputVal.replace(',', '.')) || 0;
                                  if (val !== 0) addInvestmentYield(a.id, val);
                                  setYieldInputVal('');
                                  setYieldTargetId(null);
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-semibold text-white cursor-pointer"
                                style={{ backgroundColor: 'var(--accent-primary)' }}
                              >
                                OK
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setYieldTargetId(a.id);
                                  setYieldInputVal('');
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-medium cursor-pointer hover:opacity-90"
                                style={{
                                  backgroundColor: 'var(--income-soft)',
                                  color: 'var(--income)',
                                }}
                                title="Somar rendimento recebido neste ativo"
                              >
                                + Rend.
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRedeemAssetId(a.id);
                                  setRedeemAmount(String(Math.round(totalNow * 100) / 100));
                                  setRedeemAccountId(accounts[0]?.id ?? '');
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-medium cursor-pointer hover:opacity-90"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-secondary)',
                                }}
                                title="Resgatar valor e lançar automaticamente na conta bancária"
                              >
                                Resgatar
                              </button>
                              <button
                                onClick={() => deleteInvestment(a.id)}
                                className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                                title="Excluir cadastro (sem lançar resgate)"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TABS: TRADING & COSTS */}
      {activeTab === 'trade_acoes' && <StockTradesTab />}
      {activeTab === 'trade_opcoes' && <OptionTradesTab />}
      {activeTab === 'custos' && <OperationalCostsTab />}

      {/* Redeem Modal */}
      {redeemAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setRedeemAssetId(null)}
        >
          <div
            className="w-full max-w-md viora-card p-6 space-y-4 animate-fade-up"
            style={{ boxShadow: 'var(--shadow-modal)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="font-display text-base font-bold">Resgatar Investimento</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {redeemAsset.ticker} • Disponível:{' '}
                <strong>{formatBRL(redeemAsset.quantity * redeemAsset.currentPrice, privacyMode)}</strong>
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Valor do resgate (R$)
                </label>
                <input
                  type="text"
                  value={redeemAmount}
                  onChange={(e) => setRedeemAmount(e.target.value)}
                  className="viora-input w-full px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Conta bancária de destino
                </label>
                <VioraSelect
                  value={redeemAccountId}
                  onChange={setRedeemAccountId}
                  options={accounts.map((acc) => ({
                    value: acc.id,
                    label: acc.name,
                    colorDot: acc.color,
                  }))}
                />
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                O valor será abatido da carteira e lançado automaticamente em{' '}
                <strong>Movimentações</strong> (Receita Ativa → Resgate de Investimentos) creditando a conta escolhida.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRedeemAssetId(null)}
                className="px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const val = parseFloat(redeemAmount.replace(',', '.')) || 0;
                  if (val > 0) {
                    redeemInvestment(redeemAsset.id, val, redeemAccountId);
                    setRedeemAssetId(null);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Confirmar Resgate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
