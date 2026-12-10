const CACHE_NAME = "mein-tag-fluse-nummern-1";
const START_PAGE = new URL("index.html",self.registration.scope).href;
const APP_FILES = [
  "index.html",
  "fluse-core.js",
  "fluse-sync.js",
  "manifest.webmanifest",
  "assets/app-icon.svg",
  "assets/fluse-klein.png"
];

self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate",event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(key=>key.startsWith("mein-tag-") && key!==CACHE_NAME).map(key=>caches.delete(key))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET") return;
  const url=new URL(event.request.url);

  if(event.request.mode==="navigate"){
    event.respondWith(
      // Startseiten immer frisch anfordern. Dadurch erhalten installierte
      // Handy- und Laptop-Apps Korrekturen ohne veraltete HTML-Zwischenstände.
      fetch(event.request,{cache:"no-store"})
        .then(response=>{
          if(response.ok){
            const copy=response.clone();
            caches.open(CACHE_NAME).then(cache=>cache.put(START_PAGE,copy));
          }
          return response;
        })
        .catch(()=>caches.match(START_PAGE))
    );
    return;
  }

  if(url.origin===self.location.origin || url.hostname==="www.gstatic.com"){
    event.respondWith(
      caches.match(event.request).then(cached=>{
        const fresh=fetch(event.request).then(response=>{
          if(response && (response.ok || response.type==="opaque")){
            const copy=response.clone();
            caches.open(CACHE_NAME).then(cache=>cache.put(event.request,copy));
          }
          return response;
        }).catch(()=>cached);
        return cached || fresh;
      })
    );
  }
});
