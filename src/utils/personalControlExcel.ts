import ExcelJS from 'exceljs';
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

const BRL_FMT = '"R$" #,##0.00;-"R$" #,##0.00;"—"';

// Viora Brand Palette (ARGB)
const VIORA = {
  deepPurple: 'FF2E1065',
  sectionPurple: 'FF5B21B6',
  accentPurple: 'FF7C3AED',
  headerPurple: 'FF4C1D95',
  lavender: 'FFEDE9FE',
  lavenderStrong: 'FFDDD6FE',
  lilacRow: 'FFF5F3FF',
  zebraRow: 'FFFCFBFF',
  white: 'FFFFFFFF',
  ink: 'FF1E1B4B',
  mutedText: 'FF6B7280',
  borderLight: 'FFE9D5FF',
  borderStrong: 'FFC4B5FD',
  incomeText: 'FF047857',
  incomeFill: 'FFD1FAE5',
  expenseText: 'FFBE123C',
  pendingText: 'FFB45309',
  pendingFill: 'FFFEF3C7',
};

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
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

function thinBorder(color = VIORA.borderLight): Partial<ExcelJS.Borders> {
  return {
    top: { style: 'thin', color: { argb: color } },
    bottom: { style: 'thin', color: { argb: color } },
    left: { style: 'thin', color: { argb: color } },
    right: { style: 'thin', color: { argb: color } },
  };
}

/**
 * Exporta a planilha "CONTROLE FINANCEIRO PESSOAL" estilizada com a identidade visual da Viora
 * (cores roxo/violeta/lavanda, meses mesclados, destaques de categoria, fórmulas reais de SOMA/MÉDIA)
 * + aba "Lançamentos Detalhados" com filtros e status coloridos.
 */
