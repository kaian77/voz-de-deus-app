// Site da Para os Meus (Joyce Costa): página + "Monte seu bolo em 3D" + cardápio de Natal temporário.
import "./style.css";
import { Cake3D, type CakeState, type Topping } from "./cake";

const WA = "5561992291192";
const wa = (t: string) => `https://wa.me/${WA}?text=${encodeURIComponent(t)}`;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends HTMLElement>(s: string) => Array.from(document.querySelectorAll(s)) as T[];

$$<HTMLAnchorElement>('[data-wa="geral"]').forEach((a) => { a.href = wa("Olá, Joyce! Vim pelo seu site e quero fazer uma encomenda. 💛"); a.target = "_blank"; a.rel = "noopener"; });
$$<HTMLAnchorElement>("[data-item]").forEach((a) => { a.href = wa(`Olá, Joyce! Quero reservar do Cardápio de Natal: ${a.dataset.item}. 🎄`); a.target = "_blank"; a.rel = "noopener"; });

// Cardápio de Natal só até o dia 24/12 (horário de Brasília); depois some sozinho
const natalAte = new Date("2026-12-25T00:00:00-03:00").getTime();
if (Date.now() >= natalAte && !location.search.includes("natal")) $$("[data-natal]").forEach((el) => el.remove());

const nav = $("#nav");
addEventListener("scroll", () => nav.classList.toggle("s", scrollY > 30), { passive: true });
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
$$(".rv").forEach((el) => io.observe(el));

// ---------- Monte seu bolo ----------
const state: CakeState = { tiers: 2, frosting: "chantininho", color: "#f6efe4", drip: "chocolate", toppings: ["morangos", "rosetas"], name: "Feliz Aniversário" };
const LABEL: Record<string, string> = { chantininho: "Chantininho", ganache: "Ganache", naked: "Naked cake", pasta: "Pasta americana", none: "sem drip", chocolate: "drip de chocolate", caramelo: "drip de caramelo", morango: "drip de morango", branco: "drip de chocolate branco", morangos: "morangos", rosetas: "rosetas de chantilly", confeitos: "confeitos" };
const colorName = () => $<HTMLButtonElement>(`[data-k="color"][data-v="${state.color}"]`)?.textContent?.trim() ?? "";
const usesColor = () => state.frosting === "chantininho" || state.frosting === "pasta";
function describe() {
  const parts = [`${state.tiers} ${state.tiers > 1 ? "andares" : "andar"}`, `${LABEL[state.frosting]}${usesColor() ? ` ${colorName().toLowerCase()}` : ""}`, LABEL[state.drip]];
  const dec = state.toppings.map((t) => LABEL[t]);
  parts.push(dec.length ? `com ${dec.join(", ").replace(/, ([^,]*)$/, " e $1")}` : "sem decoração");
  if (state.name.trim()) parts.push(`topper “${state.name.trim()}”`);
  return parts.join(" · ");
}

let cake: Cake3D | null = null;
const canvas = $<HTMLCanvasElement>("#cake");
const summary = $("#summary");
function refresh() {
  summary.textContent = describe();
  $('[data-p="cor"]').classList.toggle("disabled", !usesColor());
  if (cake) cake.set(state);
}
// O 3D só carrega quando a seção aparece (o topo da página abre rápido)
new IntersectionObserver((es, ob) => {
  if (!es[0].isIntersecting) return;
  ob.disconnect();
  try { cake = new Cake3D(canvas); } catch { $(".stage").classList.add("no3d"); }
  document.fonts.load('80px "Great Vibes"').finally(refresh);
}, { rootMargin: "300px" }).observe(canvas);

$("#steps").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  $$("#steps button").forEach((x) => x.classList.toggle("on", x === b));
  $$(".opts").forEach((p) => { p.hidden = p.dataset.p !== b.dataset.s; });
});
$$<HTMLButtonElement>(".opts button").forEach((b) => b.addEventListener("click", () => {
  const k = b.dataset.k as keyof CakeState, v = b.dataset.v!;
  if (k === "toppings") {
    const t = v as Topping;
    state.toppings = state.toppings.includes(t) ? state.toppings.filter((x) => x !== t) : [...state.toppings, t];
    b.classList.toggle("on", state.toppings.includes(t));
  } else {
    $$(`[data-k="${k}"]`).forEach((x) => x.classList.toggle("on", x === b));
    if (k === "tiers") state.tiers = Number(v) as CakeState["tiers"];
    else (state as Record<string, unknown>)[k] = v;
  }
  refresh();
}));
let nameTimer = 0;
$<HTMLInputElement>("#name").addEventListener("input", (e) => {
  clearTimeout(nameTimer);
  nameTimer = window.setTimeout(() => { state.name = (e.target as HTMLInputElement).value; refresh(); }, 450);
});

$<HTMLFormElement>("#order").addEventListener("submit", (e) => {
  e.preventDefault();
  const flavor = $<HTMLInputElement>("#flavor").value.trim(), date = $<HTMLInputElement>("#date").value, people = $<HTMLInputElement>("#people").value.trim();
  const d = date ? new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR") : "";
  const lines = [
    "Olá, Joyce! Montei meu bolo no seu site 🎂",
    "",
    `• Andares: ${state.tiers}`,
    `• Cobertura: ${LABEL[state.frosting]}${usesColor() ? ` (${colorName()})` : ""}`,
    `• Drip: ${state.drip === "none" ? "sem drip" : LABEL[state.drip].replace("drip de ", "")}`,
    `• Decoração: ${state.toppings.length ? state.toppings.map((t) => LABEL[t]).join(", ") : "sem decoração"}`,
    state.name.trim() ? `• Topper: “${state.name.trim()}”` : "• Sem topper",
    flavor ? `• Massa e recheio: ${flavor}` : null,
    d ? `• Para o dia: ${d}` : null,
    people ? `• Pessoas: ${people}` : null,
    "",
    "Pode me passar o valor e a disponibilidade? 💛",
  ].filter((l): l is string => l !== null);
  open(wa(lines.join("\n")), "_blank", "noopener");
});

// galeria passa sozinha
const track = $("#track");
let hold = 0;
track.addEventListener("pointerdown", () => { hold = Date.now(); });
setInterval(() => {
  if (Date.now() - hold < 6000 || track.getBoundingClientRect().top > innerHeight) return;
  const w = (track.children[0] as HTMLElement).offsetWidth + 14;
  track.scrollTo({ left: track.scrollLeft + w >= track.scrollWidth - track.clientWidth - 4 ? 0 : track.scrollLeft + w, behavior: "smooth" });
}, 3200);
