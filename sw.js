// Pri každej zmene súborov zvýš verziu tu aj v app.js (VERSION), inak telefóny ostanú pri starej.
const CACHE = 'karty-15';
const LOGOS = ' tesco lidl kaufland billa terno dm teta rossmann sephora douglas yves-rocher dr-max benu hm ca zara reserved lindex new-yorker pepco kik deichmann decathlon intersport alza nay datart ikea jysk hornbach obi bauhaus mountfield merkury-market action slovnaft omv orlen panta-rhei dracik tchibo costa mcdonalds kfc burger-king metro sportisimo brendon kraj peek-cloppenburg biedronka feedo humanic ';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'codes.js', 'qr.js', 'logos.js', 'names.js', 'lines.js', 'shapes.js', 'ocr.js', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'icons/512.png',
  ...LOGOS.trim().split(' ').map((name) => `logos/${name}.png`)];

// Čítanie textu má vyše 5 MB. Uloží sa až pri prvom použití a ostáva aj po zmene verzie, meň ho iba s novou knižnicou.
const READER = 'citanie-tesseract-7.0.0';
const READER_FILES = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm', 'slk.traineddata.gz'].map((file) => `ocr/${file}`);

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
  if (READER_FILES.some((file) => event.request.url === new URL(file, registration.scope).href)) { event.respondWith(readerFile(event)); return; }
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(event.request, { ignoreSearch: true }))
    .then((hit) => hit ?? fetch(event.request)));
});

async function readerFile(event) {
  const cache = await caches.open(READER);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
  return response;
}
