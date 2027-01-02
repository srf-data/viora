// Vercel Serverless Cron Job — Daily background Open Finance sync (07:00 BRT / 10:00 UTC)
// Updates bank account balances and consolidated investments directly in Supabase
// for every user who has Meu Pluggy configured, respecting their per-bank investmentSyncModes.

const PLUGGY_BASE = 'https://api.pluggy.ai';

function normText(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function pluggyAuth(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch(`${PLUGGY_BASE}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`Pluggy auth HTTP ${res.status}`);
  const data: any = await res.json();
  if (!data?.apiKey) throw new Error('Missing Pluggy apiKey');
  return data.apiKey;
}

async function pluggyFetch(path: string, apiKey: string): Promise<any> {
  const res = await fetch(`${PLUGGY_BASE}${path}`, {
    headers: { 'X-API-KEY': apiKey },
  });
  if (!res.ok) throw new Error(`Pluggy ${path} HTTP ${res.status}`);
  return res.json();
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default async function handler(req: any, res: any) {
  // Verify Vercel Cron authorization (or manual authorized trigger)
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = String(req.headers?.authorization || '');
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      error: 'Missing SUPABASE_URL/VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Vercel env vars.',
    });
  }

  try {
    const listRes = await fetch(`${supabaseUrl}/rest/v1/viora_user_state?select=user_id,data`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    if (!listRes.ok) {
      return res.status(502).json({ error: `Supabase read failed: HTTP ${listRes.status}` });
    }

    const rows: Array<{ user_id: string; data: any }> = await listRes.json();
    const nowIso = new Date().toISOString();
    const todayISO = nowIso.slice(0, 10);

    let usersSynced = 0;
    let usersSkipped = 0;
    const errors: Array<{ userId: string; message: string }> = [];

    for (const row of rows) {
      const d = row?.data;
      const cfg = d?.pluggyConfig;
      if (!cfg?.clientId || !cfg?.clientSecret || !Array.isArray(cfg?.itemIds) || cfg.itemIds.length === 0) {
        usersSkipped += 1;
        continue;
      }

      try {
        const apiKey = await pluggyAuth(String(cfg.clientId).trim(), String(cfg.clientSecret).trim());
        const nextAccounts: any[] = Array.isArray(d.accounts) ? [...d.accounts] : [];
        const nextInvestments: any[] = Array.isArray(d.investments) ? [...d.investments] : [];
        const transactions: any[] = Array.isArray(d.transactions) ? d.transactions : [];
        const dismissedInvSet = new Set<string>(cfg.dismissedPluggyInvestmentIds || []);
        const modes: Record<string, string> = cfg.investmentSyncModes || {};
        const nextLastProfit: Record<string, number> = { ...(cfg.lastSyncedOpenFinanceProfit || {}) };

        // Helper: net cashflow of existing completed transactions on a bank account
        const getTxNetForAccount = (accountId: string): number => {
          let net = 0;
          for (const tx of transactions) {
            if (tx.status !== 'completed') continue;
            if (tx.accountId === accountId) {
              if (tx.type === 'income') net += Number(tx.amount) || 0;
              else if (tx.type === 'expense' && tx.paymentMethod !== 'credit') net -= Number(tx.amount) || 0;
              else if (tx.type === 'transfer' || tx.type === 'invoice_payment') net -= Number(tx.amount) || 0;
            }
            if (tx.type === 'transfer' && tx.toAccountId === accountId) {
              net += Number(tx.amount) || 0;
            }
          }
          return net;
        };

        const groupedInvestments: Array<{
          pluggyId: string;
          itemId: string;
          name: string;
          assetClass: string;
          broker: string;
          sector: string;
          balance: number;
          invested: number;
          profit: number;
          cdiPercent?: number;
          appliedDate?: string;
          trancheCount: number;
        }> = [];

        for (const itemEntry of cfg.itemIds.slice(0, 10)) {
          const itemId = typeof itemEntry === 'string' ? itemEntry : String(itemEntry?.id || '').trim();
          if (!itemId) continue;

          let bankName = 'Banco Open Finance';
          try {
            const itemMeta = await pluggyFetch(`/items/${encodeURIComponent(itemId)}`, apiKey);
            if (itemMeta?.connector?.name) bankName = itemMeta.connector.name;
          } catch {
            // Optional metadata
          }

          // 1. Sync BANK account balances
          try {
            const accResp = await pluggyFetch(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey);
            const accList: any[] = Array.isArray(accResp?.results) ? accResp.results : [];
            for (const acc of accList) {
              if (String(acc.type || '').toUpperCase() !== 'BANK') continue;
              const bal = Number(acc.balance) || 0;
              const exIdx = nextAccounts.findIndex((a) => a.pluggyId === String(acc.id));
              if (exIdx >= 0) {
                const txNet = getTxNetForAccount(nextAccounts[exIdx].id);
                nextAccounts[exIdx] = {
                  ...nextAccounts[exIdx],
                  initialBalance: Math.round((bal - txNet) * 100) / 100,
                };
              }
            }
          } catch {
            // Continue even if accounts endpoint fails for one item
          }

          // 2. Fetch & consolidate investments (using Pluggy v2 cursor endpoint with safe fallback)
          try {
            let invResp: any;
            try {
              invResp = await pluggyFetch(`/v2/investments?itemId=${encodeURIComponent(itemId)}`, apiKey);
            } catch {
              invResp = await pluggyFetch(`/investments?itemId=${encodeURIComponent(itemId)}`, apiKey);
            }
            const invList: any[] = Array.isArray(invResp?.results) ? invResp.results : [];
            const gMap = new Map<string, any>();

            for (const inv of invList) {
              const netBal = Number(inv.balance) || 0;
              const bal = Number(inv.amount) > 0 ? Number(inv.amount) : netBal;
              if (bal <= 0) continue;

              const rawType = String(inv.type || '').toUpperCase();
              const rawSub = String(inv.subtype || '').toUpperCase();
              let assetClass = 'renda_fixa';
              if (rawSub.includes('REAL_ESTATE') || rawSub.includes('FII')) assetClass = 'fiis';
              else if (rawType === 'EQUITY' || rawType === 'ETF') assetClass = 'acoes';
              else if (rawType === 'CRYPTO' || rawSub.includes('CRYPTO')) assetClass = 'cripto';

              const invested = Number(inv.amountOriginal) || netBal || bal;
              const cdiPercent =
                String(inv.rateType || '').toUpperCase() === 'CDI' && Number(inv.rate) > 0
                  ? Number(inv.rate)
                  : undefined;

              const rawName = String(inv.name || inv.code || 'Investimento').trim();
              const cleanBroker =
                inv.institution?.name && !/meupluggy/i.test(inv.institution.name)
                  ? inv.institution.name
                  : bankName !== 'Banco Open Finance'
                  ? bankName
                  : /nu\s*financeira|nubank/i.test(rawName)
                  ? 'Nubank'
                  : /itau/i.test(rawName)
                  ? 'Itaú'
                  : /btg/i.test(rawName)
                  ? 'BTG Pactual'
                  : 'Open Finance';
              const finalName = /cdb.*nu\s*financeira/i.test(rawName)
                ? 'CDB Nubank'
                : /rdb.*nu\s*financeira/i.test(rawName)
                ? 'RDB Nubank'
                : rawName.replace(/\s*-\s*SOCIEDADE DE CREDITO.*$/i, '').slice(0, 34).trim() || rawName;
              const invDate = String(inv.purchaseDate || inv.issueDate || inv.date || '').slice(0, 10) || undefined;
              const gKey = `${itemId}::${cleanBroker.toLowerCase()}::${assetClass}::${finalName.toLowerCase()}`;

              const ex = gMap.get(gKey);
              if (ex) {
                ex.pluggyIds.push(String(inv.id));
                ex.balance += bal;
                ex.invested += Math.max(0, invested);
                ex.trancheCount += 1;
                if (cdiPercent && (!ex.cdiPercent || cdiPercent > ex.cdiPercent)) ex.cdiPercent = cdiPercent;
                if (invDate && (!ex.appliedDate || invDate < ex.appliedDate)) ex.appliedDate = invDate;
              } else {
                gMap.set(gKey, {
                  pluggyIds: [String(inv.id)],
                  itemId,
                  name: finalName,
                  assetClass,
                  broker: cleanBroker,
                  sector: inv.subtype || inv.type || 'Open Finance',
                  balance: bal,
                  invested: Math.max(0, invested),
                  cdiPercent,
                  appliedDate: invDate,
                  trancheCount: 1,
                });
              }
            }

            for (const g of gMap.values()) {
              const rBal = Math.round(g.balance * 100) / 100;
              const rInv = Math.round(g.invested * 100) / 100;
              const rProfit = Math.max(0, Math.round((rBal - rInv) * 100) / 100);
              const slug = normText(g.name);
              groupedInvestments.push({
                pluggyId: g.trancheCount > 1 ? `grouped_${g.itemId}_${slug}` : g.pluggyIds[0],
                itemId: g.itemId,
                name: g.name,
                assetClass: g.assetClass,
                broker: g.broker,
                sector: g.sector,
                balance: rBal,
                invested: rInv,
                profit: rProfit,
                cdiPercent: g.cdiPercent,
                appliedDate: g.appliedDate,
                trancheCount: g.trancheCount,
              });
            }
          } catch {
            // Investments endpoint optional
          }
        }

        // 3. Apply investment updates respecting per-bank mode
        const byBroker = new Map<string, typeof groupedInvestments>();
        for (const pInv of groupedInvestments) {
          if (dismissedInvSet.has(pInv.pluggyId)) continue;
          const bKey = normText(pInv.broker) || 'open_finance';
          const list = byBroker.get(bKey) || [];
          list.push(pInv);
          byBroker.set(bKey, list);
        }

        const upsertGroup = (list: typeof groupedInvestments) => {
          for (const pInv of list) {
            const exIdx = nextInvestments.findIndex(
              (inv) =>
                inv.pluggyId === pInv.pluggyId ||
                (inv.pluggyId &&
                  normText(inv.ticker) === normText(pInv.name) &&
                  normText(inv.broker || '') === normText(pInv.broker))
            );
            const baseInvested = Math.max(0, pInv.invested > 0 ? pInv.invested : pInv.balance);
            const exactYield = Math.max(0, Math.round((pInv.balance - baseInvested) * 100) / 100);
            const noteSuffix =
              pInv.trancheCount > 1 ? ` (${pInv.trancheCount} aplicações consolidadas)` : '';
            const movs = [
              {
                id: (exIdx >= 0 && nextInvestments[exIdx].movements?.[0]?.id) || genId('imov'),
                type: 'aporte',
                amount: baseInvested,
                date: (exIdx >= 0 && nextInvestments[exIdx].appliedDate) || pInv.appliedDate || todayISO,
                note: `Saldo sincronizado via Open Finance${noteSuffix}`,
              },
              ...(exactYield > 0.009
                ? [
                    {
                      id: genId('imov'),
                      type: 'rendimento',
                      amount: exactYield,
                      date: todayISO,
                      note: 'Rendimento atualizado via Open Finance',
                    },
                  ]
                : []),
            ];

            if (exIdx >= 0) {
              const ex = nextInvestments[exIdx];
              nextInvestments[exIdx] = {
                ...ex,
                pluggyId: pInv.pluggyId,
                averagePrice: ex.quantity > 0 ? Math.round((baseInvested / ex.quantity) * 100) / 100 : baseInvested,
                currentPrice: ex.quantity > 0 ? Math.round((pInv.balance / ex.quantity) * 100) / 100 : pInv.balance,
                previousYield: exactYield > 0 ? exactYield : ex.previousYield,
                cdiPercent: pInv.cdiPercent ?? ex.cdiPercent,
                lastYieldCalcDate: todayISO,
                movements: movs,
              };
            } else {
              nextInvestments.unshift({
                id: genId('inv'),
                pluggyId: pInv.pluggyId,
                assetClass: pInv.assetClass,
                ticker: pInv.name,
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
          }
        };

        for (const [bKey, list] of byBroker.entries()) {
          const mode = modes[bKey];
          const manualInvs = nextInvestments.filter(
            (inv) => !inv.pluggyId && normText(inv.broker || '') === bKey
          );
          const ofProfit = Math.round(list.reduce((s, x) => s + Math.max(0, x.profit), 0) * 100) / 100;

          if (!mode && manualInvs.length > 0) {
            // Wait for user reconciliation in UI; do not double-count in background
            continue;
          }
          if (mode === 'manual_only') continue;

          if (mode === 'official') {
            for (let i = nextInvestments.length - 1; i >= 0; i--) {
              if (!nextInvestments[i].pluggyId && normText(nextInvestments[i].broker || '') === bKey) {
                nextInvestments.splice(i, 1);
              }
            }
            upsertGroup(list);
            nextLastProfit[bKey] = ofProfit;
            continue;
          }

          if (mode === 'link_caixinhas') {
            const prevProfit = nextLastProfit[bKey];
            const manualTotal = manualInvs.reduce(
              (s, inv) => s + Math.max(0, (inv.quantity || 1) * (inv.currentPrice || 0)),
              0
            );
            if (prevProfit !== undefined && ofProfit > prevProfit + 0.009 && manualTotal > 0) {
              const yieldDelta = Math.round((ofProfit - prevProfit) * 100) / 100;
              let remaining = yieldDelta;
              manualInvs.forEach((mInv, idx) => {
                const weight = Math.max(0, (mInv.quantity || 1) * (mInv.currentPrice || 0)) / manualTotal;
                const share =
                  idx === manualInvs.length - 1
                    ? Math.round(remaining * 100) / 100
                    : Math.round(yieldDelta * weight * 100) / 100;
                remaining = Math.round((remaining - share) * 100) / 100;
                if (share <= 0) return;
                const tIdx = nextInvestments.findIndex((x) => x.id === mInv.id);
                if (tIdx < 0) return;
                const t = nextInvestments[tIdx];
                const curTotal = (t.quantity || 1) * (t.currentPrice || 0) + share;
                nextInvestments[tIdx] = {
                  ...t,
                  currentPrice: t.quantity > 0 ? Math.round((curTotal / t.quantity) * 100) / 100 : curTotal,
                  previousYield: Math.round(((t.previousYield || 0) + share) * 100) / 100,
                  lastYieldCalcDate: todayISO,
                  movements: [
                    ...(t.movements || []),
                    {
                      id: genId('imov'),
                      type: 'rendimento',
                      amount: share,
                      date: todayISO,
                      note: 'Rendimento automático via Open Finance',
                    },
                  ],
                };
              });
            }
            nextLastProfit[bKey] = ofProfit;
            continue;
          }

          // New user (no manual) or 'keep_both'
          upsertGroup(list);
          nextLastProfit[bKey] = ofProfit;
        }

        const updatedData = {
          ...d,
          accounts: nextAccounts,
          investments: nextInvestments,
          pluggyConfig: {
            ...cfg,
            lastSyncedAt: nowIso,
            lastSyncedOpenFinanceProfit: nextLastProfit,
          },
        };

        const patchRes = await fetch(
          `${supabaseUrl}/rest/v1/viora_user_state?user_id=eq.${encodeURIComponent(row.user_id)}`,
          {
            method: 'PATCH',
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ data: updatedData }),
          }
        );

        if (!patchRes.ok) {
          throw new Error(`Supabase PATCH HTTP ${patchRes.status}`);
        }
        usersSynced += 1;
      } catch (userErr: any) {
        errors.push({ userId: row.user_id, message: userErr?.message || 'Sync error' });
      }
    }

    return res.status(200).json({
      ok: true,
      syncedAt: nowIso,
      usersSynced,
      usersSkipped,
      errors,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Cron execution failed' });
  }
}
