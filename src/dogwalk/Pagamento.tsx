import { useEffect, useState } from "react";
import { Check, CreditCard, MessageCircle } from "lucide-react";
import { api, brl, dataBR, linkTutor, servico, waLink } from "./lib";
import type { Agendamento } from "./types";
import { Card } from "./ui";

export interface InfoPasseador { nome: string; whatsapp: string; pagamento: string }

let cache: Promise<InfoPasseador> | null = null;
/** Nome, WhatsApp e link de pagamento do passeador (uma busca só por página) */
export function useInfo() {
  const [info, setInfo] = useState<InfoPasseador | null>(null);
  useEffect(() => {
    cache ??= api<InfoPasseador>("info").catch((e) => { cache = null; throw e; });
    cache.then(setInfo).catch(() => {});
  }, []);
  return info;
}

export function textoComprovante(a: Agendamento, token?: string) {
  const s = servico(a.servico);
  return `Oi! Paguei o ${s.nome} (${brl(s.preco)}) do ${a.pets} para ${dataBR(a.data, true)} às ${a.horario}. Segue o comprovante.${token ? `\nMeu pedido: ${linkTutor(token)}` : ""}`;
}

/** Passo do pagamento: Mercado Pago + mandar o comprovante no WhatsApp do passeador */
export default function Pagamento({ ag, token }: { ag: Agendamento; token?: string }) {
  const info = useInfo();
  const s = servico(ag.servico);
  if (ag.pago)
    return (
      <div className="flex items-center gap-3 rounded-3xl bg-folha-claro p-4 font-extrabold text-folha">
        <Check className="h-6 w-6" /> Pagamento confirmado pelo passeador
      </div>
    );
  return (
    <Card className="space-y-3 border-[3px] border-sol">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold text-sol-escuro">Pagamento</p>
          <p className="font-bold text-stone-600">{s.nome}</p>
        </div>
        <p className="font-titulo text-[34px] font-extrabold leading-none text-teal">{brl(s.preco)}</p>
      </div>
      <a href={info?.pagamento || "https://link.mercadopago.com.br/passeiosdog"} target="_blank" rel="noreferrer"
        className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-[#009EE3] px-4 text-lg font-extrabold text-white active:brightness-90">
        <CreditCard className="h-5 w-5" /> Pagar no Mercado Pago
      </a>
      <p className="text-center text-[13px] font-semibold text-stone-500">Se o Mercado Pago pedir o valor, coloque <b className="text-tinta">{brl(s.preco)}</b>.</p>
      {info?.whatsapp && (
        <a href={waLink(info.whatsapp, textoComprovante(ag, token))} target="_blank" rel="noreferrer"
          className="flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-folha px-4 font-extrabold text-white active:brightness-90">
          <MessageCircle className="h-5 w-5" /> Já paguei: mandar comprovante
        </a>
      )}
      <p className="text-center text-[13px] font-semibold text-stone-500">No WhatsApp, anexe o print ou o PDF do comprovante.</p>
    </Card>
  );
}
