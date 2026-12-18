// Sincronização da loja Nuvemshop com o Mercado Livre, em lote e em segundo plano: cada produto da loja
// atualiza o anúncio que já existe (fotos da loja, descrição no padrão do lojista, estoque) ou vira um anúncio novo.
// A fila fica em social_accounts.meta.ml_sync da conta do Mercado Livre e o cron processa alguns por minuto.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ns, storeFor, txt } from "./nuvemshop.ts";
import { ML_LOOKUP_FIELDS, mlSellerItems, mlTokenFor } from "./mercadolivre.ts";
import { norm, publishToMercadoLivre } from "./marketplaces.ts";
import { dispatchRender } from "./product-video.ts";
import { requeueShopee } from "./shopee-sync.ts";

/** Produtos por rodada do cron (cada um faz várias chamadas ao ML). */
const PER_RUN = 3;

type SyncResult = {
  id: number; name: string; ml_id?: string; status?: string; updated?: boolean; error?: string; reason?: string;
  /** Produto com opções (atributo "Modelo"): um anúncio por modelo, todos no mesmo grupo (family_name) */
  models?: { value: string; ml_id: string }[];
};

/**
 * Opções que o cliente escolhe no site pelo atributo "Modelo" (Vereador × Vereadora). Vazio = produto sem opções
 * (ou com outro atributo, como "Cor" prata/dourado, que segue no anúncio único da 1ª variação).
 */
// deno-lint-ignore no-explicit-any
export function modelOptions(p: any) {
  // deno-lint-ignore no-explicit-any
  const idx = (p.attributes ?? []).findIndex((a: any) => /^modelo$/i.test(txt(a?.pt ?? a).trim()));
  if (idx < 0 || (p.variants ?? []).length < 2) return [];
  // deno-lint-ignore no-explicit-any
  return (p.variants as any[]).map((v) => ({ value: txt(v.values?.[idx]?.pt ?? v.values?.[idx] ?? "").trim(), variant: v })).filter((o) => o.value);
}

/** Nome do anúncio de um modelo: "Pin Vereador / Vereadora - Brasão" → "Pin Vereadora - Brasão". */
export function modelName(name: string, value: string) {
  const swapped = name.replace(/\b[\p{L}]+\s*\/\s*[\p{L}]+\b/u, value);
  return swapped !== name ? swapped : `${name} - ${value}`;
}
export type MlSync = {
  started_at: string;
  finished_at?: string | null;
  total: number;
  queue: number[];
  done: SyncResult[];
  errors: SyncResult[];
  skipped: SyncResult[];
  /** Produtos tirados da fila pela rodada em andamento (voltam para a fila se ela morrer no meio) */
  inflight?: { ids: number[]; at: string } | null;
  /** Quantas vezes cada produto já voltou para a fila */
  retries?: Record<string, number>;
};

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', lt: "<", gt: ">", ordm: "º", ordf: "ª", ndash: "–", mdash: "—", hellip: "…", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ccedil: "ç", Ccedil: "Ç" };
for (const [v, marks] of Object.entries({ a: "acute grave circ tilde uml", e: "acute grave circ uml", i: "acute grave circ uml", o: "acute grave circ tilde uml", u: "acute grave circ uml" })) {
  const accents: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", tilde: "̃", uml: "̈" };
  for (const m of marks.split(" ")) {
    ENTITIES[v + m] = (v + accents[m]).normalize("NFC");
    ENTITIES[v.toUpperCase() + m] = (v.toUpperCase() + accents[m]).normalize("NFC");
  }
}

/** HTML da Nuvemshop em texto corrido (sem tags, entidades decodificadas). */
function plain(html: string) {
  return html.replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    // Entidade desconhecida (ex.: &zwj; dos emojis compostos) sai: o ML recusa a descrição com "&...;"
    .replace(/&([a-zA-Z]+);/g, (_, n) => ENTITIES[n] ?? "")
    .replace(/\s+/g, " ").trim();
}

/** Nome do pin sem "Pin", sem "(Metal Esmaltado)" e sem o subtítulo: "Zé Bioquímico". */
export function pinModel(name: string) {
  return name.replace(/\([^)]*\)/g, "").split(" - ")[0].replace(/^\s*(pin|broche|botton)\s+/i, "").trim() || name.trim();
}

