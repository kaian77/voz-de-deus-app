// Produto do dia (pedido do dono em 08/12/2026): todo dia 2 posts no feed nos melhores horários do perfil
// (13h e 19h de Brasília, os que mais engajam nos últimos 50 posts) e 3 stories (manhã 9h, tarde 15h, noite 21h).
// Feed: gira por todos os produtos publicados com estoque (foto = capa do site); quem está há mais tempo sem post vem
// primeiro e, no empate, o mais vendido nos últimos 120 dias. Story: produto sorteado, só para movimentar.
// Liga/desliga: brand_settings.product_daily. Histórico: tabela product_daily. Respeita "Exigir minha aprovação".
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ns, storeFor, txt } from "./nuvemshop.ts";
import { productCaption } from "./products.ts";
import { storyFrame } from "./story-frame.ts";

const FEED = [13, 19]; // horas de Brasília
const STORY = [9, 15, 21];
const SLOTS = [...FEED, ...STORY].sort((a, b) => a - b);
const brt = (d = new Date()) => new Date(d.getTime() - 3 * 3600_000);

// deno-lint-ignore no-explicit-any
type P = { id: number; name: string; image: string; url: string; price?: string; description?: string; sold: number };

async function catalog(token: string, storeId: string): Promise<P[]> {
  const out: P[] = [];
  for (let page = 1; page <= 15; page++) {
    // deno-lint-ignore no-explicit-any
    const list = await ns<any[]>(token, storeId, `products?per_page=200&page=${page}&published=true`).catch(() => []);
    if (!Array.isArray(list) || !list.length) break;
    for (const p of list) {
      const vs = p.variants ?? [];
      const stock = vs.some((v: any) => v.stock == null) ? Infinity : vs.reduce((s: number, v: any) => s + Number(v.stock ?? 0), 0);
      const img = p.images?.[0]?.src;
      if (!img || stock <= 0) continue;
      const prices = vs.map((v: any) => Number(v.promotional_price || v.price)).filter((n: number) => n > 0);
      out.push({
        id: p.id, name: txt(p.name), image: img, url: p.canonical_url, sold: 0,
        price: prices.length ? `R$ ${Math.min(...prices).toFixed(2).replace(".", ",")}` : undefined,
        description: txt(p.description).replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").slice(0, 800),
      });
    }
    if (list.length < 200) break;
  }
  return out;
}

async function salesRank(token: string, storeId: string) {
  const since = new Date(Date.now() - 120 * 86400_000).toISOString();
  const sold = new Map<number, number>();
  for (let page = 1; page <= 5; page++) {
    // deno-lint-ignore no-explicit-any
    const list = await ns<any[]>(token, storeId, `orders?per_page=200&page=${page}&payment_status=paid&created_at_min=${encodeURIComponent(since)}`).catch(() => []);
    if (!Array.isArray(list) || !list.length) break;
    for (const o of list) for (const it of o.products ?? []) sold.set(Number(it.product_id), (sold.get(Number(it.product_id)) ?? 0) + Number(it.quantity ?? 1));
    if (list.length < 200) break;
  }
  return sold;
}

/** Escolhe o próximo produto: mais tempo sem post primeiro (nunca postado = primeiro), depois o mais vendido. */
export async function nextProduct(db: SupabaseClient, userId: string, random = false) {
  const store = await storeFor(db, userId);
  if (!store) return null;
  const [items, sold] = await Promise.all([catalog(store.token, store.storeId), salesRank(store.token, store.storeId)]);
  if (!items.length) return null;
  if (random) return items[Math.floor(Math.random() * items.length)];
  const { data: hist } = await db.from("product_daily").select("product_id,created_at").eq("user_id", userId).in("slot", FEED).order("created_at", { ascending: false }).limit(2000);
  const last = new Map<number, string>();
  for (const h of hist ?? []) if (!last.has(Number(h.product_id))) last.set(Number(h.product_id), h.created_at);
  for (const p of items) p.sold = sold.get(p.id) ?? 0;
  items.sort((a, b) => (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? "") || b.sold - a.sold);
  return items[0];
}

