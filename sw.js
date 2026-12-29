// L AURORA DRIVE — Service Worker (GitHub Pages static build).
//
// Offline play + home-screen install for the static build. The cache
// name carries the BUILD id: a new BUILD installs a fresh cache and
// the activate step deletes every older one, so an update can never
// leave the previous version on the device (the classic stale-cache
// trap). The game's media are data URLs inside assets-*.js, so
// caching the shell + chunks below caches the whole game; the save
// itself lives in localStorage and is untouched by cache eviction.
//
// Precache list is read out of index.html at install time (the exact
// URLs the page will request, ?v=BUILD included), so this file never
// needs its chunk list edited by hand — only BUILD changes.
const BUILD = "B20261229-1112";
const CACHE = "aurora-drive-" + BUILD;

async function precacheUrls() {
  const base = [
    "./",
    "./index.html",
    "./manifest.webmanifest",
    "./icon.svg",
  ];
  try {
    const res = await fetch("./index.html", { cache: "no-cache" });
    const html = await res.text();
    const found = [];
    const re = /(?:src|href)="\.\/([^"]+)"/g;
    let m;
    while ((m = re.exec(html)) !== null) found.push("./" + m[1]);
    return [...new Set([...base, ...found])];
  } catch {
    return base;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = await precacheUrls();
    // Non-atomic on purpose: one failed chunk must not veto the whole
    // install — the fetch handler below backfills anything missing
    // the first time the page runs online under this worker.
    await Promise.allSettled(urls.map((u) => cache.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((n) => n.startsWith("aurora-drive-") && n !== CACHE)
        .map((n) => caches.delete(n)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: false });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        event.waitUntil(cache.put(req, copy));
      }
      return res;
    } catch (err) {
      // Offline: a navigation that misses (e.g. the bare directory
      // URL under a different spelling) still lands on the game.
      if (req.mode === "navigate") {
        const shell = await cache.match("./index.html");
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
