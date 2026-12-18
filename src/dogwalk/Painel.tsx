import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera, CalendarDays, Check, ChevronRight, Copy, Droplets, Flag, History, LogOut, MapPin, MessageCircle, Navigation, Pause, Play, Plus,
  Repeat, Send, Settings, Trash2, X,
} from "lucide-react";
import {
  api, COR_AG, comprimirFoto, dataBR, diaCurto, distTotal, proximosDias, dataIsoBR, ErroApi, foneBR, hojeBR, horaBR, km, linkTutor, minutos, relogio, ROT_AG,
  servico, sessao, waLink,
} from "./lib";
import Mapa from "./Mapa";
import { useRastreio } from "./rastreio";
import { imagemResumo } from "./resumoImg";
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
function CartaoAg({ a, onIniciar, onStatus, onPago, onVer, ocupado }: { a: Agendamento; onIniciar?: () => void; onStatus: (s: string) => void; onPago: (p: boolean) => void; onVer?: () => void; ocupado: boolean }) {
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
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Pilula className={COR_AG[a.status]}>{ROT_AG[a.status].replace("Aguardando confirmação", "Pendente")}</Pilula>
          {a.status !== "cancelado" && <Pilula className={a.pago ? "bg-folha-claro text-folha" : "bg-red-50 text-red-700"}>{a.pago ? "Pago" : "Não pago"}</Pilula>}
        </span>
      </button>
      {aberto && (
        <div className="pc-in space-y-2 rounded-2xl bg-creme p-3 text-[15px] font-semibold text-stone-700">
          <p><b>Tutor:</b> {a.tutor_nome} · {foneBR(a.tutor_telefone)}</p>
          <p><b>Data:</b> {dataBR(a.data, true)} às {a.horario}</p>
          {a.observacoes && <p><b>Obs.:</b> {a.observacoes}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            {a.status !== "cancelado" && (
              <button className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 font-bold ${a.pago ? "bg-white text-stone-600" : "bg-folha text-white"}`} disabled={ocupado} onClick={() => onPago(!a.pago)}>
                <Check className="h-4 w-4" />{a.pago ? "Desmarcar pago" : "Recebi o pagamento"}
              </button>
            )}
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
      {onVer && (
        <Botao tipo="claro" className="w-full" onClick={onVer}><Flag className="h-5 w-5" />{a.status === "concluido" ? "Ver passeio feito" : "Ver último passeio feito"}</Botao>
      )}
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
function Agenda({ ags, passeios, horarios, onHorarios, onIniciar, onStatus, onPago, onVer, ocupado }: {
  ags: Agendamento[]; passeios: Passeio[]; horarios: Record<string, string[]>; onHorarios: (dias: Record<string, string[]>) => Promise<void>;
  onIniciar: (a: Agendamento) => void; onStatus: (a: Agendamento, s: string) => void; onPago: (a: Agendamento, p: boolean) => void;
  onVer: (passeioId: string | null) => void; ocupado: boolean;
}) {
  // passeio feito mais recente de cada agendamento (no pacote mensal, o último)
  const feitos = passeios.filter((p) => p.status === "finalizado");
  const feitoDe = (a: Agendamento) => feitos.filter((p) => p.agendamento_id === a.id).sort((x, y) => y.iniciado_em.localeCompare(x.iniciado_em))[0];
  const hojeFeitos = feitos.filter((p) => dataIsoBR(p.iniciado_em) === hojeBR());
  const mesFeitos = feitos.filter((p) => dataIsoBR(p.iniciado_em).slice(0, 7) === hojeBR().slice(0, 7));
  const hoje = hojeBR();
  const [dia, setDia] = useState(hoje);
  const pend = ags.filter((a) => a.status === "pendente");
  const doDia = ags.filter((a) => a.data === dia && a.status !== "pendente" && a.status !== "cancelado");
  const pacotes = ags.filter((a) => a.servico.startsWith("mensal") && a.data < hoje && ["confirmado", "em_andamento"].includes(a.status));
  const Secao = ({ titulo, lista, iniciar, vazio }: { titulo: string; lista: Agendamento[]; iniciar?: boolean; vazio?: string }) =>
    lista.length || vazio ? (
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-titulo text-[24px] font-extrabold text-teal-escuro">
          {titulo}{lista.length > 0 && <span className="rounded-full bg-teal px-2.5 text-base text-white">{lista.length}</span>}
        </h2>
        {lista.length ? lista.map((a) => (
          <CartaoAg key={a.id} a={a} ocupado={ocupado} onStatus={(s) => onStatus(a, s)} onPago={(p) => onPago(a, p)} onIniciar={iniciar ? () => onIniciar(a) : undefined}
            onVer={feitoDe(a) ? () => onVer(feitoDe(a)!.id) : undefined} />
        )) : <p className="rounded-2xl bg-white/70 px-4 py-5 text-center font-semibold text-stone-500">{vazio}</p>}
      </section>
    ) : null;
  return (
    <div className="space-y-8">
      <button onClick={() => onVer(null)} className="grid w-full grid-cols-3 gap-2 rounded-3xl bg-teal p-3 text-left text-white shadow-card">
        {[["Feitos hoje", String(hojeFeitos.length)], ["No mês", String(mesFeitos.length)], ["Km no mês", km(mesFeitos.reduce((t, p) => t + p.distancia_m, 0)).replace(" km", "")]].map(([r, v]) => (
          <span key={r} className="rounded-2xl bg-white/10 px-3 py-2">
            <span className="block font-titulo text-[28px] font-extrabold leading-none text-sol">{v}</span>
            <span className="text-[13px] font-bold text-teal-claro">{r}</span>
          </span>
        ))}
        <span className="col-span-3 text-center text-sm font-extrabold">Ver passeios feitos →</span>
      </button>
      <Secao titulo="Aguardando confirmação" lista={pend} />
      <section className="space-y-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {proximosDias(21).map((d) => {
            const c = diaCurto(d), sel = d === dia;
            const n = ags.filter((a) => a.data === d && a.status !== "cancelado").length;
            const livres = (horarios[d]?.length ?? 0) > 0;
            return (
              <button key={d} onClick={() => setDia(d)}
                className={`relative flex w-[64px] shrink-0 flex-col items-center rounded-2xl py-2 font-extrabold ${sel ? "bg-teal text-white" : "bg-white text-teal-escuro shadow-card"}`}>
                <span className="text-[13px] capitalize">{d === hoje ? "hoje" : c.semana}</span>
                <span className="font-titulo text-[26px] leading-none">{c.num}</span>
                <span className={`mt-1 h-1.5 w-6 rounded-full ${n ? "bg-sol" : livres ? "bg-folha" : sel ? "bg-white/30" : "bg-stone-200"}`} />
              </button>
            );
          })}
        </div>
        <p className="text-[13px] font-semibold text-stone-500"><span className="mr-1 inline-block h-2 w-4 rounded-full bg-folha" />com horário livre <span className="ml-3 mr-1 inline-block h-2 w-4 rounded-full bg-sol" />com passeio</p>
      </section>
      <Secao titulo={dia === hoje ? "Passeios de hoje" : `Passeios · ${dataBR(dia)}`} lista={doDia} iniciar vazio="Nenhum passeio neste dia." />
      <DiaHorarios dia={dia} horas={horarios[dia] ?? []} ocupados={ags.filter((a) => a.data === dia && a.status !== "cancelado")} onSalvar={onHorarios} ocupado={ocupado} />
      <Secao titulo="Pacotes mensais ativos" lista={pacotes} iniciar />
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
  return (
    <Folha aberta={!!arquivo} onFechar={() => !ocupado && onFechar()} titulo="Enviar foto">
      <div className="space-y-4">
        <div className="overflow-hidden rounded-3xl bg-black">
          <img src={url} alt="" className="max-h-[38vh] w-full object-contain" />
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
  const { iniciar, carregarPontos } = gps;

  useEffect(() => {
    api<{ passeio: Passeio; pontos: Ponto[]; midias: Midia[] }>("walk", { passeio_id: passeioId })
      .then((r) => {
        if (!r.passeio) return onFim();
        if (r.passeio.status === "finalizado") { ativo.set(null); return setResumo(r); }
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
    if (!arquivo.type.startsWith("image")) return avisar("Aqui vão só fotos. Vídeo, mande direto no WhatsApp do tutor.");
    const tipo = "foto";
    try {
      const corpo = await comprimirFoto(arquivo);
      const up = await api<{ url: string; path: string }>("media_upload", { passeio_id: passeioId, tipo });
      const r = await fetch(up.url, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: corpo });
      if (!r.ok) throw new Error("O envio falhou. Confira a internet e tente de novo.");
      const s = await api<{ midia: Midia }>("media_save", { passeio_id: passeioId, path: up.path, tipo, legenda });
      setMidias((m) => [...m, s.midia]);
      setArquivo(null);
      avisar("Foto enviada para o tutor!");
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
      ativo.set(null);
      setResumo(r);
      setConfirmarFim(false);
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setFinalizando(false);
    }
  }

  if (resumo) return <Resumo dados={resumo} ag={ag} onFim={onFim} avisar={avisar} />;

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

      <Mapa pontos={gps.pontos} aoVivo status={passeio.status} midias={midias} className="h-[38vh] min-h-[260px] w-full overflow-hidden rounded-3xl" />

      <div className="grid grid-cols-3 gap-2">
        {([["em_andamento", "Andando", Play], ["pausa_agua", "Água", Droplets], ["pausa", "Pausa", Pause]] as const).map(([st, rot, Ic]) => (
          <button key={st} onClick={() => mudarStatus(st)}
            className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl text-sm font-extrabold ${passeio.status === st ? "bg-teal text-white" : "bg-white text-teal-escuro shadow-card"}`}>
            <Ic className="h-5 w-5" />{rot}
          </button>
        ))}
      </div>

      <Botao tipo="sol" className="min-h-[64px] w-full text-lg" onClick={() => inFoto.current?.click()}><Camera className="h-6 w-6" />Tirar foto</Botao>
      <input ref={inFoto} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = ""; }} />

      {midias.length > 0 && (
        <div>
          <h3 className="mb-2 font-extrabold text-teal-escuro">Enviados ({midias.length})</h3>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {midias.map((m) => (
              <div key={m.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-stone-200">
                <img src={m.url} alt="" className="h-full w-full object-cover" />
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

// ---------------------------------------------------------------- resumo: imagem + fotos no WhatsApp, depois apaga do servidor
function Resumo({ dados, ag, onFim, avisar }: { dados: { passeio: Passeio; pontos: Ponto[]; midias: Midia[] }; ag: Agendamento | undefined; onFim: () => void; avisar: (m: string) => void }) {
  const p = dados.passeio;
  const [etapa, setEtapa] = useState<"enviar" | "apagar" | "feito">(p.midias_apagadas ? "feito" : "enviar");
  const [ocupado, setOcupado] = useState(false);
  const texto = ag
    ? `Passeio do ${ag.pets} finalizado! 🐾 ${minutos(p.duracao_s ?? 0)}, ${km(p.distancia_m)}.${ag.token ? ` Veja o passeio no mapa, com as fotos em cada parada: ${linkTutor(ag.token)}` : ""}`
    : "";
  const [mandouLink, setMandouLink] = useState(false);
  const fotos = dados.midias.filter((m) => m.tipo === "foto");

  async function compartilhar() {
    setOcupado(true);
    try {
      const capa = await imagemResumo(ag?.pets ?? "seu cão", p, dados.pontos, fotos.length);
      const arquivos = [new File([capa], `resumo-${ag?.pets ?? "passeio"}.jpg`.replace(/\s+/g, "-"), { type: "image/jpeg" })];
      for (const [i, m] of fotos.entries()) {
        try {
          const b = await (await fetch(m.url)).blob();
          arquivos.push(new File([b], `foto-${i + 1}.jpg`, { type: "image/jpeg" }));
        } catch { /* pula a que não baixou */ }
      }
      if (navigator.canShare?.({ files: arquivos })) {
        await navigator.share({ files: arquivos, text: texto });
        setEtapa("apagar");
      } else {
        // computador ou navegador sem compartilhar arquivos: manda o texto e baixa as imagens
        for (const f of arquivos) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(f); a.download = f.name; a.click();
        }
        if (ag) window.open(waLink(ag.tutor_telefone, texto), "_blank");
        setEtapa("apagar");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") avisar("Não deu para abrir o compartilhar. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }
  async function apagar() {
    setOcupado(true);
    try { await api("media_purge", { passeio_id: p.id }); setEtapa("feito"); avisar("Fotos apagadas do servidor."); }
    catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-1 text-center">
        <Flag className="mx-auto h-9 w-9 text-folha" />
        <h2 className="font-titulo text-[28px] font-extrabold text-teal-escuro">Passeio finalizado</h2>
        <p className="font-semibold text-stone-500">{ag?.pets} · o resumo já está no link do tutor</p>
      </Card>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[["Duração", relogio(p.duracao_s ?? 0)], ["Distância", km(p.distancia_m)], ["Fotos", String(fotos.length)]].map(([r, v]) => (
          <div key={r} className="rounded-2xl bg-white py-3 shadow-card">
            <div className="font-titulo text-xl font-extrabold text-teal-escuro">{v}</div>
            <div className="text-[13px] font-bold text-stone-500">{r}</div>
          </div>
        ))}
      </div>
      <Mapa pontos={dados.pontos} aoVivo={false} midias={fotos} replay className="h-80 w-full overflow-hidden rounded-3xl" />
      {etapa !== "feito" && <Galeria midias={fotos} />}

      {etapa !== "feito" && ag?.token && (
        <>
          <a href={waLink(ag.tutor_telefone, texto)} target="_blank" rel="noreferrer" className="block" onClick={() => setMandouLink(true)}>
            <Botao tipo="verde" className="min-h-[60px] w-full text-lg"><Send className="h-5 w-5" />{mandouLink ? "Mandar o link de novo" : "Mandar o link do passeio pro tutor"}</Botao>
          </a>
          <p className="text-center text-[13px] font-semibold text-stone-500">Um link só: o tutor vê o trajeto se desenhando no mapa e cada foto aparecendo no lugar em que foi tirada.</p>
        </>
      )}
      {etapa === "enviar" && (
        <button className="w-full text-center text-sm font-bold text-teal underline" disabled={ocupado} onClick={compartilhar}>
          {ocupado ? "Preparando…" : "Mandar também as fotos soltas pelo compartilhar"}
        </button>
      )}
      {etapa === "apagar" && (
        <Card className="space-y-3 text-center">
          <p className="font-bold text-tinta">Fotos enviadas. Se apagar agora do servidor, o link do tutor continua com o mapa, mas o passeio animado fica sem as fotos. Sem apagar, elas somem sozinhas em 7 dias.</p>
          <div className="grid grid-cols-2 gap-2">
            <Botao tipo="claro" disabled={ocupado} onClick={() => setEtapa("enviar")}>Deixar no link</Botao>
            <Botao tipo="perigo" disabled={ocupado} onClick={apagar}><Trash2 className="h-4 w-4" />Apagar fotos</Botao>
          </div>
        </Card>
      )}
      {etapa === "feito" && <p className="rounded-2xl bg-folha-claro px-4 py-3 text-center font-bold text-folha">Fotos enviadas e apagadas do servidor.</p>}
      <Botao tipo="claro" className="w-full" onClick={onFim}>Voltar para a agenda</Botao>
      <p className="text-center text-[13px] font-semibold text-stone-500">As fotos ficam no link por 7 dias e depois somem sozinhas do servidor.</p>
    </div>
  );
}

// ---------------------------------------------------------------- horários livres (por dia)
const SUGESTOES = ["06:30", "07:00", "07:30", "08:00", "08:30", "09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00"];

function DiaHorarios({ dia, horas, ocupados, onSalvar, ocupado }: {
  dia: string; horas: string[]; ocupados: Agendamento[]; onSalvar: (dias: Record<string, string[]>) => Promise<void>; ocupado: boolean;
}) {
  const [nova, setNova] = useState("");
  const [repetir, setRepetir] = useState(false);
  const todas = [...new Set([...horas, ...ocupados.map((a) => a.horario)])].sort();
  const salvar = (lista: string[]) => onSalvar({ [dia]: lista });
  const add = (h: string) => { if (h && !horas.includes(h)) salvar([...horas, h]); };
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-titulo text-[22px] font-extrabold capitalize text-teal-escuro">{dataBR(dia, true)}</h3>
        <span className="text-sm font-bold text-stone-500">{horas.length ? `${horas.length - ocupados.filter((a) => horas.includes(a.horario)).length} livres` : "sem horário"}</span>
      </div>
      {todas.length ? (
        <div className="space-y-2">
          {todas.map((h) => {
            const a = ocupados.find((x) => x.horario === h);
            return (
              <div key={h} className={`flex min-h-[52px] items-center gap-3 rounded-2xl px-3 ${a ? "bg-teal-claro" : "bg-creme"}`}>
                <span className="w-14 font-titulo text-xl font-extrabold text-teal-escuro">{h}</span>
                <span className="flex-1 truncate font-bold text-stone-600">{a ? `${a.pets} · ${a.tutor_nome}${a.status === "pendente" ? " (pendente)" : ""}` : "Livre para agendar"}</span>
                {!a && (
                  <button className="grid h-10 w-10 place-items-center rounded-full bg-white text-red-600" aria-label={`Tirar ${h}`} disabled={ocupado}
                    onClick={() => salvar(horas.filter((x) => x !== h))}><X className="h-5 w-5" /></button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-2xl bg-sol-claro px-4 py-4 text-center font-bold text-sol-escuro">Nenhum horário neste dia. Os tutores não conseguem agendar. Adicione abaixo.</p>
      )}
      <div>
        <p className="mb-2 text-[15px] font-extrabold text-teal-escuro">Adicionar horário</p>
        <div className="flex flex-wrap gap-2">
          {SUGESTOES.filter((h) => !todas.includes(h)).map((h) => (
            <button key={h} disabled={ocupado} onClick={() => add(h)} className="min-h-[44px] rounded-full bg-white px-3 font-extrabold text-teal-escuro shadow-card">
              <Plus className="mr-0.5 inline h-4 w-4" />{h}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input type="time" className={inputCls} value={nova} onChange={(e) => setNova(e.target.value)} aria-label="Outro horário" />
          <Botao disabled={!nova || ocupado} onClick={() => { add(nova); setNova(""); }}>Pôr</Botao>
        </div>
      </div>
      {horas.length > 0 && (
        repetir ? (
          <div className="space-y-2 rounded-2xl bg-creme p-3">
            <p className="font-bold text-tinta">Copiar estes horários para as próximas semanas ({diaCurto(dia).semana})?</p>
            <div className="grid grid-cols-3 gap-2">
              {[2, 4, 8].map((n) => (
                <Botao key={n} tipo="claro" disabled={ocupado} onClick={async () => {
                  const [a, m, d] = dia.split("-").map(Number);
                  const dias: Record<string, string[]> = {};
                  for (let i = 1; i <= n; i++) {
                    const dt = new Date(a, m - 1, d + 7 * i);
                    dias[`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`] = horas;
                  }
                  await onSalvar(dias);
                  setRepetir(false);
                }}>{n} semanas</Botao>
              ))}
            </div>
          </div>
        ) : (
          <Botao tipo="claro" className="w-full" onClick={() => setRepetir(true)}><Repeat className="h-4 w-4" />Repetir nas próximas semanas</Botao>
        )
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- histórico
function Historico({ passeios, ags, recarregar, avisar, abrir }: { passeios: Passeio[]; ags: Agendamento[]; recarregar: () => Promise<void>; avisar: (m: string) => void; abrir?: string | null }) {
  const [excluir, setExcluir] = useState<string | "todos" | null>(null);
  const [apagando, setApagando] = useState(false);
  async function confirmarExcluir() {
    setApagando(true);
    try {
      const r = await api<{ excluidos: number }>("walk_delete", excluir === "todos" ? { todos: true } : { passeio_id: excluir });
      if (excluir === aberto) setAberto(null);
      setExcluir(null);
      await recarregar();
      avisar(r.excluidos === 1 ? "Passeio excluído." : `${r.excluidos} passeios excluídos.`);
    } catch (e) { avisar((e as Error).message); } finally { setApagando(false); }
  }
  const [aberto, setAberto] = useState<string | null>(abrir ?? null);
  useEffect(() => { if (abrir) { setAberto(abrir); setTimeout(() => document.getElementById(`passeio-${abrir}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 300); } }, [abrir]);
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
      <a href="/passeios?demo=replay" target="_blank" rel="noreferrer" className="block rounded-2xl bg-sol-claro px-4 py-3 text-center font-extrabold text-sol-escuro">▶ Ver exemplo de como o tutor vê o passeio</a>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-teal px-4 py-3 text-white"><div className="text-sm font-bold text-teal-claro">Passeios no mês</div><div className="font-titulo text-[36px] font-extrabold leading-none">{doMes.length}</div></div>
        <div className="rounded-3xl bg-teal px-4 py-3 text-white"><div className="text-sm font-bold text-teal-claro">Já caminhados</div><div className="font-titulo text-[36px] font-extrabold leading-none text-sol">{km(totalKm)}</div></div>
      </div>
      {!feitos.length && <p className="rounded-2xl bg-white/70 px-4 py-6 text-center font-semibold text-stone-500">Os passeios finalizados aparecem aqui.</p>}
      {feitos.map((p) => {
        const a = ags.find((x) => x.id === p.agendamento_id);
        const sel = aberto === p.id;
        return (
          <Card key={p.id} id={`passeio-${p.id}`} className="scroll-mt-24 space-y-3">
            <button className="flex w-full items-center justify-between text-left" onClick={() => setAberto(sel ? null : p.id)} aria-expanded={sel}>
              <span>
                <span className="block font-titulo text-[20px] font-extrabold text-tinta">{a?.pets ?? "Passeio"}</span>
                <span className="text-sm font-semibold text-stone-500">{dataBR(dataIsoBR(p.iniciado_em))} {horaBR(p.iniciado_em)} · {minutos(p.duracao_s ?? 0)} · {km(p.distancia_m)}</span>
              </span>
              <ChevronRight className={`text-stone-400 transition ${sel ? "rotate-90" : ""}`} />
            </button>
            {sel && (det ? (
              <div className="space-y-3">
                <Mapa pontos={det.pontos} aoVivo={false} midias={det.midias} replay className="h-72 w-full overflow-hidden rounded-2xl" />
                {a?.token && (
                  <a href={waLink(a.tutor_telefone, `Passeio do ${a.pets} 🐾 ${minutos(p.duracao_s ?? 0)}, ${km(p.distancia_m)}. Veja o passeio no mapa, com as fotos em cada parada: ${linkTutor(a.token)}`)} target="_blank" rel="noreferrer" className="block">
                    <Botao tipo="verde" className="w-full"><Send className="h-4 w-4" />Mandar o link pro tutor</Botao>
                  </a>
                )}
                <Galeria midias={det.midias} />
                <button className="flex w-full items-center justify-center gap-1.5 rounded-2xl py-2 text-sm font-bold text-red-700" onClick={() => setExcluir(p.id)}>
                  <Trash2 className="h-4 w-4" />Excluir este passeio
                </button>
              </div>
            ) : <Carregando />)}
          </Card>
        );
      })}
      {feitos.length > 0 && (
        <Botao tipo="perigo" className="w-full" onClick={() => setExcluir("todos")}><Trash2 className="h-4 w-4" />Excluir todos os passeios finalizados</Botao>
      )}
      <Folha aberta={!!excluir} onFechar={() => setExcluir(null)} titulo={excluir === "todos" ? `Excluir ${feitos.length} passeios?` : "Excluir este passeio?"}>
        <p className="mb-4 font-semibold text-stone-600">Apaga do servidor o mapa, os pontos do GPS e as fotos{excluir === "todos" ? " de todos os passeios finalizados" : ""}. O link do tutor para de mostrar o passeio. Não dá para desfazer. Os agendamentos continuam na agenda.</p>
        <div className="grid grid-cols-2 gap-2">
          <Botao tipo="claro" onClick={() => setExcluir(null)}>Cancelar</Botao>
          <Botao tipo="perigo" disabled={apagando} onClick={confirmarExcluir}>{apagando ? "Excluindo…" : "Excluir"}</Botao>
        </div>
      </Folha>
    </div>
  );
}

// ---------------------------------------------------------------- ajustes
function b64ToBytes(b64: string) {
  const t = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
}

/** Liga/desliga o aviso no celular quando alguém marca um passeio. */
function Avisos({ avisar }: { avisar: (m: string) => void }) {
  const tem = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const [ligado, setLigado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!tem) return;
    navigator.serviceWorker.getRegistration("/passeios").then((r) => r?.pushManager.getSubscription()).then((s) => setLigado(!!s && Notification.permission === "granted")).catch(() => {});
  }, [tem]);
  async function ligar() {
    setOcupado(true);
    try {
      if (!tem) throw new Error("Este navegador não recebe avisos. No iPhone, adicione o app à tela inicial e abra por lá.");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Você não liberou os avisos. Libere nas configurações do navegador.");
      const reg = await navigator.serviceWorker.register("/passeios/sw.js", { scope: "/passeios" });
      await navigator.serviceWorker.ready.catch(() => {});
      const { key } = await api<{ key: string }>("push_key");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await api("push_subscribe", { sub: sub.toJSON() });
      setLigado(true);
      avisar("Avisos ligados! Mandei um aviso de teste.");
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  async function desligar() {
    setOcupado(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/passeios");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await api("push_unsubscribe", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
      setLigado(false);
    } finally { setOcupado(false); }
  }
  return (
    <Card className="space-y-3">
      <h2 className="font-titulo text-[22px] font-extrabold text-teal-escuro">Avisos no celular</h2>
      <p className="text-sm font-semibold text-stone-600">Quando alguém marcar um passeio, chega um aviso neste celular, mesmo com o app fechado.</p>
      {ligado
        ? <Botao tipo="claro" className="w-full" disabled={ocupado} onClick={desligar}>✅ Avisos ligados · desligar</Botao>
        : <Botao tipo="sol" className="w-full" disabled={ocupado} onClick={ligar}>🔔 Ligar avisos neste celular</Botao>}
      <p className="text-[13px] font-semibold text-stone-500">No iPhone, primeiro adicione o app à tela inicial (Compartilhar → Adicionar à Tela de Início) e ligue por lá.</p>
    </Card>
  );
}

function Ajustes({ sair, avisar }: { sair: () => void; avisar: (m: string) => void }) {
  const [f, setF] = useState({ nome: "", whatsapp: "", pagamento: "", pass: "" });
  useEffect(() => { api<{ nome: string; whatsapp: string; pagamento: string }>("info").then((i) => setF((x) => ({ ...x, nome: i.nome, whatsapp: i.whatsapp, pagamento: i.pagamento }))).catch(() => {}); }, []);
  return (
    <div className="space-y-4">
    <Avisos avisar={avisar} />
    <Card className="space-y-4">
      <Campo rotulo="Seu nome"><input className={inputCls} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
      <Campo rotulo="Seu WhatsApp"><input className={inputCls} inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Campo>
      <Campo rotulo="Link de pagamento (Mercado Pago)" dica="Abre sozinho quando o tutor confirma o agendamento.">
        <input className={inputCls} inputMode="url" value={f.pagamento} onChange={(e) => setF({ ...f, pagamento: e.target.value })} placeholder="https://link.mercadopago.com.br/..." />
      </Campo>
      <Campo rotulo="Nova senha" dica="Deixe vazio para manter a atual."><input className={inputCls} type="password" autoComplete="new-password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} /></Campo>
      <Botao className="w-full" onClick={async () => { try { await api("perfil", f); setF({ ...f, pass: "" }); avisar("Salvo!"); } catch (e) { avisar((e as Error).message); } }}>Salvar</Botao>
      <div className="rounded-2xl bg-creme p-3 text-sm font-semibold text-stone-600">
        Link para os tutores agendarem: <b className="break-all text-teal-escuro">{location.origin}/passeios</b>
      </div>
      <Botao tipo="perigo" className="w-full" onClick={sair}><LogOut className="h-4 w-4" />Sair do painel</Botao>
    </Card>
    </div>
  );
}

// ---------------------------------------------------------------- painel
export default function Painel() {
  const [logado, setLogado] = useState(!!sessao.get());
  const [aba, setAba] = useState<"agenda" | "passeio" | "historico" | "ajustes">(ativo.get() ? "passeio" : "agenda");
  const [dados, setDados] = useState<{ agendamentos: Agendamento[]; passeios: Passeio[]; horarios: { dias: Record<string, string[]> } } | null>(null);
  const [passeioId, setPasseioId] = useState<string | null>(ativo.get());
  const [verHist, setVerHist] = useState<{ id: string | null; n: number }>({ id: null, n: 0 });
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
    setOcupado(true);
    try {
      if (passeioId && a.passeio_id !== passeioId) {
        // o passeio guardado no aparelho pode já estar finalizado (ex.: saiu do resumo pela barra de baixo)
        const atual = await api<{ passeio: Passeio | null }>("walk", { passeio_id: passeioId }).catch(() => null);
        if (atual?.passeio && atual.passeio.status !== "finalizado") {
          setAba("passeio");
          return setAviso("Finalize o passeio em andamento antes de começar outro.");
        }
        ativo.set(null);
        setPasseioId(null);
      }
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
  async function salvarHorarios(dias: Record<string, string[]>) {
    setOcupado(true);
    try {
      const r = await api<{ horarios: { dias: Record<string, string[]> } }>("horarios", { dias });
      setDados((x) => (x ? { ...x, horarios: r.horarios } : x));
    } catch (e) { setAviso((e as Error).message); } finally { setOcupado(false); }
  }
  async function pago(a: Agendamento, p: boolean) {
    setOcupado(true);
    try { await api("set_pago", { id: a.id, pago: p }); await carregar(); } catch (e) { setAviso((e as Error).message); } finally { setOcupado(false); }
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
        {aba === "agenda" && (dados ? <Agenda ags={dados.agendamentos} passeios={dados.passeios} onVer={(id) => { setVerHist((v) => ({ id, n: v.n + 1 })); setAba("historico"); scrollTo({ top: 0 }); }} horarios={dados.horarios?.dias ?? {}} onHorarios={salvarHorarios} ocupado={ocupado} onIniciar={iniciar} onStatus={status} onPago={pago} /> : <Carregando />)}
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
        {aba === "historico" && (dados ? <Historico key={verHist.n} abrir={verHist.id} passeios={dados.passeios} ags={dados.agendamentos} recarregar={carregar} avisar={avisar} /> : <Carregando />)}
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

