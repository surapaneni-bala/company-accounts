/* ---------- a tapped notification opens the very thing it is about; news while the app is open slides in from the top ----------
   (owner, 23 Dec 2026: "professional notifications like how high end apps get") */
// The target comes from outside the app — its address (/?go=E:E-1-0001) or a message from the service worker — so only these
// shapes are known, and they only ever show something: a link never approves, pays, saves or confirms. Nothing opens before the
// code (or the sign-in) is given (security review, 23 Dec 2026): the target waits, kept for
// this tab because a new version restarts the app.
const GO_RE = /^(?:approvals|review|today|bell|(?:thread|task|E|I|D|O):[A-Za-z0-9_-]{1,80})$/, GO_WAIT_MS = 8000;
// what an address asks for: a known target, the 🔔 for anything else it says, '' when it asks for nothing
const goFrom = search => { const q = new URLSearchParams(String(search)), go = q.get('go'); return go === null ? (q.has('bell') ? 'bell' : '') : GO_RE.test(go) ? go : 'bell'; };
let goNext = '', goTimer = 0;
const goKeep = v => { goNext = v; try { if (v) sessionStorage.setItem('go', v); else sessionStorage.removeItem('go'); } catch (e) { /* a private window */ } };
const goKept = () => { try { const v = sessionStorage.getItem('go') || ''; return GO_RE.test(v) ? v : ''; } catch (e) { return ''; } };
// signed in, past the code, in view, and no question of the app's own waiting for an answer
const appReady = () => !!S && signedIn() && !mustSignIn() && !pin && !document.hidden && !$('dialog[open]:not(#sheet)');
const onSheet = sel => ($('#sheet').open ? $(`#sheet ${sel}`) : null); // a closed sheet still holds what it showed last
const pause = ms => new Promise(r => setTimeout(r, ms));
function goAsk(to) { if (to) { goKeep(to); goTry(); } }
function goTry() {
  clearTimeout(goTimer);
  if (!goNext) return;
  if (!appReady()) { goTimer = setTimeout(goTry, 400); return; }
  const to = goNext;
  goKeep('');
  goOpen(to);
}
// a half-filled form is never thrown away: it asks, and staying leaves what was tapped in the 🔔
async function goOpen(to) {
  if (!await mayLeave()) return;
  const [k, id = ''] = to.split(':'), had = goHas(k, id);
  if (!had) { // not on this phone yet: one look at the sheet, not longer than a few seconds
    openSheet(`<div class="go-wait" id="goWait" role="status"><span class="spin"></span><p>Opening…</p></div>`);
    await Promise.race([pause(GO_WAIT_MS), (async () => { while (syncBusy) await pause(150); if (!goHas(k, id)) await syncNow(); })()]);
    if (!appReady()) return goAsk(to); // locked meanwhile: after the code
    if (!onSheet('#goWait')) return; // closed meanwhile
  }
  if (goShow(k, id) === false) bellSheet(sync.state === 'offline' ? 'There is no internet, so this could not be opened yet. Try again when you are online.' : id ? 'What this was about is no longer here: it was deleted, or it is not yours to see.' : 'That is for the admins.');
  else if (had && (k === 'thread' || k === 'task')) scheduleSync(0); // the newest message may still be on its way
}
const goHas = (k, id) => (k === 'thread' ? !!threadOf(id) : k === 'task' ? !!needOf(id) : id ? live(S[LINK_KINDS[k]] || []).some(x => x.id === id && !x.stub)
  : !can('edit') || k === 'bell' || (k === 'approvals' ? waiting().length + priceWaits().length : k === 'review' ? toReview().length : accountsE().filter(e => e.at.startsWith(today())).length) > 0);
const goShow = (k, id) => {
  if (id && !goHas(k, id)) return false;
  if ((k === 'approvals' || k === 'review') && !can('edit')) return false;
  return { thread: threadSheet, task: needDetail, E: x => detail('E', x), I: invoiceDetail, D: deliveryDetail, O: outDetail, approvals: () => approvalsSheet(), review: () => reviewSheet(), today: () => paidTodaySheet(), bell: () => bellSheet() }[k](id);
};
// the evening summary opened: today's payments, or the last day that had any (it may be read the next morning)
function paidTodaySheet() {
  const all = accountsE().filter(e => e.at.slice(0, 10) <= today()), day = all.reduce((m, e) => (e.at > m ? e.at : m), '').slice(0, 10), list = all.filter(e => day && e.at.startsWith(day)).sort((a, b) => byAt(b, a));
  openSheet(`${head(!day || day === today() ? 'Paid today' : `Paid on ${fmtDate(day)}`, '', list.length ? `${plural(list.length, 'payment')} · ${sumText(list)}` : '')}
    ${list.length ? `<div class="card list inset">${list.map(e => itemRow(e, 'E')).join('')}</div>` : empty('Nothing paid yet', 'Payments show here as they are entered.')}`);
  comeBack(paidTodaySheet);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const m = e.data || {};
  if (m.sync) { bellWas = -1; scheduleSync(0); } // the icon's number was raised: written again at the next look
  if (m.go) goAsk(goFrom(m.go));
});
{ const asked = goFrom(location.search) || goKept(); setTimeout(() => goAsk(asked)); } // after the app has started and locked itself

