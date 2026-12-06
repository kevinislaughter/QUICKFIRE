/* QUICKFIRE offline helper.

   Keeps a copy of the program on your computer so the installed app opens
   with no network at all, and only refreshes that copy when you ask
   ("Check for updates" in Quickfire 2000, UPDATE in classic mode).

   This file is deliberately never changed. Browsers re-check a helper like
   this one now and then; because it never changes, those checks never alter
   anything. Updates to QUICKFIRE itself arrive only through the routine below.

   Your ledger and photos never pass through here: they are files on your own
   disk, read and written directly by the page. */

const CACHE = "quickfire-app";
const FILES = [
  "index.html",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
];
const url = f => new URL(f, self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(f => new Request(url(f), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if(req.method !== "GET" || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if(req.mode === "navigate"){
      const page = await cache.match(url("index.html"));
      if(page) return page;
    } else {
      const hit = await cache.match(req, { ignoreSearch: true });
      if(hit) return hit;
    }
    return fetch(req);
  })());
});

/* "Check for updates": fetch everything fresh, and swap it in only if every
   file arrived and the program actually changed. */
self.addEventListener("message", event => {
  if(!event.data || event.data.type !== "check-update") return;
  const reply = msg => event.ports[0] && event.ports[0].postMessage(msg);
  event.waitUntil((async () => {
    let fresh;
    try{
      fresh = await Promise.all(FILES.map(async f => {
        const r = await fetch(url(f), { cache: "no-store" });
        if(!r.ok) throw new Error(f + " " + r.status);
        return [f, r];
      }));
    }catch(e){
      return reply({ status: "unreachable" });
    }
    const cache = await caches.open(CACHE);
    const old = await cache.match(url("index.html"));
    const oldText = old ? await old.text() : "";
    const newText = await fresh[0][1].clone().text();
    const version = (newText.match(/const VERSION = "([^"]+)"/) || [])[1] || "";
    if(oldText === newText) return reply({ status: "current", version });
    await Promise.all(fresh.map(([f, r]) => cache.put(url(f), r)));
    reply({ status: "updated", version });
  })());
});
