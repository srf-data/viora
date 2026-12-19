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
