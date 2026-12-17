import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/studio/lib/config";
import type { Ponto, ServicoId, StatusAgendamento, StatusPasseio } from "./types";

// ---------------------------------------------------------------- servidor (função `passeios` no Supabase)
const SESSAO = "pc_sessao";
export const sessao = {
  get: () => { try { return localStorage.getItem(SESSAO) ?? ""; } catch { return ""; } },
  set: (s: string) => { try { s ? localStorage.setItem(SESSAO, s) : localStorage.removeItem(SESSAO); } catch { /* sem storage */ } },
};

export class ErroApi extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export async function api<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!SUPABASE_URL) throw new ErroApi(0, "Servidor não configurado.");
  let r: Response;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/passeios`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ action, session: sessao.get() || undefined, ...body }),
    });
  } catch {
    throw new ErroApi(0, "Sem internet agora. Tentando de novo…");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, (j as { error?: string }).error || "Não deu certo. Tente de novo.");
  return j as T;
}

// ---------------------------------------------------------------- agendamentos deste celular (tutor)
const MEUS = "pc_meus_tokens";
export const meusTokens = {
  get: (): string[] => { try { return JSON.parse(localStorage.getItem(MEUS) ?? "[]"); } catch { return []; } },
  add: (t: string) => {
    const l = meusTokens.get().filter((x) => x !== t);
    try { localStorage.setItem(MEUS, JSON.stringify([t, ...l].slice(0, 60))); } catch { /* ok */ }
  },
};

// ---------------------------------------------------------------- serviços e textos
export const SERVICOS: { id: ServicoId; nome: string; detalhe: string; preco: number; unidade: string; destaque?: string }[] = [
  { id: "avulso", nome: "Passeio avulso", detalhe: "30 minutos, 1 cão", preco: 45, unidade: "por passeio" },
  { id: "duplo", nome: "Passeio duplo", detalhe: "2 cães da mesma casa, 30 min", preco: 65, unidade: "por passeio" },
  { id: "mensal3", nome: "Mensal 3x por semana", detalhe: "12 passeios no mês · R$ 40 cada", preco: 480, unidade: "por mês" },
  { id: "mensal5", nome: "Mensal 5x por semana", detalhe: "20 passeios no mês · R$ 37,50 cada", preco: 750, unidade: "por mês", destaque: "Mais em conta" },
];
export const servico = (id: string) => SERVICOS.find((s) => s.id === id) ?? SERVICOS[0];
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export const ROT_AG: Record<StatusAgendamento, string> = {
  pendente: "Aguardando confirmação", confirmado: "Confirmado", em_andamento: "Passeando agora", concluido: "Concluído", cancelado: "Cancelado",
};
export const COR_AG: Record<StatusAgendamento, string> = {
  pendente: "bg-sol-claro text-sol-escuro", confirmado: "bg-folha-claro text-folha", em_andamento: "bg-teal text-white",
  concluido: "bg-teal-claro text-teal-escuro", cancelado: "bg-stone-200 text-stone-500",
};
export const ROT_PASSEIO: Record<StatusPasseio, string> = {
  em_andamento: "Em andamento", pausa_agua: "Pausa para água", pausa: "Pausa", finalizado: "Finalizado",
};

// ---------------------------------------------------------------- tempo e distância
export function distM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const distTotal = (p: Ponto[]) => p.reduce((t, x, i) => (i ? t + distM(p[i - 1], x) : 0), 0);
export const km = (m: number) => `${(m / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`;
export function relogio(s: number) {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}
export const minutos = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

const TZ = "America/Sao_Paulo";
export const hojeBR = (offsetDias = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + offsetDias * 86400000));
export const horaBR = (iso: string | number) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
export function dataBR(d: string, longo = false) {
  const [a, m, dia] = d.split("-").map(Number);
  const dt = new Date(a, m - 1, dia);
  if (d === hojeBR()) return "Hoje";
  if (d === hojeBR(1)) return "Amanhã";
  if (d === hojeBR(-1)) return "Ontem";
  return dt.toLocaleDateString("pt-BR", longo ? { weekday: "long", day: "2-digit", month: "long" } : { weekday: "short", day: "2-digit", month: "short" });
}
export const dataIsoBR = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

export const foneBR = (n: string) => {
  const d = n.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : n;
};
export const waLink = (fone: string, texto: string) => {
  const d = fone.replace(/\D/g, "");
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(texto)}`;
};
export const linkTutor = (token: string) => `${location.origin}/passeios?t=${token}`;

/** Reduz a foto da câmera (até 1600 px, JPEG) antes de enviar */
export async function comprimirFoto(f: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const esc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * esc);
    c.height = Math.round(bmp.height * esc);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b ?? f), "image/jpeg", 0.82));
  } catch {
    return f;
  }
}

/** Próximos n dias (AAAA-MM-DD) a partir de hoje, horário de Brasília */
export const proximosDias = (n: number) => Array.from({ length: n }, (_, i) => hojeBR(i));
export function diaCurto(d: string) {
  const [a, m, dia] = d.split("-").map(Number);
  const dt = new Date(a, m - 1, dia);
  return { semana: dt.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""), num: String(dia), mes: dt.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") };
}
