import { useEffect, useState } from "react";
import { api } from "./api";
import { dataCurta, dominio, nomeCurto, quandoFoi, textoPrazo, textoValor } from "./formato";
import {
  ROTULO_ABRANGENCIA, ROTULO_ELEGIVEL, ROTULO_TEMA, ROTULO_TIPO, STATUS_DO_TIPO, rotuloStatus,
  type Historico, type Membro, type Oportunidade, type Status,
} from "./tipos";

export const ATALHOS_STATUS: Array<[Status, string]> = [
  ["novo", "n"],
  ["avaliando", "a"],
  ["vai_submeter", "v"],
  ["submetido", "s"],
  ["descartado", "d"],
];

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

  const valor = textoValor(o);

  return (
    <article className={`detalhe tipo-${o.tipo}`}>
      <header className="detalhe-cabeca">
        <div className="detalhe-meta">
          <span className={`etiqueta tipo-${o.tipo}`}>{ROTULO_TIPO[o.tipo]}</span>
          <span className="nota" aria-label={`Nota ${o.nota} de 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <i key={n} className={n <= o.nota ? "cheia" : ""} />
            ))}
            <b aria-hidden>nota {o.nota}</b>
          </span>
          {o.ocorrencias > 1 && <span className="ecos" title="Quantas vezes o radar encontrou esta oportunidade em lugares diferentes">visto {o.ocorrencias}×</span>}
        </div>
        <h2>{o.titulo}</h2>
        <p className="financiador">{o.financiador ?? "Financiador não identificado"}</p>
      </header>

      <section className="decisao" aria-label="Decisão da equipe">
        <div className={`status-botoes n-${STATUS_DO_TIPO[o.tipo].length}`} role="radiogroup" aria-label="Situação">
          {ATALHOS_STATUS.filter(([st]) => STATUS_DO_TIPO[o.tipo].includes(st)).map(([st, tecla]) => (
            <button
              key={st}
              role="radio"
              aria-checked={o.status === st}
              aria-keyshortcuts={podeEditar ? tecla : undefined}
              title={podeEditar ? `Atalho: ${tecla}` : "Só admins mudam a situação"}
              disabled={!podeEditar && o.status !== st}
              className={`status-botao s-${st} ${o.status === st ? "marcado" : ""}`}
              onClick={() => mudar({ status: st })}
            >
              {rotuloStatus(o.tipo, st)}
            </button>
          ))}
        </div>
        <div className="decisao-linha">
          <a className="abrir" href={o.url} target="_blank" rel="noreferrer">
            Abrir em {dominio(o.url)}
          </a>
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
        </div>
        {!podeEditar && <p className="so-leitura">Você vê tudo, mas só admins da equipe mudam situação, responsável e anotações.</p>}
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
