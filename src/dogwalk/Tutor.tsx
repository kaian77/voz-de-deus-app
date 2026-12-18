import { useEffect, useState } from "react";
import { CalendarPlus, Check, ChevronRight, Copy, MapPin, PawPrint, Radio } from "lucide-react";
import { api, brl, sessao, COR_AG, dataBR, diaCurto, linkTutor, meusTokens, ROT_AG, SERVICOS, servico, waLink } from "./lib";
import type { Agendamento, Passeio, ServicoId } from "./types";
import Pagamento, { useInfo } from "./Pagamento";
import { Aviso, Botao, Campo, Card, Carregando, inputCls, Logo, Pata, Pilula, Topo } from "./ui";

function Ilustracao() {
  // cão passeando numa rota tracejada (desenho próprio)
  return (
    <svg viewBox="0 0 320 170" className="h-full w-full" aria-hidden>
      <path d="M-10 150 C 60 120, 90 160, 150 135 S 250 90, 330 110" fill="none" stroke="#F4B942" strokeWidth="5" strokeDasharray="2 12" strokeLinecap="round" />
      <g fill="#FDEFC9" opacity=".9">
        <circle cx="40" cy="132" r="3" /><circle cx="70" cy="140" r="3" /><circle cx="270" cy="102" r="3" />
      </g>
      <g transform="translate(150 52)">
        {/* guia */}
        <path d="M118 -40 C 90 0, 60 10, 44 22" fill="none" stroke="#FAF7F0" strokeWidth="3" strokeLinecap="round" />
        {/* rabo */}
        <path d="M-30 38 C -48 26, -50 10, -40 2" fill="none" stroke="#F4B942" strokeWidth="9" strokeLinecap="round" />
        {/* patas */}
        <rect x="-24" y="52" width="11" height="30" rx="5.5" fill="#E0A32C" />
        <rect x="-6" y="54" width="11" height="28" rx="5.5" fill="#F4B942" />
        <rect x="18" y="52" width="11" height="30" rx="5.5" fill="#E0A32C" />
        <rect x="34" y="54" width="11" height="28" rx="5.5" fill="#F4B942" />
        {/* corpo */}
        <ellipse cx="8" cy="44" rx="44" ry="24" fill="#F4B942" />
        <ellipse cx="4" cy="52" rx="28" ry="10" fill="#FDEFC9" />
        {/* cabeça */}
        <circle cx="52" cy="18" r="22" fill="#F4B942" />
        <ellipse cx="66" cy="26" rx="14" ry="10" fill="#FDEFC9" />
        <circle cx="76" cy="22" r="4.5" fill="#1E2B2F" />
        <circle cx="56" cy="12" r="3.2" fill="#1E2B2F" />
        <path d="M38 2 C 30 -10, 40 -18, 48 -6 Z" fill="#C98F12" />
        <path d="M40 4 C 28 14, 30 30, 40 30 C 46 22, 46 12, 40 4Z" fill="#C98F12" />
        {/* coleira */}
        <path d="M34 30 Q 46 40 62 38" fill="none" stroke="#16697A" strokeWidth="6" strokeLinecap="round" />
        <circle cx="48" cy="40" r="4" fill="#FAF7F0" />
      </g>
    </svg>
  );
}

