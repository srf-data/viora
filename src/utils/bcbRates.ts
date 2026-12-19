export interface BcbRateResult {
  cdiAnnual: number;
  selicAnnual: number;
  referenceDate: string;
  source: 'bcb_live' | 'manual';
}

export interface BankCaixinhaPreset {
  id: string;
  bank: string;
  productName: string;
  defaultCdiPct: number;
  note: string;
}

export const BANK_CAIXINHA_PRESETS: BankCaixinhaPreset[] = [
  { id: 'nubank_caixinha', bank: 'Nubank', productName: 'Caixinha Nubank (RDB)', defaultCdiPct: 100, note: '100% do CDI (liquidez diária)' },
  { id: 'nubank_turbo', bank: 'Nubank', productName: 'Caixinha Turbo Nubank', defaultCdiPct: 115, note: '115% do CDI (regras de elegibilidade)' },
  { id: 'itau_cofrinho', bank: 'Itaú', productName: 'Cofrinho / CDB DI Itaú', defaultCdiPct: 100, note: '100% do CDI (liquidez diária)' },
  { id: 'inter_cofrinho', bank: 'Inter', productName: 'Porquinho / CDB Inter', defaultCdiPct: 100, note: '100% do CDI' },
  { id: 'btg_cdb', bank: 'BTG Pactual', productName: 'CDB Liquidez Diária BTG', defaultCdiPct: 102, note: '102% do CDI' },
  { id: 'c6_cdb', bank: 'C6 Bank', productName: 'CDB Liquidez C6 Bank', defaultCdiPct: 102, note: '102% do CDI' },
  { id: 'mp_cofrinho', bank: 'Mercado Pago', productName: 'Cofrinho Mercado Pago', defaultCdiPct: 105, note: 'Até 105% do CDI' },
  { id: 'santander_cdb', bank: 'Santander', productName: 'CDB DI Santander', defaultCdiPct: 100, note: '100% do CDI' },
  { id: 'bradesco_cdb', bank: 'Bradesco', productName: 'CDB Fácil Bradesco', defaultCdiPct: 100, note: '100% do CDI' },
];

/**
 * Busca a taxa oficial mais recente do CDI (série 4389) e Selic Meta (série 432)
 * diretamente na API pública do Banco Central do Brasil (SGS).
 */
export async function fetchBcbOfficialRates(): Promise<BcbRateResult> {
  const [cdiResp, selicResp] = await Promise.all([
    fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json'),
    fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json'),
  ]);

  if (!cdiResp.ok || !selicResp.ok) {
    throw new Error('Não foi possível consultar a API do Banco Central agora.');
  }

  const cdiJson = (await cdiResp.json()) as Array<{ data: string; valor: string }>;
  const selicJson = (await selicResp.json()) as Array<{ data: string; valor: string }>;

  const cdiVal = parseFloat(cdiJson?.[0]?.valor ?? '');
  const selicVal = parseFloat(selicJson?.[0]?.valor ?? '');

  if (isNaN(cdiVal) || isNaN(selicVal)) {
    throw new Error('Resposta inesperada do Banco Central.');
  }

  return {
    cdiAnnual: cdiVal,
    selicAnnual: selicVal,
    referenceDate: cdiJson[0].data,
    source: 'bcb_live',
  };
}

/**
 * Estima rendimento mensal líquido aproximado (descontando IR regressivo médio de 17.5% opcional ou bruto)
 * e calcula o valor atualizado com base em dias corridos -> dias úteis aproximados (252/365).
 */
export function computeCdiMonthlyYield(principal: number, cdiAnnualPct: number, cdiMultiplierPct: number): number {
  const effectiveAnnual = (cdiAnnualPct / 100) * (cdiMultiplierPct / 100);
  const monthlyRate = Math.pow(1 + effectiveAnnual, 1 / 12) - 1;
  return Math.round(principal * monthlyRate * 100) / 100;
}

/**
 * Calcula o rendimento acumulado composto de um ativo indexado ao CDI desde a data de aplicação até hoje.
 * Usa convenção de mercado brasileiro (252 dias úteis/ano).
 */
export function computeCdiAccruedSince(
  principal: number,
  cdiAnnualPct: number,
  cdiMultiplierPct: number,
  appliedDateISO: string
): { businessDays: number; accruedYield: number; currentValue: number } {
  if (!appliedDateISO || principal <= 0 || cdiAnnualPct <= 0 || cdiMultiplierPct <= 0) {
    return { businessDays: 0, accruedYield: 0, currentValue: principal };
  }
  const start = new Date(`${appliedDateISO}T00:00:00`);
  const today = new Date();
  const diffMs = today.getTime() - start.getTime();
  if (isNaN(diffMs) || diffMs <= 0) {
    return { businessDays: 0, accruedYield: 0, currentValue: principal };
  }
  const calendarDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const businessDays = Math.round(calendarDays * (252 / 365));
  const effectiveAnnual = (cdiAnnualPct / 100) * (cdiMultiplierPct / 100);
  const dailyRate = Math.pow(1 + effectiveAnnual, 1 / 252) - 1;
  const currentValue = Math.round(principal * Math.pow(1 + dailyRate, businessDays) * 100) / 100;
  const accruedYield = Math.round((currentValue - principal) * 100) / 100;
  return { businessDays, accruedYield, currentValue };
}

/**
 * Tabela regressiva oficial de Imposto de Renda para Renda Fixa (CDB / RDB / Caixinhas).
 */
export function getRegressiveIrRate(calendarDays: number): number {
  if (calendarDays <= 180) return 0.225;
  if (calendarDays <= 360) return 0.2;
  if (calendarDays <= 720) return 0.175;
  return 0.15;
}

