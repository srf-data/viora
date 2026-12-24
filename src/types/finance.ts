export type ThemeMode = 'dark' | 'light';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'invoice_payment';
export type TransactionStatus = 'completed' | 'pending';
export type PaymentMethod = 'credit' | 'debit' | 'pix' | 'cash' | 'transfer' | 'boleto';

export type BankInstitution =
  | 'itau'
  | 'nubank'
  | 'btg'
  | 'santander'
  | 'bradesco'
  | 'bb'
  | 'caixa'
  | 'inter'
  | 'c6'
  | 'outro';

export type CardBrand = 'visa' | 'mastercard' | 'elo' | 'amex';

export interface BankAccount {
  id: string;
  name: string;
  institution: BankInstitution;
  type: 'checking' | 'savings' | 'wallet' | 'investment';
  initialBalance: number;
  color: string;
}

export interface BankCard {
  id: string;
  name: string;
  institution: BankInstitution;
  kind: 'credit' | 'debit' | 'both';
  brand: CardBrand;
  limit: number;
  closingDay: number;
  dueDay: number;
  lastFour?: string;
  color?: string;
  linkedAccountId?: string;
}

export interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string;
  icon: string;
  monthlyBudget?: number; // legado (mês atual)
  monthlyBudgets?: Record<string, number>; // previsto por mês "YYYY-MM" (reseta ao virar o mês)
  subcategories: string[];
}

export interface PaymentSplit {
  method: PaymentMethod;
  amount: number;
  cardId?: string;
  accountId?: string;
  status?: TransactionStatus;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number; // always positive (valor realizado ou atual)
  plannedAmount?: number; // valor originalmente previsto (quando difere do realizado)
  type: TransactionType;
  categoryId: string;
  subcategory?: string;
  date: string; // YYYY-MM-DD
  status: TransactionStatus;
  paymentMethod: PaymentMethod;
  paymentSplits?: PaymentSplit[]; // quando pago com múltiplos métodos (ex: Pix + Crédito)
  accountId?: string;
  toAccountId?: string; // for transfers
  cardId?: string;
  merchant?: string;
  notes?: string;
  tags: string[];
  isRecurring?: boolean;
  recurrenceInterval?: 'monthly' | 'weekly' | 'yearly';
  installment?: {
    current: number;
    total: number;
    groupId: string;
  };
  receiptName?: string;
  createdAt: string;
}

export interface GoalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  contribution: number; // aporte
  interest: number; // juros / valorização / dividendos
  note?: string;
}

export interface FinancialGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string; // YYYY-MM-DD
  priority: 'alta' | 'media' | 'baixa';
  monthlyContribution: number;
  expectedAnnualReturn: number; // %
  linkedInvestment?: string;
  linkedInvestmentId?: string;
  color: string;
  icon: string;
  entries?: GoalEntry[];
}

export interface DashboardFilters {
  period: 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'all';
  accountId: string | 'all';
  cardId: string | 'all';
  categoryId: string | 'all';
  search: string;
}

export interface SmartParsedItem {
  tempId: string;
  description: string;
  amount: number;
  type: 'income' | 'expense' | 'invoice_payment';
  categoryId: string;
  date: string;
  paymentMethod: PaymentMethod;
  cardId?: string;
  accountId?: string;
  merchant?: string;
  notes?: string;
  installments?: number;
  isRecurring?: boolean;
  confidence: number;
}

export interface AppState {
  theme: ThemeMode;
  privacyMode: boolean;
  accounts: BankAccount[];
  cards: BankCard[];
  categories: Category[];
  transactions: Transaction[];
  goals: FinancialGoal[];
  selectedCardId: string | null;
  activeNav: NavSection;
}

export type NavSection =
  | 'dashboard'
  | 'transactions'
  | 'cards'
  | 'planning'
  | 'goals'
  | 'investments'
  | 'calendar';

export type AssetClass = 'renda_fixa' | 'acoes' | 'fiis' | 'cripto' | 'imobilizado';

export type InvestmentMovementType = 'aporte' | 'resgate' | 'rendimento';

export interface InvestmentMovement {
  id: string;
  type: InvestmentMovementType;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface InvestmentAsset {
  id: string;
  assetClass: AssetClass;
  ticker: string; // nome ou ticker (ex: PETR4, CDB BTG 110%, BTC, Apartamento)
  sector?: string;
  broker?: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  expectedGrowthPct?: number;
  beta?: number;
  monthlyIncome?: number; // dividendo/aluguel mensal estimado (opcional)
  cdiPercent?: number; // ex: 100 para 100% do CDI (Caixinha / CDB DI)
  appliedDate?: string; // YYYY-MM-DD data da aplicação para cálculo automático
  lastYieldCalcDate?: string; // YYYY-MM-DD última data em que o rendimento CDI foi calculado
  previousYield?: number; // rendimento já recebido / acumulado informado manualmente
  movements?: InvestmentMovement[]; // histórico de entradas, saídas e rendimentos
  notes?: string;
}

export interface StockTrade {
  id: string;
  ticker: string;
  buyDate: string;
  quantity: number;
  buyPrice: number;
  buyCosts: number;
  sellDate?: string;
  sellPrice: number;
  sellCosts: number;
}

export interface OptionTrade {
  id: string;
  underlying: string; // ex: B3SA3
  optionCode: string; // ex: B3SAA618
  optionType: 'CALL' | 'PUT';
  strike: number;
  quantity: number; // positivo comprado, negativo vendido
  entryPremium: number;
  entryCosts: number;
  exitPremium: number;
  exitCosts: number;
  date: string;
}

export interface SavedPlace {
  id: string;
  name: string;
  defaultCategoryId?: string;
}

export interface OperationalCostState {
  liquidationFee: number;
  registrationFee: number;
  emoluments: number;
  iss: number;
  brokeragePerOp: number;
  operations: Array<{
    id: string;
    ticker: string;
    quantity: number;
    price: number;
  }>;
}
