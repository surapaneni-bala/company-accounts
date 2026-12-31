
/* ---------- the small movements (owner, 31 Dec 2026: "without lagging the app even a bit") ---------- */
// Each moves only what the phone's graphics move by themselves (transform, opacity, a drawn line), takes under half a second and
// holds nothing up: the app is already where it was going. Whoever asked the phone for less motion sees the end at once (calm).
const SOFT = 'cubic-bezier(.22,1,.36,1)';

/* the chosen one of a row glides to its new place: switches of a page, the bar at the bottom, the side bar */
const GROUPS = '.seg, .segs, #tabs .wrap, #side nav', chosenIn = g => $('.on, input:checked + span', g);
let glideFrom = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest(GROUPS), on = g && chosenIn(g);
  if (!on) { glideFrom = null; return; }
  const r = on.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(on, '::before').transform); // still under way: from where it is now
  glideFrom = { g, i: $$(GROUPS).indexOf(g), x: r.left + m.e, y: r.top + m.f, w: r.width * m.a };
}, { capture: true, passive: true });
document.addEventListener('click', () => { if (glideFrom) requestAnimationFrame(glide); });
function glide() {
  const f = glideFrom, g = f && (f.g.isConnected ? f.g : $$(GROUPS)[f.i]), on = g && chosenIn(g); // most are drawn again
  glideFrom = null;
  if (!on || calm()) return;
  const r = on.getBoundingClientRect(), x = f.x - r.left, y = f.y - r.top;
  if (!r.width || (Math.abs(x) < 1 && Math.abs(y) < 1)) return;
  on.animate([{ transform: `translate(${x}px, ${y}px) scaleX(${f.w / r.width})` }, { transform: 'none' }], { duration: 280, easing: SOFT, pseudoElement: '::before' });
}

/* a switch: its knob is pressed flat and springs back on the other side */
document.addEventListener('click', e => {
  const s = e.target.closest('.sw, .switch');
  if (s && !calm()) s.animate([{ scale: '1 1' }, { scale: '1.28 .84', offset: .35 }, { scale: '1 1' }], { duration: 300, easing: 'ease-out', pseudoElement: '::after' });
});

/* the large figures: only the digits that changed roll over, from the amount that was there to the new one. Never an amount in
   between that is not true */
const FIGS = '.purse .fig, .spend .fig', ROLL_MS = 440;
const figsIn = el => $$(FIGS, el).map(f => f.textContent);
function rollFigs(el, was) {
  const figs = $$(FIGS, el);
  if (calm() || figs.length !== was.length) return;
  figs.forEach((f, k) => {
    const node = f.lastChild, now = node && node.data, old = was[k].replace(/^[^\d•]+/, '');
    if (f.matches('.mask') || !now || old === now) return; // hiding an amount is never slowed down
    const box = document.createElement('span'), at = j => old[old.length - now.length + j] || '';
    box.innerHTML = [...now].map((c, j) => (!/\d/.test(c) || c === at(j) ? c : `<span class="roll" style="--i:${Math.min(now.length - j, 6)}"><i>${/[\d•]/.test(at(j)) ? at(j) : ''}</i><b>${c}</b></span>`)).join('');
    node.replaceWith(box);
    setTimeout(() => box.replaceWith(now), ROLL_MS);
  });
}

