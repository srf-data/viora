# Guia de Deploy em Produção — Viora

Este guia coloca o **Viora** no ar em cerca de **5 minutos**, com custo **R$ 0/mês** de infraestrutura (Supabase Free + Vercel Hobby) e segurança real de produção.

---

## 1. Configurar o Banco de Dados e Autenticação (Supabase)
1. Crie uma conta gratuita em https://supabase.com e clique em **New Project**.
2. No menu lateral, vá em **SQL Editor → New Query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
   - Isso cria a tabela `viora_user_state` com **Row Level Security (RLS)** forçado — nenhum usuário consegue ler ou alterar dados de outro usuário.
3. Vá em **Project Settings → API** e copie:
   - `Project URL` → será `VITE_SUPABASE_URL`
   - `anon public key` → será `VITE_SUPABASE_ANON_KEY`

---

## 2. Obter a chave gratuita da Gemini API (para o Registro Inteligente com IA real)
1. Acesse https://aistudio.google.com/apikey e crie uma chave de API.
2. Guarde essa chave para configurar **apenas no servidor da Vercel** como `GEMINI_API_KEY` (nunca use prefixo `VITE_`).

---

## 3. Subir na Vercel (Hospedagem Gratuita + HTTPS)
1. Suba esta pasta `viora` para um repositório privado no **GitHub**.
2. Acesse https://vercel.com, clique em **Add New Project** e importe o repositório do Viora.
3. Em **Environment Variables**, adicione as 3 variáveis:
   - `VITE_SUPABASE_URL` = *(URL do Supabase)*
   - `VITE_SUPABASE_ANON_KEY` = *(anon key do Supabase)*
   - `GEMINI_API_KEY` = *(sua chave do Google AI Studio)*
4. Clique em **Deploy**. A Vercel já aplicará automaticamente os headers de segurança de `vercel.json` e publicará o endpoint serverless `/api/parse-transaction`.

---

## 4. Conectar seu domínio próprio (opcional, ~R$ 40/ano)
1. Registre um domínio `.com.br` em https://registro.br (ex: `viora.com.br` ou `useviora.com.br`).
2. Na Vercel, vá em **Settings → Domains**, adicione seu domínio e siga os 2 registros DNS (A e CNAME) no Registro.br.
3. No Supabase, vá em **Authentication → URL Configuration** e adicione o seu domínio em **Site URL** e **Redirect URLs**.
