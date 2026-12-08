import { EsqueletoTabela } from "./Esqueleto";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Arquivo } from "./Arquivo";
import { quandoFoi } from "./formato";
import { reguaPadrao } from "./regua";
import { Fontes, type AbaFontes } from "./Fontes";
import { Membros } from "./Membros";
import { NOME_GERENCIA, type Gerencia, type Membro, type Oportunidade } from "./tipos";

export type SecaoConfig = AbaFontes | "noticias-sites" | "noticias-buscas" | "noticias-criterios" | "execucoes" | "calendario" | "membros";

interface Item {
  id: SecaoConfig;
  rotulo: string;
  texto: string;
}

const GRUPOS: Array<{ nome: string; itens: Item[] }> = [
  {
    nome: "Oportunidades e sinais",
    itens: [
      { id: "paginas", rotulo: "Páginas monitoradas", texto: "Páginas de financiadores, agregadores e feeds que o robô lê todo dia atrás de editais, prêmios e sinais." },
      { id: "buscas", rotulo: "Buscas diárias", texto: "Pesquisas que o robô repete na web todo dia atrás de editais, prêmios e sinais." },
      { id: "regua", rotulo: "Régua de avaliação", texto: "O texto que a IA lê antes de dar nota a cada oportunidade." },
      { id: "calendario", rotulo: "Calendário dos financiadores", texto: "Em que meses cada financiador abriu oportunidades." },
    ],
  },
  {
    nome: "Notícias",
    itens: [
      { id: "noticias-sites", rotulo: "Sites monitorados", texto: "Agências, jornais e sites de governo que o robô lê todo dia. Só entram as notícias que falam de mobilidade e trânsito." },
      { id: "noticias-buscas", rotulo: "Buscas diárias", texto: "Pesquisas no Google Notícias e nos projetos de lei da Câmara dos Deputados, repetidas todo dia." },
      { id: "noticias-criterios", rotulo: "Régua de avaliação", texto: "O texto que a IA lê antes de decidir se uma notícia entra, que nota ela recebe e por que vale ler." },
    ],
  },
];
// Não depende da gerência escolhida no topo: o robô é um só.
const GRUPO_GERAL = {
  nome: "Geral",
  itens: [
    { id: "execucoes", rotulo: "Execuções", texto: "Cada rodada diária do robô, das duas gerências, com o que deu certo e o registro completo." },
    { id: "membros", rotulo: "Membros", texto: "Quem pode abrir o radar e quem é administrador. Só admins veem esta página." },
  ] as Item[],
};
const TODOS_GRUPOS = [...GRUPOS, GRUPO_GERAL];
export const SECOES_CONFIG: SecaoConfig[] = TODOS_GRUPOS.flatMap((g) => g.itens.map((i) => i.id));

