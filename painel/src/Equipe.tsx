import { useState } from "react";
import { api } from "./api";
import type { Membro } from "./tipos";

interface Props {
  membros: Membro[];
  eu: string;
  aoMudar: () => void;
  aoErro: (msg: string) => void;
  aoAviso: (msg: string) => void;
}

export function Equipe({ membros, eu, aoMudar, aoErro, aoAviso }: Props) {
  const souAdmin = membros.some((m) => m.email === eu && m.papel === "admin");
  const [novo, setNovo] = useState<Membro>({ email: "", nome: "", papel: "membro" });

  async function incluir(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.salvarMembro(novo);
      aoAviso(`${novo.email} incluído. Agora crie o acesso dessa pessoa (veja abaixo).`);
      setNovo({ email: "", nome: "", papel: "membro" });
      aoMudar();
    } catch (err) {
      aoErro((err as Error).message);
    }
  }

  return (
    <div className="equipe">
      <header className="pagina-cabeca">
        <h1>Equipe</h1>
        <p className="lede">Quem pode ver e editar o radar.</p>
      </header>
      <ul className="membros">
        {membros.map((m) => (
          <li key={m.email}>
            <span className="avatar" aria-hidden>{(m.nome || m.email).slice(0, 1).toUpperCase()}</span>
            <span className="membro-nome">{m.nome || m.email.split("@")[0]}{m.email === eu ? " (você)" : ""}</span>
            <span className="membro-email">{m.email}</span>
            <span className="membro-papel">{m.papel === "admin" ? "Admin" : "Membro"}</span>
            {souAdmin && m.email !== eu && (
              <button className="botao-texto perigo" onClick={async () => {
                if (!confirm(`Tirar ${m.email} da equipe?`)) return;
                await api.removerMembro(m.email).catch((e) => aoErro(e.message));
                aoMudar();
              }}>Remover</button>
            )}
          </li>
        ))}
      </ul>
      {souAdmin ? (
        <form className="form-membro" onSubmit={incluir}>
          <h2>Incluir pessoa</h2>
          <div className="grade-form">
            <label className="campo"><span>E-mail</span><input type="email" required value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} /></label>
            <label className="campo"><span>Nome</span><input value={novo.nome ?? ""} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
            <label className="campo"><span>Papel</span>
              <select value={novo.papel} onChange={(e) => setNovo({ ...novo, papel: e.target.value as Membro["papel"] })}>
                <option value="membro">Membro</option><option value="admin">Admin (pode incluir pessoas)</option>
              </select>
            </label>
          </div>
          <button className="botao" type="submit">Incluir na equipe</button>
          <p className="ajuda">
            Depois de incluir, a pessoa cria a própria senha em “Criar acesso”, na tela de entrada, com o mesmo e-mail. Se o Supabase pedir confirmação por e-mail, confirme a conta em Authentication → Users.
          </p>
        </form>
      ) : (
        <p className="ajuda">Só admins incluem pessoas. Fale com um admin da lista acima.</p>
      )}
    </div>
  );
}
