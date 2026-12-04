import { Arquivo } from "./Arquivo";
import { Fontes, type AbaFontes } from "./Fontes";
import type { Oportunidade } from "./tipos";

export type SecaoConfig = AbaFontes | "noticias-sites" | "noticias-buscas" | "noticias-criterios" | "execucoes" | "calendario";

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
    ],
  },
  {
    nome: "Atualidade",
    itens: [
      { id: "noticias-sites", rotulo: "Sites monitorados", texto: "Agências, jornais e sites de governo que o robô lê todo dia. Só entram as notícias que falam de mobilidade e trânsito." },
      { id: "noticias-buscas", rotulo: "Buscas diárias", texto: "Pesquisas no Google Notícias e nos projetos de lei da Câmara dos Deputados, repetidas todo dia." },
      { id: "noticias-criterios", rotulo: "Como a IA seleciona", texto: "O que faz uma notícia entrar, como ela é classificada e o que define a nota." },
    ],
  },
  {
    nome: "Robô",
    itens: [
      { id: "execucoes", rotulo: "Execuções", texto: "Cada rodada diária, com o que deu certo e o registro completo." },
      { id: "calendario", rotulo: "Calendário dos financiadores", texto: "Em que meses cada financiador abriu oportunidades." },
    ],
  },
];
export const SECOES_CONFIG: SecaoConfig[] = GRUPOS.flatMap((g) => g.itens.map((i) => i.id));

interface Props {
  secao: SecaoConfig;
  irPara: (s: SecaoConfig) => void;
  podeEditar: boolean;
  eu: string;
  itens: Oportunidade[];
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

export function Configuracoes({ secao, irPara, podeEditar, eu, itens, aoErro, aoAviso }: Props) {
  const todos = GRUPOS.flatMap((g) => g.itens.map((i) => ({ ...i, grupo: g.nome })));
  const atual = todos.find((s) => s.id === secao) ?? todos[0];
  const comum = { podeEditar, eu, aoErro, aoAviso };
  return (
    <div className="config">
      <nav className="config-menu" aria-label="Configurações">
        <h1>Configurações</h1>
        {GRUPOS.map((g) => (
          <div key={g.nome} className="config-grupo">
            <h2>{g.nome}</h2>
            <ul>
              {g.itens.map((s) => (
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
        {!podeEditar && <p className="so-leitura">Você pode ver tudo aqui. Só admins da equipe mudam sites, buscas e a régua.</p>}
      </nav>
      <section className="config-corpo" aria-labelledby="config-titulo">
        <header className="pagina-cabeca">
          <p className="config-onde">{atual.grupo}</p>
          <h2 id="config-titulo">{atual.rotulo}</h2>
          <p className="lede">{atual.texto}</p>
        </header>
        {atual.id === "execucoes" || atual.id === "calendario" ? (
          <Arquivo parte={atual.id} itens={itens} aoErro={aoErro} />
        ) : atual.id === "noticias-criterios" ? (
          <Criterios />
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

// Resumo, em português simples, das regras que o robô passa à IA (pipeline/radar/atualidade.py).
function Criterios() {
  return (
    <div className="criterios">
      <section>
        <h3>1. De onde vêm as notícias</h3>
        <p>
          Todo dia às 7h17 o robô lê os <a href="#config/noticias-sites">sites monitorados</a> e repete as{" "}
          <a href="#config/noticias-buscas">buscas diárias</a>: Google Notícias da última semana (inclusive só em sites <code>gov.br</code>) e
          projetos de lei, PECs e medidas provisórias apresentados na Câmara dos Deputados nos últimos 7 dias.
        </p>
      </section>
      <section>
        <h3>2. Filtro antes da IA</h3>
        <p>
          Só seguem os textos que citam palavras de mobilidade e trânsito, como ônibus, metrô, BRT, ciclovia, calçada, pedestre, tarifa,
          velocidade, sinistro, Detran, Contran ou Senatran. Links já avaliados em outro dia não voltam. A mesma notícia publicada em vários
          veículos vira uma só, com a conta de quantos a publicaram, e as mais publicadas são avaliadas primeiro. O limite é de 150 por dia,
          para caber na cota gratuita do Gemini.
        </p>
      </section>
      <section>
        <h3>3. O que entra</h3>
        <div className="criterios-duas">
          <div>
            <h4>Entra</h4>
            <ul>
              <li>Transporte público, trânsito e segurança viária</li>
              <li>Mobilidade a pé e de bicicleta, eletromobilidade, logística urbana</li>
              <li>Políticas urbanas ligadas a deslocamento</li>
            </ul>
          </div>
          <div>
            <h4>Fica de fora</h4>
            <ul>
              <li>Acidente isolado contado como notícia policial, sem dado, política ou debate</li>
              <li>Mercado de carros, corridas e aviação</li>
              <li>Chamadas de financiamento com inscrição aberta (vão para Oportunidades)</li>
              <li>Publicidade e notícias de fora do Brasil sem lição clara para cidades brasileiras</li>
            </ul>
          </div>
        </div>
      </section>
      <section>
        <h3>4. Como é classificada</h3>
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
            <dt>Nota de 0 a 5</dt>
            <dd>
              5 muda regra ou dinheiro para municípios em todo o país; 4 é política relevante em capital ou grande cidade, ou dado nacional
              novo; 3 é ação municipal ou estadual que vale conhecer; 2 é menor. Notícias com nota abaixo de 2 não são guardadas.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
