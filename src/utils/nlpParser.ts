import { BankAccount, BankCard, Category, PaymentMethod, SmartParsedItem, Transaction } from '../types/finance';
import { generateId, getMostFrequentCreditCard, getTodayISO, getYesterdayISO } from './formatters';

const KEYWORD_CATEGORY_MAP: Array<{ keywords: string[]; categoryId: string }> = [
  { keywords: ['mercado', 'supermercado', 'atacadao', 'assai', 'carrefour', 'pao de acucar', 'hortifruti', 'feira', 'padaria', 'restaurante', 'ifood', 'almoco', 'almoço', 'jantar', 'cafe', 'café', 'lanche', 'pizza', 'burger', 'hamburguer', 'sushi', 'acougue', 'açougue'], categoryId: 'cat_alimentacao' },
  { keywords: ['uber', '99', 'taxi', 'táxi', 'gasolina', 'etanol', 'combustivel', 'combustível', 'posto', 'estacionamento', 'pedagio', 'pedágio', 'onibus', 'ônibus', 'metro', 'metrô', 'passagem', 'ipva', 'mecanico', 'oficina'], categoryId: 'cat_transporte' },
  { keywords: ['aluguel', 'condominio', 'condomínio', 'luz', 'energia', 'agua', 'água', 'gas', 'gás', 'iptu', 'internet', 'vivo', 'claro', 'tim', 'celular', 'telefone', 'faxina', 'diarista', 'moveis', 'móveis', 'decoracao', 'decoração'], categoryId: 'cat_moradia' },
  { keywords: ['farmacia', 'farmácia', 'drogasil', 'drogaria', 'remedio', 'remédio', 'medico', 'médico', 'dentista', 'consulta', 'exame', 'plano de saude', 'salao', 'salão', 'barbearia', 'cabelo', 'perfume', 'maquiagem'], categoryId: 'cat_saude' },
  { keywords: ['shopping', 'roupa', 'roupas', 'tenis', 'tênis', 'sapato', 'calcado', 'calçado', 'camisa', 'calca', 'calça', 'vestido', 'zara', 'renner', 'riachuelo', 'cea', 'nike', 'adidas'], categoryId: 'cat_vestuario' },
  { keywords: ['netflix', 'spotify', 'disney', 'hbo', 'max', 'prime', 'youtube', 'cinema', 'teatro', 'show', 'bar', 'balada', 'academia', 'smartfit', 'streaming', 'assinatura', 'viagem', 'hotel', 'airbnb', 'jogo', 'steam'], categoryId: 'cat_lazer' },
  { keywords: ['curso', 'faculdade', 'escola', 'livro', 'livros', 'papelaria', 'mensalidade', 'ingles', 'inglês', 'udemy', 'alura', 'pos', 'pós'], categoryId: 'cat_educacao' },
  { keywords: ['pet', 'racao', 'ração', 'veterinario', 'veterinário', 'banho e tosa', 'petshop', 'petz', 'cobasi'], categoryId: 'cat_pet' },
  { keywords: ['presente', 'doacao', 'doação', 'eletronico', 'eletrônico', 'celular novo', 'notebook', 'eletrodomestico', 'amazon', 'mercado livre', 'kabum', 'seguro'], categoryId: 'cat_outros' },
];

const INCOME_KEYWORDS = [
  'recebi', 'ganhei', 'salario', 'salário', 'freela', 'freelance', 'dividendo', 'dividendos',
  'jcp', 'aluguel recebido', 'reembolso', 'bonus', 'bônus', 'plr', '13º', 'decimo terceiro',
  'comissao', 'comissão', 'venda', 'vendi', 'rendimento', 'pix recebido', 'entrou',
];

const PASSIVE_INCOME_KEYWORDS = ['dividendo', 'dividendos', 'jcp', 'rendimento', 'aluguel recebido', 'fii', 'juros'];

const BANK_PATTERNS: Array<{ pattern: RegExp; institution: string }> = [
  { pattern: /\b(itau|itaú)\b/i, institution: 'itau' },
  { pattern: /\b(nubank|nu|roxinho)\b/i, institution: 'nubank' },
  { pattern: /\b(btg|pactual)\b/i, institution: 'btg' },
  { pattern: /\b(santander)\b/i, institution: 'santander' },
  { pattern: /\b(bradesco)\b/i, institution: 'bradesco' },
  { pattern: /\b(banco do brasil|bb)\b/i, institution: 'bb' },
  { pattern: /\b(caixa|cef)\b/i, institution: 'caixa' },
  { pattern: /\b(inter)\b/i, institution: 'inter' },
  { pattern: /\b(c6|c6 bank)\b/i, institution: 'c6' },
];

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseBrazilianAmount(raw: string): number {
  let cleaned = raw.replace(/R\$\s*/gi, '').trim();
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.round(num * 100) / 100;
}

