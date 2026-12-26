import { BankAccount, BankCard, Category, Transaction } from '../types/finance';
import { formatBRL, formatDateBR, getCategoryBudgetForMonth, MONTH_LABELS_PT } from './formatters';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const METHOD_LABELS: Record<string, string> = {
  credit: 'Crédito',
  debit: 'Débito',
  pix: 'Pix',
  cash: 'Dinheiro',
  boleto: 'Boleto',
  transfer: 'Transferência',
};

export interface VioraPdfOptions {
  transactions: Transaction[];
  categories: Category[];
  accounts: BankAccount[];
  cards: BankCard[];
  totalNetWorth: number;
  userName?: string;
  /** "YYYY-MM" para relatório mensal ou "YYYY" para relatório anual */
  periodKey: string;
}

/**
 * Gera um Relatório Financeiro em PDF vetorial com a identidade visual da Viora
 * (cabeçalho roxo/violeta, KPIs, resumo por categoria e histórico completo de lançamentos).
 */
export function exportVioraPdfReport({
  transactions,
  categories,
  accounts,
  cards,
  totalNetWorth,
  userName,
  periodKey,
}: VioraPdfOptions): void {
  const isMonthly = periodKey.length === 7;
  const [yStr, mStr] = periodKey.split('-');
  const periodTitle = isMonthly
    ? `${MONTH_LABELS_PT[Math.max(0, parseInt(mStr, 10) - 1)]}/${yStr}`
    : `Ano ${yStr}`;

  const periodTxs = transactions
    .filter((t) => t.date.startsWith(periodKey))
    .sort((a, b) => b.date.localeCompare(a.date));

  let totalIncome = 0;
  let passiveIncome = 0;
  let totalExpense = 0;
  let paidExpense = 0;
  let pendingExpense = 0;

  for (const t of periodTxs) {
    if (t.type === 'income') {
      totalIncome += t.amount;
      if (t.categoryId === 'cat_rec_passiva') passiveIncome += t.amount;
    } else if (t.type === 'expense') {
      totalExpense += t.amount;
      if (t.status === 'completed') paidExpense += t.amount;
      else pendingExpense += t.amount;
    }
  }

  const savings = totalIncome - totalExpense;
  const savingsPct = totalIncome > 0 ? Math.round((savings / totalIncome) * 100) : 0;

  // Category breakdown
  const expenseCats = categories.filter((c) => c.type === 'expense');
  const catSummary = expenseCats
    .map((cat) => {
      const realized = periodTxs
        .filter((t) => t.type === 'expense' && t.categoryId === cat.id)
        .reduce((s, t) => s + t.amount, 0);
      const budget = isMonthly
        ? getCategoryBudgetForMonth(cat, periodKey)
        : Array.from({ length: 12 }, (_, i) =>
            getCategoryBudgetForMonth(cat, `${yStr}-${String(i + 1).padStart(2, '0')}`)
          ).reduce((a, b) => a + b, 0);
      return { cat, realized, budget, pct: totalExpense > 0 ? (realized / totalExpense) * 100 : 0 };
    })
    .filter((r) => r.realized > 0 || r.budget > 0)
    .sort((a, b) => b.realized - a.realized);

  const generatedAt = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const catRowsHtml =
    catSummary.length === 0
      ? `<p style="color:#6b7280;font-size:12px;">Nenhuma despesa registrada neste período.</p>`
      : catSummary
          .map(
            (r) => `
        <div class="cat-row">
          <div class="cat-top">
            <div class="cat-name">
              <span class="dot" style="background:${escapeHtml(r.cat.color)}"></span>
              <span>${escapeHtml(r.cat.name)}</span>
            </div>
            <div class="cat-vals">
              <strong>${formatBRL(r.realized)}</strong>
              ${r.budget > 0 ? `<span class="muted"> / Previsto ${formatBRL(r.budget)}</span>` : ''}
              <span class="pct-pill">${r.pct.toFixed(0)}%</span>
            </div>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.min(100, r.pct)}%;background:${escapeHtml(r.cat.color)}"></div>
          </div>
        </div>`
          )
          .join('');

  const txRowsHtml =
    periodTxs.length === 0
      ? `<tr><td colspan="6" style="text-align:center;padding:24px;color:#6b7280;">Nenhuma movimentação encontrada neste período.</td></tr>`
      : periodTxs
          .map((tx) => {
            const cat = categories.find((c) => c.id === tx.categoryId);
            const card = cards.find((c) => c.id === tx.cardId);
            const acc = accounts.find((a) => a.id === tx.accountId);
            const methodText =
              tx.paymentSplits && tx.paymentSplits.length > 1
                ? 'Pagamento Misto'
                : card
                ? `${card.name} (${METHOD_LABELS[tx.paymentMethod] || tx.paymentMethod})`
                : `${acc?.name || 'Conta'} · ${METHOD_LABELS[tx.paymentMethod] || tx.paymentMethod}`;
            const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : '';
            const valColor =
              tx.type === 'income' ? '#059669' : tx.type === 'expense' ? '#1e1b4b' : '#7c3aed';
            const statusClass = tx.status === 'completed' ? 'badge-paid' : 'badge-pending';
            const statusLabel = tx.status === 'completed' ? 'Pago' : 'Pendente';

            return `
        <tr>
          <td class="mono">${formatDateBR(tx.date)}</td>
          <td>
            <div class="tx-desc">${escapeHtml(tx.description)}</div>
            ${tx.notes ? `<div class="tx-note">${escapeHtml(tx.notes)}</div>` : ''}
          </td>
          <td>
            <span class="cat-tag" style="background:${escapeHtml(cat?.color ?? '#8b5cf6')}1c;color:${escapeHtml(cat?.color ?? '#6d28d9')}">
              ${escapeHtml(cat?.name ?? 'Geral')}
            </span>
          </td>
          <td class="muted">${escapeHtml(methodText)}</td>
          <td style="text-align:center;"><span class="${statusClass}">${statusLabel}</span></td>
          <td class="mono" style="text-align:right;font-weight:700;color:${valColor};">${sign} ${formatBRL(tx.amount)}</td>
        </tr>`;
          })
          .join('');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Viora — Relatório Financeiro ${escapeHtml(periodTitle)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; color: #1e1b4b; background: #ffffff; line-height: 1.45; }
    .print-bar { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 20px; background: #f5f3ff; border-bottom: 1px solid #ddd6fe; }
    .print-btn { background: #7c3aed; color: #fff; border: none; padding: 8px 16px; border-radius: 10px; font-weight: 600; font-size: 12px; cursor: pointer; }
    .close-btn { background: #fff; color: #4c1d95; border: 1px solid #c4b5fd; padding: 8px 14px; border-radius: 10px; font-weight: 600; font-size: 12px; cursor: pointer; }
    @media print { .print-bar { display: none !important; } }
    .page { max-width: 820px; margin: 0 auto; padding: 18px 20px 30px; }
    .hero {
      background: linear-gradient(135deg, #2e1065 0%, #5b21b6 55%, #7c3aed 100%);
      color: #ffffff;
      border-radius: 18px;
      padding: 22px 26px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 18px;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-icon {
      width: 34px; height: 34px; border-radius: 10px;
      background: rgba(255,255,255,0.16);
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 18px; letter-spacing: -0.5px;
    }
    .brand-name { font-size: 20px; font-weight: 800; letter-spacing: -0.5px; }
    .brand-sub { font-size: 11px; opacity: 0.82; margin-top: 2px; }
    .hero-right { text-align: right; }
    .hero-period { font-size: 15px; font-weight: 700; }
    .hero-meta { font-size: 10.5px; opacity: 0.8; margin-top: 3px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi {
      background: #faf8ff;
      border: 1px solid #e9d5ff;
      border-radius: 14px;
      padding: 12px 14px;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; color: #6d28d9; font-weight: 600; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 10px; color: #6b7280; margin-top: 2px; }
    .section { margin-bottom: 18px; }
    .section-title { font-size: 13px; font-weight: 700; color: #2e1065; margin-bottom: 10px; display: flex; align-items: center; gap: 6px; }
    .section-title::before { content: ''; width: 4px; height: 14px; border-radius: 4px; background: #7c3aed; display: inline-block; }
    .cat-box { background: #faf8ff; border: 1px solid #ede9fe; border-radius: 14px; padding: 14px 16px; }
    .cat-row { margin-bottom: 10px; page-break-inside: avoid; }
    .cat-row:last-child { margin-bottom: 0; }
    .cat-top { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; margin-bottom: 4px; }
    .cat-name { display: flex; align-items: center; gap: 6px; font-weight: 600; }
    .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
    .cat-vals { font-variant-numeric: tabular-nums; }
    .pct-pill { background: #ede9fe; color: #5b21b6; font-weight: 700; font-size: 10px; padding: 1px 6px; border-radius: 999px; margin-left: 6px; }
    .bar-track { height: 6px; background: #ede9fe; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    thead th {
      background: #4c1d95;
      color: #ffffff;
      text-align: left;
      padding: 8px 10px;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.35px;
    }
    thead th:first-child { border-radius: 10px 0 0 0; }
    thead th:last-child { border-radius: 0 10px 0 0; text-align: right; }
    tbody tr { border-bottom: 1px solid #f3f0ff; page-break-inside: avoid; }
    tbody tr:nth-child(even) { background: #fcfbff; }
    tbody td { padding: 7px 10px; vertical-align: middle; }
    .mono { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .muted { color: #6b7280; font-size: 10.5px; }
    .tx-desc { font-weight: 600; color: #1e1b4b; }
    .tx-note { font-size: 9.5px; color: #6b7280; margin-top: 1px; }
    .cat-tag { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 600; white-space: nowrap; }
    .badge-paid { background: #d1fae5; color: #047857; padding: 2px 8px; border-radius: 999px; font-size: 9.5px; font-weight: 700; }
    .badge-pending { background: #fef3c7; color: #b45309; padding: 2px 8px; border-radius: 999px; font-size: 9.5px; font-weight: 700; }
    .footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #ede9fe; display: flex; justify-content: space-between; font-size: 10px; color: #7c3aed; }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="close-btn" onclick="window.close()">Fechar</button>
    <button class="print-btn" onclick="window.print()">Salvar / Imprimir PDF</button>
  </div>
  <div class="page">
    <div class="hero">
      <div class="brand">
        <div class="brand-icon">V</div>
        <div>
          <div class="brand-name">viora.</div>
          <div class="brand-sub">Sua vida financeira, em equilíbrio.</div>
        </div>
      </div>
      <div class="hero-right">
        <div class="hero-period">Relatório Financeiro — ${escapeHtml(periodTitle)}</div>
        <div class="hero-meta">${userName ? `${escapeHtml(userName)} • ` : ''}Emitido em ${generatedAt}</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Receitas</div>
        <div class="kpi-val" style="color:#059669;">${formatBRL(totalIncome)}</div>
        <div class="kpi-sub">Passiva: ${formatBRL(passiveIncome)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Despesas</div>
        <div class="kpi-val" style="color:#e11d48;">${formatBRL(totalExpense)}</div>
        <div class="kpi-sub">Pago ${formatBRL(paidExpense)} · Pend. ${formatBRL(pendingExpense)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Economia</div>
        <div class="kpi-val" style="color:${savings >= 0 ? '#059669' : '#e11d48'};">${formatBRL(savings)}</div>
        <div class="kpi-sub">${savingsPct}% das receitas</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Patrimônio Total</div>
        <div class="kpi-val" style="color:#5b21b6;">${formatBRL(totalNetWorth)}</div>
        <div class="kpi-sub">Contas + Investimentos</div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Despesas por Categoria (${escapeHtml(periodTitle)})</div>
      <div class="cat-box">${catRowsHtml}</div>
    </div>

    <div class="section">
      <div class="section-title">Histórico de Movimentações (${periodTxs.length} registros)</div>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Descrição</th>
            <th>Categoria</th>
            <th>Conta / Método</th>
            <th style="text-align:center;">Status</th>
            <th style="text-align:right;">Valor</th>
          </tr>
        </thead>
        <tbody>${txRowsHtml}</tbody>
      </table>
    </div>

    <div class="footer">
      <span><strong>viora.</strong> — Relatório gerado automaticamente</span>
      <span>Período: ${escapeHtml(periodTitle)}</span>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 280);
    });
  </script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=920,height=760');
  if (!win) {
    // Fallback: download as HTML if popup blocked
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Viora_Relatorio_${periodKey}.html`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
