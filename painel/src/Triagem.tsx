import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { ATALHOS_STATUS, Detalhe } from "./Detalhe";
import { dataCurta, diasAte, nomeCurto, quandoFoi, semAcento, textoValor } from "./formato";
import { ROTULO_ABRANGENCIA, ROTULO_ELEGIVEL, ROTULO_TEMA, ROTULO_TIPO, STATUS_DO_TIPO, rotuloStatus, type Membro, type Oportunidade, type Status, type Tipo } from "./tipos";

type Visao = "abertas" | Status | "todas";
type Ordem = "prazo" | "nota" | "recentes";

export interface FiltrosTriagem {
  texto: string;
  tipos: Tipo[];
  visao: Visao;
  notaMin: number;
  tema: string;
  ordem: Ordem;
  meus: boolean;
}

export const FILTROS_PADRAO: FiltrosTriagem = {
  texto: "", tipos: ["edital", "premio", "sinal"], visao: "abertas", notaMin: 0, tema: "", ordem: "prazo", meus: false,
};

const ABERTAS: Status[] = ["novo", "avaliando", "vai_submeter"];

const SITUACOES: Array<[Visao, string]> = [
  ["abertas", "Em aberto"],
  ["novo", "Sem decisão"],
  ["avaliando", "Avaliando ou acompanhando"],
  ["vai_submeter", "Vamos submeter"],
  ["submetido", "Submetidas"],
  ["descartado", "Descartadas ou sem interesse"],
  ["todas", "Todas"],
];

const NOTAS: Array<[number, string]> = [
  [0, "Qualquer nota"],
  [3, "Nota 3 ou mais"],
  [4, "Nota 4 ou mais"],
  [5, "Só nota 5"],
];

// Faixas de prazo que separam a lista quando ela está ordenada por prazo
function faixa(o: Oportunidade): string {
  const d = diasAte(o.prazo);
  if (d === null) return o.tipo === "sinal" ? "Sinais, sem prazo" : "Sem prazo informado";
  if (d < 0) return "Prazo encerrado";
  if (d <= 14) return "Fecha em até 14 dias";
  if (d <= 60) return "Fecha nos próximos 2 meses";
  return "Fecha mais adiante";
}

function prazoRelativo(o: Oportunidade): { grande: string; pequeno: string } {
  const d = diasAte(o.prazo);
  if (d === null) return o.tipo === "sinal" ? { grande: quandoFoi(o.descoberto_em), pequeno: "visto" } : { grande: "—", pequeno: "sem prazo" };
  if (d < 0) return { grande: "encerrou", pequeno: dataCurta(o.prazo) };
  if (d === 0) return { grande: "hoje", pequeno: dataCurta(o.prazo) };
  if (d === 1) return { grande: "amanhã", pequeno: dataCurta(o.prazo) };
  return { grande: `${d} dias`, pequeno: dataCurta(o.prazo) };
}

interface Props {
  itens: Oportunidade[];
  membros: Membro[];
  eu: string;
  filtros: FiltrosTriagem;
  setFiltros: (f: FiltrosTriagem) => void;
  selecionado: number | null;
  setSelecionado: (id: number | null) => void;
  aoMudar: (o: Oportunidade) => void;
  aoErro: (msg: string) => void;
  podeEditar: boolean;
}

