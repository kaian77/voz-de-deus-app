// Recuperação de carrinho abandonado do site (Nuvemshop), a cada 10 min no cron, das 9h às 21h de Brasília:
// - 2 h depois do abandono: cupom só daquele carrinho (1 uso; vale 15 dias; acumula com as promoções). Primeira compra (nenhum pedido
//   pago com o e-mail; o cupom sai com "só primeira compra" na Nuvemshop): 20% a partir de R$ 100, 10% abaixo.
//   Quem já é cliente: 10% em qualquer valor (pedido do dono em 30/11/2026).
//   aplicado no próprio carrinho, + e-mail (Resend) + UMA mensagem no WhatsApp da loja (autorizada pelo dono em 30/11/2026,
//   exceção à regra "o número da loja só responde"), com "responda SAIR" para não receber mais;
// - 24 h depois, se o cupom não foi usado: 2º e-mail lembrando até quando vale;
// - um cupom por cliente (e-mail ou celular) a cada 30 dias; quem respondeu SAIR não recebe WhatsApp.
// Tabela cart_recovery; liga/desliga: brand_settings.cart_recovery.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ns, storeFor, txt } from "./nuvemshop.ts";
import { sendWhatsAppTo } from "./sale-alerts.ts";

const FROM = Deno.env.get("REVIEW_EMAIL_FROM") ?? "Brax Pins Mania <contato@braxpinsmania.com.br>";
const H = 3600_000;
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

type Checkout = {
  id: number;
  abandoned_checkout_url?: string;
  contact_email?: string;
  contact_name?: string;
  contact_phone?: string;
  total?: string | number;
  subtotal?: string | number;
  created_at?: string;
  updated_at?: string;
  completed_at?: string | null;
  checkout_bot_suspect?: boolean;
  products?: { name?: unknown; quantity?: number; image?: { src?: string } }[];
};

/** Cupom com o nome do cliente: VOLTAANA7K2 (VOLTA + nome + 3 sorteados); sem nome, VOLTA + 5 sorteados. */
function code(name: string, _percent: number) {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = (n: number, set = abc) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => set[b % set.length]).join("");
  const first = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);
  return first.length >= 2 ? `VOLTA${first}${rand(3)}` : `VOLTA${rand(5)}`;
}

function itemsLine(c: Checkout) {
  const names = (c.products ?? []).map((p) => txt(p.name)).filter(Boolean);
  if (!names.length) return "seus pins";
  if (names.length === 1) return `o ${names[0]}`;
  return `${names.length} pins`;
}

const VALID_DAYS = 15;
const dayBR = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

/** O e-mail já tem pedido pago no site? */
async function boughtBefore(token: string, storeId: string, email: string | null) {
  if (!email) return false;
  const list = await ns<{ contact_email?: string; customer?: { email?: string }; payment_status?: string }[]>(token, storeId,
    `orders?q=${encodeURIComponent(email)}&per_page=10&fields=contact_email,customer,payment_status`).catch(() => []);
  return (Array.isArray(list) ? list : []).some((o) =>
    (o.contact_email ?? o.customer?.email ?? "").toLowerCase() === email && ["paid", "authorized"].includes(String(o.payment_status)));
}

