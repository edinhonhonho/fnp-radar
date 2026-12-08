import { useEffect, useState } from "react";
import { Nota } from "./Nota";
import { api } from "./api";
import { dataCurta, dominio, nomeCurto, quandoFoi, textoPrazo, textoValor } from "./formato";
import {
  ROTULO_ABRANGENCIA, ROTULO_ELEGIVEL, ROTULO_TEMA, ROTULO_STATUS, ROTULO_TIPO, rotuloStatus,
  type Historico, type Membro, type Oportunidade, type Status,
} from "./tipos";


interface Props {
  o: Oportunidade;
  membros: Membro[];
  aoMudar: (o: Oportunidade) => void;
  aoErro: (msg: string) => void;
  podeEditar: boolean;
}

export function Detalhe({ o, membros, aoMudar, aoErro, podeEditar }: Props) {
  const [notas, setNotas] = useState(o.anotacoes ?? "");
  const [hist, setHist] = useState<Historico[]>([]);
  // Descartar exige um motivo, que fica nas anotações da equipe.
  const [descartando, setDescartando] = useState(false);
  const [motivo, setMotivo] = useState("");
  useEffect(() => { setDescartando(false); setMotivo(""); }, [o.id]);

  useEffect(() => setNotas(o.anotacoes ?? ""), [o.id, o.anotacoes]);
  useEffect(() => {
    let vivo = true;
    api.historico(o.id).then((h) => vivo && setHist(h)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [o.id, o.atualizado_em]);

  async function mudar(v: Partial<Oportunidade>) {
    if (!podeEditar) return;
    try {
      aoMudar(await api.atualizarOportunidade(o.id, v));
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  function pedirDescarte() {
    if (!podeEditar) return;
    if (o.status === "descartado") return void mudar({ status: "novo" });
    if (notas.trim()) return void mudar({ status: "descartado", anotacoes: notas.trim() });
    setDescartando(true);
  }
  async function confirmarDescarte() {
    const texto = motivo.trim();
    if (!texto) return;
    await mudar({ status: "descartado", anotacoes: texto });
    setDescartando(false);
    setMotivo("");
  }

  const valor = textoValor(o);

  return (
    <article className={`detalhe tipo-${o.tipo}`}>
      <header className="detalhe-cabeca">
        <div className="detalhe-meta">
          <span className={`etiqueta tipo-${o.tipo}`}>{ROTULO_TIPO[o.tipo]}</span>
          <Nota valor={o.nota} grande />
          {o.ocorrencias > 1 && <span className="ecos" title="Quantas vezes o radar encontrou esta oportunidade em lugares diferentes">visto {o.ocorrencias}×</span>}
        </div>
        <h2>{o.titulo}</h2>
        <p className="financiador">{o.financiador ?? "Financiador não identificado"}</p>
        <a className="abrir-site" href={o.url} target="_blank" rel="noreferrer">
          <span className="abrir-site-texto">
            <strong>{o.tipo === "sinal" ? "Ler a notícia no site" : o.tipo === "premio" ? "Ver o prêmio no site" : "Ler o edital no site"}</strong>
            <small>{dominio(o.url)}</small>
          </span>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden>
            <path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M11 4h5v5M16 4l-7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </header>

      <section className="decisao" aria-labelledby={`decisao-${o.id}`}>
        <div className="decisao-cabeca">
          <h3 id={`decisao-${o.id}`}>Decisão da equipe</h3>
          <span className="decisao-estado">
            {o.status === "novo" ? "Ainda sem decisão" : o.status === "arquivado" ? "Arquivada" : rotuloStatus(o.tipo, o.status)}
          </span>
        </div>
        {o.tipo === "sinal" ? (
          <div className="escolhas" role="radiogroup" aria-label="Decisão sobre o sinal">
            {(["avaliando", "descartado"] as Status[]).map((st) => (
              <button
                key={st}
                role="radio"
                aria-checked={o.status === st}
                disabled={!podeEditar}
                className={`escolha s-${st} ${o.status === st ? "marcada" : ""}`}
                onClick={() => (st === "descartado" ? pedirDescarte() : mudar({ status: o.status === st ? "novo" : st }))}
              >
                {st === "avaliando" ? "Acompanhar" : "Sem interesse"}
              </button>
            ))}
          </div>
        ) : (
          <div className="etapas-linha">
            <ol className={`etapas ${o.status === "descartado" ? "apagadas" : ""}`} aria-label="Andamento">
              {(["avaliando", "vai_submeter", "submetido"] as Status[]).map((st, i, todos) => {
                const atual = todos.indexOf(o.status);
                const estado = atual === i ? "atual" : atual > i ? "feita" : "";
                return (
                  <li key={st}>
                    <button
                      aria-pressed={atual === i}
                      disabled={!podeEditar}
                      title={podeEditar ? (atual === i ? "Clique de novo para desfazer" : undefined) : "Só admins mudam a decisão"}
                      className={`etapa ${estado}`}
                      onClick={() => mudar({ status: atual === i ? "novo" : st })}
                    >
                      <span className="etapa-marca" aria-hidden>{estado === "feita" ? "✓" : i + 1}</span>
                      {ROTULO_STATUS[st]}
                    </button>
                  </li>
                );
              })}
            </ol>
            <button
              className={`descartar ${o.status === "descartado" ? "marcado" : ""}`}
              aria-pressed={o.status === "descartado"}
              disabled={!podeEditar}
              onClick={pedirDescarte}
            >
              {o.status === "descartado" ? "Descartado. Desfazer" : "Descartar"}
            </button>
          </div>
        )}
        {descartando && (
          <div className="descartar-motivo" role="group" aria-label="Motivo do descarte">
            <label className="campo">
              <span>Por que descartar? Isso vai para as anotações da equipe.</span>
              <textarea rows={2} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: só aceita ONGs; fora do nosso tema" />
            </label>
            <div className="acoes">
              <button className="botao" onClick={confirmarDescarte} disabled={!motivo.trim()}>Descartar</button>
              <button className="botao-texto" onClick={() => { setDescartando(false); setMotivo(""); }}>Cancelar</button>
            </div>
          </div>
        )}
        <label className="responsavel">
          <span>Responsável</span>
          <select disabled={!podeEditar} value={o.responsavel ?? ""} onChange={(e) => mudar({ responsavel: e.target.value || null })}>
            <option value="">Ninguém ainda</option>
            {membros.map((m) => (
              <option key={m.email} value={m.email}>
                {m.nome || m.email}
              </option>
            ))}
          </select>
        </label>
        {!podeEditar && <p className="so-leitura">Você vê tudo, mas só admins da equipe mudam a decisão, o responsável e as anotações.</p>}
      </section>

      <dl className="fatos">
        <div>
          <dt>Prazo</dt>
          <dd>
            {o.prazo ? <>{dataCurta(o.prazo)} <span className="sutil">({textoPrazo(o.prazo)})</span></> : "Não informado"}
          </dd>
        </div>
        <div>
          <dt>Valor</dt>
          <dd>{valor ?? "Não informado"}</dd>
        </div>
        <div>
          <dt>Quem pode</dt>
          <dd>{o.elegiveis.length ? o.elegiveis.map((e) => ROTULO_ELEGIVEL[e] ?? e).join(", ") : "Não informado"}</dd>
        </div>
        <div>
          <dt>Onde</dt>
          <dd>{ROTULO_ABRANGENCIA[o.abrangencia ?? "indefinida"] ?? o.abrangencia}</dd>
        </div>
      </dl>

      {o.resumo && <p className="resumo">{o.resumo}</p>}
      {o.justificativa && (
        <p className="justificativa">
          <span className="ia-marca">Leitura do agente, nota {o.nota}</span> {o.justificativa}
        </p>
      )}
      {o.temas.length > 0 && (
        <ul className="temas">
          {o.temas.map((t) => (
            <li key={t}>{ROTULO_TEMA[t] ?? t}</li>
          ))}
        </ul>
      )}

      {o.urls_alternativas.length > 0 && (
        <details className="alternativas">
          <summary>Também apareceu em {o.urls_alternativas.length} outro{o.urls_alternativas.length > 1 ? "s" : ""} endereço{o.urls_alternativas.length > 1 ? "s" : ""}</summary>
          <ul>
            {o.urls_alternativas.map((u) => (
              <li key={u}>
                <a href={u} target="_blank" rel="noreferrer">{dominio(u)}</a>
              </li>
            ))}
          </ul>
        </details>
      )}

      <label className="campo">
        <span>Anotações da equipe</span>
        <textarea
          rows={3}
          readOnly={!podeEditar}
          value={notas}
          placeholder={podeEditar ? "Contatos, documentos pedidos, parceiros possíveis…" : "Sem anotações."}
          onChange={(e) => setNotas(e.target.value)}
          onBlur={() => notas !== (o.anotacoes ?? "") && mudar({ anotacoes: notas || null })}
        />
      </label>

      <footer className="rastro">
        <p>
          Encontrado {quandoFoi(o.descoberto_em)} via {o.origem === "busca" ? `busca “${o.consulta ?? ""}”` : o.origem === "rss" ? "feed RSS" : o.origem === "agregador" ? "agregador" : "página monitorada"}.
        </p>
        {hist.length > 0 && (
          <ol>
            {hist.map((h) => (
              <li key={h.id}>
                <strong>{nomeCurto(h.autor)}</strong> {descreverMudanca(h, o.tipo)} <span className="sutil">{quandoFoi(h.em)}</span>
              </li>
            ))}
          </ol>
        )}
      </footer>
    </article>
  );
}

function descreverMudanca(h: Historico, tipo: Oportunidade["tipo"]): string {
  if (h.campo === "status") return `mudou para ${h.para ? rotuloStatus(tipo, h.para as Status) : "—"}`;
  if (h.campo === "responsavel") return h.para ? `passou para ${nomeCurto(h.para)}` : "tirou o responsável";
  if (h.campo === "anotacoes") return "editou as anotações";
  if (h.campo === "prazo") return `prazo ajustado para ${h.para ?? "—"}`;
  return `alterou ${h.campo}`;
}
