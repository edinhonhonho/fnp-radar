import { useEffect, useRef, useState } from "react";
import { Rosto, inicial } from "./Equipe";
import { nomeCurto } from "./formato";
import type { Membro } from "./tipos";

/** Primeiro nome para mostrar: o nome da conta Google ou, sem ele, o começo do e-mail ("edson.guimaraes" vira "Edson"). */
export function primeiroNome(m: { nome?: string | null; email: string }): string {
  const p = (m.nome || nomeCurto(m.email)).split(/[\s._-]+/)[0];
  return p.charAt(0).toUpperCase() + p.slice(1);
}

interface Props {
  membros: Membro[];
  valor: string | null;
  desabilitado?: boolean;
  aoEscolher: (email: string | null) => void;
}

// Lista de responsáveis com a foto de cada pessoa ao lado do primeiro nome (o <select> do navegador não mostra imagem).
export function SeletorResponsavel({ membros, valor, desabilitado, aoEscolher }: Props) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const atual = membros.find((m) => m.email === valor);
  const opcoes = membros.filter((m) => m.ativo !== false || m.email === valor);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  function teclas(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setAberto(false);
      raiz.current?.querySelector<HTMLButtonElement>(".resp-gatilho")?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const itens = Array.from(raiz.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? []);
      const i = itens.indexOf(document.activeElement as HTMLButtonElement);
      itens[(i + (e.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length]?.focus();
    }
  }

  const escolher = (email: string | null) => { setAberto(false); if (email !== valor) aoEscolher(email); };
  const rosto = (m?: Membro) =>
    m ? <Rosto url={m.foto} texto={inicial(m)} /> : <span className="avatar avatar-vazio" aria-hidden>–</span>;

  return (
    <div className="resp" ref={raiz} onKeyDown={teclas}>
      <button
        type="button" className="resp-gatilho" disabled={desabilitado} aria-haspopup="listbox" aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        {rosto(atual)}
        <span>{atual ? primeiroNome(atual) : valor ? nomeCurto(valor) : "Ninguém ainda"}</span>
        <svg viewBox="0 0 20 20" aria-hidden><path d="M5 8l5 5 5-5" /></svg>
      </button>
      {aberto && (
        <div className="resp-menu" role="listbox" aria-label="Responsável">
          <button type="button" role="option" aria-selected={!valor} className="resp-opcao" onClick={() => escolher(null)}>
            {rosto(undefined)}<span>Ninguém ainda</span>
          </button>
          {opcoes.map((m) => (
            <button type="button" key={m.email} role="option" aria-selected={m.email === valor} className="resp-opcao" onClick={() => escolher(m.email)}>
              {rosto(m)}<span>{primeiroNome(m)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
