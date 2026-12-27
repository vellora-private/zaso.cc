const cacheName = 'zaso-texting-shell-v5.1';
const shell = [
  './','./index.html','./style.css?v=5.1','./app.js?v=5.1','./keys.js?v=5.1','./devices.js?v=5.1','./qr.min.js?v=5.1','./push.js?v=5.1',
  './supabase-config.js','./supabase.js','./openpgp.min.js',
  './app.webmanifest','./icon-192.png','./icon-512.png'
];
const shellURLs = new Set(shell.map(path => new URL(path,self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('zaso-texting-shell-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const root = new URL('./',self.registration.scope);
  const page = event.request.mode === 'navigate' && url.origin === root.origin && [root.pathname,root.pathname+'index.html'].includes(url.pathname);
  if (page) event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then(cache => cache.match('./index.html'))));
  else if (shellURLs.has(url.href)) event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Zaso Texting', {
    body: 'New message',
    icon: new URL('./icon-192.png', self.registration.scope).href,
    tag: 'zaso-texting-inbox',
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const inbox = new URL('./', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const installed = windows.find(window => window.url.startsWith(inbox));
    if (installed) {
      installed.postMessage({type:'texting-open-inbox'});
      return installed.focus();
    }
    return self.clients.openWindow(inbox);
  })());
});
