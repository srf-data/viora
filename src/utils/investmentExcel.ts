import * as XLSX from 'xlsx';
import {
  AssetClass,
  InvestmentAsset,
  InvestmentMovement,
  InvestmentMovementType,
} from '../types/finance';
import { generateId } from './formatters';

export interface InvestmentSummary {
  initialBalance: number;
  additionalIn: number;
  totalIn: number;
  totalOut: number;
  totalYield: number;
  netInvested: number;
  currentBalance: number;
  gain: number;
  gainPct: number;
}

const CLASS_LABEL_MAP: Record<AssetClass, string> = {
  renda_fixa: 'Renda Fixa & Caixinhas CDI',
  acoes: 'Ações, Stocks & ETFs',
  fiis: 'FIIs & REITs',
  cripto: 'Criptomoedas',
  imobilizado: 'Imobilizado',
};

const MOVEMENT_LABEL_MAP: Record<InvestmentMovementType, string> = {
  aporte: 'Entrada',
  resgate: 'Saída',
  rendimento: 'Rendimento',
};

function normalizeKey(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseExcelNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw)
    .replace(/[R$\s%]/g, '')
    .trim();
  if (!cleaned) return 0;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return parseFloat(cleaned.replace(/,/g, '')) || 0;
  }
  if (hasComma) return parseFloat(cleaned.replace(',', '.')) || 0;
  return parseFloat(cleaned) || 0;
}

function parseExcelDate(raw: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!raw) return today;
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (br) {
    const year = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${year}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  return today;
}

function parseAssetClass(raw: unknown): AssetClass {
  const k = normalizeKey(String(raw ?? ''));
  if (k.includes('acao') || k.includes('acoes') || k.includes('stock') || k.includes('etf')) return 'acoes';
  if (k.includes('fii') || k.includes('reit') || k.includes('imobiliario')) return 'fiis';
  if (k.includes('cripto') || k.includes('btc') || k.includes('coin')) return 'cripto';
  if (k.includes('imobiliz') || k.includes('imovel') || k.includes('veiculo')) return 'imobilizado';
  return 'renda_fixa';
}

function parseMovementType(raw: unknown): InvestmentMovementType | null {
  const k = normalizeKey(String(raw ?? ''));
  if (!k) return null;
  if (k.includes('rend') || k.includes('juro') || k.includes('divid') || k.includes('lucro')) return 'rendimento';
  if (k.includes('said') || k.includes('resg') || k.includes('retir') || k.includes('saque') || k.includes('vend')) return 'resgate';
  if (k.includes('entr') || k.includes('aport') || k.includes('depos') || k.includes('aplic') || k.includes('compr')) return 'aporte';
  return null;
}

/**
 * Deterministically recalculates averagePrice, currentPrice, and previousYield
 * from a chronological list of entradas (aporte), saídas (resgate), and rendimentos.
 */
export function recalculateAssetFromMovements(
  quantity: number,
  movements: InvestmentMovement[]
): {
  averagePrice: number;
  currentPrice: number;
  previousYield: number;
  totalIn: number;
  totalOut: number;
  totalYield: number;
} {
  const qty = quantity > 0 ? quantity : 1;
  const sorted = [...movements].sort((a, b) => a.date.localeCompare(b.date));

  let invested = 0;
  let current = 0;
  let totalIn = 0;
  let totalOut = 0;
  let totalYield = 0;

  for (const m of sorted) {
    const amt = Math.max(0, m.amount);
    if (amt <= 0) continue;

    if (m.type === 'aporte') {
      invested += amt;
      current += amt;
      totalIn += amt;
    } else if (m.type === 'rendimento') {
      current += amt;
      totalYield += amt;
    } else if (m.type === 'resgate') {
      const actual = Math.min(amt, current);
      const ratio = current > 0 ? Math.max(0, (current - actual) / current) : 0;
      invested = invested * ratio;
      current = Math.max(0, current - actual);
      totalOut += amt;
    }
  }

  return {
    averagePrice: Math.round((invested / qty) * 100) / 100,
    currentPrice: Math.round((current / qty) * 100) / 100,
    previousYield: Math.round(totalYield * 100) / 100,
    totalIn: Math.round(totalIn * 100) / 100,
    totalOut: Math.round(totalOut * 100) / 100,
    totalYield: Math.round(totalYield * 100) / 100,
  };
}

/**
 * Ensures an existing asset has a coherent baseline movements array before appending new entries.
 */
