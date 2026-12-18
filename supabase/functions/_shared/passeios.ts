// App "Passeios para Cães" (/passeios). Dois lados:
//  - Tutor (público): agenda e acompanha pelo token do agendamento (vai no link /passeios?t=<token>).
//  - Passeador (painel /passeios?painel): senha criada no 1º acesso (passeio_config), sessão em passeio_sessoes.
// O GPS chega em lotes do celular do passeador (`points`); o tutor lê por `live` a cada poucos segundos.
// Fotos e vídeos: o celular sobe direto no bucket privado `passeios` por link assinado; o tutor recebe links de 1 dia.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError, sha256Hex } from "./util.ts";
import { pushPublicKey, sendWebPush } from "./push.ts";

type Db = SupabaseClient;
type Obj = Record<string, unknown>;

const SERVICOS = ["avulso", "duplo", "mensal3", "mensal5"] as const;
const BUCKET = "passeios";

// ---------------------------------------------------------------- senha e sessão
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
async function hashPassword(p: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$100000$${b64(salt)}$${b64(await pbkdf2(p, salt, 100000))}`;
}
async function checkPassword(p: string, stored: string) {
  const [kind, iter, salt, hash] = stored.split("$");
  if (kind !== "pbkdf2" || !hash) return false;
  const got = b64(await pbkdf2(p, unb64(salt), Number(iter)));
  return got.length === hash.length && [...got].reduce((a, c, i) => a | (c.charCodeAt(0) ^ hash.charCodeAt(i)), 0) === 0;
}
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const txt = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

async function newSession(db: Db) {
  const token = hex(24);
  await db.from("passeio_sessoes").insert({ token_hash: await sha256Hex(token), expires_at: new Date(Date.now() + 365 * 86400_000).toISOString() });
  return token;
}
export async function requireWalker(db: Db, session: unknown) {
  const s = String(session ?? "");
  if (s.length < 20) throw new HttpError(401, "Entre no painel de novo.");
  const { data } = await db.from("passeio_sessoes").select("expires_at").eq("token_hash", await sha256Hex(s)).maybeSingle();
  if (!data || new Date(data.expires_at) < new Date()) throw new HttpError(401, "Sua sessão expirou. Entre de novo.");
}

async function config(db: Db) {
  const { data } = await db.from("passeio_config").select("pass, nome, whatsapp, horarios, pagamento_link").eq("id", 1).maybeSingle();
  return data as { pass: string; nome: string; whatsapp: string; horarios: Horarios | null; pagamento_link: string | null } | null;
}

/** Informação pública: se o painel já tem senha e o nome/WhatsApp do passeador (para o tutor falar com ele). */
export async function info(db: Db) {
  const c = await config(db);
  return { configurado: !!c, nome: c?.nome ?? "", whatsapp: c?.whatsapp ?? "", pagamento: c?.pagamento_link ?? "https://link.mercadopago.com.br/passeiosdog" };
}

export async function setup(db: Db, b: Obj) {
  if (await config(db)) throw new HttpError(400, "O painel já tem senha. Use Entrar.");
  const pass = String(b.pass ?? "");
  if (pass.length < 6) throw new HttpError(400, "A senha precisa ter pelo menos 6 caracteres.");
  const { error } = await db.from("passeio_config").insert({
    id: 1, pass: await hashPassword(pass), nome: txt(b.nome, 40), whatsapp: String(b.whatsapp ?? "").replace(/\D/g, "").slice(0, 15),
  });
  if (error) throw new HttpError(400, "O painel já tem senha. Use Entrar.");
  return { session: await newSession(db) };
}

export async function login(db: Db, b: Obj) {
  const c = await config(db);
  const ok = await checkPassword(String(b.pass ?? ""), c?.pass ?? "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$x");
  if (!c || !ok) {
    await new Promise((r) => setTimeout(r, 1500)); // atrasa quem tenta adivinhar a senha
    throw new HttpError(400, "Senha errada.");
  }
  return { session: await newSession(db) };
}

export async function logout(db: Db, session: unknown) {
  await db.from("passeio_sessoes").delete().eq("token_hash", await sha256Hex(String(session ?? "")));
  return { ok: true };
}

export async function perfil(db: Db, b: Obj) {
  const patch: Obj = {};
  if (b.nome !== undefined) patch.nome = txt(b.nome, 40);
  if (b.whatsapp !== undefined) patch.whatsapp = String(b.whatsapp ?? "").replace(/\D/g, "").slice(0, 15);
  if (b.pagamento !== undefined) {
    const l = String(b.pagamento ?? "").trim();
    if (l && !/^https:\/\/[^\s]+$/.test(l)) throw new HttpError(400, "O link de pagamento precisa começar com https://");
    patch.pagamento_link = l.slice(0, 300);
  }
  if (b.pass) {
    if (String(b.pass).length < 6) throw new HttpError(400, "A senha precisa ter pelo menos 6 caracteres.");
    patch.pass = await hashPassword(String(b.pass));
  }
  if (Object.keys(patch).length) await db.from("passeio_config").update(patch).eq("id", 1);
  return info(db);
}

// ---------------------------------------------------------------- horários livres
// passeio_config.horarios = { dias: { "AAAA-MM-DD": ["07:00", "07:30"] } }. Horário ocupado = agendamento que não foi cancelado.
type Horarios = { dias?: Record<string, string[]> };
const hojeBR = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * 86400_000));
const agoraHM = () => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const DIA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^\d{2}:\d{2}$/;

async function ocupados(db: Db, de: string, ate: string) {
  const { data } = await db.from("passeio_agendamentos").select("id, data, horario, pets, status")
    .gte("data", de).lte("data", ate).neq("status", "cancelado");
  return (data ?? []) as { id: string; data: string; horario: string; pets: string; status: string }[];
}

/** Público: horários livres dos próximos 30 dias (hoje só os que ainda não passaram, com 30 min de folga). */
export async function slots(db: Db) {
  const c = await config(db);
  const dias = c?.horarios?.dias ?? {};
  const de = hojeBR(), ate = hojeBR(30);
  const occ = await ocupados(db, de, ate);
  const [h, m] = agoraHM().split(":").map(Number);
  const limite = h * 60 + m + 30;
  const out: Record<string, string[]> = {};
  for (const [d, horas] of Object.entries(dias)) {
    if (d < de || d > ate) continue;
    const livres = horas.filter((x) => !occ.some((o) => o.data === d && o.horario === x))
      .filter((x) => d !== de || Number(x.slice(0, 2)) * 60 + Number(x.slice(3)) >= limite);
    if (livres.length) out[d] = livres.sort();
  }
  return { dias: out };
}

/** Passeador: grava os horários de um ou mais dias (lista vazia = dia sem horário). */
export async function horariosSalvar(db: Db, b: Obj) {
  const c = await config(db);
  const dias = { ...(c?.horarios?.dias ?? {}) };
  for (const [d, horas] of Object.entries((b.dias as Record<string, unknown>) ?? {})) {
    if (!DIA.test(d)) continue;
    const lista = [...new Set(((horas as unknown[]) ?? []).map(String).filter((x) => HORA.test(x)))].sort().slice(0, 48);
    if (lista.length) dias[d] = lista;
    else delete dias[d];
  }
  // dias que já passaram saem
  const ontem = hojeBR(-1);
  for (const d of Object.keys(dias)) if (d < ontem) delete dias[d];
  await db.from("passeio_config").update({ horarios: { dias } }).eq("id", 1);
  return { horarios: { dias } };
}

// ---------------------------------------------------------------- tutor
const AG_COLS = "id, servico, pets, raca_porte, endereco, data, horario, observacoes, tutor_nome, tutor_telefone, status, pago, passeio_id, created_at";

export async function book(db: Db, b: Obj) {
  const servico = String(b.servico ?? "");
  if (!SERVICOS.includes(servico as typeof SERVICOS[number])) throw new HttpError(400, "Escolha o serviço.");
  const pets = txt(b.pets, 80), endereco = txt(b.endereco, 160), tutor_nome = txt(b.tutor_nome, 60);
  const tutor_telefone = String(b.tutor_telefone ?? "").replace(/\D/g, "").slice(0, 13);
  const data = String(b.data ?? ""), horario = String(b.horario ?? "");
  if (!pets || !endereco || !tutor_nome) throw new HttpError(400, "Preencha nome do pet, endereço e seu nome.");
  if (tutor_telefone.length < 10) throw new HttpError(400, "Coloque seu WhatsApp com DDD.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(horario)) throw new HttpError(400, "Escolha a data e o horário.");
  const livres = (await slots(db)).dias[data] ?? [];
  if (!livres.includes(horario)) throw new HttpError(400, "Esse horário acabou de ser preenchido. Escolha outro.");
  const { count } = await db.from("passeio_agendamentos").select("id", { count: "exact", head: true })
    .eq("tutor_telefone", tutor_telefone).eq("status", "pendente");
  if ((count ?? 0) >= 6) throw new HttpError(400, "Você já tem vários pedidos aguardando confirmação. Espere o passeador responder.");
  const token = hex(16);
  const { data: ag, error } = await db.from("passeio_agendamentos").insert({
    token, servico, pets, endereco, tutor_nome, tutor_telefone, data, horario,
    raca_porte: txt(b.raca_porte, 60), observacoes: String(b.observacoes ?? "").trim().slice(0, 600),
  }).select(AG_COLS).single();
  if (error || !ag) throw new HttpError(400, "Não deu para agendar agora. Tente de novo.");
  const [, m, d] = data.split("-");
  await avisarPasseador(db, "🐾 Novo passeio marcado!", `${pets} · ${d}/${m} às ${horario} · ${tutor_nome}`).catch(() => {});
  return { token, agendamento: ag };
}

async function agByToken(db: Db, token: unknown) {
  const t = String(token ?? "");
  if (t.length < 16) throw new HttpError(404, "Link de acompanhamento inválido.");
  const { data } = await db.from("passeio_agendamentos").select(AG_COLS).eq("token", t).maybeSingle();
  if (!data) throw new HttpError(404, "Agendamento não encontrado.");
  return data as Obj;
}

/** Agendamentos deste celular (tokens salvos no aparelho) com os passeios ligados. */
export async function mine(db: Db, b: Obj) {
  const tokens = ((b.tokens as unknown[]) ?? []).map(String).filter((t) => t.length >= 16).slice(0, 60);
  if (!tokens.length) return { itens: [] };
  const { data: ags } = await db.from("passeio_agendamentos").select(`token, ${AG_COLS}`).in("token", tokens);
  const ids = (ags ?? []).map((a) => a.id);
  const { data: ps } = ids.length
    ? await db.from("passeio_passeios").select("*").in("agendamento_id", ids)
    : { data: [] };
  return {
    itens: (ags ?? []).map((a) => ({ token: a.token, agendamento: { ...a, token: undefined }, passeios: (ps ?? []).filter((p) => p.agendamento_id === a.id) })),
  };
}

async function midiasComUrl(db: Db, rows: Obj[]) {
  if (!rows.length) return [];
  const { data } = await db.storage.from(BUCKET).createSignedUrls(rows.map((m) => String(m.path)), 86400);
  const urls = new Map((data ?? []).map((r) => [r.path, r.signedUrl]));
  return rows.map((m) => ({ id: m.id, passeio_id: m.passeio_id, tipo: m.tipo, legenda: m.legenda, created_at: m.created_at, url: urls.get(String(m.path)) ?? "" }));
}

async function passeioCompleto(db: Db, passeioId: string, desdeTs = 0, desdeMidia = "") {
  const { data: p } = await db.from("passeio_passeios").select("*").eq("id", passeioId).maybeSingle();
  if (!p) return { passeio: null, pontos: [], midias: [] };
  const pontos: Obj[] = [];
  // pagina de 1000 em 1000 (passeio longo pode passar disso)
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await db.from("passeio_pontos").select("latitude, longitude, ts, precisao")
      .eq("passeio_id", passeioId).gt("ts", desdeTs).order("ts").range(from, from + 999);
    pontos.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  let q = db.from("passeio_midias").select("*").eq("passeio_id", passeioId).order("created_at");
  if (desdeMidia) q = q.gt("created_at", desdeMidia);
  const { data: ms } = await q;
  return { passeio: p, pontos, midias: await midiasComUrl(db, (ms ?? []) as Obj[]) };
}

/** Tela do tutor: o agendamento e, se houver, o passeio (pontos e mídias novos desde a última leitura). */
export async function live(db: Db, b: Obj) {
  const ag = await agByToken(db, b.token);
  const passeioId = String(b.passeio_id ?? ag.passeio_id ?? "");
  // o passeio pedido precisa ser deste agendamento (pacote mensal tem vários)
  if (passeioId && passeioId !== ag.passeio_id) {
    const { data } = await db.from("passeio_passeios").select("id").eq("id", passeioId).eq("agendamento_id", String(ag.id)).maybeSingle();
    if (!data) throw new HttpError(404, "Passeio não encontrado.");
  }
  const det = passeioId ? await passeioCompleto(db, passeioId, Number(b.desde_ts ?? 0), String(b.desde_midia ?? "")) : { passeio: null, pontos: [], midias: [] };
  const { data: hist } = await db.from("passeio_passeios").select("id, status, iniciado_em, finalizado_em, distancia_m, duracao_s")
    .eq("agendamento_id", String(ag.id)).order("iniciado_em", { ascending: false });
  return { agendamento: ag, ...det, historico: hist ?? [], agora: Date.now() };
}

// ---------------------------------------------------------------- passeador
export async function agenda(db: Db, b: Obj) {
  const de = String(b.de ?? "1970-01-01"), ate = String(b.ate ?? "2999-12-31");
  const { data: ags } = await db.from("passeio_agendamentos").select(`token, ${AG_COLS}`).gte("data", de).lte("data", ate)
    .order("data").order("horario").limit(500);
  const { data: ps } = await db.from("passeio_passeios").select("*").order("iniciado_em", { ascending: false }).limit(300);
  await faxina(db).catch(() => {});
  const c = await config(db);
  return { agendamentos: ags ?? [], passeios: ps ?? [], horarios: c?.horarios ?? { dias: {} } };
}

export async function setStatus(db: Db, b: Obj) {
  const status = String(b.status ?? "");
  if (!["pendente", "confirmado", "cancelado", "concluido"].includes(status)) throw new HttpError(400, "Status inválido.");
  await db.from("passeio_agendamentos").update({ status }).eq("id", String(b.id));
  return { ok: true };
}

export async function setPago(db: Db, b: Obj) {
  await db.from("passeio_agendamentos").update({ pago: !!b.pago }).eq("id", String(b.id));
  return { ok: true };
}

export async function start(db: Db, b: Obj) {
  const { data: ag } = await db.from("passeio_agendamentos").select("id, status, passeio_id").eq("id", String(b.agendamento_id)).maybeSingle();
  if (!ag) throw new HttpError(404, "Agendamento não encontrado.");
  if (ag.passeio_id) {
    const { data: atual } = await db.from("passeio_passeios").select("*").eq("id", ag.passeio_id).maybeSingle();
    if (atual && atual.status !== "finalizado") return { passeio: atual }; // já está rolando: continua o mesmo
  }
  const { data: p, error } = await db.from("passeio_passeios").insert({ agendamento_id: ag.id }).select("*").single();
  if (error || !p) throw new HttpError(400, "Não deu para iniciar o passeio.");
  await db.from("passeio_agendamentos").update({ status: "em_andamento", passeio_id: p.id }).eq("id", ag.id);
  return { passeio: p };
}

// ---- distância: mesmo filtro no celular e aqui (ignora GPS impreciso e tremidas paradas)
const R = 6371000;
const rad = (x: number) => (x * Math.PI) / 180;
function dist(a: { latitude: number; longitude: number }, c: { latitude: number; longitude: number }) {
  const h = Math.sin(rad(c.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(c.latitude)) * Math.sin(rad(c.longitude - a.longitude) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function distanciaTotal(pts: { latitude: number; longitude: number }[]) {
  let t = 0;
  for (let i = 1; i < pts.length; i++) t += dist(pts[i - 1], pts[i]);
  return t;
}

export async function points(db: Db, b: Obj) {
  const id = String(b.passeio_id ?? "");
  const { data: p } = await db.from("passeio_passeios").select("id, status, distancia_m, ultima_lat, ultima_lng").eq("id", id).maybeSingle();
  if (!p) throw new HttpError(404, "Passeio não encontrado.");
  if (p.status === "finalizado") return { ok: true, finalizado: true };
  const pts = ((b.pontos as Obj[]) ?? []).slice(0, 500).map((x) => ({
    passeio_id: id, latitude: Number(x.latitude), longitude: Number(x.longitude), ts: Math.round(Number(x.ts)),
    precisao: x.precisao == null ? null : Number(x.precisao),
  })).filter((x) => Math.abs(x.latitude) <= 90 && Math.abs(x.longitude) <= 180 && x.ts > 0 && Number.isFinite(x.latitude) && Number.isFinite(x.longitude));
  if (!pts.length) return { ok: true };
  const { error } = await db.from("passeio_pontos").insert(pts);
  if (error) throw new HttpError(400, "Não deu para salvar a localização.");
  const ultimo = pts[pts.length - 1];
  const anterior = p.ultima_lat != null ? [{ latitude: p.ultima_lat, longitude: p.ultima_lng }] : [];
  await db.from("passeio_passeios").update({
    ultima_lat: ultimo.latitude, ultima_lng: ultimo.longitude, atualizado_em: new Date().toISOString(),
    distancia_m: Number(p.distancia_m) + distanciaTotal([...anterior, ...pts]),
  }).eq("id", id);
  return { ok: true };
}

export async function walkStatus(db: Db, b: Obj) {
  const status = String(b.status ?? "");
  if (!["em_andamento", "pausa_agua", "pausa"].includes(status)) throw new HttpError(400, "Status inválido.");
  await db.from("passeio_passeios").update({ status, atualizado_em: new Date().toISOString() }).eq("id", String(b.passeio_id)).neq("status", "finalizado");
  return { ok: true };
}

export async function finish(db: Db, b: Obj) {
  const id = String(b.passeio_id ?? "");
  const { data: p } = await db.from("passeio_passeios").select("*").eq("id", id).maybeSingle();
  if (!p) throw new HttpError(404, "Passeio não encontrado.");
  if (p.status !== "finalizado") {
    const fim = new Date();
    const { pontos } = await passeioCompleto(db, id);
    const distancia = pontos.length > 1 ? distanciaTotal(pontos as { latitude: number; longitude: number }[]) : Number(p.distancia_m);
    await db.from("passeio_passeios").update({
      status: "finalizado", finalizado_em: fim.toISOString(), distancia_m: distancia,
      duracao_s: Math.round((fim.getTime() - new Date(p.iniciado_em).getTime()) / 1000), atualizado_em: fim.toISOString(),
    }).eq("id", id);
    // pacote mensal volta para "confirmado" (tem mais passeios); avulso/duplo fica concluído
    const { data: ag } = await db.from("passeio_agendamentos").select("id, servico").eq("id", p.agendamento_id).single();
    await db.from("passeio_agendamentos").update({ status: ag && String(ag.servico).startsWith("mensal") ? "confirmado" : "concluido" }).eq("id", p.agendamento_id);
  }
  return passeioCompleto(db, id);
}

export async function walk(db: Db, b: Obj) {
  return passeioCompleto(db, String(b.passeio_id ?? ""), Number(b.desde_ts ?? 0), String(b.desde_midia ?? ""));
}

export async function mediaUpload(db: Db, b: Obj) {
  const id = String(b.passeio_id ?? "");
  const { data: p } = await db.from("passeio_passeios").select("id").eq("id", id).maybeSingle();
  if (!p) throw new HttpError(404, "Passeio não encontrado.");
  const path = `${id}/${Date.now()}-${hex(4)}.jpg`; // só fotos (vídeo vai direto pelo WhatsApp)
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new HttpError(400, "Não deu para preparar o envio.");
  return { url: data.signedUrl, path };
}

export async function mediaSave(db: Db, b: Obj) {
  const id = String(b.passeio_id ?? ""), path = String(b.path ?? "");
  if (!path.startsWith(`${id}/`)) throw new HttpError(400, "Arquivo inválido.");
  const { data, error } = await db.from("passeio_midias").insert({
    passeio_id: id, path, tipo: "foto", legenda: txt(b.legenda, 120),
  }).select("*").single();
  if (error || !data) throw new HttpError(400, "Não deu para salvar a mídia.");
  return { midia: (await midiasComUrl(db, [data as Obj]))[0] };
}

export async function mediaDelete(db: Db, b: Obj) {
  const { data } = await db.from("passeio_midias").select("id, path").eq("id", String(b.id)).maybeSingle();
  if (data) {
    await db.storage.from(BUCKET).remove([data.path]);
    await db.from("passeio_midias").delete().eq("id", data.id);
  }
  return { ok: true };
}

/** Apaga as fotos de um passeio do servidor (depois de mandar para o tutor pelo WhatsApp). O mapa e o resumo ficam. */
export async function mediaPurge(db: Db, passeioId: string) {
  const { data } = await db.from("passeio_midias").select("id, path").eq("passeio_id", passeioId);
  const paths = (data ?? []).map((m) => m.path);
  for (let i = 0; i < paths.length; i += 100) await db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
  await db.from("passeio_midias").delete().eq("passeio_id", passeioId);
  await db.from("passeio_passeios").update({ midias_apagadas: true }).eq("id", passeioId);
  return { ok: true, apagadas: paths.length };
}

/** Exclui passeios finalizados de vez: fotos do storage, pontos do GPS e o passeio (o agendamento fica, sem o passeio). */
export async function walkDelete(db: Db, b: Obj) {
  let ids: string[] = [];
  if (b.todos) {
    const { data } = await db.from("passeio_passeios").select("id").eq("status", "finalizado").limit(500);
    ids = (data ?? []).map((p) => p.id);
  } else {
    const { data } = await db.from("passeio_passeios").select("id, status").eq("id", String(b.passeio_id ?? "")).maybeSingle();
    if (!data) throw new HttpError(404, "Passeio não encontrado.");
    if (data.status !== "finalizado") throw new HttpError(400, "Finalize o passeio antes de excluir.");
    ids = [data.id];
  }
  for (const id of ids) {
    await mediaPurge(db, id);
    await db.from("passeio_agendamentos").update({ passeio_id: null }).eq("passeio_id", id);
    await db.from("passeio_passeios").delete().eq("id", id); // pontos e fotos saem junto (on delete cascade)
  }
  return { ok: true, excluidos: ids.length };
}

/** Segurança do espaço: fotos de passeio finalizado há mais de 7 dias saem sozinhas. */
async function faxina(db: Db) {
  const { data } = await db.from("passeio_passeios").select("id").eq("status", "finalizado").eq("midias_apagadas", false)
    .lt("finalizado_em", new Date(Date.now() - 7 * 86400_000).toISOString()).limit(20);
  for (const p of data ?? []) await mediaPurge(db, p.id);
}

// ---------------------------------------------------------------- avisos no celular do passeador
/** Manda um aviso para todos os aparelhos do passeador que ligaram os avisos. */
export async function avisarPasseador(db: Db, title: string, body: string) {
  const { data } = await db.from("passeio_push").select("id, endpoint, p256dh, auth").limit(20);
  for (const s of data ?? []) {
    const r = await sendWebPush(db, s, { title, body, url: "/passeios?painel" });
    if (r === "gone") await db.from("passeio_push").delete().eq("id", s.id);
  }
}

export async function pushKey(db: Db) {
  return { key: await pushPublicKey(db) };
}

export async function pushSubscribe(db: Db, b: Obj) {
  const sub = (b.sub ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new HttpError(400, "Inscrição inválida.");
  await db.from("passeio_push").upsert({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth }, { onConflict: "endpoint" });
  await avisarPasseador(db, "Avisos ligados ✅", "Quando alguém marcar um passeio, o aviso chega aqui.");
  return { ok: true };
}

export async function pushUnsubscribe(db: Db, b: Obj) {
  await db.from("passeio_push").delete().eq("endpoint", String(b.endpoint ?? ""));
  return { ok: true };
}
