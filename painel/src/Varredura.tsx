import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { dataCurta, diasAte, textoPrazo } from "./formato";
import { ROTULO_TIPO, type Oportunidade } from "./tipos";

// O radar: o centro é hoje, a distância até o centro é o tempo até o prazo.
// Cada financiador ocupa sempre a mesma direção, então chamadas do mesmo doador se agrupam.
const TAM = 600;
const C = TAM / 2;
const R_MIN = 34;
const R_MAX = 246;
const R_ORBITA = 276;
const VOLTA_S = 9;

interface Props {
  itens: Oportunidade[];
  horizonte: number;
  aoAbrir: (o: Oportunidade) => void;
  selecionado?: number | null;
  rodape?: ReactNode;
  cabeca?: ReactNode;
  foco?: number | null;
  aoFocar?: (id: number | null) => void;
}

interface Ponto {
  o: Oportunidade;
  dias: number | null;
  ang: number;
  r: number;
  x: number;
  y: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

// Som do radar: um "pim" curto no instante em que o feixe passa por um achado e ele pisca.
// Quanto maior a nota, mais agudo. O navegador só libera áudio depois de um clique ou tecla na página.
const CHAVE_SOM = "radar.som";
function somGuardado(): boolean {
  try {
    return localStorage.getItem(CHAVE_SOM) !== "off";
  } catch {
    return true;
  }
}

function usarSomDoRadar(raiz: React.RefObject<SVGSVGElement | null>, ligado: boolean) {
  const contexto = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!ligado || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const liberar = () => {
      if (!contexto.current) contexto.current = new Ctx();
      if (contexto.current.state === "suspended") void contexto.current.resume();
    };
    window.addEventListener("pointerdown", liberar);
    window.addEventListener("keydown", liberar);

    // Ping de sonar: um tom limpo que cai um pouco de altura, com um clique no começo e ecos que se apagam.
    let eco: { entrada: GainNode } | null = null;
    const montarEco = (ac: AudioContext) => {
      const entrada = ac.createGain();
      const atraso = ac.createDelay(1);
      atraso.delayTime.value = 0.21;
      const volta = ac.createGain();
      volta.gain.value = 0.38;
      const abafa = ac.createBiquadFilter();
      abafa.type = "lowpass";
      abafa.frequency.value = 1800;
      entrada.connect(ac.destination);
      entrada.connect(atraso);
      atraso.connect(abafa).connect(volta).connect(atraso);
      abafa.connect(ac.destination);
      return { entrada };
    };
    const pim = (nota: number) => {
      const ac = contexto.current;
      if (!ac || ac.state !== "running") return;
      eco ??= montarEco(ac);
      const agora = ac.currentTime;
      const f = 760 + Math.max(0, Math.min(5, nota)) * 110;
      const duracao = 1.1;
      const tom = ac.createOscillator();
      const ganho = ac.createGain();
      tom.type = "sine";
      tom.frequency.setValueAtTime(f * 1.04, agora);
      tom.frequency.exponentialRampToValueAtTime(f, agora + 0.12);
      ganho.gain.setValueAtTime(0.0001, agora);
      ganho.gain.exponentialRampToValueAtTime(0.09, agora + 0.006);
      ganho.gain.exponentialRampToValueAtTime(0.0001, agora + duracao);
      tom.connect(ganho).connect(eco.entrada);
      tom.start(agora);
      tom.stop(agora + duracao + 0.05);
      // Harmônico fraco que dá o timbre metálico do sonar.
      const alto = ac.createOscillator();
      const ganhoAlto = ac.createGain();
      alto.type = "sine";
      alto.frequency.value = f * 2.01;
      ganhoAlto.gain.setValueAtTime(0.0001, agora);
      ganhoAlto.gain.exponentialRampToValueAtTime(0.018, agora + 0.004);
      ganhoAlto.gain.exponentialRampToValueAtTime(0.0001, agora + 0.25);
      alto.connect(ganhoAlto).connect(eco.entrada);
      alto.start(agora);
      alto.stop(agora + 0.3);
      // Clique curto de ruído no ataque.
      const n = Math.floor(ac.sampleRate * 0.012);
      const buf = ac.createBuffer(1, n, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const ruido = ac.createBufferSource();
      const ganhoRuido = ac.createGain();
      ganhoRuido.gain.value = 0.05;
      ruido.buffer = buf;
      ruido.connect(ganhoRuido).connect(ac.destination);
      ruido.start(agora);
    };

    // Cada piscada é uma volta nova da animação do achado: quando o número da volta sobe, toca.
    const voltas = new WeakMap<Element, number>();
    let quadro = 0;
    const ciclo = () => {
      let tocados = 0;
      raiz.current?.querySelectorAll<SVGGElement>(".blip").forEach((el) => {
        const anim = el.getAnimations()[0];
        const volta = anim?.effect?.getComputedTiming().currentIteration;
        if (volta == null) return;
        const antes = voltas.get(el);
        voltas.set(el, volta);
        if (antes !== undefined && volta > antes && tocados < 3) {
          tocados += 1;
          pim(Number(el.dataset.nota ?? 3));
        }
      });
      quadro = requestAnimationFrame(ciclo);
    };
    quadro = requestAnimationFrame(ciclo);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("pointerdown", liberar);
      window.removeEventListener("keydown", liberar);
    };
  }, [ligado, raiz]);
}

