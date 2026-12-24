import { useEffect, useState } from "react";

export interface OpcaoSeletor {
  valor: string;
  rotulo: string;
}

interface Props {
  titulo: string;
  valor: string;
  opcoes: OpcaoSeletor[];
  aoEscolher: (valor: string) => void;
  /** Texto curto mostrado no botão; por padrão, o rótulo da opção escolhida. */
  resumo?: string;
  className?: string;
}

// Seletor para o celular: um botão que abre uma folha com as opções em linhas grandes, em vez do seletor do sistema.
export function SeletorMovel({ titulo, valor, opcoes, aoEscolher, resumo, className = "" }: Props) {
  const [aberto, setAberto] = useState(false);
  const atual = opcoes.find((o) => o.valor === valor);

  useEffect(() => {
    if (!aberto) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = antes;
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <>
      <button type="button" className={`seletor-movel ${className}`} aria-haspopup="dialog" aria-expanded={aberto} onClick={() => setAberto(true)}>
        <span>{resumo ?? atual?.rotulo ?? titulo}</span>
        <svg viewBox="0 0 12 8" aria-hidden><path d="M1.5 1.5 6 6l4.5-4.5" /></svg>
      </button>
      {aberto && (
        <>
          <div className="conta-fundo" onClick={() => setAberto(false)} aria-hidden />
          <div className="folha-opcoes" role="dialog" aria-label={titulo}>
            <div className="conta-alca"><i aria-hidden /></div>
            <h3>{titulo}</h3>
            <ul role="radiogroup" aria-label={titulo}>
              {opcoes.map((o) => (
                <li key={o.valor}>
                  <button type="button" role="radio" aria-checked={o.valor === valor} onClick={() => { aoEscolher(o.valor); setAberto(false); }}>
                    <span>{o.rotulo}</span>
                    {o.valor === valor && (
                      <svg viewBox="0 0 20 20" aria-hidden><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}
