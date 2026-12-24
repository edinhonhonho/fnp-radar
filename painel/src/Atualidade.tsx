import { useEffect, useMemo, useRef, useState } from "react";
import { Nota } from "./Nota";
import { api, gerenciaDaVez } from "./api";
import { MarcaRecorte } from "./MarcaRecorte";
import { SeletorMovel } from "./SeletorMovel";
import { semAcento } from "./formato";
import { noticiasDasCidades, separarCidade } from "./cidades";
import { NOME_UF, ROTULO_CATEGORIA, ROTULO_ESCOPO, ROTULO_TEMA, type Categoria, type Escopo, type Noticia } from "./tipos";

export type VisaoNoticias = "todas" | "destaques" | "cidades";

interface Props {
  /** No celular a página de notícias vira três abas: todas, destaques e as cidades da pessoa. */
  visao?: VisaoNoticias;
  minhasCidades?: string[];
  /** Cidade escolhida no Início: abre a página já filtrada por ela, com um mês de notícias. */
  cidadeInicial?: string;
  aoUsarCidade?: () => void;
  noticias: Noticia[] | null;
  setNoticias: (fn: (lista: Noticia[]) => Noticia[]) => void;
  podeEditar: boolean;
  aoErro: (msg: string) => void;
}

// Brasil em grade: cada estado é uma casa, na posição aproximada do mapa (coluna, linha).
const GRADE: Array<[string, number, number]> = [
  ["RR", 2, 0], ["AP", 4, 0],
  ["AM", 1, 1], ["PA", 3, 1], ["MA", 4, 1], ["CE", 5, 1], ["RN", 6, 1],
  ["AC", 0, 2], ["RO", 1, 2], ["MT", 2, 2], ["TO", 3, 2], ["PI", 4, 2], ["PE", 5, 2], ["PB", 6, 2],
  ["MS", 2, 3], ["GO", 3, 3], ["DF", 4, 3], ["BA", 5, 3], ["AL", 6, 3],
  ["SP", 3, 4], ["MG", 4, 4], ["ES", 5, 4], ["SE", 6, 4],
  ["PR", 3, 5], ["RJ", 4, 5],
  ["SC", 3, 6],
  ["RS", 3, 7],
];

const ESFERAS: Escopo[] = ["federal", "estadual", "municipal", "internacional"];
const CATEGORIAS: Categoria[] = ["imprensa", "governo", "norma"];
const PERIODOS = [1, 7, 30];

const PRIORIDADES: Array<[number, string]> = [
  [5, "Ler hoje"],
  [4, "Ler esta semana"],
  [3, "Vale conhecer"],
  [0, "Se sobrar tempo"],
];
const faixa = (nota: number) => PRIORIDADES.find(([min]) => nota >= min)!;

const fmtDia = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const fmtHora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

function quando(n: Noticia): Date {
  return new Date(n.publicado_em ?? n.descoberto_em);
}

