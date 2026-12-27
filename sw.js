// Pri každej zmene súborov zvýš verziu, inak telefóny ostanú pri starej.
const CACHE = 'karty-9';
const LOGOS = ' tesco lidl kaufland billa terno dm teta rossmann sephora douglas yves-rocher dr-max benu hm ca zara reserved lindex new-yorker pepco kik deichmann decathlon intersport alza nay datart ikea jysk hornbach obi bauhaus mountfield merkury-market action slovnaft omv orlen panta-rhei dracik tchibo costa mcdonalds kfc burger-king ';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'codes.js', 'qr.js', 'logos.js', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'icons/512.png',
  ...LOGOS.trim().split(' ').map((name) => `logos/${name}.png`)];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('karty-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(event.request, { ignoreSearch: true }))
    .then((hit) => hit ?? fetch(event.request)));
});
