import { createClient } from '@supabase/supabase-js';

const PLUGGY_API_BASE = 'https://api.pluggy.ai';

// In-memory rate limit per user/IP (max 24 syncs per minute to support per-bank progressive sync)
const rateBucket = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxReqPerMin = 24): boolean {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxReqPerMin) return false;
  entry.count += 1;
  return true;
}

function mapConnectorToInstitution(name: string): string {
  const n = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (n.includes('itau')) return 'itau';
  if (n.includes('nubank') || n.includes('nu pagamentos') || n.includes('nu financeira') || n.includes('nuinvest')) return 'nubank';
  if (n.includes('btg')) return 'btg';
  if (n.includes('santander')) return 'santander';
  if (n.includes('bradesco')) return 'bradesco';
  if (n.includes('banco do brasil') || n === 'bb') return 'bb';
  if (n.includes('caixa')) return 'caixa';
  if (n.includes('inter')) return 'inter';
  if (n.includes('c6')) return 'c6';
  return 'outro';
}

const UPPERCASE_TOKENS = new Set(['BTG', 'BB', 'C6', 'XP', 'PJ', 'MEI', 'BRB', 'VIP', 'ELO', 'AMEX']);
const LOWERCASE_WORDS = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);

function titleCaseName(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (UPPERCASE_TOKENS.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function friendlyAccountName(rawName: string, institution: string, isCard: boolean): string {
  const map: Record<string, string> = {
    nubank: isCard ? 'Nubank' : 'Conta Nubank',
    itau: isCard ? 'Itaú' : 'Conta Itaú',
    btg: isCard ? 'BTG Pactual' : 'Conta BTG',
    inter: isCard ? 'Inter' : 'Conta Inter',
    santander: isCard ? 'Santander' : 'Conta Santander',
    bradesco: isCard ? 'Bradesco' : 'Conta Bradesco',
    bb: isCard ? 'Banco do Brasil' : 'Conta BB',
    caixa: isCard ? 'Caixa' : 'Conta Caixa',
    c6: isCard ? 'C6 Bank' : 'Conta C6',
  };
  const formattedRaw = titleCaseName(rawName);
  if (institution !== 'outro' && map[institution]) {
    if (isCard && formattedRaw) {
      const tierMatch = formattedRaw.match(/\b(Platinum|Ultravioleta|Black|Infinite|Gold|Signature|Carbon|Mastercard|Visa)\b/i);
      if (tierMatch) {
        const tier = titleCaseName(tierMatch[1]);
        if (!map[institution].toLowerCase().includes(tier.toLowerCase())) {
          return `${map[institution]} ${tier}`;
        }
      }
    }
    return map[institution];
  }
  const clipped = formattedRaw.length > 26 ? `${formattedRaw.slice(0, 25).trim()}…` : formattedRaw;
  return clipped || (isCard ? 'Cartão' : 'Conta');
}

async function pluggyFetch(path: string, apiKey: string) {
  const resp = await fetch(`${PLUGGY_API_BASE}${path}`, {
    headers: {
      'X-API-KEY': apiKey,
      Accept: 'application/json',
    },
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`Pluggy ${path} (HTTP ${resp.status}): ${errText.slice(0, 180)}`) as Error & {
      status?: number;
    };
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}

async function pluggyFetchCursorPages(
  endpointBase: string,
  initialQuery: string,
  apiKey: string,
  maxPages = 6
): Promise<any[]> {
  const all: any[] = [];
  const seenPaths = new Set<string>();
  let nextPath: string | null = `${endpointBase}?${initialQuery}`;

  for (let page = 1; page <= maxPages && nextPath; page++) {
    if (seenPaths.has(nextPath)) break;
    seenPaths.add(nextPath);

    const data = await pluggyFetch(nextPath, apiKey);
    const results: any[] = Array.isArray(data?.results) ? data.results : [];
    all.push(...results);

    const rawNext = data?.next;
    if (!rawNext || typeof rawNext !== 'string') {
      nextPath = null;
      break;
    }

    if (rawNext.startsWith('http://') || rawNext.startsWith('https://')) {
      try {
        const u = new URL(rawNext);
        nextPath = `${u.pathname}${u.search}`;
      } catch {
        nextPath = null;
      }
    } else if (rawNext.startsWith('/')) {
      nextPath = rawNext;
    } else if (rawNext.startsWith('?')) {
      nextPath = `${endpointBase}${rawNext}`;
    } else {
      nextPath = `${endpointBase}?${initialQuery}&after=${encodeURIComponent(rawNext)}`;
    }
  }
  return all;
}

async function pluggyFetchTransactionsV2(
  accountId: string,
  dateFrom: string,
  apiKey: string
): Promise<any[]> {
  const query = `accountId=${encodeURIComponent(accountId)}&dateFrom=${encodeURIComponent(dateFrom)}`;
  try {
    return await pluggyFetchCursorPages('/v2/transactions', query, apiKey, 6);
  } catch (err: any) {
    // Only fall back to legacy v1 if v2 ever returns 404
    if (err?.status === 404) {
      const legacy = await pluggyFetch(
        `/transactions?accountId=${encodeURIComponent(accountId)}&from=${encodeURIComponent(dateFrom)}`,
        apiKey
      );
      return Array.isArray(legacy?.results) ? legacy.results : [];
    }
    throw err;
  }
}

async function pluggyFetchInvestments(itemId: string, apiKey: string): Promise<any[]> {
  const query = `itemId=${encodeURIComponent(itemId)}`;
  try {
    return await pluggyFetchCursorPages('/v2/investments', query, apiKey, 4);
  } catch (err: any) {
    // Fall back to /investments without legacy page/pageSize params (which can return 400)
    if (err?.status === 404 || err?.status === 400) {
      return await pluggyFetchCursorPages('/investments', query, apiKey, 4);
    }
    throw err;
  }
}

function describePluggyError(err: any, productLabel: string): string {
  const status = err?.status;
  if (status === 403) {
    return `${productLabel}: acesso negado (HTTP 403) — verifique se este produto/banco está marcado em "Acesso via API" e no consentimento Open Finance no meu.pluggy.ai.`;
  }
  if (status === 404) {
    return `${productLabel}: não disponível para este conector (HTTP 404).`;
  }
  if (status === 429) {
    return `${productLabel}: limite temporário de requisições da Pluggy atingido (HTTP 429). Aguarde 1 minuto.`;
  }
  return `${productLabel}: ${err?.message || 'erro desconhecido ao consultar a Pluggy.'}`;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Rate limit by Supabase user or IP
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const clientIp = String(req.headers['x-forwarded-for'] || 'anon').split(',')[0].trim();
  let rateKey = `ip:${clientIp}`;

  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (token && supabaseUrl && supabaseAnonKey) {
    const sb = createClient(supabaseUrl, supabaseAnonKey);
    const { data } = await sb.auth.getUser(token);
    if (data?.user) rateKey = `usr:${data.user.id}`;
  }

  if (!checkRateLimit(rateKey, 24)) {
    return res.status(429).json({ error: 'Muitas sincronizações seguidas. Aguarde 1 minuto.' });
  }

  const {
    clientId,
    clientSecret,
    itemIds = [],
    itemLabels = {},
    fromDate,
    syncAccounts = true,
    syncTransactions = true,
    syncInvestments = true,
  } = req.body || {};

  if (!clientId || !clientSecret || typeof clientId !== 'string' || typeof clientSecret !== 'string') {
    return res.status(400).json({ error: 'Informe seu Client ID e Client Secret do Meu Pluggy.' });
  }

  const cleanItemIds: string[] = Array.isArray(itemIds)
    ? itemIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
    : [];

  if (cleanItemIds.length === 0) {
    return res.status(400).json({ error: 'Informe pelo menos um Item ID de banco conectado no Meu Pluggy.' });
  }

  try {
    // 1. Exchange Client ID & Client Secret for temporary Pluggy API Key
    const authResp = await fetch(`${PLUGGY_API_BASE}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
      }),
    });

    if (!authResp.ok) {
      return res.status(401).json({
        error: 'Client ID ou Client Secret inválidos no Meu Pluggy. Verifique em meu.pluggy.ai → Acesso via API.',
      });
    }

    const authJson = await authResp.json();
    const apiKey: string = authJson?.apiKey;
    if (!apiKey) {
      return res.status(502).json({ error: 'A Pluggy não retornou uma chave de sessão válida.' });
    }

    const defaultFrom =
      typeof fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fromDate)
        ? fromDate
        : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const syncedItems: Array<{
      itemId: string;
      bankName: string;
      institution: string;
      status: string;
      executionStatus?: string;
      lastUpdatedAt?: string;
    }> = [];

    const normalizedAccounts: Array<{
      pluggyId: string;
      itemId: string;
      name: string;
      institution: string;
      subtype: string;
      balance: number;
    }> = [];

    const normalizedCards: Array<{
      pluggyId: string;
      itemId: string;
      name: string;
      institution: string;
      brand: string;
      limit: number;
      closingDay: number;
      dueDay: number;
      lastFour?: string;
      balance: number;
      hasExactDates?: boolean;
    }> = [];

    const normalizedTransactions: Array<{
      pluggyId: string;
      pluggyAccountId: string;
      isCreditCard: boolean;
      bankName: string;
      institution: string;
      description: string;
      amount: number;
      type: 'income' | 'expense';
      date: string;
      status: 'completed' | 'pending';
      paymentMethod: string;
      categoryHint?: string;
      merchant?: string;
      installmentNumber?: number;
      totalInstallments?: number;
    }> = [];

    const normalizedInvestments: Array<{
      pluggyId: string;
      itemId: string;
      name: string;
      code?: string;
      assetClass: 'renda_fixa' | 'acoes' | 'fiis' | 'cripto' | 'imobilizado';
      broker: string;
      sector: string;
      balance: number;
      netBalance?: number;
      taxes?: number;
      invested: number;
      profit: number;
      cdiPercent?: number;
      appliedDate?: string;
      trancheCount?: number;
    }> = [];

    const diagnostics: Array<{
      itemId: string;
      bankName: string;
      institution: string;
      status: string;
      executionStatus?: string;
      lastUpdatedAt?: string;
      accountsCount: number;
      cardsCount: number;
      billsCount: number;
      transactionsCount: number;
      cardTransactionsCount: number;
      investmentsCount: number;
      warnings: string[];
    }> = [];

    const itemErrors: Array<{ itemId: string; message: string }> = [];

    for (const itemId of cleanItemIds.slice(0, 10)) {
      const itemWarnings: string[] = [];
      let accountsCount = 0;
      let cardsCount = 0;
      let billsCount = 0;
      let transactionsCount = 0;
      let cardTransactionsCount = 0;
      let investmentsCount = 0;

      try {
        // Fetch item metadata & statusDetail
        let bankName = 'Banco Open Finance';
        let itemStatus = 'UPDATED';
        let executionStatus: string | undefined;
        let lastUpdatedAt: string | undefined;

        try {
          const itemData = await pluggyFetch(`/items/${encodeURIComponent(itemId)}`, apiKey);
          bankName = itemData?.connector?.name || bankName;
          itemStatus = String(itemData?.status || itemStatus).toUpperCase();
          executionStatus = itemData?.executionStatus
            ? String(itemData.executionStatus).toUpperCase()
            : undefined;
          lastUpdatedAt = itemData?.lastUpdatedAt || itemData?.updatedAt;

          if (itemStatus === 'UPDATING') {
            itemWarnings.push(
              'Esta conexão ainda está atualizando no Meu Pluggy. Aguarde 1–2 minutos e sincronize novamente para receber cartões e investimentos.'
            );
          } else if (itemStatus === 'LOGIN_ERROR' || itemStatus === 'OUTDATED' || itemStatus === 'WAITING_USER_INPUT') {
            itemWarnings.push(
              `Conexão com status "${itemStatus}" no Meu Pluggy — abra meu.pluggy.ai e clique em atualizar/reconectar este banco.`
            );
          }

          if (executionStatus === 'PARTIAL_SUCCESS') {
            itemWarnings.push(
              'A Pluggy sincronizou apenas parte dos produtos deste banco (PARTIAL_SUCCESS). Alguns dados como cartão ou investimentos podem não ter sido liberados pelo banco.'
            );
          }

          const sd = itemData?.statusDetail;
          if (sd && typeof sd === 'object') {
            const productLabels: Record<string, string> = {
              accounts: 'Contas',
              creditCards: 'Cartões de Crédito',
              transactions: 'Transações',
              investments: 'Investimentos',
            };
            for (const [key, label] of Object.entries(productLabels)) {
              const detail = sd[key];
              if (!detail || typeof detail !== 'object') continue;
              if (Array.isArray(detail.warnings) && detail.warnings.length > 0) {
                const msg = detail.warnings
                  .map((w: any) => w?.message || w?.code || String(w))
                  .filter(Boolean)
                  .join('; ');
                if (msg) itemWarnings.push(`${label}: ${msg}`);
              } else if (detail.isUpdated === false && detail.lastUpdatedAt === null) {
                itemWarnings.push(`${label}: ainda não sincronizado ou sem consentimento neste banco.`);
              }
            }
          }
        } catch (metaErr: any) {
          // Some personal tokens may restrict /items/:id; derive bank name from accounts below
          if (metaErr?.status === 404) {
            throw new Error(
              'Item ID não encontrado na sua conta Meu Pluggy. Confira se o ID foi copiado corretamente.'
            );
          }
        }

        const userHintLabel =
          itemLabels && typeof itemLabels === 'object' && typeof itemLabels[itemId] === 'string'
            ? itemLabels[itemId].trim()
            : '';

        let institution = mapConnectorToInstitution(bankName);
        if (institution === 'outro' && userHintLabel) {
          institution = mapConnectorToInstitution(userHintLabel);
          if (bankName === 'Banco Open Finance') bankName = titleCaseName(userHintLabel);
        }

        // Fetch Accounts (BANK + CREDIT)
        const accResp = await pluggyFetch(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey);
        const accList: any[] = Array.isArray(accResp?.results) ? accResp.results : [];

        // Scan ALL accounts in this item to infer bank institution when /items/:id is restricted
        if (institution === 'outro') {
          for (const a of accList) {
            const candidate = mapConnectorToInstitution(
              `${a?.marketingName || ''} ${a?.name || ''} ${a?.owner || ''}`
            );
            if (candidate !== 'outro') {
              institution = candidate;
              if (bankName === 'Banco Open Finance') {
                bankName = friendlyAccountName(a?.marketingName || a?.name || '', candidate, true);
              }
              break;
            }
          }
        }

        if (bankName === 'Banco Open Finance' && accList.length > 0) {
          bankName = titleCaseName(accList[0]?.marketingName || accList[0]?.name || bankName);
          institution = mapConnectorToInstitution(bankName);
        }

        syncedItems.push({
          itemId,
          bankName,
          institution,
          status: itemStatus,
          executionStatus,
          lastUpdatedAt,
        });

        for (const acc of accList) {
          const accType = String(acc.type || '').toUpperCase();
          const accSubtype = String(acc.subtype || '').toUpperCase();
          const isCreditCard = accType === 'CREDIT' || accSubtype.includes('CREDIT');
          const accInst =
            institution !== 'outro' ? institution : mapConnectorToInstitution(String(acc.name || ''));

          if (isCreditCard) {
            cardsCount += 1;

            // Fetch official credit card bills (/bills?accountId=...) to obtain exact dueDate & open bill amount
            let latestBill: any = null;
            try {
              const billsResp = await pluggyFetch(
                `/bills?accountId=${encodeURIComponent(acc.id)}`,
                apiKey
              );
              const billList: any[] = Array.isArray(billsResp?.results) ? billsResp.results : [];
              billsCount += billList.length;
              if (billList.length > 0) {
                const sortedBills = [...billList].sort((a, b) =>
                  String(b?.dueDate || '').localeCompare(String(a?.dueDate || ''))
                );
                latestBill = sortedBills[0];
              }
            } catch {
              // Bills endpoint optional on some connectors
            }

            const closeDateStr = String(
              acc.creditData?.balanceCloseDate ||
                latestBill?.billClosingDate ||
                latestBill?.closingDate ||
                ''
            );
            const dueDateStr = String(
              acc.creditData?.balanceDueDate || latestBill?.dueDate || ''
            );
            const hasExactDue = /^\d{4}-\d{2}-\d{2}/.test(dueDateStr);
            const hasExactClose = /^\d{4}-\d{2}-\d{2}/.test(closeDateStr);

            const dueDay = hasExactDue
              ? parseInt(dueDateStr.slice(8, 10), 10) || 5
              : 5;
            const closingDay = hasExactClose
              ? parseInt(closeDateStr.slice(8, 10), 10) || 25
              : hasExactDue
              ? ((dueDay - 7 + 28 - 1) % 28) + 1
              : 25;

            const rawBrand = String(acc.creditData?.brand || 'mastercard').toLowerCase();
            const brand = rawBrand.includes('visa')
              ? 'visa'
              : rawBrand.includes('elo')
              ? 'elo'
              : rawBrand.includes('amex')
              ? 'amex'
              : 'mastercard';
            const numStr = String(acc.number || '').replace(/\D/g, '');

            const officialLimit =
              Number(acc.creditData?.creditLimit) ||
              Number(acc.creditData?.availableCreditLimit) ||
              0;
            const officialCardBalance =
              Math.abs(Number(acc.balance) || 0) ||
              Math.abs(Number(latestBill?.totalAmount) || 0);

            if (syncAccounts) {
              normalizedCards.push({
                pluggyId: String(acc.id),
                itemId,
                name: friendlyAccountName(acc.marketingName || acc.name || bankName, accInst, true),
                institution: accInst,
                brand,
                limit: Math.max(0, officialLimit) || 5000,
                closingDay,
                dueDay,
                lastFour: numStr.length >= 4 ? numStr.slice(-4) : undefined,
                balance: officialCardBalance,
                hasExactDates: hasExactDue || hasExactClose,
              });
            }
          } else {
            accountsCount += 1;
            if (syncAccounts) {
              normalizedAccounts.push({
                pluggyId: String(acc.id),
                itemId,
                name: friendlyAccountName(acc.marketingName || acc.name || bankName, accInst, false),
                institution: accInst,
                subtype: accSubtype.includes('SAVING') ? 'savings' : 'checking',
                balance: Number(acc.balance) || 0,
              });
            }
          }

          // Fetch Transactions for this account via Pluggy v2 cursor pagination (/v2/transactions)
          if (syncTransactions) {
            try {
              const txList = await pluggyFetchTransactionsV2(String(acc.id), defaultFrom, apiKey);
              let accTxCount = 0;

              for (const tx of txList) {
                const rawAmt = Number(tx.amount) || 0;
                if (Math.abs(rawAmt) < 0.01) continue;
                const txDate = String(tx.date || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) continue;

                // Trust Pluggy's explicit tx.type (DEBIT = expense, CREDIT = income) FIRST
                // to avoid flipping credit card purchases when a bank sends DEBIT with a negative amount!
                const pluggyTxType = String(tx.type || '').toUpperCase();
                let mappedType: 'income' | 'expense';
                if (pluggyTxType === 'DEBIT') {
                  mappedType = 'expense';
                } else if (pluggyTxType === 'CREDIT') {
                  mappedType = 'income';
                } else if (isCreditCard) {
                  mappedType = rawAmt < 0 ? 'income' : 'expense';
                } else {
                  mappedType = rawAmt > 0 ? 'income' : 'expense';
                }

                // Skip credit card bill payment refunds inside card statement to prevent double counting
                const descClean = String(tx.description || tx.descriptionRaw || 'Movimentação').trim();
                const descNorm = descClean
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase();
                if (
                  isCreditCard &&
                  mappedType === 'income' &&
                  /pagamento.*fatura|pagto.*fatura|fatura paga|pagamento recebido/.test(descNorm)
                ) {
                  continue;
                }

                const pmRaw = String(tx.paymentData?.paymentMethod || '').toLowerCase();
                const paymentMethod = isCreditCard
                  ? 'credit'
                  : pmRaw.includes('pix') || descNorm.includes('pix')
                  ? 'pix'
                  : pmRaw.includes('boleto') || descNorm.includes('boleto')
                  ? 'boleto'
                  : pmRaw.includes('ted') || pmRaw.includes('doc') || descNorm.includes('transf')
                  ? 'transfer'
                  : 'debit';

                normalizedTransactions.push({
                  pluggyId: String(tx.id),
                  pluggyAccountId: String(acc.id),
                  isCreditCard,
                  bankName,
                  institution: accInst,
                  description: descClean,
                  amount: Math.round(Math.abs(rawAmt) * 100) / 100,
                  type: mappedType,
                  date: txDate,
                  status: String(tx.status || '').toUpperCase() === 'PENDING' ? 'pending' : 'completed',
                  paymentMethod,
                  categoryHint: tx.category ? String(tx.category) : undefined,
                  merchant: tx.merchant?.businessName || tx.merchant?.name || undefined,
                  installmentNumber: tx.creditCardMetadata?.installmentNumber || undefined,
                  totalInstallments: tx.creditCardMetadata?.totalInstallments || undefined,
                });
                accTxCount += 1;
                transactionsCount += 1;
                if (isCreditCard) cardTransactionsCount += 1;
              }

              if (isCreditCard && accTxCount === 0 && Math.abs(Number(acc.balance) || 0) > 0) {
                itemWarnings.push(
                  `Cartão "${acc.marketingName || acc.name || bankName}" veio com fatura de R$ ${Math.abs(Number(acc.balance)).toFixed(2).replace('.', ',')}, mas 0 compras no período selecionado. Tente sincronizar com "Todo o ano" ou verifique as permissões de fatura no Meu Pluggy.`
                );
              }
            } catch (txErr: any) {
              itemWarnings.push(
                describePluggyError(
                  txErr,
                  isCreditCard ? `Transações do cartão (${acc.name || bankName})` : `Extrato (${acc.name || bankName})`
                )
              );
            }
          }
        }

        if (syncAccounts && cardsCount === 0 && accountsCount > 0) {
          itemWarnings.push(
            `A Pluggy retornou ${accountsCount} conta(s) bancária(s), mas 0 cartões de crédito neste Item ID. Se você tem cartão no ${bankName}, confira no meu.pluggy.ai se o escopo "Cartões de crédito" foi autorizado no Open Finance.`
          );
        }

        // Fetch Investments for this item via Pluggy v2 cursor pagination (with safe /investments fallback)
        if (syncInvestments) {
          try {
            const invList = await pluggyFetchInvestments(itemId, apiKey);
            // Consolidate multiple tranches of the same product at the same bank
            // (e.g. Nubank exposes each Caixinha deposit as an individual CDB certificate)
            const groupedMap = new Map<
              string,
              {
                pluggyIds: string[];
                itemId: string;
                name: string;
                code?: string;
                assetClass: 'renda_fixa' | 'acoes' | 'fiis' | 'cripto' | 'imobilizado';
                broker: string;
                sector: string;
                balance: number;
                netBalance: number;
                taxes: number;
                invested: number;
                cdiPercent?: number;
                appliedDate?: string;
                trancheCount: number;
              }
            >();

            for (const inv of invList) {
              if (String(inv.status || '').toUpperCase() === 'TOTAL_WITHDRAWAL') continue;
              const netBal = Number(inv.balance) || 0;
              const qtyValBal = (Number(inv.quantity) || 0) * (Number(inv.value) || 0);
              // Use gross balance (inv.amount) when available so total matches the exact figure shown in the bank app (e.g. Nubank)
              const bal =
                Number(inv.amount) > 0
                  ? Number(inv.amount)
                  : netBal > 0
                  ? netBal
                  : qtyValBal;
              if (bal <= 0.009) continue;

              const invTaxes = (Number(inv.taxes) || 0) + (Number(inv.taxes2) || 0);
              const rawType = String(inv.type || '').toUpperCase();
              const rawSub = String(inv.subtype || '').toUpperCase();
              let assetClass: 'renda_fixa' | 'acoes' | 'fiis' | 'cripto' | 'imobilizado' = 'renda_fixa';
              if (rawSub.includes('REAL_ESTATE') || rawSub.includes('FII')) assetClass = 'fiis';
              else if (rawType === 'EQUITY' || rawType === 'ETF') assetClass = 'acoes';
              else if (rawType === 'CRYPTO' || rawSub.includes('CRYPTO')) assetClass = 'cripto';

              const invested = Number(inv.amountOriginal) || netBal || bal;
              const rateType = String(inv.rateType || '').toUpperCase();
              const cdiPercent =
                rateType === 'CDI' && Number(inv.rate) > 0 ? Number(inv.rate) : undefined;

              const rawInvName = String(inv.name || inv.code || 'Investimento').trim();
              const cleanBroker =
                inv.institution?.name && !/meupluggy/i.test(inv.institution.name)
                  ? inv.institution.name
                  : bankName !== 'Banco Open Finance'
                  ? bankName
                  : /nu\s*financeira|nubank/i.test(rawInvName)
                  ? 'Nubank'
                  : /itau/i.test(rawInvName)
                  ? 'Itaú'
                  : /btg/i.test(rawInvName)
                  ? 'BTG Pactual'
                  : 'Open Finance';
              const cleanInvName = /cdb.*nu\s*financeira/i.test(rawInvName)
                ? 'CDB Nubank'
                : /rdb.*nu\s*financeira/i.test(rawInvName)
                ? 'RDB Nubank'
                : rawInvName.replace(/\s*-\s*SOCIEDADE DE CREDITO.*$/i, '').slice(0, 34).trim();
              const finalName = cleanInvName || rawInvName;
              const invDate = String(inv.purchaseDate || inv.issueDate || inv.date || '').slice(0, 10) || undefined;
              const groupKey = `${itemId}::${cleanBroker.toLowerCase()}::${assetClass}::${finalName.toLowerCase()}`;

              const existing = groupedMap.get(groupKey);
              if (existing) {
                existing.pluggyIds.push(String(inv.id));
                existing.balance += bal;
                existing.netBalance += netBal > 0 ? netBal : bal;
                existing.taxes += invTaxes;
                existing.invested += Math.max(0, invested);
                existing.trancheCount += 1;
                if (cdiPercent && (!existing.cdiPercent || cdiPercent > existing.cdiPercent)) {
                  existing.cdiPercent = cdiPercent;
                }
                if (invDate && (!existing.appliedDate || invDate < existing.appliedDate)) {
                  existing.appliedDate = invDate;
                }
              } else {
                groupedMap.set(groupKey, {
                  pluggyIds: [String(inv.id)],
                  itemId,
                  name: finalName,
                  code: inv.code ? String(inv.code).trim() : undefined,
                  assetClass,
                  broker: cleanBroker,
                  sector: inv.subtype || inv.type || 'Open Finance',
                  balance: bal,
                  netBalance: netBal > 0 ? netBal : bal,
                  taxes: invTaxes,
                  invested: Math.max(0, invested),
                  cdiPercent,
                  appliedDate: invDate,
                  trancheCount: 1,
                });
              }
            }

            for (const g of groupedMap.values()) {
              const roundedBal = Math.round(g.balance * 100) / 100;
              const roundedNet = Math.round(g.netBalance * 100) / 100;
              const roundedTaxes = Math.round(g.taxes * 100) / 100;
              const roundedInv = Math.round(g.invested * 100) / 100;
              const roundedProfit = Math.max(0, Math.round((roundedBal - roundedInv) * 100) / 100);
              const slug = g.name
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_|_$/g, '');
              normalizedInvestments.push({
                pluggyId: g.trancheCount > 1 ? `grouped_${g.itemId}_${slug}` : g.pluggyIds[0],
                itemId: g.itemId,
                name: g.name,
                code: g.code,
                assetClass: g.assetClass,
                broker: g.broker,
                sector: g.sector,
                balance: roundedBal,
                netBalance: roundedNet,
                taxes: roundedTaxes,
                invested: roundedInv,
                profit: roundedProfit,
                cdiPercent: g.cdiPercent,
                appliedDate: g.appliedDate,
                trancheCount: g.trancheCount,
              });
              investmentsCount += 1;
            }

            if (investmentsCount === 0) {
              const hint =
                institution === 'btg'
                  ? 'No BTG Pactual, a conta bancária e os investimentos frequentemente usam conectores/Item IDs separados (BTG Banking × BTG Investimentos) no meu.pluggy.ai.'
                  : institution === 'nubank'
                  ? 'No Nubank, confira se o compartilhamento de "Investimentos" (Fase 4B) foi marcado no consentimento Open Finance no app do Nubank.'
                  : 'Confira se o consentimento de "Investimentos" foi autorizado neste banco no meu.pluggy.ai.';
              itemWarnings.push(`0 investimentos retornados pela Pluggy neste Item ID. ${hint}`);
            }
          } catch (invErr: any) {
            itemWarnings.push(describePluggyError(invErr, 'Investimentos'));
          }
        }

        diagnostics.push({
          itemId,
          bankName,
          institution,
          status: itemStatus,
          executionStatus,
          lastUpdatedAt,
          accountsCount,
          cardsCount,
          billsCount,
          transactionsCount,
          cardTransactionsCount,
          investmentsCount,
          warnings: itemWarnings,
        });
      } catch (itemErr: any) {
        const msg = itemErr?.message || 'Erro ao sincronizar este banco.';
        itemErrors.push({ itemId, message: msg });
        diagnostics.push({
          itemId,
          bankName: 'Falha na conexão',
          institution: 'outro',
          status: 'ERROR',
          accountsCount,
          cardsCount,
          billsCount,
          transactionsCount,
          cardTransactionsCount,
          investmentsCount,
          warnings: [msg],
        });
      }
    }

    return res.status(200).json({
      syncedAt: new Date().toISOString(),
      items: syncedItems,
      accounts: normalizedAccounts,
      cards: normalizedCards,
      transactions: normalizedTransactions,
      investments: normalizedInvestments,
      diagnostics,
      errors: itemErrors,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'Erro inesperado ao sincronizar com o Meu Pluggy.',
      detail: err?.message,
    });
  }
}
