import * as XLSX from 'xlsx';
import { Transaction } from '../types/finance';
import { generateId, getTodayISO } from './formatters';

export interface ImportedRowPreview {
  tempId: string;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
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
  rawRows: Array<{ date: string; description: string; amount: number; type: 'income' | 'expense' }>,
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
      isPossibleDuplicate: isDup,
      selected: !isDup,
    };
  });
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
