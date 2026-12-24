import { useEffect, useState } from "react";
import { api } from "./api";

// ---- Service worker ---------------------------------------------------------------------------------------------

export function registrarServiceWorker() {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* o painel funciona igual, só sem o modo offline */ });
  });
}

// ---- Instalar como aplicativo -----------------------------------------------------------------------------------

interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
let guardado: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  guardado = e as EventoInstalar;
  avisar();
});
window.addEventListener("appinstalled", () => {
  guardado = null;
  avisar();
});

export const emApp = (): boolean =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const ehIos = (): boolean =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function useInstalar() {
  const [, forca] = useState(0);
  useEffect(() => {
    const f = () => forca((n) => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  return {
    instalado: emApp(),
    ios: ehIos(),
    /** O navegador ofereceu a instalação (Chrome, Edge e outros no Android e no computador). */
    pode: guardado !== null,
    async instalar() {
      if (!guardado) return;
      await guardado.prompt();
      await guardado.userChoice;
      guardado = null;
      avisar();
    },
  };
}

// ---- Notificações -----------------------------------------------------------------------------------------------

export type EstadoPush = "indisponivel" | "instalar-no-iphone" | "bloqueado" | "sem-chave" | "desligado" | "ligado";

const suportaPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function estadoPush(): Promise<EstadoPush> {
  if (!suportaPush()) return ehIos() && !emApp() ? "instalar-no-iphone" : "indisponivel";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return "indisponivel";
  const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === "granted") return "ligado";
  return "desligado";
}

function chaveEmBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function nomeDoAparelho(): string {
  const ua = navigator.userAgent;
  const so = /android/i.test(ua) ? "Android" : /iphone|ipad|ipod/i.test(ua) ? "iPhone" : /windows/i.test(ua) ? "Windows" : /mac/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "Aparelho";
  const nav = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "navegador";
  return `${so}, ${nav}${emApp() ? " (app)" : ""}`;
}

export async function ligarPush(): Promise<void> {
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("A permissão de notificação foi negada. Libere nas configurações do navegador ou do aparelho.");
  const chave = await api.chavePublicaPush();
  if (!chave) throw new Error("As notificações ainda não foram preparadas. Um admin precisa rodar supabase/push.sql e o workflow “Preparar notificações no celular”.");
  const reg = await navigator.serviceWorker.ready;
  const antiga = await reg.pushManager.getSubscription();
  if (antiga) await antiga.unsubscribe(); // se a chave do envio mudou, a assinatura velha não serve mais
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(chave) as BufferSource });
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error("O navegador não devolveu os dados da assinatura. Tente de novo.");
  await api.registrarPush(j.endpoint, j.keys.p256dh, j.keys.auth, nomeDoAparelho());
}

export async function desligarPush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await api.removerPush(endpoint);
}
