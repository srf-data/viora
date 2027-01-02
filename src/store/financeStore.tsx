import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BankAccount,
  BankCard,
  Category,
  FinancialGoal,
  GoalEntry,
  InvestmentAsset,
  InvestmentMovement,
  NavSection,
  OpenFinanceInvestmentMode,
  OperationalCostState,
  OptionTrade,
  PendingOpenFinanceInvestmentConflict,
  PendingOpenFinanceTx,
  PluggyConfig,
  PluggySyncedInvestment,
  PluggySyncResponse,
  PluggySyncResult,
  SavedPlace,
  StockTrade,
  ThemeMode,
  Transaction,
} from '../types/finance';
import { DEFAULT_CATEGORIES, DEMO_CATEGORY_BUDGETS } from '../data/excelCategories';
import {
  buildDemoTransactions,
  DEMO_ACCOUNTS,
  DEMO_CARDS,
  DEMO_GOALS,
  DEMO_INVESTMENTS,
  DEMO_OPTION_TRADES,
  DEMO_STOCK_TRADES,
} from '../data/seedData';
import {
  addMonthsISO,
  computeCardDueDateISO,
  formatCardNameTitleCase,
  generateId,
  getActiveInvoiceDueDateISO,
  resolveCreditExpenseStatus,
} from '../utils/formatters';
import {
  computeDailyCdiYieldFromMovements,
  fetchBcbCdiDailySeries,
} from '../utils/bcbRates';
import {
  ensureBaselineMovements,
  findInitialMovementId,
  recalculateAssetFromMovements,
} from '../utils/investmentExcel';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useAuth } from './authStore';

interface PersistedUserData {
  accounts: BankAccount[];
  cards: BankCard[];
  categories: Category[];
  transactions: Transaction[];
  goals: FinancialGoal[];
  savingsTargetPct?: number;
  monthlyBudgetOverride?: number;
  budgetMode?: 'planning' | 'custom';
  creditDateBasis?: 'auto' | 'purchase' | 'invoice';
  investments?: InvestmentAsset[];
  stockTrades?: StockTrade[];
  optionTrades?: OptionTrade[];
  operationalCosts?: OperationalCostState;
  savedPlaces?: SavedPlace[];
  pluggyConfig?: PluggyConfig;
}

const DEFAULT_OPERATIONAL_COSTS: OperationalCostState = {
  liquidationFee: 2.75,
  registrationFee: 0,
  emoluments: 0.55,
  iss: 0.95,
  brokeragePerOp: 4.5,
  operations: [],
};

export interface ToastMessage {
  id: string;
  text: string;
  canUndo?: boolean;
}

interface FinanceContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  selectedCardId: string | null;
  setSelectedCardId: (id: string | null) => void;

  accounts: BankAccount[];
  cards: BankCard[];
  categories: Category[];
  transactions: Transaction[];
  goals: FinancialGoal[];

  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>, installmentsCount?: number) => void;
  addTransactionsBatch: (txs: Array<Omit<Transaction, 'id' | 'createdAt'>>) => void;
  updateTransaction: (id: string, patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>) => void;
  updateTransactionsBatch: (
    ids: string[],
    patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>,
    options?: { addTag?: string; confirmReview?: boolean }
  ) => void;
  deleteTransaction: (id: string) => void;
  deleteTransactionsBatch: (ids: string[]) => void;
  duplicateTransaction: (id: string) => void;
  toggleTransactionStatus: (id: string) => void;
  payCardInvoice: (params: {
    cardId: string;
    cardName: string;
    dueDate?: string;
    amount: number;
    linkedAccountId?: string;
    txIds?: string[];
    date?: string;
    paymentMethod?: Transaction['paymentMethod'];
    description?: string;
  }) => void;

  addAccount: (acc: Omit<BankAccount, 'id'>) => void;
  updateAccount: (acc: BankAccount) => void;
  deleteAccount: (id: string) => void;
  reconcileAccountBalance: (accountId: string, actualBalanceToday: number) => void;

  addCard: (card: Omit<BankCard, 'id'>) => void;
  updateCard: (card: BankCard) => void;
  deleteCard: (id: string) => void;

  addCategory: (cat: Omit<Category, 'id'>) => void;
  updateCategoryBudget: (categoryId: string, monthlyBudget: number, yearMonth?: string) => void;
  setMonthCategoryBudgets: (yearMonth: string, values: Record<string, number>, toastMsg?: string) => void;
  addGoal: (goal: Omit<FinancialGoal, 'id'>) => void;
  updateGoal: (goal: FinancialGoal) => void;
  deleteGoal: (id: string) => void;
  updateGoalProgress: (id: string, delta: number) => void;
  addGoalEntry: (goalId: string, entry: Omit<GoalEntry, 'id'>) => void;

  savingsTargetPct: number;
  setSavingsTargetPct: (pct: number) => void;
  monthlyBudgetOverride?: number;
  setMonthlyBudgetOverride: (val: number | undefined) => void;
  budgetMode: 'planning' | 'custom';
  setBudgetMode: (mode: 'planning' | 'custom') => void;
  creditDateBasis: 'auto' | 'purchase' | 'invoice';
  setCreditDateBasis: (basis: 'auto' | 'purchase' | 'invoice') => void;

  investments: InvestmentAsset[];
  addInvestment: (asset: Omit<InvestmentAsset, 'id'>) => void;
  updateInvestmentPrice: (id: string, currentPrice: number) => void;
  addInvestmentYield: (id: string, yieldAmount: number) => void;
  addInvestmentMovement: (
    id: string,
    movement: Omit<InvestmentMovement, 'id'>,
    options?: { syncAccountId?: string; customDescription?: string }
  ) => void;
  updateInvestmentMovement: (
    id: string,
    movementId: string,
    patch: Partial<Omit<InvestmentMovement, 'id'>>
  ) => void;
  deleteInvestmentMovement: (id: string, movementId: string) => void;
  updateInvestmentDetails: (
    id: string,
    patch: {
      ticker?: string;
      sector?: string;
      broker?: string;
      cdiPercent?: number;
      appliedDate?: string;
      initialBalance?: number;
      additionalIn?: number;
      totalIn?: number;
      totalOut?: number;
      totalYield?: number;
      currentTotal?: number;
    }
  ) => void;
  applyCdiYieldUntilToday: (
    targetId: string | 'all',
    cdiAnnual: number,
    options?: { fromStart?: boolean; netOfIr?: boolean }
  ) => Promise<number>;
  reconcileInvestmentBalance: (id: string, targetBankBalance: number) => void;
  importInvestmentsBatch: (assets: Omit<InvestmentAsset, 'id'>[]) => number;
  redeemInvestment: (id: string, redeemAmount: number, targetAccountId: string) => void;
  deleteInvestment: (id: string) => void;

  stockTrades: StockTrade[];
  addStockTrade: (trade: Omit<StockTrade, 'id'>) => void;
  deleteStockTrade: (id: string) => void;

  optionTrades: OptionTrade[];
  addOptionTrade: (trade: Omit<OptionTrade, 'id'>) => void;
  deleteOptionTrade: (id: string) => void;

  operationalCosts: OperationalCostState;
  setOperationalCosts: (next: OperationalCostState) => void;

  savedPlaces: SavedPlace[];
  addSavedPlace: (name: string, defaultCategoryId?: string) => void;
  deleteSavedPlace: (id: string) => void;

  pluggyConfig?: PluggyConfig;
  setPluggyConfig: (cfg: PluggyConfig | undefined) => void;
  openFinanceModalOpen: boolean;
  setOpenFinanceModalOpen: (open: boolean) => void;
  openFinanceAutoSync: boolean;
  openOpenFinanceModal: (autoStart?: boolean) => void;
  reviewModalOpen: boolean;
  setReviewModalOpen: (open: boolean) => void;
  unreviewedOpenFinanceTxs: Transaction[];
  confirmOpenFinanceTx: (
    txId: string,
    patch?: Partial<Pick<Transaction, 'description' | 'categoryId' | 'type' | 'notes'>>,
    options?: { learnRule?: boolean }
  ) => void;
  confirmAllOpenFinanceTxs: () => void;
  linkOpenFinanceTxToManual: (openFinanceTxId: string, manualTxId: string) => void;
  dismissOpenFinanceTx: (txId: string) => void;
  applyPluggySync: (
    payload: PluggySyncResponse,
    options?: { sendNewTxsToReview?: boolean; silentToast?: boolean }
  ) => PluggySyncResult;
  pendingPluggyReview: PendingOpenFinanceTx[];
  confirmPluggyReview: (
    selected: PendingOpenFinanceTx[],
    dismissedPluggyIds: string[],
    links?: Array<{
      pluggyId: string;
      existingTxId: string;
      cardId?: string;
      accountId?: string;
      paymentMethod?: Transaction['paymentMethod'];
    }>
  ) => void;
  clearPluggyReview: () => void;
  pendingInvestmentConflicts: PendingOpenFinanceInvestmentConflict[];
  resolveInvestmentConflict: (brokerKey: string, mode: OpenFinanceInvestmentMode) => void;
  clearInvestmentConflicts: () => void;
  setInvestmentSyncMode: (brokerKey: string, mode: OpenFinanceInvestmentMode | undefined) => void;

  cloudLoading: boolean;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';

  totalInvestmentsValue: number;
  totalNetWorth: number;

  loadDemoData: () => void;
  clearAllData: () => void;

  toast: ToastMessage | null;
  dismissToast: () => void;
  undoLastAction: () => void;

  // Derived financial helpers (consistent accounting - no double counting)
  getAccountBalance: (accountId: string) => number;
  getCardCurrentInvoice: (cardId: string) => number;
  getCardCommittedLimit: (cardId: string) => number;
  getCardNextInvoices: (cardId: string, monthsCount?: number) => Array<{ monthLabel: string; amount: number }>;
  totalAvailableBalance: number;
}

const THEME_KEY = 'viora_theme_v1';
const PRIVACY_KEY = 'viora_privacy_v1';

function storageKeyForUser(userId: string): string {
  return `viora_data_v1_${userId}`;
}

function createEmptyUserData(): PersistedUserData {
  return {
    accounts: [
      {
        id: 'acc_default',
        name: 'Conta Principal',
        institution: 'outro',
        type: 'checking',
        initialBalance: 0,
        color: '#8b5cf6',
      },
    ],
    cards: [],
    categories: DEFAULT_CATEGORIES,
    transactions: [],
    goals: [],
    investments: [],
    stockTrades: [],
    optionTrades: [],
  };
}

function createDemoUserData(): PersistedUserData {
  return {
    accounts: DEMO_ACCOUNTS,
    cards: DEMO_CARDS,
    categories: DEFAULT_CATEGORIES.map((c) =>
      DEMO_CATEGORY_BUDGETS[c.id] !== undefined
        ? { ...c, monthlyBudget: DEMO_CATEGORY_BUDGETS[c.id] }
        : c
    ),
    transactions: buildDemoTransactions(),
    goals: DEMO_GOALS,
    investments: DEMO_INVESTMENTS,
    stockTrades: DEMO_STOCK_TRADES,
    optionTrades: DEMO_OPTION_TRADES,
  };
}

