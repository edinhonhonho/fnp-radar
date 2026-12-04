import { useMemo } from "react";
import { quandoFoi } from "./formato";
import { ROTULO_TEMA, type Oportunidade } from "./tipos";

interface Props {
  itens: Oportunidade[];
  aoAbrir: (o: Oportunidade) => void;
}

const SEMANA = 7 * 86400000;

function faixa(iso: string): string {
  const idade = Date.now() - new Date(iso).getTime();
  if (idade < SEMANA) return "Esta semana";
  if (idade < 2 * SEMANA) return "Semana passada";
  if (idade < 5 * SEMANA) return "Este mês";
  return "Antes";
}

export function Sinais({ itens, aoAbrir }: Props) {
  const sinais = useMemo(
    () => itens.filter((o) => o.tipo === "sinal" && o.status !== "descartado").sort((a, b) => b.descoberto_em.localeCompare(a.descoberto_em)),
    [itens],
  );

  // financiadores que mais deram sinais nos últimos 90 dias
  const ativos = useMemo(() => {
    const limite = Date.now() - 90 * 86400000;
    const cont = new Map<string, number>();
    for (const s of sinais) {
      if (new Date(s.descoberto_em).getTime() < limite || !s.financiador) continue;
      cont.set(s.financiador, (cont.get(s.financiador) ?? 0) + 1);
    }
    return [...cont.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [sinais]);

  const grupos = useMemo(() => {
    const g = new Map<string, Oportunidade[]>();
    for (const s of sinais) {
      const k = faixa(s.descoberto_em);
      g.set(k, [...(g.get(k) ?? []), s]);
    }
    return [...g.entries()];
  }, [sinais]);

  return (
    <div className="sinais">
      <header className="pagina-cabeca">
        <h1>Sinais</h1>
        <p className="lede">
          Um sinal é um passo de quem financia que pode virar dinheiro para mobilidade, mas que ainda não tem inscrição aberta. Acompanhar
          os sinais é o jeito de chegar antes do edital.
        </p>
      </header>

      <section className="definicao-sinal" aria-label="O que conta como sinal">
        <div>
          <h2>É sinal</h2>
          <ul>
            <li>Um financiador anuncia um programa, fundo ou linha de crédito nova</li>
            <li>Uma rodada futura é prevista, ou uma nova cidade ou país entra no programa</li>
            <li>Uma parceria ou compromisso de investimento em cidades é fechado</li>
          </ul>
        </div>
        <div>
          <h2>Não é sinal</h2>
          <ul>
            <li>Chamada com inscrição aberta: vai para <a href="#triagem">Oportunidades</a></li>
            <li>Lei, obra, tarifa, dado de trânsito, ação de prefeitura ou governo: vai para <a href="#atualidade">Atualidade</a></li>
          </ul>
        </div>
        <p>A pergunta que separa: a notícia é sobre alguém que vai pôr dinheiro em mobilidade? Se é, é sinal.</p>
      </section>

      {ativos.length > 0 && (
        <section className="quem-se-mexe" aria-label="Financiadores mais ativos">
          <h2>Quem mais se mexeu em 90 dias</h2>
          <ol>
            {ativos.map(([nome, n]) => (
              <li key={nome}>
                <span className="barra" style={{ width: `${(n / ativos[0][1]) * 100}%` }} />
                <span className="nome">{nome}</span>
                <span className="num">{n}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {sinais.length === 0 && (
        <div className="vazio">
          <p>Nenhum sinal ainda. Eles aparecem quando uma página monitorada ou uma busca encontra um anúncio de financiador.</p>
        </div>
      )}

      {grupos.map(([nome, lista]) => (
        <section key={nome} className="sinais-grupo">
          <h2>{nome}</h2>
          <ol className="feed">
            {lista.map((s) => (
              <li key={s.id}>
                <button className="sinal" onClick={() => aoAbrir(s)}>
                  <span className="sinal-quem">{s.financiador ?? "Financiador não identificado"}</span>
                  <span className="sinal-titulo">{s.titulo}</span>
                  {s.resumo && <span className="sinal-resumo">{s.resumo}</span>}
                  <span className="sinal-rodape">
                    {quandoFoi(s.descoberto_em)}
                    {s.temas.slice(0, 2).map((t) => (
                      <span key={t} className="tema">{ROTULO_TEMA[t] ?? t}</span>
                    ))}
                    <span className="nota-pequena">nota {s.nota}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
