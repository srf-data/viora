import * as XLSX from 'xlsx';
import { Transaction } from '../types/finance';
import { generateId, getTodayISO } from './formatters';

export interface ImportedRowPreview {
  tempId: string;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId?: string;
  subcategory?: string;
  isPossibleDuplicate: boolean;
  selected: boolean;
}

function normalizeDateString(raw: unknown): string {
  if (!raw) return getTodayISO();
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // DD/MM/YYYY
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (br) {
    const year = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${year}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  // OFX YYYYMMDD
  if (/^\d{8}/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return getTodayISO();
}

function parseNumericValue(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '')
    .replace(/R\$\s*/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) {
    return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (s.includes(',')) {
    return parseFloat(s.replace(',', '.')) || 0;
  }
  return parseFloat(s) || 0;
}

function normalizeTextKey(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function buildFingerprint(date: string, amount: number, type: 'income' | 'expense', description: string): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const descKey = normalizeTextKey(description).slice(0, 28);
  return `${date}|${type}|${cents}|${descKey}`;
}

function buildExistingCountMap(existing: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of existing) {
    if (t.type !== 'income' && t.type !== 'expense') continue;
    const fp = buildFingerprint(t.date, t.amount, t.type, t.description);
    map.set(fp, (map.get(fp) ?? 0) + 1);
  }
  return map;
}

/**
 * Marca duplicidades respeitando multiplicidade: se um período anterior (ex: Jan-Abr)
 * já foi importado e o usuário importa Jan-Jul, todas as linhas de Jan-Abr são
 * detectadas com precisão e desmarcadas automaticamente.
 */
function markDuplicatesWithCounts(
  rawRows: Array<{
    date: string;
    description: string;
    amount: number;
    type: 'income' | 'expense';
    categoryId?: string;
    subcategory?: string;
  }>,
  existing: Transaction[]
): ImportedRowPreview[] {
  const remainingExisting = buildExistingCountMap(existing);

  return rawRows.map((row) => {
    const fp = buildFingerprint(row.date, row.amount, row.type, row.description);
    const existingCount = remainingExisting.get(fp) ?? 0;
    let isDup = false;

    if (existingCount > 0) {
      isDup = true;
      remainingExisting.set(fp, existingCount - 1);
    } else {
      // Secondary fuzzy match: same date + same exact cents + same type + overlapping description prefix
      const normDesc = normalizeTextKey(row.description);
      isDup = existing.some(
        (t) =>
          t.date === row.date &&
          t.type === row.type &&
          Math.abs(t.amount - row.amount) < 0.01 &&
          normDesc.length >= 4 &&
          (normalizeTextKey(t.description).includes(normDesc.slice(0, 10)) ||
            normDesc.includes(normalizeTextKey(t.description).slice(0, 10)))
      );
    }

    return {
      tempId: generateId('imp'),
      date: row.date,
      description: row.description,
      amount: row.amount,
      type: row.type,
      categoryId: row.categoryId,
      subcategory: row.subcategory,
      isPossibleDuplicate: isDup,
      selected: !isDup,
    };
  });
}

const PT_MONTH_INDEX: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

const EXCEL_EXPENSE_CATEGORY_HEADERS: Record<string, string> = {
  moradia: 'cat_moradia',
  alimentacao: 'cat_alimentacao',
  transporte: 'cat_transporte',
  educacao: 'cat_educacao',
  saudebeleza: 'cat_saude',
  lazer: 'cat_lazer',
  vestuario: 'cat_vestuario',
  outrosgastos: 'cat_outros',
  pet: 'cat_pet',
  diversos: 'cat_diversos',
};

/**
 * Parser dedicado para a planilha financeira pessoal com aba "CONTROLE FINANCEIRO PESSOAL"
 * (matriz mensal PREVISTO | REALIZADO de Janeiro a Dezembro).
 */
function parsePersonalControlWorkbook(
  workbook: XLSX.WorkBook,
  existingTransactions: Transaction[]
): ImportedRowPreview[] | null {
  const sheetName = workbook.SheetNames.find(
    (n) => normalizeTextKey(n) === 'controlefinanceiropessoal'
  );
  if (!sheetName) return null;

  const ws = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  const year = new Date().getFullYear();

  const rawRows: Array<{
    date: string;
    description: string;
    amount: number;
    type: 'income' | 'expense';
    categoryId?: string;
    subcategory?: string;
  }> = [];

  // Map column index -> month number (1..12) for REALIZADO columns
  let currentMonthCols: Array<{ col: number; month: number }> = [];
  let section: 'none' | 'income_active' | 'income_passive' | 'expense' = 'none';
  let currentExpenseCatId = 'cat_diversos';

  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    // Find first non-empty label in column 0 or 1
    const labelRaw = String(row[0] || row[1] || '').trim();
    const labelKey = normalizeTextKey(labelRaw);

    // Stop at RESUMO DESPESAS (avoid double-counting the summary table below row 136)
    if (labelKey.startsWith('resumodespesas')) break;

    if (labelKey === 'receitas') {
      section = 'income_active';
      continue;
    }
    if (labelKey === 'fonteativa') {
      section = 'income_active';
      // Map ONLY Jan..Dec REALIZADO columns (stop immediately at TOTAL / MEDIA columns!)
      const monthRow = matrix[r - 1] ?? [];
      currentMonthCols = [];
      let lastMonth = 0;
      for (let c = 0; c < Math.max(row.length, monthRow.length); c++) {
        const mKey = normalizeTextKey(String(monthRow[c] ?? ''));
        if (mKey === 'total' || mKey.startsWith('media')) break;
        if (PT_MONTH_INDEX[mKey]) lastMonth = PT_MONTH_INDEX[mKey];
        const hKey = normalizeTextKey(String(row[c] ?? ''));
        if (hKey === 'realizado' && lastMonth > 0) {
          currentMonthCols.push({ col: c, month: lastMonth });
        }
      }
      continue;
    }
    if (labelKey === 'fontepassiva') {
      section = 'income_passive';
      continue;
    }
    if (labelKey === 'despesas') {
      section = 'expense';
      continue;
    }
    if (labelKey === 'origem' && section === 'expense') {
      const monthRow = matrix[r - 1] ?? [];
      currentMonthCols = [];
      let lastMonth = 0;
      for (let c = 0; c < Math.max(row.length, monthRow.length); c++) {
        const mKey = normalizeTextKey(String(monthRow[c] ?? ''));
        if (mKey === 'total' || mKey.startsWith('media')) break;
        if (PT_MONTH_INDEX[mKey]) lastMonth = PT_MONTH_INDEX[mKey];
        const hKey = normalizeTextKey(String(row[c] ?? ''));
        if (hKey === 'realizado' && lastMonth > 0) {
          currentMonthCols.push({ col: c, month: lastMonth });
        }
      }
      continue;
    }

    if (
      !labelRaw ||
      section === 'none' ||
      currentMonthCols.length === 0 ||
      labelKey === 'total' ||
      labelKey === 'totalgeral' ||
      labelKey.startsWith('evolucao') ||
      labelKey === 'projetado' ||
      labelKey === 'realizado'
    ) {
      continue;
    }

    // Detect expense category group header rows (Moradia, Alimentação, etc.) - skip their subtotal row!
    if (section === 'expense') {
      const matchedCat = Object.entries(EXCEL_EXPENSE_CATEGORY_HEADERS).find(([k]) =>
        labelKey.startsWith(k)
      );
      if (matchedCat) {
        currentExpenseCatId = matchedCat[1];
        continue; // Category header row contains sum of subcategories -> skip to prevent double counting
      }
    }

    // Extract REALIZADO values for each month
    const isPassiveIncomeLabel =
      section !== 'expense' &&
      (section === 'income_passive' ||
        labelKey.includes('resgate') ||
        labelKey.includes('rendimento') ||
        labelKey.includes('dividendo') ||
        labelKey.includes('jcp') ||
        labelKey.includes('aluguel'));

    for (const { col, month } of currentMonthCols) {
      const val = parseNumericValue(row[col]);
      if (val <= 0) continue;
      const isoDate = `${year}-${String(month).padStart(2, '0')}-15`;
      rawRows.push({
        date: isoDate,
        description: labelRaw,
        amount: Math.round(val * 100) / 100,
        type: section === 'expense' ? 'expense' : 'income',
        categoryId:
          section === 'expense'
            ? currentExpenseCatId
            : isPassiveIncomeLabel
            ? 'cat_rec_passiva'
            : 'cat_rec_ativa',
        subcategory: labelRaw,
      });
    }
  }

  return markDuplicatesWithCounts(rawRows, existingTransactions);
}

