import { createClient } from '@supabase/supabase-js';

const PLUGGY_API_BASE = 'https://api.pluggy.ai';

// In-memory rate limit per user/IP (max 12 syncs per minute)
const rateBucket = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxReqPerMin = 12): boolean {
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
  if (n.includes('nubank') || n.includes('nu pagamentos')) return 'nubank';
  if (n.includes('btg')) return 'btg';
  if (n.includes('santander')) return 'santander';
  if (n.includes('bradesco')) return 'bradesco';
  if (n.includes('banco do brasil') || n === 'bb') return 'bb';
  if (n.includes('caixa')) return 'caixa';
  if (n.includes('inter')) return 'inter';
  if (n.includes('c6')) return 'c6';
  return 'outro';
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
  if (institution !== 'outro' && map[institution]) return map[institution];
  return rawName.length > 26 ? `${rawName.slice(0, 25).trim()}…` : rawName;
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
    throw new Error(`Pluggy ${path} (${resp.status}): ${errText.slice(0, 180)}`);
  }
  return resp.json();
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

  if (!checkRateLimit(rateKey, 12)) {
    return res.status(429).json({ error: 'Muitas sincronizações seguidas. Aguarde 1 minuto.' });
  }

  const {
    clientId,
    clientSecret,
    itemIds = [],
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
      invested: number;
      profit: number;
      cdiPercent?: number;
      appliedDate?: string;
    }> = [];

    const itemErrors: Array<{ itemId: string; message: string }> = [];

    for (const itemId of cleanItemIds.slice(0, 10)) {
      try {
        // Fetch item metadata (optional fallback if route restricted)
        let bankName = 'Banco Open Finance';
        let itemStatus = 'UPDATED';
        let lastUpdatedAt: string | undefined;
        try {
          const itemData = await pluggyFetch(`/items/${encodeURIComponent(itemId)}`, apiKey);
          bankName = itemData?.connector?.name || bankName;
          itemStatus = itemData?.status || itemStatus;
          lastUpdatedAt = itemData?.lastUpdatedAt || itemData?.updatedAt;
        } catch {
          // Some personal tokens may restrict /items/:id; we still derive bank name from accounts
        }

        const institution = mapConnectorToInstitution(bankName);

        // Fetch Accounts (BANK + CREDIT)
        const accResp = await pluggyFetch(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey);
        const accList: any[] = Array.isArray(accResp?.results) ? accResp.results : [];

        if (bankName === 'Banco Open Finance' && accList[0]?.bankData?.transferNumber) {
          bankName = accList[0]?.name || bankName;
        }

        syncedItems.push({
          itemId,
          bankName,
          institution,
          status: itemStatus,
          lastUpdatedAt,
        });

        for (const acc of accList) {
          const accType = String(acc.type || '').toUpperCase();
          const accInst =
            institution !== 'outro' ? institution : mapConnectorToInstitution(String(acc.name || ''));

          if (accType === 'CREDIT') {
            const closeDateStr = String(acc.creditData?.balanceCloseDate || '');
            const dueDateStr = String(acc.creditData?.balanceDueDate || '');
            const closingDay = /^\d{4}-\d{2}-\d{2}/.test(closeDateStr)
              ? parseInt(closeDateStr.slice(8, 10), 10) || 25
              : 25;
            const dueDay = /^\d{4}-\d{2}-\d{2}/.test(dueDateStr)
              ? parseInt(dueDateStr.slice(8, 10), 10) || 5
              : 5;
            const rawBrand = String(acc.creditData?.brand || 'mastercard').toLowerCase();
            const brand = rawBrand.includes('visa')
              ? 'visa'
              : rawBrand.includes('elo')
              ? 'elo'
              : rawBrand.includes('amex')
              ? 'amex'
              : 'mastercard';
            const numStr = String(acc.number || '').replace(/\D/g, '');

            if (syncAccounts) {
              normalizedCards.push({
                pluggyId: String(acc.id),
                itemId,
                name: friendlyAccountName(acc.marketingName || acc.name || bankName, accInst, true),
                institution: accInst,
                brand,
                limit: Math.max(0, Number(acc.creditData?.creditLimit) || 5000),
                closingDay,
                dueDay,
                lastFour: numStr.length >= 4 ? numStr.slice(-4) : undefined,
                balance: Math.abs(Number(acc.balance) || 0),
              });
            }
          } else if (syncAccounts) {
            normalizedAccounts.push({
              pluggyId: String(acc.id),
              itemId,
              name: friendlyAccountName(acc.marketingName || acc.name || bankName, accInst, false),
              institution: accInst,
              subtype: String(acc.subtype || 'CHECKING_ACCOUNT').toLowerCase().includes('saving')
                ? 'savings'
                : 'checking',
              balance: Number(acc.balance) || 0,
            });
          }

          // Fetch Transactions for this account
          if (syncTransactions) {
            try {
              const txResp = await pluggyFetch(
                `/transactions?accountId=${encodeURIComponent(acc.id)}&from=${encodeURIComponent(defaultFrom)}&pageSize=500`,
                apiKey
              );
              const txList: any[] = Array.isArray(txResp?.results) ? txResp.results : [];
              for (const tx of txList) {
                const rawAmt = Number(tx.amount) || 0;
                if (Math.abs(rawAmt) < 0.01) continue;
                const txDate = String(tx.date || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) continue;

                const isCreditCard = accType === 'CREDIT';
                // In Pluggy: on BANK accounts, DEBIT (negative) = expense, CREDIT (positive) = income.
                // On CREDIT card accounts, positive/DEBIT = purchase (expense), negative/CREDIT = refund/payment.
                const pluggyTxType = String(tx.type || '').toUpperCase();
                let mappedType: 'income' | 'expense';
                if (isCreditCard) {
                  mappedType = pluggyTxType === 'CREDIT' || rawAmt < 0 ? 'income' : 'expense';
                } else {
                  mappedType = pluggyTxType === 'CREDIT' || rawAmt > 0 ? 'income' : 'expense';
                }

                // Skip credit card bill payment refunds inside card statement to prevent double counting
                const descClean = String(tx.description || tx.descriptionRaw || 'Movimentação').trim();
                const descNorm = descClean
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase();
                if (isCreditCard && mappedType === 'income' && /pagamento.*fatura|pagto.*fatura|fatura paga/.test(descNorm)) {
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
              }
            } catch {
              // Continue syncing other accounts even if one account has no transactions
            }
          }
        }

        // Fetch Investments for this item
        if (syncInvestments) {
          try {
            const invResp = await pluggyFetch(
              `/investments?itemId=${encodeURIComponent(itemId)}`,
              apiKey
            );
            const invList: any[] = Array.isArray(invResp?.results) ? invResp.results : [];
            for (const inv of invList) {
              const bal = Number(inv.balance) || 0;
              if (bal <= 0) continue;
              const rawType = String(inv.type || '').toUpperCase();
              const rawSub = String(inv.subtype || '').toUpperCase();
              let assetClass: 'renda_fixa' | 'acoes' | 'fiis' | 'cripto' | 'imobilizado' = 'renda_fixa';
              if (rawSub.includes('REAL_ESTATE') || rawSub.includes('FII')) assetClass = 'fiis';
              else if (rawType === 'EQUITY' || rawType === 'ETF') assetClass = 'acoes';
              else if (rawType === 'CRYPTO' || rawSub.includes('CRYPTO')) assetClass = 'cripto';

              const invested = Number(inv.amountOriginal) || Number(inv.amount) || bal;
              const profit =
                inv.amountProfit !== undefined && inv.amountProfit !== null
                  ? Number(inv.amountProfit)
                  : Math.max(0, Math.round((bal - invested) * 100) / 100);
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

              normalizedInvestments.push({
                pluggyId: String(inv.id),
                itemId,
                name: cleanInvName || rawInvName,
                code: inv.code ? String(inv.code).trim() : undefined,
                assetClass,
                broker: cleanBroker,
                sector: inv.subtype || inv.type || 'Open Finance',
                balance: Math.round(bal * 100) / 100,
                invested: Math.round(Math.max(0, invested) * 100) / 100,
                profit: Math.round(profit * 100) / 100,
                cdiPercent,
                appliedDate: inv.date ? String(inv.date).slice(0, 10) : undefined,
              });
            }
          } catch {
            // Investments endpoint may not be enabled on every connector
          }
        }
      } catch (itemErr: any) {
        itemErrors.push({
          itemId,
          message: itemErr?.message || 'Erro ao sincronizar este banco.',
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
      errors: itemErrors,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'Erro inesperado ao sincronizar com o Meu Pluggy.',
      detail: err?.message,
    });
  }
}
