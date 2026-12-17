import { useCallback, useEffect, useRef, useState } from "react";
import { api, distM } from "./lib";
import type { Ponto } from "./types";

/**
 * GPS do celular do passeador: navigator.geolocation.watchPosition → filtra ruído → fila no aparelho → lotes para o
 * servidor a cada 4 s (se a internet cair, a fila fica guardada e sobe depois). Mantém a tela acesa (Wake Lock).
 */
export type EstadoGPS = "parado" | "procurando" | "ok" | "fraco" | "negado" | "indisponivel";

const fila = {
  ler: (id: string): Ponto[] => { try { return JSON.parse(localStorage.getItem(`pc_fila_${id}`) ?? "[]"); } catch { return []; } },
  gravar: (id: string, p: Ponto[]) => { try { p.length ? localStorage.setItem(`pc_fila_${id}`, JSON.stringify(p)) : localStorage.removeItem(`pc_fila_${id}`); } catch { /* cheio */ } },
};

export function useRastreio(passeioId: string | null) {
  const [pontos, setPontos] = useState<Ponto[]>([]);
  const [estado, setEstado] = useState<EstadoGPS>("parado");
  const [precisao, setPrecisao] = useState<number | null>(null);
  const [pendentes, setPendentes] = useState(0);
  const watch = useRef<number | null>(null);
  const lock = useRef<WakeLockSentinel | null>(null);
  const ultimo = useRef<Ponto | null>(null);
  const enviando = useRef(false);

  const enviar = useCallback(async () => {
    if (!passeioId || enviando.current) return;
    const lote = fila.ler(passeioId);
    if (!lote.length) return setPendentes(0);
    enviando.current = true;
    try {
      await api("points", { passeio_id: passeioId, pontos: lote.slice(0, 400) });
      fila.gravar(passeioId, fila.ler(passeioId).slice(Math.min(lote.length, 400)));
    } catch { /* fica na fila */ } finally {
      enviando.current = false;
      setPendentes(fila.ler(passeioId).length);
    }
  }, [passeioId]);

  const pedirTelaAcesa = useCallback(async () => {
    try {
      if ("wakeLock" in navigator && !lock.current) {
        lock.current = await navigator.wakeLock.request("screen");
        lock.current.addEventListener("release", () => { lock.current = null; });
      }
    } catch { /* sem suporte ou bateria fraca */ }
  }, []);

  const parar = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    lock.current?.release().catch(() => {});
    lock.current = null;
    setEstado("parado");
  }, []);

  const iniciar = useCallback(() => {
    if (!passeioId) return;
    if (!("geolocation" in navigator)) return setEstado("indisponivel");
    if (watch.current != null) return;
    setEstado("procurando");
    pedirTelaAcesa();
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setPrecisao(accuracy);
        const p: Ponto = { latitude, longitude, ts: pos.timestamp || Date.now(), precisao: Math.round(accuracy) };
        const ult = ultimo.current;
        // aceita o 1º ponto com até 80 m; depois só com até 35 m e se andou 4 m (ou a cada 20 s parado)
        if (!ult ? accuracy > 80 : accuracy > 35) return setEstado("fraco");
        setEstado("ok");
        if (ult && distM(ult, p) < 4 && p.ts - ult.ts < 20000) return;
        if (ult && distM(ult, p) / Math.max(1, (p.ts - ult.ts) / 1000) > 12) return; // salto impossível a pé
        ultimo.current = p;
        setPontos((x) => [...x, p]);
        fila.gravar(passeioId, [...fila.ler(passeioId), p]);
        setPendentes(fila.ler(passeioId).length);
      },
      (err) => setEstado(err.code === err.PERMISSION_DENIED ? "negado" : "fraco"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }, [passeioId, pedirTelaAcesa]);

  // pontos já salvos no servidor (ao reabrir o painel no meio do passeio)
  const carregarPontos = useCallback((p: Ponto[]) => {
    const local = passeioId ? fila.ler(passeioId) : [];
    const todos = [...p, ...local].sort((a, b) => a.ts - b.ts);
    setPontos(todos);
    ultimo.current = todos[todos.length - 1] ?? null;
    setPendentes(local.length);
  }, [passeioId]);

  useEffect(() => {
    if (!passeioId) return;
    const t = setInterval(enviar, 4000);
    const volta = () => { if (!document.hidden && watch.current != null) pedirTelaAcesa(); };
    document.addEventListener("visibilitychange", volta);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", volta); };
  }, [passeioId, enviar, pedirTelaAcesa]);

  useEffect(() => () => parar(), [passeioId, parar]);
  useEffect(() => { setPontos([]); ultimo.current = null; }, [passeioId]);

  return { pontos, estado, precisao, pendentes, iniciar, parar, enviar, carregarPontos };
}