/* the greeting is read out letter by letter, once when the app is opened */
const DECODE_MS = 480;
let greeted = false;
function greet() {
  const h = $('.launch h1');
  if (greeted || !h || locked()) return;
  greeted = true;
  if (calm()) return;
  const t = h.textContent, abc = 'abcdefghijklmnopqrstuvwxyz'; let t0 = 0;
  h.setAttribute('aria-label', t); h.style.height = `${h.offsetHeight}px`; h.style.overflow = 'hidden';
  const step = now => {
    if (!h.isConnected) return;
    const n = Math.floor((now - (t0 = t0 || now)) / DECODE_MS * t.length);
    if (n >= t.length) { h.textContent = t; h.removeAttribute('style'); return h.removeAttribute('aria-label'); }
    h.textContent = t.slice(0, n) + t.slice(n).replace(/\p{L}/gu, () => abc[Math.random() * 26 | 0]);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* a menu that grows out of the button (or the place) it was asked from. at: an element or { x, y }; items: [act, icon, title, line, data, red] */
function menuFrom(at, items, label) {
  const d = document.createElement('dialog'), r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y, width: 0 };
  d.className = 'menu'; d.setAttribute('aria-label', label);
  d.innerHTML = `<div role="menu">${items.map(([act, icon, title, line = '', data = '', red]) => `<button type="button" role="menuitem" class="${red ? 'red' : ''}" data-act="${act}" ${data}>${ico(icon)}<span><b>${title}</b>${line ? `<small>${line}</small>` : ''}</span></button>`).join('')}</div>`;
  document.body.append(d); d.showModal(); lockOnTop();
  const w = d.offsetWidth, h = d.offsetHeight, inside = (v, max) => Math.max(12, Math.min(v, max - 12)), mid = r.left + r.width / 2, under = r.bottom + h + 20 <= innerHeight || r.top < innerHeight - r.bottom;
  const x = inside(mid > innerWidth / 2 ? r.right - w : r.left, innerWidth - w), y = inside(under ? r.bottom + 8 : r.top - 8 - h, innerHeight - h);
  d.style.cssText = `left:${x}px;top:${y}px;transform-origin:${mid - x}px ${(under ? r.bottom : r.top) - y}px`;
  const grow = [{ transform: 'scale(.35)', opacity: 0 }, { opacity: 1, offset: .5 }, { transform: 'none', opacity: 1 }];
  if (!calm()) d.animate(grow, { duration: 240, easing: 'cubic-bezier(.3,1.28,.5,1)' });
  const shut = () => { if (calm()) return d.close(); d.animate(grow, { duration: 130, direction: 'reverse', easing: 'ease-in', fill: 'forwards' }).finished.then(() => d.close(), () => d.close()); };
  d.addEventListener('close', () => d.remove());
  d.addEventListener('cancel', e => { e.preventDefault(); shut(); });
  d.addEventListener('click', e => { if (e.target === d) shut(); else if (e.target.closest('[data-act]')) d.close(); }); // the page then does what was chosen
  d.addEventListener('keydown', e => { const l = $$('button', d), i = l.indexOf(document.activeElement); if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); } });
}

