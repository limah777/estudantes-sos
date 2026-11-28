-- Estudantes S.O.S. — rode este arquivo inteiro no Supabase (SQL Editor › New query › Run).

-- 1. Tabela que guarda o banco inteiro como um único documento JSON (o "db.json").
create table if not exists public.estudantes_sos_db (
  id integer primary key,
  dados jsonb not null default '{}'::jsonb,
  versao integer not null default 0,
  atualizado_em timestamptz not null default now()
);

-- 2. Segurança: ninguém de fora acessa a tabela; só o servidor, com a chave secreta.
alter table public.estudantes_sos_db enable row level security;
revoke all on table public.estudantes_sos_db from anon, authenticated;
grant all on table public.estudantes_sos_db to service_role;

-- 3. Pasta privada para as fotos dos relatos.
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', false)
on conflict (id) do nothing;

-- Para ver o JSON do banco a qualquer momento:
-- select jsonb_pretty(dados) from public.estudantes_sos_db where id = 1;
