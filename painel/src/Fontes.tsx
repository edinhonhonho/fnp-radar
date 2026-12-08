import { EsqueletoTabela } from "./Esqueleto";
import { useEffect, useState } from "react";
import { api, gerenciaDaVez } from "./api";
import { SUGESTOES_BUSCAS, SUGESTOES_FONTES } from "./sugestoes";
import { NOME_GERENCIA } from "./tipos";
import { dominio, quandoFoi } from "./formato";
import type { Busca, Fonte, Perfil, Secao } from "./tipos";

export type AbaFontes = "paginas" | "buscas" | "regua";

interface Props {
  aba: AbaFontes;
  secao?: Secao;
  podeEditar: boolean;
  eu: string;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

const ROTULO_FONTE: Record<Fonte["tipo"], string> = { pagina: "Página", agregador: "Agregador", rss: "Feed RSS" };
const ROTULO_MOTOR: Record<Busca["motor"], string> = { gemini: "Google (via Gemini)", google_news: "Google Notícias", ddg: "DuckDuckGo", camara: "Câmara dos Deputados" };
const MOTORES_DA_SECAO: Record<Secao, Busca["motor"][]> = { oportunidades: ["gemini", "google_news", "ddg"], atualidade: ["google_news", "camara"] };

function saude(f: Fonte): { classe: string; texto: string } {
  if (!f.ativo) return { classe: "pausada", texto: "Pausada" };
  if (!f.ultima_verificacao) return { classe: "nova", texto: "Aguardando a primeira verificação" };
  if (f.falhas_seguidas >= 3) return { classe: "ruim", texto: `Falhou ${f.falhas_seguidas} dias seguidos` };
  if (f.falhas_seguidas > 0) return { classe: "atencao", texto: "Falhou na última verificação" };
  return { classe: "boa", texto: "Funcionando" };
}

/** Traduz o erro técnico gravado pelo robô no que aconteceu e no que fazer. */
export function explicarFalha(status: string | null): string {
  const t = status ?? "";
  const http = t.match(/HTTP (\d{3})/);
  const cod = http ? Number(http[1]) : 0;
  if (cod === 404 || cod === 410) return "O endereço não existe mais. Abra o site, ache a página nova e troque o endereço.";
  if (cod === 401 || cod === 403 || cod === 429) return "O site bloqueou o robô. Tente o feed RSS do mesmo site ou outra página dele.";
  if (cod >= 500) return "O site estava fora do ar. Costuma voltar sozinho em um ou dois dias.";
  if (/Timeout|ConnectError|ConnectTimeout|ReadTimeout|RemoteProtocol/i.test(t)) return "O site não respondeu a tempo. Costuma voltar sozinho.";
  if (/sem links legíveis/i.test(t)) return "A página abriu, mas não tinha links que o robô consiga ler (ela deve montar o conteúdo com JavaScript). Tente o feed RSS ou outra página do site.";
  if (/feed|xml|parse/i.test(t)) return "O endereço não devolveu um feed válido. Confira se ele termina em /feed, /rss ou .xml.";
  return t ? `Erro técnico: ${t}` : "Sem detalhe do erro.";
}

const FONTE_VAZIA = { nome: "", url: "", tipo: "pagina" as Fonte["tipo"], financiador: "", observacao: "" };
const FONTE_VAZIA_NOTICIAS = { ...FONTE_VAZIA, tipo: "rss" as Fonte["tipo"] };

export function Fontes({ aba, secao = "oportunidades", podeEditar, eu, aoErro, aoAviso }: Props) {
  const [todasFontes, setFontes] = useState<Fonte[]>([]);
  const [todasBuscas, setBuscas] = useState<Busca[]>([]);
  const fontes = todasFontes.filter((f) => (f.secao ?? "oportunidades") === secao);
  const buscas = todasBuscas.filter((b) => (b.secao ?? "oportunidades") === secao);
  const noticias = secao === "atualidade";
  const [carregou, setCarregou] = useState(false);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const vazia = secao === "atualidade" ? FONTE_VAZIA_NOTICIAS : FONTE_VAZIA;
  const [form, setForm] = useState<typeof FONTE_VAZIA & { id?: number }>(vazia);
  const [novaBusca, setNovaBusca] = useState({ consulta: "", motor: MOTORES_DA_SECAO[secao][0], idioma: "pt" as Busca["idioma"] });
  const [textoPerfil, setTextoPerfil] = useState("");
  const [extras, setExtras] = useState("");
  const [notaResumo, setNotaResumo] = useState(4);

  async function carregar() {
    try {
      const [f, b, p] = await Promise.all([api.fontes(), api.buscas(), api.perfil()]);
      setFontes([...f]);
      setBuscas([...b]);
      setPerfil(p);
      if (p) {
        setTextoPerfil(p.texto);
        setExtras(p.palavras_extras.join(", "));
        setNotaResumo(p.nota_minima_resumo);
      }
    } catch (e) {
      aoErro((e as Error).message);
    } finally {
      setCarregou(true);
    }
  }
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvarFonte(e: React.FormEvent) {
    e.preventDefault();
    let url = form.url.trim();
    if (!/^https?:\/\//.test(url)) url = `https://${url}`;
    try {
      new URL(url);
    } catch {
      return aoErro("Esse endereço não parece válido. Cole o link completo da página.");
    }
    try {
      await api.salvarFonte({
        id: form.id, nome: form.nome.trim() || dominio(url), url, tipo: form.tipo,
        financiador: form.financiador.trim() || null, observacao: form.observacao.trim() || null,
        ...(form.id ? {} : { criado_por: eu, ...(noticias ? { secao } : {}) }),
      });
      aoAviso(form.id ? "Fonte atualizada." : "Fonte adicionada. Ela entra na próxima execução diária.");
      setForm(vazia);
      carregar();
    } catch (err) {
      aoErro((err as Error).message);
    }
  }

  async function alternar(f: Fonte) {
    try {
      await api.salvarFonte({ id: f.id, ativo: !f.ativo });
      carregar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  async function remover(f: Fonte) {
    if (!confirm(`Remover “${f.nome}” da lista? As oportunidades já encontradas continuam no radar.`)) return;
    try {
      await api.removerFonte(f.id);
      aoAviso("Fonte removida.");
      carregar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  async function salvarBusca(e: React.FormEvent) {
    e.preventDefault();
    if (!novaBusca.consulta.trim()) return;
    try {
      await api.salvarBusca({ ...novaBusca, consulta: novaBusca.consulta.trim(), criado_por: eu, ...(noticias ? { secao } : {}) });
      setNovaBusca({ ...novaBusca, consulta: "" });
      aoAviso("Busca adicionada.");
      carregar();
    } catch (err) {
      aoErro((err as Error).message);
    }
  }

  async function salvarPerfil() {
    try {
      await api.salvarPerfil(
        { texto: textoPerfil, nota_minima_resumo: notaResumo, palavras_extras: extras.split(",").map((s) => s.trim()).filter(Boolean) },
        eu,
      );
      aoAviso("Régua salva. Vale a partir da próxima execução.");
      carregar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  const gerAtual = gerenciaDaVez();
  const sugFontes = SUGESTOES_FONTES.filter((s) => s.gerencia === gerAtual && s.secao === secao && !fontes.some((x) => x.url === s.url));
  const sugBuscas = SUGESTOES_BUSCAS.filter((s) => s.gerencia === gerAtual && s.secao === secao && !buscas.some((x) => x.consulta === s.consulta && x.motor === s.motor));
  const pendentes = aba === "paginas" ? sugFontes.length : aba === "buscas" ? sugBuscas.length : 0;
  const [trazendo, setTrazendo] = useState(false);
  async function trazerSugestoes() {
    setTrazendo(true);
    try {
      const n = await api.adicionarSugestoes(secao, eu);
      aoAviso(n === 1 ? "1 sugestão adicionada." : `${n} sugestões adicionadas.`);
      await carregar();
    } catch (e) {
      aoErro((e as Error).message);
    } finally {
      setTrazendo(false);
    }
  }
  const ativas = fontes.filter((f) => f.ativo);
  const falhas = ativas.filter((f) => f.falhas_seguidas > 0).sort((a, b) => b.falhas_seguidas - a.falhas_seguidas);

  return (
    <div className="fontes">
      {podeEditar && carregou && pendentes > 0 && (
        <aside className="sugestoes">
          <div>
            <strong>{pendentes === 1 ? "1 sugestão" : `${pendentes} sugestões`} para {NOME_GERENCIA[gerAtual]}</strong>
            <p>
              {aba === "paginas"
                ? "Sites de financiadores que costumam abrir chamadas nessa área. Depois de adicionar, pause ou remova o que não servir."
                : "Pesquisas prontas para essa área. Depois de adicionar, pause ou remova o que não servir."}
            </p>
          </div>
          <button className="botao" onClick={trazerSugestoes} disabled={trazendo}>{trazendo ? "Adicionando…" : "Adicionar sugestões"}</button>
        </aside>
      )}
      {falhas.length > 0 && aba === "paginas" && (
        <section className="aviso-falhas" aria-labelledby="falhas-titulo">
          <h2 id="falhas-titulo">
            {falhas.length === 1 ? "1 fonte não abriu" : `${falhas.length} fontes não abriram`} na última verificação
            <span> de {ativas.length} ativas</span>
          </h2>
          <ul>
            {falhas.map((f) => (
              <li key={f.id}>
                <strong>{f.nome}</strong>
                <span className={f.falhas_seguidas >= 3 ? "falha-dias ruim" : "falha-dias"}>
                  {f.falhas_seguidas === 1 ? "falhou hoje" : `${f.falhas_seguidas} dias seguidos`}
                </span>
                <p>{explicarFalha(f.ultimo_status)}</p>
              </li>
            ))}
          </ul>
          <p className="aviso-falhas-pe">
            O robô tenta de novo todo dia e as outras fontes seguem funcionando. Se a mesma fonte falhar três dias seguidos, vale corrigir o
            endereço ou pausar a fonte.
          </p>
        </section>
      )}

      {aba === "paginas" && (
        <>
          {podeEditar && (
          <form className="form-fonte" onSubmit={salvarFonte}>
            <h2>{form.id ? "Editar fonte" : "Adicionar fonte"}</h2>
            <div className={`grade-form ${noticias ? "duas" : ""}`}>
              <label className="campo largo">
                <span>Endereço da página ou do feed</span>
                <input required value={form.url} placeholder={noticias ? "https://jornal.com.br/feed/" : "https://financiador.org/chamadas"} onChange={(e) => setForm({ ...form, url: e.target.value })} />
              </label>
              <label className="campo">
                <span>Nome</span>
                <input value={form.nome} placeholder={noticias ? "Ex.: Agência Senado" : "Ex.: Fundação X — Chamadas"} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              </label>
              {!noticias && (
              <label className="campo">
                <span>Financiador</span>
                <input value={form.financiador} placeholder="Opcional" onChange={(e) => setForm({ ...form, financiador: e.target.value })} />
              </label>
              )}
              <label className="campo">
                <span>Tipo</span>
                <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as Fonte["tipo"] })}>
                  {noticias ? (
                    <>
                      <option value="rss">Feed RSS de notícias</option>
                      <option value="pagina">Página de notícias</option>
                    </>
                  ) : (
                    <>
                      <option value="pagina">Página de um financiador</option>
                      <option value="agregador">Agregador de editais</option>
                      <option value="rss">Feed RSS (ou alerta do Google)</option>
                    </>
                  )}
                </select>
              </label>
              <label className="campo largo">
                <span>Observação</span>
                <input value={form.observacao} placeholder="Opcional" onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
              </label>
            </div>
            <div className="acoes">
              <button className="botao" type="submit">{form.id ? "Salvar fonte" : "Adicionar fonte"}</button>
              {form.id && <button type="button" className="botao-texto" onClick={() => setForm(vazia)}>Cancelar edição</button>}
            </div>
            {form.tipo === "rss" && (
              <p className="ajuda ajuda-rss">
                <strong>O que é um feed RSS:</strong> um endereço que o site mantém só com a lista das publicações mais recentes (título,
                link, data e resumo), sem menus nem propaganda. O robô lê esse endereço sem erro e sem depender do visual da página. Costuma
                terminar em <code>/feed</code>, <code>/rss</code> ou <code>.xml</code>; procure o ícone laranja de RSS ou a palavra “RSS”
                no rodapé do site.
              </p>
            )}
            <p className="ajuda">
              {noticias
                ? "Dica: prefira o feed RSS do veículo (em sites WordPress, costuma ser o endereço do site seguido de /feed/). Em páginas de notícias, o robô compara os links de hoje com os de ontem e fica só com os títulos que falam de " + (gerAtual === "meio_ambiente" ? "meio ambiente e clima." : "mobilidade e trânsito.")
                : "Dica: prefira a página de “chamadas”, “oportunidades” ou “notícias” do financiador. Para qualquer assunto, crie um Alerta do Google com entrega por “Feed RSS” e cole o link aqui como Feed RSS."}
            </p>
          </form>
          )}

          {carregou && fontes.length === 0 && <p className="vazio">Nenhum site cadastrado para esta gerência. Adicione um acima ou rode o supabase/sugestoes.sql no Supabase para trazer as sugestões.</p>}
          {!carregou && <EsqueletoTabela />}
          <table className="tabela" hidden={!carregou}>
            <thead>
              <tr>
                <th>Fonte</th>
                <th>Situação</th>
                <th className="num">Novos</th>
                <th>Verificada</th>
                <th><span className="sr">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {fontes.map((f) => {
                const s = saude(f);
                return (
                  <tr key={f.id} className={f.ativo ? "" : "inativa"}>
                    <td>
                      <span className="fonte-nome">{f.nome}</span>
                      <a className="fonte-url" href={f.url} target="_blank" rel="noreferrer">{dominio(f.url)}</a>
                      <span className="fonte-tipo">{ROTULO_FONTE[f.tipo]}{f.financiador ? `, ${f.financiador}` : ""}</span>
                    </td>
                    <td>
                      <span className={`saude ${s.classe}`}>{s.texto}</span>
                      {f.falhas_seguidas > 0 && <span className="saude-detalhe" title={f.ultimo_status ?? ""}>{explicarFalha(f.ultimo_status)}</span>}
                    </td>
                    <td className="num">{f.links_novos_ultima}</td>
                    <td>{f.ultima_verificacao ? quandoFoi(f.ultima_verificacao) : "—"}</td>
                    <td className="acoes-linha">
                      {podeEditar && (<>
                      <button className="botao-texto" onClick={() => setForm({ id: f.id, nome: f.nome, url: f.url, tipo: f.tipo, financiador: f.financiador ?? "", observacao: f.observacao ?? "" })}>Editar</button>
                      <button className="botao-texto" onClick={() => alternar(f)}>{f.ativo ? "Pausar" : "Retomar"}</button>
                      <button className="botao-texto perigo" onClick={() => remover(f)}>Remover</button>
                      </>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {aba === "buscas" && (
        <>
          {podeEditar && (
          <form className="form-busca" onSubmit={salvarBusca}>
            <label className="campo largo">
              <span>Nova busca diária</span>
              <input value={novaBusca.consulta} placeholder="Ex.: chamada pública ônibus elétrico prefeituras" onChange={(e) => setNovaBusca({ ...novaBusca, consulta: e.target.value })} />
            </label>
            <label className="campo">
              <span>Onde buscar</span>
              <select value={novaBusca.motor} onChange={(e) => setNovaBusca({ ...novaBusca, motor: e.target.value as Busca["motor"] })}>
                {MOTORES_DA_SECAO[secao].map((k) => <option key={k} value={k}>{ROTULO_MOTOR[k]}</option>)}
              </select>
            </label>
            <label className="campo">
              <span>Idioma</span>
              <select value={novaBusca.idioma} onChange={(e) => setNovaBusca({ ...novaBusca, idioma: e.target.value as Busca["idioma"] })}>
                <option value="pt">Português</option>
                <option value="en">Inglês</option>
                <option value="es">Espanhol</option>
              </select>
            </label>
            <button className="botao" type="submit">Adicionar busca</button>
          </form>
          )}
          <p className="ajuda">
            {noticias ? (
              <>
                Google Notícias traz o que saiu na imprensa na última semana; <code>site:gov.br</code> limita a busca a sites de governo e
                <code> OR </code> junta termos. Na Câmara dos Deputados, escreva uma palavra-chave: o robô traz os projetos de lei, PECs e medidas
                provisórias apresentados na última semana.
              </>
            ) : (
              "Google (via Gemini) acha páginas de editais; Google Notícias é melhor para sinais. A cota gratuita do Gemini cobre bem até umas 40 buscas por dia."
            )}
          </p>
          <ul className="lista-buscas">
            {buscas.map((b) => (
              <li key={b.id} className={b.ativo ? "" : "inativa"}>
                <span className="consulta">{b.consulta}</span>
                <span className="motor">{ROTULO_MOTOR[b.motor]}, {{ pt: "português", en: "inglês", es: "espanhol" }[b.idioma]}</span>
                {podeEditar && <span className="acoes-linha">
                  <button className="botao-texto" onClick={async () => { await api.salvarBusca({ id: b.id, ativo: !b.ativo }).catch((e) => aoErro(e.message)); carregar(); }}>
                    {b.ativo ? "Pausar" : "Retomar"}
                  </button>
                  <button className="botao-texto perigo" onClick={async () => { if (confirm("Remover esta busca?")) { await api.removerBusca(b.id).catch((e) => aoErro(e.message)); carregar(); } }}>
                    Remover
                  </button>
                </span>}
              </li>
            ))}
          </ul>
        </>
      )}

      {aba === "regua" && (
        <div className="regua">
          <textarea rows={16} readOnly={!podeEditar} value={textoPerfil} onChange={(e) => setTextoPerfil(e.target.value)} />
          <div className="grade-form">
            <label className="campo largo">
              <span>Palavras extras para o filtro inicial (separadas por vírgula)</span>
              <input readOnly={!podeEditar} value={extras} placeholder="Ex.: hidrovia, teleférico, VLT" onChange={(e) => setExtras(e.target.value)} />
            </label>
            <label className="campo">
              <span>Nota mínima para entrar no e-mail diário</span>
              <select disabled={!podeEditar} value={notaResumo} onChange={(e) => setNotaResumo(Number(e.target.value))}>
                {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ou mais</option>)}
              </select>
            </label>
          </div>
          <div className="acoes">
            {podeEditar && <button className="botao" onClick={salvarPerfil}>Salvar régua</button>}
            {perfil && <span className="sutil">Última mudança {quandoFoi(perfil.atualizado_em)}{perfil.atualizado_por ? ` por ${perfil.atualizado_por.split("@")[0]}` : ""}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
