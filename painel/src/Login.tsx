import { useState } from "react";
import { sb, traduzirErro } from "./api";

export function Login({ semAcesso, email, aoSair }: { semAcesso?: boolean; email?: string; aoSair?: () => void }) {
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [form, setForm] = useState({ email: "", senha: "" });
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return;
    setErro("");
    setAviso("");
    setEnviando(true);
    const { email, senha } = form;
    const r =
      modo === "entrar"
        ? await sb.auth.signInWithPassword({ email, password: senha })
        : await sb.auth.signUp({ email, password: senha });
    setEnviando(false);
    if (r.error) return setErro(traduzirErro(r.error.message));
    if (modo === "criar" && !r.data.session) setAviso("Acesso criado. Confirme pelo e-mail recebido (ou peça a um admin para confirmar) e depois entre.");
  }

  return (
    <main className="entrada">
      <div className="entrada-escopo" aria-hidden>
        <span className="feixe" />
        <i /><i /><i /><i />
      </div>
      <section className="entrada-caixa">
        <h1>Radar de editais</h1>
        <p className="lede">Um agente lê páginas de financiadores e busca na web todo dia, e a IA separa os editais, prêmios e sinais de mobilidade urbana que importam para a equipe.</p>
        {semAcesso ? (
          <>
            <p className="erro">
              {email} entrou, mas ainda não faz parte da equipe. Peça a um admin para incluir este e-mail na aba Equipe.
            </p>
            <button className="botao" onClick={aoSair}>Sair</button>
          </>
        ) : (
          <form onSubmit={enviar}>
            <label className="campo">
              <span>E-mail</span>
              <input type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label className="campo">
              <span>Senha</span>
              <input
                type="password" minLength={8} required
                autoComplete={modo === "entrar" ? "current-password" : "new-password"}
                value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })}
              />
            </label>
            {erro && <p className="erro" role="alert">{erro}</p>}
            {aviso && <p className="aviso" role="status">{aviso}</p>}
            <button className="botao" type="submit" disabled={enviando}>
              {enviando ? "Aguarde…" : modo === "entrar" ? "Entrar" : "Criar acesso"}
            </button>
            <button type="button" className="botao-texto" onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}>
              {modo === "entrar" ? "Primeira vez? Criar acesso" : "Já tenho acesso"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
