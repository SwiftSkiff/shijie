// The generated list is versioned by the bytes of the app shell and this worker.
importScripts('./offline-files.js');
const base=self.registration.scope;
const prefix='shijie:'+base+':';
const current=prefix+self.shellVersion;
const urls=new Set(self.shellFiles.map(path=>new URL(path,base).href));
const entry=new URL('index.html',base).href;
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(current);
    await cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})));
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==current).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  url.search='';
  const key=url.href===base?entry:url.href;
  if(!urls.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(current);
    const stored=await cache.match(key);
    if(stored)return stored;
    const response=await fetch(key,{cache:'reload'});
    if(response.ok)await cache.put(key,response.clone());
    return response;
  })());
});
self.addEventListener('message',event=>{
  if(event.data==='activate')event.waitUntil(self.skipWaiting());
  if(event.data==='status'||event.data==='repair')event.waitUntil((async()=>{
    const cache=await caches.open(current);
    const entries=new Set((await cache.keys()).map(r=>r.url));
    const missing=[...urls].filter(url=>!entries.has(url));
    let ready=missing.length===0;
    if(!ready&&event.data==='repair'){
      try{
        await cache.addAll(missing.map(url=>new Request(url,{cache:'reload'})));
        ready=true;
      }catch{}
    }
    event.ports[0]?.postMessage({ready,count:urls.size});
  })());
});