/** SKU no padrão do lojista: PIN-ZE-GOTINHA-VETERINARIO. */
export function pinSku(name: string) {
  return "PIN-" + pinModel(name).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** O ML não aceita links nem contatos na descrição: tira as frases que têm. */
const noContacts = (s: string) =>
  s.split(/(?<=[.!?])\s+/)
    .filter((f) => !/https?:\/\/|www\.|\.com(\.br)?\b|@\w|whats ?app|\(\d{2}\)/i.test(f))
    .join(" ").replace(/\s+/g, " ").trim();

/** Primeiras frases do texto, até ~`max` caracteres. */
function firstSentences(text: string, max = 700) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "));
  return end > 200 ? cut.slice(0, end + 1) : cut.trimEnd() + "…";
}

export const isKit = (name: string) => /^\s*(kit|combo)\b/i.test(name);

const NUMBERS: Record<string, number> = {
  dois: 2, duas: 2, "três": 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20,
};

/**
 * Quantos pins vêm no kit: "Kit 10 Pins", "7 Membros", "reúne três modelos" no nome ou na descrição.
 * Sem isso, estima pelo preço cheio dividido pelo preço de um pin avulso.
 */
export function kitUnits(name: string, about: string, fullPrice = 0, pinPrice = 17.99) {
  const n = "(\\d{1,2}|" + Object.keys(NUMBERS).join("|") + ")";
  for (const t of [name, about]) {
    const m = t.match(new RegExp(`(?:^|[^\\p{L}\\d])${n}\\s+(?:\\p{L}+\\s+)?(?:pins|broches|membros|unidades|peças|modelos)(?![\\p{L}])`, "iu"))
      ?? t.match(/\bkit\s+(\d{1,2})\b/i);
    const v = m ? NUMBERS[m[1].toLowerCase()] ?? Number(m[1]) : 0;
    if (v > 1) return v;
  }
  const est = Math.round(fullPrice / pinPrice);
  return est > 1 ? est : null;
}

/** Descrição do anúncio no padrão da Brax Pins Mania para o Mercado Livre. */
export function mlListingDescription(p: { name: string; about: string; theme?: string; units?: number | null }) {
  const short = p.name.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const about = firstSentences(noContacts(p.about));
  const kit = isKit(p.name);
  return [
    `${short.toUpperCase()} – BRAX PINS MANIA`,
    "",
    kit
      ? "Leve sua profissão, causa, paixão ou identidade para o dia a dia com um kit de pins exclusivos da Brax Pins Mania."
      : "Leve sua profissão, causa, paixão ou identidade para o dia a dia com um pin exclusivo da Brax Pins Mania.",
    "",
    about || `O ${short} é uma peça marcante, colecionável e cheia de significado.`,
    "",
    "Produzido em metal de alta resistência com acabamento esmaltado premium, possui excelente definição dos detalhes, cores vivas e acabamento de alta qualidade.",
    "",
    "DESTAQUES DO PRODUTO",
    "- Produto em metal esmaltado",
    "- Acabamento premium",
    "- Alta resistência e durabilidade",
    "- Design exclusivo",
    "- Ideal para presentear ou colecionar",
    "- Excelente para profissionais, estudantes e apaixonados pelo tema",
    "- Produto original Brax Pins Mania",
    "",
    "ONDE USAR",
    "Perfeito para:",
    ...["Jalecos", "Uniformes", "Crachás", "Cordões", "Mochilas", "Bolsas", "Bonés", "Jaquetas", "Coleções de pins"].map((w) => `- ${w}`),
    "",
    "ESPECIFICAÇÕES",
    kit ? "Produto: Kit de pins / broches" : "Produto: Pin / Broche",
    "Material: Metal esmaltado",
    "Marca: Brax Pins Mania",
    ...(p.theme ? [`Tema: ${p.theme}`] : []),
    "Cor predominante: Multicolorido",
    kit ? (p.units ? `Quantidade: kit com ${p.units} pins` : "Quantidade: 1 kit") : "Quantidade: 1 unidade",
    "Condição: Novo",
    "Origem: Nacional",
    "",
    "CONTEÚDO DA EMBALAGEM",
    kit ? (p.units ? `- ${p.units} pins (${short})` : `- 1 ${short} (pins conforme as fotos)`) : `- 1 ${short}`,
    "",
    "IMPORTANTE",
    "As cores podem apresentar pequenas variações dependendo da configuração da tela utilizada.",
    "Produto enviado cuidadosamente embalado para preservar seu acabamento.",
    "",
    "MODELO EXCLUSIVO – POUCAS UNIDADES DISPONÍVEIS.",
    "Alguns modelos são produzidos em quantidades limitadas e podem não retornar ao estoque após esgotarem. Se gostou, aproveite enquanto está disponível.",
  ].join("\n");
}

