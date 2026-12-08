// Produto do dia (pedido do dono em 08/12/2026): 2 vezes por dia, às 11h e às 19h de Brasília, um produto do site
// vira post no feed (a melhor foto = capa do produto) + story no Instagram. Gira por todos os produtos publicados com
// estoque: quem está há mais tempo sem post vem primeiro e, no empate, o mais vendido nos últimos 120 dias.
// Liga/desliga: brand_settings.product_daily. Histórico: tabela product_daily. Respeita "Exigir minha aprovação".
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ns, storeFor, txt } from "./nuvemshop.ts";
import { productCaption } from "./products.ts";

const SLOTS = [11, 19]; // horas de Brasília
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
export async function nextProduct(db: SupabaseClient, userId: string) {
  const store = await storeFor(db, userId);
  if (!store) return null;
  const [items, sold] = await Promise.all([catalog(store.token, store.storeId), salesRank(store.token, store.storeId)]);
  if (!items.length) return null;
  const { data: hist } = await db.from("product_daily").select("product_id,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(2000);
  const last = new Map<number, string>();
  for (const h of hist ?? []) if (!last.has(Number(h.product_id))) last.set(Number(h.product_id), h.created_at);
  for (const p of items) p.sold = sold.get(p.id) ?? 0;
  items.sort((a, b) => (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? "") || b.sold - a.sold);
  return items[0];
}

/** Cria o post do feed + o story de um produto. */
export async function postProduct(db: SupabaseClient, userId: string, p: P, when = new Date(Date.now() + 60_000)) {
  const { data: settings } = await db.from("brand_settings").select("*").eq("user_id", userId).maybeSingle();
  const approval = settings?.approval_required ?? true;
  const status = approval ? "pending_approval" : "scheduled";
  const caption = await productCaption({ ...settings, default_cta: "Comente QUERO que eu te mando o link e o valor no direct 👇" }, { name: p.name, images: [p.image], url: p.url, price: p.price, description: p.description });
  const base = { user_id: userId, platforms: ["instagram"], status, created_by: "agent", options: { product: { id: p.id, name: p.name, url: p.url, price: p.price }, source: "product_daily" } };
  const { data: post, error } = await db.from("posts").insert({
    ...base, title: `Produto do dia: ${p.name}`, kind: "image", caption, media: [{ url: p.image, type: "image" }],
    scheduled_at: when.toISOString(), notes: `Produto do dia (feed). ${p.url}`,
  }).select("id").single();
  if (error) throw error;
  const { data: story } = await db.from("posts").insert({
    ...base, title: `Story: ${p.name}`, kind: "story", caption: `${p.name}${p.price ? ` · ${p.price}` : ""}`, media: [{ url: p.image, type: "image" }],
    scheduled_at: new Date(when.getTime() + 5 * 60_000).toISOString(), notes: `Produto do dia (story). ${p.url}`,
  }).select("id").single();
  return { post_id: post.id as string, story_id: (story?.id ?? null) as string | null, status };
}

/** Cron: no horário de cada slot (ou logo depois, se o cron atrasou) posta o produto do slot; um slot por rodada. */
export async function runProductDaily(db: SupabaseClient) {
  const now = brt();
  const hour = now.getUTCHours();
  const slot = [...SLOTS].reverse().find((h) => hour >= h);
  if (slot == null || hour > slot + 3) return [];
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
      const p = await nextProduct(db, u.user_id);
      if (!p) { await db.from("product_daily").delete().eq("id", row.id); continue; }
      const r = await postProduct(db, u.user_id, p);
      await db.from("product_daily").update({ product_id: p.id, product_name: p.name, post_id: r.post_id, story_id: r.story_id }).eq("id", row.id);
      out.push({ user: u.user_id, product: p.name, ...r });
    } catch (e) {
      await db.from("product_daily").delete().eq("id", row.id);
      out.push({ user: u.user_id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
