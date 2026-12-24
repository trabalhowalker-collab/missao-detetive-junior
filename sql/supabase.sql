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
  tipo_acesso text not null default 'permanente' check (tipo_acesso in ('permanente', 'temporario')),
  expira_em timestamptz,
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
create index if not exists acessos_expira_em_idx on public.acessos (expira_em);

-- RLS ativado e SEM política pública: só o servidor (service_role) acessa a tabela.
alter table public.acessos enable row level security;
-- Permissão do servidor (service_role): sem ela o PostgREST retorna 42501 "permission denied for table acessos".
-- Aplicada no projeto em 23/12/2026 (a tabela criada antes não tinha esse GRANT).
grant select, insert, update, delete on public.acessos to service_role;

-- Acesso temporário (12h/24h): migração para tabelas já criadas. Já aplicada no projeto em 23/12/2026.
-- tipo_acesso 'permanente' (padrão, sem expiração) ou 'temporario' (com expira_em).
-- Se expira_em estiver no passado, o login é negado mesmo com status pago.
-- No temporário, só o livro 01 pode ser baixado; os outros 11 ficam bloqueados até o pagamento.
-- Quando o temporário pagar (webhook Hotmart ou admin), o acesso vira permanente: limpa expira_em.
alter table public.acessos add column if not exists expira_em timestamptz;
alter table public.acessos add column if not exists tipo_acesso text not null default 'permanente' check (tipo_acesso in ('permanente', 'temporario'));
create index if not exists acessos_expira_em_idx on public.acessos (expira_em);
