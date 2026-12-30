/* ---------- app updates ---------- */
// GitHub Pages lets phones keep the app files for 10 minutes, so the app asks for version.json
// (never cached) to learn about a newer version, and "Update now" fetches a completely fresh copy.
// The app's address can also change (to the company's own domain): version.json then names the new home, and
// a phone still on the old address is asked to move — only once its waiting changes have reached the sheet,
// because the old address's storage stays behind.
let newerVersion = '', movedTo = '';
const CACHE_PREFIX = 'accounts-'; // same as in sw.js
async function latestInfo() {
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('version check failed');
  return res.json();
}
const elsewhere = home => typeof home === 'string' && /^https:\/\//.test(home) && !location.href.startsWith(home);
async function checkForUpdate() {
  if (location.protocol === 'file:') return;
  let info;
  try { info = await latestInfo(); } catch { return; } // offline: check again later
  const was = newerVersion + movedTo;
  movedTo = elsewhere(info.home) ? info.home : '';
  newerVersion = !movedTo && info.version && info.version !== APP_VERSION ? info.version : '';
  if (newerVersion + movedTo !== was && S && !typing()) render();
}
function moveBanner() {
  if (!movedTo) return '';
  const host = esc(new URL(movedTo).host), n = S ? S.dirty.length : 0;
  if (n) return `<div class="banner"><span>🏠 This app is moving to <b>${host}</b>. First connect to the internet so your ${n} waiting change${n === 1 ? '' : 's'} reach${n === 1 ? 'es' : ''} the Google Sheet.</span><button class="btn small" data-act="syncNow">Sync now</button></div>`;
  return `<div class="banner new"><span>🏠 This app now lives at <b>${host}</b>. Open it there, add it to your home screen and sign in once — everything is in the Google Sheet.</span><button class="btn small" data-act="moveApp">Open</button></div>`;
}
function moveApp() {
  if (S && S.dirty.length) return say('Your waiting changes must reach the Google Sheet first. Connect to the internet and tap Sync now.');
  location.href = movedTo + (S && S.link ? `#join=${inviteCode()}` : '');
}
// Updating asks for nothing twice (owner, 23 Dec 2026). The sign-in itself always survives an update; but the app starts again,
// and starting asks for the code. So someone who has the app open when it restarts into its new version goes straight on:
// the mark is made only at the two places where the app restarts itself, stays in this tab, is used once and lasts a minute.
const FRESH_KEY = KEY + '-updated', FRESH_MS = 60e3;
const justUpdated = (() => {
  try { const age = Date.now() - Number(sessionStorage.getItem(FRESH_KEY)); sessionStorage.removeItem(FRESH_KEY); return age >= 0 && age < FRESH_MS && !document.hidden; } catch { return false; }
})();
function markUpdate() { try { if (quick() && !pin && !document.hidden) sessionStorage.setItem(FRESH_KEY, Date.now()); } catch { /* the code is asked */ } }
async function updateApp() {
  let v;
  try { const info = await latestInfo(); if (elsewhere(info.home)) { movedTo = info.home; render(); return moveApp(); } v = info.version; }
  catch { return say('No internet. Connect to the internet to update the app.'); }
  if (v === APP_VERSION) { newerVersion = ''; render(); return toast(`You have the newest version ✓ (${APP_VERSION.slice(0, 7)})`); }
  toast('Updating the app…');
  // only this app's saved files are removed — your records are stored separately and stay
  try {
    await Promise.all((await caches.keys()).filter(k => k.startsWith(CACHE_PREFIX)).map(k => caches.delete(k)));
    const reg = await navigator.serviceWorker.getRegistration(); // the one for this page only
    if (reg) await reg.unregister();
  } catch (e) { console.warn('Could not clear the old app files:', e.message); }
  markUpdate(); await unwindBack();
  location.replace(`${location.pathname}?v=${v}`); // a new address, so no stored copy can be used
}
const updateBanner = () => (newerVersion ? `<div class="banner new"><span>🆕 A new version of the app is ready.</span><button class="btn small" data-act="updateApp">Update now</button></div>` : '');

