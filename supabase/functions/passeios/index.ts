// App "Passeios para Cães" (/passeios). Público (sem JWT do Supabase): tutor usa o token do agendamento,
// passeador usa a sessão do painel (senha própria). Regras em _shared/passeios.ts
import { adminClient, corsHeaders, handleError, HttpError, json } from "../_shared/util.ts";
import * as P from "../_shared/passeios.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") return json({ ok: true });
    const b = await req.json().catch(() => ({}));
    const db = adminClient();
    switch (b.action) {
      case "info": return json(await P.info(db));
      case "setup": return json(await P.setup(db, b));
      case "login": return json(await P.login(db, b));
      case "logout": return json(await P.logout(db, b.session));
      case "book": return json(await P.book(db, b));
      case "mine": return json(await P.mine(db, b));
      case "live": return json(await P.live(db, b));
      case "slots": return json(await P.slots(db));
    }
    await P.requireWalker(db, b.session);
    switch (b.action) {
      case "perfil": return json(await P.perfil(db, b));
      case "agenda": return json(await P.agenda(db, b));
      case "set_status": return json(await P.setStatus(db, b));
      case "set_pago": return json(await P.setPago(db, b));
      case "start": return json(await P.start(db, b));
      case "points": return json(await P.points(db, b));
      case "walk_status": return json(await P.walkStatus(db, b));
      case "finish": return json(await P.finish(db, b));
      case "walk": return json(await P.walk(db, b));
      case "media_upload": return json(await P.mediaUpload(db, b));
      case "media_save": return json(await P.mediaSave(db, b));
      case "media_delete": return json(await P.mediaDelete(db, b));
      case "walk_delete": return json(await P.walkDelete(db, b));
      case "media_purge": return json(await P.mediaPurge(db, String(b.passeio_id ?? "")));
      case "horarios": return json(await P.horariosSalvar(db, b));
      case "push_key": return json(await P.pushKey(db));
      case "push_subscribe": return json(await P.pushSubscribe(db, b));
      case "push_unsubscribe": return json(await P.pushUnsubscribe(db, b));
    }
    throw new HttpError(400, "Ação desconhecida");
  } catch (e) {
    return handleError(e);
  }
});
