import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { api, MODO_DEMO, sb } from "./api";
import { Configuracoes, SECOES_CONFIG, type SecaoConfig } from "./Configuracoes";
import { Detalhe } from "./Detalhe";
import { Conta } from "./Conta";
import { dataCurta, diasAte, quandoFoi, textoValor } from "./formato";
import { Varredura } from "./Varredura";
import { Login } from "./Login";
import { Paleta, type Destino } from "./Paleta";
import { Sinais } from "./Sinais";
import { Atualidade } from "./Atualidade";
import { FILTROS_PADRAO, Triagem, type FiltrosTriagem } from "./Triagem";
import { ROTULO_STATUS, ROTULO_TIPO, type Execucao, type Membro, type Noticia, type Oportunidade, type Status } from "./tipos";

type Tela = "radar" | "triagem" | "sinais" | "atualidade" | "config";
// Menu de cima: Oportunidades e Atualidade são os dois círculos; Sinais é a interseção
// (notícia sobre quem vai pôr dinheiro em mobilidade, ainda sem inscrição).
const SECOES: Array<{ id: Tela; rotulo: string; telas: Tela[]; parte: "esq" | "meio" | "dir"; dica: string }> = [
  { id: "radar", rotulo: "Oportunidades", telas: ["radar", "triagem"], parte: "esq", dica: "Editais e prêmios com inscrição" },
  { id: "sinais", rotulo: "Sinais", telas: ["sinais"], parte: "meio", dica: "Entre as duas: notícias de financiadores que ainda não abriram inscrição" },
  { id: "atualidade", rotulo: "Atualidade", telas: ["atualidade"], parte: "dir", dica: "Notícias, governo, leis e normas" },
];

function Venn({ parte }: { parte: "esq" | "meio" | "dir" }) {
  // Dois círculos que se cruzam; a parte da seção vem preenchida.
  return (
    <svg className={`venn venn-${parte}`} viewBox="0 0 30 18" aria-hidden>
      <defs>
        <clipPath id={`venn-c-${parte}`}>
          <circle cx="11" cy="9" r="7.5" />
        </clipPath>
      </defs>
      {parte === "esq" && <circle cx="11" cy="9" r="7.5" className="cheio" />}
      {parte === "dir" && <circle cx="19" cy="9" r="7.5" className="cheio" />}
      {parte === "meio" && <circle cx="19" cy="9" r="7.5" className="cheio" clipPath={`url(#venn-c-${parte})`} />}
      <circle cx="11" cy="9" r="7.5" className="aro" />
      <circle cx="19" cy="9" r="7.5" className="aro" />
    </svg>
  );
}
const TELAS: Array<{ id: Tela; rotulo: string; tecla: string }> = [
  { id: "radar", rotulo: "Oportunidades: panorama", tecla: "o" },
  { id: "triagem", rotulo: "Oportunidades: triagem", tecla: "t" },
  { id: "sinais", rotulo: "Sinais", tecla: "s" },
  { id: "atualidade", rotulo: "Atualidade", tecla: "a" },
  { id: "config", rotulo: "Configurações", tecla: "c" },
];

// Endereços antigos (#fontes, #arquivo) continuam valendo
function lerEndereco(): { tela: Tela; secao: SecaoConfig } {
  const [a, b] = window.location.hash.replace("#", "").split("/");
  if (a === "fontes") return { tela: "config", secao: "paginas" };
  if (a === "arquivo") return { tela: "config", secao: "execucoes" };
  const secao = SECOES_CONFIG.includes(b as SecaoConfig) ? (b as SecaoConfig) : "paginas";
  return { tela: TELAS.some((t) => t.id === a) ? (a as Tela) : "radar", secao };
}

function telaDoEndereco(): Tela {
  return lerEndereco().tela;
}


function lerVisita(): number {
  try {
    return Number(localStorage.getItem("radar:ultima-visita")) || Date.now() - 86400000;
  } catch {
    return Date.now() - 86400000;
  }
}

export default function App() {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [carregandoSessao, setCarregandoSessao] = useState(!MODO_DEMO);

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      setCarregandoSessao(false);
    });
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (carregandoSessao) return <div className="carregando" aria-busy>Abrindo o radar…</div>;
  if (!MODO_DEMO && !sessao) return <Login />;
  const eu = MODO_DEMO ? "edinho@fnp.org.br" : (sessao!.user.email ?? "").toLowerCase();
  const meta = sessao?.user.user_metadata ?? {};
  return <Painel eu={eu} nome={MODO_DEMO ? "Edinho" : meta.full_name ?? meta.name ?? null} foto={meta.avatar_url ?? meta.picture ?? null} />;
}

