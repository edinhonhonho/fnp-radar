// Service worker do Radar: deixa o painel abrir sem rede (a última tela vista) e recebe as notificações push.
const VERSAO = "radar-v1";
const CACHE = `${VERSAO}-casa`;
const BASICO = ["/", "/manifest.webmanifest", "/marca/radar-icone-192.png", "/marca/radar-icone.svg"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASICO)).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Só o que é do próprio site. O banco (Supabase) e qualquer outro endereço vão direto para a rede.
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/sw.js") return;

  if (req.mode === "navigate") {
    // Página: rede primeiro (sempre a versão nova); sem rede, a última cópia guardada.
    e.respondWith(
      fetch(req)
        .then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put("/", copia)); return r; })
        .catch(() => caches.match("/").then((r) => r || new Response("Sem conexão.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }))),
    );
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    // Arquivos com hash no nome nunca mudam: o que já está guardado serve.
    e.respondWith(
      caches.match(req).then((guardado) => guardado || fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
        return r;
      })),
    );
    return;
  }
  // Ícones, manifesto e o resto: mostra o guardado e atualiza por trás.
  e.respondWith(
    caches.match(req).then((guardado) => {
      const rede = fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
        return r;
      }).catch(() => guardado);
      return guardado || rede;
    }),
  );
});

self.addEventListener("push", (e) => {
  let dados = {};
  try { dados = e.data ? e.data.json() : {}; } catch { dados = { titulo: "Radar", corpo: e.data ? e.data.text() : "" }; }
  const titulo = dados.titulo || "Radar";
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.corpo || "",
      icon: "/marca/radar-icone-192.png",
      badge: "/marca/radar-selo-96.png",
      tag: dados.tag || "radar",
      renotify: !!dados.tag,
      lang: "pt-BR",
      data: { url: dados.url || "/#atualidade" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (janelas) => {
      const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin);
      if (aberta) {
        await aberta.focus();
        if ("navigate" in aberta) { try { await aberta.navigate(alvo); } catch { /* segue na página atual */ } }
        return;
      }
      await self.clients.openWindow(alvo);
    }),
  );
});
