import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { CREDITO, ESTILO_DESENHO } from "./estiloMapa";
import MapaLeaflet from "./MapaLeaflet";
import type { Midia, Ponto, StatusPasseio } from "./types";

const BRASILIA: [number, number] = [-47.8828, -15.7939];

// cachorrinho de desenho visto de lado (pernas e rabo animados pelo CSS .pc-cao)
const CAO_SVG = `
<svg viewBox="0 0 64 52" width="58" height="47" aria-hidden="true">
  <ellipse cx="32" cy="49" rx="20" ry="3" fill="rgba(60,40,20,.22)"/>
  <g class="pc-rabo"><path d="M12 24 C4 18 4 10 9 7" fill="none" stroke="#6B4F35" stroke-width="7" stroke-linecap="round"/><path d="M12 24 C4 18 4 10 9 7" fill="none" stroke="#F4B942" stroke-width="4" stroke-linecap="round"/></g>
  <g stroke="#6B4F35" stroke-width="2.2" stroke-linejoin="round">
    <rect class="pc-pata pc-p1" x="14" y="30" width="7" height="16" rx="3.5" fill="#E0A32C"/>
    <rect class="pc-pata pc-p2" x="21" y="31" width="7" height="15" rx="3.5" fill="#F4B942"/>
    <rect class="pc-pata pc-p3" x="36" y="30" width="7" height="16" rx="3.5" fill="#E0A32C"/>
    <rect class="pc-pata pc-p4" x="43" y="31" width="7" height="15" rx="3.5" fill="#F4B942"/>
    <ellipse cx="31" cy="27" rx="21" ry="11" fill="#F4B942"/>
    <path d="M24 32 Q31 37 40 32" fill="#FFF1D6" stroke="none"/>
    <g class="pc-cabeca">
      <circle cx="50" cy="16" r="11" fill="#F4B942"/>
      <ellipse cx="57" cy="20" rx="7" ry="5" fill="#FFF1D6"/>
      <path d="M41 9 C37 2 43 -1 47 6 Z" fill="#C98F12"/>
      <path d="M43 10 C36 15 37 24 42 24 C45 20 46 14 43 10 Z" fill="#C98F12"/>
    </g>
  </g>
  <g class="pc-cabeca">
    <circle cx="62" cy="18" r="2.6" fill="#1E2B2F"/>
    <circle cx="52" cy="13" r="2" fill="#1E2B2F"/><circle cx="52.6" cy="12.3" r=".7" fill="#fff"/>
    <path d="M55 23 Q58 25 61 23" fill="none" stroke="#1E2B2F" stroke-width="1.4" stroke-linecap="round"/>
  </g>
  <path d="M40 22 Q46 27 51 25" fill="none" stroke="#16697A" stroke-width="3.5" stroke-linecap="round"/>
</svg>`;

const BALAO: Partial<Record<StatusPasseio, string>> = { pausa_agua: "Bebendo água", pausa: "Pausa" };

function temWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Patinha desenhada num canvas para repetir ao longo do trajeto */
function imagemPata() {
  const s = 40, c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0D4550";
  const el = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  const k = s / 24;
  el(6 * k, 9 * k, 2.2 * k, 2.8 * k); el(10 * k, 5.5 * k, 2.2 * k, 2.8 * k); el(14.5 * k, 5.5 * k, 2.2 * k, 2.8 * k); el(18.4 * k, 9 * k, 2.2 * k, 2.8 * k);
  el(12 * k, 16.3 * k, 5.6 * k, 4.4 * k);
  return g.getImageData(0, 0, s, s);
}

function linha(pontos: Ponto[]): GeoJSON.Feature<GeoJSON.LineString> {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pontos.map((p) => [p.longitude, p.latitude]) } };
}

/** Ponto do trajeto mais próximo da hora em que a foto foi enviada */
function ondeFoi(pontos: Ponto[], quando: string): [number, number] | null {
  if (!pontos.length) return null;
  const t = new Date(quando).getTime();
  let melhor = pontos[0];
  for (const p of pontos) if (Math.abs(p.ts - t) < Math.abs(melhor.ts - t)) melhor = p;
  return [melhor.longitude, melhor.latitude];
}

interface Props {
  pontos: Ponto[];
  aoVivo: boolean;
  className?: string;
  seguir?: boolean;
  status?: StatusPasseio;
  midias?: Midia[];
}

