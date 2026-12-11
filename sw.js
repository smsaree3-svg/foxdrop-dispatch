/* network first, so the board is always the latest; the cached copy only shows when the computer is offline */
const C="foxdrop-v3";
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(["./","index.html","manifest.webmanifest","icon-192.png","icon-512.png","firebase-config.js"])).catch(()=>{}))});
/* old copies are removed, so the cache does not grow from one build to the next */
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).catch(()=>{}).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==location.origin)return;
  const fresh=e.request.mode==="navigate"||/\.(html|js|webmanifest)$|\/$/.test(u.pathname);
  e.respondWith(fetch(e.request,fresh?{cache:"no-cache"}:{}).then(r=>{/* keep only good answers for plain addresses: an error page or a build.txt?t=... check is never stored */if(r.ok&&!u.search){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp)).catch(()=>{})}return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("index.html"))))});
