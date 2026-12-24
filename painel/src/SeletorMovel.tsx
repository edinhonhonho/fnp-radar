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
  /** Escolha de várias opções: `valores` guarda as marcadas e `aoMudarVarios` recebe a nova lista. Vazio quer dizer todas. */
  multiplo?: { valores: string[]; aoMudar: (v: string[]) => void; rotuloTodas: string };
  /** Texto curto mostrado no botão; por padrão, o rótulo da opção escolhida. */
  resumo?: string;
  className?: string;
}

// Seletor para o celular: um botão que abre uma folha com as opções em linhas grandes, em vez do seletor do sistema.
function resumoMultiplo(valores: string[], opcoes: OpcaoSeletor[], todas: string): string {
  if (valores.length === 0) return todas;
  if (valores.length === 1) return opcoes.find((o) => o.valor === valores[0])?.rotulo ?? valores[0];
  return `${valores.length} cidades`;
}

export function SeletorMovel({ titulo, valor, opcoes, aoEscolher, resumo, className = "", multiplo }: Props) {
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
        <span>{resumo ?? (multiplo ? resumoMultiplo(multiplo.valores, opcoes, multiplo.rotuloTodas) : atual?.rotulo) ?? titulo}</span>
        <svg viewBox="0 0 12 8" aria-hidden><path d="M1.5 1.5 6 6l4.5-4.5" /></svg>
      </button>
      {aberto && (
        <>
          <div className="conta-fundo" onClick={() => setAberto(false)} aria-hidden />
          <div className="folha-opcoes" role="dialog" aria-label={titulo}>
            <div className="conta-alca"><i aria-hidden /></div>
            <h3>{titulo}</h3>
            {multiplo ? (
              <>
                <ul aria-label={titulo}>
                  <li>
                    <button type="button" role="checkbox" aria-checked={multiplo.valores.length === 0} onClick={() => multiplo.aoMudar([])}>
                      <span>{multiplo.rotuloTodas}</span>
                      {multiplo.valores.length === 0 && <svg viewBox="0 0 20 20" aria-hidden><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg>}
                    </button>
                  </li>
                  {opcoes.map((o) => {
                    const marcada = multiplo.valores.includes(o.valor);
                    return (
                      <li key={o.valor}>
                        <button type="button" role="checkbox" aria-checked={marcada} onClick={() => multiplo.aoMudar(marcada ? multiplo.valores.filter((v) => v !== o.valor) : [...multiplo.valores, o.valor])}>
                          <span>{o.rotulo}</span>
                          <i className="caixa" aria-hidden>{marcada && <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8" /></svg>}</i>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="folha-rodape"><button type="button" onClick={() => setAberto(false)}>Concluir</button></div>
              </>
            ) : (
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
            )}
          </div>
        </>
      )}
    </>
  );
}
