import { useEffect, useState } from "react";
import Acompanhar from "./Acompanhar";
import Demo from "./Demo";
import Painel from "./Painel";
import Tutor from "./Tutor";

// Rotas: /passeios (tutor) · /passeios?t=<token> (acompanhar ao vivo) · /passeios?painel (passeador)
const lerRota = () => {
  const q = new URLSearchParams(location.search);
  if (q.get("t")) return { tela: "acompanhar" as const, token: q.get("t")! };
  if (q.has("painel")) return { tela: "painel" as const, token: "" };
  if (q.has("demo")) return { tela: "demo" as const, token: "" };
  return { tela: "tutor" as const, token: "" };
};

export default function App() {
  const [rota, setRota] = useState(lerRota);
  useEffect(() => {
    const f = () => setRota(lerRota());
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  const ir = (url: string) => {
    history.pushState({ pc: 1 }, "", url);
    setRota(lerRota());
    scrollTo({ top: 0 });
  };
  if (rota.tela === "painel") return <Painel />;
  if (rota.tela === "demo") return <Demo />;
  if (rota.tela === "acompanhar")
    return <Acompanhar key={rota.token} token={rota.token} voltar={() => (history.state?.pc ? history.back() : ir("/passeios"))} />;
  return <Tutor abrir={(t) => ir(`/passeios?t=${t}`)} />;
}
