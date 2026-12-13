// FORMA — app de treino com personal por câmera. Telas: Hoje, Treinos, Agenda, Metas, Ranking, Perfil (+ Vídeos).
import "./style.css";
import {
  DAY_NAMES, DAY_SHORT, EXERCISES, formScore, parseDay, records, store, streak, suggestion, today, totalReps, uid, weekStart,
  type DayPlan, type ExId, type PlanItem, type Session,
} from "./data";
import { shareVideo, startWorkout } from "./workout";
import { recordings } from "./rec";
import { drawTonhao, TONHAO } from "./tonhao";
import { CREDIT } from "./exart";
import { PROGRAM_WEEKS, programWeek, startProgram, stopProgram, syncProgram, tipOfDay } from "./program";
import { social, perfil, socialClick, boot, resetSocial } from "./social";

export type Tab = "hoje" | "treinos" | "agenda" | "metas" | "videos" | "ranking" | "perfil" | "biblioteca";
const getPlan = () => store.plan();
const setPlan = (p: ReturnType<typeof store.plan>) => store.setPlan(p);
const app = document.getElementById("app")!;
let tab: Tab = (new URLSearchParams(location.search).get("aba") as Tab) || "hoje";
let agendaMonth = new Date();
let selDay = today();
let editDay = new Date().getDay();

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function itemLine(it: PlanItem) {
  const e = EXERCISES[it.ex];
  return `${it.sets}× ${it.reps}${e.timed ? "s" : ""}${it.kg ? ` · ${it.kg} kg` : ""}`;
}

export function goTab(t: Tab) {
  tab = t;
  if (t === "ranking") resetSocial();
  history.replaceState(null, "", `${location.pathname}?aba=${t}`);
  syncProgram();
render();
boot();
  scrollTo(0, 0);
}

export function render() {
  const nav = tab === "videos" ? "perfil" : tab === "biblioteca" ? "hoje" : tab;
  app.innerHTML = `
    <main class="page">${({ hoje, treinos, agenda, metas, videos, ranking: social, perfil, biblioteca } as Record<Tab, () => string>)[tab]()}</main>
    <nav class="tabs">
      ${([["hoje", "🏠", "Hoje"], ["treinos", "📋", "Treinos"], ["agenda", "📅", "Agenda"], ["metas", "🎯", "Metas"], ["ranking", "🏆", "Ranking"], ["perfil", "👤", "Perfil"]] as const)
        .map(([k, i, n]) => `<button data-tab="${k}" class="${nav === k ? "on" : ""}"><span>${i}</span>${n}</button>`).join("")}
    </nav>`;
  if (tab === "videos") loadVideos();
  if (tab === "metas") drawWeight();
}

import { deleteWorkout, saveWorkout } from "./cloud";

// ---------------- Programa "Perder barriga em casa" ----------------
function weekKcal(hist: Session[]) {
  const ws = weekStart();
  return hist.filter((s) => parseDay(s.date) >= ws).reduce((a, s) => a + (s.kcal ?? 0), 0);
}

function programCard() {
  const g = store.goals();
  const wa = store.waists();
  const first = wa[0], last = wa[wa.length - 1];
  const lost = first && last && wa.length > 1 ? +(first.cm - last.cm).toFixed(1) : 0;
  if (!g.program) return `
    <section class="card program">
      <h2>🔥 Perder barriga em casa</h2>
      <p>Programa de <b>4 semanas</b>, sem aparelho, 6 dias por semana: treino que queima (polichinelo, burpee, agachamento) + abdômen e prancha. Cada semana fica um pouco mais forte, e o app troca o treino sozinho.</p>
      <button class="btn big" data-program="start">Começar o programa</button>
      <p class="hint">Isso troca o seu treino da semana pelo do programa.</p>
    </section>`;
  const w = programWeek(g.program.start);
  const done = w > PROGRAM_WEEKS;
  return `
    <section class="card program">
      <div class="row between"><h2>🔥 Perder barriga em casa</h2><span class="tag ok">${done ? "Fase 2" : `Semana ${w}/${PROGRAM_WEEKS}`}</span></div>
      <div class="bar"><i style="width:${Math.min(100, Math.round((Math.min(w, PROGRAM_WEEKS) / PROGRAM_WEEKS) * 100))}%"></i></div>
      ${last ? `<p>Cintura: <b>${last.cm} cm</b>${lost > 0 ? ` · <b class="good">−${lost} cm</b> desde o começo 🎉` : lost < 0 ? ` · +${-lost} cm desde o começo` : ""}${g.targetWaist ? ` · meta ${g.targetWaist} cm` : ""}</p>` : `<p class="muted">Meça a cintura na altura do umbigo e anote em Metas: é o melhor jeito de ver a barriga indo embora.</p>`}
      ${done ? `<p class="muted">Você terminou as 4 semanas! O programa continua subindo devagar.</p>` : ""}
      <div class="row"><button class="btn ghost small" data-tab="metas">📏 Anotar cintura</button><button class="link" data-program="stop">Sair do programa</button></div>
    </section>`;
}

