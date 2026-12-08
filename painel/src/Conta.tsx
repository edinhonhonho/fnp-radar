import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { CURTO_GERENCIA, GERENCIAS, NOME_GERENCIA, type Gerencia, type Membro } from "./tipos";

interface Props {
  eu: string;
  gerenciaAtiva: Gerencia;
  nome?: string | null;
  foto?: string | null;
  membros: Membro[];
  aoMudar: () => void;
  aoErro: (msg: string) => void;
  aoSair: () => void;
}

function inicial(m: { nome?: string | null; email: string }) {
  return (m.nome || m.email).slice(0, 1).toUpperCase();
}

// Foto da conta Google; se não houver ou não carregar, a inicial do nome.
function Rosto({ url, texto }: { url?: string | null; texto: string }) {
  const [falhou, setFalhou] = useState(false);
  if (url && !falhou) {
    return <img className="avatar avatar-foto" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
  }
  return <span className="avatar" aria-hidden>{texto}</span>;
}

// Menu da conta: abre ao passar o mouse, ao focar ou ao clicar na foto. Traz a equipe e o botão de sair.
export function Conta({ eu, gerenciaAtiva, nome, foto, membros, aoMudar, aoErro, aoSair }: Props) {
  const [aberto, setAberto] = useState(false);
  const [filtro, setFiltro] = useState<Gerencia | "todas">("todas");
  const fechar = useRef<number | undefined>(undefined);
  const raiz = useRef<HTMLDivElement>(null);
  const souAdmin = membros.some((m) => m.email === eu && m.papel === "admin");
  const todosAtivos = membros.filter((m) => m.ativo !== false);
  const ativos = todosAtivos.filter((m) => filtro === "todas" || (m.gerencias && m.gerencias.length ? m.gerencias : ["mobilidade"]).includes(filtro));
  const bloqueados = membros.filter((m) => m.ativo === false);
  const euMembro = membros.find((m) => m.email === eu);
  const semColunaGerencias = membros.length > 0 && membros.every((m) => m.gerencias === undefined);
  const gerenciasDe = (m: Membro): Gerencia[] => (m.gerencias && m.gerencias.length ? m.gerencias : ["mobilidade"]);
  const minhasGerencias = euMembro ? gerenciasDe(euMembro) : [gerenciaAtiva];
  const semColunaEmail = !!euMembro && euMembro.recebe_email === undefined;

  async function alternarEmail(recebe: boolean) {
    try {
      await api.definirRecebeEmail(eu, recebe);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  function abrir() {
    window.clearTimeout(fechar.current);
    setAberto(true);
  }
  function fecharLogo() {
    window.clearTimeout(fechar.current);
    fechar.current = window.setTimeout(() => setAberto(false), 220);
  }

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  async function mudar(m: Membro, valores: Partial<Membro>) {
    try {
      await api.atualizarMembro(m.email, valores);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  // Liga ou desliga uma gerência da pessoa; sempre sobra pelo menos uma.
  function alternarGerencia(m: Membro, g: Gerencia) {
    const atuais = gerenciasDe(m);
    const novas = atuais.includes(g) ? atuais.filter((x) => x !== g) : GERENCIAS.filter((x) => atuais.includes(x) || x === g);
    if (novas.length === 0) return;
    mudar(m, { gerencias: novas });
  }

  function gerenciasDaLinha(m: Membro) {
    const suas = gerenciasDe(m);
    if (semColunaGerencias) return null;
    if (souAdmin && m.ativo !== false) {
      return (
        <span className="conta-gerencias" role="group" aria-label={`Gerências de ${m.email}`}>
          {GERENCIAS.map((g) => (
            <button
              key={g}
              type="button"
              className={`chip-g g-${g} ${suas.includes(g) ? "ligado" : ""}`}
              aria-pressed={suas.includes(g)}
              title={suas.includes(g) && suas.length === 1 ? "Precisa ficar em pelo menos uma gerência" : `${suas.includes(g) ? "Tirar de" : "Colocar em"} ${NOME_GERENCIA[g]}`}
              onClick={() => alternarGerencia(m, g)}
            >
              {CURTO_GERENCIA[g]}
            </button>
          ))}
        </span>
      );
    }
    return (
      <span className="conta-gerencias">
        {suas.map((g) => <span key={g} className={`chip-g g-${g} ligado fixo`}>{CURTO_GERENCIA[g]}</span>)}
      </span>
    );
  }

  function linha(m: Membro) {
    const euMesmo = m.email === eu;
    return (
      <li key={m.email} className={m.ativo === false ? "bloqueado" : ""}>
        <Rosto url={m.foto || (euMesmo ? foto : null)} texto={inicial(m)} />
        <span className="conta-pessoa">
          <span className="membro-nome">{m.nome || m.email.split("@")[0]}{euMesmo ? " (você)" : ""}</span>
          <span className="membro-email">{m.email}</span>
          {gerenciasDaLinha(m)}
        </span>
        {souAdmin && !euMesmo ? (
          <span className="conta-acoes">
            {m.ativo === false ? (
              <button className="botao-texto" onClick={() => mudar(m, { ativo: true })}>Liberar</button>
            ) : (
              <>
                <select
                  aria-label={`Papel de ${m.email}`}
                  value={m.papel}
                  onChange={(e) => mudar(m, { papel: e.target.value as Membro["papel"] })}
                >
                  <option value="membro">Membro</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  className="botao-texto perigo"
                  onClick={() => confirm(`Bloquear o acesso de ${m.email}?`) && mudar(m, { ativo: false })}
                >
                  Bloquear
                </button>
              </>
            )}
          </span>
        ) : (
          <span className="membro-papel">{m.ativo === false ? "Bloqueado" : m.papel === "admin" ? "Admin" : "Membro"}</span>
        )}
      </li>
    );
  }

  return (
    <div className="conta" ref={raiz} onMouseEnter={abrir} onMouseLeave={fecharLogo}>
      <button
        className="conta-gatilho"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`Conta de ${eu}`}
        onClick={() => setAberto((a) => !a)}
        onFocus={abrir}
      >
        {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : <span className="avatar pequeno">{inicial({ nome, email: eu })}</span>}
      </button>
      {aberto && (
        <div className="conta-painel" role="dialog" aria-label="Conta e equipe">
          <header className="conta-eu">
            {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{inicial({ nome, email: eu })}</span>}
            <span>
              <strong>{nome || eu.split("@")[0]}</strong>
              <span>{eu}</span>
            </span>
          </header>

          <section className="conta-email">
            <label className="interruptor">
              <input
                type="checkbox"
                checked={euMembro?.recebe_email !== false}
                disabled={!euMembro || semColunaEmail}
                onChange={(e) => alternarEmail(e.target.checked)}
              />
              <span className="interruptor-trilho" aria-hidden />
              <span>Receber o e-mail diário</span>
            </label>
            <p className="ajuda">
              {semColunaEmail
                ? "Um admin precisa rodar supabase/equipe.sql no Supabase para cada pessoa poder escolher."
                : semColunaGerencias
                  ? "Um e-mail por manhã, só nos dias com novidade."
                  : minhasGerencias.length > 1
                    ? "Você está nas duas gerências e recebe dois e-mails por manhã, um de cada, só nos dias com novidade."
                    : `Um e-mail por manhã da gerência de ${NOME_GERENCIA[minhasGerencias[0]].toLowerCase()}, só nos dias com novidade.`}
            </p>
          </section>

          <section className="conta-equipe">
            <h2>Equipe, {todosAtivos.length} {todosAtivos.length === 1 ? "pessoa" : "pessoas"}</h2>
            {!semColunaGerencias && (
              <div className="conta-filtro" role="tablist" aria-label="Filtrar equipe por gerência">
                {(["todas", ...GERENCIAS] as const).map((g) => (
                  <button key={g} role="tab" aria-selected={filtro === g} className={filtro === g ? "atual" : ""} onClick={() => setFiltro(g)}>
                    {g === "todas" ? "Todas" : CURTO_GERENCIA[g]}
                    <span>{g === "todas" ? todosAtivos.length : todosAtivos.filter((m) => gerenciasDe(m).includes(g)).length}</span>
                  </button>
                ))}
              </div>
            )}
            {semColunaGerencias && souAdmin && (
              <p className="ajuda">Rode supabase/gerencias.sql no Supabase para vincular cada pessoa a uma gerência.</p>
            )}
            <ul className="conta-lista">{ativos.map(linha)}</ul>
            {bloqueados.length > 0 && (
              <details className="conta-bloqueados">
                <summary>{bloqueados.length} sem acesso</summary>
                <ul className="conta-lista">{bloqueados.map(linha)}</ul>
              </details>
            )}
            <p className="ajuda">
              Quem entra com conta Google @fnp.org.br começa na gerência de mobilidade.
              {souAdmin ? " Como admin, você escolhe as gerências de cada pessoa, dá o papel de admin ou bloqueia o acesso." : " Só admins mudam as gerências e o acesso."}
            </p>
          </section>

          <footer className="conta-rodape">
            <button className="botao-sair" onClick={aoSair}>Sair do radar</button>
          </footer>
        </div>
      )}
    </div>
  );
}