async function mlAccount(db: SupabaseClient, userId: string) {
  const { data } = await db.from("social_accounts").select("*").eq("user_id", userId).eq("platform", "mercadolivre").order("connected_at").limit(1).maybeSingle();
  return data;
}

/** Grava o estado relendo o meta atual (a análise de preços também escreve nele). */
async function saveSync(db: SupabaseClient, accountId: string, sync: MlSync) {
  const { data } = await db.from("social_accounts").select("meta").eq("id", accountId).single();
  await db.from("social_accounts").update({ meta: { ...(data?.meta ?? {}), ml_sync: sync } }).eq("id", accountId);
}

/** Registra o resultado de um produto no estado atual (outra rodada pode ter mexido na fila enquanto esta rodava). */
async function record(db: SupabaseClient, accountId: string, id: number, r: { done?: SyncResult; error?: SyncResult; skipped?: SyncResult }) {
  const { data } = await db.from("social_accounts").select("meta").eq("id", accountId).single();
  const sync = data?.meta?.ml_sync as MlSync | undefined;
  if (!sync) return 0;
  if (r.done) sync.done.push(r.done);
  if (r.error) sync.errors.push(r.error);
  if (r.skipped) sync.skipped.push(r.skipped);
  if (sync.inflight) sync.inflight.ids = sync.inflight.ids.filter((x) => x !== id);
  if (!sync.queue.length && !sync.inflight?.ids.length && !sync.finished_at) sync.finished_at = new Date().toISOString();
  await db.from("social_accounts").update({ meta: { ...data!.meta, ml_sync: sync } }).eq("id", accountId);
  return sync.queue.length;
}

/** Coloca todos os produtos publicados da loja na fila de sincronização. */
export async function startMlSync(db: SupabaseClient, userId: string) {
  const acc = await mlAccount(db, userId);
  if (!acc) throw new Error("Conecte o Mercado Livre em Contas");
  const store = await storeFor(db, userId);
  if (!store) throw new Error("Conecte a Nuvemshop em Contas");
  const products = await storeProducts(store.token, store.storeId);
  const ids = products.map((p) => p.id);
  const photos = await queuePhotos(db, userId, products);
  const sync: MlSync = { started_at: new Date().toISOString(), finished_at: null, total: ids.length, queue: ids, done: [], errors: [], skipped: [] };
  await saveSync(db, acc.id, sync);
  return { total: ids.length, photos, minutes: Math.ceil(ids.length / PER_RUN) };
}

/** Anúncio bloqueado pelo ML (forbidden) com nome parecido: criar outro daria nova infração de duplicado. */
function blockedTwin(items: { id: string; title: string; family_name?: string | null; status?: string; sub_status?: string[] }[], name: string) {
  const words = new Set(norm(name));
  const hit = items.find((i) => {
    if (i.status === "closed" || !i.sub_status?.includes("forbidden")) return false;
    const w = new Set(norm(i.family_name ?? i.title));
    const common = [...w].filter((x) => words.has(x)).length;
    return common / Math.min(w.size, words.size || 1) >= 0.8;
  });
  return hit?.id ?? null;
}

/** Põe os kits e combos da loja na fila (eles ficavam de fora da sincronização). */
export async function queueKits(db: SupabaseClient, userId: string) {
  const acc = await mlAccount(db, userId);
  if (!acc) throw new Error("Conecte o Mercado Livre em Contas");
  const store = await storeFor(db, userId);
  if (!store) throw new Error("Conecte a Nuvemshop em Contas");
  const kits = (await storeProducts(store.token, store.storeId)).filter((p) => isKit(p.name));
  await queuePhotos(db, userId, kits);
  const sync = (acc.meta?.ml_sync as MlSync | undefined) ??
    { started_at: new Date().toISOString(), finished_at: null, total: 0, queue: [], done: [], errors: [], skipped: [] };
  const ids = kits.map((p) => p.id);
  sync.queue = [...sync.queue.filter((id) => !ids.includes(id)), ...ids];
  sync.skipped = sync.skipped.filter((s) => !ids.includes(s.id));
  sync.finished_at = null;
  sync.total += ids.length;
  await saveSync(db, acc.id, sync);
  return { queued: ids.length, kits: kits.map((p) => p.name) };
}

/** Mesmo pin (ex.: produto cadastrado duas vezes na loja) tem a mesma chave e pode dividir o anúncio. */
const pinKey = (name: string) => [...new Set(norm(name))].sort().join(" ");

