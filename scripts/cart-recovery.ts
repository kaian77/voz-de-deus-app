// Carrinho abandonado do site pelo GitHub Actions (workflow "Carrinho abandonado"), só leitura:
//   deno run -A scripts/cart-recovery.ts peek   → quantos carrinhos abandonados a Nuvemshop devolve e o que vem em cada um (sem dados pessoais)
//   deno run -A scripts/cart-recovery.ts top    → retrospectiva do ano: os clientes que mais compraram (só primeiro nome + inicial)
//   deno run -A scripts/cart-recovery.ts stats  → avisados, recuperados e erros dos últimos 30 dias
import { adminClient } from "../supabase/functions/_shared/util.ts";
import { ns, storeFor } from "../supabase/functions/_shared/nuvemshop.ts";
import { cartRecoveryStats } from "../supabase/functions/_shared/cart-recovery.ts";

const db = adminClient();
const { data: st } = await db.from("brand_settings").select("user_id,cart_recovery").eq("brand_name", "Brax Pins Mania").limit(1).single();
const userId = st!.user_id as string;
console.log("ligado:", st!.cart_recovery);
if (Deno.args[0] === "peek") {
  const store = (await storeFor(db, userId))!;
  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  // deno-lint-ignore no-explicit-any
  const list = await ns<any[]>(store.token, store.storeId, `checkouts?per_page=100&created_at_min=${encodeURIComponent(since)}`);
  const arr = Array.isArray(list) ? list : [];
  console.log("carrinhos abandonados (3 dias):", arr.length);
  console.log("com e-mail:", arr.filter((c) => c.contact_email).length, "com celular:", arr.filter((c) => c.contact_phone).length);
  if (arr[0]) console.log("campos:", Object.keys(arr[0]).join(", "));
  if (arr[0]?.products?.[0]) console.log("campos do produto:", Object.keys(arr[0].products[0]).join(", "));
}
if (Deno.args[0] === "top") {
  const store = (await storeFor(db, userId))!;
  const year = new Date().getUTCFullYear();
  // deno-lint-ignore no-explicit-any
  const orders: any[] = [];
  for (let page = 1; page < 60; page++) {
    // deno-lint-ignore no-explicit-any
    const list = await ns<any[]>(store.token, store.storeId, `orders?per_page=200&page=${page}&payment_status=paid&created_at_min=${year}-01-01T00:00:00-03:00`).catch(() => []);
    if (!Array.isArray(list) || !list.length) break;
    orders.push(...list.filter((o) => o.payment_status === "paid" && o.status !== "cancelled"));
    if (list.length < 200) break;
  }
  const short = (n: string) => { const w = String(n ?? "").trim().split(/\s+/); const f = w[0] ?? ""; const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); return w.length > 1 ? `${cap(f)} ${w[w.length - 1].charAt(0).toUpperCase()}.` : cap(f); };
  // deno-lint-ignore no-explicit-any
  const by = new Map<string, any>();
  let pins = 0, total = 0;
  const prodAll = new Map<string, number>(), states = new Map<string, number>();
  for (const o of orders) {
    const k = String(o.customer?.id ?? o.contact_email ?? o.id);
    const c = by.get(k) ?? { name: short(o.customer?.name ?? o.contact_name ?? ""), orders: 0, pins: 0, total: 0, first: o.created_at, last: o.created_at, city: "", state: "", prods: new Map<string, number>() };
    c.orders++; c.total += Number(o.total ?? 0);
    if (o.created_at < c.first) c.first = o.created_at;
    if (o.created_at > c.last) c.last = o.created_at;
    c.city = o.shipping_address?.city ?? c.city; c.state = o.shipping_address?.province ?? c.state;
    for (const p of o.products ?? []) {
      const q = Number(p.quantity ?? 1), n = String(p.name ?? "").replace(/\s*[-(].*$/, "").trim();
      c.pins += q; pins += q; c.prods.set(n, (c.prods.get(n) ?? 0) + q); prodAll.set(n, (prodAll.get(n) ?? 0) + q);
    }
    total += Number(o.total ?? 0);
    const st = o.shipping_address?.province; if (st) states.set(st, (states.get(st) ?? 0) + 1);
    by.set(k, c);
  }
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log("RETRO", JSON.stringify({ year, orders: orders.length, customers: by.size, pins, total: Math.round(total), top_products: top(prodAll, 5), top_states: top(states, 5) }));
  // deno-lint-ignore no-explicit-any
  const rank = [...by.values()].sort((a: any, b: any) => b.total - a.total).slice(0, 10);
  for (const c of rank) console.log("TOP", JSON.stringify({ ...c, total: Math.round(c.total), prods: top(c.prods, 3) }));
  Deno.exit(0);
}
console.log("30 dias:", JSON.stringify(await cartRecoveryStats(db, userId)));
const { data: last } = await db.from("cart_recovery").select("created_at,percent,total,emailed_at,whatsapp_at,reminder_at,recovered_at,skipped,error")
  .eq("user_id", userId).order("created_at", { ascending: false }).limit(15);
for (const r of last ?? []) console.log(JSON.stringify(r));
