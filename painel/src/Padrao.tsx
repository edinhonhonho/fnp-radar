// O pattern da FNP: traços e meias-voltas arredondados nas cores da marca,
// espalhados numa grade com desvio fixo para o desenho não mudar a cada visita.
const CORES = ["#eeaf19", "#1c8846", "#3f6fbf", "#eeaf19", "#ffffff2e"];
const COLS = 12;
const LINHAS = 8;

function sorte(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function Padrao() {
  const pecas = [];
  for (let l = 0; l < LINHAS; l++) {
    for (let c = 0; c < COLS; c++) {
      const i = l * COLS + c;
      if (sorte(i + 1) < 0.28) continue;
      const x = c * 100 + 50 + (sorte(i + 7) - 0.5) * 46;
      const y = l * 100 + 50 + (sorte(i + 13) - 0.5) * 46;
      const cor = CORES[Math.floor(sorte(i + 3) * CORES.length)];
      const tipo = sorte(i + 5);
      const giro = [0, 90, 180, 270][Math.floor(sorte(i + 11) * 4)];
      const t = 14 + sorte(i + 17) * 26;
      const d =
        tipo < 0.2
          ? "M -14 -6 A 14 14 0 0 0 14 -6"
          : tipo < 0.6
            ? `M ${-t} 0 L ${t} 0`
            : `M 0 ${-t} L 0 ${t}`;
      pecas.push(<path key={i} d={d} stroke={cor} transform={`translate(${x} ${y}) rotate(${tipo < 0.2 ? giro : 0})`} />);
    }
  }
  return (
    <svg className="entrada-padrao" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {pecas}
    </svg>
  );
}
