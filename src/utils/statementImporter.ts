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

function checkDuplicate(
  date: string,
  amount: number,
  description: string,
  existing: Transaction[]
): boolean {
  const normDesc = description.toLowerCase().trim();
  return existing.some(
    (t) =>
      t.date === date &&
      Math.abs(t.amount - Math.abs(amount)) < 0.02 &&
      (t.description.toLowerCase().trim() === normDesc || normDesc.includes(t.description.toLowerCase().slice(0, 8)))
  );
}

export async function parseStatementFile(
  file: File,
  existingTransactions: Transaction[]
): Promise<ImportedRowPreview[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'ofx') {
    const text = await file.text();
    const blocks = text.split(/<STMTTRN>/i).slice(1);
    return blocks
      .map((block): ImportedRowPreview | null => {
        const dt = block.match(/<DTPOSTED>(\d{8})/i)?.[1];
        const amtStr = block.match(/<TRNAMT>([-+]?\d+(?:[.,]\d+)?)/i)?.[1];
        const memo =
          block.match(/<MEMO>([^<\r\n]+)/i)?.[1]?.trim() ||
          block.match(/<NAME>([^<\r\n]+)/i)?.[1]?.trim() ||
          'Lançamento OFX';

        if (!amtStr) return null;
        const val = parseNumericValue(amtStr);
        if (val === 0) return null;
        const date = normalizeDateString(dt);
        const dup = checkDuplicate(date, val, memo, existingTransactions);
        return {
          tempId: generateId('imp'),
          date,
          description: memo,
          amount: Math.abs(val),
          type: val >= 0 ? 'income' : 'expense',
          isPossibleDuplicate: dup,
          selected: !dup,
        };
      })
      .filter((x): x is ImportedRowPreview => x !== null);
  }

  // CSV or Excel (.xlsx / .xls)
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const results: ImportedRowPreview[] = [];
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
    const dup = checkDuplicate(date, rawVal, description, existingTransactions);

    results.push({
      tempId: generateId('imp'),
      date,
      description,
      amount: Math.abs(rawVal),
      type: rawVal >= 0 ? 'income' : 'expense',
      isPossibleDuplicate: dup,
      selected: !dup,
    });
  }

  return results;
}
