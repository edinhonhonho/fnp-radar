import { useMemo, useState } from "react";
import { Nota } from "./Nota";
import { diasAte, quandoFoi, textoValor } from "./formato";
import { Varredura } from "./Varredura";
import { ROTULO_ESCOPO, ROTULO_STATUS, ROTULO_TIPO, type Execucao, type Noticia, type Oportunidade, type Status } from "./tipos";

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
}) {
  const { itens, abertas, noticias, execucoes, aoAbrir, irPara, irParaTriagem } = props;
  const ultima = execucoes[0];

  const { manchete, laterais, recentes } = useMemo(() => {
    const todas = noticias ?? [];
    const daSemana = todas.filter((n) => Date.now() - quando(n) < SEMANA);
    const base = daSemana.length >= 5 ? daSemana : todas.filter((n) => Date.now() - quando(n) < 4 * SEMANA);
    const ordem = [...base].sort(
      (a, b) => Number(b.destaque) - Number(a.destaque) || b.nota - a.nota || b.ocorrencias - a.ocorrencias || quando(b) - quando(a),
    );
    // A manchete é a notícia mais importante; se uma das três primeiras tem foto, ela leva a capa.
    const primeira = ordem.slice(0, 3).find((n) => n.imagem) ?? ordem[0];
    const resto = ordem.filter((n) => n !== primeira);
    const laterais = resto.slice(0, 4);
    const recentes = [...resto.slice(4)].sort((a, b) => quando(b) - quando(a)).slice(0, 8);
    return { manchete: primeira, laterais, recentes };
  }, [noticias]);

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

  const numeros = useMemo(() => {
    const dia = 86400000;
    const abertasEdital = abertas.filter((o) => o.tipo !== "sinal");
    return {
      noticiasHoje: (noticias ?? []).filter((n) => Date.now() - quando(n) < dia).length,
      fecham14: abertasEdital.filter((o) => { const d = diasAte(o.prazo); return d !== null && d >= 0 && d <= 14; }).length,
      sinaisSemana: itens.filter((o) => o.tipo === "sinal" && o.status !== "descartado" && Date.now() - new Date(o.descoberto_em).getTime() < SEMANA).length,
      semDecisao: abertasEdital.filter((o) => o.status === "novo").length,
    };
  }, [noticias, abertas, itens]);

  return (
    <div className="inicio">
      <header className="inicio-data">
        <p className="inicio-dia">{dataHoje.format(new Date())}</p>
        <p className="inicio-atualizado">
          {ultima ? <>Robô rodou {quandoFoi(ultima.iniciado_em)}. Próxima rodada {proximaExecucao()}.</> : "O robô ainda não rodou."}
        </p>
      </header>

      <ul className="numeros" aria-label="Resumo do dia">
        <li><button className="numero n-noticias" onClick={() => irPara("atualidade")}><strong>{numeros.noticiasHoje}</strong><span>{numeros.noticiasHoje === 1 ? "notícia nas últimas 24 horas" : "notícias nas últimas 24 horas"}</span></button></li>
        <li><button className="numero n-prazos" onClick={() => irPara("triagem")}><strong>{numeros.fecham14}</strong><span>{numeros.fecham14 === 1 ? "edital ou prêmio fecha em até 14 dias" : "editais e prêmios fecham em até 14 dias"}</span></button></li>
        <li><button className="numero n-sinais" onClick={() => irPara("sinais")}><strong>{numeros.sinaisSemana}</strong><span>{numeros.sinaisSemana === 1 ? "sinal de financiador nesta semana" : "sinais de financiadores nesta semana"}</span></button></li>
        <li><button className="numero n-triagem" onClick={() => irParaTriagem("novo")}><strong>{numeros.semDecisao}</strong><span>{numeros.semDecisao === 1 ? "oportunidade sem decisão da equipe" : "oportunidades sem decisão da equipe"}</span></button></li>
      </ul>

      {noticias && manchete ? (
        <section className="capa" aria-label="Destaques de notícias">
          <article className={`manchete ${manchete.imagem ? "com-foto" : ""}`}>
            <Foto src={manchete.imagem} className="manchete-foto" />
            <div className="manchete-texto">
              <Kicker n={manchete} />
              <h2><a href={manchete.url} target="_blank" rel="noopener noreferrer">{manchete.titulo}</a></h2>
              {manchete.resumo && <p className="manchete-resumo">{manchete.resumo}</p>}
              {manchete.motivo && <p className="manchete-motivo"><strong>Por que ler:</strong> {manchete.motivo}</p>}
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

      <section className="faixa f-oportunidades" aria-labelledby="faixa-prazos">
        <header className="faixa-cabeca">
          <h2 id="faixa-prazos"><i aria-hidden />Editais e prêmios com prazo mais perto</h2>
          <button className="botao-texto" onClick={() => irPara("triagem")}>Ver em Oportunidades</button>
        </header>
        {prazos.length === 0 ? (
          <p className="vazio">Nenhum edital ou prêmio aberto com prazo.</p>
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
          {recentes.length === 0 ? <p className="vazio">Sem outras notícias nesta semana.</p> : (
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

const FUNIL: Status[] = ["novo", "avaliando", "vai_submeter", "submetido"];

function proximaExecucao(): string {
  const agora = new Date();
  const alvo = new Date();
  alvo.setHours(7, 17, 0, 0);
  if (alvo <= agora) alvo.setDate(alvo.getDate() + 1);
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
  const { itens, abertas, horizonte, setHorizonte, execucoes, aoAbrir, gaveta, irParaTriagem } = props;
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
  const ultima = execucoes[0];
  const e = ultima?.estatisticas ?? {};
  const mesa = FUNIL.map((s) => ({ s, n: itens.filter((o) => o.tipo !== "sinal" && o.status === s).length }));
  const totalMesa = mesa.reduce((t, m) => t + m.n, 0) || 1;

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

      <div className="radar-rodape">
        <section className="mesa" aria-labelledby="mesa-titulo">
          <h2 id="mesa-titulo">Situação da equipe</h2>
          <div className="mesa-barra" aria-hidden>
            {mesa.map(({ s, n }) => n > 0 && <span key={s} className={`s-${s}`} style={{ flexGrow: n / totalMesa }} />)}
          </div>
          <ul className="mesa-legenda">
            {mesa.map(({ s, n }) => (
              <li key={s}>
                <button onClick={() => irParaTriagem(s)}>
                  <i className={`s-${s}`} />
                  <strong>{n}</strong> {s === "novo" ? "sem decisão" : ROTULO_STATUS[s].toLowerCase()}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={`robo exec-${ultima?.status ?? "nenhuma"}`} aria-labelledby="robo-titulo">
          <h2 id="robo-titulo">
            <span className="agente-luz" aria-hidden />
            {ultima ? `Robô rodou ${quandoFoi(ultima.iniciado_em)}` : "O robô ainda não rodou"}
          </h2>
          {ultima && (
            <p>
              Leu {e.fontes_ok ?? e.fontes ?? 0} páginas, fez {e.buscas ?? 0} buscas, avaliou {e.triados ?? 0} textos com a IA e guardou{" "}
              <strong>{e.novas ?? 0} {(e.novas ?? 0) === 1 ? "achado novo" : "achados novos"}</strong> entre editais, prêmios e sinais
              {e.atualidade_novas !== undefined && <>, além de <a href="#atualidade">{e.atualidade_novas} {e.atualidade_novas === 1 ? "notícia" : "notícias"}</a></>}.
              {ultima.status !== "ok" && (() => {
                const falhou = Math.max(0, (e.fontes ?? 0) - (e.fontes_ok ?? e.fontes ?? 0));
                return falhou > 0 ? (
                  <> <strong className="urgente">{falhou === 1 ? "1 página não abriu" : `${falhou} páginas não abriram`}</strong>; as outras foram lidas normalmente. <a href="#config/paginas">Ver quais e o que fazer</a></>
                ) : (
                  <> <strong className="urgente">Uma parte da rodada deu erro</strong>; o resto foi guardado. <a href="#config/execucoes">Ver o registro</a></>
                );
              })()}
            </p>
          )}
          <p className="robo-proxima">Próxima rodada {proximaExecucao()}, às 7h17.</p>
        </section>
      </div>
    </div>
  );
}