function SeletorHorario({ data, horario, onEscolher }: { data: string; horario: string; onEscolher: (d: string, h: string) => void }) {
  const [dias, setDias] = useState<Record<string, string[]> | null>(null);
  const [zap, setZap] = useState("");
  useEffect(() => {
    api<{ dias: Record<string, string[]> }>("slots").then((r) => {
      setDias(r.dias);
      const primeiro = Object.keys(r.dias).sort()[0];
      if (primeiro && !r.dias[data]) onEscolher(primeiro, "");
    }).catch(() => setDias({}));
    api<{ whatsapp: string }>("info").then((i) => setZap(i.whatsapp)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!dias) return <p className="font-semibold text-stone-500">Carregando horários…</p>;
  const lista = Object.keys(dias).sort();
  if (!lista.length)
    return (
      <div className="rounded-2xl bg-sol-claro p-4 font-bold text-sol-escuro">
        Sem horários livres nos próximos dias.{" "}
        {zap && <a className="underline" href={waLink(zap, "Oi! Queria agendar um passeio para o meu cão. Tem horário?")} target="_blank" rel="noreferrer">Fale com o passeador no WhatsApp.</a>}
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {lista.map((d) => {
          const c = diaCurto(d), sel = d === data;
          return (
            <button type="button" key={d} onClick={() => onEscolher(d, "")}
              className={`flex w-[68px] shrink-0 flex-col items-center rounded-2xl py-2 font-extrabold ${sel ? "bg-teal text-white" : "bg-creme text-teal-escuro"}`}>
              <span className="text-[13px] capitalize">{c.semana}</span>
              <span className="font-titulo text-[26px] leading-none">{c.num}</span>
              <span className="text-[12px] capitalize opacity-80">{c.mes}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {(dias[data] ?? []).map((h) => (
          <button type="button" key={h} onClick={() => onEscolher(data, h)}
            className={`min-h-[48px] rounded-2xl font-extrabold ${h === horario ? "bg-sol text-teal-escuro ring-4 ring-sol/40" : "bg-creme text-teal-escuro"}`}>
            {h}
          </button>
        ))}
      </div>
    </div>
  );
}

function FormAgendar({ onAgendado }: { onAgendado: (token: string, ag: Agendamento) => void }) {
  const info = useInfo();
  const [f, setF] = useState({
    servico: "avulso" as ServicoId, pets: "", raca_porte: "", endereco: "", data: "", horario: "", observacoes: "", tutor_nome: "", tutor_telefone: "",
  });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!f.horario) return setErro("Escolha o dia e o horário.");
    setEnviando(true);
    // abre a aba do pagamento já no toque (depois da resposta o celular bloquearia a janela nova)
    let aba: Window | null = null;
    try { aba = window.open("about:blank", "_blank"); } catch { aba = null; }
    try {
      const r = await api<{ token: string; agendamento: Agendamento }>("book", f);
      meusTokens.add(r.token);
      const link = info?.pagamento || "https://link.mercadopago.com.br/passeiosdog";
      if (aba) aba.location.href = link;
      onAgendado(r.token, r.agendamento);
    } catch (x) {
      aba?.close();
      setErro((x as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-6">
      <section>
        <h2 className="mb-3 font-titulo text-[26px] font-extrabold leading-tight text-teal-escuro">Escolha o passeio</h2>
        <div className="grid grid-cols-2 gap-3">
          {SERVICOS.map((s) => {
            const sel = f.servico === s.id;
            return (
              <button
                type="button" key={s.id} onClick={() => setF((x) => ({ ...x, servico: s.id }))}
                className={`relative rounded-3xl border-[3px] p-3.5 text-left transition ${sel ? "border-teal bg-white shadow-card" : "border-transparent bg-white/70"}`}
                aria-pressed={sel}
              >
                {s.destaque && <span className="absolute -top-2.5 right-3 rounded-full bg-folha px-2 py-0.5 text-[12px] font-extrabold text-white">{s.destaque}</span>}
                <div className="flex items-start justify-between gap-1">
                  <span className="font-extrabold leading-tight text-tinta">{s.nome}</span>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${sel ? "bg-teal text-white" : "bg-teal-claro"}`}>{sel && <Check className="h-4 w-4" />}</span>
                </div>
                <div className="mt-2 font-titulo text-[28px] font-extrabold leading-none text-teal">{brl(s.preco)}</div>
                <div className="text-[13px] font-bold text-stone-500">{s.unidade}</div>
                <div className="mt-1.5 text-[13px] font-semibold leading-snug text-stone-600">{s.detalhe}</div>
              </button>
            );
          })}
        </div>
      </section>

      <Card className="space-y-4">
        <h2 className="font-titulo text-[22px] font-extrabold text-teal-escuro">Sobre o seu cão</h2>
        <Campo rotulo={f.servico === "duplo" ? "Nome dos pets" : "Nome do pet (ou pets)"}>
          <input className={inputCls} value={f.pets} onChange={set("pets")} placeholder={f.servico === "duplo" ? "Ex.: Luna e Bento" : "Ex.: Thor"} required maxLength={80} />
        </Campo>
        <Campo rotulo="Raça e porte">
          <input className={inputCls} value={f.raca_porte} onChange={set("raca_porte")} placeholder="Ex.: Labrador, grande" maxLength={60} />
        </Campo>
        <Campo rotulo="Observações" dica="Comportamento, guia/peitoral, onde pegar a chave, se puxa, medo de moto…">
          <textarea className={`${inputCls} min-h-[96px]`} value={f.observacoes} onChange={set("observacoes")} placeholder="Ex.: Puxa a guia quando vê gato. Peitoral fica na portaria." maxLength={600} />
        </Campo>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-titulo text-[22px] font-extrabold text-teal-escuro">Quando e onde</h2>
        <Campo rotulo="Endereço em Brasília">
          <input className={inputCls} value={f.endereco} onChange={set("endereco")} placeholder="Ex.: SQS 308, Bloco C, apto 204" required maxLength={160} />
        </Campo>
        <div>
          <span className="mb-1.5 block text-[15px] font-extrabold text-teal-escuro">{f.servico.startsWith("mensal") ? "Primeiro passeio" : "Dia e horário"}</span>
          <SeletorHorario data={f.data} horario={f.horario} onEscolher={(data, horario) => setF((x) => ({ ...x, data, horario }))} />
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-titulo text-[22px] font-extrabold text-teal-escuro">Seus dados</h2>
        <Campo rotulo="Seu nome">
          <input className={inputCls} value={f.tutor_nome} onChange={set("tutor_nome")} autoComplete="name" required maxLength={60} />
        </Campo>
        <Campo rotulo="WhatsApp" dica="O passeador confirma por aqui.">
          <input className={inputCls} value={f.tutor_telefone} onChange={set("tutor_telefone")} inputMode="tel" autoComplete="tel" placeholder="(61) 9 0000-0000" required />
        </Campo>
      </Card>

      {erro && <p className="rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-700">{erro}</p>}
      <div>
        <Botao type="submit" tipo="sol" className="w-full text-lg shadow-lg" disabled={enviando}>
          <CalendarPlus className="h-5 w-5" /> {enviando ? "Enviando…" : f.horario ? `Confirmar e pagar ${brl(servico(f.servico).preco)}` : `Confirmar agendamento · ${brl(servico(f.servico).preco)}`}
        </Botao>
      </div>
    </form>
  );
}

function Agendado({ token, ag, onVer }: { token: string; ag: Agendamento; onVer: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const link = linkTutor(token);
  return (
    <Card className="pc-in space-y-4 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-folha-claro text-folha"><Check className="h-9 w-9" /></span>
      <h2 className="font-titulo text-[28px] font-extrabold leading-tight text-teal-escuro">Pedido enviado!</h2>
      <p className="font-semibold text-stone-600">{ag.pets} · {dataBR(ag.data, true)} às {ag.horario}. Abrimos o Mercado Pago em outra aba: pague e mande o comprovante no WhatsApp.</p>
      <div className="text-left"><Pagamento ag={ag} token={token} /></div>
      <p className="font-semibold text-stone-600">No dia, é por este link que você acompanha o passeio ao vivo:</p>
      <div className="break-all rounded-2xl bg-teal-claro px-3 py-3 text-sm font-bold text-teal-escuro">{link}</div>
      <div className="grid grid-cols-2 gap-2">
        <Botao tipo="claro" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopiado(true); } catch { /* sem permissão */ } }}>
          <Copy className="h-4 w-4" /> {copiado ? "Copiado" : "Copiar link"}
        </Botao>
        <Botao onClick={onVer}>Ver pedido <ChevronRight className="h-4 w-4" /></Botao>
      </div>
      <p className="text-[13px] font-semibold text-stone-500">Ele também fica salvo em "Meus passeios" neste celular.</p>
    </Card>
  );
}

interface Item { token: string; agendamento: Agendamento; passeios: Passeio[] }

function MeusPasseios({ abrir }: { abrir: (token: string) => void }) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    const carregar = () =>
      api<{ itens: Item[] }>("mine", { tokens: meusTokens.get() })
        .then((r) => vivo && setItens(r.itens.sort((a, b) => (b.agendamento.data + b.agendamento.horario).localeCompare(a.agendamento.data + a.agendamento.horario))))
        .catch((e) => vivo && setErro(e.message));
    carregar();
    const t = setInterval(carregar, 20000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  if (!itens && !erro) return <Carregando />;
  if (erro && !itens) return <p className="rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-700">{erro}</p>;
  if (!itens!.length)
    return (
      <Card className="text-center">
        <Pata className="mx-auto h-12 w-12 text-sol" />
        <p className="mt-2 font-bold text-stone-600">Nenhum passeio agendado neste celular ainda.</p>
        <p className="mt-1 text-sm font-semibold text-stone-500">Se agendou em outro aparelho, abra o link de acompanhamento que você recebeu.</p>
      </Card>
    );
  const aoVivo = itens!.filter((i) => i.agendamento.status === "em_andamento");
  return (
    <div className="space-y-3">
      {aoVivo.map((i) => (
        <button key={i.token} onClick={() => abrir(i.token)} className="pc-in flex w-full items-center gap-3 rounded-3xl bg-teal p-4 text-left text-white shadow-card">
          <span className="relative grid h-12 w-12 place-items-center rounded-full bg-sol text-teal-escuro">
            <span className="pc-pulse absolute inset-0 rounded-full bg-sol" />
            <Radio className="relative h-6 w-6" />
          </span>
          <span className="flex-1">
            <span className="block font-titulo text-xl font-extrabold leading-tight">{i.agendamento.pets} está passeando!</span>
            <span className="text-sm font-bold text-teal-claro">Toque para ver o mapa ao vivo</span>
          </span>
          <ChevronRight />
        </button>
      ))}
      {itens!.map((i) => {
        const a = i.agendamento;
        const feitos = i.passeios.filter((p) => p.status === "finalizado").length;
        return (
          <button key={i.token} onClick={() => abrir(i.token)} className="flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left shadow-card">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-sol-claro text-center font-titulo font-extrabold leading-none text-sol-escuro">
              <span className="text-[13px]">{dataBR(a.data).replace(".", "")}</span>
              <span className="text-[17px]">{a.horario}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-extrabold text-tinta">{a.pets} · {servico(a.servico).nome}</div>
              <div className="truncate text-sm font-semibold text-stone-500"><MapPin className="mr-0.5 inline h-3.5 w-3.5" />{a.endereco}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Pilula className={COR_AG[a.status]}>{ROT_AG[a.status]}</Pilula>
                {a.status !== "cancelado" && <Pilula className={a.pago ? "bg-folha-claro text-folha" : "bg-sol-claro text-sol-escuro"}>{a.pago ? "Pago" : "Falta pagar"}</Pilula>}
                {feitos > 0 && <Pilula className="bg-creme text-teal-escuro">{feitos} {feitos === 1 ? "passeio feito" : "passeios feitos"}</Pilula>}
              </div>
            </div>
            <ChevronRight className="text-stone-400" />
          </button>
        );
      })}
    </div>
  );
}

export default function Tutor({ abrir }: { abrir: (token: string) => void }) {
  const [aba, setAba] = useState<"agendar" | "meus">(() => (meusTokens.get().length ? "meus" : "agendar"));
  const [feito, setFeito] = useState("");
  const [agFeito, setAgFeito] = useState<Agendamento | null>(null);
  const [aviso, setAviso] = useState("");

  return (
    <div className="min-h-screen pb-28">
      <Topo><Logo /></Topo>
      {aba === "agendar" && !feito && (
        <section className="bg-teal pb-6 text-white">
          <div className="mx-auto grid max-w-xl grid-cols-[1.1fr_1fr] items-center gap-2 px-4">
            <div>
              <h1 className="font-titulo text-[32px] font-extrabold leading-[1.02]">Ele passeia. Você acompanha.</h1>
              <p className="mt-2 text-[15px] font-semibold leading-snug text-teal-claro">Rota ao vivo no mapa e fotos durante o passeio.</p>
            </div>
            <div className="h-36"><Ilustracao /></div>
          </div>
        </section>
      )}
      <main className="mx-auto max-w-xl px-4 pt-5">
        {aba === "agendar" ? (
          feito && agFeito ? <Agendado token={feito} ag={agFeito} onVer={() => abrir(feito)} /> : <FormAgendar onAgendado={(t, a) => { setFeito(t); setAgFeito(a); scrollTo({ top: 0 }); }} />
        ) : (
          <MeusPasseios abrir={abrir} />
        )}
        {/* o painel é só do passeador: o atalho aparece só no celular onde ele já entrou */}
        {sessao.get() && (
          <p className="mt-10 text-center text-[13px] font-semibold text-stone-400">
            <a href="/passeios?painel" className="underline">Meu painel</a>
          </p>
        )}
      </main>
      <nav className="pc-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-teal-claro bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-2 px-4 pt-2">
          {([["agendar", "Agendar", CalendarPlus], ["meus", "Meus passeios", PawPrint]] as const).map(([id, rot, Ic]) => (
            <button key={id} onClick={() => { setAba(id); setFeito(""); }}
              className={`flex min-h-[52px] items-center justify-center gap-2 rounded-2xl font-extrabold ${aba === id ? "bg-teal text-white" : "text-teal-escuro"}`}>
              <Ic className="h-5 w-5" /> {rot}
            </button>
          ))}
        </div>
      </nav>
      <Aviso msg={aviso} onFechar={() => setAviso("")} />
    </div>
  );
}
