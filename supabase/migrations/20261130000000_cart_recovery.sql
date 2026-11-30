-- Recuperação de carrinho abandonado do site (Nuvemshop): 2 h depois do abandono cria um cupom só daquele carrinho
-- (primeira compra: 20% a partir de R$ 100, 10% abaixo; cliente: 10%; 1 uso, 15 dias, acumula com as promoções), aplica no carrinho e
-- avisa por e-mail + 1 mensagem no WhatsApp; 24 h depois, 2º e-mail. Um cupom por cliente a cada 30 dias.
-- (_shared/cart-recovery.ts, cron publish-scheduled)
-- O deploy roda todas as migrations de novo: tudo aqui é idempotente.
alter table public.brand_settings add column if not exists cart_recovery boolean not null default true;

create table if not exists public.cart_recovery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  checkout_id bigint not null,
  name text,
  email text,
  phone text,
  total numeric,
  url text,
  percent int,
  coupon_code text,
  coupon_id bigint,
  emailed_at timestamptz,
  whatsapp_at timestamptz,
  reminder_at timestamptz,
  recovered_at timestamptz,
  skipped text,
  error text,
  created_at timestamptz not null default now(),
  unique (user_id, checkout_id)
);
create index if not exists cart_recovery_email on public.cart_recovery (user_id, email);
create index if not exists cart_recovery_phone on public.cart_recovery (user_id, phone);
alter table public.cart_recovery enable row level security;
drop policy if exists "own all" on public.cart_recovery;
create policy "own all" on public.cart_recovery for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