/** Dono de cada anúncio: o produto mais antigo da loja gravado nele (o anúncio veio antes dos pins novos). */
function listingOwners(sync: MlSync) {
  const owners = new Map<string, SyncResult>();
  for (const d of sync.done) {
    const cur = d.ml_id ? owners.get(d.ml_id) : undefined;
    if (d.ml_id && (!cur || d.id < cur.id)) owners.set(d.ml_id, d);
  }
  return owners;
}

/** Anúncios que são de outro pin: o produto não pode ser gravado neles (SKU ou nome parecido levariam para lá). */
function foreignListings(sync: MlSync, id: number, name: string) {
  const key = pinKey(name);
  return [...listingOwners(sync)].filter(([, o]) => o.id !== id && pinKey(o.name) !== key).map(([mlId]) => mlId);
}

/** Pins diferentes que caíram no mesmo anúncio. */
function sharedListings(sync: MlSync) {
  const groups = new Map<string, SyncResult[]>();
  for (const d of sync.done) {
    if (!d.ml_id) continue;
    const g = groups.get(d.ml_id) ?? [];
    if (!g.some((x) => x.id === d.id)) g.push(d);
    groups.set(d.ml_id, g);
  }
  return [...groups].filter(([, g]) => new Set(g.map((d) => pinKey(d.name))).size > 1)
    .map(([ml_id, g]) => ({ ml_id, products: g.sort((a, b) => a.id - b.id) })); // o dono primeiro
}

/**
 * Corrige os anúncios que ficaram com dois pins: o dono volta a ter o anúncio com os dados dele
 * e cada outro pin ganha um anúncio próprio.
 */
export async function fixSharedListings(db: SupabaseClient, userId: string) {
  const acc = await mlAccount(db, userId);
  const sync = acc?.meta?.ml_sync as MlSync | undefined;
  if (!acc || !sync) throw new Error("Nenhuma sincronização feita ainda");
  const shared = sharedListings(sync);
  const ids = [...new Set(shared.flatMap((s) => s.products.map((p) => p.id)))]; // o dono vem primeiro em cada grupo
  // O anúncio fica só com o dono; os outros pins saem dele e ganham um próprio na próxima rodada
  const owners = listingOwners(sync);
  sync.done = sync.done.filter((d) => !d.ml_id || !shared.some((s) => s.ml_id === d.ml_id) || pinKey(d.name) === pinKey(owners.get(d.ml_id)!.name));
  sync.queue = [...ids, ...sync.queue.filter((id) => !ids.includes(id))];
  sync.finished_at = null;
  sync.total += ids.length;
  await saveSync(db, acc.id, sync);
  return { queued: ids.length, listings: shared.map((s) => ({ ml_id: s.ml_id, keeps: s.products[0].name, new_listing: s.products.slice(1).map((p) => p.name) })) };
}

/** Último resultado de cada produto (um produto refeito aparece várias vezes em done). */
function latestDone(sync: MlSync) {
  return [...new Map(sync.done.map((d) => [d.id, d])).values()];
}

/**
 * Refaz os produtos cujo anúncio não ficou certo: o ML devolveu aviso ao atualizar
 * (ex.: 409 em foto/atributos) ou o anúncio continua parado esperando correção.
 */
export async function retryMlProblems(db: SupabaseClient, userId: string) {
  const acc = await mlAccount(db, userId);
  const sync = acc?.meta?.ml_sync as MlSync | undefined;
  if (!acc || !sync) throw new Error("Nenhuma sincronização feita ainda");
  const token = await mlTokenFor(db, acc.id);
  const items = await mlSellerItems(token, acc.external_id, 1000, "", ML_LOOKUP_FIELDS);
  const stuck = new Set(items.filter((i) => i.status !== "closed" && i.sub_status?.includes("waiting_for_patch")).map((i) => i.id));
  const latest = latestDone(sync);
  const ids = latest.filter((d) => (d.error && !/caixa misteriosa/i.test(d.name)) || (d.ml_id && stuck.has(d.ml_id))).map((d) => d.id);
  sync.queue = [...ids, ...sync.queue.filter((id) => !ids.includes(id))];
  sync.finished_at = null;
  sync.total += ids.length;
  sync.errors = sync.errors.filter((e) => e.id === 0 ? false : !latest.some((d) => d.id === e.id)); // erros já resolvidos saem
  await saveSync(db, acc.id, sync);
  return { queued: ids.length, minutes: Math.ceil(ids.length / PER_RUN) };
}

