// Nota de 0 a 5: o número escrito e a régua de cinco tracinhos, para ninguém precisar adivinhar o que os tracinhos são.
export function Nota({ valor, grande = false, extra }: { valor: number; grande?: boolean; extra?: string }) {
  const rotulo = `Nota ${valor} de 5${extra ? `: ${extra}` : ""}`;
  return (
    <span className={`nota-selo ${grande ? "grande" : ""}`} title={rotulo} aria-label={rotulo} role="img">
      <span className="nota-txt" aria-hidden>
        Nota <b>{valor}</b>
      </span>
      <span className="nota-barras" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} className={n <= valor ? "cheia" : ""} />
        ))}
      </span>
    </span>
  );
}