export function emailHtml(p: { first: string; percent: number; coupon: string; url: string; products: Checkout["products"]; reminder: boolean; until: string; newbie?: boolean }) {
  const items = (p.products ?? []).slice(0, 6).map((it) => `<tr><td style="padding:6px 0;width:64px">${it.image?.src ? `<img src="${esc(it.image.src)}" width="56" height="56" style="border-radius:8px;object-fit:cover;display:block" alt="">` : ""}</td><td style="padding:6px 10px;font-size:15px;color:#222">${esc(txt(it.name))}${it.quantity && it.quantity > 1 ? ` <span style="color:#777">× ${it.quantity}</span>` : ""}</td></tr>`).join("");
  const noCoupon = !p.coupon;
  const title = noCoupon ? `${p.first ? `${esc(p.first)}, seus` : "Seus"} pins ficaram no carrinho 🛒`
    : p.reminder ? `Seu desconto de ${p.percent}% ainda está valendo` : `${p.first ? `${esc(p.first)}, seu` : "Seu"} carrinho ficou guardado 🛒`;
  const lead = noCoupon
    ? "Guardamos tudo do jeitinho que você deixou. É só tocar no botão abaixo para finalizar."
    : p.reminder
    ? `Seu carrinho continua guardado e o cupom de <b>${p.percent}%</b> ainda vale até <b>${p.until}</b>. Depois disso ele expira.`
    : `Vimos que você não finalizou a compra. Para fechar seu pedido, liberamos um desconto de <b>${p.percent}%</b>${p.newbie ? " na sua primeira compra no site" : " para você, que já é nosso cliente"}. Ele já está aplicado no seu carrinho.`;
  const rules = noCoupon ? "" : `<p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#555555;background:#f7f7f7;border-radius:8px;padding:12px 14px">
<b>Como funciona o cupom:</b><br>• Vale até <b>${p.until}</b> (15 dias).<br>• Pode ser usado <b>uma única vez</b>, só por você.<br>${p.newbie ? "• Válido só para a <b>primeira compra</b> no site.<br>" : ""}${p.percent === 20 ? "• Os 20% valem para compras a partir de R$ 100." : ""}</p>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#111111;padding:18px 24px;font-family:Impact,'Arial Narrow',sans-serif;font-size:26px;letter-spacing:1px;color:#ffffff">BRAX <span style="color:#E3262E">PINS MANIA</span></td></tr>
<tr><td style="padding:28px 24px 8px">
<h1 style="margin:0 0 12px;font-size:24px;color:#111111">${title}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#333333">${lead}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${items}</table>
${noCoupon ? "" : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 22px"><tr><td style="border:2px dashed #FFC72C;background:#111111;border-radius:8px;padding:14px 28px;text-align:center">
<span style="display:block;font-size:12px;letter-spacing:.14em;color:#FFC72C;text-transform:uppercase">${p.percent}% OFF · seu cupom</span>
<span style="display:block;font-family:Impact,'Arial Narrow',sans-serif;font-size:30px;letter-spacing:2px;color:#ffffff">${p.coupon}</span></td></tr></table>`}
<p style="margin:0 0 28px;text-align:center"><a href="${esc(p.url)}" style="display:inline-block;background:#E3262E;color:#ffffff;font-weight:bold;text-decoration:none;padding:15px 30px;border-radius:6px;font-size:16px">Finalizar minha compra</a></p>
${rules}${noCoupon ? "" : `<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:#666666">Se o desconto não aparecer, é só digitar <b>${p.coupon}</b> no campo "Cupom de desconto" do carrinho.</p>`}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #eeeeee;font-size:12px;color:#777777;line-height:1.5">Brax Pins Mania · Brasília – DF · <a href="mailto:contato@braxpinsmania.com.br" style="color:#777777">contato@braxpinsmania.com.br</a><br>Você recebeu este e-mail porque deixou produtos no carrinho do nosso site.</td></tr>
</table></td></tr></table></body></html>`;
}

async function sendEmail(to: string, subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY não configurada");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: "contato@braxpinsmania.com.br", subject, html }),
  });
  if (!res.ok) throw new Error(`e-mail ${res.status}: ${(await res.text()).slice(0, 200)}`);
  await res.body?.cancel();
}

/** A pessoa já respondeu "SAIR" no WhatsApp da loja? */
async function optedOut(db: SupabaseClient, userId: string, phone: string) {
  const last8 = phone.replace(/\D/g, "").slice(-8);
  if (last8.length < 8) return false;
  const { data: convs } = await db.from("conversations").select("id").eq("user_id", userId).eq("channel", "whatsapp").ilike("contact_id", `%${last8}%`);
  if (!convs?.length) return false;
  const { data: msgs } = await db.from("messages").select("id").in("conversation_id", convs.map((c) => c.id)).eq("direction", "in")
    .ilike("text", "sair%").limit(1);
  return !!msgs?.length;
}

export async function runCartRecovery(db: SupabaseClient) {
  const hour = new Date(Date.now() - 3 * H).getUTCHours();
  if (hour < 9 || hour >= 21) return { skipped: "fora do horário (9h–21h)" };
  const { data: users } = await db.from("brand_settings").select("user_id").eq("cart_recovery", true);
  const out: Record<string, unknown>[] = [];
  for (const u of users ?? []) {
    const store = await storeFor(db, u.user_id);
    if (!store) continue;
    const r = { user: u.user_id, sent: 0, reminders: 0, recovered: 0, skipped: 0, errors: [] as string[] };
    const since = new Date(Date.now() - 3 * 24 * H).toISOString();
    const list = await ns<Checkout[]>(store.token, store.storeId, `checkouts?per_page=100&created_at_min=${encodeURIComponent(since)}`)
      .catch((e) => { r.errors.push(`lista: ${e instanceof Error ? e.message : e}`); return []; });
    for (const c of Array.isArray(list) ? list : []) {
      if (c.completed_at || c.checkout_bot_suspect) continue; // robô não recebe cupom
      const at = new Date(c.updated_at ?? c.created_at ?? 0).getTime();
      const age = Date.now() - at;
      if (age < 2 * H || age > 48 * H) continue;
      const email = (c.contact_email ?? "").trim().toLowerCase() || null;
      const phone = (c.contact_phone ?? "").replace(/\D/g, "") || null;
      if (!email && !phone) continue;
      const { data: seen } = await db.from("cart_recovery").select("id,coupon_id,error,skipped").eq("user_id", u.user_id).eq("checkout_id", c.id).maybeSingle();
      // O cupom não saiu (ex.: faltava a permissão de cupons na Nuvemshop): tenta de novo na próxima rodada
      if (seen && !seen.coupon_id && !seen.skipped && String(seen.error ?? "").startsWith("cupom:")) {
        await db.from("cart_recovery").delete().eq("id", seen.id);
      } else if (seen) continue;
      const total = Number(c.total ?? c.subtotal ?? 0);
      const base = { user_id: u.user_id, checkout_id: c.id, name: c.contact_name ?? null, email, phone, total, url: c.abandoned_checkout_url ?? null };
      // Um cupom por cliente a cada 30 dias
      const month = new Date(Date.now() - 30 * 24 * H).toISOString();
      const who = [email && `email.eq.${email}`, phone && `phone.eq.${phone}`].filter(Boolean).join(",");
      const { data: before } = await db.from("cart_recovery").select("id").eq("user_id", u.user_id).not("coupon_code", "is", null)
        .gte("created_at", month).or(who).limit(1);
      if (before?.length) {
        await db.from("cart_recovery").insert({ ...base, skipped: "já recebeu cupom nos últimos 30 dias" });
        r.skipped++;
        continue;
      }
      const first = (c.contact_name ?? "").trim().split(/\s+/)[0] ?? "";
      const url = c.abandoned_checkout_url ?? "https://braxpinsmania.com.br";
      const newbie = !(await boughtBefore(store.token, store.storeId, email));
      const percent = newbie && total >= 100 ? 20 : 10;
      let coupon = code(first, percent);
      // A linha entra antes de tudo: se a rodada cair no meio, o mesmo carrinho não recebe duas vezes
      const { data: row, error: insErr } = await db.from("cart_recovery").insert({ ...base, percent, coupon_code: coupon }).select("id").single();
      if (insErr || !row) continue;
      const errs: string[] = [];
      const end = new Date(Date.now() - 3 * H + VALID_DAYS * 24 * H).toISOString().slice(0, 10);
      const until = dayBR(end);
      const createCoupon = () => ns<{ id: number }>(store.token, store.storeId, "coupons", {
        method: "POST",
        body: {
          code: coupon, type: "percentage", value: percent.toFixed(2), valid: true, max_uses: 1, end_date: end,
          first_consumer_purchase: newbie, combines_with_other_discounts: true, ...(percent === 20 ? { min_price: 100 } : {}),
        },
      });
      // Código repetido (raro: mesmo nome e mesmo sorteio): tenta outro
      let created: { id: number } | null = null;
      for (let k = 0; k < 3 && !created; k++) {
        created = await createCoupon().catch((e) => {
          if (k === 2) errs.push(`cupom: ${e instanceof Error ? e.message : e}`);
          coupon = code(first, percent);
          return null;
        });
      }
      if (created) await db.from("cart_recovery").update({ coupon_code: coupon }).eq("id", row.id);
      if (!created?.id) {
        await db.from("cart_recovery").update({ error: errs.join(" | "), coupon_code: null }).eq("id", row.id);
        r.errors.push(...errs);
        continue;
      }
      await ns(store.token, store.storeId, `checkouts/${c.id}/coupons`, { method: "POST", body: { coupon_id: created.id } })
        .catch((e) => errs.push(`aplicar no carrinho: ${e instanceof Error ? e.message : e}`));
      const patch: Record<string, unknown> = { coupon_id: created.id };
      if (email) {
        await sendEmail(email, `${first ? `${first}, seu` : "Seu"} carrinho ficou guardado: ${percent}% OFF até ${until} 🛒`,
          emailHtml({ first, percent, coupon, url, products: c.products, reminder: false, until, newbie }))
          .then(() => { patch.emailed_at = new Date().toISOString(); })
          .catch((e) => errs.push(e instanceof Error ? e.message : String(e)));
      }
      if (phone && !(await optedOut(db, u.user_id, phone))) {
        const text = `Oi${first ? `, ${first}` : ""}! Aqui é da Brax Pins Mania 😊 Vi que você deixou ${itemsLine(c)} no carrinho do site e não finalizou.\n\n` +
          `Para fechar seu pedido, liberamos *${percent}% de desconto*${newbie ? " na sua primeira compra" : " pra você, que já é nosso cliente"}: cupom *${coupon}* (já está aplicado no seu carrinho).\n\n` +
          `• Vale até ${until} (15 dias)\n• Pode ser usado uma única vez, só por você${newbie ? "\n• Só para a primeira compra no site" : ""}` +
          `${percent === 20 ? "\n• Os 20% valem para compras a partir de R$ 100" : ""}\n\nÉ só finalizar aqui: ${url}\n\n` +
          `Se preferir não receber esse tipo de mensagem, é só responder SAIR.`;
        await sendWhatsAppTo(db, u.user_id, phone, text)
          .then(() => { patch.whatsapp_at = new Date().toISOString(); })
          .catch((e) => errs.push(`whatsapp: ${e instanceof Error ? e.message : e}`));
      }
      if (errs.length) patch.error = errs.join(" | ");
      await db.from("cart_recovery").update(patch).eq("id", row.id);
      if (patch.emailed_at || patch.whatsapp_at) r.sent++;
      if (errs.length) r.errors.push(...errs);
    }

    // Cupom usado = carrinho recuperado; 24 h depois sem uso: 2º e-mail lembrando que vence
    const { data: open } = await db.from("cart_recovery").select("*").eq("user_id", u.user_id).not("coupon_id", "is", null)
      .is("recovered_at", null).gte("created_at", new Date(Date.now() - 16 * 24 * H).toISOString()).limit(40);
    for (const row of open ?? []) {
      const cp = await ns<{ used?: number | string }>(store.token, store.storeId, `coupons/${row.coupon_id}`).catch(() => null);
      if (cp && Number(cp.used ?? 0) > 0) {
        await db.from("cart_recovery").update({ recovered_at: new Date().toISOString() }).eq("id", row.id);
        r.recovered++;
        continue;
      }
      const age = Date.now() - new Date(row.created_at).getTime();
      if (row.reminder_at || !row.email || !row.emailed_at || age < 22 * H || age > 44 * H) continue;
      const first = String(row.name ?? "").trim().split(/\s+/)[0] ?? "";
      const until = dayBR(new Date(new Date(row.created_at).getTime() - 3 * H + VALID_DAYS * 24 * H).toISOString().slice(0, 10));
      await sendEmail(row.email, `⏰ Seu desconto de ${row.percent}% vale até ${until}`,
        emailHtml({ first, percent: row.percent, coupon: row.coupon_code, url: row.url ?? "https://braxpinsmania.com.br", products: [], reminder: true, until }))
        .then(async () => {
          await db.from("cart_recovery").update({ reminder_at: new Date().toISOString() }).eq("id", row.id);
          r.reminders++;
        })
        .catch((e) => r.errors.push(`lembrete: ${e instanceof Error ? e.message : e}`));
    }
    out.push(r);
  }
  return out;
}

/** Números para o Studio: carrinhos avisados, recuperados e quanto voltou (últimos 30 dias). */
export async function cartRecoveryStats(db: SupabaseClient, userId: string) {
  const { data } = await db.from("cart_recovery").select("total,emailed_at,whatsapp_at,recovered_at,skipped,error")
    .eq("user_id", userId).gte("created_at", new Date(Date.now() - 30 * 24 * H).toISOString());
  const rows = data ?? [];
  const sent = rows.filter((x) => x.emailed_at || x.whatsapp_at);
  const rec = rows.filter((x) => x.recovered_at);
  return {
    avisados: sent.length, por_email: rows.filter((x) => x.emailed_at).length, por_whatsapp: rows.filter((x) => x.whatsapp_at).length,
    recuperados: rec.length, valor_recuperado: brl(rec.reduce((s, x) => s + Number(x.total ?? 0), 0)),
    pulados: rows.filter((x) => x.skipped).length, erros: rows.filter((x) => x.error).length,
  };
}
