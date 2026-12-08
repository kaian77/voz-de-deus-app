-- Produto do dia: 2 vezes por dia (11h e 19h de Brasília) um produto do site com estoque vira post no feed + story no Instagram,
-- girando todos os produtos (os mais vendidos primeiro; quem ficou mais tempo sem post vem antes). Pedido do dono em 08/12/2026.
-- (_shared/product-daily.ts, cron publish-scheduled). Respeita "Exigir minha aprovação". Idempotente.
alter table public.brand_settings add column if not exists product_daily boolean not null default true;

create table if not exists public.product_daily (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  slot int not null,
  product_id bigint not null,
  product_name text,
  post_id uuid,
  story_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, day, slot)
);
create index if not exists product_daily_product on public.product_daily (user_id, product_id, created_at desc);
alter table public.product_daily enable row level security;
drop policy if exists "own all" on public.product_daily;
create policy "own all" on public.product_daily for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 08/12/2026 19h: o Zé Gotinha Presidente já foi feito à mão (post + story em Aprovações); o slot das 19h de hoje fica com ele
insert into public.product_daily (user_id, day, slot, product_id, product_name, post_id, story_id)
select user_id, date '2026-12-08', 19, 357191343, 'Pin Zé Gotinha Presidente - Edição Presidencial',
  '82db377c-dbe1-4171-b895-4303946ec013'::uuid, 'eb50dd1a-0006-407b-8736-eaed97645d76'::uuid
from public.brand_settings where brand_name = 'Brax Pins Mania'
on conflict (user_id, day, slot) do nothing;

-- 2º post de hoje (Maria Gotinha Maratonista, postado à mão às 20h) entra como o horário das 13h
insert into public.product_daily (user_id, day, slot, product_id, product_name, post_id)
select user_id, date '2026-12-08', 13, 377253430, 'Pin Maria Gotinha Maratonista - Edição Maratona SUS',
  '14a85755-36f9-47ca-8c7c-3862c7e55aac'::uuid
from public.brand_settings where brand_name = 'Brax Pins Mania'
on conflict (user_id, day, slot) do nothing;
