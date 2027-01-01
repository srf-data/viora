import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Landmark,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Wallet,
  X,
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
import { AssetClass, InvestmentAsset, InvestmentMovement, InvestmentMovementType } from '../types/finance';
import { formatBRL, formatCompactBRL, formatDateBR, generateId } from '../utils/formatters';
import {
  ensureBaselineMovements,
  exportInvestmentsToExcel,
  getInvestmentSummary,
  importInvestmentsFromExcel,
  recalculateAssetFromMovements,
} from '../utils/investmentExcel';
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
import { InvestmentStatementTab } from '../components/InvestmentStatementTab';

function parseBRLInput(raw: string): number {
  const c = raw.replace(/[R$\s%]/g, '').trim();
  if (!c) return 0;
  if (c.includes(',') && c.includes('.')) {
    return parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return parseFloat(c.replace(',', '.')) || 0;
}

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
  | 'extrato'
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
  { id: 'extrato', label: 'Extrato' },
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
    goals,
    investments,
    pluggyConfig,
    setOpenFinanceModalOpen,
    addInvestment,
    updateInvestmentPrice,
    addInvestmentMovement,
    deleteInvestmentMovement,
    applyCdiYieldUntilToday,
    reconcileInvestmentBalance,
    importInvestmentsBatch,
    deleteInvestment,
    totalInvestmentsValue,
    totalNetWorth,
    totalAvailableBalance,
    privacyMode,
  } = useFinance();

  const [activeTab, setActiveTabState] = useState<InvestmentTab>(() => {
    const saved = localStorage.getItem('viora_investments_tab_v1');
    return saved && TABS.some((t) => t.id === saved) ? (saved as InvestmentTab) : 'consolidado';
  });
  const setActiveTab = (tab: InvestmentTab) => {
    setActiveTabState(tab);
    localStorage.setItem('viora_investments_tab_v1', tab);
  };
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
  const [entryInputMode, setEntryInputMode] = useState<'invested' | 'total_and_yield' | 'ledger'>('invested');
  const [fTotalBalance, setFTotalBalance] = useState('');
  const [fYieldPortion, setFYieldPortion] = useState('');
  const [fInitBalance, setFInitBalance] = useState('');
  const [fInitEntries, setFInitEntries] = useState('');
  const [fInitExits, setFInitExits] = useState('');
  const [fInitYield, setFInitYield] = useState('');

  // Movements modal state (Entradas, Saídas, Rendimentos)
  const [movAssetId, setMovAssetId] = useState<string | null>(null);
  const [movType, setMovType] = useState<InvestmentMovementType>('aporte');
  const [movAmount, setMovAmount] = useState('');
  const [movDate, setMovDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [movNote, setMovNote] = useState('');
  const [movSyncAccount, setMovSyncAccount] = useState(false);
  const [movAccountId, setMovAccountId] = useState(accounts[0]?.id ?? '');

  // Excel import ref & feedback
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [excelError, setExcelError] = useState<string | null>(null);

  // Confirm delete asset modal (replaces native window.confirm)
  const [deletingAsset, setDeletingAsset] = useState<InvestmentAsset | null>(null);

  // Sub-tabs horizontal scroll corner arrows (zero ugly scrollbar)
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false);

  const updateTabScrollArrows = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setCanScrollTabsLeft(el.scrollLeft > 4);
    setCanScrollTabsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateTabScrollArrows();
    const onResize = () => updateTabScrollArrows();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const scrollTabsBy = (dir: -1 | 1) => {
    tabsScrollRef.current?.scrollBy({ left: dir * 180, behavior: 'smooth' });
  };

  const movAsset = useMemo(
    () => investments.find((a) => a.id === movAssetId) ?? null,
    [investments, movAssetId]
  );

  useEffect(() => {
    if (!movAssetId && !deletingAsset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMovAssetId(null);
        setDeletingAsset(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [movAssetId, deletingAsset]);

  const handleImportInvestmentsExcel = async (file: File) => {
    setExcelError(null);
    try {
      const parsed = await importInvestmentsFromExcel(file);
      if (parsed.length === 0) {
        setExcelError(
          'Nenhum investimento encontrado na planilha. Use uma planilha exportada do Viora ou com colunas Ativo, Entradas/Saídas/Rendimentos (ou Tipo e Valor).'
        );
        return;
      }
      importInvestmentsBatch(parsed);
    } catch {
      setExcelError('Não foi possível ler este arquivo Excel. Verifique se é um .xlsx ou .csv válido.');
    }
  };

  // Official BCB CDI & Selic state (fetched live from api.bcb.gov.br when available)
  const [cdiAnnual, setCdiAnnual] = useState<number>(11.15);
  const [selicAnnual, setSelicAnnual] = useState<number>(11.25);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [rateStatus, setRateStatus] = useState<'idle' | 'loading' | 'live' | 'fallback'>('idle');
  const [netOfIr, setNetOfIr] = useState<boolean>(true);
  const [cdiCalcLoading, setCdiCalcLoading] = useState<boolean>(false);
  const [bankSyncInput, setBankSyncInput] = useState<string>('');

  const handleRunCdiCalc = async (targetId: string | 'all', fromStart = false) => {
    setCdiCalcLoading(true);
    try {
      await applyCdiYieldUntilToday(targetId, cdiAnnual, { fromStart, netOfIr });
    } finally {
      setCdiCalcLoading(false);
    }
  };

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
    const principal = (parseBRLInput(fQty) || 1) * parseBRLInput(fAvgPrice);
    const cdiMult = parseBRLInput(fCdiPct);
    if (principal <= 0 || cdiMult <= 0) return null;
    return computeCdiAccruedSince(principal, cdiAnnual, cdiMult, fAppliedDate);
  }, [fClass, fAppliedDate, fQty, fAvgPrice, fCdiPct, cdiAnnual]);

  const handleCreateAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const customCaixinha = fClass === 'renda_fixa' ? fCaixinhaName.trim() : '';
    const finalTicker = customCaixinha || fTicker.trim();
    if (!finalTicker) return;
    const qtyNum = parseBRLInput(fQty) || 1;
    const cdiNum = fClass === 'renda_fixa' ? parseBRLInput(fCdiPct) || undefined : undefined;

    let avg = 0;
    let cur = 0;
    let prevYieldNum = 0;
    let initialMovements: InvestmentMovement[] | undefined;

    if (entryInputMode === 'ledger') {
      const initBal = Math.max(0, parseBRLInput(fInitBalance));
      const addIn = Math.max(0, parseBRLInput(fInitEntries));
      const addOut = Math.max(0, parseBRLInput(fInitExits));
      const addYield = Math.max(0, parseBRLInput(fInitYield));
      const startISO = fAppliedDate || new Date().toISOString().slice(0, 10);
      const todayISO = new Date().toISOString().slice(0, 10);

      const movs: InvestmentMovement[] = [];
      if (initBal > 0) {
        movs.push({
          id: generateId('imov'),
          type: 'aporte',
          amount: Math.round(initBal * 100) / 100,
          date: startISO,
          note: 'Saldo inicial',
        });
      }
      if (addIn > 0) {
        movs.push({
          id: generateId('imov'),
          type: 'aporte',
          amount: Math.round(addIn * 100) / 100,
          date: todayISO,
          note: 'Entradas acumuladas',
        });
      }
      if (addYield > 0) {
        movs.push({
          id: generateId('imov'),
          type: 'rendimento',
          amount: Math.round(addYield * 100) / 100,
          date: todayISO,
          note: 'Rendimentos acumulados',
        });
      }
      if (addOut > 0) {
        movs.push({
          id: generateId('imov'),
          type: 'resgate',
          amount: Math.round(addOut * 100) / 100,
          date: todayISO,
          note: 'Saídas acumuladas',
        });
      }

      const calc = recalculateAssetFromMovements(qtyNum, movs);
      avg = calc.averagePrice;
      cur = calc.currentPrice;
      prevYieldNum = calc.previousYield;
      initialMovements = movs;
    } else if (entryInputMode === 'total_and_yield') {
      const totalNow = parseBRLInput(fTotalBalance);
      const yieldPart = parseBRLInput(fYieldPortion);
      const principalTotal = Math.max(0, totalNow - yieldPart);
      avg = Math.round((principalTotal / qtyNum) * 100) / 100;
      cur = Math.round((totalNow / qtyNum) * 100) / 100;
      prevYieldNum = yieldPart;
    } else {
      avg = parseBRLInput(fAvgPrice);
      prevYieldNum = parseBRLInput(fPrevYield);
      const manualCur = parseBRLInput(fCurPrice);
      if (manualCur > 0) {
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
        : parseBRLInput(fMonthlyInc);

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
      beta: fClass === 'acoes' || fClass === 'fiis' ? parseBRLInput(fBeta) || 1 : undefined,
      cdiPercent: cdiNum,
      appliedDate: fAppliedDate || undefined,
      previousYield: prevYieldNum > 0 ? prevYieldNum : undefined,
      movements: initialMovements,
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
    setFInitBalance('');
    setFInitEntries('');
    setFInitExits('');
    setFInitYield('');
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

        {(activeTab === 'consolidado' || activeTab === 'extrato' || isAssetClassTab(activeTab)) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOpenFinanceModalOpen(true)}
              className="px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent-secondary)',
              }}
              title="Sincronizar investimentos via Open Finance (Meu Pluggy)"
            >
              <Landmark size={14} /> Open Finance
              {pluggyConfig?.clientId && (
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--income)' }} />
              )}
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportInvestmentsExcel(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-primary)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Importar planilha Excel com entradas, saídas e rendimentos"
            >
              <Upload size={14} /> Importar Excel
            </button>
            <button
              type="button"
              onClick={() => exportInvestmentsToExcel(investments)}
              disabled={investments.length === 0}
              className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-primary)] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Exportar carteira e histórico de entradas, saídas e rendimentos (.xlsx)"
            >
              <Download size={14} /> Exportar Excel
            </button>
            <button
              onClick={handleOpenAdd}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <Plus size={15} /> Adicionar Ativo
            </button>
          </div>
        )}
      </div>

      {excelError && (
        <div
          className="px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--expense-soft)',
            borderColor: 'var(--expense)',
            color: 'var(--expense)',
          }}
        >
          <span>{excelError}</span>
          <button
            type="button"
            onClick={() => setExcelError(null)}
            className="p-0.5 rounded hover:opacity-80 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Sub-navigation Pills with corner minimalist arrows (no native scrollbar) */}
      <div className="relative flex items-center">
        {canScrollTabsLeft && (
          <div
            className="absolute left-0 top-0 bottom-0 z-10 flex items-center pr-3 pointer-events-none"
            style={{ background: 'linear-gradient(90deg, var(--bg-app) 55%, transparent 100%)' }}
          >
            <button
              type="button"
              onClick={() => scrollTabsBy(-1)}
              aria-label="Abas anteriores"
              className="pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-all hover:border-[var(--accent-primary)] hover:text-[var(--accent-secondary)] shadow-sm"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronLeft size={13} strokeWidth={2} />
            </button>
          </div>
        )}

        <div
          ref={tabsScrollRef}
          onScroll={updateTabScrollArrows}
          className="viora-no-scrollbar flex items-center gap-1.5 overflow-x-auto w-full py-0.5"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer border shrink-0"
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

        {canScrollTabsRight && (
          <div
            className="absolute right-0 top-0 bottom-0 z-10 flex items-center pl-3 pointer-events-none"
            style={{ background: 'linear-gradient(270deg, var(--bg-app) 55%, transparent 100%)' }}
          >
            <button
              type="button"
              onClick={() => scrollTabsBy(1)}
              aria-label="Próximas abas"
              className="pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-all hover:border-[var(--accent-primary)] hover:text-[var(--accent-secondary)] shadow-sm"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronRight size={13} strokeWidth={2} />
            </button>
          </div>
        )}
      </div>

      {/* Add Asset Form */}
      {showAddForm && (
        <form onSubmit={handleCreateAsset} className="viora-card p-5 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Novo ativo na carteira</h3>
            <div className="inline-flex flex-wrap p-0.5 rounded-xl gap-0.5" style={{ backgroundColor: 'var(--bg-muted)' }}>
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
              <button
                type="button"
                onClick={() => setEntryInputMode('ledger')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: entryInputMode === 'ledger' ? 'var(--bg-card)' : 'transparent',
                  color: entryInputMode === 'ledger' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Saldo inicial + entradas e saídas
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
            {entryInputMode === 'ledger' ? (
              <>
                <input
                  type="text"
                  value={fInitBalance}
                  onChange={(e) => setFInitBalance(e.target.value)}
                  placeholder="Saldo inicial (R$)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={fInitEntries}
                  onChange={(e) => setFInitEntries(e.target.value)}
                  placeholder="Entradas / aportes (R$)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={fInitExits}
                  onChange={(e) => setFInitExits(e.target.value)}
                  placeholder="Saídas / resgates (R$)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={fInitYield}
                  onChange={(e) => setFInitYield(e.target.value)}
                  placeholder="Rendimentos acumulados (R$)"
                  className="viora-input px-3 py-2 text-xs tabular-nums"
                />
              </>
            ) : entryInputMode === 'total_and_yield' ? (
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

          {entryInputMode === 'total_and_yield' && parseBRLInput(fTotalBalance) > 0 && (
            <div
              className="p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-strong)',
              }}
            >
              {(() => {
                const tot = parseBRLInput(fTotalBalance);
                const yld = parseBRLInput(fYieldPortion);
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
                    <div className="absolute inset-0 z-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Total Carteira
                      </span>
                      <span className="font-display text-sm font-bold tabular-nums mt-0.5">
                        {formatCompactBRL(portfolioStats.totalCurrent, privacyMode)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {portfolioStats.allocation.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className="w-full flex items-center justify-between text-xs px-2 py-1.5 -mx-2 rounded-xl hover:bg-[var(--bg-hover)]/50 cursor-pointer transition-colors"
                        title={`Abrir aba ${item.fullName}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums shrink-0"
                            style={{ backgroundColor: `${item.color}24`, color: item.color }}
                          >
                            {item.pct.toFixed(1)}%
                          </span>
                          <span className="truncate" style={{ color: 'var(--text-secondary)' }}>{item.fullName}</span>
                        </div>
                        <span className="font-semibold tabular-nums shrink-0">{formatBRL(item.Atual, privacyMode)}</span>
                      </button>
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
                    backgroundColor: 'var(--bg-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {rateStatus === 'loading' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                  Atualizar BCB
                </button>
                <div
                  className="inline-flex p-0.5 rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                  title="Escolha se o cálculo CDI já desconta a tabela regressiva de IR (22,5% a 15%) ou mostra o valor bruto"
                >
                  <button
                    type="button"
                    onClick={() => setNetOfIr(true)}
                    className="px-2 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: netOfIr ? 'var(--bg-card)' : 'transparent',
                      color: netOfIr ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    Líquido (c/ IR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNetOfIr(false)}
                    className="px-2 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: !netOfIr ? 'var(--bg-card)' : 'transparent',
                      color: !netOfIr ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    Bruto
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleRunCdiCalc('all', true)}
                  disabled={cdiCalcLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                  title="Busca o CDI histórico diário real do Banco Central e calcula o rendimento dia a dia até hoje"
                >
                  {cdiCalcLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  Calcular rendimentos (BCB)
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
                    const linkedGoalsForAsset = goals.filter((g) => g.linkedInvestmentId === a.id);

                    return (
                      <tr key={a.id} className="border-b last:border-none hover:bg-[var(--bg-hover)]/40" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3 pr-3">
                          <div className="font-semibold flex flex-wrap items-center gap-1.5">
                            <span>{a.ticker}</span>
                            {a.cdiPercent && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                              >
                                {a.cdiPercent}% CDI
                              </span>
                            )}
                            {a.pluggyId && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold"
                                style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                                title="Saldo sincronizado automaticamente via Open Finance"
                              >
                                <Landmark size={9} /> Open Finance
                              </span>
                            )}
                            {linkedGoalsForAsset.map((lg) => (
                              <span
                                key={lg.id}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-medium"
                                style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
                                title={`Sincronizado automaticamente com a meta ${lg.name}`}
                              >
                                <Target size={9} style={{ color: lg.color }} /> {lg.name}
                              </span>
                            ))}
                          </div>
                          {a.assetClass === 'renda_fixa' && a.cdiPercent && (
                            <div className="text-[10px] mt-1 tabular-nums flex flex-wrap items-center gap-2" style={{ color: 'var(--income)' }}>
                              <span>
                                ~{formatBRL(computeCdiMonthlyYield(totalNow, cdiAnnual, a.cdiPercent), privacyMode)}/mês ({((cdiAnnual * a.cdiPercent) / 100).toFixed(2)}% a.a.)
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRunCdiCalc(a.id, true)}
                                disabled={cdiCalcLoading}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60"
                                style={{
                                  backgroundColor: 'var(--income-soft)',
                                  color: 'var(--income)',
                                }}
                                title={
                                  a.lastYieldCalcDate
                                    ? `Último cálculo em ${formatDateBR(a.lastYieldCalcDate)}. Clique para recalcular com CDI real do BCB.`
                                    : 'Calcular rendimento usando o CDI histórico diário real do Banco Central'
                                }
                              >
                                {cdiCalcLoading ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
                                {a.lastYieldCalcDate === new Date().toISOString().slice(0, 10)
                                  ? 'Atualizado hoje'
                                  : 'Calcular rendimento'}
                              </button>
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
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setMovAssetId(a.id);
                                setMovType('aporte');
                                setMovAmount('');
                                setMovDate(new Date().toISOString().slice(0, 10));
                                setMovNote('');
                                setMovSyncAccount(false);
                                setMovAccountId(accounts[0]?.id ?? '');
                              }}
                              className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-secondary)',
                              }}
                              title="Lançar entradas, saídas ou rendimentos e ver histórico"
                            >
                              Movimentar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingAsset(a)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 hover:text-rose-400 transition-colors cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                              title="Remover ativo"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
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

      {/* TAB: EXTRATO DE INVESTIMENTOS (TOTAL EDITÁVEL + MENSAL) */}
      {activeTab === 'extrato' && (
        <InvestmentStatementTab
          cdiAnnual={cdiAnnual}
          netOfIr={netOfIr}
          onChangeNetOfIr={setNetOfIr}
        />
      )}

      {/* TABS: TRADING & COSTS */}
      {activeTab === 'trade_acoes' && <StockTradesTab />}
      {activeTab === 'trade_opcoes' && <OptionTradesTab />}
      {activeTab === 'custos' && <OperationalCostsTab />}

      {/* Investment Movements Modal (Entradas, Saídas e Rendimentos) */}
      {movAsset && (() => {
        const summary = getInvestmentSummary(movAsset);
        const history = [...ensureBaselineMovements(movAsset)].sort((a, b) =>
          b.date.localeCompare(a.date)
        );

        const handleSaveMovement = (e: React.FormEvent) => {
          e.preventDefault();
          const val = parseBRLInput(movAmount);
          if (val <= 0) return;

          addInvestmentMovement(
            movAsset.id,
            {
              type: movType,
              amount: val,
              date: movDate || new Date().toISOString().slice(0, 10),
              note: movNote.trim() || undefined,
            },
            movSyncAccount
              ? { syncAccountId: movAccountId || accounts[0]?.id }
              : undefined
          );
          setMovAmount('');
          setMovNote('');
        };

        return createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs"
            onClick={() => setMovAssetId(null)}
          >
            <div
              className="w-full max-w-lg max-h-[92dvh] overflow-y-auto viora-card p-4 sm:p-6 space-y-4 animate-fade-up"
              style={{ boxShadow: 'var(--shadow-modal)' }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold">{movAsset.ticker}</h3>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {movAsset.sector || CLASS_META[movAsset.assetClass].label}
                    {movAsset.broker ? ` • ${movAsset.broker}` : ''}
                    {movAsset.cdiPercent ? ` • ${movAsset.cdiPercent}% CDI` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMovAssetId(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Auto-calculated Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}>
                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Entradas</p>
                  <p className="text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--accent-secondary)' }}>
                    {formatBRL(summary.totalIn, privacyMode)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}>
                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Saídas</p>
                  <p className="text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--expense)' }}>
                    {formatBRL(summary.totalOut, privacyMode)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}>
                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Rendimentos</p>
                  <p className="text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--income)' }}>
                    +{formatBRL(summary.totalYield, privacyMode)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-primary)' }}>
                  <p className="text-[10px] font-medium" style={{ color: 'var(--accent-secondary)' }}>Saldo Final</p>
                  <p className="text-xs font-bold tabular-nums mt-0.5">
                    {formatBRL(summary.currentBalance, privacyMode)}
                  </p>
                </div>
              </div>

              {/* Add Movement Form */}
              <form onSubmit={handleSaveMovement} className="space-y-3 pt-1">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
                  {(
                    [
                      { id: 'aporte', label: 'Entrada', icon: ArrowDownLeft },
                      { id: 'resgate', label: 'Saída', icon: ArrowUpRight },
                      { id: 'rendimento', label: 'Rendimento', icon: Sparkles },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = movType === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setMovType(tab.id);
                          setMovSyncAccount(tab.id === 'resgate');
                        }}
                        className="py-1.5 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        <Icon size={13} />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Valor (R$)
                    </label>
                    <input
                      required
                      type="text"
                      value={movAmount}
                      onChange={(e) => setMovAmount(e.target.value)}
                      placeholder="Ex: 500,00"
                      className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Data
                    </label>
                    <VioraDatePicker value={movDate} onChange={setMovDate} />
                  </div>
                </div>

                <input
                  type="text"
                  value={movNote}
                  onChange={(e) => setMovNote(e.target.value)}
                  placeholder="Observação opcional (ex: Aporte mensal, Rendimento de Dezembro...)"
                  className="viora-input w-full px-3 py-2 text-xs"
                />

                {accounts.length > 0 && (
                  <div
                    className="p-2.5 rounded-xl border space-y-2"
                    style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                  >
                    <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={movSyncAccount}
                        onChange={(e) => setMovSyncAccount(e.target.checked)}
                        className="accent-[var(--accent-primary)]"
                      />
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {movType === 'resgate'
                          ? 'Creditar na conta bancária (transferência de patrimônio)'
                          : movType === 'aporte'
                          ? 'Debitar da conta bancária (transferência de aporte)'
                          : 'Creditar rendimento na conta (entra como Receita Passiva)'}
                      </span>
                    </label>
                    {movSyncAccount && (
                      <>
                        <VioraSelect
                          value={movAccountId}
                          onChange={setMovAccountId}
                          options={accounts.map((acc) => ({
                            value: acc.id,
                            label: acc.name,
                            colorDot: acc.color,
                          }))}
                        />
                        {accounts.find((a) => a.id === movAccountId)?.pluggyId && (
                          <p className="text-[10px]" style={{ color: 'var(--accent-secondary)' }}>
                            Esta conta usa <strong>Open Finance</strong>: se o banco já lançou essa movimentação no extrato, desmarque acima para evitar duplicidade.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  {movType === 'aporte'
                    ? 'Registrar Entrada e Recalcular Saldo'
                    : movType === 'resgate'
                    ? 'Registrar Saída e Recalcular Saldo'
                    : 'Registrar Rendimento e Recalcular Saldo'}
                </button>

                {movType === 'rendimento' && movAsset.assetClass === 'renda_fixa' && movAsset.cdiPercent && (
                  <button
                    type="button"
                    onClick={() => handleRunCdiCalc(movAsset.id, true)}
                    disabled={cdiCalcLoading}
                    className="w-full py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95 transition-opacity disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--income-soft)',
                      borderColor: 'var(--income)',
                      color: 'var(--income)',
                    }}
                  >
                    {cdiCalcLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    Calcular CDI histórico real do BCB ({movAsset.cdiPercent}% CDI • {netOfIr ? 'líquido c/ IR' : 'bruto'})
                  </button>
                )}

                {movType === 'rendimento' && (
                  <div
                    className="p-3 rounded-xl border space-y-2"
                    style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                  >
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Bater com o saldo do app do banco
                    </p>
                    <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Digite o saldo exato que aparece hoje no seu banco (ex: Nubank) e o Viora ajusta o rendimento automaticamente até o centavo.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={bankSyncInput}
                        onChange={(e) => setBankSyncInput(e.target.value)}
                        placeholder={`Saldo atual no banco (hoje: ${formatBRL(summary.currentBalance, false)})`}
                        className="viora-input flex-1 px-2.5 py-1.5 text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = parseBRLInput(bankSyncInput);
                          if (val > 0) {
                            reconcileInvestmentBalance(movAsset.id, val);
                            setBankSyncInput('');
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer shrink-0"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      >
                        Sincronizar
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Movement History */}
              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold">
                    Histórico ({history.length})
                  </h4>
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Saldo recalculado automaticamente
                  </span>
                </div>

                {history.length === 0 ? (
                  <p className="text-[11px] text-center py-4" style={{ color: 'var(--text-muted)' }}>
                    Nenhuma movimentação registrada ainda.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto viora-thin-scroll pr-1">
                    {history.map((m) => {
                      const badgeStyle =
                        m.type === 'aporte'
                          ? { bg: 'var(--accent-soft)', color: 'var(--accent-secondary)', label: 'Entrada', prefix: '+' }
                          : m.type === 'resgate'
                          ? { bg: 'var(--expense-soft)', color: 'var(--expense)', label: 'Saída', prefix: '−' }
                          : { bg: 'var(--income-soft)', color: 'var(--income)', label: 'Rendimento', prefix: '+' };
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                          style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                              style={{ backgroundColor: badgeStyle.bg, color: badgeStyle.color }}
                            >
                              {badgeStyle.label}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] truncate" style={{ color: 'var(--text-primary)' }}>
                                {m.note || badgeStyle.label}
                              </p>
                              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                {formatDateBR(m.date)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold tabular-nums" style={{ color: badgeStyle.color }}>
                              {badgeStyle.prefix}
                              {formatBRL(m.amount, privacyMode)}
                            </span>
                            {movAsset.movements && movAsset.movements.some((orig) => orig.id === m.id) && (
                              <button
                                type="button"
                                onClick={() => deleteInvestmentMovement(movAsset.id, m.id)}
                                className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                                title="Remover movimentação e recalcular saldo"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Styled Delete Investment Confirmation Modal */}
      {deletingAsset &&
        createPortal(
          (() => {
            const linkedGoalsForDelete = goals.filter((g) => g.linkedInvestmentId === deletingAsset.id);
            const curVal = deletingAsset.quantity * deletingAsset.currentPrice;
            return (
              <div
                className="fixed inset-0 z-[9000] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
                onClick={() => setDeletingAsset(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm viora-card p-5 space-y-4 shadow-2xl animate-fade-up"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                    >
                      <Trash2 size={18} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold">Remover investimento?</h3>
                      <p className="text-xs mt-1 font-medium truncate">{deletingAsset.ticker}</p>
                      <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        Saldo atual: {formatBRL(curVal, privacyMode)}
                        {deletingAsset.broker ? ` · ${deletingAsset.broker}` : ''}
                      </p>
                      {linkedGoalsForDelete.length > 0 && (
                        <p
                          className="text-[10.5px] mt-2 px-2.5 py-1.5 rounded-lg"
                          style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                        >
                          Vinculado à(s) meta(s):{' '}
                          <strong>{linkedGoalsForDelete.map((g) => g.name).join(', ')}</strong>. Elas voltarão para o modo manual.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeletingAsset(null)}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteInvestment(deletingAsset.id);
                        setDeletingAsset(null);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--expense)' }}
                    >
                      Sim, remover
                    </button>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
};
