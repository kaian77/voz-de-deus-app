-- Passeios para Cães: link de pagamento do Mercado Pago (editável no painel) e marcação de pago por agendamento.
alter table public.passeio_config add column if not exists pagamento_link text not null default 'https://link.mercadopago.com.br/passeiosdog';
alter table public.passeio_agendamentos add column if not exists pago boolean not null default false;
