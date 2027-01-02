// Autoliste fürs Wandgerät: zuerst aus dem Internet, sonst die zuletzt geladene Fassung. Gilt nur für diesen Ordner.
const C='autoliste';
addEventListener('install',()=>skipWaiting());
addEventListener('activate',e=>e.waitUntil(clients.claim()));
addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(registration.scope))return;
 e.respondWith((async()=>{
  const c=await caches.open(C),alt=await c.match(e.request,{ignoreSearch:true});
  if(alt&&/\.(jpg|woff2)$/.test(new URL(e.request.url).pathname))return alt; // Fotos heißen nach ihrem Inhalt, ändern sich also nie
  try{const r=await fetch(e.request,alt?{signal:AbortSignal.timeout(8000)}:{});if(r.ok)await c.put(e.request,r.clone());return r}
  catch(x){if(alt)return alt;throw x}
 })());
});
