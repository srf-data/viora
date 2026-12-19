import React from 'react';
import { Calendar, Layers, Sparkles, Target, TrendingUp } from 'lucide-react';
import { NavSection } from '../types/finance';

interface ModulePlaceholderPageProps {
  section: NavSection;
}

const MODULE_INFO: Record<
  string,
  { title: string; moduleTag: string; description: string; items: string[]; icon: React.ReactNode }
> = {
  planning: {
    title: 'Controle Financeiro Pessoal',
    moduleTag: 'Módulo 2 • Baseado na aba CONTROLE FINANCEIRO PESSOAL',
    description:
      'Orçamento mensal e anual Previsto × Realizado com todas as 10 categorias e subcategorias da sua planilha Excel.',
    items: [
      'Receitas Ativas vs Passivas com evolução mensal (%)',
      'Matriz anual de despesas por categoria e subcategoria',
      'Limites de gastos configuráveis e % da renda comprometida',
      'Benchmarks de economia (30% e 50% da renda) e Independenciômetro Real',
    ],
    icon: <TrendingUp size={22} />,
  },
  goals: {
    title: 'Planejamento & Metas',
    moduleTag: 'Módulo 2 • Baseado na aba PLANEJAMENTO e METAS',
    description:
      'Cadastro de sonhos e objetivos com valor necessário, acumulado, investimento vinculado, aportes mensais e juros.',
    items: [
      'Acompanhamento mensal de Juros/Variação + Aportes (corrigindo erros da planilha)',
      'Previsão automática da data de conclusão e aporte mensal necessário',
      'Simulador interativo de cenários (conservador, moderado, otimista)',
      'Priorização visual e vínculo com saldo de investimentos',
    ],
    icon: <Target size={22} />,
  },
  calendar: {
    title: 'Calendário Financeiro & Mapa de Calor',
    moduleTag: 'Módulo 2 • Experiência Inteligente',
    description:
      'Visualize vencimentos, entradas previstas e intensidade dos gastos diários em um calendário interativo.',
    items: [
      'Calendário mensal com receitas, despesas e contas a vencer por dia',
      'Mapa de calor (heatmap) dos gastos diários',
      'Projeção dia a dia de fluxo de caixa futuro',
    ],
    icon: <Calendar size={22} />,
  },
  investments: {
    title: 'Investimentos & Patrimônio',
    moduleTag: 'Módulo 3 • Baseado nas 9 abas de investimentos da planilha',
    description:
      'Módulo integrado para acompanhar toda a evolução patrimonial e operações de renda fixa, variável e opções.',
    items: [
      'Consolidado Patrimonial (com e sem aportes) e alocação por classe',
      'Renda Fixa, Ações/Stocks/ETFs (com preço médio e beta), FIIs/REITs, Criptomoedas e Imobilizado',
      'Trade de Ações, Trade de Opções (montagem/desmontagem) e Calculadora de Custos Operacionais',
    ],
    icon: <Layers size={22} />,
  },
};

export const ModulePlaceholderPage: React.FC<ModulePlaceholderPageProps> = ({ section }) => {
  const info = MODULE_INFO[section] ?? MODULE_INFO.planning;

  return (
    <div className="max-w-3xl mx-auto py-8 animate-fade-up">
      <div className="viora-card p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              {info.icon}
            </div>
            <div>
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
              >
                <Sparkles size={11} /> {info.moduleTag}
              </span>
              <h2 className="font-display text-2xl font-bold mt-1.5">{info.title}</h2>
            </div>
          </div>
        </div>

        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {info.description}
        </p>

        <div
          className="p-5 rounded-2xl border space-y-2.5"
          style={{ backgroundColor: 'var(--bg-card-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Pronto para implementação na próxima etapa
          </p>
          <ul className="space-y-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {info.items.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1 w-1.5 h-1.5 rounded-full shrink-0 bg-violet-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
