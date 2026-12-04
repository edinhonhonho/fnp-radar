import { useState } from "react";
import { sb, traduzirErro } from "./api";
import { Padrao } from "./Padrao";

export const DOMINIO = "fnp.org.br";

export function Login({ semAcesso, email, aoSair }: { semAcesso?: boolean; email?: string; aoSair?: () => void }) {
  const [erro, setErro] = useState(() => {
    // O Supabase devolve o erro na URL quando o Google ou o gancho de domínio recusam o acesso
    const p = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    return p.get("error_description")?.replace(/\+/g, " ") ?? "";
  });
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    if (!sb) return;
    setErro("");
    setEnviando(true);
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
        queryParams: { hd: DOMINIO, prompt: "select_account" },
      },
    });
    if (error) {
      setEnviando(false);
      setErro(traduzirErro(error.message));
    }
  }

  const foraDoDominio = semAcesso && email && !email.endsWith(`@${DOMINIO}`);

  return (
    <main className="entrada">
      <Padrao />
      <section className="entrada-caixa">
        <img className="entrada-logo" src="/marca/fnp-logo.svg" alt="Frente Nacional de Prefeitas e Prefeitos" />
        <h1>Radar mobilidade</h1>
        <p className="lede">Um agente lê páginas de financiadores e busca na web todo dia, e a IA separa editais, prêmios, sinais e notícias de mobilidade urbana e segurança viária que importam para a equipe.</p>
        {semAcesso ? (
          <>
            <p className="erro" role="alert">
              {foraDoDominio
                ? `${email} não é uma conta @${DOMINIO}. Entre com o seu e-mail da FNP.`
                : `O acesso de ${email} está bloqueado. Fale com um admin da equipe.`}
            </p>
            <button className="botao" onClick={aoSair}>Sair e trocar de conta</button>
          </>
        ) : (
          <div className="entrada-acoes">
            <button className="botao-google" onClick={entrar} disabled={enviando}>
              <svg viewBox="0 0 48 48" aria-hidden>
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              {enviando ? "Abrindo o Google…" : "Entrar com Google"}
            </button>
            <p className="ajuda">Só contas @{DOMINIO}.</p>
            {erro && <p className="erro" role="alert">{traduzirErro(erro)}</p>}
          </div>
        )}
      </section>
    </main>
  );
}
