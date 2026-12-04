import { useEffect, useMemo, useRef, useState } from "react";
import { dataCurta, semAcento } from "./formato";
import { ROTULO_TIPO, type Oportunidade } from "./tipos";

export interface Destino {
  rotulo: string;
  acao: () => void;
  dica?: string;
}

interface Props {
  aberta: boolean;
  fechar: () => void;
  itens: Oportunidade[];
  destinos: Destino[];
  aoAbrir: (o: Oportunidade) => void;
}

export function Paleta({ aberta, fechar, itens, destinos, aoAbrir }: Props) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (aberta) {
      setQ("");
      setI(0);
      setTimeout(() => campo.current?.focus(), 0);
    }
  }, [aberta]);

  const resultados = useMemo(() => {
    const t = semAcento(q.trim());
    const ds = destinos.filter((d) => !t || semAcento(d.rotulo).includes(t)).map((d) => ({ tipo: "destino" as const, d }));
    const os = t
      ? itens
          .filter((o) => semAcento(`${o.titulo} ${o.financiador ?? ""}`).includes(t))
          .slice(0, 8)
          .map((o) => ({ tipo: "op" as const, o }))
      : [];
    return [...os, ...ds];
  }, [q, itens, destinos]);

  if (!aberta) return null;

  function escolher(k: number) {
    const r = resultados[k];
    if (!r) return;
    fechar();
    if (r.tipo === "op") aoAbrir(r.o);
    else r.d.acao();
  }

  return (
    <div className="paleta-fundo" onMouseDown={fechar}>
      <div className="paleta" role="dialog" aria-label="Ir para" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={campo}
          value={q}
          placeholder="Procurar oportunidade ou ir para uma tela…"
          onChange={(e) => {
            setQ(e.target.value);
            setI(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI(Math.min(resultados.length - 1, i + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI(Math.max(0, i - 1)); }
            if (e.key === "Enter") escolher(i);
            if (e.key === "Escape") fechar();
          }}
        />
        <ul>
          {resultados.map((r, k) => (
            <li key={r.tipo === "op" ? `o${r.o.id}` : `d${r.d.rotulo}`}>
              <button className={k === i ? "ativo" : ""} onMouseEnter={() => setI(k)} onClick={() => escolher(k)}>
                {r.tipo === "op" ? (
                  <>
                    <span className={`bolinha tipo-${r.o.tipo}`} aria-hidden />
                    <span className="p-titulo">{r.o.titulo}</span>
                    <span className="p-dica">{r.o.prazo ? dataCurta(r.o.prazo) : ROTULO_TIPO[r.o.tipo]}</span>
                  </>
                ) : (
                  <>
                    <span className="bolinha destino" aria-hidden />
                    <span className="p-titulo">{r.d.rotulo}</span>
                    {r.d.dica && <kbd>{r.d.dica}</kbd>}
                  </>
                )}
              </button>
            </li>
          ))}
          {resultados.length === 0 && <li className="p-vazio">Nada encontrado para “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}
