-- App "Passeios para Cães" (/passeios): agendamento de passeios e acompanhamento ao vivo (GPS + fotos/vídeos).
-- Tudo passa pela função `passeios` (service role); RLS ligado e sem policy = o anon não lê nada.
-- Passeador: senha criada no 1º acesso ao painel (passeio_config). Tutor: acesso pelo token do agendamento.

create table if not exists public.passeio_config (
  id int primary key default 1 check (id = 1),
  pass text not null,
  nome text not null default '',
  whatsapp text not null default '',
  created_at timestamptz not null default now()
);
alter table public.passeio_config enable row level security;

create table if not exists public.passeio_sessoes (
  token_hash text primary key,
  expires_at timestamptz not null
);
alter table public.passeio_sessoes enable row level security;

create table if not exists public.passeio_agendamentos (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  servico text not null check (servico in ('avulso', 'duplo', 'mensal3', 'mensal5')),
  pets text not null,
  raca_porte text not null default '',
  endereco text not null,
  data date not null,
  horario text not null,
  observacoes text not null default '',
  tutor_nome text not null,
  tutor_telefone text not null,
  status text not null default 'pendente' check (status in ('pendente', 'confirmado', 'em_andamento', 'concluido', 'cancelado')),
  passeio_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists passeio_agendamentos_data on public.passeio_agendamentos(data);
alter table public.passeio_agendamentos enable row level security;

create table if not exists public.passeio_passeios (
  id uuid primary key default gen_random_uuid(),
  agendamento_id uuid not null references public.passeio_agendamentos(id) on delete cascade,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'pausa_agua', 'pausa', 'finalizado')),
  iniciado_em timestamptz not null default now(),
  finalizado_em timestamptz,
  distancia_m double precision not null default 0,
  duracao_s int,
  ultima_lat double precision,
  ultima_lng double precision,
  atualizado_em timestamptz not null default now()
);
create index if not exists passeio_passeios_ag on public.passeio_passeios(agendamento_id);
alter table public.passeio_passeios enable row level security;

-- Coordenadas do GPS do celular do passeador (latitude, longitude, timestamp em ms)
create table if not exists public.passeio_pontos (
  id bigserial primary key,
  passeio_id uuid not null references public.passeio_passeios(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  ts bigint not null,
  precisao real
);
create index if not exists passeio_pontos_passeio on public.passeio_pontos(passeio_id, ts);
alter table public.passeio_pontos enable row level security;

create table if not exists public.passeio_midias (
  id uuid primary key default gen_random_uuid(),
  passeio_id uuid not null references public.passeio_passeios(id) on delete cascade,
  tipo text not null check (tipo in ('foto', 'video')),
  path text not null,
  legenda text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists passeio_midias_passeio on public.passeio_midias(passeio_id, created_at);
alter table public.passeio_midias enable row level security;

-- Fotos e vídeos: bucket privado (a função entrega links assinados), até 60 MB por arquivo
insert into storage.buckets (id, name, public, file_size_limit)
values ('passeios', 'passeios', false, 62914560)
on conflict (id) do update set file_size_limit = excluded.file_size_limit;
