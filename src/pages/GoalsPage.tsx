import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Link2,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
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
import { VioraDatePicker } from '../components/ui/VioraDatePicker';
import { VioraSelect } from '../components/ui/VioraSelect';
import { FinancialGoal } from '../types/finance';
import { formatBRL, formatCompactBRL, formatDateBR, getTodayISO } from '../utils/formatters';

function monthsBetween(fromISO: string, toISO: string): number {
  const start = new Date(fromISO);
  const end = new Date(toISO);
  const diff = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  return Math.max(1, diff);
}

function simulateMonthsToTarget(
  current: number,
  target: number,
  monthlyContribution: number,
  annualReturnPct: number
): number | null {
  if (current >= target) return 0;
  if (monthlyContribution <= 0 && annualReturnPct <= 0) return null;
  const r = Math.pow(1 + annualReturnPct / 100, 1 / 12) - 1;
  let balance = current;
  for (let m = 1; m <= 360; m++) {
    balance = balance * (1 + r) + monthlyContribution;
    if (balance >= target) return m;
  }
  return null;
}

const GOAL_COLORS = ['#8b5cf6', '#a78bfa', '#34d399', '#38bdf8', '#f472b6', '#fb923c'];

export const GoalsPage: React.FC = () => {
  const { goals, investments, addGoal, updateGoal, deleteGoal, addGoalEntry, privacyMode } = useFinance();

  const [showNewForm, setShowNewForm] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(goals[0]?.id ?? null);
  const [entryGoalId, setEntryGoalId] = useState<string | null>(null);
  const [entryContribution, setEntryContribution] = useState('');
  const [entryInterest, setEntryInterest] = useState('');

  // New goal form state
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('0');
  const [gDeadline, setGDeadline] = useState('2027-12-31');
  const [gPriority, setGPriority] = useState<'alta' | 'media' | 'baixa'>('alta');
  const [gMonthly, setGMonthly] = useState('500');
  const [gReturn, setGReturn] = useState('10.5');
  const [gLinkedId, setGLinkedId] = useState('');
  const [gColor, setGColor] = useState(GOAL_COLORS[0]);

  // Simulator controls
  const [simExtraMonthly, setSimExtraMonthly] = useState(0);
  const [simAnnualRate, setSimAnnualRate] = useState<number | null>(null);

  // Edit goal modal state
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [eName, setEName] = useState('');
  const [eTarget, setETarget] = useState('');
  const [eCurrent, setECurrent] = useState('');
  const [eDeadline, setEDeadline] = useState('');
  const [ePriority, setEPriority] = useState<'alta' | 'media' | 'baixa'>('alta');
  const [eMonthly, setEMonthly] = useState('');
  const [eReturn, setEReturn] = useState('');
  const [eLinkedId, setELinkedId] = useState('');
  const [eColor, setEColor] = useState(GOAL_COLORS[0]);

  useEffect(() => {
    if (!editingGoal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingGoal(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editingGoal]);

  const openEditGoal = (goal: FinancialGoal) => {
    setEditingGoal(goal);
    setEName(goal.name);
    setETarget(String(goal.targetAmount.toFixed(2)).replace('.', ','));
    setECurrent(String(goal.currentAmount.toFixed(2)).replace('.', ','));
    setEDeadline(goal.deadline);
    setEPriority(goal.priority);
    setEMonthly(String(goal.monthlyContribution.toFixed(2)).replace('.', ','));
    setEReturn(String(goal.expectedAnnualReturn));
    setELinkedId(goal.linkedInvestmentId ?? '');
    setEColor(goal.color);
  };

  const handleSaveEditGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal || !eName.trim()) return;
    const parseNum = (s: string) => {
      const c = s.replace(/[R$\s%]/g, '').trim();
      if (!c) return 0;
      if (c.includes(',') && c.includes('.')) return parseFloat(c.replace(/\./g, '').replace(',', '.')) || 0;
      return parseFloat(c.replace(',', '.')) || 0;
    };
    const target = parseNum(eTarget);
    if (target <= 0) return;

    const linkedInv = eLinkedId ? investments.find((a) => a.id === eLinkedId) : undefined;
    const currentVal = linkedInv
      ? Math.round(linkedInv.quantity * linkedInv.currentPrice * 100) / 100
      : Math.max(0, parseNum(eCurrent));

    updateGoal({
      ...editingGoal,
      name: eName.trim(),
      targetAmount: target,
      currentAmount: currentVal,
      deadline: eDeadline || editingGoal.deadline,
      priority: ePriority,
      monthlyContribution: Math.max(0, parseNum(eMonthly)),
      expectedAnnualReturn: Math.max(0, parseNum(eReturn)),
      linkedInvestmentId: linkedInv?.id,
      linkedInvestment: linkedInv
        ? linkedInv.broker
          ? `${linkedInv.ticker} (${linkedInv.broker})`
          : linkedInv.ticker
        : undefined,
      color: eColor,
    });
    setEditingGoal(null);
  };

  const activeGoal: FinancialGoal | null = useMemo(
    () => goals.find((g) => g.id === selectedGoalId) ?? goals[0] ?? null,
    [goals, selectedGoalId]
  );

  const totals = useMemo(() => {
    const target = goals.reduce((s, g) => s + g.targetAmount, 0);
    const current = goals.reduce((s, g) => s + g.currentAmount, 0);
    const monthly = goals.reduce((s, g) => s + g.monthlyContribution, 0);
    return { target, current, monthly, pct: target > 0 ? (current / target) * 100 : 0 };
  }, [goals]);

  // Scenario simulation chart for activeGoal (24 months horizon)
  const simulationData = useMemo(() => {
    if (!activeGoal) return [];
    const baseRate = simAnnualRate ?? activeGoal.expectedAnnualReturn;
    const baseMonthly = activeGoal.monthlyContribution + simExtraMonthly;

    const rCons = Math.pow(1 + Math.max(4, baseRate - 3) / 100, 1 / 12) - 1;
    const rBase = Math.pow(1 + baseRate / 100, 1 / 12) - 1;
    const rOpt = Math.pow(1 + (baseRate + 2.5) / 100, 1 / 12) - 1;

    let bCons = activeGoal.currentAmount;
    let bBase = activeGoal.currentAmount;
    let bOpt = activeGoal.currentAmount;

    const points = [];
    const horizon = Math.min(36, Math.max(12, monthsBetween(getTodayISO(), activeGoal.deadline)));
    for (let m = 0; m <= horizon; m++) {
      points.push({
        mes: m === 0 ? 'Hoje' : `M${m}`,
        Conservador: Math.round(bCons),
        'Seu Plano': Math.round(bBase),
        Otimista: Math.round(bOpt),
        Meta: activeGoal.targetAmount,
      });
      bCons = bCons * (1 + rCons) + activeGoal.monthlyContribution;
      bBase = bBase * (1 + rBase) + baseMonthly;
      bOpt = bOpt * (1 + rOpt) + baseMonthly * 1.25;
    }
    return points;
  }, [activeGoal, simExtraMonthly, simAnnualRate]);

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseFloat(gTarget.replace(',', '.')) || 0;
    if (!gName.trim() || target <= 0) return;
    const linkedInv = gLinkedId ? investments.find((a) => a.id === gLinkedId) : undefined;
    const initialCurrent = linkedInv
      ? Math.round(linkedInv.quantity * linkedInv.currentPrice * 100) / 100
      : parseFloat(gCurrent.replace(',', '.')) || 0;

    addGoal({
      name: gName.trim(),
      targetAmount: target,
      currentAmount: initialCurrent,
      deadline: gDeadline,
      priority: gPriority,
      monthlyContribution: parseFloat(gMonthly.replace(',', '.')) || 0,
      expectedAnnualReturn: parseFloat(gReturn.replace(',', '.')) || 10,
      linkedInvestmentId: linkedInv?.id,
      linkedInvestment: linkedInv
        ? linkedInv.broker
          ? `${linkedInv.ticker} (${linkedInv.broker})`
          : linkedInv.ticker
        : undefined,
      color: gColor,
      icon: 'Target',
      entries: [],
    });
    setGName('');
    setGTarget('');
    setGCurrent('0');
    setGLinkedId('');
    setShowNewForm(false);
  };

  const handleAddEntry = (goalId: string) => {
    const contribution = parseFloat(entryContribution.replace(',', '.')) || 0;
    const interest = parseFloat(entryInterest.replace(',', '.')) || 0;
    if (contribution === 0 && interest === 0) return;
    addGoalEntry(goalId, {
      date: getTodayISO(),
      contribution,
      interest,
    });
    setEntryContribution('');
    setEntryInterest('');
    setEntryGoalId(null);
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Planejamento & Metas</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Transforme sonhos em planos com aportes mensais, juros compostos e simulação de cenários.
          </p>
        </div>

        <button
          onClick={() => setShowNewForm((v) => !v)}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          <Plus size={15} /> Nova Meta / Sonho
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="viora-card p-4 space-y-1">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Total Acumulado em Metas</div>
          <div className="font-display text-xl font-bold tabular-nums">{formatBRL(totals.current, privacyMode)}</div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
            {totals.pct.toFixed(1)}% de {formatBRL(totals.target, privacyMode)}
          </div>
        </div>
        <div className="viora-card p-4 space-y-1">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Aporte Mensal Planejado</div>
          <div className="font-display text-xl font-bold tabular-nums">{formatBRL(totals.monthly, privacyMode)}</div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Distribuído em {goals.length} objetivo(s)
          </div>
        </div>
        <div className="viora-card p-4 space-y-1">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Falta para Concluir Todas</div>
          <div className="font-display text-xl font-bold tabular-nums">
            {formatBRL(Math.max(0, totals.target - totals.current), privacyMode)}
          </div>
          <div className="h-1.5 rounded-full overflow-hidden mt-2" style={{ backgroundColor: 'var(--bg-muted)' }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.min(100, totals.pct)}%`, backgroundColor: 'var(--accent-primary)' }}
            />
          </div>
        </div>
      </div>

      {/* New Goal Form */}
      {showNewForm && (
        <form onSubmit={handleCreateGoal} className="viora-card p-5 space-y-4 animate-fade-up">
          <h3 className="text-sm font-semibold">Cadastrar nova meta financeira</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              value={gName}
              onChange={(e) => setGName(e.target.value)}
              placeholder="Nome do sonho (ex: Viagem, Carro, Reserva)"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              required
              type="text"
              value={gTarget}
              onChange={(e) => setGTarget(e.target.value)}
              placeholder="Valor necessário (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <input
              type="text"
              value={gCurrent}
              disabled={Boolean(gLinkedId)}
              onChange={(e) => setGCurrent(e.target.value)}
              placeholder={gLinkedId ? 'Sincronizado com investimento' : 'Já acumulado (R$)'}
              className="viora-input px-3 py-2 text-xs tabular-nums disabled:opacity-70"
              title={gLinkedId ? 'Valor sincronizado automaticamente com o investimento vinculado' : undefined}
            />
            <VioraDatePicker
              clearable={false}
              value={gDeadline}
              onChange={setGDeadline}
              placeholder="Prazo da meta"
            />
            <input
              type="text"
              value={gMonthly}
              onChange={(e) => setGMonthly(e.target.value)}
              placeholder="Aporte mensal (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <input
              type="text"
              value={gReturn}
              onChange={(e) => setGReturn(e.target.value)}
              placeholder="Rendimento anual (% a.a.)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <VioraSelect
              value={gLinkedId}
              onChange={(invId) => {
                setGLinkedId(invId);
                const found = investments.find((a) => a.id === invId);
                if (found) {
                  const bal = Math.round(found.quantity * found.currentPrice * 100) / 100;
                  setGCurrent(String(bal.toFixed(2)).replace('.', ','));
                }
              }}
              placeholder="Investimento vinculado (opcional)"
              options={[
                { value: '', label: 'Sem vínculo (manual)' },
                ...investments.map((inv) => {
                  const bal = inv.quantity * inv.currentPrice;
                  return {
                    value: inv.id,
                    label: `${inv.ticker}${inv.broker ? ` · ${inv.broker}` : ''} (${formatBRL(bal, privacyMode)})`,
                    colorDot: '#8b5cf6',
                  };
                }),
              ]}
            />
            <VioraSelect
              value={gPriority}
              onChange={(v) => setGPriority(v as 'alta' | 'media' | 'baixa')}
              options={[
                { value: 'alta', label: 'Prioridade Alta', colorDot: '#fb7185' },
                { value: 'media', label: 'Prioridade Média', colorDot: '#fbbf24' },
                { value: 'baixa', label: 'Prioridade Baixa', colorDot: '#a78bfa' },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Cor:</span>
              {GOAL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setGColor(c)}
                  className="w-5 h-5 rounded-full cursor-pointer transition-transform"
                  style={{
                    backgroundColor: c,
                    transform: gColor === c ? 'scale(1.25)' : 'scale(1)',
                    boxShadow: gColor === c ? '0 0 0 2px var(--text-primary)' : 'none',
                  }}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowNewForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Criar meta
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Goals Cards Grid */}
      {goals.length === 0 ? (
        <div className="viora-card p-10 text-center space-y-2">
          <Target size={28} className="mx-auto" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-semibold">Nenhuma meta cadastrada ainda</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Clique em <strong>Nova Meta / Sonho</strong> para planejar seus objetivos financeiros.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {goals.map((goal) => {
            const pct = Math.min(100, (goal.currentAmount / goal.targetAmount) * 100);
            const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
            const monthsLeft = monthsBetween(getTodayISO(), goal.deadline);
            const neededPerMonth = remaining / monthsLeft;
            const estMonths = simulateMonthsToTarget(
              goal.currentAmount,
              goal.targetAmount,
              goal.monthlyContribution,
              goal.expectedAnnualReturn
            );
            const isSelected = activeGoal?.id === goal.id;

            return (
              <div
                key={goal.id}
                onClick={() => {
                  setSelectedGoalId(goal.id);
                  setSimAnnualRate(goal.expectedAnnualReturn);
                  setSimExtraMonthly(0);
                }}
                className="viora-card p-5 space-y-4 cursor-pointer transition-all"
                style={{
                  borderColor: isSelected ? 'var(--accent-primary)' : undefined,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: goal.color }} />
                      <h3 className="text-sm font-semibold truncate">{goal.name}</h3>
                    </div>
                    {goal.linkedInvestment && (
                      <p className="text-[11px] mt-0.5 truncate flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        <Link2 size={11} style={{ color: 'var(--accent-secondary)' }} className="shrink-0" />
                        <span className="truncate">{goal.linkedInvestment}</span>
                        {goal.linkedInvestmentId && (
                          <span
                            className="px-1.5 py-0.2 rounded text-[9.5px] font-semibold shrink-0"
                            style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                          >
                            Auto
                          </span>
                        )}
                      </p>
                    )}
                    {investments.length > 0 && (
                      <div
                        className="mt-1.5 max-w-[240px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <VioraSelect
                          compact
                          value={goal.linkedInvestmentId ?? ''}
                          onChange={(invId) => {
                            const inv = investments.find((a) => a.id === invId);
                            updateGoal({
                              ...goal,
                              linkedInvestmentId: inv?.id,
                              linkedInvestment: inv
                                ? inv.broker
                                  ? `${inv.ticker} (${inv.broker})`
                                  : inv.ticker
                                : undefined,
                            });
                          }}
                          options={[
                            { value: '', label: 'Sem vínculo (manual)' },
                            ...investments.map((inv) => ({
                              value: inv.id,
                              label: `${inv.ticker}${inv.broker ? ` · ${inv.broker}` : ''}`,
                              colorDot: '#8b5cf6',
                            })),
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase"
                      style={{
                        backgroundColor:
                          goal.priority === 'alta'
                            ? 'var(--expense-soft)'
                            : goal.priority === 'media'
                            ? 'var(--warning-soft)'
                            : 'var(--accent-soft)',
                        color:
                          goal.priority === 'alta'
                            ? 'var(--expense)'
                            : goal.priority === 'media'
                            ? 'var(--warning)'
                            : 'var(--accent-secondary)',
                      }}
                    >
                      {goal.priority}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditGoal(goal);
                      }}
                      className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--accent-secondary)' }}
                      title="Editar meta"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteGoal(goal.id);
                      }}
                      className="p-1 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title="Excluir meta"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Progress */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between tabular-nums">
                    <span className="font-display text-lg font-bold">
                      {formatBRL(goal.currentAmount, privacyMode)}
                    </span>
                    <span className="text-xs font-semibold" style={{ color: goal.color }}>
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: goal.color }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>Meta: {formatBRL(goal.targetAmount, privacyMode)}</span>
                    <span className="flex items-center gap-1">
                      <Calendar size={10} /> {formatDateBR(goal.deadline)}
                    </span>
                  </div>
                </div>

                {/* Computed Insights */}
                <div
                  className="p-3 rounded-xl text-[11px] space-y-1 tabular-nums"
                  style={{ backgroundColor: 'var(--bg-muted)' }}
                >
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>Necessário p/ prazo:</span>
                    <span className="font-semibold">{formatBRL(neededPerMonth, privacyMode)}/mês</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>Previsão atual ({goal.expectedAnnualReturn}% a.a.):</span>
                    <span className="font-semibold" style={{ color: 'var(--accent-secondary)' }}>
                      {estMonths === 0 ? 'Concluída!' : estMonths ? `${estMonths} meses` : 'Ajustar aporte'}
                    </span>
                  </div>
                </div>

                {/* Inline Contribution / Interest Entry */}
                {entryGoalId === goal.id ? (
                  <div
                    className="space-y-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={entryContribution}
                        onChange={(e) => setEntryContribution(e.target.value)}
                        placeholder="Aporte (R$)"
                        className="viora-input px-2.5 py-1.5 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={entryInterest}
                        onChange={(e) => setEntryInterest(e.target.value)}
                        placeholder="Juros / Var. (R$)"
                        className="viora-input px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEntryGoalId(null)}
                        className="text-[11px] px-2 py-1 cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddEntry(goal.id)}
                        className="text-[11px] px-3 py-1 rounded-lg font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEntryGoalId(goal.id);
                    }}
                    className="w-full py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    + Registrar aporte / rendimento
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Scenario Simulator */}
      {activeGoal && (
        <div className="viora-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles size={16} style={{ color: 'var(--accent-secondary)' }} />
              <div>
                <h3 className="text-sm font-semibold">Simulador de Cenários — {activeGoal.name}</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Ajuste o aporte extra e o rendimento anual para visualizar quando alcançará seu objetivo.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Aporte extra:</span>
                <input
                  type="range"
                  min={0}
                  max={2000}
                  step={50}
                  value={simExtraMonthly}
                  onChange={(e) => setSimExtraMonthly(Number(e.target.value))}
                  className="w-24 accent-violet-500"
                />
                <span className="font-semibold tabular-nums">+{formatBRL(simExtraMonthly, privacyMode)}</span>
              </label>

              <label className="flex items-center gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Taxa anual:</span>
                <input
                  type="range"
                  min={4}
                  max={18}
                  step={0.5}
                  value={simAnnualRate ?? activeGoal.expectedAnnualReturn}
                  onChange={(e) => setSimAnnualRate(Number(e.target.value))}
                  className="w-24 accent-violet-500"
                />
                <span className="font-semibold tabular-nums">
                  {(simAnnualRate ?? activeGoal.expectedAnnualReturn).toFixed(1)}%
                </span>
              </label>
            </div>
          </div>

          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={simulationData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="simGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="mes" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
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
                <Area type="monotone" dataKey="Otimista" stroke="#34d399" strokeWidth={1.8} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
                <Area type="monotone" dataKey="Seu Plano" stroke="#8b5cf6" strokeWidth={2.2} fill="url(#simGrad)" isAnimationActive={false} />
                <Area type="monotone" dataKey="Conservador" stroke="#94a3b8" strokeWidth={1.5} fill="none" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <TrendingUp size={13} style={{ color: 'var(--income)' }} />
            <span>
              Com aporte de{' '}
              <strong>{formatBRL(activeGoal.monthlyContribution + simExtraMonthly, privacyMode)}/mês</strong> a{' '}
              <strong>{(simAnnualRate ?? activeGoal.expectedAnnualReturn).toFixed(1)}% a.a.</strong>, previsão de conclusão:{' '}
              <strong style={{ color: 'var(--accent-secondary)' }}>
                {(() => {
                  const m = simulateMonthsToTarget(
                    activeGoal.currentAmount,
                    activeGoal.targetAmount,
                    activeGoal.monthlyContribution + simExtraMonthly,
                    simAnnualRate ?? activeGoal.expectedAnnualReturn
                  );
                  return m === 0 ? 'Já alcançada!' : m ? `${m} meses` : 'Mais de 30 anos';
                })()}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Edit Goal Modal (Portal-rendered for always-centered viewport positioning) */}
      {editingGoal &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs"
            onClick={() => setEditingGoal(null)}
          >
            <form
              onSubmit={handleSaveEditGoal}
              className="w-full max-w-lg max-h-[92dvh] overflow-y-auto viora-card p-4 sm:p-6 space-y-4 animate-fade-up"
              style={{ boxShadow: 'var(--shadow-modal)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">Editar Meta</h3>
                <button
                  type="button"
                  onClick={() => setEditingGoal(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Nome da meta / sonho
                  </label>
                  <input
                    required
                    type="text"
                    value={eName}
                    onChange={(e) => setEName(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Valor necessário (R$)
                  </label>
                  <input
                    required
                    type="text"
                    value={eTarget}
                    onChange={(e) => setETarget(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Já acumulado (R$)
                  </label>
                  <input
                    type="text"
                    value={eCurrent}
                    disabled={Boolean(eLinkedId)}
                    onChange={(e) => setECurrent(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums disabled:opacity-70"
                    title={eLinkedId ? 'Sincronizado automaticamente com o investimento vinculado' : undefined}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Prazo da meta
                  </label>
                  <VioraDatePicker value={eDeadline} onChange={setEDeadline} clearable={false} />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Prioridade
                  </label>
                  <VioraSelect
                    value={ePriority}
                    onChange={(v) => setEPriority(v as 'alta' | 'media' | 'baixa')}
                    options={[
                      { value: 'alta', label: 'Prioridade Alta', colorDot: '#f87171' },
                      { value: 'media', label: 'Prioridade Média', colorDot: '#f59e0b' },
                      { value: 'baixa', label: 'Prioridade Baixa', colorDot: '#a78bfa' },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Aporte mensal (R$)
                  </label>
                  <input
                    type="text"
                    value={eMonthly}
                    onChange={(e) => setEMonthly(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Rendimento anual (% a.a.)
                  </label>
                  <input
                    type="text"
                    value={eReturn}
                    onChange={(e) => setEReturn(e.target.value)}
                    className="viora-input w-full px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Investimento vinculado (atualiza automaticamente)
                  </label>
                  <VioraSelect
                    value={eLinkedId}
                    onChange={(invId) => {
                      setELinkedId(invId);
                      const found = investments.find((a) => a.id === invId);
                      if (found) {
                        const bal = Math.round(found.quantity * found.currentPrice * 100) / 100;
                        setECurrent(String(bal.toFixed(2)).replace('.', ','));
                      }
                    }}
                    options={[
                      { value: '', label: 'Sem vínculo (manual)' },
                      ...investments.map((inv) => ({
                        value: inv.id,
                        label: `${inv.ticker}${inv.broker ? ` · ${inv.broker}` : ''} (${formatBRL(
                          inv.quantity * inv.currentPrice,
                          privacyMode
                        )})`,
                        colorDot: '#8b5cf6',
                      })),
                    ]}
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Cor:</span>
                  {GOAL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setEColor(c)}
                      className="w-5 h-5 rounded-full cursor-pointer transition-transform"
                      style={{
                        backgroundColor: c,
                        transform: eColor === c ? 'scale(1.18)' : 'scale(1)',
                        boxShadow: eColor === c ? '0 0 0 2px var(--bg-card), 0 0 0 3.5px var(--text-primary)' : 'none',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingGoal(null)}
                  className="px-3.5 py-2 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
