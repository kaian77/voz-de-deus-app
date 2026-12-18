-- Passeios para Cães: aparelhos do passeador que recebem aviso quando alguém marca um passeio.
create table if not exists public.passeio_push (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.passeio_push enable row level security; -- sem policy: só a função lê
