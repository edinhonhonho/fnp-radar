import type { Oportunidade } from "./tipos";

const DIA = 86400000;

export function inicioDoDia(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Converte "2027-02-18" em data local (sem o deslocamento de fuso do Date.parse). */
export function dataLocal(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}

export function diasAte(prazo: string | null): number | null {
  if (!prazo) return null;
  return Math.round((dataLocal(prazo).getTime() - inicioDoDia().getTime()) / DIA);
}

export function textoPrazo(prazo: string | null): string {
  const d = diasAte(prazo);
  if (d === null) return "sem prazo informado";
  if (d < 0) return `encerrou há ${-d} ${-d === 1 ? "dia" : "dias"}`;
  if (d === 0) return "encerra hoje";
  if (d === 1) return "encerra amanhã";
  return `em ${d} dias`;
}

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const fmtDataAno = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const fmtMes = new Intl.DateTimeFormat("pt-BR", { month: "short" });

export function dataCurta(iso: string | null): string {
  if (!iso) return "—";
  const d = iso.length === 10 ? dataLocal(iso) : new Date(iso);
  return (d.getFullYear() === new Date().getFullYear() ? fmtData : fmtDataAno).format(d).replace(".", "");
}

export function mesCurto(d: Date): string {
  return fmtMes.format(d).replace(".", "");
}

export function quandoFoi(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `há ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

function compacto(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `${Math.round(v / 1_000).toLocaleString("pt-BR")} mil`;
  return v.toLocaleString("pt-BR");
}

const SIMBOLO: Record<string, string> = { USD: "US$", BRL: "R$", EUR: "€", GBP: "£" };

export function textoValor(o: Pick<Oportunidade, "valor_min" | "valor_max" | "moeda">): string | null {
  const { valor_min: a, valor_max: b } = o;
  if (!a && !b) return null;
  const s = o.moeda ? SIMBOLO[o.moeda] ?? o.moeda : "";
  if (a && b && a !== b) return `${s} ${compacto(a)} a ${compacto(b)}`.trim();
  return `até ${s} ${compacto((b || a)!)}`.replace("  ", " ");
}

export function dominio(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function nomeCurto(email: string | null): string {
  if (!email) return "ninguém";
  return email.split("@")[0];
}
