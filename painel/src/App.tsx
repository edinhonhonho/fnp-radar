import { EsqueletoPagina } from "./Esqueleto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { api, definirGerencia, MODO_DEMO, sb } from "./api";
import { Configuracoes, SECOES_CONFIG, type SecaoConfig } from "./Configuracoes";
import { Detalhe } from "./Detalhe";
import { Conta } from "./Conta";
import { Login } from "./Login";
import { Sinais } from "./Sinais";
import { Atualidade } from "./Atualidade";
import { ConviteApp } from "./ConviteApp";
import { Inicio } from "./Inicio";
import { FILTROS_PADRAO, Triagem, type FiltrosTriagem } from "./Triagem";
import { CURTO_GERENCIA, daGerencia, GERENCIAS, NOME_GERENCIA, type Execucao, type Gerencia, type Membro, type Noticia, type Oportunidade } from "./tipos";

type Tela = "inicio" | "triagem" | "sinais" | "atualidade" | "destaques" | "cidades" | "config";
type Parte = "inicio" | "esq" | "meio" | "dir" | "destaques" | "cidades";
const ehCelular = () => window.matchMedia("(max-width: 860px)").matches;
// Menu de cima: Oportunidades e Notícias são os dois círculos; Sinais é a interseção
// (notícia sobre quem vai pôr dinheiro em mobilidade, ainda sem inscrição).
const SECOES: Array<{ id: Tela; rotulo: string; telas: Tela[]; parte: Parte; dica: string }> = [
  { id: "inicio", rotulo: "Início", telas: ["inicio"], parte: "inicio", dica: "Um pouco de tudo: notícias, prazos e sinais" },
  { id: "triagem", rotulo: "Oportunidades", telas: ["triagem"], parte: "esq", dica: "Editais e prêmios com inscrição" },
  { id: "sinais", rotulo: "Sinais", telas: ["sinais"], parte: "meio", dica: "Entre as duas: notícias de financiadores que ainda não abriram inscrição" },
  { id: "atualidade", rotulo: "Notícias", telas: ["atualidade"], parte: "dir", dica: "Imprensa, governo, leis e normas" },
  // Só no celular: a barra de baixo é feita para ler notícias, então elas ganham três abas.
  { id: "destaques", rotulo: "Destaques", telas: ["destaques"], parte: "destaques", dica: "Destaques da equipe e notícias nota 5" },
  { id: "cidades", rotulo: "Suas cidades", telas: ["cidades"], parte: "cidades", dica: "Notícias das cidades que você acompanha" },
];

function Venn({ parte }: { parte: Parte }) {
  if (parte === "destaques") {
    return (
      <svg className="venn venn-destaques" viewBox="0 0 30 18" aria-hidden>
        <path d="M15 1.2l2.3 4.8 5.2.7-3.8 3.6.9 5.2L15 13l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" className="icone" />
      </svg>
    );
  }
  if (parte === "cidades") {
    return (
      <svg className="venn venn-cidades" viewBox="0 0 30 18" aria-hidden>
        <path d="M15 1.2a5.6 5.6 0 0 0-5.6 5.6c0 4 5.6 10 5.6 10s5.6-6 5.6-10A5.6 5.6 0 0 0 15 1.2Z" className="icone" />
        <circle cx="15" cy="6.8" r="2" className="furo" />
      </svg>
    );
  }
  if (parte === "inicio") {
    return (
      <svg className="venn venn-inicio" viewBox="0 0 30 18" aria-hidden>
        <rect x="4" y="2" width="9" height="14" rx="2" className="cheio" />
        <rect x="16" y="2" width="10" height="6" rx="2" className="aro" />
        <rect x="16" y="10" width="10" height="6" rx="2" className="aro" />
      </svg>
    );
  }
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
  { id: "inicio", rotulo: "Início", tecla: "i" },
  { id: "triagem", rotulo: "Oportunidades", tecla: "o" },
  { id: "sinais", rotulo: "Sinais", tecla: "s" },
  { id: "atualidade", rotulo: "Notícias", tecla: "a" },
  { id: "destaques", rotulo: "Destaques", tecla: "d" },
  { id: "cidades", rotulo: "Suas cidades", tecla: "u" },
  { id: "config", rotulo: "Configurações", tecla: "c" },
];

