create table if not exists public.estudantes_sos_db (
  id integer primary key,
  dados jsonb not null default '{}'::jsonb,
  versao integer not null default 0,
  atualizado_em timestamptz not null default now()
);

alter table public.estudantes_sos_db enable row level security;
revoke all on table public.estudantes_sos_db from anon, authenticated;
grant all on table public.estudantes_sos_db to service_role;

insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', false)
on conflict (id) do nothing;
