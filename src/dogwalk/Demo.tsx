import { useEffect, useMemo, useState } from "react";
import { Droplets, Route, Timer } from "lucide-react";
import { distTotal, km, relogio } from "./lib";
import Mapa from "./Mapa";
import type { Midia, Ponto, StatusPasseio } from "./types";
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

/** Foto de exemplo desenhada na hora (céu, grama, cachorrinho e um detalhe da cena) */
function fotoExemplo(cena: "parque" | "agua" | "amigo"): string {
  const c = document.createElement("canvas");
  c.width = 480; c.height = 600;
  const g = c.getContext("2d")!;
  const ceu = g.createLinearGradient(0, 0, 0, 600);
  ceu.addColorStop(0, cena === "agua" ? "#BFE6F2" : "#CDE9F7"); ceu.addColorStop(1, "#FFF6DF");
  g.fillStyle = ceu; g.fillRect(0, 0, 480, 600);
  g.fillStyle = "#FFE08A"; g.beginPath(); g.arc(390, 90, 42, 0, 7); g.fill();
  g.fillStyle = "#7DBB57"; g.beginPath(); g.ellipse(240, 640, 420, 250, 0, 0, 7); g.fill();
  g.fillStyle = "#5E9E3E";
  for (const [x, y, r] of [[60, 380, 55], [110, 360, 45], [420, 370, 60]] as const) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const cao = (x: number, y: number, k: number, cor: string) => {
    g.save(); g.translate(x, y); g.scale(k, k);
    g.fillStyle = "rgba(60,40,20,.2)"; g.beginPath(); g.ellipse(0, 70, 85, 12, 0, 0, 7); g.fill();
    g.fillStyle = cor; g.strokeStyle = "#6B4F35"; g.lineWidth = 5;
    for (const px of [-50, -25, 25, 50]) { g.beginPath(); g.roundRect(px - 9, 15, 18, 55, 9); g.fill(); g.stroke(); }
    g.beginPath(); g.ellipse(0, 10, 75, 40, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.arc(70, -30, 40, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#C98F12"; g.beginPath(); g.ellipse(48, -48, 14, 26, -0.5, 0, 7); g.fill();
    g.fillStyle = "#1E2B2F"; g.beginPath(); g.arc(84, -38, 6, 0, 7); g.fill(); g.beginPath(); g.arc(108, -24, 8, 0, 7); g.fill();
    g.strokeStyle = "#1E2B2F"; g.lineWidth = 4; g.beginPath(); g.arc(96, -14, 10, 0.2, 2.6); g.stroke();
    g.restore();
  };
  if (cena === "agua") {
    g.fillStyle = "#5BB6D6"; g.beginPath(); g.ellipse(330, 470, 70, 22, 0, 0, 7); g.fill();
    g.strokeStyle = "#6B4F35"; g.lineWidth = 5; g.stroke();
    cao(200, 420, 1.3, "#F4B942");
  } else if (cena === "amigo") {
    cao(150, 430, 1.05, "#F4B942");
    g.save(); g.translate(480, 0); g.scale(-1, 1); cao(150, 440, 0.95, "#E9E2D4"); g.restore();
    g.fillStyle = "#E3262E"; g.beginPath(); g.moveTo(240, 330); g.arc(228, 322, 12, Math.PI, 0); g.arc(252, 322, 12, Math.PI, 0); g.lineTo(240, 345); g.fill();
  } else {
    cao(220, 430, 1.25, "#F4B942");
    g.fillStyle = "#E3262E"; g.beginPath(); g.arc(390, 480, 18, 0, 7); g.fill();
  }
  return c.toDataURL("image/jpeg", 0.85);
}

function Replay() {
  const rota = useMemo(rotaDemo, []);
  const midias = useMemo<Midia[]>(() => {
    const em = (i: number) => new Date(rota[i].ts).toISOString();
    return [
      { id: "d1", tipo: "foto", url: fotoExemplo("parque"), legenda: "Brincando no parquinho!", created_at: em(30) } as Midia,
      { id: "d2", tipo: "foto", url: fotoExemplo("agua"), legenda: "Bebendo água!", created_at: em(80) } as Midia,
      { id: "d3", tipo: "foto", url: fotoExemplo("amigo"), legenda: "Fez amizade", created_at: em(125) } as Midia,
    ];
  }, [rota]);
  return (
    <div className="min-h-screen">
      <Topo><Logo pequeno /></Topo>
      <section className="bg-teal px-4 pb-5 pt-1 text-white">
        <div className="mx-auto flex max-w-xl items-start justify-between">
          <div>
            <h1 className="font-titulo text-[30px] font-extrabold leading-tight">Thor</h1>
            <p className="font-semibold text-teal-claro">Exemplo · passeio finalizado</p>
          </div>
          <Pilula className="mt-2 bg-white/15 text-white">Finalizado</Pilula>
        </div>
        <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-3">
          <div className="rounded-3xl bg-white/10 px-4 py-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Timer className="h-4 w-4" />Duração</div>
            <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none">{relogio(rota.length * 12)}</div>
          </div>
          <div className="rounded-3xl bg-white/10 px-4 py-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-teal-claro"><Route className="h-4 w-4" />Distância</div>
            <div className="font-titulo text-[40px] font-extrabold tabular-nums leading-none text-sol">{km(distTotal(rota)).replace(" km", "")}<span className="ml-1 text-lg text-white">km</span></div>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-xl">
        <Mapa pontos={rota} aoVivo={false} midias={midias} replay className="h-[62vh] min-h-[360px] w-full" />
        <p className="px-4 py-4 text-center text-sm font-semibold text-stone-500">Exemplo ilustrativo: é assim que o tutor vê o passeio pelo link depois que você finaliza. As fotos aparecem no lugar onde foram tiradas.</p>
        <a href="/passeios?demo" className="block pb-6 text-center font-bold text-teal underline">Ver o exemplo ao vivo</a>
      </div>
    </div>
  );
}

export default function Demo() {
  return new URLSearchParams(location.search).get("demo") === "replay" ? <Replay /> : <AoVivo />;
}

function AoVivo() {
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
        <a href="/passeios?demo=replay" className="block pb-6 text-center font-bold text-teal underline">Ver o exemplo do passeio finalizado (com fotos)</a>
      </div>
    </div>
  );
}