export function ensureBaselineMovements(asset: InvestmentAsset): InvestmentMovement[] {
  if (asset.movements && asset.movements.length > 0) {
    return [...asset.movements];
  }
  const baseDate = asset.appliedDate || new Date().toISOString().slice(0, 10);
  const initialInvested = Math.round(asset.quantity * asset.averagePrice * 100) / 100;
  const initialCurrent = Math.round(asset.quantity * asset.currentPrice * 100) / 100;
  const initialYield = Math.round((initialCurrent - initialInvested) * 100) / 100;

  const list: InvestmentMovement[] = [];
  if (initialInvested > 0) {
    list.push({
      id: generateId('imov'),
      type: 'aporte',
      amount: initialInvested,
      date: baseDate,
      note: 'Aporte inicial',
    });
  }
  if (initialYield > 0.009) {
    list.push({
      id: generateId('imov'),
      type: 'rendimento',
      amount: initialYield,
      date: new Date().toISOString().slice(0, 10),
      note: 'Rendimento acumulado inicial',
    });
  }
  return list;
}

export function findInitialMovementId(movements: InvestmentMovement[]): string | null {
  const explicit = movements.find(
    (m) => m.type === 'aporte' && /saldo inicial|aporte inicial/i.test(m.note ?? '')
  );
  if (explicit) return explicit.id;
  const aportes = movements
    .filter((m) => m.type === 'aporte')
    .sort((a, b) => a.date.localeCompare(b.date));
  return aportes[0]?.id ?? null;
}

export function getInvestmentSummary(asset: InvestmentAsset): InvestmentSummary {
  if (asset.movements && asset.movements.length > 0) {
    const calc = recalculateAssetFromMovements(asset.quantity, asset.movements);
    const initId = findInitialMovementId(asset.movements);
    const initialBalance = initId
      ? Math.round((asset.movements.find((m) => m.id === initId)?.amount ?? 0) * 100) / 100
      : 0;
    const additionalIn = Math.max(0, Math.round((calc.totalIn - initialBalance) * 100) / 100);
    const netInvested = Math.round(asset.quantity * asset.averagePrice * 100) / 100;
    const currentBalance = Math.round(asset.quantity * asset.currentPrice * 100) / 100;
    const gain = Math.round((currentBalance - netInvested) * 100) / 100;
    const gainPct = netInvested > 0 ? (gain / netInvested) * 100 : 0;
    return {
      initialBalance,
      additionalIn,
      totalIn: calc.totalIn,
      totalOut: calc.totalOut,
      totalYield: calc.totalYield,
      netInvested,
      currentBalance,
      gain,
      gainPct,
    };
  }

  const netInvested = Math.round(asset.quantity * asset.averagePrice * 100) / 100;
  const currentBalance = Math.round(asset.quantity * asset.currentPrice * 100) / 100;
  const gain = Math.round((currentBalance - netInvested) * 100) / 100;
  const gainPct = netInvested > 0 ? (gain / netInvested) * 100 : 0;
  return {
    initialBalance: netInvested,
    additionalIn: 0,
    totalIn: netInvested,
    totalOut: 0,
    totalYield: Math.max(0, asset.previousYield ?? gain),
    netInvested,
    currentBalance,
    gain,
    gainPct,
  };
}

/**
 * Exports all investments + full Entradas/Saídas/Rendimentos ledger to an .xlsx workbook.
 */
export function exportInvestmentsToExcel(investments: InvestmentAsset[]): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = investments.map((a) => {
    const s = getInvestmentSummary(a);
    return {
      Ativo: a.ticker,
      Classe: CLASS_LABEL_MAP[a.assetClass] ?? a.assetClass,
      'Produto / Setor': a.sector ?? '',
      'Banco / Corretora': a.broker ?? '',
      '% CDI': a.cdiPercent ?? '',
      Quantidade: a.quantity,
      'Saldo Inicial (R$)': s.initialBalance,
      'Entradas Adicionais (R$)': s.additionalIn,
      'Total Entradas (R$)': s.totalIn,
      'Total Saídas (R$)': s.totalOut,
      'Total Rendimentos (R$)': s.totalYield,
      'Valor Aportado Líquido (R$)': s.netInvested,
      'Saldo Final Atual (R$)': s.currentBalance,
      'Rentabilidade (%)': Number(s.gainPct.toFixed(2)),
    };
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Carteira Consolidada');

  const movementRows: Array<Record<string, unknown>> = [];
  for (const a of investments) {
    const movs = ensureBaselineMovements(a);
    for (const m of movs) {
      movementRows.push({
        Data: m.date,
        Ativo: a.ticker,
        Classe: CLASS_LABEL_MAP[a.assetClass] ?? a.assetClass,
        'Produto / Setor': a.sector ?? '',
        'Banco / Corretora': a.broker ?? '',
        '% CDI': a.cdiPercent ?? '',
        Tipo: MOVEMENT_LABEL_MAP[m.type],
        'Valor (R$)': m.amount,
        Observação: m.note ?? '',
      });
    }
  }

  const wsMovs = XLSX.utils.json_to_sheet(
    movementRows.length > 0
      ? movementRows
      : [
          {
            Data: new Date().toISOString().slice(0, 10),
            Ativo: 'Exemplo Caixinha',
            Classe: 'Renda Fixa & Caixinhas CDI',
            'Produto / Setor': 'Caixinha Nubank',
            'Banco / Corretora': 'Nubank',
            '% CDI': 100,
            Tipo: 'Entrada',
            'Valor (R$)': 0,
            Observação: '',
          },
        ]
  );
  XLSX.utils.book_append_sheet(wb, wsMovs, 'Movimentações');

  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `viora-investimentos-${today}.xlsx`);
}

