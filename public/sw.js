/* Service worker do PokéQuiz: o app inteiro funciona offline depois da primeira visita. */
const CACHE = "pokequiz-v1";
const BASE = ["/", "/manifest.webmanifest", "/fundo.mp3", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png"];
const ASSET_RE = /\/_next\/static\/[^"'\\\s)(<>]+/g;

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(BASE.map((u) => cache.add(u).catch(() => {})));
  const home = await cache.match("/");
  if (!home) return;
  const html = await home.clone().text();
  const found = new Set(html.match(ASSET_RE) || []);
  // CSS referencia as fontes: varre os .css em busca de outros arquivos
  const css = [...found].filter((u) => u.endsWith(".css"));
  for (const u of css) {
    try {
      const r = await fetch(u);
      await cache.put(u, r.clone());
      const txt = await r.text();
      (txt.match(ASSET_RE) || []).forEach((x) => found.add(x));
      (txt.match(/url\((\/[^)]+)\)/g) || []).forEach((x) => found.add(x.slice(4, -1)));
    } catch {}
  }
  await Promise.all([...found].map((u) => cache.add(u).catch(() => {})));
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // API: sempre rede; o app tem cópia local

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put("/", copy));
          return r;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error())),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return r;
        }),
    ),
  );
});
