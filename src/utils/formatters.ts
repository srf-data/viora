export function formatBRL(value: number, privacy = false): string {
  if (privacy) return 'R$ •••••';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCompactBRL(value: number, privacy = false): string {
  if (privacy) return 'R$ •••';
  if (Math.abs(value) >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `R$ ${(value / 1_000).toFixed(1).replace('.', ',')}k`;
  }
  return formatBRL(value, false);
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function formatShortDateBR(isoDate: string): string {
  if (!isoDate) return '';
  const [, m, d] = isoDate.split('-');
  if (!m || !d) return isoDate;
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const idx = parseInt(m, 10) - 1;
  return `${d} ${months[idx] ?? m}`;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function getYesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toISODate(d);
}

export function addMonthsISO(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1 + monthsToAdd, d);
  return toISODate(date);
}

/**
 * Calcula a data real de vencimento da fatura de um cartão de crédito
 * a partir da data da compra/parcela, dia de fechamento e dia de vencimento do cartão.
 */
export function computeCardDueDateISO(
  txDateISO: string,
  closingDay: number,
  dueDay: number
): string {
  const parts = txDateISO.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return txDateISO;
  const [y, m, d] = parts;
  const maxDayInTxMonth = new Date(y, m, 0).getDate();
  const effectiveClosingDay = Math.min(Math.max(1, closingDay), maxDayInTxMonth);
  // Closing month (0-indexed)
  let closingMonth = m - 1;
  if (d >= effectiveClosingDay) {
    closingMonth += 1;
  }
  // Due month relative to closing month
  let dueMonth = closingMonth;
  if (dueDay < closingDay) {
    dueMonth += 1;
  }
  const targetYear = y + Math.floor(dueMonth / 12);
  const normMonth = ((dueMonth % 12) + 12) % 12;
  const maxDayInMonth = new Date(targetYear, normMonth + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, dueDay), maxDayInMonth);
  return toISODate(new Date(targetYear, normMonth, safeDay));
}

/**
 * Retorna a data de vencimento da fatura ATUAL do cartão (a próxima data de vencimento >= hoje).
 * Assim, entre o dia de fechamento e o dia de vencimento, a fatura fechada continua sendo
 * exibida como "Fatura Atual" enquanto compras feitas após o fechamento já caem na "Próxima Fatura".
 */
export function getActiveInvoiceDueDateISO(todayISO: string, dueDay: number): string {
  const parts = todayISO.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return todayISO;
  const [y, m, d] = parts;
  const maxDayCur = new Date(y, m, 0).getDate();
  const safeDueCur = Math.min(Math.max(1, dueDay), maxDayCur);
  if (d <= safeDueCur) {
    return toISODate(new Date(y, m - 1, safeDueCur));
  }
  const nextMonthDate = new Date(y, m, 1);
  const ny = nextMonthDate.getFullYear();
  const nm = nextMonthDate.getMonth();
  const maxDayNext = new Date(ny, nm + 1, 0).getDate();
  const safeDueNext = Math.min(Math.max(1, dueDay), maxDayNext);
  return toISODate(new Date(ny, nm, safeDueNext));
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const UPPERCASE_CARD_TOKENS = new Set(['BTG', 'BB', 'C6', 'XP', 'PJ', 'MEI', 'BRB', 'VIP', 'ELO', 'AMEX']);
const LOWERCASE_CONNECTORS = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);

/**
 * Formata o nome do cartão com iniciais maiúsculas (Title Case),
 * preservando siglas bancárias (BTG, BB, C6, XP, etc.).
 */
export function formatCardNameTitleCase(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (UPPERCASE_CARD_TOKENS.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_CONNECTORS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export const MONTH_LABELS_PT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

/**
 * Retorna o valor Previsto de uma categoria para um mês específico ("YYYY-MM").
 * - Se o mês já foi definido (ou explicitamente zerado) em `monthlyBudgets[yearMonth]`, usa esse valor.
 * - Caso contrário, herda do mês configurado mais recente anterior (ou `monthlyBudget` legado)
 *   para NUNCA resetar o planejamento sem autorização do usuário.
 */
export function getCategoryBudgetForMonth(
  cat: { monthlyBudget?: number; monthlyBudgets?: Record<string, number> },
  yearMonth: string
): number {
  if (cat.monthlyBudgets && Object.prototype.hasOwnProperty.call(cat.monthlyBudgets, yearMonth)) {
    return Math.max(0, cat.monthlyBudgets[yearMonth] ?? 0);
  }
  if (cat.monthlyBudgets) {
    const priorKeys = Object.keys(cat.monthlyBudgets)
      .filter((k) => k < yearMonth)
      .sort();
    if (priorKeys.length > 0) {
      return Math.max(0, cat.monthlyBudgets[priorKeys[priorKeys.length - 1]] ?? 0);
    }
  }
  return Math.max(0, cat.monthlyBudget ?? 0);
}

/**
 * Retorna o ID do cartão de crédito mais utilizado pelo usuário (maior nº de lançamentos).
 * Se nenhum lançamento referenciar cartões ainda, retorna o primeiro cartão de crédito cadastrado.
 */
export function getMostFrequentCreditCard(
  transactions: Array<{ cardId?: string }>,
  cards: Array<{ id: string; kind: 'credit' | 'debit' | 'both' }>
): string | undefined {
  const creditCards = cards.filter((c) => c.kind === 'credit' || c.kind === 'both');
  if (creditCards.length === 0) return undefined;

  const counts = new Map<string, number>();
  for (const c of creditCards) counts.set(c.id, 0);
  for (const t of transactions) {
    if (t.cardId && counts.has(t.cardId)) {
      counts.set(t.cardId, (counts.get(t.cardId) ?? 0) + 1);
    }
  }

  let bestId = creditCards[0].id;
  let bestCount = -1;
  for (const c of creditCards) {
    const cnt = counts.get(c.id) ?? 0;
    if (cnt > bestCount) {
      bestCount = cnt;
      bestId = c.id;
    }
  }
  return bestId;
}

/**
 * Determina o status inicial de uma despesa no cartão de crédito:
 * - Se o vencimento da fatura correspondente já passou (fatura antiga/paga), nasce como 'completed' (Pago).
 * - Se o vencimento da fatura ainda é hoje ou futuro (fatura aberta), nasce como 'pending' (Pendente).
 */
export function resolveCreditExpenseStatus(
  txDateISO: string,
  card?: { closingDay: number; dueDay: number }
): 'completed' | 'pending' {
  const todayISO = getTodayISO();
  if (card) {
    const dueDateISO = computeCardDueDateISO(txDateISO, card.closingDay, card.dueDay);
    return dueDateISO < todayISO ? 'completed' : 'pending';
  }
  // Sem cartão vinculado: meses anteriores ao mês atual já foram fechados/pagos
  return txDateISO.slice(0, 7) < todayISO.slice(0, 7) ? 'completed' : 'pending';
}