// Endereços antigos (#fontes, #arquivo) continuam valendo
function lerEndereco(): { tela: Tela; secao: SecaoConfig } {
  const [a, b] = window.location.hash.replace("#", "").split("/");
  if (a === "fontes") return { tela: "config", secao: "paginas" };
  if (a === "arquivo") return { tela: "config", secao: "execucoes" };
  // No celular o app abre direto nas notícias.
  if (a === "radar" || !a) return { tela: ehCelular() ? "atualidade" : "inicio", secao: "paginas" };
  const secao = SECOES_CONFIG.includes(b as SecaoConfig) ? (b as SecaoConfig) : "paginas";
  return { tela: TELAS.some((t) => t.id === a) ? (a as Tela) : "inicio", secao };
}

const CHAVE_GERENCIA = "radar.gerencia";
function gerenciaGuardada(): Gerencia | null {
  try {
    const g = localStorage.getItem(CHAVE_GERENCIA);
    return GERENCIAS.includes(g as Gerencia) ? (g as Gerencia) : null;
  } catch {
    return null;
  }
}

function telaDoEndereco(): Tela {
  return lerEndereco().tela;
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

  if (carregandoSessao) return <main className="conteudo"><EsqueletoPagina tela="inicio" /></main>;
  if (!MODO_DEMO && !sessao) return <Login />;
  const eu = MODO_DEMO ? "edinho@fnp.org.br" : (sessao!.user.email ?? "").toLowerCase();
  const meta = sessao?.user.user_metadata ?? {};
  return <Painel eu={eu} nome={MODO_DEMO ? "Edinho" : meta.full_name ?? meta.name ?? null} foto={meta.avatar_url ?? meta.picture ?? null} />;
}

