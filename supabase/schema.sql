-- ============================================================================
-- VIORA — Schema PostgreSQL de Produção (Supabase)
-- Segurança: Row Level Security (RLS) obrigatório em todas as tabelas
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tabela principal de estado financeiro isolado por usuário
create table if not exists public.viora_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint viora_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint viora_data_size_limit check (pg_column_size(data) < 5242880) -- max 5MB por usuário
);

-- Ativa e força RLS (ninguém acessa dados de outro usuário)
alter table public.viora_user_state enable row level security;
alter table public.viora_user_state force row level security;

-- Políticas estritas: apenas o próprio usuário autenticado lê/grava sua linha
drop policy if exists "Users can view own financial state" on public.viora_user_state;
create policy "Users can view own financial state"
  on public.viora_user_state
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own financial state" on public.viora_user_state;
create policy "Users can insert own financial state"
  on public.viora_user_state
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own financial state" on public.viora_user_state;
create policy "Users can update own financial state"
  on public.viora_user_state
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own financial state" on public.viora_user_state;
create policy "Users can delete own financial state"
  on public.viora_user_state
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2. Trigger automático de updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_viora_user_state_updated_at on public.viora_user_state;
create trigger trg_viora_user_state_updated_at
  before update on public.viora_user_state
  for each row execute function public.set_updated_at();

-- 3. Revoga permissões desnecessárias do papel anônimo (anon)
revoke all on table public.viora_user_state from anon;
grant select, insert, update, delete on table public.viora_user_state to authenticated;
