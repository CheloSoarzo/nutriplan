// Service worker de eat4fun (fase D). Deliberadamente mínimo y sin datos personales:
// - Guarda SOLO archivos estáticos con nombre versionado (/_next/static/…, íconos, logo) y la página «Sin conexión».
// - NUNCA guarda /api/* (diario, minutas, PDF, salud), páginas de la app con datos ni documentos: van siempre a la red.
// - Sin conexión, una navegación muestra «Sin conexión» (no se promete funcionamiento offline completo).
// - Al cerrar sesión, la app borra estas cachés y da de baja el service worker (src/lib/clear-user-data.ts).
const VERSION = "e4f-0.9.1";
const STATIC = `${VERSION}-static`;
const SHELL = ["/sin-conexion", "/brand/icon-192.png", "/brand/icon-512.png", "/brand/eat4fun-logo.png", "/brand/eat4fun-logo-light.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll(SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/");

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // datos personales: siempre red, nunca caché
  if (isStatic(url)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && res.type === "basic") {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }
  if (req.mode === "navigate") {
    // Páginas: red primero, sin guardar la respuesta (puede contener datos de la persona).
    event.respondWith(fetch(req).catch(() => caches.match("/sin-conexion")));
  }
});
