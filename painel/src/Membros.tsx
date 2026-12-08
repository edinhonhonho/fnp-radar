import { useState } from "react";
import { api } from "./api";
import { inicial, Rosto } from "./Equipe";
import type { Membro } from "./tipos";

interface Props {
  eu: string;
  foto?: string | null;
  membros: Membro[];
  souAdmin: boolean;
  aoMudar: () => void;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

// Configurações > Membros (só admins): quem pode abrir o radar e quem é administrador.
export function Membros({ eu, foto, membros, souAdmin, aoMudar, aoErro, aoAviso }: Props) {
  const [novoEmail, setNovoEmail] = useState("");
  const [novoPapel, setNovoPapel] = useState<Membro["papel"]>("membro");
  const ativos = membros.filter((m) => m.ativo !== false);
  const bloqueados = membros.filter((m) => m.ativo === false);
  const admins = ativos.filter((m) => m.papel === "admin").length;

  if (!souAdmin) return <p className="so-leitura">Só administradores gerenciam os membros.</p>;

  async function mudar(m: Membro, valores: Partial<Membro>) {
    try {
      await api.atualizarMembro(m.email, valores);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  async function incluir(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.incluirMembro(novoEmail, novoPapel);
      aoAviso(`${novoEmail.trim().toLowerCase()} agora pode entrar no radar.`);
      setNovoEmail("");
      setNovoPapel("membro");
      aoMudar();
    } catch (err) {
      aoErro((err as Error).message);
    }
  }

  function linha(m: Membro) {
    const euMesmo = m.email.toLowerCase() === eu.toLowerCase();
    const ultimoAdmin = m.papel === "admin" && admins <= 1;
    return (
      <li key={m.email} className={m.ativo === false ? "bloqueado" : ""}>
        <Rosto url={m.foto || (euMesmo ? foto : null)} texto={inicial(m)} />
        <span className="conta-pessoa">
          <span className="membro-nome">{m.nome || m.email.split("@")[0]}{euMesmo ? " (você)" : ""}</span>
          <span className="membro-email">{m.email}</span>
        </span>
        {euMesmo || ultimoAdmin ? (
          <span className="membro-papel" title={euMesmo ? "Você não muda o próprio acesso" : "É o único admin"}>{m.papel === "admin" ? "Admin" : "Membro"}</span>
        ) : (
          <span className="conta-acoes">
            {m.ativo === false ? (
              <button className="botao-texto" onClick={() => mudar(m, { ativo: true })}>Liberar</button>
            ) : (
              <>
                <select aria-label={`Papel de ${m.email}`} value={m.papel} onChange={(e) => mudar(m, { papel: e.target.value as Membro["papel"] })}>
                  <option value="membro">Membro</option>
                  <option value="admin">Admin</option>
                </select>
                <button className="botao-texto perigo" onClick={() => confirm(`Tirar o acesso de ${m.email}?`) && mudar(m, { ativo: false })}>
                  Tirar acesso
                </button>
              </>
            )}
          </span>
        )}
      </li>
    );
  }

  return (
    <div className="equipe">
      <form className="form-fonte membros-novo" onSubmit={incluir}>
        <h3>Incluir pessoa</h3>
        <div className="membros-novo-campos">
          <label className="campo">
            <span>E-mail</span>
            <input type="email" required value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)} placeholder="nome@fnp.org.br" />
          </label>
          <label className="campo">
            <span>Papel</span>
            <select value={novoPapel} onChange={(e) => setNovoPapel(e.target.value as Membro["papel"])}>
              <option value="membro">Membro</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button className="botao" type="submit" disabled={!novoEmail.trim()}>Incluir</button>
        </div>
        <p className="ajuda">A pessoa entra com a conta Google desse e-mail. Membros veem tudo; admins também mudam sites, buscas, réguas e os membros.</p>
      </form>
      <ul className="conta-lista equipe-lista">{ativos.map(linha)}</ul>
      {bloqueados.length > 0 && (
        <details className="conta-bloqueados">
          <summary>{bloqueados.length} sem acesso</summary>
          <ul className="conta-lista equipe-lista">{bloqueados.map(linha)}</ul>
        </details>
      )}
    </div>
  );
}
