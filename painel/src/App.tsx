import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { api, MODO_DEMO, sb } from "./api";
import { Configuracoes, type SecaoConfig } from "./Configuracoes";
import { Detalhe } from "./Detalhe";
import { Conta } from "./Conta";
import { dataCurta, diasAte, quandoFoi, textoValor } from "./formato";
import { Varredura } from "./Varredura";
import { Login } from "./Login";
import { Paleta, type Destino } from "./Paleta";
import { Sinais } from "./Sinais";
import { FILTROS_PADRAO, Triagem, type FiltrosTriagem } from "./Triagem";
import { ROTULO_STATUS, ROTULO_TIPO, type Execucao, type Membro, type Oportunidade, type Status } from "./tipos";

type Tela = "radar" | "triagem" | "sinais" | "config";
const TELAS: Array<{ id: Tela; rotulo: string; tecla: string }> = [
  { id: "radar", rotulo: "Radar", tecla: "r" },
  { id: "triagem", rotulo: "Triagem", tecla: "t" },
  { id: "sinais", rotulo: "Sinais", tecla: "s" },
  { id: "config", rotulo: "Configurações", tecla: "c" },
];
const SECOES_CONFIG: SecaoConfig[] = ["paginas", "buscas", "regua", "execucoes", "calendario"];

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
    Promise.all([api.oportunidades(), api.membros(), api.execucoes()])
      .then(([o, m, ex]) => {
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
  const abertas = useMemo(() => itens.filter((o) => ["novo", "avaliando", "vai_submeter"].includes(o.status)), [itens]);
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
          <span>Radar de editais</span>
        </div>
        <nav aria-label="Telas" className="abas-topo">
          {TELAS.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className={tela === t.id ? "atual" : ""}
              aria-current={tela === t.id ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                irPara(t.id);
              }}
            >
              {t.rotulo}
              {t.id === "triagem" && novasTriagem > 0 && <span className="contador">{novasTriagem}</span>}
            </a>
          ))}
        </nav>
        <div className="topo-fim">
          <button className="atalho-paleta" onClick={() => setPaleta(true)}>
            <span>Procurar</span> <kbd>Ctrl K</kbd>
          </button>
          <Conta
            eu={eu} nome={nome} foto={foto} membros={membros}
            aoMudar={carregarMembros} aoErro={erro}
            aoSair={() => (sb ? sb.auth.signOut() : aviso("No modo demonstração não há sessão para encerrar."))}
          />
        </div>
      </header>

      <main id="conteudo" className={`conteudo tela-${tela}`}>
        {MODO_DEMO && (
          <p className="faixa-demo">
            Modo demonstração: dados fictícios. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para usar o banco real.
          </p>
        )}
        {!carregado ? (
          <div className="carregando" aria-busy>Carregando oportunidades…</div>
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
        .filter((o) => new Date(o.descoberto_em).getTime() >= desde && o.status !== "arquivado")
        .sort((a, b) => b.nota - a.nota || b.descoberto_em.localeCompare(a.descoberto_em)),
    [itens, desde],
  );
  const totalNovos = chegaram.length;
  const proximos = useMemo(
    () =>
      naLinha
        .map((o) => ({ o, d: diasAte(o.prazo) }))
        .filter((p): p is { o: Oportunidade; d: number } => p.d !== null && p.d >= 0)
        .sort((a, b) => a.d - b.d)
        .slice(0, 6),
    [naLinha],
  );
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
      sinais: abertas.length - naLinha.length,
      encerrados,
      alem,
      decididos: itens.filter((o) => !["novo", "avaliando", "vai_submeter", "arquivado"].includes(o.status)).length,
    };
  }, [itens, abertas, naLinha, horizonte]);
  const noRadar = naLinha.length - fora.encerrados - fora.alem;
  const ultima = execucoes[0];
  const e = ultima?.estatisticas ?? {};
  const etapas = [
    { n: e.fontes_ok ?? e.fontes ?? 0, rotulo: "páginas de financiadores lidas" },
    { n: e.buscas ?? 0, rotulo: "buscas na web" },
    { n: e.triados ?? 0, rotulo: "textos avaliados pela IA" },
    { n: e.novas ?? 0, rotulo: "oportunidades novas salvas" },
  ];

  return (
    <div className="radar">
      <header className="radar-cabeca">
        <div>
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
        </div>
        <div className="horizonte" role="radiogroup" aria-label="Alcance do radar">
          {[60, 120, 180].map((h) => (
            <button key={h} role="radio" aria-checked={horizonte === h} onClick={() => setHorizonte(h)}>
              {h} dias
            </button>
          ))}
        </div>
      </header>

      <div className="radar-palco">
        <Varredura
          itens={naLinha}
          horizonte={horizonte}
          aoAbrir={aoAbrir}
          selecionado={gaveta}
          rodape={
            <div className="fora-do-radar">
              <p>
                <strong>{noRadar} no radar.</strong>{" "}
                {fora.sinais + fora.encerrados + fora.alem + fora.decididos === 0 ? "Nada ficou de fora." : "Fora dele:"}
              </p>
              <ul>
                {fora.sinais > 0 && (
                  <li>
                    {fora.sinais} {fora.sinais === 1 ? "sinal, que não tem prazo" : "sinais, que não têm prazo"}. <a href="#sinais">Ver sinais</a>
                  </li>
                )}
                {fora.alem > 0 && (
                  <li>
                    {fora.alem} {fora.alem === 1 ? "fecha" : "fecham"} depois de {horizonte} dias.{" "}
                    {horizonte < 180 && <button onClick={() => setHorizonte(180)}>Ampliar para 180 dias</button>}
                  </li>
                )}
                {fora.encerrados > 0 && (
                  <li>
                    {fora.encerrados} com prazo já encerrado. <button onClick={() => irParaTriagem("novo")}>Revisar na Triagem</button>
                  </li>
                )}
                {fora.decididos > 0 && (
                  <li>
                    {fora.decididos} já {fora.decididos === 1 ? "decidido" : "decididos"} pela equipe (submetidos ou descartados).
                  </li>
                )}
              </ul>
            </div>
          }
        />

        <aside className="agente">
          <section className={`esteira exec-${ultima?.status ?? "nenhuma"}`} aria-label="Última varredura do agente">
            <h2>
              <span className="agente-luz" aria-hidden />
              {ultima ? `Última varredura ${quandoFoi(ultima.iniciado_em)}` : "O agente ainda não rodou"}
            </h2>
            <ol>
              {etapas.map((et) => (
                <li key={et.rotulo}>
                  <span className="esteira-num">{et.n}</span>
                  <span className="esteira-rotulo">{et.rotulo}</span>
                </li>
              ))}
            </ol>
            <p className="esteira-pe">
              {ultima && ultima.status !== "ok" && <><strong className="urgente">Rodou com falhas.</strong> Veja o registro no Arquivo. </>}
              Próxima varredura {proximaExecucao()}, às 7h17.
            </p>
          </section>

          <section className="mesa">
            <h2>Na mesa da equipe</h2>
            <ol className="funil">
              {FUNIL.map((s) => (
                <li key={s}>
                  <button onClick={() => irParaTriagem(s)}>
                    <span className="funil-num">{itens.filter((o) => o.status === s).length}</span>
                    <span className="funil-nome">{ROTULO_STATUS[s]}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <div className="radar-baixo">
        <section className="chegaram">
          <h2>Achados desde sua última visita</h2>
          {chegaram.length === 0 ? (
            <p className="vazio">Nada novo desde {dataCurta(new Date(desde).toISOString())}. O agente roda todo dia às 7h17.</p>
          ) : (
            <ol>
              {chegaram.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <button className={`chegou tipo-${o.tipo}`} onClick={() => aoAbrir(o)}>
                    <span className={`etiqueta tipo-${o.tipo}`}>{ROTULO_TIPO[o.tipo]}</span>
                    <span className="chegou-titulo">{o.titulo}</span>
                    <span className="chegou-meta">
                      {[o.financiador, o.prazo && `prazo ${dataCurta(o.prazo)}`, textoValor(o)].filter(Boolean).join(", ")}
                    </span>
                    <span className="chegou-nota" aria-label={`nota ${o.nota} de 5`}>{o.nota}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="proximos">
          <h2>Prazos mais próximos</h2>
          {proximos.length === 0 ? (
            <p className="vazio">Nenhum prazo informado nas oportunidades abertas.</p>
          ) : (
            <ol>
              {proximos.map(({ o, d }) => (
                <li key={o.id}>
                  <button className={`proximo tipo-${o.tipo} ${d <= 14 ? "perto" : ""}`} onClick={() => aoAbrir(o)}>
                    <span className="proximo-dias"><strong>{d}</strong> {d === 1 ? "dia" : "dias"}</span>
                    <span className="proximo-titulo">{o.titulo}</span>
                    <span className="proximo-meta">{o.financiador ?? ROTULO_TIPO[o.tipo]}, {dataCurta(o.prazo)}</span>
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