// ---------------- Hoje ----------------
function hoje() {
  const plan = store.plan();
  const d = new Date().getDay();
  const day = plan[d];
  const hist = store.history();
  const prefs = store.prefs();
  const goals = store.goals();
  const ws = weekStart();
  const weekDone = new Set(hist.filter((s) => parseDay(s.date) >= ws).map((s) => s.date)).size;
  const doneToday = hist.some((s) => s.date === today());
  const hr = new Date().getHours();
  const hi = hr < 12 ? "Bom dia" : hr < 18 ? "Boa tarde" : "Boa noite";
  return `
    <header class="hero">
      <div class="brand">FORMA<span>personal com IA</span></div>
      <h1>${hi}${prefs.name ? `, ${esc(prefs.name)}` : ""}! 👊</h1>
      <div class="chips">
        <div class="chip"><b>🔥 ${streak(hist)}</b><span>dias seguidos</span></div>
        <div class="chip"><b>${weekDone}/${goals.perWeek}</b><span>treinos na semana</span></div>
        <div class="chip"><b>${weekKcal(hist)}</b><span>kcal na semana</span></div>
      </div>
    </header>
    ${programCard()}
    <section class="card today">
      <div class="row between"><h2>${DAY_NAMES[d]}${day ? ` · ${esc(day.name)}` : ""}</h2>${doneToday ? `<span class="tag ok">✓ Feito</span>` : ""}</div>
      ${day && day.items.length ? `
        <ul class="exlist">${day.items.map((it) => {
          const sug = suggestion(hist, it);
          return `<li><span class="exi">${EXERCISES[it.ex].emoji}</span><div><b>${EXERCISES[it.ex].name}</b><small>${itemLine(it)} · descanso ${it.rest}s</small>${sug ? `<small class="sug">📈 ${sug}</small>` : ""}</div></li>`;
        }).join("")}</ul>
        <button class="btn big" data-go="today">▶ Começar treino</button>
        <p class="hint">🎧 Coloque o fone, apoie o celular a 2–3 m e deixe o corpo inteiro aparecer na tela.</p>`
      : `<p class="muted">Hoje é dia de descanso. 😴 Quer treinar mesmo assim? Escolha um exercício abaixo ou monte o dia em Treinos.</p>`}
    </section>
    <section class="card tip">
      <h2>💡 Dica do dia</h2>
      <p>${tipOfDay()}</p>
    </section>
    <section class="card">
      <h2>Treino livre</h2>
      <p class="muted">Escolha um exercício, as séries e as repetições.</p>
      <div class="free">
        <select id="f-ex">${exOptions()}</select>
        <label>Séries<input id="f-sets" type="number" min="1" max="20" value="3" inputmode="numeric"></label>
        <label><span id="f-unit">Repetições</span><input id="f-reps" type="number" min="1" max="300" value="10" inputmode="numeric"></label>
        <label>Descanso (s)<input id="f-rest" type="number" min="0" max="600" value="60" inputmode="numeric"></label>
      </div>
      <button class="btn" data-go="free">▶ Começar</button>
    </section>
    <section class="card">
      <h2>O ${TONHAO} mostra e corrige</h2>
      <p class="muted">Antes de cada exercício ele mostra como faz. Se você errar, ele aparece no canto da tela fazendo certo e fala a correção no fone.</p>
      <div class="grid2">${Object.values(EXERCISES).filter((e) => !e.lib).map((e) => `<div class="mini"><canvas class="tz" data-ex="${e.id}"></canvas><b>${e.name}</b><small>celular de ${e.view} · ${e.tips[0]}</small></div>`).join("")}</div>
      <p class="credit">${CREDIT}</p>
    </section>
    <section class="card">
      <h2>📚 Biblioteca de academia</h2>
      <p class="muted">${Object.values(EXERCISES).filter((e) => e.lib).length} exercícios de máquina, cabo, barra, halteres e cardio, com o passo a passo. Monte o treino com eles em Treinos.</p>
      <button class="btn ghost" data-tab="biblioteca">Abrir a biblioteca</button>
    </section>`;
}