function pruneUnusedDefaultAccount(
  accounts: BankAccount[],
  transactions: Transaction[]
): BankAccount[] {
  if (accounts.length <= 1) return accounts;
  const hasRealAccount = accounts.some((a) => a.id !== 'acc_default');
  if (!hasRealAccount) return accounts;
  const defaultUsed = transactions.some(
    (t) =>
      t.accountId === 'acc_default' ||
      t.toAccountId === 'acc_default' ||
      Boolean(t.paymentSplits?.some((sp) => sp.accountId === 'acc_default'))
  );
  return accounts.filter(
    (a) => !(a.id === 'acc_default' && a.initialBalance === 0 && !defaultUsed)
  );
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    return localStorage.getItem(PRIVACY_KEY) === 'true';
  });

  const [activeNav, setActiveNavState] = useState<NavSection>(() => {
    const saved = localStorage.getItem('viora_active_nav_v1');
    const valid: NavSection[] = [
      'dashboard',
      'transactions',
      'cards',
      'planning',
      'goals',
      'investments',
      'calendar',
    ];
    return saved && valid.includes(saved as NavSection) ? (saved as NavSection) : 'dashboard';
  });

  const setActiveNav = (nav: NavSection) => {
    setActiveNavState(nav);
    localStorage.setItem('viora_active_nav_v1', nav);
  };
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [data, setData] = useState<PersistedUserData>(createEmptyUserData);
  const dataRef = useRef<PersistedUserData>(data);
  dataRef.current = data;
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [undoStack, setUndoStack] = useState<
    Array<{ transactions?: Transaction[]; investments?: InvestmentAsset[] }>
  >([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingPluggyReview, setPendingPluggyReview] = useState<PendingOpenFinanceTx[]>([]);
  const [openFinanceModalOpen, setOpenFinanceModalOpenState] = useState(false);
  const [openFinanceAutoSync, setOpenFinanceAutoSync] = useState(false);
  const setOpenFinanceModalOpen = (open: boolean) => {
    if (!open) setOpenFinanceAutoSync(false);
    setOpenFinanceModalOpenState(open);
  };
  const openOpenFinanceModal = (autoStart = false) => {
    setOpenFinanceAutoSync(autoStart);
    setOpenFinanceModalOpenState(true);
  };
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [pendingInvestmentConflicts, setPendingInvestmentConflicts] = useState<
    PendingOpenFinanceInvestmentConflict[]
  >([]);

  // Sync theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(PRIVACY_KEY, String(privacyMode));
  }, [privacyMode]);

  // Load user-specific data whenever user changes (Supabase PostgreSQL if cloud user, else localStorage)
  useEffect(() => {
    if (!user) {
      setCloudHydrated(false);
      return;
    }

    const key = storageKeyForUser(user.id);

    const normalizeCategoriesAndTransactions = (
      rawCats: Category[] | undefined,
      rawTxs: Transaction[] | undefined
    ) => {
      const categories = (rawCats?.length ? rawCats : DEFAULT_CATEGORIES).map((c) => {
        if (c.id === 'cat_rec_ativa') {
          return {
            ...c,
            subcategories: c.subcategories.filter((s) => s !== 'Resgate de Investimentos'),
          };
        }
        if (c.id === 'cat_rec_passiva') {
          const hasResgate = c.subcategories.includes('Resgate de Investimentos');
          return hasResgate
            ? c
            : { ...c, subcategories: [...c.subcategories, 'Resgate de Investimentos'] };
        }
        return c;
      });

      const transactions = (rawTxs ?? []).map((t) => {
        const text = `${t.description} ${t.subcategory ?? ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        // Legacy investment redemptions saved as 'income' should be wealth transfers (investment -> account)
        // so account balance stays identical while Income / Independenciômetro are not inflated
        if (
          t.type === 'income' &&
          ((t.tags ?? []).includes('resgate') ||
            t.subcategory === 'Resgate de Investimentos' ||
            /^resgate\b/.test(text))
        ) {
          return {
            ...t,
            type: 'transfer' as const,
            accountId: undefined,
            toAccountId: t.toAccountId ?? t.accountId,
            categoryId: 'cat_outros',
            tags: Array.from(new Set([...(t.tags ?? []), 'resgate', 'investimento'])),
          };
        }
        if (t.type === 'income' && t.categoryId === 'cat_rec_ativa') {
          if (text.includes('rendimento') || text.includes('dividendo')) {
            return { ...t, categoryId: 'cat_rec_passiva' };
          }
        }
        return t;
      });

      return { categories, transactions };
    };

    const normalizeInvestments = (rawInvs: InvestmentAsset[] | undefined): InvestmentAsset[] => {
      return (rawInvs ?? []).map((inv) => {
        if (!inv.movements || inv.movements.length === 0) return inv;
        const calc = recalculateAssetFromMovements(inv.quantity, inv.movements);
        return {
          ...inv,
          averagePrice: calc.averagePrice,
          currentPrice: calc.currentPrice,
          previousYield: calc.previousYield,
        };
      });
    };

    const normalizeCards = (rawCards: BankCard[] | undefined): BankCard[] => {
      return (rawCards ?? []).map((c) => ({
        ...c,
        name: formatCardNameTitleCase(c.name) || c.name,
      }));
    };

    const hydrateLocal = () => {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedUserData;
          const norm = normalizeCategoriesAndTransactions(parsed.categories, parsed.transactions);
          setData({
            accounts: pruneUnusedDefaultAccount(parsed.accounts ?? [], norm.transactions),
            cards: normalizeCards(parsed.cards),
            categories: norm.categories,
            transactions: norm.transactions,
            goals: parsed.goals ?? [],
            savingsTargetPct: parsed.savingsTargetPct,
            monthlyBudgetOverride: parsed.monthlyBudgetOverride,
            budgetMode: parsed.budgetMode ?? 'planning',
            creditDateBasis: parsed.creditDateBasis ?? 'auto',
            investments: normalizeInvestments(parsed.investments ?? (user.isDemo ? DEMO_INVESTMENTS : [])),
            stockTrades: parsed.stockTrades ?? (user.isDemo ? DEMO_STOCK_TRADES : []),
            optionTrades: parsed.optionTrades ?? (user.isDemo ? DEMO_OPTION_TRADES : []),
            operationalCosts: parsed.operationalCosts ?? DEFAULT_OPERATIONAL_COSTS,
            savedPlaces: parsed.savedPlaces ?? [],
            pluggyConfig: parsed.pluggyConfig,
          });
        } else {
          const initial = user.isDemo ? createDemoUserData() : createEmptyUserData();
          setData(initial);
          localStorage.setItem(key, JSON.stringify(initial));
        }
      } catch {
        setData(user.isDemo ? createDemoUserData() : createEmptyUserData());
      }
    };

    hydrateLocal();

    if (isSupabaseConfigured && supabase && user.isCloud && !user.isDemo) {
      let cancelled = false;
      const hasLocalCache = Boolean(localStorage.getItem(key));
      if (!hasLocalCache) setCloudLoading(true);
      supabase
        .from('viora_user_state')
        .select('data')
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data: row }) => {
          if (cancelled) return;
          if (row?.data && typeof row.data === 'object' && Object.keys(row.data).length > 0) {
            const parsed = row.data as PersistedUserData;
            const norm = normalizeCategoriesAndTransactions(parsed.categories, parsed.transactions);
            setData({
              accounts: pruneUnusedDefaultAccount(parsed.accounts ?? [], norm.transactions),
              cards: normalizeCards(parsed.cards),
              categories: norm.categories,
              transactions: norm.transactions,
              goals: parsed.goals ?? [],
              savingsTargetPct: parsed.savingsTargetPct,
              monthlyBudgetOverride: parsed.monthlyBudgetOverride,
              budgetMode: parsed.budgetMode ?? 'planning',
              creditDateBasis: parsed.creditDateBasis ?? 'auto',
              investments: normalizeInvestments(parsed.investments),
              stockTrades: parsed.stockTrades ?? [],
              optionTrades: parsed.optionTrades ?? [],
              operationalCosts: parsed.operationalCosts ?? DEFAULT_OPERATIONAL_COSTS,
              savedPlaces: parsed.savedPlaces ?? [],
              pluggyConfig: parsed.pluggyConfig,
            });
          }
          setSyncStatus('synced');
          setCloudLoading(false);
          setCloudHydrated(true);
        });
      return () => {
        cancelled = true;
      };
    } else {
      setSyncStatus('local');
      setCloudLoading(false);
      setCloudHydrated(true);
    }

    setSelectedCardId(null);
    setUndoStack([]);
  }, [user]);

  // Persist user data (instant localStorage cache + debounced Supabase PostgreSQL sync)
  useEffect(() => {
    if (!user) return;
    localStorage.setItem(storageKeyForUser(user.id), JSON.stringify(data));

    if (isSupabaseConfigured && supabase && user.isCloud && !user.isDemo && cloudHydrated) {
      setSyncStatus('syncing');
      const timer = setTimeout(() => {
        supabase!
          .from('viora_user_state')
          .upsert({ user_id: user.id, data }, { onConflict: 'user_id' })
          .then(({ error }) => {
            if (error) {
              console.error('Viora cloud sync error:', error.message);
              setSyncStatus('error');
            } else {
              setSyncStatus('synced');
            }
          });
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [data, user, cloudHydrated]);

  const showToast = (text: string, canUndo = false) => {
    const id = generateId('toast');
    setToast({ id, text, canUndo });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const togglePrivacyMode = () => setPrivacyMode((prev) => !prev);

  const pushUndo = (prevTxs: Transaction[]) => {
    setUndoStack((stack) => [...stack.slice(-10), { transactions: prevTxs }]);
  };

  const pushInvestmentsUndo = (prevInvs: InvestmentAsset[]) => {
    setUndoStack((stack) => [...stack.slice(-10), { investments: prevInvs }]);
  };

  const addTransaction = (
    txInput: Omit<Transaction, 'id' | 'createdAt'>,
    installmentsCount = 1
  ) => {
    const now = new Date().toISOString();
    const totalInstallments = Math.max(1, Math.min(48, installmentsCount));
    const isCreditExpense = txInput.type === 'expense' && txInput.paymentMethod === 'credit';
    const linkedCard = isCreditExpense
      ? data.cards.find((c) => c.id === txInput.cardId) ??
        (data.cards.length === 1 ? data.cards[0] : undefined)
      : undefined;
    const newTxs: Transaction[] = [];

    if (totalInstallments > 1) {
      const groupId = generateId('grp');
      const installmentAmount = Math.round((txInput.amount / totalInstallments) * 100) / 100;
      for (let i = 0; i < totalInstallments; i++) {
        const instDate = addMonthsISO(txInput.date, i);
        const instStatus = isCreditExpense
          ? resolveCreditExpenseStatus(instDate, linkedCard)
          : i === 0
          ? txInput.status
          : 'pending';
        newTxs.push({
          ...txInput,
          id: generateId('tx'),
          description: `${txInput.description} (${i + 1}/${totalInstallments})`,
          amount: installmentAmount,
          date: instDate,
          status: instStatus,
          installment: { current: i + 1, total: totalInstallments, groupId },
          createdAt: now,
        });
      }
    } else {
      const initialStatus = isCreditExpense
        ? resolveCreditExpenseStatus(txInput.date, linkedCard)
        : txInput.status;
      newTxs.push({
        ...txInput,
        status: initialStatus,
        id: generateId('tx'),
        createdAt: now,
      });
    }

    setData((prev) => {
      pushUndo(prev.transactions);
      return { ...prev, transactions: [...newTxs, ...prev.transactions] };
    });

    showToast(
      totalInstallments > 1
        ? `Compra parcelada registrada em ${totalInstallments}x.`
        : 'Movimentação registrada com sucesso.',
      true
    );
  };

  const addTransactionsBatch = (txs: Array<Omit<Transaction, 'id' | 'createdAt'>>) => {
    if (txs.length === 0) return;
    const now = new Date().toISOString();
    const created: Transaction[] = txs.map((t) => {
      const isCreditExpense = t.type === 'expense' && t.paymentMethod === 'credit';
      const linkedCard = isCreditExpense
        ? data.cards.find((c) => c.id === t.cardId) ??
          (data.cards.length === 1 ? data.cards[0] : undefined)
        : undefined;
      return {
        ...t,
        status: isCreditExpense ? resolveCreditExpenseStatus(t.date, linkedCard) : t.status,
        id: generateId('tx'),
        createdAt: now,
      };
    });
    setData((prev) => {
      pushUndo(prev.transactions);
      return { ...prev, transactions: [...created, ...prev.transactions] };
    });
    showToast(`${created.length} movimentações registradas com sucesso.`, true);
  };

  const updateTransaction = (
    id: string,
    patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>
  ) => {
    setData((prev) => {
      pushUndo(prev.transactions);
      return {
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === id
            ? {
                ...t,
                ...patch,
                amount:
                  patch.amount !== undefined
                    ? Math.round(Math.max(0, patch.amount) * 100) / 100
                    : t.amount,
              }
            : t
        ),
      };
    });
    showToast('Movimentação atualizada.', true);
  };

  const updateTransactionsBatch = (
    ids: string[],
    patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>,
    options?: { addTag?: string; confirmReview?: boolean }
  ) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cleanTag = options?.addTag?.trim().replace(/^#/, '');
    setData((prev) => {
      pushUndo(prev.transactions);
      return {
        ...prev,
        transactions: prev.transactions.map((t) => {
          if (!idSet.has(t.id)) return t;
          const nextTags = cleanTag
            ? Array.from(new Set([...(t.tags ?? []), cleanTag]))
            : t.tags;
          const card = t.cardId ? prev.cards.find((c) => c.id === t.cardId) : undefined;
          const isCreditPurchase =
            t.type === 'expense' && (t.paymentMethod === 'credit' || card?.kind === 'credit');
          // Protect credit card purchase status from blind bulk status flips
          const safePatch =
            isCreditPurchase && patch.status !== undefined
              ? { ...patch, status: t.status }
              : patch;
          return {
            ...t,
            ...safePatch,
            tags: nextTags,
            ...(options?.confirmReview ? { needsReview: false } : {}),
          };
        }),
      };
    });
    showToast(`${ids.length} movimentação(ões) atualizada(s) em lote.`, true);
  };

  const deleteTransaction = (id: string) => {
    setData((prev) => {
      pushUndo(prev.transactions);
      return { ...prev, transactions: prev.transactions.filter((t) => t.id !== id) };
    });
    showToast('Movimentação removida.', true);
  };

  const deleteTransactionsBatch = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setData((prev) => {
      pushUndo(prev.transactions);
      return { ...prev, transactions: prev.transactions.filter((t) => !idSet.has(t.id)) };
    });
    showToast(`${ids.length} movimentação(ões) removida(s).`, true);
  };

  const duplicateTransaction = (id: string) => {
    const found = data.transactions.find((t) => t.id === id);
    if (!found) return;
    const copy: Transaction = {
      ...found,
      id: generateId('tx'),
      date: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => {
      pushUndo(prev.transactions);
      return { ...prev, transactions: [copy, ...prev.transactions] };
    });
    showToast('Movimentação duplicada para hoje.', true);
  };

  const toggleTransactionStatus = (id: string) => {
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => {
        if (t.id !== id) return t;
        const nextStatus = t.status === 'completed' ? ('pending' as const) : ('completed' as const);
        return {
          ...t,
          status: nextStatus,
          paymentSplits: t.paymentSplits
            ? t.paymentSplits.map((sp) =>
                sp.method === 'credit' ? { ...sp, status: nextStatus } : sp
              )
            : undefined,
        };
      }),
    }));
  };

  const payCardInvoice = (params: {
    cardId: string;
    cardName: string;
    dueDate?: string;
    amount: number;
    linkedAccountId?: string;
    txIds?: string[];
    date?: string;
    paymentMethod?: Transaction['paymentMethod'];
    description?: string;
  }) => {
    const todayISO = new Date().toISOString().slice(0, 10);
    const card = data.cards.find((c) => c.id === params.cardId);
    const resolvedDueDate =
      params.dueDate ||
      (card ? getActiveInvoiceDueDateISO(todayISO, card.dueDay) : todayISO);
    const targetDueYM = resolvedDueDate.slice(0, 7);
    const cleanAmount = Math.round(Math.max(0, params.amount) * 100) / 100;
    if (cleanAmount <= 0) return;

    // Locate pending credit expenses belonging to this invoice
    const invoicePendingTxs = data.transactions.filter((t) => {
      if (params.txIds && params.txIds.length > 0) return params.txIds.includes(t.id);
      if (t.cardId !== params.cardId || t.type !== 'expense' || t.status !== 'pending') return false;
      if (t.paymentMethod === 'debit') return false;
      const txDueYM = card
        ? computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7)
        : t.date.slice(0, 7);
      return txDueYM === targetDueYM;
    });

    const pendingTotal = invoicePendingTxs.reduce((s, t) => s + t.amount, 0);
    const priorPartialPaid = data.transactions
      .filter((t) => {
        if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== params.cardId) {
          return false;
        }
        if (!t.tags.includes('fatura_parcial')) return false;
        const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
        return !ymTag || ymTag === `fatura_ym:${targetDueYM}`;
      })
      .reduce((s, t) => s + t.amount, 0);

    const remainingBefore = Math.max(0, Math.round((pendingTotal - priorPartialPaid) * 100) / 100);
    const isPartial = remainingBefore > 0 && cleanAmount < remainingBefore - 0.01;
    const idSet = new Set(invoicePendingTxs.map((t) => t.id));

    const paymentTx: Transaction = {
      id: generateId('tx'),
      description:
        params.description?.trim() ||
        (isPartial
          ? `Pagamento Parcial Fatura ${params.cardName}`
          : `Pagamento Fatura ${params.cardName}`),
      amount: cleanAmount,
      type: 'invoice_payment',
      categoryId: 'cat_outros',
      date: params.date || todayISO,
      status: 'completed',
      paymentMethod: params.paymentMethod || 'pix',
      accountId: params.linkedAccountId || card?.linkedAccountId || data.accounts[0]?.id,
      cardId: params.cardId,
      tags: isPartial
        ? ['fatura', 'fatura_parcial', `fatura_ym:${targetDueYM}`]
        : ['fatura', `fatura_ym:${targetDueYM}`],
      notes: isPartial
        ? `Pagamento parcial da fatura (restante: ${(remainingBefore - cleanAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`
        : `Fatura com vencimento em ${resolvedDueDate}`,
      createdAt: new Date().toISOString(),
    };

    setData((prev) => {
      pushUndo(prev.transactions);
      const updated = prev.transactions.map((t) => {
        if (!isPartial && t.paymentSplits && t.paymentSplits.length > 0) {
          const txDueYM = card
            ? computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7)
            : t.date.slice(0, 7);
          const hasMatchingCreditSplit =
            txDueYM === targetDueYM &&
            t.paymentSplits.some(
              (sp) => sp.method === 'credit' && sp.cardId === params.cardId && (sp.status ?? t.status) === 'pending'
            );
          if (hasMatchingCreditSplit) {
            const nextSplits = t.paymentSplits.map((sp) =>
              sp.method === 'credit' && sp.cardId === params.cardId
                ? { ...sp, status: 'completed' as const }
                : sp
            );
            const allCompleted = nextSplits.every((sp) => (sp.status ?? t.status) === 'completed');
            return {
              ...t,
              paymentSplits: nextSplits,
              status: allCompleted ? ('completed' as const) : t.status,
            };
          }
        }
        if (!isPartial && idSet.has(t.id)) {
          return { ...t, status: 'completed' as const };
        }
        // When the invoice is fully settled, clear 'fatura_parcial' tag from prior partial payments of this billing cycle
        if (
          !isPartial &&
          t.type === 'invoice_payment' &&
          t.cardId === params.cardId &&
          t.tags.includes('fatura_parcial')
        ) {
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          if (!ymTag || ymTag === `fatura_ym:${targetDueYM}`) {
            return { ...t, tags: t.tags.filter((tag) => tag !== 'fatura_parcial') };
          }
        }
        return t;
      });
      return {
        ...prev,
        transactions: [paymentTx, ...updated],
      };
    });

    showToast(
      isPartial
        ? `Pagamento parcial de ${cleanAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} abatido da fatura ${params.cardName}.`
        : `Fatura ${params.cardName} quitada (${invoicePendingTxs.length} lançamento(s) marcado(s) como Pago).`,
      true
    );
  };

  const undoLastAction = () => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const last = stack[stack.length - 1];
      setData((prev) => ({
        ...prev,
        ...(last.transactions !== undefined ? { transactions: last.transactions } : {}),
        ...(last.investments !== undefined ? { investments: last.investments } : {}),
      }));
      setToast({ id: generateId('toast'), text: 'Última ação desfeita.' });
      return stack.slice(0, -1);
    });
  };

  const addAccount = (acc: Omit<BankAccount, 'id'>) => {
    setData((prev) => ({
      ...prev,
      accounts: pruneUnusedDefaultAccount(
        [...prev.accounts, { ...acc, id: generateId('acc') }],
        prev.transactions
      ),
    }));
    showToast('Conta bancária adicionada.');
  };

  const updateAccount = (acc: BankAccount) => {
    setData((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === acc.id ? acc : a)),
    }));
    showToast(`Conta ${acc.name} atualizada.`);
  };

  const deleteAccount = (id: string) => {
    setData((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== id),
    }));
    showToast('Conta removida.');
  };

  const reconcileAccountBalance = (accountId: string, actualBalanceToday: number) => {
    const targetAcc = data.accounts.find((a) => a.id === accountId) ?? data.accounts[0];
    if (!targetAcc) return;
    const currentComputed = getAccountBalance(targetAcc.id);
    const delta = actualBalanceToday - currentComputed;
    const nextInitial = Math.round((targetAcc.initialBalance + delta) * 100) / 100;

    setData((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === targetAcc.id ? { ...a, initialBalance: nextInitial } : a
      ),
    }));

    showToast(
      `Saldo da conta ajustado para ${actualBalanceToday.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })}.`
    );
  };

  const addCard = (card: Omit<BankCard, 'id'>) => {
    const cleanName = formatCardNameTitleCase(card.name) || card.name;
    const newCard: BankCard = { ...card, name: cleanName, id: generateId('card') };
    setData((prev) => ({ ...prev, cards: [...prev.cards, newCard] }));
    showToast(`Cartão ${cleanName} adicionado.`);
  };

  const updateCard = (card: BankCard) => {
    const cleanName = formatCardNameTitleCase(card.name) || card.name;
    const normalizedCard: BankCard = { ...card, name: cleanName };
    setData((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === card.id ? normalizedCard : c)),
    }));
    showToast(`Cartão ${cleanName} atualizado.`);
  };

  const deleteCard = (id: string) => {
    setData((prev) => ({
      ...prev,
      cards: prev.cards.filter((c) => c.id !== id),
    }));
    if (selectedCardId === id) setSelectedCardId(null);
    showToast('Cartão removido.');
  };

  const addCategory = (cat: Omit<Category, 'id'>) => {
    setData((prev) => ({
      ...prev,
      categories: [...prev.categories, { ...cat, id: generateId('cat') }],
    }));
    showToast(`Categoria "${cat.name}" criada.`);
  };

  const updateCategoryBudget = (categoryId: string, monthlyBudget: number, yearMonth?: string) => {
    const clean = Math.max(0, Math.round(monthlyBudget * 100) / 100);
    const currentYM = new Date().toISOString().slice(0, 7);
    const targetYM = yearMonth || currentYM;

    setData((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => {
        if (c.id !== categoryId) return c;
        const baseMap: Record<string, number> = c.monthlyBudgets
          ? { ...c.monthlyBudgets }
          : (c.monthlyBudget ?? 0) > 0 && targetYM !== currentYM
          ? { [currentYM]: c.monthlyBudget ?? 0 }
          : {};
        baseMap[targetYM] = clean;
        return {
          ...c,
          monthlyBudgets: baseMap,
          monthlyBudget: targetYM === currentYM ? clean : c.monthlyBudget,
        };
      }),
    }));
  };

  const setMonthCategoryBudgets = (
    yearMonth: string,
    values: Record<string, number>,
    toastMsg?: string
  ) => {
    const currentYM = new Date().toISOString().slice(0, 7);
    setData((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => {
        if (c.type !== 'expense') return c;
        const nextVal = Math.max(0, Math.round((values[c.id] ?? 0) * 100) / 100);
        const baseMap: Record<string, number> = c.monthlyBudgets
          ? { ...c.monthlyBudgets }
          : (c.monthlyBudget ?? 0) > 0 && yearMonth !== currentYM
          ? { [currentYM]: c.monthlyBudget ?? 0 }
          : {};
        baseMap[yearMonth] = nextVal;
        return {
          ...c,
          monthlyBudgets: baseMap,
          monthlyBudget: yearMonth === currentYM ? nextVal : c.monthlyBudget,
        };
      }),
    }));
    if (toastMsg) showToast(toastMsg);
  };

  const addGoal = (goal: Omit<FinancialGoal, 'id'>) => {
    setData((prev) => ({
      ...prev,
      goals: [...prev.goals, { ...goal, id: generateId('goal'), entries: goal.entries ?? [] }],
    }));
    showToast(`Meta "${goal.name}" adicionada.`);
  };

  const updateGoal = (goal: FinancialGoal) => {
    setData((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === goal.id ? goal : g)),
    }));
    showToast(`Meta "${goal.name}" atualizada.`);
  };

  const deleteGoal = (id: string) => {
    setData((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
    showToast('Meta removida.');
  };

  const updateGoalProgress = (id: string, delta: number) => {
    setData((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === id ? { ...g, currentAmount: Math.max(0, g.currentAmount + delta) } : g
      ),
    }));
    showToast('Progresso da meta atualizado.');
  };

  const addGoalEntry = (goalId: string, entry: Omit<GoalEntry, 'id'>) => {
    const newEntry: GoalEntry = { ...entry, id: generateId('ge') };
    setData((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => {
        if (g.id !== goalId) return g;
        const delta = (entry.contribution || 0) + (entry.interest || 0);
        return {
          ...g,
          currentAmount: Math.max(0, g.currentAmount + delta),
          entries: [newEntry, ...(g.entries ?? [])],
        };
      }),
    }));
    showToast('Aporte / rendimento registrado na meta.');
  };

  const savingsTargetPct = data.savingsTargetPct ?? 30;
  const setSavingsTargetPct = (pct: number) => {
    setData((prev) => ({ ...prev, savingsTargetPct: Math.min(90, Math.max(5, pct)) }));
  };

  const monthlyBudgetOverride = data.monthlyBudgetOverride;
  const setMonthlyBudgetOverride = (val: number | undefined) => {
    const clean = val !== undefined && val > 0 ? Math.round(val * 100) / 100 : undefined;
    setData((prev) => ({ ...prev, monthlyBudgetOverride: clean }));
    showToast(
      clean !== undefined
        ? `Orçamento mensal atualizado para ${clean.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`
        : 'Teto livre voltou a acompanhar sua renda mensal.'
    );
  };

  const budgetMode: 'planning' | 'custom' = data.budgetMode ?? 'planning';
  const setBudgetMode = (mode: 'planning' | 'custom') => {
    setData((prev) => ({ ...prev, budgetMode: mode }));
  };

  const creditDateBasis: 'auto' | 'purchase' | 'invoice' = data.creditDateBasis ?? 'auto';
  const setCreditDateBasis = (basis: 'auto' | 'purchase' | 'invoice') => {
    setData((prev) => ({ ...prev, creditDateBasis: basis }));
  };

  const investments = data.investments ?? [];
  const stockTrades = data.stockTrades ?? [];
  const optionTrades = data.optionTrades ?? [];
  const operationalCosts = data.operationalCosts ?? DEFAULT_OPERATIONAL_COSTS;

  const setOperationalCosts = (next: OperationalCostState) => {
    setData((prev) => ({ ...prev, operationalCosts: next }));
  };

  const savedPlaces = data.savedPlaces ?? [];

  const setPluggyConfig = (cfg: PluggyConfig | undefined) => {
    dataRef.current = { ...dataRef.current, pluggyConfig: cfg };
    setData((prev) => ({ ...prev, pluggyConfig: cfg }));
  };

  const applyPluggySync = (
    payload: PluggySyncResponse,
    options?: { sendNewTxsToReview?: boolean; silentToast?: boolean }
  ): PluggySyncResult => {
    const sendToReview = options?.sendNewTxsToReview !== false;
    const silentToast = options?.silentToast === true;
    let addedAccounts = 0;
    let updatedAccounts = 0;
    let addedCards = 0;
    let addedTransactions = 0;
    let skippedDuplicates = 0;
    let syncedInvestments = 0;
    const queuedConflicts: PendingOpenFinanceInvestmentConflict[] = [];

    const inferPluggyCategory = (
      type: 'income' | 'expense',
      description: string,
      hint?: string,
      merchant?: string,
      places: SavedPlace[] = [],
      history: Transaction[] = []
    ): string => {
      const cleanStr = (s: string) =>
        s
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

      const descNorm = cleanStr(description);
      const merchNorm = cleanStr(merchant ?? '');
      const text = cleanStr(`${description} ${merchant ?? ''} ${hint ?? ''}`);

      // 1. Check user's learned SavedPlaces first (highest priority)
      for (const p of places) {
        if (!p.defaultCategoryId) continue;
        const pNorm = cleanStr(p.name);
        if (pNorm.length >= 3 && (descNorm.includes(pNorm) || (merchNorm && merchNorm.includes(pNorm)))) {
          return p.defaultCategoryId;
        }
      }

      // 2. Learn from user's own confirmed history (same merchant or matching core description)
      const coreDesc = descNorm.replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
      for (const h of history) {
        if (h.needsReview || h.type !== type) continue;
        const hMerch = cleanStr(h.merchant ?? '');
        const hDesc = cleanStr(h.description).replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
        if (
          (merchNorm.length >= 3 && hMerch && (hMerch === merchNorm || hMerch.includes(merchNorm) || merchNorm.includes(hMerch))) ||
          (coreDesc.length >= 5 && hDesc.length >= 5 && (hDesc === coreDesc || hDesc.startsWith(coreDesc.slice(0, 14))))
        ) {
          return h.categoryId;
        }
      }

      if (type === 'income') {
        if (/rendimento|dividendo|jcp|juros|aluguel|provento|interest|dividend|yield/.test(text)) {
          return 'cat_rec_passiva';
        }
        return 'cat_rec_ativa';
      }

      // 3. Rich Brazilian merchants + Pluggy categories (PT & EN)
      if (/supermercado|mercado|atacad|assai|carrefour|pao de acucar|extra|dia |hortifruti|sacolao|padaria|panific|restaurante|ifood|rappi|ze delivery|lanche|hamburg|pizza|sushi|cafe|starbucks|mcdonald|burger king|acougue|food|grocer|dining|bakery/.test(text)) {
        return 'cat_alimentacao';
      }
      if (/uber|99app|99pop|99 |taxi|cabify|posto|combustivel|gasolina|etanol|shell|ipiranga|petrobras|estacionamento|estapar|sem parar|veloe|pedagio|bilhete unico|metro|onibus|oficina|mecanica|ipva|transport|fuel|parking|automotive/.test(text)) {
        return 'cat_transporte';
      }
      if (/aluguel|quintoandar|condominio|luz|energia|enel|cpfl|cemig|light|agua|sabesp|sanepar|gas|comgas|iptu|internet|vivo|claro|tim |oi |net |celular|telefone|diarista|faxina|housing|utilities|telecom|rent/.test(text)) {
        return 'cat_moradia';
      }
      if (/farmacia|drogasil|droga raia|drogaria|pague menos|panvel|medico|dentista|clinica|hospital|laboratorio|fleury|exame|unimed|amil|sulamerica|bradesco saude|psicolog|barbearia|salao|estetica|boticario|sephora|saude|health|pharmacy|medical/.test(text)) {
        return 'cat_saude';
      }
      if (/curso|faculdade|universidade|escola|colegio|udemy|alura|coursera|ingles|livraria|saraiva|amazon kindle|papelaria|kalunga|educacao|education|school|tuition/.test(text)) {
        return 'cat_educacao';
      }
      if (/netflix|spotify|disney|hbo|max |prime video|youtube|apple\.com|google one|icloud|chatgpt|openai|cinema|cinemark|ingresso|steam|playstation|xbox|nintendo|smart fit|bluefit|academia|gympass|wellhub|bar |pub |balada|viagem|airbnb|booking|latam|gol |azul |hotel|lazer|entertainment|leisure|streaming|subscription|travel/.test(text)) {
        return 'cat_lazer';
      }
      if (/roupa|renner|zara|riachuelo|c&a|cea |hering|nike|adidas|centauro|netshoes|shein|calcado|tenis|vestuario|clothing|apparel|fashion/.test(text)) {
        return 'cat_vestuario';
      }
      if (/petz|cobasi|petlove|pet shop|petshop|racao|veterinari|pet/.test(text)) {
        return 'cat_pet';
      }
      if (/amazon|mercado livre|mercadolivre|shopee|magalu|magazine luiza|kabum|casas bahia|fast shop|eletro|presente|seguro|previdencia|imposto|shopping|electronics/.test(text)) {
        return 'cat_outros';
      }
      return 'cat_diversos';
    };

    const VALID_INSTITUTIONS = new Set([
      'itau',
      'nubank',
      'btg',
      'santander',
      'bradesco',
      'bb',
      'caixa',
      'inter',
      'c6',
      'outro',
    ]);
    const INST_COLORS: Record<string, string> = {
      itau: '#ec7000',
      nubank: '#820ad1',
      btg: '#001e62',
      santander: '#ec0000',
      bradesco: '#cc092f',
      bb: '#f7d117',
      caixa: '#005ca9',
      inter: '#ff7a00',
      c6: '#242424',
      outro: '#8b5cf6',
    };

    const normText = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const prev = dataRef.current;
    pushUndo(prev.transactions);
    const nextAccounts = [...prev.accounts];
    const nextCards = [...prev.cards];
    const nextInvestments = [...(prev.investments ?? [])];
    const pluggyAccIdToVioraAccId = new Map<string, string>();
    const pluggyCardIdToVioraCardId = new Map<string, string>();

      // Helper: net cashflow of completed transactions on a bank account (including paymentSplits)
      const getCompletedTxNetForAcc = (accountId: string, txList: Transaction[]): number => {
        let net = 0;
        for (const tx of txList) {
          if (tx.type === 'expense' && tx.paymentSplits && tx.paymentSplits.length > 0) {
            for (const sp of tx.paymentSplits) {
              if ((sp.status ?? tx.status) !== 'completed') continue;
              if (sp.method === 'credit') continue;
              if ((sp.accountId ?? tx.accountId) === accountId) {
                net -= sp.amount;
              }
            }
            continue;
          }
          if (tx.status !== 'completed') continue;
          if (tx.accountId === accountId) {
            if (tx.type === 'income') net += tx.amount;
            else if (tx.type === 'expense' && tx.paymentMethod !== 'credit') net -= tx.amount;
            else if (tx.type === 'transfer' || tx.type === 'invoice_payment') net -= tx.amount;
          }
          if (tx.type === 'transfer' && tx.toAccountId === accountId) {
            net += tx.amount;
          }
        }
        return net;
      };

      // 1. Merge Bank Accounts (official Open Finance balances will be reconciled AFTER merging new transactions!)
      const officialBalancesByAccId = new Map<string, number>();
      for (const pAcc of payload.accounts ?? []) {
        const inst = (VALID_INSTITUTIONS.has(pAcc.institution) ? pAcc.institution : 'outro') as BankAccount['institution'];
        const existingIdx = nextAccounts.findIndex(
          (a) =>
            a.pluggyId === pAcc.pluggyId ||
            (inst !== 'outro' && a.institution === inst && normText(a.name).includes(inst))
        );
        if (existingIdx >= 0) {
          const ex = nextAccounts[existingIdx];
          nextAccounts[existingIdx] = {
            ...ex,
            name: ex.name.length > 26 ? pAcc.name : ex.name,
            pluggyId: pAcc.pluggyId,
          };
          pluggyAccIdToVioraAccId.set(pAcc.pluggyId, ex.id);
          officialBalancesByAccId.set(ex.id, pAcc.balance);
          updatedAccounts += 1;
        } else {
          const newAcc: BankAccount = {
            id: generateId('acc'),
            name: pAcc.name,
            institution: inst,
            type: pAcc.subtype === 'savings' ? 'savings' : 'checking',
            initialBalance: Math.round(pAcc.balance * 100) / 100,
            color: INST_COLORS[inst] || '#8b5cf6',
            pluggyId: pAcc.pluggyId,
          };
          nextAccounts.push(newAcc);
          pluggyAccIdToVioraAccId.set(pAcc.pluggyId, newAcc.id);
          officialBalancesByAccId.set(newAcc.id, pAcc.balance);
          addedAccounts += 1;
        }
      }

      // 2. Merge Credit Cards & auto-link each card to its same-bank Open Finance account
      for (const pCard of payload.cards ?? []) {
        const inst = (VALID_INSTITUTIONS.has(pCard.institution) ? pCard.institution : 'outro') as BankCard['institution'];
        const cleanCardName = formatCardNameTitleCase(pCard.name) || pCard.name;
        const matchingBankAcc =
          (inst !== 'outro'
            ? nextAccounts.find((a) => a.pluggyId && a.institution === inst) ??
              nextAccounts.find((a) => a.institution === inst)
            : undefined) ?? nextAccounts[0];

        const existingIdx = nextCards.findIndex(
          (c) =>
            c.pluggyId === pCard.pluggyId ||
            (pCard.lastFour && c.lastFour === pCard.lastFour) ||
            (!c.pluggyId && inst !== 'outro' && c.institution === inst)
        );
        if (existingIdx >= 0) {
          const ex = nextCards[existingIdx];
          const shouldRelink =
            matchingBankAcc &&
            (!ex.linkedAccountId || ex.linkedAccountId === 'acc_default') &&
            matchingBankAcc.id !== 'acc_default';
          const shouldUpgradeName =
            ex.name === ex.name.toLowerCase() ||
            (ex.institution === 'outro' && inst !== 'outro');
          nextCards[existingIdx] = {
            ...ex,
            name: shouldUpgradeName ? cleanCardName : formatCardNameTitleCase(ex.name) || ex.name,
            institution: ex.institution === 'outro' && inst !== 'outro' ? inst : ex.institution,
            pluggyId: pCard.pluggyId,
            limit: pCard.limit > 0 ? pCard.limit : ex.limit,
            lastFour: pCard.lastFour ?? ex.lastFour,
            closingDay: pCard.hasExactDates && pCard.closingDay ? pCard.closingDay : ex.closingDay,
            dueDay: pCard.hasExactDates && pCard.dueDay ? pCard.dueDay : ex.dueDay,
            openFinanceBalance: Math.round(Math.abs(pCard.balance || 0) * 100) / 100,
            linkedAccountId: shouldRelink ? matchingBankAcc.id : ex.linkedAccountId ?? matchingBankAcc?.id,
          };
          pluggyCardIdToVioraCardId.set(pCard.pluggyId, ex.id);
        } else {
          const newCard: BankCard = {
            id: generateId('card'),
            name: cleanCardName,
            institution: inst,
            kind: 'credit',
            brand: (['visa', 'mastercard', 'elo', 'amex'].includes(pCard.brand)
              ? pCard.brand
              : 'mastercard') as BankCard['brand'],
            limit: pCard.limit > 0 ? pCard.limit : 5000,
            closingDay: pCard.closingDay || 25,
            dueDay: pCard.dueDay || 5,
            lastFour: pCard.lastFour,
            openFinanceBalance: Math.round(Math.abs(pCard.balance || 0) * 100) / 100,
            linkedAccountId: matchingBankAcc?.id,
            pluggyId: pCard.pluggyId,
          };
          nextCards.push(newCard);
          pluggyCardIdToVioraCardId.set(pCard.pluggyId, newCard.id);
          addedCards += 1;
        }
      }

      // 3. Merge Transactions (deduplicate + repair previously misclassified Open Finance card transactions)
      const repairedPrevTxs = [...prev.transactions];
      const existingPluggyTagToIdx = new Map<string, number>();
      const dismissedSet = new Set<string>(prev.pluggyConfig?.dismissedPluggyIds ?? []);
      const existingFingerprints = new Set<string>();
      for (let idx = 0; idx < repairedPrevTxs.length; idx++) {
        const t = repairedPrevTxs[idx];
        for (const tag of t.tags ?? []) {
          if (tag.startsWith('pluggy:')) existingPluggyTagToIdx.set(tag, idx);
        }
        const fp = `${t.date}|${t.type}|${Math.round(t.amount * 100)}|${normText(t.description).slice(0, 18)}`;
        existingFingerprints.add(fp);
      }

      const dayDiff = (isoA: string, isoB: string) => {
        const a = new Date(`${isoA}T12:00:00`).getTime();
        const b = new Date(`${isoB}T12:00:00`).getTime();
        return Math.abs(a - b) / (1000 * 60 * 60 * 24);
      };

      const newTxs: Transaction[] = [];
      const nowIso = new Date().toISOString();
      for (const pTx of payload.transactions ?? []) {
        const pTag = `pluggy:${pTx.pluggyId}`;
        const pCents = Math.round(pTx.amount * 100);
        const linkedCardId = pTx.isCreditCard
          ? pluggyCardIdToVioraCardId.get(pTx.pluggyAccountId)
          : undefined;
        const linkedCard = linkedCardId ? nextCards.find((c) => c.id === linkedCardId) : undefined;
        const linkedAccId = !pTx.isCreditCard
          ? pluggyAccIdToVioraAccId.get(pTx.pluggyAccountId) ?? nextAccounts[0]?.id
          : linkedCard?.linkedAccountId ?? nextAccounts[0]?.id;
        const pm = (['credit', 'debit', 'pix', 'cash', 'transfer', 'boleto'].includes(pTx.paymentMethod)
          ? pTx.paymentMethod
          : pTx.isCreditCard
          ? 'credit'
          : 'debit') as Transaction['paymentMethod'];
        const computedStatus =
          pTx.type === 'expense' && pm === 'credit'
            ? resolveCreditExpenseStatus(pTx.date, linkedCard)
            : pTx.status;

        // If already imported via Pluggy, repair any misclassified credit card tx (type/cardId/status) instead of blindly skipping
        const existingPluggyIdx = existingPluggyTagToIdx.get(pTag);
        if (existingPluggyIdx !== undefined) {
          const ex = repairedPrevTxs[existingPluggyIdx];
          if (pTx.isCreditCard && ex) {
            const needsTypeFix = pTx.type === 'expense' && ex.type === 'income';
            const needsCardFix = Boolean(linkedCardId && ex.cardId !== linkedCardId);
            const needsPmFix = ex.paymentMethod !== 'credit';
            const manuallyPaid = (ex.tags ?? []).includes('fatura_paga_manual');
            const needsStatusFix = !manuallyPaid && pTx.type === 'expense' && ex.status !== computedStatus;
            if (needsTypeFix || needsCardFix || needsPmFix || needsStatusFix) {
              repairedPrevTxs[existingPluggyIdx] = {
                ...ex,
                type: needsTypeFix ? 'expense' : ex.type,
                categoryId: needsTypeFix
                  ? inferPluggyCategory(
                      'expense',
                      pTx.description,
                      pTx.categoryHint,
                      pTx.merchant,
                      prev.savedPlaces ?? [],
                      repairedPrevTxs
                    )
                  : ex.categoryId,
                cardId: linkedCardId ?? ex.cardId,
                paymentMethod: 'credit',
                status: needsStatusFix ? computedStatus : ex.status,
              };
            }
          }
          skippedDuplicates += 1;
          continue;
        }

        const fp = `${pTx.date}|${pTx.type}|${pCents}|${normText(pTx.description).slice(0, 18)}`;
        const isBankInvoicePaymentDesc =
          !pTx.isCreditCard &&
          pTx.type === 'expense' &&
          /pagamentofatura|pagtofatura|faturacartao|pagamentocartao|pagamentodefat/.test(
            normText(pTx.description)
          );
        const matchesManual = repairedPrevTxs.some(
          (t) =>
            (t.type === pTx.type || (isBankInvoicePaymentDesc && t.type === 'invoice_payment')) &&
            Math.round(t.amount * 100) === pCents &&
            dayDiff(t.date, pTx.date) <= (isBankInvoicePaymentDesc ? 5 : 2)
        );
        if (
          dismissedSet.has(pTx.pluggyId) ||
          existingFingerprints.has(fp) ||
          matchesManual
        ) {
          skippedDuplicates += 1;
          continue;
        }
        existingPluggyTagToIdx.set(pTag, -1);
        existingFingerprints.add(fp);

        const status = computedStatus;

        const instObj =
          pTx.installmentNumber && pTx.totalInstallments && pTx.totalInstallments > 1
            ? {
                current: pTx.installmentNumber,
                total: pTx.totalInstallments,
                groupId: `pluggy_grp_${pTx.pluggyAccountId}_${normText(pTx.description).slice(0, 12)}`,
              }
            : undefined;

        const normDesc = normText(pTx.description);
        const isInvestmentRedemption =
          !pTx.isCreditCard &&
          pTx.type === 'income' &&
          /resgate|caixinha|rdb|cdb|aplicacaoresg/.test(normDesc) &&
          !/rendimento|dividendo|juros/.test(normDesc);
        const isInvestmentDeposit =
          !pTx.isCreditCard &&
          pTx.type === 'expense' &&
          /aplicacao|caixinha|rdb|cdb|guardardinheiro|investimento/.test(normDesc);

        let resolvedType: Transaction['type'] = pTx.type;
        let resolvedCategoryId = inferPluggyCategory(
          pTx.type,
          pTx.description,
          pTx.categoryHint,
          pTx.merchant,
          prev.savedPlaces ?? [],
          prev.transactions
        );
        let txAccountId: string | undefined = linkedAccId;
        let txToAccountId: string | undefined = undefined;
        let txCardId = linkedCardId;
        const extraTags: string[] = [];

        if (isBankInvoicePaymentDesc) {
          resolvedType = 'invoice_payment';
          resolvedCategoryId = 'cat_outros';
          extraTags.push('fatura');
          // Link to same-bank card when possible
          const bankCard = nextCards.find(
            (c) => c.linkedAccountId === linkedAccId || c.institution === pTx.institution
          );
          if (bankCard) txCardId = bankCard.id;
        } else if (isInvestmentRedemption) {
          resolvedType = 'transfer';
          resolvedCategoryId = 'cat_outros';
          txAccountId = undefined;
          txToAccountId = linkedAccId;
          extraTags.push('resgate', 'investimento');
        } else if (isInvestmentDeposit) {
          resolvedType = 'transfer';
          resolvedCategoryId = 'cat_outros';
          extraTags.push('aporte', 'investimento');
        }

        // Insert directly into transactions (auto-categorized) with needsReview flag so it immediately appears
        // in Dashboard, Movimentações, and Faturas while awaiting 1-click user confirmation
        newTxs.push({
          id: generateId('tx'),
          description: pTx.description,
          amount: Math.round(pTx.amount * 100) / 100,
          type: resolvedType,
          categoryId: resolvedCategoryId,
          date: pTx.date,
          status,
          paymentMethod: pm,
          accountId: txAccountId,
          toAccountId: txToAccountId,
          cardId: txCardId,
          merchant: pTx.merchant,
          tags: Array.from(new Set(['open_finance', pTag, ...extraTags])),
          notes: `Sincronizado via Open Finance (${pTx.bankName})`,
          installment: instObj,
          source: 'open_finance',
          needsReview: sendToReview,
          createdAt: nowIso,
        });
        addedTransactions += 1;
      }

      const mergedTransactions = [...newTxs, ...repairedPrevTxs];

      // Reconcile each Open Finance bank account's initialBalance AFTER merging new transactions
      // so displayed balance ALWAYS matches the official bank balance with zero double-subtraction!
      for (let i = 0; i < nextAccounts.length; i++) {
        const officialBal = officialBalancesByAccId.get(nextAccounts[i].id);
        if (officialBal === undefined) continue;
        const txNet = getCompletedTxNetForAcc(nextAccounts[i].id, mergedTransactions);
        nextAccounts[i] = {
          ...nextAccounts[i],
          initialBalance: Math.round((officialBal - txNet) * 100) / 100,
        };
      }

      // 4. Merge Investments with per-bank reconciliation (zero silent double-counting)
      const dismissedInvSet = new Set<string>(prev.pluggyConfig?.dismissedPluggyInvestmentIds ?? []);
      const todayISO = nowIso.slice(0, 10);
      const nextLastProfit: Record<string, number> = {
        ...(prev.pluggyConfig?.lastSyncedOpenFinanceProfit ?? {}),
      };
      const modes = prev.pluggyConfig?.investmentSyncModes ?? {};

      const upsertPluggyGroup = (pInvs: PluggySyncedInvestment[]) => {
        for (const pInv of pInvs) {
          const exIdx = nextInvestments.findIndex(
            (inv) =>
              inv.pluggyId === pInv.pluggyId ||
              (inv.pluggyId &&
                normText(inv.ticker) === normText(pInv.name) &&
                normText(inv.broker ?? '') === normText(pInv.broker))
          );
          const startDate = pInv.appliedDate || todayISO;
          const baseInvested = Math.max(0, pInv.invested > 0 ? pInv.invested : pInv.balance);
          const exactYield = Math.max(0, Math.round((pInv.balance - baseInvested) * 100) / 100);
          const noteSuffix =
            pInv.trancheCount && pInv.trancheCount > 1
              ? ` (${pInv.trancheCount} aplicações consolidadas)`
              : '';

          if (exIdx >= 0) {
            const ex = nextInvestments[exIdx];
            const cleanTicker = /SOCIEDADE DE CREDITO/i.test(ex.ticker) ? (pInv.code || pInv.name) : ex.ticker;
            const cleanBroker = !ex.broker || /meupluggy/i.test(ex.broker) ? pInv.broker : ex.broker;
            const updatedMovs: InvestmentMovement[] = [
              {
                id: ex.movements?.[0]?.id || generateId('imov'),
                type: 'aporte',
                amount: baseInvested,
                date: ex.appliedDate || startDate,
                note: `Saldo sincronizado via Open Finance${noteSuffix}`,
              },
              ...(exactYield > 0.009
                ? [
                    {
                      id: generateId('imov'),
                      type: 'rendimento' as const,
                      amount: exactYield,
                      date: todayISO,
                      note: 'Rendimento atualizado via Open Finance',
                    },
                  ]
                : []),
            ];
            nextInvestments[exIdx] = {
              ...ex,
              ticker: cleanTicker,
              broker: cleanBroker,
              pluggyId: pInv.pluggyId,
              averagePrice: ex.quantity > 0 ? Math.round((baseInvested / ex.quantity) * 100) / 100 : baseInvested,
              currentPrice: ex.quantity > 0 ? Math.round((pInv.balance / ex.quantity) * 100) / 100 : pInv.balance,
              previousYield: exactYield > 0 ? exactYield : ex.previousYield,
              cdiPercent: pInv.cdiPercent ?? ex.cdiPercent,
              lastYieldCalcDate: todayISO,
              movements: updatedMovs,
            };
            syncedInvestments += 1;
          } else {
            const movs: InvestmentMovement[] = [
              {
                id: generateId('imov'),
                type: 'aporte',
                amount: baseInvested,
                date: startDate,
                note: `Saldo sincronizado via Open Finance${noteSuffix}`,
              },
            ];
            if (exactYield > 0.009) {
              movs.push({
                id: generateId('imov'),
                type: 'rendimento',
                amount: exactYield,
                date: todayISO,
                note: 'Rendimento sincronizado via Open Finance',
              });
            }
            nextInvestments.unshift({
              id: generateId('inv'),
              pluggyId: pInv.pluggyId,
              assetClass: pInv.assetClass,
              ticker: pInv.code || pInv.name,
              broker: pInv.broker,
              sector: pInv.sector,
              quantity: 1,
              averagePrice: baseInvested,
              currentPrice: pInv.balance,
              previousYield: exactYield,
              cdiPercent: pInv.cdiPercent,
              appliedDate: startDate,
              lastYieldCalcDate: todayISO,
              movements: movs,
              notes: `Sincronizado via Open Finance (Meu Pluggy)${noteSuffix}`,
            });
            syncedInvestments += 1;
          }
        }
      };

      const byBroker = new Map<string, { label: string; list: PluggySyncedInvestment[] }>();
      for (const pInv of payload.investments ?? []) {
        if (dismissedInvSet.has(pInv.pluggyId)) continue;
        const bKey = normText(pInv.broker) || 'open_finance';
        const cur = byBroker.get(bKey);
        if (cur) {
          cur.list.push(pInv);
        } else {
          byBroker.set(bKey, { label: pInv.broker || 'Open Finance', list: [pInv] });
        }
      }

      for (const [bKey, group] of byBroker.entries()) {
        const mode = modes[bKey];
        const manualInvs = nextInvestments.filter(
          (inv) => !inv.pluggyId && normText(inv.broker ?? '') === bKey
        );
        const ofTotal = Math.round(group.list.reduce((s, x) => s + x.balance, 0) * 100) / 100;
        const ofProfit = Math.round(group.list.reduce((s, x) => s + Math.max(0, x.profit), 0) * 100) / 100;

        if (!mode && manualInvs.length > 0) {
          const manualTotal =
            Math.round(manualInvs.reduce((s, inv) => s + inv.quantity * inv.currentPrice, 0) * 100) / 100;
          queuedConflicts.push({
            brokerKey: bKey,
            brokerLabel: group.label,
            openFinanceInvestments: group.list,
            openFinanceTotal: ofTotal,
            openFinanceProfit: ofProfit,
            manualInvestments: manualInvs.map((inv) => ({
              id: inv.id,
              ticker: inv.ticker,
              currentValue: Math.round(inv.quantity * inv.currentPrice * 100) / 100,
            })),
            manualTotal,
          });
          continue;
        }

        if (mode === 'manual_only') {
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (nextInvestments[i].pluggyId && normText(nextInvestments[i].broker ?? '') === bKey) {
              nextInvestments.splice(i, 1);
            }
          }
          continue;
        }

        if (mode === 'official') {
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (!nextInvestments[i].pluggyId && normText(nextInvestments[i].broker ?? '') === bKey) {
              nextInvestments.splice(i, 1);
            }
          }
          upsertPluggyGroup(group.list);
          nextLastProfit[bKey] = ofProfit;
          continue;
        }

        if (mode === 'link_caixinhas') {
          // Remove duplicate Open Finance CDB card(s) for this broker and distribute only positive real yield deltas
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (nextInvestments[i].pluggyId && normText(nextInvestments[i].broker ?? '') === bKey) {
              nextInvestments.splice(i, 1);
            }
          }
          const prevProfit = nextLastProfit[bKey];
          const manualTotal = manualInvs.reduce((s, inv) => s + Math.max(0, inv.quantity * inv.currentPrice), 0);
          if (prevProfit !== undefined && ofProfit > prevProfit + 0.009 && manualTotal > 0 && manualInvs.length > 0) {
            const yieldDelta = Math.round((ofProfit - prevProfit) * 100) / 100;
            let remaining = yieldDelta;
            manualInvs.forEach((mInv, idx) => {
              const weight = Math.max(0, mInv.quantity * mInv.currentPrice) / manualTotal;
              const share =
                idx === manualInvs.length - 1
                  ? Math.round(remaining * 100) / 100
                  : Math.round(yieldDelta * weight * 100) / 100;
              remaining = Math.round((remaining - share) * 100) / 100;
              if (share <= 0) return;

              const targetIdx = nextInvestments.findIndex((x) => x.id === mInv.id);
              if (targetIdx < 0) return;
              const target = nextInvestments[targetIdx];
              const movs: InvestmentMovement[] = [
                ...(target.movements ?? []),
                {
                  id: generateId('imov'),
                  type: 'rendimento',
                  amount: share,
                  date: todayISO,
                  note: 'Rendimento automático via Open Finance',
                },
              ];
              const curTotal = target.quantity * target.currentPrice + share;
              nextInvestments[targetIdx] = {
                ...target,
                currentPrice:
                  target.quantity > 0 ? Math.round((curTotal / target.quantity) * 100) / 100 : curTotal,
                previousYield: Math.round(((target.previousYield ?? 0) + share) * 100) / 100,
                lastYieldCalcDate: todayISO,
                movements: movs,
              };
              syncedInvestments += 1;
            });
          }
          nextLastProfit[bKey] = ofProfit;
          continue;
        }

        // Default: new user (no manual investments at this bank) or 'keep_both'
        upsertPluggyGroup(group.list);
        nextLastProfit[bKey] = ofProfit;
      }

      const nextData: PersistedUserData = {
        ...prev,
        accounts: pruneUnusedDefaultAccount(nextAccounts, mergedTransactions),
        cards: nextCards,
        transactions: mergedTransactions,
        investments: nextInvestments,
        pluggyConfig: prev.pluggyConfig
          ? {
              ...prev.pluggyConfig,
              lastSyncedAt: payload.syncedAt || nowIso,
              lastSyncedOpenFinanceProfit: nextLastProfit,
            }
          : undefined,
      };
      dataRef.current = nextData;
      setData(nextData);

    if (queuedConflicts.length > 0) {
      setPendingInvestmentConflicts((prevConflicts) => {
        const merged = [...prevConflicts];
        for (const q of queuedConflicts) {
          const idx = merged.findIndex((c) => c.brokerKey === q.brokerKey);
          if (idx >= 0) merged[idx] = q;
          else merged.push(q);
        }
        return merged;
      });
    }
    if (!silentToast) {
      if (addedTransactions > 0) {
        showToast(
          `${addedTransactions} movimentação(ões) do Open Finance importada(s) com categoria automática — confirme quando quiser.`,
          true
        );
      } else if (queuedConflicts.length === 0) {
        showToast(
          `Open Finance sincronizado: contas e ${syncedInvestments} investimento(s) atualizados.`,
          false
        );
      }
    }

    return {
      addedAccounts,
      updatedAccounts,
      addedCards,
      addedTransactions,
      skippedDuplicates,
      syncedInvestments,
    };
  };

  const unreviewedOpenFinanceTxs = useMemo(
    () => data.transactions.filter((t) => Boolean(t.needsReview)),
    [data.transactions]
  );

  const confirmOpenFinanceTx = (
    txId: string,
    patch?: Partial<Pick<Transaction, 'description' | 'categoryId' | 'type' | 'notes'>>,
    options?: { learnRule?: boolean }
  ) => {
    const learn = options?.learnRule !== false;
    setData((prev) => {
      const target = prev.transactions.find((t) => t.id === txId);
      if (!target) return prev;
      const nextCatId = patch?.categoryId ?? target.categoryId;
      const nextDesc = patch?.description !== undefined ? patch.description.trim() || target.description : target.description;
      const nextType = patch?.type ?? target.type;
      const updatedTxs = prev.transactions.map((t) =>
        t.id === txId
          ? {
              ...t,
              ...patch,
              description: nextDesc,
              categoryId: nextCatId,
              type: nextType,
              needsReview: false,
            }
          : t
      );

      // Learn merchant/description -> category preference when category was edited
      let nextPlaces = prev.savedPlaces ?? [];
      if (learn && (nextType === 'expense' || nextType === 'income')) {
        const placeName = (target.merchant || nextDesc).trim();
        if (placeName.length >= 3 && placeName.length <= 42) {
          const existingIdx = nextPlaces.findIndex(
            (p) => p.name.toLowerCase() === placeName.toLowerCase()
          );
          if (existingIdx >= 0) {
            nextPlaces = nextPlaces.map((p, idx) =>
              idx === existingIdx ? { ...p, defaultCategoryId: nextCatId } : p
            );
          } else if (patch?.categoryId && patch.categoryId !== target.categoryId) {
            nextPlaces = [
              { id: generateId('plc'), name: placeName, defaultCategoryId: nextCatId },
              ...nextPlaces,
            ];
          }
        }
      }

      return {
        ...prev,
        transactions: updatedTxs,
        savedPlaces: nextPlaces,
      };
    });
  };

  const confirmAllOpenFinanceTxs = () => {
    const count = data.transactions.filter((t) => t.needsReview).length;
    if (count === 0) return;
    setData((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.needsReview ? { ...t, needsReview: false } : t)),
    }));
    setReviewModalOpen(false);
    showToast(`${count} lançamento(s) do Open Finance confirmado(s).`);
  };

  const linkOpenFinanceTxToManual = (openFinanceTxId: string, manualTxId: string) => {
    setData((prev) => {
      const ofTx = prev.transactions.find((t) => t.id === openFinanceTxId);
      const manualTx = prev.transactions.find((t) => t.id === manualTxId);
      if (!ofTx || !manualTx || openFinanceTxId === manualTxId) return prev;
      pushUndo(prev.transactions);

      const pluggyTag = (ofTx.tags ?? []).find((tag) => tag.startsWith('pluggy:'));
      const nextTxs = prev.transactions
        .filter((t) => t.id !== openFinanceTxId)
        .map((t) => {
          if (t.id !== manualTxId) return t;
          const nextTags = Array.from(
            new Set([...(t.tags ?? []), 'open_finance', ...(pluggyTag ? [pluggyTag] : [])])
          );
          return {
            ...t,
            tags: nextTags,
            cardId: ofTx.cardId ?? t.cardId,
            accountId: ofTx.accountId ?? t.accountId,
            paymentMethod: ofTx.cardId && ofTx.paymentMethod === 'credit' ? 'credit' : t.paymentMethod,
            needsReview: false,
          };
        });

      return { ...prev, transactions: nextTxs };
    });
    showToast('Lançamento vinculado ao registro manual sem duplicar.', true);
  };

  const dismissOpenFinanceTx = (txId: string) => {
    setData((prev) => {
      const target = prev.transactions.find((t) => t.id === txId);
      if (!target) return prev;
      pushUndo(prev.transactions);
      const pluggyTag = (target.tags ?? []).find((tag) => tag.startsWith('pluggy:'));
      const pluggyId = pluggyTag ? pluggyTag.replace('pluggy:', '') : undefined;
      const mergedDismissed = pluggyId
        ? Array.from(new Set([...(prev.pluggyConfig?.dismissedPluggyIds ?? []), pluggyId])).slice(-500)
        : prev.pluggyConfig?.dismissedPluggyIds;
      return {
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== txId),
        pluggyConfig: prev.pluggyConfig
          ? { ...prev.pluggyConfig, dismissedPluggyIds: mergedDismissed }
          : undefined,
      };
    });
    showToast('Lançamento ignorado e removido.', true);
  };

  const confirmPluggyReview = (
    selected: PendingOpenFinanceTx[],
    dismissedPluggyIds: string[],
    links: Array<{
      pluggyId: string;
      existingTxId: string;
      cardId?: string;
      accountId?: string;
      paymentMethod?: Transaction['paymentMethod'];
    }> = []
  ) => {
    const nowIso = new Date().toISOString();
    const linkedPluggyIds = new Set(links.map((l) => l.pluggyId));
    const linkByTxId = new Map(links.map((l) => [l.existingTxId, l]));

    const created: Transaction[] = selected
      .filter((item) => !linkedPluggyIds.has(item.pluggyId))
      .map((item) => ({
        id: generateId('tx'),
        description: item.description.trim() || 'Movimentação',
        amount: item.amount,
        type: item.type,
        categoryId: item.categoryId,
        date: item.date,
        status: item.status,
        paymentMethod: item.paymentMethod,
        accountId: item.accountId,
        cardId: item.cardId,
        merchant: item.merchant,
        tags: ['open_finance', `pluggy:${item.pluggyId}`],
        notes: `Sincronizado via Open Finance (${item.bankName})`,
        installment: item.installment,
        createdAt: nowIso,
      }));

    setData((prev) => {
      if (created.length > 0 || links.length > 0) pushUndo(prev.transactions);
      const updatedExisting =
        links.length > 0
          ? prev.transactions.map((tx) => {
              const lk = linkByTxId.get(tx.id);
              if (!lk) return tx;
              const nextTags = Array.from(
                new Set([...(tx.tags ?? []), 'open_finance', `pluggy:${lk.pluggyId}`])
              );
              return {
                ...tx,
                tags: nextTags,
                cardId: lk.cardId ?? tx.cardId,
                accountId: lk.accountId ?? tx.accountId,
                paymentMethod: lk.cardId && lk.paymentMethod === 'credit' ? 'credit' : tx.paymentMethod,
              };
            })
          : prev.transactions;

      const mergedDismissed = Array.from(
        new Set([...(prev.pluggyConfig?.dismissedPluggyIds ?? []), ...dismissedPluggyIds])
      ).slice(-500);
      return {
        ...prev,
        transactions: [...created, ...updatedExisting],
        pluggyConfig: prev.pluggyConfig
          ? { ...prev.pluggyConfig, dismissedPluggyIds: mergedDismissed }
          : undefined,
      };
    });

    setPendingPluggyReview([]);
    if (created.length > 0 && links.length > 0) {
      showToast(
        `${created.length} lançamento(s) adicionado(s) e ${links.length} vinculado(s) sem duplicar.`,
        true
      );
    } else if (links.length > 0) {
      showToast(
        `${links.length} movimentação(ões) vinculada(s) ao Open Finance sem duplicar valores.`,
        true
      );
    } else if (created.length > 0) {
      showToast(`${created.length} lançamento(s) do Open Finance adicionado(s) com sucesso.`, true);
    }
  };

  const clearPluggyReview = () => setPendingPluggyReview([]);

  const resolveInvestmentConflict = (brokerKey: string, mode: OpenFinanceInvestmentMode) => {
    const conflict = pendingInvestmentConflicts.find((c) => c.brokerKey === brokerKey);
    const nowIso = new Date().toISOString();
    const todayISO = nowIso.slice(0, 10);
    const normBroker = (s?: string) =>
      (s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    setData((prev) => {
      const nextInvestments = [...(prev.investments ?? [])];
      const nextModes: Record<string, OpenFinanceInvestmentMode> = {
        ...(prev.pluggyConfig?.investmentSyncModes ?? {}),
        [brokerKey]: mode,
      };
      const nextLastProfit: Record<string, number> = {
        ...(prev.pluggyConfig?.lastSyncedOpenFinanceProfit ?? {}),
      };

      if (conflict) {
        if (mode === 'official') {
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (!nextInvestments[i].pluggyId && normBroker(nextInvestments[i].broker) === brokerKey) {
              nextInvestments.splice(i, 1);
            }
          }
          for (const pInv of conflict.openFinanceInvestments) {
            const baseInvested = Math.max(0, pInv.invested > 0 ? pInv.invested : pInv.balance);
            const exactYield = Math.max(0, Math.round((pInv.balance - baseInvested) * 100) / 100);
            const noteSuffix =
              pInv.trancheCount && pInv.trancheCount > 1
                ? ` (${pInv.trancheCount} aplicações consolidadas)`
                : '';
            const movs: InvestmentMovement[] = [
              {
                id: generateId('imov'),
                type: 'aporte',
                amount: baseInvested,
                date: pInv.appliedDate || todayISO,
                note: `Saldo sincronizado via Open Finance${noteSuffix}`,
              },
              ...(exactYield > 0.009
                ? [
                    {
                      id: generateId('imov'),
                      type: 'rendimento' as const,
                      amount: exactYield,
                      date: todayISO,
                      note: 'Rendimento sincronizado via Open Finance',
                    },
                  ]
                : []),
            ];
            nextInvestments.unshift({
              id: generateId('inv'),
              pluggyId: pInv.pluggyId,
              assetClass: pInv.assetClass,
              ticker: pInv.code || pInv.name,
              broker: pInv.broker,
              sector: pInv.sector,
              quantity: 1,
              averagePrice: baseInvested,
              currentPrice: pInv.balance,
              previousYield: exactYield,
              cdiPercent: pInv.cdiPercent,
              appliedDate: pInv.appliedDate || todayISO,
              lastYieldCalcDate: todayISO,
              movements: movs,
              notes: `Sincronizado via Open Finance (Meu Pluggy)${noteSuffix}`,
            });
          }
          nextLastProfit[brokerKey] = conflict.openFinanceProfit;
        } else if (mode === 'link_caixinhas') {
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (nextInvestments[i].pluggyId && normBroker(nextInvestments[i].broker) === brokerKey) {
              nextInvestments.splice(i, 1);
            }
          }
          nextLastProfit[brokerKey] = conflict.openFinanceProfit;
        } else if (mode === 'manual_only') {
          for (let i = nextInvestments.length - 1; i >= 0; i--) {
            if (nextInvestments[i].pluggyId && normBroker(nextInvestments[i].broker) === brokerKey) {
              nextInvestments.splice(i, 1);
            }
          }
        } else if (mode === 'keep_both') {
          for (const pInv of conflict.openFinanceInvestments) {
            const exists = nextInvestments.some((x) => x.pluggyId === pInv.pluggyId);
            if (exists) continue;
            const baseInvested = Math.max(0, pInv.invested > 0 ? pInv.invested : pInv.balance);
            const exactYield = Math.max(0, Math.round((pInv.balance - baseInvested) * 100) / 100);
            const movs: InvestmentMovement[] = [
              {
                id: generateId('imov'),
                type: 'aporte',
                amount: baseInvested,
                date: pInv.appliedDate || todayISO,
                note: 'Saldo sincronizado via Open Finance',
              },
              ...(exactYield > 0.009
                ? [
                    {
                      id: generateId('imov'),
                      type: 'rendimento' as const,
                      amount: exactYield,
                      date: todayISO,
                      note: 'Rendimento sincronizado via Open Finance',
                    },
                  ]
                : []),
            ];
            nextInvestments.unshift({
              id: generateId('inv'),
              pluggyId: pInv.pluggyId,
              assetClass: pInv.assetClass,
              ticker: pInv.code || pInv.name,
              broker: pInv.broker,
              sector: pInv.sector,
              quantity: 1,
              averagePrice: baseInvested,
              currentPrice: pInv.balance,
              previousYield: exactYield,
              cdiPercent: pInv.cdiPercent,
              appliedDate: pInv.appliedDate || todayISO,
              lastYieldCalcDate: todayISO,
              movements: movs,
              notes: 'Sincronizado via Open Finance (Meu Pluggy)',
            });
          }
          nextLastProfit[brokerKey] = conflict.openFinanceProfit;
        }
      }

      return {
        ...prev,
        investments: nextInvestments,
        pluggyConfig: prev.pluggyConfig
          ? {
              ...prev.pluggyConfig,
              investmentSyncModes: nextModes,
              lastSyncedOpenFinanceProfit: nextLastProfit,
            }
          : undefined,
      };
    });

    setPendingInvestmentConflicts((prev) => prev.filter((c) => c.brokerKey !== brokerKey));

    const modeLabels: Record<OpenFinanceInvestmentMode, string> = {
      official: 'Open Finance oficial ativado',
      link_caixinhas: 'Caixinhas vinculadas ao rendimento automático do Open Finance',
      manual_only: 'Investimentos deste banco mantidos no modo manual',
      keep_both: 'Ativos manuais e Open Finance mantidos juntos',
    };
    showToast(`${conflict?.brokerLabel || 'Banco'}: ${modeLabels[mode]}.`, false);
  };

  const clearInvestmentConflicts = () => setPendingInvestmentConflicts([]);

  const setInvestmentSyncMode = (
    brokerKey: string,
    mode: OpenFinanceInvestmentMode | undefined
  ) => {
    setData((prev) => {
      if (!prev.pluggyConfig) return prev;
      const nextModes = { ...(prev.pluggyConfig.investmentSyncModes ?? {}) };
      if (!mode) {
        delete nextModes[brokerKey];
      } else {
        nextModes[brokerKey] = mode;
      }
      return {
        ...prev,
        pluggyConfig: {
          ...prev.pluggyConfig,
          investmentSyncModes: nextModes,
        },
      };
    });
    showToast('Preferência de sincronização de investimentos atualizada.', false);
  };

  const addSavedPlace = (name: string, defaultCategoryId?: string) => {
    const clean = name.trim();
    if (!clean) return;
    setData((prev) => {
      const existing = prev.savedPlaces ?? [];
      if (existing.some((p) => p.name.toLowerCase() === clean.toLowerCase())) return prev;
      return {
        ...prev,
        savedPlaces: [{ id: generateId('plc'), name: clean, defaultCategoryId }, ...existing],
      };
    });
    showToast(`Estabelecimento "${clean}" salvo.`);
  };

  const deleteSavedPlace = (id: string) => {
    setData((prev) => ({
      ...prev,
      savedPlaces: (prev.savedPlaces ?? []).filter((p) => p.id !== id),
    }));
  };

  const addInvestment = (asset: Omit<InvestmentAsset, 'id'>) => {
    const newId = generateId('inv');
    const seededMovements =
      asset.movements && asset.movements.length > 0
        ? asset.movements
        : ensureBaselineMovements({ ...asset, id: newId });

    setData((prev) => ({
      ...prev,
      investments: [
        { ...asset, id: newId, movements: seededMovements },
        ...(prev.investments ?? []),
      ],
    }));
    showToast(`Ativo ${asset.ticker} adicionado à carteira.`);
  };

  const updateInvestmentPrice = (id: string, currentPrice: number) => {
    setData((prev) => ({
      ...prev,
      investments: (prev.investments ?? []).map((inv) =>
        inv.id === id ? { ...inv, currentPrice: Math.max(0, currentPrice) } : inv
      ),
    }));
  };

  const addInvestmentYield = (id: string, yieldAmount: number) => {
    if (!yieldAmount) return;
    addInvestmentMovement(id, {
      type: 'rendimento',
      amount: Math.abs(yieldAmount),
      date: new Date().toISOString().slice(0, 10),
      note: 'Rendimento lançado',
    });
  };

  const addInvestmentMovement = (
    id: string,
    movement: Omit<InvestmentMovement, 'id'>,
    options?: { syncAccountId?: string; customDescription?: string }
  ) => {
    const asset = (data.investments ?? []).find((a) => a.id === id);
    if (!asset || movement.amount <= 0) return;

    const cleanAmount = Math.round(Math.abs(movement.amount) * 100) / 100;
    const newMov: InvestmentMovement = {
      ...movement,
      amount: cleanAmount,
      id: generateId('imov'),
    };

    const syncAccId = options?.syncAccountId;
    const customDesc = options?.customDescription?.trim();
    let linkedTx: Transaction | null = null;
    if (syncAccId && movement.type === 'resgate') {
      linkedTx = {
        id: generateId('tx'),
        description: customDesc || `Resgate — ${asset.ticker}`,
        amount: cleanAmount,
        type: 'transfer',
        categoryId: 'cat_outros',
        subcategory: 'Resgate de Investimentos',
        date: movement.date,
        status: 'completed',
        paymentMethod: 'transfer',
        accountId: undefined,
        toAccountId: syncAccId,
        tags: ['resgate', 'investimento'],
        notes: movement.note || `Resgate de ${asset.ticker} para conta`,
        createdAt: new Date().toISOString(),
      };
    } else if (syncAccId && movement.type === 'aporte') {
      linkedTx = {
        id: generateId('tx'),
        description: customDesc || `Aporte — ${asset.ticker}`,
        amount: cleanAmount,
        type: 'transfer',
        categoryId: 'cat_outros',
        subcategory: 'Aplicação em Investimento',
        date: movement.date,
        status: 'completed',
        paymentMethod: 'transfer',
        accountId: syncAccId,
        tags: ['aporte', 'investimento'],
        notes: movement.note || `Entrada em ${asset.ticker}`,
        createdAt: new Date().toISOString(),
      };
    } else if (syncAccId && movement.type === 'rendimento') {
      linkedTx = {
        id: generateId('tx'),
        description: customDesc || `Rendimento — ${asset.ticker}`,
        amount: cleanAmount,
        type: 'income',
        categoryId: 'cat_rec_passiva',
        subcategory: 'Rendimentos Renda Fixa',
        date: movement.date,
        status: 'completed',
        paymentMethod: 'transfer',
        accountId: syncAccId,
        tags: ['rendimento', 'investimento'],
        notes: movement.note || `Rendimento de ${asset.ticker}`,
        createdAt: new Date().toISOString(),
      };
    }

    setData((prev) => {
      if (linkedTx) pushUndo(prev.transactions);
      return {
        ...prev,
        investments: (prev.investments ?? []).map((inv) => {
          if (inv.id !== id) return inv;
          const baseMovs = ensureBaselineMovements(inv);
          const nextMovs = [...baseMovs, newMov];
          const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
          return {
            ...inv,
            movements: nextMovs,
            averagePrice: calc.averagePrice,
            currentPrice: calc.currentPrice,
            previousYield: calc.previousYield,
          };
        }),
        transactions: linkedTx ? [linkedTx, ...prev.transactions] : prev.transactions,
      };
    });

    const label =
      movement.type === 'aporte'
        ? 'Entrada (aporte)'
        : movement.type === 'resgate'
        ? 'Saída (resgate)'
        : 'Rendimento';
    showToast(`${label} registrado e saldo final recalculado.`, Boolean(linkedTx));
  };

  const updateInvestmentMovement = (
    id: string,
    movementId: string,
    patch: Partial<Omit<InvestmentMovement, 'id'>>
  ) => {
    setData((prev) => {
      pushInvestmentsUndo(prev.investments ?? []);
      return {
      ...prev,
      investments: (prev.investments ?? []).map((inv) => {
        if (inv.id !== id) return inv;
        const baseMovs = ensureBaselineMovements(inv);
        const nextMovs = baseMovs.map((m) =>
          m.id === movementId
            ? {
                ...m,
                ...patch,
                amount:
                  patch.amount !== undefined
                    ? Math.round(Math.max(0, patch.amount) * 100) / 100
                    : m.amount,
              }
            : m
        );
        const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
        return {
          ...inv,
          movements: nextMovs,
          averagePrice: calc.averagePrice,
          currentPrice: calc.currentPrice,
          previousYield: calc.previousYield,
        };
      }),
    };
    });
    showToast('Lançamento atualizado e saldo recalculado.', true);
  };

  const updateInvestmentDetails = (
    id: string,
    patch: {
      ticker?: string;
      sector?: string;
      broker?: string;
      cdiPercent?: number;
      appliedDate?: string;
      initialBalance?: number;
      additionalIn?: number;
      totalIn?: number;
      totalOut?: number;
      totalYield?: number;
      currentTotal?: number;
    }
  ) => {
    setData((prev) => {
      pushInvestmentsUndo(prev.investments ?? []);
      return {
      ...prev,
      investments: (prev.investments ?? []).map((inv) => {
        if (inv.id !== id) return inv;
        const baseMovs = ensureBaselineMovements(inv);
        let nextMovs = [...baseMovs];
        const todayISO = new Date().toISOString().slice(0, 10);

        // If appliedDate changed, also update the earliest aporte movement's date
        if (patch.appliedDate !== undefined && patch.appliedDate !== inv.appliedDate && patch.appliedDate) {
          let earliestIdx = -1;
          let earliestDate = '9999-99-99';
          nextMovs.forEach((m, idx) => {
            if (m.type === 'aporte' && m.date < earliestDate) {
              earliestDate = m.date;
              earliestIdx = idx;
            }
          });
          if (earliestIdx >= 0) {
            nextMovs[earliestIdx] = { ...nextMovs[earliestIdx], date: patch.appliedDate };
          }
        }

        // If user edited totalYield directly, reconcile movements so sum(rendimento) === patch.totalYield
        if (patch.totalYield !== undefined) {
          const currentYieldSum = nextMovs
            .filter((m) => m.type === 'rendimento')
            .reduce((s, m) => s + m.amount, 0);
          const targetYield = Math.max(0, Math.round(patch.totalYield * 100) / 100);
          const diff = Math.round((targetYield - currentYieldSum) * 100) / 100;
          if (Math.abs(diff) >= 0.01) {
            if (diff > 0) {
              nextMovs.push({
                id: generateId('imov'),
                type: 'rendimento',
                amount: diff,
                date: todayISO,
                note: 'Ajuste manual de rendimento',
              });
            } else {
              nextMovs = nextMovs.filter((m) => m.type !== 'rendimento');
              if (targetYield > 0) {
                nextMovs.push({
                  id: generateId('imov'),
                  type: 'rendimento',
                  amount: targetYield,
                  date: todayISO,
                  note: 'Rendimento ajustado manualmente',
                });
              }
            }
          }
        }

        // If user edited initialBalance and/or additionalIn separately
        if (patch.initialBalance !== undefined || patch.additionalIn !== undefined) {
          const initId = findInitialMovementId(nextMovs);
          const existingInit = initId ? nextMovs.find((m) => m.id === initId) : undefined;
          const initDate = patch.appliedDate || existingInit?.date || inv.appliedDate || todayISO;

          if (patch.initialBalance !== undefined) {
            const targetInit = Math.max(0, Math.round(patch.initialBalance * 100) / 100);
            if (existingInit) {
              if (targetInit > 0) {
                nextMovs = nextMovs.map((m) =>
                  m.id === existingInit.id
                    ? { ...m, amount: targetInit, date: initDate, note: m.note || 'Saldo inicial' }
                    : m
                );
              } else {
                nextMovs = nextMovs.filter((m) => m.id !== existingInit.id);
              }
            } else if (targetInit > 0) {
              nextMovs.unshift({
                id: generateId('imov'),
                type: 'aporte',
                amount: targetInit,
                date: initDate,
                note: 'Saldo inicial',
              });
            }
          }

          if (patch.additionalIn !== undefined) {
            const currentInitId = findInitialMovementId(nextMovs);
            const otherAportes = nextMovs.filter(
              (m) => m.type === 'aporte' && m.id !== currentInitId
            );
            const currentOtherSum = otherAportes.reduce((s, m) => s + m.amount, 0);
            const targetOther = Math.max(0, Math.round(patch.additionalIn * 100) / 100);
            const diff = Math.round((targetOther - currentOtherSum) * 100) / 100;
            if (Math.abs(diff) >= 0.01) {
              if (diff > 0) {
                nextMovs.push({
                  id: generateId('imov'),
                  type: 'aporte',
                  amount: diff,
                  date: todayISO,
                  note: 'Entrada adicional ajustada',
                });
              } else {
                nextMovs = nextMovs.filter((m) => m.type !== 'aporte' || m.id === currentInitId);
                if (targetOther > 0) {
                  nextMovs.push({
                    id: generateId('imov'),
                    type: 'aporte',
                    amount: targetOther,
                    date: todayISO,
                    note: 'Entradas adicionais ajustadas',
                  });
                }
              }
            }
          }
        } else if (patch.totalIn !== undefined) {
          // If user edited totalIn directly, reconcile aporte movements so sum(aporte) === patch.totalIn
          const currentInSum = nextMovs
            .filter((m) => m.type === 'aporte')
            .reduce((s, m) => s + m.amount, 0);
          const targetIn = Math.max(0, Math.round(patch.totalIn * 100) / 100);
          const diff = Math.round((targetIn - currentInSum) * 100) / 100;
          if (Math.abs(diff) >= 0.01) {
            const firstAporteDate =
              patch.appliedDate ||
              nextMovs.find((m) => m.type === 'aporte')?.date ||
              inv.appliedDate ||
              todayISO;
            if (diff > 0) {
              nextMovs.push({
                id: generateId('imov'),
                type: 'aporte',
                amount: diff,
                date: firstAporteDate,
                note: 'Ajuste manual de entrada',
              });
            } else {
              nextMovs = nextMovs.filter((m) => m.type !== 'aporte');
              if (targetIn > 0) {
                nextMovs.push({
                  id: generateId('imov'),
                  type: 'aporte',
                  amount: targetIn,
                  date: firstAporteDate,
                  note: 'Entradas ajustadas manualmente',
                });
              }
            }
          }
        }

        // If user edited totalOut directly, reconcile resgate movements so sum(resgate) === patch.totalOut
        if (patch.totalOut !== undefined) {
          const currentOutSum = nextMovs
            .filter((m) => m.type === 'resgate')
            .reduce((s, m) => s + m.amount, 0);
          const targetOut = Math.max(0, Math.round(patch.totalOut * 100) / 100);
          const diff = Math.round((targetOut - currentOutSum) * 100) / 100;
          if (Math.abs(diff) >= 0.01) {
            if (diff > 0) {
              nextMovs.push({
                id: generateId('imov'),
                type: 'resgate',
                amount: diff,
                date: todayISO,
                note: 'Ajuste manual de saída',
              });
            } else {
              nextMovs = nextMovs.filter((m) => m.type !== 'resgate');
              if (targetOut > 0) {
                nextMovs.push({
                  id: generateId('imov'),
                  type: 'resgate',
                  amount: targetOut,
                  date: todayISO,
                  note: 'Saídas ajustadas manualmente',
                });
              }
            }
          }
        }

        const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
        const qty = inv.quantity > 0 ? inv.quantity : 1;
        const finalCurrentPrice =
          patch.currentTotal !== undefined &&
          patch.totalYield === undefined &&
          patch.totalIn === undefined &&
          patch.totalOut === undefined
            ? Math.round((Math.max(0, patch.currentTotal) / qty) * 100) / 100
            : calc.currentPrice;

        const shouldResetCalcDate =
          (patch.appliedDate !== undefined && patch.appliedDate !== inv.appliedDate) ||
          (patch.cdiPercent !== undefined && patch.cdiPercent !== inv.cdiPercent);

        return {
          ...inv,
          ticker: patch.ticker !== undefined ? patch.ticker.trim() || inv.ticker : inv.ticker,
          sector: patch.sector !== undefined ? patch.sector.trim() || undefined : inv.sector,
          broker: patch.broker !== undefined ? patch.broker.trim() || undefined : inv.broker,
          cdiPercent: patch.cdiPercent !== undefined ? (patch.cdiPercent > 0 ? patch.cdiPercent : undefined) : inv.cdiPercent,
          appliedDate: patch.appliedDate !== undefined ? patch.appliedDate || undefined : inv.appliedDate,
          lastYieldCalcDate: shouldResetCalcDate ? undefined : inv.lastYieldCalcDate,
          movements: nextMovs,
          averagePrice: calc.averagePrice,
          currentPrice: finalCurrentPrice,
          previousYield: calc.previousYield,
        };
      }),
    };
    });
    showToast('Dados do investimento atualizados e saldo recalculado.', true);
  };

  const deleteInvestmentMovement = (id: string, movementId: string) => {
    setData((prev) => {
      pushInvestmentsUndo(prev.investments ?? []);
      return {
      ...prev,
      investments: (prev.investments ?? []).map((inv) => {
        if (inv.id !== id) return inv;
        const nextMovs = (inv.movements ?? []).filter((m) => m.id !== movementId);
        const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
        return {
          ...inv,
          movements: nextMovs,
          averagePrice: calc.averagePrice,
          currentPrice: calc.currentPrice,
          previousYield: calc.previousYield,
        };
      }),
    };
    });
    showToast('Movimentação removida e saldo recalculado.', true);
  };

  const applyCdiYieldUntilToday = async (
    targetId: string | 'all',
    cdiAnnual: number,
    options?: { fromStart?: boolean; netOfIr?: boolean }
  ): Promise<number> => {
    const todayISO = new Date().toISOString().slice(0, 10);
    const fromStart = options?.fromStart ?? false;
    const netOfIr = options?.netOfIr ?? true;

    const candidates = (data.investments ?? []).filter(
      (inv) =>
        (targetId === 'all' || inv.id === targetId) &&
        inv.assetClass === 'renda_fixa' &&
        inv.cdiPercent &&
        inv.cdiPercent > 0
    );

    if (candidates.length === 0) {
      showToast('Nenhum ativo indexado ao CDI encontrado para calcular.');
      return 0;
    }

    // Find earliest date across candidates to fetch BCB historical daily series in one request
    let earliestISO = todayISO;
    for (const inv of candidates) {
      const movs = ensureBaselineMovements(inv);
      const firstMovDate =
        movs.length > 0
          ? [...movs].sort((a, b) => a.date.localeCompare(b.date))[0].date
          : todayISO;
      const start = inv.appliedDate || firstMovDate;
      if (start < earliestISO) earliestISO = start;
    }

    const dailySeries =
      earliestISO < todayISO
        ? await fetchBcbCdiDailySeries(earliestISO, todayISO)
        : new Map<string, number>();

    let updatedCount = 0;
    let totalApplied = 0;
    const usedSeries = dailySeries.size > 0;

    setData((prev) => {
      pushInvestmentsUndo(prev.investments ?? []);
      return {
        ...prev,
        investments: (prev.investments ?? []).map((inv) => {
          if (targetId !== 'all' && inv.id !== targetId) return inv;
          if (inv.assetClass !== 'renda_fixa' || !inv.cdiPercent || inv.cdiPercent <= 0) return inv;

          const baseMovs = ensureBaselineMovements(inv);
          const earliestMovDate =
            baseMovs.length > 0
              ? [...baseMovs].sort((a, b) => a.date.localeCompare(b.date))[0].date
              : undefined;
          const startDate = inv.appliedDate || earliestMovDate;
          if (!startDate || startDate >= todayISO) return inv;

          // Skip if already calculated today and not forcing full recalculation
          if (!fromStart && inv.lastYieldCalcDate === todayISO) return inv;

          const sim = computeDailyCdiYieldFromMovements(
            baseMovs,
            inv.cdiPercent,
            dailySeries,
            cdiAnnual,
            { netOfIr, startDateOverride: startDate }
          );

          if (sim.appliedYield < 0.01) return inv;

          // Replace previous yield entries with the freshly simulated day-by-day cumulative yield
          const cashflowOnly = baseMovs.filter((m) => m.type !== 'rendimento');
          const modeLabel = netOfIr ? `líquido c/ IR ${sim.irPct}%` : 'bruto';
          const sourceLabel = sim.usedHistoricalSeries ? 'CDI real BCB' : 'CDI estimado';

          const yieldMov: InvestmentMovement = {
            id: generateId('imov'),
            type: 'rendimento',
            amount: sim.appliedYield,
            date: todayISO,
            note: `Rendimento ${sourceLabel} (${inv.cdiPercent}% CDI · ${sim.businessDays}d úteis · ${modeLabel})`,
          };

          const nextMovs = [...cashflowOnly, yieldMov];
          const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
          updatedCount += 1;
          totalApplied += sim.appliedYield;

          return {
            ...inv,
            movements: nextMovs,
            averagePrice: calc.averagePrice,
            currentPrice: calc.currentPrice,
            previousYield: calc.previousYield,
            lastYieldCalcDate: todayISO,
          };
        }),
      };
    });

    if (updatedCount > 0) {
      showToast(
        `${usedSeries ? 'CDI histórico real do BCB' : 'CDI estimado'} aplicado em ${updatedCount} ativo(s) (${
          netOfIr ? 'líquido c/ IR' : 'bruto'
        }): +${totalApplied.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`,
        true
      );
    } else {
      showToast('Todos os ativos CDI já estão atualizados até hoje (ou sem data de início anterior a hoje).');
    }
    return totalApplied;
  };

  const reconcileInvestmentBalance = (id: string, targetBankBalance: number) => {
    const cleanTarget = Math.max(0, Math.round(targetBankBalance * 100) / 100);
    const todayISO = new Date().toISOString().slice(0, 10);

    setData((prev) => {
      pushInvestmentsUndo(prev.investments ?? []);
      return {
        ...prev,
        investments: (prev.investments ?? []).map((inv) => {
          if (inv.id !== id) return inv;
          const baseMovs = ensureBaselineMovements(inv);
          const cashflowOnly = baseMovs.filter((m) => m.type !== 'rendimento');
          const baseCalc = recalculateAssetFromMovements(inv.quantity, cashflowOnly);
          const netPrincipal = Math.round(inv.quantity * baseCalc.currentPrice * 100) / 100;
          const exactYield = Math.round((cleanTarget - netPrincipal) * 100) / 100;

          const nextMovs = [...cashflowOnly];
          if (exactYield > 0.009) {
            nextMovs.push({
              id: generateId('imov'),
              type: 'rendimento',
              amount: exactYield,
              date: todayISO,
              note: 'Rendimento sincronizado com o saldo do banco',
            });
          }

          const calc = recalculateAssetFromMovements(inv.quantity, nextMovs);
          const qty = inv.quantity > 0 ? inv.quantity : 1;
          return {
            ...inv,
            movements: nextMovs,
            averagePrice: calc.averagePrice,
            currentPrice:
              exactYield < 0
                ? Math.round((cleanTarget / qty) * 100) / 100
                : calc.currentPrice,
            previousYield: Math.max(0, exactYield),
            lastYieldCalcDate: todayISO,
          };
        }),
      };
    });

    showToast(
      `Saldo sincronizado com o banco para ${cleanTarget.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })}.`,
      true
    );
  };

  const importInvestmentsBatch = (incoming: Omit<InvestmentAsset, 'id'>[]): number => {
    if (incoming.length === 0) return 0;
    const toAdd: InvestmentAsset[] = incoming.map((item) => {
      const id = generateId('inv');
      const movs =
        item.movements && item.movements.length > 0
          ? item.movements
          : ensureBaselineMovements({ ...item, id });
      const calc = recalculateAssetFromMovements(item.quantity, movs);
      return {
        ...item,
        id,
        movements: movs,
        averagePrice: calc.averagePrice,
        currentPrice: calc.currentPrice,
        previousYield: calc.previousYield > 0 ? calc.previousYield : item.previousYield,
      };
    });

    setData((prev) => ({
      ...prev,
      investments: [...toAdd, ...(prev.investments ?? [])],
    }));
    showToast(`${toAdd.length} investimento(s) importado(s) com saldo calculado automaticamente.`);
    return toAdd.length;
  };

  const deleteInvestment = (id: string) => {
    setData((prev) => {
      const target = (prev.investments ?? []).find((inv) => inv.id === id);
      const nextDismissed = target?.pluggyId
        ? Array.from(
            new Set([...(prev.pluggyConfig?.dismissedPluggyInvestmentIds ?? []), target.pluggyId])
          )
        : prev.pluggyConfig?.dismissedPluggyInvestmentIds;
      return {
        ...prev,
        investments: (prev.investments ?? []).filter((inv) => inv.id !== id),
        pluggyConfig: prev.pluggyConfig
          ? { ...prev.pluggyConfig, dismissedPluggyInvestmentIds: nextDismissed }
          : undefined,
      };
    });
    showToast('Ativo removido da carteira.');
  };

  const redeemInvestment = (id: string, redeemAmount: number, targetAccountId: string) => {
    const asset = (data.investments ?? []).find((a) => a.id === id);
    if (!asset || redeemAmount <= 0) return;

    const currentTotal = asset.quantity * asset.currentPrice;
    const actualRedeem = Math.min(redeemAmount, currentTotal);
    const isFullRedeem = actualRedeem >= currentTotal - 0.01;
    const remainingRatio = currentTotal > 0 ? Math.max(0, (currentTotal - actualRedeem) / currentTotal) : 0;

    const redeemTx: Transaction = {
      id: generateId('tx'),
      description: `Resgate — ${asset.ticker}`,
      amount: Math.round(actualRedeem * 100) / 100,
      type: 'transfer',
      categoryId: 'cat_outros',
      subcategory: 'Resgate de Investimentos',
      date: new Date().toISOString().slice(0, 10),
      status: 'completed',
      paymentMethod: 'transfer',
      accountId: undefined,
      toAccountId: targetAccountId || data.accounts[0]?.id,
      tags: ['resgate', 'investimento'],
      notes: isFullRedeem
        ? `Resgate total de ${asset.ticker} para conta`
        : `Resgate parcial de ${asset.ticker} para conta`,
      createdAt: new Date().toISOString(),
    };

    setData((prev) => {
      pushUndo(prev.transactions);
      const updatedInvestments = isFullRedeem
        ? (prev.investments ?? []).filter((inv) => inv.id !== id)
        : (prev.investments ?? []).map((inv) => {
            if (inv.id !== id) return inv;
            if (inv.quantity === 1) {
              return {
                ...inv,
                averagePrice: Math.round(inv.averagePrice * remainingRatio * 100) / 100,
                currentPrice: Math.round((inv.currentPrice - actualRedeem) * 100) / 100,
              };
            }
            return {
              ...inv,
              quantity: Math.round(inv.quantity * remainingRatio * 100000) / 100000,
            };
          });

      return {
        ...prev,
        investments: updatedInvestments,
        transactions: [redeemTx, ...prev.transactions],
      };
    });

    showToast(
      `Resgate de ${actualRedeem.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} lançado na conta.`,
      true
    );
  };

  const addStockTrade = (trade: Omit<StockTrade, 'id'>) => {
    setData((prev) => ({
      ...prev,
      stockTrades: [{ ...trade, id: generateId('st') }, ...(prev.stockTrades ?? [])],
    }));
    showToast(`Trade de ${trade.ticker} registrado.`);
  };

  const deleteStockTrade = (id: string) => {
    setData((prev) => ({
      ...prev,
      stockTrades: (prev.stockTrades ?? []).filter((t) => t.id !== id),
    }));
  };

  const addOptionTrade = (trade: Omit<OptionTrade, 'id'>) => {
    setData((prev) => ({
      ...prev,
      optionTrades: [{ ...trade, id: generateId('ot') }, ...(prev.optionTrades ?? [])],
    }));
    showToast(`Operação de opção ${trade.optionCode} registrada.`);
  };

  const deleteOptionTrade = (id: string) => {
    setData((prev) => ({
      ...prev,
      optionTrades: (prev.optionTrades ?? []).filter((t) => t.id !== id),
    }));
  };

  const totalInvestmentsValue = useMemo(
    () => investments.reduce((sum, a) => sum + a.quantity * a.currentPrice, 0),
    [investments]
  );

  const loadDemoData = () => {
    setData(createDemoUserData());
    showToast('Dados de demonstração carregados.');
  };

  const clearAllData = () => {
    setData(createEmptyUserData());
    setSelectedCardId(null);
    showToast('Todos os dados foram limpos.');
  };

  // Account balance calculation (only non-credit-card completed movements + transfers + invoice payments + non-credit splits)
  const getAccountBalance = (accountId: string): number => {
    const acc = data.accounts.find((a) => a.id === accountId);
    if (!acc) return 0;
    let balance = acc.initialBalance;

    for (const tx of data.transactions) {
      // Multi-method split expense: debit only non-credit completed splits from their respective accounts
      if (tx.type === 'expense' && tx.paymentSplits && tx.paymentSplits.length > 0) {
        for (const sp of tx.paymentSplits) {
          const spStatus = sp.status ?? tx.status;
          if (spStatus !== 'completed') continue;
          if (sp.method === 'credit') continue;
          if ((sp.accountId ?? tx.accountId) === accountId) {
            balance -= sp.amount;
          }
        }
        continue;
      }

      if (tx.status !== 'completed') continue;
      // Credit card purchases affect card invoice, not directly account cash until invoice_payment
      if (tx.paymentMethod === 'credit' && tx.type === 'expense') continue;

      if (tx.type === 'income' && tx.accountId === accountId) {
        balance += tx.amount;
      } else if ((tx.type === 'expense' || tx.type === 'invoice_payment') && tx.accountId === accountId) {
        balance -= tx.amount;
      } else if (tx.type === 'transfer') {
        if (tx.accountId === accountId) balance -= tx.amount;
        if (tx.toAccountId === accountId) balance += tx.amount;
      }
    }
    return balance;
  };

  const totalAvailableBalance = useMemo(() => {
    return data.accounts.reduce((sum, acc) => sum + getAccountBalance(acc.id), 0);
  }, [data.accounts, data.transactions]);

  const totalNetWorth = totalAvailableBalance + totalInvestmentsValue;

  const getCardCurrentInvoice = (cardId: string): number => {
    const todayISO = new Date().toISOString().slice(0, 10);
    const todayYM = todayISO.slice(0, 7);
    const card = data.cards.find((c) => c.id === cardId);
    const isCreditCard = card?.kind === 'credit';
    const currentDueYM = card
      ? getActiveInvoiceDueDateISO(todayISO, card.dueDay).slice(0, 7)
      : todayYM;

    const sumPendingForCycle = (targetDueYM: string): number => {
      let total = 0;
      for (const t of data.transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = card
          ? computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7)
          : t.date.slice(0, 7);
        if (txDueYM !== targetDueYM) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === cardId && (sp.status ?? t.status) === 'pending') {
              total += sp.amount;
            }
          }
          continue;
        }

        if (t.cardId !== cardId || t.status !== 'pending') continue;
        if (t.paymentMethod === 'debit' && !isCreditCard) continue;
        if (!(t.paymentMethod === 'credit' || isCreditCard)) continue;
        total += t.amount;
      }

      const partialPaid = data.transactions
        .filter((t) => {
          if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== cardId) {
            return false;
          }
          if (!t.tags.includes('fatura_parcial')) return false;
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          return !ymTag || ymTag === `fatura_ym:${targetDueYM}`;
        })
        .reduce((sum, t) => sum + t.amount, 0);

      return Math.max(0, Math.round((total - partialPaid) * 100) / 100);
    };

    const currentCycleTotal = sumPendingForCycle(currentDueYM);
    if (currentCycleTotal > 0) return currentCycleTotal;

    // If closed cycle is R$ 0 (already paid or empty), surface the active open next cycle (like Nubank/Itaú/BTG apps)
    const nextDueYM = addMonthsISO(`${currentDueYM}-01`, 1).slice(0, 7);
    const nextCycleTotal = sumPendingForCycle(nextDueYM);
    if (nextCycleTotal > 0) return nextCycleTotal;

    // Fallback to official Open Finance balance reported by the bank when itemized purchases aren't available yet
    if (card?.openFinanceBalance && card.openFinanceBalance > 0) {
      const partialPaid = data.transactions
        .filter(
          (t) =>
            t.type === 'invoice_payment' &&
            t.status === 'completed' &&
            t.cardId === cardId &&
            t.tags.includes('fatura_parcial')
        )
        .reduce((sum, t) => sum + t.amount, 0);
      return Math.max(0, Math.round((card.openFinanceBalance - partialPaid) * 100) / 100);
    }

    return 0;
  };

  // Real credit card limit committed across ALL pending purchases & future installments (minus active partial payments)
  const getCardCommittedLimit = (cardId: string): number => {
    const card = data.cards.find((c) => c.id === cardId);
    const isCreditCard = card?.kind === 'credit';
    let totalPending = 0;

    for (const t of data.transactions) {
      if (t.type !== 'expense') continue;
      if (t.paymentSplits && t.paymentSplits.length > 0) {
        for (const sp of t.paymentSplits) {
          if (sp.method === 'credit' && sp.cardId === cardId && (sp.status ?? t.status) === 'pending') {
            totalPending += sp.amount;
          }
        }
        continue;
      }
      if (t.cardId !== cardId || t.status !== 'pending') continue;
      if (t.paymentMethod === 'debit' && !isCreditCard) continue;
      if (!(t.paymentMethod === 'credit' || isCreditCard)) continue;
      totalPending += t.amount;
    }

    const partialPaid = data.transactions
      .filter(
        (t) =>
          t.type === 'invoice_payment' &&
          t.status === 'completed' &&
          t.cardId === cardId &&
          t.tags.includes('fatura_parcial')
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const computed = Math.max(0, Math.round((totalPending - partialPaid) * 100) / 100);
    if (computed === 0 && card?.openFinanceBalance && card.openFinanceBalance > 0) {
      return Math.max(0, Math.round((card.openFinanceBalance - partialPaid) * 100) / 100);
    }
    return computed;
  };

  const getCardNextInvoices = (cardId: string, monthsCount = 4) => {
    const monthsPt = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const todayISO = new Date().toISOString().slice(0, 10);
    const card = data.cards.find((c) => c.id === cardId);
    const isCreditCard = card?.kind === 'credit';
    const baseDueISO = card
      ? getActiveInvoiceDueDateISO(todayISO, card.dueDay)
      : todayISO;
    const [baseY, baseM] = baseDueISO.split('-').map(Number);

    const safeCount = Math.max(1, Math.min(12, monthsCount));
    const list: Array<{ monthLabel: string; amount: number }> = [];
    for (let i = 0; i < safeCount; i++) {
      const target = new Date(baseY, baseM - 1 + i, 1);
      const targetYM = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;

      let pendingTotal = 0;
      for (const t of data.transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = card
          ? computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7)
          : t.date.slice(0, 7);
        if (txDueYM !== targetYM) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === cardId && (sp.status ?? t.status) === 'pending') {
              pendingTotal += sp.amount;
            }
          }
          continue;
        }

        if (t.cardId !== cardId || t.status !== 'pending') continue;
        if (t.paymentMethod === 'debit' && !isCreditCard) continue;
        if (!(t.paymentMethod === 'credit' || isCreditCard)) continue;
        pendingTotal += t.amount;
      }

      const partialPaid = data.transactions
        .filter((t) => {
          if (t.type !== 'invoice_payment' || t.status !== 'completed' || t.cardId !== cardId) {
            return false;
          }
          if (!t.tags.includes('fatura_parcial')) return false;
          const ymTag = t.tags.find((tag) => tag.startsWith('fatura_ym:'));
          return ymTag ? ymTag === `fatura_ym:${targetYM}` : i === 0;
        })
        .reduce((sum, t) => sum + t.amount, 0);
      pendingTotal = Math.max(0, pendingTotal - partialPaid);

      list.push({
        monthLabel: `${monthsPt[target.getMonth()]}/${String(target.getFullYear()).slice(-2)}`,
        amount: Math.max(0, Math.round(pendingTotal * 100) / 100),
      });
    }
    return list;
  };

  // Auto-sync goals linked to a registered investment in real time
  const syncedGoals = useMemo(() => {
    const invs = data.investments ?? [];
    return data.goals.map((g) => {
      if (!g.linkedInvestmentId) return g;
      const inv = invs.find((a) => a.id === g.linkedInvestmentId);
      if (!inv) return g;
      const liveBalance = Math.round(inv.quantity * inv.currentPrice * 100) / 100;
      return {
        ...g,
        currentAmount: liveBalance,
        linkedInvestment: inv.broker ? `${inv.ticker} (${inv.broker})` : inv.ticker,
      };
    });
  }, [data.goals, data.investments]);

  return (
    <FinanceContext.Provider
      value={{
        theme,
        toggleTheme,
        privacyMode,
        togglePrivacyMode,
        activeNav,
        setActiveNav,
        selectedCardId,
        setSelectedCardId,
        accounts: data.accounts,
        cards: data.cards,
        categories: data.categories,
        transactions: data.transactions,
        goals: syncedGoals,
        addTransaction,
        addTransactionsBatch,
        updateTransaction,
        updateTransactionsBatch,
        deleteTransaction,
        deleteTransactionsBatch,
        duplicateTransaction,
        toggleTransactionStatus,
        payCardInvoice,
        addAccount,
        updateAccount,
        deleteAccount,
        reconcileAccountBalance,
        addCard,
        updateCard,
        deleteCard,
        addCategory,
        updateCategoryBudget,
        setMonthCategoryBudgets,
        addGoal,
        updateGoal,
        deleteGoal,
        updateGoalProgress,
        addGoalEntry,
        savingsTargetPct,
        setSavingsTargetPct,
        monthlyBudgetOverride: data.monthlyBudgetOverride,
        setMonthlyBudgetOverride,
        budgetMode,
        setBudgetMode,
        creditDateBasis,
        setCreditDateBasis,
        investments,
        addInvestment,
        updateInvestmentPrice,
        addInvestmentYield,
        addInvestmentMovement,
        updateInvestmentMovement,
        deleteInvestmentMovement,
        updateInvestmentDetails,
        applyCdiYieldUntilToday,
        reconcileInvestmentBalance,
        importInvestmentsBatch,
        redeemInvestment,
        deleteInvestment,
        stockTrades,
        addStockTrade,
        deleteStockTrade,
        optionTrades,
        addOptionTrade,
        deleteOptionTrade,
        operationalCosts,
        setOperationalCosts,
        savedPlaces,
        addSavedPlace,
        deleteSavedPlace,
        pluggyConfig: data.pluggyConfig,
        setPluggyConfig,
        openFinanceModalOpen,
        setOpenFinanceModalOpen,
        openFinanceAutoSync,
        openOpenFinanceModal,
        reviewModalOpen,
        setReviewModalOpen,
        unreviewedOpenFinanceTxs,
        confirmOpenFinanceTx,
        confirmAllOpenFinanceTxs,
        linkOpenFinanceTxToManual,
        dismissOpenFinanceTx,
        applyPluggySync,
        pendingPluggyReview,
        confirmPluggyReview,
        clearPluggyReview,
        pendingInvestmentConflicts,
        resolveInvestmentConflict,
        clearInvestmentConflicts,
        setInvestmentSyncMode,
        cloudLoading,
        syncStatus,
        totalInvestmentsValue,
        totalNetWorth,
        loadDemoData,
        clearAllData,
        toast,
        dismissToast: () => setToast(null),
        undoLastAction,
        getAccountBalance,
        getCardCurrentInvoice,
        getCardCommittedLimit,
        getCardNextInvoices,
        totalAvailableBalance,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
