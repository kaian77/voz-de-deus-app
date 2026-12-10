// Prospecção automática da PáginasPro (Leads): o cron pega os leads novos com WhatsApp, monta a prévia de cada um
// (sem site = site novo; com site = "upgrade", com o que o site atual tem de real nas notas) e deixa a mensagem
// pronta numa fila de 1 toque em Leads → o dono envia pelo WhatsApp dele (sem robô no número pessoal: não leva ban).
// A prévia em si sai pelo mesmo caminho do atendente (landing_pages.auto_status = queued → runPaginasproJobs).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { igPublicProfile } from "./instagram.ts";
import { wahaChatIdFor, wahaSendText } from "./whatsapp.ts";
import { z } from "npm:zod@4";
import { generateJSON } from "./claude.ts";
import { clientOffer } from "./mercadopago.ts";
import { offerFor, systemPrompt } from "./paginaspro-agent.ts";
import { dispatchRender } from "./product-video.ts";

const SITE = "https://paginaspro.app.br";

type Audit = { ok: boolean; https: boolean; mobile: boolean; whatsapp: boolean; slow: boolean; title?: string; text?: string; instagram?: string; error?: string };

// Endereços que não são site próprio (iguais aos do video/leads.py): quem só tem isso é lead de site novo
const NOT_A_SITE = /instagram\.com|facebook\.com|fb\.com|fb\.me|wa\.me|wa\.link|whatsapp\.com|linktr\.ee|linkbio|bio\.link|beacons\.ai|business\.site|linkin\.bio|lnk\.bio|taplink|doctoralia|boaconsulta|agendor|google\.com|goo\.gl|bit\.ly|tiktok\.com|youtube\.com|ifood|sympla/i;
export const ownSite = (url?: string | null) => Boolean(url && /\./.test(url) && !NOT_A_SITE.test(url));

