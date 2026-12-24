import { VitrineVazia } from "./Esqueleto";
import { useMemo, useState } from "react";
import { Nota } from "./Nota";
import { MarcaRecorte } from "./MarcaRecorte";
import { noticiasDasCidades } from "./cidades";
import { diasAte, quandoFoi, textoValor } from "./formato";
import { Varredura } from "./Varredura";
import { ROTULO_ESCOPO, ROTULO_TIPO, type Execucao, type Noticia, type Oportunidade, type Status } from "./tipos";

/** Foto de capa. Se a imagem não carregar (link quebrado, site que bloqueia), some em vez de deixar um buraco. */
function Foto({ src, className = "" }: { src?: string | null; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  if (!src || falhou) return null;
  return (
    <img
      className={`foto ${className}`} src={src.replace(/^http:\/\//, "https://")} alt="" loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onError={() => setFalhou(true)}
    />
  );
}

const SEMANA = 7 * 86400000;
const quando = (n: Noticia) => new Date(n.publicado_em ?? n.descoberto_em).getTime();
const lugar = (n: Noticia) => [n.municipio, n.uf].filter(Boolean).join(", ");
const dataHoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

function Kicker({ n }: { n: Noticia }) {
  return (
    <span className="kicker">
      <span className={`esfera-${n.escopo}`}><span className="noticia-esfera">{ROTULO_ESCOPO[n.escopo]}</span></span>
      {lugar(n) && <span>{lugar(n)}</span>}
      <MarcaRecorte municipio={n.municipio} uf={n.uf} />
    </span>
  );
}

function Materia({ n, tamanho }: { n: Noticia; tamanho: "m" | "p" }) {
  return (
    <article className={`materia materia-${tamanho} ${n.imagem ? "com-foto" : ""}`}>
      <div className="materia-texto">
        <Kicker n={n} />
        <h3><a href={n.url} target="_blank" rel="noopener noreferrer">{n.titulo}</a></h3>
        <p className="materia-pe">{[n.veiculo, quandoFoi(n.publicado_em ?? n.descoberto_em)].filter(Boolean).join(", ")}</p>
      </div>
      <Foto src={n.imagem} className="materia-foto" />
    </article>
  );
}

export function Inicio(props: {
  itens: Oportunidade[];
  abertas: Oportunidade[];
  noticias: Noticia[] | null;
  horizonte: number;
  setHorizonte: (n: number) => void;
  execucoes: Execucao[];
  aoAbrir: (o: Oportunidade) => void;
  gaveta: number | null;
  irPara: (t: "triagem" | "sinais" | "atualidade") => void;
  irParaTriagem: (visao: Status) => void;
  cidades: string[];
  verCidade: (cidade: string) => void;
}) {
  const { itens, abertas, noticias, execucoes, aoAbrir, irPara, cidades, verCidade } = props;
  const ultima = execucoes[0];

  const { manchete, laterais, recentes } = useMemo(() => {
    const todas = noticias ?? [];
    // Janela mais curta que traga pelo menos 5 notícias: começa em 1 dia e sobe de dia em dia, até 4 semanas.
    let base = todas.filter((n) => Date.now() - quando(n) < 4 * SEMANA);
    for (let d = 1; d <= 28; d++) {
      const janela = todas.filter((n) => Date.now() - quando(n) < d * 86400000);
      if (janela.length >= 5) {
        base = janela;
        break;
      }
    }
    const ordem = [...base].sort(
      (a, b) => Number(b.destaque) - Number(a.destaque) || b.nota - a.nota || b.ocorrencias - a.ocorrencias || quando(b) - quando(a),
    );
    // A manchete prefere uma notícia com foto; os 4 laterais seguem a ordem de destaque, com ou sem foto.
    const primeira = ordem.find((n) => n.imagem) ?? ordem[0];
    const laterais = ordem.filter((n) => n !== primeira).slice(0, 4);
    const resto = ordem.filter((n) => n !== primeira && !laterais.includes(n));
    const recentes = [...resto].sort((a, b) => quando(b) - quando(a)).slice(0, 8);
    return { manchete: primeira, laterais, recentes };
  }, [noticias]);

  // Notícias das últimas duas semanas que citam as cidades da pessoa: destaque da equipe, nota e data, nessa ordem.
  const dasCidades = useMemo(() => {
    const recentes = (noticias ?? []).filter((n) => Date.now() - quando(n) < 2 * SEMANA);
    return noticiasDasCidades(recentes, cidades)
      .sort((a, b) => Number(b.destaque) - Number(a.destaque) || b.nota - a.nota || quando(b) - quando(a))
      .slice(0, 5);
  }, [noticias, cidades]);

  const prazos = useMemo(
    () =>
      abertas
        .filter((o) => o.tipo !== "sinal")
        .map((o) => ({ o, d: diasAte(o.prazo) }))
        .filter(({ d }) => d !== null && d >= 0)
        .sort((a, b) => (a.d as number) - (b.d as number) || b.o.nota - a.o.nota)
        .slice(0, 4),
    [abertas],
  );
  const sinais = useMemo(
    () => itens.filter((o) => o.tipo === "sinal" && o.status !== "descartado").sort((a, b) => b.descoberto_em.localeCompare(a.descoberto_em)).slice(0, 4),
    [itens],
  );

  return (
    <div className="inicio">
      <header className="inicio-data">
        <p className="inicio-dia">{dataHoje.format(new Date())}</p>
        <p className="inicio-atualizado">
          {ultima ? <>Robô rodou {quandoFoi(ultima.iniciado_em)}. Próxima rodada {proximaExecucao()}.</> : "O robô ainda não rodou."}
        </p>
      </header>

      {noticias && manchete ? (
        <section className="capa" aria-label="Destaques de notícias">
          <article className={`manchete ${manchete.imagem ? "com-foto" : ""}`}>
            {manchete.imagem ? <Foto src={manchete.imagem} className="manchete-foto" /> : <div className="manchete-capa-vazia" aria-hidden />}
            <div className="manchete-texto">
              <Kicker n={manchete} />
              <h2><a href={manchete.url} target="_blank" rel="noopener noreferrer">{manchete.titulo}</a></h2>
              {manchete.resumo && <p className="manchete-resumo">{manchete.resumo}</p>}
              {manchete.motivo && <p className="por-que"><span>Por que ler</span>{manchete.motivo}</p>}
              <p className="materia-pe">
                {[manchete.veiculo, quandoFoi(manchete.publicado_em ?? manchete.descoberto_em)].filter(Boolean).join(", ")}
                {manchete.destaque && <span className="selo-destaque">Destaque da equipe</span>}
              </p>
            </div>
          </article>
          <div className="capa-lateral painel-secao f-noticias">
            <h2 className="rotulo-secao"><i aria-hidden />Também em destaque</h2>
            {laterais.map((n) => <Materia key={n.id} n={n} tamanho="p" />)}
          </div>
        </section>
      ) : (
        <p className="vazio">{noticias === null ? "A seção Notícias ainda não foi ativada neste banco." : "Nenhuma notícia recente. O robô traz as novas a cada rodada."}</p>
      )}

      {noticias && (
        <section className="painel-secao f-noticias secao-cidades" aria-labelledby="faixa-cidades">
          <header className="faixa-cabeca">
            <h2 id="faixa-cidades"><i aria-hidden />Notícias das suas cidades</h2>
            {cidades.length > 0 && (
              <span className="cidades-chips">
                {cidades.map((c) => (
                  <button key={c} onClick={() => verCidade(c)} title={`Ver todas as notícias de ${c}`}>{c.replace(/\s*[,/]\s*[A-Za-z]{2}$/, "")}</button>
                ))}
              </span>
            )}
          </header>
          {cidades.length === 0 ? (
            <VitrineVazia titulo="Nenhuma cidade escolhida" texto="No menu da sua foto, em cidades de interesse, inclua as cidades que você acompanha. As notícias delas aparecem aqui." />
          ) : dasCidades.length === 0 ? (
            <VitrineVazia titulo="Nenhuma notícia das suas cidades nas últimas duas semanas" />
          ) : (
            <div className="lista-materias">{dasCidades.map((n) => <Materia key={n.id} n={n} tamanho="p" />)}</div>
          )}
        </section>
      )}

      <section className="faixa f-oportunidades" aria-labelledby="faixa-prazos">
        <header className="faixa-cabeca">
          <h2 id="faixa-prazos"><i aria-hidden />Editais e prêmios com prazo mais perto</h2>
        </header>
        {prazos.length === 0 ? (
          <VitrineVazia titulo="Nenhum edital ou prêmio aberto agora" />
        ) : (
          <ol className="vitrine">
            {prazos.map(({ o, d }) => (
              <li key={o.id}>
                <button className={`vitrine-card tipo-${o.tipo} ${o.imagem ? "com-foto" : ""}`} onClick={() => aoAbrir(o)}>
                  <span className="vitrine-capa">
                    <Foto src={o.imagem} />
                    <span className={`prazo-selo ${(d as number) <= 14 ? "perto" : ""}`}>
                      {d === 0 ? "fecha hoje" : `fecha em ${d} ${d === 1 ? "dia" : "dias"}`}
                    </span>
                  </span>
                  <span className="vitrine-corpo">
                    <span className="mira-quem"><span className="mira-tipo">{ROTULO_TIPO[o.tipo]}</span>{o.financiador && <span>{o.financiador}</span>}</span>
                    <span className="vitrine-titulo">{o.titulo}</span>
                    <span className="vitrine-pe">
                      {textoValor(o) ? <span>{textoValor(o)}</span> : <span />}
                      <Nota valor={o.nota} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="duas-colunas">
        <section className="painel-secao f-noticias" aria-labelledby="faixa-recentes">
          <header className="faixa-cabeca">
            <h2 id="faixa-recentes"><i aria-hidden />Últimas notícias</h2>
            <button className="botao-texto" onClick={() => irPara("atualidade")}>Ver todas em Notícias</button>
          </header>
          {recentes.length === 0 ? <p className="vazio">Sem outras notícias recentes.</p> : (
            <div className="lista-materias">{recentes.map((n) => <Materia key={n.id} n={n} tamanho="p" />)}</div>
          )}
        </section>
        <section className="painel-secao f-sinais" aria-labelledby="faixa-sinais">
          <header className="faixa-cabeca">
            <h2 id="faixa-sinais"><i aria-hidden />Sinais de financiadores</h2>
            <button className="botao-texto" onClick={() => irPara("sinais")}>Ver todos</button>
          </header>
          {sinais.length === 0 ? <p className="vazio">Nenhum sinal por enquanto.</p> : (
            <ul className="lista-sinais">
              {sinais.map((o) => (
                <li key={o.id}>
                  <button className={`sinal-linha ${o.imagem ? "com-foto" : ""}`} onClick={() => aoAbrir(o)}>
                    <span className="sinal-texto">
                      <span className="mira-quem"><span className="mira-tipo">Sinal</span>{o.financiador && <span>{o.financiador}</span>}</span>
                      <span className="sinal-titulo">{o.titulo}</span>
                      <span className="materia-pe">{quandoFoi(o.descoberto_em)}</span>
                    </span>
                    <Foto src={o.imagem} className="materia-foto" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Prazos {...props} />
    </div>
  );
}


// O robô roda às 7h17 (com e-mail) e ao meio-dia (só notícias).
function proximaExecucao(): string {
  const agora = new Date();
  const horarios: Array<[number, number]> = [[7, 17], [12, 0]];
  const candidatos = horarios.map(([h, m]) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; });
  const amanha = new Date(candidatos[0]);
  amanha.setDate(amanha.getDate() + 1);
  const alvo = [...candidatos, amanha].find((d) => d > agora) as Date;
  const horas = Math.round((alvo.getTime() - agora.getTime()) / 3600000);
  return horas <= 1 ? "em menos de 1 hora" : `em ${horas} horas`;
}

function Prazos(props: {
  itens: Oportunidade[];
  abertas: Oportunidade[];
  horizonte: number;
  setHorizonte: (n: number) => void;
  execucoes: Execucao[];
  aoAbrir: (o: Oportunidade) => void;
  gaveta: number | null;
  irParaTriagem: (visao: Status) => void;
}) {
  const { abertas, horizonte, setHorizonte, aoAbrir, gaveta } = props;
  const naLinha = abertas.filter((o) => o.tipo !== "sinal");
  const urgentes = naLinha.filter((o) => {
    const d = diasAte(o.prazo);
    return d !== null && d >= 0 && d <= 14;
  }).length;

  // O radar só desenha editais e prêmios em aberto com prazo dentro do alcance (ou sem data).
  // O resto é contado aqui para ninguém achar que sumiu.
  const fora = useMemo(() => {
    let encerrados = 0;
    let alem = 0;
    for (const o of naLinha) {
      const d = diasAte(o.prazo);
      if (d !== null && d < 0) encerrados++;
      else if (d !== null && d > horizonte) alem++;
    }
    return {
      encerrados,
      alem,
    };
  }, [naLinha, horizonte]);
  const noRadarLista = useMemo(
    () =>
      naLinha
        .map((o) => ({ o, d: diasAte(o.prazo) }))
        .filter(({ d }) => d === null || (d >= 0 && d <= horizonte))
        .sort((a, b) => (a.d ?? 99999) - (b.d ?? 99999) || b.o.nota - a.o.nota),
    [naLinha, horizonte],
  );
  const noRadar = noRadarLista.length;
  const [foco, setFoco] = useState<number | null>(null);

  return (
    <div className="radar">
      <header className="secao-cabeca">
        <h2><i aria-hidden />Prazos no radar</h2>
        <p>
          {naLinha.length} editais e prêmios em aberto.
          {urgentes > 0 && <> <strong className="urgente">{urgentes === 1 ? "1 fecha" : `${urgentes} fecham`} em até 14 dias.</strong></>}
        </p>
      </header>

      <div className="radar-palco">
        <Varredura
          itens={naLinha}
          horizonte={horizonte}
          aoAbrir={aoAbrir}
          selecionado={gaveta}
          foco={foco}
          aoFocar={setFoco}
          cabeca={
            <div className="varredura-topo">
              <span>Alcance do radar</span>
              <div className="horizonte" role="radiogroup" aria-label="Alcance do radar">
                {[60, 120, 180].map((h) => (
                  <button key={h} role="radio" aria-checked={horizonte === h} onClick={() => setHorizonte(h)}>
                    {h} dias
                  </button>
                ))}
              </div>
            </div>
          }
          rodape={
            (fora.alem > 0 || fora.encerrados > 0) && (
              <p className="fora-do-radar">
                Fora do radar:{" "}
                {[
                  fora.alem > 0 && (
                    <span key="a">
                      {fora.alem} depois de {horizonte} dias
                      {horizonte < 180 && <> (<button onClick={() => setHorizonte(180)}>ampliar</button>)</>}
                    </span>
                  ),
                  fora.encerrados > 0 && <span key="e">{fora.encerrados} com prazo encerrado</span>,
                ]
                  .filter(Boolean)
                  .map((x, i, arr) => (
                    <span key={i}>
                      {x}
                      {i < arr.length - 1 ? ", " : "."}
                    </span>
                  ))}
              </p>
            )
          }
        />

        <section className="na-mira" aria-labelledby="na-mira-titulo">
          <header>
            <h2 id="na-mira-titulo">No radar</h2>
            <p>{noRadar === 1 ? "1 edital ou prêmio" : `${noRadar} editais e prêmios`}, do prazo mais perto ao mais longe</p>
          </header>
          {noRadarLista.length === 0 ? (
            <p className="vazio">Nada com prazo nos próximos {horizonte} dias.</p>
          ) : (
            <ol>
              {noRadarLista.map(({ o, d }) => (
                <li key={o.id}>
                  <button
                    className={`mira tipo-${o.tipo} ${foco === o.id ? "acesa" : ""} ${d !== null && d <= 14 ? "perto" : ""}`}
                    onMouseEnter={() => setFoco(o.id)}
                    onMouseLeave={() => setFoco(null)}
                    onFocus={() => setFoco(o.id)}
                    onBlur={() => setFoco(null)}
                    onClick={() => aoAbrir(o)}
                  >
                    <span className="mira-dias">
                      {d === null ? (
                        <small>sem data</small>
                      ) : d === 0 ? (
                        <strong>hoje</strong>
                      ) : (
                        <>
                          <strong>{d}</strong>
                          <small>{d === 1 ? "dia" : "dias"}</small>
                        </>
                      )}
                    </span>
                    <span className="mira-texto">
                      <span className="mira-quem">
                        <span className="mira-tipo">{ROTULO_TIPO[o.tipo]}</span>
                        {o.financiador && <span>{o.financiador}</span>}
                      </span>
                      <span className="mira-titulo">{o.titulo}</span>
                    </span>
                    <Nota valor={o.nota} />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

    </div>
  );
}