/* the banner from the top: what a sync brought that needs this person, while the app is open */
// Only what somebody did (a question, an approval, a decision, money to check): papers, low stock and the like stay in the 🔔.
const HEADS_KEY = /^(task|q|qf|qd|ch|ok|approvals|prices|doubles|curcheck|dnshort|lost)(:|$)/, HEADS_MS = 6000;
let needed = null, headsNext = [], headsTimer = 0; // needed: what the last look found, and when each was newest
const needing = () => notices().filter(n => !n.hidden && n.how !== 'info');
const remember = list => { needed = new Map(list.map(n => [n.key, n.at || ''])); };
// told by syncNow after a sync that changed something; first = everything came at once (a new sign-in): not news
function news(first) {
  chatRefresh();
  const now = needing(), fresh = first || !needed ? [] : now.filter(n => HEADS_KEY.test(n.key) && (!needed.has(n.key) || (n.at || '') > needed.get(n.key)));
  remember(now);
  if (!fresh.length) return;
  if (onSheet('#bellIn') && !pin) return bellSheet(); // already looking at them
  headsNext = [...headsNext.filter(o => !fresh.some(n => n.key === o.key)), ...fresh];
  headsShow();
}
function headsShow() {
  clearTimeout(headsTimer);
  if (!headsNext.length) return;
  if (!appReady() || goNext || onSheet('#goWait') || $('#heads')) { headsTimer = setTimeout(headsShow, 500); return; } // never over the code; one at a time
  const still = new Set(needing().map(n => n.key)), open = (onSheet('#chat') || { dataset: {} }).dataset.id, list = headsNext.filter(n => still.has(n.key) && !(open && n.data.id === open));
  headsNext = [];
  if (!list.length) return;
  const n = list.length === 1 ? list[0] : { icon: 'bell', tone: 'hot', title: `${list.length} new things need you`, sub: [...new Set(list.map(x => x.title))].join(' · '), act: 'bell', data: {} };
  const el = document.createElement('div');
  el.id = 'heads'; el.className = 'heads'; el.setAttribute('role', 'status');
  el.innerHTML = `<button type="button"><span class="ntile ${n.tone}">${ico(n.icon)}</span><span class="ntx" data-raw><b>${esc(n.title)}</b>${n.sub ? `<span>${esc(n.sub)}</span>` : ''}</span></button>`;
  $('button', el).onclick = async () => { headsBye(); if (await mayLeave()) { if (n.act === 'tab') closeAll(); ACTIONS[n.act]({ dataset: n.data }); } };
  headsSwipe(el);
  // inside an open sheet (everything outside it cannot be touched), and above it
  ($('#sheet').open ? $('#sheet') : document.body).append(el);
  if (el.showPopover) { el.popover = 'manual'; el.showPopover(); }
  headsWait(el);
  if (S.chime) chime();
  headsShow();
}
const headsWait = el => { clearTimeout(headsWait.h); headsWait.h = setTimeout(() => (el.matches(':hover, :focus-within') ? headsWait(el) : headsBye()), HEADS_MS); };
function headsBye() { const el = $('#heads'); if (!el) return; el.removeAttribute('id'); el.classList.add('bye'); setTimeout(() => el.remove(), 260); }
// pushed up with a finger, it goes
function headsSwipe(el) {
  let from = null, moved = false;
  el.addEventListener('pointerdown', e => { from = e.clientY; moved = false; e.stopPropagation(); });
  el.addEventListener('pointermove', e => { if (from === null) return; const y = Math.min(0, e.clientY - from); moved = moved || y < -6; el.style.transform = `translateY(${y}px)`; });
  const up = e => { if (from === null) return; const y = e.clientY - from; from = null; el.style.transform = ''; if (y < -24) headsBye(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
}
$('#sheet').addEventListener('close', () => { const el = $('#sheet > .heads'); if (el) el.remove(); });
// two soft notes, made here (no sound file); off unless switched on in the notification settings
function chime() {
  try {
    const a = chime.a = chime.a || new (window.AudioContext || window.webkitAudioContext)();
    a.resume();
    [[784, 0], [1175, .13]].forEach(([hz, at]) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5); o.connect(g).connect(a.destination); o.start(t); o.stop(t + .55); });
  } catch (e) { /* a phone that will not play it: the banner is enough */ }
}