/**
 * Imports investments from a Viora-exported Excel OR a generic Excel with
 * Entradas / Saídas / Rendimentos (either row-per-movement or column-based),
 * automatically recalculating each asset's final balance.
 */
export async function importInvestmentsFromExcel(
  file: File
): Promise<Omit<InvestmentAsset, 'id'>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });

  // 1. Prefer "Movimentações" sheet if present (exact ledger reconstruction)
  const movSheetName = wb.SheetNames.find((n) => normalizeKey(n).includes('movimentac'));
  if (movSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[movSheetName], {
      defval: '',
    });
    const parsed = parseMovementRows(rows);
    if (parsed.length > 0) return parsed;
  }

  // 2. Otherwise inspect first sheet (could be either movement rows or summary columns with Entradas/Saídas/Rendimentos)
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  if (!firstSheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  if (rows.length === 0) return [];

  const sampleKeys = Object.keys(rows[0]).map(normalizeKey);
  const hasTypeCol = sampleKeys.some((k) => k === 'tipo' || k.includes('moviment'));
  const hasValueCol = sampleKeys.some((k) => k.includes('valor'));

  if (hasTypeCol && hasValueCol) {
    const parsed = parseMovementRows(rows);
    if (parsed.length > 0) return parsed;
  }

  return parseSummaryColumns(rows);
}

function findKey(row: Record<string, unknown>, matchers: string[]): string | undefined {
  return Object.keys(row).find((k) => {
    const nk = normalizeKey(k);
    return matchers.some((m) => nk.includes(m));
  });
}

function parseMovementRows(rows: Record<string, unknown>[]): Omit<InvestmentAsset, 'id'>[] {
  const grouped = new Map<
    string,
    {
      ticker: string;
      assetClass: AssetClass;
      sector?: string;
      broker?: string;
      cdiPercent?: number;
      movements: InvestmentMovement[];
    }
  >();

  for (const row of rows) {
    const assetKey = findKey(row, ['ativo', 'caixinha', 'nome', 'ticker', 'investimento']);
    const typeKey = findKey(row, ['tipo', 'operacao', 'moviment']);
    const valKey = findKey(row, ['valor', 'quantia', 'amount']);
    const dateKey = findKey(row, ['data', 'date']);
    const classKey = findKey(row, ['classe', 'categoria']);
    const sectorKey = findKey(row, ['produto', 'setor', 'indexador']);
    const brokerKey = findKey(row, ['banco', 'corretora', 'instituicao']);
    const cdiKey = findKey(row, ['cdi']);
    const noteKey = findKey(row, ['observ', 'nota', 'descricao']);

    const ticker = String(assetKey ? row[assetKey] : '').trim();
    if (!ticker) continue;

    const movType = parseMovementType(typeKey ? row[typeKey] : '');
    const amount = Math.abs(parseExcelNumber(valKey ? row[valKey] : 0));
    if (!movType || amount <= 0) continue;

    const broker = String(brokerKey ? row[brokerKey] : '').trim() || undefined;
    const mapId = `${normalizeKey(ticker)}|${normalizeKey(broker ?? '')}`;

    const existing = grouped.get(mapId);
    const mov: InvestmentMovement = {
      id: generateId('imov'),
      type: movType,
      amount: Math.round(amount * 100) / 100,
      date: parseExcelDate(dateKey ? row[dateKey] : undefined),
      note: String(noteKey ? row[noteKey] : '').trim() || undefined,
    };

    if (existing) {
      existing.movements.push(mov);
    } else {
      const cdiVal = parseExcelNumber(cdiKey ? row[cdiKey] : 0);
      grouped.set(mapId, {
        ticker,
        assetClass: parseAssetClass(classKey ? row[classKey] : 'renda_fixa'),
        sector: String(sectorKey ? row[sectorKey] : '').trim() || undefined,
        broker,
        cdiPercent: cdiVal > 0 ? cdiVal : undefined,
        movements: [mov],
      });
    }
  }

  return Array.from(grouped.values()).map((g) => {
    const calc = recalculateAssetFromMovements(1, g.movements);
    const earliestDate = [...g.movements].sort((a, b) => a.date.localeCompare(b.date))[0]?.date;
    return {
      assetClass: g.assetClass,
      ticker: g.ticker,
      sector: g.sector || (g.cdiPercent ? 'Caixinha / CDI' : undefined),
      broker: g.broker,
      quantity: 1,
      averagePrice: calc.averagePrice,
      currentPrice: calc.currentPrice,
      cdiPercent: g.cdiPercent,
      appliedDate: earliestDate,
      previousYield: calc.previousYield > 0 ? calc.previousYield : undefined,
      movements: g.movements,
    };
  });
}