/** Opções de exercício agrupadas: primeiro os que a câmera corrige, depois a biblioteca por grupo. */
function exOptions() {
  const all = Object.values(EXERCISES);
  const opt = (e: (typeof all)[number]) => `<option value="${e.id}">${e.emoji} ${esc(e.name)}${e.timed && e.lib ? " (tempo)" : ""}</option>`;
  const cam = all.filter((e) => e.coach);
  const groups = new Map<string, typeof all>();
  for (const e of all.filter((x) => !x.coach)) groups.set(e.group ?? "Outros", [...(groups.get(e.group ?? "Outros") ?? []), e]);
  return `<optgroup label="📷 A câmera corrige">${cam.map(opt).join("")}</optgroup>` +
    [...groups.entries()].map(([g, l]) => `<optgroup label="${esc(g)} · contagem por toque">${l.map(opt).join("")}</optgroup>`).join("");
}

// ---------------- Biblioteca ----------------
function biblioteca() {
  const lib = Object.values(EXERCISES).filter((e) => e.lib);
  const groups = new Map<string, typeof lib>();
  for (const e of lib) groups.set(e.group ?? "Outros", [...(groups.get(e.group ?? "Outros") ?? []), e]);
  return `
    <button class="link back" data-tab="hoje">‹ Hoje</button>
    <h1 class="title">Biblioteca</h1>
    <p class="muted">📷 = a câmera corrige · ⏱ = o tempo corre sozinho · 👆 = conte com o +1</p>
    ${[...groups.entries()].map(([g, l]) => `
      <section class="card">
        <h2>${esc(g)}</h2>
        ${l.map((e) => `
          <details class="libx">
            <summary><span>${e.coach ? "📷" : e.timed ? "⏱" : "👆"} ${esc(e.name)}</span><small>${esc(e.equip ?? "")}</small></summary>
            <p class="muted">${esc(e.muscles)}</p>
            <ol>${e.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
            <button class="btn small" data-quick="${e.id}">▶ Fazer agora</button>
          </details>`).join("")}
      </section>`).join("")}`;
}

// ---------------- Treinos (montar a semana) ----------------
function treinos() {
  const plan = getPlan();
  const day = plan[editDay];
  return `
    <h1 class="title">Seus treinos</h1>
    <p class="muted">Monte o treino de cada dia: séries, repetições, carga e descanso.</p>
    <div class="days">${DAY_NAMES.map((n, i) => `<button data-day="${i}" class="${i === editDay ? "on" : ""} ${plan[i] ? "has" : ""}">${DAY_SHORT[i]}<small>${plan[i] ? esc(plan[i]!.name).slice(0, 8) : "folga"}</small></button>`).join("")}</div>
    <section class="card">
      <div class="row between">
        <h2>${DAY_NAMES[editDay]}</h2>
        <label class="switch"><input type="checkbox" id="d-on" ${day ? "checked" : ""}><span>Dia de treino</span></label>
      </div>
      ${day ? `
        <label class="field">Nome do treino<input id="d-name" value="${esc(day.name)}" placeholder="Ex.: Pernas"></label>
        <div class="items">${day.items.map((it, i) => `
          <div class="item">
            <div class="row between"><b>${EXERCISES[it.ex].emoji} ${EXERCISES[it.ex].name}</b>
              <span class="row"><button class="ic" data-mv="${i}:-1">↑</button><button class="ic" data-mv="${i}:1">↓</button><button class="ic del" data-rm="${i}">🗑</button></span></div>
            <div class="nums">
              <label>Séries<input type="number" min="1" max="20" data-f="${i}:sets" value="${it.sets}" inputmode="numeric"></label>
              <label>${EXERCISES[it.ex].timed ? "Segundos" : "Reps"}<input type="number" min="1" max="300" data-f="${i}:reps" value="${it.reps}" inputmode="numeric"></label>
              <label>Carga kg<input type="number" min="0" max="500" step="0.5" data-f="${i}:kg" value="${it.kg ?? ""}" placeholder="—" inputmode="decimal"></label>
              <label>Descanso<input type="number" min="0" max="600" data-f="${i}:rest" value="${it.rest}" inputmode="numeric"></label>
            </div>
          </div>`).join("")}</div>
        <div class="add">
          <select id="add-ex">${exOptions()}</select>
          <button class="btn" data-add>+ Adicionar</button>
        </div>
        ${day.items.length ? `<button class="btn ghost" data-go="day:${editDay}">▶ Fazer este treino agora</button>` : ""}
      ` : `<p class="muted">Dia de folga. Ligue "Dia de treino" para montar.</p>`}
    </section>
    <section class="card">
      <h2>Modelos prontos</h2>
      <p class="muted">Troca a semana inteira (dá para editar depois).</p>
      <div class="presets">
        <button class="btn" data-program="start">🔥 Perder barriga em casa (4 semanas)</button>
        <button class="btn ghost" data-preset="abc">ABC (3 dias)</button>
        <button class="btn ghost" data-preset="casa">Em casa, sem aparelho</button>
        <button class="btn ghost" data-preset="calis">Calistenia (barra)</button>
      </div>
    </section>`;
}

