import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

// In-memory sliding window rate limit per IP/user (protects Gemini quota in serverless warm instances)
const rateBucket = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxReqPerMin: number): boolean {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxReqPerMin) return false;
  entry.count += 1;
  return true;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY not configured on server' });
  }

  // Verify Supabase JWT when provided (authenticated users get 25 req/min; demo/unauth limited to 5 req/min per IP)
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const clientIp = String(req.headers['x-forwarded-for'] || 'anon').split(',')[0].trim();
  let rateKey = `ip:${clientIp}`;
  let limit = 5;

  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

  if (token && supabaseUrl && supabaseAnonKey) {
    const sb = createClient(supabaseUrl, supabaseAnonKey);
    const { data } = await sb.auth.getUser(token);
    if (data?.user) {
      rateKey = `usr:${data.user.id}`;
      limit = 25;
    }
  }

  if (!checkRateLimit(rateKey, limit)) {
    return res.status(429).json({ error: 'Limite de requisições atingido. Aguarde 1 minuto.' });
  }

  const { action = 'parse', text, todayISO, categories = [], cards = [], defaultCardId = '', descriptions = [], summary } = req.body || {};

  // MODE C: On-demand personalized financial insights powered by Gemini
  if (action === 'insights') {
    if (!summary || typeof summary !== 'object') {
      return res.status(400).json({ error: 'Resumo financeiro ausente.' });
    }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Você é um consultor financeiro pessoal brasileiro (moeda BRL) do app Viora.
Analise os dados financeiros agregados abaixo e gere EXATAMENTE 3 insights curtos, práticos, diretos e acionáveis em português brasileiro.
Identifique desvios de orçamento, oportunidades reais de economia ou pontos positivos.
Use tone: "warn" (alerta/desvio), "good" (elogio/meta atingida) ou "info" (oportunidade/dica).

Resumo financeiro: ${JSON.stringify(summary).slice(0, 2500)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: 'Título curto (máx 45 caracteres)' },
                detail: { type: Type.STRING, description: 'Recomendação prática em 1-2 frases' },
                tone: { type: Type.STRING, description: 'good, warn ou info' },
              },
              required: ['title', 'detail', 'tone'],
            },
          },
        },
      });
      const parsed = JSON.parse(response.text || '[]');
      return res.status(200).json({ insights: Array.isArray(parsed) ? parsed.slice(0, 3) : [] });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao gerar insights com Gemini IA.', detail: err?.message });
    }
  }

  // MODE B: Batch AI categorization for imported CSV/OFX/Excel bank statements (preserves exact file amounts/dates)
  if (action === 'categorize_batch') {
    if (!Array.isArray(descriptions) || descriptions.length === 0 || descriptions.length > 100) {
      return res.status(400).json({ error: 'Lista de descrições inválida (1 a 100 itens).' });
    }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const catList = Array.isArray(categories)
        ? categories.map((c: any) => `${c.id}: ${c.name} (${c.type})`).join(', ')
        : '';
      const numbered = descriptions.map((d: any, i: number) => `${i}: [${d.type}] ${String(d.description).slice(0, 120)}`).join('\n');

      const prompt = `Classifique cada lançamento de extrato bancário brasileiro abaixo no categoryId exato mais adequado da lista.
Categorias disponíveis: ${catList}.
Retorne um array JSON com { index, categoryId } para cada linha.

Lançamentos:
${numbered}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                categoryId: { type: Type.STRING },
              },
              required: ['index', 'categoryId'],
            },
          },
        },
      });
      const parsed = JSON.parse(response.text || '[]');
      return res.status(200).json({ mappings: Array.isArray(parsed) ? parsed : [] });
    } catch (err: any) {
      return res.status(500).json({ error: 'Erro ao categorizar extrato com IA.', detail: err?.message });
    }
  }

  if (typeof text !== 'string' || text.trim().length < 2 || text.length > 600) {
    return res.status(400).json({ error: 'Texto inválido (máximo 600 caracteres).' });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });

    const catList = Array.isArray(categories)
      ? categories.map((c: any) => `${c.id}: ${c.name} (${c.type})`).join(', ')
      : '';
    const cardList = Array.isArray(cards)
      ? cards.map((c: any) => `${c.id}: ${c.name} (${c.institution})`).join(', ')
      : '';

    const prompt = `Você é o motor financeiro especialista do app Viora (Brasil, moeda BRL).
Extraia TODAS as movimentações financeiras independentes da frase abaixo com precisão contábil.

REGRAS OBRIGATÓRIAS:
1. NUNCA duplique subtotais! Se o usuário informar um gasto total em um local e detalhar itens dentro dele (ex: "gastei 100 em supermercado, desses 100, 10 foi em pão e o resto não lembro"), crie APENAS UM lançamento ("Supermercado", valor 100, categoria cat_alimentacao) e coloque o detalhamento no campo "notes" (ex: "R$ 10,00 de pão").
2. Separe movimentações distintas mesmo quando separadas por vírgula, ponto final ou "e" (ex: "...não lembro. e gastei 20 reais de taxi" -> cria segundo lançamento "Táxi", valor 20, categoria cat_transporte). ATENÇÃO: vírgula entre dígitos (ex: "45,90", "12,50", "1.250,75") é SEMPRE separador decimal de centavos em reais — NUNCA divida um valor com vírgula em duas movimentações!
3. Escolha SEMPRE o categoryId exato da lista abaixo (ex: mercado/supermercado/pão/restaurante = cat_alimentacao, uber/táxi/gasolina = cat_transporte, aluguel/luz/internet = cat_moradia).
4. Data padrão: ${todayISO || new Date().toISOString().slice(0, 10)}. Interprete "hoje", "ontem", "anteontem", "dia X" corretamente.
5. Para despesas ("expense"): se o usuário NÃO citar explicitamente outra forma de pagamento (como pix, débito, dinheiro ou boleto), use paymentMethod "credit"${defaultCardId ? ` e cardId "${defaultCardId}" (cartão mais usado pelo usuário)` : ''}. Se o usuário citar "débito" (ex: "no débito do nubank" ou "débito"), use paymentMethod "debit" e mantenha o cardId do cartão citado (se houver). Para receitas ("income"), use "pix" ou "transfer" e cardId "".
6. Se o usuário disser que pagou a fatura (ou parte da fatura / adiantou fatura) de um cartão (ex: "paguei 500 da fatura do nubank", "paguei a fatura do itaú"), use type "invoice_payment", cardId do cartão citado (ou "${defaultCardId}" se não citou) e paymentMethod "pix" (ou a forma citada).

Categorias disponíveis: ${catList}.
Cartões disponíveis (se o usuário citar um cartão/banco específico use o cardId dele; caso contrário, em despesas no crédito use "${defaultCardId}"): ${cardList}.

Frase do usuário: "${text.trim()}"`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              description: { type: Type.STRING, description: 'Descrição curta e limpa da movimentação em português' },
              amount: { type: Type.NUMBER, description: 'Valor numérico positivo em reais' },
              type: { type: Type.STRING, description: 'income, expense ou invoice_payment (pagamento de fatura de cartão)' },
              categoryId: { type: Type.STRING, description: 'ID exato da categoria mais adequada' },
              date: { type: Type.STRING, description: 'Data no formato YYYY-MM-DD' },
              paymentMethod: { type: Type.STRING, description: 'credit, debit, pix, cash, transfer ou boleto' },
              cardId: { type: Type.STRING, description: 'ID do cartão mencionado ou string vazia' },
              notes: { type: Type.STRING, description: 'Comentário/detalhamento opcional (ex: R$ 10,00 de pão)' },
              installments: { type: Type.INTEGER, description: 'Número de parcelas (1 se à vista)' },
              isRecurring: { type: Type.BOOLEAN, description: 'true se for assinatura ou despesa recorrente mensal' },
            },
            required: ['description', 'amount', 'type', 'categoryId', 'date', 'paymentMethod'],
          },
        },
      },
    });

    const parsed = JSON.parse(response.text || '[]');
    return res.status(200).json({ items: Array.isArray(parsed) ? parsed : [] });
  } catch (err: any) {
    return res.status(500).json({ error: 'Erro ao interpretar com Gemini IA.', detail: err?.message });
  }
}