function parseSummaryColumns(rows: Record<string, unknown>[]): Omit<InvestmentAsset, 'id'>[] {
  const results: Omit<InvestmentAsset, 'id'>[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const row of rows) {
    const assetKey = findKey(row, ['ativo', 'caixinha', 'nome', 'ticker', 'investimento']);
    const ticker = String(assetKey ? row[assetKey] : '').trim();
    if (!ticker) continue;

    const inKey = findKey(row, ['entrada', 'aporte', 'aportado', 'deposito']);
    const outKey = findKey(row, ['saida', 'resgate', 'retirada', 'saque']);
    const yieldKey = findKey(row, ['rendimento', 'juros', 'lucro']);
    const curKey = findKey(row, ['saldo final', 'saldo atual', 'valor atual']);
    const classKey = findKey(row, ['classe', 'categoria']);
    const sectorKey = findKey(row, ['produto', 'setor', 'indexador']);
    const brokerKey = findKey(row, ['banco', 'corretora', 'instituicao']);
    const cdiKey = findKey(row, ['cdi']);
    const qtyKey = findKey(row, ['quantidade', 'qtd']);

    const totalIn = Math.abs(parseExcelNumber(inKey ? row[inKey] : 0));
    const totalOut = Math.abs(parseExcelNumber(outKey ? row[outKey] : 0));
    const totalYield = parseExcelNumber(yieldKey ? row[yieldKey] : 0);
    const curFallback = Math.abs(parseExcelNumber(curKey ? row[curKey] : 0));
    const qty = Math.max(1, parseExcelNumber(qtyKey ? row[qtyKey] : 1) || 1);

    if (totalIn === 0 && totalOut === 0 && totalYield === 0 && curFallback === 0) continue;

    const movements: InvestmentMovement[] = [];
    if (totalIn > 0) {
      movements.push({
        id: generateId('imov'),
        type: 'aporte',
        amount: Math.round(totalIn * 100) / 100,
        date: today,
        note: 'Entradas importadas da planilha',
      });
    }
    if (totalYield > 0) {
      movements.push({
        id: generateId('imov'),
        type: 'rendimento',
        amount: Math.round(totalYield * 100) / 100,
        date: today,
        note: 'Rendimentos importados da planilha',
      });
    }
    if (totalOut > 0) {
      movements.push({
        id: generateId('imov'),
        type: 'resgate',
        amount: Math.round(totalOut * 100) / 100,
        date: today,
        note: 'Saídas importadas da planilha',
      });
    }

    const cdiVal = parseExcelNumber(cdiKey ? row[cdiKey] : 0);
    if (movements.length > 0) {
      const calc = recalculateAssetFromMovements(qty, movements);
      results.push({
        assetClass: parseAssetClass(classKey ? row[classKey] : 'renda_fixa'),
        ticker,
        sector: String(sectorKey ? row[sectorKey] : '').trim() || (cdiVal > 0 ? 'Caixinha / CDI' : undefined),
        broker: String(brokerKey ? row[brokerKey] : '').trim() || undefined,
        quantity: qty,
        averagePrice: calc.averagePrice,
        currentPrice: calc.currentPrice,
        cdiPercent: cdiVal > 0 ? cdiVal : undefined,
        appliedDate: today,
        previousYield: calc.previousYield > 0 ? calc.previousYield : undefined,
        movements,
      });
    } else if (curFallback > 0) {
      results.push({
        assetClass: parseAssetClass(classKey ? row[classKey] : 'renda_fixa'),
        ticker,
        sector: String(sectorKey ? row[sectorKey] : '').trim() || undefined,
        broker: String(brokerKey ? row[brokerKey] : '').trim() || undefined,
        quantity: qty,
        averagePrice: Math.round((curFallback / qty) * 100) / 100,
        currentPrice: Math.round((curFallback / qty) * 100) / 100,
        cdiPercent: cdiVal > 0 ? cdiVal : undefined,
        appliedDate: today,
      });
    }
  }

  return results;
}
