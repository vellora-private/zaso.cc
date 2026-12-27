const cacheName = 'zaso-texting-shell-v4';
const shell = [
  './','./index.html','./style.css?v=4','./app.js?v=4','./keys.js?v=4','./devices.js?v=4','./qr.min.js?v=4',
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