/** Olha o site atual de verdade (só o que dá para conferir): abre? tem https, ajuste para celular, botão de WhatsApp? */
export async function auditSite(url: string): Promise<Audit> {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const t0 = Date.now();
  try {
    const res = await fetch(href, { headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
    const html = (await res.text()).slice(0, 400_000);
    const ms = Date.now() - t0;
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
    return {
      ok: res.ok,
      https: res.url.startsWith("https://"),
      mobile: /<meta[^>]+name=["']viewport["']/i.test(html),
      whatsapp: /wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(html),
      slow: ms > 6000,
      title: html.match(/<title[^>]*>([^<]{1,120})/i)?.[1]?.trim(),
      instagram: html.match(/instagram\.com\/(?!p\/|reel\/|explore\/|accounts\/|share)([A-Za-z0-9_.]{2,30})/i)?.[1],
      text: text.slice(0, 1500),
    };
  } catch (e) {
    return { ok: false, https: false, mobile: false, whatsapp: false, slow: true, error: e instanceof Error ? e.message.slice(0, 120) : "não abriu" };
  }
}

/** O que o site atual tem de errado, em linguagem de gente (só o que o auditSite conferiu). */
function issues(a: Audit | null) {
  if (!a) return [];
  if (!a.ok) return ["não abriu aqui para mim"];
  return [
    !a.mobile && "no celular ele fica desajustado",
    !a.whatsapp && "não tem um botão direto para o WhatsApp",
    !a.https && "aparece como \"não seguro\" no navegador",
    a.slow && "demora um pouco para abrir",
  ].filter(Boolean) as string[];
}

/** "Clínica odontológica" (categoria do Google) -> "clínicas odontológicas"; sem jeito seguro -> null. */
const PLURAL: Record<string, string> = {
  "salão de beleza": "salões de beleza", "clínica de estética": "clínicas de estética", "centro de estética": "centros de estética",
  "pet shop": "pet shops", "barbearia": "barbearias", "designer de sobrancelhas": "designers de sobrancelha", "manicure": "manicures",
  "estúdio de beleza": "estúdios de beleza", "escritório de advocacia": "escritórios de advocacia", "academia": "academias",
};
function plural(t: string) {
  if (!t) return null;
  if (PLURAL[t]) return PLURAL[t];
  const one = (w: string) => /s$/.test(w) ? w : /ão$/.test(w) ? w.replace(/ão$/, "ões") : /[aeiou]$/.test(w) ? `${w}s` : /[rz]$/.test(w) ? `${w}es` : null;
  const words = t.split(" ");
  // substantivo + adjetivo ("clínica odontológica", "clínica veterinária"): os dois no plural
  if (words.length <= 2 && words.every((w) => /^[a-zà-ú]+$/.test(w))) {
    const out = words.map(one);
    return out.every(Boolean) ? out.join(" ") : null;
  }
  return null;
}

/** Variação fixa por lead (mensagens diferentes entre si parecem gente, não robô). */
const pick = <T,>(arr: T[], seed: string) => arr[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % arr.length];

/** 1ª abordagem, curta e natural: quem é, onde achou, a prévia pronta e uma pergunta. Sem preço (vai quando a pessoa
 * responder) e sem promessa. {saudacao} vira "Bom dia/Boa tarde/Boa noite" na hora de enviar (Studio). */
export function prospectMessage(lead: Record<string, any>, url: string | null, theme?: string | null) {
  const tema = String(theme ?? lead.category ?? "").split(",")[0].trim().toLowerCase();
  // "faço sites para nutricionistas": só com tema de uma palavra (plural simples); senão fica "faço sites" e pronto
  const forWho = ` para ${plural(tema) ?? "negócios locais"}`;
  const stars = lead.rating >= 4.5 && lead.reviews >= 10 ? pick([` (e que avaliações, hein! ${String(lead.rating).replace(".", ",")} ⭐)`, ` (${lead.reviews} avaliações, parabéns!)`], lead.id ?? "") : "";
  if (!url) return noLinkMessage(lead, forWho, stars);
  if (lead.kind === "upgrade") {
    const site = String(lead.website ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
    const found = issues(lead.site_audit).slice(0, 2);
    const why = found.length ? ` Reparei que ${found.join(" e ")}, então` : " Fiquei com vontade de mostrar uma ideia, então";
    return pick([
      `{saudacao}! Tudo bem? Aqui é o Bruno 🙂\nAchei vocês no Google${stars} e entrei no site (${site}).${why} montei uma versão nova, pensada para o celular:\n${url}\n\nAbre aí no celular e me fala o que achou?`,
      `{saudacao}! Sou o Bruno, faço sites${forWho}.\nVi o site de vocês (${site}).${why} fiz uma versão nova para vocês compararem, sem compromisso:\n${url}\n\nO que acham?`,
    ], lead.id ?? lead.name ?? "");
  }
  return pick([
    `{saudacao}! Tudo bem? Aqui é o Bruno 🙂\nAchei vocês no Google Maps${stars} e vi que ainda não têm site, aí montei um rapidinho para verem como ficaria:\n${url}\n\nAbre no celular e me fala o que achou?`,
    `{saudacao}! Sou o Bruno, faço sites${forWho}.\nVi vocês no Google Maps${stars} e tomei a liberdade de montar uma prévia do site de vocês, sem compromisso:\n${url}\n\nSe quiser mudar alguma coisa, é só me dizer 😉`,
    `Oi, tudo certo? Bruno aqui 👋\nEstava vendo${forWho.replace(" para", "")} da região no Google e vocês me chamaram atenção${stars}. Fiz uma prévia de site para vocês:\n${url}\n\nDá uma olhadinha quando puder?`,
  ], lead.id ?? lead.name ?? "");
}

/** 1ª mensagem sem prévia pronta: oferece montar uma de graça (a página só é feita para quem responder). */
function noLinkMessage(lead: Record<string, any>, forWho: string, stars: string) {
  if (lead.kind === "upgrade") {
    const site = String(lead.website ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
    const found = issues(lead.site_audit).slice(0, 2);
    const why = found.length ? ` Reparei que ${found.join(" e ")}.` : "";
    return pick([
      `{saudacao}! Tudo bem? Aqui é o Bruno 🙂\nAchei vocês no Google${stars} e entrei no site (${site}).${why}\n\nFaço sites${forWho} e posso montar uma versão nova, pensada para o celular, para vocês compararem. Sem custo e sem compromisso. Querem ver?`,
      `{saudacao}! Sou o Bruno, faço sites${forWho}.\nVi o site de vocês (${site}).${why} Posso montar uma prévia de um site novo para vocês verem, de graça. Topam?`,
    ], lead.id ?? lead.name ?? "");
  }
  return pick([
    `{saudacao}! Tudo bem? Aqui é o Bruno 🙂\nAchei vocês no Google Maps${stars} e vi que ainda não têm site.\n\nFaço sites${forWho} e posso montar uma prévia do site de vocês para verem como ficaria, sem custo e sem compromisso. Querem ver?`,
    `{saudacao}! Sou o Bruno, faço sites${forWho}.\nVi vocês no Google Maps${stars} e notei que ainda não têm site. Posso montar uma prévia grátis para vocês darem uma olhada?`,
    `Oi, tudo certo? Bruno aqui 👋\nEstava vendo${forWho.replace(" para", "")} da região no Google e vocês me chamaram atenção${stars}. Vi que ainda não têm site: posso montar uma prévia para vocês, sem compromisso?`,
  ], lead.id ?? lead.name ?? "");
}

const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) + "T03:00:00Z"; // meia-noite de Brasília

/** Cron: põe a prévia de 1 lead por rodada na fila, até o limite do dia, para cada dono com a prospecção ligada. */
// Fila de leads vazia → busca nova no Google Maps sozinha (no máximo 1 por dia), girando ramos × regiões do DF
// e entorno sem repetir o que já foi buscado. Profissional autônomo e região fora do Plano rendem mais (teste de 10/11/2026).
const AUTO_NICHES = [
  "nutricionista, psicólogo, fisioterapeuta",
  "designer de sobrancelhas, manicure, salão de beleza",
  "dentista, clínica de estética, podólogo",
  "barbearia, personal trainer, pilates",
  "fonoaudiólogo, terapeuta ocupacional, psicopedagogo",
  "advogado, contador, despachante",
  "veterinário, pet shop, banho e tosa",
  "maquiadora, lash designer, esteticista",
];
const AUTO_PLACES = [
  "Taguatinga DF", "Ceilândia DF", "Samambaia DF", "Águas Claras DF", "Guará DF", "Sobradinho DF", "Planaltina DF", "Gama DF",
  "Santa Maria DF", "Recanto das Emas DF", "Vicente Pires DF", "Riacho Fundo DF", "Núcleo Bandeirante DF", "Asa Norte, Brasília DF",
  "Asa Sul, Brasília DF", "Sudoeste, Brasília DF", "Lago Sul DF", "Valparaíso de Goiás GO", "Luziânia GO", "Cidade Ocidental GO",
];
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export async function refillLeads(db: SupabaseClient, userId: string) {
  const { data: recent } = await db.from("lead_searches").select("id").eq("user_id", userId)
    .or(`status.in.(queued,running),created_at.gte.${new Date(Date.now() - 20 * 3600_000).toISOString()}`).limit(1);
  if (recent?.length) return null; // já tem busca rodando ou uma de hoje
  const { data: past } = await db.from("lead_searches").select("query,place").eq("user_id", userId).limit(1000);
  const done = new Set((past ?? []).map((r) => `${norm(r.query)}|${norm(r.place)}`));
  for (const place of AUTO_PLACES) for (const query of AUTO_NICHES) {
    if (done.has(`${norm(query)}|${norm(place)}`)) continue;
    const { data, error } = await db.from("lead_searches").insert({ user_id: userId, query, place, wanted: 40 }).select("id").single();
    if (error) throw error;
    await dispatchRender("leads.yml");
    return data;
  }
  return null; // todas as combinações já foram buscadas
}

export async function runProspecting(db: SupabaseClient) {
  const { data: owners } = await db.from("brand_settings").select("user_id,prospect_per_day").eq("prospect_enabled", true).limit(5);
  const out = [];
  for (const o of owners ?? []) {
    // Lead preso em "building" (prévia antiga ainda montando): espera terminar
    const { count: busy } = await db.from("leads").select("id", { count: "exact", head: true }).eq("user_id", o.user_id).eq("prospect_status", "building");
    if (busy) continue;
    const { count: done } = await db.from("leads").select("id", { count: "exact", head: true }).eq("user_id", o.user_id).gte("prospect_at", today());
    if ((done ?? 0) >= (o.prospect_per_day ?? 15)) continue;
    const { data: lead } = await db.from("leads").select("*").eq("user_id", o.user_id).eq("status", "new").is("prospect_status", null)
      .not("whatsapp", "is", null).order("created_at", { ascending: false }).order("reviews", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
    if (!lead) { await refillLeads(db, o.user_id).catch((e) => console.error("refillLeads", e)); continue; }
    const { data: claimed } = await db.from("leads").update({ prospect_status: "building", prospect_at: new Date().toISOString() })
      .eq("id", lead.id).is("prospect_status", null).select("id").maybeSingle();
    if (!claimed) continue;
    try {
      // Instagram do lead (link no Maps): a bio pode ter site próprio → vira upgrade
      let igUser = String(lead.instagram ?? lead.social ?? "").match(/instagram\.com\/([A-Za-z0-9_.]{2,30})/i)?.[1] ?? null;
      if (igUser && lead.kind !== "upgrade") {
        const profile = await igPublicProfile(igUser).catch(() => null);
        if (profile && ownSite(profile.website)) {
          Object.assign(lead, { kind: "upgrade", website: profile.website });
          await db.from("leads").update({ kind: "upgrade", website: profile.website }).eq("id", lead.id);
        }
      }
      const audit = lead.kind === "upgrade" && lead.website ? await auditSite(lead.website) : null;
      // Site com link do Instagram: a página puxa as fotos e a bio de lá também
      if (!igUser && audit?.instagram) igUser = audit.instagram;
      if (igUser) await db.from("leads").update({ instagram: `https://instagram.com/${igUser}` }).eq("id", lead.id);
      // Desde 10/12/2026 a prospecção não cria mais a landing sozinha (custo do banco/storage): a 1ª mensagem
      // oferece a prévia grátis e o dono monta a página só para quem responder (botão "Landing" no lead/CRM).
      const { data: search } = lead.search_id ? await db.from("lead_searches").select("query").eq("id", lead.search_id).maybeSingle() : { data: null };
      const { data: existing } = await db.from("landing_pages").select("id,slug,status,domain").eq("lead_id", lead.id).neq("status", "draft").maybeSingle();
      const url = existing ? (existing.status === "published" && existing.domain ? `https://${existing.domain}` : `${SITE}/p/${existing.slug}`) : null;
      const theme = lead.category || (search?.query?.includes(",") ? null : search?.query);
      await db.from("leads").update({
        site_audit: audit, prospect_status: "ready", prospect_message: prospectMessage({ ...lead, site_audit: audit }, url, theme),
        ...(existing ? { landing_id: existing.id } : {}),
      }).eq("id", lead.id);
      const pageId = existing?.id ?? null;
      out.push({ lead: lead.id, page: pageId });
    } catch (e) {
      await db.from("leads").update({ prospect_status: "failed", prospect_message: e instanceof Error ? e.message.slice(0, 300) : String(e) }).eq("id", lead.id);
    }
  }
  return out;
}

/** Prévia do lead pronta (chamado pelo runPaginasproJobs): escreve a mensagem e põe na fila de envio. */
export async function prospectReady(db: SupabaseClient, pageId: string) {
  const { data: page } = await db.from("landing_pages").select("id,user_id,slug,status,domain,lead_id").eq("id", pageId).maybeSingle();
  if (!page?.lead_id) return;
  const { data: lead } = await db.from("leads").select("*").eq("id", page.lead_id).maybeSingle();
  if (!lead || !["building", null].includes(lead.prospect_status)) return;
  const { data: search } = lead.search_id ? await db.from("lead_searches").select("query").eq("id", lead.search_id).maybeSingle() : { data: null };
  const url = page.status === "published" && page.domain ? `https://${page.domain}` : `${SITE}/p/${page.slug}`;
  await db.from("leads").update({ prospect_status: "ready", prospect_message: prospectMessage(lead, url, lead.category || (search?.query?.includes(",") ? null : search?.query)), landing_id: page.id }).eq("id", lead.id);
}

/** Prévia do lead falhou: o lead sai da fila (não trava o motor). */
export async function prospectFailed(db: SupabaseClient, leadId: string, error: string) {
  await db.from("leads").update({ prospect_status: "failed", prospect_message: error.slice(0, 300) }).eq("id", leadId).eq("prospect_status", "building");
}

// ---------------------------------------------------------------------------
// "Enviar todos": o Studio põe os leads na fila (send_after espaçado 4 a 9 min, send_text com {saudacao}); o cron
// manda 1 por vez pelo WhatsApp conectado no WAHA, só de seg a sáb das 8h às 20h (Brasília), no máximo 30 por dia
// e com pelo menos 3 min entre um e outro. 3 erros seguidos pausam a fila e avisam no celular.
// ---------------------------------------------------------------------------
const BOT_DAILY_MAX = 30;

function brasilia() {
  const d = new Date(Date.now() - 3 * 3600_000);
  return { hour: d.getUTCHours(), day: d.getUTCDay() };
}

const greetingNow = () => {
  const h = brasilia().hour;
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

export async function runProspectSends(db: SupabaseClient) {
  const { hour, day } = brasilia();
  if (day === 0 || hour < 8 || hour >= 20) return null;
  const now = new Date().toISOString();
  const { data: next } = await db.from("leads").select("*").not("send_after", "is", null).lte("send_after", now).order("send_after").limit(1).maybeSingle();
  if (!next) return null;
  // Espaço mínimo e limite do dia (contando tudo o que o robô mandou)
  const { count: recent } = await db.from("leads").select("id", { count: "exact", head: true }).eq("user_id", next.user_id).gte("bot_sent_at", new Date(Date.now() - 3 * 60_000).toISOString());
  if (recent) return null;
  const { count: today } = await db.from("leads").select("id", { count: "exact", head: true }).eq("user_id", next.user_id).gte("bot_sent_at", new Date(Date.now() - 24 * 3600_000).toISOString());
  if ((today ?? 0) >= BOT_DAILY_MAX) return null;

  // Prospecção só sai do WhatsApp marcado como PáginasPro: nunca do número da loja (puxar conversa em massa derruba o número)
  const { data: acc } = await db.from("social_accounts").select("id,meta").eq("user_id", next.user_id).eq("platform", "whatsapp").eq("meta->>provider", "waha").eq("meta->>brand", "paginaspro").limit(1).maybeSingle();
  if (!acc) {
    await pauseOutbox(db, next.user_id, "Conecte um WhatsApp da PáginasPro em Contas → WhatsApp (QR code) e marque a marca PáginasPro. O número da loja não faz prospecção.");
    return { paused: "sem whatsapp" };
  }
  const { data: token } = await db.from("account_tokens").select("access_token").eq("account_id", acc.id).maybeSingle();
  const cfg = { base_url: acc.meta.base_url, session: acc.meta.session, api_key: token?.access_token || null };
  // Trava: tira da fila antes de mandar (outra rodada do cron não manda duas vezes)
  const { data: claimed } = await db.from("leads").update({ send_after: null, bot_sent_at: now }).eq("id", next.id).not("send_after", "is", null).select("id").maybeSingle();
  if (!claimed) return null;
  try {
    const chatId = await wahaChatIdFor(cfg, String(next.whatsapp ?? ""));
    await wahaSendText(cfg, chatId, String(next.send_text ?? "").split("{saudacao}").join(greetingNow()));
    const first = next.status === "new";
    await db.from("leads").update({
      send_text: null, send_error: null, last_touch_at: now,
      ...(first ? { status: "contacted", prospect_status: "sent", contacted_at: now } : { followups: (next.followups ?? 0) + 1 }),
    }).eq("id", next.id);
    return { sent: next.id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const noWhats = /não tem WhatsApp/.test(msg);
    await db.from("leads").update({ send_text: null, send_error: msg.slice(0, 200), ...(noWhats ? { status: "lost", lost_reason: "Número sem WhatsApp", closed_at: now } : {}) }).eq("id", next.id);
    if (!noWhats) {
      const { count: errors } = await db.from("leads").select("id", { count: "exact", head: true }).eq("user_id", next.user_id).not("send_error", "is", null).gte("bot_sent_at", new Date(Date.now() - 30 * 60_000).toISOString());
      if ((errors ?? 0) >= 3) await pauseOutbox(db, next.user_id, `3 envios falharam seguidos (${msg.slice(0, 80)}). Confira o WhatsApp em Contas.`);
    }
    return { error: msg };
  }
}

/** Para a fila (os leads voltam para onde estavam) e avisa no celular. */
async function pauseOutbox(db: SupabaseClient, userId: string, why: string) {
  await db.from("leads").update({ send_after: null, send_text: null, send_error: why.slice(0, 200) }).eq("user_id", userId).not("send_after", "is", null);
  const { notify } = await import("./push.ts");
  await notify(db, userId, "⏸️ Envio automático pausado", why, "/studio/crm").catch(() => undefined);
}

// ---------------------------------------------------------------------------
// CRM: o dono conversa com o lead no WhatsApp pessoal (não conectado). Ele cola o que o cliente respondeu e a IA
// escreve a resposta como o atendente da PáginasPro, com a prévia, os preços da prospecção e o link de pagamento
// só daquele cliente (Mercado Pago, valor certo). A conversa fica em leads.chat para a próxima resposta ter contexto.
// ---------------------------------------------------------------------------
const Reply = z.object({
  reply: z.string().describe("resposta para o Bruno mandar no WhatsApp: curta (até 4 frases), natural, em primeira pessoa; vazio se não precisa responder"),
  stage: z.enum(["talking", "won", "lost"]).describe("talking = conversa segue; won = o cliente disse que pagou ou fechou; lost = recusou de vez"),
  note: z.string().describe("1 frase para o Bruno: o que o cliente quer ou o próximo passo (ex.: 'pediu para trocar a cor', 'vai pagar amanhã')"),
});

/** Links e preços para este lead: à vista com link do Mercado Pago só dele (valor certo), mensal pelo link fixo. */
export async function leadOffer(db: SupabaseClient, lead: Record<string, any>) {
  const offer = await offerFor(db, lead.user_id);
  const { data: page } = lead.landing_id ? await db.from("landing_pages").select("id,name,pay_links,slug,status,domain").eq("id", lead.landing_id).maybeSingle() : { data: null };
  const o = page ? await clientOffer(db, page, offer).catch(() => offer) : offer;
  const upgrade = lead.kind === "upgrade";
  return {
    page,
    url: page ? (page.status === "published" && page.domain ? `https://${page.domain}` : `${SITE}/p/${page.slug}`) : null,
    oneTime: Number(upgrade ? o.upgradeOneTime : o.oneTime),
    oneTimeLink: String((upgrade ? o.upgradeOneTimeLink : o.oneTimeLink) ?? ""),
    monthly: Number(upgrade ? o.upgradeMonthly : o.monthly),
    monthlyLink: String(o.monthlyLink ?? ""),
    change: Number(o.change),
    offer: o,
  };
}

export async function crmReply(db: SupabaseClient, userId: string, leadId: string, clientText: string, myText?: string) {
  const { data: lead } = await db.from("leads").select("*").eq("id", leadId).eq("user_id", userId).maybeSingle();
  if (!lead) throw new Error("Lead não encontrado");
  const chat: { from: "me" | "client"; text: string; at: string }[] = Array.isArray(lead.chat) ? lead.chat : [];
  const now = new Date().toISOString();
  if (!chat.length && lead.prospect_message) chat.push({ from: "me", text: String(lead.prospect_message).split("{saudacao}").join("Oi"), at: lead.contacted_at ?? now });
  if (myText?.trim()) chat.push({ from: "me", text: myText.trim(), at: now });
  if (clientText.trim()) chat.push({ from: "client", text: clientText.trim(), at: now });
  const p = await leadOffer(db, lead);
  const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const context =
    `\n\nCONTEXTO DESTA CONVERSA: o Bruno achou este negócio no Google Maps e mandou do WhatsApp dele uma prévia pronta, sem a pessoa ter pedido. ` +
    `Você escreve a resposta que ele vai mandar (ele copia e envia). Negócio: ${lead.name}${lead.category ? ` (${lead.category})` : ""}. ` +
    (lead.kind === "upgrade" ? `Eles JÁ TÊM site (${lead.website}); a proposta é trocar pelo nosso, mais bonito e feito para o celular. ` : "Eles não têm site. ") +
    `Prévia: ${p.url ?? "(ainda sem link)"} (modelo Premium, animado). ` +
    `PREÇO DESTA PROPOSTA (vale sobre a tabela de planos acima, é a condição da prospecção, inclusive para o Premium): ${brl(p.oneTime)} à vista` +
    `${p.oneTimeLink ? ` (link de pagamento só deste cliente: ${p.oneTimeLink})` : ""} ou ${brl(p.monthly)}/mês com alterações inclusas${p.monthlyLink ? ` (assinatura: ${p.monthlyLink})` : ""}. ` +
    `Alteração depois no à vista: ${brl(p.change)}. Domínio próprio é opcional (o cliente compra uns R$ 40/ano no Registro.br e o Bruno configura). ` +
    `Mande o link de pagamento só quando a pessoa quiser fechar. Se pedir ajuste na prévia, diga que o Bruno ajusta e manda o link de novo (não invente que já ajustou). ` +
    `Se a pessoa disser que não tem interesse, agradeça com educação em 1 frase e stage=lost. Nunca insista mais de uma vez.`;
  const transcript = chat.slice(-16).map((m) => `${m.from === "client" ? "CLIENTE" : "BRUNO"}: ${m.text}`).join("\n");
  const out = await generateJSON(Reply, systemPrompt(p.offer, "whatsapp") + context, `Conversa até agora:\n${transcript}\n\nEscreva a próxima mensagem do Bruno.`, "low");
  const patch: Record<string, unknown> = { chat: chat.slice(-40), last_touch_at: now };
  if (clientText.trim() && ["new", "contacted"].includes(lead.status)) Object.assign(patch, { status: "replied", replied_at: lead.replied_at ?? now });
  await db.from("leads").update(patch).eq("id", lead.id);
  return { ...out, chat: patch.chat };
}

/** Resposta enviada pelo Bruno: entra na conversa do lead. */
export async function crmSent(db: SupabaseClient, userId: string, leadId: string, text: string) {
  const { data: lead } = await db.from("leads").select("chat").eq("id", leadId).eq("user_id", userId).maybeSingle();
  if (!lead) throw new Error("Lead não encontrado");
  const chat = [...(Array.isArray(lead.chat) ? lead.chat : []), { from: "me", text, at: new Date().toISOString() }].slice(-40);
  await db.from("leads").update({ chat, last_touch_at: new Date().toISOString() }).eq("id", leadId);
  return { chat };
}

/** Barra "Gostei, quero o meu" da prévia: grava preços e links (à vista só deste cliente) em landing_pages.checkout. */
export async function previewCheckout(db: SupabaseClient, pageId: string) {
  const { data: page } = await db.from("landing_pages").select("id,user_id,name,lead_id,pay_links,tier").eq("id", pageId).maybeSingle();
  if (!page) return;
  const { data: lead } = page.lead_id ? await db.from("leads").select("kind").eq("id", page.lead_id).maybeSingle() : { data: null };
  const offer = await offerFor(db, page.user_id);
  const o = await clientOffer(db, page, offer).catch(() => offer);
  const { data: settings } = await db.from("brand_settings").select("landing_offer").eq("user_id", page.user_id).maybeSingle();
  const upgrade = lead?.kind === "upgrade";
  const bio = page.tier === "bio";
  const checkout = {
    oneTime: Number(bio ? o.bioOneTime : upgrade ? o.upgradeOneTime : o.oneTime),
    oneTimeLink: String((bio ? o.bioOneTimeLink : upgrade ? o.upgradeOneTimeLink : o.oneTimeLink) ?? "") || null,
    monthly: Number(bio ? o.bioMonthly : upgrade ? o.upgradeMonthly : o.monthly),
    monthlyLink: String((bio ? o.bioMonthlyLink : o.monthlyLink) ?? "") || null,
    whatsapp: String((settings?.landing_offer as Record<string, unknown> | null)?.whatsapp ?? "5561992372216").replace(/\D/g, ""),
    upgrade,
  };
  await db.from("landing_pages").update({ checkout }).eq("id", page.id);
}
