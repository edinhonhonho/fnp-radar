import { useEffect, useState } from "react";
import { emApp, useInstalar } from "./pwa";

const CHAVE = "radar:convite-app";
const ehCelular = () => window.matchMedia("(max-width: 860px)").matches && window.matchMedia("(pointer: coarse)").matches;

let visto = false; // sem armazenamento, vale ao menos até recarregar
function jaViu(): boolean {
  try { return visto || localStorage.getItem(CHAVE) === "visto"; } catch { return visto; }
}
function marcarVisto() {
  visto = true;
  try { localStorage.setItem(CHAVE, "visto"); } catch { /* sem armazenamento */ }
}

// Na primeira visita pelo celular, convida a instalar o Radar como aplicativo. Aparece uma vez só.
export function ConviteApp() {
  const app = useInstalar();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!ehCelular() || emApp() || jaViu()) return;
    // Dá um instante para o navegador oferecer a instalação e para a tela de notícias aparecer antes.
    const t = window.setTimeout(() => { marcarVisto(); setAberto(true); }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [aberto]);

  if (!aberto || app.instalado) return null;

  async function instalar() {
    await app.instalar();
    setAberto(false);
  }

  return (
    <div className="convite-fundo" onClick={() => setAberto(false)}>
      <div className="convite" role="dialog" aria-modal="true" aria-labelledby="convite-titulo" onClick={(e) => e.stopPropagation()}>
        <img src="/marca/radar-icone-192.png" alt="" width={56} height={56} />
        <h2 id="convite-titulo">Instale o Radar no celular</h2>
        <p>Ele abre direto nas notícias, como um aplicativo, e pode avisar quando sair notícia das suas cidades.</p>
        {app.pode ? (
          <div className="convite-acoes">
            <button type="button" className="convite-principal" onClick={() => void instalar()}>Instalar</button>
            <button type="button" className="convite-segundo" onClick={() => setAberto(false)}>Agora não</button>
          </div>
        ) : (
          <>
            <p className="convite-passos">
              {app.ios
                ? "No iPhone: toque em Compartilhar, na barra do Safari, e depois em “Adicionar à Tela de Início”. As notificações só funcionam com o Radar instalado assim."
                : "No menu do navegador (os três pontinhos), toque em “Instalar aplicativo” ou “Adicionar à tela inicial”."}
            </p>
            <div className="convite-acoes">
              <button type="button" className="convite-principal" onClick={() => setAberto(false)}>Entendi</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
