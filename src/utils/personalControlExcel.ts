import * as XLSX from 'xlsx';
import { BankAccount, BankCard, Category, Transaction } from '../types/finance';
import { formatDateBR, getCategoryBudgetForMonth } from './formatters';

const MONTHS_UPPER = [
  'JANEIRO',
  'FEVEREIRO',
  'MARÇO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
];

function colLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function normKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Exporta as movimentações exatamente no formato da planilha "CONTROLE FINANCEIRO PESSOAL"
 * (com RECEITAS Fonte Ativa/Passiva, DESPESAS agrupadas por categoria e subcategoria,
 * colunas PREVISTO / REALIZADO de Janeiro a Dezembro, fórmulas reais de SOMA/MÉDIA e RESUMO DESPESAS),
 * além de uma segunda aba "Lançamentos Detalhados" para conferência completa.
 */
export function exportPersonalControlExcel(
  transactions: Transaction[],
  categories: Category[],
  accounts: BankAccount[],
  cards: BankCard[],
  year: number
): void {
  const wb = XLSX.utils.book_new();
  const yearStr = String(year);
  const yearTxs = transactions.filter((t) => t.date.startsWith(yearStr));

  // Helper to match a tx to a subcategory name inside a category
  const matchSub = (cat: Category, tx: Transaction): string => {
    const subs = cat.subcategories.length > 0 ? cat.subcategories : ['Outros'];
    const rawSub = (tx.subcategory || tx.description || '').trim();
    const rawNorm = normKey(rawSub);
    const exact = subs.find((s) => normKey(s) === rawNorm);
    if (exact) return exact;
    const partial = subs.find(
      (s) => rawNorm.includes(normKey(s)) || normKey(s).includes(rawNorm)
    );
    if (partial) return partial;
    const outros = subs.find((s) => normKey(s).startsWith('outro'));
    return outros || subs[subs.length - 1];
  };

  // Build rows as 2D array (formulas inserted as { f: '...' } objects after aoa_to_sheet)
  type FormulaSpec = { r: number; c: number; f: string };
  const rows: Array<Array<string | number>> = [];
  const formulas: FormulaSpec[] = [];

  const monthHeaderRow = (): string[] => {
    const r: string[] = [''];
    for (const m of MONTHS_UPPER) {
      r.push(m, '');
    }
    r.push('TOTAL', '', 'MÉDIA', '');
    return r;
  };

  const prevRealHeaderRow = (firstCol: string): string[] => {
    const r: string[] = [firstCol];
    for (let i = 0; i < 12; i++) r.push('PREVISTO', 'REALIZADO');
    r.push('PREVISTO', 'REALIZADO', 'PREVISTO', 'REALIZADO');
    return r;
  };

  // Add TOTAL (col 25/26) and MÉDIA (col 27/28) formulas for a given 0-based row index
  const addRowTotalAndAvgFormulas = (rowIdx: number) => {
    const excelRow = rowIdx + 1;
    const prevCells: string[] = [];
    const realCells: string[] = [];
    for (let m = 0; m < 12; m++) {
      prevCells.push(`${colLetter(1 + m * 2)}${excelRow}`);
      realCells.push(`${colLetter(2 + m * 2)}${excelRow}`);
    }
    formulas.push({ r: rowIdx, c: 25, f: `SUM(${prevCells.join(',')})` });
    formulas.push({ r: rowIdx, c: 26, f: `SUM(${realCells.join(',')})` });
    formulas.push({ r: rowIdx, c: 27, f: `AVERAGE(${prevCells.join(',')})` });
    formulas.push({ r: rowIdx, c: 28, f: `AVERAGE(${realCells.join(',')})` });
  };

  // Add vertical SUM formulas across cols 1..28 for a given subtotal row
  const addColumnSumFormulas = (targetRowIdx: number, sourceRowIndices: number[]) => {
    if (sourceRowIndices.length === 0) return;
    const isContiguous = sourceRowIndices.every(
      (r, idx) => idx === 0 || r === sourceRowIndices[idx - 1] + 1
    );
    for (let c = 1; c <= 26; c++) {
      const col = colLetter(c);
      const expr = isContiguous
        ? `SUM(${col}${sourceRowIndices[0] + 1}:${col}${sourceRowIndices[sourceRowIndices.length - 1] + 1})`
        : `SUM(${sourceRowIndices.map((r) => `${col}${r + 1}`).join(',')})`;
      formulas.push({ r: targetRowIdx, c, f: expr });
    }
    // Avg of totals / 12
    formulas.push({ r: targetRowIdx, c: 27, f: `${colLetter(25)}${targetRowIdx + 1}/12` });
    formulas.push({ r: targetRowIdx, c: 28, f: `${colLetter(26)}${targetRowIdx + 1}/12` });
  };

  // ==================== RECEITAS ====================
  rows.push([`CONTROLE FINANCEIRO PESSOAL — ${year} (Exportado pela Viora)`]);
  rows.push(['RECEITAS']);
  rows.push(monthHeaderRow());
  rows.push(prevRealHeaderRow('FONTE ATIVA'));

  const activeCat = categories.find((c) => c.id === 'cat_rec_ativa');
  const passiveCat = categories.find((c) => c.id === 'cat_rec_passiva');

  const appendIncomeBlock = (cat: Category | undefined, fallbackSubs: string[]): number => {
    const subs = cat && cat.subcategories.length > 0 ? cat.subcategories : fallbackSubs;
    const blockStart = rows.length;
    const subRows: number[] = [];

    for (const subName of subs) {
      const rIdx = rows.length;
      const row: Array<string | number> = [subName];
      for (let m = 1; m <= 12; m++) {
        const ym = `${yearStr}-${String(m).padStart(2, '0')}`;
        const real = yearTxs
          .filter(
            (t) =>
              t.type === 'income' &&
              t.date.startsWith(ym) &&
              (cat ? t.categoryId === cat.id : true) &&
              (cat ? matchSub(cat, t) === subName : normKey(t.description) === normKey(subName))
          )
          .reduce((s, t) => s + t.amount, 0);
        row.push(0, Math.round(real * 100) / 100);
      }
      row.push(0, 0, 0, 0);
      rows.push(row);
      addRowTotalAndAvgFormulas(rIdx);
      subRows.push(rIdx);
    }

    const totalRowIdx = rows.length;
    rows.push(['TOTAL', ...Array(28).fill(0)]);
    if (subRows.length > 0 && blockStart <= subRows[subRows.length - 1]) {
      addColumnSumFormulas(totalRowIdx, subRows);
    }
    return totalRowIdx;
  };

  const activeTotalRow = appendIncomeBlock(activeCat, ['Salários', 'Outros']);

  rows.push(['FONTE PASSIVA']);
  const passiveTotalRow = appendIncomeBlock(passiveCat, [
    'Dividendos',
    'Rendimentos Renda Fixa',
    'Resgate de Investimentos',
    'Outros Passivos',
  ]);

  const totalGeralReceitasRow = rows.length;
  rows.push(['TOTAL GERAL', ...Array(28).fill(0)]);
  addColumnSumFormulas(totalGeralReceitasRow, [activeTotalRow, passiveTotalRow]);

  rows.push([]);

  // ==================== DESPESAS ====================
  rows.push(['DESPESAS']);
  rows.push(monthHeaderRow());
  rows.push(prevRealHeaderRow('ORIGEM'));

  const expenseCats = categories.filter((c) => c.type === 'expense');
  const categoryHeaderRows: Array<{ cat: Category; rowIdx: number }> = [];

  for (const cat of expenseCats) {
    const headerRowIdx = rows.length;
    const headerRow: Array<string | number> = [cat.name];
    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, '0')}`;
      const budget = getCategoryBudgetForMonth(cat, ym);
      headerRow.push(Math.round(budget * 100) / 100, 0);
    }
    headerRow.push(0, 0, 0, 0);
    rows.push(headerRow);
    categoryHeaderRows.push({ cat, rowIdx: headerRowIdx });

    const subs = cat.subcategories.length > 0 ? cat.subcategories : ['Outros'];
    const subRowIndices: number[] = [];

    for (const subName of subs) {
      const rIdx = rows.length;
      const row: Array<string | number> = [subName];
      for (let m = 1; m <= 12; m++) {
        const ym = `${yearStr}-${String(m).padStart(2, '0')}`;
        const real = yearTxs
          .filter(
            (t) =>
              t.type === 'expense' &&
              t.categoryId === cat.id &&
              t.date.startsWith(ym) &&
              matchSub(cat, t) === subName
          )
          .reduce((s, t) => s + t.amount, 0);
        row.push(0, Math.round(real * 100) / 100);
      }
      row.push(0, 0, 0, 0);
      rows.push(row);
      addRowTotalAndAvgFormulas(rIdx);
      subRowIndices.push(rIdx);
    }

    // Category header REALIZADO columns = SUM of its subcategories; PREVISTO stays the category monthly budget
    if (subRowIndices.length > 0) {
      const firstSub = subRowIndices[0] + 1;
      const lastSub = subRowIndices[subRowIndices.length - 1] + 1;
      for (let m = 0; m < 12; m++) {
        const realCol = 2 + m * 2;
        const cLet = colLetter(realCol);
        formulas.push({ r: headerRowIdx, c: realCol, f: `SUM(${cLet}${firstSub}:${cLet}${lastSub})` });
      }
    }
    addRowTotalAndAvgFormulas(headerRowIdx);
  }

  const totalDespesasRow = rows.length;
  rows.push(['TOTAL', ...Array(28).fill(0)]);
  addColumnSumFormulas(
    totalDespesasRow,
    categoryHeaderRows.map((x) => x.rowIdx)
  );

  rows.push([]);

  // ==================== RESUMO DESPESAS ====================
  rows.push(['RESUMO DESPESAS']);
  rows.push(monthHeaderRow());
  rows.push(prevRealHeaderRow('ORIGEM'));

  const resumoRowIndices: number[] = [];
  for (const { cat, rowIdx: srcRow } of categoryHeaderRows) {
    const rIdx = rows.length;
    rows.push([cat.name, ...Array(28).fill(0)]);
    for (let c = 1; c <= 28; c++) {
      formulas.push({ r: rIdx, c, f: `${colLetter(c)}${srcRow + 1}` });
    }
    resumoRowIndices.push(rIdx);
  }

  const resumoTotalRow = rows.length;
  rows.push(['TOTAL', ...Array(28).fill(0)]);
  addColumnSumFormulas(resumoTotalRow, resumoRowIndices);

  // Saldo (Receitas - Despesas)
  rows.push([]);
  const saldoRow = rows.length;
  rows.push(['SALDO (RECEITAS − DESPESAS)', ...Array(28).fill(0)]);
  for (let c = 1; c <= 28; c++) {
    const col = colLetter(c);
    formulas.push({
      r: saldoRow,
      c,
      f: `${col}${totalGeralReceitasRow + 1}-${col}${totalDespesasRow + 1}`,
    });
  }

  const wsMain = XLSX.utils.aoa_to_sheet(rows);

  // Inject formulas & BRL currency format
  for (const spec of formulas) {
    const addr = XLSX.utils.encode_cell({ r: spec.r, c: spec.c });
    wsMain[addr] = { t: 'n', f: spec.f, z: 'R$ #,##0.00' };
  }

  // Format all numeric data cells as BRL currency
  for (let r = 4; r < rows.length; r++) {
    for (let c = 1; c <= 28; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (wsMain[addr] && wsMain[addr].t === 'n' && !wsMain[addr].z) {
        wsMain[addr].z = 'R$ #,##0.00';
      }
    }
  }

  wsMain['!cols'] = [
    { wch: 32 },
    ...Array.from({ length: 28 }, () => ({ wch: 13 })),
  ];

  XLSX.utils.book_append_sheet(wb, wsMain, 'CONTROLE FINANCEIRO PESSOAL');

  // ==================== SHEET 2: LANÇAMENTOS DETALHADOS ====================
  const methodLabels: Record<string, string> = {
    credit: 'Cartão de Crédito',
    debit: 'Cartão de Débito',
    pix: 'Pix',
    cash: 'Dinheiro',
    boleto: 'Boleto',
    transfer: 'Transferência',
  };

  const detailRows: Array<Array<string | number>> = [
    [
      'Data',
      'Tipo',
      'Descrição',
      'Categoria',
      'Subcategoria',
      'Conta / Cartão',
      'Forma de Pagamento',
      'Status',
      'Valor (R$)',
      'Observações',
    ],
  ];

  const sortedTxs = [...yearTxs].sort((a, b) => b.date.localeCompare(a.date));
  for (const tx of sortedTxs) {
    const cat = categories.find((c) => c.id === tx.categoryId);
    const acc = accounts.find((a) => a.id === tx.accountId);
    const card = cards.find((c) => c.id === tx.cardId);
    const typeLabel =
      tx.type === 'income'
        ? 'Receita'
        : tx.type === 'expense'
        ? 'Despesa'
        : tx.type === 'invoice_payment'
        ? 'Pagamento Fatura'
        : 'Transferência';
    const paymentLabel =
      tx.paymentSplits && tx.paymentSplits.length > 1
        ? `Pagamento Misto (${tx.paymentSplits.map((s) => `${methodLabels[s.method] || s.method} R$ ${s.amount.toFixed(2)}`).join(' + ')})`
        : methodLabels[tx.paymentMethod] || tx.paymentMethod;

    detailRows.push([
      formatDateBR(tx.date),
      typeLabel,
      tx.description,
      cat?.name ?? 'Geral',
      tx.subcategory ?? '',
      card ? `Cartão ${card.name}` : acc?.name ?? '',
      paymentLabel,
      tx.status === 'completed' ? 'Pago' : 'Pendente',
      Math.round(tx.amount * 100) / 100,
      tx.notes ?? '',
    ]);
  }

  const wsDetails = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetails['!cols'] = [
    { wch: 12 },
    { wch: 15 },
    { wch: 30 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 22 },
    { wch: 11 },
    { wch: 14 },
    { wch: 28 },
  ];
  for (let r = 1; r < detailRows.length; r++) {
    const addr = XLSX.utils.encode_cell({ r, c: 8 });
    if (wsDetails[addr]) wsDetails[addr].z = 'R$ #,##0.00';
  }

  XLSX.utils.book_append_sheet(wb, wsDetails, 'Lançamentos Detalhados');

  XLSX.writeFile(wb, `Viora_Controle_Financeiro_${year}.xlsx`);
}