export function Varredura({ itens, horizonte, aoAbrir, selecionado, rodape, foco: focoFora, aoFocar, cabeca }: Props) {
  const [focoDentro, setFocoDentro] = useState<number | null>(null);
  const [som, setSom] = useState(somGuardado);
  const svgRef = useRef<SVGSVGElement>(null);
  usarSomDoRadar(svgRef, som);
  const foco = focoFora !== undefined ? focoFora : focoDentro;
  const setFoco = (id: number | null) => {
    setFocoDentro(id);
    aoFocar?.(id);
  };

  const pontos: Ponto[] = useMemo(() => {
    const lista: Ponto[] = [];
    for (const o of itens) {
      if (o.tipo === "sinal") continue;
      const dias = diasAte(o.prazo);
      if (dias !== null && (dias < 0 || dias > horizonte)) continue;
      const base = hash((o.financiador ?? o.titulo).toLowerCase()) * 360;
      const ang = (base + (hash(String(o.id)) - 0.5) * 26 + 360) % 360;
      const r = dias === null ? R_ORBITA : R_MIN + (dias / horizonte) * (R_MAX - R_MIN);
      const rad = (ang * Math.PI) / 180;
      lista.push({ o, dias, ang, r, x: C + r * Math.sin(rad), y: C - r * Math.cos(rad) });
    }
    return lista.sort((a, b) => a.o.nota - b.o.nota);
  }, [itens, horizonte]);

  const aneis = useMemo(() => {
    const passo = horizonte <= 60 ? 15 : horizonte <= 120 ? 30 : 45;
    const lista: Array<{ dias: number; r: number }> = [];
    for (let d = passo; d <= horizonte; d += passo) lista.push({ dias: d, r: R_MIN + (d / horizonte) * (R_MAX - R_MIN) });
    return lista;
  }, [horizonte]);

  const rUrgente = R_MIN + (Math.min(14, horizonte) / horizonte) * (R_MAX - R_MIN);
  const emFoco = pontos.find((p) => p.o.id === (foco ?? selecionado)) ?? null;
  const comPrazo = pontos.filter((p) => p.dias !== null).length;

  return (
    <figure className="varredura">
      {cabeca}
      <button
        type="button"
        className="som-radar"
        aria-pressed={som}
        title={som ? "Desligar o som do radar" : "Ligar o som do radar"}
        onClick={() => {
          const novo = !som;
          setSom(novo);
          try { localStorage.setItem(CHAVE_SOM, novo ? "on" : "off"); } catch { /* vale até recarregar */ }
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden>
          <path d="M3 8v4h3l4 3.5v-11L6 8H3Z" />
          {som ? <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.5a6.4 6.4 0 0 1 0 9" /> : <path d="m13 8 4 4m0-4-4 4" />}
        </svg>
        <span className="so-leitor">{som ? "Som ligado" : "Som desligado"}</span>
      </button>
      <div className="escopo">
        <div className="feixe" style={{ animationDuration: `${VOLTA_S}s` }} aria-hidden />
        <svg ref={svgRef} viewBox={`0 0 ${TAM} ${TAM}`} role="group" aria-label={`Radar de prazos: ${comPrazo} oportunidades com prazo nos próximos ${horizonte} dias`}>
          <defs>
            <radialGradient id="zona-urgente">
              <stop offset="0%" stopColor="var(--alerta)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--alerta)" stopOpacity="0.06" />
            </radialGradient>
          </defs>
          <circle cx={C} cy={C} r={rUrgente} fill="url(#zona-urgente)" />
          <circle cx={C} cy={C} r={rUrgente} className="anel-urgente" />
          {aneis.map((a) => (
            <g key={a.dias}>
              <circle cx={C} cy={C} r={a.r} className="anel" />
              <text x={C + 6} y={C - a.r + 14} className="anel-rotulo">{a.dias} d</text>
            </g>
          ))}
          <circle cx={C} cy={C} r={R_ORBITA} className="orbita" />
          <text x={C} y={C + R_ORBITA + 18} textAnchor="middle" className="anel-rotulo">sem data informada</text>
          <line x1={C - R_MAX} y1={C} x2={C + R_MAX} y2={C} className="eixo" />
          <line x1={C} y1={C - R_MAX} x2={C} y2={C + R_MAX} className="eixo" />

          {pontos.map((p) => {
            const comp = 8 + p.o.nota * 1.8;
            const curva = 5 + p.o.nota * 0.5;
            // sem data: meia-volta do pattern, aberta para fora; com data: traço deitado na direção da volta
            const forma =
              p.dias === null
                ? `M ${-curva} 0 A ${curva} ${curva} 0 0 0 ${curva} 0`
                : `M ${-comp / 2} 0 L ${comp / 2} 0`;
            const atraso = (p.ang / 360) * VOLTA_S - VOLTA_S;
            const ativo = p.o.id === (foco ?? selecionado);
            return (
              <g
                key={p.o.id}
                className={`blip tipo-${p.o.tipo} ${p.dias === null ? "sem-data" : ""} ${p.dias !== null && p.dias <= 14 ? "perto" : ""} ${ativo ? "ativo" : ""}`}
                style={{ animationDelay: `${atraso}s`, animationDuration: `${VOLTA_S}s` }}
                transform={`translate(${p.x} ${p.y}) rotate(${p.ang})`}
                data-nota={p.o.nota}
                tabIndex={0}
                role="button"
                aria-label={`${p.o.titulo}, ${p.o.financiador ?? ROTULO_TIPO[p.o.tipo]}, ${p.dias === null ? "sem data" : textoPrazo(p.o.prazo)}, nota ${p.o.nota}`}
                onMouseEnter={() => setFoco(p.o.id)}
                onMouseLeave={() => setFoco(null)}
                onFocus={() => setFoco(p.o.id)}
                onBlur={() => setFoco(null)}
                onClick={() => aoAbrir(p.o)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    aoAbrir(p.o);
                  }
                }}
              >
                <path d={forma} className="blip-halo" strokeWidth={18} />
                <path d={forma} className="blip-traco" strokeWidth={ativo ? 9 : 7} />
              </g>
            );
          })}

          <circle cx={C} cy={C} r={R_MIN - 12} className="centro" />
          <text x={C} y={C + 4} textAnchor="middle" className="centro-rotulo">hoje</text>
        </svg>
      </div>
      <figcaption className="leitura" aria-live="polite">
        {emFoco ? (
          <>
            <span className={`leitura-tipo tipo-${emFoco.o.tipo}`}>
              {ROTULO_TIPO[emFoco.o.tipo]}, nota {emFoco.o.nota}
            </span>
            <span className="leitura-titulo">{emFoco.o.titulo}</span>
            <span className="leitura-meta">
              {[emFoco.o.financiador, emFoco.dias === null ? "sem data informada" : `${dataCurta(emFoco.o.prazo)}, ${textoPrazo(emFoco.o.prazo)}`]
                .filter(Boolean)
                .join(", ")}
            </span>
          </>
        ) : (
          <span className="leitura-dica">
            Quanto mais perto do centro, mais perto do prazo. Cada financiador fica sempre na mesma direção.
          </span>
        )}
      </figcaption>
      {rodape}
    </figure>
  );
}