/** Cria o post do feed (story = false) ou o story de um produto. */
export async function postProduct(db: SupabaseClient, userId: string, p: P, story = false, when = new Date(Date.now() + 60_000)) {
  const { data: settings } = await db.from("brand_settings").select("*").eq("user_id", userId).maybeSingle();
  const approval = settings?.approval_required ?? true;
  const status = approval ? "pending_approval" : "scheduled";
  const base = { user_id: userId, platforms: ["instagram"], status, created_by: "agent", scheduled_at: when.toISOString(), media: [{ url: p.image, type: "image" }], options: { product: { id: p.id, name: p.name, url: p.url }, source: "product_daily" } };
  if (story) {
    // A capa do site é quadrada: o Instagram cortava para a tela em pé e o pin saía enorme e cortado.
    // O story vai montado em pé (foto inteira no meio, a mesma foto desfocada no fundo); se falhar, vai a capa mesmo.
    const framed = await (async () => {
      const res = await fetch(p.image);
      if (!res.ok) throw new Error(`foto ${res.status}`);
      const jpg = await storyFrame(new Uint8Array(await res.arrayBuffer()));
      const path = `${userId}/stories/${Date.now()}-${p.id}.jpg`;
      const { error } = await db.storage.from("media").upload(path, jpg, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      return db.storage.from("media").getPublicUrl(path).data.publicUrl;
    })().catch((e) => { console.error("story em pé:", e instanceof Error ? e.message : e); return null; });
    if (framed) base.media = [{ url: framed, type: "image" }];
    const { data, error } = await db.from("posts").insert({ ...base, title: `Story: ${p.name}`, kind: "story", caption: p.name, notes: `Story do dia. ${p.url}` }).select("id").single();
    if (error) throw error;
    return { post_id: null, story_id: data.id as string, status };
  }
  // Sem preço na legenda nem no direct (pedido do dono)
  const caption = await productCaption({ ...settings, no_price: true, default_cta: "Comente QUERO que eu te mando o link no direct 👇" }, { name: p.name, images: [p.image], url: p.url, description: p.description });
  const { data, error } = await db.from("posts").insert({ ...base, title: `Produto do dia: ${p.name}`, kind: "image", caption, notes: `Produto do dia (feed). ${p.url}` }).select("id").single();
  if (error) throw error;
  return { post_id: data.id as string, story_id: null, status };
}

/** Cron: no horário de cada slot (ou logo depois, se o cron atrasou) posta o produto do slot; um slot por rodada. */
export async function runProductDaily(db: SupabaseClient) {
  const now = brt();
  const hour = now.getUTCHours();
  const slot = [...SLOTS].reverse().find((h) => hour >= h);
  if (slot == null || hour > slot + 2) return [];
  const day = now.toISOString().slice(0, 10);
  const { data: users } = await db.from("brand_settings").select("user_id").eq("product_daily", true);
  const out = [];
  for (const u of users ?? []) {
    const { data: ig } = await db.from("social_accounts").select("id").eq("user_id", u.user_id).eq("platform", "instagram").limit(1);
    if (!ig?.length) continue;
    // reserva o slot antes de chamar a IA (rodadas seguidas do cron não duplicam)
    const { data: row, error } = await db.from("product_daily").insert({ user_id: u.user_id, day, slot, product_id: 0 }).select("id").single();
    if (error || !row) continue;
    try {
      const story = STORY.includes(slot);
      const p = await nextProduct(db, u.user_id, story);
      if (!p) { await db.from("product_daily").delete().eq("id", row.id); continue; }
      const r = await postProduct(db, u.user_id, p, story);
      await db.from("product_daily").update({ product_id: p.id, product_name: p.name, post_id: r.post_id, story_id: r.story_id }).eq("id", row.id);
      out.push({ user: u.user_id, product: p.name, ...r });
    } catch (e) {
      await db.from("product_daily").delete().eq("id", row.id);
      out.push({ user: u.user_id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
