import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock, Droplets, MapPin, MessageCircle, Pause, Route, Timer } from "lucide-react";
import { api, COR_AG, dataBR, dataIsoBR, horaBR, km, meusTokens, minutos, relogio, ROT_AG, ROT_PASSEIO, servico, waLink } from "./lib";
import Mapa from "./Mapa";
import type { Agendamento, Midia, Passeio, Ponto } from "./types";
import Pagamento from "./Pagamento";
import { Botao, Card, Carregando, Feed, Galeria, Logo, Pilula, Topo } from "./ui";

interface Live {
  agendamento: Agendamento;
  passeio: Passeio | null;
  pontos: Ponto[];
  midias: Midia[];
  historico: Pick<Passeio, "id" | "status" | "iniciado_em" | "finalizado_em" | "distancia_m" | "duracao_s">[];
  agora: number;
}

/** Tela do tutor: passeio ao vivo (mapa, cronômetro, feed) ou resumo do passeio terminado. */
export default function Acompanhar({ token, voltar }: { token: string; voltar: () => void }) {
  const [ag, setAg] = useState<Agendamento | null>(null);
  const [passeio, setPasseio] = useState<Passeio | null>(null);
  const [pontos, setPontos] = useState<Ponto[]>([]);
  const [midias, setMidias] = useState<Midia[]>([]);
  const [hist, setHist] = useState<Live["historico"]>([]);
  const [escolhido, setEscolhido] = useState<string>("");
  const [erro, setErro] = useState("");
  const [passeador, setPasseador] = useState({ nome: "", whatsapp: "" });
  const [agora, setAgora] = useState(Date.now());
  const [seguir, setSeguir] = useState(true);
  const desvio = useRef(0); // relógio do servidor - relógio do celular
  const cursor = useRef({ id: "", ts: 0, midia: "" });

  useEffect(() => { meusTokens.add(token); }, [token]);
  useEffect(() => { api<{ nome: string; whatsapp: string }>("info").then(setPasseador).catch(() => {}); }, []);

  const carregar = useCallback(async () => {
    const c = cursor.current;
    const r = await api<Live>("live", { token, passeio_id: escolhido || undefined, desde_ts: c.ts, desde_midia: c.midia });
    desvio.current = r.agora - Date.now();
    setAg(r.agendamento);
    setHist(r.historico);
    setErro("");
    const pid = r.passeio?.id ?? "";
    if (pid !== c.id) {
      // trocou de passeio: começa do zero
      cursor.current = { id: pid, ts: 0, midia: "" };
      if (pid && (c.ts || c.midia)) return carregar();
      setPontos(r.pontos);
      setMidias(r.midias);
    } else {
      if (r.pontos.length) setPontos((p) => [...p, ...r.pontos]);
      if (r.midias.length) setMidias((m) => [...m, ...r.midias.filter((x) => !m.some((y) => y.id === x.id))]);
    }
    setPasseio(r.passeio);
    const ult = r.pontos[r.pontos.length - 1];
    if (ult) cursor.current.ts = ult.ts;
    const um = r.midias[r.midias.length - 1];
    if (um) cursor.current.midia = um.created_at;
  }, [token, escolhido]);

  const aoVivo = passeio != null && passeio.status !== "finalizado";
  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const ciclo = async () => {
      try { await carregar(); } catch (e) { if (vivo) setErro((e as Error).message); }
      if (vivo) t = setTimeout(ciclo, document.hidden ? 15000 : aoVivo ? 4000 : 20000);
    };
    ciclo();
    const volta = () => { if (!document.hidden) { clearTimeout(t); ciclo(); } };
    document.addEventListener("visibilitychange", volta);
    return () => { vivo = false; clearTimeout(t); document.removeEventListener("visibilitychange", volta); };
  }, [carregar, aoVivo]);

  useEffect(() => {
    if (!aoVivo) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [aoVivo]);

  if (!ag) return (
    <div className="min-h-screen">
      <Topo><Logo pequeno /></Topo>
      {erro ? <p className="m-4 rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-700">{erro}</p> : <Carregando texto="Abrindo o passeio…" />}
    </div>
  );

  const decorrido = passeio ? ((passeio.finalizado_em ? new Date(passeio.finalizado_em).getTime() : agora + desvio.current) - new Date(passeio.iniciado_em).getTime()) / 1000 : 0;
  const s = servico(ag.servico);
  const statusIcone = passeio?.status === "pausa_agua" ? <Droplets className="h-4 w-4" /> : passeio?.status === "pausa" ? <Pause className="h-4 w-4" /> : null;

  return (
    <div className="min-h-screen pb-16">
      <Topo direita={<button onClick={voltar} className="flex h-11 items-center gap-1 rounded-full bg-white/15 px-3 font-bold text-white"><ArrowLeft className="h-5 w-5" />Voltar</button>}>
        <Logo pequeno />
      </Topo>

      <main className="mx-auto max-w-xl">
        {/* cabeçalho do passeio */}
        <section className="bg-teal px-4 pb-5 pt-1 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-titulo text-[30px] font-extrabold leading-tight">{ag.pets}</h1>
              <p className="truncate font-semibold text-teal-claro">{s.nome} · {dataBR(ag.data)} às {ag.horario}</p>
            </div>
            {aoVivo ? (
              <Pilula className="mt-2 shrink-0 bg-sol text-teal-escuro">
                {statusIcone ?? <span className="relative mr-0.5 h-2.5 w-2.5"><span className="pc-pulse absolute inset-0 rounded-full bg-red-500" /><span className="absolute inset-0 rounded-full bg-red-500" /></span>}
                {ROT_PASSEIO[passeio!.status]}
              </Pilula>
            ) : passeio ? (
              <Pilula className="mt-2 shrink-0 bg-white/15 text-white">Finalizado</Pilula>
            ) : (
              <Pilula className={`mt-2 shrink-0 ${COR_AG[ag.status]}`}>{ROT_AG[ag.status]}</Pilula>
            )}
          </div>
          {passeio && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-3xl bg-white/10 px-4 py-3">
                <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Timer className="h-4 w-4" />{aoVivo ? "Tempo de passeio" : "Duração"}</div>
                <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none">{relogio(passeio.duracao_s ?? decorrido)}</div>
              </div>
              <div className="rounded-3xl bg-white/10 px-4 py-3">
                <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Route className="h-4 w-4" />Distância</div>
                <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none text-sol">{km(passeio.distancia_m).replace(" km", "")}<span className="ml-1 text-lg text-white">km</span></div>
              </div>
            </div>
          )}
        </section>

        {passeio ? (
          <>
            <div className="relative">
              <Mapa pontos={pontos} aoVivo={aoVivo} seguir={seguir} status={passeio.status} midias={midias} replay={!aoVivo} className="h-[52vh] min-h-[320px] w-full" />
              {aoVivo && (
                <button onClick={() => setSeguir((x) => !x)} className="absolute left-3 top-3 z-10 rounded-full bg-white px-3 py-2 text-sm font-extrabold text-teal-escuro shadow-card">
                  {seguir ? "Seguindo o passeio" : "Seguir de novo"}
                </button>
              )}
              {aoVivo && !pontos.length && (
                <div className="absolute inset-x-6 top-1/2 z-10 -translate-y-1/2 rounded-2xl bg-white/95 px-4 py-3 text-center font-bold text-teal-escuro shadow-card">
                  Esperando o primeiro sinal de GPS do passeador…
                </div>
              )}
            </div>
            {!aoVivo && (
              <div className="grid grid-cols-3 gap-2 px-4 pt-4 text-center">
                {[["Início", horaBR(passeio.iniciado_em)], ["Fim", passeio.finalizado_em ? horaBR(passeio.finalizado_em) : "—"], ["Fotos", passeio.midias_apagadas ? "No Zap" : String(midias.length)]].map(([r, v]) => (
                  <div key={r} className="rounded-2xl bg-white py-2.5 shadow-card">
                    <div className="font-titulo text-xl font-extrabold text-teal-escuro">{v}</div>
                    <div className="text-[13px] font-bold text-stone-500">{r}</div>
                  </div>
                ))}
              </div>
            )}
            <section className="px-4 pt-6">
              <h2 className="mb-3 font-titulo text-[24px] font-extrabold text-teal-escuro">{aoVivo ? "Feed do passeio" : "Fotos"}</h2>
              {aoVivo ? <Feed midias={midias} vazio="As fotos aparecem aqui assim que o passeador enviar." />
                : passeio.midias_apagadas ? <p className="rounded-2xl bg-white px-4 py-5 text-center font-bold text-stone-600 shadow-card">As fotos deste passeio foram enviadas no seu WhatsApp.</p>
                : <Galeria midias={midias} />}
            </section>
          </>
        ) : (
          <div className="space-y-3 px-4 pt-5">
            {ag.status !== "cancelado" && <Pagamento ag={ag} token={token} />}
            <Card>
              <p className="font-bold text-tinta">
                {ag.status === "pendente" && "Seu pedido chegou. Assim que o passeador confirmar, o status muda aqui."}
                {ag.status === "confirmado" && "Passeio confirmado! Quando ele começar, esta tela vira o mapa ao vivo, com cronômetro e as fotos."}
                {ag.status === "cancelado" && "Este agendamento foi cancelado."}
                {ag.status === "concluido" && "Passeio concluído."}
              </p>
            </Card>
            <Card className="space-y-2 text-[15px] font-semibold text-stone-600">
              <p><MapPin className="mr-1 inline h-4 w-4 text-teal" />{ag.endereco}</p>
              <p><Clock className="mr-1 inline h-4 w-4 text-teal" />{dataBR(ag.data, true)} às {ag.horario}</p>
              {ag.raca_porte && <p>Raça/porte: {ag.raca_porte}</p>}
              {ag.observacoes && <p>Obs.: {ag.observacoes}</p>}
            </Card>
          </div>
        )}

        {hist.length > 0 && (
          <section className="px-4 pt-8">
            <h2 className="mb-3 font-titulo text-[24px] font-extrabold text-teal-escuro">Histórico de passeios</h2>
            <div className="space-y-2">
              {hist.map((h) => {
                const atual = h.id === passeio?.id;
                return (
                  <button key={h.id} onClick={() => setEscolhido(h.id)} disabled={atual}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left shadow-card ${atual ? "bg-teal-claro" : "bg-white"}`}>
                    <span>
                      <span className="block font-extrabold text-tinta">{dataBR(dataIsoBR(h.iniciado_em))} · {horaBR(h.iniciado_em)}</span>
                      <span className="text-sm font-semibold text-stone-500">
                        {h.status === "finalizado" ? `${minutos(h.duracao_s ?? 0)} · ${km(h.distancia_m)}` : "Em andamento"}
                      </span>
                    </span>
                    <span className="text-sm font-extrabold text-teal">{atual ? "Vendo" : "Ver"}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {passeador.whatsapp && (
          <div className="px-4 pt-8">
            <a href={waLink(passeador.whatsapp, `Oi${passeador.nome ? ", " + passeador.nome : ""}! Sobre o passeio do ${ag.pets} (${dataBR(ag.data)} ${ag.horario}).`)} target="_blank" rel="noreferrer">
              <Botao tipo="verde" className="w-full"><MessageCircle className="h-5 w-5" />Falar com o passeador</Botao>
            </a>
          </div>
        )}
        {erro && <p className="mx-4 mt-4 rounded-2xl bg-sol-claro px-4 py-2 text-center text-sm font-bold text-sol-escuro">{erro}</p>}
      </main>
    </div>
  );
}
