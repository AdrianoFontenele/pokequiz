/* Service worker do PokéQuiz: o app inteiro funciona offline depois da primeira visita. */
const CACHE = "pokequiz-v4";
const BASE = ["/", "/manifest.webmanifest", "/fundo.m4a", "/musica-dbz.m4a", "/musica-cdz.m4a", "/musica-yyh.m4a", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png"];
const ASSET_RE = /\/_next\/static\/[^"'\\\s)(<>]+/g;
const NAV_TIMEOUT = 4000; // rede lenta: depois disso usa a cópia guardada

async function precache() {
  const cache = await caches.open(CACHE);
  // a home só entra no cache se vier boa (nunca uma página de erro)
  try {
    const r = await fetch("/", { cache: "reload" });
    if (r.ok) await cache.put("/", r);
  } catch {}
  await Promise.all(BASE.filter((u) => u !== "/").map((u) => cache.add(u).catch(() => {})));
  const home = await cache.match("/");
  if (!home) return;
  const html = await home.clone().text();
  const found = new Set(html.match(ASSET_RE) || []);
  // CSS referencia as fontes: varre os .css em busca de outros arquivos
  for (const u of [...found].filter((x) => x.endsWith(".css"))) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      await cache.put(u, r.clone());
      const txt = await r.text();
      (txt.match(ASSET_RE) || []).forEach((x) => found.add(x));
      (txt.match(/url\((\/[^)]+)\)/g) || []).forEach((x) => found.add(x.slice(4, -1)));
    } catch {}
  }
  await Promise.all([...found].map((u) => cache.add(u).catch(() => {})));
  // limpa arquivos de builds antigos que a home nova não usa mais
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (p.startsWith("/_next/static/") && !found.has(p)) await cache.delete(req);
  }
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
      (async () => {
        const cache = await caches.open(CACHE);
        const fromCache = () => cache.match("/").then((r) => r || Response.error());
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), NAV_TIMEOUT);
        try {
          const r = await fetch(req, { signal: ctl.signal });
          clearTimeout(timer);
          // só guarda a home, e só se vier boa: 404 e erros nunca viram "a home"
          if (r.ok && url.pathname === "/") cache.put("/", r.clone());
          // sem rede útil para uma rota qualquer? o app é de uma página só, abre a home
          if (!r.ok && r.status >= 500) return (await cache.match("/")) || r;
          return r;
        } catch {
          clearTimeout(timer);
          return fromCache();
        }
      })(),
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
