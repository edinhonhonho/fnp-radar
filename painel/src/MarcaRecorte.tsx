import { dicaRecorte, doRecorte } from "./recorte";

/** Selo "Recorte FNP": aparece quando a notícia é de um município com 80 mil habitantes ou mais. */
export function MarcaRecorte({ municipio, uf }: { municipio?: string | null; uf?: string | null }) {
  const m = doRecorte(municipio, uf);
  if (!m) return null;
  return (
    <span className="marca-fnp" title={dicaRecorte(m)}>
      Recorte FNP
    </span>
  );
}
