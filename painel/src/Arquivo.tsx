import { EsqueletoTabela } from "./Esqueleto";
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { mesCurto, quandoFoi } from "./formato";
import { CURTO_GERENCIA, type Execucao, type Oportunidade } from "./tipos";

interface Props {
  parte: "execucoes" | "calendario";
  itens: Oportunidade[];
  aoErro: (msg: string) => void;
}

const ROTULO_EST: Record<string, string> = {
  fontes_ok: "fontes ok",
  buscas: "buscas",
  candidatos: "candidatos",
  triados: "avaliados",
  novas: "novas",
  duplicadas: "duplicadas",
  descartados: "descartados",
};

export function Arquivo({ parte, itens, aoErro }: Props) {
  const [execucoes, setExecucoes] = useState<Execucao[]>([]);
  const [execCarregou, setExecCarregou] = useState(false);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    api.execucoes().then(setExecucoes).catch((e) => aoErro(e.message)).finally(() => setExecCarregou(true));
  }, [aoErro]);

  const meses = useMemo(() => {
    const agora = new Date();
    return Array.from({ length: 12 }, (_, i) => new Date(agora.getFullYear(), agora.getMonth() - 11 + i, 1));
  }, []);

  const matriz = useMemo(() => {
    const chave = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
    const indices = new Map(meses.map((m, i) => [chave(m), i]));
    const porFin = new Map<string, number[]>();
    for (const o of itens) {
      if (!o.financiador || o.tipo === "sinal") continue;
      const i = indices.get(chave(new Date(o.descoberto_em)));
      if (i === undefined) continue;
      const linha = porFin.get(o.financiador) ?? Array(12).fill(0);
      linha[i] += 1;
      porFin.set(o.financiador, linha);
    }
    return [...porFin.entries()]
      .map(([nome, linha]) => ({ nome, linha, total: linha.reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 14);
  }, [itens, meses]);

  const maximo = Math.max(1, ...matriz.flatMap((m) => m.linha));

  const placar = useMemo(() => {
    const ano = Date.now() - 365 * 86400000;
    const doAno = itens.filter((o) => new Date(o.descoberto_em).getTime() > ano);
    return {
      encontradas: doAno.filter((o) => o.tipo !== "sinal").length,
      sinais: doAno.filter((o) => o.tipo === "sinal").length,
      submetidas: itens.filter((o) => o.status === "submetido").length,
      emPreparo: itens.filter((o) => o.status === "vai_submeter").length,
    };
  }, [itens]);

  return (
    <div className="arquivo">

      {parte === "calendario" && (<>
      <p className="lede">Com o tempo, o calendário mostra quando cada financiador costuma abrir chamadas: muitos repetem a época todo ano.</p>
      <dl className="placar">
        <div><dt>Editais e prêmios em 12 meses</dt><dd>{placar.encontradas}</dd></div>
        <div><dt>Sinais em 12 meses</dt><dd>{placar.sinais}</dd></div>
        <div><dt>Em preparo</dt><dd>{placar.emPreparo}</dd></div>
        <div><dt>Submetidas</dt><dd>{placar.submetidas}</dd></div>
      </dl>

      <section className="calendario">
        <h2>Quando cada financiador abriu oportunidades</h2>
        {matriz.length === 0 ? (
          <p className="vazio">O calendário aparece depois de algumas semanas de coleta.</p>
        ) : (
          <div className="cal-rolagem">
            <table className="cal">
              <thead>
                <tr>
                  <th scope="col"><span className="sr">Financiador</span></th>
                  {meses.map((m) => (
                    <th scope="col" key={m.toISOString()}>{mesCurto(m)}{m.getMonth() === 0 ? <small>{m.getFullYear()}</small> : null}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matriz.map(({ nome, linha }) => (
                  <tr key={nome}>
                    <th scope="row">{nome}</th>
                    {linha.map((n, i) => (
                      <td key={i} aria-label={`${nome}, ${mesCurto(meses[i])}: ${n}`}>
                        {n > 0 && (
                          <span
                            className="cal-celula"
                            style={{ "--intensidade": 0.3 + (0.7 * n) / maximo, color: n / maximo > 0.5 ? "#fff" : "var(--asfalto)" } as React.CSSProperties}
                          >
                            {n}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      </>)}

      {parte === "execucoes" && (
      <section className="execucoes">
        {!execCarregou && <EsqueletoTabela />}
        {execCarregou && execucoes.length === 0 && <p className="vazio">Nenhuma execução registrada ainda. A primeira roda às 7h17 ou quando alguém disparar o fluxo no GitHub.</p>}
        <ol>
          {execucoes.map((e) => (
            <li key={e.id} className={`exec exec-${e.status}`}>
              <button onClick={() => setAberta(aberta === e.id ? null : e.id)} aria-expanded={aberta === e.id}>
                <span className="exec-sinal" aria-hidden />
                <span className="exec-quando">{quandoFoi(e.iniciado_em)}</span>
                <span className={`chip-g fixo ligado g-${e.gerencia ?? "mobilidade"}`}>{CURTO_GERENCIA[e.gerencia ?? "mobilidade"]}</span>
                <span className="exec-status">{{ ok: "Tudo certo", parcial: "Com falhas parciais", erro: "Falhou", rodando: "Rodando agora" }[e.status]}</span>
                <span className="exec-num">
                  {Object.entries(ROTULO_EST)
                    .filter(([k]) => e.estatisticas[k] !== undefined)
                    .map(([k, r]) => `${e.estatisticas[k]} ${r}`)
                    .join(", ")}
                </span>
              </button>
              {aberta === e.id && <pre className="exec-log">{e.log || "Sem registro."}</pre>}
            </li>
          ))}
        </ol>
      </section>
      )}
    </div>
  );
}
