/* Site utilisable sans réseau. Page : réseau d'abord, donc jamais d'ancienne version quand on est
   en ligne. Fichiers à nom unique : copie d'abord. Affiches : copie d'abord, 400 au plus.
   Firebase et TMDB ne passent pas par ici : l'application gère déjà leur absence. */

const COQUILLE = "swochi-coquille-v1", AFFICHES = "swochi-affiches-v1", MAX_AFFICHES = 400;

async function rangerCoquille() {
  const cache = await caches.open(COQUILLE);
  const { files } = await (await fetch("/asset-manifest.json", { cache: "no-store" })).json();
  const utiles = Object.values(files).filter(f => f.startsWith("/static/") && !f.endsWith(".map"));
  await cache.addAll(["/index.html", "/logo_swochi.svg", "/manifest.json"]);
  const presents = new Set((await cache.keys()).map(r => new URL(r.url).pathname));
  await cache.addAll(utiles.filter(f => !presents.has(f)));
  for (const r of await cache.keys()) {
    const chemin = new URL(r.url).pathname;
    if (chemin.startsWith("/static/") && !utiles.includes(chemin)) await cache.delete(r);
  }
}

self.addEventListener("install", e => e.waitUntil(rangerCoquille().then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

async function page(requete) {
  const cache = await caches.open(COQUILLE);
  const copie = await cache.match("/index.html");
  try {
    const r = await fetch(requete);
    // Nouvelle version en ligne : ses fichiers sont rangés pour la prochaine coupure.
    if (r.ok && copie) {
      const [neuf, ancien] = await Promise.all([r.clone().text(), copie.text()]);
      if (neuf !== ancien) rangerCoquille().catch(() => {});
    }
    return r;
  } catch (erreur) {
    const secours = await cache.match("/index.html");
    if (secours) return secours;
    throw erreur;
  }
}

async function copieDabord(requete, nom) {
  const cache = await caches.open(nom);
  const copie = await cache.match(requete);
  if (copie) return copie;
  const r = await fetch(requete);
  if (r.ok || (nom === AFFICHES && r.type === "opaque")) {
    await cache.put(requete, r.clone()).catch(() => {});
    if (nom === AFFICHES) {
      const cles = await cache.keys();
      await Promise.all(cles.slice(0, Math.max(0, cles.length - MAX_AFFICHES)).map(k => cache.delete(k)));
    }
  }
  return r;
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin) {
    if (e.request.mode === "navigate" && !/\.\w+$/.test(url.pathname)) e.respondWith(page(e.request));
    else if (url.pathname.startsWith("/static/") || url.pathname === "/logo_swochi.svg") e.respondWith(copieDabord(e.request, COQUILLE));
  } else if (url.hostname === "image.tmdb.org" && /\/w(45|92|185|342)\//.test(url.pathname)) {
    e.respondWith(copieDabord(e.request, AFFICHES));
  }
});