export async function parseStatementFile(
  file: File,
  existingTransactions: Transaction[]
): Promise<ImportedRowPreview[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'ofx') {
    const text = await file.text();
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    const rawRows = blocks
      .map((block) => {
        const dt = block.match(/<DTPOSTED>(\d{8})/i)?.[1];
        const amtStr = block.match(/<TRNAMT>([-+]?\d+(?:[.,]\d+)?)/i)?.[1];
        const memo =
          block.match(/<MEMO>([^<\r\n]+)/i)?.[1]?.trim() ||
          block.match(/<NAME>([^<\r\n]+)/i)?.[1]?.trim() ||
          'Lançamento OFX';

        if (!amtStr) return null;
        const val = parseNumericValue(amtStr);
        if (val === 0) return null;
        return {
          date: normalizeDateString(dt),
          description: memo,
          amount: Math.abs(val),
          type: (val >= 0 ? 'income' : 'expense') as 'income' | 'expense',
        };
      })
      .filter((x): x is { date: string; description: string; amount: number; type: 'income' | 'expense' } => x !== null);

    return markDuplicatesWithCounts(rawRows, existingTransactions);
  }

  // CSV or Excel (.xlsx / .xls)
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

  // First check if this is the user's structured Personal Control Excel workbook
  const personalRows = parsePersonalControlWorkbook(workbook, existingTransactions);
  if (personalRows && personalRows.length > 0) {
    return personalRows;
  }

  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const rawRows: Array<{ date: string; description: string; amount: number; type: 'income' | 'expense' }> = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const dateKey = keys.find((k) => /data|date|dt/i.test(k));
    const descKey = keys.find((k) => /desc|hist|memo|titulo|título|estabelecimento|lancamento|lançamento|nome/i.test(k));
    const amtKey = keys.find((k) => /valor|amount|quantia|total|credito|debito/i.test(k));

    if (!amtKey) continue;
    const rawVal = parseNumericValue(row[amtKey]);
    if (rawVal === 0) continue;

    const date = normalizeDateString(dateKey ? row[dateKey] : undefined);
    const description = String(descKey ? row[descKey] : 'Movimentação importada').trim() || 'Movimentação importada';
    rawRows.push({
      date,
      description,
      amount: Math.abs(rawVal),
      type: rawVal >= 0 ? 'income' : 'expense',
    });
  }

  return markDuplicatesWithCounts(rawRows, existingTransactions);
}

