-- Passeios para Cães: horários livres do passeador (por dia) e só fotos no servidor (vídeo vai pelo WhatsApp).
alter table public.passeio_config add column if not exists horarios jsonb not null default '{}'::jsonb;
-- fotos apagadas do servidor depois de enviadas ao tutor pelo WhatsApp (ou 7 dias depois do passeio)
alter table public.passeio_passeios add column if not exists midias_apagadas boolean not null default false;
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'passeios';