/**
 * Mapa do passeio em estilo desenho (MapLibre + OpenFreeMap). Sem WebGL ou se o mapa não carregar,
 * volta para o mapa comum (Leaflet + OpenStreetMap).
 */
export default function Mapa(props: Props) {
  const [falhou, setFalhou] = useState(() => !temWebGL());
  if (falhou) return <MapaLeaflet pontos={props.pontos} aoVivo={props.aoVivo} className={props.className} seguir={props.seguir} />;
  return <MapaDesenho {...props} onFalha={() => setFalhou(true)} />;
}

function MapaDesenho({ pontos, aoVivo, className = "", seguir = true, status, midias = [], onFalha }: Props & { onFalha: () => void }) {
  const div = useRef<HTMLDivElement>(null);
  const ref = useRef<{ map: maplibregl.Map; cao: maplibregl.Marker; caoEl: HTMLDivElement; inicio: maplibregl.Marker; fim: maplibregl.Marker; pronto: boolean; enquadrou: boolean; pos: [number, number] | null; anim: number } | null>(null);
  const fotos = useRef(new Map<string, maplibregl.Marker>());
  const [pronto, setPronto] = useState(false);
  const [aberta, setAberta] = useState<Midia | null>(null);

  useEffect(() => {
    if (!div.current) return;
    const map = new maplibregl.Map({
      container: div.current, style: ESTILO_DESENHO, center: BRASILIA, zoom: 13,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, maxPitch: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: CREDITO }), "bottom-left");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    const caoEl = document.createElement("div");
    caoEl.className = "pc-cao";
    caoEl.innerHTML = `<div class="pc-balao" hidden></div><div class="pc-cao-corpo">${CAO_SVG}</div>`;
    const cao = new maplibregl.Marker({ element: caoEl, anchor: "bottom" });
    const ini = document.createElement("div");
    ini.className = "pc-marco pc-marco-ini";
    ini.innerHTML = `<span>Início</span>`;
    const fimEl = document.createElement("div");
    fimEl.className = "pc-marco pc-marco-fim";
    fimEl.innerHTML = `<span>Fim</span>`;
    const inicio = new maplibregl.Marker({ element: ini, anchor: "bottom" });
    const fim = new maplibregl.Marker({ element: fimEl, anchor: "bottom" });
    ref.current = { map, cao, caoEl, inicio, fim, pronto: false, enquadrou: false, pos: null, anim: 0 };

    let carregou = false;
    const desiste = setTimeout(() => { if (!carregou) onFalha(); }, 12000);
    map.on("error", () => { if (!carregou) { clearTimeout(desiste); onFalha(); } });
    map.on("load", () => {
      carregou = true;
      clearTimeout(desiste);
      map.addImage("pata", imagemPata(), { pixelRatio: 2 });
      map.addSource("rota", { type: "geojson", data: linha([]) });
      map.addLayer({ id: "rota-contorno", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#FFFFFF", "line-width": 12 } });
      map.addLayer({ id: "rota", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#F4B942", "line-width": 7 } });
      map.addLayer({ id: "rota-patas", type: "symbol", source: "rota", layout: { "symbol-placement": "line", "symbol-spacing": 34, "icon-image": "pata", "icon-size": 0.55, "icon-rotate": 90, "icon-rotation-alignment": "map", "icon-allow-overlap": true } });
      ref.current!.pronto = true;
      setPronto(true);
    });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(div.current);
    const marcadores = fotos.current;
    return () => {
      clearTimeout(desiste);
      ro.disconnect();
      cancelAnimationFrame(ref.current?.anim ?? 0);
      marcadores.forEach((m) => m.remove());
      marcadores.clear();
      map.remove();
      ref.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // trajeto, cachorrinho e marcos
  useEffect(() => {
    const m = ref.current;
    if (!m || !pronto) return;
    (m.map.getSource("rota") as GeoJSONSource | undefined)?.setData(linha(pontos));
    if (!pontos.length) {
      m.cao.remove(); m.inicio.remove(); m.fim.remove();
      return;
    }
    const primeiro: [number, number] = [pontos[0].longitude, pontos[0].latitude];
    const ultimo: [number, number] = [pontos[pontos.length - 1].longitude, pontos[pontos.length - 1].latitude];
    m.inicio.setLngLat(primeiro).addTo(m.map);
    if (aoVivo) {
      m.fim.remove();
      // anda até o ponto novo em 1 s (em vez de pular), virando para o lado em que está indo
      const de = m.pos ?? ultimo;
      if (ultimo[0] !== de[0]) m.caoEl.classList.toggle("pc-esquerda", ultimo[0] < de[0]);
      m.caoEl.classList.add("pc-andando");
      cancelAnimationFrame(m.anim);
      const t0 = performance.now();
      const passo = (agora: number) => {
        const k = Math.min(1, (agora - t0) / 1000);
        const p: [number, number] = [de[0] + (ultimo[0] - de[0]) * k, de[1] + (ultimo[1] - de[1]) * k];
        m.cao.setLngLat(p);
        m.pos = p;
        if (k < 1) m.anim = requestAnimationFrame(passo);
      };
      m.cao.setLngLat(de).addTo(m.map);
      m.anim = requestAnimationFrame(passo);
      if (!m.enquadrou) {
        m.map.jumpTo({ center: ultimo, zoom: 16.5 });
        m.enquadrou = true;
      } else if (seguir) {
        m.map.easeTo({ center: ultimo, duration: 1000 });
      }
    } else {
      m.cao.remove();
      if (pontos.length > 1) m.fim.setLngLat(ultimo).addTo(m.map);
      if (!m.enquadrou) {
        const b = new maplibregl.LngLatBounds(primeiro, primeiro);
        pontos.forEach((p) => b.extend([p.longitude, p.latitude]));
        if (pontos.length > 1) m.map.fitBounds(b, { padding: 50, maxZoom: 17, duration: 0 });
        else m.map.jumpTo({ center: ultimo, zoom: 16.5 });
        m.enquadrou = true;
      }
    }
  }, [pontos, aoVivo, seguir, pronto]);

  // parado ou em pausa: o cachorrinho para de andar e mostra o balão
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const parado = status === "pausa_agua" || status === "pausa" || !aoVivo;
    if (parado) m.caoEl.classList.remove("pc-andando");
    const balao = m.caoEl.querySelector<HTMLDivElement>(".pc-balao")!;
    const txt = status ? BALAO[status] : undefined;
    balao.hidden = !txt;
    balao.textContent = txt ?? "";
    if (aoVivo && !parado) {
      // anda enquanto chegam pontos; 8 s sem ponto novo = parado
      m.caoEl.classList.add("pc-andando");
      const t = setTimeout(() => m.caoEl.classList.remove("pc-andando"), 8000);
      return () => clearTimeout(t);
    }
  }, [status, aoVivo, pontos]);

  // fotos no ponto do mapa onde foram tiradas
  const posFotos = useMemo(
    () => midias.filter((f) => f.tipo === "foto" && f.url).map((f) => ({ f, lngLat: ondeFoi(pontos, f.created_at) })),
    [midias, pontos],
  );
  useEffect(() => {
    const m = ref.current;
    if (!m || !pronto) return;
    const vistos = new Set<string>();
    for (const { f, lngLat } of posFotos) {
      if (!lngLat) continue;
      vistos.add(f.id);
      let mk = fotos.current.get(f.id);
      if (!mk) {
        const el = document.createElement("button");
        el.className = "pc-foto-pin";
        el.setAttribute("aria-label", f.legenda || "Foto do passeio");
        el.style.backgroundImage = `url("${f.url.replace(/"/g, "%22")}")`;
        el.addEventListener("click", (e) => { e.stopPropagation(); setAberta(f); });
        mk = new maplibregl.Marker({ element: el, anchor: "bottom" });
        fotos.current.set(f.id, mk);
      }
      mk.setLngLat(lngLat).addTo(m.map);
    }
    for (const [id, mk] of fotos.current) if (!vistos.has(id)) { mk.remove(); fotos.current.delete(id); }
  }, [posFotos, pronto]);

  return (
    <>
      <div ref={div} className={`pc-mapa isolate z-0 ${className}`} />
      {aberta && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-3" onClick={() => setAberta(null)}>
          <img src={aberta.url} alt={aberta.legenda} className="max-h-[85vh] max-w-full rounded-2xl" />
          <p className="absolute bottom-8 left-0 right-0 text-center font-bold text-white">{aberta.legenda}</p>
        </div>
      )}
    </>
  );
}
