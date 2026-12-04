import { Arquivo } from "./Arquivo";
import { Fontes, type AbaFontes } from "./Fontes";
import type { Oportunidade } from "./tipos";

export type SecaoConfig = AbaFontes | "execucoes" | "calendario";

const SECOES: Array<{ id: SecaoConfig; rotulo: string; texto: string }> = [
  { id: "paginas", rotulo: "Páginas monitoradas", texto: "Páginas de financiadores, agregadores e feeds que o robô lê todo dia." },
  { id: "buscas", rotulo: "Buscas diárias", texto: "Pesquisas que o robô repete na web todo dia." },
  { id: "regua", rotulo: "Régua de avaliação", texto: "O texto que a IA lê antes de dar nota a cada achado." },
  { id: "execucoes", rotulo: "Execuções do robô", texto: "Cada rodada diária, com o que deu certo e o registro completo." },
  { id: "calendario", rotulo: "Calendário dos financiadores", texto: "Em que meses cada financiador abriu oportunidades." },
];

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
  const atual = SECOES.find((s) => s.id === secao) ?? SECOES[0];
  return (
    <div className="config">
      <nav className="config-menu" aria-label="Configurações">
        <h1>Configurações</h1>
        <ul>
          {SECOES.map((s) => (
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
        {!podeEditar && <p className="so-leitura">Você pode ver tudo aqui. Só admins da equipe mudam fontes, buscas e a régua.</p>}
      </nav>
      <section className="config-corpo" aria-labelledby="config-titulo">
        <header className="pagina-cabeca">
          <h2 id="config-titulo">{atual.rotulo}</h2>
          <p className="lede">{atual.texto}</p>
        </header>
        {atual.id === "execucoes" || atual.id === "calendario" ? (
          <Arquivo parte={atual.id} itens={itens} aoErro={aoErro} />
        ) : (
          <Fontes aba={atual.id} podeEditar={podeEditar} eu={eu} aoErro={aoErro} aoAviso={aoAviso} />
        )}
      </section>
    </div>
  );
}
