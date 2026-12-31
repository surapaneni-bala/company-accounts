
/* ---------- light or dark (owner, 31 Dec 2026) ---------- */
// Chosen in Settings, for this device only; everyone starts with the light one they know. The new look opens as a circle from
// where it was chosen; at once where a browser cannot do that, or for those who asked for less motion. shell.html sets the look
// before anything is drawn, so the app never flashes white on opening.
const LOOK_KEY = 'look', LOOKS = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['auto', 'Automatic', 'phone']], LOOK_PAPER = { light: '#F4F5F9', dark: '#0E1020' };
const lookSet = () => { try { const v = localStorage.getItem(LOOK_KEY); return LOOKS.some(([k]) => k === v) ? v : 'light'; } catch { return 'light'; } };
const nightNow = matchMedia('(prefers-color-scheme: dark)');
const lookOf = v => (v === 'auto' ? (nightNow.matches ? 'dark' : 'light') : v);
function showLook(v = lookSet()) {
  const look = lookOf(v);
  document.documentElement.dataset.look = look;
  $('meta[name=theme-color]').content = LOOK_PAPER[look]; $('meta[name=color-scheme]').content = look;
  const mac = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mac; // the Mac app colours its window too
  if (mac) Promise.resolve(mac.postMessage({ do: 'look', set: v, dark: look === 'dark' })).catch(() => { /* one from before this look */ });
}
const WIPE_MS = 460;
function setLook(v, from) {
  const change = () => { try { localStorage.setItem(LOOK_KEY, v); } catch { /* this time only */ } showLook(v); };
  if (lookOf(v) === document.documentElement.dataset.look || calm() || !document.startViewTransition) return change();
  const r = from ? from.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 }, x = r.left + r.width / 2, y = r.top + r.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const t = document.startViewTransition(change);
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: WIPE_MS, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { /* chosen again meanwhile: the last one counts */ });
}
nightNow.addEventListener('change', () => { if (lookSet() === 'auto') setLook('auto'); });
showLook();
function lookSheet() {
  const now = lookSet();
  openSheet(`${head('Appearance', '', `On this ${thisDevice()} only`)}
    <form data-form="look"><div class="looks" role="radiogroup" aria-label="Appearance">${LOOKS.map(([k, t]) => `<label><input type="radio" name="look" value="${k}" ${k === now ? 'checked' : ''}><span class="look-pic ${k}" aria-hidden="true"><i></i><i></i><i></i></span><b>${t}</b></label>`).join('')}</div></form>
    <p class="hint">Automatic follows the ${thisDevice()}: dark when it is dark. Papers and PDFs always stay white.</p>`);
}
