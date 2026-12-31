// Keeps a copy of the app on the phone/computer so it opens with no internet.
// The test copy is built with its own prefix (tools/build.js --test), so the two never delete each other's saved copy.
const PREFIX = 'accounts-';
const CACHE = PREFIX + '__VERSION__';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'logo-wide.png', 'logo-wide-dark.png', 'logo-sbb.png', 'watermark.png', 'cards.js'];

self.addEventListener('install', e => {
  // cache: 'reload' = straight from the internet, never a stored older copy of the page
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Phone notifications (owner, 3 Nov 2026): the Google Sheet sends them through Firebase as data. A newer one about the same thing
// takes the place of the last (tag) and sounds again only if it says something new; someone looking at the app hears nothing,
// the app itself shows it. The open app fetches what it is about, and the number on the app's icon goes up until the app counts.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = {}; }
  const d = m.data || m.notification || {}, title = d.title || 'Brookfield', body = d.body || 'Something needs you. Open Brookfield to see it.', tag = d.tag || 'brookfield';
  e.waitUntil((async () => {
    const shown = await self.registration.getNotifications({ tag }).catch(() => []), wins = await windows().catch(() => []);
    const quiet = shown.some(n => n.title === title && n.body === body) || wins.some(w => w.focused);
    await self.registration.showNotification(title, { body, tag, renotify: !quiet, silent: quiet, ...(quiet ? {} : { vibrate: [120, 60, 120] }), icon: 'icon-192.png', badge: 'badge.png',
      actions: [{ action: 'open', title: 'Open' }], timestamp: Date.now(), data: { url: d.url || './?bell=1' } });
    wins.forEach(w => w.postMessage({ sync: true }));
    if (!shown.length) await countUp().catch(() => {});
  })());
});
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.filter(w => w.url.startsWith(self.registration.scope)));
async function countUp() {
  if (!self.navigator.setAppBadge) return;
  const c = await caches.open('bell'), had = await c.match('count'), n = (had ? Number(await had.text()) || 0 : 0) + 1; // the app writes the true count here (paintBell)
  await c.put('count', new Response(String(n)));
  await self.navigator.setAppBadge(n);
}
// a tap (or its Open button) goes to the open app, which opens the very thing once the code is given; else the app opens at it.
// Only ever this app: of the address that came with it, just what follows the ? is used.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let go = '?bell=1';
  try { go = new URL(e.notification.data.url, self.registration.scope).search || go; } catch (err) { /* the bell */ }
  e.waitUntil(windows().then(list => {
    const open = list.find(w => w.focused) || list[0];
    if (open) { open.postMessage({ go }); return open.focus(); }
    return self.clients.openWindow(self.registration.scope + go);
  }));
});
// App files come from the saved copy first. Sync calls to Google are never cached.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
