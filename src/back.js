
/* ---------- back, on every device: a slide from the left edge (owner, 30 Dec 2026) ---------- */
// One step back: from what is open to what it was opened from, then the page behind it, then the page before that one, at last the
// overview (× closes what is open, whatever it came from).
// iPhone, iPad and the Mac app: the app follows the finger (or two fingers on the trackpad) itself. Android and the browsers of a
// computer have a back of their own (a slide, a button, a key), which used to close the app: each step is a place in their history.
const PAGE_NAME = { menu: 'Overview', home: 'Accounts', staff: 'Employees', hist: 'History', proj: 'Projects', sheet: 'Settings', stock: 'Warehouse', tasks: 'Tasks' };
const ownBack = isIPad || /iPhone|iPod/.test(navigator.userAgent) || !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mac);
let trail = []; // the pages to go back to, the newest last: { t, y, id, top = how far down it was (placeNow) }
const rootPage = () => (can('staff') ? 'menu' : 'home');
// called by render when another page is about to be drawn. A page that is on the way back already is not added a second time
function noteTrail(from, to, place) {
  const at = trail.findIndex(p => p.t === to);
  trail = to === rootPage() ? [] : at >= 0 ? trail.slice(0, at) : from ? [...trail, { t: from, ...place }] : [{ t: rootPage(), y: 0 }];
}
let sheets = []; // the same for what is open on the page: the ones it was opened from, each with what draws it again (comeBack)
const sheetKey = () => (($('#sheetIn h2') || {}).textContent || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); // one drawn again keeps its title
function noteSheet(from, first) { // called by openSheet, with the one that was there
  const key = sheetKey(), at = sheets.findIndex(s => s.key === key);
  sheets = first ? [] : at >= 0 ? sheets.slice(0, at) : from && from.key !== key ? [...sheets, from] : sheets;
}
const sheetSteps = () => (!$('#sheet').open ? 0 : sheets.length ? sheets.length + 1 : back && back !== here ? 2 : 1);
async function sheetBack() {
  if (!await mayLeave()) return;
  sheetTyped = false;
  const s = sheets[sheets.length - 1];
  if (!s) return closeSheet();
  if (s.fn() === false) return closeAll(); // it is no longer there
  $('#sheet').scrollTop = s.y;
}
const taskOpenHere = () => tab === 'tasks' && !!taskView.id && !taskWide(); // one task over its list
const asksNow = () => !!$('dialog[open]:not(#sheet)'); // a question, the code or the password: answered first
const backSteps = () => (!S || mustSignIn() || locked() ? 0 : sheetSteps() + (taskOpenHere() ? 1 : 0) + trail.length);
async function goBack() {
  if (asksNow()) return void ($('.menu[open]') || $('.askbox[open]') || { close() {} }).close(''); // as Esc does; the code stays
  if (!backSteps()) return;
  if ($('#sheet').open) return sheetBack(); // what was typed is asked about
  if (taskOpenHere()) return goTasks();
  const p = trail[trail.length - 1];
  tab = p.t; render(); toPlace(p);
}

/* the back of Android and of a computer's browser: as many places in its history as there are steps */
const BACK_ID = Math.random().toString(36).slice(2), BACK_MAX = 12;
let places = 0, rewinding = null, backOff = false;
if (!ownBack) history.scrollRestoration = 'manual'; // the place in a list is put back by goBack; the browser's own guess came after it and went to the top (31 Dec 2026)
function noteSteps() {
  if (ownBack || backOff || noteSteps.soon) return;
  noteSteps.soon = setTimeout(() => {
    noteSteps.soon = 0;
    if (rewinding || backOff) return;
    const want = Math.min(backSteps(), BACK_MAX);
    while (places < want) history.pushState({ back: BACK_ID, n: ++places }, '');
    if (places > want) rewind(places - want); // closed in the app itself
  });
}
// goes back in the history without a step in the app; the timer: a browser that does not answer must not stop it for good
const rewind = n => (rewinding = new Promise(done => { rewind.done = done; setTimeout(done, 700); history.go(-n); }).then(() => { rewinding = null; noteSteps(); }));
addEventListener('popstate', async e => {
  if (ownBack) return;
  const n = e.state && e.state.back === BACK_ID ? e.state.n : 0, was = places;
  places = n;
  if (rewinding) return rewind.done();
  for (let i = was; i > n; i--) await goBack();
  noteSteps(); // stayed after all (a form that was kept), or forward was pressed
});
// before the app starts again for a new version: nothing of the old one may be left to go back to
const unwindBack = async () => { backOff = true; if (rewinding) await rewinding; if (places) await rewind(places); };
if (!ownBack) addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); // a kept copy of the page has old records
$('#sheet').addEventListener('close', noteSteps); $('#lock').addEventListener('close', noteSteps);

