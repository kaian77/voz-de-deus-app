// Parafuso, o robô personal da FORMA (no lugar do Tonhão, pedido do dono em 28/11/2026).
// Desenhos prontos em public/treino/parafuso/ (busto e cabeça, por expressão e boca) desenhados no canvas,
// então entram na gravação do treino. A cabeça vai em cima do boneco 3D/2D; o busto fica no canto e reage.

export const PARAFUSO = "Parafuso";

export type Mood = "neutro" | "serio" | "orgulhoso" | "deboche" | "surpreso";
const MOODS: Mood[] = ["neutro", "serio", "orgulhoso", "deboche", "surpreso"];

const imgs = new Map<string, HTMLImageElement>();
function img(kind: "busto" | "cabeca", name: string) {
  const k = `${kind}-${name}`;
  let im = imgs.get(k);
  if (!im) {
    im = new Image();
    im.src = `/treino/parafuso/${k}.webp`;
    imgs.set(k, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

// carrega tudo cedo para não piscar na primeira vez
if (typeof window !== "undefined") {
  for (const kind of ["busto", "cabeca"] as const) {
    for (const m of MOODS) for (const b of ["fechada", "A"]) img(kind, `${m}-${b}`);
    img(kind, "neutro-pisca");
  }
}

/** Nome da imagem: boca abre e fecha enquanto fala; pisca de vez em quando quando está neutro. */
function frame(mood: Mood, talking: boolean, time: number) {
  if (talking) return `${mood}-${Math.floor(time * 9) % 2 ? "A" : "fechada"}`;
  if (mood === "neutro" && time % 3.7 < 0.13) return "neutro-pisca";
  return `${mood}-fechada`;
}

export interface Look { mood?: Mood; talking?: boolean; time: number }

/** Busto do Parafuso; (x, y) = canto de cima, w = largura (altura ≈ 1,41 × w). Devolve a altura desenhada. */
export function drawParafusoBust(g: CanvasRenderingContext2D, x: number, y: number, w: number, o: Look) {
  const im = img("busto", frame(o.mood ?? "neutro", !!o.talking, o.time)) ?? img("busto", "neutro-fechada");
  const h = w * 424 / 300;
  if (!im) return h;
  const bob = Math.sin(o.time * 2 * Math.PI * 0.9) * w * 0.012 + (o.talking && Math.floor(o.time * 9) % 2 ? w * 0.01 : 0);
  g.drawImage(im, x, y + bob, w, h);
  return h;
}

/**
 * Cabeça do Parafuso em cima do corpo. (cx, cy) = centro da cabeça, size = altura da caixa da cabeça,
 * angle = inclinação (radianos, 0 = em pé).
 */
export function drawParafusoHead(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, angle: number, o: Look) {
  const im = img("cabeca", frame(o.mood ?? "neutro", !!o.talking, o.time)) ?? img("cabeca", "neutro-fechada");
  if (!im) return false;
  // na imagem (680 × 560 do desenho) a caixa da cabeça tem 73,6% da altura e o centro dela fica em (48,5%, 58,6%)
  const H = size / 0.736, W = H * 680 / 560;
  g.save();
  g.translate(cx, cy);
  g.rotate(angle);
  g.drawImage(im, -W * 0.485, -H * 0.586, W, H);
  g.restore();
  return true;
}