const PRESETS: Record<string, (DayPlan | null)[]> = {
  abc: [null,
    { name: "A · Peito e ombro", items: [{ ex: "pushup", sets: 4, reps: 12, rest: 60 }, { ex: "press", sets: 4, reps: 10, rest: 60 }, { ex: "lateral", sets: 3, reps: 12, rest: 45 }] },
    null,
    { name: "B · Costas e bíceps", items: [{ ex: "pullup", sets: 4, reps: 6, rest: 90 }, { ex: "curl", sets: 4, reps: 10, rest: 60 }] },
    null,
    { name: "C · Pernas", items: [{ ex: "squat", sets: 4, reps: 12, rest: 60 }, { ex: "lunge", sets: 3, reps: 10, rest: 60 }, { ex: "bridge", sets: 3, reps: 15, rest: 45 }, { ex: "plank", sets: 3, reps: 40, rest: 30 }] },
    null],
  casa: [null,
    { name: "Corpo todo", items: [{ ex: "jack", sets: 2, reps: 30, rest: 30 }, { ex: "squat", sets: 3, reps: 15, rest: 45 }, { ex: "pushup", sets: 3, reps: 10, rest: 45 }, { ex: "plank", sets: 3, reps: 30, rest: 30 }] },
    null,
    { name: "Pernas e glúteo", items: [{ ex: "squat", sets: 4, reps: 15, rest: 45 }, { ex: "lunge", sets: 3, reps: 12, rest: 45 }, { ex: "bridge", sets: 4, reps: 15, rest: 30 }] },
    null,
    { name: "Superiores e abdômen", items: [{ ex: "pushup", sets: 4, reps: 12, rest: 45 }, { ex: "plank", sets: 3, reps: 45, rest: 30 }, { ex: "jack", sets: 3, reps: 40, rest: 30 }] },
    null],
  calis: [null,
    { name: "Puxar", items: [{ ex: "pullup", sets: 5, reps: 5, rest: 120 }, { ex: "plank", sets: 3, reps: 45, rest: 45 }] },
    { name: "Empurrar", items: [{ ex: "pushup", sets: 5, reps: 15, rest: 60 }, { ex: "press", sets: 3, reps: 12, rest: 60 }] },
    null,
    { name: "Pernas", items: [{ ex: "squat", sets: 5, reps: 20, rest: 60 }, { ex: "lunge", sets: 3, reps: 12, rest: 60 }] },
    { name: "Barra e flexão", items: [{ ex: "pullup", sets: 4, reps: 6, rest: 90 }, { ex: "pushup", sets: 4, reps: 12, rest: 60 }] },
    null],
};