export function Triagem({ itens, membros, eu, filtros, setFiltros, selecionado, setSelecionado, aoMudar, aoErro, podeEditar }: Props) {
  const lista = useRef<HTMLOListElement>(null);
  const [mostrarDetalheMovel, setMostrarDetalheMovel] = useState(false);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [guia, setGuia] = useState(() => {
    try { return localStorage.getItem("radar:guia-tipos") !== "fechado"; } catch { return true; }
  });
  const mostrarGuia = (v: boolean) => {
    setGuia(v);
    try { localStorage.setItem("radar:guia-tipos", v ? "aberto" : "fechado"); } catch { /* sem armazenamento */ }
  };

  const filtradas = useMemo(() => {
    const q = semAcento(filtros.texto.trim());
    const r = itens.filter((o) => {
      if (!filtros.tipos.includes(o.tipo)) return false;
      if (filtros.visao === "abertas" ? !ABERTAS.includes(o.status) : filtros.visao !== "todas" && o.status !== filtros.visao) return false;
      if (o.nota < filtros.notaMin) return false;
      if (filtros.tema && !o.temas.includes(filtros.tema)) return false;
      if (filtros.meus && o.responsavel !== eu) return false;
      if (q && !semAcento(`${o.titulo} ${o.financiador ?? ""} ${o.resumo ?? ""} ${o.anotacoes ?? ""}`).includes(q)) return false;
      return true;
    });
    const prazoChave = (o: Oportunidade) => {
      const d = diasAte(o.prazo);
      return d === null ? 99999 : d < 0 ? 100000 - d : d;
    };
    r.sort((a, b) => {
      if (filtros.ordem === "nota") return b.nota - a.nota || prazoChave(a) - prazoChave(b);
      if (filtros.ordem === "recentes") return b.descoberto_em.localeCompare(a.descoberto_em);
      return prazoChave(a) - prazoChave(b) || b.nota - a.nota;
    });
    return r;
  }, [itens, filtros, eu]);

  const atual = filtradas.find((o) => o.id === selecionado) ?? null;

  useEffect(() => {
    if (!atual && filtradas.length && window.innerWidth > 960) setSelecionado(filtradas[0].id);
  }, [atual, filtradas, setSelecionado]);

  useEffect(() => {
    lista.current?.querySelector(`[data-id="${selecionado}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selecionado]);

  // Atalhos de teclado: j/k ou setas navegam, letras mudam o status, Enter abre o link
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (alvo.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const i = filtradas.findIndex((o) => o.id === selecionado);
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const prox = filtradas[Math.min(filtradas.length - 1, i + 1)];
        if (prox) setSelecionado(prox.id);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const ant = filtradas[Math.max(0, i - 1)];
        if (ant) setSelecionado(ant.id);
      } else if ((e.key === "Enter" || e.key === "o") && atual) {
        window.open(atual.url, "_blank", "noopener");
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("busca-triagem")?.focus();
      } else if (atual && podeEditar) {
        const achado = ATALHOS_STATUS.find(([st, t]) => t === e.key && STATUS_DO_TIPO[atual.tipo].includes(st));
        if (achado) {
          e.preventDefault();
          const [status] = achado;
          // ao tirar o item da visão atual, o próximo da lista fica selecionado
          const sai = filtros.visao === "abertas" ? !ABERTAS.includes(status) : filtros.visao !== "todas" && filtros.visao !== status;
          const prox = sai ? filtradas[i + 1] ?? filtradas[i - 1] : null;
          api
            .atualizarOportunidade(atual.id, { status })
            .then((o) => {
              aoMudar(o);
              if (prox) setSelecionado(prox.id);
            })
            .catch((err: Error) => aoErro(err.message));
        }
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [filtradas, selecionado, atual, filtros.visao, aoMudar, aoErro, setSelecionado, podeEditar]);

  const f = (v: Partial<FiltrosTriagem>) => setFiltros({ ...filtros, ...v });
  const contagem = (v: Visao) =>
    itens.filter((o) => (v === "abertas" ? ABERTAS.includes(o.status) : v === "todas" || o.status === v)).length;
  const extras = (filtros.tema ? 1 : 0) + (filtros.notaMin > 0 ? 1 : 0) + (filtros.meus ? 1 : 0);
  const agrupar = filtros.ordem === "prazo";
  const nomeResp = (email: string | null) => {
    if (!email) return null;
    if (email === eu) return "com você";
    const m = membros.find((x) => x.email === email);
    return `com ${(m?.nome || nomeCurto(email)).split(" ")[0]}`;
  };

  return (
    <div className="triagem">
      <div className="triagem-lista">
        {guia && (
          <section className="guia-tipos" aria-label="O que são editais, prêmios e sinais">
            <dl>
              <div>
                <dt className="tipo-edital">Edital</dt>
                <dd>Chamada aberta para enviar um projeto e receber recursos. Tem regras de quem pode concorrer e prazo de inscrição.</dd>
              </div>
              <div>
                <dt className="tipo-premio">Prêmio</dt>
                <dd>Reconhece uma iniciativa que já existe ou já deu resultado. A inscrição também tem prazo e costuma render dinheiro ou visibilidade.</dd>
              </div>
              <div>
                <dt className="tipo-sinal">Sinal</dt>
                <dd>Notícia sobre um financiador que ainda não é uma chamada: um programa novo, um anúncio, uma parceria. Não tem inscrição; vale acompanhar porque pode virar edital.</dd>
              </div>
            </dl>
            <div className="guia-tipos-pe">
              <button onClick={() => mostrarGuia(false)}>Entendi, esconder</button>
            </div>
          </section>
        )}
        <div className="filtros">
          <input
            id="busca-triagem"
            type="search"
            placeholder="Buscar por palavra, financiador ou anotação"
            aria-keyshortcuts="/"
            value={filtros.texto}
            onChange={(e) => f({ texto: e.target.value })}
          />
          <div className="filtros-linha">
            <div className="chips" role="group" aria-label="Tipo">
              {(["edital", "premio", "sinal"] as Tipo[]).map((t) => (
                <button
                  key={t}
                  className={`chip tipo-${t} ${filtros.tipos.includes(t) ? "ligado" : ""}`}
                  aria-pressed={filtros.tipos.includes(t)}
                  onClick={() => f({ tipos: filtros.tipos.includes(t) ? filtros.tipos.filter((x) => x !== t) : [...filtros.tipos, t] })}
                >
                  {ROTULO_TIPO[t]}
                </button>
              ))}
            </div>
            {!guia && (
              <button className="guia-abrir" onClick={() => mostrarGuia(true)}>O que é cada tipo?</button>
            )}
            <button className="mais-filtros" aria-expanded={maisFiltros} onClick={() => setMaisFiltros(!maisFiltros)}>
              Mais filtros{extras > 0 && <span>{extras}</span>}
            </button>
          </div>
          {maisFiltros && (
            <div className="filtros-extra">
              <select aria-label="Tema" value={filtros.tema} onChange={(e) => f({ tema: e.target.value })}>
                <option value="">Todos os temas</option>
                {Object.entries(ROTULO_TEMA).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select aria-label="Nota mínima" value={filtros.notaMin} onChange={(e) => f({ notaMin: Number(e.target.value) })}>
                {NOTAS.map(([n, r]) => (
                  <option key={n} value={n}>{r}</option>
                ))}
              </select>
              <label className="check">
                <input type="checkbox" checked={filtros.meus} onChange={(e) => f({ meus: e.target.checked })} /> Só as que estão comigo
              </label>
            </div>
          )}
        </div>

        <div className="lista-cabeca">
          <label>
            <span className="sr">Situação</span>
            <select value={filtros.visao} onChange={(e) => f({ visao: e.target.value as Visao })}>
              {SITUACOES.map(([v, rotulo]) => (
                <option key={v} value={v}>
                  {rotulo} ({contagem(v)})
                </option>
              ))}
            </select>
          </label>
          <span className="lista-total" aria-live="polite">
            {filtradas.length === contagem(filtros.visao) ? "" : `${filtradas.length} com os filtros`}
          </span>
          <label>
            <span className="sr">Ordenar</span>
            <select value={filtros.ordem} onChange={(e) => f({ ordem: e.target.value as Ordem })}>
              <option value="prazo">Prazo mais perto</option>
              <option value="nota">Maior nota</option>
              <option value="recentes">Encontradas por último</option>
            </select>
          </label>
        </div>

        {filtradas.length === 0 ? (
          <div className="vazio">
            <p>Nenhuma oportunidade com esses filtros.</p>
            <button className="botao-texto" onClick={() => setFiltros(FILTROS_PADRAO)}>Limpar filtros</button>
          </div>
        ) : (
          <ol className="itens" ref={lista}>
            {filtradas.map((o, i) => {
              const d = diasAte(o.prazo);
              const valor = textoValor(o);
              const rel = prazoRelativo(o);
              const grupo = faixa(o);
              const novoGrupo = agrupar && (i === 0 || faixa(filtradas[i - 1]) !== grupo);
              const resp = nomeResp(o.responsavel);
              return (
                <li key={o.id} data-id={o.id}>
                  {novoGrupo && <p className={`grupo ${grupo.startsWith("Fecha em até") ? "urgente" : ""}`}>{grupo}</p>}
                  <button
                    className={`item tipo-${o.tipo} ${o.id === selecionado ? "selecionado" : ""} s-${o.status}`}
                    aria-current={o.id === selecionado ? "true" : undefined}
                    onClick={() => {
                      setSelecionado(o.id);
                      setMostrarDetalheMovel(true);
                    }}
                  >
                    <span className="item-corpo">
                      <span className="item-topo">
                        <span className="item-tipo">{ROTULO_TIPO[o.tipo]}</span>
                        {o.financiador && <span className="item-fin">{o.financiador}</span>}
                      </span>
                      <span className="item-titulo">{o.titulo}</span>
                      {o.resumo && <span className="item-resumo">{o.resumo}</span>}
                      {(() => {
                        const partes = [
                          valor,
                          o.tipo !== "sinal" && o.elegiveis.length ? o.elegiveis.map((x) => ROTULO_ELEGIVEL[x] ?? x).join(", ") : null,
                          o.abrangencia && o.abrangencia !== "indefinida" ? ROTULO_ABRANGENCIA[o.abrangencia] ?? o.abrangencia : null,
                          o.tipo === "sinal" && o.temas.length ? o.temas.slice(0, 2).map((t) => ROTULO_TEMA[t] ?? t).join(", ") : null,
                        ].filter(Boolean) as string[];
                        if (!partes.length && o.status === "novo" && !resp) return null;
                        return (
                          <span className="item-rodape">
                            {o.status !== "novo" && <span className={`item-status s-${o.status}`}>{rotuloStatus(o.tipo, o.status)}</span>}
                            {partes.map((p) => (
                              <span key={p}>{p}</span>
                            ))}
                            {resp && <span className="item-resp">{resp}</span>}
                          </span>
                        );
                      })()}
                    </span>
                    <span className="item-lado">
                      <span className={`item-prazo ${d !== null && d >= 0 && d <= 14 ? "urgente" : ""}`}>{rel.grande}</span>
                      <span className="item-data">{rel.pequeno}</span>
                      <span className="item-nota" title={`Nota ${o.nota} de 5`} aria-label={`Nota ${o.nota} de 5`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <i key={n} className={n <= o.nota ? "cheia" : ""} />
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        <p className="dica-teclado">
          <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
          {podeEditar && (
            <>
              <span><kbd>a</kbd> avaliando</span>
              <span><kbd>v</kbd> vamos submeter</span>
              <span><kbd>d</kbd> descartar</span>
            </>
          )}
          <span><kbd>Enter</kbd> abrir o site</span>
          <span><kbd>/</kbd> buscar</span>
        </p>
      </div>

      <div className={`triagem-detalhe ${mostrarDetalheMovel ? "aberto-movel" : ""}`}>
        {atual ? (
          <>
            <button className="voltar-movel" onClick={() => setMostrarDetalheMovel(false)}>Voltar à lista</button>
            <Detalhe o={atual} membros={membros} aoMudar={aoMudar} aoErro={aoErro} podeEditar={podeEditar} />
          </>
        ) : (
          <div className="vazio">
            <p>Escolha uma oportunidade na lista.</p>
          </div>
        )}
      </div>
    </div>
  );
}