/* a payment in a list, slid to the left: what can be done with it, by who is signed in. The same from a right click, or a long press on Android */
function entryActs(k, id) {
  const r = S[COLL[k]].find(x => x.id === id), data = `data-kind="${k}" data-id="${esc(id)}"`;
  if (!r || r.deleted) return [];
  return [canChange() && ['edit', 'pen', 'Edit', '', data], canAsk() && ['ask', 'chat', 'Ask', '', data],
    can('delete') ? ['del', 'trash', 'Delete', '', data, true] : can('suggest') && !waitingFor(id).length && ['askDelete', 'trash', 'Ask to delete', '', data, true]].filter(Boolean);
}
const SWIPE_W = 78;
let swipeTry = null, swipe = null; // { row, box, w = its full width, x = how far it is open, id = the finger on it }
function swipeTo(x, ms = 0) {
  const { row, box, w } = swipe, how = ms && !calm() ? `transform ${ms}ms ${SOFT}` : 'none';
  swipe.x = x; row.style.transition = box.firstChild.style.transition = how;
  row.style.transform = `translateX(${-x}px)`; box.firstChild.style.transform = `translateX(${Math.max(0, w - x)}px)`;
}
function swipeShut(ms = 220) {
  if (!swipe) return;
  const { row, box } = swipe;
  swipeTo(0, ms); swipe = null;
  setTimeout(() => { box.remove(); if (!swipe || swipe.row !== row) row.style.transform = row.style.transition = ''; }, ms);
}
document.addEventListener('pointerdown', e => {
  const row = e.target.closest('.row.item'), open = swipe;
  if (open && !open.box.contains(e.target)) swipeShut();
  if (!row || (open && open.row === row) || e.pointerType !== 'touch' || !e.isPrimary || e.clientX <= EDGE) return;
  swipeTry = { row, x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
}, { passive: true });
document.addEventListener('pointermove', e => {
  if (swipeTry && e.pointerId === swipeTry.id) {
    const x = swipeTry.x - e.clientX, y = Math.abs(e.clientY - swipeTry.y), { row } = swipeTry;
    if (y > 10 || x < -8) { swipeTry = null; return; } // scrolling
    if (x < 10 || x < 1.4 * y) return;
    const acts = row.isConnected ? entryActs(row.dataset.kind, row.dataset.id) : [], r = row.getBoundingClientRect(), list = row.closest('.list').getBoundingClientRect(), round = getComputedStyle(row.closest('.list')).borderTopRightRadius;
    if (!acts.length) { swipeTry = null; return; }
    const box = document.createElement('div'); box.className = 'swipe';
    box.innerHTML = `<div>${acts.map(([act, icon, title, , data, red]) => `<button type="button" class="${red ? 'red' : act}" data-act="${act}" ${data}>${ico(icon)}${title}</button>`).join('')}</div>`;
    const w = acts.length * SWIPE_W, top = Math.max(r.top, list.top);
    box.style.cssText = `left:${list.right - w}px;top:${top}px;width:${w}px;height:${Math.min(r.bottom, list.bottom) - top}px;border-radius:0 ${r.top - list.top < 2 ? round : 0} ${list.bottom - r.bottom < 2 ? round : 0} 0`;
    (row.closest('dialog') || document.body).append(box);
    swipe = { row, box, w, x: 0, id: swipeTry.id, x0: swipeTry.x, t: swipeTry.t }; swipeTry = null;
  }
  if (!swipe || e.pointerId !== swipe.id) return;
  const x = Math.max(0, swipe.x0 - e.clientX - 10); swipeTo(x > swipe.w ? swipe.w + (x - swipe.w) / 5 : x);
}, { passive: true });
const swipeUp = e => {
  swipeTry = null;
  if (!swipe || e.pointerId !== swipe.id) return;
  const quick = swipe.x > 24 && swipe.x / Math.max(1, e.timeStamp - swipe.t) > .45;
  swipe.id = null;
  if (e.type === 'pointerup' && (swipe.x > swipe.w * .45 || quick)) swipeTo(swipe.w, 240); else swipeShut();
};
document.addEventListener('pointerup', swipeUp); document.addEventListener('pointercancel', swipeUp);
document.addEventListener('click', e => { // an open one: a tap elsewhere only closes it, a tap on one of its buttons does that
  const row = e.target.closest('.row.item');
  if (e.target.closest('.swipe')) swipeShut(0);
  else if (row && row.style.transform) { e.preventDefault(); e.stopPropagation(); swipeShut(); }
}, true);
document.addEventListener('scroll', () => { if (swipe) swipeShut(0); }, { capture: true, passive: true });
document.addEventListener('contextmenu', e => {
  const row = e.target.closest('.row.item'), acts = row && !swipe ? entryActs(row.dataset.kind, row.dataset.id) : [];
  if (!acts.length) return;
  e.preventDefault(); swipeTry = null;
  menuFrom({ x: e.clientX, y: e.clientY }, [['open', 'list', 'Open', '', acts[0][4]], ...acts], 'This entry');
});

/* deleting: the button is held down while it fills. Let go early and nothing happened. A keyboard holds Enter or Space; what presses
   buttons without a finger (a screen reader) is not made to hold: the question itself was the warning */
const HOLD_DEL_MS = 750;
function holdButton(b) {
  let t = 0, done = false;
  const start = () => { if (t || done) return; b.classList.add('held'); t = setTimeout(() => { done = true; if (navigator.vibrate) navigator.vibrate(14); b.click(); }, HOLD_DEL_MS); };
  const stop = () => { if (!t || done) return; clearTimeout(t); t = 0; b.classList.remove('held'); };
  b.classList.add('hold'); b.innerHTML = `<span>Hold to ${esc(b.textContent.toLowerCase())}</span>`;
  b.addEventListener('pointerdown', e => { if (e.button === 0) start(); });
  ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(n => b.addEventListener(n, stop));
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) start(); } });
  b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stop(); } });
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (!done && e.detail) { e.preventDefault(); b.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], calm() ? 0 : 220); } });
}

/* the shape of what is coming, while it is fetched; what comes fades in over it (openSheet) */
const skeleton = (n, picture) => `<div class="skel" role="status" aria-label="Loading">${picture ? '<i class="sk-pic"></i>' : ''}${'<div><i></i><span><i></i><i></i></span></div>'.repeat(n)}</div>`;

