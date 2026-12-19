import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Minus,
  Percent,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../store/financeStore';
import { VioraSelect } from '../components/ui/VioraSelect';
import { formatBRL, formatCompactBRL, MONTH_LABELS_PT } from '../utils/formatters';

export const PlanningPage: React.FC = () => {
  const {
    categories,
    transactions,
    privacyMode,
    updateCategoryBudget,
    savingsTargetPct,
    setSavingsTargetPct,
  } = useFinance();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth()); // 0..11
  const [viewMode, setViewMode] = useState<'monthly' | 'annual'>('monthly');
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);

  const selectedYM = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  // Monthly metrics
  const monthlySummary = useMemo(() => {
    let activeIncome = 0;
    let passiveIncome = 0;
    let totalExpense = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(selectedYM)) continue;
      if (tx.type === 'income') {
        if (tx.categoryId === 'cat_rec_passiva') passiveIncome += tx.amount;
        else activeIncome += tx.amount;
      } else if (tx.type === 'expense') {
        totalExpense += tx.amount;
      }
    }

    const totalIncome = activeIncome + passiveIncome;
    const saved = totalIncome - totalExpense;
    const committedPct = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : 0;
    const savedPct = totalIncome > 0 ? (saved / totalIncome) * 100 : 0;
    const independencePct = totalExpense > 0 ? (passiveIncome / totalExpense) * 100 : 0;
    const benchmark30 = totalIncome * 0.3;
    const benchmark50 = totalIncome * 0.5;
    const customTargetVal = totalIncome * (savingsTargetPct / 100);

    return {
      activeIncome,
      passiveIncome,
      totalIncome,
      totalExpense,
      saved,
      committedPct,
      savedPct,
      independencePct,
      benchmark30,
      benchmark50,
      customTargetVal,
    };
  }, [transactions, selectedYM, savingsTargetPct]);

  // Per-category monthly breakdown with subcategories
  const categoryRows = useMemo(() => {
    return expenseCategories.map((cat) => {
      const catTxs = transactions.filter(
        (t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(selectedYM)
      );
      const realized = catTxs.reduce((s, t) => s + t.amount, 0);
      const budget = cat.monthlyBudget ?? 0;
      const pctUsed = budget > 0 ? (realized / budget) * 100 : realized > 0 ? 100 : 0;

      const subMap = new Map<string, number>();
      for (const tx of catTxs) {
        const sub = tx.subcategory || 'Sem subcategoria';
        subMap.set(sub, (subMap.get(sub) ?? 0) + tx.amount);
      }

      return {
        category: cat,
        budget,
        realized,
        diff: budget - realized,
        pctUsed,
        subBreakdown: Array.from(subMap.entries()).sort((a, b) => b[1] - a[1]),
      };
    });
  }, [expenseCategories, transactions, selectedYM]);

  const totalBudget = categoryRows.reduce((s, r) => s + r.budget, 0);

  // Annual 12-month series (Jan..Dec)
  const annualSeries = useMemo(() => {
    return MONTH_LABELS_PT.map((label, idx) => {
      const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      let activeInc = 0;
      let passiveInc = 0;
      let exp = 0;
      for (const tx of transactions) {
        if (!tx.date.startsWith(ym)) continue;
        if (tx.type === 'income') {
          if (tx.categoryId === 'cat_rec_passiva') passiveInc += tx.amount;
          else activeInc += tx.amount;
        } else if (tx.type === 'expense') {
          exp += tx.amount;
        }
      }
      const totalInc = activeInc + passiveInc;
      return {
        month: label,
        ym,
        activeInc: Math.round(activeInc),
        passiveInc: Math.round(passiveInc),
        Receitas: Math.round(totalInc),
        Despesas: Math.round(exp),
        Economia: Math.round(totalInc - exp),
      };
    });
  }, [transactions, selectedYear]);

  // Annual category matrix
  const annualCategoryMatrix = useMemo(() => {
    return expenseCategories.map((cat) => {
      const months = MONTH_LABELS_PT.map((_, idx) => {
        const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
        return transactions
          .filter((t) => t.type === 'expense' && t.categoryId === cat.id && t.date.startsWith(ym))
          .reduce((s, t) => s + t.amount, 0);
      });
      const total = months.reduce((a, b) => a + b, 0);
      return { cat, months, total };
    });
  }, [expenseCategories, transactions, selectedYear]);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Controle Financeiro Pessoal</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Receitas ativas e passivas, limites por categoria, renda comprometida e planejamento anual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <button
              onClick={() => setViewMode('monthly')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === 'monthly' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'monthly' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Visão Mensal
            </button>
            <button
              onClick={() => setViewMode('annual')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === 'annual' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'annual' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Planejamento Anual
            </button>
          </div>

          {viewMode === 'monthly' && (
            <VioraSelect
              value={String(selectedMonth)}
              onChange={(v) => setSelectedMonth(Number(v))}
              className="min-w-[110px]"
              options={MONTH_LABELS_PT.map((m, idx) => ({
                value: String(idx),
                label: `${m} ${selectedYear}`,
              }))}
            />
          )}

          <VioraSelect
            value={String(selectedYear)}
            onChange={(v) => setSelectedYear(Number(v))}
            className="min-w-[85px]"
            align="right"
            options={[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => ({
              value: String(y),
              label: String(y),
            }))}
          />
        </div>
      </div>

      {/* Top 4 Indicators (from CONTROLE FINANCEIRO PESSOAL) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Receitas ({MONTH_LABELS_PT[selectedMonth]})</span>
            <TrendingUp size={15} style={{ color: 'var(--income)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums">
            {formatBRL(monthlySummary.totalIncome, privacyMode)}
          </div>
          <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            <span>Ativa: {formatCompactBRL(monthlySummary.activeIncome, privacyMode)}</span>
            <span style={{ color: 'var(--accent-secondary)' }}>
              Passiva: {formatCompactBRL(monthlySummary.passiveIncome, privacyMode)}
            </span>
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Renda Comprometida</span>
            <Percent size={15} style={{ color: monthlySummary.committedPct > 70 ? 'var(--expense)' : 'var(--accent-secondary)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums">
            {monthlySummary.committedPct.toFixed(1)}%
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, monthlySummary.committedPct)}%`,
                backgroundColor:
                  monthlySummary.committedPct > 80
                    ? 'var(--expense)'
                    : monthlySummary.committedPct > 65
                    ? 'var(--warning)'
                    : 'var(--income)',
              }}
            />
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Economizado (Receitas − Despesas)</span>
            <PiggyBank size={15} style={{ color: 'var(--accent-secondary)' }} />
          </div>
          <div
            className="font-display text-xl font-bold tabular-nums"
            style={{ color: monthlySummary.saved >= 0 ? 'var(--income)' : 'var(--expense)' }}
          >
            {formatBRL(monthlySummary.saved, privacyMode)}
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {monthlySummary.savedPct.toFixed(1)}% da renda • Meta {savingsTargetPct}%:{' '}
            {formatCompactBRL(monthlySummary.customTargetVal, privacyMode)}
          </div>
        </div>

        <div className="viora-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Independenciômetro Real</span>
            <TrendingDown size={15} style={{ color: 'var(--accent-secondary)' }} />
          </div>
          <div className="font-display text-xl font-bold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
            {monthlySummary.independencePct.toFixed(1)}%
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Quanto da sua despesa já é paga por renda passiva
          </div>
        </div>
      </div>

      {/* Custom Savings Goal Benchmark Bar */}
      <div className="viora-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <SlidersHorizontal size={16} />
          </div>
          <div>
            <div className="text-xs font-semibold">Meta de Economia Mensal ({savingsTargetPct}% da renda)</div>
            <div className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Referências da planilha: 30% = {formatBRL(monthlySummary.benchmark30, privacyMode)} • 50% ={' '}
              {formatBRL(monthlySummary.benchmark50, privacyMode)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 min-w-[220px]">
          <input
            type="range"
            min={10}
            max={70}
            step={5}
            value={savingsTargetPct}
            onChange={(e) => setSavingsTargetPct(Number(e.target.value))}
            className="flex-1 accent-violet-500 cursor-pointer"
          />
          <span className="text-xs font-bold tabular-nums w-10 text-right">{savingsTargetPct}%</span>
        </div>
      </div>

      {/* VIEW 1: MONTHLY PREVISTO x REALIZADO BY CATEGORY & SUBCATEGORY */}
      {viewMode === 'monthly' && (
        <div className="viora-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Orçamento por Categoria — {MONTH_LABELS_PT[selectedMonth]}/{selectedYear}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Edite o limite mensal previsto diretamente e clique em uma categoria para expandir suas subcategorias.
              </p>
            </div>
            <div className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              Total Previsto: <strong>{formatBRL(totalBudget, privacyMode)}</strong> • Realizado:{' '}
              <strong>{formatBRL(monthlySummary.totalExpense, privacyMode)}</strong>
            </div>
          </div>

          <div className="space-y-2.5">
            {categoryRows.map(({ category, budget, realized, diff, pctUsed, subBreakdown }) => {
              const isExpanded = expandedCatId === category.id;
              const isOver = budget > 0 && realized > budget;
              return (
                <div
                  key={category.id}
                  className="rounded-2xl border overflow-hidden transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-card-elevated)',
                    borderColor: isOver ? 'rgba(244,63,94,0.35)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedCatId(isExpanded ? null : category.id)}
                      className="flex items-center gap-2.5 text-left cursor-pointer min-w-0 flex-1"
                    >
                      {isExpanded ? (
                        <ChevronDown size={15} style={{ color: 'var(--text-muted)' }} />
                      ) : (
                        <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} />
                      )}
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: category.color }}
                      />
                      <span className="text-xs font-semibold truncate">{category.name}</span>
                      {isOver && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
                        >
                          <AlertTriangle size={10} /> Acima do limite
                        </span>
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Limite:
                        </span>
                        <div
                          className="inline-flex items-center rounded-xl border overflow-hidden"
                          style={{
                            backgroundColor: 'var(--bg-muted)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => updateCategoryBudget(category.id, Math.max(0, budget - 50))}
                            className="px-2 py-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                            style={{ color: 'var(--text-secondary)' }}
                            title="Diminuir R$ 50"
                          >
                            <Minus size={11} strokeWidth={1.8} />
                          </button>
                          <input
                            type="number"
                            min={0}
                            step={50}
                            value={budget}
                            onChange={(e) =>
                              updateCategoryBudget(category.id, parseFloat(e.target.value) || 0)
                            }
                            className="w-16 bg-transparent py-1 text-xs text-center font-medium tabular-nums outline-none"
                            style={{ color: 'var(--text-primary)' }}
                          />
                          <button
                            type="button"
                            onClick={() => updateCategoryBudget(category.id, budget + 50)}
                            className="px-2 py-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                            style={{ color: 'var(--text-secondary)' }}
                            title="Aumentar R$ 50"
                          >
                            <Plus size={11} strokeWidth={1.8} />
                          </button>
                        </div>
                      </div>

                      <div className="w-28 text-right tabular-nums">
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          Realizado
                        </div>
                        <div className="font-semibold">{formatBRL(realized, privacyMode)}</div>
                      </div>

                      <div className="w-24 text-right tabular-nums">
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {diff >= 0 ? 'Disponível' : 'Excedente'}
                        </div>
                        <div
                          className="font-semibold"
                          style={{ color: diff >= 0 ? 'var(--income)' : 'var(--expense)' }}
                        >
                          {formatBRL(Math.abs(diff), privacyMode)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Progress strip */}
                  <div className="px-3.5 pb-3">
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, pctUsed)}%`,
                          backgroundColor: isOver ? 'var(--expense)' : category.color,
                        }}
                      />
                    </div>
                  </div>

                  {/* Subcategories drilldown */}
                  {isExpanded && (
                    <div
                      className="px-4 py-3 border-t text-xs space-y-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
                    >
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                        Subcategorias registradas em {MONTH_LABELS_PT[selectedMonth]}:
                      </div>
                      {subBreakdown.length === 0 ? (
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Nenhum lançamento nesta categoria neste mês. Subcategorias disponíveis:{' '}
                          {category.subcategories.slice(0, 6).join(', ')}.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {subBreakdown.map(([subName, val]) => (
                            <div
                              key={subName}
                              className="flex items-center justify-between px-3 py-2 rounded-xl"
                              style={{ backgroundColor: 'var(--bg-muted)' }}
                            >
                              <span className="truncate pr-2">{subName}</span>
                              <span className="font-semibold tabular-nums shrink-0">
                                {formatBRL(val, privacyMode)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 2: ANNUAL EVOLUTION & MATRIX */}
      {viewMode === 'annual' && (
        <div className="space-y-5">
          <div className="viora-card p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Evolução Financeira Anual — {selectedYear}</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Acompanhe receitas, despesas e saldo economizado mês a mês.
              </p>
            </div>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={annualSeries} margin={{ top: 10, right: 10, left: 4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="gradRec" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradEco" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: 'var(--text-muted)', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    tickFormatter={(v) => (privacyMode ? '••' : formatCompactBRL(v))}
                  />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v, privacyMode)}
                    contentStyle={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="Receitas" stroke="#8b5cf6" strokeWidth={2} fill="url(#gradRec)" isAnimationActive={false} />
                  <Area type="monotone" dataKey="Despesas" stroke="#fb7185" strokeWidth={2} fill="none" isAnimationActive={false} />
                  <Area type="monotone" dataKey="Economia" stroke="#34d399" strokeWidth={2} fill="url(#gradEco)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="viora-card p-5 space-y-3 overflow-x-auto">
            <h3 className="text-sm font-semibold">Matriz Anual por Categoria ({selectedYear})</h3>
            <table className="w-full text-[11px] min-w-[780px]">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  <th className="pb-2.5 pr-3 font-medium">Categoria</th>
                  {MONTH_LABELS_PT.map((m) => (
                    <th key={m} className="pb-2.5 px-1.5 text-right font-medium">
                      {m}
                    </th>
                  ))}
                  <th className="pb-2.5 pl-3 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {annualCategoryMatrix.map(({ cat, months, total }) => (
                  <tr
                    key={cat.id}
                    className="border-b last:border-none hover:bg-[var(--bg-hover)]/40"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td className="py-2.5 pr-3 font-medium whitespace-nowrap">
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-2"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.name}
                    </td>
                    {months.map((val, idx) => (
                      <td
                        key={idx}
                        className="py-2.5 px-1.5 text-right tabular-nums"
                        style={{ color: val > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}
                      >
                        {val > 0 ? (privacyMode ? '••' : Math.round(val)) : '—'}
                      </td>
                    ))}
                    <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">
                      {formatBRL(total, privacyMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
