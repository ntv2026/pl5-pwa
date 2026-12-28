const CACHE='pl5-v16-5-1';
const CORE=['./','./index.html','./engine.js?v=16.5.1','./app.js?v=16.5.1','./analysis-worker.js?v=16.5.1','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pl5-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==location.origin)return;
  // Live data is network-only. The app explicitly identifies and validates its local fallback.
  if(u.pathname.endsWith('/data/pl5_5digit.csv')||u.pathname.endsWith('/data/sync-meta.json'))return;
  if(req.mode==='navigate'){
    event.respondWith(fetch(req,{cache:'no-store'}).then(async r=>{if(r.ok){const c=await caches.open(CACHE);await c.put('./index.html',r.clone());}return r;}).catch(()=>caches.match('./index.html')));
    return;
  }
  event.respondWith(fetch(req).then(async r=>{if(r.ok){const c=await caches.open(CACHE);await c.put(req,r.clone());}return r;}).catch(()=>caches.match(req,{ignoreSearch:true})));
});