interface Props {
  secao: SecaoConfig;
  irPara: (s: SecaoConfig) => void;
  podeEditar: boolean;
  eu: string;
  gerencia: Gerencia;
  itens: Oportunidade[];
  membros: Membro[];
  foto?: string | null;
  aoMudarMembros: () => void;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

export function Configuracoes({ secao, irPara, podeEditar, eu, gerencia, itens, membros, foto, aoMudarMembros, aoErro, aoAviso }: Props) {
  const todos = TODOS_GRUPOS.flatMap((g) => g.itens.filter((i) => i.id !== "membros" || podeEditar).map((i) => ({ ...i, grupo: g.nome, texto: gerencia === "meio_ambiente" ? i.texto.replace("mobilidade e trânsito", "meio ambiente e clima") : i.texto })));
  const atual = todos.find((s) => s.id === secao) ?? todos[0];
  const comum = { podeEditar, eu, aoErro, aoAviso };
  return (
    <div className="config">
      <nav className="config-menu" aria-label="Configurações">
        <h1>Configurações</h1>
        {TODOS_GRUPOS.map((g) => (
          <div key={g.nome} className={g === GRUPO_GERAL ? "config-grupo todas" : "config-grupo"}>
            <h2>{g.nome}</h2>
            <p className="config-escopo">{g === GRUPO_GERAL ? "Vale para todas as gerências" : `Da gerência: ${NOME_GERENCIA[gerencia]}`}</p>
            <ul>
              {g.itens.filter((s) => s.id !== "membros" || podeEditar).map((s) => (
                <li key={s.id}>
                  <a
                    href={`#config/${s.id}`}
                    aria-current={s.id === atual.id ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      irPara(s.id);
                    }}
                  >
                    {s.rotulo}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!podeEditar && <p className="so-leitura">Você pode ver tudo aqui. Só admins da equipe mudam sites, buscas e réguas.</p>}
      </nav>
      <section className="config-corpo" aria-labelledby="config-titulo">
        <header className="pagina-cabeca">
          <p className="config-onde">{atual.id === "execucoes" || atual.id === "membros" ? "Geral, todas as gerências" : `${atual.grupo}, ${NOME_GERENCIA[gerencia]}`}</p>
          <h2 id="config-titulo">{atual.rotulo}</h2>
          <p className="lede">{atual.texto}</p>
        </header>
        {atual.id === "membros" ? (
          <Membros eu={eu} foto={foto} membros={membros} souAdmin={podeEditar} aoMudar={aoMudarMembros} aoErro={aoErro} aoAviso={aoAviso} />
        ) : atual.id === "execucoes" || atual.id === "calendario" ? (
          <Arquivo parte={atual.id} itens={itens} aoErro={aoErro} />
        ) : atual.id === "noticias-criterios" ? (
          <>
            <ReguaAtualidade gerencia={gerencia} podeEditar={podeEditar} eu={eu} aoErro={aoErro} aoAviso={aoAviso} />
            <Criterios gerencia={gerencia} />
          </>
        ) : atual.id === "noticias-sites" ? (
          <Fontes key="ns" aba="paginas" secao="atualidade" {...comum} />
        ) : atual.id === "noticias-buscas" ? (
          <Fontes key="nb" aba="buscas" secao="atualidade" {...comum} />
        ) : (
          <Fontes key={atual.id} aba={atual.id as AbaFontes} {...comum} />
        )}
      </section>
    </div>
  );
}

interface ReguaProps {
  gerencia: Gerencia;
  podeEditar: boolean;
  eu: string;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

function ReguaAtualidade({ podeEditar, eu, gerencia, aoErro, aoAviso }: ReguaProps) {
  const [texto, setTexto] = useState<string | null>(null);
  const [salvo, setSalvo] = useState("");
  const [mudanca, setMudanca] = useState<{ em: string; por: string | null } | null>(null);
  const [semColuna, setSemColuna] = useState(false);
  const [padrao, setPadrao] = useState(false);

  useEffect(() => {
    api
      .perfil()
      .then((p) => {
        if (!p || p.texto_atualidade === undefined) {
          setSemColuna(true);
          return;
        }
        const atual = (p.texto_atualidade ?? "").trim() ? (p.texto_atualidade as string) : reguaPadrao(gerencia);
        setPadrao(!(p.texto_atualidade ?? "").trim());
        setTexto(atual);
        setSalvo((p.texto_atualidade ?? "").trim() ? atual : "");
        setMudanca({ em: p.atualizado_em, por: p.atualizado_por });
      })
      .catch((e) => aoErro((e as Error).message));
    // Carrega uma vez: recarregar apagaria o que está sendo digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvar() {
    if (texto === null) return;
    try {
      await api.salvarPerfil({ texto_atualidade: texto }, eu);
      setSalvo(texto);
      setPadrao(false);
      setMudanca({ em: new Date().toISOString(), por: eu });
      aoAviso("Régua das Notícias salva. Vale a partir da próxima rodada do robô.");
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  if (semColuna) {
    return (
      <div className="vazio">
        <p>
          Para editar a régua, um admin precisa rodar de novo o arquivo <code>supabase/atualidade.sql</code> no SQL Editor do Supabase.
          Até lá, o robô usa a régua padrão.
        </p>
      </div>
    );
  }
  if (texto === null) return <EsqueletoTabela linhas={4} />;
  return (
    <div className="regua">
      {padrao && <p className="sutil">Este é o texto padrão, que o robô já usa. Edite e salve para valer a versão da equipe.</p>}
      <textarea rows={22} readOnly={!podeEditar} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Régua das Notícias" />
      <div className="acoes">
        {podeEditar && (
          <button className="botao" onClick={salvar} disabled={texto === salvo}>
            Salvar régua
          </button>
        )}
        {mudanca && (
          <span className="sutil">
            Última mudança {quandoFoi(mudanca.em)}
            {mudanca.por ? ` por ${mudanca.por.split("@")[0]}` : ""}
          </span>
        )}
      </div>
      <p className="ajuda">
        Escreva como explicaria a um estagiário novo: quem é a equipe, o que interessa, o que não interessa e o que vale nota 5. Se apagar
        tudo, o robô volta a usar a régua padrão.
      </p>
    </div>
  );
}

// Resumo, em português simples, das regras que o robô passa à IA (pipeline/radar/atualidade.py).
function Criterios({ gerencia }: { gerencia: Gerencia }) {
  const ma = gerencia === "meio_ambiente";
  return (
    <div className="criterios">
      <h2 className="criterios-titulo">O que não muda com a régua</h2>
      <section>
        <h3>Antes da régua: de onde vêm as notícias</h3>
        <p>
          Todo dia às 7h17 o robô lê os <a href="#config/noticias-sites">sites monitorados</a> e repete as{" "}
          <a href="#config/noticias-buscas">buscas diárias</a>: Google Notícias da última semana (inclusive só em sites <code>gov.br</code>) e
          projetos de lei, PECs e medidas provisórias apresentados na Câmara dos Deputados nos últimos 7 dias.
        </p>
      </section>
      <section>
        <h3>Antes da régua: filtro por palavras</h3>
        <p>
          {ma
            ? "Só seguem os textos que citam palavras de meio ambiente e clima, como clima, enchente, drenagem, resíduos, coleta seletiva, arborização, saneamento, licenciamento ambiental, Conama ou defesa civil."
            : "Só seguem os textos que citam palavras de mobilidade e trânsito, como ônibus, metrô, BRT, ciclovia, calçada, pedestre, tarifa, velocidade, sinistro, Detran, Contran ou Senatran."}{" "}
          Links já avaliados em outro dia não voltam. A mesma notícia publicada em vários
          veículos vira uma só, com a conta de quantos a publicaram, e as mais publicadas são avaliadas primeiro. O limite é de 150 por dia,
          para caber na cota gratuita do Gemini.
        </p>
      </section>
      <section>
        <h3>Depois da régua: classificação fixa</h3>
        <dl className="criterios-lista">
          <div>
            <dt>Esfera</dt>
            <dd>
              Quem é o protagonista. <strong>Federal:</strong> União, ministérios, Congresso, Contran, Senatran, ANTT, programas nacionais.{" "}
              <strong>Estadual:</strong> governo do estado, Assembleia, Detran, metrô ou trem estadual, região metropolitana gerida pelo estado.{" "}
              <strong>Municipal:</strong> prefeitura, câmara municipal, sistema de ônibus da cidade. Notícia de outro país fica em Outros países.
            </dd>
          </div>
          <div>
            <dt>Estado e cidade</dt>
            <dd>Preenchidos quando a notícia é sobre um lugar, inclusive em notícias federais. Se o texto não diz o lugar, fica em branco.</dd>
          </div>
          <div>
            <dt>Fonte</dt>
            <dd>
              <strong>Leis e normas:</strong> lei, projeto de lei, medida provisória, decreto, portaria, resolução ou decisão judicial que muda
              regra. <strong>Governo:</strong> o que o próprio órgão público publicou. <strong>Imprensa:</strong> todo o resto.
            </dd>
          </div>
          <div>
            <dt>Corte</dt>
            <dd>Notícias que a IA marca como fora do assunto ou com nota abaixo de 2 não são guardadas.</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