// ---------------- Agenda (calendário com check-in) ----------------
function agenda() {
  const plan = store.plan();
  const hist = store.history();
  const byDay = new Map<string, Session[]>();
  for (const s of hist) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  const y = agendaMonth.getFullYear(), m = agendaMonth.getMonth();
  const first = new Date(y, m, 1);
  const pad = first.getDay();
  const n = new Date(y, m + 1, 0).getDate();
  const t = today();
  let done = 0, missed = 0;
  const cells: string[] = [];
  for (let i = 0; i < pad; i++) cells.push(`<span></span>`);
  for (let d = 1; d <= n; d++) {
    const date = new Date(y, m, d);
    const key = today(date);
    const has = byDay.has(key);
    const planned = !!plan[date.getDay()];
    const past = key < t;
    let cls = "";
    if (has) { cls = "done"; done++; } else if (planned && past) { cls = "miss"; missed++; } else if (planned) cls = "plan";
    cells.push(`<button data-sel="${key}" class="cal-d ${cls} ${key === t ? "now" : ""} ${key === selDay ? "sel" : ""}">${d}${has ? "<i>✓</i>" : ""}</button>`);
  }
  const sel = byDay.get(selDay) ?? [];
  const selDate = parseDay(selDay);
  const selPlan = plan[selDate.getDay()];
  return `
    <h1 class="title">Agenda</h1>
    <section class="card">
      <div class="row between cal-head">
        <button class="ic" data-month="-1">‹</button>
        <b>${first.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</b>
        <button class="ic" data-month="1">›</button>
      </div>
      <div class="cal">${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span class="cal-w">${x}</span>`).join("")}${cells.join("")}</div>
      <div class="legend"><span><i class="lg done"></i>feito (${done})</span><span><i class="lg plan"></i>marcado</span><span><i class="lg miss"></i>faltou (${missed})</span></div>
    </section>
    <section class="card">
      <h2>${selDate.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</h2>
      ${sel.length ? sel.map((s) => `
        <div class="sess">
          <div class="row between"><b>✅ ${esc(s.name)}</b><span class="tag">${formScore(s)}% forma</span></div>
          <small class="muted">${new Date(s.started).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${Math.max(1, Math.round((s.ended - s.started) / 60000))} min · ${totalReps(s)} repetições</small>
          <ul class="mini-list">${s.exercises.map((e) => `<li>${EXERCISES[e.ex].emoji} ${EXERCISES[e.ex].name}: ${e.sets.map((x) => (EXERCISES[e.ex].timed ? `${x.secs}s` : `${x.reps}`)).join(" · ")}${e.kg ? ` (${e.kg} kg)` : ""}</li>`).join("")}</ul>
          <button class="link" data-del="${s.id}">Apagar registro</button>
        </div>`).join("")
      : `<p class="muted">${selPlan ? `Treino marcado: <b>${esc(selPlan.name)}</b>.` : "Dia de folga."} Nada registrado.</p>`}
      ${selDay <= t ? `<button class="btn ghost" data-checkin>✓ Fazer check-in (treinei sem o app)</button>` : ""}
      ${selDay === t && selPlan ? `<button class="btn" data-go="today">▶ Começar o treino de hoje</button>` : ""}
    </section>`;
}

// ---------------- Metas ----------------
function metas() {
  const g = store.goals();
  const hist = store.history();
  const prefs = store.prefs();
  const ws = weekStart();
  const weekDone = new Set(hist.filter((s) => parseDay(s.date) >= ws).map((s) => s.date)).size;
  const now = new Date();
  const monthReps = hist.filter((s) => parseDay(s.date).getMonth() === now.getMonth() && parseDay(s.date).getFullYear() === now.getFullYear()).reduce((a, s) => a + totalReps(s), 0);
  const rec = records(hist);
  const w = store.weights();
  const lastW = w[w.length - 1];
  const pct = (a: number, b: number) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
  const avgForm = hist.length ? Math.round(hist.slice(0, 10).reduce((a, s) => a + formScore(s), 0) / Math.min(10, hist.length)) : 0;
  return `
    <h1 class="title">Metas</h1>
    <section class="card">
      <h2>Esta semana</h2>
      <div class="bar"><i style="width:${pct(weekDone, g.perWeek)}%"></i></div>
      <p><b>${weekDone}</b> de <b>${g.perWeek}</b> treinos ${weekDone >= g.perWeek ? "· 🏆 meta batida!" : ""}</p>
      <h2>Repetições no mês</h2>
      <div class="bar"><i style="width:${pct(monthReps, g.monthlyReps)}%"></i></div>
      <p><b>${monthReps}</b> de <b>${g.monthlyReps}</b></p>
      <p class="muted">Forma certa nos últimos treinos: <b>${avgForm}%</b></p>
      <div class="nums">
        <label>Treinos por semana<input type="number" min="1" max="14" id="g-week" value="${g.perWeek}" inputmode="numeric"></label>
        <label>Repetições no mês<input type="number" min="10" max="100000" step="10" id="g-reps" value="${g.monthlyReps}" inputmode="numeric"></label>
      </div>
    </section>
    <section class="card">
      <h2>📏 Cintura (barriga)</h2>
      <p class="muted">Meça 1 vez por semana, de manhã, na altura do umbigo, sem apertar a fita.</p>
      ${(() => { const wa = store.waists(); const a = wa[0], b = wa[wa.length - 1]; return b ? `<p>Atual: <b>${b.cm} cm</b>${a && wa.length > 1 ? ` · começou com ${a.cm} cm (${a.cm - b.cm >= 0 ? "−" : "+"}${Math.abs(+(a.cm - b.cm).toFixed(1))} cm)` : ""}${g.targetWaist ? ` · meta <b>${g.targetWaist} cm</b>` : ""}</p>` : ""; })()}
      <canvas id="cchart" height="140"></canvas>
      <div class="nums">
        <label>Cintura hoje (cm)<input type="number" step="0.5" min="40" max="200" id="w-cm" inputmode="decimal" placeholder="${store.waists().slice(-1)[0]?.cm ?? "95"}"></label>
        <label>Meta (cm)<input type="number" step="0.5" min="40" max="200" id="g-cm" value="${g.targetWaist ?? ""}" inputmode="decimal"></label>
      </div>
      <button class="btn ghost" data-waist>Salvar cintura</button>
    </section>
    <section class="card">
      <h2>Peso</h2>
      ${lastW ? `<p>Atual: <b>${lastW.kg} kg</b>${g.targetKg ? ` · meta <b>${g.targetKg} kg</b> · faltam <b>${Math.abs(+(lastW.kg - g.targetKg).toFixed(1))} kg</b>` : ""}</p>` : `<p class="muted">Anote seu peso para acompanhar.</p>`}
      <canvas id="wchart" height="140"></canvas>
      <div class="nums">
        <label>Peso de hoje (kg)<input type="number" step="0.1" min="20" max="400" id="w-kg" inputmode="decimal" placeholder="${lastW?.kg ?? "75"}"></label>
        <label>Meta (kg)<input type="number" step="0.1" min="20" max="400" id="g-kg" value="${g.targetKg ?? ""}" inputmode="decimal"></label>
      </div>
      <button class="btn ghost" data-weight>Salvar peso</button>
    </section>
    <section class="card">
      <h2>🏅 Recordes (numa série)</h2>
      ${Object.keys(rec).length ? `<ul class="mini-list">${(Object.entries(rec) as [ExId, number][]).map(([k, v]) => `<li>${EXERCISES[k].emoji} ${EXERCISES[k].name}: <b>${v}${EXERCISES[k].timed ? " s" : " perfeitas"}</b></li>`).join("")}</ul>` : `<p class="muted">Faça o primeiro treino para ver os recordes.</p>`}
    </section>
    <section class="card">
      <h2>⚙️ Ajustes</h2>
      <label class="field">Seu nome<input id="p-name" value="${esc(prefs.name)}" placeholder="Como o ${TONHAO} te chama"></label>
      <label class="switch"><input type="checkbox" id="p-voice" ${prefs.voice ? "checked" : ""}><span>Personal falando no fone</span></label>
      <label class="switch"><input type="checkbox" id="p-record" ${prefs.record ? "checked" : ""}><span>Gravar o treino com o esqueleto</span></label>
      <label class="switch"><input type="checkbox" id="p-strict" ${prefs.strictPullup ? "checked" : ""}><span>Barra rigorosa (queixo inteiro acima da barra)</span></label>
      <label class="switch"><input type="checkbox" id="p-laugh" ${prefs.laugh ? "checked" : ""}><span>${TONHAO} dá risada e zera a série se errar 3 seguidas 😂</span></label>
      <label class="switch"><input type="checkbox" id="p-robot" ${prefs.robot ? "checked" : ""}><span>${TONHAO} no canto da tela reagindo ao treino (entra na gravação) 🔩</span></label>
      <label class="field">Contagem antes de começar (s)<input type="number" id="p-count" min="3" max="30" value="${prefs.countdown}" inputmode="numeric"></label>
      <button class="btn ghost" data-prefs>Salvar ajustes</button>
    </section>`;
}

function drawWeight() {
  drawLine("wchart", store.weights().slice(-30).map((x) => ({ date: x.date, v: x.kg })), store.goals().targetKg, "kg");
  drawLine("cchart", store.waists().slice(-30).map((x) => ({ date: x.date, v: x.cm })), store.goals().targetWaist, "cm");
}

function drawLine(id: string, pts: { date: string; v: number }[], tgt: number | undefined, unit: string) {
  const c = document.getElementById(id) as HTMLCanvasElement | null;
  const w = pts.map((p) => ({ kg: p.v }));
  if (!c) return;
  if (w.length < 2) { c.style.display = "none"; return; }
  const W = (c.width = c.clientWidth * 2), H = (c.height = 280);
  const g = c.getContext("2d")!;
  const vals = w.map((x) => x.kg).concat(tgt ? [tgt] : []);
  const lo = Math.min(...vals) - 1, hi = Math.max(...vals) + 1;
  const X = (i: number) => 30 + (i / (w.length - 1)) * (W - 60);
  const Y = (v: number) => 20 + (1 - (v - lo) / (hi - lo)) * (H - 50);
  if (tgt) { g.strokeStyle = "rgba(212,255,63,.6)"; g.setLineDash([10, 8]); g.lineWidth = 3; g.beginPath(); g.moveTo(20, Y(tgt)); g.lineTo(W - 20, Y(tgt)); g.stroke(); g.setLineDash([]); }
  g.strokeStyle = "#3dff8a"; g.lineWidth = 5; g.beginPath();
  w.forEach((x, i) => (i ? g.lineTo(X(i), Y(x.kg)) : g.moveTo(X(i), Y(x.kg)))); g.stroke();
  g.fillStyle = "#fff"; g.font = "600 22px system-ui";
  w.forEach((x, i) => { g.beginPath(); g.arc(X(i), Y(x.kg), 6, 0, 7); g.fill(); });
  g.fillText(`${w[0].kg}`, X(0) - 10, H - 4);
  g.textAlign = "right"; g.fillText(`${w[w.length - 1].kg} ${unit}`, W - 20, H - 4);
}

// ---------------- Vídeos ----------------
function videos() {
  return `
    <h1 class="title">Vídeos dos treinos</h1>
    <p class="muted">Cada treino gravado sai com o esqueleto, o contador e as correções na tela. Ficam só neste celular.</p>
    <div id="vids"><p class="muted">Carregando…</p></div>`;
}

async function loadVideos() {
  const box = document.getElementById("vids");
  if (!box) return;
  let list: Awaited<ReturnType<typeof recordings.all>> = [];
  try { list = await recordings.all(); } catch { /* sem IndexedDB */ }
  if (!list.length) { box.innerHTML = `<p class="muted">Nenhum vídeo ainda. Ligue "Gravar o treino" em Metas → Ajustes (já vem ligado) e treine.</p>`; return; }
  box.innerHTML = list.map((r) => `
    <div class="card vid">
      <video src="${URL.createObjectURL(r.blob)}" controls playsinline preload="metadata"></video>
      <div class="row between"><b>${esc(r.title)}</b><small class="muted">${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, "0")} · ${(r.blob.size / 1e6).toFixed(1)} MB</small></div>
      <div class="row"><button class="btn" data-share="${r.id}">📤 Salvar / compartilhar</button><button class="btn ghost" data-vdel="${r.id}">🗑</button></div>
    </div>`).join("");
  box.querySelectorAll<HTMLButtonElement>("[data-share]").forEach((b) => b.addEventListener("click", () => {
    const r = list.find((x) => x.id === b.dataset.share)!;
    shareVideo(r.blob, r.title.split(" · ")[0]);
  }));
  box.querySelectorAll<HTMLButtonElement>("[data-vdel]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("Apagar este vídeo?")) return;
    await recordings.del(b.dataset.vdel!);
    loadVideos();
  }));
}

// ---------------- eventos ----------------
function go(name: string, items: PlanItem[]) {
  startWorkout({ name, items, onClose: render });
}

app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("button, [data-sel], [data-stud]");
  if (!el) return;
  const d = el.dataset;
  if (d.tab) { goTab(d.tab as Tab); return; }
  if (socialClick(el)) return;
  if (d.program === "start") {
    if (store.history().length && !confirm("Começar o programa? Ele troca o treino da sua semana.")) return;
    startProgram(today());
    render();
    return;
  }
  if (d.program === "stop") { if (confirm("Sair do programa? Seu treino atual fica como está.")) { stopProgram(); render(); } return; }
  if (d.waist !== undefined) {
    const cm = +(document.getElementById("w-cm") as HTMLInputElement).value;
    const tgt = +(document.getElementById("g-cm") as HTMLInputElement).value;
    if (cm) store.addWaist({ date: today(), cm });
    store.setGoals({ ...store.goals(), targetWaist: tgt || undefined });
    render();
    return;
  }
  if (d.quick) {
    const e = EXERCISES[d.quick];
    go(e.name, [{ ex: e.id, sets: e.timed ? 1 : 3, reps: e.timed ? 600 : 12, rest: 60 }]);
    return;
  }
  if (d.go) {
    const plan = store.plan();
    if (d.go === "today") { const day = plan[new Date().getDay()]; if (day?.items.length) go(day.name, day.items); }
    else if (d.go.startsWith("day:")) { const day = plan[+d.go.slice(4)]; if (day?.items.length) go(day.name, day.items); }
    else if (d.go === "free") {
      const ex = (document.getElementById("f-ex") as HTMLSelectElement).value as ExId;
      const num = (id: string, def: number) => Math.max(1, +(document.getElementById(id) as HTMLInputElement).value || def);
      go(EXERCISES[ex].name, [{ ex, sets: num("f-sets", 3), reps: num("f-reps", 10), rest: Math.max(0, +(document.getElementById("f-rest") as HTMLInputElement).value || 0) }]);
    }
    return;
  }
  // treinos
  const plan = getPlan();
  if (d.day) { editDay = +d.day; render(); return; }
  if (d.add !== undefined) {
    const ex = (document.getElementById("add-ex") as HTMLSelectElement).value as ExId;
    plan[editDay]!.items.push({ ex, sets: EXERCISES[ex].timed && EXERCISES[ex].lib ? 1 : 3, reps: EXERCISES[ex].timed ? (EXERCISES[ex].lib ? 600 : 30) : 10, rest: 60 });
    setPlan(plan); render(); return;
  }
  if (d.rm) { plan[editDay]!.items.splice(+d.rm, 1); setPlan(plan); render(); return; }
  if (d.mv) {
    const [i, dir] = d.mv.split(":").map(Number);
    const items = plan[editDay]!.items;
    const j = i + dir;
    if (j >= 0 && j < items.length) { [items[i], items[j]] = [items[j], items[i]]; setPlan(plan); render(); }
    return;
  }
  if (d.preset) { if (confirm("Trocar a semana inteira por este modelo?")) { setPlan(structuredClone(PRESETS[d.preset])); render(); } return; }
  // agenda
  if (d.month) { agendaMonth = new Date(agendaMonth.getFullYear(), agendaMonth.getMonth() + +d.month, 1); render(); return; }
  if (d.sel) { selDay = d.sel; render(); return; }
  if (d.checkin !== undefined) {
    const p = plan[parseDay(selDay).getDay()];
    const name = prompt("Qual treino você fez?", p?.name ?? "Treino") ?? "";
    if (!name) return;
    const at = parseDay(selDay).getTime() + 12 * 3600e3;
    const ses = { id: uid(), date: selDay, started: at, ended: at + 45 * 60e3, name, exercises: [] };
    store.addSession(ses);
    saveWorkout(ses);
    render(); return;
  }
  if (d.del) { if (confirm("Apagar este registro?")) { store.removeSession(d.del); deleteWorkout(d.del); render(); } return; }
  // metas
  if (d.weight !== undefined) {
    const kg = +(document.getElementById("w-kg") as HTMLInputElement).value;
    const tgt = +(document.getElementById("g-kg") as HTMLInputElement).value;
    if (kg) store.addWeight({ date: today(), kg });
    store.setGoals({ ...store.goals(), targetKg: tgt || undefined });
    render(); return;
  }
  if (d.prefs !== undefined) {
    const v = (id: string) => document.getElementById(id) as HTMLInputElement;
    store.setPrefs({ name: v("p-name").value.trim(), voice: v("p-voice").checked, record: v("p-record").checked, strictPullup: v("p-strict").checked, countdown: Math.max(3, +v("p-count").value || 5), laugh: v("p-laugh").checked, robot: v("p-robot").checked });
    el.textContent = "✓ Salvo";
    return;
  }
});

app.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  const plan = getPlan();
  if (t.id === "d-on") {
    plan[editDay] = t.checked ? { name: "Treino", items: [] } : null;
    setPlan(plan); render(); return;
  }
  if (t.id === "d-name" && plan[editDay]) { plan[editDay]!.name = t.value.trim() || "Treino"; setPlan(plan); return; }
  if (t.dataset.f && plan[editDay]) {
    const [i, k] = t.dataset.f.split(":");
    const it = plan[editDay]!.items[+i] as unknown as Record<string, number | undefined>;
    it[k] = t.value === "" ? (k === "kg" ? undefined : 1) : +t.value;
    setPlan(plan); return;
  }
  if (t.id === "f-ex") {
    const timed = EXERCISES[t.value as ExId].timed;
    document.getElementById("f-unit")!.textContent = timed ? "Segundos" : "Repetições";
    (document.getElementById("f-reps") as HTMLInputElement).value = timed ? (EXERCISES[t.value].lib ? "300" : "30") : "10";
  }
  if (t.id === "g-week" || t.id === "g-reps") {
    store.setGoals({ ...store.goals(), perWeek: +(document.getElementById("g-week") as HTMLInputElement).value || 4, monthlyReps: +(document.getElementById("g-reps") as HTMLInputElement).value || 1500 });
    render();
  }
});

render();

// Parafuso animado nos cartões dos exercícios
let lastAnim = 0;
function animate() {
  requestAnimationFrame(animate);
  // ~20 quadros/s nos cartões: o Tonhão 3D é desenhado um por um e não precisa de mais no celular
  if (performance.now() - lastAnim < 48) return;
  lastAnim = performance.now();
  const t = performance.now() / 1000;
  document.querySelectorAll<HTMLCanvasElement>("canvas.tz").forEach((c) => {
    const r = c.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const px = Math.round(r.width * Math.min(2, devicePixelRatio || 1));
    if (c.width !== px) { c.width = px; c.height = px; }
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, px, px);
    drawTonhao(g, c.dataset.ex as ExId, { time: t + (c.dataset.ex!.length % 3) * 0.3, x: 0, y: 0, size: px });
  });
}
requestAnimationFrame(animate);
