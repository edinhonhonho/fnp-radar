/** Esqueletos: o desenho do que vai aparecer, para a página não ficar vazia enquanto carrega. */

const linhas = (n: number) => Array.from({ length: n }, (_, i) => i);

export function EsqLinhas({ n = 3, largura = [100, 86, 64] }: { n?: number; largura?: number[] }) {
  return (
    <span className="esq-corpo" aria-hidden>
      {linhas(n).map((i) => <i key={i} className="esq esq-linha" style={{ width: `${largura[i % largura.length]}%` }} />)}
    </span>
  );
}

function CartaoVitrine() {
  return (
    <div className="esq-cartao" aria-hidden>
      <i className="esq esq-bloco" style={{ aspectRatio: "16 / 9" }} />
      <EsqLinhas n={3} largura={[40, 100, 70]} />
    </div>
  );
}

function ListaComFoto({ n }: { n: number }) {
  return (
    <div className="esq-lista" aria-hidden>
      {linhas(n).map((i) => (
        <div key={i} className="esq-linha-foto">
          <span style={{ display: "grid", gap: 9 }}>
            <i className="esq esq-linha" style={{ width: "30%" }} />
            <i className="esq esq-linha" style={{ width: "92%", height: 16 }} />
            <i className="esq esq-linha" style={{ width: "50%" }} />
          </span>
          <i className="esq esq-bloco" />
        </div>
      ))}
    </div>
  );
}

/** O que aparece enquanto os dados da tela carregam. Cada tela tem o seu desenho. */
export function EsqueletoPagina({ tela }: { tela: string }) {
  if (tela === "config") return <EsqueletoConfig />;
  if (tela === "inicio") {
    return (
      <div className="esq-pagina" role="status" aria-busy aria-label="Carregando a página inicial">
        <i className="esq esq-titulo" />
        <div className="esq-capa">
          <div className="esq-cartao"><i className="esq esq-bloco" style={{ height: 230 }} /><EsqLinhas n={4} largura={[30, 90, 100, 60]} /></div>
          <div className="esq-cartao"><ListaComFoto n={4} /></div>
        </div>
        <div className="esq-grade">{linhas(4).map((i) => <CartaoVitrine key={i} />)}</div>
      </div>
    );
  }
  return (
    <div className="esq-pagina" role="status" aria-busy aria-label="Carregando">
      <i className="esq esq-titulo" />
      <div className="esq-cartao"><ListaComFoto n={6} /></div>
    </div>
  );
}

export function EsqueletoConfig() {
  return (
    <div className="esq-config" role="status" aria-busy aria-label="Carregando as configurações">
      <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
        <i className="esq esq-titulo" style={{ width: "80%" }} />
        {linhas(7).map((i) => <i key={i} className="esq esq-linha" style={{ width: `${70 + (i % 3) * 10}%`, height: 14 }} />)}
      </div>
      <EsqueletoTabela />
    </div>
  );
}

/** Lista de linhas no lugar de uma tabela ou formulário que ainda não chegou. */
export function EsqueletoTabela({ linhas: n = 5 }: { linhas?: number }) {
  return (
    <div className="esq-cartao" role="status" aria-busy aria-label="Carregando a lista">
      <div className="esq-lista">
        {linhas(n).map((i) => (
          <span key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 80px", gap: 18, alignItems: "center" }}>
            <i className="esq esq-linha" style={{ height: 16 }} />
            <i className="esq esq-linha" />
            <i className="esq esq-linha" />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Um card pontilhado para quando não há nada: mostra o formato do que viria e diz o que está acontecendo. */
export function VitrineVazia({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <div className="vitrine-vazia">
      <div className="esq-cartao">
        <i className="esq esq-bloco" aria-hidden style={{ aspectRatio: "16 / 6" }} />
        <div className="vitrine-vazia-texto">
          <h3>{titulo}</h3>
          {texto && <p>{texto}</p>}
        </div>
      </div>
    </div>
  );
}
