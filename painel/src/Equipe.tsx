import { useState } from "react";
import { api } from "./api";
import { CURTO_GERENCIA, GERENCIAS, NOME_GERENCIA, type Gerencia, type Membro } from "./tipos";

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

export const gerenciasDe = (m: Membro): Gerencia[] => (m.gerencias && m.gerencias.length ? m.gerencias : ["mobilidade"]);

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

  // Liga ou desliga uma gerência da pessoa; sempre sobra pelo menos uma.
  function alternarGerencia(m: Membro, g: Gerencia) {
    const atuais = gerenciasDe(m);
    const novas = atuais.includes(g) ? atuais.filter((x) => x !== g) : GERENCIAS.filter((x) => atuais.includes(x) || x === g);
    if (novas.length === 0) return;
    mudar(m, { gerencias: novas });
  }

  function gerenciasDaLinha(m: Membro) {
    if (semColunaGerencias) return null;
    const suas = gerenciasDe(m);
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
      {!souAdmin && <p className="so-leitura">Você pode ver a equipe. Só admins mudam gerências, papéis e acessos.</p>}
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
      {semColunaGerencias && souAdmin && <p className="ajuda">Rode supabase/gerencias.sql no Supabase para vincular cada pessoa a uma gerência.</p>}
      <ul className="conta-lista equipe-lista">{ativos.map(linha)}</ul>
      {bloqueados.length > 0 && (
        <details className="conta-bloqueados">
          <summary>{bloqueados.length} sem acesso</summary>
          <ul className="conta-lista equipe-lista">{bloqueados.map(linha)}</ul>
        </details>
      )}
      <p className="ajuda">
        Quem entra com conta Google @fnp.org.br começa na gerência de mobilidade. O e-mail diário de cada gerência vai só para quem está
        nela e não desligou o recebimento; quem está nas duas recebe os dois.
      </p>
    </div>
  );
}
