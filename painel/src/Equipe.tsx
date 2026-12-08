import { useState } from "react";
import { api } from "./api";
import { CURTO_GERENCIA, GERENCIAS, type Gerencia, type Membro } from "./tipos";

export function inicial(m: { nome?: string | null; email: string }) {
  return (m.nome || m.email).slice(0, 1).toUpperCase();
}

// Foto da conta Google; se não houver ou não carregar, a inicial do nome.
export function Rosto({ url, texto }: { url?: string | null; texto: string }) {
  const [falhou, setFalhou] = useState(false);
  if (url && !falhou) {
    return <img className="avatar avatar-foto" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
  }
  return <span className="avatar" aria-hidden>{texto}</span>;
}

export const gerenciasDe = (m: Membro): Gerencia[] => m.gerencias ?? ["mobilidade"];

interface Props {
  eu: string;
  foto?: string | null;
  membros: Membro[];
  aoMudar: () => void;
  aoErro: (msg: string) => void;
}

// Seção Equipe das Configurações: quem tem acesso, o papel e as gerências de cada pessoa.
export function Equipe({ eu, foto, membros, aoMudar, aoErro }: Props) {
  const [filtro, setFiltro] = useState<Gerencia | "todas">("todas");
  const souAdmin = membros.some((m) => m.email === eu && m.papel === "admin");
  const todosAtivos = membros.filter((m) => m.ativo !== false);
  const ativos = todosAtivos.filter((m) => filtro === "todas" || gerenciasDe(m).includes(filtro));
  const bloqueados = membros.filter((m) => m.ativo === false);
  const semColunaGerencias = membros.length > 0 && membros.every((m) => m.gerencias === undefined);

  async function mudar(m: Membro, valores: Partial<Membro>) {
    try {
      await api.atualizarMembro(m.email, valores);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  function gerenciasDaLinha(m: Membro) {
    if (semColunaGerencias) return null;
    const suas = gerenciasDe(m);
    return (
      <span className="conta-gerencias" title="E-mails diários que a pessoa escolheu receber">
        {suas.length === 0 ? <span className="chip-g">Sem e-mail</span> : suas.map((g) => <span key={g} className={`chip-g g-${g} ligado fixo`}>{CURTO_GERENCIA[g]}</span>)}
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
          {m.ativo !== false && gerenciasDaLinha(m)}
        </span>
        {souAdmin && !euMesmo ? (
          <span className="conta-acoes">
            {m.ativo === false ? (
              <button className="botao-texto" onClick={() => mudar(m, { ativo: true })}>Liberar</button>
            ) : (
              <>
                <select aria-label={`Papel de ${m.email}`} value={m.papel} onChange={(e) => mudar(m, { papel: e.target.value as Membro["papel"] })}>
                  <option value="membro">Membro</option>
                  <option value="admin">Admin</option>
                </select>
                <button className="botao-texto perigo" onClick={() => confirm(`Bloquear o acesso de ${m.email}?`) && mudar(m, { ativo: false })}>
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
    <div className="equipe">
      {!souAdmin && <p className="so-leitura">Você pode ver a equipe. Só admins mudam papéis e acessos.</p>}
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
      <ul className="conta-lista equipe-lista">{ativos.map(linha)}</ul>
      {bloqueados.length > 0 && (
        <details className="conta-bloqueados">
          <summary>{bloqueados.length} sem acesso</summary>
          <ul className="conta-lista equipe-lista">{bloqueados.map(linha)}</ul>
        </details>
      )}
      <p className="ajuda">
        As etiquetas mostram de quais gerências cada pessoa recebe o e-mail diário. Cada um escolhe os seus no menu da foto; quem entra
        começa recebendo o de mobilidade.
      </p>
    </div>
  );
}