function detectDate(text: string): string {
  const norm = normalize(text);
  if (/\bontem\b/.test(norm)) return getYesterdayISO();
  if (/\banteontem\b/.test(norm)) {
    const d = new Date();
    d.setDate(d.getDate() - 2);
    return d.toISOString().slice(0, 10);
  }
  const ddmm = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (ddmm) {
    const day = ddmm[1].padStart(2, '0');
    const month = ddmm[2].padStart(2, '0');
    const year = ddmm[3]
      ? ddmm[3].length === 2
        ? `20${ddmm[3]}`
        : ddmm[3]
      : String(new Date().getFullYear());
    return `${year}-${month}-${day}`;
  }
  const diaMatch = norm.match(/\bdia\s+(\d{1,2})\b/);
  if (diaMatch) {
    const d = new Date();
    const day = Math.min(parseInt(diaMatch[1], 10), 28);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return getTodayISO();
}

function detectInstitution(
  text: string,
  cards: BankCard[],
  accounts: BankAccount[]
): { cardId?: string; accountId?: string; paymentMethod?: PaymentMethod } {
  const norm = normalize(text);

  let explicitMethod: PaymentMethod | undefined;
  if (/\bpix\b/.test(norm)) explicitMethod = 'pix';
  else if (/\bdebito\b/.test(norm)) explicitMethod = 'debit';
  else if (/\bcredito\b|\bcartao\b|\bparcelado\b|\b\d+x\b/.test(norm)) explicitMethod = 'credit';
  else if (/\bdinheiro\b|\bespecie\b/.test(norm)) explicitMethod = 'cash';
  else if (/\bboleto\b/.test(norm)) explicitMethod = 'boleto';

  // Match custom card names first
  for (const card of cards) {
    if (norm.includes(normalize(card.name))) {
      return {
        cardId: card.id,
        accountId: card.linkedAccountId,
        paymentMethod: explicitMethod ?? (card.kind === 'debit' ? 'debit' : 'credit'),
      };
    }
  }

  // Match bank institution keywords
  for (const bp of BANK_PATTERNS) {
    if (bp.pattern.test(text)) {
      const card = cards.find((c) => c.institution === bp.institution);
      const acc = accounts.find((a) => a.institution === bp.institution);
      if (card && explicitMethod !== 'pix' && explicitMethod !== 'boleto') {
        return {
          cardId: card.id,
          accountId: card.linkedAccountId ?? acc?.id,
          paymentMethod: explicitMethod ?? 'credit',
        };
      }
      if (acc) {
        return {
          accountId: acc.id,
          paymentMethod: explicitMethod ?? 'debit',
        };
      }
    }
  }

  return { paymentMethod: explicitMethod };
}

function inferCategory(
  clause: string,
  type: 'income' | 'expense',
  categories: Category[],
  history: Transaction[]
): string {
  const norm = normalize(clause);

  if (type === 'income') {
    const isPassive = PASSIVE_INCOME_KEYWORDS.some((k) => norm.includes(normalize(k)));
    return isPassive ? 'cat_rec_passiva' : 'cat_rec_ativa';
  }

  // 1. Check user history for learned merchant/description patterns
  for (const tx of history) {
    if (tx.type !== 'expense') continue;
    const txNorm = normalize(tx.merchant || tx.description);
    if (txNorm.length >= 4 && norm.includes(txNorm)) {
      return tx.categoryId;
    }
  }

  // 2. Check custom category names/subcategories
  for (const cat of categories) {
    if (cat.type !== 'expense') continue;
    if (norm.includes(normalize(cat.name))) return cat.id;
    if (cat.subcategories.some((s) => norm.includes(normalize(s)))) return cat.id;
  }

  // 3. Keyword dictionary
  for (const entry of KEYWORD_CATEGORY_MAP) {
    if (entry.keywords.some((k) => norm.includes(normalize(k)))) {
      return entry.categoryId;
    }
  }

  return 'cat_diversos';
}

function cleanDescription(clause: string): string {
  let desc = clause
    .replace(/\b(hoje|ontem|anteontem)\b/gi, '')
    .replace(/\b(gastei|paguei|comprei|recebi|ganhei|entrou|foi|deu|torrei|passei|mandei)\b/gi, '')
    .replace(/R\$\s*\d+(?:[.,]\d{1,2})?/gi, '')
    .replace(/\b\d+(?:[.,]\d{1,2})?\s*(?:reais|real|conto|contos|pila)?\b/gi, '')
    .replace(/\b(?:em\s+)?\d+\s*(?:x|vezes|parcelas?)\b/gi, '')
    .replace(/\b(no|na|nos|nas|do|da|de|com|pelo|pela|via|por)\s+(itau|itaú|nubank|nu|btg|santander|bradesco|caixa|inter|c6|pix|credito|crédito|debito|débito|dinheiro|cartao|cartão)\b/gi, '')
    .replace(/\b(pix|crédito|credito|débito|debito|dinheiro|mensal|todo mês|todo mes)\b/gi, '')
    .replace(/^\s*(no|na|de|do|da|em|para|pro|pra|com)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!desc) return 'Movimentação';
  return desc.charAt(0).toUpperCase() + desc.slice(1);
}

/**
 * Interpreta uma frase em português natural e retorna uma lista de movimentações independentes.
 * Exemplo: "Hoje gastei 150 no mercado, 80 no shopping e 25 de Uber no Itaú."
 */
export function parseNaturalLanguageInput(
  input: string,
  cards: BankCard[],
  accounts: BankAccount[],
  categories: Category[],
  history: Transaction[]
): SmartParsedItem[] {
  const trimmed = input.trim();
  if (!trimmed) return [];

  const globalDate = detectDate(trimmed);
  const globalBank = detectInstitution(trimmed, cards, accounts);
  const globalNorm = normalize(trimmed);
  const globalIsIncome = INCOME_KEYWORDS.some((k) => globalNorm.includes(normalize(k)));

  // Split into independent clauses by comma (NOT decimal commas like 45,90), semicolon, newline, or " e " followed by a number/verb
  const rawClauses = trimmed
    .split(/(?:,(?!\d)|;|\n|\s+e\s+(?=(?:R\$\s*)?\d+|gastei|paguei|comprei|recebi|mais\s+\d+))/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const items: SmartParsedItem[] = [];

  for (const clause of rawClauses) {
    // Find monetary amount in clause
    const amountMatches = clause.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/g);
    if (!amountMatches || amountMatches.length === 0) continue;

    // Pick the first number that is not a date day or installment count
    let amount = 0;
    for (const m of amountMatches) {
      const idx = clause.indexOf(m);
      const after = clause.slice(idx + m.length, idx + m.length + 6).toLowerCase();
      if (/^\s*(x|vezes|\/)/.test(after)) continue;
      const parsed = parseBrazilianAmount(m);
      if (parsed > 0) {
        amount = parsed;
        break;
      }
    }
    if (amount <= 0) continue;

    const clauseNorm = normalize(clause);
    const clauseIsInvoicePayment = /\b(fatura|adiantei|adiantamento.*cartao|pagar.*cartao|paguei.*cartao)\b/.test(clauseNorm);
    const clauseIsIncome =
      !clauseIsInvoicePayment &&
      (INCOME_KEYWORDS.some((k) => clauseNorm.includes(normalize(k))) ||
        (globalIsIncome && !/\b(gastei|paguei|comprei)\b/.test(clauseNorm)));
    const type: 'income' | 'expense' | 'invoice_payment' = clauseIsInvoicePayment
      ? 'invoice_payment'
      : clauseIsIncome
      ? 'income'
      : 'expense';

    const clauseBank = detectInstitution(clause, cards, accounts);
    const preferredCardId = getMostFrequentCreditCard(history, cards);
    const explicitMethod = clauseBank.paymentMethod ?? globalBank.paymentMethod;
    const explicitCardId = clauseBank.cardId ?? (type !== 'income' ? globalBank.cardId : undefined);

    // Padrão para despesas sem forma de pagamento explícita: crédito no cartão mais usado
    const paymentMethod: PaymentMethod =
      type === 'invoice_payment'
        ? explicitMethod && explicitMethod !== 'credit'
          ? explicitMethod
          : 'pix'
        : explicitMethod ??
          (type === 'income'
            ? 'transfer'
            : explicitCardId || preferredCardId
            ? 'credit'
            : 'pix');

    const cardId =
      type === 'invoice_payment'
        ? explicitCardId ?? preferredCardId
        : type === 'expense'
        ? explicitCardId ?? (paymentMethod === 'credit' ? preferredCardId : undefined)
        : undefined;

    const accountId =
      clauseBank.accountId ??
      globalBank.accountId ??
      accounts[0]?.id;

    // Installments: "3x", "em 6 vezes"
    const instMatch = clause.match(/\b(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)\b/i);
    const installments =
      type === 'expense' && instMatch
        ? Math.min(Math.max(parseInt(instMatch[1], 10), 1), 48)
        : undefined;

    // Recurrence
    const isRecurring = /\b(mensal|todo mes|todo mês|recorrente|assinatura|fixo)\b/i.test(clauseNorm);

    const categoryId =
      type === 'invoice_payment'
        ? 'cat_outros'
        : inferCategory(clause, type, categories, history);
    const description =
      type === 'invoice_payment'
        ? `Pagamento Fatura ${cards.find((c) => c.id === cardId)?.name || 'Cartão'}`
        : cleanDescription(clause);

    items.push({
      tempId: generateId('nlp'),
      description,
      amount,
      type,
      categoryId,
      date: detectDate(clause) !== getTodayISO() ? detectDate(clause) : globalDate,
      paymentMethod: installments && installments > 1 ? 'credit' : paymentMethod,
      cardId: type !== 'income' ? cardId : undefined,
      accountId,
      installments,
      isRecurring,
      confidence: description !== 'Movimentação' ? 0.92 : 0.72,
    });
  }

  return items;
}
