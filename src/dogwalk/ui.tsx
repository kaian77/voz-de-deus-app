import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Midia } from "./types";
import { horaBR } from "./lib";

export function Logo({ pequeno = false }: { pequeno?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid place-items-center rounded-2xl bg-sol shadow-sm ${pequeno ? "h-9 w-9" : "h-11 w-11"}`}>
        <Pata className={pequeno ? "h-5 w-5" : "h-6 w-6"} cor="#0D4550" />
      </span>
      <div className="leading-none">
        <div className={`font-titulo font-extrabold text-white ${pequeno ? "text-lg" : "text-xl"}`}>Passeios para Cães</div>
        <div className="mt-0.5 text-[13px] font-semibold text-teal-claro/90">Brasília · DF</div>
      </div>
    </div>
  );
}

export function Pata({ className = "h-5 w-5", cor = "currentColor" }: { className?: string; cor?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={cor} aria-hidden>
      <ellipse cx="6" cy="9" rx="2.2" ry="2.8" />
      <ellipse cx="10" cy="5.5" rx="2.2" ry="2.8" />
      <ellipse cx="14.5" cy="5.5" rx="2.2" ry="2.8" />
      <ellipse cx="18.4" cy="9" rx="2.2" ry="2.8" />
      <path d="M12 11c-3.2 0-6 3.6-6 6.3 0 1.8 1.4 2.7 3 2.7 1.3 0 2-.7 3-.7s1.7.7 3 .7c1.6 0 3-.9 3-2.7 0-2.7-2.8-6.3-6-6.3z" />
    </svg>
  );
}

export function Topo({ children, direita }: { children: ReactNode; direita?: ReactNode }) {
  return (
    <header className="pc-safe-top sticky top-0 z-30 bg-teal">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
        {children}
        {direita}
      </div>
    </header>
  );
}

export function Card({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`rounded-3xl bg-white p-4 shadow-card ${className}`}>{children}</div>;
}

export function Botao({
  children, onClick, tipo = "primario", className = "", disabled, type = "button",
}: { children: ReactNode; onClick?: () => void; tipo?: "primario" | "sol" | "claro" | "perigo" | "verde"; className?: string; disabled?: boolean; type?: "button" | "submit" }) {
  const cores = {
    primario: "bg-teal text-white active:bg-teal-escuro",
    sol: "bg-sol text-teal-escuro active:bg-sol-escuro active:text-white",
    claro: "bg-teal-claro text-teal-escuro active:bg-teal/20",
    perigo: "bg-red-50 text-red-700 active:bg-red-100",
    verde: "bg-folha text-white active:brightness-90",
  }[tipo];
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-4 font-extrabold transition disabled:opacity-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-sol/60 ${cores} ${className}`}
    >
      {children}
    </button>
  );
}

export function Pilula({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-extrabold ${className}`}>{children}</span>;
}

export function Carregando({ texto = "Carregando…" }: { texto?: string }) {
  return (
    <div className="grid place-items-center py-16 text-teal">
      <Pata className="h-10 w-10 animate-bounce" />
      <p className="mt-2 font-bold">{texto}</p>
    </div>
  );
}

export function Aviso({ msg, onFechar }: { msg: string; onFechar: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onFechar, 4200);
    return () => clearTimeout(t);
  }, [msg, onFechar]);
  if (!msg) return null;
  return (
    <div className="pc-in fixed inset-x-4 bottom-24 z-[60] mx-auto max-w-md rounded-2xl bg-tinta px-4 py-3 text-center font-bold text-white shadow-lg" role="status">
      {msg}
    </div>
  );
}

export function Folha({ aberta, onFechar, titulo, children }: { aberta: boolean; onFechar: () => void; titulo: string; children: ReactNode }) {
  if (!aberta) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onFechar}>
      <div className="pc-in pc-safe-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-creme p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-titulo text-2xl font-extrabold text-teal-escuro">{titulo}</h3>
          <button onClick={onFechar} className="grid h-11 w-11 place-items-center rounded-full bg-white text-tinta shadow-card" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Linha do tempo de fotos e vídeos do passeio, em ordem cronológica */
export function Feed({ midias, vazio }: { midias: Midia[]; vazio?: string }) {
  const [aberta, setAberta] = useState<Midia | null>(null);
  if (!midias.length) return <p className="rounded-2xl bg-white/70 px-4 py-6 text-center font-semibold text-stone-500">{vazio ?? "Nenhuma foto ainda."}</p>;
  return (
    <>
      <ol className="relative space-y-4 border-l-[3px] border-dashed border-sol pl-5">
        {midias.map((m) => (
          <li key={m.id} className="pc-in relative">
            <span className="absolute -left-[31px] top-3 grid h-5 w-5 place-items-center rounded-full bg-sol ring-4 ring-creme" />
            <div className="overflow-hidden rounded-3xl bg-white shadow-card">
              {m.tipo === "foto" ? (
                <button className="block w-full" onClick={() => setAberta(m)} aria-label="Ver foto grande">
                  <img src={m.url} alt={m.legenda || "Foto do passeio"} loading="lazy" className="max-h-[420px] w-full object-cover" />
                </button>
              ) : (
                <video src={m.url} controls playsInline preload="metadata" className="max-h-[440px] w-full bg-black" />
              )}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <p className="font-bold text-tinta">{m.legenda || (m.tipo === "foto" ? "Foto" : "Vídeo")}</p>
                <span className="shrink-0 text-sm font-bold text-teal">{horaBR(m.created_at)}</span>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {aberta && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-3" onClick={() => setAberta(null)}>
          <img src={aberta.url} alt={aberta.legenda} className="max-h-[85vh] max-w-full rounded-2xl" />
          <p className="absolute bottom-8 left-0 right-0 text-center font-bold text-white">{aberta.legenda} · {horaBR(aberta.created_at)}</p>
        </div>
      )}
    </>
  );
}

export function Galeria({ midias }: { midias: Midia[] }) {
  const [aberta, setAberta] = useState<Midia | null>(null);
  if (!midias.length) return <p className="font-semibold text-stone-500">Sem fotos neste passeio.</p>;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {midias.map((m) => (
          <button key={m.id} onClick={() => setAberta(m)} className="relative aspect-square overflow-hidden rounded-2xl bg-stone-200" aria-label={m.legenda || m.tipo}>
            {m.tipo === "foto" ? (
              <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <video src={m.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
            )}
            {m.tipo === "video" && <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-0.5 text-xs font-bold text-white">vídeo</span>}
          </button>
        ))}
      </div>
      {aberta && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-3" onClick={() => setAberta(null)}>
          {aberta.tipo === "foto" ? (
            <img src={aberta.url} alt={aberta.legenda} className="max-h-[85vh] max-w-full rounded-2xl" />
          ) : (
            <video src={aberta.url} controls autoPlay playsInline className="max-h-[80vh] max-w-full rounded-2xl" onClick={(e) => e.stopPropagation()} />
          )}
          <p className="absolute bottom-8 left-0 right-0 text-center font-bold text-white">{aberta.legenda} · {horaBR(aberta.created_at)}</p>
        </div>
      )}
    </>
  );
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-extrabold text-teal-escuro">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-[13px] font-semibold text-stone-500">{dica}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-2xl border-2 border-teal-claro bg-white px-4 py-3 font-semibold text-tinta outline-none transition placeholder:text-stone-400 focus:border-teal";
