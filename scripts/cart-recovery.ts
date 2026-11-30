// Carrinho abandonado do site pelo GitHub Actions (workflow "Carrinho abandonado"), só leitura:
//   deno run -A scripts/cart-recovery.ts peek   → quantos carrinhos abandonados a Nuvemshop devolve e o que vem em cada um (sem dados pessoais)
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
console.log("30 dias:", JSON.stringify(await cartRecoveryStats(db, userId)));
const { data: last } = await db.from("cart_recovery").select("created_at,percent,total,emailed_at,whatsapp_at,reminder_at,recovered_at,skipped,error")
  .eq("user_id", userId).order("created_at", { ascending: false }).limit(15);
for (const r of last ?? []) console.log(JSON.stringify(r));
