/*
 * Keeps the whole game on the phone, so it opens without a connection (gyms, undergrounds) and quickly on a
 * slow one. Installed only on the public site (app.js), never on a local copy.
 *
 * Every deploy writes a new VERSION and the hash of every file here (site.mjs). The browser then fetches all files
 * again into their own cache, and the page switches to it for its next opening. A file that isn't exactly this
 * version's (an old copy from some cache on the way) stops the installation; the browser tries again next time.
 * A test checks that FILES lists everything in phone/. Requests to other sites (the API, the map) pass by.
 */
const VERSION = '__VERSION__';
const HASHES = {};
const CACHE = 'fitmon-' + VERSION;
const FILES = [
  './', 'privacy.html', 'icon.png', 'config.js',
  'app.js', 'backup.js', 'battle.js', 'battle-lines.js', 'gacha.js', 'game.js', 'i18n.js', 'leaders.js', 'names.js', 'net.js', 'pet.js', 'stations.js', 'sync.js',
  'vendor/jsQR.min.js', 'vendor/leaflet.min.js', 'vendor/leaflet.min.css',
  'vendor/fonts/fonts.css', 'vendor/fonts/Nunito.woff2', 'vendor/fonts/MPLUSRounded1c-500.woff2', 'vendor/fonts/MPLUSRounded1c-800.woff2'
];
self.addEventListener('install', e => {
  // ?v= gets past copies of the last version still held by the web server's own cache.
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(async f => {
    const r = await fetch(f + '?v=' + VERSION, { cache: 'no-store' });
    if (!r.ok) throw new Error(f + ' ' + r.status);
    const bytes = await r.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hash !== HASHES[f]) throw new Error(f + ' is not from version ' + VERSION);
    return c.put(f, new Response(bytes, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
  }))));
});
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('fitmon-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const want = /\/index\.html$/.test(url.pathname) ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(want, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
