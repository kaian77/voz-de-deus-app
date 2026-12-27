// Teste da API de Clips (vídeo) do Mercado Livre pelo GitHub Actions (workflow "ML clips"):
//   deno run -A scripts/ml-clips.ts probe  → mostra o que a API responde para os vídeos de um anúncio e tenta subir um vídeo de teste
import { adminClient } from "../supabase/functions/_shared/util.ts";
import { ml, mlTokenFor } from "../supabase/functions/_shared/mercadolivre.ts";

const db = adminClient();
const API = "https://api.mercadolibre.com";
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ");
const words = (s: string) => new Set(norm(s).split(/\s+/).filter((w) => w.length > 3 && !["metal", "esmaltado", "edicao"].includes(w)));

const { data: accounts } = await db.from("social_accounts").select("id,user_id,meta,external_id").eq("platform", "mercadolivre");
const acc = accounts?.[0];
if (!acc) throw new Error("sem conta do ML");
const token = await mlTokenFor(db, acc.id);
const call = async (method: string, path: string, body?: BodyInit) => {
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body });
  const text = await res.text();
  console.log(`${method} ${path} → ${res.status} ${text.slice(0, 600)}`);
  return { status: res.status, text };
};

if (Deno.args[0] === "modelos") {
  // Produto com opções para o cliente escolher (Vereador × Vereadora): atributo "Modelo" no site, estoque dividido,
  // tira o aviso "informe se é ..." da descrição e manda o produto de novo para o ML e a Shopee (um anúncio por modelo
  // no ML, variação "Modelo" na Shopee). arg: "id:Vereador,Vereadora;id:Prefeito,Prefeita"
  const { ns, storeFor } = await import("../supabase/functions/_shared/nuvemshop.ts");
  const { requeueProducts, pinSku } = await import("../supabase/functions/_shared/ml-sync.ts");
  const { requeueShopee } = await import("../supabase/functions/_shared/shopee-sync.ts");
  const store = await storeFor(db, acc.user_id);
  if (!store) throw new Error("sem loja");
  const ids: number[] = [];
  for (const part of String(Deno.args[1] ?? "").split(";").map((x) => x.trim()).filter(Boolean)) {
    const [idTxt, list] = part.split(":");
    const id = Number(idTxt);
    const values = list.split(",").map((x) => x.trim()).filter(Boolean);
    // deno-lint-ignore no-explicit-any
    const p = await ns<any>(store.token, store.storeId, `products/${id}`);
    const name = p.name?.pt ?? p.name;
    // deno-lint-ignore no-explicit-any
    const vs: any[] = p.variants ?? [];
    console.log(name, "| variações:", vs.map((v) => ({ id: v.id, values: v.values, stock: v.stock, sku: v.sku, price: v.price })), "| atributos:", JSON.stringify(p.attributes));
    // deno-lint-ignore no-explicit-any
    const already = (p.attributes ?? []).some((a: any) => /^modelo$/i.test(String(a?.pt ?? a)));
    if (!already) {
      const base = vs[0];
      const total = base.stock === null || base.stock === undefined ? null : Number(base.stock);
      const each = total === null ? null : Math.floor(total / values.length);
      const sku = String(base.sku ?? "").trim() || pinSku(name);
      const list2 = values.map((value, i) => ({
        ...(i === 0 ? { id: base.id } : {}),
        values: [{ pt: value }],
        price: base.price,
        promotional_price: base.promotional_price,
        stock_management: base.stock_management,
        stock: each === null ? null : i === 0 ? total! - each * (values.length - 1) : each,
        sku: i === 0 ? sku : `${sku}-${value.slice(0, 4).toUpperCase()}${i}`,
        weight: base.weight, width: base.width, height: base.height, depth: base.depth, cost: base.cost,
      }));
      await ns(store.token, store.storeId, `products/${id}`, { method: "PUT", body: { attributes: [{ pt: "Modelo" }] } })
        .then(() => console.log("atributo Modelo ok"), (e) => console.log("atributo:", e.message));
      // troca a lista inteira de variações (a de hoje vira o 1º modelo, as outras entram novas)
      await ns(store.token, store.storeId, `products/${id}/variants`, { method: "PUT", body: list2 })
        .then((r) => console.log("variações ok", JSON.stringify(r).slice(0, 400)), async (e) => {
          console.log("PUT em lote falhou:", e.message, "→ uma por uma");
          await ns(store.token, store.storeId, `products/${id}/variants/${base.id}`, { method: "PUT", body: list2[0] }).then(() => console.log("1ª ok"), (e2) => console.log("1ª:", e2.message));
          for (const v of list2.slice(1)) await ns(store.token, store.storeId, `products/${id}/variants`, { method: "POST", body: v }).then(() => console.log("nova ok", v.values[0].pt), (e2) => console.log("nova:", e2.message));
        });
    }
    // aviso antigo da descrição ("POR FAVOR, INFORME SE É VEREADOR OU VEREADORA ...")
    const desc = String(p.description?.pt ?? p.description ?? "");
    const clean = desc
      .replace(/<strong>(?:(?!<\/strong>)[\s\S])*?INFORM(?:E|AR) SE[\s\S]*?<\/strong>(\s*<br\s*\/?>)*/gi, "")
      .replace(/[^<>\n]*INFORM(?:E|AR) SE [^<\n]*(<br\s*\/?>)*/gi, "")
      .replace(/<p[^>]*>(\s|&nbsp;)*<\/p>\s*/gi, "")
      .trim();
    if (clean !== desc) {
      await ns(store.token, store.storeId, `products/${id}`, { method: "PUT", body: { description: { pt: clean } } })
        .then(() => console.log("descrição limpa"), (e) => console.log("descrição:", e.message));
    } else console.log("descrição: aviso não encontrado", desc.slice(0, 300));
    // deno-lint-ignore no-explicit-any
    const after = await ns<any>(store.token, store.storeId, `products/${id}`);
    // deno-lint-ignore no-explicit-any
    console.log("agora:", JSON.stringify(after.attributes), (after.variants ?? []).map((v: any) => `${JSON.stringify(v.values)} estoque ${v.stock} sku ${v.sku}`));
    ids.push(id);
  }
  console.log("ML: fila", await requeueProducts(db, acc.id, ids));
  console.log("Shopee: fila", JSON.stringify(await requeueShopee(db, acc.user_id, ids)));
  Deno.exit(0);
}
if (Deno.args[0] === "items") {
  // Raio-x de anúncios: arg = ids separados por vírgula
  for (const id of String(Deno.args[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const r = await fetch(`${API}/items/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    // deno-lint-ignore no-explicit-any
    const it: any = await r.json();
    // deno-lint-ignore no-explicit-any
    console.log(id, it.status, it.sub_status, "|", it.title, "| family:", it.family_name, "| UP:", it.user_product_id, "| estoque", it.available_quantity, "| attrs", (it.attributes ?? []).filter((a: any) => ["MODEL", "PATTERN_NAME", "SELLER_SKU", "COLOR"].includes(a.id)).map((a: any) => `${a.id}=${a.value_name}`).join(", "), "| fotos", (it.pictures ?? []).map((p: any) => `${p.id} ${p.size} max ${p.max_size}`).join(" ; "), "|", it.permalink);
    const inf = await fetch(`${API}/moderations/infractions/${acc.external_id}?related_item_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
    console.log("  infrações", inf.status, (await inf.text()).slice(0, 2500));
  }
  Deno.exit(0);
}
if (Deno.args[0] === "pause" || Deno.args[0] === "resume") {
  // Pausar/reativar anúncios. arg com nomes ("cerejeira,narciso") só lista os parecidos; arg com ids (MLB...) muda o status.
  // Os pausados ficam em meta.ml_hold para a sincronização não reativar.
  const { mlSellerItems, ML_LOOKUP_FIELDS } = await import("../supabase/functions/_shared/mercadolivre.ts");
  const list = String(Deno.args[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const ids = list.filter((x) => /^MLB\d+$/.test(x));
  if (!ids.length) {
    const all = await mlSellerItems(token, acc.external_id, 1000, "", ML_LOOKUP_FIELDS);
    console.log(all.length, "anúncios lidos");
    for (const i of all) {
      const n = norm(`${i.title} ${i.family_name ?? ""}`);
      if (list.some((t) => n.includes(norm(t).trim()))) console.log("ACHEI", i.id, i.status, i.sub_status, "|", i.title, "|", i.family_name);
    }
    Deno.exit(0);
  }
  const pause = Deno.args[0] === "pause";
  const { data: fresh, error: readErr } = await db.from("social_accounts").select("meta").eq("id", acc.id).single();
  if (readErr) throw readErr;
  const hold = new Set<string>(fresh.meta?.ml_hold ?? []);
  for (const id of ids) pause ? hold.add(id) : hold.delete(id);
  const { error } = await db.from("social_accounts").update({ meta: { ...fresh.meta, ml_hold: [...hold] } }).eq("id", acc.id);
  if (error) throw error;
  let failed = false;
  for (const id of ids) {
    await ml(token, `/items/${id}`, { method: "PUT", body: { status: pause ? "paused" : "active" } })
      .catch((e) => { failed = true; console.log(id, "erro:", e.message); });
    const it = await ml(token, `/items/${id}`);
    console.log("AGORA", id, it.status, it.sub_status, "|", it.title);
  }
  Deno.exit(failed ? 1 : 0);
}
if (Deno.args[0] === "packdiag") {
  // Diagnóstico (só leitura): fotos dos pedidos do ML na Separação e fotos dos anúncios mais novos
  const { packingQueue } = await import("../supabase/functions/_shared/packing.ts");
  const q = await packingQueue(db, acc.user_id);
  console.log("canais", JSON.stringify(q.channels));
  for (const o of q.orders.filter((x) => x.channel === "mercadolivre").slice(0, 6)) {
    for (const i of o.items) console.log("PED", o.id, "|", i.short, "| img:", i.image ?? "(nenhuma)");
  }
  const ord = await (await fetch(`${API}/orders/search?seller=${acc.external_id}&sort=date_desc&limit=3`, { headers: { Authorization: `Bearer ${token}` } })).json();
  // deno-lint-ignore no-explicit-any
  const ids = (ord.results ?? []).flatMap((o: any) => (o.order_items ?? []).map((i: any) => i.item?.id));
  console.log("itens de pedidos recentes", ids.join(","));
  if (ids.length) {
    const r = await (await fetch(`${API}/items?ids=${ids.join(",")}&attributes=id,thumbnail,pictures,variations`, { headers: { Authorization: `Bearer ${token}` } })).json();
    // deno-lint-ignore no-explicit-any
    if (!Array.isArray(r)) console.log("MULTI falhou", JSON.stringify(r).slice(0, 300));
    else for (const x of r) console.log("MULTI", x.code, x.body?.id ?? JSON.stringify(x.body).slice(0, 200), (x.body?.pictures ?? []).length, "fotos");
  }
  const recent = await (await fetch(`${API}/users/${acc.external_id}/items/search?status=active&order=start_time_desc&limit=6`, { headers: { Authorization: `Bearer ${token}` } })).json();
  for (const id of recent.results ?? []) {
    const it = await (await fetch(`${API}/items/${id}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    // deno-lint-ignore no-explicit-any
    console.log("ANUNCIO", id, it.title, "|", (it.pictures ?? []).map((p: any) => `${p.secure_url} ${p.max_size}`).join(" ; "));
  }
  Deno.exit(0);
}
if (Deno.args[0] === "storytest") {
  // Testa a foto de story em pé com capas reais do site (não posta nada)
  const { ns, storeFor } = await import("../supabase/functions/_shared/nuvemshop.ts");
  const { storyFrame } = await import("../supabase/functions/_shared/story-frame.ts");
  const store = await storeFor(db, acc.user_id);
  if (!store) throw new Error("sem loja");
  // deno-lint-ignore no-explicit-any
  const list = await ns<any[]>(store.token, store.storeId, "products?per_page=5&published=true&fields=id,name,images");
  for (const p of list) {
    const src = p.images?.[0]?.src;
    if (!src) continue;
    const t = performance.now();
    const res = await fetch(src);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const out = await storyFrame(bytes).catch((e) => e as Error);
    console.log(p.id, res.headers.get("content-type"), bytes.length, "→", out instanceof Error ? `ERRO ${out.message}` : `${out.length} bytes`, Math.round(performance.now() - t), "ms");
  }
  Deno.exit(0);
}
if (Deno.args[0] === "chat") {
  // Teste de acesso (só leitura): perguntas, mensagens pós-venda, etiqueta e nota fiscal
  const seller = acc.external_id;
  console.log("seller", seller);
  await call("GET", `/questions/search?seller_id=${seller}&api_version=4&status=UNANSWERED&limit=5`);
  await call("GET", `/my/received_questions/search?limit=3`);
  const orders = await call("GET", `/orders/search?seller=${seller}&sort=date_desc&limit=3`);
  const o = JSON.parse(orders.text).results?.[0];
  if (o) {
    const pack = o.pack_id ?? o.id;
    await call("GET", `/messages/packs/${pack}/sellers/${seller}?tag=post_sale&mark_as_read=false`);
    await call("GET", `/messages/action_guide/packs/${pack}/caps_available?tag=post_sale`);
    const ship = o.shipping?.id;
    if (ship) {
      await call("GET", `/shipments/${ship}`);
      const lab = await fetch(`${API}/shipment_labels?shipment_ids=${ship}&response_type=pdf`, { headers: { Authorization: `Bearer ${token}` } });
      console.log("ETIQUETA", lab.status, lab.headers.get("content-type"), (await lab.arrayBuffer()).byteLength, "bytes");
    }
    await call("GET", `/users/${seller}/invoices/orders/${o.id}`);
    await call("GET", `/orders/${o.id}/billing_info`);
  }
  Deno.exit(0);
}
if (Deno.args[0] === "novideos") {
  // vídeos automáticos da loja desligados: o dono faz os vídeos à mão (piloto só com carrosséis, sem vídeos diários)
  const { error } = await db.from("brand_settings").update({ auto_videos: false }).eq("user_id", acc.user_id);
  console.log(error ? `ERRO ${error.message}` : "auto_videos = false");
  Deno.exit(0);
}
if (Deno.args[0] === "stock0") {
  // produtos sem estoque no site que ficaram com estoque no anúncio do ML (a sincronização punha 200 em todos)
  const { ns, storeFor } = await import("../supabase/functions/_shared/nuvemshop.ts");
  const store = await storeFor(db, acc.user_id);
  if (!store) throw new Error("sem loja");
  const latest = new Map<number, string>();
  for (const d of acc.meta?.ml_sync?.done ?? []) if (d.ml_id) latest.set(d.id, d.ml_id);
  let fixed = 0;
  for (let page = 1; page <= 10; page++) {
    const list = await ns<any[]>(store.token, store.storeId, `products?per_page=200&page=${page}&fields=id,name,variants`);
    if (!Array.isArray(list) || !list.length) break;
    for (const p of list) {
      const v = p.variants?.[0];
      if (!v || v.stock === null || v.stock === undefined || Number(v.stock) > 0) continue;
      const mlId = latest.get(p.id);
      if (!mlId) continue;
      const item = await ml<any>(token, `/items/${mlId}?attributes=id,available_quantity,status`).catch(() => null);
      if (!item || !(item.available_quantity > 0) || item.status === "closed") continue;
      const err = await ml(token, `/items/${mlId}`, { method: "PUT", body: { available_quantity: 0 } }).then(() => "", (e) => String(e?.message ?? e));
      console.log(err ? "ERRO" : "ZERADO", p.name?.pt ?? p.name, mlId, item.available_quantity, "→ 0", err);
      fixed++;
    }
    if (list.length < 200) break;
  }
  console.log("zerados:", fixed);
  Deno.exit(0);
}
if (Deno.args[0] === "refotos") {
  // Fotos do ML no padrão novo (pin a 80% com sombra, extras no fundo de estúdio): refaz as fotos tratadas e
  // põe os produtos do ML (e da Shopee, que usa a mesma capa branca) de volta na fila. arg vazio = só conta.
  const { requeueProducts } = await import("../supabase/functions/_shared/ml-sync.ts");
  const { requeueShopee } = await import("../supabase/functions/_shared/shopee-sync.ts");
  const { dispatchRender } = await import("../supabase/functions/_shared/product-video.ts");
  const { count } = await db.from("ml_photos").select("id", { count: "exact", head: true }).eq("user_id", acc.user_id).in("kind", ["cover", "detail", "angle"]);
  // deno-lint-ignore no-explicit-any
  const ids = [...new Set(((acc.meta?.ml_sync?.done ?? []) as any[]).map((d) => Number(d.id)).filter((id) => id > 0))];
  console.log("fotos tratadas:", count, "| produtos no ML:", ids.length);
  if (Deno.args[1] !== "go") Deno.exit(0);
  const { error } = await db.from("ml_photos").update({ status: "queued", attempts: 0, result_url: null, error: null, created_at: new Date().toISOString() })
    .eq("user_id", acc.user_id).in("kind", ["cover", "detail", "angle"]);
  if (error) throw error;
  await dispatchRender("ml-photos.yml");
  console.log("ML de volta na fila:", await requeueProducts(db, acc.id, ids));
  console.log("Shopee de volta na fila:", await requeueShopee(db, acc.user_id, ids));
  Deno.exit(0);
}
if (Deno.args[0] === "requeue") {
  // produtos com foto temática aplicada + os que deram erro → frente da fila do ML
  const { requeueProducts } = await import("../supabase/functions/_shared/ml-sync.ts");
  const { data: jobs } = await db.from("store_photo_jobs").select("product_id").eq("user_id", acc.user_id).eq("status", "applied");
  const errs = (acc.meta?.ml_sync?.errors ?? []).map((e: { id: number }) => e.id).filter((id: number) => id > 0);
  const ids = [...new Set([...errs, ...(jobs ?? []).map((j: { product_id: number }) => Number(j.product_id))])].filter(Boolean);
  console.log("de volta na fila:", await requeueProducts(db, acc.id, ids), "(erros:", errs.length, ")");
  Deno.exit(0);
}
if (Deno.args[0] === "report") {
  // Só leitura: vendas dos últimos 30 dias (pins por pedido, mais vendidos), kits no ar e promoções que a conta pode usar
  const seller = acc.external_id;
  const get = async (path: string) => {
    const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  // deno-lint-ignore no-explicit-any
  const orders: any[] = [];
  for (let off = 0; off < 2000; off += 50) {
    const r = await get(`/orders/search?seller=${seller}&order.status=paid&order.date_created.from=${since}&sort=date_desc&limit=50&offset=${off}`);
    const res = r.body.results ?? [];
    orders.push(...res);
    if (res.length < 50) break;
  }
  const packs = new Map<string, { units: number; total: number }>();
  const byItem = new Map<string, { title: string; units: number; orders: number; price: number }>();
  for (const o of orders) {
    const key = String(o.pack_id ?? o.id);
    const p = packs.get(key) ?? { units: 0, total: 0 };
    for (const li of o.order_items ?? []) {
      p.units += li.quantity;
      p.total += li.quantity * li.unit_price;
      const it = byItem.get(li.item.id) ?? { title: li.item.title, units: 0, orders: 0, price: li.unit_price };
      it.units += li.quantity;
      it.orders += 1;
      byItem.set(li.item.id, it);
    }
    packs.set(key, p);
  }
  const ps = [...packs.values()];
  const units = ps.reduce((s, p) => s + p.units, 0);
  const revenue = ps.reduce((s, p) => s + p.total, 0);
  const dist: Record<string, number> = {};
  for (const p of ps) {
    const k = p.units >= 5 ? "5+" : String(p.units);
    dist[k] = (dist[k] ?? 0) + 1;
  }
  console.log("=== VENDAS 30 DIAS ===");
  console.log(JSON.stringify({
    pedidos: ps.length, pins: units, pins_por_pedido: +(units / Math.max(1, ps.length)).toFixed(2),
    ticket_medio: +(revenue / Math.max(1, ps.length)).toFixed(2), faturamento: +revenue.toFixed(2), pedidos_por_qtd: dist,
  }));
  console.log("=== MAIS VENDIDOS ===");
  const ranked = [...byItem.entries()].sort((a, b) => b[1].units - a[1].units);
  for (const [id, it] of ranked.slice(0, 25)) console.log(`${it.units}un ${it.orders}ped R$${it.price} ${id} ${it.title}`);
  const ids: string[] = [];
  for (let off = 0; off < 1000; off += 100) {
    const r = await get(`/users/${seller}/items/search?status=active&limit=100&offset=${off}`);
    const res = r.body.results ?? [];
    ids.push(...res);
    if (res.length < 100) break;
  }
  // deno-lint-ignore no-explicit-any
  const items: any[] = [];
  for (const id of ids) {
    const r = await get(`/items/${id}?attributes=id,title,price,sold_quantity,available_quantity,shipping,listing_type_id`);
    if (r.status === 200) items.push(r.body);
  }
  const prices = items.map((i) => i.price).sort((a, b) => a - b);
  console.log("=== ANÚNCIOS ATIVOS ===", items.length, "preço mediano R$", prices[Math.floor(prices.length / 2)]);
  console.log("=== KITS NO AR ===");
  for (const i of items.filter((i) => /\b(kit|combo)\b/i.test(i.title))) {
    console.log(`R$${i.price} vendidos:${i.sold_quantity} estoque:${i.available_quantity} frete_gratis:${i.shipping?.free_shipping} ${i.listing_type_id} ${i.id} ${i.title}`);
  }
  console.log("=== PROMOÇÕES DA CONTA ===");
  const promos = await get(`/seller-promotions/users/${seller}?app_version=v2`);
  console.log(promos.status, JSON.stringify(promos.body).slice(0, 3000));
  const top = ranked[0]?.[0] ?? ids[0];
  if (top) {
    const ip = await get(`/seller-promotions/items/${top}?app_version=v2`);
    console.log("PROMOÇÕES PARA", top, ip.status, JSON.stringify(ip.body).slice(0, 3000));
  }
  Deno.exit(0);
}
if (Deno.args[0] === "kits") {
  // Kits de 4 pins só no Mercado Livre (R$ 89,90, frete grátis), com foto montada a partir das fotos de fundo branco dos pins,
  // e teste de preço R$ 79,90 (frete grátis) em 3 kits parados de R$ 65. Não cria de novo um kit que já existe.
  const { Image } = await import("npm:imagescript@1.3.0");
  const seller = acc.external_id;
  const get = async (path: string) => {
    const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const send = async (method: string, path: string, body: unknown) => {
    const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const ids: string[] = [];
  for (let off = 0; off < 1000; off += 100) {
    const r = await get(`/users/${seller}/items/search?status=active&limit=100&offset=${off}`);
    const res = r.body.results ?? [];
    ids.push(...res);
    if (res.length < 100) break;
  }
  // deno-lint-ignore no-explicit-any
  const items: any[] = [];
  for (const id of ids) {
    const r = await get(`/items/${id}?attributes=id,title,family_name,price,pictures,variations`);
    if (r.status === 200) items.push(r.body);
  }
  const name = (i: { title?: string; family_name?: string }) => norm(i.family_name || i.title || "");
  const single = items.filter((i) => !/^\s*(kit|combo|pin\/kit)\b/.test(name(i)) && !/\bkit\b/.test(name(i)));
  // "a|b": tenta a primeira; a outra só se não achar (evita pegar a versão "Indígena" da Vacinadora)
  const find = (key: string) => key.split("|").map((k) => single.find((i) => name(i).includes(k) && !(k === "vacinadora" && name(i).includes("indigena")))).find(Boolean);

  const KITS = [
    { title: "Kit 4 Pins Zé Gotinha Mais Vendidos Metal Esmaltado", tag: "mais vendidos", model: "Mais Vendidos",
      keys: ["presidente", "saude indigena", "cangaceiro", "pernambuco"] },
    { title: "Kit 4 Pins Saúde Da Mulher Zé Gotinha Metal Esmaltado", tag: "saude da mulher zé", model: "Saúde Da Mulher",
      keys: ["saude da mulher", "amamentacao", "gravidinha", "gotinha vacinadora|vacinadora indigena"] },
    { title: "Kit 4 Pins Fé E Brasil Zé Gotinha Metal Esmaltado", tag: "fe e brasil", model: "Fé E Brasil",
      keys: ["nossa senhora aparecida", "ze brasil", "presidente", "o sus e nosso"] },
  ];
  const TEMPLATE = "MLB7575044444"; // Kit Pins Vacinação SUS: kit no ar com frete grátis
  const tpl = (await get(`/items/${TEMPLATE}?include_attributes=all`)).body;
  // SALE_FORMAT fica o do modelo (o ML recusa "Kit" escrito; o do kit Vacinação vem com o value_id certo)
  const OWN = new Set(["SELLER_SKU", "GTIN", "MODEL", "ALPHANUMERIC_MODEL", "LINE", "CHARACTER", "COLOR", "PATTERN_NAME", "UNITS_PER_PACK"]);
  // deno-lint-ignore no-explicit-any
  const baseAttrs = (tpl.attributes ?? []).filter((a: any) => !OWN.has(a.id) && (a.value_id || a.value_name))
    // deno-lint-ignore no-explicit-any
    .map((a: any) => (a.value_name ? { id: a.id, value_name: a.value_name } : { id: a.id, value_id: a.value_id }));
  const upload = async (bytes: Uint8Array, file: string) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }), file);
    const r = await fetch(`${API}/pictures/items/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    const d = await r.json().catch(() => ({}));
    if (!d.id) throw new Error(`foto: ${JSON.stringify(d).slice(0, 200)}`);
    return d.id as string;
  };
  const picUrl = (i: { pictures?: { secure_url?: string; url?: string }[] }) => i.pictures?.[0]?.secure_url ?? i.pictures?.[0]?.url;

  for (const kit of KITS) await (async () => {
    console.log(`\n### ${kit.title}`);
    if (items.some((i) => name(i).includes(norm(kit.tag)) && /\bkit 4\b/.test(name(i)))) { console.log("já existe, pulei"); return; }
    const parts = kit.keys.map(find);
    const missing = kit.keys.filter((_, k) => !parts[k]);
    if (missing.length) { console.log("NÃO ACHEI", missing.join(", ")); return; }
    for (const p of parts) console.log("  pin", p.id, p.family_name || p.title);
    // Foto principal: os 4 pins em 2x2 num fundo branco 1200x1200
    const canvas = new Image(1200, 1200).fill(0xffffffff);
    const urls: string[] = [];
    for (const [k, p] of parts.entries()) {
      const url = picUrl(p) ?? "";
      urls.push(url.replace(/\.webp(\?.*)?$/i, ".jpg"));
      // O ML serve .webp, que o montador não lê: pede a mesma foto em JPG
      const jpg = url.replace(/\.webp(\?.*)?$/i, ".jpg");
      const raw = new Uint8Array(await (await fetch(jpg, { headers: { Accept: "image/jpeg" } })).arrayBuffer());
      const img = await Image.decode(raw).catch((e: unknown) => { throw new Error(`foto do pin ${p.id} (${jpg}, ${raw.slice(0, 12)}): ${e}`); });
      const s = Math.min(560 / img.width, 560 / img.height);
      img.resize(Math.round(img.width * s), Math.round(img.height * s));
      const cx = (k % 2) * 600 + 300, cy = Math.floor(k / 2) * 600 + 300;
      canvas.composite(img, Math.round(cx - img.width / 2), Math.round(cy - img.height / 2));
    }
    const cover = await upload(await canvas.encodeJPEG(90), "kit.jpg");
    const pictures = [{ id: cover }, ...urls.map((u) => ({ source: u }))];
    const attributes = [...baseAttrs, { id: "UNITS_PER_PACK", value_name: "4" },
      { id: "MODEL", value_name: kit.model }, { id: "COLOR", value_name: "Multicolorido" }];
    const body: Record<string, unknown> = {
      title: kit.title, category_id: tpl.category_id, price: 89.9, currency_id: "BRL", available_quantity: 50,
      buying_mode: "buy_it_now", condition: "new", listing_type_id: tpl.listing_type_id, pictures, attributes,
      // deno-lint-ignore no-explicit-any
      sale_terms: (tpl.sale_terms ?? []).filter((t: any) => t.id !== "MANUFACTURING_TIME")
        // deno-lint-ignore no-explicit-any
        .map((t: any) => (t.value_id ? { id: t.id, value_id: t.value_id } : { id: t.id, value_name: t.value_name })),
      shipping: { mode: tpl.shipping?.mode ?? "me2", local_pick_up: false, free_shipping: true },
    };
    let r = await send("POST", "/items", body);
    if (r.status >= 300 && /family_name/i.test(JSON.stringify(r.body))) {
      const { title: _t, ...rest } = body;
      r = await send("POST", "/items", { ...rest, family_name: kit.title });
    }
    if (r.status >= 300) { console.log("ERRO", r.status, JSON.stringify(r.body).slice(0, 800)); return; }
    const pinsList = parts.map((p) => `• ${p.family_name || p.title}`).join("\n");
    const desc = `${kit.title}\n\nVocê leva 4 pins de metal esmaltado:\n${pinsList}\n\nPins colecionáveis da Brax Pins Mania, com fecho de borboleta, ideais para jaleco, crachá, mochila e bolsa. Enviados em cartelinha personalizada.\n\nFrete grátis.`;
    const d = await send("POST", `/items/${r.body.id}/description`, { plain_text: desc });
    console.log("CRIADO", r.body.id, r.body.status, r.body.permalink, "descrição:", d.status);
  })().catch((e) => console.log("ERRO", e instanceof Error ? e.message : e));

  console.log("\n### Teste R$ 79,90 com frete grátis");
  for (const id of ["MLB5174870189", "MLB7575027528", "MLB5173321483"]) {
    const it = (await get(`/items/${id}?attributes=id,title,price,variations`)).body;
    const body = it.variations?.length
      // deno-lint-ignore no-explicit-any
      ? { variations: it.variations.map((v: any) => ({ id: v.id, price: 79.9 })) }
      : { price: 79.9 };
    const r = await send("PUT", `/items/${id}`, body);
    console.log(id, it.price, "→", r.status === 200 ? r.body.price : `ERRO ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`, it.title);
  }
  Deno.exit(0);
}
if (Deno.args[0] === "pics") {
  // Só leitura: links das fotos dos anúncios (Deno.args[1] = ids separados por vírgula)
  for (const id of (Deno.args[1] ?? "").split(",").filter(Boolean)) {
    const r = await fetch(`${API}/items/${id}?attributes=id,title,price,pictures`, { headers: { Authorization: `Bearer ${token}` } });
    const it = await r.json();
    console.log("ITEM", id, it.price, it.title);
    for (const p of it.pictures ?? []) console.log("PIC", id, p.secure_url ?? p.url);
  }
  Deno.exit(0);
}
if (Deno.args[0] === "sync") {
  const sy = acc.meta?.ml_sync;
  console.log("total", sy.total, "fila", sy.queue.length, "feitos", sy.done.length, "únicos", new Set(sy.done.map((d: { id: number }) => d.id)).size, "inflight", JSON.stringify(sy.inflight));
  for (const e of sy.errors.slice(-15)) console.log("ERRO", e.name, "|", e.error);
  for (const d of sy.done.slice(-10)) console.log("FEITO", d.name, d.ml_id, d.status, d.updated, d.error ?? "", d.models ? JSON.stringify(d.models) : "");
  const { data: sp } = await db.from("social_accounts").select("meta").eq("platform", "shopee").limit(1);
  const ss = sp?.[0]?.meta?.shopee_sync;
  if (ss) {
    console.log("SHOPEE fila", ss.queue.length, JSON.stringify(ss.inflight));
    for (const d of [...ss.done, ...ss.errors, ...ss.skipped].filter((d: { name: string }) => /vereador|prefeit/i.test(d.name))) console.log("SHOPEE", JSON.stringify(d));
  }
  Deno.exit(0);
}
const done = (acc.meta?.ml_sync?.done ?? []).filter((d: { ml_id?: string }) => d.ml_id);
const item = done[0];
console.log("anúncios na sincronização:", done.length, "| teste com", item?.ml_id, item?.name);
await call("GET", `/marketplace/items/${item.ml_id}/clips`);
await call("GET", `/items/${item.ml_id}/clips`);
await call("GET", `/items/${item.ml_id}?attributes=id,title,video_id,status`);

// vídeo de produto que ainda está no storage, ligado a um anúncio pelo nome
const { data: vids } = await db.from("product_videos").select("name,video_url").eq("user_id", acc.user_id).not("video_url", "is", null).order("created_at", { ascending: false }).limit(40);
let pick: { ml_id: string; name: string; url: string } | null = null;
for (const v of vids ?? []) {
  const head = await fetch(v.video_url, { method: "HEAD" });
  if (!head.ok) continue;
  const w = words(v.name);
  const best = done.map((d: { ml_id: string; name: string }) => ({ d, n: [...words(d.name)].filter((x) => w.has(x)).length }))
    .sort((a: { n: number }, b: { n: number }) => b.n - a.n)[0];
  if (best && best.n >= 2) { pick = { ml_id: best.d.ml_id, name: best.d.name, url: v.video_url }; break; }
}
if (!pick) { console.log("nenhum vídeo de produto no storage combina com um anúncio; sem teste de envio"); Deno.exit(0); }
console.log("envio de teste:", pick.name, pick.ml_id, pick.url);
const bytes = new Uint8Array(await (await fetch(pick.url)).arrayBuffer());
for (const path of [`/marketplace/items/${pick.ml_id}/clips/upload`, `/items/${pick.ml_id}/clips/upload`]) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "video/mp4" }), "clip.mp4");
  const r = await call("POST", path, form);
  if (r.status < 300) break;
}
await call("GET", `/marketplace/items/${pick.ml_id}/clips`);