function Painel({ eu, nome, foto }: { eu: string; nome: string | null; foto: string | null }) {
  const [tela, setTela] = useState<Tela>(telaDoEndereco);
  const [todosItens, setItens] = useState<Oportunidade[]>([]);
  const [todasNoticias, setNoticias] = useState<Noticia[] | null>([]);
  const [todasExecucoes, setExecucoes] = useState<Execucao[]>([]);
  const [gerencia, setGerencia] = useState<Gerencia | null>(gerenciaGuardada);
  const [membros, setMembros] = useState<Membro[]>([]);
  // Só admins mudam alguma coisa; o banco também barra quem não é admin
  const [carregado, setCarregado] = useState(false);
  const [semAcesso, setSemAcesso] = useState(false);
  const [gaveta, setGaveta] = useState<number | null>(null);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [filtros, setFiltros] = useState<FiltrosTriagem>(FILTROS_PADRAO);
  const [horizonte, setHorizonte] = useState(120);
  const [toast, setToast] = useState<{ texto: string; erro?: boolean } | null>(null);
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
      })
      .catch((e) => {
        erro(e.message);
        setCarregado(true);
      });
  }, [erro]);

  // Sem escolha guardada, abre na primeira gerência da pessoa (ou mobilidade).
  const minhas = membros.find((m) => m.email.toLowerCase() === eu.toLowerCase())?.gerencias;
  const gerenciaAtiva: Gerencia = gerencia ?? minhas?.[0] ?? "mobilidade";
  const [cidadeFoco, setCidadeFoco] = useState("");
  const minhasCidades = membros.find((m) => m.email.toLowerCase() === eu.toLowerCase())?.cidades ?? [];
  definirGerencia(gerenciaAtiva);
  const trocarGerencia = useCallback((g: Gerencia) => {
    setGerencia(g);
    setSelecionado(null);
    setGaveta(null);
    try { localStorage.setItem(CHAVE_GERENCIA, g); } catch { /* sem armazenamento: vale só até recarregar */ }
  }, []);
  const itens = useMemo(() => todosItens.filter((o) => daGerencia(o, gerenciaAtiva)), [todosItens, gerenciaAtiva]);
  const noticias = useMemo(() => (todasNoticias ? todasNoticias.filter((n) => daGerencia(n, gerenciaAtiva)) : todasNoticias), [todasNoticias, gerenciaAtiva]);
  const execucoes = useMemo(() => todasExecucoes.filter((x) => daGerencia(x, gerenciaAtiva)), [todasExecucoes, gerenciaAtiva]);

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

  if (semAcesso) {
    return <Login semAcesso email={eu} aoSair={() => sb?.auth.signOut()} />;
  }

  const itemGaveta = itens.find((o) => o.id === gaveta) ?? null;

  return (
    <div className="moldura" data-gerencia={gerenciaAtiva}>
      <a className="pular" href="#conteudo">Pular para o conteúdo</a>
      <header className="topo">
        <div className="marca">
          <a href="#inicio" className="marca-link" onClick={(e) => { e.preventDefault(); irPara(ehCelular() ? "atualidade" : "inicio"); }}>
            <img src="/marca/radar-icone.svg" alt="" />
            <span>Radar</span>
          </a>
          <button
            type="button"
            className="marca-gerencia"
            aria-label={`Gerência: ${NOME_GERENCIA[gerenciaAtiva]}. Toque para trocar para ${NOME_GERENCIA[gerenciaAtiva === "mobilidade" ? "meio_ambiente" : "mobilidade"]}.`}
            onClick={() => trocarGerencia(gerenciaAtiva === "mobilidade" ? "meio_ambiente" : "mobilidade")}
          >
            {CURTO_GERENCIA[gerenciaAtiva]}
            <svg viewBox="0 0 20 20" aria-hidden><path d="M4 7.5h11l-3-3M16 12.5H5l3 3" /></svg>
          </button>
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
                {t.id === "triagem" && novasTriagem > 0 && <span className="contador">{novasTriagem}</span>}
              </a>
            );
          })}
        </nav>
        <div className="topo-fim">
          <div className="troca-gerencia" role="radiogroup" aria-label="Gerência">
            {GERENCIAS.map((g) => (
              <button
                key={g}
                role="radio"
                aria-checked={g === gerenciaAtiva}
                className={`g-${g} ${g === gerenciaAtiva ? "atual" : ""}`}
                title={NOME_GERENCIA[g]}
                onClick={() => trocarGerencia(g)}
              >
                {CURTO_GERENCIA[g]}
              </button>
            ))}
          </div>
          <a
            href="#config"
            className={`botao-config ${tela === "config" ? "atual" : ""}`}
            aria-current={tela === "config" ? "page" : undefined}
            title="Configurações: sites, buscas, réguas e execuções do robô"
            aria-label="Configurações"
            onClick={(e) => {
              e.preventDefault();
              irPara("config");
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden>
              <path d="M10 6.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Zm7 4.3v-2.2l-2-.4a5.6 5.6 0 0 0-.6-1.4l1.2-1.7-1.6-1.6-1.7 1.2c-.4-.3-.9-.5-1.4-.6l-.4-2H8.3l-.4 2c-.5.1-1 .3-1.4.6L4.8 3.8 3.2 5.4l1.2 1.7c-.3.4-.5.9-.6 1.4l-2 .4v2.2l2 .4c.1.5.3 1 .6 1.4l-1.2 1.7 1.6 1.6 1.7-1.2c.4.3.9.5 1.4.6l.4 2h2.2l.4-2c.5-.1 1-.3 1.4-.6l1.7 1.2 1.6-1.6-1.2-1.7c.3-.4.5-.9.6-1.4l2-.4Z" />
            </svg>
          </a>
          <Conta
            eu={eu} gerenciaAtiva={gerenciaAtiva} nome={nome} foto={foto} membros={membros}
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
          <EsqueletoPagina tela={tela} />
        ) : (
          <>
            {tela === "inicio" && (
              <Inicio
                itens={itens} abertas={abertas} noticias={noticias} horizonte={horizonte} setHorizonte={setHorizonte} execucoes={execucoes}
                aoAbrir={abrir} gaveta={gaveta} irPara={irPara} cidades={minhasCidades}
                verCidade={(c) => { setCidadeFoco(c); irPara("atualidade"); }}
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
            {(tela === "atualidade" || tela === "destaques" || tela === "cidades") && (
              <Atualidade key={`${gerenciaAtiva}-${tela}`} visao={tela === "atualidade" ? "todas" : tela} minhasCidades={minhasCidades} cidadeInicial={tela === "atualidade" ? cidadeFoco : ""} aoUsarCidade={() => setCidadeFoco("")} noticias={noticias} setNoticias={(fn) => setNoticias((l) => (l ? fn(l) : l))} podeEditar={podeEditar} aoErro={erro} />
            )}
            {tela === "config" && (
              <Configuracoes key={gerenciaAtiva} secao={secao} irPara={irParaSecao} podeEditar={podeEditar} eu={eu} gerencia={gerenciaAtiva} itens={itens} membros={membros} foto={foto} aoMudarMembros={carregarMembros} aoErro={erro} aoAviso={aviso} />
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

      {carregado && <ConviteApp />}

      {toast && (
        <div className={`toast ${toast.erro ? "erro" : ""}`} role={toast.erro ? "alert" : "status"}>
          {toast.texto}
        </div>
      )}
    </div>
  );
}
