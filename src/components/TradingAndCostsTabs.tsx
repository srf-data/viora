import React, { useMemo, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { VioraDatePicker } from './ui/VioraDatePicker';
import { VioraSelect } from './ui/VioraSelect';
import { formatBRL, formatDateBR, generateId, getTodayISO } from '../utils/formatters';

/* =========================================================
   1. TRADE DE AÇÕES
   ========================================================= */
export const StockTradesTab: React.FC = () => {
  const { stockTrades, addStockTrade, deleteStockTrade, privacyMode } = useFinance();
  const [showForm, setShowForm] = useState(false);

  const [ticker, setTicker] = useState('');
  const [buyDate, setBuyDate] = useState(getTodayISO());
  const [sellDate, setSellDate] = useState(getTodayISO());
  const [qty, setQty] = useState('100');
  const [buyPrice, setBuyPrice] = useState('');
  const [buyCosts, setBuyCosts] = useState('0');
  const [sellPrice, setSellPrice] = useState('');
  const [sellCosts, setSellCosts] = useState('0');

  const computed = useMemo(() => {
    let totalResult = 0;
    let gains = 0;
    const rows = stockTrades.map((t) => {
      const totalBuy = t.quantity * t.buyPrice + t.buyCosts;
      const totalSell = t.quantity * t.sellPrice - t.sellCosts;
      const result = totalSell - totalBuy;
      const pct = totalBuy > 0 ? (result / totalBuy) * 100 : 0;
      totalResult += result;
      if (result >= 0) gains += 1;
      return { ...t, totalBuy, totalSell, result, pct };
    });
    const winRate = stockTrades.length > 0 ? (gains / stockTrades.length) * 100 : 0;
    return { rows, totalResult, winRate };
  }, [stockTrades]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim()) return;
    addStockTrade({
      ticker: ticker.trim().toUpperCase(),
      buyDate,
      sellDate,
      quantity: parseFloat(qty.replace(',', '.')) || 0,
      buyPrice: parseFloat(buyPrice.replace(',', '.')) || 0,
      buyCosts: parseFloat(buyCosts.replace(',', '.')) || 0,
      sellPrice: parseFloat(sellPrice.replace(',', '.')) || 0,
      sellCosts: parseFloat(sellCosts.replace(',', '.')) || 0,
    });
    setTicker('');
    setBuyPrice('');
    setSellPrice('');
    setShowForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Resultado Líquido: </span>
            <strong
              className="tabular-nums"
              style={{ color: computed.totalResult >= 0 ? 'var(--income)' : 'var(--expense)' }}
            >
              {formatBRL(computed.totalResult, privacyMode)}
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Taxa de Acerto: </span>
            <strong className="tabular-nums">{computed.winRate.toFixed(0)}%</strong>
          </div>
        </div>

        <button
          onClick={() => setShowForm((v) => !v)}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          <Plus size={14} /> Registrar Trade
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="viora-card p-4 space-y-3 animate-fade-up">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input required value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="Ativo (ex: PETR4)" className="viora-input px-3 py-2 text-xs uppercase" />
            <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantidade" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input required value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} placeholder="Preço compra" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input value={buyCosts} onChange={(e) => setBuyCosts(e.target.value)} placeholder="Custos compra" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <VioraDatePicker value={buyDate} onChange={setBuyDate} placeholder="Data compra" clearable={false} />
            <VioraDatePicker value={sellDate} onChange={setSellDate} placeholder="Data venda" clearable={false} />
            <input required value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} placeholder="Preço venda" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input value={sellCosts} onChange={(e) => setSellCosts(e.target.value)} placeholder="Custos venda" className="viora-input px-3 py-2 text-xs tabular-nums" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer" style={{ backgroundColor: 'var(--accent-primary)' }}>
              Salvar operação
            </button>
          </div>
        </form>
      )}

      <div className="viora-card p-4 overflow-x-auto">
        {computed.rows.length === 0 ? (
          <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
            Nenhum trade de ações registrado.
          </p>
        ) : (
          <table className="w-full text-[11.5px] min-w-[680px]">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                <th className="pb-2.5 pr-3 font-medium">Ativo</th>
                <th className="pb-2.5 px-2 font-medium">Compra</th>
                <th className="pb-2.5 px-2 font-medium">Venda</th>
                <th className="pb-2.5 px-2 text-right font-medium">Qtd</th>
                <th className="pb-2.5 px-3 text-right font-medium">Total Compra</th>
                <th className="pb-2.5 px-3 text-right font-medium">Total Venda</th>
                <th className="pb-2.5 px-3 text-right font-medium">Resultado</th>
                <th className="pb-2.5 pl-2 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody>
              {computed.rows.map((r) => (
                <tr key={r.id} className="border-b last:border-none hover:bg-[var(--bg-hover)]/40" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-2.5 pr-3 font-semibold">{r.ticker}</td>
                  <td className="py-2.5 px-2 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {formatDateBR(r.buyDate)} • {formatBRL(r.buyPrice, privacyMode)}
                  </td>
                  <td className="py-2.5 px-2 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {r.sellDate ? formatDateBR(r.sellDate) : '—'} • {formatBRL(r.sellPrice, privacyMode)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{r.quantity}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(r.totalBuy, privacyMode)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(r.totalSell, privacyMode)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold" style={{ color: r.result >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                      {r.result >= 0 ? '+' : ''}{formatBRL(r.result, privacyMode)}
                    </span>
                    <span
                      className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                      style={{
                        backgroundColor: r.result >= 0 ? 'var(--income-soft)' : 'var(--expense-soft)',
                        color: r.result >= 0 ? 'var(--income)' : 'var(--expense)',
                      }}
                    >
                      {r.result >= 0 ? 'GAIN' : 'LOSS'} {r.pct.toFixed(1)}%
                    </span>
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <button onClick={() => deleteStockTrade(r.id)} className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

/* =========================================================
   2. TRADE DE OPÇÕES
   ========================================================= */
export const OptionTradesTab: React.FC = () => {
  const { optionTrades, addOptionTrade, deleteOptionTrade, privacyMode } = useFinance();
  const [showForm, setShowForm] = useState(false);

  const [underlying, setUnderlying] = useState('');
  const [optionCode, setOptionCode] = useState('');
  const [optionType, setOptionType] = useState<'CALL' | 'PUT'>('CALL');
  const [strike, setStrike] = useState('');
  const [qty, setQty] = useState('1000');
  const [entryPrem, setEntryPrem] = useState('');
  const [entryCosts, setEntryCosts] = useState('0');
  const [exitPrem, setExitPrem] = useState('');
  const [exitCosts, setExitCosts] = useState('0');
  const [date, setDate] = useState(getTodayISO());

  const rows = useMemo(() => {
    return optionTrades.map((o) => {
      // Positive qty = bought option (pay entryPremium, receive exitPremium)
      // Negative qty = sold option (receive entryPremium, pay exitPremium)
      const grossResult = (o.exitPremium - o.entryPremium) * o.quantity;
      const netResult = grossResult - o.entryCosts - o.exitCosts;
      const baseCost = Math.abs(o.entryPremium * o.quantity) + o.entryCosts;
      const pct = baseCost > 0 ? (netResult / baseCost) * 100 : 0;
      return { ...o, netResult, pct };
    });
  }, [optionTrades]);

  const totalNet = rows.reduce((s, r) => s + r.netResult, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!underlying.trim() || !optionCode.trim()) return;
    addOptionTrade({
      underlying: underlying.trim().toUpperCase(),
      optionCode: optionCode.trim().toUpperCase(),
      optionType,
      strike: parseFloat(strike.replace(',', '.')) || 0,
      quantity: parseFloat(qty.replace(',', '.')) || 0,
      entryPremium: parseFloat(entryPrem.replace(',', '.')) || 0,
      entryCosts: parseFloat(entryCosts.replace(',', '.')) || 0,
      exitPremium: parseFloat(exitPrem.replace(',', '.')) || 0,
      exitCosts: parseFloat(exitCosts.replace(',', '.')) || 0,
      date,
    });
    setUnderlying('');
    setOptionCode('');
    setStrike('');
    setEntryPrem('');
    setExitPrem('');
    setShowForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <span style={{ color: 'var(--text-muted)' }}>Resultado Líquido em Opções: </span>
          <strong className="tabular-nums" style={{ color: totalNet >= 0 ? 'var(--income)' : 'var(--expense)' }}>
            {formatBRL(totalNet, privacyMode)}
          </strong>
        </div>

        <button
          onClick={() => setShowForm((v) => !v)}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          <Plus size={14} /> Nova Operação
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="viora-card p-4 space-y-3 animate-fade-up">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <input required value={underlying} onChange={(e) => setUnderlying(e.target.value)} placeholder="Ativo (ex: B3SA3)" className="viora-input px-3 py-2 text-xs uppercase" />
            <input required value={optionCode} onChange={(e) => setOptionCode(e.target.value)} placeholder="Opção (ex: B3SAA618)" className="viora-input px-3 py-2 text-xs uppercase" />
            <VioraSelect
              value={optionType}
              onChange={(v) => setOptionType(v as 'CALL' | 'PUT')}
              options={[
                { value: 'CALL', label: 'CALL', colorDot: '#a78bfa' },
                { value: 'PUT', label: 'PUT', colorDot: '#fbbf24' },
              ]}
            />
            <input value={strike} onChange={(e) => setStrike(e.target.value)} placeholder="Strike (R$)" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qtd (+ compra / - venda)" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input required value={entryPrem} onChange={(e) => setEntryPrem(e.target.value)} placeholder="Prêmio montagem" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input value={entryCosts} onChange={(e) => setEntryCosts(e.target.value)} placeholder="Custos montagem" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input required value={exitPrem} onChange={(e) => setExitPrem(e.target.value)} placeholder="Prêmio desmontagem" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <input value={exitCosts} onChange={(e) => setExitCosts(e.target.value)} placeholder="Custos desmontagem" className="viora-input px-3 py-2 text-xs tabular-nums" />
            <VioraDatePicker value={date} onChange={setDate} placeholder="Data" clearable={false} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer" style={{ backgroundColor: 'var(--accent-primary)' }}>
              Salvar operação
            </button>
          </div>
        </form>
      )}

      <div className="viora-card p-4 overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
            Nenhuma operação de opções registrada.
          </p>
        ) : (
          <table className="w-full text-[11.5px] min-w-[700px]">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                <th className="pb-2.5 pr-3 font-medium">Opção / Ativo</th>
                <th className="pb-2.5 px-2 font-medium">Tipo</th>
                <th className="pb-2.5 px-2 text-right font-medium">Strike</th>
                <th className="pb-2.5 px-2 text-right font-medium">Qtd</th>
                <th className="pb-2.5 px-3 text-right font-medium">Montagem</th>
                <th className="pb-2.5 px-3 text-right font-medium">Desmontagem</th>
                <th className="pb-2.5 px-3 text-right font-medium">Resultado Líquido</th>
                <th className="pb-2.5 pl-2 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-none hover:bg-[var(--bg-hover)]/40" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold">{r.optionCode}</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {r.underlying} • {formatDateBR(r.date)}
                    </div>
                  </td>
                  <td className="py-2.5 px-2">
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-semibold"
                      style={{
                        backgroundColor: r.optionType === 'CALL' ? 'var(--accent-soft)' : 'var(--warning-soft)',
                        color: r.optionType === 'CALL' ? 'var(--accent-secondary)' : 'var(--warning)',
                      }}
                    >
                      {r.optionType}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{formatBRL(r.strike, privacyMode)}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{r.quantity}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(r.entryPremium, privacyMode)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(r.exitPremium, privacyMode)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold" style={{ color: r.netResult >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                      {r.netResult >= 0 ? '+' : ''}{formatBRL(r.netResult, privacyMode)}
                    </span>
                    <span
                      className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                      style={{
                        backgroundColor: r.netResult >= 0 ? 'var(--income-soft)' : 'var(--expense-soft)',
                        color: r.netResult >= 0 ? 'var(--income)' : 'var(--expense)',
                      }}
                    >
                      {r.netResult >= 0 ? 'GAIN' : 'LOSS'}
                    </span>
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <button onClick={() => deleteOptionTrade(r.id)} className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

/* =========================================================
   3. CUSTOS DE OPERAÇÕES (Nota de Corretagem - sem #DIV/0!)
   ========================================================= */
export const OperationalCostsTab: React.FC = () => {
  const { privacyMode, operationalCosts, setOperationalCosts } = useFinance();
  const {
    liquidationFee: liquidation,
    registrationFee: registration,
    emoluments,
    iss,
    brokeragePerOp: brokerage,
    operations: ops,
  } = operationalCosts;

  const [newTicker, setNewTicker] = useState('');
  const [newQty, setNewQty] = useState('100');
  const [newPrice, setNewPrice] = useState('');

  const updateCostField = (patch: Partial<typeof operationalCosts>) => {
    setOperationalCosts({ ...operationalCosts, ...patch });
  };

  const totalFees = liquidation + registration + emoluments + iss;
  const grandVolume = ops.reduce((s, o) => s + o.quantity * o.price, 0);

  const calculatedOps = ops.map((op) => {
    const volume = op.quantity * op.price;
    const sharePct = grandVolume > 0 ? volume / grandVolume : 0;
    const proportionalCost = totalFees * sharePct;
    const totalOpCost = proportionalCost + brokerage;
    return { ...op, volume, sharePct, proportionalCost, totalOpCost };
  });

  const handleAddOp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicker.trim()) return;
    updateCostField({
      operations: [
        ...ops,
        {
          id: generateId('op'),
          ticker: newTicker.trim().toUpperCase(),
          quantity: parseFloat(newQty.replace(',', '.')) || 0,
          price: parseFloat(newPrice.replace(',', '.')) || 0,
        },
      ],
    });
    setNewTicker('');
    setNewPrice('');
  };

  return (
    <div className="space-y-4">
      <div className="viora-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Calculator size={16} strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Rateio de Custos da Nota de Corretagem</h3>
            <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Informe as taxas da nota para ratear proporcionalmente o custo real de cada ativo (substitui a aba CUSTO DE OPERAÇÕES sem erros de divisão).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Taxa de Liquidação', val: liquidation, key: 'liquidationFee' as const },
            { label: 'Taxa de Registro', val: registration, key: 'registrationFee' as const },
            { label: 'Emolumentos', val: emoluments, key: 'emoluments' as const },
            { label: 'ISS', val: iss, key: 'iss' as const },
            { label: 'Corretagem / ordem', val: brokerage, key: 'brokeragePerOp' as const },
          ].map((field) => (
            <label key={field.label} className="space-y-1">
              <span className="text-[11px] block" style={{ color: 'var(--text-muted)' }}>
                {field.label}
              </span>
              <input
                type="number"
                step="0.01"
                value={field.val}
                onChange={(e) => updateCostField({ [field.key]: parseFloat(e.target.value) || 0 })}
                className="viora-input w-full px-3 py-1.5 text-xs tabular-nums"
              />
            </label>
          ))}
        </div>

        <form onSubmit={handleAddOp} className="flex flex-wrap items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <input
            required
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value)}
            placeholder="Ticker (ex: PETR4)"
            className="viora-input px-3 py-1.5 text-xs uppercase w-40"
          />
          <input
            type="number"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            placeholder="Qtd"
            className="viora-input px-3 py-1.5 text-xs tabular-nums w-24"
          />
          <input
            required
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder="Preço unit."
            className="viora-input px-3 py-1.5 text-xs tabular-nums w-28"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            + Adicionar à nota
          </button>
        </form>
      </div>

      <div className="viora-card p-4 overflow-x-auto">
        <table className="w-full text-[11.5px] min-w-[620px]">
          <thead>
            <tr className="border-b text-left" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
              <th className="pb-2.5 pr-3 font-medium">Ativo</th>
              <th className="pb-2.5 px-2 text-right font-medium">Qtd</th>
              <th className="pb-2.5 px-2 text-right font-medium">Preço</th>
              <th className="pb-2.5 px-3 text-right font-medium">Volume</th>
              <th className="pb-2.5 px-3 text-right font-medium">% Nota</th>
              <th className="pb-2.5 px-3 text-right font-medium">Taxas Rateadas</th>
              <th className="pb-2.5 px-3 text-right font-medium">Custo Total</th>
              <th className="pb-2.5 pl-2 text-right font-medium">Ação</th>
            </tr>
          </thead>
          <tbody>
            {calculatedOps.map((op) => (
              <tr key={op.id} className="border-b last:border-none" style={{ borderColor: 'var(--border-subtle)' }}>
                <td className="py-2.5 pr-3 font-semibold">{op.ticker}</td>
                <td className="py-2.5 px-2 text-right tabular-nums">{op.quantity}</td>
                <td className="py-2.5 px-2 text-right tabular-nums">{formatBRL(op.price, privacyMode)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(op.volume, privacyMode)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{(op.sharePct * 100).toFixed(1)}%</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{formatBRL(op.proportionalCost, privacyMode)}</td>
                <td className="py-2.5 px-3 text-right font-semibold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
                  {formatBRL(op.totalOpCost, privacyMode)}
                </td>
                <td className="py-2.5 pl-2 text-right">
                  <button
                    onClick={() => updateCostField({ operations: ops.filter((x) => x.id !== op.id) })}
                    className="p-1 rounded hover:bg-[var(--bg-muted)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
