import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, ChevronDown, ChevronRight, CreditCard, History, Landmark, Plus, Trash2 } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFinance } from '../store/financeStore';
import { BankBrandBadge, BankCardVisual, BANK_THEMES } from '../components/BankCardVisual';
import { OpenFinanceModal } from '../components/OpenFinanceModal';
import { VioraSelect } from '../components/ui/VioraSelect';
import { BankInstitution, CardBrand } from '../types/finance';
import { computeCardDueDateISO, formatBRL, formatShortDateBR, getActiveInvoiceDueDateISO } from '../utils/formatters';

const INSTITUTIONS: BankInstitution[] = [
  'itau',
  'nubank',
  'btg',
  'santander',
  'bradesco',
  'bb',
  'caixa',
  'inter',
  'c6',
  'outro',
];

export const CardsAccountsPage: React.FC = () => {
  const {
    accounts,
    cards,
    transactions,
    privacyMode,
    addAccount,
    deleteAccount,
    addCard,
    deleteCard,
    getAccountBalance,
    getCardCurrentInvoice,
    getCardNextInvoices,
    payCardInvoice,
    pluggyConfig,
    selectedCardId,
    setSelectedCardId,
  } = useFinance();

  const [showCardForm, setShowCardForm] = useState(false);
  const [showAccForm, setShowAccForm] = useState(false);
  const [openFinanceOpen, setOpenFinanceOpen] = useState(false);
  const [invoiceView, setInvoiceView] = useState<'upcoming' | 'past'>('upcoming');
  const [expandedPastYM, setExpandedPastYM] = useState<string | null>(null);

  // Card form
  const [cName, setCName] = useState('');
  const [cInst, setCInst] = useState<BankInstitution>('nubank');
  const [cBrand, setCBrand] = useState<CardBrand>('mastercard');
  const [cLimit, setCLimit] = useState('10000');
  const [cClosing, setCClosing] = useState('20');
  const [cDue, setCDue] = useState('27');
  const [cLast4, setCLast4] = useState('');
  const [cAccId, setCAccId] = useState(accounts[0]?.id ?? '');

  // Account form
  const [aName, setAName] = useState('');
  const [aInst, setAInst] = useState<BankInstitution>('itau');
  const [aType, setAType] = useState<'checking' | 'savings' | 'wallet' | 'investment'>('checking');
  const [aBalance, setABalance] = useState('0');

  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? cards[0] ?? null,
    [cards, selectedCardId]
  );

  const invoiceProjection = useMemo(
    () => (activeCard ? getCardNextInvoices(activeCard.id) : []),
    [activeCard, transactions]
  );

  // Previous 6 closed/paid billing cycles + current cycle if already paid early
  const pastInvoices = useMemo(() => {
    if (!activeCard) return [];
    const monthsPt = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const todayISO = new Date().toISOString().slice(0, 10);
    const baseDueISO = getActiveInvoiceDueDateISO(todayISO, activeCard.dueDay);
    const [baseY, baseM] = baseDueISO.split('-').map(Number);

    const cycles: Array<{
      ym: string;
      monthLabel: string;
      total: number;
      allPaid: boolean;
      items: Array<{ id: string; description: string; date: string; amount: number; status: 'completed' | 'pending' }>;
    }> = [];

    for (let i = 0; i <= 6; i++) {
      const target = new Date(baseY, baseM - 1 - i, 1);
      const targetYM = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
      const label = `${monthsPt[target.getMonth()]}/${String(target.getFullYear()).slice(2)}`;

      const items: Array<{ id: string; description: string; date: string; amount: number; status: 'completed' | 'pending' }> = [];
      for (const t of transactions) {
        if (t.type !== 'expense') continue;
        const txDueYM = computeCardDueDateISO(t.date, activeCard.closingDay, activeCard.dueDay).slice(0, 7);
        if (txDueYM !== targetYM) continue;

        if (t.paymentSplits && t.paymentSplits.length > 0) {
          for (const sp of t.paymentSplits) {
            if (sp.method === 'credit' && sp.cardId === activeCard.id) {
              const st = sp.status ?? t.status;
              if (i === 0 && st !== 'completed') continue;
              items.push({
                id: `${t.id}_sp`,
                description: `${t.description} (Misto)`,
                date: t.date,
                amount: sp.amount,
                status: st,
              });
            }
          }
          continue;
        }

        if (t.cardId !== activeCard.id) continue;
        if (t.paymentMethod === 'debit' && activeCard.kind !== 'credit') continue;
        // For the current cycle (i === 0), only list it in Past/Paid Invoices if already paid
        if (i === 0 && t.status !== 'completed') continue;
        items.push({
          id: t.id,
          description: t.description,
          date: t.date,
          amount: t.amount,
          status: t.status,
        });
      }

      // Skip current cycle (i === 0) if nothing has been paid in it yet
      if (i === 0 && items.length === 0) continue;

      const total = Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100;
      const allPaid = items.every((it) => it.status === 'completed');
      cycles.push({
        ym: targetYM,
        monthLabel: label,
        total,
        allPaid,
        items: items.sort((a, b) => b.date.localeCompare(a.date)),
      });
    }

    return cycles;
  }, [activeCard, transactions]);

  const activeCardInstallments = useMemo(() => {
    if (!activeCard) return [];
    return transactions.filter((t) => t.cardId === activeCard.id && t.installment);
  }, [activeCard, transactions]);

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    addCard({
      name: cName.trim(),
      institution: cInst,
      kind: 'credit',
      brand: cBrand,
      limit: parseFloat(cLimit.replace(',', '.')) || 5000,
      closingDay: Math.min(31, Math.max(1, parseInt(cClosing, 10) || 20)),
      dueDay: Math.min(31, Math.max(1, parseInt(cDue, 10) || 27)),
      lastFour: cLast4.slice(0, 4) || undefined,
      linkedAccountId: cAccId || accounts[0]?.id,
    });
    setCName('');
    setCLast4('');
    setShowCardForm(false);
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim()) return;
    addAccount({
      name: aName.trim(),
      institution: aInst,
      type: aType,
      initialBalance: parseFloat(aBalance.replace(',', '.')) || 0,
      color: BANK_THEMES[aInst].accent,
    });
    setAName('');
    setABalance('0');
    setShowAccForm(false);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Bancos, Contas e Cartões</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Gerencie múltiplas instituições, faturas, limites disponíveis e projeção de parcelas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOpenFinanceOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent-secondary)',
            }}
            title="Conectar e sincronizar bancos gratuitamente via Open Finance (Meu Pluggy)"
          >
            <Landmark size={14} />
            Open Finance
            {pluggyConfig?.clientId && (
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: 'var(--income)' }}
                title="Conectado via Meu Pluggy"
              />
            )}
          </button>
          <button
            onClick={() => setShowAccForm((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Building2 size={14} /> Nova Conta
          </button>
          <button
            onClick={() => setShowCardForm((v) => !v)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <Plus size={15} /> Novo Cartão
          </button>
        </div>
      </div>

      {/* Create Account Form */}
      {showAccForm && (
        <form onSubmit={handleCreateAccount} className="viora-card p-5 space-y-4 animate-fade-up">
          <h3 className="text-sm font-semibold">Adicionar conta bancária</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="Nome da conta (ex: Itaú Corrente)"
              className="viora-input px-3 py-2 text-xs"
            />
            <VioraSelect
              value={aInst}
              onChange={(v) => setAInst(v as BankInstitution)}
              options={INSTITUTIONS.map((inst) => ({
                value: inst,
                label: BANK_THEMES[inst].label,
                colorDot: BANK_THEMES[inst].accent,
              }))}
            />
            <VioraSelect
              value={aType}
              onChange={(v) => setAType(v as typeof aType)}
              options={[
                { value: 'checking', label: 'Conta Corrente' },
                { value: 'savings', label: 'Reserva / Poupança' },
                { value: 'investment', label: 'Corretora' },
                { value: 'wallet', label: 'Carteira' },
              ]}
            />
            <input
              type="text"
              value={aBalance}
              onChange={(e) => setABalance(e.target.value)}
              placeholder="Saldo inicial (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAccForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Salvar conta
            </button>
          </div>
        </form>
      )}

      {/* Create Card Form */}
      {showCardForm && (
        <form onSubmit={handleCreateCard} className="viora-card p-5 space-y-4 animate-fade-up">
          <h3 className="text-sm font-semibold">Adicionar cartão personalizado</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Nome (ex: Nubank Ultravioleta)"
              className="viora-input px-3 py-2 text-xs"
            />
            <VioraSelect
              value={cInst}
              onChange={(v) => setCInst(v as BankInstitution)}
              options={INSTITUTIONS.map((inst) => ({
                value: inst,
                label: BANK_THEMES[inst].label,
                colorDot: BANK_THEMES[inst].accent,
              }))}
            />
            <VioraSelect
              value={cBrand}
              onChange={(v) => setCBrand(v as CardBrand)}
              options={[
                { value: 'mastercard', label: 'Mastercard' },
                { value: 'visa', label: 'Visa' },
                { value: 'elo', label: 'Elo' },
                { value: 'amex', label: 'American Express' },
              ]}
            />
            <input
              type="text"
              value={cLimit}
              onChange={(e) => setCLimit(e.target.value)}
              placeholder="Limite (R$)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <input
              type="number"
              min={1}
              max={31}
              value={cClosing}
              onChange={(e) => setCClosing(e.target.value)}
              placeholder="Dia de fechamento"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={1}
              max={31}
              value={cDue}
              onChange={(e) => setCDue(e.target.value)}
              placeholder="Dia de vencimento"
              className="viora-input px-3 py-2 text-xs"
            />
            <input
              type="text"
              maxLength={4}
              value={cLast4}
              onChange={(e) => setCLast4(e.target.value.replace(/\D/g, ''))}
              placeholder="4 últimos dígitos (opcional)"
              className="viora-input px-3 py-2 text-xs tabular-nums"
            />
            <VioraSelect
              value={cAccId}
              onChange={setCAccId}
              options={accounts.map((a) => ({ value: a.id, label: `Conta: ${a.name}` }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCardForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Criar cartão
            </button>
          </div>
        </form>
      )}

      {/* Cards Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <CreditCard size={15} style={{ color: 'var(--accent-secondary)' }} /> Meus Cartões ({cards.length})
        </h3>

        {cards.length === 0 ? (
          <div className="viora-card p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            Nenhum cartão cadastrado ainda. Clique em <strong>Novo Cartão</strong> para adicionar Itaú, Nubank, BTG, Inter, C6 e outros.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => {
              const currentInv = getCardCurrentInvoice(card.id);
              const available = Math.max(0, card.limit - currentInv);
              const pctUsed = card.limit > 0 ? Math.min(100, (currentInv / card.limit) * 100) : 0;
              return (
                <div key={card.id} className="viora-card p-4 space-y-3">
                  <BankCardVisual
                    card={card}
                    displayLabel="Fatura Atual"
                    displayAmount={currentInv}
                    subtitle={`Fecha dia ${card.closingDay} • Vence dia ${card.dueDay}`}
                    privacyMode={privacyMode}
                    selected={activeCard?.id === card.id}
                    onClick={() => setSelectedCardId(card.id)}
                  />

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] tabular-nums">
                      <span style={{ color: 'var(--text-muted)' }}>Limite disponível</span>
                      <span className="font-semibold">{formatBRL(available, privacyMode)}</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-muted)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pctUsed}%`,
                          backgroundColor: pctUsed > 80 ? 'var(--expense)' : 'var(--accent-primary)',
                        }}
                      />
                    </div>
                    <div className="flex justify-between items-center pt-1 gap-2">
                      <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        Limite total: {formatBRL(card.limit, privacyMode)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {currentInv > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const todayISO = new Date().toISOString().slice(0, 10);
                              const dueDate = getActiveInvoiceDueDateISO(todayISO, card.dueDay);
                              const currentDueYM = dueDate.slice(0, 7);
                              const txIds = transactions
                                .filter((t) => {
                                  if (t.cardId !== card.id || t.type !== 'expense' || t.status !== 'pending') return false;
                                  const txDueYM = computeCardDueDateISO(t.date, card.closingDay, card.dueDay).slice(0, 7);
                                  return txDueYM === currentDueYM;
                                })
                                .map((t) => t.id);

                              payCardInvoice({
                                cardId: card.id,
                                cardName: card.name,
                                dueDate,
                                amount: currentInv,
                                linkedAccountId: card.linkedAccountId,
                                txIds,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                            style={{
                              backgroundColor: 'var(--income-soft)',
                              color: 'var(--income)',
                            }}
                            title="Pagar fatura atual e marcar todos os lançamentos dela como Pago"
                          >
                            <CheckCircle2 size={12} /> Pagar fatura
                          </button>
                        ) : (
                          <span
                            className="text-[10px] font-medium px-2 py-0.5 rounded-md"
                            style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-muted)' }}
                          >
                            Em dia
                          </span>
                        )}
                        <button
                          onClick={() => deleteCard(card.id)}
                          className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="Remover cartão"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Card Invoice Projection & Installments */}
      {activeCard && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="viora-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  {invoiceView === 'upcoming'
                    ? `Projeção das Próximas Faturas — ${activeCard.name}`
                    : `Faturas Anteriores — ${activeCard.name}`}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {invoiceView === 'upcoming'
                    ? 'Inclui compras parceladas já lançadas neste cartão'
                    : 'Últimas 6 faturas fechadas — clique para ver os lançamentos'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInvoiceView((v) => (v === 'upcoming' ? 'past' : 'upcoming'));
                  setExpandedPastYM(null);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors shrink-0"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-secondary)',
                }}
              >
                <History size={12} />
                {invoiceView === 'upcoming' ? 'Ver Faturas Anteriores' : 'Ver Próximas Faturas'}
              </button>
            </div>

            {invoiceView === 'upcoming' ? (
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={invoiceProjection}>
                    <XAxis dataKey="monthLabel" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v: number) => formatBRL(v, privacyMode)}
                      contentStyle={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="amount" name="Fatura estimada" fill="#8b5cf6" radius={[8, 8, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {pastInvoices.every((c) => c.items.length === 0) ? (
                  <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                    Nenhuma fatura anterior registrada para este cartão nos últimos 6 meses.
                  </p>
                ) : (
                  pastInvoices.map((cycle) => {
                    const isOpen = expandedPastYM === cycle.ym;
                    return (
                      <div
                        key={cycle.ym}
                        className="rounded-xl border overflow-hidden"
                        style={{
                          backgroundColor: 'var(--bg-card-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedPastYM(isOpen ? null : cycle.ym)}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)]/40 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isOpen ? (
                              <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
                            ) : (
                              <ChevronRight size={13} style={{ color: 'var(--text-muted)' }} />
                            )}
                            <span className="font-semibold">{cycle.monthLabel}</span>
                            <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                              ({cycle.items.length} {cycle.items.length === 1 ? 'item' : 'itens'})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                              style={{
                                backgroundColor:
                                  cycle.items.length === 0
                                    ? 'var(--bg-muted)'
                                    : cycle.allPaid
                                    ? 'var(--income-soft)'
                                    : 'var(--warning-soft)',
                                color:
                                  cycle.items.length === 0
                                    ? 'var(--text-muted)'
                                    : cycle.allPaid
                                    ? 'var(--income)'
                                    : 'var(--warning)',
                              }}
                            >
                              {cycle.items.length === 0 ? 'Sem gastos' : cycle.allPaid ? 'Paga' : 'Pendente'}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatBRL(cycle.total, privacyMode)}
                            </span>
                          </div>
                        </button>
                        {isOpen && cycle.items.length > 0 && (
                          <div
                            className="px-3 pb-2.5 pt-1.5 border-t space-y-1 text-[11px]"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
                          >
                            {cycle.items.map((it) => (
                              <div key={it.id} className="flex items-center justify-between gap-2 py-1">
                                <div className="min-w-0">
                                  <span className="truncate block">{it.description}</span>
                                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                    {formatShortDateBR(it.date)}
                                  </span>
                                </div>
                                <span className="font-medium tabular-nums shrink-0">
                                  {formatBRL(it.amount, privacyMode)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="viora-card p-5 space-y-3">
            <h3 className="text-sm font-semibold">Compras Parceladas — {activeCard.name}</h3>
            {activeCardInstallments.length === 0 ? (
              <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
                Nenhuma compra parcelada ativa neste cartão.
              </p>
            ) : (
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {activeCardInstallments.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-3 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                      <div className="font-medium">{tx.description}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Parcela {tx.installment?.current} de {tx.installment?.total}
                      </div>
                    </div>
                    <span className="font-semibold tabular-nums">{formatBRL(tx.amount, privacyMode)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bank Accounts Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Building2 size={15} style={{ color: 'var(--accent-secondary)' }} /> Contas Bancárias ({accounts.length})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => (
            <div key={acc.id} className="viora-card p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <BankBrandBadge institution={acc.institution} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate" title={acc.name}>
                    {acc.name}
                  </div>
                  <div className="text-[11px] flex items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    <span className="truncate">{BANK_THEMES[acc.institution].label}</span>
                    {acc.pluggyId && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold shrink-0"
                        style={{ backgroundColor: 'var(--income-soft)', color: 'var(--income)' }}
                      >
                        Open Finance
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display text-sm font-bold tabular-nums">
                  {formatBRL(getAccountBalance(acc.id), privacyMode)}
                </div>
                {accounts.length > 1 && (
                  <button
                    onClick={() => deleteAccount(acc.id)}
                    className="text-[10px] mt-1 hover:underline cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Remover
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <OpenFinanceModal open={openFinanceOpen} onClose={() => setOpenFinanceOpen(false)} />
    </div>
  );
};