export async function exportPersonalControlExcel(
  transactions: Transaction[],
  categories: Category[],
  accounts: BankAccount[],
  cards: BankCard[],
  year: number
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Viora';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const getCellNum = (cell: ExcelJS.Cell): number => {
    const v = cell.value;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (v && typeof v === 'object' && 'result' in v) {
      const r = Number((v as { result?: unknown }).result);
      return Number.isFinite(r) ? r : 0;
    }
    return 0;
  };

  const yearStr = String(year);
  const yearTxs = transactions.filter((t) => t.date.startsWith(yearStr));

  const matchSub = (cat: Category, tx: Transaction): string => {
    const subs = cat.subcategories.length > 0 ? cat.subcategories : ['Outros'];
    const rawSub = (tx.subcategory || tx.description || '').trim();
    const rawNorm = normKey(rawSub);
    const exact = subs.find((s) => normKey(s) === rawNorm);
    if (exact) return exact;
    const partial = subs.find((s) => rawNorm.includes(normKey(s)) || normKey(s).includes(rawNorm));
    if (partial) return partial;
    const outros = subs.find((s) => normKey(s).startsWith('outro'));
    return outros || subs[subs.length - 1];
  };

  // ==================== SHEET 1: CONTROLE FINANCEIRO PESSOAL ====================
  const ws = wb.addWorksheet('CONTROLE FINANCEIRO PESSOAL', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: true }],
  });

  // 29 columns: Col 1 = Label, Cols 2..25 = 12 months * (Previsto, Realizado), Cols 26..27 = TOTAL, Cols 28..29 = MÉDIA
  ws.columns = [
    { width: 34 },
    ...Array.from({ length: 28 }, () => ({ width: 14 })),
  ];

  const TOTAL_COLS = 29;

  const styleBannerRow = (rowNum: number, title: string, bg: string, height = 26, fontSize = 11) => {
    const row = ws.getRow(rowNum);
    row.getCell(1).value = title;
    ws.mergeCells(rowNum, 1, rowNum, TOTAL_COLS);
    row.height = height;
    const cell = row.getCell(1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.font = { name: 'Calibri', size: fontSize, bold: true, color: { argb: VIORA.white } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  };

  const addMonthAndSubHeaders = (firstColLabel: string) => {
    // Row A: Month names merged across Previsto + Realizado
    const mRow = ws.addRow(['']);
    mRow.height = 22;
    mRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VIORA.headerPurple } };

    const headers = [...MONTHS_UPPER, 'TOTAL', 'MÉDIA'];
    headers.forEach((label, idx) => {
      const startCol = 2 + idx * 2;
      const endCol = startCol + 1;
      mRow.getCell(startCol).value = label;
      ws.mergeCells(mRow.number, startCol, mRow.number, endCol);
      for (let c = startCol; c <= endCol; c++) {
        const cell = mRow.getCell(c);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx >= 12 ? VIORA.deepPurple : VIORA.accentPurple },
        };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: VIORA.white } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = thinBorder(VIORA.headerPurple);
      }
    });

    // Row B: PREVISTO / REALIZADO
    const subRow = ws.addRow([
      firstColLabel,
      ...Array.from({ length: 14 }).flatMap(() => ['PREVISTO', 'REALIZADO']),
    ]);
    subRow.height = 20;
    for (let c = 1; c <= TOTAL_COLS; c++) {
      const cell = subRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VIORA.lavender } };
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: VIORA.headerPurple } };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center', indent: c === 1 ? 1 : 0 };
      cell.border = thinBorder(VIORA.borderStrong);
    }
  };

  const applyRowTotalAndAvg = (row: ExcelJS.Row) => {
    const r = row.number;
    const prevRefs: string[] = [];
    const realRefs: string[] = [];
    let prevSum = 0;
    let realSum = 0;
    for (let m = 0; m < 12; m++) {
      const pCol = 2 + m * 2;
      const rCol = 3 + m * 2;
      prevRefs.push(`${colLetter(pCol)}${r}`);
      realRefs.push(`${colLetter(rCol)}${r}`);
      prevSum += getCellNum(row.getCell(pCol));
      realSum += getCellNum(row.getCell(rCol));
    }
    prevSum = Math.round(prevSum * 100) / 100;
    realSum = Math.round(realSum * 100) / 100;
    row.getCell(26).value = { formula: `SUM(${prevRefs.join(',')})`, result: prevSum };
    row.getCell(27).value = { formula: `SUM(${realRefs.join(',')})`, result: realSum };
    row.getCell(28).value = { formula: `AVERAGE(${prevRefs.join(',')})`, result: Math.round((prevSum / 12) * 100) / 100 };
    row.getCell(29).value = { formula: `AVERAGE(${realRefs.join(',')})`, result: Math.round((realSum / 12) * 100) / 100 };
  };

  const styleDataRow = (
    row: ExcelJS.Row,
    opts: {
      bg: string;
      bold?: boolean;
      textColor?: string;
      borderColor?: string;
      height?: number;
      indent?: number;
    }
  ) => {
    row.height = opts.height ?? 20;
    for (let c = 1; c <= TOTAL_COLS; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts.bg } };
      cell.font = {
        name: 'Calibri',
        size: opts.bold ? 10.5 : 10,
        bold: Boolean(opts.bold),
        color: { argb: opts.textColor ?? VIORA.ink },
      };
      cell.border = thinBorder(opts.borderColor ?? VIORA.borderLight);
      if (c === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: opts.indent ?? 1 };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = BRL_FMT;
      }
    }
  };

  const applyColumnSumRow = (row: ExcelJS.Row, sourceRowNums: number[]) => {
    if (sourceRowNums.length === 0) return;
    const isContiguous = sourceRowNums.every((r, idx) => idx === 0 || r === sourceRowNums[idx - 1] + 1);
    for (let c = 2; c <= 27; c++) {
      const col = colLetter(c);
      const expr = isContiguous
        ? `SUM(${col}${sourceRowNums[0]}:${col}${sourceRowNums[sourceRowNums.length - 1]})`
        : `SUM(${sourceRowNums.map((r) => `${col}${r}`).join(',')})`;
      const sumVal = Math.round(
        sourceRowNums.reduce((acc, rNum) => acc + getCellNum(ws.getRow(rNum).getCell(c)), 0) * 100
      ) / 100;
      row.getCell(c).value = { formula: expr, result: sumVal };
    }
    const prevTot = getCellNum(row.getCell(26));
    const realTot = getCellNum(row.getCell(27));
    row.getCell(28).value = {
      formula: `${colLetter(26)}${row.number}/12`,
      result: Math.round((prevTot / 12) * 100) / 100,
    };
    row.getCell(29).value = {
      formula: `${colLetter(27)}${row.number}/12`,
      result: Math.round((realTot / 12) * 100) / 100,
    };
  };

  // Title Banner
  ws.addRow([]);
  styleBannerRow(1, `viora.  |  CONTROLE FINANCEIRO PESSOAL — ${year}`, VIORA.deepPurple, 32, 13);

  // RECEITAS Section
  const recBanner = ws.addRow([]);
  styleBannerRow(recBanner.number, 'RECEITAS', VIORA.sectionPurple, 24, 11);
  addMonthAndSubHeaders('FONTE ATIVA');

  const activeCat = categories.find((c) => c.id === 'cat_rec_ativa');
  const passiveCat = categories.find((c) => c.id === 'cat_rec_passiva');

  const appendIncomeBlock = (cat: Category | undefined, fallbackSubs: string[]): number => {
    const subs = cat && cat.subcategories.length > 0 ? cat.subcategories : fallbackSubs;
    const subRowNums: number[] = [];

    subs.forEach((subName, idx) => {
      const vals: Array<string | number> = [subName];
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
        vals.push(0, Math.round(real * 100) / 100);
      }
      vals.push(0, 0, 0, 0);
      const row = ws.addRow(vals);
      applyRowTotalAndAvg(row);
      styleDataRow(row, {
        bg: idx % 2 === 1 ? VIORA.zebraRow : VIORA.white,
        indent: 2,
      });
      subRowNums.push(row.number);
    });

    const totalRow = ws.addRow(['TOTAL', ...Array(28).fill(0)]);
    applyColumnSumRow(totalRow, subRowNums);
    styleDataRow(totalRow, {
      bg: VIORA.lavender,
      bold: true,
      textColor: VIORA.headerPurple,
      borderColor: VIORA.borderStrong,
      height: 22,
    });
    return totalRow.number;
  };

  const activeTotalRow = appendIncomeBlock(activeCat, ['Salários', 'Outros']);

  const passivaHeader = ws.addRow(['FONTE PASSIVA', ...Array(28).fill('')]);
  styleDataRow(passivaHeader, {
    bg: VIORA.lavender,
    bold: true,
    textColor: VIORA.headerPurple,
    borderColor: VIORA.borderStrong,
  });

  const passiveTotalRow = appendIncomeBlock(passiveCat, [
    'Dividendos',
    'Rendimentos Renda Fixa',
    'Resgate de Investimentos',
    'Outros Passivos',
  ]);

  const totalGeralReceitas = ws.addRow(['TOTAL GERAL RECEITAS', ...Array(28).fill(0)]);
  applyColumnSumRow(totalGeralReceitas, [activeTotalRow, passiveTotalRow]);
  styleDataRow(totalGeralReceitas, {
    bg: VIORA.lavenderStrong,
    bold: true,
    textColor: VIORA.incomeText,
    borderColor: VIORA.accentPurple,
    height: 24,
  });

  ws.addRow([]);

  // ==================== DESPESAS ====================
  const despBanner = ws.addRow([]);
  styleBannerRow(despBanner.number, 'DESPESAS POR CATEGORIA', VIORA.sectionPurple, 24, 11);
  addMonthAndSubHeaders('ORIGEM');

  const expenseCats = categories.filter((c) => c.type === 'expense');
  const categoryHeaderRows: Array<{ cat: Category; rowNum: number }> = [];

  for (const cat of expenseCats) {
    const headerVals: Array<string | number> = [cat.name];
    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, '0')}`;
      headerVals.push(Math.round(getCategoryBudgetForMonth(cat, ym) * 100) / 100, 0);
    }
    headerVals.push(0, 0, 0, 0);
    const catRow = ws.addRow(headerVals);
    categoryHeaderRows.push({ cat, rowNum: catRow.number });

    const subs = cat.subcategories.length > 0 ? cat.subcategories : ['Outros'];
    const subNums: number[] = [];

    subs.forEach((subName, idx) => {
      const vals: Array<string | number> = [subName];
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
        vals.push(0, Math.round(real * 100) / 100);
      }
      vals.push(0, 0, 0, 0);
      const r = ws.addRow(vals);
      applyRowTotalAndAvg(r);
      styleDataRow(r, {
        bg: idx % 2 === 1 ? VIORA.zebraRow : VIORA.white,
        indent: 2,
      });
      subNums.push(r.number);
    });

    if (subNums.length > 0) {
      for (let m = 0; m < 12; m++) {
        const realCol = 3 + m * 2;
        const cLet = colLetter(realCol);
        const colSum = Math.round(
          subNums.reduce((acc, rNum) => acc + getCellNum(ws.getRow(rNum).getCell(realCol)), 0) * 100
        ) / 100;
        catRow.getCell(realCol).value = {
          formula: `SUM(${cLet}${subNums[0]}:${cLet}${subNums[subNums.length - 1]})`,
          result: colSum,
        };
      }
    }
    applyRowTotalAndAvg(catRow);
    styleDataRow(catRow, {
      bg: VIORA.lilacRow,
      bold: true,
      textColor: VIORA.deepPurple,
      borderColor: VIORA.borderStrong,
      height: 22,
      indent: 1,
    });
  }

  const totalDespesasRow = ws.addRow(['TOTAL DESPESAS', ...Array(28).fill(0)]);
  applyColumnSumRow(
    totalDespesasRow,
    categoryHeaderRows.map((x) => x.rowNum)
  );
  styleDataRow(totalDespesasRow, {
    bg: VIORA.lavenderStrong,
    bold: true,
    textColor: VIORA.expenseText,
    borderColor: VIORA.accentPurple,
    height: 24,
  });

  ws.addRow([]);

  // ==================== RESUMO DESPESAS ====================
  const resumoBanner = ws.addRow([]);
  styleBannerRow(resumoBanner.number, 'RESUMO DESPESAS', VIORA.sectionPurple, 24, 11);
  addMonthAndSubHeaders('CATEGORIA');

  const resumoNums: number[] = [];
  categoryHeaderRows.forEach(({ cat, rowNum: srcRow }, idx) => {
    const r = ws.addRow([cat.name, ...Array(28).fill(0)]);
    for (let c = 2; c <= TOTAL_COLS; c++) {
      const srcVal = getCellNum(ws.getRow(srcRow).getCell(c));
      r.getCell(c).value = { formula: `${colLetter(c)}${srcRow}`, result: srcVal };
    }
    styleDataRow(r, {
      bg: idx % 2 === 1 ? VIORA.zebraRow : VIORA.white,
      indent: 1,
    });
    resumoNums.push(r.number);
  });

  const resumoTotal = ws.addRow(['TOTAL', ...Array(28).fill(0)]);
  applyColumnSumRow(resumoTotal, resumoNums);
  styleDataRow(resumoTotal, {
    bg: VIORA.lavender,
    bold: true,
    textColor: VIORA.headerPurple,
    borderColor: VIORA.borderStrong,
    height: 22,
  });

  ws.addRow([]);

  // SALDO (RECEITAS - DESPESAS)
  const saldoRow = ws.addRow(['SALDO DO MÊS (RECEITAS − DESPESAS)', ...Array(28).fill(0)]);
  for (let c = 2; c <= TOTAL_COLS; c++) {
    const col = colLetter(c);
    const recVal = getCellNum(totalGeralReceitas.getCell(c));
    const despVal = getCellNum(totalDespesasRow.getCell(c));
    saldoRow.getCell(c).value = {
      formula: `${col}${totalGeralReceitas.number}-${col}${totalDespesasRow.number}`,
      result: Math.round((recVal - despVal) * 100) / 100,
    };
  }
  styleDataRow(saldoRow, {
    bg: VIORA.deepPurple,
    bold: true,
    textColor: VIORA.white,
    borderColor: VIORA.accentPurple,
    height: 26,
  });

  // ==================== SHEET 2: LANÇAMENTOS DETALHADOS ====================
  const wsDet = wb.addWorksheet('Lançamentos Detalhados', {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: true }],
  });

  wsDet.columns = [
    { width: 13 },
    { width: 16 },
    { width: 32 },
    { width: 18 },
    { width: 22 },
    { width: 20 },
    { width: 24 },
    { width: 12 },
    { width: 15 },
    { width: 30 },
  ];

  const detBanner = wsDet.addRow([`viora.  |  Lançamentos Detalhados — ${year}`]);
  wsDet.mergeCells(1, 1, 1, 10);
  detBanner.height = 28;
  detBanner.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VIORA.deepPurple } };
  detBanner.getCell(1).font = { name: 'Calibri', size: 12, bold: true, color: { argb: VIORA.white } };
  detBanner.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const detHeaders = wsDet.addRow([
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
  ]);
  detHeaders.height = 22;
  for (let c = 1; c <= 10; c++) {
    const cell = detHeaders.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VIORA.headerPurple } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: VIORA.white } };
    cell.alignment = { vertical: 'middle', horizontal: c === 9 ? 'right' : c === 8 ? 'center' : 'left' };
  }
  wsDet.autoFilter = 'A2:J2';

  const methodLabels: Record<string, string> = {
    credit: 'Cartão de Crédito',
    debit: 'Cartão de Débito',
    pix: 'Pix',
    cash: 'Dinheiro',
    boleto: 'Boleto',
    transfer: 'Transferência',
  };

  const sortedTxs = [...yearTxs].sort((a, b) => b.date.localeCompare(a.date));
  sortedTxs.forEach((tx, idx) => {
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

    const r = wsDet.addRow([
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
    r.height = 20;
    const rowBg = idx % 2 === 1 ? VIORA.zebraRow : VIORA.white;
    for (let c = 1; c <= 10; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: VIORA.ink } };
      cell.border = thinBorder(VIORA.borderLight);
      cell.alignment = { vertical: 'middle', horizontal: c === 9 ? 'right' : c === 8 ? 'center' : 'left' };
    }
    // Status pill color
    const statusCell = r.getCell(8);
    statusCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: tx.status === 'completed' ? VIORA.incomeFill : VIORA.pendingFill },
    };
    statusCell.font = {
      name: 'Calibri',
      size: 9.5,
      bold: true,
      color: { argb: tx.status === 'completed' ? VIORA.incomeText : VIORA.pendingText },
    };
    // Amount styling
    const amtCell = r.getCell(9);
    amtCell.numFmt = BRL_FMT;
    amtCell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: {
        argb:
          tx.type === 'income'
            ? VIORA.incomeText
            : tx.type === 'expense'
            ? VIORA.expenseText
            : VIORA.accentPurple,
      },
    };
  });

  // Trigger browser download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Viora_Controle_Financeiro_${year}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