const dailySeriesCache = new Map<string, Map<string, number>>();

function isoToBcbDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function bcbDateToIso(br: string): string {
  const [d, m, y] = br.split('/');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/**
 * Busca a série histórica diária real do CDI (série 12 do BCB — % ao dia útil).
 * Retorna um Map<'YYYY-MM-DD', taxaDecimalDiaria>. Ex: 0.050788% -> 0.00050788.
 */
export async function fetchBcbCdiDailySeries(
  startDateISO: string,
  endDateISO: string
): Promise<Map<string, number>> {
  const cacheKey = `${startDateISO}_${endDateISO}`;
  const cached = dailySeriesCache.get(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${encodeURIComponent(
      isoToBcbDate(startDateISO)
    )}&dataFinal=${encodeURIComponent(isoToBcbDate(endDateISO))}`;

    const resp = await fetch(url);
    if (!resp.ok) return new Map();

    const rows = (await resp.json()) as Array<{ data: string; valor: string }>;
    const map = new Map<string, number>();
    if (Array.isArray(rows)) {
      for (const r of rows) {
        const val = parseFloat(r.valor);
        if (!isNaN(val) && r.data) {
          map.set(bcbDateToIso(r.data), val / 100);
        }
      }
    }
    dailySeriesCache.set(cacheKey, map);
    return map;
  } catch {
    return new Map();
  }
}

export interface DailyCdiSimulationResult {
  grossYield: number;
  irPct: number;
  irAmount: number;
  netYield: number;
  appliedYield: number;
  businessDays: number;
  usedHistoricalSeries: boolean;
}

/**
 * Simula o rendimento dia a dia de um ativo CDI considerando a data exata de cada
 * entrada (aporte) e saída (resgate), usando o CDI histórico real do BCB (série 12)
 * com opção de desconto da tabela regressiva de IR.
 */
export function computeDailyCdiYieldFromMovements(
  movements: Array<{ type: 'aporte' | 'resgate' | 'rendimento'; amount: number; date: string }>,
  cdiMultiplierPct: number,
  dailySeries: Map<string, number>,
  fallbackAnnualCdiPct: number,
  options: { netOfIr: boolean; startDateOverride?: string }
): DailyCdiSimulationResult {
  const todayISO = new Date().toISOString().slice(0, 10);
  const cashflows = movements
    .filter((m) => m.type === 'aporte' || m.type === 'resgate')
    .sort((a, b) => a.date.localeCompare(b.date));

  if (cashflows.length === 0 || cdiMultiplierPct <= 0) {
    return {
      grossYield: 0,
      irPct: 0,
      irAmount: 0,
      netYield: 0,
      appliedYield: 0,
      businessDays: 0,
      usedHistoricalSeries: dailySeries.size > 0,
    };
  }

  const startISO = options.startDateOverride || cashflows[0].date;
  const startDate = new Date(`${startISO}T00:00:00`);
  const endDate = new Date(`${todayISO}T00:00:00`);
  if (isNaN(startDate.getTime()) || startDate >= endDate) {
    return {
      grossYield: 0,
      irPct: 0,
      irAmount: 0,
      netYield: 0,
      appliedYield: 0,
      businessDays: 0,
      usedHistoricalSeries: dailySeries.size > 0,
    };
  }

  // Group cashflows by date
  const cfByDate = new Map<string, { inAmt: number; outAmt: number }>();
  for (const cf of cashflows) {
    const d = cf.date < startISO ? startISO : cf.date;
    const cur = cfByDate.get(d) ?? { inAmt: 0, outAmt: 0 };
    if (cf.type === 'aporte') cur.inAmt += cf.amount;
    else cur.outAmt += cf.amount;
    cfByDate.set(d, cur);
  }

  const mult = cdiMultiplierPct / 100;
  const fallbackDaily = Math.pow(1 + fallbackAnnualCdiPct / 100, 1 / 252) - 1;
  const useSeries = dailySeries.size > 0;

  let balance = 0;
  let grossYield = 0;
  let businessDays = 0;

  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(
      cursor.getDate()
    ).padStart(2, '0')}`;

    const cf = cfByDate.get(iso);
    if (cf) {
      balance += cf.inAmt;
      balance = Math.max(0, balance - cf.outAmt);
    }

    // Accrue yield on days strictly before today (standard D+0/D+1 convention)
    if (balance > 0 && iso < todayISO) {
      let dayRate = 0;
      if (useSeries) {
        const bcbRate = dailySeries.get(iso);
        if (bcbRate !== undefined) {
          dayRate = bcbRate * mult;
          businessDays += 1;
        }
      } else {
        const wd = cursor.getDay();
        if (wd !== 0 && wd !== 6) {
          dayRate = fallbackDaily * mult;
          businessDays += 1;
        }
      }

      if (dayRate > 0) {
        const earned = balance * dayRate;
        balance += earned;
        grossYield += earned;
      }
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  const calendarDays = Math.max(
    1,
    Math.floor((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const irRate = getRegressiveIrRate(calendarDays);
  const irPct = Math.round(irRate * 1000) / 10;
  const roundedGross = Math.round(grossYield * 100) / 100;
  const irAmount = Math.round(roundedGross * irRate * 100) / 100;
  const netYield = Math.round((roundedGross - irAmount) * 100) / 100;

  return {
    grossYield: roundedGross,
    irPct,
    irAmount,
    netYield,
    appliedYield: options.netOfIr ? netYield : roundedGross,
    businessDays,
    usedHistoricalSeries: useSeries,
  };
}
