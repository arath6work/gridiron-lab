-- SPORTSLAB · Quinielas personales
-- Ejecutar una sola vez en Supabase SQL Editor.
create table if not exists public.quinielas (
  user_id uuid not null references auth.users(id) on delete cascade,
  season integer not null,
  game_type text not null check (game_type in ('REG','POST')),
  week integer not null check (week > 0),
  picks jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, season, game_type, week)
);

alter table public.quinielas enable row level security;

drop policy if exists "Users can read their own quinielas" on public.quinielas;
create policy "Users can read their own quinielas"
  on public.quinielas for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own quinielas" on public.quinielas;
create policy "Users can insert their own quinielas"
  on public.quinielas for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own quinielas" on public.quinielas;
create policy "Users can update their own quinielas"
  on public.quinielas for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on public.quinielas to authenticated;