function rotuloDia(d: Date): string {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dia = new Date(d);
  dia.setHours(0, 0, 0, 0);
  const dif = Math.round((hoje.getTime() - dia.getTime()) / 86400000);
  if (dif <= 0) return "Hoje";
  if (dif === 1) return "Ontem";
  const t = fmtDia.format(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function lugar(n: Noticia): string | null {
  if (n.municipio && n.uf) return `${n.municipio}, ${n.uf}`;
  if (n.uf) return NOME_UF[n.uf] ?? n.uf;
  return null;
}

interface Filtros {
  texto: string;
  esferas: Escopo[];
  categorias: Categoria[];
  uf: string;
  municipio: string;
  cidade: string;
  /** Na aba Suas cidades: as cidades marcadas no seletor. Vazio quer dizer todas as da pessoa. */
  cidadesSel: string[];
  tema: string;
  assunto: "" | "seguranca" | "mobilidade";
  dias: number;
  destaques: boolean;
  ordem: "prioridade" | "recentes";
}

const PADRAO: Filtros = { texto: "", esferas: [], categorias: [], uf: "", municipio: "", cidade: "", cidadesSel: [], tema: "", assunto: "", dias: 1, destaques: false, ordem: "prioridade" };

const TITULO_VISAO: Record<VisaoNoticias, { titulo: string; lede: string }> = {
  todas: {
    titulo: "Notícias",
    lede: "O que saiu sobre mobilidade urbana e segurança viária na imprensa, nos sites de governo e no Congresso, separado por esfera de governo. Atualiza todo dia às 7h17 e ao meio-dia.",
  },
  destaques: {
    titulo: "Destaques",
    lede: "O que a equipe marcou como destaque e as notícias nota 5, as que valem ler hoje.",
  },
  cidades: {
    titulo: "Suas cidades",
    lede: "Notícias que citam as cidades de interesse que você escolheu no menu da sua foto.",
  },
};

export function Atualidade({ visao = "todas", minhasCidades = [], cidadeInicial = "", aoUsarCidade, noticias, setNoticias, podeEditar, aoErro }: Props) {
  const [f, setF] = useState<Filtros>(() =>
    cidadeInicial ? { ...PADRAO, cidade: cidadeInicial, dias: 30 } : PADRAO,
  );
  useEffect(() => { if (cidadeInicial) aoUsarCidade?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mudar = (v: Partial<Filtros>) => setF((x) => ({ ...x, ...v }));
  // No celular o mapa e os filtros ficam recolhidos para a lista de notícias vir primeiro.
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [infoAberta, setInfoAberta] = useState(false);

  // O período padrão é sempre as últimas 24 horas; quem quer mais amplia no seletor.
  const periodoAuto = useRef(false);
  const escolher = (v: Partial<Filtros>) => {
    periodoAuto.current = false;
    mudar(v);
  };
  const seguranca = (n: Noticia) => n.temas.includes("seguranca_viaria");
  const comAssunto = gerenciaDaVez() === "mobilidade";

  // Primeiro o período e a busca; as contagens dos filtros saem daqui, para mostrar quanto cada opção traria.
  const idsDasCidades = useMemo(
    () => (visao === "cidades" && noticias ? new Set(noticiasDasCidades(noticias, f.cidadesSel.length ? f.cidadesSel : minhasCidades).map((n) => n.id)) : null),
    [visao, noticias, minhasCidades, f.cidadesSel],
  );
  const baseTodas = useMemo(() => {
    if (!noticias) return [];
    const limite = Date.now() - f.dias * 86400000;
    const termo = semAcento(f.texto.trim());
    return noticias.filter((n) => {
      if (quando(n).getTime() < limite) return false;
      if (f.destaques && !n.destaque) return false;
      if (visao === "destaques" && !(n.destaque || n.nota >= 5)) return false;
      if (idsDasCidades && !idsDasCidades.has(n.id)) return false;
      if (f.tema && !n.temas.includes(f.tema)) return false;
      if (f.cidade && noticiasDasCidades([n], [f.cidade]).length === 0) return false;
      if (termo && !semAcento(`${n.titulo} ${n.resumo ?? ""} ${n.veiculo ?? ""} ${n.municipio ?? ""}`).includes(termo)) return false;
      return true;
    });
  }, [noticias, f.dias, f.destaques, f.tema, f.texto, f.cidade, visao, idsDasCidades]);

  const base = useMemo(
    () => baseTodas.filter((n) => !comAssunto || f.assunto === "" || (f.assunto === "seguranca") === seguranca(n)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseTodas, f.assunto, comAssunto],
  );
  const nSeguranca = baseTodas.filter(seguranca).length;
  const porAssunto = { "": baseTodas.length, seguranca: nSeguranca, mobilidade: baseTodas.length - nSeguranca };

  const passa = (n: Noticia, ignorar: "esfera" | "categoria" | "uf" | null) =>
    (ignorar === "esfera" || f.esferas.length === 0 || f.esferas.includes(n.escopo)) &&
    (ignorar === "categoria" || f.categorias.length === 0 || f.categorias.includes(n.categoria)) &&
    (ignorar === "uf" || !f.uf || n.uf === f.uf) &&
    (ignorar === "uf" || !f.municipio || n.municipio === f.municipio);

  const lista = useMemo(
    () =>
      base
        .filter((n) => passa(n, null))
        .sort((a, b) => (f.ordem === "prioridade" ? b.nota - a.nota : 0) || quando(b).getTime() - quando(a).getTime()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, f.esferas, f.categorias, f.uf, f.municipio, f.ordem],
  );

  const contar = <K extends string>(chaves: K[], campo: (n: Noticia) => K, ignorar: "esfera" | "categoria") => {
    const c = Object.fromEntries(chaves.map((k) => [k, 0])) as Record<K, number>;
    for (const n of base) if (passa(n, ignorar) && campo(n) in c) c[campo(n)]++;
    return c;
  };
  const porEsfera = contar(ESFERAS, (n) => n.escopo, "esfera");
  const porCategoria = contar(CATEGORIAS, (n) => n.categoria, "categoria");
  const porUf = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of base) if (n.uf && passa(n, "uf")) c[n.uf] = (c[n.uf] ?? 0) + 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, f.esferas, f.categorias]);
  const maxUf = Math.max(1, ...Object.values(porUf));
  const cidades = useMemo(() => {
    if (!f.uf) return [];
    const c = new Map<string, number>();
    for (const n of base) if (n.uf === f.uf && n.municipio && passa(n, "uf")) c.set(n.municipio, (c.get(n.municipio) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, f.uf, f.esferas, f.categorias]);

  const grupos = useMemo(() => {
    const g: Array<[string, Noticia[]]> = [];
    for (const n of lista) {
      const r = f.ordem === "prioridade" ? faixa(n.nota)[1] : rotuloDia(quando(n));
      const ultimo = g[g.length - 1];
      if (ultimo && ultimo[0] === r) ultimo[1].push(n);
      else g.push([r, [n]]);
    }
    return g;
  }, [lista, f.ordem]);

  const alternar = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const temFiltro = JSON.stringify({ ...f, dias: 0, ordem: "" }) !== JSON.stringify({ ...PADRAO, dias: 0, ordem: "" });

  async function destacar(n: Noticia) {
    if (!podeEditar) return;
    try {
      const nova = await api.destacarNoticia(n.id, !n.destaque);
      setNoticias((l) => l.map((x) => (x.id === n.id ? { ...x, ...nova } : x)));
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  if (noticias === null) {
    return (
      <div className="atualidade">
        <header className="pagina-cabeca">
          <h1>{TITULO_VISAO[visao].titulo}</h1>
        </header>
        <div className="vazio">
          <p>
            A seção ainda não foi ligada no banco. Um admin precisa rodar o arquivo <code>supabase/atualidade.sql</code> no SQL Editor do
            Supabase. As notícias aparecem depois da próxima rodada do robô.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="atualidade">
      <header className="pagina-cabeca">
        <div className="titulo-linha">
          <h1>{TITULO_VISAO[visao].titulo}</h1>
          <button type="button" className="info-movel" aria-label="Sobre esta página" aria-expanded={infoAberta} onClick={() => setInfoAberta((v) => !v)}>
            <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="8" /><path d="M10 9v5M10 6.2v.1" /></svg>
          </button>
        </div>
        <p className={`lede ${infoAberta ? "aberto" : ""}`}>{TITULO_VISAO[visao].lede}</p>
      </header>

      <div className={`atualidade-corpo ${filtrosAbertos ? "filtros-abertos" : ""}`}>
        <aside className={`atualidade-onde ${filtrosAbertos ? "aberto" : ""}`} aria-label="Filtrar por lugar">
          <div className="onde-cabeca">
            <h2>Onde</h2>
            {f.uf ? (
              <button className="limpar" onClick={() => mudar({ uf: "", municipio: "" })}>Todo o Brasil</button>
            ) : (
              <span>Clique num estado</span>
            )}
          </div>
          <div className="mapa-uf" role="group" aria-label="Notícias por estado">
              {GRADE.map(([uf, x, y]) => {
                const n = f.uf === uf && f.municipio ? lista.length : porUf[uf] ?? 0;
                const apagado = !!f.uf && f.uf !== uf;
                const forca = n ? 0.18 + 0.82 * (n / maxUf) : 0;
                return (
                  <button
                    key={uf}
                    style={{ gridColumn: x + 1, gridRow: y + 1, ["--forca" as string]: forca }}
                    className={`${n ? "com" : ""} ${forca > 0.55 ? "escuro" : ""} ${f.uf === uf ? "marcado" : ""} ${apagado ? "apagado" : ""}`}
                    aria-pressed={f.uf === uf}
                    aria-label={`${NOME_UF[uf]}: ${n} ${n === 1 ? "notícia" : "notícias"}`}
                    title={`${NOME_UF[uf]}: ${n}`}
                    disabled={!n && f.uf !== uf}
                    onClick={() => mudar({ uf: f.uf === uf ? "" : uf, municipio: "" })}
                  >
                    <span className="mapa-sigla">{uf}</span>
                    {n > 0 && <span className="mapa-num">{n}</span>}
                  </button>
                );
              })}
          </div>
          {f.uf && (
            <label className="onde-cidade">
              <span>{NOME_UF[f.uf]}</span>
              <select aria-label="Município" value={f.municipio} onChange={(e) => mudar({ municipio: e.target.value })}>
                <option value="">Todas as cidades</option>
                {cidades.map(([c, n]) => (
                  <option key={c} value={c}>{c} ({n})</option>
                ))}
              </select>
            </label>
          )}
          <div className="filtros-lateral">
          {comAssunto && (
            <div className="grupo-filtro" role="group" aria-label="Assunto">
              <span className="grupo-rotulo">Assunto</span>
              {([["seguranca", "Segurança viária"], ["mobilidade", "Mobilidade"]] as const).map(([k, rot]) => (
                <button key={k} className="opcao" aria-pressed={f.assunto === k} onClick={() => mudar({ assunto: f.assunto === k ? "" : k })}>
                  {rot}
                  <span>{porAssunto[k]}</span>
                </button>
              ))}
            </div>
          )}
          <div className="grupo-filtro" role="group" aria-label="Esfera">
            <span className="grupo-rotulo">Esfera</span>
            {ESFERAS.map((e) => (
              <button key={e} className={`opcao esfera-${e}`} aria-pressed={f.esferas.includes(e)} onClick={() => mudar({ esferas: alternar(f.esferas, e) })}>
                <i aria-hidden />
                {ROTULO_ESCOPO[e]}
                <span>{porEsfera[e]}</span>
              </button>
            ))}
          </div>
          <div className="grupo-filtro" role="group" aria-label="Fonte">
            <span className="grupo-rotulo">Fonte</span>
            {CATEGORIAS.map((c) => (
              <button key={c} className="opcao" aria-pressed={f.categorias.includes(c)} onClick={() => mudar({ categorias: alternar(f.categorias, c) })}>
                {ROTULO_CATEGORIA[c]}
                <span>{porCategoria[c]}</span>
              </button>
            ))}
          </div>
          </div>
        </aside>


        <section className="noticias" aria-label="Notícias">
          {visao === "cidades" && minhasCidades.length > 0 && (
            <div className="cidade-minhas">
              <span>Cidade</span>
              <select className="cidade-nativo" value={f.cidadesSel.length === 1 ? f.cidadesSel[0] : ""} onChange={(e) => mudar({ cidadesSel: e.target.value ? [e.target.value] : [] })}>
                <option value="">Todas as minhas cidades ({minhasCidades.length})</option>
                {minhasCidades.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <SeletorMovel
                className="cidade-movel"
                titulo="Suas cidades"
                valor=""
                opcoes={minhasCidades.map((c) => ({ valor: c, rotulo: c }))}
                multiplo={{ valores: f.cidadesSel, aoMudar: (v) => mudar({ cidadesSel: v }), rotuloTodas: `Todas as minhas cidades (${minhasCidades.length})` }}
                aoEscolher={() => {}}
              />
            </div>
          )}
          <div className="atualidade-barra" aria-label="Filtros">
            <div className="barra-linha">
              <input type="search" placeholder="Buscar" value={f.texto} onChange={(e) => mudar({ texto: e.target.value })} />
              <SeletorMovel
                className="dias-movel"
                titulo="Período das notícias"
                valor={String(f.dias)}
                opcoes={[...new Set([1, 7, 14, 30, f.dias])].sort((x, y) => x - y).map((d) => ({ valor: String(d), rotulo: d === 1 ? "Últimas 24 horas" : `Últimos ${d} dias` }))}
                resumo={f.dias === 1 ? "24 horas" : `${f.dias} dias`}
                aoEscolher={(v) => escolher({ dias: Number(v) })}
              />
              <div className="filtros-extra">
                <div className="filtros-extra-cab">
                  <strong>Filtros</strong>
                  {temFiltro && <button type="button" className="botao-texto" onClick={() => setF({ ...PADRAO, dias: f.dias, ordem: f.ordem })}>Limpar</button>}
                </div>
                <div className="campo-seletor">
                  <span>Tema</span>
                  <SeletorMovel
                    className="tema-movel"
                    titulo="Tema"
                    valor={f.tema}
                    opcoes={[{ valor: "", rotulo: "Todos os temas" }, ...Object.entries(ROTULO_TEMA).filter(([k]) => k !== "outro").map(([k, v]) => ({ valor: k, rotulo: v }))]}
                    aoEscolher={(v) => mudar({ tema: v })}
                  />
                </div>
                <div className="grupo-filtro" role="radiogroup" aria-label="Ordem">
                  <span className="grupo-rotulo">Ordenar por</span>
                  <button className="opcao" role="radio" aria-checked={f.ordem === "prioridade"} onClick={() => mudar({ ordem: "prioridade" })}>Prioridade</button>
                  <button className="opcao" role="radio" aria-checked={f.ordem === "recentes"} onClick={() => mudar({ ordem: "recentes" })}>Mais recentes</button>
                </div>
                {visao === "todas" && (
                  <div className="grupo-filtro">
                    <span className="grupo-rotulo">Mostrar</span>
                    <button className="opcao" aria-pressed={f.destaques} onClick={() => mudar({ destaques: !f.destaques })}>Só destaques da equipe</button>
                  </div>
                )}
              </div>
              <button type="button" className="botao-filtros-movel" aria-expanded={filtrosAbertos} aria-label={filtrosAbertos ? "Esconder filtros" : "Mostrar filtros"} onClick={() => setFiltrosAbertos((v) => !v)}>
                <svg viewBox="0 0 20 20" aria-hidden><path d="M3 5.5h14M6 10h8M8.5 14.5h3" /></svg>
                {temFiltro && <i aria-hidden />}
              </button>
              <select aria-label="Tema" value={f.tema} onChange={(e) => mudar({ tema: e.target.value })}>
                <option value="">Todos os temas</option>
                {Object.entries(ROTULO_TEMA).filter(([k]) => k !== "outro").map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <div className="periodo" role="radiogroup" aria-label="Período">
                {(PERIODOS.includes(f.dias) ? PERIODOS : [...PERIODOS, f.dias].sort((x, y) => x - y)).map((d) => (
                  <button key={d} role="radio" aria-checked={f.dias === d} onClick={() => escolher({ dias: d })}>
                    {d === 1 ? "1 dia" : `${d} dias`}
                  </button>
                ))}
              </div>
              {visao === "todas" && <button className="opcao opcao-destaque" aria-pressed={f.destaques} onClick={() => mudar({ destaques: !f.destaques })}>
                <svg viewBox="0 0 20 20" aria-hidden>
                  <path d="M10 2.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.3l-4.6 2.5.9-5.2L2.5 8l5.2-.7z" />
                </svg>
                Destaques
              </button>}
            </div>
          </div>
          <p className="noticias-conta">
            <span>
              {lista.length === 1 ? "1 notícia" : `${lista.length} notícias`} {f.dias === 1 ? "nas últimas 24 horas" : `nos últimos ${f.dias} dias`}
            </span>
            {f.cidade && (
              <span className="cidade-filtro">
                Cidade: {separarCidade(f.cidade).nome}
                <button aria-label="Tirar o filtro de cidade" onClick={() => mudar({ cidade: "" })}>×</button>
              </span>
            )}
            {temFiltro && (
              <button className="botao-texto" onClick={() => setF({ ...PADRAO, dias: f.dias, ordem: f.ordem })}>Limpar filtros</button>
            )}
            <span className="ordem" role="radiogroup" aria-label="Ordem">
              <button role="radio" aria-checked={f.ordem === "prioridade"} onClick={() => mudar({ ordem: "prioridade" })}>Por prioridade</button>
              <button role="radio" aria-checked={f.ordem === "recentes"} onClick={() => mudar({ ordem: "recentes" })}>Mais recentes</button>
            </span>
          </p>
          {lista.length === 0 && (
            <div className="vazio">
              <p>
                {visao === "cidades" && minhasCidades.length === 0
                  ? "Você ainda não escolheu cidades. No menu da sua foto, em cidades de interesse, inclua as que você acompanha."
                  : noticias.length === 0
                    ? "Nenhuma notícia ainda. Elas aparecem depois da próxima rodada do robô."
                    : visao === "cidades"
                      ? "Nenhuma notícia das suas cidades neste período. Aumente o período acima."
                      : "Nenhuma notícia com esses filtros."}
              </p>
            </div>
          )}
          {grupos.map(([dia, ns]) => (
            <section key={dia} className="noticias-dia">
              <h2>{dia}</h2>
              <ol>
                {ns.map((n) => (
                  <li key={n.id} className={`noticia esfera-${n.escopo} ${n.destaque ? "destacada" : ""}`}>
                    <div className="noticia-meta">
                      <span className="noticia-nota">
                        <Nota valor={n.nota} extra={faixa(n.nota)[1]} />
                        {f.ordem === "recentes" && <span aria-hidden>{faixa(n.nota)[1]}</span>}
                      </span>
                      <span className="noticia-esfera">{ROTULO_ESCOPO[n.escopo]}</span>
                      {lugar(n) && <span className="noticia-lugar">{lugar(n)}</span>}
                      <MarcaRecorte municipio={n.municipio} uf={n.uf} />
                      {n.categoria !== "imprensa" && <span className={`noticia-cat cat-${n.categoria}`}>{n.categoria === "norma" ? "Lei ou norma" : "Governo"}</span>}
                    </div>
                    <h3>
                      <a href={n.url} target="_blank" rel="noreferrer">{n.titulo}</a>
                    </h3>
                    {n.resumo && <p className="noticia-resumo">{n.resumo}</p>}
                    {n.motivo && (
                      <p className="por-que"><span>Por que ler</span>{n.motivo}</p>
                    )}
                    <p className="noticia-pe">
                      {n.veiculo && <span>{n.veiculo}</span>}
                      <span>{f.ordem === "prioridade" ? `${rotuloDia(quando(n))}, ${fmtHora.format(quando(n))}` : fmtHora.format(quando(n))}</span>
                      {n.ocorrencias > 1 && <span className="noticia-eco">em {n.ocorrencias} veículos</span>}
                      {n.temas.slice(0, 2).map((t) => (
                        <span key={t} className="tema">{ROTULO_TEMA[t] ?? t}</span>
                      ))}
                    </p>
                    {(podeEditar || n.destaque) && (
                      <button
                        className="noticia-destaque"
                        aria-pressed={n.destaque}
                        disabled={!podeEditar}
                        title={n.destaque ? (podeEditar ? "Tirar dos destaques" : "Destaque da equipe") : "Marcar como destaque"}
                        onClick={() => destacar(n)}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden>
                          <path d="M10 2.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.3l-4.6 2.5.9-5.2L2.5 8l5.2-.7z" />
                        </svg>
                        <span>{n.destaque ? "Destaque" : "Destacar"}</span>
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </section>
      </div>
    </div>
  );
}
