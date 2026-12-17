import { dataBR, dataIsoBR, horaBR, km, relogio } from "./lib";
import type { Passeio, Ponto } from "./types";

/** Imagem 1080x1350 com o resumo do passeio (rota desenhada, tempo, distância) para mandar no WhatsApp. */
export async function imagemResumo(pets: string, p: Passeio, pontos: Ponto[], fotos: number): Promise<Blob> {
  try { await document.fonts.load('800 60px "Baloo 2"'); await document.fonts.load('700 30px Nunito'); } catch { /* usa a padrão */ }
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const T = '"Baloo 2", system-ui, sans-serif', N = 'Nunito, system-ui, sans-serif';
  g.fillStyle = "#16697A"; g.fillRect(0, 0, W, H);

  // cabeçalho
  g.fillStyle = "#F4B942"; rr(g, 64, 64, 96, 96, 28); g.fill();
  pata(g, 112, 112, 2.2, "#0D4550");
  g.fillStyle = "#fff"; g.font = `800 40px ${T}`; g.fillText("Passeios para Cães", 184, 108);
  g.fillStyle = "#DCEDF0"; g.font = `700 28px ${N}`; g.fillText("Brasília · DF", 184, 146);
  g.fillStyle = "#fff"; g.font = `800 76px ${T}`;
  g.fillText(cortar(g, `Passeio do ${pets}`, W - 128), 64, 270);
  g.fillStyle = "#DCEDF0"; g.font = `700 34px ${N}`;
  g.fillText(`${dataBR(dataIsoBR(p.iniciado_em), true)} · ${horaBR(p.iniciado_em)} às ${p.finalizado_em ? horaBR(p.finalizado_em) : "—"}`, 64, 322);

  // mapa da rota
  const mx = 64, my = 370, mw = W - 128, mh = 640;
  g.fillStyle = "#FAF7F0"; rr(g, mx, my, mw, mh, 40); g.fill();
  g.save(); rr(g, mx, my, mw, mh, 40); g.clip();
  g.strokeStyle = "rgba(22,105,122,.08)"; g.lineWidth = 2;
  for (let x = mx; x < mx + mw; x += 60) { g.beginPath(); g.moveTo(x, my); g.lineTo(x, my + mh); g.stroke(); }
  for (let y = my; y < my + mh; y += 60) { g.beginPath(); g.moveTo(mx, y); g.lineTo(mx + mw, y); g.stroke(); }
  if (pontos.length > 1) {
    const lat0 = pontos.reduce((a, b) => a + b.latitude, 0) / pontos.length;
    const k = Math.cos((lat0 * Math.PI) / 180);
    const xs = pontos.map((q) => q.longitude * k), ys = pontos.map((q) => -q.latitude);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const esc = Math.min((mw - 140) / Math.max(x1 - x0, 1e-6), (mh - 140) / Math.max(y1 - y0, 1e-6));
    const ox = mx + mw / 2 - ((x0 + x1) / 2) * esc, oy = my + mh / 2 - ((y0 + y1) / 2) * esc;
    const P = (i: number) => [xs[i] * esc + ox, ys[i] * esc + oy];
    g.lineCap = "round"; g.lineJoin = "round";
    for (const [cor, larg] of [["rgba(13,69,80,.25)", 26], ["#16697A", 14]] as const) {
      g.strokeStyle = cor; g.lineWidth = larg; g.beginPath();
      pontos.forEach((_, i) => { const [x, y] = P(i); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    const [sx, sy] = P(0), [ex, ey] = P(pontos.length - 1);
    bola(g, sx, sy, 22, "#4E9A2F");
    bola(g, ex, ey, 34, "#F4B942"); pata(g, ex, ey, 1.6, "#0D4550");
  } else {
    g.fillStyle = "#7a8a8e"; g.font = `700 34px ${N}`; g.textAlign = "center";
    g.fillText("Sem trajeto de GPS", mx + mw / 2, my + mh / 2); g.textAlign = "start";
  }
  g.restore();

  // números
  const itens = [["Tempo", relogio(p.duracao_s ?? 0)], ["Distância", km(p.distancia_m)], ["Fotos", String(fotos)]];
  const bw = (W - 128 - 40) / 3;
  itens.forEach(([r, v], i) => {
    const x = 64 + i * (bw + 20), y = 1040;
    g.fillStyle = "rgba(255,255,255,.1)"; rr(g, x, y, bw, 180, 32); g.fill();
    g.fillStyle = "#DCEDF0"; g.font = `700 28px ${N}`; g.fillText(r, x + 28, y + 52);
    g.fillStyle = i === 1 ? "#F4B942" : "#fff"; g.font = `800 ${v.length > 8 ? 52 : 62}px ${T}`; g.fillText(v, x + 28, y + 136);
  });
  g.fillStyle = "#DCEDF0"; g.font = `700 28px ${N}`; g.textAlign = "center";
  g.fillText("Obrigado por confiar o seu cão a nós!", W / 2, 1290);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.9));
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
}
function bola(g: CanvasRenderingContext2D, x: number, y: number, r: number, cor: string) {
  g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.fill();
  g.fillStyle = cor; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}
function pata(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, cor: string) {
  g.fillStyle = cor;
  const el = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(cx + (x - 12) * s, cy + (y - 12) * s, rx * s, ry * s, 0, 0, 7); g.fill(); };
  el(6, 9, 2.2, 2.8); el(10, 5.5, 2.2, 2.8); el(14.5, 5.5, 2.2, 2.8); el(18.4, 9, 2.2, 2.8); el(12, 16.3, 5.8, 4.4);
}
function cortar(g: CanvasRenderingContext2D, t: string, max: number) {
  while (g.measureText(t).width > max && t.length > 4) t = t.slice(0, -2) + "…";
  return t;
}