/** Estado da sincronização (para o app e o Claude). */
export async function mlSyncStatus(db: SupabaseClient, userId: string) {
  const acc = await mlAccount(db, userId);
  const sync = acc?.meta?.ml_sync as MlSync | undefined;
  if (!sync) return { running: false };
  const photos: Record<string, number> = {};
  for (const status of ["queued", "done", "failed"]) {
    const { count } = await db.from("ml_photos").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", status);
    photos[status] = count ?? 0;
  }
  return {
    photos,
    running: sync.queue.length > 0 || !!sync.inflight?.ids.length,
    total: sync.total,
    remaining: sync.queue.length,
    updated: sync.done.filter((d) => d.updated).length,
    created: sync.done.filter((d) => !d.updated).length,
    // Produtos da loja que caíram no mesmo anúncio (nome quase igual ou SKU repetido): só um deles fica no ML
    shared: sharedListings(sync).map((s) => ({ ml_id: s.ml_id, products: s.products.map((p) => p.name) })),
    // Avisos do ML ao atualizar (foto, atributos, reativar recusados): o anúncio pode ter ficado como estava
    warnings: latestDone(sync).filter((d) => d.error).map((d) => ({ name: d.name, ml_id: d.ml_id, status: d.status, warning: d.error })),
    skipped: sync.skipped,
    errors: sync.errors,
    started_at: sync.started_at,
    finished_at: sync.finished_at,
  };
}

