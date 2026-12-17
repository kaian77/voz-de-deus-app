import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Ponto } from "./types";

const BRASILIA: L.LatLngTuple = [-15.7939, -47.8828];

const PIN_CAO = L.divIcon({
  className: "pc-pin",
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  html: `<div style="position:relative;width:44px;height:44px;display:grid;place-items:center">
    <span class="pc-pulse" style="position:absolute;inset:6px;border-radius:999px;background:#F4B942"></span>
    <span style="position:relative;width:34px;height:34px;border-radius:999px;background:#F4B942;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3);display:grid;place-items:center">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="#0D4550"><ellipse cx="6" cy="9" rx="2.2" ry="2.8"/><ellipse cx="10" cy="5.5" rx="2.2" ry="2.8"/><ellipse cx="14.5" cy="5.5" rx="2.2" ry="2.8"/><ellipse cx="18.4" cy="9" rx="2.2" ry="2.8"/><path d="M12 11c-3.2 0-6 3.6-6 6.3 0 1.8 1.4 2.7 3 2.7 1.3 0 2-.7 3-.7s1.7.7 3 .7c1.6 0 3-.9 3-2.7 0-2.7-2.8-6.3-6-6.3z"/></svg>
    </span></div>`,
});
const PIN_INICIO = L.divIcon({
  className: "pc-pin",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  html: `<span style="display:block;width:18px;height:18px;border-radius:999px;background:#4E9A2F;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3)"></span>`,
});
const PIN_FIM = L.divIcon({
  className: "pc-pin",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
  html: `<span style="display:block;width:20px;height:20px;border-radius:5px;background:#16697A;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3)"></span>`,
});

/**
 * Mapa Leaflet/OpenStreetMap com o rastro do passeio.
 * `aoVivo`: pino do cão no último ponto e câmera seguindo. Senão: mostra o trajeto inteiro com início e fim.
 */
export default function MapaLeaflet({ pontos, aoVivo, className = "", seguir = true }: { pontos: Ponto[]; aoVivo: boolean; className?: string; seguir?: boolean }) {
  const div = useRef<HTMLDivElement>(null);
  const ref = useRef<{ map: L.Map; linha: L.Polyline; sombra: L.Polyline; cao: L.Marker; ini: L.Marker; fim: L.Marker; enquadrou: boolean } | null>(null);

  useEffect(() => {
    if (!div.current) return;
    const map = L.map(div.current, { zoomControl: false, attributionControl: true }).setView(BRASILIA, 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    const sombra = L.polyline([], { color: "#0D4550", weight: 9, opacity: 0.25, lineCap: "round", lineJoin: "round" }).addTo(map);
    const linha = L.polyline([], { color: "#16697A", weight: 5, opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(map);
    const cao = L.marker(BRASILIA, { icon: PIN_CAO, zIndexOffset: 1000 });
    const ini = L.marker(BRASILIA, { icon: PIN_INICIO });
    const fim = L.marker(BRASILIA, { icon: PIN_FIM });
    ref.current = { map, linha, sombra, cao, ini, fim, enquadrou: false };
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(div.current);
    return () => {
      ro.disconnect();
      map.remove();
      ref.current = null;
    };
  }, []);

  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const ll = pontos.map((p) => [p.latitude, p.longitude] as L.LatLngTuple);
    m.linha.setLatLngs(ll);
    m.sombra.setLatLngs(ll);
    if (!ll.length) {
      [m.cao, m.ini, m.fim].forEach((x) => x.remove());
      return;
    }
    m.ini.setLatLng(ll[0]).addTo(m.map);
    const ultimo = ll[ll.length - 1];
    if (aoVivo) {
      m.fim.remove();
      m.cao.setLatLng(ultimo).addTo(m.map);
      if (!m.enquadrou) {
        m.map.setView(ultimo, 17);
        m.enquadrou = true;
      } else if (seguir) {
        m.map.panTo(ultimo, { animate: true });
      }
    } else {
      m.cao.remove();
      if (ll.length > 1) m.fim.setLatLng(ultimo).addTo(m.map);
      if (!m.enquadrou) {
        if (ll.length > 1) m.map.fitBounds(L.latLngBounds(ll), { padding: [28, 28], maxZoom: 17 });
        else m.map.setView(ultimo, 17);
        m.enquadrou = true;
      }
    }
  }, [pontos, aoVivo, seguir]);

  return <div ref={div} className={`isolate z-0 ${className}`} />;
}
