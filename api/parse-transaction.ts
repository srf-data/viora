import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

// In-memory sliding window rate limit per IP/user (protects Gemini quota in serverless warm instances)
const rateBucket = new Map<string, { count: number; resetAt: number }>();
const MAX_REQ_PER_MIN = 20;

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateBucket.get(key);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= MAX_REQ_PER_MIN) return false;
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

  // Verify Supabase JWT when Supabase is configured (blocks unauthenticated abuse)
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  let rateKey = String(req.headers['x-forwarded-for'] || 'anon');

  if (supabaseUrl && supabaseAnonKey) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return res.status(401).json({ error: 'Autenticação necessária para usar a IA.' });
    }
    const sb = createClient(supabaseUrl, supabaseAnonKey);
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    }
    rateKey = data.user.id;
  }

  if (!checkRateLimit(rateKey)) {
    return res.status(429).json({ error: 'Limite de requisições atingido. Aguarde 1 minuto.' });
  }

  const { text, todayISO, categories = [], cards = [] } = req.body || {};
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
1. NUNCA duplique subtotais! Se o usuário disser por exemplo "gastei 100 no mercado, 20 foi pão e o resto não lembro", gere DOIS itens que somam 100: "Pão" (20) e "Supermercado (restante)" (80). Jamais gere 100 + 20 = 120.
2. Separe frases separadas por vírgula, ponto final ou "e" (ex: "...não lembro. 30 reais de uber" -> inclui "Uber" de 30).
3. Escolha SEMPRE o categoryId exato da lista abaixo (ex: mercado/pão/restaurante = cat_alimentacao, uber/gasolina = cat_transporte, aluguel/luz/internet = cat_moradia).
4. Data padrão: ${todayISO || new Date().toISOString().slice(0, 10)}. Interprete "ontem", "anteontem", "dia X" corretamente.
5. Se nenhum cartão/forma de pagamento for citado, use "pix".

Categorias disponíveis: ${catList}.
Cartões disponíveis (use o cardId exato apenas se o cartão/banco for mencionado, senão deixe string vazia ""): ${cardList}.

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
              type: { type: Type.STRING, description: 'income ou expense' },
              categoryId: { type: Type.STRING, description: 'ID exato da categoria mais adequada' },
              date: { type: Type.STRING, description: 'Data no formato YYYY-MM-DD' },
              paymentMethod: { type: Type.STRING, description: 'credit, debit, pix, cash, transfer ou boleto' },
              cardId: { type: Type.STRING, description: 'ID do cartão mencionado ou string vazia' },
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
