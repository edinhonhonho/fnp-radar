import { useEffect, useState } from "react";
import { api } from "./api";
import { dominio, quandoFoi } from "./formato";
import type { Busca, Fonte, Perfil } from "./tipos";

type Aba = "paginas" | "buscas" | "regua";

interface Props {
  eu: string;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

const ROTULO_FONTE: Record<Fonte["tipo"], string> = { pagina: "Página", agregador: "Agregador", rss: "Feed RSS" };
const ROTULO_MOTOR: Record<Busca["motor"], string> = { gemini: "Google (via Gemini)", google_news: "Google Notícias", ddg: "DuckDuckGo" };

function saude(f: Fonte): { classe: string; texto: string } {
  if (!f.ativo) return { classe: "pausada", texto: "Pausada" };
  if (!f.ultima_verificacao) return { classe: "nova", texto: "Aguardando a primeira verificação" };
  if (f.falhas_seguidas >= 3) return { classe: "ruim", texto: `Falhou ${f.falhas_seguidas} dias seguidos` };
  if (f.falhas_seguidas > 0) return { classe: "atencao", texto: "Falhou na última verificação" };
  return { classe: "boa", texto: "Funcionando" };
}

const FONTE_VAZIA = { nome: "", url: "", tipo: "pagina" as Fonte["tipo"], financiador: "", observacao: "" };

export function Fontes({ eu, aoErro, aoAviso }: Props) {
  const [aba, setAba] = useState<Aba>("paginas");
  const [fontes, setFontes] = useState<Fonte[]>([]);
  const [buscas, setBuscas] = useState<Busca[]>([]);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [form, setForm] = useState<typeof FONTE_VAZIA & { id?: number }>(FONTE_VAZIA);
  const [novaBusca, setNovaBusca] = useState({ consulta: "", motor: "gemini" as Busca["motor"], idioma: "pt" as Busca["idioma"] });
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
        ...(form.id ? {} : { criado_por: eu }),
      });
      aoAviso(form.id ? "Fonte atualizada." : "Fonte adicionada. Ela entra na próxima execução diária.");
      setForm(FONTE_VAZIA);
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
      await api.salvarBusca({ ...novaBusca, consulta: novaBusca.consulta.trim(), criado_por: eu });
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

  const problemas = fontes.filter((f) => f.ativo && f.falhas_seguidas > 0).length;

  return (
    <div className="fontes">
      <header className="pagina-cabeca">
        <h1>Fontes</h1>
        <p className="lede">O que o radar lê todo dia. Qualquer pessoa da equipe pode incluir, pausar ou tirar fontes.</p>
      </header>

      <nav className="abas" role="tablist">
        <button role="tab" aria-selected={aba === "paginas"} onClick={() => setAba("paginas")}>
          Páginas monitoradas <span className="contador">{fontes.length}</span>
          {problemas > 0 && <span className="alerta-pequeno" title="Fontes com falha">{problemas}</span>}
        </button>
        <button role="tab" aria-selected={aba === "buscas"} onClick={() => setAba("buscas")}>
          Buscas diárias <span className="contador">{buscas.length}</span>
        </button>
        <button role="tab" aria-selected={aba === "regua"} onClick={() => setAba("regua")}>
          Régua de avaliação
        </button>
      </nav>

      {aba === "paginas" && (
        <>
          <form className="form-fonte" onSubmit={salvarFonte}>
            <h2>{form.id ? "Editar fonte" : "Adicionar fonte"}</h2>
            <div className="grade-form">
              <label className="campo largo">
                <span>Endereço da página ou do feed</span>
                <input required value={form.url} placeholder="https://financiador.org/chamadas" onChange={(e) => setForm({ ...form, url: e.target.value })} />
              </label>
              <label className="campo">
                <span>Nome</span>
                <input value={form.nome} placeholder="Ex.: Fundação X — Chamadas" onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              </label>
              <label className="campo">
                <span>Financiador</span>
                <input value={form.financiador} placeholder="Opcional" onChange={(e) => setForm({ ...form, financiador: e.target.value })} />
              </label>
              <label className="campo">
                <span>Tipo</span>
                <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as Fonte["tipo"] })}>
                  <option value="pagina">Página de um financiador</option>
                  <option value="agregador">Agregador de editais</option>
                  <option value="rss">Feed RSS (ou alerta do Google)</option>
                </select>
              </label>
              <label className="campo largo">
                <span>Observação</span>
                <input value={form.observacao} placeholder="Opcional" onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
              </label>
            </div>
            <div className="acoes">
              <button className="botao" type="submit">{form.id ? "Salvar fonte" : "Adicionar fonte"}</button>
              {form.id && <button type="button" className="botao-texto" onClick={() => setForm(FONTE_VAZIA)}>Cancelar edição</button>}
            </div>
            <p className="ajuda">
              Dica: prefira a página de “chamadas”, “oportunidades” ou “notícias” do financiador. Para qualquer assunto, crie um Alerta do Google com entrega por “Feed RSS” e cole o link aqui como Feed RSS.
            </p>
          </form>

          <table className="tabela">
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
                      {f.ultimo_status && f.falhas_seguidas > 0 && <span className="saude-detalhe">{f.ultimo_status}</span>}
                    </td>
                    <td className="num">{f.links_novos_ultima}</td>
                    <td>{f.ultima_verificacao ? quandoFoi(f.ultima_verificacao) : "—"}</td>
                    <td className="acoes-linha">
                      <button className="botao-texto" onClick={() => setForm({ id: f.id, nome: f.nome, url: f.url, tipo: f.tipo, financiador: f.financiador ?? "", observacao: f.observacao ?? "" })}>Editar</button>
                      <button className="botao-texto" onClick={() => alternar(f)}>{f.ativo ? "Pausar" : "Retomar"}</button>
                      <button className="botao-texto perigo" onClick={() => remover(f)}>Remover</button>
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
          <form className="form-busca" onSubmit={salvarBusca}>
            <label className="campo largo">
              <span>Nova busca diária</span>
              <input value={novaBusca.consulta} placeholder="Ex.: chamada pública ônibus elétrico prefeituras" onChange={(e) => setNovaBusca({ ...novaBusca, consulta: e.target.value })} />
            </label>
            <label className="campo">
              <span>Onde buscar</span>
              <select value={novaBusca.motor} onChange={(e) => setNovaBusca({ ...novaBusca, motor: e.target.value as Busca["motor"] })}>
                {Object.entries(ROTULO_MOTOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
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
          <p className="ajuda">
            Google (via Gemini) acha páginas de editais; Google Notícias é melhor para sinais. A cota gratuita do Gemini cobre bem até umas 40 buscas por dia.
          </p>
          <ul className="lista-buscas">
            {buscas.map((b) => (
              <li key={b.id} className={b.ativo ? "" : "inativa"}>
                <span className="consulta">{b.consulta}</span>
                <span className="motor">{ROTULO_MOTOR[b.motor]}, {{ pt: "português", en: "inglês", es: "espanhol" }[b.idioma]}</span>
                <span className="acoes-linha">
                  <button className="botao-texto" onClick={async () => { await api.salvarBusca({ id: b.id, ativo: !b.ativo }).catch((e) => aoErro(e.message)); carregar(); }}>
                    {b.ativo ? "Pausar" : "Retomar"}
                  </button>
                  <button className="botao-texto perigo" onClick={async () => { if (confirm("Remover esta busca?")) { await api.removerBusca(b.id).catch((e) => aoErro(e.message)); carregar(); } }}>
                    Remover
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {aba === "regua" && (
        <div className="regua">
          <p className="lede">
            É este texto que o modelo lê antes de dar nota a cada oportunidade. Diga o que interessa, o que não interessa e quem é a equipe. Mudou de foco? Mude aqui.
          </p>
          <textarea rows={16} value={textoPerfil} onChange={(e) => setTextoPerfil(e.target.value)} />
          <div className="grade-form">
            <label className="campo largo">
              <span>Palavras extras para o filtro inicial (separadas por vírgula)</span>
              <input value={extras} placeholder="Ex.: hidrovia, teleférico, VLT" onChange={(e) => setExtras(e.target.value)} />
            </label>
            <label className="campo">
              <span>Nota mínima para entrar no e-mail diário</span>
              <select value={notaResumo} onChange={(e) => setNotaResumo(Number(e.target.value))}>
                {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ou mais</option>)}
              </select>
            </label>
          </div>
          <div className="acoes">
            <button className="botao" onClick={salvarPerfil}>Salvar régua</button>
            {perfil && <span className="sutil">Última mudança {quandoFoi(perfil.atualizado_em)}{perfil.atualizado_por ? ` por ${perfil.atualizado_por.split("@")[0]}` : ""}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