/* the slide itself: what is on top follows the finger; let go past a third of the way, or flicked, it goes */
const EDGE = 28, SLIDE_MS = 170;
let slide = null;
const backHint = document.createElement('div'); backHint.className = 'back-hint'; backHint.setAttribute('aria-hidden', 'true'); document.body.append(backHint);
function slideTo(x) {
  slide.x = x; slide.el.style.transform = `translateX(${x}px)`;
  if (slide.page) { backHint.style.transform = `translate(${slide.left + Math.min(x, 180) / 2}px, 0) translate(-50%, -50%)`; backHint.style.opacity = Math.max(0, Math.min(1, (x - 50) / 60)); backHint.classList.toggle('go', x > slide.w * .3); } // in the middle of the gap
}
async function slideEnd(yes) {
  const { el, x, w, page } = slide, d = $('#sheet'), rest = (to, ms) => (calm() ? null : el.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${to}px)` }], { duration: ms, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' }));
  slide = null;
  const stay = !page && sheetTyped, go = yes && !stay, run = rest(go ? w : 0, go ? SLIDE_MS : 240);
  if (run) await new Promise(r => setTimeout(r, go ? SLIDE_MS : 240));
  backHint.classList.remove('on', 'go');
  if (go) await goBack();
  if (run) run.cancel();
  el.style.transform = '';
  if (yes && stay) goBack(); // back in its place, it asks
  if (go && !page && d.open && !calm()) d.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' }); // the one before it
  requestAnimationFrame(() => el.classList.remove('slides'));
}
document.addEventListener('pointerdown', e => {
  if (slide || e.pointerType !== 'touch' || !e.isPrimary || e.clientX > EDGE || asksNow() || !backSteps() || (window.visualViewport && visualViewport.scale > 1.01) || e.target.closest('canvas, input[type=range], .framer, .place-see, .heads')) return;
  const page = !$('#sheet').open;
  slide = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: e.timeStamp, x: 0, w: innerWidth, on: false, page, el: page ? $('#main') : $('#sheet'), left: page ? Math.max(0, $('#main').getBoundingClientRect().left - 16) : 0 };
}, { passive: true });
document.addEventListener('pointermove', e => {
  if (!slide || e.pointerId !== slide.id) return;
  const x = e.clientX - slide.x0, y = Math.abs(e.clientY - slide.y0);
  if (!slide.on) {
    if (x < -8 || (y > 10 && y > x)) { slide = null; return; } // scrolling
    if (x < 10 || x < y) return;
    slide.on = true; slide.el.classList.add('slides');
    if (slide.page) { backHint.innerHTML = `${ico('back')}<span>${esc(taskOpenHere() ? 'All tasks' : PAGE_NAME[trail[trail.length - 1].t])}</span>`; backHint.classList.add('on'); }
  }
  slideTo(Math.max(0, x));
}, { passive: true });
const slideUp = e => {
  if (!slide || e.pointerId !== slide.id) return;
  if (!slide.on) { slide = null; return; }
  slideEnd(e.type === 'pointerup' && (slide.x > slide.w * .3 || (slide.x > 40 && slide.x / Math.max(1, e.timeStamp - slide.t) > .5)));
};
document.addEventListener('pointerup', slideUp); document.addEventListener('pointercancel', slideUp);

/* two fingers on a trackpad, where no browser does it: one step for one slide, and never while something there can scroll sideways */
if (ownBack) {
  const WHEEL_FAR = 140, WHEEL_GAP_MS = 180; let far = 0, last = 0, used = false;
  addEventListener('wheel', e => {
    if (e.timeStamp - last > WHEEL_GAP_MS) { far = 0; used = false; }
    last = e.timeStamp;
    if (used || e.ctrlKey || Math.abs(e.deltaX) < 2 * Math.abs(e.deltaY)) return;
    for (let x = e.target; x && x !== document.body; x = x.parentElement) if (x.scrollLeft > 0) { used = true; return; }
    far += e.deltaX;
    if (far < -WHEEL_FAR) { used = true; if (!asksNow()) goBack(); }
  }, { passive: true });
}
