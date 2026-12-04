import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { ATALHOS_STATUS, Detalhe } from "./Detalhe";
import { dataCurta, diasAte, quandoFoi, semAcento, textoValor } from "./formato";
import { ROTULO_STATUS, ROTULO_TEMA, ROTULO_TIPO, type Membro, type Oportunidade, type Status, type Tipo } from "./tipos";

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
}

export function Triagem({ itens, membros, eu, filtros, setFiltros, selecionado, setSelecionado, aoMudar, aoErro }: Props) {
  const lista = useRef<HTMLOListElement>(null);
  const [mostrarDetalheMovel, setMostrarDetalheMovel] = useState(false);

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
      } else if (atual) {
        const achado = ATALHOS_STATUS.find(([, t]) => t === e.key);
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
  }, [filtradas, selecionado, atual, filtros.visao, aoMudar, aoErro, setSelecionado]);

  const f = (v: Partial<FiltrosTriagem>) => setFiltros({ ...filtros, ...v });
  const contagem = (v: Visao) =>
    itens.filter((o) => (v === "abertas" ? ABERTAS.includes(o.status) : v === "todas" || o.status === v)).length;

  return (
    <div className="triagem">
      <div className="triagem-lista">
        <div className="filtros">
          <input
            id="busca-triagem"
            type="search"
            placeholder="Filtrar por palavra, financiador, anotação…  ( / )"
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
            <select aria-label="Situação" value={filtros.visao} onChange={(e) => f({ visao: e.target.value as Visao })}>
              <option value="abertas">Em aberto ({contagem("abertas")})</option>
              {(Object.keys(ROTULO_STATUS) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS[s]} ({contagem(s)})
                </option>
              ))}
              <option value="todas">Todas ({contagem("todas")})</option>
            </select>
            <select aria-label="Tema" value={filtros.tema} onChange={(e) => f({ tema: e.target.value })}>
              <option value="">Todos os temas</option>
              {Object.entries(ROTULO_TEMA).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="filtros-linha">
            <label className="nota-min">
              <span>Nota mínima {filtros.notaMin}</span>
              <input type="range" min={0} max={5} value={filtros.notaMin} onChange={(e) => f({ notaMin: Number(e.target.value) })} />
            </label>
            <label className="check">
              <input type="checkbox" checked={filtros.meus} onChange={(e) => f({ meus: e.target.checked })} /> Só as minhas
            </label>
            <select aria-label="Ordenar" value={filtros.ordem} onChange={(e) => f({ ordem: e.target.value as Ordem })}>
              <option value="prazo">Por prazo</option>
              <option value="nota">Por nota</option>
              <option value="recentes">Recentes</option>
            </select>
          </div>
        </div>

        {filtradas.length === 0 ? (
          <div className="vazio">
            <p>Nada por aqui com esses filtros.</p>
            <button className="botao-texto" onClick={() => setFiltros(FILTROS_PADRAO)}>Limpar filtros</button>
          </div>
        ) : (
          <ol className="itens" ref={lista}>
            {filtradas.map((o) => {
              const d = diasAte(o.prazo);
              const valor = textoValor(o);
              return (
                <li key={o.id} data-id={o.id}>
                  <button
                    className={`item tipo-${o.tipo} ${o.id === selecionado ? "selecionado" : ""} s-${o.status}`}
                    onClick={() => {
                      setSelecionado(o.id);
                      setMostrarDetalheMovel(true);
                    }}
                  >
                    <span className="item-trilho" aria-hidden />
                    <span className="item-corpo">
                      <span className="item-titulo">{o.titulo}</span>
                      <span className="item-meta">
                        {[o.financiador ?? ROTULO_TIPO[o.tipo], valor].filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <span className="item-lado">
                      <span className={`item-prazo ${d !== null && d >= 0 && d <= 14 ? "urgente" : ""}`}>
                        {o.prazo ? dataCurta(o.prazo) : o.tipo === "sinal" ? quandoFoi(o.descoberto_em) : "—"}
                      </span>
                      <span className="item-nota">{o.nota}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        <p className="dica-teclado">
          <span><kbd>j</kbd> <kbd>k</kbd> navegar</span> <span><kbd>a</kbd> avaliando</span> <span><kbd>v</kbd> submeter</span> <span><kbd>d</kbd> descartar</span> <span><kbd>Enter</kbd> abrir</span>
        </p>
      </div>

      <div className={`triagem-detalhe ${mostrarDetalheMovel ? "aberto-movel" : ""}`}>
        {atual ? (
          <>
            <button className="voltar-movel" onClick={() => setMostrarDetalheMovel(false)}>Voltar à lista</button>
            <Detalhe o={atual} membros={membros} aoMudar={aoMudar} aoErro={aoErro} />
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