function Painel({ eu, nome, foto }: { eu: string; nome: string | null; foto: string | null }) {
  const [tela, setTela] = useState<Tela>(telaDoEndereco);
  const [itens, setItens] = useState<Oportunidade[]>([]);
  const [noticias, setNoticias] = useState<Noticia[] | null>([]);
  const [membros, setMembros] = useState<Membro[]>([]);
  // Só admins mudam alguma coisa; o banco também barra quem não é admin
  const [execucoes, setExecucoes] = useState<Execucao[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [semAcesso, setSemAcesso] = useState(false);
  const [gaveta, setGaveta] = useState<number | null>(null);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [filtros, setFiltros] = useState<FiltrosTriagem>(FILTROS_PADRAO);
  const [horizonte, setHorizonte] = useState(120);
  const [paleta, setPaleta] = useState(false);
  const [toast, setToast] = useState<{ texto: string; erro?: boolean } | null>(null);
  const visitaAnterior = useRef(lerVisita());
  const prefixoG = useRef(0);

  const aviso = useCallback((texto: string) => setToast({ texto }), []);
  const erro = useCallback((texto: string) => setToast({ texto, erro: true }), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.erro ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const carregarMembros = useCallback(() => api.membros().then(setMembros).catch((e) => erro(e.message)), [erro]);

  useEffect(() => {
    Promise.all([api.oportunidades(), api.membros(), api.execucoes(), api.noticias().catch(() => [] as Noticia[])])
      .then(([o, m, ex, n]) => {
        setNoticias(n === null ? null : [...n]);
        if (!MODO_DEMO && m.length === 0) setSemAcesso(true);
        setItens([...o]);
        setMembros([...m]);
        setExecucoes(ex);
        setCarregado(true);
        try {
          localStorage.setItem("radar:ultima-visita", String(Date.now()));
        } catch {
          /* navegador sem armazenamento: tudo bem */
        }
      })
      .catch((e) => {
        erro(e.message);
        setCarregado(true);
      });
  }, [erro]);

  const [secao, setSecao] = useState<SecaoConfig>(() => lerEndereco().secao);
  useEffect(() => {
    const ir = () => {
      const e = lerEndereco();
      setTela(e.tela);
      setSecao(e.secao);
    };
    window.addEventListener("hashchange", ir);
    return () => window.removeEventListener("hashchange", ir);
  }, []);

  const irPara = useCallback((t: Tela) => {
    window.location.hash = t;
    setTela(t);
    setGaveta(null);
  }, []);
  const irParaSecao = useCallback((s: SecaoConfig) => {
    window.location.hash = `config/${s}`;
    setSecao(s);
  }, []);

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaleta((p) => !p);
        return;
      }
      const alvo = e.target as HTMLElement;
      if (alvo.closest("input, textarea, select")) return;
      if (e.key === "Escape") setGaveta(null);
      if (e.key === "g") {
        prefixoG.current = Date.now();
        return;
      }
      if (Date.now() - prefixoG.current < 900) {
        const t = TELAS.find((x) => x.tecla === e.key);
        if (t) irPara(t.id);
        prefixoG.current = 0;
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [irPara]);

  const aoMudar = useCallback((o: Oportunidade) => setItens((lista) => lista.map((x) => (x.id === o.id ? o : x))), []);

  const abrir = useCallback(
    (o: Oportunidade) => {
      if (tela === "triagem") setSelecionado(o.id);
      else setGaveta(o.id);
    },
    [tela],
  );

  const podeEditar = MODO_DEMO || membros.some((m) => m.email.toLowerCase() === eu.toLowerCase() && m.papel === "admin" && m.ativo !== false);
  const abertas = useMemo(() => itens.filter((o) => o.tipo !== "sinal" && ["novo", "avaliando", "vai_submeter"].includes(o.status)), [itens]);
  const novasTriagem = abertas.filter((o) => o.status === "novo").length;

  const destinos: Destino[] = TELAS.map((t) => ({ rotulo: `Ir para ${t.rotulo}`, dica: `g ${t.tecla}`, acao: () => irPara(t.id) }));

  if (semAcesso) {
    return <Login semAcesso email={eu} aoSair={() => sb?.auth.signOut()} />;
  }

  const itemGaveta = itens.find((o) => o.id === gaveta) ?? null;

  return (
    <div className="moldura">
      <a className="pular" href="#conteudo">Pular para o conteúdo</a>
      <header className="topo">
        <div className="marca">
          <img src="/marca/fnp-simbolo-negativo.svg" alt="FNP" />
          <span>Radar mobilidade</span>
        </div>
        <nav aria-label="Seções" className="abas-topo">
          {SECOES.map((t) => {
            const aqui = t.telas.includes(tela);
            return (
              <a
                key={t.id}
                href={`#${t.id}`}
                className={`${aqui ? "atual" : ""} aba-${t.parte}`}
                aria-current={aqui ? "page" : undefined}
                title={t.dica}
                onClick={(e) => {
                  e.preventDefault();
                  if (!aqui) irPara(t.id);
                }}
              >
                <Venn parte={t.parte} />
                {t.rotulo}
                {t.id === "radar" && novasTriagem > 0 && <span className="contador">{novasTriagem}</span>}
              </a>
            );
          })}
        </nav>
        <div className="topo-fim">
          <button className="atalho-paleta" onClick={() => setPaleta(true)}>
            <span>Procurar</span> <kbd>Ctrl K</kbd>
          </button>
          <a
            href="#config"
            className={`botao-config ${tela === "config" ? "atual" : ""}`}
            aria-current={tela === "config" ? "page" : undefined}
            title="Configurações: sites, buscas, régua e execuções do robô"
            onClick={(e) => {
              e.preventDefault();
              irPara("config");
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden>
              <path d="M10 6.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Zm7 4.3v-2.2l-2-.4a5.6 5.6 0 0 0-.6-1.4l1.2-1.7-1.6-1.6-1.7 1.2c-.4-.3-.9-.5-1.4-.6l-.4-2H8.3l-.4 2c-.5.1-1 .3-1.4.6L4.8 3.8 3.2 5.4l1.2 1.7c-.3.4-.5.9-.6 1.4l-2 .4v2.2l2 .4c.1.5.3 1 .6 1.4l-1.2 1.7 1.6 1.6 1.7-1.2c.4.3.9.5 1.4.6l.4 2h2.2l.4-2c.5-.1 1-.3 1.4-.6l1.7 1.2 1.6-1.6-1.2-1.7c.3-.4.5-.9.6-1.4l2-.4Z" />
            </svg>
            <span>Configurações</span>
          </a>
          <Conta
            eu={eu} nome={nome} foto={foto} membros={membros}
            aoMudar={carregarMembros} aoErro={erro}
            aoSair={() => (sb ? sb.auth.signOut() : aviso("No modo demonstração não há sessão para encerrar."))}
          />
        </div>
      </header>

      {(tela === "radar" || tela === "triagem") && (
        <nav className="subabas" aria-label="Oportunidades">
          {(["radar", "triagem"] as Tela[]).map((t) => (
            <a
              key={t}
              href={`#${t}`}
              aria-current={tela === t ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                irPara(t);
              }}
            >
              {t === "radar" ? "Panorama" : "Triagem"}
              {t === "triagem" && novasTriagem > 0 && <span className="contador">{novasTriagem} sem decisão</span>}
            </a>
          ))}
          <span className="subabas-dica">Editais e prêmios com inscrição</span>
        </nav>
      )}
      <main id="conteudo" className={`conteudo tela-${tela}`}>
        {MODO_DEMO && (
          <p className="faixa-demo">
            Modo demonstração: dados fictícios. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para usar o banco real.
          </p>
        )}
        {!carregado ? (
          <div className="carregando" aria-busy>Carregando…</div>
        ) : (
          <>
            {tela === "radar" && (
              <Radar
                itens={itens} abertas={abertas} horizonte={horizonte} setHorizonte={setHorizonte} execucoes={execucoes}
                desde={visitaAnterior.current} aoAbrir={abrir} gaveta={gaveta}
                irParaTriagem={(visao) => { setFiltros({ ...FILTROS_PADRAO, visao }); irPara("triagem"); }}
              />
            )}
            {tela === "triagem" && (
              <Triagem
                itens={itens} membros={membros} eu={eu} filtros={filtros} setFiltros={setFiltros}
                selecionado={selecionado} setSelecionado={setSelecionado} aoMudar={aoMudar} aoErro={erro} podeEditar={podeEditar}
              />
            )}
            {tela === "sinais" && <Sinais itens={itens} aoAbrir={abrir} />}
            {tela === "atualidade" && (
              <Atualidade noticias={noticias} setNoticias={(fn) => setNoticias((l) => (l ? fn(l) : l))} podeEditar={podeEditar} aoErro={erro} />
            )}
            {tela === "config" && (
              <Configuracoes secao={secao} irPara={irParaSecao} podeEditar={podeEditar} eu={eu} itens={itens} aoErro={erro} aoAviso={aviso} />
            )}
          </>
        )}
      </main>

      {itemGaveta && (
        <div className="gaveta-fundo" onMouseDown={() => setGaveta(null)}>
          <aside className="gaveta" role="dialog" aria-label={itemGaveta.titulo} onMouseDown={(e) => e.stopPropagation()}>
            <button className="fechar" onClick={() => setGaveta(null)} aria-label="Fechar">Fechar <kbd>Esc</kbd></button>
            <Detalhe o={itemGaveta} membros={membros} aoMudar={aoMudar} aoErro={erro} podeEditar={podeEditar} />
          </aside>
        </div>
      )}

      <Paleta aberta={paleta} fechar={() => setPaleta(false)} itens={itens} destinos={destinos} aoAbrir={(o) => { if (tela === "triagem") setSelecionado(o.id); else setGaveta(o.id); }} />

      {toast && (
        <div className={`toast ${toast.erro ? "erro" : ""}`} role={toast.erro ? "alert" : "status"}>
          {toast.texto}
        </div>
      )}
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

function Radar(props: {
  itens: Oportunidade[];
  abertas: Oportunidade[];
  horizonte: number;
  setHorizonte: (n: number) => void;
  execucoes: Execucao[];
  desde: number;
  aoAbrir: (o: Oportunidade) => void;
  gaveta: number | null;
  irParaTriagem: (visao: Status) => void;
}) {
  const { itens, abertas, horizonte, setHorizonte, execucoes, desde, aoAbrir, gaveta, irParaTriagem } = props;
  const naLinha = abertas.filter((o) => o.tipo !== "sinal");
  const urgentes = naLinha.filter((o) => {
    const d = diasAte(o.prazo);
    return d !== null && d >= 0 && d <= 14;
  }).length;

  const chegaram = useMemo(
    () =>
      itens
        .filter((o) => o.tipo !== "sinal" && new Date(o.descoberto_em).getTime() >= desde && o.status !== "arquivado")
        .sort((a, b) => b.nota - a.nota || b.descoberto_em.localeCompare(a.descoberto_em)),
    [itens, desde],
  );
  const totalNovos = chegaram.length;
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
      <header className="radar-cabeca">
        <h1>
          {totalNovos === 0
            ? "Nada novo desde a sua última visita"
            : totalNovos === 1
              ? "1 achado novo desde a sua última visita"
              : `${totalNovos} achados novos desde a sua última visita`}
        </h1>
        <p className="lede">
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
                    <span className="mira-nota" aria-label={`Nota ${o.nota} de 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <i key={n} className={n <= o.nota ? "cheia" : ""} />
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="novidades" aria-labelledby="novidades-titulo">
        <header>
          <h2 id="novidades-titulo">Novidades desde a sua última visita</h2>
          {chegaram.length > 6 && <button className="botao-texto" onClick={() => irParaTriagem("novo")}>Ver as {chegaram.length} na Triagem</button>}
        </header>
        {chegaram.length === 0 ? (
          <p className="vazio">Nada novo desde {dataCurta(new Date(desde).toISOString())}. O robô roda todo dia às 7h17.</p>
        ) : (
          <ol className="cartoes">
            {chegaram.slice(0, 6).map((o) => {
              const d = diasAte(o.prazo);
              return (
                <li key={o.id}>
                  <button className={`cartao tipo-${o.tipo}`} onClick={() => aoAbrir(o)}>
                    <span className="cartao-topo">
                      <span className="cartao-tipo">{ROTULO_TIPO[o.tipo]}</span>
                      <span className="mira-nota" aria-label={`Nota ${o.nota} de 5`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <i key={n} className={n <= o.nota ? "cheia" : ""} />
                        ))}
                      </span>
                    </span>
                    <span className="cartao-titulo">{o.titulo}</span>
                    {o.resumo && <span className="cartao-resumo">{o.resumo}</span>}
                    <span className="cartao-pe">
                      {o.financiador && <span>{o.financiador}</span>}
                      {d !== null && d >= 0 && <span className={d <= 14 ? "urgente" : ""}>fecha em {d === 0 ? "hoje" : `${d} ${d === 1 ? "dia" : "dias"}`}</span>}
                      {textoValor(o) && <span>{textoValor(o)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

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
