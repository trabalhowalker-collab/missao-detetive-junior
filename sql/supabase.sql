-- Área de membros Missão Detetive Júnior — tabela de acessos (Supabase)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Já executado no projeto missao-detetive-junior em 23/12/2026.
create table if not exists public.acessos (
  id uuid primary key default gen_random_uuid(),
  telefone text,
  email text,
  plano text,
  status text not null default 'pago' check (status in ('pago', 'reembolsado', 'bloqueado')),
  upsells jsonb not null default '[]'::jsonb,
  origem text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Índices únicos em telefone e e-mail: evitam registros duplicados na compra repetida.
-- No Postgres, índices únicos aceitam vários valores NULL.
create unique index if not exists acessos_telefone_uidx on public.acessos (telefone);
create unique index if not exists acessos_email_uidx on public.acessos (email);
create index if not exists acessos_telefone_idx on public.acessos (telefone);
create index if not exists acessos_email_idx on public.acessos (email);
create index if not exists acessos_status_idx on public.acessos (status);
create index if not exists acessos_plano_idx on public.acessos (plano);

-- RLS ativado e SEM política pública: só o servidor (service_role) acessa a tabela.
alter table public.acessos enable row level security;
-- Permissão do servidor (service_role): sem ela o PostgREST retorna 42501 "permission denied for table acessos".
-- Aplicado no projeto em 23/12/2026 (a tabela criada antes não tinha esse GRANT).
grant select, insert, update, delete on public.acessos to service_role;
