import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera, CalendarDays, Check, ChevronRight, Copy, Droplets, Flag, History, LogOut, MapPin, MessageCircle, Navigation, Pause, Play,
  Settings, Trash2, Video, X,
} from "lucide-react";
import {
  api, COR_AG, comprimirFoto, dataBR, distTotal, dataIsoBR, ErroApi, foneBR, hojeBR, horaBR, km, linkTutor, minutos, relogio, ROT_AG,
  servico, sessao, waLink,
} from "./lib";
import Mapa from "./Mapa";
import { useRastreio } from "./rastreio";
import type { Agendamento, Midia, Passeio, Ponto, StatusPasseio } from "./types";
import { Aviso, Botao, Campo, Card, Carregando, Folha, Galeria, inputCls, Logo, Pilula, Topo } from "./ui";

const ATIVO = "pc_passeio_ativo";
const ativo = {
  get: () => { try { return localStorage.getItem(ATIVO); } catch { return null; } },
  set: (id: string | null) => { try { id ? localStorage.setItem(ATIVO, id) : localStorage.removeItem(ATIVO); } catch { /* ok */ } },
};

// ---------------------------------------------------------------- entrada (senha criada no 1º acesso)
function Entrar({ onOk }: { onOk: () => void }) {
  const [info, setInfo] = useState<{ configurado: boolean } | null>(null);
  const [f, setF] = useState({ nome: "", whatsapp: "", pass: "" });
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { api<{ configurado: boolean }>("info").then(setInfo).catch((e) => setErro(e.message)); }, []);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      const r = await api<{ session: string }>(info?.configurado ? "login" : "setup", f);
      sessao.set(r.session);
      onOk();
    } catch (x) {
      setErro((x as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="min-h-screen bg-teal">
      <Topo><Logo /></Topo>
      <main className="mx-auto max-w-md px-4 pt-6">
        {!info ? (
          erro ? <p className="rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-700">{erro}</p> : <Carregando />
        ) : (
          <form onSubmit={enviar} className="pc-in space-y-4 rounded-3xl bg-creme p-5 shadow-card">
            <h1 className="font-titulo text-[30px] font-extrabold leading-tight text-teal-escuro">{info.configurado ? "Meu Painel" : "Criar o seu painel"}</h1>
            <p className="font-semibold text-stone-600">
              {info.configurado ? "Entre com a senha do passeador." : "Primeiro acesso: crie a senha do painel. Só quem tiver essa senha vê a agenda e faz os passeios."}
            </p>
            {!info.configurado && (
              <>
                <Campo rotulo="Seu nome"><input className={inputCls} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required maxLength={40} /></Campo>
                <Campo rotulo="Seu WhatsApp" dica="Aparece para o tutor no botão “Falar com o passeador”.">
                  <input className={inputCls} inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} placeholder="(61) 9 0000-0000" />
                </Campo>
              </>
            )}
            <Campo rotulo="Senha">
              <input className={inputCls} type="password" autoComplete={info.configurado ? "current-password" : "new-password"} value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} required minLength={6} />
            </Campo>
            {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-700">{erro}</p>}
            <Botao type="submit" tipo="sol" className="w-full text-lg" disabled={ocupado}>{info.configurado ? "Entrar" : "Criar e entrar"}</Botao>
          </form>
        )}
        <p className="mt-6 text-center text-sm font-semibold text-teal-claro"><a href="/passeios" className="underline">Voltar para a página do tutor</a></p>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- cartão de agendamento
function CartaoAg({ a, onIniciar, onStatus, ocupado }: { a: Agendamento; onIniciar?: () => void; onStatus: (s: string) => void; ocupado: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const s = servico(a.servico);
  const link = a.token ? linkTutor(a.token) : "";
  return (
    <Card className="space-y-3">
      <button className="flex w-full items-start gap-3 text-left" onClick={() => setAberto((x) => !x)} aria-expanded={aberto}>
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-sol-claro font-titulo text-[20px] font-extrabold text-sol-escuro">{a.horario}</div>
        <div className="min-w-0 flex-1">
          <div className="font-titulo text-[21px] font-extrabold leading-tight text-tinta">{a.pets}</div>
          <div className="truncate text-sm font-bold text-stone-500">{s.nome}{a.raca_porte ? ` · ${a.raca_porte}` : ""}</div>
          <div className="truncate text-sm font-semibold text-stone-500"><MapPin className="mr-0.5 inline h-3.5 w-3.5" />{a.endereco}</div>
        </div>
        <Pilula className={`shrink-0 ${COR_AG[a.status]}`}>{ROT_AG[a.status].replace("Aguardando confirmação", "Pendente")}</Pilula>
      </button>
      {aberto && (
        <div className="pc-in space-y-2 rounded-2xl bg-creme p-3 text-[15px] font-semibold text-stone-700">
          <p><b>Tutor:</b> {a.tutor_nome} · {foneBR(a.tutor_telefone)}</p>
          <p><b>Data:</b> {dataBR(a.data, true)} às {a.horario}</p>
          {a.observacoes && <p><b>Obs.:</b> {a.observacoes}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <a className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-3 font-bold text-teal-escuro" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.endereco + ", Brasília - DF")}`} target="_blank" rel="noreferrer">
              <Navigation className="h-4 w-4" />Rota
            </a>
            <a className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-3 font-bold text-folha" href={waLink(a.tutor_telefone, `Oi, ${a.tutor_nome}! Aqui é do Passeios para Cães, sobre o passeio do ${a.pets}.`)} target="_blank" rel="noreferrer">
              <MessageCircle className="h-4 w-4" />WhatsApp
            </a>
            {link && (
              <button className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-3 font-bold text-teal-escuro" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopiado(true); } catch { /* ok */ } }}>
                <Copy className="h-4 w-4" />{copiado ? "Copiado" : "Link do tutor"}
              </button>
            )}
          </div>
        </div>
      )}
      {a.status === "pendente" ? (
        <div className="grid grid-cols-2 gap-2">
          <Botao tipo="perigo" disabled={ocupado} onClick={() => onStatus("cancelado")}><X className="h-4 w-4" />Recusar</Botao>
          <Botao tipo="verde" disabled={ocupado} onClick={() => onStatus("confirmado")}><Check className="h-4 w-4" />Confirmar</Botao>
        </div>
      ) : onIniciar && (a.status === "confirmado" || a.status === "em_andamento") ? (
        <Botao tipo="sol" className="w-full text-lg" disabled={ocupado} onClick={onIniciar}>
          <Play className="h-5 w-5" />{a.status === "em_andamento" ? "Voltar ao passeio" : "Iniciar Passeio"}
        </Botao>
      ) : null}
      {a.status === "pendente" && a.token && (
        <a className="block text-center text-sm font-bold text-folha underline" target="_blank" rel="noreferrer" onClick={() => onStatus("confirmado")}
          href={waLink(a.tutor_telefone, `Oi, ${a.tutor_nome}! Passeio do ${a.pets} confirmado para ${dataBR(a.data, true)} às ${a.horario}. No dia, acompanhe ao vivo por aqui: ${link}`)}>
          Confirmar e avisar no WhatsApp
        </a>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- agenda
function Agenda({ ags, onIniciar, onStatus, ocupado }: { ags: Agendamento[]; onIniciar: (a: Agendamento) => void; onStatus: (a: Agendamento, s: string) => void; ocupado: boolean }) {
  const hoje = hojeBR();
  const pend = ags.filter((a) => a.status === "pendente");
  const doDia = ags.filter((a) => a.data === hoje && a.status !== "pendente" && a.status !== "cancelado");
  const pacotes = ags.filter((a) => a.servico.startsWith("mensal") && a.data < hoje && ["confirmado", "em_andamento"].includes(a.status));
  const proximos = ags.filter((a) => a.data > hoje && a.status === "confirmado");
  const Secao = ({ titulo, lista, iniciar, vazio }: { titulo: string; lista: Agendamento[]; iniciar?: boolean; vazio?: string }) =>
    lista.length || vazio ? (
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-titulo text-[24px] font-extrabold text-teal-escuro">
          {titulo}{lista.length > 0 && <span className="rounded-full bg-teal px-2.5 text-base text-white">{lista.length}</span>}
        </h2>
        {lista.length ? lista.map((a) => (
          <CartaoAg key={a.id} a={a} ocupado={ocupado} onStatus={(s) => onStatus(a, s)} onIniciar={iniciar ? () => onIniciar(a) : undefined} />
        )) : <p className="rounded-2xl bg-white/70 px-4 py-5 text-center font-semibold text-stone-500">{vazio}</p>}
      </section>
    ) : null;
  return (
    <div className="space-y-8">
      <Secao titulo="Aguardando confirmação" lista={pend} />
      <Secao titulo="Hoje" lista={doDia} iniciar vazio="Nenhum passeio marcado para hoje." />
      <Secao titulo="Pacotes mensais ativos" lista={pacotes} iniciar />
      <Secao titulo="Próximos dias" lista={proximos} iniciar />
    </div>
  );
}

// ---------------------------------------------------------------- passeio ativo
const LEGENDAS = ["Bebendo água!", "Fez xixi!", "Fez cocô!", "Brincando!", "Cheirando tudo", "Descansando", "Fez amizade"];

function Enviar({ arquivo, onFechar, onEnviar }: { arquivo: File | null; onFechar: () => void; onEnviar: (legenda: string) => Promise<void> }) {
  const [legenda, setLegenda] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const url = useMemo(() => (arquivo ? URL.createObjectURL(arquivo) : ""), [arquivo]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => setLegenda(""), [arquivo]);
  const video = arquivo?.type.startsWith("video");
  return (
    <Folha aberta={!!arquivo} onFechar={() => !ocupado && onFechar()} titulo={video ? "Enviar vídeo" : "Enviar foto"}>
      <div className="space-y-4">
        <div className="overflow-hidden rounded-3xl bg-black">
          {video ? <video src={url} controls playsInline className="max-h-[38vh] w-full" /> : <img src={url} alt="" className="max-h-[38vh] w-full object-contain" />}
        </div>
        <div className="flex flex-wrap gap-2">
          {LEGENDAS.map((l) => (
            <button key={l} onClick={() => setLegenda(l)} className={`min-h-[40px] rounded-full px-3 font-bold ${legenda === l ? "bg-teal text-white" : "bg-white text-teal-escuro shadow-card"}`}>{l}</button>
          ))}
        </div>
        <input className={inputCls} value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Legenda (opcional)" maxLength={120} />
        <Botao tipo="sol" className="w-full text-lg" disabled={ocupado}
          onClick={async () => { setOcupado(true); try { await onEnviar(legenda); } finally { setOcupado(false); } }}>
          {ocupado ? "Enviando…" : "Enviar para o tutor"}
        </Botao>
        {video && <p className="text-center text-[13px] font-semibold text-stone-500">Vídeos curtos (até ~1 min) chegam mais rápido.</p>}
      </div>
    </Folha>
  );
}

function PasseioAtivo({ passeioId, ag, onFim, avisar }: { passeioId: string; ag: Agendamento | undefined; onFim: () => void; avisar: (m: string) => void }) {
  const gps = useRastreio(passeioId);
  const [passeio, setPasseio] = useState<Passeio | null>(null);
  const [midias, setMidias] = useState<Midia[]>([]);
  const [agora, setAgora] = useState(Date.now());
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [confirmarFim, setConfirmarFim] = useState(false);
  const [resumo, setResumo] = useState<{ passeio: Passeio; pontos: Ponto[]; midias: Midia[] } | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const inFoto = useRef<HTMLInputElement>(null);
  const inVideo = useRef<HTMLInputElement>(null);
  const { iniciar, carregarPontos } = gps;

  useEffect(() => {
    api<{ passeio: Passeio; pontos: Ponto[]; midias: Midia[] }>("walk", { passeio_id: passeioId })
      .then((r) => {
        if (!r.passeio) return onFim();
        if (r.passeio.status === "finalizado") return setResumo(r);
        setPasseio(r.passeio);
        setMidias(r.midias);
        carregarPontos(r.pontos);
        iniciar();
      })
      .catch((e) => avisar(e.message));
  }, [passeioId, iniciar, carregarPontos, onFim, avisar]);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function mudarStatus(status: StatusPasseio) {
    setPasseio((p) => (p ? { ...p, status } : p));
    try { await api("walk_status", { passeio_id: passeioId, status }); } catch (e) { avisar((e as Error).message); }
  }

  async function enviarMidia(legenda: string) {
    if (!arquivo) return;
    const tipo = arquivo.type.startsWith("video") ? "video" : "foto";
    if (arquivo.size > 60 * 1024 * 1024) return avisar("Vídeo grande demais (máx. 60 MB). Grave um mais curto.");
    try {
      const corpo = tipo === "foto" ? await comprimirFoto(arquivo) : arquivo;
      const ext = (arquivo.name.split(".").pop() || "mp4").toLowerCase();
      const up = await api<{ url: string; path: string }>("media_upload", { passeio_id: passeioId, tipo, ext });
      const r = await fetch(up.url, { method: "PUT", headers: { "Content-Type": corpo.type || (tipo === "foto" ? "image/jpeg" : "video/mp4") }, body: corpo });
      if (!r.ok) throw new Error("O envio falhou. Confira a internet e tente de novo.");
      const s = await api<{ midia: Midia }>("media_save", { passeio_id: passeioId, path: up.path, tipo, legenda });
      setMidias((m) => [...m, s.midia]);
      setArquivo(null);
      avisar(tipo === "foto" ? "Foto enviada para o tutor!" : "Vídeo enviado para o tutor!");
    } catch (e) {
      avisar((e as Error).message);
    }
  }

  async function finalizar() {
    setFinalizando(true);
    try {
      await gps.enviar();
      gps.parar();
      const r = await api<{ passeio: Passeio; pontos: Ponto[]; midias: Midia[] }>("finish", { passeio_id: passeioId });
      setResumo(r);
      setConfirmarFim(false);
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setFinalizando(false);
    }
  }

  if (resumo) {
    const p = resumo.passeio;
    const texto = ag
      ? `Passeio do ${ag.pets} finalizado! ${minutos(p.duracao_s ?? 0)}, ${km(p.distancia_m)}${resumo.midias.length ? `, ${resumo.midias.length} fotos/vídeos` : ""}. Veja o trajeto e a galeria: ${ag.token ? linkTutor(ag.token) : ""}`
      : "";
    return (
      <div className="space-y-4">
        <Card className="space-y-1 text-center">
          <Flag className="mx-auto h-9 w-9 text-folha" />
          <h2 className="font-titulo text-[28px] font-extrabold text-teal-escuro">Passeio finalizado</h2>
          <p className="font-semibold text-stone-500">{ag?.pets} · enviado para o histórico do tutor</p>
        </Card>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Duração", relogio(p.duracao_s ?? 0)], ["Distância", km(p.distancia_m)], ["Mídias", String(resumo.midias.length)]].map(([r, v]) => (
            <div key={r} className="rounded-2xl bg-white py-3 shadow-card">
              <div className="font-titulo text-xl font-extrabold text-teal-escuro">{v}</div>
              <div className="text-[13px] font-bold text-stone-500">{r}</div>
            </div>
          ))}
        </div>
        <Mapa pontos={resumo.pontos} aoVivo={false} className="h-72 w-full overflow-hidden rounded-3xl" />
        <Galeria midias={resumo.midias} />
        {ag && (
          <a href={waLink(ag.tutor_telefone, texto)} target="_blank" rel="noreferrer" className="block">
            <Botao tipo="verde" className="w-full"><MessageCircle className="h-5 w-5" />Mandar o resumo no WhatsApp</Botao>
          </a>
        )}
        <Botao tipo="claro" className="w-full" onClick={onFim}>Voltar para a agenda</Botao>
      </div>
    );
  }

  if (!passeio) return <Carregando texto="Abrindo o passeio…" />;
  const decorrido = (agora - new Date(passeio.iniciado_em).getTime()) / 1000;
  const dist = distTotal(gps.pontos);
  const chipGps = {
    parado: ["GPS desligado", "bg-stone-200 text-stone-600"], procurando: ["Procurando sinal…", "bg-sol-claro text-sol-escuro"],
    ok: [`GPS ok · ±${Math.round(gps.precisao ?? 0)} m`, "bg-folha-claro text-folha"], fraco: [`Sinal fraco${gps.precisao ? ` · ±${Math.round(gps.precisao)} m` : ""}`, "bg-sol-claro text-sol-escuro"],
    negado: ["Localização bloqueada", "bg-red-50 text-red-700"], indisponivel: ["Sem GPS neste aparelho", "bg-red-50 text-red-700"],
  }[gps.estado];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pilula className={chipGps[1]}><Navigation className="h-3.5 w-3.5" />{chipGps[0]}</Pilula>
        {gps.pendentes > 3 && <Pilula className="bg-sol-claro text-sol-escuro">{gps.pendentes} pontos esperando internet</Pilula>}
      </div>
      {gps.estado === "negado" && (
        <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          Libere a localização para este site nas configurações do navegador (cadeado ao lado do endereço → Localização → Permitir) e toque em “Ligar GPS”.
        </p>
      )}
      {gps.estado === "parado" && <Botao tipo="sol" className="w-full" onClick={gps.iniciar}><Navigation className="h-5 w-5" />Ligar GPS</Botao>}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-teal px-4 py-3 text-white">
          <div className="text-sm font-bold text-teal-claro">Tempo</div>
          <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none">{relogio(decorrido)}</div>
        </div>
        <div className="rounded-3xl bg-teal px-4 py-3 text-white">
          <div className="text-sm font-bold text-teal-claro">Distância</div>
          <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none text-sol">{(dist / 1000).toFixed(2).replace(".", ",")}<span className="ml-1 text-lg text-white">km</span></div>
        </div>
      </div>

      <Mapa pontos={gps.pontos} aoVivo className="h-[38vh] min-h-[260px] w-full overflow-hidden rounded-3xl" />

      <div className="grid grid-cols-3 gap-2">
        {([["em_andamento", "Andando", Play], ["pausa_agua", "Água", Droplets], ["pausa", "Pausa", Pause]] as const).map(([st, rot, Ic]) => (
          <button key={st} onClick={() => mudarStatus(st)}
            className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl text-sm font-extrabold ${passeio.status === st ? "bg-teal text-white" : "bg-white text-teal-escuro shadow-card"}`}>
            <Ic className="h-5 w-5" />{rot}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Botao tipo="sol" className="min-h-[64px] text-lg" onClick={() => inFoto.current?.click()}><Camera className="h-6 w-6" />Foto</Botao>
        <Botao tipo="sol" className="min-h-[64px] text-lg" onClick={() => inVideo.current?.click()}><Video className="h-6 w-6" />Vídeo</Botao>
        <input ref={inFoto} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        <input ref={inVideo} type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      </div>

      {midias.length > 0 && (
        <div>
          <h3 className="mb-2 font-extrabold text-teal-escuro">Enviados ({midias.length})</h3>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {midias.map((m) => (
              <div key={m.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-stone-200">
                {m.tipo === "foto" ? <img src={m.url} alt="" className="h-full w-full object-cover" /> : <video src={m.url} muted playsInline className="h-full w-full object-cover" />}
                <button className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white" aria-label="Apagar"
                  onClick={async () => { await api("media_delete", { id: m.id }).catch(() => {}); setMidias((x) => x.filter((y) => y.id !== m.id)); }}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {ag?.token && (
        <a href={waLink(ag.tutor_telefone, `Oi, ${ag.tutor_nome}! O passeio do ${ag.pets} começou. Acompanhe ao vivo: ${linkTutor(ag.token)}`)} target="_blank" rel="noreferrer" className="block">
          <Botao tipo="claro" className="w-full"><MessageCircle className="h-5 w-5" />Avisar o tutor que começou</Botao>
        </a>
      )}
      <Botao tipo="primario" className="w-full min-h-[60px] text-lg" onClick={() => setConfirmarFim(true)}><Flag className="h-5 w-5" />Finalizar Passeio</Botao>
      <p className="text-center text-[13px] font-semibold text-stone-500">Deixe esta tela aberta durante o passeio: com a tela apagada, o celular pausa o GPS.</p>

      <Enviar arquivo={arquivo} onFechar={() => setArquivo(null)} onEnviar={enviarMidia} />
      <Folha aberta={confirmarFim} onFechar={() => setConfirmarFim(false)} titulo="Finalizar o passeio?">
        <p className="mb-4 font-semibold text-stone-600">O GPS desliga e o resumo (tempo, distância, mapa e fotos) vai para o histórico do tutor.</p>
        <div className="grid grid-cols-2 gap-2">
          <Botao tipo="claro" onClick={() => setConfirmarFim(false)}>Continuar</Botao>
          <Botao disabled={finalizando} onClick={finalizar}>{finalizando ? "Salvando…" : "Finalizar"}</Botao>
        </div>
      </Folha>
    </div>
  );
}

// ---------------------------------------------------------------- histórico
function Historico({ passeios, ags }: { passeios: Passeio[]; ags: Agendamento[] }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [det, setDet] = useState<{ pontos: Ponto[]; midias: Midia[] } | null>(null);
  const feitos = passeios.filter((p) => p.status === "finalizado");
  useEffect(() => {
    setDet(null);
    if (aberto) api<{ pontos: Ponto[]; midias: Midia[] }>("walk", { passeio_id: aberto }).then(setDet).catch(() => {});
  }, [aberto]);
  const totalKm = feitos.reduce((t, p) => t + p.distancia_m, 0);
  const doMes = feitos.filter((p) => dataIsoBR(p.iniciado_em).slice(0, 7) === hojeBR().slice(0, 7));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-teal px-4 py-3 text-white"><div className="text-sm font-bold text-teal-claro">Passeios no mês</div><div className="font-titulo text-[36px] font-extrabold leading-none">{doMes.length}</div></div>
        <div className="rounded-3xl bg-teal px-4 py-3 text-white"><div className="text-sm font-bold text-teal-claro">Já caminhados</div><div className="font-titulo text-[36px] font-extrabold leading-none text-sol">{km(totalKm)}</div></div>
      </div>
      {!feitos.length && <p className="rounded-2xl bg-white/70 px-4 py-6 text-center font-semibold text-stone-500">Os passeios finalizados aparecem aqui.</p>}
      {feitos.map((p) => {
        const a = ags.find((x) => x.id === p.agendamento_id);
        const sel = aberto === p.id;
        return (
          <Card key={p.id} className="space-y-3">
            <button className="flex w-full items-center justify-between text-left" onClick={() => setAberto(sel ? null : p.id)} aria-expanded={sel}>
              <span>
                <span className="block font-titulo text-[20px] font-extrabold text-tinta">{a?.pets ?? "Passeio"}</span>
                <span className="text-sm font-semibold text-stone-500">{dataBR(dataIsoBR(p.iniciado_em))} {horaBR(p.iniciado_em)} · {minutos(p.duracao_s ?? 0)} · {km(p.distancia_m)}</span>
              </span>
              <ChevronRight className={`text-stone-400 transition ${sel ? "rotate-90" : ""}`} />
            </button>
            {sel && (det ? (
              <div className="space-y-3">
                <Mapa pontos={det.pontos} aoVivo={false} className="h-60 w-full overflow-hidden rounded-2xl" />
                <Galeria midias={det.midias} />
              </div>
            ) : <Carregando />)}
          </Card>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- ajustes
function Ajustes({ sair, avisar }: { sair: () => void; avisar: (m: string) => void }) {
  const [f, setF] = useState({ nome: "", whatsapp: "", pass: "" });
  useEffect(() => { api<{ nome: string; whatsapp: string }>("info").then((i) => setF((x) => ({ ...x, nome: i.nome, whatsapp: i.whatsapp }))).catch(() => {}); }, []);
  return (
    <Card className="space-y-4">
      <Campo rotulo="Seu nome"><input className={inputCls} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
      <Campo rotulo="Seu WhatsApp"><input className={inputCls} inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Campo>
      <Campo rotulo="Nova senha" dica="Deixe vazio para manter a atual."><input className={inputCls} type="password" autoComplete="new-password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} /></Campo>
      <Botao className="w-full" onClick={async () => { try { await api("perfil", f); setF({ ...f, pass: "" }); avisar("Salvo!"); } catch (e) { avisar((e as Error).message); } }}>Salvar</Botao>
      <div className="rounded-2xl bg-creme p-3 text-sm font-semibold text-stone-600">
        Link para os tutores agendarem: <b className="break-all text-teal-escuro">{location.origin}/passeios</b>
      </div>
      <Botao tipo="perigo" className="w-full" onClick={sair}><LogOut className="h-4 w-4" />Sair do painel</Botao>
    </Card>
  );
}

// ---------------------------------------------------------------- painel
export default function Painel() {
  const [logado, setLogado] = useState(!!sessao.get());
  const [aba, setAba] = useState<"agenda" | "passeio" | "historico" | "ajustes">(ativo.get() ? "passeio" : "agenda");
  const [dados, setDados] = useState<{ agendamentos: Agendamento[]; passeios: Passeio[] } | null>(null);
  const [passeioId, setPasseioId] = useState<string | null>(ativo.get());
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const avisar = useCallback((m: string) => setAviso(m), []);

  const carregar = useCallback(async () => {
    try {
      setDados(await api("agenda", { de: hojeBR(-62), ate: hojeBR(120) }));
    } catch (e) {
      if (e instanceof ErroApi && e.status === 401) { sessao.set(""); setLogado(false); } else setAviso((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!logado) return;
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [logado, carregar]);

  const fimPasseio = useCallback(() => { ativo.set(null); setPasseioId(null); setAba("agenda"); carregar(); }, [carregar]);

  if (!logado) return <Entrar onOk={() => setLogado(true)} />;

  async function iniciar(a: Agendamento) {
    if (passeioId && a.passeio_id !== passeioId) { setAba("passeio"); return setAviso("Finalize o passeio em andamento antes de começar outro."); }
    setOcupado(true);
    try {
      const r = await api<{ passeio: Passeio }>("start", { agendamento_id: a.id });
      ativo.set(r.passeio.id);
      setPasseioId(r.passeio.id);
      setAba("passeio");
      carregar();
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }
  async function status(a: Agendamento, s: string) {
    setOcupado(true);
    try { await api("set_status", { id: a.id, status: s }); await carregar(); } catch (e) { setAviso((e as Error).message); } finally { setOcupado(false); }
  }

  const agAtivo = dados?.agendamentos.find((a) => a.passeio_id === passeioId) ??
    dados?.agendamentos.find((a) => a.id === dados.passeios.find((p) => p.id === passeioId)?.agendamento_id);
  const pendentes = dados?.agendamentos.filter((a) => a.status === "pendente").length ?? 0;
  const abas = [
    ["agenda", "Agenda", CalendarDays, pendentes],
    ["passeio", "Passeio", passeioId ? Navigation : Play, 0],
    ["historico", "Histórico", History, 0],
    ["ajustes", "Ajustes", Settings, 0],
  ] as const;

  return (
    <div className="min-h-screen pb-28">
      <Topo direita={<span className="rounded-full bg-sol px-3 py-1 text-sm font-extrabold text-teal-escuro">Meu Painel</span>}><Logo pequeno /></Topo>
      <main className="mx-auto max-w-xl px-4 pt-5">
        {aba === "agenda" && (dados ? <Agenda ags={dados.agendamentos} ocupado={ocupado} onIniciar={iniciar} onStatus={status} /> : <Carregando />)}
        {/* o passeio fica montado (escondido) para o GPS não parar ao trocar de aba */}
        <div className={aba === "passeio" ? "" : "hidden"}>
          {passeioId ? (
            <>
              <h1 className="mb-3 font-titulo text-[28px] font-extrabold leading-tight text-teal-escuro">
                {agAtivo ? `Passeando com ${agAtivo.pets}` : "Passeio em andamento"}
              </h1>
              <PasseioAtivo passeioId={passeioId} ag={agAtivo} onFim={fimPasseio} avisar={avisar} />
            </>
          ) : (
            <Card className="text-center">
              <Play className="mx-auto h-10 w-10 text-sol" />
              <p className="mt-2 font-bold text-stone-600">Nenhum passeio agora. Na Agenda, toque em “Iniciar Passeio”.</p>
            </Card>
          )}
        </div>
        {aba === "historico" && (dados ? <Historico passeios={dados.passeios} ags={dados.agendamentos} /> : <Carregando />)}
        {aba === "ajustes" && <Ajustes avisar={avisar} sair={() => { api("logout").catch(() => {}); sessao.set(""); setLogado(false); }} />}
      </main>
      <nav className="pc-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-teal-claro bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 px-2 pt-2">
          {abas.map(([id, rot, Ic, n]) => (
            <button key={id} onClick={() => setAba(id)}
              className={`relative flex min-h-[56px] flex-col items-center justify-center rounded-2xl text-[13px] font-extrabold ${aba === id ? "bg-teal text-white" : "text-teal-escuro"}`}>
              <Ic className="h-5 w-5" />{rot}
              {n > 0 && <span className="absolute right-2 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sol px-1 text-[12px] text-teal-escuro">{n}</span>}
              {id === "passeio" && passeioId && <span className="absolute right-3 top-2 h-2.5 w-2.5 rounded-full bg-red-500" />}
            </button>
          ))}
        </div>
      </nav>
      <Aviso msg={aviso} onFechar={() => setAviso("")} />
    </div>
  );
}