/**
 * Extrai automaticamente os limites mensais (coluna PREVISTO do mês atual ou último mês preenchido)
 * da aba "CONTROLE FINANCEIRO PESSOAL", caso o arquivo Excel possua esse formato.
 */
export async function extractPersonalControlBudgets(
  file: File
): Promise<Record<string, number> | null> {
  if (!/\.xlsx?$/i.test(file.name)) return null;
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const sheetName = workbook.SheetNames.find(
      (n) => normalizeTextKey(n) === 'controlefinanceiropessoal'
    );
    if (!sheetName) return null;

    const ws = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

    let inExpenses = false;
    let previstoCols: Array<{ col: number; month: number }> = [];
    const targetMonth = new Date().getMonth() + 1;
    const budgets: Record<string, number> = {};

    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      if (!Array.isArray(row) || row.length === 0) continue;
      const labelRaw = String(row[0] || row[1] || '').trim();
      const labelKey = normalizeTextKey(labelRaw);

      if (labelKey.startsWith('resumodespesas')) break;
      if (labelKey === 'despesas') {
        inExpenses = true;
        continue;
      }
      if (inExpenses && labelKey === 'origem') {
        const monthRow = matrix[r - 1] ?? [];
        previstoCols = [];
        let lastMonth = 0;
        for (let c = 0; c < Math.max(row.length, monthRow.length); c++) {
          const mKey = normalizeTextKey(String(monthRow[c] ?? ''));
          if (mKey === 'total' || mKey.startsWith('media')) break;
          if (PT_MONTH_INDEX[mKey]) lastMonth = PT_MONTH_INDEX[mKey];
          const subKey = normalizeTextKey(String(row[c] ?? ''));
          if (subKey === 'previsto' && lastMonth > 0) {
            previstoCols.push({ col: c, month: lastMonth });
          }
        }
        continue;
      }

      if (inExpenses && previstoCols.length > 0 && EXCEL_EXPENSE_CATEGORY_HEADERS[labelKey]) {
        const catId = EXCEL_EXPENSE_CATEGORY_HEADERS[labelKey];
        const exactCol =
          previstoCols.find((p) => p.month === targetMonth) ??
          previstoCols[previstoCols.length - 1];
        const val = exactCol ? Math.max(0, parseNumericValue(row[exactCol.col])) : 0;
        budgets[catId] = Math.round(val * 100) / 100;
      }
    }

    return Object.keys(budgets).length > 0 ? budgets : null;
  } catch {
    return null;
  }
}