/** Rodada do cron: processa alguns produtos da fila de cada conta. */
export async function runMlSync(db: SupabaseClient) {
  const { data: accounts } = await db.from("social_accounts").select("id,user_id,external_id,meta").eq("platform", "mercadolivre");
  const out: unknown[] = [];
  for (const acc of accounts ?? []) {
    const sync = acc.meta?.ml_sync as MlSync | undefined;
    if (!sync) continue;
    const errors: SyncResult[] = [];
    // Rodada anterior morreu no meio (tempo/CPU da função): devolve os produtos dela para a fila; na 3ª vez, vira erro
    if (sync.inflight?.ids.length) {
      if (Date.now() - new Date(sync.inflight.at).getTime() < 3 * 60_000) continue; // ainda pode estar rodando
      sync.retries ??= {};
      const back: number[] = [];
      for (const id of sync.inflight.ids) {
        sync.retries[id] = (sync.retries[id] ?? 0) + 1;
        if (sync.retries[id] >= 3) errors.push({ id, name: String(id), error: "A rodada parou no meio 3 vezes com este produto" });
        else back.push(id);
      }
      sync.errors.push(...errors);
      sync.queue = [...back, ...sync.queue];
      sync.inflight = null;
    }
    if (!sync.queue.length) {
      if (!sync.finished_at) {
        sync.finished_at = new Date().toISOString();
        await saveSync(db, acc.id, sync);
      }
      continue;
    }
    // Tira da fila antes de processar: se a rodada demorar, a próxima não pega os mesmos produtos
    const batch = sync.queue.slice(0, PER_RUN);
    sync.queue = sync.queue.slice(PER_RUN);
    sync.inflight = { ids: batch, at: new Date().toISOString() };
    await saveSync(db, acc.id, sync);

    let remaining = sync.queue.length;
    try {
      const store = await storeFor(db, acc.user_id);
      if (!store) throw new Error("Nuvemshop desconectada");
      const token = await mlTokenFor(db, acc.id);
      const sellerItems = await mlSellerItems(token, acc.external_id, 1000, "", ML_LOOKUP_FIELDS);
      for (const id of batch) {
        let name = String(id);
        try {
          // deno-lint-ignore no-explicit-any
          const p = await ns<any>(store.token, store.storeId, `products/${id}`);
          name = txt(p.name);
          // deno-lint-ignore no-explicit-any
          const v: any = p.variants?.[0] ?? {};
          const kit = isKit(name);
          // Preço cheio: é com ele que a regra de preço foi descoberta. Kit usa o preço que o cliente paga no site
          // (os kits vivem em promoção; com o preço cheio sairiam bem mais caros no ML do que no site).
          const price = Number((kit && Number(v.promotional_price) > 0 ? v.promotional_price : v.price) || 0);
          // deno-lint-ignore no-explicit-any
          let images: string[] = (p.images ?? []).map((i: any) => i.src).filter(Boolean);
          // Capa temática aplicada pelo Studio: no ML a capa sai da foto de fundo branco (2ª) com o pin grande, e a
          // temática vai como 2ª foto (o ML pune capa com cenário, mas aceita nas outras)
          const { data: themed } = await db.from("store_photo_jobs").select("id").eq("user_id", acc.user_id).eq("product_id", id).eq("status", "applied").limit(1);
          if (themed?.length && images.length > 1) images = [images[1], images[0], ...images.slice(2)];
          const blocked = blockedTwin(sellerItems, name);
          const skip = /\b(caixa misteriosa|surpresa)\b/i.test(name) ? "caixa surpresa é proibida no Mercado Livre"
            : blocked ? `o ML bloqueou um anúncio parecido como duplicado (${blocked}): exclua ele antes`
            : /\bteste\b/i.test(name) ? "produto de teste"
            : !price ? "sem preço"
            : !images.length ? "sem foto"
            : null;
          if (skip) {
            remaining = await record(db, acc.id, id, { skipped: { id, name, reason: skip } });
            continue;
          }
          const photos = await mlReadyImages(db, acc.user_id, images);
          if (photos.wait) {
            remaining = await defer(db, acc.id, id);
            continue;
          }
          const units = kit ? kitUnits(name, plain(txt(p.description)), Number(v.price || 0)) : null;
          // deno-lint-ignore no-explicit-any
          const theme = (p.categories ?? []).map((c: any) => txt(c.name)).filter(Boolean).slice(0, 2).join(", ") || undefined;
          const options = modelOptions(p);
          if (options.length) {
            // Um anúncio por modelo no mesmo grupo: o comprador escolhe Vereador ou Vereadora
            const prev = latestDone(sync).find((d) => d.id === id);
            const models: { value: string; ml_id: string }[] = [];
            const warns: string[] = [];
            let first: { id: string; status?: string } | null = null;
            for (const [i, o] of options.entries()) {
              const ov = o.variant;
              const mName = modelName(name, o.value);
              const known = prev?.models?.find((m) => m.value === o.value)?.ml_id ?? (i === 0 ? prev?.ml_id : undefined);
              const r = await publishToMercadoLivre(db, acc.user_id, {
                name: mName,
                family: name,
                description: mlListingDescription({ name: mName, about: plain(txt(p.description)), theme }),
                images: photos.images,
                ml_ready_pictures: photos.ready,
                price: Number(ov.price || v.price || 0),
                sku: String(ov.sku ?? "").trim() || pinSku(mName),
                stock: ov.stock === null || ov.stock === undefined ? 200 : Math.max(0, Number(ov.stock)),
                // os anúncios dos outros modelos nunca são atualizados com este; o já ligado a este modelo, sim
                exclude_ids: [...foreignListings(sync, id, name), ...models.map((m) => m.ml_id), ...(prev?.models ?? []).filter((m) => m.value !== o.value).map((m) => m.ml_id), ...(i > 0 && prev?.ml_id && !known ? [prev.ml_id] : [])],
              }, sellerItems).catch((e) => { warns.push(`${o.value}: ${e instanceof Error ? e.message : e}`); return null; });
              if (!r) continue;
              models.push({ value: o.value, ml_id: r.id });
              if (!first) first = { id: r.id, status: r.status };
              warns.push(...r.warnings.map((w: string) => `${o.value}: ${w}`));
            }
            remaining = await record(db, acc.id, id, first
              ? { done: { id, name, ml_id: first.id, status: first.status, updated: true, models, ...(warns.length ? { error: warns.join("; ") } : {}) } }
              : { error: { id, name, error: warns.join("; ") || "nenhum modelo publicado" } });
            continue;
          }
          const r = await publishToMercadoLivre(db, acc.user_id, {
            name,
            description: mlListingDescription({ name, about: plain(txt(p.description)), theme, units }),
            kit_units: kit ? units ?? 0 : undefined,
            images: photos.images,
            ml_ready_pictures: photos.ready,
            price,
            sku: String(v.sku ?? "").trim() || pinSku(name),
            // estoque do site (sem controle = 200); 0 deixa o anúncio sem estoque, fora de venda
            stock: v.stock === null || v.stock === undefined ? 200 : Math.max(0, Number(v.stock)),
            exclude_ids: foreignListings(sync, id, name),
          }, sellerItems);
          remaining = await record(db, acc.id, id, {
            done: { id, name, ml_id: r.id, status: r.status, updated: "updated" in r ? r.updated : false, ...(r.warnings.length ? { error: r.warnings.join("; ") } : {}) },
          });
        } catch (e) {
          remaining = await record(db, acc.id, id, { error: { id, name, error: e instanceof Error ? e.message : String(e) } });
        }
      }
    } catch (e) {
      // Falha antes dos produtos (token, loja, lista de anúncios): devolve o lote para a fila e registra o motivo
      const { data } = await db.from("social_accounts").select("meta").eq("id", acc.id).single();
      const cur = data?.meta?.ml_sync as MlSync | undefined;
      if (cur) {
        cur.queue = [...(cur.inflight?.ids ?? []), ...cur.queue];
        cur.inflight = null;
        const msg = e instanceof Error ? e.message : String(e);
        // O mesmo problema a cada minuto (ex.: acesso expirado) fica registrado uma vez só
        if (cur.errors.at(-1)?.error !== msg) cur.errors.push({ id: 0, name: "Rodada", error: msg });
        await saveSync(db, acc.id, cur);
      }
    }
    out.push({ account: acc.id, processed: batch.length, remaining });
  }
  return out;
}

