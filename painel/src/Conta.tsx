import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Aparelho } from "./Aparelho";
import { inicial, gerenciasDe } from "./Equipe";
import { GERENCIAS, NOME_GERENCIA, type Gerencia, type Membro } from "./tipos";

interface Props {
  eu: string;
  gerenciaAtiva: Gerencia;
  nome?: string | null;
  foto?: string | null;
  membros: Membro[];
  aoMudar: () => void;
  aoErro: (msg: string) => void;
  aoSair: () => void;
  trocarGerencia?: (g: Gerencia) => void;
}

// Menu da conta: abre ao passar o mouse, ao focar ou ao clicar na foto. Traz o e-mail diário, as gerências da pessoa e o botão de sair.
export function Conta({ eu, gerenciaAtiva, nome, foto, membros, aoMudar, aoErro, aoSair, trocarGerencia }: Props) {
  const [aberto, setAberto] = useState(false);
  const fechar = useRef<number | undefined>(undefined);
  const raiz = useRef<HTMLDivElement>(null);
  const euMembro = membros.find((m) => m.email === eu);
  const semColunaGerencias = membros.length > 0 && membros.every((m) => m.gerencias === undefined);
  const minhasGerencias = euMembro ? gerenciasDe(euMembro) : [gerenciaAtiva];
  const semColunaEmail = !!euMembro && euMembro.recebe_email === undefined;

  async function alternarGerencia(g: Gerencia, liga: boolean) {
    const novas = GERENCIAS.filter((x) => (x === g ? liga : minhasGerencias.includes(x)));
    try {
      await api.definirMinhasGerencias(eu, novas);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  const [cidadeNova, setCidadeNova] = useState("");
  const minhasCidades = euMembro?.cidades ?? [];
  const semColunaCidades = !!euMembro && euMembro.cidades === undefined;
  async function salvarCidades(lista: string[]) {
    try {
      await api.definirMinhasCidades(eu, lista);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }
  function incluirCidade() {
    const nome = cidadeNova.trim();
    if (!nome) return;
    setCidadeNova("");
    if (minhasCidades.some((c) => c.toLowerCase() === nome.toLowerCase())) return;
    void salvarCidades([...minhasCidades, nome]);
  }

  async function alternarEmail(recebe: boolean) {
    try {
      await api.definirRecebeEmail(eu, recebe);
      aoMudar();
    } catch (e) {
      aoErro((e as Error).message);
    }
  }

  const abertoEm = useRef(0);
  function abrir() {
    window.clearTimeout(fechar.current);
    if (!raiz.current?.querySelector(".conta-painel")) abertoEm.current = Date.now();
    setAberto(true);
  }
  // No toque, o mesmo gesto dispara "passar o mouse", foco e clique: o clique logo depois de abrir não pode fechar o menu.
  function alternar() {
    if (Date.now() - abertoEm.current < 600) return;
    setAberto((a) => !a);
  }
  function fecharLogo() {
    window.clearTimeout(fechar.current);
    fechar.current = window.setTimeout(() => setAberto(false), 220);
  }

  // No celular o menu é uma folha que sobe da base: a página de trás não rola enquanto ela está aberta.
  useEffect(() => {
    if (!aberto || !window.matchMedia("(max-width: 860px)").matches) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = antes; };
  }, [aberto]);

  // Arrastar a alça ou o cabeçalho para baixo fecha a folha.
  const arrasto = useRef<{ y: number; dy: number } | null>(null);
  const folha = useRef<HTMLDivElement>(null);
  function comecarArrasto(e: React.TouchEvent) {
    arrasto.current = { y: e.touches[0].clientY, dy: 0 };
    if (folha.current) folha.current.style.transition = "none";
  }
  function moverArrasto(e: React.TouchEvent) {
    if (!arrasto.current || !folha.current) return;
    const dy = Math.max(0, e.touches[0].clientY - arrasto.current.y);
    arrasto.current.dy = dy;
    folha.current.style.transform = `translateY(${dy}px)`;
  }
  function soltarArrasto() {
    const a = arrasto.current;
    arrasto.current = null;
    if (!folha.current) return;
    folha.current.style.transition = "";
    folha.current.style.transform = "";
    if (a && a.dy > 90) setAberto(false);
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

  return (
    <div className="conta" ref={raiz} onPointerEnter={(e) => e.pointerType === "mouse" && abrir()} onPointerLeave={(e) => e.pointerType === "mouse" && fecharLogo()}>
      <button
        className="conta-gatilho"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`Conta de ${eu}`}
        onClick={alternar}
        onFocus={abrir}
      >
        {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : <span className="avatar pequeno">{inicial({ nome, email: eu })}</span>}
      </button>
      {aberto && <div className="conta-fundo" onClick={() => setAberto(false)} aria-hidden />}
      {aberto && (
        <div className="conta-painel" role="dialog" aria-label="Conta" ref={folha}>
          <div className="conta-alca" onTouchStart={comecarArrasto} onTouchMove={moverArrasto} onTouchEnd={soltarArrasto} onTouchCancel={soltarArrasto}>
            <i aria-hidden />
          </div>
          <header className="conta-eu" onTouchStart={comecarArrasto} onTouchMove={moverArrasto} onTouchEnd={soltarArrasto} onTouchCancel={soltarArrasto}>
            {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{inicial({ nome, email: eu })}</span>}
            <span>
              <strong>{nome || eu.split("@")[0]}</strong>
              <span>{eu}</span>
            </span>
            <button type="button" className="conta-fechar" aria-label="Fechar o menu" onClick={() => setAberto(false)}>
              <svg viewBox="0 0 20 20" aria-hidden><path d="M5 5l10 10M15 5L5 15" /></svg>
            </button>
          </header>

          {trocarGerencia && (
            <section className="conta-gerencia" aria-label="Gerência">
              <h3>Gerência</h3>
              <div role="radiogroup" aria-label="Gerência">
                {GERENCIAS.map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={g === gerenciaAtiva} className={`g-${g}`} onClick={() => trocarGerencia(g)}>
                    {NOME_GERENCIA[g]}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="conta-email">
            {semColunaGerencias ? (
              <label className="interruptor">
                <input type="checkbox" checked={euMembro?.recebe_email !== false} disabled={!euMembro || semColunaEmail} onChange={(e) => alternarEmail(e.target.checked)} />
                <span className="interruptor-trilho" aria-hidden />
                <span>Receber o e-mail diário</span>
              </label>
            ) : (
              GERENCIAS.map((g) => (
                <label key={g} className="interruptor">
                  <input
                    type="checkbox"
                    checked={minhasGerencias.includes(g) && euMembro?.recebe_email !== false}
                    disabled={!euMembro}
                    onChange={(e) => alternarGerencia(g, e.target.checked)}
                  />
                  <span className="interruptor-trilho" aria-hidden />
                  <span>E-mail diário de {NOME_GERENCIA[g].toLowerCase()}</span>
                </label>
              ))
            )}
            <p className="ajuda">
              {semColunaEmail
                ? "Um admin precisa rodar supabase/equipe.sql no Supabase para cada pessoa poder escolher."
                : "Um e-mail por manhã de cada gerência ligada, só nos dias com novidade. Você pode receber os dois."}
            </p>
          </section>

          <section className="conta-cidades">
            <h3>Cidades de interesse</h3>
            {minhasCidades.length > 0 && (
              <ul className="cidades-lista">
                {minhasCidades.map((c) => (
                  <li key={c}>
                    {c}
                    <button type="button" aria-label={`Tirar ${c}`} onClick={() => salvarCidades(minhasCidades.filter((x) => x !== c))}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <form className="cidades-form" onSubmit={(e) => { e.preventDefault(); incluirCidade(); }}>
              <input
                value={cidadeNova}
                onChange={(e) => setCidadeNova(e.target.value)}
                placeholder="Ex.: Fortaleza ou Fortaleza, CE"
                aria-label="Nova cidade de interesse"
                maxLength={80}
                disabled={!euMembro || semColunaCidades}
              />
              <button type="submit" disabled={!cidadeNova.trim() || !euMembro || semColunaCidades}>Incluir</button>
            </form>
            <p className="ajuda">
              {semColunaCidades
                ? "Um admin precisa rodar supabase/cidades.sql no Supabase para ligar esta opção."
                : "Sempre que o robô achar uma notícia nova que cite uma dessas cidades, você recebe um e-mail com ela, mesmo que a nota seja baixa. O robô também passa a buscar notícias dessas cidades."}
            </p>
          </section>

          <Aparelho aoErro={aoErro} />

          <footer className="conta-rodape">
            <button className="botao-sair" onClick={aoSair}>
              <svg viewBox="0 0 20 20" aria-hidden><path d="M8 3.5H5.5a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5H8M12.5 6.5 16 10l-3.5 3.5M16 10H8" /></svg>
              Sair
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
