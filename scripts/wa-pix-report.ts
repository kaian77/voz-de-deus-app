// Relatório: vendas fechadas direto no WhatsApp da loja e pagas por Pix (desde FROM, padrão 01/09).
// Junta as mensagens do Studio (tabela messages) e o histórico do próprio WhatsApp (WAHA, se a sessão guardar),
// acha as conversas com Pix/comprovante e grava wa-pix.json com o trecho de cada uma, para conferir à mão.
// Workflow "WhatsApp: relatório de vendas no Pix" (wa-pix-report.yml).
import { adminClient } from "../supabase/functions/_shared/util.ts";
import { isBrax } from "../supabase/functions/_shared/brand.ts";

const db = adminClient();
const FROM = Deno.env.get("FROM") || "2026-09-01";
const fromTs = Math.floor(new Date(FROM + "T00:00:00-03:00").getTime() / 1000);
const PIX = /\bpix\b|comprovante|chave\b|transferi|paguei|pagamento (feito|realizado|efetuado)|segue o pagamento|enviei o valor|cnpj|copia e cola/i;

type Msg = { at: string; from: "cliente" | "loja"; text: string };
const chats = new Map<string, { name: string; phone: string; msgs: Msg[]; src: Set<string> }>();
const key = (p: string) => p.replace(/\D/g, "").replace(/^55(\d{2})9?(\d{8})$/, "55$1$2");
function add(phone: string, name: string, m: Msg, src: string) {
  const k = key(phone) || phone;
  const c = chats.get(k) ?? { name, phone, msgs: [], src: new Set() };
  if (!c.name && name) c.name = name;
  c.msgs.push(m); c.src.add(src); chats.set(k, c);
}

// 1) Studio
const { data: accs } = await db.from("social_accounts").select("id,user_id,meta").eq("platform", "whatsapp");
const brax = (accs ?? []).filter((a) => isBrax(a.meta));
for (const a of brax) {
  const { data: convs } = await db.from("conversations").select("id,contact_id,contact_name").eq("account_id", a.id);
  for (const c of convs ?? []) {
    let page = 0;
    for (;;) {
      const { data: ms } = await db.from("messages").select("direction,text,created_at").eq("conversation_id", c.id)
        .gte("created_at", new Date(fromTs * 1000).toISOString()).order("created_at").range(page * 1000, page * 1000 + 999);
      for (const m of ms ?? []) add(c.contact_id, c.contact_name ?? "", { at: m.created_at, from: m.direction === "in" ? "cliente" : "loja", text: m.text ?? "" }, "studio");
      if (!ms || ms.length < 1000) break; page++;
    }
  }
}
console.log("Studio: conversas", chats.size);

// 2) WAHA (histórico do aparelho)
for (const a of brax.filter((a) => a.meta?.provider === "waha")) {
  const { data: tok } = await db.from("account_tokens").select("access_token").eq("account_id", a.id).maybeSingle();
  const base = String(a.meta.base_url).replace(/\/$/, ""), s = a.meta.session;
  const h = { ...(tok?.access_token ? { "X-Api-Key": tok.access_token } : {}) };
  const get = async (p: string) => {
    for (let t = 0; ; t++) {
      const r = await fetch(base + p, { headers: h });
      if (r.ok) return r.json();
      const body = (await r.text()).slice(0, 200);
      if (r.status >= 500 && t < 4) { await new Promise((ok) => setTimeout(ok, 3000 * (t + 1))); continue; }
      throw new Error(`${r.status} ${p} ${body}`);
    }
  };
  let list: any[] = [];
  for (let off = 0; ; off += 100) {
    const pg = await get(`/api/${s}/chats?limit=100&offset=${off}&sortBy=conversationTimestamp&sortOrder=desc`).catch((e) => { console.log("WAHA chats:", e.message); return []; });
    list.push(...pg);
    const last = pg[pg.length - 1];
    if (pg.length < 100 || (last?.conversationTimestamp && last.conversationTimestamp < fromTs)) break;
  }
  list = list.filter((c) => String(c.id?._serialized ?? c.id).match(/@(c\.us|s\.whatsapp\.net|lid)$/));
  console.log("WAHA: chats", list.length);
  let n = 0, fail = 0, okc = 0;
  for (const c of list) {
    const id = String(c.id?._serialized ?? c.id);
    if (c.conversationTimestamp && c.conversationTimestamp < fromTs) continue;
    const ms: any[] = await get(`/api/${s}/chats/${encodeURIComponent(id)}/messages?limit=400&downloadMedia=false&filter.timestamp.gte=${fromTs}`).catch((e) => { if (n++ < 3) console.log("WAHA msgs:", e.message); fail++; return null; }) ?? [];
    if (ms.length) okc++;
    await new Promise((ok) => setTimeout(ok, 300));
    let phone = id.split("@")[0];
    if (id.endsWith("@lid")) { const r = await get(`/api/${s}/lids/${encodeURIComponent(id)}`).catch(() => null); if (r?.pn) phone = String(r.pn).split("@")[0]; }
    for (const m of ms) {
      if (!m.timestamp || m.timestamp < fromTs) continue;
      const t = (m.body || "") + (m.hasMedia ? ` [${m.media?.mimetype || m._data?.Info?.MediaType || "mídia"}${m.media?.filename ? " " + m.media.filename : ""}]` : "");
      add(phone, c.name ?? "", { at: new Date(m.timestamp * 1000).toISOString(), from: m.fromMe ? "loja" : "cliente", text: t }, "waha");
    }
  }
  console.log("WAHA: chats com mensagens", okc, "falharam", fail);
}

// 3) Filtra quem falou de Pix e guarda o trecho
const out: any[] = [];
for (const [k, c] of chats) {
  const seen = new Set<string>();
  const msgs = c.msgs.sort((x, y) => x.at.localeCompare(y.at)).filter((m) => { const d = m.at.slice(0, 16) + m.from + m.text.slice(0, 60); if (seen.has(d)) return false; seen.add(d); return true; });
  const hits = msgs.map((m, i) => (PIX.test(m.text) ? i : -1)).filter((i) => i >= 0);
  if (!hits.length) continue;
  const keep = new Set<number>();
  for (const i of hits) for (let j = Math.max(0, i - 12); j <= Math.min(msgs.length - 1, i + 6); j++) keep.add(j);
  out.push({ phone: k, name: c.name, src: [...c.src], total_msgs: msgs.length,
    values: [...new Set(msgs.flatMap((m) => m.text.match(/R\$\s?\d[\d.]*(,\d{2})?/g) ?? []))],
    trecho: [...keep].sort((a, b) => a - b).map((i) => `${msgs[i].at.slice(0, 16)} ${msgs[i].from}: ${msgs[i].text.slice(0, 400)}`) });
}
out.sort((a, b) => a.trecho[0].localeCompare(b.trecho[0]));
await Deno.writeTextFile("wa-pix.json", JSON.stringify({ from: FROM, chats_total: chats.size, com_pix: out.length, conversas: out }, null, 1));
console.log("conversas com Pix:", out.length, "de", chats.size);
console.log("=====JSON=====");
console.log(JSON.stringify(out));
