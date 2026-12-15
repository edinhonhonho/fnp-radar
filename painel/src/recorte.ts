// Recorte da FNP: municípios com 80 mil habitantes ou mais, pela estimativa mais recente do IBGE.
// A lista (municipiosFnp.json) é renovada todo mês pelo GitHub (pipeline/atualizar_municipios.py).
import dados from "./municipiosFnp.json";

type Linha = { ibge: string; nome: string; uf: string; populacao: number };

const semAcento = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function chave(municipio: string, uf: string): string {
  const nome = semAcento(municipio)
    .replace(/^(municipio|cidade) de /, "")
    .replace(/\s*[,/(-]\s*[a-z]{2}\)?$/, "");
  return `${uf.toUpperCase()}|${nome}`;
}

const indice = new Map<string, Linha>((dados.municipios as Linha[]).map((m) => [chave(m.nome, m.uf), m]));

export const ANO_ESTIMATIVA: number | null = (dados.ano as number | null) ?? null;

/** Dados do município se ele está no recorte (80 mil habitantes ou mais); senão null. */
export function doRecorte(municipio?: string | null, uf?: string | null): Linha | null {
  if (!municipio || !uf) return null;
  return indice.get(chave(municipio, uf)) ?? null;
}

export function dicaRecorte(m: Linha): string {
  const pop = m.populacao.toLocaleString("pt-BR");
  return `Município com 80 mil habitantes ou mais: ${pop} habitantes${ANO_ESTIMATIVA ? ` (estimativa do IBGE para ${ANO_ESTIMATIVA})` : ""}`;
}
