'use strict';
const CACHE='balgh-offline-launch1',OFFLINE='/offline.html';
self.addEventListener('install',e=>{e.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.add(OFFLINE);await self.skipWaiting();})());});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('balgh-offline-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})());});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 // No API, write, photo, or authenticated response is ever cached.
 if(u.origin!==self.location.origin||r.method!=='GET'||r.mode!=='navigate'||u.pathname.startsWith('/api/'))return;
 e.respondWith(fetch(r).catch(async()=>await caches.match(OFFLINE)||new Response('Offline. Reconnect to use BALGH.',{status:503})));
});
