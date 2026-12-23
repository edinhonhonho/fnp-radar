import type { Noticia } from "./tipos";

const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const CIDADE_UF = /^(.+?)\s*(?:[,/]|\s-\s|\()\s*([A-Za-z]{2})\s*\)?$/;

/** "Fortaleza, CE", "Fortaleza/CE", "Fortaleza - CE" e "Fortaleza (CE)" viram nome e UF. Sem UF, só o nome. */
export function separarCidade(texto: string): { nome: string; uf: string } {
  const t = (texto ?? "").trim();
  const m = CIDADE_UF.exec(t);
  return m ? { nome: m[1].trim(), uf: m[2].toUpperCase() } : { nome: t, uf: "" };
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mesma regra do robô (pipeline/radar/resumo.py): o nome da cidade aparece no título, no resumo ou no município,
 *  sem diferenciar acento nem maiúscula. Com UF, só vale se a notícia não disser ser de outro estado. */
export function noticiasDasCidades(noticias: Noticia[], cidades: string[]): Noticia[] {
  const alvos = cidades
    .map(separarCidade)
    .filter((c) => c.nome)
    .map((c) => ({ padrao: new RegExp(`(?<![a-z0-9])${escapar(semAcento(c.nome))}(?![a-z0-9])`), uf: c.uf }));
  if (alvos.length === 0) return [];
  return noticias.filter((n) => {
    const texto = semAcento([n.titulo, n.resumo, n.municipio].filter(Boolean).join(" "));
    return alvos.some((a) => a.padrao.test(texto) && (!a.uf || !n.uf || n.uf.toUpperCase() === a.uf));
  });
}
