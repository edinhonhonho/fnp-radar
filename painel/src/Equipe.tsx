import { useState } from "react";
import type { Gerencia, Membro } from "./tipos";

export function inicial(m: { nome?: string | null; email: string }) {
  return (m.nome || m.email).slice(0, 1).toUpperCase();
}

// Foto da conta Google; se não houver ou não carregar, a inicial do nome.
export function Rosto({ url, texto }: { url?: string | null; texto: string }) {
  const [falhou, setFalhou] = useState(false);
  if (url && !falhou) {
    return <img className="avatar avatar-foto" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
  }
  return <span className="avatar" aria-hidden>{texto}</span>;
}

export const gerenciasDe = (m: Membro): Gerencia[] => m.gerencias ?? ["mobilidade"];
