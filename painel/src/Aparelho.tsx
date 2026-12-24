import { useEffect, useState } from "react";
import { desligarPush, estadoPush, ligarPush, useInstalar, type EstadoPush } from "./pwa";

// Parte do menu da conta que cuida deste aparelho: instalar o Radar como aplicativo e ligar as notificações.
export function Aparelho({ aoErro }: { aoErro: (msg: string) => void }) {
  const app = useInstalar();
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { void estadoPush().then(setEstado); }, []);

  async function alternar(liga: boolean) {
    setOcupado(true);
    try {
      if (liga) await ligarPush();
      else await desligarPush();
    } catch (e) {
      aoErro((e as Error).message);
    } finally {
      setEstado(await estadoPush());
      setOcupado(false);
    }
  }

  const ajuda: Record<EstadoPush, string> = {
    indisponivel: "Este navegador não recebe notificações. No Android, use o Chrome; no computador, Chrome, Edge ou Firefox.",
    "instalar-no-iphone": "No iPhone, as notificações só funcionam com o Radar instalado: toque em Compartilhar e em “Adicionar à Tela de Início”, abra o Radar por lá e volte aqui.",
    bloqueado: "As notificações estão bloqueadas para este site. Libere nas configurações do navegador ou do aparelho e abra o menu de novo.",
    "sem-chave": "",
    desligado: "Avisa quando sair notícia das suas cidades, notícia nota 5 ou edital novo, nas gerências em que você está.",
    ligado: "Ligadas neste aparelho. Os avisos saem depois de cada rodada do robô, às 7h e ao meio-dia.",
  };
  const bloqueado = estado === null || estado === "indisponivel" || estado === "instalar-no-iphone" || estado === "bloqueado";

  return (
    <section className="conta-aparelho">
      <h3>Neste aparelho</h3>
      {app.pode && !app.instalado && (
        <button type="button" className="botao-instalar" onClick={() => void app.instalar()}>Instalar o Radar como aplicativo</button>
      )}
      {!app.pode && !app.instalado && app.ios && estado !== "instalar-no-iphone" && (
        <p className="ajuda">Para instalar: toque em Compartilhar e em “Adicionar à Tela de Início”.</p>
      )}
      <label className="interruptor">
        <input type="checkbox" checked={estado === "ligado"} disabled={bloqueado || ocupado} onChange={(e) => void alternar(e.target.checked)} />
        <span className="interruptor-trilho" aria-hidden />
        <span>Notificações no celular</span>
      </label>
      {estado && ajuda[estado] && <p className="ajuda">{ajuda[estado]}</p>}
    </section>
  );
}