/* ---------- installing the app: phones (owner, 12 Oct 2026) and desktops (23 Dec 2026: "make the app on my desktop") ---------- */
// Chrome and Edge tell the page when it can be installed (beforeinstallprompt); their box may only open from a tap. Safari and
// Firefox have none, so the sheet says the steps for the browser in hand. Settings and the account sheet always have the way in.
let installEvent = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; paintInstall(); });
addEventListener('appinstalled', () => { installEvent = null; paintInstall(); toast(`Installed ✓ Open Brookfield from your ${isPhone() ? 'home screen' : 'apps'}`); });
const isAndroid = () => /Android/i.test(navigator.userAgent);
// The offer at the top. On Android it shows even before Chrome offers (it waits for a tap and about 30 seconds on the page, and
// other browsers never offer), until it is installed or put away. On a computer it shows on one opening only. Put away with ×,
// it never comes back.
const NO_INSTALL = KEY + '-noinstall';
let offerInstall = (() => { try { return !localStorage.getItem(NO_INSTALL); } catch { return false; } })();
const keepNoInstall = () => { try { localStorage.setItem(NO_INSTALL, '1'); } catch { /* offered again next time */ } };
function paintInstall() {
  const slot = $('#installSlot'), show = offerInstall && !isInstalled() && (installEvent || isAndroid());
  if (show && !isPhone()) keepNoInstall();
  slot.innerHTML = show ? `<div class="banner new install"><span>${ico(deviceIcon())} <b>Install Brookfield</b> on this ${thisDevice()}. It opens ${isPhone() ? 'from your home screen' : 'in its own window'}, even without internet.</span><button class="btn small" data-act="installApp">Install</button><button class="close" data-act="dropInstall" aria-label="Not now">×</button></div>` : '';
}
function dropInstall() { offerInstall = false; keepNoInstall(); paintInstall(); toast('You can install it any time from Settings'); }
const WAYS = {
  iphone: ['iPhone and iPad', ['Open this page in <b>Safari</b>.', 'Tap <b>Share</b> (the square with the arrow), then <b>Add to Home Screen</b>. Not in the list? Tap <b>View More</b> first.', 'Leave <b>Open as Web App</b> on, and tap <b>Add</b>.', 'Open <b>Brookfield</b> from your home screen and sign in there. It stays signed in; a page in Safari may not.']],
  android: ['Android', ['Use <b>Chrome</b>. Opened from WhatsApp? Tap <b>⋮</b>, then <b>Open in Chrome</b>.', 'Tap <b>⋮</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.', '<b>Xiaomi, Redmi and POCO:</b> if nothing appears on the home screen, open Settings → Apps → Manage apps → Chrome → Other permissions and allow <b>Home screen shortcuts</b>. Then try again.']],
  safari: ['Safari on a Mac', ['In the menu at the top of the screen choose <b>File</b>, then <b>Add to Dock</b>.', 'Click <b>Add</b>. Brookfield is now in your Dock and in Applications.', 'Open it from the Dock and sign in there once.']],
  chrome: ['Chrome on Mac or Windows', ['Click the <b>install icon</b> at the right end of the address bar (a screen with an arrow).', 'Not there? Click <b>⋮</b>, then <b>Cast, save and share</b>, then <b>Install page as app</b>.', 'Click <b>Install</b>. Windows: right-click its icon in the taskbar and choose <b>Pin to taskbar</b>. Mac: right-click it in the Dock, then <b>Options</b>, <b>Keep in Dock</b>.']],
  edge: ['Edge on Windows or Mac', ['Click <b>…</b> at the top right, then <b>More tools</b>, <b>Apps</b>, then <b>Install this site as an app</b>.', 'Click <b>Install</b>, and allow it on the taskbar.']],
};
function installWay() {
  const u = navigator.userAgent;
  return isIPad || /iPhone/.test(u) ? 'iphone' : isAndroid() ? 'android' : /Edg\//.test(u) ? 'edge' : /Chrome\//.test(u) ? 'chrome' : /Mac/.test(u) && /Safari\//.test(u) ? 'safari' : '';
}
function installSheet() {
  const mine = installWay(), steps = k => `<ol class="steps">${WAYS[k][1].map(t => `<li>${t}</li>`).join('')}</ol>`;
  openSheet(`${head('Install Brookfield', '', isInstalled() ? 'It is installed on this ' + thisDevice() : `It opens ${isPhone() ? 'from your home screen' : 'in its own window'}, even without internet`)}
    ${mine ? `<h3 class="subh">${WAYS[mine][0]}</h3>${steps(mine)}` : '<p class="note">This browser cannot install apps. Open Brookfield in Chrome, Edge or Safari.</p>'}
    ${mine === 'android' ? `<a class="btn ghost" href="/brookfield.apk" download="Brookfield.apk">${ico('get')} Download the app file instead (APK)</a>
    <p class="hint under">For Android phones whose home screen can't take web apps (Android Go phones like the POCO C71). Open the downloaded file and tap <b>Install</b>; if the phone asks, allow Chrome to install apps.</p>` : ''}
    <details class="manual"><summary>On another phone or computer</summary>${Object.keys(WAYS).filter(k => k !== mine).map(k => `<h3 class="subh">${WAYS[k][0]}</h3>${steps(k)}`).join('')}</details>`);
}
async function installApp() {
  const e = installEvent;
  if (!e) return installSheet();
  installEvent = null; paintInstall(); // the browser's offer can be used once
  e.prompt();
  const { outcome } = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (outcome !== 'accepted') toast('Not installed. Settings has the steps whenever you want it');
}
paintInstall(); // Android phones see the offer from the start