/** Produtos publicados da loja (até 2.000), com as fotos. */
async function storeProducts(token: string, storeId: string) {
  const out: { id: number; name: string; images: string[] }[] = [];
  for (let page = 1; page <= 10; page++) {
    // deno-lint-ignore no-explicit-any
    const list = await ns<any[]>(token, storeId, `products?per_page=200&page=${page}&fields=id,name,published,images`);
    if (!Array.isArray(list) || !list.length) break;
    // deno-lint-ignore no-explicit-any
    for (const p of list.filter((p) => p.published !== false)) out.push({ id: Number(p.id), name: txt(p.name), images: (p.images ?? []).map((i: any) => i.src).filter(Boolean) });
    if (list.length < 200) break;
  }
  return out;
}

/** Fotos por anúncio (o ML aceita até 10; a loja costuma ter poucas). */
const ML_PICTURES = 6;

/** Põe as fotos na fila do workflow que as deixa no padrão do ML (a 1ª vira capa com fundo branco). */
/** O ML quer pelo menos 3 fotos (regra de qualidade UP_PICTURES_QUANTITY_MIN). */
const ML_MIN_PICTURES = 3;

/**
 * Fotos que o anúncio vai ter: capa, as outras da loja e, se a loja tiver menos de 3, fotos geradas
 * da capa (detail = close no pin, angle = pin de lado) até chegar em 3.
 */
function photoPlan(images: string[]) {
  const list = images.slice(0, ML_PICTURES);
  const plan = list.map((src, i) => ({ src, kind: i === 0 ? "cover" : "extra" }));
  for (const kind of ["detail", "angle"]) if (list.length && plan.length < ML_MIN_PICTURES) plan.push({ src: list[0], kind });
  return plan;
}

/** Desde 18/12/2026 (pedido do dono) as fotos vão para o ML idênticas às da loja: nada entra na fila de tratamento. */
const TREAT_PHOTOS = false;

async function queuePhotos(db: SupabaseClient, userId: string, products: { images: string[] }[]) {
  if (!TREAT_PHOTOS) return 0;
  const rows = products.flatMap((p) => photoPlan(p.images).map(({ src, kind }) => ({ user_id: userId, source_url: src, kind })));
  if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("ml_photos").upsert(rows.slice(i, i + 500), { onConflict: "source_url,kind", ignoreDuplicates: true });
    if (error) throw new Error(`fila de fotos: ${error.message}`);
  }
  await dispatchRender("ml-photos.yml");
  return rows.length;
}

/** Quanto tempo a sincronização espera a foto tratada antes de usar a da loja. */
const PHOTO_WAIT_MS = 2 * 3600_000;

/**
 * Fotos do produto para o ML: as tratadas (fundo branco) quando prontas. `wait` = ainda tem foto na fila
 * (a sincronização deixa o produto para depois).
 */
async function mlReadyImages(db: SupabaseClient, userId: string, images: string[]) {
  const list = images.slice(0, ML_PICTURES);
  if (!list.length) return { images: list, ready: false, wait: false };
  // Fotos idênticas às da loja (sem recorte, fundo trocado ou foto gerada); ready = troca as do anúncio já no ar
  if (!TREAT_PHOTOS) return { images: list, ready: true, wait: false };
  const plan = photoPlan(list);
  const { data } = await db.from("ml_photos").select("source_url,kind,status,result_url,created_at").in("source_url", list);
  const rows = data ?? [];
  const row = (p: { src: string; kind: string }) => rows.find((r) => r.source_url === p.src && r.kind === p.kind);
  if (plan.some((p) => !row(p))) {
    await queuePhotos(db, userId, [{ images: list }]); // foto nova na loja (ou foto gerada nova) desde a última vez
    return { images: list, ready: false, wait: true };
  }
  const wait = plan.some((p) => {
    const r = row(p)!;
    return r.status === "queued" && Date.now() - new Date(r.created_at).getTime() < PHOTO_WAIT_MS;
  });
  // Foto da loja sem tratamento vai como está; foto gerada só entra quando pronta
  const out = plan.map((p) => row(p)?.result_url || (p.kind === "cover" || p.kind === "extra" ? p.src : "")).filter(Boolean);
  return { images: out, ready: plan.some((p) => !!row(p)?.result_url), wait };
}

