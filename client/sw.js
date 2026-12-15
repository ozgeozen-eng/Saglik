// Service worker: uygulama dosyalarını önbelleğe alır, telefona "yüklenebilir" yapar.
// (İnternet yokken bildirimi taslak saklama bir sonraki adımda eklenecek.)
const ONBELLEK = 'dijital-nabiz-v2';
const DOSYALAR = ['/', '/index.html', '/style.css', '/ortak.js', '/calisan.js', '/hekim.js', '/ik.js', '/yonetim.js', '/manifest.json'];

self.addEventListener('install', e => {
  self.skipWaiting(); // yeni sürüm hemen devreye girsin
  e.waitUntil(caches.open(ONBELLEK).then(c => c.addAll(DOSYALAR)));
});
// Eski sürümün önbelleğini temizle
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(adlar => Promise.all(adlar.filter(a => a !== ONBELLEK).map(a => caches.delete(a))))
));

self.addEventListener('fetch', e => {
  if (e.request.url.includes('/api/')) return; // API her zaman sunucudan
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
