import { useEffect, useMemo, useState } from "react";
import { Droplets, Route, Timer } from "lucide-react";
import { distTotal, km, relogio } from "./lib";
import Mapa from "./Mapa";
import type { Ponto, StatusPasseio } from "./types";
import { Logo, Pilula, Topo } from "./ui";

/** /passeios?demo — passeio simulado em volta de uma superquadra, para ver o mapa sem sair andando. */
function rotaDemo(): Ponto[] {
  const [lat, lng] = [-15.8123, -47.9008];
  const dLat = 230 / 111320, dLng = 230 / (111320 * Math.cos((lat * Math.PI) / 180));
  const t0 = Date.now();
  return Array.from({ length: 160 }, (_, i) => {
    const t = (i / 160) * Math.PI * 2;
    const x = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.35, y = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.35;
    return { latitude: lat + y * dLat, longitude: lng + x * dLng * 1.25, ts: t0 + i * 12000 };
  });
}

export default function Demo() {
  const rota = useMemo(rotaDemo, []);
  const [n, setN] = useState(2);
  useEffect(() => {
    const t = setInterval(() => setN((x) => (x >= rota.length ? 2 : x + 1)), 1100);
    return () => clearInterval(t);
  }, [rota.length]);
  const pontos = rota.slice(0, n);
  const status: StatusPasseio = n % 60 > 48 ? "pausa_agua" : "em_andamento";
  return (
    <div className="min-h-screen">
      <Topo><Logo pequeno /></Topo>
      <section className="bg-teal px-4 pb-5 pt-1 text-white">
        <div className="mx-auto flex max-w-xl items-start justify-between">
          <div>
            <h1 className="font-titulo text-[30px] font-extrabold leading-tight">Thor</h1>
            <p className="font-semibold text-teal-claro">Demonstração · passeio simulado</p>
          </div>
          <Pilula className="mt-2 bg-sol text-teal-escuro">{status === "pausa_agua" ? <><Droplets className="h-4 w-4" />Pausa para água</> : "Em andamento"}</Pilula>
        </div>
        <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-3">
          <div className="rounded-3xl bg-white/10 px-4 py-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Timer className="h-4 w-4" />Tempo de passeio</div>
            <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none">{relogio(n * 12)}</div>
          </div>
          <div className="rounded-3xl bg-white/10 px-4 py-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Route className="h-4 w-4" />Distância</div>
            <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none text-sol">{km(distTotal(pontos)).replace(" km", "")}<span className="ml-1 text-lg text-white">km</span></div>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-xl">
        <Mapa pontos={pontos} aoVivo status={status} className="h-[62vh] min-h-[360px] w-full" />
        <p className="px-4 py-4 text-center text-sm font-semibold text-stone-500">Exemplo ilustrativo. No passeio de verdade, o mapa segue o GPS do passeador e as fotos aparecem no ponto onde foram tiradas.</p>
      </div>
    </div>
  );
}
