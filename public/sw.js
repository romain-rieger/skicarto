// Service worker de SkiCarto : l'appli s'ouvre vite, et même sans réseau avec les dernières données vues.
// - coquille (page, manifeste, icônes) : mise en cache à l'installation ;
// - fichiers construits (assets/, nom avec empreinte) : cache d'abord, ils ne changent jamais ;
// - données des stations (*.geojson, domaines/*.json, suisse.json) : cache d’abord, puis mise à jour en arrière-plan ;
// - bulletin du jour (direct.json) et page : réseau d'abord, cache si hors ligne.
// Les tuiles de fond de carte et les prévisions (autres sites) ne sont pas mises en cache.
const VERSION = "skicarto-v2";
const COQUILLE = ["./", "./index.html", "./manifest.webmanifest", "./icones/icone-192.png", "./icones/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function reseauDabord(requete) {
  const cache = await caches.open(VERSION);
  try {
    const reponse = await fetch(requete);
    if (reponse.ok) cache.put(requete, reponse.clone());
    return reponse;
  } catch (err) {
    const copie = await cache.match(requete);
    if (copie) return copie;
    throw err;
  }
}

async function cacheDabord(requete, rafraichir) {
  const cache = await caches.open(VERSION);
  const copie = await cache.match(requete);
  const maj = fetch(requete).then((r) => {
    if (r.ok) cache.put(requete, r.clone());
    return r;
  });
  if (copie) {
    if (rafraichir) maj.catch(() => {});
    return copie;
  }
  return maj;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  const chemin = url.pathname;
  if (chemin.endsWith("/data/direct.json")) e.respondWith(reseauDabord(e.request));
  else if (chemin.endsWith(".geojson") || chemin.endsWith("/data/suisse.json") || chemin.includes("/data/domaines/")) e.respondWith(cacheDabord(e.request, true));
  else if (chemin.includes("/assets/")) e.respondWith(cacheDabord(e.request, false));
  else if (e.request.mode === "navigate") e.respondWith(reseauDabord(e.request));
});