/** Põe produtos da loja de volta na fila da sincronização (na frente). */
export async function requeueProducts(db: SupabaseClient, accountId: string, ids: number[]) {
  const { data } = await db.from("social_accounts").select("meta").eq("id", accountId).single();
  const sync = data?.meta?.ml_sync as MlSync | undefined;
  if (!sync || !ids.length) return 0;
  sync.queue = [...ids, ...sync.queue.filter((id) => !ids.includes(id))];
  sync.finished_at = null;
  sync.total += ids.length;
  await saveSync(db, accountId, sync);
  return ids.length;
}

/** Anúncio do ML → produto da loja (último resultado da sincronização). */
export function storeIdsByListing(sync: MlSync | undefined) {
  const map = new Map<string, number>();
  for (const d of sync?.done ?? []) if (d.ml_id) map.set(d.ml_id, d.id);
  return map;
}

/** Devolve o produto para o fim da fila (esperando as fotos tratadas). */
async function defer(db: SupabaseClient, accountId: string, id: number) {
  const { data } = await db.from("social_accounts").select("meta").eq("id", accountId).single();
  const sync = data?.meta?.ml_sync as MlSync | undefined;
  if (!sync) return 0;
  if (sync.inflight) sync.inflight.ids = sync.inflight.ids.filter((x) => x !== id);
  sync.queue.push(id);
  await db.from("social_accounts").update({ meta: { ...data!.meta, ml_sync: sync } }).eq("id", accountId);
  return sync.queue.length;
}

/**
 * Produto novo na loja (cadastrado pelo Studio ou direto na Nuvemshop) → entra na fila da sincronização
 * e vira anúncio no Mercado Livre no padrão da marca. Liga/desliga: brand_settings.marketplace_autopublish.
 * Na primeira vez só guarda os produtos que já existem (esses a sincronização completa cobre).
 */
export async function watchNewProducts(db: SupabaseClient) {
  const { data: accounts } = await db.from("social_accounts").select("id,user_id,meta").eq("platform", "mercadolivre");
  const out: unknown[] = [];
  for (const acc of accounts ?? []) {
    const { data: settings } = await db.from("brand_settings").select("marketplace_autopublish").eq("user_id", acc.user_id).maybeSingle();
    if (!settings?.marketplace_autopublish) continue;
    try {
      const store = await storeFor(db, acc.user_id);
      if (!store) continue;
      const products = await storeProducts(store.token, store.storeId);
      const ids = products.map((p) => p.id);
      if (!ids.length) continue; // loja fora do ar: não zera a lista de conhecidos
      const { data } = await db.from("social_accounts").select("meta").eq("id", acc.id).single();
      const meta = data?.meta ?? {};
      const known: number[] | undefined = Array.isArray(meta.ml_known) ? meta.ml_known : undefined;
      const fresh = known ? ids.filter((id) => !known.includes(id)) : [];
      let sync = meta.ml_sync as MlSync | undefined;
      if (fresh.length) {
        const queued = new Set([...(sync?.queue ?? []), ...(sync?.inflight?.ids ?? [])]);
        const add = fresh.filter((id) => !queued.has(id));
        sync = sync
          ? { ...sync, total: sync.total + add.length, queue: [...sync.queue, ...add], finished_at: null, done: sync.done.slice(-300) }
          : { started_at: new Date().toISOString(), finished_at: null, total: add.length, queue: add, done: [], errors: [], skipped: [] };
        await queuePhotos(db, acc.user_id, products.filter((p) => add.includes(p.id))).catch((e) => console.error("fotos ML", e));
        out.push({ account: acc.id, queued: add });
        // produto novo também vai para a Shopee
        await requeueShopee(db, acc.user_id, add, true).catch((e) => console.error("Shopee novos", e));
      }
      await db.from("social_accounts").update({
        meta: { ...meta, ml_known: [...new Set([...(known ?? []), ...ids])], ...(sync ? { ml_sync: sync } : {}) },
      }).eq("id", acc.id);
    } catch (e) {
      out.push({ account: acc.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