/* a long pull down at the top of any page syncs it, as a web page is reloaded (owner, 31 Dec 2026) */
// Our own on every phone: the page is let go only past PULL_FAR, so scrolling up fast does not set it off. The listener that may
// stop a scroll is there only while the page is at its top, so that scrolling a list never waits for it.
const PULL_FAR = 130, PULL_REST = 62, PULL_WAIT_MS = 9000;
let pull = null, pulling = false;
const puller = document.createElement('div'); puller.className = 'puller'; puller.setAttribute('role', 'status');
puller.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" pathLength="1"/><path d="m8.3 12.3 2.5 2.5 5-5.3" pathLength="1"/></svg><span></span>'; document.body.append(puller);
const pullSay = t => { const s = $('span', puller); if (s.textContent !== t) s.textContent = t; };
function pullTo(y, ms = 0) {
  const how = ms && !calm() ? `transform ${ms}ms ${SOFT}` : 'none', app = $('.app');
  app.style.transition = puller.style.transition = how;
  app.style.transform = y ? `translateY(${y}px)` : ''; puller.style.transform = `translate(-50%, ${y / 2 - 20}px)`; puller.style.opacity = Math.min(1, Math.max(0, (y - 14) / 26));
}
const scrolledIn = el => { for (let x = el; x && x !== document.body; x = x.parentElement) if (x.scrollTop > 0) return true; return false; };
document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  pull = null;
  if (pulling || e.touches.length > 1 || scrollY > 0 || !S || !S.link || mustSignIn() || $('dialog[open]') || t.clientX <= EDGE || (window.visualViewport && visualViewport.scale > 1.01) || e.target.closest('input[type=range], canvas, .side, .swipe') || scrolledIn(e.target)) return;
  pull = { x: t.clientX, y: t.clientY, far: 0, on: false };
}, { passive: true });
function pullMove(e) {
  if (!pull) return;
  const t = e.touches[0], x = Math.abs(t.clientX - pull.x), y = t.clientY - pull.y;
  if (!pull.on) {
    if (e.touches.length > 1 || y < -3 || x > Math.max(8, y) || (y > 3 && !e.cancelable)) { pull = null; return; }
    if (y < 4) return;
    pull.on = true; puller.className = 'puller on';
    const a = $('.app').getBoundingClientRect(); puller.style.left = `${a.left + a.width / 2}px`;
  }
  e.preventDefault();
  pull.far = y; const h = innerHeight, go = y >= PULL_FAR;
  if (go !== puller.classList.contains('go')) { puller.classList.toggle('go', go); if (go && navigator.vibrate) navigator.vibrate(8); }
  puller.style.setProperty('--p', Math.max(0, Math.min(1, y / PULL_FAR)));
  pullSay(go ? 'Let go to sync' : 'Pull down to sync');
  pullTo(y > 0 ? (1 - 1 / (y * .55 / h + 1)) * h : 0); // the further, the heavier
}
const pullUp = async e => {
  const p = pull; pull = null;
  if (!p || !p.on) return;
  if (e.type === 'touchend' && p.far >= PULL_FAR) await pullSync();
  pullTo(0, 320); setTimeout(() => { if (!pull && !pulling) { puller.className = 'puller'; $('.app').style.transition = ''; } }, 320);
};
document.addEventListener('touchend', pullUp); document.addEventListener('touchcancel', pullUp);
async function pullSync() {
  pulling = true; pullTo(PULL_REST, 260); puller.className = 'puller on busy'; pullSay('Syncing…');
  const till = Date.now() + PULL_WAIT_MS, late = () => Date.now() > till;
  checkForUpdate();
  await Promise.all([pause(500), (async () => { while (syncBusy && !late()) await pause(80); await Promise.race([syncNow(), pause(Math.max(0, till - Date.now()))]); while (syncBusy && !late()) await pause(80); })()]);
  const n = (S && S.dirty || []).length, ok = sync.state === 'ok' && !n;
  puller.className = `puller on ${ok ? 'done' : ''}`;
  pullSay(ok ? 'Up to date' : sync.state === 'offline' ? 'No internet' : sync.state === 'error' ? 'Could not sync' : 'Still syncing');
  await pause(ok ? 650 : 1300);
  pulling = false;
}
const pullArm = () => { const top = scrollY <= 0; if (top !== pullArm.on) { pullArm.on = top; document[top ? 'addEventListener' : 'removeEventListener']('touchmove', pullMove, { passive: false }); } };
addEventListener('scroll', pullArm, { passive: true }); pullArm();
